#!/usr/bin/env python3
"""Garde l'interface (interface/server.js) allumée en permanence : elle démarre avec ta session
et redémarre seule si elle s'arrête. Sur macOS, elle garde aussi le Mac éveillé tant qu'il est sur secteur
(caffeinate -s), pour que les routines de nuit partent à l'heure ; sur batterie, il peut dormir.

Usage : python3 plugins/interface/service.py installer | retirer | etat [--essai] [--prefixe <nom>]
  (ou python3 systeme/scripts/interface.py, qui passe la main à ce script)
  (sous Windows : python ou py à la place de python3)
  installer : démarrage automatique (macOS : launchd ; Linux : systemd --user ;
              Windows : une garde lancée à l'ouverture de session, sans droits d'administrateur)
  retirer   : enlève le démarrage automatique et arrête l'interface
  etat      : dit si l'interface de cet AIOS répond, et si son démarrage automatique est en place
  --essai   : affiche ce qui serait écrit, sans rien faire
  --prefixe : le début du nom du service (com.sm4rt par défaut), pour deux AIOS sur la même machine ;
              prends le même que pour tes routines. Sans lui, le script retrouve le service de cet AIOS.

Deux AIOS sur la même machine : chaque interface dit quel dossier elle sert (/api/health, « kit »).
installer refuse de remplacer le service d'un autre AIOS, et choisit un port libre si le sien sert déjà
l'interface d'un autre ; le moteur du second cerveau trouve son port tout seul.
"""
import errno
import glob
import json
import os
import platform
import plistlib
import re
import shutil
import socket
import subprocess
import sys
import time
import urllib.request

# L'interface est le plugin plugins/interface/ de l'AIOS (2026-12-18) : ce script vit dans son dossier.
INTERFACE = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(os.path.dirname(INTERFACE))
# Tes réglages (port, accueil…) : dans l'AIOS, par-dessus os-config.json du plugin, qui garde les valeurs par défaut.
REGLAGES = os.path.join(RACINE, "systeme", "interface", "os-config.json")
SERVEUR = os.path.join(INTERFACE, "server.js")
JOURNAL = os.path.join(INTERFACE, "os-runs", "serveur.log")
DEFAUT = "com.sm4rt"
AGENTS = os.path.expanduser("~/Library/LaunchAgents")
UNITES = os.path.expanduser("~/.config/systemd/user")
CAFE = "/usr/bin/caffeinate"
# Windows : la clé « Run » de l'utilisateur lance la garde à chaque ouverture de session.
CLE_RUN = r"Software\Microsoft\Windows\CurrentVersion\Run"
PID_GARDE = os.path.join(INTERFACE, "os-runs", "garde.pid")
SANS_FENETRE = 0x08000000  # CREATE_NO_WINDOW

# Le nom du service, tiré du préfixe (com.sm4rt par défaut) ; main() le règle.
NOM = PLIST = UNITE = NOM_UNITE = VALEUR_RUN = ""


def nommer(prefixe):
    global NOM, PLIST, UNITE, NOM_UNITE, VALEUR_RUN
    NOM = f"{prefixe}.interface"
    PLIST = os.path.join(AGENTS, f"{NOM}.plist")
    NOM_UNITE = "sm4rt-interface.service" if prefixe == DEFAUT else f"{NOM}.service"
    UNITE = os.path.join(UNITES, NOM_UNITE)
    VALEUR_RUN = "SM4RT interface" if prefixe == DEFAUT else f"SM4RT interface {prefixe}"


def meme(a, b):
    """Deux chemins désignent-ils le même dossier ?"""
    try:
        return os.path.normcase(os.path.realpath(a)) == os.path.normcase(os.path.realpath(b))
    except (OSError, TypeError, ValueError):
        return False


