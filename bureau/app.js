/* SM4RT Bureau: the home page (/bureau/, and / with "accueil": "bureau" in os-config.json), the one screen of what waits
   for you and of what was done. Read from three routes, in this order on the page:
   1. « À toi de jouer » (/local/outbox and /local/bureau): the fiches of the Outbox themselves, the oldest first, each with
      « Valider », which does what the Outbox page does (POST /local/outbox/valider: its type's end status; the file it made wait in outbox/ joins it);
      then the questions of the tidying, the comments left on fiches, and the routines whose last line says something
      waits for an answer (/local/fil). The Outbox page stays, for the whole list.
   2. The work under way (/local/bureau): the projects with their next step, and the fiches not validated yet (touched in
      the last 7 days, the rest behind « Voir tout »), grouped by project; the ones waiting in the Outbox are above.
   3. « Ce qui s'est fait » (/local/fil): what was produced in the last 24 h, 3 days or 7 days, newest first, by day, a dot
      a line (with you, by a routine, a routine that produced something, a failure), with the health of the AIOS on one line.
   4. Folded at the bottom: the latest point du jour, written each night, and the open points of the active projects.
   A fiche opens above the page (assets/calque.js); closing it reloads the page. The period stays in this browser. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('fr-FR');
  const pluriel = (n, un, plusieurs) => nf.format(n) + ' ' + (n > 1 ? plusieurs : un);
  const dateDe = key => { const [y, m, d] = String(key).split('-').map(Number); return new Date(y, m - 1, d); };
  const jour = key => dateDe(key).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const heure = ms => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const store = {
    get(k, d) { try { const v = localStorage.getItem('sm4rt-bureau:' + k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem('sm4rt-bureau:' + k, JSON.stringify(v)); } catch (_) { } },
  };
  const RECENT = 7, CARTES = 6, PAGE_FIL = 30;
  const S = { b: null, o: null, f: null, tout: false, heures: store.get('heures', 72), genre: '', vus: PAGE_FIL };
  if (![24, 72, 168].includes(S.heures)) S.heures = 72;
  const aujourdhui = () => (S.b && S.b.aujourdhui) || (S.o && S.o.aujourdhui) || new Date().toISOString().slice(0, 10);
  const joursDepuis = key => Math.max(0, Math.round((dateDe(aujourdhui()) - dateDe(key)) / 864e5));
  const ilya = key => { const j = joursDepuis(key); return j === 0 ? 'aujourd’hui' : j === 1 ? 'hier' : 'il y a ' + j + ' j'; };
  const QUOI = [[/\.(png|jpe?g|gif|webp|svg|avif)$/i, 'l’image'], [/\.pdf$/i, 'le PDF'], [/\.html?$/i, 'la page'], [/\.(mp4|mov|webm|m4v)$/i, 'la vidéo'], [/\.(mp3|wav|m4a)$/i, 'le son']];
  const quoi = nom => (QUOI.find(([r]) => r.test(nom)) || [0, 'le fichier'])[1];
  const GLYPHES = { pdf: 'PDF', image: 'IMG', video: 'VID', son: 'SON', page: '</>', tableur: 'TAB', document: 'DOC', texte: 'MD' };

  /* ---------------------------- server ---------------------------- */
  async function api(url, opts) {
    try {
      const r = await fetch(url, { cache: 'no-store', ...opts });
      let d = {}; try { d = await r.json(); } catch (_) { d = { error: 'Réponse illisible du serveur (' + r.status + ')' }; }
      return r.ok || d.error ? d : { error: 'HTTP ' + r.status };
    } catch (e) { return { error: 'L’OS ne répond pas. Tourne-t-il (node server.js) ?' }; }
  }
  function toast(text, kind = '') {
    const t = $('toast'); t.textContent = text; t.className = 'on ' + kind;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.className = kind, kind === 'mal' ? 6000 : 2800);
  }

  /* ---------------------------- opening things ---------------------------- */
  /* the file beside a fiche, opened in a new tab (fetched with the page's token, if any) */
  async function ouvrirBrut(chemin, b) {
    const w = window.open('', '_blank');
    try {
      const r = await fetch('/local/files/raw?path=' + encodeURIComponent(chemin), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const u = URL.createObjectURL(await r.blob());
      if (w) w.location.href = u; else location.href = u;
    } catch (e) { if (w) w.close(); b.textContent = 'Fichier introuvable'; b.disabled = true; }
  }
  const ouvrir = chemin => { if (chemin) window.SM4RTCalque.ouvrir(chemin, charge); };
  /* a link of a file, read from the file's own folder: a fiche opens above the page, an address opens as it is */
  function cible(href, depuis) {
    if (!href || /^[a-z]+:/i.test(href) || href.startsWith('#')) return null;
    let h = href.split('#')[0]; try { h = decodeURIComponent(h); } catch (_) { }
    if (h.startsWith('/')) return h.slice(1);
    const parts = depuis.split('/').slice(0, -1);
    for (const p of h.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
    return parts.join('/');
  }
  function rendu(el, texte, depuis) {
    el.innerHTML = window.marked ? marked.parse(texte) : '<pre>' + esc(texte) + '</pre>';
    el.querySelectorAll('a[href]').forEach(a => {
      const c = cible(a.getAttribute('href'), depuis);
      if (c) { a.dataset.chemin = c; a.removeAttribute('href'); a.setAttribute('role', 'link'); a.tabIndex = 0; } else { a.target = '_blank'; a.rel = 'noopener'; }
    });
    /* the heading of each project in the open points is its file: it opens too */
    el.querySelectorAll('h3').forEach(h => { const t = h.textContent.trim(); if (/^[\w./-]+\.md$/.test(t)) h.innerHTML = `<a role="link" tabindex="0" data-chemin="${esc(t)}">${esc(t.replace(/^projets\//, '').replace(/\.md$/, ''))}</a>`; });
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-chemin]'); if (a) { e.preventDefault(); ouvrir(a.dataset.chemin); return; }
    const b = e.target.closest('[data-brut]'); if (b && !b.disabled) { e.preventDefault(); ouvrirBrut(b.dataset.brut, b); return; }
    const l = e.target.closest('[data-lien]'); if (l) { e.preventDefault(); location.href = l.dataset.lien; }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.chemin) ouvrir(e.target.dataset.chemin); });

  /* ---------------------------- 1. À toi de jouer ---------------------------- */
  function carte(e) {
    const c = e.cible, pr = e.projet && S.o.projets ? S.o.projets[e.projet] : null, j = joursDepuis(e.depuis);
    const voir = c && !c.lourd && c.chemin ? `<button type="button" class="btn discret petit" data-brut="${esc(c.chemin)}">Voir ${esc(quoi(c.nom))}</button>`
      : c && c.lourd ? `<span class="aide">${esc(c.nom)} · fichier lourd, sur l’ordinateur</span>` : '';
    return `<li class="carte" data-p="${esc(e.p)}">
      <span class="ico ${esc(e.sorte)}" aria-hidden="true">${esc(GLYPHES[e.sorte] || 'MD')}</span>
      <div class="carte-corps">
        <div class="carte-l1"><button type="button" class="carte-titre" data-chemin="${esc(e.p)}">${esc(e.titre)}</button></div>
        ${e.resume ? `<p class="carte-resume">${esc(e.resume)}</p>` : ''}
        <div class="carte-meta">${e.type ? `<span class="puce">${esc(e.type)}</span>` : ''}${pr ? `<button type="button" class="puce projet" data-lien="/projets/#${esc(encodeURIComponent(pr.path))}">${esc(pr.titre)}</button>` : ''}<span class="quand${j >= 3 ? ' vieux' : ''}" title="${j >= 3 ? 'Après 3 jours, la nuit le valide seule, marqué « non lu »' : ''}">${j === 0 ? 'arrivé aujourd’hui' : j === 1 ? 'depuis hier' : 'depuis ' + j + ' jours'}</span></div>
      </div>
      <div class="gestes">${voir}<button type="button" class="btn discret petit" data-chemin="${esc(e.p)}">Ouvrir</button><button type="button" class="valider" data-valider="${esc(e.p)}">✓ Valider</button></div>
    </li>`;
  }
  function appel(n, texte, detail, attr) {
    return `<li><button type="button" class="appel" ${attr}><b>${nf.format(n)}</b><span>${esc(texte)}${detail ? `<small>${esc(detail)}</small>` : ''}</span><span class="fleche" aria-hidden="true">→</span></button></li>`;
  }
  function agir() {
    const entrees = ((S.o && S.o.entrees) || []).slice().sort((a, b) => String(a.depuis).localeCompare(String(b.depuis)));
    const b = S.b || {}, c = b.commentaires || [], q = b.questions || 0, routines = (S.f && S.f.tableau && S.f.tableau.attente) || [];
    $('cartes').innerHTML = entrees.slice(0, CARTES).map(carte).join('');
    const reste = entrees.length - CARTES, plus = $('cartes-plus');
    plus.hidden = reste <= 0;
    if (reste > 0) plus.innerHTML = `<a href="/outbox/">Et ${pluriel(reste, 'autre fichier', 'autres fichiers')} à valider, dans l’Outbox →</a>`;
    const l = [];
    if (q) l.push(appel(q, q > 1 ? 'questions du rangement attendent ta réponse' : 'question du rangement attend ta réponse', '', 'data-chemin="systeme/bureau/questions.md"'));
    if (c.length) l.push(appel(c.length, c.length > 1 ? 'commentaires laissés sur tes fiches' : 'commentaire laissé sur une fiche', c.length === 1 && c[0].fiche ? c[0].fiche.split('/').pop().replace(/\.md$/, '') : '',
      `data-lien="/fichiers/${c.length === 1 && c[0].fiche ? '?f=' + esc(encodeURIComponent(c[0].fiche)) : ''}"`));
    for (const r of routines) l.push(appel(r.n, r.texte, r.detail, 'data-lien="/routines/"'));
    $('appels').innerHTML = l.join('');
    const n = entrees.length + q + c.length + routines.reduce((a, r) => a + r.n, 0);
    $('agir-n').hidden = !n; $('agir-n').textContent = nf.format(n);
    $('agir-vide').hidden = !!(entrees.length || l.length);
    $('agir').classList.toggle('au-calme', !n);
    return n;
  }
  /* « Valider »: the card leaves, the Outbox loses it, the page reloads what it touched */
  let occupe = false;
  $('cartes').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-valider]'); if (!b || occupe) return;
    const li = b.closest('.carte'), p = b.dataset.valider;
    occupe = true; b.disabled = true; b.textContent = '…';
    const r = await api('/local/outbox/valider', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chemins: [p] }) });
    occupe = false;
    if (r.error) { toast(r.error, 'mal'); b.disabled = false; b.textContent = '✓ Valider'; return; }
    const fait = (r.chemins || []).includes(p);
    toast(fait ? 'Validé : ' + (li.querySelector('.carte-titre') || {}).textContent + ((r.ramenes || []).length ? ' ; son fichier a rejoint sa fiche' : '') : 'Déjà validé ailleurs');
    if ((r.restes || []).length) toast(r.restes[0], 'mal');
    li.classList.add('part');
    setTimeout(() => charge().then(chargeFil), 320);
  });

  /* ---------------------------- 2. The work under way ---------------------------- */
  function projets() {
    /* « Tes projets » vient du plugin projets : sans lui (projets: null), la partie ne s'affiche pas, et les suivantes remontent */
    const d = S.b, sans = !Array.isArray(d.projets);
    $('projets').hidden = sans;
    let n = 0; document.querySelectorAll('.temps-tete .num').forEach(b => { if (!b.closest('[hidden]')) b.textContent = String(++n).padStart(2, '0'); });
    if (sans) return;
    const l = d.projets, ul = $('projets-liste');
    $('projets-n').hidden = !l.length; $('projets-n').textContent = nf.format(l.length);
    ul.innerHTML = l.length ? l.map(p => `<li class="ligne"><button type="button" class="titre" data-chemin="${esc(p.chemin)}">${esc(p.titre)}</button>${p.echeance ? `<span class="puce">pour le ${esc(dateDe(p.echeance).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))}</span>` : ''}${p.maj ? `<span class="quand">${esc(ilya(p.maj))}</span>` : ''}${p.prochaine ? `<span class="sous"><span class="fleche" aria-hidden="true">→</span> ${esc(p.prochaine)}</span>` : ''}</li>`).join('')
      : '<li class="vide">Aucun projet en cours.</li>';
    const pa = $('projets-pause'); pa.hidden = !d.enPause; pa.textContent = d.enPause ? `Et ${pluriel(d.enPause, 'projet', 'projets')} en pause, dans l’onglet Projets.` : '';
  }
  function ligneFiche(f) {
    const c = f.cible, ext = c ? (c.lourd ? `<span class="aide">+ ${esc(c.nom)} (fichier lourd, sur l’ordinateur)</span>` : `<button type="button" class="ouvrir-fichier" data-brut="${esc(c.chemin)}">Ouvrir ${esc(quoi(c.nom))}</button>`) : '';
    return `<li class="ligne"><button type="button" class="titre" data-chemin="${esc(f.p)}">${esc(f.titre)}</button><span class="puce">${esc(f.type)}</span>${ext}<span class="quand">${esc(ilya(f.maj))}</span>${f.resume ? `<span class="sous">${esc(f.resume)}</span>` : ''}</li>`;
  }
  function enCours() {
    const d = S.b, dehors = new Set(((S.o && S.o.entrees) || []).map(e => e.p));
    const l = (d.enCours || []).filter(f => !dehors.has(f.p) && f.statut !== 'a-valider');
    const lim = new Date(dateDe(d.aujourdhui) - RECENT * 864e5), recents = l.filter(f => dateDe(f.maj) >= lim);
    const vus = S.tout ? l : recents, groupes = new Map();
    for (const f of vus) { const k = f.projet || ''; if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(f); }
    const ordre = [...groupes.keys()].sort((a, b) => (a === '') - (b === '') || (groupes.get(b)[0].maj).localeCompare(groupes.get(a)[0].maj));
    const pr = new Map((d.projets || []).map(p => [p.slug, p.chemin]));
    $('encours-n').hidden = !l.length; $('encours-n').textContent = nf.format(l.length);
    $('encours-aide').textContent = l.length ? (S.tout ? 'Tout ce qui n’est pas validé' : `Touché ces ${RECENT} derniers jours`) : '';
    $('encours-liste').innerHTML = !vus.length ? `<p class="vide">${l.length ? `Rien de touché ces ${RECENT} derniers jours.` : 'Rien en chantier : tout est validé et rangé.'}</p>`
      : ordre.map(k => { const g = groupes.get(k), titre = k ? g[0].projetTitre : 'Sans projet';
        return `<div class="groupe"><h3>${k && pr.get(k) ? `<button type="button" data-chemin="${esc(pr.get(k))}">${esc(titre)}</button>` : esc(titre)} · ${g.length}</h3><ul class="lignes">${g.map(ligneFiche).join('')}</ul></div>`; }).join('');
    const reste = l.length - recents.length, b = $('encours-tout');
    b.hidden = !reste; b.textContent = S.tout ? `Seulement les ${RECENT} derniers jours` : `Voir tout (${reste} de plus)`;
  }
  $('encours-tout').onclick = () => { S.tout = !S.tout; enCours(); };

  /* ---------------------------- 3. Ce qui s'est fait ---------------------------- */
  const el = (tag, cls, texte) => { const e = document.createElement(tag); if (cls) e.className = cls; if (texte !== undefined) e.textContent = texte; return e; };
  const cleJour = ms => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function nomJour(ms) {
    const k = cleJour(ms), date = new Date(ms).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    if (k === cleJour(Date.now())) return 'Aujourd’hui · ' + date;
    if (k === cleJour(Date.now() - 864e5)) return 'Hier · ' + date;
    return date;
  }
  const duree = s => s < 60 ? s + ' s' : Math.round(s / 60) + ' min';
  function p(...parts) { const e = el('p'); e.append(...parts); return e; }
  function details(i) {
    const d = el('div', 'd');
    if (i.genre === 'fiche') {
      if (i.resume) d.append(p(i.resume));
      if (i.n > 1) { d.append(p('Avec, dans le même dossier :')); const ul = el('ul'); for (const t of i.titres.slice(1, 12)) ul.append(el('li', '', t)); if (i.titres.length > 12) ul.append(el('li', '', `et ${nf.format(i.titres.length - 12)} de plus`)); d.append(ul); }
      if (i.sorte === 'manuel') {
        const parts = [];
        if (i.skills && i.skills.length) { parts.push('Skills de la session : '); i.skills.forEach((s, k) => { if (k) parts.push(', '); parts.push(el('code', '', s)); }); parts.push('.'); }
        else parts.push('Aucune skill relevée.');
        if (i.session) parts.push(` Session « ${i.session} ».`);
        d.append(p(...parts));
      }
      d.append(p(i.sorte === 'manuel' ? 'Écrit avec toi, en session.' : 'Écrit par une routine.', i.type ? ` Type : ${i.type}.` : '', i.statut ? ` Statut : ${i.statut}.` : ''));
      const o = el('a', '', 'Ouvrir la fiche'); o.dataset.chemin = i.p; o.setAttribute('role', 'link'); o.tabIndex = 0;
      d.append(p(el('code', '', i.p), ' · ', o));
    } else {
      d.append(p(...(i.skill ? ['Skill : ', el('code', '', i.skill), '.'] : ['Sans skill : une commande lancée directement.'])));
      const ou = i.ou ? `Sur le ${i.ou}, ` : '';
      d.append(p(i.sorte === 'plante' ? `A planté (code ${i.code})${i.ou ? ', sur le ' + i.ou : ''}, après ${duree(i.duree)}.` : `${ou}en ${duree(i.duree)}${i.cout ? ', ' + i.cout.toFixed(2).replace('.', ',') + ' $ au tarif API' : ''}.`));
      if (i.sortie && i.sortie.length) { d.append(p('La fin de sa sortie :')); d.append(el('pre', '', i.sortie.join('\n'))); }
      const a = el('a', '', 'Ouvrir dans Routines'); a.href = '/routines/'; d.append(p(a));
    }
    return d;
  }
  function ligneFil(i) {
    const li = el('li'), det = el('details'), s = el('summary');
    s.append(el('span', 'h', heure(i.m)), el('i', 'pt ' + i.sorte));
    const t = el('span', 't', i.titre);
    if (i.genre === 'fiche' && i.n > 1) t.append(el('small', '', `et ${nf.format(i.n - 1)} autre${i.n > 2 ? 's' : ''}`));
    s.append(t); det.append(s);
    det.addEventListener('toggle', () => { if (det.open && !det.querySelector('.d')) det.append(details(i)); });
    li.append(det);
    return li;
  }
  function sante() {
    const T = S.f && S.f.tableau && S.f.tableau.sante, z = $('sante');
    z.hidden = !T; if (!T) return;
    const morceaux = [];
    const pt = cls => `<i class="pt ${cls}"></i>`;
    morceaux.push(`${pt(T.plantes24 ? 'plante' : 'ok')}${pluriel(T.passages24, 'passage', 'passages')} de routine en 24 h${T.plantes24 ? `, <b class="mal">${pluriel(T.plantes24, 'planté', 'plantés')}</b>` : ', aucun planté'}`);
    if (T.prochaine) morceaux.push(`prochaine : ${esc(T.prochaine.nom)} à ${heure(T.prochaine.t).replace(':', ' h ')}`);
    morceaux.push(T.sauvegarde ? `sauvegarde OK ${cleJour(T.sauvegarde.t) === cleJour(Date.now()) ? 'à ' + heure(T.sauvegarde.t).replace(':', ' h ') : 'le ' + new Date(T.sauvegarde.t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : T.sauvegardeEnPlace === false ? 'sauvegarde de nuit pas encore en place' : '<b class="mal">aucune sauvegarde en 8 jours</b>');
    if (T.nonEnregistres) morceaux.push(pluriel(T.nonEnregistres, 'fichier pas enregistré', 'fichiers pas enregistrés'));
    if (T.alertes) morceaux.push(`<b class="attention">${pluriel(T.alertes.n, 'alerte', 'alertes')}</b> du vérificateur`);
    z.innerHTML = morceaux.join('<span class="sep" aria-hidden="true">·</span>');
  }
  function dessineFil() {
    document.querySelectorAll('#periode button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.h === S.heures)));
    document.querySelectorAll('#genre button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.g === S.genre)));
    const fil = $('fil'), plus = $('fil-plus'); plus.hidden = true;
    if (!S.f) return;
    if (S.f.error) { fil.replaceChildren(el('p', 'vide', 'Le fil ne se lit pas : ' + S.f.error)); return; }
    const tous = S.f.items || [], n = s => tous.filter(i => i.sorte === s).reduce((a, i) => a + (i.n || 1), 0);
    $('n-tout').textContent = nf.format(['manuel', 'auto', 'ok', 'plante'].reduce((a, s) => a + n(s), 0));
    for (const s of ['manuel', 'auto', 'ok', 'plante']) $('n-' + s).textContent = nf.format(n(s));
    const liste = tous.filter(i => !S.genre || i.sorte === S.genre);
    if (!liste.length) { fil.replaceChildren(el('p', 'vide', `Rien sur cette période.${S.heures < 168 ? ' Essaie 7 jours.' : ''}`)); return; }
    const noeuds = []; let j = '', ol = null;
    for (const i of liste.slice(0, S.vus)) {
      const nj = nomJour(i.m);
      if (nj !== j) { noeuds.push(el('div', 'jour', nj)); ol = el('ol', 'frise'); noeuds.push(ol); j = nj; }
      ol.append(ligneFil(i));
    }
    fil.replaceChildren(...noeuds);
    const reste = liste.length - S.vus;
    plus.hidden = reste <= 0; plus.textContent = `Voir plus (${nf.format(reste)} de plus)`;
  }
  let relire = null;
  async function chargeFil() {
    S.f = await api('/local/fil?heures=' + S.heures);
    sante(); dessineFil(); haut();
    /* the session logs are read in the background at the first pass: read again once when that is done */
    clearTimeout(relire);
    if (!S.f.error && S.f.sessionsLues === false) relire = setTimeout(chargeFil, 8000);
  }
  document.querySelectorAll('#periode button').forEach(b => b.addEventListener('click', () => { S.heures = +b.dataset.h; store.set('heures', S.heures); S.vus = PAGE_FIL; chargeFil(); }));
  document.querySelectorAll('#genre button').forEach(b => b.addEventListener('click', () => { S.genre = b.dataset.g; S.vus = PAGE_FIL; dessineFil(); }));
  $('fil-plus').onclick = () => { S.vus += 50; dessineFil(); };

  /* ---------------------------- 4. The point du jour, the open points ---------------------------- */
  function plis() {
    const d = S.b, p = d.point;
    $('point-titre').textContent = p ? 'Le point du jour · ' + dateDe(p.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : 'Le point du jour';
    $('avis').textContent = !p ? 'Pas encore écrit' : p.date !== d.aujourdhui ? 'Pas encore de point aujourd’hui : celui du ' + jour(p.date) : 'Écrit cette nuit';
    $('point-ouvrir').hidden = !p; $('point-ouvrir').onclick = () => ouvrir(p && p.chemin);
    if (p) rendu($('point-corps'), p.texte, p.chemin);
    else $('point-corps').innerHTML = '<p class="vide">Pas encore de point du jour. Le rangement l’écrit chaque nuit dans <code>systeme/bureau/points/</code>.</p>';
    const po = d.pointsOuverts || {};
    $('ouverts-aide').textContent = po.projets ? pluriel(po.projets, 'projet actif', 'projets actifs') : 'Aucun';
    $('ouverts-ouvrir').hidden = !po.texte; $('ouverts-ouvrir').onclick = () => ouvrir(po.chemin);
    if (po.texte) rendu($('ouverts-corps'), po.texte, po.chemin);
    else $('ouverts-corps').innerHTML = '<p class="vide">Aucun point ouvert sur un projet actif.</p>';
  }

  /* ---------------------------- the page ---------------------------- */
  function haut() {
    if (!S.b) return;
    const n = agir(), date = jour(S.b.aujourdhui).replace(/^./, c => c.toUpperCase());
    $('sous').textContent = n ? `${date}. ${pluriel(n, 'chose t’attend', 'choses t’attendent')}, puis ce qui s’est fait.` : `${date}. Rien ne t’attend : voici ce qui s’est fait.`;
  }
  function dessine() { projets(); haut(); enCours(); plis(); }
  async function charge() {
    const [b, o] = await Promise.all([api('/local/bureau'), api('/local/outbox')]);
    if (b.error) { $('sous').textContent = b.error; return; }
    S.b = b; S.o = o.error ? { entrees: [], projets: {} } : o;
    if (o.error) toast('L’Outbox ne se lit pas : ' + o.error, 'mal');
    dispatchEvent(new CustomEvent('sm4rt:outbox', { detail: S.o.entrees.length }));
    dessine();
  }
  let frais = 0;
  function rafraichit() {
    if (Date.now() - frais < 4000) return;
    frais = Date.now(); charge().then(chargeFil);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.b) rafraichit(); });
  dessineFil();
  frais = Date.now();
  charge().then(chargeFil);
})();
