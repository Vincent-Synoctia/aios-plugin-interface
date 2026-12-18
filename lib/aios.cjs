/* AIOS: what ties this interface to the AIOS it serves, in one place.
   The interface is a plugin of the AIOS (plugins/interface/). It finds the AIOS by config/workspace.json "root"
   ("../..": the folder that holds plugins/), reads its settings there (systeme/interface/os-config.json, laid over
   this folder's os-config.json, which keeps the defaults), checks that the AIOS speaks the formats it knows
   (systeme/contrat.json, "contrat", against "contrat" in this folder's PLUGIN.md), and writes the four files the kit
   reads from the AIOS's own tables (config/departments.json, config/apps.json, config/workspace.json,
   snapshots/routines.json). Before the interface left the socle (2026-12-18), systeme/scripts/index.py wrote them. */
'use strict';
const fs = require('fs');
const path = require('path');

const KIT = path.resolve(__dirname, '..');
const readText = f => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };

/* the AIOS: config/workspace.json "root", absolute or relative to this folder; null when it is not a folder */
function racine() {
  const raw = String(readJSON(path.join(KIT, 'config', 'workspace.json'), {}).root || '').trim();
  if (!raw) return null;
  const abs = path.resolve(KIT, raw);
  try { return fs.statSync(abs).isDirectory() ? abs : null; } catch (_) { return null; }
}

/* the settings: this folder's os-config.json (the defaults, replaced at each update), then the AIOS's
   systeme/interface/os-config.json (yours, kept and saved with your files) over it, key by key */
const REGLAGES_REL = 'systeme/interface/os-config.json';
function reglages() {
  const base = readJSON(path.join(KIT, 'os-config.json'), {});
  const r = racine(), perso = r ? readJSON(path.join(r, ...REGLAGES_REL.split('/')), null) : null;
  if (!perso || typeof perso !== 'object') return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(perso)) {
    if (k.startsWith('_')) continue;
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) ? { ...base[k], ...v } : v;
  }
  return out;
}

/* the contract: the formats this interface knows (PLUGIN.md, "contrat: 1" or "contrat: 1-2"), and the one the AIOS
   announces (systeme/contrat.json). An AIOS without the file predates the contract: the interface says so. */
function contratAttendu() {
  const m = /^contrat:\s*(\d+)(?:\s*-\s*(\d+))?\s*$/m.exec(readText(path.join(KIT, 'PLUGIN.md')).split(/^---\s*$/m)[1] || '');
  return m ? [+m[1], +(m[2] || m[1])] : [1, 1];
}
/* read again only when systeme/contrat.json changes: a socle update that raises the number is seen at once */
let CONTRAT_LU = null;
function contrat() {
  const r = racine(), f = r ? path.join(r, 'systeme', 'contrat.json') : '';
  let cle = 'absent';
  try { const st = fs.statSync(f); cle = f + ':' + st.mtimeMs + ':' + st.size; } catch (_) { }
  if (CONTRAT_LU && CONTRAT_LU.cle === cle) return CONTRAT_LU.val;
  const [min, max] = contratAttendu();
  const annonce = cle !== 'absent' ? readJSON(f, {}).contrat : undefined;
  const n = Number.isInteger(annonce) ? annonce : null;
  const val = { min, max, aios: n, ok: n !== null && n >= min && n <= max };
  CONTRAT_LU = { cle, val };
  return val;
}