def dossier_du_service(prefixe):
    """Le dossier interface/ que lance le service de ce nom, ou None s'il n'existe pas."""
    nom = f"{prefixe}.interface"
    if platform.system() == "Darwin":
        try:
            with open(os.path.join(AGENTS, f"{nom}.plist"), "rb") as f:
                return plistlib.load(f).get("WorkingDirectory") or ""
        except (OSError, plistlib.InvalidFileException):
            return None
    if platform.system() == "Windows":
        commande = cle_run(nom_valeur="SM4RT interface" if prefixe == DEFAUT else f"SM4RT interface {prefixe}")
        if commande is None:
            return None
        m = re.search(r'"([^"]+interface\.py)"', commande)
        return os.path.dirname(os.path.dirname(os.path.dirname(m.group(1)))) + os.sep + "interface" if m else ""
    unite = os.path.join(UNITES, "sm4rt-interface.service" if prefixe == DEFAUT else f"{nom}.service")
    try:
        with open(unite, encoding="utf-8") as f:
            m = re.search(r"^WorkingDirectory=(.+)$", f.read(), re.M)
        return m.group(1).strip() if m else ""
    except OSError:
        return None


ANCIENNE = os.path.join(RACINE, "interface")  # là où l'interface vivait quand elle arrivait avec le socle


def a_cet_aios(dossier):
    """Ce dossier est-il l'interface de cet AIOS, celle d'aujourd'hui ou son ancienne place (interface/) ?"""
    return bool(dossier) and (meme(dossier, INTERFACE) or meme(dossier, ANCIENNE))


def prefixe_de_cet_aios():
    """Le préfixe du service déjà installé pour cet AIOS, ou None."""
    if platform.system() == "Darwin":
        noms = [os.path.basename(c)[:-len(".interface.plist")] for c in glob.glob(os.path.join(AGENTS, "*.interface.plist"))]
    elif platform.system() == "Windows":
        noms = [v[len("SM4RT interface "):] if v != "SM4RT interface" else DEFAUT for v in valeurs_run()]
    else:
        noms = [DEFAUT if os.path.basename(c) == "sm4rt-interface.service" else os.path.basename(c)[:-len(".interface.service")]
                for c in glob.glob(os.path.join(UNITES, "*interface.service"))]
    for prefixe in sorted(noms, key=lambda n: n != DEFAUT):
        dossier = dossier_du_service(prefixe)
        if a_cet_aios(dossier):
            return prefixe
    return None


def autre_aios(prefixe):
    """Le dossier de l'autre AIOS dont le service porte déjà ce nom, ou None."""
    dossier = dossier_du_service(prefixe)
    return dossier if dossier and not a_cet_aios(dossier) else None


def sante(p):
    """Ce que répond /api/health sur ce port, ou None."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{p}/api/health", timeout=2) as r:
            return json.load(r) if r.status == 200 else None
    except (OSError, ValueError):
        return None


def a_nous(d):
    """L'interface qui répond est-elle celle de cet AIOS ? None si elle ne le dit pas (version d'avant)."""
    if not d or not d.get("kit"):
        return None
    return a_cet_aios(d["kit"])


def qui(d):
    if d and d.get("kit"):
        return f"l'interface d'un autre AIOS ({os.path.dirname(d['kit'])})"
    return "une interface qui ne dit pas de quel AIOS elle est (version d'avant)" if d else "un autre programme"


def lire_json(chemin):
    try:
        with open(chemin, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def reglages():
    """Les réglages de l'interface : ceux du plugin, puis les tiens par-dessus (systeme/interface/os-config.json)."""
    cfg = dict(lire_json(os.path.join(INTERFACE, "os-config.json")) or {})
    cfg.update({k: v for k, v in (lire_json(REGLAGES) or {}).items() if not k.startswith("_")})
    return cfg


