/* STADTLINIE – erzeugte Texturen für die Stadt: Fassaden mit Relief und Glanz, Läden, Gehweg, Dächer, Schilder */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U, TX = {};
  const keep = (t) => { t.keepTex = true; return t; };
  const T = (SB.Tex = { res: 1 });
  // Feinheit der großen Bilder umstellen (1 = voll, 0,5 = halb); vorhandene Bilder werden dabei verworfen
  T.setRes = function (s) {
    if (s === T.res) return;
    T.res = s;
    for (const k of Object.keys(TX)) {
      const v = TX[k];
      for (const t of v && v.isTexture ? [v] : Object.values(v || {})) if (t && t.isTexture) t.dispose();
      delete TX[k];
    }
  };
  const gray = (v) => { v = Math.round(U.clamp(v, 0, 1) * 255); return 'rgb(' + v + ',' + v + ',' + v + ')'; };
  const orm = (o) => 'rgb(' + Math.round(o[0] * 255) + ',' + Math.round(o[1] * 255) + ',' + Math.round(o[2] * 255) + ')';
  const lin = (t) => { t.encoding = THREE.LinearEncoding; return t; };
  function speckle(g, w, h, n, r, a) {
    for (let i = 0; i < n; i++) { g.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0' : '255,255,255') + ',' + r() * a + ')'; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
  }
  // kachelbares Rauschen
  function tn(x, y, p) {
    const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = U.mod(xi, p), x1 = (x0 + 1) % p, y0 = U.mod(yi, p), y1 = (y0 + 1) % p;
    const a = U.hash2(x0, y0), b = U.hash2(x1, y0), c = U.hash2(x0, y1), d = U.hash2(x1, y1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function tfbm(u, v, p, oct, seed) {
    let s = 0, a = 0.5, n = 0;
    for (let i = 0; i < oct; i++) { s += a * tn(u * p + seed * 31, v * p + seed * 57, p); n += a; a *= 0.5; p *= 2; }
    return s / n;
  }

  // ---------- Mal-Satz: vier Bilder gleichzeitig ----------
  // a = Farbe, h = Höhe (für das Relief), o = Glanz (R: Anteil Hausfarbe, G: Rauheit, B: Metall), e = Leuchten bei Nacht
  function Paint(w, h, bg) {
    const s = T.res, W = Math.max(8, Math.round(w * s)), H = Math.max(8, Math.round(h * s));
    const mk = (fill, k) => { const [c, g] = U.canvas(Math.max(4, Math.round(W * k)), Math.max(4, Math.round(H * k))); g.scale(c.width / w, c.height / h); g.fillStyle = fill; g.fillRect(0, 0, w, h); return [c, g]; };
    let q = mk(bg.a, 1); this.ca = q[0]; this.a = q[1];
    q = mk(gray(bg.h), 1); this.ch = q[0]; this.h = q[1];
    q = mk(orm(bg.o), 1); this.co = q[0]; this.o = q[1];
    q = mk('#000', 0.5); this.ce = q[0]; this.e = q[1];
    this.w = w; this.hh = h; this.W = W; this.H = H; this.panes = [];
  }
  Paint.prototype.r = function (x, y, w, h, a, hg, o, e) {
    if (a != null) { this.a.fillStyle = a; this.a.fillRect(x, y, w, h); }
    if (hg != null) { this.h.fillStyle = gray(hg); this.h.fillRect(x, y, w, h); }
    if (o != null) { this.o.fillStyle = orm(o); this.o.fillRect(x, y, w, h); }
    if (e != null) { this.e.fillStyle = e; this.e.fillRect(x, y, w, h); }
  };
  // Verlauf von oben nach unten in der Farbe
  Paint.prototype.grad = function (x, y, w, h, stops) {
    const g = this.a, gr = g.createLinearGradient(0, y, 0, y + h);
    stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c));
    g.fillStyle = gr; g.fillRect(x, y, w, h);
  };
  // Schatten-Verlauf: 'd' stark oben, 'u' stark unten, 'r' stark links, 'l' stark rechts
  Paint.prototype.shade = function (x, y, w, h, a0, a1, dir, rgb) {
    const g = this.a, vert = dir === 'd' || dir === 'u', gr = vert ? g.createLinearGradient(0, y, 0, y + h) : g.createLinearGradient(x, 0, x + w, 0), c = rgb || '0,0,0';
    const first = dir === 'd' || dir === 'r';
    gr.addColorStop(0, 'rgba(' + c + ',' + (first ? a0 : a1) + ')'); gr.addColorStop(1, 'rgba(' + c + ',' + (first ? a1 : a0) + ')');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
  };
  // Körnung und Flecken (stärker dort, wo Putz ist)
  Paint.prototype.weather = function (seed, grain, blot, cells) {
    const W = this.W, H = this.H, g = this.ca.getContext('2d'), im = g.getImageData(0, 0, W, H), d = im.data, mo = this.co.getContext('2d').getImageData(0, 0, W, H).data, r = U.rng(seed), p = cells || 6;
    const bw = Math.ceil(W / 4), bh = Math.ceil(H / 4), bl = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) bl[y * bw + x] = (tfbm(x / bw, y / bh, p, 3, seed) - 0.5) * blot;
    for (let y = 0, q = 0; y < H; y++) for (let x = 0; x < W; x++, q += 4) {
      const f = 1 + ((r() - 0.5) * grain + bl[(y >> 2) * bw + (x >> 2)]) * (0.35 + 0.65 * (mo[q] / 255));
      d[q] *= f; d[q + 1] *= f; d[q + 2] *= f;
    }
    g.putImageData(im, 0, 0);
  };
  // Relief-Bild aus dem Höhen-Bild; Scheiben bekommen jede eine leicht andere Neigung (so spiegeln sie unterschiedlich)
  function normalOf(P, str, blur, grain) {
    const W = P.W, H = P.H, src = P.ch.getContext('2d').getImageData(0, 0, W, H).data, mo = grain ? P.co.getContext('2d').getImageData(0, 0, W, H).data : null;
    const A = new Float32Array(W * H), Bf = new Float32Array(W * H), r = U.rng(W + H);
    for (let i = 0; i < W * H; i++) A[i] = src[i * 4] / 255;
    for (let pass = 0; pass < (blur || 0); pass++) {
      for (let y = 0; y < H; y++) { const o = y * W; for (let x = 0; x < W; x++) Bf[o + x] = (A[o + (x + W - 1) % W] + 2 * A[o + x] + A[o + (x + 1) % W]) * 0.25; }
      for (let y = 0; y < H; y++) { const o = y * W, oa = ((y + H - 1) % H) * W, ob = ((y + 1) % H) * W; for (let x = 0; x < W; x++) A[o + x] = (Bf[oa + x] + 2 * Bf[o + x] + Bf[ob + x]) * 0.25; }
    }
    if (grain) for (let i = 0; i < W * H; i++) A[i] += (r() - 0.5) * grain * (mo[i * 4 + 1] / 255);
    const [c, g] = U.canvas(W, H), im = g.createImageData(W, H), d = im.data;
    for (let y = 0; y < H; y++) {
      const o = y * W, oa = ((y + H - 1) % H) * W, ob = ((y + 1) % H) * W;
      for (let x = 0; x < W; x++) {
        const nx = (A[o + (x + W - 1) % W] - A[o + (x + 1) % W]) * str, ny = (A[ob + x] - A[oa + x]) * str, l = 127.5 / Math.hypot(nx, ny, 1), q = (o + x) * 4;
        d[q] = 127.5 + nx * l; d[q + 1] = 127.5 + ny * l; d[q + 2] = 127.5 + l; d[q + 3] = 255;
      }
    }
    const sx = W / P.w, sy = H / P.hh;
    for (const [px, py, pw, ph, tx, ty] of P.panes) {
      const x0 = Math.round(px * sx), y0 = Math.round(py * sy), x1 = Math.round((px + pw) * sx), y1 = Math.round((py + ph) * sy);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const q = ((y % H) * W + (x % W)) * 4;
        const nx = (d[q] - 127.5) / 127.5 + tx, ny = (d[q + 1] - 127.5) / 127.5 + ty, nz = (d[q + 2] - 127.5) / 127.5, l = 127.5 / Math.hypot(nx, ny, nz);
        d[q] = 127.5 + nx * l; d[q + 1] = 127.5 + ny * l; d[q + 2] = 127.5 + nz * l;
      }
    }
    g.putImageData(im, 0, 0);
    return lin(keep(U.tex(c, { repeat: true })));
  }
  Paint.prototype.fin = function (str, blur, grain) {
    return { map: keep(U.tex(this.ca, { repeat: true })), e: keep(U.tex(this.ce, { repeat: true })), o: lin(keep(U.tex(this.co, { repeat: true }))), n: normalOf(this, str, blur, grain) };
  };

  // ---------- Bausteine für Fassaden ----------
  const PLASTER = '#ebe7de', TRIM = '#f6f4ee', GLASS = [0, 0.07, 0.5], ALU = [0, 0.35, 0.75];
  function folds(g, x, y, w, h, base, r, n) {
    g.fillStyle = base; g.fillRect(x, y, w, h);
    for (let i = 0; i < n; i++) {
      const fx = x + r() * (w - 8);
      g.fillStyle = 'rgba(0,0,0,' + (0.04 + r() * 0.08) + ')'; g.fillRect(fx, y, 2 + r() * 4, h);
      g.fillStyle = 'rgba(255,255,255,' + (0.05 + r() * 0.1) + ')'; g.fillRect(fx + 5, y, 2 + r() * 3, h);
    }
  }
  function tilt(P, x, y, w, h, r, amt) { P.panes.push([x, y, w, h, (r() - 0.5) * amt, (r() - 0.5) * amt]); }
  // eine Scheibe; k bestimmt, was dahinter zu sehen ist und ob nachts Licht brennt
  function pane(P, x, y, w, h, k, r, side) {
    const g = P.a, e = P.e;
    P.grad(x, y, w, h, ['#3a4856', '#222c37', '#141a21']);
    P.r(x, y, w, h, null, 0.2, GLASS);
    let lit = null;
    if (k === 0 || k === 7) {                       // Gardinen an den Seiten
      const cw = w * 0.42, cx = side ? x + w - cw : x;
      folds(g, cx, y, cw, h, 'rgba(238,234,224,.86)', r, 7); P.r(cx, y, cw, h, null, null, [0, 0.3, 0.25]);
      if (k === 0) lit = '#ffcf8a';
    } else if (k === 1 || k === 5) {                // Rollo
      const bh = h * (k === 1 ? 0.45 : 0.82);
      g.fillStyle = '#d3cfc5'; g.fillRect(x, y, w, bh);
      for (let yy = y + 5; yy < y + bh; yy += 9) { g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(x, yy, w, 2); }
      P.r(x, y, w, bh, null, 0.27, [0, 0.55, 0.1]);
      if (k === 1) lit = '#ffe0a8';
    } else if (k === 2) {                           // Pflanze auf der Fensterbank
      for (let i = 0; i < 9; i++) { g.fillStyle = 'hsl(' + (95 + r() * 40) + ',45%,' + (18 + r() * 16) + '%)'; g.beginPath(); g.ellipse(x + w * (0.2 + r() * 0.6), y + h - 14 - r() * 46, 9 + r() * 9, 14 + r() * 12, r() * 3, 0, 6.283); g.fill(); }
      g.fillStyle = '#8a5a3c'; g.fillRect(x + w * 0.3, y + h - 14, w * 0.4, 14);
    } else if (k === 3) {                           // zugezogene Vorhänge
      folds(g, x, y, w, h, 'rgba(226,214,194,.93)', r, 12); P.r(x, y, w, h, null, null, [0, 0.35, 0.2]); lit = '#c98a48';
    } else if (k === 4) lit = '#bfd6ff';
    else if (k === 6) lit = '#ffd79a';
    if (lit) {
      e.fillStyle = lit; e.fillRect(x, y, w, h);
      if (k === 1) { e.fillStyle = 'rgba(0,0,0,.6)'; e.fillRect(x, y, w, h * 0.45); }
      if (k === 6 || k === 4) { e.fillStyle = 'rgba(40,20,0,.5)'; e.fillRect(x, y + h * 0.58, w, h * 0.42); }
      if (k === 0) { const cw = w * 0.42; e.fillStyle = 'rgba(0,0,0,.3)'; e.fillRect(side ? x + w - cw : x, y, cw, h); }
    }
    tilt(P, x, y, w, h, r, 0.06);
  }
  function streak(P, x, y, len, r) {
    const g = P.a, gr = g.createLinearGradient(0, y, 0, y + len);
    gr.addColorStop(0, 'rgba(70,60,48,' + (0.1 + r() * 0.1) + ')'); gr.addColorStop(1, 'rgba(70,60,48,0)');
    g.fillStyle = gr; g.fillRect(x, y, 4 + r() * 6, len);
  }
  // Fenster mit Putzrahmen, Laibung, zwei Flügeln, Fensterbank und Schmutzfahnen
  function win(P, wx, wy, ww, wh, k, r) {
    const tr = 22, f = 13, m = 9, pw = (ww - 2 * f - m) / 2, ph = wh - 2 * f;
    P.r(wx - tr, wy - tr, ww + 2 * tr, wh + tr, TRIM, 0.66, [0.45, 0.85, 0]);
    P.r(wx, wy, ww, wh, '#f1f0ea', 0.34, [0, 0.45, 0]);
    for (let i = 0; i < 2; i++) pane(P, wx + f + i * (pw + m), wy + f, pw, ph, k, r, i);
    P.shade(wx, wy, ww, 30, 0.5, 0, 'd'); P.shade(wx, wy, 14, wh, 0.3, 0, 'r');
    P.r(wx - 16, wy + wh, ww + 32, 13, '#c9c5bb', 0.9, [0, 0.6, 0]);
    P.shade(wx - 16, wy + wh + 13, ww + 32, 20, 0.34, 0, 'd');
    for (const sx of [wx - 12, wx + ww + 6]) streak(P, sx, wy + wh + 14, 70 + r() * 60, r);
  }
  function doorHouse(P, x, y, w, h, r, col) {
    const g = P.a, e = P.e;
    P.r(x - 18, y - 18, w + 36, h + 18, TRIM, 0.66, [0.45, 0.85, 0]);
    P.r(x, y, w, h, col, 0.36, [0, 0.42, 0]);
    for (const [py, ph] of [[0.42, 0.24], [0.7, 0.24]]) { P.r(x + 24, y + h * py, w - 48, h * ph, 'rgba(0,0,0,.28)', 0.3); P.r(x + 31, y + h * py + 7, w - 62, h * ph - 14, col, 0.34); }
    const gx = x + 30, gy = y + 30, gw = w - 60, gh = h * 0.3;
    P.r(gx - 6, gy - 6, gw + 12, gh + 12, '#22262b', 0.3, [0, 0.4, 0.3]);
    P.grad(gx, gy, gw, gh, ['#3f4d5b', '#1a222b']); P.r(gx, gy, gw, gh, null, 0.22, GLASS, '#e8c58e'); tilt(P, gx, gy, gw, gh, r, 0.06);
    P.r(x + w - 30, y + h * 0.52, 9, 58, '#c8c8c2', 0.5, [0, 0.3, 0.9]);
    P.r(x + w * 0.5 - 30, y + h * 0.64, 60, 9, '#b9b6a8', 0.4, [0, 0.35, 0.85]);
    P.shade(x, y, w, 26, 0.5, 0, 'd'); P.shade(x, y, 12, h, 0.28, 0, 'r');
    P.r(x - 30, y + h, w + 60, 14, '#c4c0b6', 0.9, [0, 0.8, 0]);
    // Hauslampe (leuchtet nachts die Wand an) und Hausnummer
    const lx = x + w / 2, ly = y - 46, gr = e.createRadialGradient(lx, ly + 10, 4, lx, ly + 10, 150);
    gr.addColorStop(0, 'rgba(255,205,140,.55)'); gr.addColorStop(1, 'rgba(255,205,140,0)'); e.fillStyle = gr; e.fillRect(lx - 150, ly - 140, 300, 300);
    P.r(lx - 14, ly - 14, 28, 30, '#e8e6e0', 0.85, [0, 0.4, 0.2], '#fff0d0');
    g.fillStyle = '#1f4f9f'; g.fillRect(x + w + 40, y + 70, 56, 42); g.fillStyle = '#fff'; g.font = '700 30px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(2 + ((r() * 40) | 0)), x + w + 68, y + 92);
    P.r(x + w + 40, y + 70, 56, 42, null, 0.64, [0, 0.4, 0.3]);
  }

  // Wohnhaus-Fassade: 4 × 2 Fenster (ein Bild = 12 m breit, 6,4 m hoch)
  T.town = function () {
    if (TX.town) return TX.town;
    const P = new Paint(2048, 1024, { a: PLASTER, h: 0.6, o: [1, 0.93, 0] }), r = U.rng(7), order = [0, 5, 2, 6, 3, 7, 1, 4];
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 4; tx++) win(P, tx * 512 + 136, ty * 512 + 100, 240, 270, order[ty * 4 + tx], r);
    P.weather(7, 0.07, 0.16);
    return (TX.town = P.fin(5, 1, 0.05));
  };
  // Erdgeschoss eines Wohnhauses: Fenster, Haustür, Fenster, Garagentor (ein Bild = 12 m breit, 3,84 m hoch)
  T.base = function () {
    if (TX.base) return TX.base;
    const P = new Paint(2048, 640, { a: PLASTER, h: 0.6, o: [1, 0.93, 0] }), r = U.rng(11), g = P.a;
    P.r(0, 556, 2048, 84, '#aaa69d', 0.69, [0.3, 0.92, 0]); P.shade(0, 592, 2048, 48, 0.32, 0, 'u', '40,34,26');
    win(P, 136, 118, 240, 290, 0, r); win(P, 1024 + 136, 118, 240, 290, 5, r);
    P.r(1024 + 196, 574, 120, 42, '#161b20', 0.3, [0, 0.2, 0.4]);
    for (let i = 1; i < 5; i++) P.r(1024 + 196 + i * 24 - 2, 574, 4, 42, '#4a4d50', 0.5, [0, 0.5, 0.6]);
    doorHouse(P, 512 + 160, 640 - 14 - 376, 192, 376, r, '#34503f');
    const gx = 1536 + 56, gy = 640 - 384, gw = 400, gh = 384;
    P.r(gx - 16, gy - 16, gw + 32, gh + 16, TRIM, 0.66, [0.45, 0.85, 0]);
    P.r(gx, gy, gw, gh, '#cfcdc6', 0.4, [0, 0.5, 0.15]);
    for (let yy = gy + 60; yy < gy + gh - 10; yy += 64) { P.r(gx, yy, gw, 5, 'rgba(0,0,0,.4)', 0.3); P.r(gx, yy + 5, gw, 3, 'rgba(255,255,255,.35)'); }
    P.r(gx + gw / 2 - 26, gy + gh - 110, 52, 9, '#3a3d42', 0.5, [0, 0.4, 0.6]);
    P.shade(gx, gy, gw, 34, 0.5, 0, 'd'); P.shade(gx, gy, 14, gh, 0.28, 0, 'r');
    for (let i = 0; i < 14; i++) streak(P, r() * 2048, 556, 30 + r() * 50, r);
    g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 554, 2048, 3);
    P.weather(11, 0.07, 0.16);
    return (TX.base = P.fin(5, 1, 0.05));
  };

  // was im Schaufenster liegt
  function goods(g, k, x, y, w, h, r) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = ['#5a4636', '#33443a', '#4a3a30', '#3b3a44'][k]; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,225,170,.16)'; g.fillRect(x, y, w, h * 0.3);
    if (k === 0) {                                   // Brote auf Regalen
      for (let s = 0; s < 3; s++) {
        const sy = y + h * (0.34 + s * 0.22);
        g.fillStyle = '#8b6844'; g.fillRect(x + 20, sy, w - 40, 9);
        for (let i = 0; i < 9; i++) { g.fillStyle = 'hsl(' + (26 + r() * 12) + ',' + (48 + r() * 20) + '%,' + (38 + r() * 22) + '%)'; g.beginPath(); g.ellipse(x + 55 + i * (w - 110) / 8, sy - 14 - r() * 4, 22 + r() * 8, 13 + r() * 5, 0, 0, 6.283); g.fill(); }
      }
    } else if (k === 1) {                            // Blumen in Töpfen
      for (let i = 0; i < 11; i++) {
        const px = x + 35 + i * (w - 70) / 10, py = y + h - 40 - (i % 3) * 46;
        g.fillStyle = '#9a5a3a'; g.fillRect(px - 15, py, 30, 40 + (i % 3) * 46);
        for (let j = 0; j < 9; j++) { g.fillStyle = 'hsl(' + (100 + r() * 40) + ',45%,' + (24 + r() * 14) + '%)'; g.beginPath(); g.ellipse(px + (r() - 0.5) * 44, py - 18 - r() * 50, 8, 16, r() * 3, 0, 6.283); g.fill(); }
        for (let j = 0; j < 6; j++) { g.fillStyle = 'hsl(' + [340, 48, 20, 285, 0][(i + j) % 5] + ',78%,' + (55 + r() * 15) + '%)'; g.beginPath(); g.arc(px + (r() - 0.5) * 44, py - 40 - r() * 46, 6 + r() * 4, 0, 6.283); g.fill(); }
      }
    } else if (k === 2) {                            // Tische, Stühle, Hängelampen
      for (let i = 0; i < 4; i++) {
        const tx = x + 80 + i * (w - 160) / 3, ty = y + h - 96;
        g.fillStyle = '#c9b89a'; g.fillRect(tx - 34, ty, 68, 8); g.fillStyle = '#2a2420'; g.fillRect(tx - 4, ty + 8, 8, 88);
        for (const s of [-1, 1]) { g.fillStyle = '#7a3f2a'; g.fillRect(tx + s * 52 - 14, ty + 26, 28, 7); g.fillRect(tx + s * 62 - 3, ty - 26, 6, 56); g.fillRect(tx + s * 52 - 3, ty + 33, 6, 60); }
        g.fillStyle = '#1c1a18'; g.fillRect(tx - 1, y, 2, 70); g.fillStyle = '#ffd98a'; g.beginPath(); g.moveTo(tx - 22, y + 96); g.lineTo(tx + 22, y + 96); g.lineTo(tx + 9, y + 70); g.lineTo(tx - 9, y + 70); g.closePath(); g.fill();
      }
    } else {                                         // Bücherregale
      for (let s = 0; s < 4; s++) {
        const sy = y + 34 + s * (h - 50) / 4, sh = (h - 50) / 4 - 12;
        g.fillStyle = '#6b5440'; g.fillRect(x + 16, sy + sh, w - 32, 9);
        for (let bx = x + 22; bx < x + w - 30;) { const bw = 7 + r() * 13, bh = sh * (0.7 + r() * 0.3); g.fillStyle = 'hsl(' + (r() * 360) + ',' + (30 + r() * 40) + '%,' + (30 + r() * 35) + '%)'; g.fillRect(bx, sy + sh - bh, bw - 1.5, bh); bx += bw; }
      }
    }
    g.restore();
  }
  // Ladenzeile im Erdgeschoss: 4 Läden nebeneinander (ein Bild = 24 m breit, 3,84 m hoch)
  T.shop = function () {
    if (TX.shop) return TX.shop;
    const P = new Paint(4096, 640, { a: PLASTER, h: 0.6, o: [1, 0.92, 0] }), r = U.rng(13), g = P.a, e = P.e, sx = P.W / P.w, sy = P.H / P.hh;
    const names = ['BÄCKEREI', 'BLUMEN', 'CAFÉ', 'BÜCHER'], cols = ['#a8442c', '#3b7449', '#5b3b26', '#2b4a74'], FRAME = '#2b2f35';
    P.r(0, 560, 4096, 80, '#817d75', 0.69, [0, 0.9, 0]); P.shade(0, 596, 4096, 44, 0.32, 0, 'u', '40,34,26');
    for (let k = 0; k < 4; k++) {
      const ox = k * 1024;
      P.r(ox, 0, 36, 640, '#d8d3c8', 0.7, [0.5, 0.85, 0]); P.r(ox + 988, 0, 36, 640, '#d8d3c8', 0.7, [0.5, 0.85, 0]);
      // Schriftband
      P.r(ox + 44, 22, 936, 96, cols[k], 0.78, [0, 0.45, 0]);
      g.fillStyle = '#fbfaf5'; g.font = '700 62px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(names[k], ox + 512, 73, 860);
      e.globalAlpha = 0.3; e.fillStyle = cols[k]; e.fillRect(ox + 44, 22, 936, 96); e.globalAlpha = 1;
      e.fillStyle = '#fff3d8'; e.font = g.font; e.textAlign = 'center'; e.textBaseline = 'middle'; e.fillText(names[k], ox + 512, 73, 860);
      P.shade(ox + 36, 118, 952, 36, 0.42, 0, 'd');
      // Schaufenster
      const wx = ox + 70, wy = 172, ww = 600, wh = 372;
      P.r(wx - 14, wy - 14, ww + 28, wh + 28, FRAME, 0.5, ALU);
      goods(g, k, wx, wy, ww, wh, r);
      e.fillStyle = '#ffd9a0'; e.fillRect(wx, wy, ww, wh); e.globalAlpha = 0.6; e.drawImage(P.ca, wx * sx, wy * sy, ww * sx, wh * sy, wx, wy, ww, wh); e.globalAlpha = 1;
      g.fillStyle = 'rgba(18,26,34,.5)'; g.fillRect(wx, wy, ww, wh);
      P.r(wx, wy, ww, wh, null, 0.2, GLASS);
      P.r(wx + ww / 2 - 5, wy, 10, wh, FRAME, 0.5, ALU, '#000');
      P.shade(wx, wy, ww, 40, 0.45, 0, 'd');
      tilt(P, wx, wy, ww / 2 - 5, wh, r, 0.05); tilt(P, wx + ww / 2 + 5, wy, ww / 2 - 5, wh, r, 0.05);
      // Ladentür
      const dx = ox + 744, dy = 166, dw = 180, dh = 380;
      P.r(dx - 12, dy - 12, dw + 24, dh + 86, FRAME, 0.5, ALU);
      P.grad(dx, dy, dw, dh, ['#465463', '#27313c', '#1a2028']); P.r(dx, dy, dw, dh, null, 0.2, GLASS, '#d9b888'); tilt(P, dx, dy, dw, dh, r, 0.05);
      P.r(dx, dy + dh + 10, dw, 64, '#3a3f46', 0.44, ALU);
      P.r(dx + dw - 30, dy + 130, 8, 170, '#c9c9c4', 0.62, [0, 0.25, 0.9]);
      g.fillStyle = '#f4f1ea'; g.fillRect(dx + 38, dy + 170, 74, 44); g.fillStyle = cols[k]; g.font = '700 22px Arial, sans-serif'; g.fillText('OFFEN', dx + 75, dy + 193);
      P.shade(dx, dy, dw, 34, 0.45, 0, 'd');
      P.r(dx - 22, 626, dw + 44, 14, '#bdb8ad', 0.9, [0, 0.8, 0]);
    }
    P.weather(13, 0.05, 0.1);
    return (TX.shop = P.fin(5, 1, 0.04));
  };

  // Glasfassade eines Hochhauses: 4 Felder × 8 Etagen (ein Bild = 12,8 m breit, 27,2 m hoch)
  T.glassF = function () {
    if (TX.glassF) return TX.glassF;
    const P = new Paint(1024, 2048, { a: '#8d9399', h: 0.78, o: [0, 0.4, 0.85] }), r = U.rng(21), g = P.a, e = P.e;
    for (let fy = 0; fy < 8; fy++) for (let fx = 0; fx < 4; fx++) {
      const x = fx * 256, y = fy * 256;
      P.r(x + 5, y + 5, 246, 58, '#27313b', 0.46, [0, 0.14, 0.8]);
      for (let i = 0; i < 2; i++) {
        const px = x + 5 + i * 126, py = y + 69, pw = 120, ph = 182, s = r();
        if (s < 0.3) {                               // Büro mit Licht
          P.grad(px, py, pw, ph, ['#8a949d', '#59646f']); P.r(px, py, pw, ph, null, 0.42, [0, 0.08, 0.6], r() < 0.8 ? '#ffd58a' : '#cfe6ff');
          e.fillStyle = '#fff6e0'; e.fillRect(px + 14, py + 16, pw - 28, 7); e.fillStyle = 'rgba(30,20,10,.45)'; e.fillRect(px, py + ph * 0.6, pw, ph * 0.4);
        } else if (s < 0.44) {                       // Jalousie unten
          g.fillStyle = '#c3c8cc'; g.fillRect(px, py, pw, ph);
          for (let yy = py + 4; yy < py + ph; yy += 8) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(px, yy, pw, 2); }
          P.r(px, py, pw, ph, null, 0.44, [0, 0.4, 0.4]);
        } else { P.grad(px, py, pw, ph, ['#64798e', '#3d4f61']); P.r(px, py, pw, ph, null, 0.42, [0, 0.05, 0.92]); }
        tilt(P, px, py, pw, ph, r, 0.09);
      }
      tilt(P, x + 5, y + 5, 246, 58, r, 0.05);
    }
    for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(0,0,0,' + r() * 0.05 + ')'; g.fillRect(r() * 1024, r() * 2048, 2 + r() * 4, 10 + r() * 50); }
    return (TX.glassF = P.fin(4, 1, 0));
  };

  // Gehwegplatten im Verband (ein Bild = 3 m)
  T.pave = function () {
    if (TX.pave) return TX.pave;
    const P = new Paint(1024, 1024, { a: '#77746e', h: 0.22, o: [1, 0.95, 0] }), r = U.rng(3), g = P.a, S = 1024 / 6;
    for (let y = 0; y < 6; y++) for (let x = -1; x < 6; x++) {
      const px = x * S + (y % 2) * S * 0.5 + 2.5, py = y * S + 2.5, v = (150 + r() * 26) | 0, hh = 0.56 + r() * 0.08;
      for (const ox of [0, 1024]) { if (px + ox > 1024 || px + ox + S < 0) continue; P.r(px + ox, py, S - 5, S - 5, 'rgb(' + v + ',' + (v - 2) + ',' + (v - 7) + ')', hh); }
    }
    speckle(g, 1024, 1024, 22000, r, 0.1);
    for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(30,28,26,' + (0.25 + r() * 0.3) + ')'; g.beginPath(); g.arc(r() * 1024, r() * 1024, 2.5 + r() * 4, 0, 6.283); g.fill(); }
    for (let i = 0; i < 9; i++) { const x = r() * 1024, y = r() * 1024, rad = 40 + r() * 90, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(40,36,30,.16)'); gr.addColorStop(1, 'rgba(40,36,30,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
    const o = P.fin(4, 1, 0.07);
    return (TX.pave = { map: o.map, n: o.n });
  };
  // Bordstein aus Granit (ein Bild = 1 m lang)
  T.kerb = function () {
    if (TX.kerb) return TX.kerb;
    const [c, g] = U.canvas(256, 64), r = U.rng(5);
    g.fillStyle = '#b4b2ad'; g.fillRect(0, 0, 256, 64);
    speckle(g, 256, 64, 2600, r, 0.22);
    g.fillStyle = 'rgba(40,38,34,.75)'; g.fillRect(0, 0, 3, 64);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(3, 0, 253, 5); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(3, 56, 253, 8);
    return (TX.kerb = keep(U.tex(c, { repeat: true })));
  };

  // Trapezblech für Hallen (ein Bild = 6 m)
  T.hall = function () {
    if (TX.hall) return TX.hall;
    const P = new Paint(512, 512, { a: '#d9dcdf', h: 0.4, o: [1, 0.5, 0.3] }), r = U.rng(17), g = P.a;
    for (let x = 0; x < 512; x += 32) { P.r(x, 0, 13, 512, 'rgba(255,255,255,.2)', 0.85); P.r(x + 13, 0, 4, 512, 'rgba(0,0,0,.2)', 0.6); P.r(x + 28, 0, 4, 512, 'rgba(0,0,0,.08)', 0.6); }
    P.r(0, 252, 512, 4, 'rgba(0,0,0,.3)', 0.2); P.r(0, 0, 512, 8, 'rgba(0,0,0,.22)');
    speckle(g, 512, 512, 2400, r, 0.05);
    for (let i = 0; i < 16; i++) { g.fillStyle = 'rgba(96,62,30,' + r() * 0.09 + ')'; g.fillRect(r() * 512, r() * 512, 4 + r() * 10, 40 + r() * 160); }
    const o = P.fin(3.5, 1, 0);
    return (TX.hall = { map: o.map, n: o.n });
  };
  // Dachziegel in überlappenden Reihen
  T.tiles = function () {
    if (TX.tiles) return TX.tiles;
    const P = new Paint(512, 512, { a: '#d9d0c6', h: 0.5, o: [1, 0.85, 0] }), r = U.rng(19), g = P.a, hg = P.h;
    for (let y = 0; y < 8; y++) {
      const py = y * 64, gr = hg.createLinearGradient(0, py, 0, py + 64);
      gr.addColorStop(0, gray(0.3)); gr.addColorStop(1, gray(0.85)); hg.fillStyle = gr; hg.fillRect(0, py, 512, 64);
      for (let x = -1; x < 8; x++) {
        const px = x * 64 + (y % 2) * 32, v = 0.8 + r() * 0.2;
        g.fillStyle = 'rgb(' + ((228 * v) | 0) + ',' + ((218 * v) | 0) + ',' + ((208 * v) | 0) + ')'; g.fillRect(px + 2, py, 60, 64);
        P.r(px, py, 3, 64, 'rgba(0,0,0,.4)', 0.2);
        if (r() < 0.12) { g.fillStyle = 'rgba(70,90,50,.18)'; g.fillRect(px + 2, py + 30, 60, 34); }
      }
      P.shade(0, py, 512, 14, 0.42, 0, 'd');
    }
    speckle(g, 512, 512, 3000, r, 0.07);
    const o = P.fin(3, 1, 0.03);
    return (TX.tiles = { map: o.map, n: o.n });
  };

  // Aufkleber für die Fahrbahn: Schachtdeckel, Gully, Flicken, Risse, Ölfleck, Teernähte
  T.decals = function () {
    if (TX.decals) return TX.decals;
    const [c, g] = U.canvas(1024, 512), r = U.rng(23), uv = {};
    const cell = (nm, x, y, w, h) => { uv[nm] = [x / 1024, 1 - (y + h) / 512, (x + w) / 1024, 1 - y / 512]; };
    // Schachtdeckel
    cell('man', 0, 0, 256, 256);
    g.fillStyle = 'rgba(150,148,142,.9)'; g.beginPath(); g.arc(128, 128, 124, 0, 6.283); g.fill();
    g.fillStyle = '#2f2f2d'; g.beginPath(); g.arc(128, 128, 104, 0, 6.283); g.fill();
    g.strokeStyle = '#4b4b47'; g.lineWidth = 7; for (const rr of [94, 66, 38]) { g.beginPath(); g.arc(128, 128, rr, 0, 6.283); g.stroke(); }
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283; g.fillStyle = '#55554f'; g.fillRect(128 + Math.cos(a) * 80 - 5, 128 + Math.sin(a) * 80 - 5, 10, 10); g.fillRect(128 + Math.cos(a + 0.13) * 52 - 4, 128 + Math.sin(a + 0.13) * 52 - 4, 8, 8); }
    g.fillStyle = '#1a1a19'; g.fillRect(118, 30, 20, 10); g.fillRect(118, 216, 20, 10);
    // Gully
    cell('drain', 256, 0, 256, 256);
    g.fillStyle = '#55544f'; g.fillRect(262, 6, 244, 244); g.fillStyle = '#0d0d0c'; g.fillRect(280, 24, 208, 208);
    g.fillStyle = '#3b3b38'; for (let i = 0; i < 7; i++) g.fillRect(280, 30 + i * 30, 208, 15);
    g.fillRect(378, 24, 12, 208);
    // Flicken (dunklerer, neuer Asphalt mit Teerrand)
    cell('patch', 512, 0, 512, 256);
    g.fillStyle = 'rgba(16,16,18,.5)'; g.fillRect(530, 18, 476, 220);
    g.strokeStyle = 'rgba(6,6,7,.85)'; g.lineWidth = 7; g.lineJoin = 'round'; g.beginPath();
    for (let i = 0; i <= 40; i++) { const t = i / 40, px = t < 0.25 ? 530 + t * 4 * 476 : t < 0.5 ? 1006 : t < 0.75 ? 1006 - (t - 0.5) * 4 * 476 : 530, py = t < 0.25 ? 18 : t < 0.5 ? 18 + (t - 0.25) * 4 * 220 : t < 0.75 ? 238 : 238 - (t - 0.75) * 4 * 220; if (i) g.lineTo(px + (r() - 0.5) * 6, py + (r() - 0.5) * 6); else g.moveTo(px, py); }
    g.closePath(); g.stroke();
    for (let i = 0; i < 700; i++) { g.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0' : '120,120,120') + ',' + r() * 0.2 + ')'; g.fillRect(532 + r() * 470, 20 + r() * 214, 2, 2); }
    // Risse
    cell('crack', 0, 256, 512, 256);
    g.lineCap = 'round';
    const crack = (x, y, a, len, wd) => { g.strokeStyle = 'rgba(8,8,9,.75)'; g.lineWidth = wd; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < len; s += 9) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * 9; y += Math.sin(a) * 9; if (x < 6 || x > 506 || y < 262 || y > 506) break; g.lineTo(x, y); if (wd > 1.6 && r() < 0.08) { g.stroke(); crack(x, y, a + (r() < 0.5 ? 0.9 : -0.9), len * 0.35, wd * 0.6); g.strokeStyle = 'rgba(8,8,9,.75)'; g.lineWidth = wd; g.beginPath(); g.moveTo(x, y); } } g.stroke(); };
    crack(14, 380, 0, 520, 3); crack(250, 268, 1.5, 250, 2.2);
    // Ölfleck
    cell('oil', 512, 256, 256, 256);
    for (let i = 0; i < 7; i++) { const x = 640 + (r() - 0.5) * 90, y = 384 + (r() - 0.5) * 90, rad = 30 + r() * 60, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(6,6,8,.42)'); gr.addColorStop(1, 'rgba(6,6,8,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
    // Teernähte
    cell('tar', 768, 256, 256, 256);
    g.strokeStyle = 'rgba(4,4,5,.9)';
    for (let k = 0; k < 3; k++) { let x = 800 + k * 70, y = 262; g.lineWidth = 5 + r() * 4; g.beginPath(); g.moveTo(x, y); while (y < 506) { y += 10; x += (r() - 0.5) * 9; g.lineTo(x, y); } g.stroke(); }
    return (TX.decals = { tex: keep(U.tex(c)), uv });
  };
  // weicher Rand (für die dunkle Rinne am Bordstein): unten deckend, oben durchsichtig
  T.fade = function () {
    if (TX.fade) return TX.fade;
    const [c, g] = U.canvas(8, 64), gr = g.createLinearGradient(0, 64, 0, 0);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 8, 64);
    return (TX.fade = keep(U.tex(c)));
  };
  // zwei erfundene Plakate für die Werbetafel im Wartehäuschen
  T.posters = function () {
    if (TX.posters) return TX.posters;
    const [c, g] = U.canvas(512, 384), r = U.rng(29);
    let gr = g.createLinearGradient(0, 0, 0, 384); gr.addColorStop(0, '#ff9a3c'); gr.addColorStop(1, '#c2185b'); g.fillStyle = gr; g.fillRect(0, 0, 256, 384);
    for (let i = 0; i < 60; i++) { g.fillStyle = 'hsla(' + (r() * 360) + ',90%,70%,.8)'; g.beginPath(); g.arc(r() * 256, 150 + r() * 230, 3 + r() * 7, 0, 6.283); g.fill(); }
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 44px Arial, sans-serif'; g.fillText('STADTFEST', 128, 70, 230);
    g.font = '700 20px Arial, sans-serif'; g.fillText('AUENBRÜCK · 12.–14. JUNI', 128, 112, 230); g.font = '700 17px Arial, sans-serif'; g.fillText('Musik · Markt · Riesenrad', 128, 350, 230);
    gr = g.createLinearGradient(0, 0, 0, 384); gr.addColorStop(0, '#8fd3f4'); gr.addColorStop(1, '#1565c0'); g.fillStyle = gr; g.fillRect(256, 0, 256, 384);
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 5;
    for (let k = 0; k < 5; k++) { g.beginPath(); for (let x = 256; x <= 512; x += 8) { const y = 210 + k * 30 + Math.sin(x * 0.07 + k) * 9; if (x === 256) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = '#ffeb3b'; g.beginPath(); g.arc(452, 60, 30, 0, 6.283); g.fill();
    g.fillStyle = '#fff'; g.font = '900 40px Arial, sans-serif'; g.fillText('FREIBAD', 384, 120, 230); g.font = '700 22px Arial, sans-serif'; g.fillText('AM AUENSEE', 384, 158, 230); g.font = '700 17px Arial, sans-serif'; g.fillText('Täglich 9–20 Uhr', 384, 356, 230);
    return (TX.posters = keep(U.tex(c)));
  };

  // weicher Lichtfleck
  T.glow = function () {
    if (TX.glow) return TX.glow;
    const [c, g] = U.canvas(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (TX.glow = keep(U.tex(c)));
  };

  // Verkehrszeichen: links Haltestelle (H), rechts Tempo 30
  T.signs = function () {
    if (TX.signs) return TX.signs;
    const [c, g] = U.canvas(256, 128);
    g.fillStyle = '#f7d117'; g.beginPath(); g.arc(64, 64, 58, 0, 6.283); g.fill();
    g.strokeStyle = '#1b7a3a'; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 52, 0, 6.283); g.stroke();
    g.fillStyle = '#1b7a3a'; g.font = '900 78px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 64, 68);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(192, 64, 58, 0, 6.283); g.fill();
    g.strokeStyle = '#d0211c'; g.lineWidth = 15; g.beginPath(); g.arc(192, 64, 50, 0, 6.283); g.stroke();
    g.fillStyle = '#111'; g.font = '900 58px Arial, sans-serif'; g.fillText('30', 192, 68);
    return (TX.signs = keep(U.tex(c)));
  };

  // Straßenmarkierung an der Haltestelle (Zickzack + „BUS“); Bild oben = in Fahrtrichtung vorn
  T.busmark = function () {
    if (TX.busmark) return TX.busmark;
    const [c, g] = U.canvas(128, 512);
    g.strokeStyle = '#f2f2ec'; g.lineWidth = 6; g.lineJoin = 'miter';
    g.beginPath();
    for (let i = 0; i <= 16; i++) { const y = 6 + i * 31.25, x = i % 2 ? 122 : 84; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    g.setLineDash([26, 18]); g.lineWidth = 5; g.beginPath(); g.moveTo(5, 0); g.lineTo(5, 512); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#f2f2ec'; g.font = '900 34px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(44, 256); g.scale(1, 4.4); g.fillText('BUS', 0, 0); g.restore();
    return (TX.busmark = keep(U.tex(c)));
  };

  // Schilder mit Namen: liefert Bild und die Lage jedes Namens darin
  function atlas(names, cw, chh, W, H, draw) {
    const [c, g] = U.canvas(W, H), uv = {}, perRow = Math.floor(W / cw);
    names.forEach((nm, i) => {
      const x = (i % perRow) * cw, y = Math.floor(i / perRow) * chh;
      g.save(); g.translate(x, y); draw(g, nm, cw, chh); g.restore();
      uv[nm] = [x / W, 1 - (y + chh) / H, (x + cw) / W, 1 - y / H];
    });
    return { tex: U.tex(c), uv };
  }
  T.plates = function (names) {
    return atlas(names, 512, 96, 1024, 2048, (g, nm, w, h) => {
      g.fillStyle = '#f4f4ef'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b7a3a'; g.fillRect(0, 0, 96, h);
      g.fillStyle = '#f7d117'; g.beginPath(); g.arc(48, 48, 34, 0, 6.283); g.fill();
      g.fillStyle = '#1b7a3a'; g.font = '900 46px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 48, 51);
      g.fillStyle = '#15181c'; g.font = '700 46px Arial, sans-serif'; g.textAlign = 'left'; g.fillText(nm, 112, 51, w - 124);
      g.strokeStyle = '#15181c'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
    });
  };
  T.labels = function (names) {
    return atlas(names, 512, 64, 1024, 512, (g, nm, w, h) => {
      g.fillStyle = '#16283c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e9edf2'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#f4f6f9'; g.font = '900 40px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(nm, w / 2, h / 2 + 2, w - 30);
    });
  };
})();
