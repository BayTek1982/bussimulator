/* STADTLINIE – Verkehr: Ampel-Lichter, Autos, Fußgänger und Fahrgäste */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U, Gf = SB.Gfx, C = SB.City;
  const DIRS = C.DIRS, LANE = C.LANE;
  const CLOTH = [0x23262b, 0x2b3a55, 0x4a5560, 0x8a8f96, 0xd9d6cc, 0x6b4a36, 0x556046, 0x7a1f24, 0x2e6fb0, 0xc0392b, 0xe0a020, 0x2f8f5a, 0xd86a8a, 0x3aa0b8, 0x7a4ab0, 0xf07d1a, 0x30343c, 0xe9e9e4];
  const K3 = (hex) => { const c = U.col(hex); return [c.r, c.g, c.b]; };
  const W3 = [1, 1, 1], Z4 = [0, 0, 0, 0], UVW = [0.879, 0.75], sh = (k) => [k, k, k];

  // ---------- Netz-Sammler ----------
  // Eckpunkt: [x, y, z, r, g, b, a0, a1, a2, a3, u, v]; gleiche Punkte derselben Gruppe bekommen eine gemeinsame, geglättete Normale
  const vx = (x, y, z, c, a, u, v) => [x, y, z, c[0], c[1], c[2], a[0], a[1], a[2], a[3], u || 0, v || 0];
  function Net() { this.t = []; }
  Net.prototype.tri = function (a, b, c, g) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz);
    if (l > 1e-9) this.t.push([a, b, c, g || 0, nx / l, ny / l, nz / l]);
  };
  Net.prototype.quad = function (a, b, c, d, g) { this.tri(a, b, c, g); this.tri(a, c, d, g); };
  // an = Name des Zusatz-Attributs (4 Werte); def = Grundfarben für die drei Farb-Gewichte (nur Figuren)
  Net.prototype.build = function (an, def) {
    const T = this.t, ids = new Map(), acc = [], cid = [], vid = new Map(), P = [], N = [], Cc = [], Kc = [], A = [], UV = [], idx = [];
    for (const t of T) for (let k = 0; k < 3; k++) {
      const v = t[k], p = t[(k + 1) % 3], q = t[(k + 2) % 3], ks = t[3] + '|' + Math.round(v[0] * 5000) + '|' + Math.round(v[1] * 5000) + '|' + Math.round(v[2] * 5000);
      let id = ids.get(ks); if (id === undefined) { id = acc.length; ids.set(ks, id); acc.push([0, 0, 0]); }
      const ax = p[0] - v[0], ay = p[1] - v[1], az = p[2] - v[2], bx = q[0] - v[0], by = q[1] - v[1], bz = q[2] - v[2];
      const w = Math.acos(U.clamp((ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1), -1, 1)), n = acc[id];
      n[0] += t[4] * w; n[1] += t[5] * w; n[2] += t[6] * w; cid.push(id);
    }
    let q = 0;
    for (const t of T) for (let k = 0; k < 3; k++) {
      const v = t[k], id = cid[q++]; let ks = '' + id; for (let m = 3; m < 12; m++) ks += '|' + Math.round(v[m] * 2000);
      let i = vid.get(ks);
      if (i === undefined) {
        i = P.length / 3; vid.set(ks, i);
        const n = acc[id], l = Math.hypot(n[0], n[1], n[2]) || 1, f = [1, 1, 1];
        if (def) for (let m = 0; m < 3; m++) f[m] = 1 - v[6] - v[7] - v[8] + v[6] * def[0][m] + v[7] * def[1][m] + v[8] * def[2][m];
        P.push(v[0], v[1], v[2]); N.push(n[0] / l, n[1] / l, n[2] / l); Cc.push(v[3] * f[0], v[4] * f[1], v[5] * f[2]); Kc.push(v[3], v[4], v[5]); A.push(v[6], v[7], v[8], v[9]); UV.push(v[10], v[11]);
      }
      idx.push(i);
    }
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', F(P, 3)); g.setAttribute('normal', F(N, 3)); g.setAttribute('uv', F(UV, 2)); g.setAttribute('color', F(Cc, 3));
    if (an) g.setAttribute(an, F(A, 4));
    if (def) g.setAttribute('aK', F(Kc, 3));
    g.setIndex(idx); g.userData.tris = idx.length / 3;
    return g;
  };
  // Viereck (oder Dreieck, wenn d = c), das sicher in Richtung dir zeigt
  function face(net, a, b, c, d, dir, g) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], wx = d[0] - b[0], wy = d[1] - b[1], wz = d[2] - b[2];
    if ((uy * wz - uz * wy) * dir[0] + (uz * wx - ux * wz) * dir[1] + (ux * wy - uy * wx) * dir[2] >= 0) net.quad(a, b, c, d, g); else net.quad(a, d, c, b, g);
  }
  // Schlauch über fertige Ringe (gleich viele Eckpunkte je Ring); Flächen zeigen von der Ringmitte weg; cap: 1 = Anfang zu, 2 = Ende zu, 3 = beide
  function tube(net, R, g, cap, ord) {
    const n = R[0].length, mid = R.map((r) => { const m = [0, 0, 0]; for (const v of r) { m[0] += v[0] / n; m[1] += v[1] / n; m[2] += v[2] / n; } return m; });
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < n; j++) {
      const a = R[i][j], b = R[i][(j + 1) % n], c = R[i + 1][(j + 1) % n], d = R[i + 1][j];
      if (ord) net.quad(a, b, c, d, g);
      else face(net, a, b, c, d, [(a[0] + b[0] + c[0] + d[0]) / 4 - (mid[i][0] + mid[i + 1][0]) / 2, (a[1] + b[1] + c[1] + d[1]) / 4 - (mid[i][1] + mid[i + 1][1]) / 2, (a[2] + b[2] + c[2] + d[2]) / 4 - (mid[i][2] + mid[i + 1][2]) / 2], g);
    }
    for (const e of [0, 1]) if (cap & (e + 1)) {
      const i = e ? R.length - 1 : 0, m = mid[i]; let k = i;
      do { k += e ? -1 : 1; } while (k > 0 && k < R.length - 1 && Math.hypot(mid[k][0] - m[0], mid[k][1] - m[1], mid[k][2] - m[2]) < 1e-5);
      const dir = [m[0] - mid[k][0], m[1] - mid[k][1], m[2] - mid[k][2]], cv = R[i][0].slice(); cv[0] = m[0]; cv[1] = m[1]; cv[2] = m[2];
      for (let j = 0; j < n; j++) face(net, cv, R[i][j], R[i][(j + 1) % n], R[i][(j + 1) % n], dir, g);
    }
  }
  // waagerechter Ring: Höhe y, Halbachsen rx/rz, Farbe, Gewichte, Versatz nach vorn; e < 1 macht ihn kantiger; Punkt 0 zeigt nach vorn (+z)
  const oval = (seg, y, rx, rz, col, w, cz, e) => {
    const r = [], p = e || 1;
    for (let j = 0; j < seg; j++) { const a = (j / seg) * 6.28319, s = Math.sin(a), c = Math.cos(a); r.push(vx(rx * Math.sign(s) * Math.pow(Math.abs(s), p), y, (cz || 0) + rz * Math.sign(c) * Math.pow(Math.abs(c), p), col, w)); }
    return r;
  };
  // Quader aus acht Ecken (unten vier, oben vier); dz schiebt die Oberseite nach vorn/hinten; Flächen zeigen vom Mittelpunkt weg
  const boxP = (x0, y0, z0, x1, y1, z1, dz) => [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0 + (dz || 0)], [x1, y1, z0 + (dz || 0)], [x1, y1, z1 + (dz || 0)], [x0, y1, z1 + (dz || 0)]];
  const HF = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  function hexa(net, P, col, mat, g, open) {
    const v = P.map((q) => vx(q[0], q[1], q[2], col, mat, UVW[0], UVW[1])), m = [0, 0, 0];
    for (const q of P) { m[0] += q[0] / 8; m[1] += q[1] / 8; m[2] += q[2] / 8; }
    HF.forEach((fi, k) => {
      if (open && k === 0) return;
      const a = v[fi[0]], b = v[fi[1]], c = v[fi[2]], d = v[fi[3]];
      face(net, a, b, c, d, [(a[0] + b[0] + c[0] + d[0]) / 4 - m[0], (a[1] + b[1] + c[1] + d[1]) / 4 - m[1], (a[2] + b[2] + c[2] + d[2]) / 4 - m[2]], g);
    });
  }
  // eigene Zeilen für die eingebauten Shader: Farbe je Exemplar nur dort, wo die Maske es will; Glanz je Eckpunkt
  // kind: 'body' (Lack + Kennzeichen je Auto), 'part' (Räder, Leuchten), 'fig' (Figuren: drei Farben, Frisur)
  function hook(mat, kind) {
    const fig = kind === 'fig', body = kind === 'body';
    mat.onBeforeCompile = (s) => {
      let v = s.vertexShader, f = s.fragmentShader;
      v = v.replace('#include <common>', '#include <common>\n' + (fig ? 'attribute vec3 aK; attribute vec4 aW; attribute vec3 iB; attribute vec3 iC; attribute float iV;' : 'attribute vec4 aM; varying vec3 vM;' + (body ? ' attribute float iP;' : '')));
      v = v.replace('#include <color_vertex>', '#include <color_vertex>\n' + (fig
        ? '#ifdef USE_INSTANCING_COLOR\nvColor.xyz = aK * (aW.x * instanceColor.xyz + aW.y * iB + aW.z * iC + (1.0 - aW.x - aW.y - aW.z));\n#endif'
        : 'vM = aM.xyz;\n#ifdef USE_INSTANCING_COLOR\nvColor.xyz = color.xyz * mix(vec3(1.0), instanceColor.xyz, aM.w);\n#endif'));
      if (fig) v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aW.w > 0.5 && abs(aW.w - iV) > 0.5) transformed = vec3(0.0, 1.6, 0.0);');
      if (body) v = v.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_UV\n{ float pf = step(1.5, uv.x); vUv -= vec2(2.0, iP) * pf; }\n#endif');
      if (!fig) f = f.replace('#include <common>', '#include <common>\nvarying vec3 vM;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef CLEARCOAT\nmaterial.clearcoat *= vM.z;\n#endif');
      s.vertexShader = v; s.fragmentShader = f;
    };
    mat.customProgramCacheKey = () => 'sbv_' + kind;
    return mat;
  }

  // ---------- Figuren: Form ----------
  let PG = null;
  // Figur aus Teilen: Kleidung (wird eingefärbt), Rest (Kopf, Haare, Hals, Hände), Bein (Drehpunkt an der Hüfte); Ursprung an den Füßen
  // zusätzlich für die Fußgänger: torso, arm (Drehpunkt an der Schulter), head (mit drei Frisuren)
  function geo() {
    if (PG) return PG;
    const A = [1, 0, 0, 0], B = [0, 1, 0, 0], Cw = [0, 0, 1, 0];
    function torso(net) {
      const R = [[0.795, 0.15, 0.1, 0, 0.8, Cw], [0.88, 0.164, 0.112, 0.001, 0.95, Cw], [0.96, 0.157, 0.108, 0.003, 1, Cw], [0.96, 0.157, 0.108, 0.003, 0.92], [1.08, 0.15, 0.104, 0.006, 1], [1.21, 0.163, 0.114, 0.01, 1], [1.32, 0.178, 0.12, 0.01, 1], [1.405, 0.18, 0.104, 0.002, 1], [1.455, 0.112, 0.08, -0.006, 0.96], [1.492, 0.06, 0.064, -0.008, 0.88]]
        .map((r) => oval(10, r[0], r[1], r[2], sh(r[4]), r[5] || A, r[3], 0.85));
      for (const [i, js] of [[7, [0]], [8, [0]], [9, [0, 1, 9]]]) for (const j of js) { R[i][j][6] = 0; R[i][j][7] = 1; }      // Hemd im Ausschnitt
      tube(net, R, 1, 1);                                                                    // oben offen: dort sitzt der Hals
    }
    // Rumpf: unten Hosenbund (Farbe C), darüber Oberteil (Farbe A), im Ausschnitt Hemd (Farbe B)
    // Arm: Ärmel (oben Farbe A, Unterarm Farbe C) und Hand; px/py = Schulter, tilt = leicht abgespreizt
    function arm(nS, nH, px, py, tilt, wH, g) {
      const c = Math.cos(tilt), s = Math.sin(tilt), mv = (R) => { for (const v of R) { const x = v[0], y = v[1]; v[0] = px + x * c - y * s; v[1] = py + x * s + y * c; } return R; };
      tube(nS, [[0.045, 0.02, 0, A], [0.025, 0.044, 0, A], [-0.03, 0.054, 0, A], [-0.29, 0.042, 0.004, A], [-0.29, 0.042, 0.004, Cw], [-0.42, 0.037, 0.016, Cw], [-0.545, 0.031, 0.032, Cw]].map((r) => mv(oval(6, r[0], r[1], r[1], W3, r[3], r[2]))), g, 1);
      tube(nH, [[-0.545, 0.022, 0.026, 0.032], [-0.6, 0.019, 0.04, 0.04], [-0.675, 0.018, 0.038, 0.048], [-0.728, 0.011, 0.022, 0.054]].map((r) => mv(oval(6, r[0], r[1], r[2], W3, wH, r[3]))), g + 1, 2);
    }
    // Bein: Oberschenkel (Farbe A), Unterschenkel (Farbe C), Schuh (Farbe B); Drehpunkt an der Hüfte
    function leg(net) {
      tube(net, [[0.04, 0.066, 0.08, 0, A, 0.9], [-0.05, 0.086, 0.098, 0, A, 1], [-0.22, 0.076, 0.086, 0.004, A, 1], [-0.4, 0.055, 0.062, 0.006, A, 1], [-0.4, 0.055, 0.062, 0.006, Cw, 1], [-0.57, 0.051, 0.058, -0.008, Cw, 1], [-0.762, 0.044, 0.05, -0.004, Cw, 0.85]]
        .map((r) => oval(7, r[0], r[1], r[2], sh(r[5]), r[4], r[3])), 1, 0);
      tube(net, [[-0.085, 0.03, -0.778], [-0.04, 0.045, -0.75], [0.06, 0.049, -0.758], [0.15, 0.047, -0.8], [0.192, 0.03, -0.815]].map((r) => {
        const hw = r[1], t = r[2], b = -0.838, m = b + (t - b) * 0.5;
        return [[-hw, b, 0.45], [hw, b, 0.45], [hw, m, 1], [hw * 0.6, t, 1], [-hw * 0.6, t, 1], [-hw, m, 1]].map((q) => vx(q[0], q[1], r[0], sh(q[2]), B));
      }), 2, 3);
    }
    // Schädel: Ringe vom Kinn bis zum Scheitel [y, halbe Breite, halbe Tiefe, Versatz nach vorn]
    const SK = [[1.508, 0.026, 0.03, 0.04], [1.53, 0.053, 0.06, 0.024], [1.57, 0.068, 0.081, 0.01], [1.62, 0.075, 0.091, 0.002], [1.67, 0.075, 0.093, -0.002], [1.716, 0.063, 0.081, -0.004], [1.744, 0.038, 0.05, -0.006]];
    const skull = (y) => { let i = 0; while (i < SK.length - 2 && y > SK[i + 1][0]) i++; const a = SK[i], b = SK[i + 1], t = U.clamp((y - a[0]) / (b[0] - a[0]), 0, 1); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]; };
    const fz = (x, y) => { const s = skull(y); return s[2] + s[1] * Math.sqrt(Math.max(0, 1 - (x * x) / (s[0] * s[0]))); };
    // Frisur v: 1 kurz, 2 lang, 3 Mütze (Farbe C)
    function hair(net, v) {
      const W = v === 3 ? [0, 0, 1, v] : [0, 1, 0, v], rows = v === 2 ? [0, 0.3, 0.62, 0.86, 1] : [0, 0.45, 0.8, 1], R = [];
      for (const t of rows) {
        const r = [];
        for (let j = 0; j < 10; j++) {
          const a = (j / 10) * 6.28319, b = a > Math.PI ? 6.28319 - a : a;                 // b: Winkel von vorn (0) nach hinten (π)
          const yl = v === 3 ? 1.672 + 0.022 * U.smooth(1.3, 0.3, b) : v === 2 ? U.lerp(1.706, 1.44, U.smooth(0.75, 1.5, b)) : b < 0.75 ? 1.708 : b < 1.9 ? U.lerp(1.708, 1.632, (b - 0.75) / 1.15) : U.lerp(1.632, 1.574, U.smooth(1.9, 2.6, b));
          const y = yl + (1.762 - yl) * t, s = skull(Math.max(y, 1.61)), k = t >= 1 ? 0 : 1, o = (v === 3 ? 0.014 : v === 2 ? 0.013 : 0.008) + 0.008 * t;
          r.push(vx(k * (s[0] + o) * Math.sin(a), y, s[2] + k * (s[1] + o) * Math.cos(a), sh(0.86 + 0.14 * t), W));
        }
        R.push(r);
      }
      tube(net, R, 10 + v, 0);
      if (v === 2) for (let i = 0; i < 2; i++) for (let j = 0; j < 10; j++) {                // lange Haare auch von innen sichtbar
        const q = [R[i][j], R[i][(j + 1) % 10], R[i + 1][(j + 1) % 10], R[i + 1][j]].map((p) => { const d = p.slice(); d[3] *= 0.6; d[4] *= 0.6; d[5] *= 0.6; return d; });
        if (Math.min(q[0][1], q[1][1]) < 1.6) face(net, q[0], q[1], q[2], q[3], [-(q[0][0] + q[2][0]), 0, -(q[0][2] + q[2][2])], 20);
      }
    }
    function head(net, hairs) {
      tube(net, SK.map((r) => oval(10, r[0], r[1], r[2], W3, A, r[3])), 1, 2);
      tube(net, [oval(8, 1.43, 0.052, 0.055, sh(0.84), A, -0.012), oval(8, 1.54, 0.046, 0.05, sh(0.9), A, -0.004)], 2, 0);
      const cE = K3(0x14100c), FW = [0, 0, 1], cM = [0.72, 0.42, 0.4];
      for (const sx of [1, -1]) {                                                                // Augen und Brauen
        const q = (x, y, o, c, w) => vx(sx * x, y, fz(x, y) + o, c, w);
        face(net, q(0.019, 1.64, 0.002, cE, Z4), q(0.043, 1.64, 0.002, cE, Z4), q(0.043, 1.652, 0.002, cE, Z4), q(0.019, 1.652, 0.002, cE, Z4), FW, 3);
        face(net, q(0.014, 1.664, 0.003, sh(0.7), B), q(0.047, 1.666, 0.003, sh(0.7), B), q(0.047, 1.672, 0.003, sh(0.7), B), q(0.014, 1.67, 0.003, sh(0.7), B), FW, 3);
      }
      const nt = vx(0, 1.655, fz(0, 1.655) + 0.003, sh(0.97), A), tip = vx(0, 1.607, fz(0, 1.607) + 0.024, W3, A), un = vx(0, 1.594, fz(0, 1.594) + 0.004, sh(0.8), A);
      for (const sx of [1, -1]) { const bs = vx(sx * 0.015, 1.6, fz(0.015, 1.6) + 0.002, sh(0.9), A); face(net, nt, bs, tip, tip, [sx, 0, 1], 4); face(net, bs, un, tip, tip, [sx, -1, 1], 4); }
      const m = (x, y) => vx(x, y, fz(x, y) + 0.002, cM, A);
      face(net, m(-0.02, 1.553), m(0.02, 1.553), m(0.02, 1.56), m(-0.02, 1.56), FW, 5);
      for (const h of hairs) hair(net, h);
    }
    const nT = new Net(), nA = new Net(), nL = new Net(), nH = new Net(), nC = new Net(), nR = new Net(), dS = K3(0xdca780), dH = K3(0x3a2a1c), dT = K3(0x2a3140);
    torso(nT); arm(nA, nA, 0, 0, 0, B, 1); leg(nL); head(nH, [1, 2, 3]);
    torso(nC); arm(nC, nR, 0.2, 1.385, 0.07, A, 30); arm(nC, nR, -0.2, 1.385, -0.07, A, 40); head(nR, [1]);
    return (PG = {
      cloth: nC.build('aW', [W3, W3, W3]), rest: nR.build('aW', [dS, dH, dH]), leg: nL.build('aW', [dT, K3(0x191919), dT]),
      torso: nT.build('aW', [W3, W3, W3]), arm: nA.build('aW', [W3, dS, W3]), head: nH.build('aW', [dS, dH, K3(0x30343c)]),
    });
  }

  // ---------- Figuren ----------
  const SKIN = [0xf1cdb0, 0xe8bc98, 0xdca780, 0xc68e62, 0x9a6a44, 0x61402a].map(K3), HAIR = [0x15110e, 0x2a1d15, 0x4b3322, 0x7a5632, 0xb4925a, 0x8a3d1e, 0x8f8f8c, 0xd9d7d1].map(K3);
  const TROU = [0x1b1e25, 0x2a3140, 0x33415b, 0x52657f, 0x3a3a3c, 0x6d6759, 0x8c7c60, 0x2d3a2e].map(K3), SHOE = [0x131313, 0x2b1d15, 0x4c3626, 0xdddbd5, 0x6a6e74].map(K3), SHIRT = [0xf0efea, 0xcdd9e6, 0xe9e2d0].map(K3);
  function people(parent, max) {
    const g = geo(), mat = hook(Gf.mat({ vertexColors: true, roughness: 0.82 }), 'fig'), one = new THREE.Color(1, 1, 1);
    // Farben je Figur müssen angelegt sein, solange count noch die volle Anzahl ist
    const mk = (ge, n) => {
      const gg = ge.clone(); for (const [k, sz] of [['iB', 3], ['iC', 3], ['iV', 1]]) gg.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * sz), sz));
      const im = new THREE.InstancedMesh(gg, mat, n); im.setColorAt(0, one); im.frustumCulled = false; im.castShadow = true; im.count = 0; parent.add(im);
      return { im, at: gg.attributes, m: im.instanceMatrix.array, a: im.instanceColor.array, b: gg.attributes.iB.array, c: gg.attributes.iC.array, v: gg.attributes.iV.array };
    };
    const mT = mk(g.torso, max), mH = mk(g.head, max), mA = mk(g.arm, max * 2), mL = mk(g.leg, max * 2), all = [mT, mH, mA, mL];
    const list = [], Mx = new THREE.Matrix4(), Lm = new THREE.Matrix4(), Wm = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
    const limb = (arr, i, px, py, rx, rz) => { Lm.makeRotationFromEuler(eu.set(rx, 0, rz, 'ZXY')); Lm.elements[12] = px; Lm.elements[13] = py; Wm.multiplyMatrices(Mx, Lm); Wm.toArray(arr, i * 16); };
    const c3 = (arr, i, c) => { arr[i * 3] = c[0]; arr[i * 3 + 1] = c[1]; arr[i * 3 + 2] = c[2]; };
    const rI = (n) => (Math.random() * n) | 0;
    const P = { list };
    P.add = function (x, z, yaw, col) {
      const p = { x, z, yaw, col: U.col(col == null ? CLOTH[(Math.random() * CLOTH.length) | 0] : col), ph: Math.random() * 6, walk: false, tx: x, tz: z, spd: 1.3, cb: null, y: C.KERB, sc: 0.93 + Math.random() * 0.13, dead: false, loop: null };
      // Aussehen: Haut, Haare, Frisur, Hose, Schuhe, kurze Ärmel
      const si = (Math.pow(Math.random(), 1.5) * 6) | 0, hs = Math.random(), short = Math.random() < 0.3;
      p.cc = [p.col.r, p.col.g, p.col.b]; p.sk = SKIN[si]; p.hr = HAIR[si >= 4 ? rI(2) : Math.random() < 0.15 ? 6 + rI(2) : rI(6)]; p.hat = K3(CLOTH[rI(8)]);
      p.hs = hs < 0.46 ? 1 : hs < 0.78 ? 2 : hs < 0.9 ? 3 : 9; p.tr = TROU[rI(TROU.length)]; p.sho = SHOE[rI(SHOE.length)];
      p.fore = short ? p.sk : p.cc; p.low = short && Math.random() < 0.3 ? p.sk : p.tr; p.shirt = Math.random() < 0.5 ? p.cc : SHIRT[rI(3)];
      p.bw = 0.92 + Math.random() * 0.2; p.ap = (Math.random() - 0.5) * 0.1;
      list.push(p); return p;
    };
    P.go = function (p, x, z, cb, spd) { p.tx = x; p.tz = z; p.walk = true; p.cb = cb || null; if (spd) p.spd = spd; };
    P.remove = function (p) { p.dead = true; };
    P.clear = function () { list.length = 0; };
    P.update = function (dt) {
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) if (list[i].dead) list.splice(i, 1);
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p.walk) {
          const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz), st = p.spd * dt;
          if (d <= st) { p.x = p.tx; p.z = p.tz; p.walk = false; const cb = p.cb; p.cb = null; if (cb) cb(p); }
          else { p.x += (dx / d) * st; p.z += (dz / d) * st; p.yaw += U.wrapPi(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 9); p.ph += dt * p.spd * 5.4; }
          if (P.ground) p.y = P.ground(p.x, p.z);
        }
        if (p.dead || n >= max) continue;
        const sw = p.walk ? Math.sin(p.ph) * 0.46 : 0;
        v3.set(p.x, p.y + (p.walk ? Math.abs(Math.cos(p.ph)) * 0.025 : 0), p.z); qt.setFromEuler(eu.set(p.walk ? 0.04 : 0, p.yaw, 0, 'YXZ')); s3.set(p.sc * p.bw, p.sc, p.sc * p.bw); Mx.compose(v3, qt, s3);
        Mx.toArray(mT.m, n * 16); Mx.toArray(mH.m, n * 16);
        limb(mL.m, n * 2, 0.1, 0.84, sw, 0); limb(mL.m, n * 2 + 1, -0.1, 0.84, -sw, 0);
        limb(mA.m, n * 2, 0.2, 1.385, -sw * 0.6 + p.ap, 0.07); limb(mA.m, n * 2 + 1, -0.2, 1.385, sw * 0.6 + p.ap, -0.07);
        c3(mT.a, n, p.cc); c3(mT.b, n, p.shirt); c3(mT.c, n, p.tr); c3(mH.a, n, p.sk); c3(mH.b, n, p.hr); c3(mH.c, n, p.hat); mH.v[n] = p.hs;
        for (let k = 0; k < 2; k++) { c3(mA.a, n * 2 + k, p.cc); c3(mA.b, n * 2 + k, p.sk); c3(mA.c, n * 2 + k, p.fore); c3(mL.a, n * 2 + k, p.tr); c3(mL.b, n * 2 + k, p.sho); c3(mL.c, n * 2 + k, p.low); }
        n++;
      }
      mT.im.count = mH.im.count = n; mA.im.count = mL.im.count = n * 2;
      for (const m of all) { m.im.instanceMatrix.needsUpdate = true; m.im.instanceColor.needsUpdate = true; m.at.iB.needsUpdate = true; m.at.iC.needsUpdate = true; m.at.iV.needsUpdate = true; }
    };
    return P;
  }

  // ---------- Ampel-Lichter ----------
  function signals(parent, city, world) {
    const list = world.signals, n = list.length * 2, gl = new THREE.CircleGeometry(0.105, 12);
    const mk = () => { const m = new THREE.InstancedMesh(gl, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n); m.frustumCulled = false; parent.add(m); return m; };
    const R = mk(), Y = mk(), Gn = mk(), all = [R, Y, Gn], dm = new THREE.Object3D();
    const ON = [new THREE.Color(5, 0.25, 0.15), new THREE.Color(4, 2.2, 0.1), new THREE.Color(0.2, 4.2, 1.0)], OFF = [new THREE.Color(0.16, 0.02, 0.02), new THREE.Color(0.14, 0.09, 0.01), new THREE.Color(0.02, 0.13, 0.04)];
    list.forEach((s, i) => {
      s.st = -1;
      s.heads.forEach((h, k) => all.forEach((m, j) => { dm.rotation.y = s.yaw; dm.position.set(h[0], h[1] + 0.31 - j * 0.31, h[2]); dm.updateMatrix(); m.setMatrixAt(i * 2 + k, dm.matrix); m.setColorAt(i * 2 + k, OFF[j]); }));
    });
    return {
      update(T) {
        let ch = false;
        for (let i = 0; i < list.length; i++) {
          const s = list[i], st = city.sig(s.node, s.axis, T);
          if (st === s.st) continue;
          s.st = st; ch = true;
          for (let k = 0; k < 2; k++) { const q = i * 2 + k; R.setColorAt(q, st >= 2 ? ON[0] : OFF[0]); Y.setColorAt(q, st === 1 || st === 3 ? ON[1] : OFF[1]); Gn.setColorAt(q, st === 0 ? ON[2] : OFF[2]); }
        }
        if (ch) for (const m of all) m.instanceColor.needsUpdate = true;
      },
    };
  }

  // ---------- Autos: Formen ----------
  // glatte Kurve durch Stützpunkte [z, Wert], ohne Überschwingen
  function curve(p) {
    const n = p.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
    for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
    return function (z) {
      if (z <= p[0][0]) return p[0][1];
      if (z >= p[n - 1][0]) return p[n - 1][1];
      let i = 0; while (z > p[i + 1][0]) i++;
      const h = p[i + 1][0] - p[i][0], t = (z - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
    };
  }
  // Lackfarben mit Häufigkeit: viel Weiß, Silber, Grau, Schwarz, dazu einige Farben
  const PAINT = [[0xd4d6d4, 16], [0xc3c7cc, 12], [0x8b9096, 9], [0x4a4e54, 9], [0x15171a, 12], [0x1d2c4d, 6], [0x2a5a9a, 3], [0x9c1820, 5], [0x5a141a, 2], [0x2d4a3a, 2], [0xb9ab8c, 2], [0x55402f, 1.5], [0xd2691e, 1], [0xd7b520, 0.8], [0x86aac6, 2]];
  const PAINTV = [[0xd4d6d4, 30], [0xc3c7cc, 6], [0x4a4e54, 3], [0xd7b520, 3], [0x2a5a9a, 2], [0x9c1820, 2], [0x15171a, 2]];
  const pickW = (l, q) => { let tot = 0; for (const e of l) tot += e[1]; q *= tot; for (const e of l) { if (q < e[1]) return e[0]; q -= e[1]; } return l[0][0]; };
  // Bauarten (erfunden). Maße in Metern, +z vorn; s = Längen-Maß (halbe Länge = 2,15 · s), W = halbe Breite, R = Radhalbmesser
  // Linien über die Länge: plan = halbe Breite, bot = Unterkante, belt = Fensterlinie, edge = Dachkante/Oberkante Kotflügel, top = Mittellinie oben
  const TYPES = [
    { // Kleinwagen mit Schrägheck
      s: 0.96, W: 0.86, R: 0.3, zf: 1.25, zr: -1.32, k: 0.34, bulge: [0.035, 0.02], pal: PAINT,
      plan: [[-2.064, 0.6], [-2.03, 0.72], [-1.95, 0.795], [-1.7, 0.84], [-1, 0.858], [0.2, 0.86], [1.3, 0.85], [1.8, 0.83], [1.964, 0.79], [2.034, 0.72], [2.064, 0.6]],
      bot: [[-2.064, 0.36], [-2.03, 0.3], [-1.95, 0.255], [-1.75, 0.21], [-1, 0.19], [0.9, 0.19], [1.75, 0.21], [1.964, 0.24], [2.034, 0.275], [2.064, 0.32]],
      belt: [[-2.064, 0.8], [-2.03, 0.87], [-1.95, 0.925], [-1.5, 0.955], [-0.4, 0.93], [0.62, 0.895], [1.3, 0.835], [1.8, 0.765], [1.964, 0.7], [2.034, 0.655], [2.064, 0.61]],
      edge: [[-2.064, 0.83], [-2.03, 0.9], [-1.95, 0.955], [-1.62, 1.385], [-1, 1.41], [-0.3, 1.4], [-0.02, 1.365], [0.62, 0.925], [0.8, 0.905], [1.3, 0.857], [1.8, 0.787], [1.964, 0.735], [2.034, 0.695], [2.064, 0.65]],
      top: [[-2.064, 0.86], [-2.03, 0.925], [-1.95, 0.985], [-1.62, 1.425], [-1, 1.458], [-0.2, 1.45], [0.08, 1.41], [0.72, 1], [0.8, 0.935], [1.3, 0.902], [1.8, 0.832], [1.964, 0.78], [2.034, 0.74], [2.064, 0.69]],
      st: [-2.064, -2.03, -1.95, -1.62, -1.48, -0.56, -0.48, 0.08, 0.5, 0.62, 0.72, 0.8, 1.8, 1.964, 2.034, 2.064],
      ws: [[0.08, 0.72]], cw: [[0.72, 0.8]], rs: [[-1.95, -1.62]], sg: [[-1.48, -0.56], [-0.48, 0.5]], bp: [[-0.56, -0.48], [0.5, 0.62]], sgl: [-1.48, 0.5],
      cab: [-1.93, 0.72], roof: [-1.58, 0.06], seat: [-0.3, -1.1], mir: 0.44, fin: -1.3,
      seam: [[[0.8, 0.01], [0.8, 0.45]], [[-0.52, 0.01], [-0.52, 0.45]], [[-0.96, 0.01], [-1, 0.2], [-1.27, 0.45]]], hood: [[0.8, 1.9]], hand: [[-0.38, 0.4], [-0.86, 0.4]], flap: [-1.62, 0.37],
      fr: { gr: [0.4, 0.585, 0.665], it: [0.5, 0.335, 0.43], fog: [0.64, 0.385], pl: 0.5 }, re: { pl: 0.62, it: [0.55, 0.37, 0.45], gate: [0.62, 0.5] },
      hl: [0.7, 0.068, 8, 62, 0.05], tl: [0.905, 0.065, 22, 55, 0.01],
    },
    { // Limousine mit Stufenheck
      s: 1.04, W: 0.89, R: 0.315, zf: 1.36, zr: -1.38, k: 0.36, bulge: [0.035, 0.02], pal: PAINT,
      plan: [[-2.236, 0.62], [-2.2, 0.75], [-2.12, 0.82], [-1.85, 0.865], [-1, 0.888], [0.2, 0.89], [1.4, 0.88], [1.95, 0.855], [2.136, 0.81], [2.206, 0.74], [2.236, 0.62]],
      bot: [[-2.236, 0.36], [-2.2, 0.295], [-2.12, 0.25], [-1.9, 0.21], [-1, 0.185], [1, 0.185], [1.9, 0.205], [2.136, 0.235], [2.206, 0.27], [2.236, 0.315]],
      belt: [[-2.236, 0.8], [-2.2, 0.87], [-2.12, 0.925], [-1.6, 0.955], [-0.4, 0.935], [0.7, 0.9], [1.4, 0.84], [1.95, 0.77], [2.136, 0.7], [2.206, 0.655], [2.236, 0.61]],
      edge: [[-2.236, 0.825], [-2.2, 0.895], [-2.12, 0.95], [-1.62, 0.985], [-1, 1.375], [-0.45, 1.39], [-0.08, 1.355], [0.7, 0.93], [0.9, 0.905], [1.4, 0.862], [1.95, 0.792], [2.136, 0.735], [2.206, 0.695], [2.236, 0.65]],
      top: [[-2.236, 0.86], [-2.2, 0.925], [-2.12, 0.975], [-1.66, 1.005], [-1.026, 1.415], [-0.45, 1.435], [0.05, 1.4], [0.82, 0.995], [0.9, 0.935], [1.4, 0.907], [1.95, 0.837], [2.136, 0.78], [2.206, 0.74], [2.236, 0.69]],
      st: [-2.236, -2.2, -2.12, -1.66, -0.5, -0.42, 0.05, 0.56, 0.7, 0.82, 0.9, 1.95, 2.136, 2.206, 2.236],
      ws: [[0.05, 0.82]], cw: [[0.82, 0.9]], rs: [[-1.66, -1.03]], sg: [[-1.38, -0.5], [-0.42, 0.56]], bp: [[-0.5, -0.42], [0.56, 0.7]], sgl: [-1.38, 0.56],
      cab: [-1.64, 0.82], roof: [-1, 0.03], seat: [-0.25, -1.05], mir: 0.5, fin: -0.85,
      seam: [[[0.9, 0.01], [0.9, 0.45]], [[-0.46, 0.01], [-0.46, 0.45]], [[-1, 0.01], [-1.04, 0.2], [-1.32, 0.45]]], hood: [[0.9, 2.07], [-1.64, -2.1]], hand: [[-0.32, 0.4], [-0.88, 0.4]], flap: [-1.8, 0.38],
      fr: { gr: [0.42, 0.585, 0.665], it: [0.52, 0.33, 0.425], fog: [0.66, 0.38], pl: 0.5 }, re: { pl: 0.66, it: [0.56, 0.37, 0.45], gate: [0.6, 0.56] },
      hl: [0.7, 0.062, 8, 62, 0.05], tl: [0.9, 0.05, 15, 55, 0.01],
    },
    { // Geländekombi
      s: 1.125, W: 0.9, R: 0.36, zf: 1.47, zr: -1.43, k: 0.3, bulge: [0.035, 0.02], pal: PAINT, clad: true, rails: [-1.75, -0.05],
      plan: [[-2.419, 0.64], [-2.385, 0.77], [-2.3, 0.84], [-2, 0.885], [-1, 0.9], [0.3, 0.9], [1.5, 0.895], [2.12, 0.87], [2.319, 0.825], [2.389, 0.75], [2.419, 0.63]],
      bot: [[-2.419, 0.45], [-2.385, 0.38], [-2.3, 0.33], [-2.05, 0.28], [-1, 0.25], [1, 0.25], [2.1, 0.275], [2.319, 0.315], [2.389, 0.36], [2.419, 0.41]],
      belt: [[-2.419, 0.96], [-2.385, 1.03], [-2.3, 1.075], [-1.7, 1.1], [-0.4, 1.075], [0.8, 1.04], [1.5, 0.985], [2.12, 0.925], [2.319, 0.86], [2.389, 0.81], [2.419, 0.76]],
      edge: [[-2.419, 0.99], [-2.385, 1.06], [-2.3, 1.105], [-1.93, 1.6], [-1.2, 1.655], [-0.3, 1.65], [0.02, 1.615], [0.8, 1.07], [1, 1.045], [1.5, 1.007], [2.12, 0.947], [2.319, 0.895], [2.389, 0.85], [2.419, 0.8]],
      top: [[-2.419, 1.02], [-2.385, 1.09], [-2.3, 1.135], [-1.95, 1.645], [-1.2, 1.7], [-0.3, 1.695], [0.12, 1.655], [0.9, 1.15], [1, 1.085], [1.5, 1.055], [2.12, 0.995], [2.319, 0.94], [2.389, 0.895], [2.419, 0.845]],
      st: [-2.419, -2.385, -2.3, -1.95, -0.5, -0.42, 0.12, 0.62, 0.8, 0.9, 1, 2.12, 2.319, 2.389, 2.419],
      ws: [[0.12, 0.9]], cw: [[0.9, 1]], rs: [[-2.3, -1.95]], sg: [[-1.83, -1.17], [-1.03, -0.5], [-0.42, 0.62]], bp: [[-1.172, -1.03], [-0.5, -0.42], [0.62, 0.8]], sgl: [-1.83, 0.62],
      cab: [-2.28, 0.9], roof: [-1.92, 0.1], seat: [-0.25, -1.1], mir: 0.56, fin: -1.6,
      seam: [[[0.97, 0.01], [0.97, 0.45]], [[-0.46, 0.01], [-0.46, 0.45]], [[-1, 0.01], [-1.05, 0.2], [-1.2, 0.45]]], hood: [[1, 2.25]], hand: [[-0.32, 0.4], [-0.88, 0.4]], flap: [-1.95, 0.39],
      fr: { gr: [0.46, 0.69, 0.83], it: [0.55, 0.435, 0.535], fog: [0.68, 0.49], pl: 0.61 }, re: { pl: 0.82, it: [0.6, 0.47, 0.6], gate: [0.66, 0.64] },
      hl: [0.87, 0.07, 8, 60, 0.05], tl: [1.085, 0.07, 22, 55, 0.02],
    },
    { // Transporter (Kastenwagen)
      s: 1.195, W: 0.9, R: 0.335, zf: 1.72, zr: -1.52, k: 0.06, bulge: [0.03, 0.005], pal: PAINTV,
      plan: [[-2.569, 0.8], [-2.545, 0.862], [-2.47, 0.893], [-1.5, 0.9], [0.5, 0.9], [1.6, 0.895], [2.25, 0.872], [2.469, 0.83], [2.539, 0.76], [2.569, 0.64]],
      bot: [[-2.569, 0.42], [-2.545, 0.37], [-2.47, 0.33], [-2.2, 0.29], [-1, 0.27], [1.2, 0.27], [2.2, 0.285], [2.469, 0.31], [2.539, 0.345], [2.569, 0.39]],
      belt: [[-2.569, 1.24], [-2.545, 1.28], [-2.47, 1.3], [0.4, 1.3], [1, 1.265], [1.27, 1.115], [1.8, 1.035], [2.25, 0.945], [2.469, 0.865], [2.539, 0.815], [2.569, 0.765]],
      edge: [[-2.569, 1.74], [-2.545, 1.78], [-2.47, 1.8], [0.2, 1.8], [0.58, 1.765], [1.27, 1.145], [1.5, 1.105], [1.8, 1.055], [2.25, 0.965], [2.469, 0.89], [2.539, 0.845], [2.569, 0.8]],
      top: [[-2.569, 1.925], [-2.545, 1.965], [-2.47, 1.985], [0.2, 1.985], [0.62, 1.945], [1.4, 1.215], [1.48, 1.155], [1.8, 1.095], [2.25, 1.005], [2.469, 0.93], [2.539, 0.885], [2.569, 0.835]],
      st: [-2.569, -2.545, -2.47, -0.3, 0.3, 0.38, 0.62, 1.1, 1.27, 1.4, 2.3, 2.469, 2.539, 2.569],
      ws: [[0.62, 1.4]], cw: [[1.4, 1.48]], rs: [], sg: [[0.38, 1.1]], bp: [[1.1, 1.27]], sgl: [0.38, 1.1],
      cab: [0.37, 1.4], roof: [0.38, 0.6], seat: [0.58], bulk: 0.37, mir: 1.04,
      seam: [[[1.28, 0.01], [1.28, 0.45]], [[0.34, 0.01], [0.34, 0.62]], [[-0.95, 0.01], [-0.95, 0.62]], [[-1.95, 0.36], [-0.95, 0.36]]], hood: [[1.48, 2.4]], hand: [[0.48, 0.38], [-0.8, 0.38]], flap: null,
      fr: { gr: [0.5, 0.7, 0.8], it: [0.6, 0.45, 0.56], pl: 0.63 }, re: { pl: 0.82, it: [0.8, 0.43, 0.56], split: 1.1, win: [0.1, 0.62, 1.3, 1.72] },
      hl: [0.86, 0.08, 8, 58, 0.07], tl: [1.25, 0.24, 30, 44, 0],
    },
  ];
  const rrect = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  // Bild für den Lack: unten die abgewickelte Karosserie (Fugen, Griffe), oben links Bug, daneben Heck, rechts vier Kennzeichen
  function carTex(S, Lh, fy) {
    const [cv, g] = U.canvas(512, 512), X = (z) => ((z + Lh) / (2 * Lh)) * 512, Y = (v) => 512 - v * 0.72 * 512, rnd = U.rng(Math.round(S.s * 977));
    g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512);
    const gr = g.createLinearGradient(0, Y(0), 0, Y(0.09)); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, Y(0.09), 512, Y(0) - Y(0.09));
    g.lineJoin = g.lineCap = 'round';
    const line = (p, w) => { g.strokeStyle = 'rgba(4,5,7,.9)'; g.lineWidth = w || 1.6; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); g.stroke(); };
    for (const s of S.seam) line(s);
    for (const h of S.hood) { line([[h[0], 0.655], [h[1], 0.655]]); line([[h[1], 0.655], [h[1], 1]]); }
    line([[S.sgl[0], 0.444], [S.sgl[1], 0.444]], 2.4);
    for (const h of S.hand) { rrect(g, X(h[0]) - 9, Y(h[1]) - 2.5, 18, 5, 2); g.fillStyle = 'rgba(0,0,0,.4)'; g.fill(); g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 1; g.stroke(); }
    if (S.flap) { rrect(g, X(S.flap[0]) - 8, Y(S.flap[1]) - 8, 16, 16, 4); g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 1.2; g.stroke(); }
    const FX = (x, e) => (e ? 287 : 95) + x * 93, FY = (y, e) => 136 - ((y - fy[e][0]) / (fy[e][1] - fy[e][0])) * 132;
    const box = (e, x0, y0, x1, y1, r, fill) => { rrect(g, FX(x0, e), FY(y1, e), FX(x1, e) - FX(x0, e), FY(y0, e) - FY(y1, e), r); g.fillStyle = fill; g.fill(); };
    const F = S.fr, R = S.re;
    box(0, -F.gr[0], F.gr[1], F.gr[0], F.gr[2], 4, '#050607');                                   // Kühlergrill mit Querstäben
    g.strokeStyle = '#2b2f35'; g.lineWidth = 1;
    for (let y = FY(F.gr[2], 0) + 2.5; y < FY(F.gr[1], 0) - 1; y += 3) { g.beginPath(); g.moveTo(FX(-F.gr[0], 0) + 3, y); g.lineTo(FX(F.gr[0], 0) - 3, y); g.stroke(); }
    box(0, -F.it[0], F.it[1], F.it[0], F.it[2], 4, '#060708');                                   // Lufteinlass unten
    if (F.fog) for (const s of [1, -1]) box(0, s * F.fog[0] - 0.07, F.fog[1] - 0.035, s * F.fog[0] + 0.07, F.fog[1] + 0.035, 3, '#0a0b0d');
    box(1, -R.it[0], R.it[1], R.it[0], R.it[2], 4, '#08090a');                                   // Heck: dunkler Einsatz unten
    g.strokeStyle = 'rgba(4,5,7,.85)'; g.lineWidth = 1.5;
    if (R.gate) { g.beginPath(); g.moveTo(FX(-R.gate[0], 1), 4); g.lineTo(FX(-R.gate[0], 1), FY(R.gate[1], 1)); g.lineTo(FX(R.gate[0], 1), FY(R.gate[1], 1)); g.lineTo(FX(R.gate[0], 1), 4); g.stroke(); }
    if (R.split) { g.beginPath(); g.moveTo(FX(0, 1), 4); g.lineTo(FX(0, 1), FY(R.it[2], 1)); g.stroke(); box(1, -0.1, R.split - 0.02, -0.02, R.split + 0.14, 1.5, '#15171a'); }
    if (R.win) for (const s of [1, -1]) box(1, Math.min(s * R.win[0], s * R.win[1]), R.win[2], Math.max(s * R.win[0], s * R.win[1]), R.win[3], 4, '#07090c');
    box(1, -0.3, R.pl - 0.075, 0.3, R.pl + 0.075, 3, 'rgba(0,0,0,.35)');
    const AB = 'ABCDEFGHJKLMNPRSTUVWXYZ';
    for (let k = 0; k < 4; k++) {
      const y = 2 + k * 28;
      g.fillStyle = '#f4f4f0'; rrect(g, 388, y, 122, 26, 3); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#2f7d4f'; g.fillRect(391, y + 3, 7, 20);
      g.fillStyle = '#101010'; g.font = 'bold 19px Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
      g.fillText('AU ' + AB[(rnd() * 23) | 0] + AB[(rnd() * 23) | 0] + ' ' + (100 + ((rnd() * 900) | 0)), 455, y + 14, 102);
    }
    const t = U.tex(cv); t.keepTex = true;
    return t;
  }
  // baut eine Bauart: Karosserie (Lack, Anbauteile, Innenraum), Glas, Leuchten
  function carBuild(S) {
    const Lh = 2.15 * S.s, Ra = S.R + 0.07, arch = [S.zr, S.zf], st = [], f = {};
    for (const k of ['plan', 'bot', 'belt', 'edge', 'top']) f[k] = curve(S[k]);
    for (const zw of arch) for (const o of [-1, -0.92, -0.6, 0, 0.6, 0.92, 1]) st.push(zw + o * Ra);      // Stationen am Radlauf
    for (const z of S.st) if (!st.some((q) => Math.abs(q - z) < 0.028)) st.push(z);
    st.sort((a, b) => a - b);
    const n = st.length, zN = st[n - 3] + 1e-4, zT = st[2] - 1e-4, body = new Net(), glass = new Net(), lamp = new Net(), hit = [];
    let gid = 10;
    // Querschnitt an der Stelle z: neun Punkte – 0 innen unten/Radhaus, 1 Schweller, 2–3 Flanke, 4 Fensterlinie, 5 Dachkante, 6–7 Dach, 8 Mitte
    const ring = (z) => {
      const w = f.plan(z), y0 = f.bot(z), yb = f.belt(z), ye = Math.max(f.edge(z), yb + 0.012), yt = Math.max(f.top(z), ye + 0.012), hb = yb - y0, hg = ye - yb;
      const sd = [[w - 0.045, y0], [w - 0.004, y0 + 0.3 * hb], [w, y0 + 0.68 * hb], [w - 0.028, yb]];
      let ay = -1, inA = false;
      for (const zw of arch) { const d = Math.abs(z - zw) / Ra; if (d < 1.0001) { inA = true; if (d < 0.999) ay = S.R + Ra * Math.sqrt(1 - d * d); } }
      if (ay > y0) {                                                                              // Radlauf: Punkte unter dem Bogen auf die Bogenkante heben
        let k = 0; while (k < 2 && sd[k + 1][1] < ay) k++;
        const lx = sd[k][0] + (sd[k + 1][0] - sd[k][0]) * U.clamp((ay - sd[k][1]) / (sd[k + 1][1] - sd[k][1]), 0, 1) + 0.012;
        for (let j = 0; j < 3; j++) if (sd[j][1] < ay) sd[j] = [lx, ay];
      }
      const x5 = w - 0.04 - S.k * hg, x6 = x5 - (0.11 - 0.045 * U.smooth(0.05, 0.3, hg));
      const P = [inA ? [sd[0][0] - 0.3, Math.max(sd[0][1], y0) + 0.015] : [w - 0.14, y0], sd[0], sd[1], sd[2], sd[3], [x5, ye], [x6, ye + 0.6 * (yt - ye)], [x6 * 0.5, ye + 0.93 * (yt - ye)], [0, yt]];
      P.inA = inA;
      return P;
    };
    const G = st.map(ring), VV = [0, 0, 0.14, 0.31, 0.45, 0.62, 0.68, 0.86, 1];
    const fy = [[f.bot(zN) - 0.03, f.top(zN) + 0.03], [f.bot(zT) - 0.03, f.top(zT) + 0.03]];
    const uvE = (x, y, e) => [((e ? 287 : 95) + x * 93) / 512, 1 - (136 - ((y - fy[e][0]) / (fy[e][1] - fy[e][0])) * 132) / 512];
    // Farben und Stoff-Werte [Rauheit, Metall, Klarlack, Lack-Maske]
    const cP = W3, mP = [0.42, 0.12, 1, 1], cT = K3(0x0c0d0f), mT = [0.55, 0, 0.4, 0], cL = K3(0x040405), mL = [0.95, 0, 0, 0], gA = K3(0x39414a), gB = K3(0x5a6672);
    const pt = (i, j, sg, col, mat, zone) => {
      const p = G[i][j], x = sg * p[0], uv = zone ? uvE(x, p[1], zone - 1) : [(st[i] + Lh) / (2 * Lh), VV[j] * 0.72];
      return vx(x, p[1], st[i], col, mat, uv[0], uv[1]);
    };
    const inR = (z, l) => !!l && l.some((r) => z > r[0] && z < r[1]);
    for (let i = 0; i < n - 1; i++) {
      const zm = (st[i] + st[i + 1]) / 2, zone = zm > zN ? 1 : zm < zT ? 2 : 0;
      for (let b = 0; b < 8; b++) {
        let net = body, col = cP, mat = mP, grp = 0;
        if (b === 0) { if (!(G[i].inA && G[i + 1].inA)) continue; col = cL; mat = mL; grp = 1; }             // Radhaus
        else if (b === 1 && S.clad) { col = cT; mat = mT; }                                                    // Schweller aus Kunststoff
        else if (b === 4) { if (inR(zm, S.sg)) net = glass; else if (inR(zm, S.bp)) { col = cT; mat = mT; } }  // Seitenscheiben und dunkle Säulen
        else if (b >= 6) { if (inR(zm, S.ws) || inR(zm, S.rs)) net = glass; else if (inR(zm, S.cw)) { col = cT; mat = mT; } }   // Front- und Heckscheibe
        for (const sg of [1, -1]) {
          const gl = net === glass, c0 = gl ? (b === 4 ? gA : gB) : col, c1 = gl ? gB : col;
          const a = pt(i, b, sg, c0, mat, zone), q = pt(i, b + 1, sg, c1, mat, zone), c = pt(i + 1, b + 1, sg, c1, mat, zone), d = pt(i + 1, b, sg, c0, mat, zone);
          if (sg > 0) net.quad(a, q, c, d, grp); else net.quad(a, d, c, q, grp);
          if (b > 0) hit.push([a, q, c], [a, c, d]);
        }
      }
    }
    for (const e of [0, 1]) {                                                                     // Bug (0) und Heck (1) schließen
      const i = e ? 0 : n - 1, R = G[i], yc = (R[1][1] + R[8][1]) / 2, uc = uvE(0, yc, e), cv = vx(0, yc, st[i] + (e ? -1 : 1) * S.bulge[e], cP, mP, uc[0], uc[1]), dir = [0, 0, e ? -1 : 1];
      for (const sg of [1, -1]) for (let j = 1; j < 8; j++) { const a = pt(i, j, sg, cP, mP, e + 1), b = pt(i, j + 1, sg, cP, mP, e + 1); face(body, cv, a, b, b, dir, 0); hit.push([cv, a, b]); }
      const a = pt(i, 1, 1, cP, mP, e + 1), b = pt(i, 1, -1, cP, mP, e + 1); face(body, cv, a, b, b, dir, 0); hit.push([cv, a, b]);
    }
    // dunkler Kern: Boden und Innenwände, damit man nicht durch den Wagen sieht
    const cK = K3(0x030304), cI = K3(0x141619), cS = K3(0x26282c), mI = [0.9, 0, 0, 0], V = (x, y, z, c) => vx(x, y, z, c || cI, mI, UVW[0], UVW[1]);
    const xi = S.W - 0.31, yf = f.bot(0) + 0.015, yw = Math.min(f.belt(S.zf), f.belt(S.zr)) - 0.08, z0 = -Lh + 0.14, z1 = Lh - 0.14;
    face(body, V(-S.W + 0.06, yf, z0, cK), V(S.W - 0.06, yf, z0, cK), V(S.W - 0.06, yf, z1, cK), V(-S.W + 0.06, yf, z1, cK), [0, -1, 0], gid++);
    for (const sg of [1, -1]) face(body, V(sg * xi, yf, z0, cK), V(sg * xi, yw, z0, cK), V(sg * xi, yw, z1, cK), V(sg * xi, yf, z1, cK), [sg, 0, 0], gid++);
    // Innenraum: Deck auf Fensterhöhe, Sitze mit Kopfstützen, Armaturenbrett, Lenkrad, Dachhimmel
    const zb = S.cab[0], zc = S.cab[1], dk = (z) => f.belt(z) - 0.025, xd = (z) => f.plan(z) - 0.07;
    face(body, V(-xd(zb), dk(zb), zb), V(xd(zb), dk(zb), zb), V(xd(zc), dk(zc), zc), V(-xd(zc), dk(zc), zc), [0, 1, 0], gid++);
    const seat = (x, z, w, hr) => {
      const y0 = dk(z) - 0.01, y1 = f.belt(z) + 0.2;
      hexa(body, boxP(x - w / 2, y0, z - 0.06, x + w / 2, y1, z + 0.05, -0.07), cS, mI, gid++, 1);
      for (const hx of hr) hexa(body, boxP(x + hx - 0.11, y1 + 0.02, z - 0.115, x + hx + 0.11, y1 + 0.17, z - 0.035, -0.015), cS, mI, gid++, 1);
    };
    seat(0.37, S.seat[0], 0.48, [0]); seat(-0.37, S.seat[0], 0.48, [0]);
    if (S.seat[1] != null) seat(0, S.seat[1], 1.24, [-0.36, 0.36]);
    hexa(body, boxP(-xd(zc) + 0.03, dk(zc) - 0.01, zc - 0.36, xd(zc) - 0.03, f.belt(zc) + 0.03, zc - 0.03, 0), cI, mI, gid++, 1);
    {
      const cx = 0.37, cy = f.belt(zc) + 0.09, cz = zc - 0.47, R1 = [], R2 = [];
      for (let j = 0; j < 6; j++) { const a = (j / 6) * 6.28319, c = Math.cos(a), s = Math.sin(a); R1.push(V(cx + c * 0.125, cy + s * 0.114, cz + s * 0.052, cS)); R2.push(V(cx + c * 0.18, cy + s * 0.164, cz + s * 0.076, cS)); }
      for (let j = 0; j < 6; j++) { const k = (j + 1) % 6; body.quad(R1[j], R1[k], R2[k], R2[j], gid); body.quad(R1[j], R2[j], R2[k], R1[k], gid + 1); }
      gid += 2;
    }
    {
      const r0 = S.roof[0], r1 = S.roof[1], xr = (z) => f.plan(z) - 0.12 - S.k * (f.edge(z) - f.belt(z)), cH = K3(0x34363a);
      face(body, V(-xr(r0), f.edge(r0) + 0.005, r0, cH), V(xr(r0), f.edge(r0) + 0.005, r0, cH), V(xr(r1), f.edge(r1) + 0.005, r1, cH), V(-xr(r1), f.edge(r1) + 0.005, r1, cH), [0, -1, 0], gid++);
      if (S.bulk != null) face(body, V(-xd(S.bulk), dk(S.bulk), S.bulk), V(xd(S.bulk), dk(S.bulk), S.bulk), V(xr(S.bulk), f.edge(S.bulk), S.bulk), V(-xr(S.bulk), f.edge(S.bulk), S.bulk), [0, 0, 1], gid++);
    }
    // Außenspiegel, Dachantenne, Dachreling
    const cMi = K3(0xa3adb8), mMi = [0.05, 1, 0, 0];
    for (const sg of [1, -1]) {
      const zm = S.mir, y = f.belt(zm) + 0.012, x = f.plan(zm) - 0.05, P = boxP(x, y + 0.02, zm + 0.01, x + 0.24, y + 0.13, zm + 0.1, -0.02);
      P[1][1] += 0.02; P[2][1] += 0.02; P[5][1] -= 0.02; P[6][1] -= 0.02;
      hexa(body, P.map((p) => [sg * p[0], p[1], p[2]]), cP, mP, gid++);
      const M = (xx, yy) => vx(sg * xx, yy, zm - 0.013, cMi, mMi, UVW[0], UVW[1]);
      face(body, M(x + 0.075, y + 0.04), M(x + 0.225, y + 0.045), M(x + 0.225, y + 0.105), M(x + 0.075, y + 0.115), [0, 0, -1], gid++);
      if (S.rails) {
        const a = ring(S.rails[0])[6], b = ring(S.rails[1])[6];
        hexa(body, [[a[0] - 0.05, a[1] + 0.02, S.rails[0]], [a[0] - 0.015, a[1] + 0.02, S.rails[0]], [b[0] - 0.015, b[1] + 0.02, S.rails[1]], [b[0] - 0.05, b[1] + 0.02, S.rails[1]],
          [a[0] - 0.05, a[1] + 0.06, S.rails[0] + 0.04], [a[0] - 0.015, a[1] + 0.06, S.rails[0] + 0.04], [b[0] - 0.015, b[1] + 0.06, S.rails[1] - 0.04], [b[0] - 0.05, b[1] + 0.06, S.rails[1] - 0.04]].map((p) => [sg * p[0], p[1], p[2]]), K3(0x1a1c1f), [0.4, 0.6, 0, 0], gid++);
      }
    }
    if (S.fin != null) { const y = f.top(S.fin) - 0.005, P = boxP(-0.028, y, S.fin - 0.09, 0.028, y + 0.05, S.fin - 0.07, -0.02); P[6][2] = P[7][2] = S.fin - 0.04; for (const k of [4, 5, 6, 7]) P[k][0] *= 0.3; P[2][2] = P[3][2] = S.fin + 0.09; hexa(body, P, cT, mT, gid++, 1); }
    // Strahl von außen auf die Hülle: Entfernung bis zum ersten Treffer
    const cast = (o) => {
      let best = 1e9;
      for (const t of hit) {
        const a = t[0], e1x = t[1][0] - a[0], e1y = t[1][1] - a[1], e1z = t[1][2] - a[2], e2x = t[2][0] - a[0], e2y = t[2][1] - a[1], e2z = t[2][2] - a[2];
        const px = o[4] * e2z - o[5] * e2y, py = o[5] * e2x - o[3] * e2z, pz = o[3] * e2y - o[4] * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-10) continue;
        const tx = o[0] - a[0], ty = o[1] - a[1], tz = o[2] - a[2], u = (tx * px + ty * py + tz * pz) / det; if (u < -1e-5 || u > 1.00001) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (o[3] * qx + o[4] * qy + o[5] * qz) / det; if (v < -1e-5 || u + v > 1.00001) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) / det; if (d > 1e-4 && d < best) best = d;
      }
      return best;
    };
    // Aufkleber-Fläche: Gitter aus Strahlen, die auf die Hülle treffen; ray(s, t) → [Start x, y, z, Richtung x, y, z]
    const decal = (net, nu, nv, ray, off, col, mat, sg) => {
      const P = [], dir = [0, 0, 0], g = gid++;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const o = ray(i / nu, j / nv), d = cast(o);
        if (d > 1e8) { P.push(null); continue; }
        P.push(vx(sg * (o[0] + o[3] * (d - off)), o[1] + o[4] * (d - off), o[2] + o[5] * (d - off), col, mat, UVW[0], UVW[1]));
        dir[0] -= sg * o[3]; dir[1] -= o[4]; dir[2] -= o[5];
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = P[j * (nu + 1) + i], b = P[j * (nu + 1) + i + 1], c = P[(j + 1) * (nu + 1) + i + 1], d = P[(j + 1) * (nu + 1) + i];
        if (a && b && c && d) face(net, a, b, c, d, dir, g);
      }
    };
    // Leuchte, die um die Wagenecke läuft: L = [Höhe, halbe Höhe, Winkel von, Winkel bis, Anstieg nach außen]
    const wrap = (e, L, s0, s1, t0, t1) => (s, t) => {
      s = s0 + (s1 - s0) * s; t = t0 + (t1 - t0) * t;
      const a = ((L[2] + (L[3] - L[2]) * s) * Math.PI) / 180, sn = Math.sin(a), cs = Math.cos(a) * (e ? -1 : 1), yl = L[0] - L[1] + L[4] * s, yh = L[0] + L[1] * (1 - 0.4 * s) + L[4] * s;
      return [S.W - 0.48 + sn * 3, yl + (yh - yl) * t, (e ? -1 : 1) * (Lh - 0.52) + cs * 3, -sn, 0, -cs];
    };
    const cHL = K3(0xc5ccd4), mHL = [0.08, 0.9, 1, 0], cTL = K3(0x6e0b0b), mTL = [0.2, 0, 1, 0];
    for (const sg of [1, -1]) {
      decal(body, 4, 2, wrap(0, S.hl, 0, 1, 0, 1), 0.008, cHL, mHL, sg);                          // Scheinwerfer-Gehäuse
      decal(lamp, 2, 1, wrap(0, S.hl, 0.06, 0.8, 0.16, 0.84), 0.016, W3, Z4, sg);                   // … und das Licht darin
      decal(body, 3, 2, wrap(1, S.tl, 0, 1, 0, 1), 0.008, cTL, mTL, sg);                          // Rückleuchte
      decal(lamp, 3, 1, wrap(1, S.tl, 0.05, 0.95, 0.14, 0.86), 0.016, W3, [0, 0, 0, 1], sg);
    }
    for (const e of [0, 1]) {                                                                     // Kennzeichen vorn und hinten
      const y = (e ? S.re : S.fr).pl, dz = e ? 1 : -1, mPl = [0.5, 0, 0, 0]; let zp = e ? 1e9 : -1e9;
      for (const x of [-0.26, 0, 0.26]) for (const yy of [y - 0.055, y, y + 0.055]) { const t = cast([x, yy, -dz * 9, 0, 0, dz]); if (t < 1e8) zp = e ? Math.min(zp, -9 + t) : Math.max(zp, 9 - t); }
      if (Math.abs(zp) > 1e8) continue;
      const z = zp - dz * 0.012, sx = e ? -1 : 1, u0 = 2 + 388 / 512, u1 = 2 + 510 / 512, v0 = 1 - 28 / 512, v1 = 1 - 2 / 512;
      face(body, vx(-0.26 * sx, y - 0.055, z, W3, mPl, u0, v0), vx(0.26 * sx, y - 0.055, z, W3, mPl, u1, v0), vx(0.26 * sx, y + 0.055, z, W3, mPl, u1, v1), vx(-0.26 * sx, y + 0.055, z, W3, mPl, u0, v1), [0, 0, -dz], gid++);
    }
    return { s: S.s, R: S.R, zf: S.zf, zr: S.zr, W: S.W, Lh, pal: S.pal, xw: f.plan(S.zf) - 0.035 - 0.105 * (S.R / 0.32), body: body.build('aM'), glass: glass.build(), lamp: lamp.build('aM'), tex: carTex(S, Lh, fy) };
  }
  let CT = null, WG = null, BLOB = null;
  const carTypes = () => CT || (CT = TYPES.map(carBuild));
  // Rad: Reifen und Felge mit fünf Speichen; Achse entlang x, Außenseite bei +x; Halbmesser 0,32
  function wheelGeo() {
    if (WG) return WG;
    const net = new Net(), N = 15, cT = K3(0x0c0c0d), mT = [0.88, 0, 0, 0], cR = K3(0xb4b9c0), mR = [0.3, 0.9, 0, 0], cG = K3(0x101113), mG = [0.6, 0.2, 0, 0];
    const P = (x, r, j, c, m) => { const a = (j / N) * 6.28319; return vx(x, r * Math.cos(a), r * Math.sin(a), c, m, UVW[0], UVW[1]); };
    tube(net, [[-0.1, 0.19, cT, mT], [-0.092, 0.318, cT, mT], [0.088, 0.32, cT, mT], [0.106, 0.298, cT, mT], [0.108, 0.232, cT, mT], [0.108, 0.232, cR, mR], [0.092, 0.212, cR, mR]]
      .map((p) => { const r = []; for (let j = 0; j < N; j++) r.push(P(p[0], p[1], j, p[2], p[3])); return r; }), 1, 0, true);
    for (let j = 0; j < N; j++) {
      const sp = j % 3 === 0, c = sp ? cR : cG, m = sp ? mR : mG, xo = sp ? 0.09 : 0.068, xn = sp ? 0.074 : 0.06;
      net.quad(P(xo, 0.212, j, c, m), P(xo, 0.212, j + 1, c, m), P(xn, 0.07, j + 1, c, m), P(xn, 0.07, j, c, m), sp ? 2 : 3);
      net.tri(P(0.078, 0.07, j, cR, mR), P(0.078, 0.07, j + 1, cR, mR), vx(0.084, 0, 0, cR, mR, UVW[0], UVW[1]), 4);
    }
    return (WG = net.build('aM'));
  }
  // weicher Schatten-Fleck unter dem Auto
  function blobTex() {
    if (BLOB) return BLOB;
    const [c, g] = U.canvas(64, 128), im = g.createImageData(64, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
      const dx = Math.max(0, Math.abs(x - 31.5) / 31.5 - 0.5) / 0.5, dy = Math.max(0, Math.abs(y - 63.5) / 63.5 - 0.78) / 0.22;
      im.data[(y * 64 + x) * 4 + 3] = 255 * Math.pow(1 - Math.min(1, Math.hypot(dx, dy)), 1.5);
    }
    g.putImageData(im, 0, 0);
    BLOB = U.tex(c); BLOB.keepTex = true;
    return BLOB;
  }

  // ---------- Autos ----------
  function cars(parent, city, world, max) {
    const rnd = U.rng(4242), TY = carTypes(), np = world.parked.length, N = np + max, lit = world.lampOn, cnt = TY.map(() => 0), tc = new THREE.Color(), one = new THREE.Color(1, 1, 1);
    // Plätze: erst die geparkten Autos, dann die fahrenden; jeder Platz gehört fest zu einer Bauart
    const park = world.parked.map((p, i) => { const h = U.hash2(i, 91), t = h < 0.34 ? 0 : h < 0.62 ? 1 : h < 0.9 ? 2 : 3; return { i, t, k: cnt[t]++, zs: 1, spin: U.hash2(i, 5) * 6.28, cq: U.hash2(i, 17) }; });
    const list = [];
    for (let i = 0; i < max; i++) {
      const c = { i: np + i, on: false, x: 0, z: 0, yaw: 0, v: 0, vmax: 10.5 + rnd() * 3, sy: 0.95 + rnd() * 0.35, sz: 0.92 + rnd() * 0.3, wait: 0, ghost: 0, stun: 0, brake: false, spin: 0 };
      c.cq = rnd(); c.t = c.sz < 1.0 ? 0 : c.sz < 1.08 ? 1 : c.sz < 1.17 ? 2 : 3; c.k = cnt[c.t]++; c.zs = c.sz / TY[c.t].s;      // Bauart nach Länge
      list.push(c);
    }
    const F = lit ? new THREE.Color(3, 2.8, 2.3) : new THREE.Color(0.75, 0.75, 0.7), DIM = [(lit ? 0.9 : 0.32) / F.r, 0.03 / F.g, 0.02 / F.b], BRK = [4 / F.r, 0.25 / F.g, 0.15 / F.b];
    const mGlass = Gf.mat({ vertexColors: true, color: Gf.pbr ? new THREE.Color(1, 1, 1) : new THREE.Color(0.3, 0.3, 0.3), roughness: 0.16, metalness: 0.7, envMapIntensity: 1, transparent: true, opacity: 0.74, depthWrite: false });
    mGlass.blending = THREE.CustomBlending; mGlass.blendSrc = THREE.OneFactor; mGlass.blendDst = THREE.OneMinusSrcAlphaFactor;      // Spiegelung in voller Stärke, Durchsicht abgedunkelt
    const mLamp = hook(new THREE.MeshBasicMaterial({ vertexColors: true, color: F }), 'part');
    // Farben je Auto müssen angelegt sein, solange count noch die volle Anzahl ist
    const mk = (g, m, n, cast, col) => { const im = new THREE.InstancedMesh(g, m, n); if (col) im.setColorAt(0, one); im.frustumCulled = false; im.castShadow = !!cast; im.receiveShadow = !!cast; parent.add(im); return im; };
    const M = TY.map((T, t) => {
      const n = Math.max(1, cnt[t]), gb = T.body.clone(); gb.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
      const paint = hook(Gf.pbr ? new THREE.MeshPhysicalMaterial({ vertexColors: true, map: T.tex, roughness: 0.4, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.16, envMapIntensity: 0.9 }) : Gf.mat({ vertexColors: true, map: T.tex }), 'body');
      const b = mk(gb, paint, n, true, true), g = mk(T.glass, mGlass, n), l = mk(T.lamp, mLamp, n, false, true); g.renderOrder = 2;
      return { b, g, l, all: [b, g, l] };
    });
    const mW = mk(wheelGeo(), hook(Gf.mat({ vertexColors: true, roughness: 0.8 }), 'part'), N * 4); mW.receiveShadow = true;
    const mS = mk(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex(), color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false }), N); mS.renderOrder = 1;
    const E = new Float32Array(16), aW = mW.instanceMatrix.array, aS = mS.instanceMatrix.array; E[5] = 1; E[15] = 1;
    // stellt ein Auto hin: Karosserie, Glas, Leuchten, Schatten-Fleck und vier Räder (die Räder bleiben rund und drehen sich)
    const put = (o, x, y, z, yaw) => {
      const T = TY[o.t], s = Math.sin(yaw), c = Math.cos(yaw), zs = o.zs, R = T.R, k = R / 0.32, sa = Math.sin(o.spin), ca = Math.cos(o.spin), bw = T.W + 0.42, bl = T.Lh * zs + 0.36;
      E[0] = c; E[2] = -s; E[8] = s * zs; E[10] = c * zs; E[12] = x; E[13] = y; E[14] = z;
      for (const m of M[o.t].all) m.instanceMatrix.array.set(E, o.k * 16);
      let q = o.i * 16;
      aS[q] = c * bw; aS[q + 1] = 0; aS[q + 2] = -s * bw; aS[q + 3] = 0; aS[q + 4] = 0; aS[q + 5] = 1; aS[q + 6] = 0; aS[q + 7] = 0; aS[q + 8] = s * bl; aS[q + 9] = 0; aS[q + 10] = c * bl; aS[q + 11] = 0; aS[q + 12] = x; aS[q + 13] = y + 0.045; aS[q + 14] = z; aS[q + 15] = 1;
      for (let w = 0; w < 4; w++) {
        const sd = w & 1 ? -1 : 1, lx = sd * T.xw, lz = (w < 2 ? T.zf : T.zr) * zs, cy = c * sd * k, sy = s * sd * k, sA = sa * sd;     // rechte Räder: umgedreht, Drehung andersherum
        q = (o.i * 4 + w) * 16;
        aW[q] = cy; aW[q + 1] = 0; aW[q + 2] = -sy; aW[q + 3] = 0; aW[q + 4] = sy * sA; aW[q + 5] = ca * k; aW[q + 6] = cy * sA; aW[q + 7] = 0;
        aW[q + 8] = sy * ca; aW[q + 9] = -sA * k; aW[q + 10] = cy * ca; aW[q + 11] = 0; aW[q + 12] = x + c * lx + s * lz; aW[q + 13] = y + R; aW[q + 14] = z - s * lx + c * lz; aW[q + 15] = 1;
      }
    };
    const init = (o) => { const m = M[o.t]; m.b.setColorAt(o.k, tc.copy(U.col(pickW(TY[o.t].pal, o.cq)))); m.l.instanceColor.array.set(DIM, o.k * 3); m.b.geometry.attributes.iP.array[o.k] = (((o.cq * 977) | 0) % 4) * (28 / 512); };
    park.forEach((o, i) => { const p = world.parked[i]; init(o); put(o, p.x, p.y, p.z, p.yaw); });
    for (const c of list) { init(c); put(c, 0, -50, 0, 0); }
    const dirv = (A, B) => { const l = Math.hypot(B.x - A.x, B.z - A.z); return [(B.x - A.x) / l, (B.z - A.z) / l]; };
    // nächstes Wegstück: bis über die nächste Kreuzung
    function leg(c) {
      const A = c.a, B = c.b, d = dirv(A, B), r = [-d[1], d[0]], opts = []; let tot = 0;
      for (let k = 0; k < 4; k++) {
        const id = B.arm[k]; if (id < 0 || id === A.id) continue;
        const dk = DIRS[k], straight = dk[0] === d[0] && dk[1] === d[1], cr = d[0] * dk[1] - d[1] * dk[0];
        if (!straight && cr < 0 && B.arm[C.dirOf(d)] >= 0) continue;        // links nur, wo kein Gegenverkehr kommen kann
        const wg = straight ? 3 : 1.3; opts.push([k, wg]); tot += wg;
      }
      if (!opts.length) for (let k = 0; k < 4; k++) if (B.arm[k] >= 0 && B.arm[k] !== A.id) { opts.push([k, 1]); tot += 1; }
      let pk = opts[0][0], u = rnd() * tot;
      for (const [k, wg] of opts) { if (u < wg) { pk = k; break; } u -= wg; }
      const Cn = city.nodes[B.arm[pk]], d2 = DIRS[pk], straight = d2[0] === d[0] && d2[1] === d[1], cr = d[0] * d2[1] - d[1] * d2[0], pts = [c.end];
      if (straight) pts.push([B.x + d[0] * 12 + r[0] * LANE, B.z + d[1] * 12 + r[1] * LANE]);
      else for (const p of C.turn(B, d, d2, cr > 0 ? 5 : 9.5, cr > 0 ? 0.6 : 0, 8)) pts.push(p);
      const acc = [0];
      for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      c.pts = pts; c.acc = acc; c.len = acc[acc.length - 1]; c.s = 0; c.seg = 0;
      c.stopS = B.sig ? (B.x - d[0] * 13.4 + r[0] * LANE - pts[0][0]) * d[0] + (B.z - d[1] * 13.4 + r[1] * LANE - pts[0][1]) * d[1] - (2.15 * (c.sz || 1) + 1.8) : -1;   // Autonase bleibt knapp 2 m hinter der Haltelinie (ein 12-m-Bus braucht beim Rechtsabbiegen die Gegenspur bis etwa 15 m hinter der Kreuzungsmitte): dort schwenkt die Busnase beim Abbiegen aus
      c.node = B; c.axis = d[0] !== 0 ? 1 : 0; c.turnS = straight ? 1e9 : acc[1] - 3; c.vTurn = cr > 0 ? 4.2 : 6;
      c.a = B; c.b = Cn; c.end = pts[pts.length - 1];
    }
    function spawn(c, far) {
      for (let tries = 0; tries < 60; tries++) {
        const e = city.edges[(rnd() * city.edges.length) | 0], fw = rnd() < 0.5, A = fw ? e.a : e.b, B = fw ? e.b : e.a, d = dirv(A, B), r = [-d[1], d[0]], t = 22 + rnd() * (e.len - 52);
        const x = A.x + d[0] * t + r[0] * LANE, z = A.z + d[1] * t + r[1] * LANE;
        if (far && Math.hypot(x - far.x, z - far.z) < 50) continue;
        if (list.some((o) => o !== c && o.on && Math.hypot(o.x - x, o.z - z) < 14)) continue;
        c.a = A; c.b = B; c.end = [x, z]; c.x = x; c.z = z; c.yaw = Math.atan2(d[0], d[1]); c.v = 0; c.on = true; leg(c); return;
      }
      c.on = false;
    }
    const T = { list, count: 0 };
    T.setCount = function (n, far) {
      T.count = n;
      list.forEach((c) => { c.on = false; });
      for (let i = 0; i < max; i++) { if (i < n) spawn(list[i], far); else put(list[i], 0, -50, 0, 0); }
    };
    T.respawn = function (c, far) { put(c, 0, -50, 0, 0); spawn(c, far); };
    // bp = Punkte des Busses (x, z abwechselnd), die Autos nicht berühren dürfen
    // np = Anzahl Punkte; ab Punkt nb sind es vorausgeschaute Punkte (wohin der Bus gleich schwenkt) – die gelten nur für Autos, die nicht in Busrichtung fahren
    T.update = function (dt, Tm, bp, np, nb, bhx, bhz) {
      for (let i = 0; i < T.count; i++) {
        const c = list[i]; if (!c.on) continue;
        const hx = Math.sin(c.yaw), hz = Math.cos(c.yaw);
        let vt = Math.min(c.vmax, (city.limit(c.x, c.z) / 3.6) * 0.95), why = 0;
        if (c.s > c.turnS) vt = Math.min(vt, c.vTurn); else if (c.turnS < 1e8) vt = Math.min(vt, Math.sqrt(c.vTurn * c.vTurn + 3.2 * (c.turnS - c.s)));
        if (c.stopS >= 0 && c.s < c.stopS + 0.5) {
          const st = city.sig(c.node, c.axis, Tm), dist = c.stopS - c.s;
          if (st >= 2 || (st === 1 && dist > (c.v * c.v) / 7)) { const v2 = Math.sqrt(4.4 * Math.max(0, dist - 0.3)); if (v2 < vt) { vt = v2; why = 1; } }
        }
        let gap = 99, gapW = 99;
        if (bp) {
          // wartet ein Auto schon länger auf den stehenden Bus, der nur am Rand seiner Spur steht, rollt es knapp daran vorbei
          const same = hx * bhx + hz * bhz > 0.5, lat = (c.bw || 0) > 4 ? 0.98 : 1.6;
          for (let k = 0; k < np; k++) {
            if (k >= nb && same) break;
            const dx = bp[k * 2] - c.x, dz = bp[k * 2 + 1] - c.z, fw = dx * hx + dz * hz, sd = Math.abs(dx * hz - dz * hx);
            if (fw > 0 && fw < 30 && sd < 1.6) { gapW = Math.min(gapW, fw - 2.3 * c.sz); if (sd < lat) gap = Math.min(gap, fw - 2.3 * c.sz); }
          }
        }
        if (gapW === 99) c.bw = 0;
        let gc = 99;
        if (c.ghost <= 0) for (let j = 0; j < T.count; j++) {
          if (j === i) continue; const o = list[j]; if (!o.on) continue;
          const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > 900) continue;
          const fw = dx * hx + dz * hz; if (fw > 0 && Math.abs(dx * hz - dz * hx) < 1.5) gc = Math.min(gc, fw - 4.7);
        }
        if (gap < 99) { const v2 = Math.sqrt(4.8 * Math.max(0, gap - 1.4)); if (v2 < vt) { vt = v2; why = 2; } }
        if (gc < 99) { const v2 = Math.sqrt(4.8 * Math.max(0, gc - 1.2)); if (v2 < vt) { vt = v2; why = 3; } }
        if (c.stun > 0) { c.stun -= dt; vt = 0; }
        c.brake = vt < c.v - 0.25 || c.v < 0.3;
        c.v += U.clamp(vt - c.v, -5.5 * dt, 1.9 * dt); if (c.v < 0.05 && vt < 0.05) c.v = 0;
        // steckt ein Auto hinter einem anderen fest, darf es kurz durchrollen (löst Knoten an Kreuzungen)
        if (c.v < 0.2 && why === 3) { c.wait += dt; if (c.wait > 7) { c.ghost = 1.6; c.wait = 0; } } else c.wait = 0;
        if (c.ghost > 0) c.ghost -= dt;
        // Bus und Auto blockieren sich gegenseitig: nach 4 s versucht das Auto, knapp vorbeizukommen; geht das 15 s lang nicht, fährt es an anderer Stelle weiter
        if (c.v < 0.2 && why === 2 && np === nb) { c.bw = (c.bw || 0) + dt; if (c.bw > 15) { c.bw = 0; T.respawn(c, true); } }
        c.s += c.v * dt;
        if (c.s >= c.len) { const over = c.s - c.len; leg(c); c.s = over; }
        while (c.seg < c.pts.length - 2 && c.s > c.acc[c.seg + 1]) c.seg++;
        const p0 = c.pts[c.seg], p1 = c.pts[c.seg + 1], sl = c.acc[c.seg + 1] - c.acc[c.seg], t = sl > 0 ? (c.s - c.acc[c.seg]) / sl : 0;
        c.x = p0[0] + (p1[0] - p0[0]) * t; c.z = p0[1] + (p1[1] - p0[1]) * t;
        c.yaw += U.wrapPi(Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) - c.yaw) * Math.min(1, dt * 7);
        c.spin = (c.spin + (c.v * dt) / TY[c.t].R) % 6.28319;
        put(c, c.x, 0, c.z, c.yaw); M[c.t].l.instanceColor.array.set(c.brake ? BRK : DIM, c.k * 3);
      }
      for (const m of M) { for (const im of m.all) im.instanceMatrix.needsUpdate = true; m.l.instanceColor.needsUpdate = true; }
      mW.instanceMatrix.needsUpdate = true; mS.instanceMatrix.needsUpdate = true;
    };
    // stößt der Bus (gedrehtes Rechteck) mit einem Auto zusammen?
    T.hit = function (ob) {
      for (let i = 0; i < T.count; i++) {
        const c = list[i]; if (!c.on) continue;
        const dx = c.x - ob.x, dz = c.z - ob.z; if (dx * dx + dz * dz > 120) continue;
        if (SB.Bus.overlap(ob, { x: c.x, z: c.z, s: Math.sin(c.yaw), c: Math.cos(c.yaw), hl: 2.15 * c.sz, hw: 0.9 })) return c;
      }
      return null;
    };
    return T;
  }

  SB.People = { geo };
  SB.Traffic = { people, signals, cars, CLOTH };
})();