def regler(**champs):
    """Écrit ces champs dans tes réglages (systeme/interface/os-config.json), sans toucher au reste."""
    cfg = lire_json(REGLAGES) or {"_lire": "Tes réglages de l'interface (plugin interface) : ils passent par-dessus "
                                           "plugins/interface/os-config.json et restent ici quand l'interface se met à jour."}
    cfg.update(champs)
    os.makedirs(os.path.dirname(REGLAGES), exist_ok=True)
    with open(REGLAGES, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n")


def port():
    try:
        return int(reglages().get("port", 50000))
    except (TypeError, ValueError):
        return 50000


def etat_port(p):
    """libre, occupe (l'interface tourne peut-être déjà) ou bloque (réservé par le système)."""
    s = socket.socket()
    try:
        s.bind(("127.0.0.1", p))
        return "libre"
    except OSError as e:
        return "bloque" if e.errno == errno.EACCES or getattr(e, "winerror", None) == 10013 else "occupe"
    finally:
        s.close()


def verifier_ports(essai, deja_installe):
    """Le port de l'interface doit être libre, ou servir déjà cette interface-ci. S'il sert l'interface
    d'un autre AIOS (ou un autre programme), on passe sur un port libre, de 100 en 100.
    Windows réserve parfois des plages de ports (Hyper-V, WSL, Docker), et 50000 peut y tomber :
    l'interface ne démarrerait jamais. On passe alors sur une paire de ports libres."""
    cfg = reglages()
    p, b = int(cfg.get("port", 50000)), int(cfg.get("brainPort", 50201))
    if etat_port(p) == "occupe":
        d = sante(p)
        nous = a_nous(d)
        if nous or (nous is None and d and deja_installe):
            return  # c'est elle qui tourne déjà
        for q in range(p + 100, p + 1000, 100):
            if etat_port(q) == "libre" and etat_port(q + 201) == "libre":
                break
        else:
            sys.exit(f"Le port {p} sert déjà {qui(d)}, et aucun port de secours n'est libre : "
                     "choisis-en un dans systeme/interface/os-config.json (champ port).")
        print(f"Le port {p} sert déjà {qui(d)} : celle-ci passe sur le port {q}.")
        if not essai:
            regler(port=q, brainPort=q + 201)
        return
    if etat_port(p) != "bloque" and etat_port(b) != "bloque":
        return
    for q in (8650, 8750, 8850, 18650, 28650):
        if etat_port(q) == "libre" and etat_port(q + 1) == "libre":
            break
    else:
        sys.exit(f"Le système réserve le port {p}, et aucun port de secours n'est libre : "
                 "choisis-en un dans systeme/interface/os-config.json (champs port et brainPort).")
    print(f"Le système réserve le port {p} (Hyper-V, WSL ou Docker, souvent) : l'interface passe sur le port {q}.")
    if essai:
        return
    regler(port=q, brainPort=q + 1)


def repond():
    """L'interface de cet AIOS répond-elle ? Une interface d'avant, qui ne dit pas son dossier, compte."""
    d = sante(port())
    return bool(d) and a_nous(d) is not False


def node():
    chemin = shutil.which("node")
    if not chemin:
        sys.exit("Node.js est introuvable : installe Node 18 ou plus (https://nodejs.org), puis relance.")
    return chemin


def installer_mac(essai):
    contenu = plistlib.dumps({
        "Label": NOM,
        # caffeinate -s garde le Mac éveillé sur secteur, sinon les routines de nuit partent au réveil.
        "ProgramArguments": ([CAFE, "-s"] if os.path.exists(CAFE) else []) + [node(), SERVEUR],
        "WorkingDirectory": INTERFACE,
        "RunAtLoad": True,
        "KeepAlive": True,
        "ThrottleInterval": 30,
        # Sans ça, macOS bride le service et ce qu'il lance : claude -p met plus d'une minute au lieu de quelques secondes.
        "ProcessType": "Interactive",
        "StandardOutPath": JOURNAL,
        "StandardErrorPath": JOURNAL,
        # launchd part avec un PATH minimal : on garde le tien, pour que le lanceur trouve claude.
        "EnvironmentVariables": {"PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin")},
    })
    if essai:
        print(f"Écrirait {PLIST} :\n{contenu.decode()}")
        return
    domaine = f"gui/{os.getuid()}"
    subprocess.run(["launchctl", "bootout", domaine, PLIST], capture_output=True)
    os.makedirs(os.path.dirname(PLIST), exist_ok=True)
    with open(PLIST, "wb") as f:
        f.write(contenu)
    subprocess.run(["launchctl", "bootstrap", domaine, PLIST], check=True)


def installer_linux(essai):
    contenu = "\n".join([
        "[Unit]", "Description=SM4RT, l'interface de l'AIOS", "",
        "[Service]", f'WorkingDirectory={INTERFACE}', f'ExecStart="{node()}" "{SERVEUR}"',
        "Restart=always", "RestartSec=30", f'Environment="PATH={os.environ.get("PATH", "/usr/bin:/bin")}"',
        f"StandardOutput=append:{JOURNAL}", f"StandardError=append:{JOURNAL}", "",
        "[Install]", "WantedBy=default.target", "",
    ])
    if essai:
        print(f"Écrirait {UNITE} :\n{contenu}")
        return
    os.makedirs(os.path.dirname(UNITE), exist_ok=True)
    with open(UNITE, "w", encoding="utf-8") as f:
        f.write(contenu)
    subprocess.run(["systemctl", "--user", "daemon-reload"], check=True)
    subprocess.run(["systemctl", "--user", "enable", "--now", NOM_UNITE], check=True)


