/* SM4RT Galaxie and Bulles: the home page, or /orbite/ on its own.
   The workspace by its indexes, in WebGL: two shapes of the same tree (formes.js), drawn by one engine (moteur.js).
   The map: AGENTS.md at the heart, the domains and the top folders around it, the skills and the connectors on two
   outer rings. A click dives into a folder (the camera flies into it); a folder with no sub-folder shows its fiches.
   Four ways back up, all in sight: the big button, the ladder of levels, Escape, and the centre. What you look at
   reads on the right. The server counts the whole tree live (/local/orbite/arbre); this page only draws. */
(() => {
  'use strict';
  const C = window.SM4RTCommun('orbite');
  const { $, embedded, esc, store, api, toast, fmtN, pluriel, taille, dirOf, finder, ligne, tete } = C;
  const S = { noeud: null, fichier: null, fiche: null, bouge: store.get('bouge', !matchMedia('(prefers-reduced-motion: reduce)').matches), forme: C.forme(), donnees: '', charge: 0 };
  const scene = $('scene');
  let M = null;

  /* ---------------------------- going places ---------------------------- */
  function va(n, dir) {
    if (!n) return;
    S.noeud = n; S.fichier = null; S.fiche = null;
    M.aller(n, null);
    dessineGuide(); dessinePanneau(); annonce();
  }
  /* a fiche of the tree: its level, the camera on it, the panel reads it */
  async function choisir(f) {
    const n = M.niveauDuFichier(f);
    if (n !== S.noeud) { S.noeud = n; dessineGuide(); annonce(); }
    S.fichier = f; S.fiche = null;
    M.aller(n, f);
    dessinePanneau();
    const d = await C.fiche(f.chemin);
    if (S.fichier !== f) return;
    if (d.error) { toast(d.error, 'mal'); return lache(); }
    S.fiche = d; dessinePanneau();
  }
  function lache() { S.fichier = null; S.fiche = null; M.choisir(null); dessinePanneau(); }
  /* up: a chosen fiche first goes back to its list, then the level goes up one */
  function monter() {
    if (S.fichier) return lache();
    if (S.noeud && S.noeud.parent) va(S.noeud.parent);
  }
  /* the address keeps the level: the shell writes it in its own address, the page alone in its own */
  const vrai = n => n.racine ? n.parent : n;
  function annonce() {
    const n = S.noeud, c = n ? vrai(n).c : '';
    const h = c ? 'orbite/' + c + (n.racine ? '?fichiers' : '') : '';
    if (embedded) parent.postMessage({ type: 'orbite-copy-chemin', hash: h }, '*');
    else history.replaceState(null, '', h ? '#' + h : location.pathname);
  }
  function lisAdresse(h) {
    let s = ''; try { s = decodeURIComponent(String(h || '').replace(/^#/, '')); } catch (_) { }
    const m = /^orbite\/(.*?)(\?fichiers)?$/.exec(s);
    return m ? { chemin: m[1], fichiers: !!m[2] } : { chemin: '', fichiers: false };
  }
  const dossier = (chemin, fichiers) => { const n = M.noeud(chemin || ''); if (!n || n.type !== 'dossier') return null; return fichiers && n.pseudo ? n.pseudo : n; };
  /* a file of the workspace, from a search or a link: the fiche when the tree has it, else its folder and the panel */
  async function ouvreFichier(chemin) {
    const f = M.noeud(chemin);
    if (f && f.type === 'fichier') return choisir(f);
    let d = null; for (let c = dirOf(chemin); c && !d; c = dirOf(c)) d = dossier(c, true);
    va(d || M.racine);
    const r = await C.fiche(chemin);
    if (r.error) return toast(r.error, 'mal');
    S.fiche = r; S.fichier = { chemin, horsArbre: true }; dessinePanneau();
  }
  function vide(titre, texte) { $('vide').hidden = false; $('vide-titre').textContent = titre; $('vide-texte').innerHTML = texte || ''; }

  /* ---------------------------- the guide: back up, the levels, the legend ---------------------------- */
  const feuille = n => !n.k.length;
  function dessineGuide() {
    const n = S.noeud, fil = M.ancetres(n), parentN = n.parent, carte = n === M.racine, bulles = S.forme === 'bulles';
    $('monter').hidden = !parentN;
    if (parentN) $('monter-texte').textContent = 'Revenir à ' + (parentN === M.racine ? 'la carte' : parentN.n);
    $('niveau-nom').textContent = 'Niveau ' + fil.length + ' · ' + (carte ? 'la carte' : feuille(n) ? 'ses fiches' : 'un dossier');
    $('niveau-titre').textContent = carte ? 'Ton AIOS, par ses index' : n.racine ? n.parent.n + ' : les fiches à la racine' : n.n + (feuille(n) ? ' : ses fiches' : ' : ses dossiers');
    const quoi = bulles ? 'une bulle' : 'une galaxie';
    $('niveau-aide').textContent = carte ? 'Glisse pour tourner, molette pour zoomer. Clique ' + quoi + ' pour y entrer.'
      : feuille(n) ? (n.f.length > 12 ? 'Les 12 plus récentes sont nommées. ' : '') + 'Clique une fiche pour la lire à droite.'
      : 'Clique ' + quoi + ' pour y entrer, ou le centre pour remonter.';
    $('echelle').innerHTML = fil.map((x, i) => {
      const ici = i === fil.length - 1;
      return `<button type="button" data-chemin="${esc(x.c)}"${ici ? ' aria-current="step"' : ''} style="color:${ici ? '#E6F1EF' : '#9DB0AC'}"><span class="pt" aria-hidden="true"><i style="color:${i === 0 ? '#F2FBF9' : x.col}"></i></span><span class="num">${i + 1}</span>${esc(i === 0 ? 'La carte' : x.racine ? 'fiches à la racine' : x.n)}</button>`;
    }).join('');
    const corps = bulles ? (carte ? 'bulle = domaine ou dossier' : feuille(n) ? 'gemme = fiche' : 'bulle = dossier · on voit dedans avant d’entrer')
      : (carte ? 'galaxie = domaine ou dossier' : feuille(n) ? 'planète = fiche récente · ceinture = les autres' : 'galaxie = dossier · étoile = dossier sans sous-dossier');
    $('legende').innerHTML = (carte ? M.racine.k.filter(e => e.domaine).map(e => `<span><i style="background:${e.col};box-shadow:0 0 6px ${e.col}"></i>${esc(e.n)}</span>`).join('') : '')
      + `<span class="aide">· ${corps} · la taille suit le poids${carte ? ' · point gris = skill · point bleu = connecteur' : ''}</span>`;
  }

  /* ---------------------------- the panel ---------------------------- */
  function chiffres(n) {
    const m = M.mesureActuelle, tot = M.racine.w[m];
    const part = n === M.racine ? '' : `<div class="p-part"><b>${M.pct(n.w[m], tot)}</b><span>de l’AIOS</span></div>`;
    return `<div class="p-chiffres" role="group" aria-label="Le poids">${M.MESURES.map((x, i) => `<button type="button" data-mesure="${i}" aria-pressed="${i === m}" title="La taille suit ${i ? 'les fiches touchées depuis 7 jours' : 'le nombre de fiches'}"><b>${fmtN(n.w[i])}</b><span>${esc(x.nom.toLowerCase())}</span></button>`).join('')}${part}</div>`;
  }
  const sousDossier = e => e.d || (e.racine ? 'Les fiches posées à la racine du dossier' : e.k.length ? pluriel(e.k.length, 'sous-dossier', 'sous-dossiers') : 'Pas de sous-dossier');
  function dessinePanneau() {
    const n = S.noeud, p = $('panneau'); if (!n) return;
    if (S.fiche) return C.dessineFiche(p, S.fiche, n.col);
    const grand = document.body.classList.contains('grand'), m = M.mesureActuelle;
    const tri = M.enfants(n).slice().sort((a, b) => b.w[m] - a.w[m] || b.w[0] - a.w[0]);
    const lignes = (titre, liste) => `<div class="p-liste"><span class="etiquette">${titre}</span>${liste.map(e => ligne({ nom: e.racine ? 'fiches à la racine' : e.n, sous: sousDossier(e), n: fmtN(e.w[m]), couleur: e.col, attr: `data-chemin="${esc(e.c)}"` })).join('')}</div>`;
    if (n === M.racine) {
      p.innerHTML = tete('AGENTS.md', 'Ton AIOS', [{ t: 'la carte', c: '#2EE6C9' }, { t: pluriel(n.w[0], 'fiche', 'fiches') }]) + chiffres(n)
        + `<p class="p-resume">${pluriel(tri.length, 'domaine ou dossier', 'domaines et dossiers')}, ${fmtN(n.w[0])} fiches. Clique ${S.forme === 'bulles' ? 'une bulle' : 'une galaxie'} pour y entrer : une fiche n’a son nom que dans son dossier.</p>`
        + lignes('Les domaines et les dossiers', tri)
        + `<div class="p-actions"><button type="button" class="btn primaire" data-edit="AGENTS.md">Ouvrir AGENTS.md</button><button type="button" class="btn" data-finder="AGENTS.md">Ouvrir dans ${window.SM4RT_FINDER}</button></div>`;
      return;
    }
    const v = vrai(n), puces = [{ t: v.ro ? 'domaine' : 'dossier', c: n.col }, { t: pluriel(n.w[0], 'fiche', 'fiches') }];
    const actions = `<div class="p-actions">${v.ro ? `<button type="button" class="btn primaire" data-edit="${esc(v.ro)}">Ouvrir le routeur</button>` : v.ix ? `<button type="button" class="btn primaire" data-edit="${esc(v.ix)}">Lire l’index</button>` : ''}<button type="button" class="btn" data-finder="${esc(v.c)}">Ouvrir dans ${window.SM4RT_FINDER}</button></div>`;
    if (!feuille(n)) {
      p.innerHTML = tete(v.ix || v.c + '/', n.n, puces.concat([{ t: pluriel(tri.length, 'dossier', 'dossiers') }])) + chiffres(n)
        + `<p class="p-resume">${esc(n.d || 'Ses fiches sont rangées dans ' + pluriel(tri.length, 'dossier', 'dossiers') + '. Clique un dossier pour y entrer.')}</p>`
        + lignes('Ses dossiers', tri) + actions;
      return;
    }
    const vus = n.f.slice(0, grand ? n.f.length : 8), reste = n.f.length - vus.length;
    p.innerHTML = tete(v.ix || v.c + '/', n.racine ? v.n + ' · à la racine' : n.n, puces) + chiffres(n)
      + `<p class="p-resume">${esc(n.racine ? 'Les fiches posées à la racine du dossier, les plus récentes d’abord.' : n.d || pluriel(n.f.length, 'fiche', 'fiches') + ', les plus récentes d’abord. Clique une fiche pour la lire.')}</p>`
      + `<div class="p-liste"><span class="etiquette">Dans ce dossier</span>${vus.map(f => ligne({ nom: f.n, sous: f.r || f.t || '', n: taille(f.s) + ' · ' + M.ilYa(f.j), couleur: n.col, attr: `data-fichier="${esc(f.chemin)}"` })).join('')}${reste > 0 ? `<span class="p-reste">… et ${reste} autres${grand ? '' : ' (Agrandir pour les voir)'}</span>` : ''}</div>` + actions;
  }
  $('panneau').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const ds = b.dataset;
    if ('grand' in ds) { document.body.classList.toggle('grand'); return dessinePanneau(); }
    if (ds.mesure !== undefined) { M.mesure(Number(ds.mesure)); store.set('mesure', Number(ds.mesure)); return dessinePanneau(); }
    if (ds.chemin !== undefined) return va(M.noeud(ds.chemin));
    if (ds.fichier) { const f = M.noeud(ds.fichier); return f && choisir(f); }
    if (ds.edit) return C.ouvrirFichier(ds.edit);
    if (ds.finder) return finder(ds.finder);
    if ('liste' in ds) return lache();
    if (ds.lien) { if (/\.[a-z0-9]+$/i.test(ds.lien)) return ouvreFichier(ds.lien); const d = dossier(ds.lien); return d ? va(d) : toast('Ce dossier n’a pas de fiche à montrer', 'mal'); }
  });
  /* a row of the list lights its body in the scene, and the other way round */
  $('panneau').addEventListener('pointerover', e => { const b = e.target.closest('[data-chemin],[data-fichier]'); if (b && M) M.survolerNoeud(b.dataset.chemin || b.dataset.fichier); });
  function marqueSurvol(c) {
    $('panneau').querySelectorAll('.p-ligne.survol').forEach(b => b.classList.remove('survol'));
    if (c) { const b = $('panneau').querySelector(`[data-chemin="${CSS.escape(c)}"],[data-fichier="${CSS.escape(c)}"]`); if (b) b.classList.add('survol'); }
  }

  /* ---------------------------- gestures ---------------------------- */
  $('echelle').addEventListener('click', e => {
    const b = e.target.closest('button[data-chemin]'); if (!b || b.getAttribute('aria-current')) return;
    va(M.noeud(b.dataset.chemin));
  });
  $('monter').onclick = monter;
  $('recentrer').onclick = () => M && M.recentrer();
  function marqueMouvement() { $('mouvement').setAttribute('aria-pressed', S.bouge); $('mouvement').textContent = 'Mouvement · ' + (S.bouge ? 'oui' : 'non'); if (M) M.mouvement(S.bouge); }
  $('mouvement').onclick = () => { S.bouge = !S.bouge; store.set('bouge', S.bouge); marqueMouvement(); };
  /* the shape: Galaxie or Bulles, the same tree, the same place */
  function changeForme(f) {
    if (f === S.forme || !M) return;
    S.forme = f; try { localStorage.setItem('sm4rt-orbite:forme', JSON.stringify(f)); } catch (_) { }
    C.marqueBascule('orbite'); M.forme(window.SM4RTFormes[f]); dessineGuide(); dessinePanneau();
  }
  $('bascule').addEventListener('click', e => { const x = e.target.closest('[data-forme]'); if (x && x.dataset.vue === 'orbite') changeForme(x.dataset.forme); });
  addEventListener('storage', e => { if (e.key === 'sm4rt-orbite:forme') changeForme(C.forme()); });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (document.body.classList.contains('grand')) { document.body.classList.remove('grand'); return dessinePanneau(); }
    monter();
  });
  /* fresh data (back on the tab, or Actualiser): drawn again only when something changed */
  async function recharge() {
    const d = await api('/local/orbite/arbre'); S.charge = Date.now();
    if (d.error || !d.racine) return;
    const sig = JSON.stringify(d.racine) + d.skills + d.connecteurs; if (sig === S.donnees) return;
    S.donnees = sig;
    const garde = S.fichier && !S.fichier.horsArbre ? S.fichier.chemin : '';
    S.noeud = M.donnees(d); S.fichier = null; S.fiche = null;
    dessineGuide(); dessinePanneau(); annonce();
    const f = garde && M.noeud(garde); if (f && f.type === 'fichier') choisir(f);
  }
  addEventListener('message', e => {
    if (e.source !== parent || !e.data || e.data.type !== 'orbite-copy' || !M) return;
    const m = e.data;
    if (m.action === 'monter') monter();
    if (m.action === 'ouvrir') { changeForme(C.forme()); if (m.fichier) ouvreFichier(m.fichier); else va(dossier(m.chemin, !!m.fichiers) || M.racine); }
    if (m.action === 'shown') { changeForme(C.forme()); if (Date.now() - S.charge > 30000) recharge(); }
    if (m.action === 'recharge') recharge();
  });

  C.apparence();
  C.bascule('orbite', () => { const n = S.noeud; return n ? { chemin: vrai(n).c, fichiers: !!n.racine } : { chemin: '' }; });
  (async () => {
    marqueMouvement();
    const d = await api('/local/orbite/arbre'); S.charge = Date.now();
    if (d.error || !d.racine) { vide('La carte ne se lit pas', esc(d.error || 'Réponse vide du serveur')); return embedded && parent.postMessage({ type: 'orbite-copy-ready' }, '*'); }
    S.donnees = JSON.stringify(d.racine) + d.skills + d.connecteurs;
    const G = window.GALAXIE3D;
    M = G && window.SM4RTMoteur({ T: G.T, A: G, hote: scene, donnees: d, forme: window.SM4RTFormes[S.forme], mesure: store.get('mesure', 0), mouvement: S.bouge,
      rappels: { dossier: n => va(n), fichier: f => choisir(f), centre: n => n.parent ? monter() : (S.fichier && lache()), vide: () => S.fichier && lache(), survol: marqueSurvol } });
    if (!M) { vide('Cet appareil n’affiche pas la 3D', 'Il faut WebGL. L’onglet Disque montre les mêmes dossiers, à plat.'); return embedded && parent.postMessage({ type: 'orbite-copy-ready' }, '*'); }
    if (!d.racine.k.length) vide('Aucun domaine pour l’instant', 'Les domaines se règlent dans <code>systeme/metadonnees.md</code>. La skill <code>installation</code> les crée avec toi.');
    const a = lisAdresse(location.hash);
    va(dossier(a.chemin, a.fichiers) || M.racine);
    if (embedded) parent.postMessage({ type: 'orbite-copy-ready' }, '*');
  })();
})();
