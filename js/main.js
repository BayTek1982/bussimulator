/* STADTLINIE – Spielablauf: Linienfahrt, Fahrschule, Betriebshof, Regeln, Kameras, Menü */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U, Gf = SB.Gfx, C = SB.City, BusM = SB.Bus, Tr = SB.Traffic, A = SB.Audio, H = SB.Hud, Bld = SB.Geo.Bld;
  const $ = H.$, HWD = BusM.HWD, HW = C.HW, KB = C.HW - C.LANE;
  const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const QUAL = {
    hoch: { name: 'Hoch', tex: 1, pr: 1.6, shadows: true, shadowSize: 4096, shadowR: 95, post: 2, msaa: 4, pbr: true, planar: true, skyOct: 5, trees: 1, cars: 1, rain: 900 },
    mittel: { name: 'Mittel', tex: 0.5, pr: 1.2, shadows: true, shadowSize: 2048, shadowR: 80, post: 1, msaa: 4, pbr: true, planar: false, skyOct: 4, trees: 0.7, cars: 0.8, rain: 600 },
    niedrig: { name: 'Niedrig', tex: 0.5, pr: 1, shadows: false, shadowSize: 1024, shadowR: 60, post: 0, msaa: 0, pbr: false, planar: false, skyOct: 3, trees: 0.4, cars: 0.6, rain: 350 },
  };
  const TIMES = [['day', 'Tag'], ['dusk', 'Abend'], ['night', 'Nacht']], WEATHER = [['clear', 'Sonnig'], ['cloudy', 'Bewölkt'], ['rain', 'Regen']], DENS = [[0.4, 'Wenig'], [0.7, 'Normal'], [1, 'Viel']];
  const CLOCK0 = { day: 8 * 3600, dusk: 18.5 * 3600, night: 22 * 3600 };
  const CAMS = ['Verfolger', 'Fahrersitz', 'Tür-Kamera', 'Von oben'];
  const cfg = Object.assign({ q: TOUCH ? 'mittel' : 'hoch', vol: 0.7, speech: true, guide: true, time: 'day', weather: 'clear', traffic: 0.7, bus: 'solo', liv: 0, mode: 'linie', line: 'F', ex: 0, cam: 0 }, U.store.get('cfg', {}));
  if (!QUAL[cfg.q]) cfg.q = 'mittel';
  if (!BusM.TYPES[cfg.bus]) cfg.bus = 'solo';
  if (!C.LINES.some((l) => l.id === cfg.line)) cfg.line = 'F';
  const save = () => U.store.set('cfg', cfg);
  const best = U.store.get('best', {});
  const dbg = (SB.dbg = { auto: /[?&]auto/.test(location.search), warp: 1 });

  let renderer, scene, camera, post, city, world, dyn, bus, people, cars, sigs, guide, cones, bay, cols = [];
  let state = 'load', TM = 0, G = null, worldKey = '', busKey = '', tab = 'fahren', lastNow = 0, camYaw = 0, lookOff = 0, frame = 0;
  const keys = {}, inp = { steer: 0, gas: 0, brake: 0, drag: 0 }, tmp = { x: 0, z: 0, hx: 0, hz: 1 }, tmp2 = { x: 0, z: 0 }, dm = new THREE.Object3D(), GN = 24;
  const bp = new Float32Array(64), V3 = new THREE.Vector3(), RP = new THREE.Vector3(0, 0.02, 0), RN = new THREE.Vector3(0, 1, 0);
  const mir = { L: null, R: null, flip: 0, want: false };
  const rI = (n) => (Math.random() * n) | 0;
  const ground = (x, z) => (city.depth(x, z) > 0 ? C.KERB : 0);
  const cd = (key, sec) => { const t = G.cd[key]; if (t != null && TM - t < sec) return false; G.cd[key] = TM; return true; };
  const wKey = () => cfg.q + '|' + cfg.time + '|' + cfg.weather;
  const nCars = () => Math.round(46 * cfg.traffic * QUAL[cfg.q].cars);
  const starStr = (n) => (n == null || n < 0 ? '' : '★'.repeat(n) + '☆'.repeat(3 - n));

  // ---------- Aufbau ----------
  function init() {
    renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: cfg.q === 'niedrig', powerPreference: 'high-performance' });
    renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    post = SB.Post.create(renderer);
    U.maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    camera = new THREE.PerspectiveCamera(55, 1, 0.25, 6000);
    scene = new THREE.Scene(); scene.add(camera);
    city = C.build();
    mirrorsInit();
    resize(); buildWorld(); resize();
    bindInput(); bindMenu();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'drive') setState('pause'); });
    setState('menu');
    $('loading').classList.add('hide');
    requestAnimationFrame(loop);
  }
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUAL[cfg.q].pr));
    renderer.setSize(w, h, false); post.setSize();
    camera.aspect = w / h; camera.updateProjectionMatrix(); layoutMirrors();
  }
  function buildWorld() {
    const q = QUAL[cfg.q];
    if (world) { scene.remove(world.group); world.dispose(); }
    if (dyn) { scene.remove(dyn); U.disposeTree(dyn); bus = null; bay = null; }
    renderer.shadowMap.enabled = q.shadows; post.configure(q.post, q.msaa, q.planar); Gf.pbr = !!q.pbr; SB.Tex.setRes(q.tex || 1);
    world = SB.World.create(city, { time: cfg.time, weather: cfg.weather }, renderer, q);
    const lk = world.pal.look; for (const k in lk) if (k !== 'tint') post.look[k] = lk[k]; post.look.tint.fromArray(lk.tint);
    scene.add(world.group); scene.fog = world.fog; scene.environment = world.envRT ? world.envRT.texture : null;
    world.setWet(world.pal.wet ? 1 : 0);
    cols = city.cols.map((c) => ({ x: (c.x0 + c.x1) / 2, z: (c.z0 + c.z1) / 2, s: 0, c: 1, hl: (c.z1 - c.z0) / 2, hw: (c.x1 - c.x0) / 2 }));
    dyn = new THREE.Group(); scene.add(dyn);
    people = Tr.people(dyn, 200); people.ground = ground;
    sigs = Tr.signals(dyn, city, world); cars = Tr.cars(dyn, city, world, 46);
    // Pfeile, die den Linienweg zeigen
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute([-0.75, 0, -0.15, 0, 0, 0.65, 0, 0, 0.2, -0.75, 0, -0.6, 0.75, 0, -0.15, 0.75, 0, -0.6], 3)); gg.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2]);
    guide = new THREE.InstancedMesh(gg, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.95, 0.08), transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), GN);
    guide.frustumCulled = false; guide.count = 0; guide.renderOrder = 2; dyn.add(guide);
    // Hütchen für die Übungen
    const cg = U.merge([U.tint(U.xf(new THREE.CylinderGeometry(0.035, 0.15, 0.5, 10), 0, 0.28, 0), 0xf25a12), U.tint(U.box(0.36, 0.035, 0.36, 0, 0.018, 0), 0xd24a0c), U.tint(U.xf(new THREE.CylinderGeometry(0.078, 0.108, 0.12, 10), 0, 0.3, 0), 0xf4f4ee)], true);
    cones = new THREE.InstancedMesh(cg, Gf.mat({ vertexColors: true, roughness: 0.7 }), 110); cones.castShadow = true; cones.frustumCulled = false; cones.count = 0; dyn.add(cones);
    makeBus(); mirrorTargets();
    worldKey = wKey();
  }
  function makeBus() {
    if (bus) { dyn.remove(bus.group); bus.dispose(); }
    bus = BusM.create(cfg.bus, cfg.liv); dyn.add(bus.group); busKey = cfg.bus + cfg.liv; bus.lights = world.lampOn;
  }
  // Bus so auf die Linie stellen, dass die Vordertür bei sDoor steht; lat = Meter nach rechts aus der Spurmitte
  function placeOnRoute(rt, sDoor, lat) {
    const o = rt.at(Math.max(0, sDoor - bus.doorZ[0]), tmp);
    bus.place(o.x - o.hz * lat, o.z + o.hx * lat, Math.atan2(o.hx, o.hz));
    for (let k = 0, c; k < 12 && (c = cars.hit(BusM.obb(bus))); k++) cars.respawn(c, bus);
  }
  function spawnWalkers() {
    const bl = city.blocks.filter((b) => !b.yard), n = Math.round(48 * QUAL[cfg.q].trees);
    for (let i = 0; i < n; i++) {
      const b = bl[rI(bl.length)], a = 0.9 + Math.random() * 0.6, c = a + 3.2, cw = Math.random() < 0.5;
      const pts = [[b.x0 + c, b.z0 + a], [b.x1 - c, b.z0 + a], [b.x1 - a, b.z0 + c], [b.x1 - a, b.z1 - c], [b.x1 - c, b.z1 - a], [b.x0 + c, b.z1 - a], [b.x0 + a, b.z1 - c], [b.x0 + a, b.z0 + c]];
      const k0 = rI(8), st = cw ? 1 : 7; let k = (k0 + st) % 8; const t = Math.random();
      const p = people.add(U.lerp(pts[k0][0], pts[k][0], t), U.lerp(pts[k0][1], pts[k][1], t), 0); p.spd = 1.05 + Math.random() * 0.5;
      const next = () => { k = (k + st) % 8; people.go(p, pts[k][0], pts[k][1], next); };
      people.go(p, pts[k][0], pts[k][1], next);
    }
  }
  function waiting(st, n) {
    const arr = [];
    for (let k = 0; k < n; k++) {
      const sh = Math.random() < 0.55, a = sh ? -6.6 + Math.random() * 3.6 : -1.9 + Math.random() * 3.2, lat = KB + (sh ? 1.1 + Math.random() * 0.5 : 0.95 + Math.random() * 1.2);
      arr.push(people.add(st.x + st.d[0] * a + st.r[0] * lat, st.z + st.d[1] * a + st.r[1] * lat, Math.atan2(-st.r[0], -st.r[1]) + (Math.random() - 0.5) * 0.9));
    }
    return arr;
  }
  function showLineOnBus() {
    if (cfg.mode === 'linie') { const d = city.routes[cfg.line].def; bus.setDisplay(d.no, d.dest); }
    else if (cfg.mode === 'hof') bus.setDisplay('Ü', 'Betriebshof'); else bus.setDisplay('', 'Betriebsfahrt');
  }
  // Menü-Hintergrund: der gewählte Bus steht am Hauptbahnhof
  function attract() {
    G = null; people.clear(); spawnWalkers(); cones.count = 0; if (bay) bay.visible = false; guide.count = 0;
    const rt = city.routes['1'], st = rt.stops[0];
    cars.setCount(nCars(), st);
    placeOnRoute(rt, st.s, 0.17); bus.door = bus.doorT = 1; bus.blink = 0; bus.lights = world.lampOn; bus.setPax(9); showLineOnBus(); waiting(st, 5);
  }

  // ---------- Spielstart ----------
  function start() {
    A.init(); A.setVol(cfg.vol);
    if (worldKey !== wKey()) buildWorld(); else if (busKey !== cfg.bus + cfg.liv) makeBus();
    H.clearMsg(); H.hideCard(); H.tip(''); H.aid(false);
    people.clear(); spawnWalkers(); cones.count = 0; if (bay) bay.visible = false;
    G = { mode: cfg.mode, t: 0, score: 0, penSum: 0, pens: {}, res: [], mood: 80, pax: 0, comf: 15, phase: 'drive', si: 0, rs: 0, cd: {}, overT: 0, onKerb: false, kerbDrag: 0,
      sigN: null, sigSt: 0, sigD: 0, rlNode: null, rlDist: 0, limit: 50, route: null, school: false, bell: false, annT: 0, doorChk: false, ti: 0, carHit: 0, beepT: 0, moving: false,
      blYaw: 0, blPull: false, blOn: false, doneT: 0, offT: 0, wait: [], xq: [], xT: 0, xPend: 0, xi: 0 };
    bus.blink = 0; bus.lights = world.lampOn; bus.door = bus.doorT = 0; bus.setPax(0);
    if (G.mode === 'linie') startLine(cfg.line); else if (G.mode === 'hof') startHof(cfg.ex); else startFree();
    $('hud').className = G.mode + (G.school ? ' school' : '');
    camYaw = bus.yaw; lookOff = 0;
    setState('drive');
  }
  function startLine(id) {
    const rt = city.routes[id], def = rt.def, n = rt.stops.length;
    G.route = rt; G.school = id === 'F';
    cars.setCount(G.school ? 0 : nCars(), rt.stops[0]);
    bus.setDisplay(def.no, def.dest);
    placeOnRoute(rt, rt.stops[0].s, 0.17);
    G.rs = Math.floor(rt.stops[0].s - bus.doorZ[0]);
    G.wait = rt.stops.map((st, i) => waiting(st, i === n - 1 ? 0 : i === 0 ? 4 + rI(3) : 1 + rI(5)));
    const f = { 'Übung': 2, Leicht: 1.3, Mittel: 1.15, Schwer: 1 }[def.diff] || 1.2;
    G.arr = [0]; G.dep = [26];
    for (let i = 1; i < n; i++) {
      const a = rt.stops[i - 1].s, b = rt.stops[i].s, nL = rt.lights.filter((l) => l.s > a && l.s < b).length, nT = rt.turns.filter((l) => l.s > a && l.s < b).length;
      G.arr.push(G.dep[i - 1] + ((b - a) / 8 + nL * 7 + nT * 4 + 8) * f); G.dep.push(G.arr[i] + 16);
    }
    while (G.ti < rt.turns.length && rt.turns[G.ti].s < G.rs) G.ti++;
    H.put('hNo', def.no); H.put('hDest', def.dest); H.put('hSub', def.name);
    bus.door = bus.doorT = 1; beginExchange(0, true);
    say('Linie ' + (def.no === 'F' ? 'Fahrschule' : def.no) + ' Richtung ' + def.dest + '.');
  }
  function startFree() {
    const rt = city.routes['1'];
    cars.setCount(nCars(), rt.stops[0]);
    bus.setDisplay('', 'Betriebsfahrt'); placeOnRoute(rt, rt.stops[0].s, 0);
    H.put('hNo', '∞'); H.put('hDest', 'Freie Fahrt'); H.put('hSub', 'ohne Fahrplan');
    H.msg('Freie Fahrt – fahr, wohin du willst!', 'info', 4);
  }
  function startHof(i) {
    const ex = city.PARK[i], y = city.yard, t = bus.t, cOff = (t.L + t.fo - t.ro) / 2, len = t.L + t.fo + t.ro;
    const yaw = (ex.start[2] * Math.PI) / 180, ty = (ex.target[2] * Math.PI) / 180;
    cars.setCount(0, null);
    bus.setDisplay('Ü' + (i + 1), 'Betriebshof');
    bus.place(y.x0 + ex.start[0] - Math.sin(yaw) * cOff, y.z0 + ex.start[1] - Math.cos(yaw) * cOff, yaw);
    G.ex = ex; G.exi = i; G.hits = 0; G.inBay = 0;
    G.bay = { x: y.x0 + ex.target[0], z: y.z0 + ex.target[1], s: Math.sin(ty), c: Math.cos(ty), hl: len / 2 + 1.1, hw: HWD + 0.65 };
    G.gates = ex.gates.map((g) => ({ x: y.x0 + g[0], z: y.z0 + g[1], w: g[2] || 4.6, ok: false }));
    G.cones = [];
    const cone = (x, z) => G.cones.push({ x, z, down: false });
    for (const g of G.gates) { cone(g.x - g.w / 2, g.z); cone(g.x + g.w / 2, g.z); }
    const B = G.bay, bw = (a, l) => [B.x + B.s * a + B.c * l, B.z + B.c * a - B.s * l];
    for (const a of [-1, 1]) for (const l of [-1, 1]) { const p = bw(a * (B.hl + 0.1), l * (B.hw + 0.28)); cone(p[0], p[1]); }
    if (ex.box) {
      const [u0, v0, u1, v1] = ex.box;
      for (let u = u0; u <= u1 + 0.1; u += 5) { cone(y.x0 + u, y.z0 + v0); cone(y.x0 + u, y.z0 + v1); }
      for (let v = v0 + 5; v < v1 - 0.1; v += 5) { cone(y.x0 + u0, y.z0 + v); cone(y.x0 + u1, y.z0 + v); }
    }
    drawCones();
    // gelbe Bucht auf dem Boden
    if (bay) { dyn.remove(bay); bay.geometry.dispose(); bay.material.dispose(); }
    const Bq = new Bld(), yy = 0.03, col = [1, 1, 1], q = (a0, a1, l0, l1) => { const p0 = bw(a0, l0), p1 = bw(a0, l1), p2 = bw(a1, l1), p3 = bw(a1, l0); Bq.quad([p0[0], yy, p0[1]], [p1[0], yy, p1[1]], [p2[0], yy, p2[1]], [p3[0], yy, p3[1]], 0, 0, 1, 1, col, true); };
    q(-B.hl, B.hl, -B.hw, -B.hw + 0.16); q(-B.hl, B.hl, B.hw - 0.16, B.hw); q(-B.hl, -B.hl + 0.16, -B.hw, B.hw); q(B.hl - 0.16, B.hl, -B.hw, B.hw);
    q(B.hl - 2.4, B.hl - 2.24, -B.hw, B.hw);                       // Querstrich: hier ist vorn
    bay = Bq.mesh(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.1, 0.08), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), false, false);
    dyn.add(bay);
    H.put('hNo', 'Ü' + (i + 1)); H.put('hDest', ex.name); H.put('hSub', 'Betriebshof · Übung ' + (i + 1) + ' von ' + city.PARK.length);
    H.tip(ex.text + ' <i>Neu anfangen: <kbd>R</kbd></i>');
  }
  function drawCones() {
    G.cones.forEach((c, i) => {
      dm.position.set(c.x, c.down ? 0.12 : 0, c.z); dm.rotation.set(c.down ? 1.45 : 0, c.down ? c.x * 7 : 0, 0); dm.updateMatrix(); cones.setMatrixAt(i, dm.matrix);
    });
    dm.rotation.set(0, 0, 0);
    cones.count = G.cones.length; cones.instanceMatrix.needsUpdate = true;
  }

  // ---------- Haltestelle ----------
  function beginExchange(i, first) {
    const rt = G.route, last = i === rt.stops.length - 1;
    const out = first ? 0 : last ? G.pax : Math.min(G.pax, Math.round(G.pax * (0.2 + Math.random() * 0.4)));
    G.xq = []; for (let k = 0; k < out; k++) G.xq.push(null);
    if (!last) { for (const p of G.wait[i]) G.xq.push(p); G.wait[i] = []; }
    G.xT = 1; G.xPend = 0; G.xi = i; G.phase = 'exchange';
  }
  function exchange(dt) {
    const st = G.route.stops[G.xi];
    G.xT -= dt;
    if (G.xT <= 0 && G.xq.length) {
      const p = G.xq.shift(); G.xT = 0.5 + Math.random() * 0.4;
      if (!p) {                                             // aussteigen durch die hintere Tür
        G.pax--; bus.setPax(G.pax); A.step();
        const d = BusM.toWorld(bus, -HWD - 0.45, bus.doorZ[1], tmp), q = people.add(d.x, d.z, bus.yaw - Math.PI / 2); q.y = ground(d.x, d.z);
        const a0 = (d.x - st.x) * st.d[0] + (d.z - st.z) * st.d[1], lat = KB + 0.9 + Math.random() * 0.7, dir = Math.random() < 0.5 ? -1 : 1;
        const P = (a, l) => [st.x + st.d[0] * a + st.r[0] * l, st.z + st.d[1] * a + st.r[1] * l], q1 = P(a0 + dir * 1.3, lat), q2 = P(a0 + dir * (16 + Math.random() * 16), lat);
        people.go(q, q1[0], q1[1], () => people.go(q, q2[0], q2[1], () => people.remove(q), 1.4), 1.3);
      } else if (G.pax + G.xPend < bus.t.cap) {             // einsteigen durch die Vordertür
        G.xPend++;
        const d = BusM.toWorld(bus, -HWD - 0.3, bus.doorZ[0], tmp);
        people.go(p, d.x, d.z, (q) => { people.remove(q); G.xPend--; G.pax++; bus.setPax(G.pax); A.step(); }, 1.6);
      }
    }
    if (!G.xq.length && G.xPend === 0 && G.xT < -0.6) {
      if (G.xi === G.route.stops.length - 1) finish();
      else { G.phase = 'ready'; H.msg(G.xi === 0 ? 'Alle sind drin – Türen schließen (T)' : 'Fertig – Türen schließen (T)', 'info', 3.5); }
    }
  }
  // Wo steht die Vordertür zur Haltestelle? along = Meter hinter dem Schild, gap = Abstand der Türen zum Bordstein
  function stopPos(st, o) {
    const d1 = BusM.toWorld(bus, -HWD, bus.doorZ[0], tmp), x1 = d1.x - st.x, z1 = d1.z - st.z, d2 = BusM.toWorld(bus, -HWD, bus.doorZ[1], tmp2), x2 = d2.x - st.x, z2 = d2.z - st.z;
    o.along = x1 * st.d[0] + z1 * st.d[1]; o.g1 = KB - (x1 * st.r[0] + z1 * st.r[1]); o.g2 = KB - (x2 * st.r[0] + z2 * st.r[1]);
    o.cos = Math.sin(bus.yaw) * st.d[0] + Math.cos(bus.yaw) * st.d[1];
    return o;
  }
  const SP = {};
  function tryStop() {
    const rt = G.route, st = rt.stops[G.si], p = stopPos(st, SP);
    if (Math.abs(p.along) > 8 || p.g1 > 3.2 || p.g1 < -1.6 || p.cos < 0.9) { H.msg('Hier ist keine Haltestelle – Türen wieder schließen (T)', 'info', 3.5); return; }
    const gMax = Math.max(p.g1, p.g2), gMin = Math.min(p.g1, p.g2), delay = G.t - G.arr[G.si];
    const pos = 40 * (1 - U.clamp((Math.abs(p.along) - 0.6) / 5.4, 0, 1));
    const kerb = gMin < -0.05 ? 0 : 25 * (1 - U.clamp((gMax - 0.5) / 1.2, 0, 1));
    const punct = G.school ? 20 : 20 * (1 - U.clamp((delay - 20) / 100, 0, 1));
    const comf = U.clamp(G.comf, 0, 15), tot = Math.round(pos + kerb + punct + comf);
    G.score += tot; G.res.push({ name: st.name, pts: tot });
    G.mood = U.clamp(G.mood + (tot - 60) * 0.25, 0, 100);
    if (tot >= 85) A.good(); else A.ok2();
    H.card('<div class="cT">' + U.esc(st.name) + '</div><div class="cP">' + tot + '<small> von 100</small></div>' +
      [['Position', pos, 40], ['Bordstein', kerb, 25], ['Pünktlich', punct, 20], ['Sanft gefahren', comf, 15]].map(([n, v, m]) => '<div class="cR"><span>' + n + '</span><i><u style="width:' + Math.round((v / m) * 100) + '%"></u></i><b>' + Math.round(v) + '/' + m + '</b></div>').join(''), 7);
    beginExchange(G.si, false);
  }
  function depart() {
    G.phase = 'drive'; G.si++; G.bell = false; G.annT = 2.5; G.comf = 15; G.doorChk = false;
    if (bus.blink === -1) bus.blink = 0;
  }
  function missed() {
    const rt = G.route, st = rt.stops[G.si];
    penalty('Haltestelle ' + st.name + ' verpasst', 30); G.res.push({ name: st.name, pts: 0, missed: true });
    if (G.si === rt.stops.length - 1) finish(); else { G.si++; G.bell = false; G.annT = 1.5; }
  }
  function finish() { G.phase = 'done'; G.doneT = 1.8; }
  function announce() {
    const rt = G.route, st = rt.stops[G.si], last = G.si === rt.stops.length - 1;
    say('Nächster Halt: ' + st.name + (last ? '. Endstation. Bitte alle aussteigen.' : '.'));
  }
  function say(t) {
    if (!cfg.speech || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(t), v = speechSynthesis.getVoices().find((x) => /^de/i.test(x.lang));
      u.lang = 'de-DE'; if (v) u.voice = v; u.volume = Math.min(1, cfg.vol + 0.2); u.rate = 1.02; speechSynthesis.speak(u);
    } catch (e) { /* ohne Ansage weiter */ }
  }
  function penalty(text, pts, key, cool) {
    if (key && !cd(key, cool)) return;
    A.bad();
    if (G.mode !== 'linie') { H.msg(text, 'bad', 3); return; }
    G.penSum += pts; const p = G.pens[text] || (G.pens[text] = { n: 0, pts: 0 }); p.n++; p.pts += pts;
    G.mood = Math.max(0, G.mood - pts * 0.5);
    H.msg('−' + pts + '   ' + text, 'bad', 3.4);
  }

  // ---------- Fahren ----------
  function readInput() {
    let st = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0), gas = keys.KeyW || keys.ArrowUp ? 1 : 0, br = keys.KeyB ? 1 : keys.KeyS || keys.ArrowDown ? 0.6 : 0;
    const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
    if (gp && gp.connected) {
      const ax = gp.axes[0] || 0, b = (i) => (gp.buttons[i] ? gp.buttons[i].value : 0), pr = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      if (Math.abs(ax) > 0.12) st = -ax; gas = Math.max(gas, b(7)); br = Math.max(br, b(6));
      const now = [pr(0), pr(2), pr(1), pr(3), pr(9)], was = readInput.was || [];
      if (now[0] && !was[0]) toggleDoor(); if (now[1] && !was[1]) blink(1); if (now[2] && !was[2]) blink(-1); if (now[3] && !was[3]) nextCam(); if (now[4] && !was[4]) setState('pause');
      readInput.was = now;
    }
    if (G.phase === 'done') { st = 0; gas = 0; br = 0.6; }
    inp.steer = st; inp.gas = gas; inp.brake = br;
  }
  // Hilfsfahrer zum Testen und Zuschauen (Adresse mit ?auto)
  function autopilot() {
    const rt = G.route; if (!rt || G.phase === 'done') return;
    const av = Math.abs(bus.v), o = rt.at(Math.min(rt.len - 1, G.rs + 3.5 + av * 0.9), tmp), dx = o.x - bus.x, dz = o.z - bus.z;
    const ang = U.wrapPi(Math.atan2(dx, dz) - bus.yaw), del = Math.atan2(2 * bus.t.L * Math.sin(ang), Math.hypot(dx, dz));
    inp.steer = U.clamp((del * (1 + Math.pow(av / 11, 2))) / bus.t.steer, -1, 1);
    let vt = (G.limit / 3.6) * 0.92, hard = false;
    const fs = G.rs + bus.zF, tn = rt.turns[G.ti];
    if (tn) vt = Math.min(vt, Math.sqrt(16 + 2 * 1.1 * Math.max(0, tn.s - fs)));
    for (const t2 of rt.turns) if (fs > t2.s - 2 && fs < t2.s + 34) vt = Math.min(vt, 4.2);
    if (G.phase === 'drive') {
      const st = rt.stops[G.si], dS = st.s - (G.rs + bus.doorZ[0]);
      vt = Math.min(vt, Math.sqrt(2 * 1.0 * Math.max(0, dS - 0.15)));
      if (av < 0.05 && Math.abs(dS) < 2 && bus.doorT === 0) toggleDoor();
      if (tn && tn.s - fs < 40) { const w = tn.right ? -1 : 1; if (bus.blink !== w) { bus.blink = w; G.blYaw = bus.yaw; G.blPull = false; } }
    } else { vt = 0; if (G.phase === 'ready' && bus.doorT === 1) toggleDoor(); }
    if (G.sigN && G.sigSt >= 1 && G.sigD > -0.5) vt = Math.min(vt, Math.sqrt(2 * 1.3 * Math.max(0, G.sigD - 1.2)));
    for (let q = 1; q <= 15; q += 2) {                      // steht ein Auto auf dem Weg vor dem Bus?
      const o2 = rt.at(Math.min(rt.len - 1, fs + q), tmp);
      const rr = q <= 7 ? 2.9 : 2.3;                        // nah am Bus mehr Abstand: beim Abbiegen schwenkt die Busnase aus
      for (let i = 0; i < cars.count; i++) { const cr = cars.list[i]; if (cr.on && Math.hypot(cr.x - o2.x, cr.z - o2.z) < rr) vt = Math.min(vt, Math.max(0, q - 5) * 0.6); }
    }
    {                                                       // schwenkt der Bus auf seinem jetzigen Bogen gleich in ein Auto? Dann warten
      const kap = Math.tan(bus.steer) / bus.t.L, pb = { t: bus.t, x: 0, z: 0, yaw: 0 }; hard = false;
      for (let s = 1.5; s <= 7.5; s += 1.5) {
        pb.yaw = bus.yaw + kap * s;
        pb.x = Math.abs(kap) < 1e-3 ? bus.x + Math.sin(bus.yaw) * s : bus.x + (Math.cos(bus.yaw) - Math.cos(pb.yaw)) / kap;
        pb.z = Math.abs(kap) < 1e-3 ? bus.z + Math.cos(bus.yaw) * s : bus.z + (Math.sin(pb.yaw) - Math.sin(bus.yaw)) / kap;
        if (cars.hit(BusM.obb(pb))) { vt = Math.min(vt, Math.max(0, s - 3) * 0.6); hard = s <= 4.5; break; }
      }
    }
    inp.gas = bus.v < vt - 0.4 ? 1 : 0; inp.brake = bus.v > vt + 0.25 ? U.clamp((bus.v - vt) * 0.55, 0.2, 0.6) : vt < 0.05 ? 0.3 : 0;
    if (hard && bus.v > vt + 0.25) inp.brake = 1;           // Auto direkt im Schwenkbereich: kräftig bremsen
    if (bus.gear === 'R') { inp.gas = 1; inp.brake = 0; }
  }
  function collide(px, pz, pyaw) {
    const ob = BusM.obb(bus), t = bus.t, pts = [[-HWD, bus.zF], [HWD, bus.zF], [-HWD, bus.zR], [HWD, bus.zR], [-HWD + 0.1, t.L], [HWD - 0.1, t.L], [-HWD + 0.1, 0], [HWD - 0.1, 0]];
    let maxD = -99, wheel = false, hit = 0, car = null;
    for (let i = 0; i < 8; i++) { const p = BusM.toWorld(bus, pts[i][0], pts[i][1], tmp), d = city.depth(p.x, p.z); if (d > maxD) maxD = d; if (i >= 4 && d > 0.03) wheel = true; }
    if (maxD > 2.4) hit = 1;                              // die Busnase darf über den Gehweg schwenken, erst die Hauswand hält auf
    if (!hit) for (const c of cols) if (Math.abs(c.x - ob.x) < c.hw + 10 && Math.abs(c.z - ob.z) < c.hl + 10 && BusM.overlap(ob, c)) { hit = 1; break; }
    if (!hit && (car = cars.hit(ob))) hit = 2;
    if (hit) {
      const sp = Math.abs(bus.v);
      bus.x = px; bus.z = pz; bus.yaw = pyaw; bus.v = 0; bus.thr = 0;
      if (sp > 0.5 && car && dbg.hits) dbg.hits.push([Math.round(G.t), +(car.bw || 0).toFixed(1), +car.v.toFixed(1), Math.round(bus.x), Math.round(bus.z), +sp.toFixed(1), +bus.steer.toFixed(2)]);
      if (sp > 0.5 && cd('crash', 1.3)) { A.crash(); bus.bump = 0.05; G.comf -= 6; penalty(hit === 2 ? 'Zusammenstoß mit einem Auto' : 'Angestoßen', hit === 2 ? 20 : 12); }
      if (car) { car.stun = 2.5; G.carHit += 0.016; if (G.carHit > 2) { cars.respawn(car, bus); G.carHit = 0; } }
    } else G.carHit = 0;
    if (wheel) {
      G.kerbDrag = 0.5;
      if (!G.onKerb) { G.onKerb = true; bus.bump = 0.07; A.thump(); G.comf -= 3; if (Math.abs(bus.v) > 0.5 && G.mode !== 'hof') penalty('Bordstein überfahren', 6, 'kerb', 2.5); }
    } else { G.onKerb = false; G.kerbDrag = 0; }
  }
  function rules(dt) {
    const kmh = Math.abs(bus.v) * 3.6, y = city.yard, inYard = bus.x > y.x0 && bus.x < y.x1 && bus.z > y.z0 && bus.z < y.z1;
    G.limit = inYard ? 20 : city.limit(bus.x, bus.z); G.sigN = null;
    if (bus.blink === 1 || bus.blink === -1) {
      const tn = G.route ? G.route.turns[G.ti] : null, near = tn && tn.s - (G.rs + bus.zF) < 60;
      if (Math.abs(U.wrapPi(bus.yaw - G.blYaw)) > 0.95 && Math.abs(bus.steer) < 0.07) bus.blink = 0;
      else if (G.blPull && bus.v > 5.5 && Math.abs(bus.steer) < 0.05 && !near) bus.blink = 0;
    }
    if (G.mode === 'hof') return;
    if (kmh > G.limit + 6 && !inYard) { G.overT += dt; if (G.overT > 1.5) { penalty('Zu schnell – erlaubt sind ' + G.limit + ' km/h', 8); G.overT = -5; } } else G.overT = Math.min(G.overT, 0) + (G.overT < 0 ? dt : 0);
    // Ampel voraus
    const s = Math.sin(bus.yaw), c = Math.cos(bus.yaw), f = BusM.toWorld(bus, 0, bus.zF, tmp), k = C.dirOf([s, c]), d = C.DIRS[k], n = city.nodeNear(f.x, f.z);
    if (n && n.sig && s * d[0] + c * d[1] > 0.8 && n.arm[(k + 2) % 4] >= 0) {
      const dist = (n.x - f.x) * d[0] + (n.z - f.z) * d[1], lat = Math.abs((f.x - n.x) * d[1] - (f.z - n.z) * d[0]), axis = k % 2 === 0 ? 0 : 1, st = city.sig(n, axis, TM);
      if (lat < HW + 0.6) {
        if (dist > 12.3) { G.sigN = n; G.sigSt = st; G.sigD = dist - 13.1; }
        if (G.rlNode === n && G.rlDist > 12.3 && dist <= 12.3 && bus.v > 0.3 && st === 2) penalty('Rote Ampel überfahren', 25);
        if (dist > 12.3 && dist < 26 && Math.abs(bus.v) < 0.4 && st === 2) city.prio(n, axis, TM);
        G.rlNode = n; G.rlDist = dist;
      } else G.rlNode = null;
    } else G.rlNode = null;
    // Fahrgäste mögen es sanft
    if (bus.aLong < -3.3 && cd('brake', 2.5)) { G.comf -= 5; G.mood -= 6; if (G.pax > 0) H.msg('Vorsicht – so stark bremsen nur im Notfall!', 'bad'); }
    if (Math.abs(bus.aLat) > 2.7 && cd('lat', 2.5)) { G.comf -= 4; G.mood -= 5; H.msg('Zu schnell in der Kurve', 'bad'); }
    G.mood = U.clamp(G.mood + (kmh > 8 ? dt * 0.35 : 0), 0, 100);
  }
  function lineUpdate(dt) {
    const rt = G.route;
    G.t += dt;
    G.rs = rt.nearest(bus.x, bus.z, G.rs);
    const off = Math.hypot(rt.px[G.rs] - bus.x, rt.pz[G.rs] - bus.z), doorS = G.rs + bus.doorZ[0], frontS = G.rs + bus.zF;
    G.offT = off > 22 ? G.offT + dt : 0;
    if (G.phase === 'exchange') exchange(dt);
    else if (G.phase === 'ready') { if (bus.door < 0.03 && bus.doorT === 0) depart(); }
    else if (G.phase === 'drive') {
      const st = rt.stops[G.si];
      if (G.annT > 0) { G.annT -= dt; if (G.annT <= 0) announce(); }
      if (!G.bell && st.s - doorS < 120 && st.s - doorS > 10) { G.bell = true; A.bell(); }
      if (bus.door > 0.97 && !G.doorChk) { G.doorChk = true; tryStop(); }
      if (bus.door < 0.5) G.doorChk = false;
      if (G.phase === 'drive' && doorS > st.s + 32 && G.offT === 0) missed();
      while (G.ti < rt.turns.length && frontS > rt.turns[G.ti].s + 1) {
        const tn = rt.turns[G.ti++];
        if (bus.blink !== (tn.right ? -1 : 1) && bus.blink !== 2 && bus.v > 1) penalty('Blinker vergessen', 3);
      }
    }
  }
  function hofUpdate(dt) {
    const s = Math.sin(bus.yaw), c = Math.cos(bus.yaw), B = G.bay;
    if (G.phase !== 'drive') return;
    G.t += dt;
    let ch = false;
    for (const k of G.cones) {
      if (k.down) continue;
      const dx = k.x - bus.x, dz = k.z - bus.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < HWD + 0.13 && lz > bus.zR - 0.13 && lz < bus.zF + 0.13) { k.down = true; ch = true; G.hits++; A.thump(); H.msg('Hütchen umgefahren!', 'bad'); }
    }
    if (ch) drawCones();
    G.gates.forEach((g, i) => {
      if (g.ok) return;
      const dx = g.x - bus.x, dz = g.z - bus.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < 1.1 && lz > bus.zR && lz < bus.zF) { g.ok = true; A.ok2(); H.msg('Tor ' + G.gates.filter((q) => q.ok).length + ' von ' + G.gates.length, 'good'); }
    });
    let inside = s * B.s + c * B.c > 0.94;
    for (const [lx, lz] of [[-HWD, bus.zF], [HWD, bus.zF], [-HWD, bus.zR], [HWD, bus.zR]]) {
      const p = BusM.toWorld(bus, lx, lz, tmp), dx = p.x - B.x, dz = p.z - B.z;
      if (Math.abs(dx * B.s + dz * B.c) > B.hl || Math.abs(dx * B.c - dz * B.s) > B.hw) inside = false;
    }
    G.inside = inside;
    if (inside && Math.abs(bus.v) < 0.05 && G.gates.every((g) => g.ok)) { G.inBay += dt; if (G.inBay > 0.8) finish(); } else G.inBay = 0;
  }
  function sounds(dt) {
    if (bus.blink && bus.blinkOn !== G.blOn) A.tick(bus.blinkOn);
    G.blOn = bus.blinkOn;
    if (bus.gear === 'R' && Math.abs(bus.v) > 0.1) { G.beepT -= dt; if (G.beepT <= 0) { A.beep(); G.beepT = 0.75; } } else G.beepT = 0;
    if (Math.abs(bus.v) > 1) G.moving = true; else if (G.moving && bus.v === 0) { G.moving = false; A.hiss(0.45, 0.08); }
  }
  function drive(dt) {
    readInput(); if (dbg.auto) autopilot();
    const px = bus.x, pz = bus.z, pyaw = bus.yaw;
    inp.drag = G.kerbDrag;
    BusM.step(bus, inp, dt);
    collide(px, pz, pyaw);
    rules(dt);
    if (G.mode === 'linie') lineUpdate(dt); else if (G.mode === 'hof') hofUpdate(dt); else G.t += dt;
    sounds(dt);
    if (G.phase === 'done') { G.doneT -= dt; if (G.doneT <= 0) showResult(); }
  }

  // ---------- Tasten und Schalter ----------
  function toggleDoor() {
    if (state !== 'drive' || G.phase === 'done') return;
    if (Math.abs(bus.v) > 0.15) { H.msg('Erst anhalten, dann die Türen öffnen', 'info'); return; }
    if (G.phase === 'exchange') { H.msg('Bitte warten – es steigen noch Fahrgäste ein oder aus', 'info'); return; }
    bus.doorT = bus.doorT > 0.5 ? 0 : 1; A.door(bus.doorT > 0.5);
  }
  function blink(v) { if (state !== 'drive') return; bus.blink = bus.blink === v ? 0 : v; G.blYaw = bus.yaw; G.blPull = v === 1 && Math.abs(bus.v) < 0.8; A.click(); }
  function nextCam() { cfg.cam = (cfg.cam + 1) % CAMS.length; save(); camYaw = bus.yaw; H.msg('Kamera: ' + CAMS[cfg.cam], 'info', 1.4); }
  function reset() {
    if (state !== 'drive' || G.phase === 'exchange' || G.phase === 'done') return;
    if (G.mode === 'hof') { start(); return; }
    let rt = G.route, s = G.rs;
    if (!rt) { let bd = 1e9; for (const id in city.routes) { const r = city.routes[id], i = r.nearest(bus.x, bus.z, -1), d = Math.hypot(r.px[i] - bus.x, r.pz[i] - bus.z); if (d < bd) { bd = d; rt = r; s = i; } } }
    bus.door = bus.doorT = 0;
    placeOnRoute(rt, U.clamp(s, 2, rt.len - 3) + bus.doorZ[0], 0); camYaw = bus.yaw;
    if (G.route) { G.rs = rt.nearest(bus.x, bus.z, G.rs); penalty('Bus zurückgesetzt', 10); } else H.msg('Bus zurückgesetzt', 'info');
  }
  function bindInput() {
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const k = e.code;
      if (/^Arrow|Space/.test(k)) e.preventDefault();
      if (e.repeat) return;
      keys[k] = true;
      if (state === 'drive') {
        if (k === 'KeyT' || k === 'Space') toggleDoor();
        else if (k === 'KeyQ') blink(1); else if (k === 'KeyE') blink(-1); else if (k === 'KeyX') blink(2);
        else if (k === 'KeyC') nextCam(); else if (k === 'KeyR') reset();
        else if (k === 'KeyL') { bus.lights = !bus.lights; A.click(); }
        else if (k === 'KeyH') A.horn(true);
        else if (k === 'KeyP' || k === 'Escape') setState('pause');
        else if (/^Digit[1-4]$/.test(k)) { cfg.cam = +k.slice(5) - 1; save(); camYaw = bus.yaw; }
      } else if (state === 'pause' && (k === 'KeyP' || k === 'Escape')) setState('drive');
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'KeyH') A.horn(false); });
    window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; A.horn(false); });
    document.querySelectorAll('#touch [data-key]').forEach((b) => {
      const k = b.dataset.key, on = (e) => { e.preventDefault(); keys[k] = true; b.classList.add('on'); }, off = (e) => { e.preventDefault(); keys[k] = false; b.classList.remove('on'); };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    });
    document.querySelectorAll('#touch [data-act]').forEach((b) => b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); const a = b.dataset.act;
      if (a === 'door') toggleDoor(); else if (a === 'bl') blink(1); else if (a === 'br') blink(-1); else if (a === 'cam') nextCam(); else if (a === 'pause') setState('pause'); else if (a === 'reset') reset();
    }));
    $('c').addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---------- Kameras und Spiegel ----------
  function mirrorsInit() {
    const mk = (sx) => {
      const cam = new THREE.PerspectiveCamera(34, 0.6, 0.6, 700), grp = new THREE.Group(), pg = new THREE.PlaneGeometry(1, 1);
      const fr = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ color: 0x030405, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      const gl = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      cam.rotation.order = 'YXZ'; fr.renderOrder = 998; gl.renderOrder = 999; fr.frustumCulled = gl.frustumCulled = false; grp.add(fr, gl); grp.visible = false; camera.add(grp);
      return { sx, cam, grp, fr, gl, rt: null };
    };
    mir.L = mk(1); mir.R = mk(-1);
  }
  function mirrorTargets() {
    for (const m of [mir.L, mir.R]) {
      if (m.rt) m.rt.dispose();
      m.rt = new THREE.WebGLRenderTarget(208, 344, { type: post.on ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      m.rt.texture.repeat.x = -1; m.rt.texture.offset.x = 1; m.gl.material.map = m.rt.texture; m.gl.material.needsUpdate = true;
    }
  }
  function layoutMirrors() {
    if (!mir.L) return;
    const hh = Math.tan((camera.fov * Math.PI) / 360), hw = hh * camera.aspect, mh = hh * 0.6, mw = Math.min(mh * 0.6, hw * 0.3);
    for (const m of [mir.L, mir.R]) {
      m.grp.position.set(-m.sx * (hw - mw / 2 - hh * 0.05), hh * 0.22, -1);
      m.gl.scale.set(mw, mh, 1); m.fr.scale.set(mw + hh * 0.035, mh + hh * 0.035, 1);
    }
  }
  function renderMirrors() {
    const m = (mir.flip ^= 1) ? mir.L : mir.R, p = BusM.toWorld(bus, m.sx * (HWD + 0.36), bus.zF - 0.15, tmp);
    m.cam.position.set(p.x, 2.25 + bus.bump, p.z); m.cam.rotation.set(-0.1, bus.yaw - m.sx * 0.075, 0);
    m.cam.aspect = m.gl.scale.x / m.gl.scale.y; m.cam.updateProjectionMatrix(); m.cam.updateMatrixWorld();
    mir.L.grp.visible = mir.R.grp.visible = false; guide.visible = false;
    renderer.setRenderTarget(m.rt); renderer.render(scene, m.cam); renderer.setRenderTarget(null);
    mir.L.grp.visible = mir.R.grp.visible = true; guide.visible = true;
  }
  function cam(dt) {
    const s = Math.sin(bus.yaw), c = Math.cos(bus.yaw), mid = bus.t.L * 0.5 + 0.4, cx = bus.x + s * mid, cz = bus.z + c * mid;
    let fov = 55; mir.want = false; camera.up.set(0, 1, 0);
    if (dbg.free) {                                        // feste Kamera für Nahaufnahmen beim Prüfen
      const f = dbg.free; camera.position.set(f.pos[0], f.pos[1], f.pos[2]); camera.lookAt(f.look[0], f.look[1], f.look[2]); fov = f.fov || 50;
    } else if (state === 'menu' || state === 'load') {
      const a = Math.sin(TM * 0.11), wide = camera.aspect > 1.25;
      camera.position.set(cx + s * (15 + 4 * a) + c * (3.4 + 1.1 * Math.cos(TM * 0.07)), 2.5 + 0.9 * a, cz + c * (15 + 4 * a) - s * (3.4 + 1.1 * Math.cos(TM * 0.07)));
      V3.set(cx + s * 1.5, 1.75, cz + c * 1.5);
      if (wide) { V3.x -= c * 4.6; V3.z += s * 4.6; }
      camera.lookAt(V3); fov = 46;
    } else if (cfg.cam === 1) {
      const e = bus.eye, p = BusM.toWorld(bus, e.x, e.z, tmp);
      lookOff = U.damp(lookOff, bus.steer * 0.5, 4, dt);
      camera.position.set(p.x, e.y + bus.bump, p.z); camera.rotation.set(-0.07 + bus.pitch * 0.6, bus.yaw + Math.PI + lookOff, 0, 'YXZ'); fov = 64; mir.want = true;
    } else if (cfg.cam === 2) {
      const p = BusM.toWorld(bus, -HWD - 2.5, bus.zF + 2.8, tmp); camera.position.set(p.x, 2.6, p.z);
      const q = BusM.toWorld(bus, -HWD - 0.3, bus.t.L * 0.5, tmp); camera.lookAt(q.x, 0.7, q.z); fov = 58;
    } else if (cfg.cam === 3) {
      camera.up.set(s, 0, c); camera.position.set(cx + s * 7, 60, cz + c * 7); camera.lookAt(cx + s * 7, 0, cz + c * 7); fov = 48;
    } else {
      camYaw += U.wrapPi(bus.yaw - camYaw) * (1 - Math.exp(-3 * dt));
      const dist = 12.5 + bus.t.L * 0.45, sy = Math.sin(camYaw), cy = Math.cos(camYaw);
      camera.position.set(cx - sy * dist, 6.1, cz - cy * dist); camera.lookAt(cx + s * 4, 1.7, cz + c * 4);
    }
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); layoutMirrors(); }
    mir.L.grp.visible = mir.R.grp.visible = mir.want;
    bus.cockpit(mir.want);
    post.look.mb = mir.want ? 0 : 0.2;
  }
  function guideUpdate() {
    const on = cfg.guide && state === 'drive' && G && G.route && G.phase !== 'done';
    if (!on) { guide.count = 0; return; }
    const rt = G.route, s0 = Math.ceil((G.rs + bus.zF + 5) / 7) * 7; let n = 0;
    for (let k = 0; k < GN; k++) {
      const s = s0 + k * 7; if (s >= rt.len - 1) break;
      rt.at(s, tmp); dm.position.set(tmp.x, 0.05, tmp.z); dm.rotation.set(0, Math.atan2(tmp.hx, tmp.hz), 0); dm.updateMatrix(); guide.setMatrixAt(n++, dm.matrix);
    }
    guide.count = n; guide.instanceMatrix.needsUpdate = true;
  }

  // ---------- Anzeige ----------
  function tips() {
    if (!G.school || G.mode !== 'linie') return;
    const rt = G.route, st = rt.stops[Math.min(G.si, rt.stops.length - 1)], v = Math.abs(bus.v), kmh = v * 3.6, dS = st.s - (G.rs + bus.doorZ[0]), tn = rt.turns[G.ti], dT = tn ? tn.s - (G.rs + bus.zF) : 999;
    let t;
    if (G.phase === 'done') t = '<b>Geschafft!</b> Du hast die Fahrschule beendet.';
    else if (G.phase === 'exchange') t = G.xi === 0 ? '<b>Willkommen in der Fahrschule!</b> Deine Fahrgäste steigen gerade ein. Warte, bis alle im Bus sind.' : '<b>Gut gemacht!</b> Die Fahrgäste steigen aus und ein. Warte kurz.';
    else if (G.phase === 'ready') t = 'Alle sind drin. Schließe die Türen mit <kbd>T</kbd>.';
    else if (bus.door > 0.02) t = 'Die Türen sind offen – so fährt der Bus nicht los. Schließe sie mit <kbd>T</kbd>.';
    else if (G.offT > 2) t = 'Du hast die Linie verlassen. Mit <kbd>R</kbd> kommst du zurück auf die Strecke.';
    else if (G.sigN && G.sigSt >= 1 && G.sigD < 50 && G.sigD > 0) t = 'Die Ampel zeigt <b>Rot</b>. Bremse sanft mit <kbd>S</kbd> und halte vor der weißen Linie.';
    else if (dS <= 14 && dS > -8) t = v > 0.3 ? 'Halte so an, dass die <b>Vordertür am H-Schild</b> steht – dicht am Bordstein. Die Anzeige unten hilft dir.' : 'Der Bus steht. Öffne die Türen mit <kbd>T</kbd>.';
    else if (dS < 95 && dS > 14) t = 'Gleich kommt die Haltestelle. Blinke rechts mit <kbd>E</kbd> und bremse sanft mit <kbd>S</kbd>.';
    else if (dT < 75) t = 'Gleich geht es nach <b>' + (tn.right ? 'rechts' : 'links') + '</b>. Blinke mit <kbd>' + (tn.right ? 'E' : 'Q') + '</kbd> und fahre langsam durch die Kurve – höchstens 20 km/h.';
    else if (v < 0.5) t = 'Blinke links mit <kbd>Q</kbd> und gib Gas mit <kbd>W</kbd>. Gelenkt wird mit <kbd>A</kbd> und <kbd>D</kbd>.';
    else if (kmh > G.limit + 2) t = 'Du bist zu schnell – erlaubt sind <b>' + G.limit + ' km/h</b>. Nimm den Fuß vom Gas.';
    else t = 'Bleib auf deiner Spur und folge den gelben Pfeilen. Erlaubt sind ' + G.limit + ' km/h.';
    H.tip(t);
  }
  function hud() {
    const kmh = Math.abs(bus.v) * 3.6, rt = G.route;
    H.put('hSpeed', String(Math.round(kmh))); H.put('hLimit', String(G.limit));
    H.cls('hSpeedBox', 'over', G.mode !== 'hof' && kmh > G.limit + 3);
    H.put('hGear', bus.gear); H.cls('hGear', 'rev', bus.gear === 'R');
    H.cls('bL', 'on', bus.blinkOn && (bus.blink === 1 || bus.blink === 2)); H.cls('bR', 'on', bus.blinkOn && (bus.blink === -1 || bus.blink === 2));
    H.cls('hDoor', 'on', bus.door > 0.05); H.cls('hLight', 'on', bus.lights);
    H.show('hSig', !!G.sigN);
    if (G.sigN) { H.cls('sR', 'on', G.sigSt >= 2); H.cls('sY', 'on', G.sigSt === 1 || G.sigSt === 3); H.cls('sG', 'on', G.sigSt === 0); H.put('hSigD', Math.max(0, Math.round(G.sigD)) + ' m'); }
    H.put('hClock', H.clock(CLOCK0[cfg.time] + G.t));
    let aid = false;
    if (G.mode === 'linie') {
      const last = rt.stops.length - 1, i = G.phase === 'drive' ? G.si : G.xi, st = rt.stops[Math.min(i, last)], dS = st.s - (G.rs + bus.doorZ[0]);
      H.put('hNextLab', G.phase === 'drive' ? (G.si === last ? 'Endstation' : 'Nächster Halt') : 'Haltestelle');
      H.put('hStop', st.name);
      H.put('hDist', G.phase !== 'drive' ? 'Fahrgastwechsel' : dS > 100 ? 'in ' + Math.round(dS / 10) * 10 + ' m' : dS > 3 ? 'in ' + Math.round(dS) + ' m' : 'angekommen');
      let sc, cl = '';
      if (G.school) sc = 'ohne Zeitdruck';
      else if (G.phase !== 'drive') { const w = G.dep[G.xi] - G.t; sc = w > 0 ? 'Abfahrt in ' + H.mmss(w) : 'Abfahrt jetzt'; }
      else { const d = G.t - G.arr[G.si]; sc = d <= 0 ? 'noch ' + H.mmss(-d) : d <= 20 ? 'pünktlich' : '+' + H.mmss(d) + ' zu spät'; cl = d > 20 ? 'late' : ''; }
      H.put('hSched', sc); H.cls('hSched', 'late', cl === 'late');
      const tn = rt.turns[G.ti], dT = tn ? tn.s - (G.rs + bus.zF) : 999, showT = G.phase === 'drive' && dT < 160 && dT > -3;
      H.show('hTurn', showT);
      if (showT) { H.put('hArrow', tn.right ? '↱' : '↰'); H.put('hTurnD', (dT > 12 ? 'in ' + Math.round(dT / 5) * 5 + ' m ' : 'jetzt ') + (tn.right ? 'rechts' : 'links')); H.cls('hTurn', 'blk', bus.blink !== (tn.right ? -1 : 1) && dT < 45); }
      H.put('hScore', String(G.score - G.penSum)); H.put('hPax', G.pax + ' / ' + bus.t.cap);
      H.put('hFace', G.mood >= 75 ? '😀' : G.mood >= 50 ? '🙂' : G.mood >= 25 ? '😐' : '😠');
      const mw = Math.round(G.mood / 2) * 2; if (hud.mw !== mw) { hud.mw = mw; $('hMood').style.width = mw + '%'; }
      if (G.phase === 'drive' && dS < 32 && dS > -12 && kmh < 38 && G.offT === 0) { const p = stopPos(st, SP); if (p.cos > 0.8) { aid = true; H.aid(true, p.along, Math.min(p.g1, p.g2) < 0 ? -1 : Math.max(p.g1, p.g2)); } }
    } else if (G.mode === 'hof') {
      const done = G.gates.filter((g) => g.ok).length;
      H.put('hNextLab', 'Übung'); H.put('hStop', G.inside ? 'In der Bucht – anhalten!' : G.gates.length && done < G.gates.length ? 'Tor ' + (done + 1) + ' von ' + G.gates.length : 'Zur gelben Bucht');
      H.put('hDist', 'Zeit ' + H.mmss(G.t) + ' / ' + H.mmss(G.ex.par)); H.put('hSched', 'Hütchen: ' + G.hits); H.cls('hSched', 'late', G.hits > 0); H.show('hTurn', false);
    }
    if (!aid) H.aid(false);
    tips();
    if (frame % 2 === 0) H.map({ city, x: bus.x, z: bus.z, yaw: bus.yaw, route: rt, s: G.rs, next: G.mode === 'linie' ? (G.phase === 'drive' ? G.si : G.xi + 1) : -1, cars: G.mode === 'hof' ? null : cars, len: bus.t.L + bus.t.fo + bus.t.ro, scale: G.mode === 'hof' ? 2.2 : 0.8, extra: G.mode === 'hof' ? mapHof : null });
  }
  function mapHof(g) {
    const B = G.bay;
    g.save(); g.translate(B.x, B.z); g.rotate(-Math.atan2(B.s, B.c)); g.strokeStyle = '#ffb300'; g.lineWidth = 0.5; g.strokeRect(-B.hw, -B.hl, B.hw * 2, B.hl * 2); g.restore();
    for (const k of G.cones) { g.beginPath(); g.arc(k.x, k.z, 0.55, 0, 6.283); g.fillStyle = k.down ? '#6b3a22' : '#ff6a1a'; g.fill(); }
  }

  // ---------- Ergebnis ----------
  function showResult() {
    let h = '', stars = 0, key = '';
    if (G.mode === 'linie') {
      const rt = G.route, def = rt.def, max = (rt.stops.length - 1) * 100, tot = Math.max(0, G.score - G.penSum), pct = tot / max;
      stars = pct >= 0.85 ? 3 : pct >= 0.65 ? 2 : pct >= 0.4 ? 1 : 0; key = 'L' + def.id;
      const pk = Object.keys(G.pens);
      h = '<h2>' + (def.id === 'F' ? 'Fahrschule bestanden!' : 'Linie ' + def.no + ' – Endstation erreicht!') + '</h2><div class="stars">' + starStr(stars) + '</div>' +
        '<div class="bigN">' + tot + '<small> von ' + max + ' Punkten</small></div>' +
        '<div class="cols"><div><h4>Haltestellen</h4>' + G.res.map((r) => '<div class="rr"><span>' + U.esc(r.name) + '</span><b class="' + (r.missed ? 'bad' : '') + '">' + (r.missed ? 'verpasst' : r.pts) + '</b></div>').join('') + '</div>' +
        '<div><h4>Abzüge</h4>' + (pk.length ? pk.map((k) => '<div class="rr"><span>' + U.esc(k) + (G.pens[k].n > 1 ? ' ×' + G.pens[k].n : '') + '</span><b class="bad">−' + G.pens[k].pts + '</b></div>').join('') : '<div class="rr"><span>Keine – fehlerfrei gefahren!</span><b></b></div>') +
        '<h4>Fahrgäste</h4><div class="rr"><span>Laune am Ende</span><b>' + (G.mood >= 75 ? '😀' : G.mood >= 50 ? '🙂' : G.mood >= 25 ? '😐' : '😠') + ' ' + Math.round(G.mood) + ' %</b></div>' +
        (G.school ? '' : '<div class="rr"><span>Ankunft</span><b>' + (G.t - G.arr[G.arr.length - 1] <= 20 ? 'pünktlich' : '+' + H.mmss(G.t - G.arr[G.arr.length - 1])) + '</b></div>') + '</div></div>';
      if (def.id === 'F' && stars >= 1) h += '<p class="hint">Jetzt bist du bereit für die Linie 1 – den Innenstadtring.</p>';
    } else {
      const ex = G.ex; stars = G.t <= ex.par && G.hits === 0 ? 3 : G.t <= ex.par * 1.6 && G.hits <= 1 ? 2 : 1; key = 'H' + G.exi;
      h = '<h2>Übung geschafft!</h2><div class="stars">' + starStr(stars) + '</div><div class="bigN">' + H.mmss(G.t) + '<small> Minuten</small></div>' +
        '<div class="cols one"><div><div class="rr"><span>' + U.esc(ex.name) + '</span><b></b></div><div class="rr"><span>Zeit für drei Sterne</span><b>' + H.mmss(ex.par) + '</b></div><div class="rr"><span>Hütchen umgefahren</span><b class="' + (G.hits ? 'bad' : '') + '">' + G.hits + '</b></div></div></div>';
    }
    const b = best[key], val = G.mode === 'linie' ? Math.max(0, G.score - G.penSum) : -G.t;
    if (!b || stars > b.stars || (stars === b.stars && val > b.val)) { best[key] = { stars, val }; U.store.set('best', best); h += '<p class="hint">Neue Bestleistung!</p>'; }
    const nextEx = G.mode === 'hof' && G.exi < city.PARK.length - 1, nextLine = G.mode === 'linie' && G.route.def.id === 'F';
    h += '<div class="btns"><button id="rAgain">Nochmal</button>' + (nextEx ? '<button id="rNext" class="pri">Nächste Übung ▶</button>' : nextLine ? '<button id="rNext" class="pri">Linie 1 fahren ▶</button>' : '') + '<button id="rMenu"' + (nextEx || nextLine ? '' : ' class="pri"') + '>Zum Menü</button></div>';
    $('resBody').innerHTML = h;
    $('rAgain').onclick = () => { A.click(); start(); };
    $('rMenu').onclick = () => { A.click(); setState('menu'); };
    if ($('rNext')) $('rNext').onclick = () => { A.click(); if (nextEx) cfg.ex = G.exi + 1; else { cfg.mode = 'linie'; cfg.line = '1'; } save(); start(); };
    if (stars >= 2) A.good(); else A.ok2();
    setState('result');
  }

  // ---------- Menü ----------
  function seg(key, opts) { return '<div class="seg">' + opts.map(([v, lab]) => '<button data-k="' + key + '" data-v="' + v + '" class="' + (String(cfg[key]) === String(v) ? 'on' : '') + '">' + lab + '</button>').join('') + '</div>'; }
  function tabHtml() {
    if (tab === 'fahren') {
      const line = (d) => '<button class="card line' + (cfg.mode === 'linie' && cfg.line === d.id ? ' on' : '') + '" data-act="line" data-v="' + d.id + '"><span class="no">' + d.no + '</span><span class="ct"><b>' + d.name + '</b><i>' + d.diff + ' · ' + d.stops.length + ' Haltestellen · Ziel: ' + d.dest + '</i><em>' + d.info + '</em></span><span class="st">' + starStr(best['L' + d.id] ? best['L' + d.id].stars : -1) + '</span></button>';
      return '<h3>Linienfahrt</h3>' + C.LINES.map(line).join('') +
        '<h3>Übungen auf dem Betriebshof</h3><div class="grid">' + C.PARK.map((p, i) => '<button class="card ex' + (cfg.mode === 'hof' && cfg.ex === i ? ' on' : '') + '" data-act="ex" data-v="' + i + '"><b>' + (i + 1) + '. ' + p.name + '</b><span class="st">' + starStr(best['H' + i] ? best['H' + i].stars : -1) + '</span></button>').join('') + '</div>' +
        '<h3>Ohne Regeln</h3><button class="card line' + (cfg.mode === 'frei' ? ' on' : '') + '" data-act="frei"><span class="no">∞</span><span class="ct"><b>Freie Fahrt</b><em>Fahr einfach durch Auenbrück – ohne Fahrplan und ohne Punkte.</em></span></button>';
    }
    if (tab === 'bus') {
      return '<h3>Bus</h3>' + Object.values(BusM.TYPES).map((t) => '<button class="card line' + (cfg.bus === t.id ? ' on' : '') + '" data-k="bus" data-v="' + t.id + '"><span class="no sm">' + t.len + '</span><span class="ct"><b>' + t.name + '</b><i>' + t.cap + ' Fahrgäste</i><em>' + t.info + '</em></span></button>').join('') +
        '<h3>Farbe</h3><div class="sw">' + BusM.LIV.map((l, i) => '<button data-k="liv" data-v="' + i + '" class="' + (cfg.liv === i ? 'on' : '') + '" title="' + l.name + '"><i style="background:#' + l.c.toString(16).padStart(6, '0') + '"></i><span>' + l.name + '</span></button>').join('') + '</div>';
    }
    if (tab === 'welt') return '<h3>Tageszeit</h3>' + seg('time', TIMES) + '<h3>Wetter</h3>' + seg('weather', WEATHER) + '<h3>Verkehr</h3>' + seg('traffic', DENS) + '<p class="hint">Abends und nachts schaltet der Bus sein Licht ein. Bei Regen ist die Sicht schlechter.</p>';
    if (tab === 'opt') {
      return '<h3>Grafik</h3>' + seg('q', Object.keys(QUAL).map((k) => [k, QUAL[k].name])) + '<p class="hint">Ruckelt das Spiel? Dann eine Stufe niedriger wählen.</p>' +
        '<h3>Lautstärke</h3><input id="vol" type="range" min="0" max="1" step="0.05" value="' + cfg.vol + '">' +
        '<h3>Haltestellen-Ansagen</h3>' + seg('speech', [[true, 'An'], [false, 'Aus']]) + '<h3>Gelbe Pfeile auf der Straße</h3>' + seg('guide', [[true, 'An'], [false, 'Aus']]);
    }
    const K = (k, t) => '<div class="kr"><span>' + k.split(' ').map((x) => (x === 'oder' ? ' oder ' : '<kbd>' + x + '</kbd>')).join('') + '</span><em>' + t + '</em></div>';
    return '<h3>Steuerung</h3>' + K('W oder ↑', 'Gas geben') + K('S oder ↓', 'Bremsen · im Stand neu drücken: rückwärts') + K('A D oder ← →', 'Lenken') + K('T oder Leertaste', 'Türen auf und zu') + K('Q E', 'Blinker links / rechts') + K('X', 'Warnblinker') +
      K('C', 'Kamera wechseln (auch 1 bis 4)') + K('B', 'Vollbremsung (nur im Notfall)') + K('L', 'Licht') + K('H', 'Hupe') + K('R', 'Zurück auf die Strecke') + K('P oder Esc', 'Pause') +
      '<h3>So bekommst du viele Punkte</h3><p class="hint">An jeder Haltestelle gibt es bis zu 100 Punkte: Vordertür genau am H-Schild (40), dicht am Bordstein (25), pünktlich (20) und sanft gefahren (15). Abzüge gibt es für rote Ampeln, zu schnelles Fahren, Bordstein-Rempler, vergessene Blinker und Zusammenstöße.</p>';
  }
  function renderMenu() {
    $('tabBody').innerHTML = tabHtml();
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const v = $('vol'); if (v) v.addEventListener('input', () => { cfg.vol = +v.value; save(); A.init(); A.setVol(cfg.vol); });
    let s;
    if (cfg.mode === 'linie') { const d = city.routes[cfg.line].def; s = (d.id === 'F' ? 'Fahrschule' : 'Linie ' + d.no + ' · ' + d.name); }
    else if (cfg.mode === 'hof') s = 'Übung ' + (cfg.ex + 1) + ' · ' + city.PARK[cfg.ex].name; else s = 'Freie Fahrt';
    $('selInfo').textContent = s + ' · ' + BusM.TYPES[cfg.bus].name + ' · ' + TIMES.find((t) => t[0] === cfg.time)[1] + ', ' + WEATHER.find((t) => t[0] === cfg.weather)[1];
  }
  function busy(on) { $('busy').classList.toggle('hide', !on); }
  function applyMenu() {
    if (worldKey !== wKey()) { busy(true); setTimeout(() => { if (state === 'menu' && worldKey !== wKey()) { resize(); buildWorld(); resize(); attract(); } busy(false); }, 40); return; }
    if (busKey !== cfg.bus + cfg.liv) { makeBus(); attract(); return; }
    showLineOnBus();
    if (cars.count !== nCars()) cars.setCount(nCars(), bus);
  }
  function bindMenu() {
    $('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; A.init(); A.click(); renderMenu(); $('tabBody').scrollTop = 0; });
    $('tabBody').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act],[data-k]'); if (!b) return;
      A.init(); A.click();
      const a = b.dataset.act, k = b.dataset.k, v = b.dataset.v;
      if (a === 'line') { cfg.mode = 'linie'; cfg.line = v; } else if (a === 'ex') { cfg.mode = 'hof'; cfg.ex = +v; } else if (a === 'frei') cfg.mode = 'frei';
      else if (k) cfg[k] = k === 'liv' || k === 'traffic' ? +v : k === 'speech' || k === 'guide' ? v === 'true' : v;
      save(); renderMenu(); applyMenu();
    });
    $('go').addEventListener('click', () => { A.init(); A.click(); busy(true); setTimeout(() => { start(); busy(false); }, 30); });
    $('pResume').addEventListener('click', () => setState('drive'));
    $('pRestart').addEventListener('click', () => start());
    $('pMenu').addEventListener('click', () => setState('menu'));
  }
  function setState(s) {
    const was = state; state = s;
    $('app').className = s + (TOUCH ? ' touch' : '');
    A.pause(s === 'pause');
    if (s !== 'drive') { for (const k in keys) keys[k] = false; A.horn(false); }
    if (s === 'menu') { if (window.speechSynthesis) speechSynthesis.cancel(); attract(); renderMenu(); A.engine(0, 0, false); A.rain(false); }
    if (s === 'drive' && was !== 'pause') lastNow = performance.now();
  }

  // ---------- Schleife ----------
  function update(dt) {
    TM += dt;
    if (state === 'drive') drive(dt);
  }
  function tick(dt) {
    update(dt);
    bus.vis(dt, TM);
    let n = 0; const zs = [bus.zR, bus.zR + 2.4, bus.zR + 4.8, bus.zF - 4.4, bus.zF - 2, bus.zF];
    for (const lz of zs) for (const lx of [-HWD, 0, HWD]) { BusM.toWorld(bus, lx, lz, tmp); bp[n++] = tmp.x; bp[n++] = tmp.z; }
    const nb = n / 2, sm = U.clamp(bus.v * 2.2, 0, 16), kap = Math.tan(bus.steer) / bus.t.L;
    if (sm > 2) for (let k = 1; k <= 4; k++) {               // vorausschauen: wohin schwenkt die Busnase gleich? Dort warten die anderen Autos
      const s = (sm * k) / 4, ya = bus.yaw + kap * s, sy = Math.sin(ya), cy = Math.cos(ya);
      const x = Math.abs(kap) < 1e-3 ? bus.x + Math.sin(bus.yaw) * s : bus.x + (Math.cos(bus.yaw) - Math.cos(ya)) / kap, z = Math.abs(kap) < 1e-3 ? bus.z + Math.cos(bus.yaw) * s : bus.z + (Math.sin(ya) - Math.sin(bus.yaw)) / kap;
      for (const lx of [-HWD, 0, HWD]) { bp[n++] = x + lx * cy + bus.zF * sy; bp[n++] = z - lx * sy + bus.zF * cy; }
    }
    cars.update(dt, TM, bp, n / 2, nb, Math.sin(bus.yaw), Math.cos(bus.yaw)); people.update(dt);
  }
  // Kamera in Bus-Maßen setzen: (links, Höhe, vorn) → Blickpunkt (links, Höhe, vorn); dbg.free = null schaltet sie wieder ab
  dbg.look = (lx, y, lz, tx, ty, tz, fov) => { const a = BusM.toWorld(bus, lx, lz, {}), b = BusM.toWorld(bus, tx, tz, {}); dbg.free = { pos: [a.x, y, a.z], look: [b.x, ty, b.z], fov }; };
  dbg.near = (r) => { const f = (v) => +(+v || 0).toFixed(1); return { t: f(G.t), bus: [bus.x, bus.z, bus.yaw, bus.v, bus.steer].map(f), cars: cars.list.filter((c) => c.on && Math.hypot(c.x - bus.x, c.z - bus.z) < (r || 25)).map((c) => [c.x, c.z, c.yaw, c.v, c.sz, c.stun, c.ghost, c.bw].map(f)) }; };
  dbg.sim = (n, dt) => { for (let i = 0; i < n && state === 'drive'; i++) tick(dt || 1 / 30); };
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000)); lastNow = now; frame++;
    if (state !== 'pause') {
      for (let k = 0; k < (dbg.warp || 1) && state !== 'pause'; k++) tick(dt);
      sigs.update(TM);
      cam(dt); guideUpdate();
      if (state === 'drive') { hud(); A.engine(bus.v, bus.thr, true); A.rain(!!world.pal.wet); }
      world.update(TM, camera.position); world.sunAt(bus.x, bus.z);
    }
    camera.updateMatrixWorld();
    if (mir.want && state !== 'menu') renderMirrors();
    if (world.pal.wet && QUAL[cfg.q].planar && post.on) post.reflect(scene, camera, RP, RN, world.noRefl);
    post.render(scene, camera);
  }

  Object.assign(dbg, { cfg, start, setState, toggleDoor, reset, keys });
  for (const [k, f] of Object.entries({ G: () => G, bus: () => bus, cars: () => cars, city: () => city, world: () => world, state: () => state, people: () => people, renderer: () => renderer, camera: () => camera })) Object.defineProperty(dbg, k, { get: f });
  window.addEventListener('load', () => setTimeout(() => {
    try { init(); } catch (e) { console.error(e); $('loading').innerHTML = '<b>Das Spiel konnte nicht starten.</b><br>' + U.esc(e.message || e); }
  }, 60));
})();