def pythonw():
    """Le Python sans fenêtre de console (pythonw.exe), à côté de celui qui tourne."""
    w = os.path.join(os.path.dirname(sys.executable), "pythonw.exe")
    return w if os.path.exists(w) else sys.executable


def garde_vivante():
    """Le numéro de la garde qui tourne déjà, ou None."""
    try:
        with open(PID_GARDE, encoding="utf-8") as f:
            pid = int(f.read().strip())
    except (OSError, ValueError):
        return None
    r = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH", "/FO", "CSV"],
                       capture_output=True, text=True, creationflags=SANS_FENETRE)
    return pid if f'"{pid}"' in r.stdout and "python" in r.stdout.lower() else None


def arreter_garde():
    pid = garde_vivante()
    if pid:
        # /T arrête aussi l'interface qu'elle a lancée.
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, creationflags=SANS_FENETRE)
    if os.path.exists(PID_GARDE):
        os.remove(PID_GARDE)


def garder():
    """Windows : lance l'interface et la relance 30 s après un arrêt. Une seule garde à la fois."""
    if garde_vivante():
        return 0
    os.makedirs(os.path.dirname(PID_GARDE), exist_ok=True)
    with open(PID_GARDE, "w", encoding="utf-8") as f:
        f.write(str(os.getpid()))
    while True:
        if not repond():
            chemin = shutil.which("node")
            with open(JOURNAL, "a", encoding="utf-8") as log:
                if chemin:
                    subprocess.run([chemin, SERVEUR], cwd=INTERFACE, stdout=log, stderr=log,
                                   stdin=subprocess.DEVNULL, creationflags=SANS_FENETRE)
                else:
                    log.write("Node.js est introuvable : installe Node 18 ou plus (https://nodejs.org).\n")
        time.sleep(30)


def lancer_garde():
    """Lance la garde détachée, pour qu'elle survive à la fenêtre ou à l'agent qui l'a lancée."""
    base = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
    for flags in (base | 0x01000000, base):  # 0x01000000 : sortir du job de l'agent, quand il le permet
        try:
            subprocess.Popen([pythonw(), os.path.abspath(__file__), "garder"], cwd=INTERFACE, creationflags=flags,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             close_fds=True)
            return
        except OSError:
            continue
    sys.exit("Impossible de lancer la garde de l'interface.")


def cle_run(valeur=None, effacer=False, nom_valeur=None):
    import winreg
    nom_valeur = nom_valeur or VALEUR_RUN
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, CLE_RUN) as k:
        if effacer:
            try:
                winreg.DeleteValue(k, nom_valeur)
            except FileNotFoundError:
                pass
        elif valeur is not None:
            winreg.SetValueEx(k, nom_valeur, 0, winreg.REG_SZ, valeur)
        else:
            try:
                return winreg.QueryValueEx(k, nom_valeur)[0]
            except FileNotFoundError:
                return None


def valeurs_run():
    """Les noms des valeurs « SM4RT interface… » de la clé Run (Windows)."""
    import winreg
    noms = []
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, CLE_RUN) as k:
        i = 0
        while True:
            try:
                nom = winreg.EnumValue(k, i)[0]
            except OSError:
                break
            if nom == "SM4RT interface" or nom.startswith("SM4RT interface "):
                noms.append(nom)
            i += 1
    return noms


def installer_windows(essai):
    node()
    commande = f'"{pythonw()}" "{os.path.abspath(__file__)}" garder'
    if essai:
        print(f"Écrirait dans HKCU\\{CLE_RUN}, valeur « {VALEUR_RUN} » :\n{commande}")
        return
    cle_run(commande)
    arreter_garde()  # une garde d'avant tourne peut-être avec un ancien code
    lancer_garde()


