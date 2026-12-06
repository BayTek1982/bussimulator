/* STADTLINIE – Bus: Modell (außen und innen), Türen, Lampen, Fahrphysik */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U, Gf = SB.Gfx, K = SB.Geo.K;
  // Maße: Ursprung = Mitte der Hinterachse am Boden, +z nach vorn, +x nach links (Türen sind rechts, also bei −x)
  // Y0 Unterkante, YF Boden, YK Schürze, YS Fensterbrüstung, YW Fenster-Oberkante, YC Beginn der Dachrundung, YT Dachscheitel, YD Decke innen
  const HWD = 1.275, Y0 = 0.3, YF = 0.38, YK = 0.66, YS = 1.18, YW = 2.42, YC = 2.7, YT = 3.05, YD = 2.72, WR = 0.48, RA = 0.58, AP = 0.7, FD = 0.4, RD = 0.3, SM = 3.5, E = 1e-3, Wc = [1, 1, 1];
  const TT = [0, 0.2, 0.4, 0.55, 0.68, 0.78, 0.86, 0.92, 0.96, 0.985, 1];      // Stufen der Dachrundung (0 = Dachkante, 1 = Scheitel)
  const TYPES = {
    solo: { id: 'solo', name: 'Solobus', len: '12 m', info: 'Der große Stadtbus. Braucht in Kurven viel Platz.', L: 5.9, fo: 2.7, ro: 3.4, d1: [0.95, 2.25], d2: [2.3, 3.6], cap: 70, steer: 0.84, acc: 1.3 },
    midi: { id: 'midi', name: 'Midibus', len: '9 m', info: 'Kürzer und wendiger – gut für den Anfang.', L: 4.4, fo: 2.4, ro: 2.6, d1: [0.8, 2.0], d2: [1.35, 2.55], cap: 45, steer: 0.8, acc: 1.45 },
  };
  const LIV = [
    { name: 'Sonnengelb', c: 0xf2b705, s: 0x2a2d33 }, { name: 'Verkehrsrot', c: 0xc8201f, s: 0xf2f2ee }, { name: 'Himmelblau', c: 0x1f6fd0, s: 0xf2f2ee },
    { name: 'Lindgrün', c: 0x3f9a4a, s: 0xf2f2ee }, { name: 'Silber', c: 0xc9ced4, s: 0xd03a2a },
  ];
  const PAXC = [0xc0392b, 0x2e6fb0, 0x2f8f5a, 0xe0a020, 0x7a4ab0, 0xe9e9e4, 0x30343c, 0xd86a8a, 0x3aa0b8, 0x8a5a3a];

  // ---------- Netz-Sammler: Dreiecke mit eigener Normale je Ecke ----------
  function Nb() { this.p = []; this.n = []; this.u = []; this.c = []; }
  Nb.prototype.geo = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  };
  Nb.prototype.mesh = function (mat, cast, recv) {
    if (!this.p.length) return null;
    const m = new THREE.Mesh(this.geo(), mat); m.castShadow = !!cast; m.receiveShadow = recv !== false;
    return m;
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : null; };
  const neg = (a) => [-a[0], -a[1], -a[2]];
  const dim = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
  const pv = (B, p, n, c, u) => { B.p.push(p[0], p[1], p[2]); B.n.push(n[0], n[1], n[2]); B.c.push(c[0], c[1], c[2]); B.u.push(u ? u[0] : 0, u ? u[1] : 0); };
  // Dreieck; n: nichts (eben), eine Normale oder drei. Die Drehrichtung richtet sich nach der Normale
  function tri(B, a, b, c, col, n) {
    const g = nrm(cross(sub(b, a), sub(c, a))); if (!g) return;
    const ns = !n ? [g, g, g] : typeof n[0] === 'number' ? [n, n, n] : n;
    const fl = dot(g, [ns[0][0] + ns[1][0] + ns[2][0], ns[0][1] + ns[1][1] + ns[2][1], ns[0][2] + ns[1][2] + ns[2][2]]) < 0;
    pv(B, a, ns[0], col); if (fl) { pv(B, c, ns[2], col); pv(B, b, ns[1], col); } else { pv(B, b, ns[1], col); pv(B, c, ns[2], col); }
  }
  // Viereck a-b-c-d; n: nichts, eine Normale oder vier; col: eine Farbe oder vier; uv: vier Bildpunkte
  function quad(B, a, b, c, d, col, n, uv) {
    const g = nrm(cross(sub(b, a), sub(c, a))) || nrm(cross(sub(c, a), sub(d, a))); if (!g) return;
    const ns = !n ? [g, g, g, g] : typeof n[0] === 'number' ? [n, n, n, n] : n, cs = typeof col[0] === 'number' ? [col, col, col, col] : col, P4 = [a, b, c, d];
    const fl = dot(g, [ns[0][0] + ns[2][0], ns[0][1] + ns[2][1], ns[0][2] + ns[2][2]]) < 0;
    for (const k of fl ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) pv(B, P4[k], ns[k], cs[k], uv ? uv[k] : null);
  }
  // Quader; skip: Seiten weglassen ('x' = −x, 'X' = +x, 'y', 'Y', 'z', 'Z')
  function bx(B, x0, y0, z0, x1, y1, z1, col, skip) {
    skip = skip || '';
    if (skip.indexOf('Z') < 0) quad(B, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, [0, 0, 1]);
    if (skip.indexOf('z') < 0) quad(B, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, [0, 0, -1]);
    if (skip.indexOf('X') < 0) quad(B, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, [1, 0, 0]);
    if (skip.indexOf('x') < 0) quad(B, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, [-1, 0, 0]);
    if (skip.indexOf('Y') < 0) quad(B, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col, [0, 1, 0]);
    if (skip.indexOf('y') < 0) quad(B, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, [0, -1, 0]);
  }
  // weiche Normalen eines Punktgitters pts[j][i]
  function gridN(pts, wrap) {
    const J = pts.length, I = pts[0].length, N = [];
    for (let j = 0; j < J; j++) {
      const row = [];
      for (let i = 0; i < I; i++) {
        const ia = wrap ? (i + I - 1) % I : Math.max(0, i - 1), ib = wrap ? (i + 1) % I : Math.min(I - 1, i + 1);
        row.push(nrm(cross(sub(pts[j][ib], pts[j][ia]), sub(pts[Math.min(J - 1, j + 1)][i], pts[Math.max(0, j - 1)][i]))) || [0, 1, 0]);
      }
      N.push(row);
    }
    return N;
  }
  // Gitter → Flächen. cell(i, j) liefert [Sammler, Farbe, (Innenseite: [Sammler, Farbe])] oder nichts (= Loch)
  function grid(pts, cell, o) {
    o = o || {};
    const J = pts.length, I = pts[0].length, N = o.N || gridN(pts, o.wrap), ni = o.wrap ? I : I - 1;
    if (o.face) { const j = (J - 1) >> 1, i = (I - 1) >> 1; if (dot(N[j][i], sub(o.face, pts[j][i])) < 0) for (const r of N) for (const n of r) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; } }
    for (let j = 0; j < J - 1; j++) for (let i = 0; i < ni; i++) {
      const r = cell(i, j); if (!r) continue;
      const k = (i + 1) % I, a = pts[j][i], b = pts[j][k], c = pts[j + 1][k], d = pts[j + 1][i], ns = [N[j][i], N[j][k], N[j + 1][k], N[j + 1][i]];
      quad(r[0], a, b, c, d, r[1], ns);
      if (r[2]) quad(r[2][0], a, b, c, d, r[2][1], ns.map(neg));
    }
    return N;
  }
  // geschlossene Ringe zu einem Körper verbinden; cap0/cap1: Deckel am ersten/letzten Ring
  function loft(B, rings, col, o) {
    o = o || {};
    const J = rings.length, I = rings[0].length, cen = (ring) => { const c = [0, 0, 0]; for (const p of ring) { c[0] += p[0] / I; c[1] += p[1] / I; c[2] += p[2] / I; } return c; };
    const N = gridN(rings, true), c0 = cen(rings[0]), c1 = cen(rings[J - 1]), ax = nrm(sub(c1, c0)) || [0, 1, 0]; let s = 0;
    for (let i = 0; i < I; i++) s += dot(N[0][i], sub(rings[0][i], c0));
    if (s < 0) for (const r of N) for (const n of r) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
    grid(rings, () => [B, col], { wrap: true, N });
    if (o.cap0) for (let i = 0; i < I; i++) tri(B, c0, rings[0][i], rings[0][(i + 1) % I], o.col0 || col, neg(ax));
    if (o.cap1) for (let i = 0; i < I; i++) tri(B, c1, rings[J - 1][i], rings[J - 1][(i + 1) % I], o.col1 || col, ax);
  }
  // Rohr entlang einer Punktfolge
  function tube(B, pts, r, col, seg, o) {
    seg = seg || 6; const rings = []; let u = null;
    for (let k = 0; k < pts.length; k++) {
      const t = nrm(sub(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)])) || [0, 1, 0];
      if (!u) u = nrm(cross(t, Math.abs(t[0]) < 0.6 ? [1, 0, 0] : Math.abs(t[1]) < 0.6 ? [0, 1, 0] : [0, 0, 1]));
      else { const q = dot(u, t); u = nrm([u[0] - t[0] * q, u[1] - t[1] * q, u[2] - t[2] * q]) || u; }
      const v = cross(t, u), ring = [];
      for (let s = 0; s < seg; s++) { const a = (s / seg) * 6.2832, c = Math.cos(a) * r, d = Math.sin(a) * r; ring.push([pts[k][0] + u[0] * c + v[0] * d, pts[k][1] + u[1] * c + v[1] * d, pts[k][2] + u[2] * c + v[2] * d]); }
      rings.push(ring);
    }
    loft(B, rings, col, o);
  }
  // Profil [[z, y], …] entlang x ziehen, mit Deckeln (darf einspringende Ecken haben)
  function prism(B, prof, x0, x1, col) {
    const r0 = prof.map((p) => [x0, p[1], p[0]]), r1 = prof.map((p) => [x1, p[1], p[0]]);
    loft(B, [r0, r1], col);
    for (const q of THREE.ShapeUtils.triangulateShape(prof.map((p) => new THREE.Vector2(p[0], p[1])), [])) {
      tri(B, r0[q[0]], r0[q[1]], r0[q[2]], col, [x0 < x1 ? -1 : 1, 0, 0]); tri(B, r1[q[0]], r1[q[1]], r1[q[2]], col, [x0 < x1 ? 1 : -1, 0, 0]);
    }
  }
  // Drehkörper um die Achse ax durch c; prof = [[Radius, Lage entlang der Achse], …], von innen nach außen = Fläche zeigt in Achsrichtung; doppelter Punkt = harte Kante
  function lathe(B, c, ax, prof, seg, col) {
    const e1 = nrm(cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), e2 = cross(ax, e1), m = prof.length, sn = [], pn = [];
    for (let k = 0; k < m - 1; k++) { const dr = prof[k + 1][0] - prof[k][0], dd = prof[k + 1][1] - prof[k][1], l = Math.hypot(dr, dd); sn.push(l > 1e-6 ? [-dd / l, dr / l] : null); }
    for (let k = 0; k < m; k++) { const a = k > 0 ? sn[k - 1] : null, b = k < m - 1 ? sn[k] : null, n = a && b ? [a[0] + b[0], a[1] + b[1]] : a || b || [0, 1], l = Math.hypot(n[0], n[1]) || 1; pn.push([n[0] / l, n[1] / l]); }
    const P = (q, d) => [c[0] + ax[0] * q[1] + d[0] * q[0], c[1] + ax[1] * q[1] + d[1] * q[0], c[2] + ax[2] * q[1] + d[2] * q[0]];
    const Nn = (q, d) => [ax[0] * q[1] + d[0] * q[0], ax[1] * q[1] + d[1] * q[0], ax[2] * q[1] + d[2] * q[0]];
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * 6.2832, a1 = ((s + 1) / seg) * 6.2832;
      const d0 = [e1[0] * Math.cos(a0) + e2[0] * Math.sin(a0), e1[1] * Math.cos(a0) + e2[1] * Math.sin(a0), e1[2] * Math.cos(a0) + e2[2] * Math.sin(a0)];
      const d1 = [e1[0] * Math.cos(a1) + e2[0] * Math.sin(a1), e1[1] * Math.cos(a1) + e2[1] * Math.sin(a1), e1[2] * Math.cos(a1) + e2[2] * Math.sin(a1)];
      for (let k = 0; k < m - 1; k++) {
        if (!sn[k]) continue;
        const cc = typeof col === 'function' ? col(k, s) : col;
        quad(B, P(prof[k], d0), P(prof[k], d1), P(prof[k + 1], d1), P(prof[k + 1], d0), cc, [Nn(pn[k], d0), Nn(pn[k], d1), Nn(pn[k + 1], d1), Nn(pn[k + 1], d0)]);
      }
    }
  }
  // Kasten mit runden Ecken: Umriss w × h in der Ebene (u, v) um c, Tiefe d entlang n, vorn abgeschrägt
  function rbox(B, c, u, v, n, w, h, d, r, bev, col, o) {
    const ring = (ww, hh, rr, off) => {
      const out = [];
      for (const [sx, sy, q] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= 3; k++) {
        const a = ((q + k / 3) * Math.PI) / 2, px = sx * (ww / 2 - rr) + Math.cos(a) * rr, py = sy * (hh / 2 - rr) + Math.sin(a) * rr;
        out.push([c[0] + u[0] * px + v[0] * py + n[0] * off, c[1] + u[1] * px + v[1] * py + n[1] * off, c[2] + u[2] * px + v[2] * py + n[2] * off]);
      }
      return out;
    };
    loft(B, [ring(w, h, r, 0), ring(w, h, r, d - bev), ring(w - 2 * bev, h - 2 * bev, Math.max(0.004, r - bev), d)], col, Object.assign({ cap0: true, cap1: true }, o || {}));
  }
  // Gitterfläche mit Bildausschnitt r = [u0, v0, u1, v1]; flipU: von der anderen Seite gesehen
  function gridUV(B, pts, N, r, flipU) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const row of pts) for (const p of row) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const uv = (p) => { const f = (p[0] - x0) / (x1 - x0); return [r[0] + (r[2] - r[0]) * (flipU ? 1 - f : f), r[1] + ((r[3] - r[1]) * (p[1] - y0)) / (y1 - y0)]; };
    for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < pts[0].length - 1; i++) {
      const a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i + 1], d = pts[j + 1][i];
      quad(B, a, b, c, d, Wc, [N[j][i], N[j][i + 1], N[j + 1][i + 1], N[j + 1][i]], [uv(a), uv(b), uv(c), uv(d)]);
    }
  }

  // ---------- Wagenkasten-Form ----------
  // Breite des Querschnitts in Höhe y (Anteil von HWD) und seine Normale (linke Seite)
  const secX = (y) => (y <= YC ? 1 : Math.pow(Math.max(0, 1 - Math.pow((y - YC) / (YT - YC), SM)), 1 / SM));
  const secN = (y) => { if (y <= YC) return [1, 0]; const nx = Math.pow(secX(y), SM - 1) / HWD, ny = Math.pow((y - YC) / (YT - YC), SM - 1) / (YT - YC), l = Math.hypot(nx, ny) || 1; return [nx / l, ny / l]; };
  // Bug (dir = 1) oder Heck (dir = −1): waagrechte Schnitte, jeder eine Superellipse. rows = [[Höhe, Rücksprung in der Mitte], …]; Spalten: Winkel an der Ecke, dann feste x-Werte
  function makeCap(dir, zb, D, n, bul, rows, thDeg, xs) {
    const half = thDeg.map((d) => (d * Math.PI) / 180).concat(xs.map((x) => Math.acos(Math.pow(x / HWD, n / 2))));
    const psi = half.concat(half.slice(0, -1).reverse().map((a) => Math.PI - a)), I = psi.length, J = rows.length;
    const sh = psi.map((a) => { const c = Math.cos(a); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.pow(Math.max(0, Math.sin(a)), 2 / n)]; });
    const pts = rows.map((r) => sh.map((q) => [-dir * HWD * secX(r[0]) * q[0], r[0], zb + dir * (D - bul * q[0] * q[0]) * q[1] * (1 - r[1] / D)]));
    const N = gridN(pts, false), cx = sh.map((q) => -dir * HWD * q[0]), ang = psi.map((a) => (Math.min(a, Math.PI - a) * 180) / Math.PI);
    for (let j = 0; j < J; j++) { const q = secN(rows[j][0]); N[j][0] = [-dir * q[0], q[1], 0]; N[j][I - 1] = [dir * q[0], q[1], 0]; }
    const sAt = (y) => { let k = 0; while (k < J - 2 && rows[k + 1][0] < y) k++; const a = rows[k], b = rows[k + 1]; return a[1] + (b[1] - a[1]) * U.clamp((y - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1); };
    const zAt = (x, y) => { const cc = Math.min(1, Math.abs(x) / (HWD * Math.max(1e-4, secX(y)))), d = Math.pow(Math.max(0, 1 - Math.pow(cc, n)), 1 / n); return zb + dir * (D - bul * cc * cc) * d * (1 - sAt(y) / D); };
    const nAt = (x, y) => { const e = 0.004; return nrm([(-dir * (zAt(x + e, y) - zAt(x - e, y))) / (2 * e), (-dir * (zAt(x, y + e) - zAt(x, y - e))) / (2 * e), dir]); };
    const on = (x, y, off) => { const q = nAt(x, y), z = zAt(x, y); return [x + q[0] * off, y + q[1] * off, z + q[2] * off]; };
    const ix = (x) => { let b = 0; for (let i = 1; i < I; i++) if (Math.abs(cx[i] - x) < Math.abs(cx[b] - x)) b = i; return b; };
    const jy = (y) => { let b = 0; for (let j = 1; j < J; j++) if (Math.abs(rows[j][0] - y) < Math.abs(rows[b][0] - y)) b = j; return b; };
    const cap = { on, nAt, zAt };
    cap.build = (fn) => grid(pts, (i, j) => { const xa = Math.abs(cx[i]), xb = Math.abs(cx[i + 1]); return fn({ x0: Math.min(xa, xb), x1: Math.max(xa, xb), y0: rows[j][0], y1: rows[j + 1][0], a1: Math.max(ang[i], ang[i + 1]) }); }, { N });
    // vertiefter Kasten hinter einem Feld: Rückwand um t nach innen, dazu die vier Wände
    cap.recess = (xa, xb, ya, yb, t, B, col, noBack) => {
      const i0 = Math.min(ix(xa), ix(xb)), i1 = Math.max(ix(xa), ix(xb)), j0 = jy(ya), j1 = jy(yb), Q = [], Nq = [];
      for (let j = j0; j <= j1; j++) { const q = [], nq = []; for (let i = i0; i <= i1; i++) { const p = pts[j][i], m = N[j][i]; q.push([p[0] - m[0] * t, p[1] - m[1] * t, p[2] - m[2] * t]); nq.push(m); } Q.push(q); Nq.push(nq); }
      const jm = (j1 - j0) >> 1, im = (i1 - i0) >> 1, ctr = [Q[jm][im][0] + Nq[jm][im][0] * t * 0.5, Q[jm][im][1] + Nq[jm][im][1] * t * 0.5, Q[jm][im][2] + Nq[jm][im][2] * t * 0.5];
      const wall = (a, b, c, d) => { let g = nrm(cross(sub(b, a), sub(c, a))); if (!g) return; if (dot(g, sub(ctr, a)) < 0) g = neg(g); quad(B, a, b, c, d, col, g); };
      for (let i = i0; i < i1; i++) { wall(pts[j0][i], pts[j0][i + 1], Q[0][i + 1 - i0], Q[0][i - i0]); wall(pts[j1][i], pts[j1][i + 1], Q[j1 - j0][i + 1 - i0], Q[j1 - j0][i - i0]); }
      for (let j = j0; j < j1; j++) { wall(pts[j][i0], pts[j + 1][i0], Q[j + 1 - j0][0], Q[j - j0][0]); wall(pts[j][i1], pts[j + 1][i1], Q[j + 1 - j0][i1 - i0], Q[j - j0][i1 - i0]); }
      if (!noBack) grid(Q, () => [B, col], { N: Nq });
      return { pts: Q, N: Nq };
    };
    // Streifen auf der Fläche von xa bis xb, um off (oben off2) nach außen versetzt; uv = [u0, v0, u1, v1]
    cap.strip = (B, xa, xb, ya, yb, off, col, uv, off2) => {
      const m = Math.max(1, Math.ceil(Math.abs(xb - xa) / 0.13)), ym = (ya + yb) / 2; if (off2 == null) off2 = off;
      for (let k = 0; k < m; k++) {
        const f0 = k / m, f1 = (k + 1) / m, x0 = xa + (xb - xa) * f0, x1 = xa + (xb - xa) * f1, n0 = nAt(x0, ym), n1 = nAt(x1, ym);
        quad(B, on(x0, ya, off), on(x1, ya, off), on(x1, yb, off2), on(x0, yb, off2), col, [n0, n1, n1, n0],
          uv ? [[uv[0] + (uv[2] - uv[0]) * f0, uv[1]], [uv[0] + (uv[2] - uv[0]) * f1, uv[1]], [uv[0] + (uv[2] - uv[0]) * f1, uv[3]], [uv[0] + (uv[2] - uv[0]) * f0, uv[3]]] : null);
      }
    };
    return cap;
  }

  // ---------- Bilder ----------
  let DIRT = null;
  // leichter Schmutz für den Lack: unten Straßenstaub, darüber Regenstreifen (Bildhöhe = 3,4 m)
  function dirtTex() {
    if (DIRT) return DIRT;
    const [c, g] = U.canvas(512, 256), r = U.rng(77);
    g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 256);
    const gr = g.createLinearGradient(0, 236, 0, 176); gr.addColorStop(0, 'rgba(84,74,60,.34)'); gr.addColorStop(0.5, 'rgba(96,88,74,.1)'); gr.addColorStop(1, 'rgba(96,88,74,0)');
    g.fillStyle = gr; g.fillRect(0, 170, 512, 86);
    for (let i = 0; i < 700; i++) { g.fillStyle = 'rgba(66,58,48,' + (0.015 + r() * 0.04) + ')'; g.beginPath(); g.ellipse(r() * 512, 236 - Math.pow(r(), 2) * 52, 2 + r() * 9, 1.5 + r() * 5, 0, 0, 6.283); g.fill(); }
    for (let i = 0; i < 150; i++) { const x = r() * 512, y0 = 40 + r() * 110, h = 20 + r() * 80, gg = g.createLinearGradient(0, y0, 0, y0 + h); gg.addColorStop(0, 'rgba(40,40,40,' + (0.015 + r() * 0.035) + ')'); gg.addColorStop(1, 'rgba(40,40,40,0)'); g.fillStyle = gg; g.fillRect(x, y0, 1 + r() * 2.5, h); }
    for (let i = 0; i < 120; i++) { g.fillStyle = 'rgba(70,68,62,' + (0.02 + r() * 0.04) + ')'; g.beginPath(); g.ellipse(r() * 512, r() * 34, 6 + r() * 26, 3 + r() * 8, 0, 0, 6.283); g.fill(); }
    DIRT = U.tex(c, { repeat: true }); DIRT.keepTex = true;
    return DIRT;
  }
  function drawDisplay(tex, no, dest) {
    const g = tex.userData.g;
    g.fillStyle = '#060606'; g.fillRect(0, 0, 512, 96);
    g.fillStyle = '#ffb000'; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.font = '900 72px Arial, sans-serif'; g.fillText(no, 54, 52, 92);
    g.font = '700 52px Arial, sans-serif'; g.fillText(dest, 310, 52, 380);
    g.fillStyle = 'rgba(0,0,0,.45)'; for (let x = 0; x < 512; x += 4) g.fillRect(x, 0, 1, 96); for (let y = 0; y < 96; y += 4) g.fillRect(0, y, 512, 1);
    tex.needsUpdate = true;
  }
  // Instrumente (unterer Teil desselben Bildes wie die Zielanzeige)
  function drawDash(g) {
    g.fillStyle = '#05070a'; g.fillRect(0, 96, 512, 160); g.textBaseline = 'middle'; g.textAlign = 'center';
    for (const [cx, n, lab] of [[104, 8, 'km/h'], [408, 6, 'bar']]) {
      g.strokeStyle = '#aeb6bf'; g.lineWidth = 4; g.beginPath(); g.arc(cx, 178, 62, 0, 6.283); g.stroke(); g.lineWidth = 3;
      for (let i = 0; i <= n; i++) { const a = 2.36 + (i / n) * 4.71; g.beginPath(); g.moveTo(cx + Math.cos(a) * 46, 178 + Math.sin(a) * 46); g.lineTo(cx + Math.cos(a) * 58, 178 + Math.sin(a) * 58); g.stroke(); }
      g.strokeStyle = '#ff7a1a'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx, 178); g.lineTo(cx - 34, 204); g.stroke();
      g.fillStyle = '#d8dde3'; g.font = '700 15px Arial, sans-serif'; g.fillText(lab, cx, 216);
    }
    g.fillStyle = '#0b2a4a'; g.fillRect(196, 124, 120, 108);
    g.fillStyle = '#9fd2ff'; g.font = '700 30px Arial, sans-serif'; g.fillText('D', 256, 150); g.font = '700 15px Arial, sans-serif'; g.fillText('Türen zu', 256, 180);
    g.fillStyle = '#35d07a'; g.fillRect(212, 200, 88, 10);
    for (const [x, c] of [[176, '#2fd06a'], [336, '#3a8cff']]) { g.fillStyle = c; g.beginPath(); g.arc(x, 112, 6, 0, 6.283); g.fill(); }
  }

  // ---------- Glas: spiegelt den Himmel, bei flachem Blick stärker; von innen kaum ----------
  function glassMat(T, hex, refl) {
    if (!Gf.pbr) return Gf.mat({ color: U.col(hex), transparent: true, opacity: 1 - T * 0.85, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.MeshPhysicalMaterial({ color: U.col(hex), roughness: 0.04, metalness: 0, reflectivity: refl, envMapIntensity: 0.8, transparent: true, opacity: 1 - T, side: THREE.DoubleSide, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <tonemapping_fragment>',
        'float gFr = pow(1.0 - clamp(dot(geometry.normal, geometry.viewDir), 0.0, 1.0), 4.0);\ngl_FragColor.rgb *= gl_FrontFacing ? 1.0 : 0.25;\ngl_FragColor.a = gl_FrontFacing ? mix(diffuseColor.a, 1.0, gFr * 0.7) : diffuseColor.a * 0.5;\n#include <tonemapping_fragment>');
    };
    m.customProgramCacheKey = () => 'busGlass';
    return m;
  }

  // ---------- Rad: Reifen mit Profil, Felge, Nabe, Radmuttern (Achse = x, außen = +x) ----------
  function wheelGeo(front) {
    const B = new Nb(), O = [0, 0, 0], X = [1, 0, 0], cT = K(0x0c0d0f), cT2 = K(0x17181b), cG = K(0x040405), cRim = K(0xb9bec4), cNut = K(0xdfe2e5);
    const tyre = (d0, d1, seg, simple) => {
      const m = (d0 + d1) / 2, h = (d1 - d0) / 2;
      const pr = simple ? [[0.285, m + h * 0.78], [0.395, m + h], [0.472, m + h * 0.8], [0.48, m + h * 0.6], [0.48, m - h * 0.6], [0.472, m - h * 0.8], [0.395, m - h], [0.285, m - h * 0.78]]
        : [[0.285, m + h * 0.78], [0.33, m + h * 0.96], [0.395, m + h], [0.446, m + h * 0.95], [0.472, m + h * 0.8], [0.48, m + h * 0.66], [0.48, m + h * 0.3], [0.48, m + h * 0.22], [0.48, m - h * 0.22], [0.48, m - h * 0.3], [0.48, m - h * 0.66],
          [0.472, m - h * 0.8], [0.446, m - h * 0.95], [0.395, m - h], [0.33, m - h * 0.96], [0.285, m - h * 0.78]];
      lathe(B, O, X, pr, seg, simple ? cT : (k, s) => (k === 6 || k === 8 ? cG : k === 5 || k === 9 ? (s % 2 ? cT : cT2) : k === 7 ? (s % 2 ? cT2 : cT) : k === 1 || k === 13 ? cT2 : cT));
    };
    let nutR, nutD, holeR, holeD;
    if (front) {
      tyre(-0.15, 0.15, 28);
      lathe(B, O, X, [[0, 0.172], [0.07, 0.168], [0.095, 0.152], [0.105, 0.105], [0.165, 0.1], [0.2, 0.07], [0.255, 0.075], [0.275, 0.105], [0.29, 0.122]], 24, cRim);
      lathe(B, O, X, [[0.29, -0.11], [0, -0.11]], 16, cG);
      nutR = 0.135; nutD = 0.1; holeR = 0.228; holeD = 0.076;
    } else {
      tyre(0.012, 0.262, 28); tyre(-0.262, -0.012, 16, true);
      lathe(B, O, X, [[0, 0.2], [0.075, 0.196], [0.1, 0.18], [0.11, 0.07], [0.17, 0.065], [0.215, 0.06], [0.25, 0.09], [0.265, 0.215], [0.29, 0.232]], 24, cRim);
      lathe(B, O, X, [[0.29, -0.24], [0, -0.24]], 16, cG);
      nutR = 0.14; nutD = 0.064; holeR = 0.193; holeD = 0.068;
    }
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832; lathe(B, [0, nutR * Math.cos(a), nutR * Math.sin(a)], X, [[0, nutD + 0.026], [0.013, nutD + 0.026], [0.013, nutD + 0.026], [0.013, nutD]], 6, cNut); }
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * 6.2832; lathe(B, [0, holeR * Math.cos(a), holeR * Math.sin(a)], X, [[0, holeD], [front ? 0.021 : 0.015, holeD]], 8, cG); }
    return B.geo();
  }

  function create(type, livIdx) {
    const t = TYPES[type] || TYPES.solo, liv = LIV[livIdx] || LIV[0], L = t.L, zF = L + t.fo, zR = -t.ro, zA = zR + RD, zB = zF - FD, XI = HWD - 0.05;
    // Sammler: Lack (auch Schwarz-Glanz, Haltestangen), matt, Metall, getöntes Glas, klares Glas, Spiegel, Anzeige, Aufkleber
    const BP = new Nb(), BM = new Nb(), BT = new Nb(), BG = new Nb(), BW = new Nb(), BI = new Nb(), BD = new Nb(), BC = new Nb();
    const Lh = new Nb(), Lt = new Nb(), LbL = new Nb(), LbR = new Nb(), Lr = new Nb(), Li = new Nb();
    const cB = K(liv.c), cS = K(liv.s), cSd = dim(cS, 0.78), cK = K(0x0a0b0d), cDk = K(0x1b1d20), cRub = K(0x101113), cFl = K(0x43474d), cFl2 = K(0x2f3237), cIn = K(0xc9cdd2), cIn2 = K(0x8d939b), cCeil = K(0xe6e8ea);
    const cSeat = K(0x274a8a), cSeat2 = K(0x86a6dc), cShell = K(0x2c3036), cRail = K(0xf2c200), cWh = K(0xeeeeea), cAl = K(0xaab0b7), cChr = K(0xe6e8ea), cDash = K(0x202327), cDash2 = K(0x2d3136), cRed = K(0xc8201f), cSeam = [0.012, 0.012, 0.014];
    const d1 = [L + t.d1[0], L + t.d1[1]], d2 = t.d2;
    const spans = (a, b, gaps) => {
      const out = []; let x = a;
      for (const g of gaps.slice().sort((p, q) => p[0] - q[0])) { if (g[0] > x) out.push([x, Math.min(g[0], b)]); x = Math.max(x, g[1]); }
      if (x < b) out.push([x, b]);
      return out;
    };
    const archP = [[-AP, AP], [L - AP, L + AP]], zP = zF - 2.15, YP = 0.73, seats = [];

    // ----- Seitenwände: Bleche mit Fugen, Radläufe, Fensterband, Innenverkleidung -----
    for (const sx of [1, -1]) {
      const X = sx * HWD, nn = [sx, 0, 0], ni = [-sx, 0, 0], drs = sx < 0 ? [d2, d1] : [];
      const sq = (B, z0, z1, y0, y1, col, off, n) => { const x = X + sx * (off || 0); quad(B, [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], col, n || nn); };
      for (const [a, b] of spans(zA, zB, archP.concat(drs))) {
        if (b - a < 0.02) continue;
        const n = Math.max(1, Math.round((b - a) / 1.35)), w = (b - a) / n;
        for (let i = 0; i < n; i++) {
          const z0 = a + i * w, z1 = z0 + w;
          sq(BP, z0, z1, Y0, YK, [cSd, cSd, cS, cS]); sq(BP, z0, z1, YK, YS - 0.07, cB); sq(BP, z0, z1, YS - 0.07, YS, cS);
          if (i) sq(BM, z0 - 0.006, z0 + 0.006, Y0, YS - 0.07, cSeam, 0.003);
        }
        sq(BM, a, b, YK - 0.005, YK + 0.005, cSeam, 0.003);
      }
      for (const zc of [0, L]) {
        const Rr = RA + 0.04, top = YS - 0.07, pt = (r, a) => [X, WR + r * Math.sin(a), zc + r * Math.cos(a)], a0 = Math.asin((YK - WR) / Rr);
        // Radlauf-Kante aus Gummi
        for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI, b = ((k + 1) / 16) * Math.PI; quad(BM, pt(RA, a), pt(Rr, a), pt(Rr, b), pt(RA, b), cRub, nn); }
        for (const e of [1, -1]) {
          const ang = (a) => (e > 0 ? a : Math.PI - a), za = zc + e * AP;
          quad(BM, [X, Y0, zc + e * RA], [X, Y0, zc + e * Rr], [X, WR, zc + e * Rr], [X, WR, zc + e * RA], cRub, nn);
          quad(BP, [X, Y0, zc + e * Rr], [X, Y0, za], [X, WR, za], [X, WR, zc + e * Rr], [cSd, cSd, cS, cS], nn);
          for (let k = 0; k < 3; k++) { const pa = pt(Rr, ang((a0 * k) / 3)), pb = pt(Rr, ang((a0 * (k + 1)) / 3)); quad(BP, pa, [X, pa[1], za], [X, pb[1], za], pb, cS, nn); }
          tri(BP, pt(Rr, ang(a0)), [X, YK, za], [X, WR + AP * Math.tan(a0), za], cB, nn);
        }
        // Blech über dem Bogen
        const ac = Math.atan2(top - WR, AP), list = [a0, ac, Math.PI - ac, Math.PI - a0];
        for (let k = 1; k < 12; k++) list.push(a0 + ((Math.PI - 2 * a0) * k) / 12);
        list.sort((p, q) => p - q);
        const edge = (a) => { const q = Math.min(AP / Math.max(1e-6, Math.abs(Math.cos(a))), (top - WR) / Math.sin(a)); return [X, WR + q * Math.sin(a), zc + q * Math.cos(a)]; };
        for (let k = 0; k < list.length - 1; k++) quad(BP, pt(Rr, list[k]), edge(list[k]), edge(list[k + 1]), pt(Rr, list[k + 1]), cB, nn);
        sq(BP, zc - AP, zc + AP, top, YS, cS);
        // dunkle Schale um das Rad, zum Innenraum ein Kasten
        const xi = sx * 0.62, prof = [[zc - RA, Y0], [zc - RA, WR]];
        for (let k = 1; k < 12; k++) { const a = Math.PI - (k / 12) * Math.PI; prof.push([zc + RA * Math.cos(a), WR + RA * Math.sin(a)]); }
        prof.push([zc + RA, WR], [zc + RA, Y0]);
        grid([prof.map((p) => [X, p[1], p[0]]), prof.map((p) => [xi, p[1], p[0]])], () => [BM, cRub], { face: [(X + xi) / 2, WR, zc] });
        for (let k = 0; k < prof.length; k++) { const p = prof[k], q = prof[(k + 1) % prof.length]; tri(BM, [xi, WR, zc], [xi, p[1], p[0]], [xi, q[1], q[0]], cK, nn); }
        bx(BM, Math.min(sx * 0.3, sx * XI), YF, zc - RA - 0.08, Math.max(sx * 0.3, sx * XI), WR + RA + 0.05, zc + RA + 0.08, cFl2, sx > 0 ? 'Xy' : 'xy');
        // Spritzlappen hinter dem Rad
        const fx0 = sx * (zc ? 0.9 : 0.7), fx1 = sx * (HWD - 0.02), fz = zc - RA + 0.012;
        quad(BM, [fx0, 0.1, fz], [fx1, 0.1, fz], [fx1, 0.36, fz], [fx0, 0.36, fz], cRub, [0, 0, 1]); quad(BM, [fx0, 0.1, fz], [fx1, 0.1, fz], [fx1, 0.36, fz], [fx0, 0.36, fz], cRub, [0, 0, -1]);
        // Sitze auf dem Radkasten
        for (const dz of [-0.3, 0.4]) { if (sx > 0 && zc && zc + dz + 0.28 > zP) continue; for (const x of [0.52, 0.98]) seats.push([sx * x, zc + dz, 0.36, 1]); }
      }
      // Fensterband: Scheibe bündig außen, dahinter schwarze Säulen
      const wins = sx > 0 ? [[zA, zB]] : spans(zA, zB, drs);
      for (const [a, b] of wins) {
        if (b - a < 0.02) continue;
        if (b - a < 0.3) { sq(BP, a, b, YS, YW, cK); continue; }
        sq(BG, a, b, YS, YW, Wc, -0.004);
        sq(BP, a, b, YW - 0.045, YW, cK, -0.014); sq(BP, a, b, YS, YS + 0.04, cK, -0.014);
        const n = Math.max(1, Math.round((b - a) / 1.45)), w = (b - a) / n, xo = X - sx * 0.014, xi = X - sx * 0.07;
        for (let i = 0; i <= n; i++) {
          const zc = a + i * w, z0 = Math.max(a, zc - 0.05), z1 = Math.min(b, zc + 0.05);
          bx(BP, Math.min(xo, xi), YS, z0, Math.max(xo, xi), YW, z1, cK, 'yY');
          if (i < n && i % 2 === 0) sq(BP, zc + 0.05, zc + w - 0.05, YW - 0.42, YW - 0.395, cK, -0.014);      // Klappfenster
        }
        quad(BM, [X - sx * 0.05, YS, a], [X - sx * 0.05, YS, b], [X - sx * 0.004, YS, b], [X - sx * 0.004, YS, a], cDk, [0, 1, 0]);
        quad(BM, [X - sx * 0.05, YW, a], [X - sx * 0.05, YW, b], [X - sx * 0.004, YW, b], [X - sx * 0.004, YW, a], cDk, [0, -1, 0]);
        sq(BM, a, b, YF, YS, cIn, -0.05, ni);
      }
      sq(BP, zA, zB, YW, YC, cB);
      // Decke: Schräge über den Fenstern, Leuchtband
      const cn = nrm([-sx * (YD - YW), -(XI - 0.78), 0]);
      quad(BM, [sx * XI, YW, zR + 0.2], [sx * XI, YW, zF - 0.46], [sx * 0.78, YD, zF - 0.46], [sx * 0.78, YD, zR + 0.2], cCeil, cn);
      quad(Li, [sx * 0.5 - 0.06, YD - 0.004, zR + 0.7], [sx * 0.5 + 0.06, YD - 0.004, zR + 0.7], [sx * 0.5 + 0.06, YD - 0.004, zF - 2.3], [sx * 0.5 - 0.06, YD - 0.004, zF - 2.3], Wc, [0, -1, 0]);
      // Blinker an der Seite
      quad(sx > 0 ? LbL : LbR, [X + sx * 0.003, 0.88, L + 0.76], [X + sx * 0.003, 0.88, L + 0.9], [X + sx * 0.003, 0.95, L + 0.9], [X + sx * 0.003, 0.95, L + 0.76], Wc, nn);
    }
    // Türöffnungen: Laibung, Sturz, Schwelle
    for (const d of [d1, d2]) {
      quad(BM, [-HWD, Y0, d[0]], [-XI, Y0, d[0]], [-XI, YW, d[0]], [-HWD, YW, d[0]], cDk, [0, 0, 1]); quad(BM, [-HWD, Y0, d[1]], [-XI, Y0, d[1]], [-XI, YW, d[1]], [-HWD, YW, d[1]], cDk, [0, 0, -1]);
      quad(BM, [-HWD, YW, d[0]], [-XI, YW, d[0]], [-XI, YW, d[1]], [-HWD, YW, d[1]], cDk, [0, -1, 0]);
      quad(BM, [-HWD + 0.03, YF + 0.002, d[0]], [-XI + 0.1, YF + 0.002, d[0]], [-XI + 0.1, YF + 0.002, d[1]], [-HWD + 0.03, YF + 0.002, d[1]], K(0xd9a900), [0, 1, 0]);
      quad(BM, [-HWD + 0.048, Y0, d[0]], [-HWD + 0.048, Y0, d[1]], [-HWD + 0.048, YF, d[1]], [-HWD + 0.048, YF, d[0]], cDk, [-1, 0, 0]);
    }
    // ----- Dach: Rundung aus dem Querschnitt -----
    const yWh = YC + (YT - YC) * 0.86, yBr = YC + (YT - YC) * 0.4;
    for (let k = 0; k < TT.length - 1; k++) {
      const y0 = YC + (YT - YC) * TT[k], y1 = YC + (YT - YC) * TT[k + 1], q0 = secN(y0), q1 = secN(y1), col = y1 <= yWh + E ? cB : cWh;
      for (const sx of [1, -1]) { const x0 = sx * HWD * secX(y0), x1 = sx * HWD * secX(y1), n0 = [sx * q0[0], q0[1], 0], n1 = [sx * q1[0], q1[1], 0]; quad(BP, [x0, y0, zA], [x0, y0, zB], [x1, y1, zB], [x1, y1, zA], col, [n0, n0, n1, n1]); }
    }
    // ----- Bug -----
    const sFr = (y) => 0.03 + (y - 1.04) * 0.085, rowsF = [[0.3, 0.055], [0.335, 0.02], [0.4, 0.008], [0.56, 0.008], [0.6, 0.014], [0.62, 0.03], [YK, 0.03], [0.9, 0.03], [1.04, 0.03]];
    for (const y of [1.11, YS, 1.45, 1.8, 2.15, 2.44, 2.48]) rowsF.push([y, sFr(y)]);
    for (const tt of TT) { const y = YC + (YT - YC) * tt, s0 = sFr(yBr); rowsF.push([y, tt <= 0.4 ? sFr(y) : s0 + (FD - s0) * (1 - Math.pow(Math.max(0, 1 - Math.pow((y - yBr) / (YT - yBr), 2.6)), 1 / 2.6))]); }
    const capF = makeCap(1, zB, FD, 4, 0.04, rowsF, [0, 5, 10, 16, 22], [1.17, 1.08, 0.95, 0.8, 0.58, 0.4, 0.26, 0]);
    capF.build((c) => {
      let r;
      if (c.y1 <= 0.4 + E) r = [BM, cDk];
      else if (c.y1 <= YK + E) r = [BP, cS];
      else if (c.y1 <= 0.9 + E) r = c.x1 <= 0.58 + E ? [BP, cK] : c.x1 <= 1.17 + E ? [BW, Wc] : [BP, cB];      // Scheinwerferband
      else if (c.y1 <= 1.04 + E) r = [BP, cB];
      else if (c.y1 <= yBr + E) {                                                                             // Frontscheibe mit schwarzem Rand, oben die Zielanzeige
        if (c.a1 <= 10 + E && c.y1 <= YS + E) r = [BP, c.y0 >= 1.11 - E ? cS : cB];
        else if (c.x0 >= 1.17 - E || c.y1 <= 1.11 + E) r = [BP, cK];
        else if (c.y1 <= 2.44 + E) r = [BW, Wc];
        else if (c.y0 >= 2.48 - E && c.y1 <= YC + 0.07 + E && c.x1 <= 0.95 + E) r = [BW, Wc];
        else r = [BP, cK];
      } else r = [BP, c.y1 <= yWh + E ? cB : cWh];
      if (r[0] !== BW && c.x0 >= 1.08 - E && c.y0 >= 0.4 - E && c.y1 <= yBr + E) r = [r[0], r[1], [BM, cDk]];
      return r;
    });
    const fDisp = capF.recess(-0.95, 0.95, 2.48, YC + 0.07, 0.045, BM, cK, true);
    gridUV(BD, fDisp.pts, fDisp.N, [0, 0.625, 1, 1], false);
    for (const sx of [1, -1]) {
      // Scheinwerfer hinter Klarglas: zwei Linsen im Chromring, Tagfahrlicht, Blinker
      capF.recess(sx * 0.58, sx * 1.17, YK, 0.9, 0.07, BM, cRub);
      for (const [x, r] of [[0.93, 0.062], [0.75, 0.055]]) {
        const p = capF.on(sx * x, 0.765, -0.045);
        lathe(BT, p, [0, 0, 1], [[r * 0.72, -0.014], [r * 1.25, 0.012], [r * 1.4, 0.012]], 16, cChr);
        lathe(Lh, [p[0], p[1], p[2] - 0.006], [0, 0, 1], [[0, 0.012], [r * 0.5, 0.008], [r * 0.74, -0.006]], 14, Wc);
      }
      capF.strip(Lh, sx * 0.61, sx * 1.02, 0.866, 0.886, -0.03, Wc);
      capF.strip(sx > 0 ? LbL : LbR, sx * 1.05, sx * 1.16, 0.7, 0.85, -0.035, Wc);
      // Außenspiegel am Arm
      const mx = sx * (HWD + 0.26);
      tube(BM, [[sx * (HWD - 0.16), 2.9, zF - 0.33], [sx * (HWD + 0.06), 2.93, zF - 0.16], [sx * (HWD + 0.22), 2.84, zF - 0.02], [mx, 2.6, zF + 0.03]], 0.02, cDk, 6);
      rbox(BM, [mx, 2.27, zF - 0.035], [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.25, 0.66, 0.13, 0.07, 0.05, cDk);
      quad(BI, [mx + 0.105, 2.16, zF - 0.037], [mx - 0.105, 2.16, zF - 0.037], [mx - 0.105, 2.57, zF - 0.037], [mx + 0.105, 2.57, zF - 0.037], Wc, [0, 0, -1]);
      quad(BI, [mx + 0.105, 1.975, zF - 0.037], [mx - 0.105, 1.975, zF - 0.037], [mx - 0.105, 2.13, zF - 0.037], [mx + 0.105, 2.13, zF - 0.037], Wc, [0, 0, -1]);
    }
    // Scheibenwischer
    for (const xp of [0.72, -0.2]) {
      const xc = xp - 0.42;
      tube(BM, [capF.on(xp, 1.075, 0.012), capF.on((xp + xc) / 2, 1.14, 0.03), capF.on(xc, 1.2, 0.024)], 0.009, cRub, 4);
      tube(BM, [capF.on(xc - 0.42, 1.165, 0.014), capF.on(xc, 1.2, 0.014), capF.on(xc + 0.42, 1.235, 0.014)], 0.012, cRub, 4);
      lathe(BM, capF.on(xp, 1.075, 0), [0, 0, 1], [[0, 0.022], [0.024, 0.022], [0.024, 0.022], [0.024, 0]], 8, cRub);
    }
    // Zeichen auf der schwarzen Blende
    { const p = capF.on(0, 0.78, 0); lathe(BT, p, [0, 0, 1], [[0.062, 0.004], [0.066, 0.01], [0.082, 0.01], [0.086, 0.004]], 20, cChr); quad(BT, [p[0], p[1] - 0.05, p[2] + 0.008], [p[0] + 0.016, p[1], p[2] + 0.008], [p[0], p[1] + 0.05, p[2] + 0.008], [p[0] - 0.016, p[1], p[2] + 0.008], cChr, [0, 0, 1]); }
    // ----- Heck -----
    const sRr = (y) => 0.025 + Math.max(0, y - 1.5) * 0.042, rowsR = [[0.3, 0.05], [0.335, 0.018], [0.4, 0.006], [0.56, 0.006], [0.6, 0.012], [0.62, 0.025]];
    for (const y of [YK, 0.78, 0.86, 1.08, 1.11, YS, 1.42, 1.5, 1.56, 1.9, 2.14, 2.38, 2.44, 2.5, 2.56]) rowsR.push([y, sRr(y)]);
    for (const tt of TT) { const s0 = sRr(YC); rowsR.push([YC + (YT - YC) * tt, s0 + (RD - s0) * (1 - Math.pow(Math.max(0, 1 - Math.pow(tt, 2.8)), 1 / 2.8))]); }
    const capR = makeCap(-1, zA, RD, 5, 0.02, rowsR, [0, 7, 14, 22, 30], [1.16, 1.05, 0.92, 0.62, 0.4, 0.26, 0]);
    capR.build((c) => {
      let r;
      if (c.y1 <= 0.4 + E) r = [BM, cDk];
      else if (c.y1 <= YK + E) r = [BP, cS];
      else if (c.y1 <= 1.5 + E) {
        if (c.y0 >= 0.86 - E && c.y1 <= 1.42 + E && c.x0 >= 0.92 - E && c.x1 <= 1.16 + E) r = [BP, cK];        // Leuchtenträger
        else if (c.y0 >= 0.86 - E && c.y1 <= 1.08 + E && c.x1 <= 0.62 + E) return null;                          // Lüftungsgitter der Motorklappe
        else r = [BP, c.y0 >= 1.11 - E && c.y1 <= YS + E ? cS : cB];
      } else if (c.y1 <= 2.44 + E) r = c.x0 >= 1.05 - E ? [BP, cK] : c.y0 >= 1.56 - E && c.y1 <= 2.38 + E ? [BG, Wc] : [BP, cK];
      else r = [BP, c.y1 <= yWh + E ? cB : cWh];
      if (r[0] !== BG && c.y0 >= 1.42 - E && c.y1 <= YC + E) r = [r[0], r[1], [BM, cDk]];
      return r;
    });
    capR.recess(-0.62, 0.62, 0.86, 1.08, 0.05, BM, cRub);
    for (let k = 0; k < 5; k++) { const y = 0.885 + k * 0.042; capR.strip(BP, 0.61, -0.61, y - 0.013, y + 0.013, -0.004, cB, null, -0.03); }
    const rDisp = capR.recess(0.4, -0.4, 2.14, 2.38, 0.04, BM, cK, true);
    gridUV(BD, rDisp.pts, rDisp.N, [0, 0.625, 0.21, 1], true);
    capR.strip(Lt, 0.3, -0.3, 2.5, 2.56, 0.004, Wc);
    for (const sx of [1, -1]) {
      const rl = (B, y, r) => {
        const p = capR.on(sx * 1.04, y, 0.002), n = capR.nAt(sx * 1.04, y);
        lathe(BT, p, n, [[r, 0.012], [r + 0.012, 0.012], [r + 0.015, 0]], 16, cChr); lathe(B, p, n, [[0, 0.017], [r * 0.6, 0.014], [r, 0.004]], 16, Wc);
      };
      rl(sx > 0 ? LbL : LbR, 1.32, 0.062); rl(Lt, 1.14, 0.066); rl(Lr, 0.96, 0.058);
      capR.strip(BM, sx * 0.98, sx * 0.76, 0.45, 0.5, 0.003, K(0xa01512));      // Rückstrahler
    }
    // Auspuff
    tube(BT, [[0.8, 0.285, zR + 0.36], [0.8, 0.265, zR + 0.12], [0.81, 0.25, zR + 0.03]], 0.04, K(0x6f747b), 8);
    lathe(BM, [0.81, 0.25, zR + 0.034], nrm([0.04, -0.06, -1]), [[0.034, 0], [0, 0]], 8, cK);
    // ----- Dachaufbauten: Klimagerät, Luken, Antenne -----
    const acL = t.id === 'solo' ? 2.4 : 1.9, acZ = L * 0.35 + acL / 2, UX = [1, 0, 0], UY = [0, 1, 0], UZn = [0, 0, -1];
    rbox(BP, [0, YT - 0.035, acZ], UX, UZn, UY, 1.62, acL, 0.27, 0.22, 0.08, cWh, { cap0: false });
    for (const e of [-1, 1]) { const c = [0, YT + 0.238, acZ + e * acL * 0.22]; lathe(BM, c, UY, [[0.07, 0], [0.27, 0]], 18, cRub); lathe(BM, c, UY, [[0, 0.006], [0.07, 0.006]], 10, cDk); }
    for (const z of [zR + 1.6, zF - 2.2]) rbox(BP, [0, YT - 0.02, z], UX, UZn, UY, 0.62, 0.62, 0.065, 0.1, 0.02, K(0xd9dbd8), { cap0: false });
    rbox(BM, [0.4, YT - 0.03, zF - 1.2], UX, UZn, UY, 0.06, 0.24, 0.1, 0.025, 0.02, cDk, { cap0: false });
    // ----- Unterboden, Achsen -----
    for (const [a, b] of spans(zR + 0.2, zF - 0.25, [[-RA - 0.06, RA + 0.06], [L - RA - 0.06, L + RA + 0.06]])) quad(BM, [-HWD + 0.01, Y0 + 0.02, a], [HWD - 0.01, Y0 + 0.02, a], [HWD - 0.01, Y0 + 0.02, b], [-HWD + 0.01, Y0 + 0.02, b], cK, [0, -1, 0]);
    for (const zc of [0, L]) { quad(BM, [-0.62, Y0 + 0.02, zc - RA - 0.06], [0.62, Y0 + 0.02, zc - RA - 0.06], [0.62, Y0 + 0.02, zc + RA + 0.06], [-0.62, Y0 + 0.02, zc + RA + 0.06], cK, [0, -1, 0]); tube(BM, [[-0.95, WR, zc], [0.95, WR, zc]], 0.07, cRub, 8); }

    // ----- Innenraum: Boden, Decke, Heck -----
    quad(BM, [-XI, YF, zR + 0.26], [XI, YF, zR + 0.26], [XI, YF, zB], [-XI, YF, zB], cFl, [0, 1, 0]);
    quad(BM, [-1.15, YF, zB], [1.15, YF, zB], [1.15, YF, zF - 0.19], [-1.15, YF, zF - 0.19], cFl, [0, 1, 0]);
    quad(BM, [-0.78, YD, zR + 0.2], [0.78, YD, zR + 0.2], [0.78, YD, zF - 0.46], [-0.78, YD, zF - 0.46], cCeil, [0, -1, 0]);
    bx(BM, -1.1, 2.44, zF - 0.46, 1.1, YD, zF - 0.27, cDash, 'Y');
    bx(BM, -1.19, YF, zR + 0.12, 1.19, 1.46, zR + 0.28, cIn2, 'yz');
    bx(BM, -XI, YF, zR + 0.28, XI, YF + 0.25, zR + 1.05, cFl2, 'yzxX');
    quad(BM, [-XI, YF + 0.252, zR + 1.0], [XI, YF + 0.252, zR + 1.0], [XI, YF + 0.252, zR + 1.05], [-XI, YF + 0.252, zR + 1.05], K(0xd9a900), [0, 1, 0]);
    // ----- Sitze -----
    const seat = (x, z, y, o) => {
      o = o || {}; const w = o.w || 0.21, k = ((o.bh || 1.04) - 0.43) / 0.61, P2 = (l) => l.map((p) => [z + p[0], y + (p[1] > 0.48 ? 0.43 + (p[1] - 0.43) * k : p[1])]);
      prism(BM, P2([[0.23, 0.385], [0.245, 0.43], [0.22, 0.45], [-0.17, 0.43], [-0.255, 1.0], [-0.275, 1.04], [-0.305, 1.03], [-0.225, 0.4], [-0.2, 0.365]]), x - w, x + w, o.shell || cShell);
      prism(BM, P2([[0.215, 0.445], [0.2, 0.475], [-0.14, 0.462], [-0.15, 0.44]]), x - w + 0.02, x + w - 0.02, o.pad || cSeat);
      prism(BM, P2([[-0.172, 0.49], [-0.145, 0.5], [-0.2, 0.84], [-0.227, 0.83]]), x - w + 0.02, x + w - 0.02, o.pad || cSeat);
      prism(BM, P2([[-0.227, 0.83], [-0.2, 0.84], [-0.225, 0.985], [-0.252, 0.975]]), x - w + 0.02, x + w - 0.02, o.pad2 || cSeat2);
      if (o.leg) bx(BT, x - 0.03, y, z - 0.07, x + 0.03, y + 0.38, z + 0.03, cAl, 'yY');
    };
    for (const x of [-0.92, -0.46, 0, 0.46, 0.92]) seats.push([x, zR + 0.58, 0.25, 1]);
    for (let z = zR + 1.4; z < L - 0.8; z += 0.84) {
      if (archP.some((a) => z > a[0] - 0.51 && z < a[1] + 0.46)) continue;
      for (const sx of [1, -1]) {
        if (sx < 0 && z > d2[0] - 0.5 && z < d2[1] + 0.45) continue;
        for (const x of [0.52, 0.98]) seats.push([sx * x, z, 0, 0]);
        tube(BP, [[sx * 0.31, YF + 1.02, z - 0.285], [sx * 0.36, 2.08, z - 0.285]], 0.016, cRail, 6);
      }
    }
    for (const s of seats) {
      seat(s[0], s[1], YF + s[2], { leg: !s[3] });
      if (Math.abs(Math.abs(s[0]) - 0.52) < 0.01) { const e = Math.sign(s[0]), xa = s[0] - e * 0.19, y = YF + s[2]; tube(BP, [[xa, y + 1.0, s[1] - 0.27], [xa, y + 1.1, s[1] - 0.28], [xa + e * 0.13, y + 1.1, s[1] - 0.28], [xa + e * 0.13, y + 1.01, s[1] - 0.27]], 0.012, cRail, 5); }
      s.length = 3;
    }
    // ----- Haltestangen, Trennscheiben an den Türen, Halteknöpfe -----
    for (const sx of [1, -1]) {
      tube(BP, [[sx * 0.36, 2.08, zR + 1.1], [sx * 0.36, 2.08, zP - 0.1]], 0.016, cRail, 6);
      for (let z = zR + 1.3; z < zP - 0.2; z += 1.5) tube(BP, [[sx * 0.36, 2.08, z], [sx * 0.36, YD, z]], 0.013, cRail, 5);
    }
    for (const [d, both] of [[d1, false], [d2, true]]) for (const e of [-1, 1]) {
      if (e > 0 && !both) continue;
      const z = e < 0 ? d[0] - 0.06 : d[1] + 0.06;
      tube(BP, [[-0.62, YF, z], [-0.62, YD, z]], 0.017, cRail, 6);
      bx(BM, -XI, YF, z - 0.015, -0.62, 1.15, z + 0.015, cIn, 'y');
      quad(BW, [-XI, 1.15, z], [-0.62, 1.15, z], [-0.62, 1.9, z], [-XI, 1.9, z], Wc, [0, 0, 1]);
      bx(BP, -0.65, 1.27, z - 0.025, -0.59, 1.35, z + 0.025, cRail); bx(BM, -0.589, 1.295, z - 0.012, -0.582, 1.325, z + 0.012, cRed);
    }
    // ----- Fahrerplatz: Podest, Trennwand, Tür mit Zahltisch, Armaturenbrett, Pedale -----
    bx(BM, 0.2, YF, zP, XI, YP, zB, cFl2, 'yX'); bx(BM, 0.2, YF, zB, 1.15, YP, zF - 0.2, cFl2, 'yzZ');
    bx(BM, 0.2, YF, zP - 0.04, XI, 1.5, zP, cIn2, 'yX');
    quad(BW, [0.2, 1.5, zP - 0.02], [XI, 1.5, zP - 0.02], [XI, 2.05, zP - 0.02], [0.2, 2.05, zP - 0.02], Wc, [0, 0, -1]);
    tube(BP, [[0.22, YF, zP - 0.02], [0.22, YD, zP - 0.02]], 0.017, cRail, 6);
    bx(BM, 0.2, YF + 0.03, zP, 0.24, 1.36, zF - 1.0, cIn2, 'y');
    quad(BW, [0.22, 1.36, zP], [0.22, 1.36, zF - 1.3], [0.22, 1.95, zF - 1.3], [0.22, 1.95, zP], Wc, [-1, 0, 0]);
    bx(BM, 0.08, 1.36, zF - 1.28, 0.36, 1.46, zF - 1.0, cDash, 'y'); bx(BM, 0.12, 1.46, zF - 1.2, 0.3, 1.6, zF - 1.08, cDash2, 'y');
    quad(BD, [0.14, 1.48, zF - 1.202], [0.28, 1.48, zF - 1.202], [0.28, 1.58, zF - 1.202], [0.14, 1.58, zF - 1.202], Wc, [0, 0, -1], [[0.39, 0.1], [0.61, 0.1], [0.61, 0.5], [0.39, 0.5]]);
    prism(BM, [[zF - 0.17, YP], [zF - 0.17, 1.08], [zF - 0.3, 1.1], [zF - 0.56, 1.17], [zF - 0.6, 1.13], [zF - 0.58, YP]], 0.2, 1.15, cDash);
    prism(BM, [[zF - 0.5, 1.12], [zF - 0.5, 1.2], [zF - 0.64, 1.47], [zF - 0.665, 1.46], [zF - 0.725, 1.29], [zF - 0.7, 1.12]], 0.45, 0.99, cDash2);
    quad(BD, [0.97, 1.3, zF - 0.7255], [0.47, 1.3, zF - 0.7255], [0.47, 1.45, zF - 0.6725], [0.97, 1.45, zF - 0.6725], Wc, nrm([0, 0.34, -0.94]), [[0, 0], [1, 0], [1, 0.594], [0, 0.594]]);
    bx(BM, 0.98, YP, zF - 2.05, XI, 1.04, zF - 0.6, cDash2, 'yX');
    bx(BM, -1.17, YF, d1[1] + 0.03, 0.2, 1.04, zF - 0.17, cDash, 'yZ');
    tube(BM, [[0.72, 0.95, zF - 0.72], [0.72, 1.32, zF - 1.06]], 0.035, cDash, 6);
    for (const [x0, x1] of [[0.56, 0.66], [0.78, 0.85]]) quad(BT, [x0, YP + 0.02, zF - 0.8], [x1, YP + 0.02, zF - 0.8], [x1, YP + 0.2, zF - 0.63], [x0, YP + 0.2, zF - 0.63], cAl);
    bx(BM, 0.6, YP, zF - 1.9, 0.84, YP + 0.4, zF - 1.62, cDk, 'yY');
    seat(0.72, zF - 1.75, YP + 0.03, { w: 0.24, bh: 1.2, shell: cDk, pad: K(0x33373d), pad2: K(0x4a4f57) });

    // ----- Werkstoffe und Netze -----
    const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
    const dirtUV = (B) => { for (let i = 0, n = B.p.length / 3; i < n; i++) { B.u[i * 2] = (B.p[i * 3 + 2] + 0.6 * B.p[i * 3]) * 0.11; B.u[i * 2 + 1] = B.p[i * 3 + 1] / 3.4; } };
    const paintMat = Gf.pbr ? new THREE.MeshPhysicalMaterial({ vertexColors: true, map: dirtTex(), roughness: 0.45, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1 })
      : Gf.mat({ vertexColors: true, map: dirtTex() });
    const matteMat = Gf.mat({ vertexColors: true, roughness: 0.82 });
    const metalMat = Gf.mat({ vertexColors: true, roughness: 0.3, metalness: 0.9, envMapIntensity: 1.1 });
    const glassM = glassMat(0.36, 0x05080b, 0.55), windMat = glassMat(0.84, 0x0a0f14, 0.45);
    const mirMat = Gf.mat({ color: U.col(0xaeb8c4), roughness: 0.03, metalness: 1, envMapIntensity: 1.4, side: THREE.DoubleSide });
    const wheelMat = Gf.mat({ vertexColors: true, roughness: 0.86, envMapIntensity: 0.9 });
    if (Gf.pbr) {        // helle Flächen (Felge) glänzen wie Metall, dunkle (Reifen) bleiben matt
      wheelMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nfloat wMt = smoothstep(0.1, 0.25, vColor.g);\nmetalnessFactor = wMt * 0.55; roughnessFactor = mix(roughnessFactor, 0.5, wMt);'); };
      wheelMat.customProgramCacheKey = () => 'busWheel';
    }
    const mk = (Bq, mat, cast) => { const m = Bq.mesh(mat, cast, cast); if (m) body.add(m); return m; };
    dirtUV(BP);
    mk(BP, paintMat, true); mk(BM, matteMat, true); mk(BT, metalMat, false);
    const mGlass = mk(BG, glassM, false), mWind = mk(BW, windMat, false); mk(BI, mirMat, false);
    mGlass.renderOrder = 4; mWind.renderOrder = 4;
    const lampM = () => new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide });
    const lamps = { head: lampM(), tail: lampM(), bl: lampM(), br: lampM(), rev: lampM(), inner: lampM() };
    mk(Lh, lamps.head); mk(Lt, lamps.tail); mk(LbL, lamps.bl); mk(LbR, lamps.br); mk(Lr, lamps.rev); mk(Li, lamps.inner);
    // ----- Zielanzeige (vorn, rechts, hinten) und Instrumente -----
    const [dc, dg] = U.canvas(512, 256), dTex = U.tex(dc); dTex.userData = { g: dg }; drawDash(dg);
    const dMat = new THREE.MeshBasicMaterial({ map: dTex, color: new THREE.Color(1.7, 1.7, 1.7) });
    { const z1 = Math.min(L - 0.3, d1[0] - 0.25), z0 = Math.max(z1 - 1.6, d2[1] + 0.15), x = -HWD + 0.009;
      quad(BD, [x, YW - 0.32, z0], [x, YW - 0.32, z1], [x, YW - 0.07, z1], [x, YW - 0.07, z0], Wc, [-1, 0, 0], [[0, 0.625], [1, 0.625], [1, 1], [0, 1]]); }
    mk(BD, dMat);
    // ----- Aufkleber: Schriftzug, Kennzeichen, Wagennummer, Zeichen an der Tür -----
    const [lc, lg] = U.canvas(1024, 256), lum = (h) => { const k = new THREE.Color(h); return 0.3 * k.r + 0.59 * k.g + 0.11 * k.b; }, ink = lum(liv.c) > 0.55 ? '#15181c' : '#ffffff';
    lg.fillStyle = ink; lg.font = 'italic 900 78px Arial, sans-serif'; lg.textBaseline = 'middle'; lg.textAlign = 'left';
    lg.fillText('Stadtbus Auenbrück', 110, 68, 890);
    lg.strokeStyle = ink; lg.lineWidth = 7; lg.beginPath(); lg.arc(56, 64, 38, 0, 6.283); lg.stroke();
    lg.beginPath(); lg.moveTo(56, 22); lg.lineTo(68, 64); lg.lineTo(56, 106); lg.lineTo(44, 64); lg.closePath(); lg.fill();
    lg.fillStyle = '#f4f4f0'; lg.fillRect(4, 140, 408, 88); lg.strokeStyle = '#111'; lg.lineWidth = 5; lg.strokeRect(6.5, 142.5, 403, 83);
    lg.fillStyle = '#1b3f9c'; lg.fillRect(9, 145, 34, 78);
    lg.fillStyle = '#111'; lg.font = '900 62px Arial, sans-serif'; lg.fillText('AB·SL 104', 54, 187, 346);
    lg.fillStyle = ink; lg.font = '900 70px Arial, sans-serif'; lg.fillText('104', 436, 188, 150);
    for (const [x0, pram] of [[604, 0], [708, 1]]) {
      lg.fillStyle = '#1d4fb0'; lg.fillRect(x0, 138, 92, 92); lg.strokeStyle = '#fff'; lg.fillStyle = '#fff'; lg.lineWidth = 7; lg.lineCap = 'round';
      if (pram) { lg.beginPath(); lg.arc(x0 + 44, 178, 24, 0, Math.PI); lg.fill(); lg.beginPath(); lg.moveTo(x0 + 68, 178); lg.lineTo(x0 + 78, 152); lg.stroke(); for (const wx of [30, 58]) { lg.beginPath(); lg.arc(x0 + wx, 212, 7, 0, 6.283); lg.fill(); } }
      else { lg.beginPath(); lg.arc(x0 + 38, 156, 8, 0, 6.283); lg.fill(); lg.beginPath(); lg.moveTo(x0 + 38, 168); lg.lineTo(x0 + 40, 190); lg.lineTo(x0 + 60, 190); lg.lineTo(x0 + 70, 212); lg.stroke(); lg.beginPath(); lg.arc(x0 + 42, 198, 20, 0.6, 5.2); lg.stroke(); }
    }
    const R = (x0, y0, x1, y1) => [x0 / 1024, 1 - y1 / 256, x1 / 1024, 1 - y0 / 256], uvq = (r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
    { const y0 = YW + 0.03, y1 = YC - 0.01, za = L * 0.5 - 0.96, zb = za + 1.92, x = HWD + 0.004, q = uvq(R(0, 0, 1024, 128));
      quad(BC, [-x, y0, za], [-x, y0, zb], [-x, y1, zb], [-x, y1, za], Wc, [-1, 0, 0], q); quad(BC, [x, y0, zb], [x, y0, za], [x, y1, za], [x, y1, zb], Wc, [1, 0, 0], q);
      for (const [k, r] of [[0, R(604, 138, 696, 230)], [1, R(708, 138, 800, 230)]]) { const z0 = d2[1] + 0.12 + k * 0.22; quad(BC, [-x, 0.8, z0], [-x, 0.8, z0 + 0.18], [-x, 0.98, z0 + 0.18], [-x, 0.98, z0], Wc, [-1, 0, 0], uvq(r)); } }
    capF.strip(BC, -0.26, 0.26, 0.425, 0.545, 0.004, Wc, R(4, 140, 412, 228));
    capR.strip(BC, 0.26, -0.26, 0.665, 0.785, 0.004, Wc, R(4, 140, 412, 228));
    capR.strip(BC, 0.8, 0.56, 1.25, 1.37, 0.004, Wc, R(432, 148, 588, 226));
    mk(BC, Gf.mat({ map: U.tex(lc), transparent: true, depthWrite: false, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    // ----- Türen: je zwei verglaste Flügel, die nach innen schwenken -----
    const doors = [];
    for (const d of [d1, d2]) {
      const wv = (d[1] - d[0]) / 2, leafs = [];
      for (const s of [1, -1]) {
        const pivot = new THREE.Group(); pivot.position.set(-HWD + 0.03, 0, s > 0 ? d[0] : d[1]);
        const Pb = new Nb(), Gb = new Nb(), z0 = s > 0 ? 0.012 : -wv + 0.004, z1 = s > 0 ? wv - 0.004 : -0.012, yb = Y0 + 0.012, yt = YW - 0.008, zf = s > 0 ? z1 : z0, e = s > 0 ? -1 : 1;
        bx(Pb, -0.03, yb, z0, 0.015, yb + 0.2, z1, cK); bx(Pb, -0.03, yt - 0.07, z0, 0.015, yt, z1, cK);
        bx(Pb, -0.03, yb + 0.2, z0, 0.015, yt - 0.07, z0 + 0.045, cK, 'yY'); bx(Pb, -0.03, yb + 0.2, z1 - 0.045, 0.015, yt - 0.07, z1, cK, 'yY');
        bx(Pb, -0.034, yb, Math.min(zf, zf + e * 0.016), 0.02, yt, Math.max(zf, zf + e * 0.016), cRub);                 // Gummi an der Schließkante
        const zh = zf + e * 0.03; tube(Pb, [[0.015, 0.92, zh], [0.055, 0.96, zh], [0.055, 1.56, zh], [0.015, 1.6, zh]], 0.014, cRail, 5);
        quad(Gb, [-0.02, yb + 0.2, z0 + 0.045], [-0.02, yb + 0.2, z1 - 0.045], [-0.02, yt - 0.07, z1 - 0.045], [-0.02, yt - 0.07, z0 + 0.045], Wc, [-1, 0, 0]);
        dirtUV(Pb);
        const gm = Gb.mesh(glassM, false, false); gm.renderOrder = 4;
        pivot.add(Pb.mesh(paintMat, true), gm); body.add(pivot); leafs.push([pivot, s]);
      }
      doors.push(leafs);
    }
    // ----- Räder -----
    const gF = wheelGeo(true), gR = wheelGeo(false), wheels = [], pivots = [];
    for (const [x, z, g, front] of [[HWD - 0.2, L, gF, 1], [-HWD + 0.2, L, gF, 1], [HWD - 0.3, 0, gR, 0], [-HWD + 0.3, 0, gR, 0]]) {
      const pv2 = new THREE.Group(); pv2.position.set(x, WR, z);
      const m = new THREE.Mesh(g, wheelMat); m.castShadow = true; if (x < 0) m.rotation.y = Math.PI; pv2.add(m); group.add(pv2); wheels.push(m); if (front) pivots.push(pv2);
    }
    // ----- Lenkrad, Fahrer, Fahrgäste -----
    const stw = new THREE.Group(); stw.position.set(0.72, 1.34, zF - 1.08); stw.rotation.x = -2.18;
    const stwM = new THREE.Mesh(U.merge([U.tint(new THREE.TorusGeometry(0.235, 0.02, 8, 28), 0x17191c), U.tint(U.box(0.44, 0.04, 0.026, 0, 0, -0.012), 0x1d2024), U.tint(U.box(0.04, 0.22, 0.026, 0, 0.115, -0.012), 0x1d2024),
      U.tint(U.xf(new THREE.CylinderGeometry(0.07, 0.085, 0.05, 14), 0, 0, -0.012, Math.PI / 2, 0, 0), 0x25282d)], true), matteMat);
    stw.add(stwM); body.add(stw);
    const pg = SB.People.geo(), yDrv = YP + 0.03 - 0.42;
    const driver = new THREE.Group(); driver.position.set(0.72, yDrv, zF - 1.73);
    driver.add(new THREE.Mesh(pg.cloth, Gf.mat({ color: U.col(0x1f3a6a), roughness: 0.9 })), new THREE.Mesh(pg.rest, matteMat)); body.add(driver);
    const paxC = new THREE.InstancedMesh(pg.cloth, Gf.mat({ vertexColors: true, roughness: 0.9 }), seats.length), paxR = new THREE.InstancedMesh(pg.rest, matteMat, seats.length);
    const dm = new THREE.Object3D(), tc = new THREE.Color();
    seats.forEach((s, i) => {
      dm.position.set(s[0], YF - 0.42 + s[2], s[1] + 0.02); dm.updateMatrix(); paxC.setMatrixAt(i, dm.matrix); paxR.setMatrixAt(i, dm.matrix);
      paxC.setColorAt(i, tc.copy(U.col(PAXC[(U.hash2(i, 7) * PAXC.length) | 0])));
    });
    paxC.count = 0; paxR.count = 0; paxC.frustumCulled = false; paxR.frustumCulled = false; body.add(paxC, paxR);
    const order = seats.map((s, i) => i).sort((a, b) => U.hash2(a, 3) - U.hash2(b, 3));   // Sitze füllen sich bunt gemischt
    const inLight = new THREE.PointLight(0xfff0dc, 0, 9, 2); inLight.position.set(0, 2.45, L * 0.45); body.add(inLight);
    const spot = new THREE.SpotLight(0xfff0d8, 0, 75, 0.6, 0.6, 1.1); spot.position.set(0, 1.0, zF); spot.target.position.set(0, -1.2, zF + 30); body.add(spot, spot.target);

    const b = {
      t, type: t.id, liv: livIdx, group, body, seats, lamps, doors,
      x: 0, z: 0, yaw: 0, v: 0, steer: 0, thr: 0, brk: 0, gear: 'D', revT: 0, fresh: false, wasBrake: false,
      door: 0, doorT: 0, blink: 0, lights: false, aLong: 0, aLat: 0, yawRate: 0, spin: 0, roll: 0, pitch: 0, bump: 0, braking: false,
      doorZ: [(d1[0] + d1[1]) / 2, (d2[0] + d2[1]) / 2], eye: new THREE.Vector3(0.72, 1.98, zF - 1.6), zF, zR, hidePax: null,
    };
    b.setDisplay = (no, dest) => drawDisplay(dTex, no, dest);
    b.setPax = function (n) {
      n = Math.min(n, seats.length);
      // die ersten n Plätze in gemischter Reihenfolge besetzen
      const dm2 = new THREE.Object3D();
      for (let k = 0; k < n; k++) { const s = seats[order[k]]; dm2.position.set(s[0], YF - 0.42 + s[2], s[1] + 0.02); dm2.updateMatrix(); paxC.setMatrixAt(k, dm2.matrix); paxR.setMatrixAt(k, dm2.matrix); paxC.setColorAt(k, tc.copy(U.col(PAXC[(U.hash2(order[k], 7) * PAXC.length) | 0]))); }
      paxC.count = n; paxR.count = n; paxC.instanceMatrix.needsUpdate = true; paxR.instanceMatrix.needsUpdate = true; if (paxC.instanceColor) paxC.instanceColor.needsUpdate = true;
    };
    b.cockpit = function (on) { driver.visible = !on; };
    b.place = function (x, z, yaw) { b.x = x; b.z = z; b.yaw = yaw; b.v = 0; b.steer = 0; b.thr = 0; b.brk = 0; b.gear = 'D'; b.aLong = 0; b.aLat = 0; b.roll = 0; b.pitch = 0; b.vis(0, 0); };
    b.vis = function (dt, T) {
      group.position.set(b.x, 0, b.z); group.rotation.y = b.yaw;
      b.roll = U.damp(b.roll, U.clamp(b.aLat * 0.011, -0.05, 0.05), 5, dt); b.pitch = U.damp(b.pitch, U.clamp(-b.aLong * 0.006, -0.03, 0.03), 5, dt); b.bump = U.damp(b.bump, 0, 7, dt);
      body.rotation.z = b.roll; body.rotation.x = b.pitch; body.position.y = b.bump;
      b.spin += (b.v / WR) * dt;
      for (const m of wheels) m.rotation.x = b.spin;
      for (const p of pivots) p.rotation.y = b.steer;
      stwM.rotation.z = b.steer * 5.5;
      const dd = b.doorT - b.door; b.door += U.clamp(dd, -dt / 1.3, dt / 1.3);
      for (const leafs of doors) for (const [pv2, s] of leafs) pv2.rotation.y = s * b.door * 1.47;
      const on = (T * 1.4) % 1 < 0.5, li = b.lights;
      lamps.bl.color.setRGB(...(b.blink === 1 || b.blink === 2 ? (on ? [3.6, 1.7, 0.1] : [0.3, 0.15, 0.03]) : [0.42, 0.22, 0.05]));
      lamps.br.color.setRGB(...(b.blink === -1 || b.blink === 2 ? (on ? [3.6, 1.7, 0.1] : [0.3, 0.15, 0.03]) : [0.42, 0.22, 0.05]));
      lamps.head.color.setRGB(...(li ? [3.2, 3.0, 2.6] : [0.55, 0.55, 0.5]));
      lamps.tail.color.setRGB(...(b.braking ? [4.2, 0.3, 0.2] : li ? [1.0, 0.06, 0.04] : [0.3, 0.02, 0.02]));
      lamps.rev.color.setRGB(...(b.gear === 'R' ? [2.6, 2.6, 2.6] : [0.45, 0.45, 0.45]));
      lamps.inner.color.setRGB(...(li ? [1.7, 1.65, 1.5] : [0.55, 0.55, 0.55]));
      inLight.intensity = li ? 1.6 : 0; spot.intensity = li ? 2.2 : 0;
      b.blinkOn = on && b.blink !== 0;
    };
    b.dispose = function () { U.disposeTree(group); };
    drawDisplay(dTex, '1', 'Hauptbahnhof');
    return b;
  }

  // Fahrphysik. inp: steer (−1 rechts … +1 links), gas, brake (0…1)
  function step(b, inp, dt) {
    const t = b.t, av = Math.abs(b.v), v0 = b.v;
    const tgt = inp.steer * t.steer / (1 + Math.pow(av / 11, 2));
    const rate = Math.abs(inp.steer) > 0.03 ? 0.85 / (1 + av / 14) : av * 0.26;
    b.steer += U.clamp(tgt - b.steer, -rate * dt, rate * dt);
    // Rückwärtsgang: im Stand die Bremse loslassen und neu drücken
    const brakeKey = inp.brake > 0.5, gasKey = inp.gas > 0.5;
    if (brakeKey && !b.wasBrake) b.fresh = av < 0.15;
    if (!brakeKey) b.fresh = false;
    b.wasBrake = brakeKey;
    let gas, brk;
    if (b.gear === 'D') {
      gas = inp.gas; brk = inp.brake;
      if (b.fresh && av < 0.15 && !gasKey && b.door < 0.02) { b.revT += dt; if (b.revT > 0.4) { b.gear = 'R'; b.revT = 0; } } else b.revT = 0;
    } else {
      gas = inp.brake; brk = inp.gas;
      if (gasKey && av < 0.15 && !brakeKey) { b.revT += dt; if (b.revT > 0.25) { b.gear = 'D'; b.revT = 0; } } else b.revT = 0;
    }
    if (b.door > 0.02) { gas = 0; brk = Math.max(brk, 0.5); }       // Haltestellenbremse: mit offener Tür fährt der Bus nicht
    b.thr = gas > b.thr ? Math.min(gas, b.thr + 1.7 * dt) : Math.max(gas, b.thr - 5 * dt);
    b.brk = brk > b.brk ? Math.min(brk, b.brk + 1.0 * dt) : Math.max(brk, b.brk - 5 * dt);
    const dir = b.gear === 'R' ? -1 : 1, vTop = dir > 0 ? 19.5 : 3.4;
    const a = dir * b.thr * t.acc * Math.max(0, 1 - Math.pow(av / vTop, 2));
    const dec = 0.06 + 0.014 * av + (b.thr < 0.05 ? 0.2 : 0) + b.brk * 4.7 + (inp.drag || 0);
    let v = b.v + a * dt;
    if (v > 0) v = Math.max(0, v - dec * dt); else if (v < 0) v = Math.min(0, v + dec * dt);
    if (Math.abs(v) < 0.03 && b.thr < 0.02) v = 0;
    b.v = v; b.braking = b.brk > 0.04;
    b.yawRate = (v * Math.tan(b.steer)) / t.L;
    b.yaw = U.wrapPi(b.yaw + b.yawRate * dt);
    b.x += Math.sin(b.yaw) * v * dt; b.z += Math.cos(b.yaw) * v * dt;
    if (dt > 0) b.aLong = U.damp(b.aLong, (v - v0) / dt, 10, dt);
    b.aLat = v * b.yawRate;
  }

  // Maße für Zusammenstöße
  function obb(b) {
    const c = (b.t.L + b.t.fo - b.t.ro) / 2, s = Math.sin(b.yaw), co = Math.cos(b.yaw);
    return { x: b.x + s * c, z: b.z + co * c, s, c: co, hl: (b.t.L + b.t.fo + b.t.ro) / 2, hw: HWD };
  }
  // Punkt im Busmaß (lx nach links, lz nach vorn) → Welt
  function toWorld(b, lx, lz, o) {
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    o.x = b.x + lx * c + lz * s; o.z = b.z - lx * s + lz * c;
    return o;
  }
  // überlappen zwei gedrehte Rechtecke {x, z, s, c, hl, hw}?
  function overlap(A, B) {
    const dx = B.x - A.x, dz = B.z - A.z, ax = [[A.s, A.c], [A.c, -A.s], [B.s, B.c], [B.c, -B.s]];
    for (const [x, z] of ax) {
      const ra = A.hl * Math.abs(A.s * x + A.c * z) + A.hw * Math.abs(A.c * x - A.s * z), rb = B.hl * Math.abs(B.s * x + B.c * z) + B.hw * Math.abs(B.c * x - B.s * z);
      if (Math.abs(dx * x + dz * z) > ra + rb) return false;
    }
    return true;
  }

  SB.Bus = { TYPES, LIV, HWD, create, step, obb, toWorld, overlap };
})();
