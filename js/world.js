/* STADTLINIE – Welt: Straßen, Gehwege, Häuser, Bäume, Haltestellen, Himmel und Licht */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U, Gf = SB.Gfx, Tx = SB.Tex, C = SB.City, G = SB.Geo;
  const { Bld, K, sc, box, wall, walls, roofFlat, gable, rrect, flat, strip } = G;
  const HW = C.HW, SW = C.SW, KERB = C.KERB, FIL = C.FIL, LANE = C.LANE, DIRS = C.DIRS;
  const WHITE = [1, 1, 1], MY = 0.02;

  // ---------- Farben / Stimmung ----------
  function mixHex(a, b, t) { return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex(); }
  function palette(env) {
    const t = env.time, wet = env.weather === 'rain', grey = wet || env.weather === 'cloudy';
    let p;
    if (t === 'night') p = { top: 0x04060d, hor: 0x1d1a2c, bot: 0x07080c, sun: 0xdfe9ff, sunI: 1.3, hemiS: 0x4a5a86, hemiG: 0x1b1b22, hemiI: 0.7, fogN: 150, fogF: 2200, el: 62, az: 0.7, disc: 0xcfd8ff, discAmt: 0.55, discEl: 26, cloud: 0x2a3348, em: 1,
      cover: 0.36, cloudI: 1, cloudS: 0x080a10, discI: 9, stars: 1, look: { exp: 1.2, bloom: 0.55, thr: 1.5, sat: 1.08, con: 1.06, tint: [0.97, 1, 1.05] } };
    else if (t === 'dusk') p = { top: 0x27407d, hor: 0xff9d5c, bot: 0x40302a, sun: 0xffa262, sunI: 2.4, hemiS: 0x9388c8, hemiG: 0x4a3624, hemiI: 0.66, fogN: 250, fogF: 3200, el: 11, az: 2.2, disc: 0xffb070, discAmt: 1, cloud: 0xffb48a, em: 0.55,
      cover: 0.5, cloudI: 1.5, cloudS: 0x4a3f5e, discI: 34, stars: 0, look: { exp: 1, bloom: 0.45, thr: 2.4, sat: 1.12, con: 1.06, tint: [1.04, 1, 0.95] } };
    else p = { top: 0x2468d8, hor: 0xbcdaf4, bot: 0x8b9ca8, sun: 0xfff0dc, sunI: 3.1, hemiS: 0xbdd6ff, hemiG: 0x5c5a48, hemiI: 0.72, fogN: 160, fogF: 3000, el: 52, az: 0.9, disc: 0xfff4e0, discAmt: 1, cloud: 0xffffff, em: 0,
      cover: 0.45, cloudI: 1.7, cloudS: 0x8aa0bc, discI: 50, stars: 0, look: { exp: 0.8, bloom: 0.4, thr: 2.8, sat: 1.02, con: 1.1, tint: [1.02, 1, 0.975] } };
    if (grey) {
      const g = wet ? 0.86 : 0.62, night = t === 'night';
      p.top = mixHex(p.top, night ? 0x0a0c10 : 0x68717b, g); p.hor = mixHex(p.hor, night ? 0x12151b : 0xa7afb8, g);
      if (!night) { p.sunI *= wet ? 0.22 : 0.5; p.hemiI *= 1.25; p.em = Math.max(p.em, wet ? 0.3 : 0); } else p.sunI *= 0.85;
      p.fogF *= wet ? 0.36 : 0.7; p.fogN *= 0.5; p.discAmt *= wet ? 0 : 0.3;
      p.cloud = mixHex(p.cloud, night ? 0x10131a : 0x7b838d, 0.8);
      p.cover = wet ? 1.3 : 0.8; p.cloudI = night ? 0.7 : wet ? 0.6 : 1; p.cloudS = mixHex(p.cloudS, night ? 0x05060a : 0x353b44, 0.85); p.stars *= 0.2;
      p.look.sat *= wet ? 0.9 : 0.95; p.look.thr *= wet ? 0.7 : 0.85;
    }
    p.wet = wet;
    return p;
  }

  // ---------- Bezugsrahmen entlang einer Straße: a = in Fahrtrichtung, s = nach rechts ----------
  function frame(ox, oz, dir) {
    const d = DIRS[dir], r = [-d[1], d[0]];
    const pt = (a, s) => [ox + d[0] * a + r[0] * s, oz + d[1] * a + r[1] * s];
    return {
      d, r, pt,
      box(B, a0, a1, s0, s1, y0, y1, col) { const p = pt(a0, s0), q = pt(a1, s1); box(B, Math.min(p[0], q[0]), y0, Math.min(p[1], q[1]), Math.max(p[0], q[0]), y1, Math.max(p[1], q[1]), col); },
      // liegende Fläche; Bild: u quer nach rechts, v in Fahrtrichtung
      dec(B, a0, a1, s0, s1, y, col, uv) {
        const A = pt(a0, s0), Bq = pt(a0, s1), Cq = pt(a1, s1), D = pt(a1, s0), q = uv || [0, 0, 1, 1];
        B.quad([A[0], y, A[1]], [Bq[0], y, Bq[1]], [Cq[0], y, Cq[1]], [D[0], y, D[1]], q[0], q[1], q[2], q[3], col, true);
      },
      // stehendes Schild: zeigt dem ankommenden Verkehr entgegen; side = true: zeigt zur Fahrbahn
      sign(B, a, s, hw, y0, y1, uv, side) {
        const A = side ? pt(a + hw, s) : pt(a, s - hw), Bq = side ? pt(a - hw, s) : pt(a, s + hw);
        B.quad([A[0], y0, A[1]], [Bq[0], y0, Bq[1]], [Bq[0], y1, Bq[1]], [A[0], y1, A[1]], uv[0], uv[1], uv[2], uv[3], WHITE);
      },
    };
  }

  function create(city, env, renderer, q) {
    const pal = palette(env), night = env.time === 'night', rnd = U.rng(77);
    const root = new THREE.Group();
    const w = { group: root, pal, env, noRefl: [], signals: [], parked: [], lampOn: pal.em > 0.05 };
    const B = {};
    for (const k of ['road', 'mark', 'pave', 'ground', 'gtop', 'plaster', 'base', 'shop', 'glass', 'kerb', 'decal', 'gut', 'leaf', 'poster', 'street', 'hall', 'tiles', 'misc', 'tree', 'glowL', 'pool', 'deco', 'sign', 'plate', 'label', 'thin', 'water']) B[k] = new Bld();
    const cPave = K(0xd2cfc8), cKerb = K(0xc9c6c0), cGrass = K(0x456331), cGrassD = K(0x3a5229), cGrassL = K(0x4d6e38), cConc = K(0x7d7f81), cPlaza = K(0xa59e92), cSand = K(0xcdb68a);
    const cW = [0.82, 0.82, 0.8], cPole = K(0x4a4f55), cDark = K(0x22262b), cStone = K(0xd9d2c0), cWood = K(0x7a5a3a);
    const PAST = [0xf2e3c6, 0xe8d2b0, 0xd9c5a8, 0xe9b89a, 0xc9d6c0, 0xbfd0df, 0xf0d9a0, 0xe2c2b6, 0xd8d8d2, 0xf4efe6, 0xd6a58a, 0xb9c7a8].map(K);
    const ROOFC = [0xb5583c, 0x96483a, 0x7a5348, 0x5d6168].map(K), GLASST = [0xffffff, 0xcfe0f0, 0xd8ecdf, 0xf2e2c8, 0xbcd0e6].map(K);
    const stopNames = []; for (const s of city.stops) if (stopNames.indexOf(s.name) < 0) stopNames.push(s.name);
    const plates = Tx.plates(stopNames), lab = Tx.labels(['HAUPTBAHNHOF', 'MUSEUM', 'KLINIK', 'STADION', 'SCHULE', 'EINKAUFSZENTRUM', 'RATHAUS', 'BETRIEBSHOF']);
    const uvP = (p) => [p[0] / 3, -p[1] / 3], uv0 = () => [0, 0];
    const pick = (arr, r) => arr[(r() * arr.length) | 0];

    // ---------- Helfer ----------
    const lot = (L, kind, col, B2) => (B2 || B.ground).quad([L.x0, KERB, L.z1], [L.x1, KERB, L.z1], [L.x1, KERB, L.z0], [L.x0, KERB, L.z0], kind, 0, kind, 0, col);
    const top = (x0, z0, x1, z1, kind, col, y) => B.gtop.quad([x0, y || KERB + 0.03, z1], [x1, y || KERB + 0.03, z1], [x1, y || KERB + 0.03, z0], [x0, y || KERB + 0.03, z0], kind, 0, kind, 0, col);
    const UPN = [0, 1, 0];
    // Bezugsrahmen einer Hauswand: t = entlang der Wand (so wie das Fassadenbild läuft), d = nach außen
    function fside(x0, z0, x1, z1, s) {
      const o = s === 2 ? [x0, z1] : s === 0 ? [x1, z0] : s === 1 ? [x1, z1] : [x0, z0];
      const a = s === 2 ? [1, 0] : s === 0 ? [-1, 0] : s === 1 ? [0, -1] : [0, 1], n = s === 2 ? [0, 1] : s === 0 ? [0, -1] : s === 1 ? [1, 0] : [-1, 0];
      return { len: s % 2 === 0 ? x1 - x0 : z1 - z0, a, n, pt: (t, d) => [o[0] + a[0] * t + n[0] * d, o[1] + a[1] * t + n[1] * d] };
    }
    const fbox = (Bq, F, t0, t1, d0, d1, y0, y1, col) => { const p = F.pt(t0, d0), p2 = F.pt(t1, d1); box(Bq, Math.min(p[0], p2[0]), y0, Math.min(p[1], p2[1]), Math.max(p[0], p2[0]), y1, Math.max(p[1], p2[1]), col); };
    // runder, sich verjüngender Stab zwischen zwei Punkten (Masten, Stämme, Äste, Rohre)
    const _lq = new THREE.Quaternion(), _lv = new THREE.Vector3(), _lu = new THREE.Vector3(0, 1, 0), _lm = new THREE.Matrix4();
    function limb(Bq, x0, y0, z0, x1, y1, z1, r0, r1, col, seg) {
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz), g = new THREE.CylinderGeometry(r1, r0, len, seg || 6, 1, true);
      _lm.makeRotationFromQuaternion(_lq.setFromUnitVectors(_lu, _lv.set(dx / len, dy / len, dz / len))).setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      g.applyMatrix4(_lm); Bq.geo(g, col); g.dispose();
    }
    // Laub-Karte: Fläche mit Blätter-Bild, von beiden Seiten sichtbar; die Schattierung folgt der runden Krone (cn = Mitte, rad = Halbmesser)
    const LUV = [[0, 0], [1, 0], [1, 1], [0, 1]], LTRI = [[0, 1, 2], [0, 2, 3], [0, 2, 1], [0, 3, 2]];
    function leafCard(cx, cy, cz, s, yaw, pitch, cn, rad, tint) {
      const ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), h = s / 2;
      const rx = ca * h, rz = -sa * h, ux = sa * sp * h, uy = cp * h, uz = ca * sp * h;
      const P = [[cx - rx - ux, cy - uy, cz - rz - uz], [cx + rx - ux, cy - uy, cz + rz - uz], [cx + rx + ux, cy + uy, cz + rz + uz], [cx - rx + ux, cy + uy, cz - rz + uz]], N = [], Cc = [];
      for (const p of P) {
        const nx = (p[0] - cn[0]) / rad[0] * 0.8, ny = (p[1] - cn[1]) / rad[1] * 0.8 + 0.7, nz = (p[2] - cn[2]) / rad[0] * 0.8, l = Math.hypot(nx, ny, nz) || 1;
        N.push([nx / l, ny / l, nz / l]);
        const k = U.clamp(0.62 + 0.38 * (((p[1] - cn[1]) / rad[1]) * 0.5 + 0.5), 0.5, 1.05); Cc.push([tint[0] * k, tint[1] * k, tint[2] * k]);
      }
      for (const t of LTRI) for (const i of t) B.leaf.vert(P[i], N[i], LUV[i], Cc[i]);
    }
    // Laubbaum: runder Stamm, ein paar Äste und eine Krone aus vielen Laub-Karten
    const cBark = [K(0x6e5d4c), K(0x7d6c5a), K(0x5e5146)];
    function tree(x, z, h, y, far) {
      y = y == null ? KERB : y;
      const slim = rnd() < 0.16, t = 0.6 + rnd() * 0.24, tint = [t * (0.86 + rnd() * 0.22), t, t * (0.8 + rnd() * 0.15)];
      const rx = h * (slim ? 0.19 : 0.3 + rnd() * 0.08), ry = h * (slim ? 0.4 : 0.27 + rnd() * 0.06), cy = y + h - ry, th = cy - y - ry * 0.35;
      const bark = cBark[(rnd() * 3) | 0], tr = h * 0.026 + 0.05, cn = [x, cy, z], rad = [rx, ry], n = far ? 10 : 34, cs = (slim ? 0.8 : far ? 0.7 : 0.52) * Math.min(2 * rx, 2 * ry);
      limb(B.misc, x, y - 0.05, z, x + (rnd() - 0.5) * 0.2, y + th, z + (rnd() - 0.5) * 0.2, tr * 1.25, tr * 0.7, bark, far ? 5 : 7);
      if (!far) for (let i = 0; i < 3; i++) { const a = rnd() * 6.283, rr = rx * (0.45 + rnd() * 0.3); limb(B.misc, x, y + th * (0.72 + rnd() * 0.2), z, x + Math.cos(a) * rr, cy + (rnd() - 0.3) * ry * 0.6, z + Math.sin(a) * rr, tr * 0.5, tr * 0.2, bark, 5); }
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.283, el = (rnd() * 2 - 1) * 0.95, rr = i < 4 ? rnd() * 0.3 : 0.5 + rnd() * 0.36, ce = Math.sqrt(1 - el * el);
        leafCard(x + Math.cos(a) * ce * rr * rx, cy + el * rr * ry, z + Math.sin(a) * ce * rr * rx, cs * (i < 4 ? 1.35 : 0.8 + rnd() * 0.4), Math.PI / 2 - a + (rnd() - 0.5) * 1.8, (rnd() - 0.5) * 1.3, cn, rad, tint);
      }
      leafCard(x, cy + ry * 0.5, z, rx * 1.5, rnd() * 3, 1.25, cn, rad, tint);
    }
    function bush(x, z, r0, hgt) {
      const t = 0.68 + rnd() * 0.25, tint = [t * 0.85, t, t * 0.75], cn = [x, KERB + hgt * 0.4, z], rad = [r0, hgt * 0.7];
      for (let i = 0; i < 4; i++) leafCard(x + (rnd() - 0.5) * r0 * 0.5, KERB + hgt * 0.48, z + (rnd() - 0.5) * r0 * 0.5, Math.max(hgt, r0 * 1.5) * 1.15, i * 0.8 + rnd() * 0.4, (rnd() - 0.5) * 0.3, cn, rad, tint);
    }
    // Dachrand (Attika) rund um ein Flachdach
    function parapet(x0, z0, x1, z1, y, col, h, t) {
      h = h || 0.45; t = t || 0.25;
      box(B.misc, x0, y, z0, x1, y + h, z0 + t, col); box(B.misc, x0, y, z1 - t, x1, y + h, z1, col);
      box(B.misc, x0, y, z0 + t, x0 + t, y + h, z1 - t, col); box(B.misc, x1 - t, y, z0 + t, x1, y + h, z1 - t, col);
    }
    // Markise über einem Schaufenster (gestreift, schräg nach vorn)
    function awning(F, t0, t1, yA, col) {
      const D = 1.25, yB = yA - 0.42, n = 8, cream = K(0xf1ece0), dt = (t1 - t0) / n;
      for (let i = 0; i < n; i++) {
        const c = i % 2 ? cream : col, a = F.pt(t0 + i * dt, 0.03), b = F.pt(t0 + (i + 1) * dt, 0.03), c2 = F.pt(t0 + (i + 1) * dt, D), d = F.pt(t0 + i * dt, D);
        B.misc.quad([d[0], yB, d[1]], [c2[0], yB, c2[1]], [b[0], yA, b[1]], [a[0], yA, a[1]], 0, 0, 1, 1, c);
        B.misc.quad([a[0], yA - 0.02, a[1]], [b[0], yA - 0.02, b[1]], [c2[0], yB - 0.02, c2[1]], [d[0], yB - 0.02, d[1]], 0, 0, 1, 1, sc(c, 0.6));
        B.misc.quad([d[0], yB - 0.2, d[1]], [c2[0], yB - 0.2, c2[1]], [c2[0], yB, c2[1]], [d[0], yB, d[1]], 0, 0, 1, 1, c);
      }
    }
    // Schornstein
    function chimney(x, z, y0, y1) { box(B.misc, x - 0.32, y0, z - 0.32, x + 0.32, y1, z + 0.32, K(0x8f5645)); box(B.misc, x - 0.4, y1, z - 0.4, x + 0.4, y1 + 0.12, z + 0.4, K(0x55504a)); }
    function label(name, side, c0, c1, y0, y1, at) {
      const v = lab.uv[name], e = 0.08;
      if (side === 2) B.label.quad([c0, y0, at + e], [c1, y0, at + e], [c1, y1, at + e], [c0, y1, at + e], v[0], v[1], v[2], v[3], WHITE);
      else if (side === 0) B.label.quad([c1, y0, at - e], [c0, y0, at - e], [c0, y1, at - e], [c1, y1, at - e], v[0], v[1], v[2], v[3], WHITE);
      else if (side === 1) B.label.quad([at + e, y0, c1], [at + e, y0, c0], [at + e, y1, c0], [at + e, y1, c1], v[0], v[1], v[2], v[3], WHITE);
      else B.label.quad([at - e, y0, c0], [at - e, y0, c1], [at - e, y1, c1], [at - e, y1, c0], v[0], v[1], v[2], v[3], WHITE);
    }
    const cyl = (r0, r1, h, x, y, z, col, seg) => B.misc.geo(U.xf(new THREE.CylinderGeometry(r0, r1, h, seg || 10), x, y + h / 2, z), col);
    // Zeltdach (Pyramide)
    function pyr(Bq, x0, z0, x1, z1, y, h, col) {
      const m = [(x0 + x1) / 2, y + h, (z0 + z1) / 2], P = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
      for (let i = 0; i < 4; i++) Bq.tri(P[i], P[(i + 1) % 4], m, [0, 0], [1, 0], [0.5, 1], col);
    }
    // Stadthaus in einer Häuserzeile; side = Straßenseite
    const AWN = [0xb04a30, 0x3f7d4f, 0x8a5a3a, 0x33588a].map(K), cZinc = K(0x8b9094), cCorn = K(0xddd8cc);
    function townHouse(x0, z0, x1, z1, side, r, shop) {
      const col = pick(PAST, r), fl = 2 + ((r() * 4) | 0), y0 = KERB, y1 = y0 + 3.84, y2 = y1 + fl * 3.2, uo = ((r() * 4) | 0) * 0.25, so = (r() * 4) | 0;
      const F = fside(x0, z0, x1, z1, side);
      for (let s = 0; s < 4; s++) {
        if (s === side && shop) wall(B.shop, x0, z0, x1, z1, s, y0, y1, 24, 3.84, col, so / 4);
        else wall(B.base, x0, z0, x1, z1, s, y0, y1, 12, 3.84, col, uo);
      }
      walls(B.plaster, x0, z0, x1, z1, y1, y2, 12, 6.4, col, uo);
      // Gesimse (werfen Schatten und gliedern die Wand), Regenrohr an der Hausgrenze
      fbox(B.misc, F, 0, F.len, 0, shop ? 0.26 : 0.16, y1 - 0.1, y1 + 0.12, cCorn);
      fbox(B.misc, F, 0, F.len, 0, 0.3, y2 - 0.22, y2 + 0.04, cCorn);
      const pp = F.pt(0.14, 0.1); limb(B.misc, pp[0], y0, pp[1], pp[0], y2 - 0.2, pp[1], 0.05, 0.05, cZinc, 6);
      if (shop) for (let i = 0; i * 6 + 5.9 < F.len; i++) { const k = (so + i) % 4; if (k !== 3 && r() < 0.7) awning(F, i * 6 + 0.3, i * 6 + 4.05, y0 + 3.05, AWN[k]); }
      // Balkone vor einem Teil der Fenster
      if (r() < 0.45) {
        const bo = (r() * 2) | 0, cP = sc(col, 0.72), cS = K(0xcfcbc2);
        for (let j = (shop ? 0 : 1); j < fl; j++) for (let i = bo; i * 3 + 2.9 < F.len; i += 2) {
          const c = i * 3 + 1.5, yb = y1 + j * 3.2;
          fbox(B.misc, F, c - 1.25, c + 1.25, 0, 0.95, yb - 0.02, yb + 0.12, cS);
          fbox(B.misc, F, c - 1.25, c + 1.25, 0.9, 0.95, yb + 0.12, yb + 1.08, cP); fbox(B.misc, F, c - 1.25, c - 1.2, 0, 0.9, yb + 0.12, yb + 1.08, cP); fbox(B.misc, F, c + 1.2, c + 1.25, 0, 0.9, yb + 0.12, yb + 1.08, cP);
          fbox(B.misc, F, c - 1.28, c + 1.28, 0.88, 0.98, yb + 1.08, yb + 1.13, cPole);
        }
      }
      if (r() < 0.55) {
        const ax = side % 2 === 0 ? 0 : 1; gable(B.tiles, B.plaster, x0, z0, x1, z1, y2, 3, ax, pick(ROOFC, r), col);
        const cx = ax === 0 ? x0 + 1.5 + r() * (x1 - x0 - 3) : (x0 + x1) / 2 + 1.2, cz = ax === 0 ? (z0 + z1) / 2 + 1.2 : z0 + 1.5 + r() * (z1 - z0 - 3);
        chimney(cx, cz, y2 + 1.6, y2 + 3.7);
      } else {
        roofFlat(B.misc, x0, z0, x1, z1, y2, K(0x5a5d61)); parapet(x0, z0, x1, z1, y2, cCorn);
        box(B.misc, x0 + 1.5, y2, z0 + 1.5, x0 + 3.5, y2 + 1.2, z0 + 3.5, K(0x8a8d90)); box(B.misc, x1 - 3.4, y2, z1 - 2.6, x1 - 1.6, y2 + 0.7, z1 - 1.4, K(0xb9bcbf));
      }
    }
    // Häuserzeile; Häuser mit Läden sind 12 oder 18 m breit, damit kein Laden zerschnitten wird
    const houseW = (r, shop) => (shop ? 12 + 6 * ((r() * 2) | 0) : 9 + 3 * ((r() * 4) | 0));
    function rowH(a0, a1, z0, z1, side, r, shop) {
      let x = a0;
      while (x < a1 - 0.1) { let wv = houseW(r, shop); if (a1 - x - wv < 9) wv = a1 - x; townHouse(x, z0, x + wv, z1, side, r, shop); x += wv; }
    }
    function rowV(a0, a1, x0, x1, side, r, shop) {
      let z = a0;
      while (z < a1 - 0.1) { let wv = houseW(r, shop); if (a1 - z - wv < 9) wv = a1 - z; townHouse(x0, z, x1, z + wv, side, r, shop); z += wv; }
    }
    function cottage(x, z, ax, r) {
      const col = pick(PAST, r), y1 = KERB + 3.84, y2 = y1 + 3.2, uo = ((r() * 4) | 0) * 0.25, x0 = x - 4.5, z0 = z - 4.5, x1 = x + 4.5, z1 = z + 4.5;
      walls(B.base, x0, z0, x1, z1, KERB, y1, 12, 3.84, col, uo); walls(B.plaster, x0, z0, x1, z1, y1, y2, 12, 6.4, col, uo);
      gable(B.tiles, B.plaster, x0, z0, x1, z1, y2, 3.2, ax, pick(ROOFC, r), col);
      chimney(x + (ax === 0 ? 2 : 1.3), z + (ax === 0 ? 1.3 : 2), y2 + 1.4, y2 + 3.9);
    }
    // schlichtes Gebäude mit Fassade (Erdgeschoss + fl Etagen), flaches Dach
    function slab(x0, z0, x1, z1, fl, col, r) {
      const y2 = KERB + 3.84 + fl * 3.2;
      walls(B.plaster, x0, z0, x1, z1, KERB, y2, 12, 6.4, col, 0); roofFlat(B.misc, x0, z0, x1, z1, y2, K(0x6a6d70)); parapet(x0, z0, x1, z1, y2, cCorn);
      for (let s = 0; s < 4; s++) { const F = fside(x0, z0, x1, z1, s); fbox(B.misc, F, 0, F.len, 0, 0.07, KERB, KERB + 0.55, K(0x8f8b83)); }
      return y2;
    }
    const hallB = (x0, z0, x1, z1, h, col) => { walls(B.hall, x0, z0, x1, z1, KERB, KERB + h, 6, 6, col, 0); roofFlat(B.misc, x0, z0, x1, z1, KERB + h, K(0x6a6e73)); parapet(x0, z0, x1, z1, KERB + h, K(0x9a9fa5), 0.3, 0.2); };

    // ---------- Blocktypen ----------
    const GEN = {};
    GEN.A = (b, L, r) => {
      const D = 12; lot(L, 0, cGrassD);
      rowH(L.x0, L.x1, L.z0, L.z0 + D, 0, r, true); rowH(L.x0, L.x1, L.z1 - D, L.z1, 2, r, true);
      rowV(L.z0 + D, L.z1 - D, L.x0, L.x0 + D, 3, r, r() < 0.6); rowV(L.z0 + D, L.z1 - D, L.x1 - D, L.x1, 1, r, r() < 0.6);
      for (let i = 0; i < 7 * q.trees; i++) tree(L.x0 + D + 5 + r() * (L.x1 - L.x0 - 2 * D - 10), L.z0 + D + 5 + r() * (L.z1 - L.z0 - 2 * D - 10), 7 + r() * 3);
    };
    GEN.T = (b, L, r) => {
      lot(L, 2, cPlaza);
      const nx = L.x1 - L.x0 > 100 ? 2 : 1 + ((r() * 2) | 0), wx = (L.x1 - L.x0) / nx, wz = (L.z1 - L.z0) / 2;
      for (let i = 0; i < nx; i++) for (let j = 0; j < 2; j++) {
        const m = 5 + r() * 4, x0 = L.x0 + i * wx + m, x1 = L.x0 + (i + 1) * wx - m, z0 = L.z0 + j * wz + m, z1 = L.z0 + (j + 1) * wz - m, h = 24 + r() * 50, tint = pick(GLASST, r);
        walls(B.glass, x0, z0, x1, z1, KERB, KERB + h, 12.8, 27.2, tint, ((r() * 4) | 0) / 4); roofFlat(B.misc, x0, z0, x1, z1, KERB + h, K(0x4a4d52)); parapet(x0, z0, x1, z1, KERB + h, K(0x8d9399), 0.9, 0.3);
        for (let s = 0; s < 4; s++) { const F = fside(x0, z0, x1, z1, s); fbox(B.misc, F, 0, F.len, 0, 0.08, KERB, KERB + 0.45, K(0x4a4d52)); fbox(B.misc, F, 0, F.len, 0, 0.12, KERB + 3.3, KERB + 3.75, K(0x3a3f46)); }
        const FE = fside(x0, z0, x1, z1, j ? 2 : 0), em0 = FE.len / 2;
        fbox(B.misc, FE, em0 - 3.2, em0 + 3.2, 0, 2.4, KERB + 3.05, KERB + 3.25, K(0x30343a)); fbox(B.misc, FE, em0 - 1.5, em0 + 1.5, 0, 0.14, KERB, KERB + 2.6, K(0x1c2026));
        for (const eo of [-3, 3]) { const ep = FE.pt(em0 + eo, 2.2); limb(B.misc, ep[0], KERB, ep[1], ep[0], KERB + 3.05, ep[1], 0.07, 0.07, cPole, 8); }
        box(B.misc, x0 + 3, KERB + h, z0 + 3, x0 + 9, KERB + h + 2.4, z0 + 8, K(0x7a7e84));
        if (r() < 0.5) box(B.misc, x1 - 5, KERB + h, z1 - 5, x1 - 4.6, KERB + h + 9, z1 - 4.6, cPole);
      }
      for (let i = 0; i < 4 * q.trees; i++) tree(L.x0 + 2.5 + r() * (L.x1 - L.x0 - 5), r() < 0.5 ? L.z0 + 2.2 : L.z1 - 2.2, 6 + r() * 2);
    };
    GEN.R = GEN.H = (b, L, r) => {
      lot(L, 0, cGrass);
      for (let x = L.x0 + 9; x < L.x1 - 8; x += 17) { cottage(x, L.z0 + 9, 0, r); cottage(x, L.z1 - 9, 0, r); }
      for (let z = L.z0 + 27; z < L.z1 - 26; z += 17) { cottage(L.x0 + 9, z, 1, r); cottage(L.x1 - 9, z, 1, r); }
      for (let x = L.x0 + 17.5; x < L.x1 - 16; x += 17) {
        if (r() < q.trees) { tree(x, L.z0 + 2.4, 6 + r() * 2.5); tree(x, L.z1 - 2.4, 6 + r() * 2.5); }
        for (const zz of [L.z0 + 6.5, L.z1 - 6.5]) for (const o2 of [-2.2, 0, 2.2]) bush(x + o2, zz + (r() - 0.5), 1.1, 1.3 + r() * 0.5);
      }
      for (let i = 0; i < 14 * q.trees; i++) tree(L.x0 + 18 + r() * (L.x1 - L.x0 - 36), L.z0 + 18 + r() * (L.z1 - L.z0 - 36), 7 + r() * 4);
    };
    GEN.I = (b, L, r) => {
      lot(L, 2, cConc);
      const mx = (L.x0 + L.x1) / 2, T1 = pick([0xdfe3e8, 0xc9d3dc, 0xe6dccb], r), T2 = pick([0xb9c4cf, 0xd8cdb9, 0xc4ccc0], r);
      hallB(L.x0 + 6, L.z0 + 6, mx - 5, L.z1 - 28, 9 + r() * 3, K(T1)); hallB(mx + 5, L.z0 + 22, L.x1 - 6, L.z1 - 6, 8 + r() * 4, K(T2));
      const cx = mx + 12, cz = L.z0 + 10;
      box(B.misc, cx - 1.1, KERB, cz - 1.1, cx + 1.1, KERB + 22, cz + 1.1, K(0xb9b2a8)); box(B.misc, cx - 1.15, KERB + 22, cz - 1.15, cx + 1.15, KERB + 26, cz + 1.15, K(0xc0392b));
      cyl(3.2, 3.2, 7, L.x0 + 14, KERB, L.z1 - 14, K(0xd8dce0), 14); cyl(3.2, 3.2, 7, L.x0 + 24, KERB, L.z1 - 14, K(0xd8dce0), 14);
    };
    GEN.P = (b, L, r) => {
      lot(L, 0, cGrassL);
      const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2, px = cx + 42, pz = cz - 40, pr = 24;
      top(L.x0, cz - 2, L.x1, cz + 2, 1, cSand); top(cx - 2, L.z0, cx + 2, cz - 2, 1, cSand); top(cx - 2, cz + 2, cx + 2, L.z1, 1, cSand);
      const ring = []; for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283, rr = pr * (0.86 + 0.14 * Math.sin(a * 3 + 1)); ring.push([px + Math.cos(a) * rr, pz + Math.sin(a) * rr * 0.8]); }
      flat(B.water, ring, null, KERB + 0.05, WHITE, (p) => [p[0] / 14, p[1] / 14]);
      for (let i = 0; i < 120 * q.trees; i++) {
        const x = L.x0 + 4 + r() * (L.x1 - L.x0 - 8), z = L.z0 + 4 + r() * (L.z1 - L.z0 - 8);
        if (Math.abs(x - cx) < 5 || Math.abs(z - cz) < 5 || Math.hypot(x - px, (z - pz) / 0.8) < pr + 4) continue;
        tree(x, z, 8 + r() * 5);
      }
      for (let k = -3; k <= 3; k++) if (k) { box(B.misc, cx + k * 24 - 1, KERB + 0.4, cz + 2.6, cx + k * 24 + 1, KERB + 0.5, cz + 3.1, cWood); box(B.misc, cx + k * 24 - 1, KERB + 0.5, cz + 3.0, cx + k * 24 + 1, KERB + 0.95, cz + 3.1, cWood); }
    };
    GEN.Z = (b, L, r) => {
      lot(L, 2, K(0xb1a999));
      const cx = (L.x0 + L.x1) / 2, col = K(0xe9dcc0), y2 = KERB + 3.84 + 3 * 3.2;
      walls(B.plaster, cx - 21, L.z0 + 4, cx + 21, L.z0 + 19, KERB, y2, 12, 6.4, col, 0); gable(B.tiles, B.plaster, cx - 21, L.z0 + 4, cx + 21, L.z0 + 19, y2, 4.5, 0, K(0xa04a34), col);
      walls(B.plaster, cx - 4.5, L.z0 + 15, cx + 4.5, L.z0 + 24, KERB, KERB + 29.44, 12, 6.4, col, 0.25); pyr(B.tiles, cx - 5, L.z0 + 14.5, cx + 5, L.z0 + 24.5, KERB + 29.44, 8, K(0x4f8a78));
      B.misc.geo(U.xf(new THREE.CircleGeometry(2.1, 20), cx, 25.4, L.z0 + 24.1), K(0xf4f1e6));
      B.misc.geo(U.xf(new THREE.BoxGeometry(0.16, 1.5, 0.06), cx, 26.0, L.z0 + 24.16), cDark); B.misc.geo(U.xf(new THREE.BoxGeometry(1.1, 0.16, 0.06), cx + 0.5, 25.4, L.z0 + 24.16), cDark);
      label('RATHAUS', 2, cx - 4, cx + 4, 15, 16.2, L.z0 + 24);
      const fz = L.z1 - 24;
      cyl(5.5, 5.5, 0.7, cx, KERB, fz, cStone, 20); cyl(0.5, 0.8, 2.6, cx, KERB, fz, cStone, 10); cyl(1.6, 0.3, 0.3, cx, KERB + 2.6, fz, cStone, 12);
      const ring = []; for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283; ring.push([cx + Math.cos(a) * 5, fz + Math.sin(a) * 5]); }
      flat(B.water, ring, null, KERB + 0.6, WHITE, (p) => [p[0] / 6, p[1] / 6]);
      const SC = [0xc0392b, 0x2e7d4f, 0xe0a020, 0x2f6fb0];
      for (let i = 0; i < 8; i++) {
        const sx = cx - 40 + (i % 4) * 9 + (i > 3 ? 52 : 0), sz = fz - 6 + (i % 2) * 9;
        box(B.misc, sx - 1.5, KERB, sz - 1, sx + 1.5, KERB + 1, sz + 1, cWood); box(B.misc, sx - 1.9, KERB + 2.2, sz - 1.4, sx + 1.9, KERB + 2.4, sz + 1.4, K(SC[i % 4]));
        for (const [ax, az] of [[-1.7, -1.2], [1.7, -1.2], [-1.7, 1.2], [1.7, 1.2]]) box(B.misc, sx + ax - 0.04, KERB, sz + az - 0.04, sx + ax + 0.04, KERB + 2.2, sz + az + 0.04, cPole);
      }
      for (let i = 0; i < 6; i++) tree(L.x0 + 6 + i * ((L.x1 - L.x0 - 12) / 5), L.z1 - 4, 7 + r() * 2);
    };
    GEN.B = (b, L, r) => {
      lot(L, 2, cPlaza);
      const cx = (L.x0 + L.x1) / 2, col = K(0xead9b8), zf = L.z1 - 12;
      top(L.x0, L.z0, L.x1, zf - 22, 1, K(0x8f8676));
      const y2 = KERB + 3.84 + 2 * 3.2;
      walls(B.plaster, L.x0 + 4, zf - 18, L.x1 - 4, zf, KERB, y2, 12, 6.4, col, 0); gable(B.tiles, B.plaster, L.x0 + 4, zf - 18, L.x1 - 4, zf, y2, 3.6, 0, K(0x7a5348), col);
      walls(B.glass, cx - 12, zf - 20, cx + 12, zf + 2, KERB, KERB + 15, 12.8, 27.2, K(0xf2e2c8), 0.1); roofFlat(B.misc, cx - 12, zf - 20, cx + 12, zf + 2, KERB + 15, K(0x5a5d61));
      box(B.misc, cx - 12.4, KERB + 15, zf - 20.4, cx + 12.4, KERB + 15.6, zf + 2.4, cStone);
      label('HAUPTBAHNHOF', 2, cx - 9, cx + 9, 11.4, 13.6, zf + 2);
      const tx = L.x0 + 9;
      walls(B.plaster, tx - 3.5, zf - 9, tx + 3.5, zf - 2, y2, KERB + 23.04, 12, 6.4, col, 0.25); pyr(B.tiles, tx - 4, zf - 9.5, tx + 4, zf - 1.5, KERB + 23.04, 6, K(0x7a5348));
      B.misc.geo(U.xf(new THREE.CircleGeometry(1.7, 20), tx, 19.6, zf - 1.9), K(0xf4f1e6));
      B.misc.geo(U.xf(new THREE.BoxGeometry(0.14, 1.2, 0.06), tx, 20.1, zf - 1.84), cDark); B.misc.geo(U.xf(new THREE.BoxGeometry(0.9, 0.14, 0.06), tx - 0.4, 19.6, zf - 1.84), cDark);
      for (let k = 0; k < 3; k++) {
        const z = L.z0 + 8 + k * 15;
        box(B.misc, L.x0 + 3, KERB + 4.2, z - 2.6, L.x1 - 3, KERB + 4.5, z + 2.6, K(0x4a5058)); box(B.misc, L.x0 + 3, KERB, z - 2.2, L.x1 - 3, KERB + 0.9, z + 2.2, K(0xb9b5ac));
        for (let x = L.x0 + 8; x < L.x1 - 4; x += 11) box(B.misc, x - 0.12, KERB + 0.9, z - 0.12, x + 0.12, KERB + 4.2, z + 0.12, cPole);
        for (const o of [5.2, 6.7]) box(B.misc, L.x0, KERB, z + o, L.x1, KERB + 0.16, z + o + 0.1, K(0x5a4a40));
      }
    };
    GEN.M = (b, L, r) => {
      lot(L, 0, cGrass);
      const cx = (L.x0 + L.x1) / 2, zf = L.z1 - 22;
      top(cx - 5, zf, cx + 5, L.z1, 2, cPlaza);
      box(B.misc, cx - 21, KERB, zf - 5, cx + 21, KERB + 0.5, zf, cStone); box(B.misc, cx - 20, KERB + 0.5, zf - 5, cx + 20, KERB + 1, zf - 1.2, cStone);
      box(B.misc, cx - 23, KERB, zf - 38, cx + 23, KERB + 13, zf - 5, cStone);
      for (let i = 0; i < 8; i++) cyl(0.72, 0.8, 9.6, cx - 17.5 + i * 5, KERB + 1, zf - 2.6, K(0xe6e0d0), 12);
      box(B.misc, cx - 20, KERB + 10.6, zf - 5, cx + 20, KERB + 12.2, zf - 0.8, cStone);
      gable(B.misc, B.misc, cx - 20, zf - 5, cx + 20, zf - 0.8, KERB + 12.2, 4.2, 1, K(0xb9b2a0), cStone);
      label('MUSEUM', 2, cx - 6, cx + 6, 10.95, 12.15, zf - 0.8);
      for (let i = 0; i < 22 * q.trees; i++) { const x = L.x0 + 4 + r() * (L.x1 - L.x0 - 8), z = L.z0 + 4 + r() * (L.z1 - L.z0 - 8); if (Math.abs(x - cx) < 27 && z > zf - 42) continue; tree(x, z, 7 + r() * 4); }
    };
    GEN.K = (b, L, r) => {
      lot(L, 0, cGrass);
      const cx = (L.x0 + L.x1) / 2, col = K(0xf2f5f8);
      top(L.x0, L.z0, L.x1, L.z0 + 15, 2, cPlaza);
      const y2 = slab(L.x0 + 6, L.z0 + 16, L.x1 - 6, L.z0 + 32, 5, col, r); slab(cx - 9, L.z0 + 32, cx + 9, L.z1 - 10, 3, col, r);
      box(B.misc, cx - 8, KERB + 3.5, L.z0 + 9, cx + 8, KERB + 3.9, L.z0 + 16, K(0x2f8f6a));
      for (const sx of [-7.5, 7.5]) box(B.misc, cx + sx - 0.15, KERB, L.z0 + 9.3, cx + sx + 0.15, KERB + 3.5, L.z0 + 9.6, cPole);
      label('KLINIK', 0, cx - 7, cx + 7, y2 - 3.2, y2 - 0.8, L.z0 + 16);
      box(B.misc, cx - 6, y2, L.z0 + 19, cx + 6, y2 + 0.3, L.z0 + 29, K(0x8a8d90));
      for (let i = 0; i < 12 * q.trees; i++) { const x = L.x0 + 3 + r() * (L.x1 - L.x0 - 6), z = L.z0 + 36 + r() * (L.z1 - L.z0 - 40); if (Math.abs(x - cx) < 12) continue; tree(x, z, 7 + r() * 3); }
    };
    GEN.S = (b, L, r) => {
      lot(L, 2, cConc);
      const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2, px = 46, pz = 27, y = KERB + 0.05, SEAT = [0x2f6fb0, 0x3a7fc4, 0x2f6fb0].map(K);
      top(cx - px, cz - pz, cx + px, cz + pz, 0, K(0x4f8f35));
      const ln = (x0, z0, x1, z1) => B.mark.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], 0, 0, 1, 1, cW);
      ln(cx - px, cz - pz, cx + px, cz - pz + 0.25); ln(cx - px, cz + pz - 0.25, cx + px, cz + pz); ln(cx - px, cz - pz, cx - px + 0.25, cz + pz); ln(cx + px - 0.25, cz - pz, cx + px, cz + pz); ln(cx - 0.12, cz - pz, cx + 0.12, cz + pz);
      for (const s of [-1, 1]) { ln(cx + s * px - (s > 0 ? 14 : 0), cz - 17, cx + s * px + (s > 0 ? 0 : 14), cz - 16.75); ln(cx + s * px - (s > 0 ? 14 : 0), cz + 16.75, cx + s * px + (s > 0 ? 0 : 14), cz + 17); ln(cx + s * (px - 14) - 0.12, cz - 17, cx + s * (px - 14) + 0.12, cz + 17); }
      for (let k = 0; k < 3; k++) {
        const o = 2 + k * 4, h = 2.4 + k * 2.4;
        box(B.misc, cx - px - 14, KERB, cz - pz - o - 4, cx + px + 14, KERB + h, cz - pz - o, SEAT[k]); box(B.misc, cx - px - 14, KERB, cz + pz + o, cx + px + 14, KERB + h, cz + pz + o + 4, SEAT[k]);
        box(B.misc, cx - px - o - 4, KERB, cz - pz - 2, cx - px - o, KERB + h, cz + pz + 2, SEAT[k]); box(B.misc, cx + px + o, KERB, cz - pz - 2, cx + px + o + 4, KERB + h, cz + pz + 2, SEAT[k]);
      }
      const zo = cz - pz - 14;
      box(B.misc, cx - px - 14, KERB + 11, zo, cx + px + 14, KERB + 11.4, zo + 9, K(0xdfe3e8)); box(B.misc, cx - px - 14, KERB + 11, cz + pz + 5, cx + px + 14, KERB + 11.4, cz + pz + 14, K(0xdfe3e8));
      for (let x = cx - px - 13; x <= cx + px + 13; x += 13) { box(B.misc, x - 0.2, KERB + 7.2, zo + 0.2, x + 0.2, KERB + 11, zo + 0.6, cPole); box(B.misc, x - 0.2, KERB + 7.2, cz + pz + 13.4, x + 0.2, KERB + 11, cz + pz + 13.8, cPole); }
      label('STADION', 0, cx - 10, cx + 10, 4.2, 6.9, zo);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const mx = cx + sx * (px + 22), mz = cz + sz * (pz + 8);
        box(B.misc, mx - 0.4, KERB, mz - 0.4, mx + 0.4, KERB + 30, mz + 0.4, cPole); box(B.misc, mx - 2.6, KERB + 30, mz - 0.4, mx + 2.6, KERB + 33, mz + 0.4, K(0xe9edf2));
        B.glowL.quad([mx - 2.4, KERB + 30.2, mz - sz * 0.45], [mx + 2.4, KERB + 30.2, mz - sz * 0.45], [mx + 2.4, KERB + 32.8, mz - sz * 0.45], [mx - 2.4, KERB + 32.8, mz - sz * 0.45], 0, 0, 1, 1, WHITE);
      }
      for (let i = 0; i < 16 * q.trees; i++) tree(r() < 0.5 ? L.x0 + 3 + r() * 20 : L.x1 - 3 - r() * 20, L.z0 + 4 + r() * (L.z1 - L.z0 - 8), 7 + r() * 3);
    };
    GEN.C = (b, L, r) => {
      lot(L, 2, K(0x9f9a8f));
      const col = K(0xf0d070);
      slab(L.x0 + 8, L.z0 + 8, L.x1 - 32, L.z0 + 24, 2, col, r); const y2 = slab(L.x0 + 8, L.z0 + 24, L.x0 + 26, L.z1 - 22, 2, col, r);
      hallB(L.x1 - 28, L.z0 + 8, L.x1 - 6, L.z0 + 42, 8.5, K(0xe6dccb));
      label('SCHULE', 2, L.x0 + 10, L.x0 + 24, y2 - 3, y2 - 0.9, L.z1 - 22);
      top(L.x0 + 34, L.z0 + 32, L.x1 - 34, L.z1 - 26, 0, cGrassL);
      for (let i = 0; i < 10; i++) tree(L.x0 + 32 + r() * (L.x1 - L.x0 - 40), L.z1 - 4 - r() * 18, 6 + r() * 3);
    };
    GEN.E = (b, L, r) => {
      lot(L, 2, K(0x6f7275));
      const cx = (L.x0 + L.x1) / 2, x0 = L.x0 + 8, x1 = L.x1 - 8, z0 = L.z0 + 6, z1 = L.z0 + 54, h = 12, col = K(0xe9e4da);
      for (let s = 0; s < 4; s++) wall(s === 2 ? B.glass : B.hall, x0, z0, x1, z1, s, KERB, KERB + h, s === 2 ? 25.6 : 6, s === 2 ? 27.2 : 6, s === 2 ? K(0xcfe0f0) : col, 0);
      roofFlat(B.misc, x0, z0, x1, z1, KERB + h, K(0x6a6e73));
      box(B.misc, x0 - 0.3, KERB + h - 4.2, z1, x1 + 0.3, KERB + h + 0.6, z1 + 0.5, K(0xc0392b));
      label('EINKAUFSZENTRUM', 2, cx - 16, cx + 16, KERB + h - 3.9, KERB + h + 0.1, z1 + 0.5);
      box(B.misc, cx - 9, KERB + 3.6, z1, cx + 9, KERB + 3.9, z1 + 5, K(0x3a3d42));
      for (const sx of [-8.5, 8.5]) box(B.misc, cx + sx - 0.15, KERB, z1 + 4.6, cx + sx + 0.15, KERB + 3.6, z1 + 4.9, cPole);
      for (let k = 0; k < 4; k++) box(B.misc, x0 + 10 + k * 22, KERB + h, z0 + 8, x0 + 16 + k * 22, KERB + h + 2, z0 + 14, K(0x8a8d90));
      const CC = [0xd8dce0, 0x20242a, 0xb0121a, 0x1f4f9f, 0x8a8f96, 0xf2f2ee, 0x2f6b45, 0xc9a35a];
      for (let row = 0; row < 3; row++) {
        const z = z1 + 14 + row * 12; if (z > L.z1 - 5) break;
        for (let x = L.x0 + 6; x < L.x1 - 5; x += 2.9) {
          B.mark.quad([x - 1.5, KERB + 0.04, z + 2.6], [x - 1.4, KERB + 0.04, z + 2.6], [x - 1.4, KERB + 0.04, z - 2.6], [x - 1.5, KERB + 0.04, z - 2.6], 0, 0, 1, 1, cW);
          if (r() < 0.62) w.parked.push({ x, z, y: KERB, yaw: r() < 0.5 ? 0 : Math.PI, col: pick(CC, r) });
        }
      }
    };
    function depot(b) {
      city.cols.length = 0;
      const X0 = b.x0, Z0 = b.z0, X1 = b.x1, Z1 = b.z1, cF = K(0x2f4a3a), h0 = 0, col = (x0, z0, x1, z1) => city.cols.push({ x0, z0, x1, z1 });
      const fence = (x0, z0, x1, z1) => {
        col(Math.min(x0, x1) - 0.15, Math.min(z0, z1) - 0.15, Math.max(x0, x1) + 0.15, Math.max(z0, z1) + 0.15);
        box(B.misc, Math.min(x0, x1) - 0.03, 0.15, Math.min(z0, z1) - 0.03, Math.max(x0, x1) + 0.03, 1.8, Math.max(z0, z1) + 0.03, cF);
        const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 4);
        for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n; box(B.misc, x - 0.07, h0, z - 0.07, x + 0.07, 2, z + 0.07, cPole); }
      };
      const e = 0.4;
      fence(X0 + e, Z0 + e, X0 + 38, Z0 + e); fence(X0 + 54, Z0 + e, X1 - e, Z0 + e);             // Nord (mit Tor)
      fence(X0 + e, Z0 + e, X0 + e, Z0 + 60); fence(X0 + e, Z0 + 76, X0 + e, Z1 - e);             // West (mit Tor)
      fence(X0 + e, Z1 - e, X1 - e, Z1 - e); fence(X1 - e, Z0 + e, X1 - e, Z1 - e);
      const hx0 = X0 + 66, hx1 = X0 + 98, hz0 = Z0 + 8, hz1 = Z0 + 64;
      walls(B.hall, hx0, hz0, hx1, hz1, 0, 9.5, 6, 6, K(0xdfe3e8), 0); roofFlat(B.misc, hx0, hz0, hx1, hz1, 9.5, K(0x6a6e73)); col(hx0, hz0, hx1, hz1);
      for (let k = 0; k < 5; k++) box(B.misc, hx0 - 0.08, 0, hz0 + 4 + k * 10.4, hx0, 5.2, hz0 + 9.6 + k * 10.4, K(0x3a4048));
      label('BETRIEBSHOF', 3, hz0 + 18, hz0 + 38, 6.4, 8.9, hx0);
      w.yardLamps = [[X0 + 3, Z0 + 30], [X0 + 3, Z0 + 88], [X0 + 60, Z0 + 80]];   // am Rand, damit der Übungsplatz frei bleibt
      for (const [lx, lz] of w.yardLamps) { box(B.misc, lx - 0.12, 0, lz - 0.12, lx + 0.12, 10, lz + 0.12, cPole); box(B.misc, lx - 0.9, 10, lz - 0.3, lx + 0.9, 10.2, lz + 0.3, cDark); B.glowL.quad([lx - 0.8, 9.98, lz + 0.25], [lx + 0.8, 9.98, lz + 0.25], [lx + 0.8, 9.98, lz - 0.25], [lx - 0.8, 9.98, lz - 0.25], 0, 0, 1, 1, WHITE); B.pool.quad([lx - 16, 0.05, lz + 16], [lx + 16, 0.05, lz + 16], [lx + 16, 0.05, lz - 16], [lx - 16, 0.05, lz - 16], 0, 0, 1, 1, WHITE); }
    }

    // ---------- Fahrbahn, Gehwege, Umland ----------
    const o = city.outer, M = 4, ca = [0.41, 0.41, 0.43];
    B.road.quad([o.x0 - M, 0, o.z1 + M], [o.x1 + M, 0, o.z1 + M], [o.x1 + M, 0, o.z0 - M], [o.x0 - M, 0, o.z0 - M], (o.x0 - M) / 4, -(o.z1 + M) / 4, (o.x1 + M) / 4, -(o.z0 - M) / 4, ca, true);
    const cityC = rrect(o.x0, o.z0, o.x1, o.z1, o.r, 8), ringC = rrect(o.x0 - SW, o.z0 - SW, o.x1 + SW, o.z1 + SW, o.r + SW, 8);
    const KW = 0.16, GW = 0.5;
    // Streifen zwischen zwei gleich langen Punktlisten (Bordstein-Oberseite, Rinne)
    function band(Bq, A, A2, y, col) {
      let acc = 0;
      for (let i = 0; i < A.length; i++) {
        const j2 = (i + 1) % A.length, l = Math.hypot(A[j2][0] - A[i][0], A[j2][1] - A[i][1]); if (l < 1e-4) continue;
        Bq.quad([A[i][0], y, A[i][1]], [A[j2][0], y, A[j2][1]], [A2[j2][0], y, A2[j2][1]], [A2[i][0], y, A2[i][1]], acc, 0, acc + l, 1, col, true);
        acc += l;
      }
    }
    const cityC2 = rrect(o.x0 - KW, o.z0 - KW, o.x1 + KW, o.z1 + KW, o.r + KW, 8);
    flat(B.pave, ringC, [cityC2], KERB, cPave, uvP); strip(B.kerb, cityC, 0, KERB, WHITE, true, 1); band(B.kerb, cityC, cityC2, KERB, WHITE);
    band(B.gut, cityC, rrect(o.x0 + GW, o.z0 + GW, o.x1 - GW, o.z1 - GW, o.r - GW, 8), 0.012, WHITE);
    const far = 1800;
    flat(B.ground, [[-far, -far], [far, -far], [far, far], [-far, far]], [ringC], KERB, cGrass, uv0);
    for (const b of city.blocks) {
      if (b.yard) { depot(b); continue; }
      const con = rrect(b.x0, b.z0, b.x1, b.z1, FIL, 5), L = { x0: b.x0 + SW, z0: b.z0 + SW, x1: b.x1 - SW, z1: b.z1 - SW };
      const con2 = rrect(b.x0 + KW, b.z0 + KW, b.x1 - KW, b.z1 - KW, FIL - KW, 5);
      flat(B.pave, con2, [[[L.x0, L.z0], [L.x1, L.z0], [L.x1, L.z1], [L.x0, L.z1]]], KERB, cPave, uvP);
      strip(B.kerb, con, 0, KERB, WHITE, false, 1); band(B.kerb, con, con2, KERB, WHITE);
      band(B.gut, con, rrect(b.x0 - GW, b.z0 - GW, b.x1 + GW, b.z1 + GW, FIL + GW, 5), 0.012, WHITE);
      (GEN[b.type] || GEN.A)(b, L, U.rng(100 + b.id * 17));
    }
    // Umland: Bäume und einzelne Häuser
    const inCity = (x, z, m) => x > o.x0 - m && x < o.x1 + m && z > o.z0 - m && z < o.z1 + m;
    for (let i = 0; i < 520 * q.trees; i++) { const x = (rnd() * 2 - 1) * (o.x1 + 260), z = (rnd() * 2 - 1) * (o.z1 + 260); if (!inCity(x, z, 8)) tree(x, z, 8 + rnd() * 6, null, !inCity(x, z, 90)); }
    for (let i = 0; i < 60; i++) { const x = (rnd() * 2 - 1) * (o.x1 + 110), z = (rnd() * 2 - 1) * (o.z1 + 110); if (!inCity(x, z, 16)) cottage(x, z, (rnd() * 2) | 0, rnd); }

    // ---------- Markierungen, Laternen ----------
    const dcl = Tx.decals();
    const setb = (n) => (n.sig ? 13.1 : n.corner ? HW + FIL : 0);
    function lamp(f, t, sg) {
      const s0 = sg * (HW + 0.7), s1 = sg * (HW - 1.3), p = f.pt(t, s0);
      if (city.depth(p[0], p[1]) <= 0) return;
      const c = f.pt(t, s1), m = f.pt(t, sg * (HW + 0.25));
      limb(B.misc, p[0], KERB, p[1], p[0], KERB + 0.55, p[1], 0.12, 0.1, cPole, 8); limb(B.misc, p[0], KERB + 0.5, p[1], p[0], 6.85, p[1], 0.085, 0.06, cPole, 8);
      limb(B.misc, p[0], 6.8, p[1], m[0], 7.2, m[1], 0.06, 0.052, cPole, 6); limb(B.misc, m[0], 7.2, m[1], c[0], 7.27, c[1], 0.052, 0.045, cPole, 6);
      f.box(B.misc, t - 0.14, t + 0.14, s1 - 0.32, s1 + 0.32, 7.1, 7.22, cDark);
      if (rnd() < 0.4) { const bp = f.pt(t + 1.1, s0 + sg * 0.1); cyl(0.2, 0.17, 0.72, bp[0], KERB + 0.12, bp[1], K(0x3f4a44), 10); cyl(0.05, 0.05, 0.12, bp[0], KERB, bp[1], cPole, 6); cyl(0.22, 0.22, 0.05, bp[0], KERB + 0.84, bp[1], cDark, 10); }
      if (rnd() < 0.22) {
        const bs = sg * (HW + 2.45);
        f.box(B.misc, t - 3.4, t - 1.8, Math.min(bs, bs + sg * 0.42), Math.max(bs, bs + sg * 0.42), KERB + 0.4, KERB + 0.46, cWood); f.box(B.misc, t - 3.4, t - 1.8, Math.min(bs + sg * 0.4, bs + sg * 0.46), Math.max(bs + sg * 0.4, bs + sg * 0.46), KERB + 0.56, KERB + 0.9, cWood);
        for (const ba of [t - 3.3, t - 1.9]) f.box(B.misc, ba - 0.04, ba + 0.04, Math.min(bs, bs + sg * 0.44), Math.max(bs, bs + sg * 0.44), KERB, KERB + 0.4, cPole);
      }
      B.glowL.quad([c[0] - 0.28, 7.08, c[1] + 0.28], [c[0] + 0.28, 7.08, c[1] + 0.28], [c[0] + 0.28, 7.08, c[1] - 0.28], [c[0] - 0.28, 7.08, c[1] - 0.28], 0, 0, 1, 1, WHITE);
      B.pool.quad([c[0] - 11, 0.19, c[1] + 11], [c[0] + 11, 0.19, c[1] + 11], [c[0] + 11, 0.19, c[1] - 11], [c[0] - 11, 0.19, c[1] - 11], 0, 0, 1, 1, WHITE);
    }
    for (const e of city.edges) {
      const f = frame(e.a.x, e.a.z, e.dir), sa = setb(e.a), end = e.len - setb(e.b), s0 = e.a.sig ? sa + 15 : sa, s1 = e.b.sig ? end - 15 : end;
      if (e.a.sig) f.dec(B.mark, sa, s0, -0.07, 0.07, MY, cW);
      if (e.b.sig) f.dec(B.mark, s1, end, -0.07, 0.07, MY, cW);
      for (let t = s0 + 3; t < s1 - 3; t += 9) f.dec(B.mark, t, t + 3, -0.07, 0.07, MY, cW);
      for (let t = 24, k = e.dir; t < e.len - 18; t += 32, k++) lamp(f, t, k % 2 ? 1 : -1);
      // Schachtdeckel, Gullys, Flicken, Risse, Teernähte und Ölflecken
      const dq = (nm, a, s2, la, ls) => f.dec(B.decal, a - la / 2, a + la / 2, s2 - ls / 2, s2 + ls / 2, 0.014, WHITE, dcl.uv[nm]);
      for (let t = s0 + 6 + rnd() * 20; t < s1 - 6; t += 34 + rnd() * 30) dq('man', t, (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 1.6), 0.72, 0.72);
      for (let t = s0 + 4; t < s1 - 4; t += 28) for (const sg of [-1, 1]) dq('drain', t + (sg > 0 ? 9 : 0), sg * (HW - 0.27), 0.46, 0.46);
      for (let t = s0 + 10 + rnd() * 40; t < s1 - 10; t += 50 + rnd() * 70) {
        const sd = rnd() < 0.5 ? -1 : 1, kind = rnd();
        if (kind < 0.4) dq('patch', t, sd * 1.75, 1.3 + rnd() * 0.6, 2.6 + rnd() * 0.6);
        else if (kind < 0.75) dq('crack', t, sd * (1.5 + rnd() * 0.5), 1.6, 3.2);
        else dq('tar', t, sd * (1 + rnd() * 1.4), 2.4, 2.2);
      }
      if (e.b.sig) dq('oil', end - 16 - rnd() * 3, LANE, 2.2, 1.7);
      if (e.a.sig) dq('oil', sa + 16 + rnd() * 3, -LANE, 2.2, 1.7);
    }
    for (const n of city.nodes) {
      if (n.corner) {                                  // Mittellinie durch die Kurve
        const ks = [0, 1, 2, 3].filter((k) => n.arm[k] >= 0), d1 = DIRS[ks[0]], d2 = DIRS[ks[1]], R = HW + FIL, cx = n.x + (d1[0] + d2[0]) * R, cz = n.z + (d1[1] + d2[1]) * R;
        let px = 0, pz = 0;
        for (let i = 0; i <= 8; i++) {
          const t = (i / 8) * Math.PI / 2, x = cx - R * (d2[0] * Math.cos(t) + d1[0] * Math.sin(t)), z = cz - R * (d2[1] * Math.cos(t) + d1[1] * Math.sin(t));
          if (i) { const dx = x - px, dz = z - pz, l = Math.hypot(dx, dz), nx = (-dz / l) * 0.07, nz = (dx / l) * 0.07; B.mark.quad([px - nx, MY, pz - nz], [px + nx, MY, pz + nz], [x + nx, MY, z + nz], [x - nx, MY, z - nz], 0, 0, 1, 1, cW, true); }
          px = x; pz = z;
        }
      }
      if (!n.sig) continue;
      for (let k = 0; k < 4; k++) {
        if (n.arm[k] < 0) continue;
        const f = frame(n.x, n.z, k), d = DIRS[k];
        f.dec(B.mark, 12.6, 13.1, -HW, 0, MY, cW);                                          // Haltelinie
        for (let i = 0; i < 7; i++) f.dec(B.mark, 9, 12, -HW + 0.35 + i, -HW + 0.85 + i, MY, cW);   // Zebrastreifen
        const sP = -(HW + 0.8), aP = 9.3;               // Mast hinter dem Zebrastreifen, damit man die Ampel auch vom Fahrersitz sieht
        const mp = f.pt(aP, sP), me = f.pt(aP, -LANE + 0.25);
        limb(B.misc, mp[0], KERB, mp[1], mp[0], KERB + 0.5, mp[1], 0.13, 0.11, cPole, 8); limb(B.misc, mp[0], KERB + 0.45, mp[1], mp[0], 5.62, mp[1], 0.09, 0.075, cPole, 8);
        limb(B.misc, mp[0], 5.5, mp[1], me[0], 5.5, me[1], 0.07, 0.055, cPole, 6);
        f.box(B.misc, aP + 0.02, aP + 0.06, -LANE - 0.36, -LANE + 0.36, 4.1, 5.6, cDark);
        for (const [b0, b1, b2, b3] of [[-0.36, -0.32, 4.1, 5.6], [0.32, 0.36, 4.1, 5.6], [-0.36, 0.36, 4.1, 4.14], [-0.36, 0.36, 5.56, 5.6]]) f.box(B.misc, aP + 0.06, aP + 0.068, -LANE + b0, -LANE + b1, b2, b3, cW);
        if (k === [0, 1, 2, 3].find((kk) => n.arm[kk] >= 0)) f.box(B.misc, 14.3, 15.1, -(HW + 2.5), -(HW + 2.05), KERB, KERB + 1.3, K(0x8d9296));
        const heads = [];
        for (const [hs, hy] of [[sP, 3.0], [-LANE, 4.85]]) {
          f.box(B.misc, aP + 0.06, aP + 0.3, hs - 0.19, hs + 0.19, hy - 0.52, hy + 0.52, cDark);
          const p = f.pt(aP + 0.31, hs); heads.push([p[0], hy, p[1]]);
        }
        w.signals.push({ node: n, axis: k % 2 === 0 ? 0 : 1, heads, yaw: Math.atan2(d[0], d[1]) });
      }
    }
    // Straßenschilder an den Kreuzungen (erfundene Namen)
    const VN = ['Westring', 'Lindenallee', 'Museumsweg', 'Bahnhofstraße', 'Marktgasse', 'Klinikweg', 'Hafenstraße', 'Ostring'], HN = ['Nordring', 'Stadionstraße', 'Parkstraße', 'Rathausstraße', 'Schulstraße', 'Werkstraße', 'Südring'];
    const stl = Tx.labels(VN.concat(HN));
    for (const n of city.nodes) {
      const px = n.x - (HW + 2), pz = n.z - (HW + 2);
      if (n.n < 3 || city.depth(px, pz) < 0.3) continue;
      limb(B.misc, px, KERB, pz, px, 3.15, pz, 0.035, 0.035, cPole, 6);
      const h = stl.uv[HN[n.j % HN.length]], v = stl.uv[VN[n.i % VN.length]];
      for (const g of [1, -1]) {
        B.street.quad([px - 0.6 * g, 2.6, pz + 0.02 * g], [px + 0.6 * g, 2.6, pz + 0.02 * g], [px + 0.6 * g, 2.8, pz + 0.02 * g], [px - 0.6 * g, 2.8, pz + 0.02 * g], h[0], h[1], h[2], h[3], WHITE);
        B.street.quad([px + 0.02 * g, 2.85, pz + 0.6 * g], [px + 0.02 * g, 2.85, pz - 0.6 * g], [px + 0.02 * g, 3.05, pz - 0.6 * g], [px + 0.02 * g, 3.05, pz + 0.6 * g], v[0], v[1], v[2], v[3], WHITE);
      }
    }
    // Zone 30 rund um die Schule
    const sb = city.blocks.find((b) => b.type === 'C');
    if (sb) {
      const cs = [city.N(sb.ci0, sb.cj0), city.N(sb.ci1 + 1, sb.cj0), city.N(sb.ci1 + 1, sb.cj1 + 1), city.N(sb.ci0, sb.cj1 + 1)], uv30 = [0.5, 0, 1, 1];
      for (let i = 0; i < 4; i++) for (const [A, Bn] of [[cs[i], cs[(i + 1) % 4]], [cs[(i + 1) % 4], cs[i]]]) {
        const f = frame(A.x, A.z, C.dirOf([Math.sign(Bn.x - A.x), Math.sign(Bn.z - A.z)]));
        f.box(B.misc, 17.96, 18.04, HW + 0.76, HW + 0.84, KERB, 2.3, cPole); f.sign(B.sign, 17.95, HW + 0.8, 0.33, 2.25, 2.91, uv30);
      }
    }
    // ---------- Haltestellen ----------
    for (const s of city.stops) {
      const f = frame(s.x, s.z, s.dir), kb = HW - LANE, gl = [0.75, 0.85, 0.9];
      f.dec(B.deco, -13.5, 2.5, -1.25, kb - 0.08, 0.025, WHITE);
      f.box(B.misc, -0.04, 0.04, kb + 0.71, kb + 0.79, KERB, 3.12, cPole);
      f.sign(B.sign, -0.05, kb + 0.75, 0.33, 2.45, 3.11, [0, 0, 0.5, 1]);
      f.sign(B.plate, 0, kb + 0.7, 0.62, 2.14, 2.37, plates.uv[s.name], true);
      f.box(B.thin, -7.2, -2.4, kb + 2.72, kb + 2.76, KERB + 0.12, 2.45, gl); f.box(B.thin, -7.2, -7.16, kb + 1.7, kb + 2.72, KERB + 0.12, 2.45, gl);
      for (const ry of [KERB + 0.1, 2.4]) f.box(B.misc, -7.25, -2.4, kb + 2.7, kb + 2.78, ry, ry + 0.07, cPole);
      f.box(B.misc, -4.84, -4.76, kb + 2.7, kb + 2.78, KERB, 2.5, cPole);
      f.box(B.misc, -2.52, -2.38, kb + 1.72, kb + 2.74, KERB + 0.3, 2.34, cDark);
      { const uvA = city.stops.indexOf(s) % 2 ? [0.5, 0, 1, 1] : [0, 0, 0.5, 1], uvB = city.stops.indexOf(s) % 2 ? [0, 0, 0.5, 1] : [0.5, 0, 1, 1], A = f.pt(-2.385, kb + 1.8), A2 = f.pt(-2.385, kb + 2.66);
        f.sign(B.poster, -2.525, kb + 2.23, 0.43, KERB + 0.4, 2.26, uvA);
        B.poster.quad([A2[0], KERB + 0.4, A2[1]], [A[0], KERB + 0.4, A[1]], [A[0], 2.26, A[1]], [A2[0], 2.26, A2[1]], uvB[0], uvB[1], uvB[2], uvB[3], WHITE); }
      f.box(B.misc, -6.6, -3.1, kb + 2.6, kb + 2.66, KERB + 0.6, KERB + 0.95, cWood);
      f.box(B.misc, -0.025, 0.025, kb + 0.5, kb + 1.0, 1.15, 1.8, K(0xf2f2ee));
      f.box(B.misc, -12.5, 2.2, kb + 0.32, kb + 0.62, KERB, KERB + 0.014, K(0xe9e6dc));
      { const bp = f.pt(1.3, kb + 0.95); cyl(0.2, 0.17, 0.72, bp[0], KERB + 0.12, bp[1], K(0x3f4a44), 10); cyl(0.05, 0.05, 0.12, bp[0], KERB, bp[1], cPole, 6); cyl(0.22, 0.22, 0.05, bp[0], KERB + 0.84, bp[1], cDark, 10); }
      f.box(B.misc, -7.4, -2.2, kb + 1.45, kb + 2.9, 2.5, 2.6, cDark);
      for (const a of [-7.25, -2.4]) for (const ss of [kb + 1.65, kb + 2.74]) f.box(B.misc, a - 0.04, a + 0.04, ss - 0.04, ss + 0.04, KERB, 2.5, cPole);
      f.box(B.misc, -6.6, -3.1, kb + 2.2, kb + 2.62, KERB + 0.42, KERB + 0.5, cWood);
      for (const a of [-6.4, -3.3]) f.box(B.misc, a - 0.05, a + 0.05, kb + 2.25, kb + 2.57, KERB, KERB + 0.42, cPole);
    }

    // ---------- Himmel und Licht ----------
    const elR = (pal.el * Math.PI) / 180, lightDir = new THREE.Vector3(Math.cos(elR) * Math.sin(pal.az), Math.sin(elR), Math.cos(elR) * Math.cos(pal.az));
    const dEl = ((pal.discEl || pal.el) * Math.PI) / 180, dAz = pal.az + (night ? 2 : 0), discDir = new THREE.Vector3(Math.cos(dEl) * Math.sin(dAz), Math.sin(dEl), Math.cos(dEl) * Math.cos(dAz));
    const skyMat = Gf.sky(pal, { dir: discDir, oct: q.skyOct || 4, stars: pal.stars });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(4200, 32, 16), skyMat);
    sky.renderOrder = -10; sky.frustumCulled = false; root.add(sky);
    try {
      const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
      es.add(new THREE.Mesh(sky.geometry, skyMat));
      skyMat.uniforms.envCap.value = 1; w.envRT = pm.fromScene(es, 0, 1, 6000); pm.dispose(); skyMat.uniforms.envCap.value = 0;
    } catch (e) { w.envRT = null; }
    const sun = new THREE.DirectionalLight(U.col(pal.sun), pal.sunI);
    sun.castShadow = !!q.shadows;
    if (q.shadows) {
      const R = q.shadowR || 70, scm = sun.shadow.camera;
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize); scm.left = -R; scm.right = R; scm.top = R; scm.bottom = -R; scm.near = 20; scm.far = 520;
      sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
    }
    const hemi = new THREE.HemisphereLight(U.col(pal.hemiS), U.col(pal.hemiG), pal.hemiI * (Gf.pbr ? 0.38 : 1));
    root.add(sun, sun.target, hemi);
    w.fog = new THREE.Fog(U.col(pal.hor), pal.fogN, pal.fogF);
    w.sunAt = (x, z) => { const gx = Math.round(x / 2) * 2, gz = Math.round(z / 2) * 2; sun.target.position.set(gx, 0, gz); sun.position.set(gx + lightDir.x * 230, lightDir.y * 230, gz + lightDir.z * 230); };
    w.sunAt(0, 0);

    // ---------- Materialien und Netze ----------
    const em = pal.em, eW = new THREE.Color(1, 1, 1), po = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
    const add = (m, noRefl) => { if (m) { root.add(m); if (noRefl) w.noRefl.push(m); } return m; };
    add(B.road.mesh(Gf.road({ color: new THREE.Color(0.6, 0.6, 0.62) }, q.planar)), true);
    // Markierungen: stellenweise abgefahren
    add(B.mark.mesh(Gf.inject(Gf.mat(Object.assign({ vertexColors: true, roughness: 0.7, transparent: true, depthWrite: false }, po)), {
      key: 'mark', uniforms: { tDet: Gf.u.tDet }, fsPars: 'uniform sampler2D tDet;',
      color: 'float mkA = texture2D(tDet, vWPos.xz * 0.23).b, mkB = texture2D(tDet, vWPos.xz * 1.9).g; diffuseColor.rgb *= 0.74 + 0.36 * mkA; diffuseColor.a *= 0.35 + 0.65 * smoothstep(0.36, 0.56, mkA * 0.7 + mkB * 0.5);',
    }), false, true), true);
    const po2 = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    const gm = add(B.gut.mesh(Gf.mat(Object.assign({ map: Tx.fade(), color: U.col(0x1b1a18), transparent: true, opacity: 0.6, depthWrite: false, roughness: 0.55 }, po2)), false, true), true);
    if (gm) gm.renderOrder = 1;
    const dm = add(B.decal.mesh(Gf.mat(Object.assign({ map: dcl.tex, transparent: true, depthWrite: false, roughness: 0.7 }, po2)), false, true), true);
    if (dm) dm.renderOrder = 1;
    const tPave = Tx.pave(), tTown = Tx.town(), tShop = Tx.shop(), tBase = Tx.base(), tGlass = Tx.glassF(), tHall = Tx.hall(), tTiles = Tx.tiles(), NS = (v) => new THREE.Vector2(v, v);
    // Hauswand: Hausfarbe nur dort, wo Putz ist (Rot-Anteil der Glanz-Karte); Fenster, Rahmen und Türen behalten ihre Farbe
    const wallMat = (t, emI, rough) => Gf.inject(Gf.mat({ map: t.map, emissiveMap: t.e, emissive: eW, emissiveIntensity: emI, normalMap: t.n, normalScale: NS(1), roughnessMap: t.o, metalnessMap: t.o, roughness: 1, metalness: 1, envMapIntensity: 1.15, vertexColors: true }), {
      key: 'wall', uniforms: { uWet: Gf.u.uWet }, fsPars: 'uniform float uWet;',
      color: ['#ifdef USE_ROUGHNESSMAP', 'diffuseColor.rgb = mix(diffuseColor.rgb / max(vColor.rgb, vec3(0.02)), diffuseColor.rgb, texture2D(roughnessMap, vUv).r);', '#endif', 'diffuseColor.rgb *= 1.0 - 0.14 * uWet;'].join('\n'),
    });
    add(B.pave.mesh(Gf.inject(Gf.mat({ map: tPave.map, normalMap: tPave.n, normalScale: NS(0.8), vertexColors: true, roughness: 0.92 }), {
      key: 'pave', uniforms: { tDet: Gf.u.tDet, uWet: Gf.u.uWet }, fsPars: 'uniform sampler2D tDet; uniform float uWet;',
      color: 'float pvA = texture2D(tDet, vWPos.xz * 0.031).b, pvB = texture2D(tDet, vWPos.xz * 0.0057 + 0.4).g; diffuseColor.rgb *= (0.8 + 0.4 * pvA) * (0.9 + 0.25 * pvB) * mix(1.0, 0.62, uWet);',
      rough: 'roughnessFactor = mix(roughnessFactor, 0.42, uWet * 0.8);',
    })));
    add(B.kerb.mesh(Gf.mat({ map: Tx.kerb(), vertexColors: true, roughness: 0.8 })));
    add(B.ground.mesh(Gf.ground({})));
    add(B.gtop.mesh(Gf.ground(Object.assign({}, po))));
    add(B.plaster.mesh(wallMat(tTown, em * 1.5), true));
    add(B.base.mesh(wallMat(tBase, em * 1.5), true));
    add(B.shop.mesh(wallMat(tShop, em * 1.9), true));
    add(B.glass.mesh(Gf.mat({ map: tGlass.map, emissiveMap: tGlass.e, emissive: eW, emissiveIntensity: em * 1.5, normalMap: tGlass.n, normalScale: NS(1), roughnessMap: tGlass.o, metalnessMap: tGlass.o, roughness: 1, metalness: 1, envMapIntensity: 1.25, vertexColors: true }), true));
    add(B.hall.mesh(Gf.mat({ map: tHall.map, normalMap: tHall.n, normalScale: NS(1), vertexColors: true, roughness: 0.55, metalness: 0.35 }), true));
    add(B.tiles.mesh(Gf.mat({ map: tTiles.map, normalMap: tTiles.n, normalScale: NS(1), vertexColors: true, roughness: 0.82 }), true));
    add(B.misc.mesh(Gf.mat({ vertexColors: true, roughness: 0.75 }), true));
    add(B.label.mesh(Gf.mat({ map: lab.tex, emissiveMap: lab.tex, emissive: eW, emissiveIntensity: 0.04 + em * 0.9, roughness: 0.6 })));
    const sgM = Gf.mat({ map: Tx.signs(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, emissiveMap: Tx.signs(), emissive: eW, emissiveIntensity: em * 0.35 });
    add(B.sign.mesh(sgM, true));
    add(B.plate.mesh(Gf.mat({ map: plates.tex, side: THREE.DoubleSide, roughness: 0.5, emissiveMap: plates.tex, emissive: eW, emissiveIntensity: em * 0.35 })));
    add(B.deco.mesh(Gf.mat(Object.assign({ map: Tx.busmark(), transparent: true, depthWrite: false, roughness: 0.7 }, po)), false, true), true);
    const thin = add(B.thin.mesh(Gf.mat({ color: U.col(0x9fb8c8), vertexColors: true, transparent: true, opacity: 0.32, roughness: 0.08, side: THREE.DoubleSide, depthWrite: false }), false, false), true);
    if (thin) thin.renderOrder = 3;
    // Laub: wiegt sich leicht im Wind (auch der Schatten)
    const sway = { key: 'leaf', uniforms: { uTime: Gf.u.uTime }, vsPars: 'uniform float uTime;',
      vsPos: 'float swA = smoothstep(1.0, 9.0, position.y), swP = position.x * 0.31 + position.z * 0.27; transformed.x += (sin(uTime * 1.3 + swP) + 0.5 * sin(uTime * 2.9 + swP * 2.3)) * 0.06 * swA; transformed.z += cos(uTime * 1.1 + swP * 1.4) * 0.045 * swA;' };
    const lm = B.leaf.mesh(Gf.inject(Gf.mat({ map: Gf.tLeaves(), alphaTest: 0.42, vertexColors: true, roughness: 0.85, envMapIntensity: 0.6 }), sway), true);
    if (lm) { lm.customDepthMaterial = Gf.inject(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: Gf.tLeaves(), alphaTest: 0.42 }), Object.assign({}, sway, { key: 'leafD' })); add(lm); }
    add(B.street.mesh(Gf.mat({ map: stl.tex, emissiveMap: stl.tex, emissive: eW, emissiveIntensity: 0.03 + em * 0.3, roughness: 0.5 })));
    add(B.poster.mesh(Gf.mat({ map: Tx.posters(), emissiveMap: Tx.posters(), emissive: eW, emissiveIntensity: 0.06 + em * 0.9, roughness: 0.35 })));
    const wm = B.water.mesh(Gf.mat({ color: U.col(0x2f5a6a), roughness: 0.06, metalness: 0.1, normalMap: Gf.tWaterN(), normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.3 }), false, true);
    if (wm) { add(wm, true); w.waterN = Gf.tWaterN(); }
    if (w.lampOn) {
      const warm = U.col(0xffd9a0);
      add(B.glowL.mesh(new THREE.MeshBasicMaterial({ color: warm.clone().multiplyScalar(2 + em * 3), side: THREE.DoubleSide }), false, false));
      const pm2 = add(B.pool.mesh(new THREE.MeshBasicMaterial({ map: Tx.glow(), color: warm, transparent: true, opacity: 0.2 + em * 0.28, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }), false, false), true);
      if (pm2) pm2.renderOrder = 2;
    } else add(B.glowL.mesh(Gf.mat({ color: U.col(0xe9edf2), side: THREE.DoubleSide, roughness: 0.4 }), false, false));

    // ---------- Regen ----------
    if (pal.wet) {
      const n = q.rain || 600, pos = new Float32Array(n * 6), seed = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) seed[i] = rnd();
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: U.col(0xb9c8d8), transparent: true, opacity: 0.4, depthWrite: false }));
      rain.frustumCulled = false; rain.renderOrder = 5; add(rain, true);
      w.rain = (T, cx, cy, cz) => {
        for (let i = 0; i < n; i++) {
          const x = cx + (U.mod(seed[i * 3] * 44 - cx, 44) - 22) + 0, z = cz + (U.mod(seed[i * 3 + 2] * 44 - cz, 44) - 22), y = cy - 6 + U.mod(seed[i * 3 + 1] * 20 - T * 19, 20);
          pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z; pos[i * 6 + 3] = x + 0.06; pos[i * 6 + 4] = y + 0.75; pos[i * 6 + 5] = z + 0.03;
        }
        g.attributes.position.needsUpdate = true;
      };
    }
    w.sun = sun; w.sky = sky; w.skyMat = skyMat; w.lightDir = lightDir;
    w.update = function (T, cam) {
      Gf.u.uTime.value = T;
      if (w.waterN) w.waterN.offset.set(T * 0.012, T * 0.007);
      if (w.rain) w.rain(T, cam.x, cam.y, cam.z);
    };
    w.setWet = (v) => { Gf.u.uWet.value = v; };
    w.dispose = function () { U.disposeTree(root); if (w.envRT) w.envRT.dispose(); };
    return w;
  }

  SB.World = { create, palette, frame };
})();
