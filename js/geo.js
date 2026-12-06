/* STADTLINIE – Geometrie-Helfer: sammelt Flächen und baut daraus je Material ein einziges Netz */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U;
  const _kc = {};
  // Farbe (0xRRGGBB) als [r, g, b] in linearen Werten
  const K = (hex) => _kc[hex] || (_kc[hex] = (() => { const c = U.col(hex); return [c.r, c.g, c.b]; })());
  const sc = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
  const UP = [0, 1, 0];

  function Bld() { this.p = []; this.n = []; this.u = []; this.c = []; }
  Bld.prototype.tri = function (a, b, c, ua, ub, uc, col, nn) {
    if (!nn) {
      const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1;
      nn = [nx / l, ny / l, nz / l];
    }
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.u.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    for (let i = 0; i < 3; i++) { this.n.push(nn[0], nn[1], nn[2]); this.c.push(col[0], col[1], col[2]); }
  };
  // Viereck a-b-c-d (gegen den Uhrzeigersinn von vorn gesehen); up = Fläche zeigt sicher nach oben
  Bld.prototype.quad = function (a, b, c, d, u0, v0, u1, v1, col, up, nn) {
    const A = [u0, v0], B = [u1, v0], C = [u1, v1], D = [u0, v1];
    if (up && (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < 0) { this.tri(a, c, b, A, C, B, col, nn); this.tri(a, d, c, A, D, C, col, nn); }
    else { this.tri(a, b, c, A, B, C, col, nn); this.tri(a, c, d, A, C, D, col, nn); }
  };
  // einzelner Eckpunkt mit eigener Flächenrichtung (für Laub: weiche, runde Schattierung)
  Bld.prototype.vert = function (p, n, u, c) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u[0], u[1]); this.c.push(c[0], c[1], c[2]); };
  // fertige Three.js-Geometrie übernehmen
  Bld.prototype.geo = function (g, col) {
    const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position.array, N = q.attributes.normal.array, V = q.attributes.uv ? q.attributes.uv.array : null, n = q.attributes.position.count;
    for (let i = 0; i < n; i++) {
      this.p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); this.n.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      this.u.push(V ? V[i * 2] : 0, V ? V[i * 2 + 1] : 0); this.c.push(col[0], col[1], col[2]);
    }
  };
  Bld.prototype.build = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  };
  Bld.prototype.mesh = function (mat, cast, recv) {
    if (!this.p.length) return null;
    const m = new THREE.Mesh(this.build(), mat); m.castShadow = !!cast; m.receiveShadow = recv !== false;
    return m;
  };

  // einfarbiger Quader
  function box(B, x0, y0, z0, x1, y1, z1, col) {
    B.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, 1, col);
    B.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, 1, 1, col);
    B.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 0, 0, 1, 1, col);
    B.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 0, 0, 1, 1, col);
    B.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 0, 1, 1, col);
    if (y0 > 0.2) B.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, 0, 1, 1, col);
  }
  // eine Wand mit Kacheln (cw × ch Meter je Bildwiederholung); side: 0 Nord (z0), 1 Ost (x1), 2 Süd (z1), 3 West (x0)
  function wall(B, x0, z0, x1, z1, side, y0, y1, cw, ch, col, uo) {
    const h = (y1 - y0) / ch; uo = uo || 0;
    if (side === 2) B.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], uo, 0, uo + (x1 - x0) / cw, h, col);
    else if (side === 0) B.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], uo, 0, uo + (x1 - x0) / cw, h, col);
    else if (side === 1) B.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], uo, 0, uo + (z1 - z0) / cw, h, col);
    else B.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], uo, 0, uo + (z1 - z0) / cw, h, col);
  }
  function walls(B, x0, z0, x1, z1, y0, y1, cw, ch, col, uo) { for (let s = 0; s < 4; s++) wall(B, x0, z0, x1, z1, s, y0, y1, cw, ch, col, uo); }
  function roofFlat(B, x0, z0, x1, z1, y, col) { B.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], 0, 0, 1, 1, col); }
  // Satteldach: ax = 0 First entlang x, ax = 1 First entlang z; BT = Ziegel, BW = Giebelwand
  function gable(BT, BW, x0, z0, x1, z1, y, h, ax, colT, colW) {
    const o = 0.35, W = [0.01, 0.99];
    if (ax === 0) {
      const zm = (z0 + z1) / 2, u = (x1 - x0) / 3;
      BT.quad([x0 - o, y, z1 + o], [x1 + o, y, z1 + o], [x1 + o, y + h, zm], [x0 - o, y + h, zm], 0, 0, u, 1.6, colT);
      BT.quad([x1 + o, y, z0 - o], [x0 - o, y, z0 - o], [x0 - o, y + h, zm], [x1 + o, y + h, zm], 0, 0, u, 1.6, colT);
      BW.tri([x1, y, z1], [x1, y, z0], [x1, y + h, zm], W, W, W, colW); BW.tri([x0, y, z0], [x0, y, z1], [x0, y + h, zm], W, W, W, colW);
    } else {
      const xm = (x0 + x1) / 2, u = (z1 - z0) / 3;
      BT.quad([x1 + o, y, z1 + o], [x1 + o, y, z0 - o], [xm, y + h, z0 - o], [xm, y + h, z1 + o], 0, 0, u, 1.6, colT);
      BT.quad([x0 - o, y, z0 - o], [x0 - o, y, z1 + o], [xm, y + h, z1 + o], [xm, y + h, z0 - o], 0, 0, u, 1.6, colT);
      BW.tri([x0, y, z1], [x1, y, z1], [xm, y + h, z1], W, W, W, colW); BW.tri([x1, y, z0], [x0, y, z0], [xm, y + h, z0], W, W, W, colW);
    }
  }
  // Rechteck mit runden Ecken als Punktliste [x, z]
  function rrect(x0, z0, x1, z1, r, seg) {
    const out = [], cs = [[x1 - r, z0 + r, -Math.PI / 2], [x1 - r, z1 - r, 0], [x0 + r, z1 - r, Math.PI / 2], [x0 + r, z0 + r, Math.PI]];
    for (const [cx, cz, a0] of cs) for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * Math.PI / 2; out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
    return out;
  }
  // ebene Fläche (mit Löchern) in Höhe y
  function flat(B, pts, holes, y, col, uvf) {
    const V = (p) => new THREE.Vector2(p[0], p[1]);
    let all = pts.slice(); for (const h of holes || []) all = all.concat(h);
    const faces = THREE.ShapeUtils.triangulateShape(pts.map(V), (holes || []).map((h) => h.map(V)));
    for (const f of faces) {
      let a = all[f[0]], b = all[f[1]], c = all[f[2]];
      if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) { const t = b; b = c; c = t; }
      B.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], uvf(a), uvf(b), uvf(c), col, UP);
    }
  }
  // senkrechtes Band entlang einer geschlossenen Punktliste (z. B. Bordstein)
  function strip(B, pts, y0, y1, col, inward, us) {
    let acc = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-4) continue;
      const u0 = acc * us, u1 = (acc + l) * us; acc += l;
      if (inward) B.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], u0, 0, u1, 1, col);
      else B.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], u1, 0, u0, 1, col);
    }
  }
  SB.Geo = { Bld, K, sc, UP, box, wall, walls, roofFlat, gable, rrect, flat, strip };
})();