def retirer():
    if systeme() == "Windows":
        cle_run(effacer=True)
        arreter_garde()
    elif systeme() == "Darwin":
        subprocess.run(["launchctl", "bootout", f"gui/{os.getuid()}", PLIST], capture_output=True)
        if os.path.exists(PLIST):
            os.remove(PLIST)
    else:
        subprocess.run(["systemctl", "--user", "disable", "--now", NOM_UNITE], capture_output=True)
        if os.path.exists(UNITE):
            os.remove(UNITE)
            subprocess.run(["systemctl", "--user", "daemon-reload"], capture_output=True)
    print("Démarrage automatique retiré, interface arrêtée.")


def systeme():
    nom = platform.system()
    if nom not in ("Darwin", "Linux", "Windows"):
        sys.exit(f"{nom} n'est pas pris en charge : lance l'interface à la main avec node \"{SERVEUR}\"")
    return nom


def etat(trouve):
    autre = autre_aios(DEFAUT) if not trouve else None
    print(f"Démarrage automatique : {'en place (' + NOM + ')' if trouve else 'absent'}")
    if autre:
        print(f"Le service {DEFAUT}.interface est celui d'un autre AIOS ({os.path.dirname(autre)}).")
    if systeme() == "Windows":
        print(f"Garde de l'interface : {'en marche' if garde_vivante() else 'arrêtée'}")
    if trouve and os.path.exists(PLIST):
        with open(PLIST, "rb") as f:
            eveille = plistlib.load(f).get("ProgramArguments", [""])[0] == CAFE
        print(f"Mac gardé éveillé sur secteur : {'oui' if eveille else 'non (relance installer)'}")
    d = sante(port())
    nous = a_nous(d)
    if nous:
        print(f"L'interface répond : http://localhost:{port()}")
    elif d and nous is None:
        print(f"Une interface répond sur http://localhost:{port()}, sans dire de quel AIOS (version d'avant) : "
              "relance-la pour le savoir.")
    elif d:
        print(f"Le port {port()} sert {qui(d)}, pas celle-ci : relance installer, qui lui donne un port libre.")
    else:
        print(f"L'interface ne répond pas sur le port {port()}. Journal : {os.path.relpath(JOURNAL, RACINE)}")
    return 0


def main():
    args = sys.argv[1:]
    essai = "--essai" in args
    prefixe = None
    if "--prefixe" in args:
        i = args.index("--prefixe")
        prefixe = args[i + 1] if i + 1 < len(args) else None
        del args[i:i + 2]
        if not prefixe or not re.fullmatch(r"[A-Za-z0-9.-]+", prefixe):
            sys.exit("--prefixe : lettres, chiffres, points et tirets seulement")
    action = args[0] if args else ""
    if action == "garder":
        return garder()
    trouve = prefixe_de_cet_aios()
    nommer(prefixe or trouve or DEFAUT)
    deja = trouve is not None and NOM == f"{trouve}.interface"
    autre = autre_aios(prefixe or trouve or DEFAUT)
    if action == "etat":
        return etat(deja)
    if action not in ("installer", "retirer"):
        print(__doc__)
        return 1
    if autre:
        if action == "retirer":
            sys.exit(f"Le service {NOM} est celui d'un autre AIOS ({os.path.dirname(autre)}) : je n'y touche pas.")
        sys.exit(f"Le service {NOM} lance déjà l'interface d'un autre AIOS ({os.path.dirname(autre)}). "
                 "Pour garder les deux, installe celle-ci sous un autre nom, le même que pour tes routines :\n"
                 "  python3 plugins/interface/service.py installer --prefixe com.sm4rt.nouveau")
    if action == "retirer":
        retirer()
        return 0
    if trouve and not deja and not essai:
        # cet AIOS avait déjà un service sous un autre nom : on l'enlève, pour n'en garder qu'un
        ancien = NOM
        nommer(trouve)
        retirer()
        nommer(ancien[:-len(".interface")])
    if not essai:
        os.makedirs(os.path.dirname(JOURNAL), exist_ok=True)
    verifier_ports(essai, deja)
    {"Darwin": installer_mac, "Linux": installer_linux, "Windows": installer_windows}[systeme()](essai)
    if essai:
        return 0
    for _ in range(20):
        if repond():
            print(f"C'est en place : l'interface répond sur http://localhost:{port()} et redémarrera avec ta session.")
            return 0
        time.sleep(1)
    print(f"Le démarrage automatique est installé, mais l'interface ne répond pas encore. "
          f"Regarde le journal : {os.path.relpath(JOURNAL, RACINE)}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