/* ---- the four files the kit reads, from the AIOS's tables (the same reading as systeme/scripts/index.py did) ---- */
const COULEURS = ['#00bcd4', '#e040fb', '#fdd835', '#43a047', '#f44336', '#ec407a', '#26a69a', '#8d6e63'];
const ICONES = ['pen', 'people', 'build', 'data', 'pulse', 'book', 'visual', 'clock', 'api'];
const COUCHES = [
  { key: 'A', label: 'Applications', color: '#3f8fd4', shape: 'hex', blurb: 'Serveurs MCP, CLI et API que ton agent peut joindre' },
  { key: 'R', label: 'Routines', color: '#d99a1f', shape: 'ringdot', blurb: 'Automatisations planifiées, qui tournent sans qu’on les demande' },
  { key: 'M', label: 'Mémoire', color: '#9a66e0', shape: 'chip', blurb: 'Chaque fichier de contexte, regroupé par domaine' },
  { key: 'S', label: 'Skills', color: '#ff6b1a', shape: 'diamond', blurb: 'Ce que ton agent peut lancer à la demande' },
];
const cases = l => l.trim().replace(/^\||\|$/g, '').split('|').map(s => s.trim());
const regle = c => /^[-: ]*$/.test(c[0] || '-');
/* the first Markdown table whose first column has this title (tous: every such table, end to end) */
function tableau(texte, premiere, tous = false) {
  const rangs = []; let cols = null, fini = false;
  for (const ligne of texte.split(/\r?\n/)) {
    if (!ligne.startsWith('|')) { if (cols && cols.length && !tous) fini = true; cols = null; if (fini) break; continue; }
    const c = cases(ligne);
    if (!cols) { cols = c[0] === premiere ? c : []; continue; }
    if (cols.length && !regle(c)) rangs.push(Object.fromEntries(cols.map((k, i) => [k, c[i] || ''])));
  }
  return rangs;
}
const sansTiret = s => String(s || '').replace(/^`+|`+$/g, '').replace(/^[—-]+|[—-]+$/g, '');
function entete(f) {
  const L = readText(f).split(/\r?\n/), out = {};
  if (!L.length || L[0].trim() !== '---') return out;
  for (const l of L.slice(1)) {
    if (l.trim() === '---') break;
    if (!l.includes(':') || /^[ \t-]/.test(l)) continue;
    const i = l.indexOf(':'); out[l.slice(0, i).trim()] = l.slice(i + 1).split(' #')[0].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}
function domaines(r) {
  const vus = [];
  for (const x of tableau(readText(path.join(r, 'systeme', 'metadonnees.md')), 'Domaine', true)) {
    const nom = String(x.Domaine || '').replace(/`/g, '').trim();
    if (nom && !nom.startsWith('<') && !vus.includes(nom)) vus.push(nom);
  }
  return vus;
}
function departements(r) {
  const noms = domaines(r), departments = [], pathRules = [];
  noms.forEach((nom, i) => {
    departments.push({ key: nom, label: nom.charAt(0).toUpperCase() + nom.slice(1), color: COULEURS[i % COULEURS.length], icon: nom === 'operations' ? 'coin' : ICONES[i % ICONES.length] });
    pathRules.push({ prefix: `domaines/${nom}/`, dept: nom }, { prefix: `routers/${nom}.md`, dept: nom });
  });
  for (const dossier of ['projets', 'processus']) {
    let fichiers = []; try { fichiers = fs.readdirSync(path.join(r, dossier)).sort(); } catch (_) { }
    for (const f of fichiers) {
      if (!f.endsWith('.md') || f === '_index.md' || f === '_images.md') continue;
      const d = entete(path.join(r, dossier, f)).domaine;
      if (noms.includes(d)) pathRules.push({ prefix: `${dossier}/${f}`, dept: d });
    }
  }
  return { _note: 'Généré par l’interface (lib/aios.cjs) depuis les domaines de systeme/metadonnees.md et l’en-tête des projets et des process : ne pas modifier à la main.',
    departments, layers: COUCHES, projectPrefixes: {}, pathRules, memoryKeywords: [], default: noms.includes('operations') || !noms.length ? 'operations' : noms[0] };
}
function routines(r) {
  const out = [];
  for (const x of tableau(readText(path.join(r, 'systeme', 'routines.md')), 'Routine')) {
    const skill = sansTiret(x.Skill), etat = String(x['État'] || '').toLowerCase(), directe = sansTiret(x.Commande);
    const ro = { id: skill || String(x.Routine).toLowerCase().replace(/ /g, '-'), name: x.Routine, source: 'planificateur',
      desc: [x.Quand || '', skill ? 'skill ' + skill : '', directe ? 'sans IA' : '', x.Type || ''].filter(Boolean).join(' · '),
      status: etat.startsWith('en place') ? 'active' : etat.includes('demande') ? 'ondemand' : 'paused' };
    const cron = String(x.Cron || '').replace(/`/g, '');
    if (cron && cron !== '—' && cron !== '-') ro.cron = cron;
    out.push(ro);
  }
  return { _note: 'Généré par l’interface (lib/aios.cjs) depuis systeme/routines.md : ne pas modifier à la main.', timezone: '', sources: [{ key: 'planificateur', label: 'PLANIFICATEUR' }], routines: out };
}
function applis(r) {
  const genres = { cli: 'cli', api: 'api', mcp: 'mcp' }, apps = [];
  for (const x of tableau(readText(path.join(r, 'systeme', 'connexions.md')), 'Outil')) {
    const outil = String(x.Outil || '').replace(/^`+|`+$/g, '');
    if (!outil) continue;
    const genre = genres[String(x['Méthode'] || '').replace(/`/g, '').toLowerCase()] || 'app';
    const app = { id: 'app:' + outil.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), label: outil, kind: genre, access: 'local', status: 'live', desc: x.Pourquoi || '' };
    const noms = String(x.Commande || '').split(',').map(n => n.trim().replace(/^`+|`+$/g, '')).filter(n => n && n !== '—' && n !== '-');
    if (noms.length) app[genre === 'mcp' ? 'mcp' : 'command'] = noms.length > 1 ? noms : noms[0];
    apps.push(app);
  }
  return { _note: 'Généré par l’interface (lib/aios.cjs) depuis systeme/connexions.md : ne pas modifier à la main.', apps };
}
function espace(r) {
  const f = path.join(KIT, 'config', 'workspace.json'), c = readJSON(f, null);
  if (!c) return null;
  const visibles = (c.visibleRoots || []).filter(d => !d.startsWith('domaines/'));
  const marche = (abs) => {
    let sous = []; try { sous = fs.readdirSync(abs, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name).sort(); } catch (_) { }
    for (const s of sous) { const a = path.join(abs, s); visibles.push(path.relative(r, a).split(path.sep).join('/')); marche(a); }
  };
  marche(path.join(r, 'domaines'));
  c.visibleRoots = visibles;
  return c;
}
/* writes the four files when their content changes; returns the ones written */
function genererConfig() {
  const r = racine(); if (!r) return [];
  const ecrits = [];
  const ecrire = (rel, obj) => {
    if (!obj) return;
    const f = path.join(KIT, ...rel.split('/')), texte = JSON.stringify(obj, null, 2) + '\n';
    if (readText(f) === texte) return;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, texte); fs.renameSync(tmp, f);
    ecrits.push(rel);
  };
  try {
    ecrire('config/departments.json', departements(r));
    ecrire('snapshots/routines.json', routines(r));
    ecrire('config/apps.json', applis(r));
    ecrire('config/workspace.json', espace(r));
  } catch (e) { console.error('  [aios] réglages du kit non générés : ' + e.message); }
  return ecrits;
}

module.exports = { KIT, racine, reglages, REGLAGES_REL, contrat, contratAttendu, genererConfig };

if (require.main === module) {
  const e = genererConfig();
  console.log(e.length ? 'Écrits : ' + e.join(', ') : 'Réglages du kit à jour.');
}
