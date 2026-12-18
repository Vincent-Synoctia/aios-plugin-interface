/* SM4RT Galaxie and Bulles: the two shapes of the home. A shape only draws one level (moteur.js does the rest):
   - galaxie: the AIOS is a universe with AGENTS.md at its heart; each domain is a spiral galaxy whose size and number
     of stars follow its weight. Inside, its folders are satellite galaxies on its arms; a folder with no sub-folder is
     a star, and its fiches are planets (the 12 most recent on named orbits, the others in a belt).
   - bulles: each folder is a glass bubble whose volume follows its weight; through the glass you already see what it
     holds, at the very place you will find it once inside. At the bottom, the fiches are gems, the most recent in the
     middle. */
window.SM4RTFormes = {
  galaxie(api) {
    const T = api.T, cache = new Map(), CHAUD = new T.Color('#FFE6B8');
    const gauss = r => { let u = 0; while (u === 0) u = r(); const v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const PLANETE_VS = `uniform vec3 uStar; varying vec3 vN; varying vec3 vL; varying vec3 vV;
void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 s = (viewMatrix * vec4(uStar, 1.0)).xyz;
  vL = normalize(s - mv.xyz); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
    const PLANETE_FS = `uniform vec3 uCol; uniform float uA; uniform float uI; varying vec3 vN; varying vec3 vL; varying vec3 vV;
void main(){ float d = max(dot(normalize(vN), normalize(vL)), 0.0); float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
  vec3 c = uCol * (0.10 + 1.05 * d) * uI + uCol * rim * 0.6; gl_FragColor = vec4(c * uA, 1.0); }`;

    /* a spiral galaxy, always the same for a folder (its seed is its path): small one level up, huge once inside */
    function forme(cle) { const r = api.alea('galaxie' + cle); return { bras: 2 + Math.floor(r() * 3), torsion: 2.4 + r() * 2.4, phase: r() * Math.PI * 2 }; }
    function etoiles(cle, R, couleur, N, eclat = 1) {
      const f = forme(cle), r = api.alea('etoiles' + cle), pos = new Float32Array(N * 3), cols = [], tailles = [], coul = new T.Color(couleur);
      for (let i = 0; i < N; i++) {
        let x, y, z, t;
        if (r() < 0.2) { const rr = R * 0.16 * Math.abs(gauss(r)), a = r() * Math.PI * 2; x = Math.cos(a) * rr; z = Math.sin(a) * rr; y = gauss(r) * R * 0.05; t = rr / R; }
        else {
          t = Math.pow(r(), 0.8); const bras = i % f.bras;
          const a = f.phase + bras * Math.PI * 2 / f.bras + t * f.torsion + gauss(r) * 0.3 * (1.15 - t), rr = R * (0.1 + 0.9 * t);
          x = Math.cos(a) * rr; z = Math.sin(a) * rr; y = gauss(r) * R * 0.022;
        }
        pos.set([x, y, z], i * 3);
        cols.push(CHAUD.clone().lerp(coul, api.lisse(0.04, 0.5, t)).multiplyScalar((0.35 + r() * 0.75) * eclat)); tailles.push(R * (0.014 + 0.05 * Math.pow(r(), 9)));
      }
      return api.points(pos, cols, tailles, { max: 18 });
    }
    function galaxie(cle, R, couleur, N, eclat = 1, bulbe = 1) {
      const g = new T.Group();
      g.add(etoiles(cle, R, couleur, N, eclat), api.sprite('#FFE6B8', R * 0.55 * bulbe, 0.42 * eclat * bulbe), api.sprite(couleur, R * 1.5, 0.04 * eclat));
      return g;
    }
    /* a star: a folder with no sub-folder; its fiches circle it, as points */
    function etoile(e, R) {
      const g = new T.Group(), coul = new T.Color(e.col);
      g.add(new T.Mesh(new T.SphereGeometry(R * 0.16, 24, 16), new T.MeshBasicMaterial({ color: CHAUD.clone().lerp(coul, 0.35).multiplyScalar(1.4) })));
      g.add(api.sprite(e.col, R * 0.9, 0.3), api.sprite('#FFE6B8', R * 0.42, 0.55));
      const n = Math.min(e.f.length, 40), pos = new Float32Array(n * 3), r = api.alea('mini' + e.c);
      for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = R * (0.35 + 0.6 * Math.sqrt((i + 0.5) / n)); pos.set([Math.cos(a) * d, gauss(r) * R * 0.02, Math.sin(a) * d], i * 3); }
      if (n) g.add(api.points(pos, e.f.slice(0, n).map(api.couleurFichier), Array(n).fill(R * 0.07), { intensite: 0.9 }));
      return g;
    }
    /* packing, flat (XZ plane): no overlap, a margin between neighbours */
    function tasser(pts, coeur, marge, tire) {
      for (let it = 0; it < 420; it++) {
        for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
          const p = pts[i], q = pts[j], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1e-4, m = (p.r + q.r) * (1 + marge);
          if (d >= m) continue;
          const mp = p.r * p.r, mq = q.r * q.r, k = (m - d) / d;
          p.x -= dx * k * mq / (mp + mq); p.z -= dz * k * mq / (mp + mq); q.x += dx * k * mp / (mp + mq); q.z += dz * k * mp / (mp + mq);
        }
        for (const p of pts) {
          const d = Math.hypot(p.x, p.z) || 1e-4, m = coeur + p.r * 1.1;
          if (d < m) { p.x *= m / d; p.z *= m / d; }
          if (it < 360 && tire) { p.x *= tire; p.z *= tire; }
        }
      }
    }
    function normaliser(pts, coeur) {
      const R = Math.max(coeur * 1.5, ...pts.map(p => Math.hypot(p.x, p.z) + p.r)), k = 10 / R;
      for (const p of pts) { p.x *= k; p.z *= k; p.r *= k; p.y = (p.y || 0) * k; }
      return coeur * k;
    }
    function dispo(n) {
      const cle = n.c + '|' + api.mesure();
      if (cache.has(cle)) return cache.get(cle);
      const enf = api.enfants(n).slice().sort((a, b) => api.poids(b) - api.poids(a) || b.w[0] - a.w[0]);
      const wmax = Math.max(1, ...enf.map(api.poids)), r = api.alea('dispo' + n.c), racine = !n.parent;
      let pts, coeur;
      if (racine) {
        coeur = 0.7;
        pts = enf.map((e, i) => { const a = i * 2.39996, d = 2 + 1.6 * Math.sqrt(i + 0.5); return { noeud: e, r: Math.max(0.32, Math.sqrt(api.poids(e) / wmax)) * 2.4, x: Math.cos(a) * d, z: Math.sin(a) * d, y: (r() - 0.5) * 1.2 }; });
        tasser(pts, coeur, 0.35, 0.985);
      } else {
        const f = forme(n.c); coeur = 1.1;
        pts = enf.map((e, i) => {
          const t = 0.25 + 0.7 * (i + 0.5) / enf.length, b = i % f.bras, a = f.phase + b * Math.PI * 2 / f.bras + t * f.torsion, d = 10 * (0.1 + 0.9 * t);
          return { noeud: e, r: Math.max(0.42, Math.sqrt(api.poids(e) / wmax)) * 2.1, x: Math.cos(a) * d, z: Math.sin(a) * d, y: (r() - 0.5) * 0.5 };
        });
        tasser(pts, coeur, 0.22, 0.998);
      }
      coeur = normaliser(pts, coeur);
      const res = { pts, coeur, wmax };
      cache.set(cle, res);
      return res;
    }
    function niveauDossiers(n) {
      const groupe = new T.Group(), d = dispo(n), racine = !n.parent;
      let coeur;
      if (racine) {
        coeur = new T.Mesh(new T.SphereGeometry(0.22, 24, 16), new T.MeshBasicMaterial({ color: new T.Color('#F2FBF9').multiplyScalar(1.6) }));
        groupe.add(coeur, api.sprite('#BFF5EC', 2.0, 0.4), api.sprite('#2EE6C9', 4.5, 0.05));
        groupe.add(new T.Mesh(new T.CylinderGeometry(0.02, 0.09, 6, 12, 1, true), new T.MeshBasicMaterial({ color: '#B7E8DF', transparent: true, opacity: 0.12, blending: T.AdditiveBlending, depthWrite: false })));
      } else {
        groupe.add(galaxie(n.c, 10.4, n.col, 7000, 0.2, 0.35));
        coeur = new T.Mesh(new T.SphereGeometry(0.5, 24, 16), new T.MeshBasicMaterial({ visible: false }));
        groupe.add(coeur);
      }
      const items = d.pts.map((p, i) => {
        const e = p.noeud, w = api.poids(e), eclat = w === 0 ? 0.35 : 1;
        const g = new T.Group(); g.position.set(p.x, p.y, p.z);
        const corps = api.enfants(e).length ? galaxie(e.c, p.r, e.col, Math.round(260 + 3200 * Math.sqrt(w / d.wmax)), eclat * (racine ? 1 : 1.25)) : etoile(e, p.r);
        const cible = new T.Mesh(new T.SphereGeometry(p.r * 0.95, 16, 12), new T.MeshBasicMaterial({ visible: false }));
        const anneau = new T.Mesh(new T.RingGeometry(p.r * 1.02, p.r * 1.06, 96), new T.MeshBasicMaterial({ color: e.col, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }));
        anneau.rotation.x = -Math.PI / 2;
        g.add(corps, cible, anneau); groupe.add(g);
        return {
          noeud: e, centre: new T.Vector3(p.x, p.y, p.z), rayon: p.r, pick: [cible], grande: racine && i < 6, ancre: 0.55, couleurEtiquette: racine ? null : '#F2FBF9',
          survol(on) { anneau.material.userData.o0 = on ? 0.55 : 0; anneau.material.opacity = on ? 0.55 : 0; corps.scale.setScalar(on ? 1.05 : 1); },
        };
      });
      let rot = 0;
      return {
        groupe, rayon: 10, items, centre: { rayon: racine ? 0.5 : 0.9, pick: [coeur], etiquette: !racine }, elevation: 0.72,
        anime(t, dt) { rot += dt * 0.012; if (!racine) groupe.children[0].rotation.y = rot; },
      };
    }
    function niveauFichiers(n) {
      const groupe = new T.Group(), coul = new T.Color(n.col);
      const soleil = new T.Mesh(new T.SphereGeometry(0.75, 48, 32), new T.MeshBasicMaterial({ color: CHAUD.clone().lerp(coul, 0.3).multiplyScalar(1.5) }));
      groupe.add(soleil, api.sprite('#FFE6B8', 2.2, 0.4), api.sprite(n.col, 5, 0.05));
      const N = n.f.length, nommes = Math.min(12, N), r = api.alea('systeme' + n.c);
      const geo = new T.SphereGeometry(1, 32, 20), uStar = { value: new T.Vector3() };
      const fichiers = [], orbites = [];
      for (let i = 0; i < nommes; i++) {
        const f = n.f[i], a = 1.7 + i * (6.2 / Math.max(1, nommes - 1 || 1)), taille = (0.16 + 0.07 * Math.log10(1 + (f.s || 0) / 1500)) * 2.1;
        const m = new T.Mesh(geo, new T.ShaderMaterial({ uniforms: { uCol: { value: new T.Color(api.couleurFichier(f)) }, uA: { value: 1 }, uI: { value: 1 }, uStar }, vertexShader: PLANETE_VS, fragmentShader: PLANETE_FS }));
        m.scale.setScalar(taille);
        const ligne = new T.Mesh(new T.RingGeometry(a - 0.008, a + 0.008, 160), new T.MeshBasicMaterial({ color: '#E6F1EF', transparent: true, opacity: 0.1, side: T.DoubleSide, depthWrite: false }));
        ligne.rotation.x = -Math.PI / 2;
        groupe.add(ligne, m);
        const o = { a, ang: r() * Math.PI * 2, v: 0.5 / Math.pow(a, 1.5), m };
        const e = { fichier: f, centre: new T.Vector3(), rayon: taille, pick: [m], etiquette: true, ancre: 1.6,
          choisir(on) { this.fige = on; m.material.uniforms.uI.value = on ? 1.8 : 1; ligne.material.userData.o0 = on ? 0.45 : 0.1; ligne.material.opacity = on ? 0.45 : 0.1; },
          survol(on) { ligne.material.userData.o0 = on ? 0.35 : 0.1; ligne.material.opacity = on ? 0.35 : 0.1; } };
        o.e = e; orbites.push(o); fichiers.push(e);
      }
      /* the others: a belt, beyond the named orbits */
      const pickInstances = [];
      if (N > nommes) {
        const reste = n.f.slice(nommes), pos = new Float32Array(reste.length * 3), liste = [];
        reste.forEach((f, j) => {
          const a = 8.4 + 1.3 * r(), ang = r() * Math.PI * 2, c = new T.Vector3(Math.cos(ang) * a, gauss(r) * 0.12, Math.sin(ang) * a);
          pos.set([c.x, c.y, c.z], j * 3);
          const e = { fichier: f, centre: c, rayon: 0.12, etiquette: false };
          fichiers.push(e); liste.push(e);
        });
        const ceinture = api.points(pos, reste.map(api.couleurFichier), reste.map(f => 0.24 + 0.08 * Math.log10(1 + (f.s || 0) / 1500)), { intensite: 1.1 });
        ceinture.userData.fichiers = liste; groupe.add(ceinture); pickInstances.push(ceinture);
      }
      const place = () => { for (const o of orbites) { o.m.position.set(Math.cos(o.ang) * o.a, 0, Math.sin(o.ang) * o.a); o.e.centre.copy(o.m.position); } };
      place();
      const tmp = new T.Vector3();
      return {
        groupe, rayon: 8.2, fichiers, pickInstances, centre: { rayon: 0.75, pick: [soleil] }, elevation: 0.62,
        anime(t, dt) { groupe.getWorldPosition(tmp); uStar.value.copy(tmp); for (const o of orbites) if (!o.e.fige) o.ang += o.v * dt * 0.35; place(); },
      };
    }
    return { plan: 'xz', niveau: n => api.feuille(n) ? niveauFichiers(n) : niveauDossiers(n) };
  },

  bulles(api) {
    const T = api.T, cache = new Map(), GEMMES = 80;
    /* the bubbles of a folder: volume = weight; the heaviest in the middle; a soft packing, no overlap */
    function dispoDossiers(n) {
      const cle = n.c + '|' + api.mesure();
      if (cache.has(cle)) return cache.get(cle);
      const enf = api.enfants(n).slice().sort((a, b) => api.poids(b) - api.poids(a) || b.w[0] - a.w[0]);
      const wmax = Math.max(1, ...enf.map(api.poids)), r = api.alea('bulles' + n.c), coeur = n.parent ? 0.3 : 0.42;
      const pts = enf.map((e, i) => {
        const rr = Math.max(0.2, Math.cbrt(api.poids(e) / wmax)), a = i * 2.39996 + r() * 0.4, d = coeur + 0.9 + 1.25 * Math.sqrt(i + 0.3);
        return { noeud: e, r: rr, x: Math.cos(a) * d, y: Math.sin(a) * d * 0.82, z: (r() - 0.5) * 0.9 };
      });
      for (let it = 0; it < 420; it++) {
        const tire = it < 360;
        for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
          const p = pts[i], q = pts[j], dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz) || 1e-4, m = p.r + q.r + 0.14;
          if (d >= m) continue;
          const mp = p.r ** 3, mq = q.r ** 3, push = (m - d) / d;
          p.x -= dx * push * mq / (mp + mq); p.y -= dy * push * mq / (mp + mq); p.z -= dz * push * mq / (mp + mq);
          q.x += dx * push * mp / (mp + mq); q.y += dy * push * mp / (mp + mq); q.z += dz * push * mp / (mp + mq);
        }
        for (const p of pts) {
          const d = Math.hypot(p.x, p.y, p.z) || 1e-4, m = coeur + p.r + 0.3;
          if (d < m) { const k = m / d; p.x *= k; p.y *= k; p.z *= k; }
          if (tire) { p.x *= 0.986; p.y *= 0.984; p.z *= 0.93; }
        }
      }
      const R = Math.max(coeur * 2, ...pts.map(p => Math.hypot(p.x, p.y, p.z) + p.r)), k = 10 / R;
      for (const p of pts) { p.x *= k; p.y *= k; p.z *= k; p.r *= k; }
      const res = { pts, coeur: coeur * k };
      cache.set(cle, res);
      return res;
    }
    /* the fiches of a folder with no sub-folder: a spiral of gems, the most recent in the middle */
    function dispoFichiers(n) {
      const cle = 'f|' + n.c;
      if (cache.has(cle)) return cache.get(cle);
      const N = n.f.length, r = api.alea('gemmes' + n.c);
      const pts = n.f.map((f, i) => {
        const t = N > 1 ? i / (N - 1) : 0, phi = Math.acos(1 - 2 * ((i + 0.5) / N)), th = i * 2.39996;
        const rad = N > 1 ? 2.4 + 6.4 * Math.sqrt(t) : 2.6, taille = 0.3 + 0.11 * Math.log10(1 + (f.s || 0) / 1500);
        return { f, x: Math.cos(th) * rad, y: Math.sin(th) * rad * 0.8, z: (Math.cos(phi) * 0.5 + (r() - 0.5) * 0.6) * 1.4, r: taille * (i < 12 ? 1.3 : 1) };
      });
      const res = { pts, coeur: 1.1 };
      cache.set(cle, res);
      return res;
    }
    function coeur(groupe, couleur, rayon, racine) {
      const m = new T.Mesh(new T.SphereGeometry(rayon, 40, 24), new T.MeshBasicMaterial({ color: new T.Color(couleur).multiplyScalar(racine ? 1.25 : 0.95) }));
      groupe.add(m, api.sprite(racine ? '#BFF5EC' : couleur, rayon * (racine ? 4.5 : 3.5), racine ? 0.4 : 0.3));
      return m;
    }
    /* a glimpse of what a bubble holds, at the exact place the next level will draw it */
    function apercu(e, rayonBulle) {
      const s = rayonBulle * 0.92 / 10;
      if (api.enfants(e).length) {
        const d = dispoDossiers(e), pos = new Float32Array(d.pts.length * 3);
        d.pts.forEach((p, i) => pos.set([p.x * s, p.y * s, p.z * s], i * 3));
        return api.points(pos, d.pts.map(() => e.col), d.pts.map(p => p.r * s * 2.1), { intensite: 0.55 });
      }
      const d = dispoFichiers(e), pos = new Float32Array(d.pts.length * 3);
      d.pts.forEach((p, i) => pos.set([p.x * s, p.y * s, p.z * s], i * 3));
      return api.points(pos, d.pts.map(p => api.couleurFichier(p.f)), d.pts.map(p => p.r * s * 3), { intensite: 0.8 });
    }
    function niveauDossiers(n) {
      const groupe = new T.Group(), d = dispoDossiers(n), racine = !n.parent;
      const c = coeur(groupe, n.col, d.coeur * 0.55, racine);
      const items = d.pts.map((p, i) => {
        const e = p.noeud, vide = api.poids(e) === 0, plein = api.enfants(e).length ? 0.55 : 0.8;
        const g = new T.Group(); g.position.set(p.x, p.y, p.z);
        const geo = new T.SphereGeometry(p.r, 56, 36);
        const dos = new T.Mesh(geo, api.materiauVerre(e.col, vide ? 0.25 : 0.55)); dos.material.side = T.BackSide; dos.renderOrder = 1;
        const face = new T.Mesh(geo, api.materiauVerre(e.col, vide ? 0.4 : 1)); face.renderOrder = 6;
        const lueur = api.sprite(e.col, p.r * 2.1, vide ? 0.03 : 0.07); lueur.renderOrder = 0;
        const ap = apercu(e, p.r); ap.renderOrder = 3;
        g.add(lueur, dos, ap, face); groupe.add(g);
        return {
          noeud: e, centre: new T.Vector3(p.x, p.y, p.z), rayon: p.r, pick: [face], grande: racine && i < 6, etiquetteDedans: true,
          survol(on) { face.material.uniforms.uI.value = on ? 1.9 : 1; dos.material.uniforms.uI.value = on ? 1.6 : 1; ap.material.uniforms.uI.value = on ? 1.4 : plein; },
        };
      });
      if (!racine) { const paroi = new T.Mesh(new T.SphereGeometry(10.9, 64, 40), api.materiauVerre(n.col, 0.22)); paroi.material.side = T.BackSide; paroi.renderOrder = -1; groupe.add(paroi); }
      return { groupe, rayon: 10, items, centre: { rayon: d.coeur * 0.55, pick: [c], etiquette: !racine }, elevation: 0.14 };
    }
    function niveauFichiers(n) {
      const groupe = new T.Group(), d = dispoFichiers(n), c = coeur(groupe, n.col, 0.55, false), geo = new T.IcosahedronGeometry(1, 2);
      /* the first gems are glass; past them, a folder of hundreds of fiches stays light: points, still clickable */
      const fichiers = [], gemmes = [], pickInstances = [];
      d.pts.slice(0, GEMMES).forEach((p, i) => {
        const couleur = api.couleurFichier(p.f);
        const m = new T.Mesh(geo, api.materiauVerre(couleur, 1.3)); m.scale.setScalar(p.r); m.position.set(p.x, p.y, p.z); m.renderOrder = 6; m.rotation.set(i * 0.7, i * 1.3, 0);
        const noyau = api.sprite(couleur, p.r * 1.7, 0.75); noyau.position.copy(m.position); noyau.renderOrder = 5;
        groupe.add(noyau, m); gemmes.push(m);
        fichiers.push({ fichier: p.f, centre: m.position.clone(), rayon: p.r, pick: [m], etiquette: i < 12,
          choisir(on) { m.material.uniforms.uI.value = on ? 2.4 : 1; noyau.scale.setScalar(p.r * (on ? 3.4 : 1.7)); },
          survol(on) { if (m.material.uniforms.uI.value < 2.3) m.material.uniforms.uI.value = on ? 1.8 : 1; } });
      });
      const reste = d.pts.slice(GEMMES);
      if (reste.length) {
        const pos = new Float32Array(reste.length * 3), liste = reste.map((p, j) => { pos.set([p.x, p.y, p.z], j * 3); return { fichier: p.f, centre: new T.Vector3(p.x, p.y, p.z), rayon: p.r, etiquette: false }; });
        const nuage = api.points(pos, reste.map(p => api.couleurFichier(p.f)), reste.map(p => p.r * 1.6), { intensite: 0.9 });
        nuage.userData.fichiers = liste; groupe.add(nuage); pickInstances.push(nuage); fichiers.push(...liste);
      }
      const paroi = new T.Mesh(new T.SphereGeometry(10.9, 64, 40), api.materiauVerre(n.col, 0.22)); paroi.material.side = T.BackSide; paroi.renderOrder = -1;
      groupe.add(paroi);
      return { groupe, rayon: 10, fichiers, pickInstances, centre: { rayon: 0.55, pick: [c] }, elevation: 0.12, anime(t, dt) { for (const m of gemmes) m.rotation.y += dt * 0.25; } };
    }
    return { plan: 'xy', niveau: n => api.feuille(n) ? niveauFichiers(n) : niveauDossiers(n) };
  },
};
