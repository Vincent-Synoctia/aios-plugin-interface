---
name: interface
description: L'interface de ton AIOS (SM4RT) : le Bureau, l'Outbox, les fichiers et leurs commentaires, les routines, les skills, les connecteurs, les réglages et le second cerveau en 3D, sur http://localhost:50000. Ton AIOS marche sans elle, directement avec ton agent ; elle te le montre, et tu y valides en un clic.
contrat: 1
garder: [data, os-runs, artifacts, node_modules, package-lock.json, snapshots/calendar.json, snapshots/stats.json, snapshots/usage-log.jsonl, snapshots/mail-doutes.json, assets/home-orb-mini.js, brain/_icons.js, brain/snapshot-expansions.js, brain/snapshot.js, .google-creds.json, .google-calendar-token.json]
---
# Plugin · interface

SM4RT, l'interface tirée de l'Agentic OS v2 de Jay E | RoboNuggets (licence MIT, `LICENSE`), branchée sur ton AIOS. Jusqu'au 18 décembre 2026, elle arrivait avec le socle, dans `interface/`. Elle vit maintenant dans son propre dépôt (`thomrichard/aios-plugin-interface`) : une nouvelle version s'installe seule, sans attendre une mise à jour du socle.

Elle demande Node.js 18 ou plus. Elle marche sur Mac, Linux et Windows (ouvrir une application avec Jarvis : Mac seulement).

## Ce qu'elle lit et écrit dans ton AIOS

