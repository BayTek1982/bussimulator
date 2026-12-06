/* STADTLINIE – Stadtplan von Auenbrück: Straßennetz, Häuserblöcke, Ampeln, Linien und Haltestellen */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U;
  const HW = 3.6, SW = 3, KERB = 0.14, FIL = 5, LANE = HW / 2, CYC = 30;
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];      // 0 Nord, 1 Ost, 2 Süd, 3 West
  const dirOf = (d) => (d[0] > 0.5 ? 1 : d[0] < -0.5 ? 3 : d[1] > 0.5 ? 2 : 0);
  const COLS = [110, 96, 120, 96, 130, 96, 110], ROWS = [100, 110, 96, 120, 96, 110];
  // S Stadion, M Museum, B Bahnhof, T Hochhäuser, K Klinik, R/H Wohnhäuser, A Altstadt, P Park, Z Marktplatz, E Einkaufszentrum, I Gewerbe, C Schule, D Betriebshof
  const TYPES = ['SSMBTKR', 'RAATTAR', 'RAPPZTA', 'HAPPEAI', 'HACAAII', 'HHRRIID'];
  const MERGE = [[0, 0, 1, 0], [2, 2, 3, 3]];

  const LINES = [
    { id: 'F', no: 'F', name: 'Fahrschule', dest: 'Einkaufszentrum', diff: 'Übung', info: 'Kurze Übungsfahrt mit Erklärungen – ohne Verkehr und ohne Zeitdruck.',
      nodes: [[6, 5], [6, 4], [5, 4], [4, 4]], stops: [[0, 0.5, 'Betriebshof'], [1, 0.5, 'Industriestraße'], [2, 0.5, 'Einkaufszentrum']] },
    { id: '1', no: '1', name: 'Innenstadtring', dest: 'Hauptbahnhof', diff: 'Leicht', info: 'Runde um den Stadtpark. Fast nur Linkskurven – ideal zum Einstieg.',
      nodes: [[4, 1], [3, 1], [2, 1], [2, 2], [2, 3], [2, 4], [3, 4], [4, 4], [5, 4], [5, 3], [5, 2], [5, 1], [4, 1], [3, 1]],
      stops: [[0, 0.55, 'Hauptbahnhof'], [2, 0.5, 'Brunnenstraße'], [3, 0.5, 'Stadtpark'], [5, 0.5, 'Schillerplatz'], [7, 0.5, 'Südtor'], [9, 0.5, 'Marktplatz'], [12, 0.55, 'Hauptbahnhof']] },
    { id: '5', no: '5', name: 'Quer durch die Stadt', dest: 'Stadion', diff: 'Mittel', info: 'Vom Betriebshof über Marktplatz und Bahnhof zum Stadion. Enge Rechtskurven!',
      nodes: [[6, 5], [6, 4], [5, 4], [4, 4], [4, 3], [4, 2], [4, 1], [3, 1], [2, 1], [1, 1], [0, 1], [0, 0], [1, 0], [2, 0]],
      stops: [[0, 0.5, 'Betriebshof'], [1, 0.5, 'Industriestraße'], [2, 0.5, 'Einkaufszentrum'], [4, 0.5, 'Marktplatz'], [6, 0.55, 'Hauptbahnhof'], [7, 0.5, 'Museum'], [8, 0.5, 'Lindenallee'], [11, 0.6, 'Stadion']] },
    { id: '9', no: '9', name: 'Große Runde', dest: 'Klinik', diff: 'Schwer', info: 'Lange Runde mit elf Haltestellen, Zone 30 an der Schule und knappem Fahrplan.',
      nodes: [[5, 0], [6, 0], [7, 0], [7, 1], [7, 2], [7, 3], [6, 3], [5, 3], [5, 4], [5, 5], [4, 5], [3, 5], [2, 5], [2, 4], [2, 3], [2, 2], [2, 1], [3, 1], [4, 1], [5, 1], [5, 0], [6, 0]],
      stops: [[0, 0.5, 'Klinik'], [3, 0.5, 'Ostring'], [5, 0.5, 'Gewerbepark'], [8, 0.5, 'Feuerwache'], [9, 0.5, 'Schwimmbad'], [11, 0.5, 'Schule'], [13, 0.5, 'Stadtpark Süd'], [15, 0.5, 'Parkstraße'], [16, 0.5, 'Theater'], [18, 0.5, 'Bankenviertel'], [20, 0.5, 'Klinik']] },
  ];

  // Übungen auf dem Betriebshof; Angaben in Metern ab der Nordwest-Ecke des Hofs: [nach Osten, nach Süden, Blickrichtung in Grad (0 = Süden, 90 = Osten, 180 = Norden)]
  const PARK = [
    { name: 'Vorwärts in die Parkbucht', text: 'Fahre vorwärts in die gelbe Bucht und halte gerade darin an.', start: [26, 88, 180], target: [31, 24, 180], gates: [], par: 45 },
    { name: 'Slalom', text: 'Fahre durch alle Tore und halte in der Bucht.', start: [22, 92, 180], target: [22, 12, 180], gates: [[27, 74], [17, 56], [27, 38]], par: 70 },
    { name: 'Rückwärts einparken', text: 'Fahre rückwärts (S oder ↓ halten) gerade in die Bucht hinter dir.', start: [30, 34, 180], target: [30, 78, 180], gates: [], par: 60 },
    { name: 'Enge Gasse', text: 'Die Tore sind schmal. Fahre langsam und nutze die Spiegel.', start: [20, 92, 180], target: [38, 12, 180], gates: [[20, 76, 3.6], [29, 58, 3.6], [38, 40, 3.6], [38, 28, 3.6]], par: 90 },
    { name: 'Wenden', text: 'Wende den Bus zwischen den Hütchen und stelle ihn in die Bucht – Blick nach Süden.', start: [18, 66, 180], target: [31, 62, 0], gates: [], box: [8, 34, 38, 90], par: 100 },
    { name: 'Rückwärts um die Ecke', text: 'Fahre an der Bucht vorbei und setze rückwärts um die Ecke hinein – Blick nach Osten.', start: [46, 84, 180], target: [22, 56, 90], gates: [], par: 120 },
  ];

  function sdRR(x, z, x0, z0, x1, z1, r) {
    const qx = Math.abs(x - (x0 + x1) / 2) - ((x1 - x0) / 2 - r), qz = Math.abs(z - (z0 + z1) / 2) - ((z1 - z0) / 2 - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
  }
  const find = (arr, v) => { if (v < arr[0] || v >= arr[arr.length - 1]) return -1; let i = 0; while (v >= arr[i + 1]) i++; return i; };

  // Kurve über eine Kreuzung: von Richtung d nach d2; a = Länge der Ein-/Ausfahrt, w = wie weit ausgeholt wird,
  // e = Abstand der Ausfahrt von der Mittellinie (ohne Angabe: Spurmitte)
  function turn(B, d, d2, a, w, n, e) {
    if (e == null) e = LANE;
    const r = [-d[1], d[0]], r2 = [-d2[1], d2[0]], Qx = B.x + LANE * r[0] + e * r2[0], Qz = B.z + LANE * r[1] + e * r2[1];
    const ax = Qx - d[0] * a, az = Qz - d[1] * a, bx = Qx + d2[0] * a, bz = Qz + d2[1] * a, cx = Qx + w * (d[0] - d2[0]), cz = Qz + w * (d[1] - d2[1]), out = [];
    for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * ax + 2 * u * t * cx + t * t * bx, u * u * az + 2 * u * t * cz + t * t * bz]); }
    return out;
  }

  function mkRoute(city, def) {
    const ns = def.nodes.map((p) => city.N(p[0], p[1])), raw = [], acc = [], turns = [], lights = [], stops = [];
    const push = (x, z) => {
      const l = raw.length;
      if (l) { const dd = Math.hypot(x - raw[l - 1][0], z - raw[l - 1][1]); if (dd < 0.02) return; acc.push(acc[l - 1] + dd); } else acc.push(0);
      raw.push([x, z]);
    };
    const sAt = (p) => { const l = raw.length - 1; return acc[l] + Math.hypot(p[0] - raw[l][0], p[1] - raw[l][1]); };
    for (let k = 0; k < ns.length - 1; k++) {
      const A = ns[k], B = ns[k + 1], Ln = Math.hypot(B.x - A.x, B.z - A.z), d = [(B.x - A.x) / Ln, (B.z - A.z) / Ln], r = [-d[1], d[0]];
      const lp = (t) => [A.x + d[0] * t + r[0] * LANE, A.z + d[1] * t + r[1] * LANE];
      if (k === 0) { const p = lp(14); push(p[0], p[1]); }
      for (const st of def.stops) if (st[0] === k) {
        const p = lp(st[1] * Ln), dir = dirOf(d);
        stops.push({ name: st[2], s: sAt(p), x: p[0], z: p[1], d, r, dir, sx: p[0] + r[0] * (LANE + 0.75), sz: p[1] + r[1] * (LANE + 0.75), key: dir + ':' + Math.round(p[0]) + ':' + Math.round(p[1]) });
      }
      if (k === ns.length - 2) { const p = lp(Ln - 14); push(p[0], p[1]); break; }
      if (B.sig) lights.push({ s: sAt(lp(Ln - 13.3)), node: B, axis: d[0] !== 0 ? 1 : 0 });
      const Cn = ns[k + 2], L2 = Math.hypot(Cn.x - B.x, Cn.z - B.z), d2 = [(Cn.x - B.x) / L2, (Cn.z - B.z) / L2], cr = d[0] * d2[1] - d[1] * d2[0];
      if (Math.abs(cr) < 0.5) continue;                    // geradeaus
      // Ein 12-Meter-Bus braucht Platz: rechts erst leicht ausholen, links durch die Kreuzungsmitte und erst danach in die Spur
      const pts = cr > 0 ? turn(B, d, d2, 9, 2.2, 14) : turn(B, d, d2, 9.5, -1.5, 14, 0.3);
      push(pts[0][0], pts[0][1]); turns.push({ s: acc[acc.length - 1], right: cr > 0, node: B });
      for (let i = 1; i < pts.length; i++) push(pts[i][0], pts[i][1]);
      if (cr < 0) { const pe = pts[pts.length - 1], r2 = [-d2[1], d2[0]]; push(pe[0] + d2[0] * 14 + r2[0] * (LANE - 0.3), pe[1] + d2[1] * 14 + r2[1] * (LANE - 0.3)); }
    }
    const len = acc[acc.length - 1], n = Math.floor(len) + 1, px = new Float32Array(n), pz = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++) {
      while (j < raw.length - 2 && acc[j + 1] < i) j++;
      const t = (i - acc[j]) / (acc[j + 1] - acc[j]);
      px[i] = raw[j][0] + (raw[j + 1][0] - raw[j][0]) * t; pz[i] = raw[j][1] + (raw[j + 1][1] - raw[j][1]) * t;
    }
    return {
      def, px, pz, n, len, stops, turns, lights,
      // nächster Punkt der Strecke; hint = zuletzt gefundene Stelle (−1 = überall suchen)
      nearest(x, z, hint) {
        let a = 0, b = n - 1, bi = 0, bd = 1e18;
        if (hint >= 0) { a = Math.max(0, hint - 25); b = Math.min(n - 1, hint + 70); }
        for (let i = a; i <= b; i++) { const dx = px[i] - x, dz = pz[i] - z, dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; bi = i; } }
        return bi;
      },
      at(s, o) {
        const i = U.clamp(Math.floor(s), 0, n - 2), t = U.clamp(s - i, 0, 1), dx = px[i + 1] - px[i], dz = pz[i + 1] - pz[i], l = Math.hypot(dx, dz) || 1;
        o.x = px[i] + dx * t; o.z = pz[i] + dz * t; o.hx = dx / l; o.hz = dz / l;
        return o;
      },
    };
  }

  function build() {
    const xs = [0], zs = [0];
    for (const c of COLS) xs.push(xs[xs.length - 1] + c);
    for (const r of ROWS) zs.push(zs[zs.length - 1] + r);
    const ox = xs[xs.length - 1] / 2, oz = zs[zs.length - 1] / 2;
    for (let i = 0; i < xs.length; i++) xs[i] -= ox;
    for (let i = 0; i < zs.length; i++) zs[i] -= oz;
    const NX = xs.length, NZ = zs.length, CX = NX - 1, CZ = NZ - 1;
    const gid = [];
    for (let j = 0; j < CZ; j++) { gid.push([]); for (let i = 0; i < CX; i++) gid[j].push(j * CX + i); }
    for (const m of MERGE) for (let j = m[1]; j <= m[3]; j++) for (let i = m[0]; i <= m[2]; i++) gid[j][i] = m[1] * CX + m[0];
    const g = (i, j) => (i < 0 || j < 0 || i >= CX || j >= CZ ? -1 : gid[j][i]);

    const nodes = [], edges = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) nodes.push({ id: j * NX + i, i, j, x: xs[i], z: zs[j], arm: [-1, -1, -1, -1], n: 0, sig: false, off: 0 });
    const N = (i, j) => nodes[j * NX + i];
    const link = (a, b, dir) => { a.arm[dir] = b.id; b.arm[(dir + 2) % 4] = a.id; a.n++; b.n++; edges.push({ a, b, dir, len: Math.hypot(b.x - a.x, b.z - a.z) }); };
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      if (i < NX - 1 && g(i, j - 1) !== g(i, j)) link(N(i, j), N(i + 1, j), 1);
      if (j < NZ - 1 && g(i - 1, j) !== g(i, j)) link(N(i, j), N(i, j + 1), 2);
    }
    for (const n of nodes) { n.sig = n.n >= 3; n.off = U.hash2(n.i * 7 + 3, n.j * 13 + 5) * CYC; n.corner = n.n === 2 && !((n.arm[0] >= 0 && n.arm[2] >= 0) || (n.arm[1] >= 0 && n.arm[3] >= 0)); }

    const blocks = [], byId = {}, cellBlock = [];
    for (let j = 0; j < CZ; j++) { cellBlock.push([]); for (let i = 0; i < CX; i++) {
      const id = gid[j][i]; let b = byId[id];
      if (!b) { b = byId[id] = { id, type: TYPES[j][i], ci0: i, cj0: j, ci1: i, cj1: j }; blocks.push(b); }
      b.ci1 = Math.max(b.ci1, i); b.cj1 = Math.max(b.cj1, j); cellBlock[j].push(b);
    } }
    for (const b of blocks) { b.x0 = xs[b.ci0] + HW; b.z0 = zs[b.cj0] + HW; b.x1 = xs[b.ci1 + 1] - HW; b.z1 = zs[b.cj1 + 1] - HW; b.yard = b.type === 'D'; }
    const outer = { x0: xs[0] - HW, z0: zs[0] - HW, x1: xs[NX - 1] + HW, z1: zs[NZ - 1] + HW, r: FIL + 2 * HW };
    const yard = blocks.find((b) => b.yard);
    const sch = blocks.find((b) => b.type === 'C');
    const zone30 = { x0: sch.x0 - 2 * HW - 1, z0: sch.z0 - 2 * HW - 1, x1: sch.x1 + 2 * HW + 1, z1: sch.z1 + 2 * HW + 1 };

    const city = { xs, zs, NX, NZ, nodes, edges, blocks, outer, yard, zone30, cols: [], N, PARK, LINES };
    // Tiefe im Gehweg/Block: > 0 = auf dem Gehweg oder im Block, < 0 = so weit ist der Bordstein entfernt
    city.depth = function (x, z) {
      const o = sdRR(x, z, outer.x0, outer.z0, outer.x1, outer.z1, outer.r);
      if (o > 0) return o;
      const ci = find(xs, x), cj = find(zs, z);
      if (ci < 0 || cj < 0) return o;
      const b = cellBlock[cj][ci];
      if (b.yard) return o;
      return Math.max(o, -sdRR(x, z, b.x0, b.z0, b.x1, b.z1, FIL));
    };
    city.limit = (x, z) => (x > zone30.x0 && x < zone30.x1 && z > zone30.z0 && z < zone30.z1 ? 30 : 50);
    // Ampel: 0 grün, 1 gelb, 2 rot, 3 rot-gelb; axis 0 = Nord-Süd, 1 = Ost-West
    city.sig = function (n, axis, T) {
      const u = U.mod(T + n.off - (axis ? CYC / 2 : 0), CYC);
      return u < 11 ? 0 : u < 13.5 ? 1 : u < 29 ? 2 : 3;
    };
    // Busvorrang: die Querrichtung bekommt früher Rot, wenn der Bus wartet
    city.prio = function (n, axis, T) {
      const u = U.mod(T + n.off - (axis ? CYC / 2 : 0), CYC);
      if (u >= 18 && u < 24) n.off += 24 - u;
    };
    city.nodeNear = function (x, z) {
      let bi = 0, bj = 0;
      for (let i = 1; i < NX; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[bi] - x)) bi = i;
      for (let j = 1; j < NZ; j++) if (Math.abs(zs[j] - z) < Math.abs(zs[bj] - z)) bj = j;
      const n = N(bi, bj);
      return n.n ? n : null;
    };
    city.routes = {}; city.stops = [];
    const seen = {};
    for (const def of LINES) {
      const rt = (city.routes[def.id] = mkRoute(city, def));
      for (const s of rt.stops) if (!seen[s.key]) { seen[s.key] = 1; city.stops.push(s); }
    }
    return city;
  }

  SB.City = { HW, SW, KERB, FIL, LANE, CYC, DIRS, dirOf, LINES, PARK, build, turn, sdRR };
})();
