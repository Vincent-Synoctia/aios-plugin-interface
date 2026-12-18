/* SM4RT Galaxie and Bulles: the 3D engine of the home (orbite/). Born from the galaxy prototypes: one engine, and a
   shape (formes.js) that only draws a level. The engine holds the tree, the flight from one level to the next, the
   labels, the hover and the two outer rings (skills, connectors). The page (app.js) holds the address, the guide and
   the panel: the engine tells it what was clicked and goes where it is told.

   A level, as a shape returns it: { groupe, rayon (≈ 10), items: [{ noeud, centre, rayon, pick, survol(on) }],
     fichiers: [{ fichier, centre, rayon, etiquette, pick, choisir(on), survol(on) }], centre: { rayon, pick },
     pickInstances, elevation, anime(t, dt) }
   Zooming into an item: the next level is born inside it, at its size; the camera flies there; on arrival everything
   is scaled back to 1, so no depth ever loses precision. */
window.SM4RTMoteur = (opts) => {
  'use strict';
  const { T, A, hote } = opts, R = opts.rappels || {};
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const lisse = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('fr-FR');
  const MESURES = [{ nom: 'Fiches', unite: ['fiche', 'fiches'] }, { nom: 'Actives 7 j', unite: ['active', 'actives'] }];

  /* ---------- the tree ---------- */
  let D = null, parChemin = new Map(), racine = null;
  function preparer(donnees) {
    D = donnees; parChemin = new Map(); racine = D.racine;
    const visite = (n, parent) => {
      n.parent = parent; n.type = 'dossier'; parChemin.set(n.c, n);
      for (const f of n.f) { f.parent = n; f.type = 'fichier'; f.chemin = (n.c ? n.c + '/' : '') + f.n; parChemin.set(f.chemin, f); }
      for (const k of n.k) visite(k, n);
      /* a folder with both sub-folders and fiches of its own: those fiches make one more child, « <name> (racine) » */
      if (parent && n.k.length && n.f.length) {
        const r = { n: n.n + ' (racine)', c: n.c + '/(racine)', col: n.col, k: [], f: n.f, parent: n, racine: true, type: 'dossier',
          w: [n.f.length, n.f.filter(f => f.j <= 7).length] };
        n.pseudo = r; parChemin.set(r.c, r);
      }
    };
    visite(racine, null);
  }
  const enfants = n => n.k.concat(n.pseudo ? [n.pseudo] : []);
  const niveauDuFichier = f => f.parent.pseudo || f.parent;
  const ancetres = n => { const out = []; for (let x = n; x; x = x.parent) out.unshift(x); return out; };
  const nomDe = n => n === racine ? 'AGENTS.md' : n.racine ? 'fiches à la racine' : n.n;
  const titreFichier = f => f.t || f.n;
  const ilYa = j => j <= 0 ? 'aujourd’hui' : j === 1 ? 'hier' : 'il y a ' + j + ' j';
  function graine(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function alea(s) { let a = graine(String(s)) || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  let mesure = opts.mesure === 1 ? 1 : 0;
  const poids = n => n.w[mesure];
  const unite = v => MESURES[mesure].unite[v > 1 ? 1 : 0];
  const pct = (a, b) => b > 0 ? (a / b * 100 < 1 && a > 0 ? '< 1' : nf.format(Math.round(a / b * 100))) + ' %' : '0 %';
  const couleurFichier = f => f.parent.col;

  /* ---------- the shared shaders ---------- */
  const DIR_VS = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const BG_FS = `uniform vec3 uFond; uniform vec3 uHalo; varying vec3 vDir;
void main(){ vec3 d = normalize(vDir); float h = pow(max(dot(d, normalize(vec3(0.62, 0.40, -0.68))), 0.0), 4.0); float bas = smoothstep(0.1, -0.8, d.y);
  gl_FragColor = vec4(uFond * (1.0 - 0.45 * bas) + uHalo * h * 0.12, 1.0); }`;
  const ETOILES_VS = `attribute float aT; varying float vT; void main(){ vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = 1.0 + aT * 2.2; }`;
  const ETOILES_FS = `varying float vT; void main(){ vec2 p = gl_PointCoord - 0.5; float a = 1.0 - smoothstep(0.0, 0.5, length(p)); gl_FragColor = vec4(vec3(0.85, 0.92, 0.9) * a * (0.12 + 0.35 * vT), 1.0); }`;
  const UV_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const FINAL_FS = `uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uGrain; uniform float uVignette; varying vec2 vUv;
vec3 doux(vec3 x){ vec3 k = vec3(0.84); vec3 o = max(x - k, 0.0); return min(x, k) + (1.0 - k) * (1.0 - exp(-o / (1.0 - k))); }
vec3 srgb(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){ vec3 c = doux(texture2D(tDiffuse, vUv).rgb); vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
  c *= mix(1.0 - uVignette, 1.0, smoothstep(1.05, 0.25, length(q))); vec3 s = srgb(c); s += (hash(floor(vUv * uRes)) - 0.5) * uGrain; gl_FragColor = vec4(s, 1.0); }`;
  /* the dust of a level: its size follows the group's scale (modelMatrix), so it stays right during a zoom */
  const POUSSIERE_VS = `attribute float aSize; attribute float aPh; uniform float uHalfH; uniform float uTime; varying float vA;
void main(){ float e = length(modelMatrix[0].xyz);
  vec3 p = position + vec3(sin(uTime * 0.05 + aPh * 6.283), sin(uTime * 0.04 + aPh * 12.0), cos(uTime * 0.03 + aPh * 9.0)) * 0.25;
  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * e * projectionMatrix[1][1] * uHalfH / -mv.z, 1.0, 6.0);
  vA = (0.25 + 0.75 * fract(aPh * 7.31)) * (0.85 + 0.15 * sin(uTime * 0.4 + aPh * 30.0)); }`;
  const POUSSIERE_FS = `varying float vA; uniform vec3 uColor; uniform float uA;
void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p); if (d > 0.5) discard; float a = 1.0 - smoothstep(0.0, 0.5, d); gl_FragColor = vec4(uColor * a * vA * uA, 1.0); }`;
  /* glass: a bright rim, an almost clear heart */
  const ORB_VS = `varying vec3 vN; varying vec3 vV; varying vec3 vL;
void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vL = normal; gl_Position = projectionMatrix * mv; }`;
  const VERRE_FS = `uniform vec3 uCol; uniform float uI; uniform float uK; uniform float uA; varying vec3 vN; varying vec3 vV; varying vec3 vL;
void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float rim = pow(f, 2.3);
  float lum = 0.55 + 0.45 * dot(normalize(vL), normalize(vec3(0.55, 0.65, 0.5)));
  float a = (0.035 + 0.55 * rim) * uK * clamp(uI, 0.0, 2.5) * uA; gl_FragColor = vec4(uCol * (0.6 + 0.9 * lum + 0.8 * rim), a); }`;
  /* glowing points (stars, far files): their size is in world units and follows the group's scale */
  const PTS_VS = `attribute vec3 aColor; attribute float aSize; uniform float uHalfH; uniform float uMax; varying vec3 vC;
void main(){ float e = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * e * projectionMatrix[1][1] * uHalfH / -mv.z, 1.0, uMax); vC = aColor; }`;
  const PTS_FS = `uniform float uA; uniform float uI; varying vec3 vC;
void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p); if (d > 0.5) discard; float a = pow(1.0 - d * 2.0, 2.6) + 0.5 * smoothstep(0.16, 0.0, d); gl_FragColor = vec4(vC * a * uA * uI, 1.0); }`;

  /* ---------- the scene ---------- */
  const canvas = document.createElement('canvas'); canvas.id = 'g-scene'; canvas.setAttribute('aria-hidden', 'true');
  const boite = document.createElement('div'); boite.id = 'g-etiquettes'; boite.setAttribute('aria-hidden', 'true');
  const bulle = document.createElement('div'); bulle.id = 'g-bulle'; bulle.hidden = true;
  hote.prepend(canvas, boite); hote.append(bulle);
  const W = () => Math.max(1, hote.clientWidth), H = () => Math.max(1, hote.clientHeight);
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { canvas.remove(); boite.remove(); bulle.remove(); return null; }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr); renderer.setSize(W(), H(), false); renderer.toneMapping = T.NoToneMapping;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, W() / H(), 0.01, 5000);
  const controls = new A.OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, rotateSpeed: 0.55, zoomSpeed: 0.9 });
  const U = { halfH: { value: H() * dpr / 2 }, temps: { value: 0 } };
  const col = h => new T.Color(h);
  const C = { fond: col('#06100F'), halo: col('#1E6B5E'), texte: col('#E6F1EF') };
  {
    /* the background: a soft teal light top right and stars, baked once into a cube */
    const bg = new T.Scene();
    bg.add(new T.Mesh(new T.SphereGeometry(100, 48, 24), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: { uFond: { value: C.fond }, uHalo: { value: C.halo } }, vertexShader: DIR_VS, fragmentShader: BG_FS })));
    const N = 2600, pos = new Float32Array(N * 3), tt = new Float32Array(N), r = alea('etoiles');
    for (let i = 0; i < N; i++) { const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u); pos.set([s * Math.cos(th) * 60, u * 60, s * Math.sin(th) * 60], i * 3); tt[i] = Math.pow(r(), 3); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aT', new T.BufferAttribute(tt, 1));
    bg.add(new T.Points(g, new T.ShaderMaterial({ vertexShader: ETOILES_VS, fragmentShader: ETOILES_FS, depthWrite: false, blending: T.AdditiveBlending, transparent: true })));
    const rt = new T.WebGLCubeRenderTarget(1024, { type: T.HalfFloatType });
    new T.CubeCamera(1, 500, rt).update(renderer, bg);
    scene.background = rt.texture;
  }
  /* the render: a soft bloom, then grain and vignette */
  const composer = new A.EffectComposer(renderer, new T.WebGLRenderTarget(W() * dpr, H() * dpr, { type: T.HalfFloatType, samples: 4 }));
  composer.setPixelRatio(dpr); composer.setSize(W(), H());
  composer.addPass(new A.RenderPass(scene, camera));
  const bloom = new A.UnrealBloomPass(new T.Vector2(W(), H()), 0.45, 0.2, 0.35);
  composer.addPass(bloom);
  const final = new A.ShaderPass({ uniforms: { tDiffuse: { value: null }, uRes: { value: new T.Vector2(W() * dpr, H() * dpr) }, uGrain: { value: 0.02 }, uVignette: { value: 0.22 } }, vertexShader: UV_VS, fragmentShader: FINAL_FS });
  composer.addPass(final);

  /* ---------- what a shape receives ---------- */
  let haloTex = null;
  function halo() {
    if (haloTex) return haloTex;
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'), rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.12, 'rgba(255,255,255,0.6)'); rg.addColorStop(0.35, 'rgba(255,255,255,0.1)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    haloTex = new T.CanvasTexture(c); haloTex.colorSpace = T.SRGBColorSpace; return haloTex;
  }
  const api = {
    T, enfants, alea, clamp, lisse, poids, mesure: () => mesure, couleurFichier, feuille: n => !n.k.length,
    materiauVerre: (couleur, k = 1) => new T.ShaderMaterial({ uniforms: { uCol: { value: col(couleur) }, uI: { value: 1 }, uK: { value: k }, uA: { value: 1 } }, vertexShader: ORB_VS, fragmentShader: VERRE_FS, transparent: true, depthWrite: false }),
    sprite: (couleur, taille, opacite = 1) => {
      const s = new T.Sprite(new T.SpriteMaterial({ map: halo(), color: col(couleur), transparent: true, opacity: opacite, depthWrite: false, blending: T.AdditiveBlending }));
      s.scale.setScalar(taille); return s;
    },
    /* pos: Float32Array (x, y, z); couleurs: '#hex' or T.Color; tailles: diameters in the level's units */
    points: (pos, couleurs, tailles, o = {}) => {
      const n = pos.length / 3, c = new Float32Array(n * 3), t = new Float32Array(n), tmp = new T.Color();
      for (let i = 0; i < n; i++) { const x = couleurs[i]; (x && x.isColor ? tmp.copy(x) : tmp.set(x || '#E6F1EF')).toArray(c, i * 3); t[i] = tailles[i]; }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aColor', new T.BufferAttribute(c, 3)); g.setAttribute('aSize', new T.BufferAttribute(t, 1));
      const p = new T.Points(g, new T.ShaderMaterial({ uniforms: { uHalfH: U.halfH, uA: { value: 1 }, uI: { value: o.intensite || 1 }, uMax: { value: o.max || 64 } }, vertexShader: PTS_VS, fragmentShader: PTS_FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
      p.frustumCulled = false; return p;
    },
  };
  let fabrique = opts.forme, piste = null;

  /* ---------- the levels ---------- */
  let courant = null, fichierChoisi = null, vol = null, affiches = new Set(), survole = null;
  function construire(n) {
    const niv = piste.niveau(n);
    niv.noeud = n; niv.items = niv.items || []; niv.fichiers = niv.fichiers || [];
    niv.groupe.add(poussiere(niv.rayon, n.c));
    if (n === racine) anneaux(niv);
    niv.pickables = [];
    for (const it of niv.items) for (const o of it.pick || []) { o.userData.item = it; niv.pickables.push(o); }
    for (const e of niv.fichiers) for (const o of e.pick || []) { o.userData.fichier = e; niv.pickables.push(o); }
    for (const o of niv.pickInstances || []) niv.pickables.push(o);
    if (niv.centre && niv.centre.pick) for (const o of niv.centre.pick) { o.userData.centre = true; niv.pickables.push(o); }
    niv.etiquettes = creerEtiquettes(niv);
    niv.alpha = 1;
    return niv;
  }
  /* the map's two outer rings, as in the Orbes: the skills (small grey points) and the connectors (blue points), named
     on hover; in the shape's plane (the bubbles face you, the galaxies lie flat) */
  function anneaux(niv) {
    const plat = piste.plan !== 'xy', R0 = niv.rayon;
    const rang = (noms, r, couleur, taille, decal) => {
      if (!noms.length) return;
      const pos = new Float32Array(noms.length * 3);
      noms.forEach((_, i) => { const a = decal + i * Math.PI * 2 / noms.length, x = Math.cos(a) * r, y = Math.sin(a) * r; pos.set(plat ? [x, 0, y] : [x, y * 0.82, -1], i * 3); });
      const p = api.points(pos, noms.map(() => couleur), noms.map(() => taille), { intensite: 0.75 });
      p.userData.anneau = noms; niv.groupe.add(p); (niv.pickInstances = niv.pickInstances || []).push(p);
      const ligne = new T.Mesh(new T.RingGeometry(r - 0.012, r + 0.012, 192), new T.MeshBasicMaterial({ color: couleur, transparent: true, opacity: 0.1, side: T.DoubleSide, depthWrite: false }));
      if (plat) ligne.rotation.x = -Math.PI / 2; else { ligne.scale.y = 0.82; ligne.position.z = -1; }
      niv.groupe.add(ligne);
    };
    rang((D.skills || []).map(s => '/' + s), R0 * 1.08, '#C8D7D4', 0.2, 0);
    rang(D.connecteurs || [], R0 * 1.16, '#67E8F9', 0.32, 0.35);
    niv.rayon = R0 * 1.18;
  }
  function poussiere(R, cle) {
    const N = 520, pos = new Float32Array(N * 3), size = new Float32Array(N), ph = new Float32Array(N), r = alea('poussiere' + cle);
    for (let i = 0; i < N; i++) {
      const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u), d = R * (1.2 + 2.6 * Math.cbrt(r()));
      pos.set([s * Math.cos(th) * d, u * d * 0.6, s * Math.sin(th) * d], i * 3); size[i] = R * (0.004 + r() * 0.01); ph[i] = r();
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aSize', new T.BufferAttribute(size, 1)); g.setAttribute('aPh', new T.BufferAttribute(ph, 1));
    const p = new T.Points(g, new T.ShaderMaterial({ uniforms: { uHalfH: U.halfH, uTime: U.temps, uColor: { value: C.texte.clone().multiplyScalar(0.5) }, uA: { value: 1 } }, vertexShader: POUSSIERE_VS, fragmentShader: POUSSIERE_FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    p.frustumCulled = false; p.renderOrder = -2; return p;
  }
  function fondre(niv, a) {
    niv.alpha = a; niv.groupe.visible = a > 0.002;
    niv.groupe.traverse(o => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) {
        if (m.uniforms && m.uniforms.uA) { m.uniforms.uA.value = a; continue; }
        if (m.userData.o0 === undefined) m.userData.o0 = m.opacity;
        m.opacity = m.userData.o0 * a; m.transparent = true;
      }
    });
  }
  function retirer(niv) {
    scene.remove(niv.groupe); affiches.delete(niv);
    for (const e of niv.etiquettes) e.el.remove();
    niv.groupe.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) { for (const k in m) if (m[k] && m[k].isTexture && m[k] !== haloTex) m[k].dispose(); m.dispose(); }
    });
  }
  function afficher(niv) { scene.add(niv.groupe); affiches.add(niv); }
  function renormaliser(niv) {
    const G = niv.groupe, S = G.scale.x, P = G.position.clone();
    camera.position.sub(P).divideScalar(S); controls.target.sub(P).divideScalar(S);
    G.position.set(0, 0, 0); G.scale.setScalar(1); G.updateMatrixWorld(true);
    camera.lookAt(controls.target); regleControles(niv);
  }
  function regleControles(niv) { const d = distFit(niv.rayon); controls.minDistance = d * 0.12; controls.maxDistance = d * 3.2; }
  /* the free zone of the scene (below the guide, above the legend) and the distance that fits a sphere in it */
  const zoneLibre = () => ({ x0: 0, x1: W(), y0: Math.min(120, H() * 0.16), y1: H() - Math.min(56, H() * 0.08) });
  function cadrer() {
    const w = W(), h = H(), z = zoneLibre();
    camera.aspect = w / h; camera.setViewOffset(w, h, -((z.x0 + z.x1) / 2 - w / 2), -((z.y0 + z.y1) / 2 - h / 2), w, h); camera.updateProjectionMatrix();
  }
  function distFit(r) {
    const h = H(), z = zoneLibre(), vh = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    return r / Math.sin(Math.atan(vh * Math.min((z.y1 - z.y0) / h, (z.x1 - z.x0) / h))) * 1.02;
  }
  function directionVers(elev, fixe) {
    const d = fixe ? new T.Vector3(0, 0, 1) : camera.position.clone().sub(controls.target); d.y = 0;
    if (d.lengthSq() < 1e-9) d.set(0, 0, 1);
    d.normalize(); const e = elev != null ? elev : 0.45;
    return new T.Vector3(d.x * Math.cos(e), Math.sin(e), d.z * Math.cos(e));
  }
  /* the flight: the target slides, the distance changes on a log scale (a zoom of x100 lasts as long as a x2) */
  function voler(t1, d1, dir1, dur, image, fin) {
    vol = { t0: controls.target.clone(), d0: Math.max(1e-6, camera.position.distanceTo(controls.target)), dir0: camera.position.clone().sub(controls.target).normalize(),
      t1, d1, dir1: dir1.clone().normalize(), debut: performance.now(), dur: dur * 1000, image, fin };
    controls.enabled = false;
  }
  function etapeVol(now) {
    const v = vol, k = Math.min(1, (now - v.debut) / v.dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const t = v.t0.clone().lerp(v.t1, e), d = Math.exp(Math.log(v.d0) + (Math.log(v.d1) - Math.log(v.d0)) * e);
    const dir = v.dir0.clone().lerp(v.dir1, e).normalize();
    camera.position.copy(t).addScaledVector(dir, d); camera.lookAt(t); controls.target.copy(t);
    if (v.image) v.image(k);
    if (k >= 1) {
      vol = null; controls.enabled = true; if (v.fin) v.fin(); controls.update();
      /* what was asked during the flight comes now */
      if (!vol && enAttente) { const f = enAttente; enAttente = null; f(); }
    }
  }

  /* going somewhere: a child (zoom in), the parent (zoom out), an ancestor or a descendant (step by step), else a fade.
     Asked during a flight, it waits for the flight's end (the last ask wins) */
  let enAttente = null;
  function allerNiveau(cible, fichier) {
    if (!courant) return saut(cible, fichier, true);
    if (vol) { enAttente = () => allerNiveau(cible, fichier); return; }
    const n = courant.noeud;
    if (cible === n) { if (fichier !== fichierChoisi) choisirFichier(fichier); return; }
    if (cible.parent === n) return zoomDedans(cible, fichier);
    if (n.parent === cible) return zoomDehors(cible, fichier);
    const chaine = ancetres(cible);
    if (chaine.includes(n)) { const suivant = chaine[chaine.indexOf(n) + 1]; return zoomDedans(suivant, null, () => allerNiveau(cible, fichier), 0.95); }
    if (ancetres(n).includes(cible)) return zoomDehors(n.parent, null, () => allerNiveau(cible, fichier), 0.85);
    return saut(cible, fichier);
  }
  function zoomDedans(cible, fichier, suite, dur = 1.55) {
    const ancien = courant, item = ancien.items.find(it => it.noeud === cible);
    if (!item) return saut(cible, fichier);
    choisirFichier(null, true);
    const nouveau = construire(cible), G = nouveau.groupe;
    const centre = ancien.groupe.localToWorld(item.centre.clone()), s = item.rayon * (item.remplir || 0.92) / nouveau.rayon;
    G.position.copy(centre); G.scale.setScalar(s); G.updateMatrixWorld(true);
    fondre(nouveau, 0); afficher(nouveau); courant = nouveau;
    voler(centre, distFit(nouveau.rayon * s), directionVers(nouveau.elevation), dur, k => { fondre(ancien, 1 - lisse(0.25, 0.8, k)); fondre(nouveau, lisse(0.3, 0.9, k)); },
      () => { retirer(ancien); fondre(nouveau, 1); renormaliser(nouveau); apres(fichier, suite); });
  }
  function zoomDehors(cible, fichier, suite, dur = 1.35) {
    const ancien = courant;
    choisirFichier(null, true);
    const nouveau = construire(cible), item = nouveau.items.find(it => it.noeud === ancien.noeud);
    if (!item) { retirer(nouveau); return saut(cible, fichier); }
    const s = item.rayon * (item.remplir || 0.92) / ancien.rayon, G = nouveau.groupe;
    G.scale.setScalar(1 / s); G.position.copy(item.centre).multiplyScalar(-1 / s); G.updateMatrixWorld(true);
    fondre(nouveau, 0); afficher(nouveau); courant = nouveau;
    voler(G.position.clone(), distFit(nouveau.rayon / s), directionVers(nouveau.elevation), dur, k => { fondre(ancien, 1 - lisse(0.05, 0.55, k)); fondre(nouveau, lisse(0.0, 0.5, k)); },
      () => { retirer(ancien); fondre(nouveau, 1); renormaliser(nouveau); apres(fichier, suite); });
  }
  function saut(cible, fichier, premier) {
    const ancien = courant;
    choisirFichier(null, true);
    const nouveau = construire(cible); courant = nouveau;
    const d = distFit(nouveau.rayon), dir = directionVers(nouveau.elevation, true);
    const arrive = () => { afficher(nouveau); fondre(nouveau, 0); regleControles(nouveau); camera.position.copy(dir).multiplyScalar(d * (premier ? 2.4 : 1.7)); controls.target.set(0, 0, 0); camera.lookAt(0, 0, 0);
      voler(new T.Vector3(), d, dir, premier ? 1.8 : 0.9, k => fondre(nouveau, lisse(0, 0.7, k)), () => apres(fichier)); };
    if (!ancien) return arrive();
    voler(controls.target.clone(), camera.position.distanceTo(controls.target) * 1.6, camera.position.clone().sub(controls.target), 0.45, k => fondre(ancien, 1 - k), () => { retirer(ancien); arrive(); });
  }
  /* at the end of a zoom: the rest of the way, or the file to show; something newer asked meanwhile wins */
  function apres(fichier, suite) {
    if (enAttente) return;
    if (suite) return suite();
    if (fichier) choisirFichier(fichier);
  }
  /* the same level, drawn again (another weight, fresh data): a cross-fade, the camera stays */
  function refaire(n) {
    if (vol) { enAttente = () => refaire(n); return; }
    const ancien = courant, nouveau = construire(n), f = fichierChoisi && parChemin.get(fichierChoisi.chemin);
    fondre(nouveau, 0); afficher(nouveau); courant = nouveau; choisirFichier(null, true);
    voler(controls.target.clone(), camera.position.distanceTo(controls.target), camera.position.clone().sub(controls.target), 0.5,
      k => { fondre(ancien, 1 - k); fondre(nouveau, k); }, () => { retirer(ancien); regleControles(nouveau); if (f && f.type === 'fichier') choisirFichier(f); });
  }

  /* a chosen file: the camera comes closer; none: it goes back where it was */
  let poseNiveau = null;
  function choisirFichier(f, silence) {
    const e0 = fichierChoisi && courant ? courant.fichiers.find(e => e.fichier === fichierChoisi) : null;
    if (e0 && e0.choisir) e0.choisir(false);
    const avait = fichierChoisi; fichierChoisi = f || null;
    if (silence) { poseNiveau = null; return; }
    if (f) {
      const e = courant.fichiers.find(x => x.fichier === f);
      if (!avait) poseNiveau = { t: controls.target.clone(), d: camera.position.distanceTo(controls.target) };
      if (e) {
        if (e.choisir) e.choisir(true);
        voler(courant.groupe.localToWorld(e.centre.clone()), distFit(Math.max(e.rayon * 7, courant.rayon * 0.3)), camera.position.clone().sub(controls.target), 0.9);
      }
    } else if (poseNiveau) { voler(poseNiveau.t, poseNiveau.d, camera.position.clone().sub(controls.target), 0.8); poseNiveau = null; }
  }

  /* ---------- the labels: never on top of each other; one without room hides, the panel lists them all ---------- */
  function creerEtiquettes(niv) {
    const out = [], total = poids(niv.noeud);
    if (niv.centre && niv.centre.etiquette !== false && niv.noeud !== racine) {
      const el = document.createElement('div'); el.className = 'g-etiq grande'; const v = poids(niv.noeud);
      el.innerHTML = `${esc(nomDe(niv.noeud))}<span>${nf.format(v)} ${unite(v)}</span>`;
      boite.appendChild(el); out.push({ el, centre: new T.Vector3(), rayon: niv.centre.rayon, prio: 1e9, sous: true });
    }
    for (const it of niv.items) {
      const el = document.createElement('div'); el.className = 'g-etiq' + (it.grande ? ' grande' : ''); const v = poids(it.noeud);
      el.innerHTML = `${esc(nomDe(it.noeud))}<span>${nf.format(v)} ${unite(v)} · ${pct(v, total)}</span>`;
      el.style.color = it.couleurEtiquette || it.noeud.col;
      boite.appendChild(el); out.push({ el, centre: it.centre, rayon: it.rayon * (it.ancre || 1), prio: 1e6 + v, item: it, dedans: !!it.etiquetteDedans });
    }
    niv.fichiers.forEach((e, i) => {
      if (!e.etiquette) return;
      const el = document.createElement('div'); el.className = 'g-etiq fichier'; el.textContent = titreFichier(e.fichier).slice(0, 48);
      boite.appendChild(el); out.push({ el, centre: e.centre, rayon: e.rayon * (e.ancre || 1.4), prio: 1000 - i, fichier: e });
    });
    for (const L of out) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; L.el.style.opacity = 0; }
    out.sort((a, b) => b.prio - a.prio);
    return out;
  }
  const _v = new T.Vector3(), _u = new T.Vector3(), _w = new T.Vector3();
  function placerEtiquettes() {
    const w = W(), h = H(), poses = [];
    _u.setFromMatrixColumn(camera.matrixWorld, 1);
    for (const niv of affiches) {
      const S = niv.groupe.scale.x, cache = vol && niv !== courant;
      for (const L of niv.etiquettes) {
        /* measured while the frame was hidden: measured again once it shows */
        if (!L.w) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; if (!L.w) continue; }
        niv.groupe.localToWorld(_w.copy(L.centre));
        _v.copy(_w).addScaledVector(_u, (L.sous ? -1 : 1) * L.rayon * S).project(camera);
        let x = (_v.x + 1) / 2 * w, y = (1 - _v.y) / 2 * h, dedans = false;
        if (L.dedans) {
          const zb = _v.z; _w.project(camera);
          const cx = (_w.x + 1) / 2 * w, cy = (1 - _w.y) / 2 * h;
          if (Math.abs(cy - y) > L.w * 0.62 && zb < 1) { dedans = true; x = cx; y = cy + L.h / 2; }
        }
        const choisi = L.fichier && fichierChoisi === L.fichier.fichier;
        let ok = !cache && _v.z < 1 && x > -40 && x < w + 20 && y > 30 && y < h + 20 && niv.alpha > 0.05;
        const r = dedans ? [x - L.w / 2, y - L.h, x + L.w / 2, y] : [x - L.w / 2, L.sous ? y + 4 : y - L.h - 4, x + L.w / 2, L.sous ? y + 4 + L.h : y - 4];
        if (ok && !choisi) for (const p of poses) if (r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1]) { ok = false; break; }
        if (ok) poses.push(r);
        L.el.style.opacity = ok ? String(niv.alpha) : '0';
        if (L.dedans && L.el.classList.contains('dedans') !== dedans) L.el.classList.toggle('dedans', dedans);
        if (ok) L.el.style.transform = `translate(${r[0].toFixed(1)}px, ${r[1].toFixed(1)}px)`;
      }
    }
  }

  /* ---------- gestures ---------- */
  /* the movement: a light sway around the view, never a full turn (the scene stays readable) */
  const AXE_Y = new T.Vector3(0, 1, 0);
  function derive(dt, t) {
    const w1 = Math.PI * 2 / 24, w2 = Math.PI * 2 / 33, off = camera.position.clone().sub(controls.target);
    off.applyAxisAngle(AXE_Y, 0.16 * w1 * Math.cos(t * w1) * dt);
    off.applyAxisAngle(new T.Vector3().crossVectors(AXE_Y, off).normalize(), 0.05 * w2 * Math.cos(t * w2) * dt);
    camera.position.copy(controls.target).add(off);
  }
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  function viser(x, y) {
    if (!courant || vol) return null;
    const rect = canvas.getBoundingClientRect();
    ndc.set((x - rect.left) / rect.width * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    ray.params.Points.threshold = courant.rayon * 0.012;
    for (const h of ray.intersectObjects(courant.pickables, false)) {
      const u = h.object.userData, i = h.instanceId != null ? h.instanceId : h.index;
      if (u.item) return { item: u.item };
      if (u.fichier) return { fichier: u.fichier };
      if (u.fichiers && i != null && u.fichiers[i]) return { fichier: u.fichiers[i] };
      if (u.anneau && i != null && u.anneau[i]) return { anneau: u.anneau[i] };
      if (u.centre) return { centre: true };
    }
    return null;
  }
  function survoler(cible) {
    const avant = survole && survole.item, ap = cible && cible.item;
    if (avant && avant !== ap && avant.survol) avant.survol(false);
    if (ap && ap !== avant && ap.survol) ap.survol(true);
    const fa = survole && survole.fichier, fb = cible && cible.fichier;
    if (fa && fa !== fb && fa.survol) fa.survol(false);
    if (fb && fb !== fa && fb.survol) fb.survol(true);
    survole = cible;
    canvas.classList.toggle('main', !!cible && !cible.anneau);
    if (R.survol) R.survol(ap ? ap.noeud.c : fb ? fb.fichier.chemin : '');
  }
  let dernier = null, appui = null, inactif = 0;
  canvas.addEventListener('pointermove', e => { dernier = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerleave', () => { dernier = null; survoler(null); bulle.hidden = true; });
  canvas.addEventListener('pointerdown', e => { appui = { x: e.clientX, y: e.clientY, t: performance.now() }; inactif = performance.now(); });
  canvas.addEventListener('pointerup', e => {
    if (!appui || Math.hypot(e.clientX - appui.x, e.clientY - appui.y) > 7 || performance.now() - appui.t > 600) return;
    const c = viser(e.clientX, e.clientY);
    if (!c || c.anneau) return R.vide && R.vide();
    if (c.item) return R.dossier && R.dossier(c.item.noeud);
    if (c.fichier) return R.fichier && R.fichier(c.fichier.fichier);
    if (c.centre) return R.centre && R.centre(courant.noeud);
  });
  canvas.addEventListener('wheel', () => { inactif = performance.now(); }, { passive: true });

  function redimensionner() {
    const w = W(), h = H();
    renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h);
    final.uniforms.uRes.value.set(w * dpr, h * dpr); U.halfH.value = h * dpr / 2;
    cadrer(); if (courant) regleControles(courant);
  }
  new ResizeObserver(redimensionner).observe(hote);

  /* ---------- the loop: it rests while the tab is hidden ---------- */
  let mouvement = opts.mouvement !== false, tPrec = performance.now();
  function bulleTexte(c) {
    if (c.item) { const v = poids(c.item.noeud); return `${esc(nomDe(c.item.noeud))}<span>${nf.format(v)} ${unite(v)} · cliquer pour entrer</span>`; }
    if (c.fichier) { const f = c.fichier.fichier; return `${esc(titreFichier(f))}<span>${esc([f.ty || 'fiche', f.st, ilYa(f.j)].filter(Boolean).join(' · '))}</span>`; }
    if (c.anneau) return esc(c.anneau) + `<span>${c.anneau.startsWith('/') ? 'skill' : 'connecteur'}</span>`;
    return courant.noeud === racine ? 'AGENTS.md<span>la carte de ton AIOS</span>' : `${esc(nomDe(courant.noeud))}<span>cliquer pour remonter</span>`;
  }
  requestAnimationFrame(function boucle(now) {
    requestAnimationFrame(boucle);
    if (document.hidden || hote.clientWidth === 0) { tPrec = now; return; }
    const dt = Math.min(0.05, (now - tPrec) / 1000); tPrec = now; U.temps.value = now / 1000;
    if (vol) etapeVol(now);
    else { if (mouvement && now - inactif > 3000 && !fichierChoisi) derive(dt, now / 1000); controls.update(); }
    const d = camera.position.distanceTo(controls.target);
    camera.near = Math.max(1e-5, d * 0.004); camera.far = d * 600 + 10; camera.updateProjectionMatrix();
    for (const niv of affiches) if (niv.anime) niv.anime(now / 1000, mouvement ? dt : 0);
    if (dernier && !vol) {
      const c = viser(dernier.x, dernier.y), s = survole;
      const meme = c && s && ((c.item && c.item === s.item) || (c.fichier && c.fichier === s.fichier) || (c.anneau && c.anneau === s.anneau) || (c.centre && s.centre));
      if (!meme) survoler(c);
      if (c) { const r = hote.getBoundingClientRect(); bulle.innerHTML = bulleTexte(c); bulle.style.left = (dernier.x - r.left) + 'px'; bulle.style.top = (dernier.y - r.top) + 'px'; bulle.hidden = false; }
      else bulle.hidden = true;
    } else if (vol) bulle.hidden = true;
    composer.render();
    placerEtiquettes();
  });
  if (document.fonts) document.fonts.ready.then(() => { for (const niv of affiches) for (const L of niv.etiquettes) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; } });

  /* ---------- what the page uses ---------- */
  preparer(opts.donnees); piste = fabrique(api); cadrer();
  return {
    noeud: c => parChemin.get(c),
    get racine() { return racine; }, get courant() { return courant ? courant.noeud : null; }, get fichier() { return fichierChoisi; },
    enfants, ancetres, nomDe, titreFichier, niveauDuFichier, poids, unite, pct, MESURES, ilYa,
    aller(n, f) { allerNiveau(n || racine, f || null); },
    choisir(f) { if (!courant) return; if (vol) { enAttente = () => choisirFichier(f || null); return; } if ((f || null) !== fichierChoisi) choisirFichier(f || null); },
    mesure(i) { if (i === mesure) return; mesure = i; piste = fabrique(api); if (courant) refaire(courant.noeud); },
    get mesureActuelle() { return mesure; },
    forme(f) { fabrique = f; piste = fabrique(api); if (courant) saut(courant.noeud, fichierChoisi); },
    mouvement(b) { mouvement = !!b; },
    recentrer() { if (!courant || vol) return; voler(new T.Vector3(), distFit(courant.rayon), directionVers(courant.elevation, true), 0.9); },
    /* fresh data: the same place drawn again when it still exists, else the map */
    donnees(nv) {
      const c = courant ? courant.noeud.c : '';
      preparer(nv); piste = fabrique(api);
      const n = parChemin.get(c), ici = n && n.type === 'dossier' ? n : racine;
      if (courant) refaire(ici);
      return ici;
    },
    survolerNoeud(c) { if (!courant || vol) return; const it = courant.items.find(x => x.noeud.c === c), fe = !it && courant.fichiers.find(x => x.fichier.chemin === c); survoler(it ? { item: it } : fe ? { fichier: fe } : null); },
  };
};