Le contrat (le numéro `contrat` de l'en-tête) dit quels formats de fichiers elle comprend. Ton AIOS annonce le sien dans `systeme/contrat.json`. S'ils ne vont pas ensemble, l'interface ne montre qu'une page qui dit quoi faire, et n'écrit rien.

- **Elle lit** : `AGENTS.md`, les en-têtes des fiches, `systeme/metadonnees.md`, `routines.md`, `modeles.md`, `connexions.md`, `systeme/bureau/`, `projets/`, `skills/`, `processus/`, `journal/log.md`, `journal/routines.jsonl`, Git, les journaux de Claude Code de ce dossier, et trois lignes de `.env` (`FICHIERS_LOURDS`, `CLAUDE_CODE_OAUTH_TOKEN`, `AGENT`).
- **Elle écrit elle-même** : une fiche que tu enregistres dans Fichiers (ou dans Projets, avec le plugin projets), les commentaires (`systeme/bureau/commentaires.json`), un retour de skill (`skills/<nom>/feedback.md`), les vidéos, les tableaux de Réglages.
- **Elle passe par les scripts du socle** : « Valider » (`systeme/scripts/valider.py --fiche`) et le réglage d'une routine (`systeme/scripts/routines.py regler`). Après un enregistrement, elle lance `systeme/scripts/index.py`.

## Ce qu'elle ajoute

| Quoi | Où |
|---|---|
| L'interface | `plugins/interface/`, sur `http://localhost:50000` |
| Tes réglages (port, accueil, lanceur…), gardés d'une version à l'autre | `systeme/interface/os-config.json`, par-dessus `plugins/interface/os-config.json` |
| Ce qu'elle tire de tes tableaux (départements, routines, applications) | `plugins/interface/config/`, `plugins/interface/snapshots/routines.json`, refaits à chaque démarrage et à chaque actualisation (`lib/aios.cjs`) |
| Le service qui la garde allumée | `plugins/interface/service.py` (ou `systeme/scripts/interface.py`, qui lui passe la main) |
| Les pages et les routes des autres plugins | `plugins/<nom>/web/` sur `/plugins/<nom>/`, `plugins/<nom>/routes.js` sur `/local/<nom>/…` |
| 1 question d'installation | `questions.md` |

Un autre plugin peut s'appuyer sur elle (il le dit avec `requiert: [interface]` dans le catalogue ou son en-tête) :

- **une page** : `plugins/<nom>/web/index.html`, servie à `/plugins/<nom>/`. Elle prend le style et le menu avec `/assets/token.js`, `/assets/theme.css` et `/assets/menu.js` (des chemins qui commencent par `/`) ;
- **une ligne dans le menu** : `menu: <libellé>` dans l'en-tête de son `PLUGIN.md`, et si tu veux `icone:`, l'intérieur d'un SVG de 20 × 20 (`path`, `circle`, `rect`, `line`, `polyline` ou `ellipse` seulement) ;
- **des routes** : `plugins/<nom>/routes.js` exporte `({ racine, dossier, env, reglages }) => ({ get: { '': q => … }, post: { action: q => … } })` ; chaque fonction rend un objet, envoyé en JSON à `/local/<nom>` ou `/local/<nom>/<clé>`. Les mêmes garde-fous que l'interface (jeton, pages locales seulement pour un POST). Un changement du fichier est pris sans redémarrer.

## Brancher

Quand l'utilisateur dit « branche le plugin interface », ou à l'installation (la skill `installation` la propose, oui par défaut).

1. **Node.** `node --version` doit donner 18 ou plus. Sinon, dis comment installer Node (https://nodejs.org) et arrête-toi là.
2. **Le plugin.** Si `plugins/interface/server.js` manque : `python3 systeme/scripts/plugins.py telecharger interface`. Il prend la dernière version qui comprend le contrat de ton AIOS.
3. **La carte.** `node plugins/interface/refresh/run.mjs` construit le second cerveau.
4. **Toujours allumée.** `python3 plugins/interface/service.py installer` (sous Windows : `python` ou `py`). Un autre AIOS tourne déjà sur cette machine : ajoute `--prefixe` avec le même début de nom que pour ses routines (`--prefixe com.sm4rt.nouveau`). Si le port 50000 est pris ou réservé, l'interface en prend un autre et le script donne l'adresse.
5. **Vérifie.** `python3 plugins/interface/service.py etat` dit « répond » ; ouvre l'adresse : le Bureau s'affiche.
6. Note dans `journal/log.md` : `- AAAA-MM-JJ · plugin interface branché | version <VERSION>, http://localhost:<port>`.

## Débrancher

Quand l'utilisateur dit « débranche le plugin interface ». Ton AIOS continue de marcher : ses fichiers ne bougent pas.

1. `python3 plugins/interface/service.py retirer` arrête l'interface et son démarrage automatique.
2. `python3 systeme/scripts/plugins.py ranger interface` : `plugins/interface/` part dans `archives/plugins/interface/`. Tes réglages restent dans `systeme/interface/os-config.json`.
3. Note dans `journal/log.md` : `- AAAA-MM-JJ · plugin interface débranché`.

## Mettre à jour

`python3 systeme/scripts/plugins.py maj interface` : il demande à GitHub la dernière version de l'interface qui comprend le contrat de ton AIOS, et la pose si elle est plus récente. Pas besoin de mettre le socle à jour. Ce que l'interface a écrit en marchant (la liste `garder` de l'en-tête : ses données, ses journaux, la carte du second cerveau, tes jetons Google) passe d'une version à l'autre. Puis relance-la : `python3 plugins/interface/service.py installer` (ou attends qu'elle redémarre seule).

`plugins.py maj`, sans nom, fait la même chose pour chaque plugin branché, après `git pull socle main`.

**Depuis une interface qui arrivait avec le socle (`interface/`).** La mise à jour du socle du 18 décembre 2026 retire `interface/`. Si `git pull socle main` s'arrête sur des conflits dans `interface/` (des fichiers que ton AIOS avait modifiés : les réglages générés, `os-config.json`), lance `python3 systeme/scripts/plugins.py maj` : il range ce que tu avais changé dans `archives/interface/`, garde tes réglages dans `systeme/interface/os-config.json`, pose le plugin, reprend ses données, puis il te dit de finir la fusion (`git commit --no-edit`). Le service suit : `python3 plugins/interface/service.py installer`.

## Ses guides

`README.md` (le kit), `MODIFS.md` (tout ce qui change par rapport au kit de Jay), `BRAIN.md`, `ROUTINES.md`, `USAGE.md`, `WIRING.md`, `OAUTH.md`, et la skill `skills/agenticos/SKILL.md` pour la modifier ou la réparer.
