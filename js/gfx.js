/* STADTLINIE – Grafik-Bausteine: erzeugte Texturen, Material-Erweiterungen, Himmel */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U;
  const TX = {};
  const keep = (t) => { t.keepTex = true; return t; };
  // gemeinsame Werte für alle Materialien (werden pro Bild von main.js / post.js gesetzt)
  const G = (SB.Gfx = {
    pbr: true, liveOn: false,
    u: { uWet: { value: 0 }, uTime: { value: 0 }, tLive: { value: null }, uLive: { value: 0 }, tRefl: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, tDet: { value: null } },
  });

  // ---------- kachelbares Rauschen ----------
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
  // Zell-Rauschen (Steinchen): liefert [Abstand zum nächsten Punkt, Zufallswert der Zelle]
  const _w = [0, 0];
  function worley(u, v, cells, seed) {
    const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
    let best = 9, id = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy, wx = U.mod(cx, cells) + seed * 101, wy = U.mod(cy, cells) + seed * 53;
      const px = cx + 0.15 + 0.7 * U.hash2(wx, wy), py = cy + 0.15 + 0.7 * U.hash2(wy + 19, wx + 7), d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < best) { best = d; id = U.hash2(wx + 3, wy + 11); }
    }
    _w[0] = Math.sqrt(best); _w[1] = id;
    return _w;
  }
  function dataTex(size, fn, srgb) {
    const [c, g] = U.canvas(size, size), im = g.createImageData(size, size), d = im.data, o = [0, 0, 0];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      fn(x / size, y / size, o, x, y);
      const q = (y * size + x) * 4;
      d[q] = U.clamp(o[0], 0, 1) * 255; d[q + 1] = U.clamp(o[1], 0, 1) * 255; d[q + 2] = U.clamp(o[2], 0, 1) * 255; d[q + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const t = keep(U.tex(c, { repeat: true }));
    if (!srgb) t.encoding = THREE.LinearEncoding;
    return t;
  }
  // Höhenfeld → Normalenkarte
  function normalTex(size, hf, str) {
    const H = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = hf(x / size, y / size);
    const at = (x, y) => H[U.mod(y, size) * size + U.mod(x, size)];
    return dataTex(size, (u, v, o, x, y) => {
      const nx = (at(x - 1, y) - at(x + 1, y)) * str, ny = (at(x, y + 1) - at(x, y - 1)) * str, l = 1 / Math.hypot(nx, ny, 1);
      o[0] = nx * l * 0.5 + 0.5; o[1] = ny * l * 0.5 + 0.5; o[2] = l * 0.5 + 0.5;
    });
  }

  // ---------- Boden-Texturen ----------
  // Detailkarte: R = Gras, G = Kies/Sand, B = Beton/Fels (alle um 0,5)
  G.tDetail = function () {
    if (TX.det) return TX.det;
    TX.det = dataTex(512, (u, v, o) => {
      const f = tfbm(u, v, 8, 4, 1), blade = tn(u * 256, v * 96 + f * 6, 256) * 0.5 + tn(u * 110 + 40, v * 250, 256) * 0.5;
      o[0] = 0.5 + (blade - 0.5) * 0.75 + (f - 0.5) * 0.55;
      const w = worley(u, v, 72, 2), st = U.smooth(0.62, 0.28, w[0]);
      o[1] = 0.3 + st * (0.18 + 0.42 * w[1]) + (tfbm(u, v, 16, 3, 3) - 0.5) * 0.2;
      o[2] = 0.5 + (tfbm(u, v, 6, 6, 4) - 0.5) * 0.7 + (tn(u * 256, v * 256, 256) - 0.5) * 0.16;
    });
    G.u.tDet.value = TX.det;
    return TX.det;
  };
  G.tAsphalt = function () {
    if (TX.asph) return TX.asph;
    const stone = (u, v) => { const w = worley(u, v, 150, 5); return [U.smooth(0.6, 0.22, w[0]), w[1]]; };
    TX.asph = dataTex(512, (u, v, o) => {
      const s = stone(u, v), f = tfbm(u, v, 6, 4, 6);
      const g = 0.56 + s[0] * (0.2 * s[1] - 0.04) + (f - 0.5) * 0.14 + (tn(u * 256, v * 256, 256) - 0.5) * 0.06;
      o[0] = g; o[1] = g; o[2] = g * 1.03;
    }, true);
    TX.asphN = normalTex(512, (u, v) => { const s = stone(u, v); return s[0] * (0.6 + 0.4 * s[1]) + tn(u * 256, v * 256, 256) * 0.25; }, 1.5);
    return TX.asph;
  };
  G.tAsphaltN = function () { G.tAsphalt(); return TX.asphN; };

  // Bild mit durchsichtigen Stellen: die Farbe wird über den Rand hinaus fortgesetzt, sonst entstehen beim Verkleinern dunkle Säume
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  function cut(c, repeat) {
    const w = c.width, h = c.height, src = c.getContext('2d').getImageData(0, 0, w, h).data, d = new Uint8Array(w * h * 4);
    let ar = 0, ag = 0, ab = 0, an = 0, done = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {       // Zeilen umdrehen (wie bei Leinwand-Texturen)
      const s = ((h - 1 - y) * w + x) * 4, q = (y * w + x) * 4, a = src[s + 3];
      d[q] = src[s]; d[q + 1] = src[s + 1]; d[q + 2] = src[s + 2]; d[q + 3] = a; done[y * w + x] = a > 24 ? 1 : 0;
      if (a > 200) { ar += src[s]; ag += src[s + 1]; ab += src[s + 2]; an++; }
    }
    an = an || 1; ar /= an; ag /= an; ab /= an;
    for (let pass = 0; pass < 4; pass++) {
      const nx = done.slice();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (done[i]) continue;
        let r = 0, g = 0, b = 0, n = 0;
        for (let k = 0; k < 8; k++) { const xx = (x + NB[k][0] + w) % w, yy = y + NB[k][1]; if (yy < 0 || yy >= h) continue; const j = yy * w + xx; if (done[j]) { r += d[j * 4]; g += d[j * 4 + 1]; b += d[j * 4 + 2]; n++; } }
        if (n) { d[i * 4] = r / n; d[i * 4 + 1] = g / n; d[i * 4 + 2] = b / n; nx[i] = 1; }
      }
      done = nx;
    }
    for (let i = 0; i < w * h; i++) if (!done[i]) { d[i * 4] = ar; d[i * 4 + 1] = ag; d[i * 4 + 2] = ab; }
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
    t.encoding = THREE.sRGBEncoding; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = U.maxAniso || 4; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
    return keep(t);
  }

  // ---------- Kulisse ----------
  function leafBlobs(g, r, cx, cy, lobes, n, hue, sat, lo, hi, sz) {
    const list = [];
    for (let i = 0; i < n; i++) {
      const L = lobes[(r() * lobes.length) | 0], a = r() * 6.283, rad = Math.sqrt(r()) * L[2];
      const x = L[0] + Math.cos(a) * rad, y = L[1] + Math.sin(a) * rad * 0.9;
      const lit = U.clamp(0.5 - (y - cy) / 190 - (x - cx) / 420 + (r() - 0.5) * 0.5, 0, 1);
      list.push([lit, x, y]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (const [lit, x, y] of list) {
      g.fillStyle = 'hsl(' + (hue + r() * 26 - lit * 14) + ',' + (sat + r() * 14) + '%,' + (lo + lit * (hi - lo)) + '%)';
      g.beginPath(); g.ellipse(x, y, sz * (0.7 + r()), sz * (0.4 + r() * 0.5), r() * 3.14, 0, 6.283); g.fill();
    }
  }
  G.tLeafy = function () {
    if (TX.leafy) return TX.leafy;
    const [c, g] = U.canvas(256, 256), r = U.rng(31);
    g.lineCap = 'round'; g.strokeStyle = '#3b2c20';
    g.lineWidth = 13; g.beginPath(); g.moveTo(128, 256); g.lineTo(127, 150); g.stroke();
    for (const [x, y, w] of [[78, 96, 6], [176, 104, 6], [128, 70, 7], [100, 130, 4], [160, 134, 4]]) { g.lineWidth = w; g.beginPath(); g.moveTo(128, 168); g.quadraticCurveTo(128, 130, x, y); g.stroke(); }
    const lobes = [[128, 86, 62], [82, 112, 46], [176, 114, 46], [112, 58, 40], [152, 62, 40], [128, 132, 50]];
    leafBlobs(g, r, 128, 100, lobes, 3400, 86, 38, 24, 62, 4.2);
    return (TX.leafy = cut(c));
  };
  // Laub-Büschel für die Baumkronen: viele einzelne Blätter, Rand ausgefranst
  G.tLeaves = function () {
    if (TX.leaves) return TX.leaves;
    const [c, g] = U.canvas(512, 512), r = U.rng(33), list = [];
    g.lineCap = 'round'; g.strokeStyle = '#3a2c20';
    for (let i = 0; i < 7; i++) { const a = r() * 6.283, l = 90 + r() * 110; g.lineWidth = 2 + r() * 3; g.beginPath(); g.moveTo(256, 256); g.quadraticCurveTo(256 + Math.cos(a) * l * 0.5 + (r() - 0.5) * 40, 256 + Math.sin(a) * l * 0.5 + (r() - 0.5) * 40, 256 + Math.cos(a) * l, 256 + Math.sin(a) * l); g.stroke(); }
    for (let k = 0; k < 30; k++) {
      const ka = r() * 6.283, kr = Math.pow(r(), 0.6) * 205, kx = 256 + Math.cos(ka) * kr, ky = 256 + Math.sin(ka) * kr, ks = 26 + r() * 30;
      for (let i = 0; i < 34; i++) {
        const a = r() * 6.283, rad = Math.sqrt(r()) * ks, x = kx + Math.cos(a) * rad, y = ky + Math.sin(a) * rad;
        list.push([U.clamp(0.5 - (y - 256) / 420 + (r() - 0.5) * 0.55, 0, 1), x, y, a + (r() - 0.5) * 1.6]);
      }
    }
    list.sort((p, q) => p[0] - q[0]);
    for (const [lit, x, y, a] of list) {
      const len = 11 + r() * 9, wd = len * (0.36 + r() * 0.16);
      g.fillStyle = 'hsl(' + (78 + r() * 30 - lit * 10) + ',' + (34 + r() * 18) + '%,' + (15 + lit * 34) + '%)';
      g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(0, -wd * 1.25, len, 0); g.quadraticCurveTo(0, wd * 1.25, -len, 0); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.14)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-len, 0); g.lineTo(len, 0); g.stroke(); g.restore();
    }
    return (TX.leaves = cut(c));
  };
  G.tConifer = function () {
    if (TX.conif) return TX.conif;
    const [c, g] = U.canvas(128, 256), r = U.rng(41);
    g.fillStyle = '#35281d'; g.fillRect(60, 196, 8, 60);
    for (let k = 0; k < 9; k++) {
      const y0 = 12 + k * 24, hw = 9 + k * 5.6, n = 150 + k * 46;
      for (let i = 0; i < n; i++) {
        const t = r(), sx = (r() * 2 - 1), x = 64 + sx * hw * (0.25 + 0.75 * t), y = y0 + t * 30 + Math.abs(sx) * 8;
        const lit = U.clamp(0.72 - t * 0.5 - sx * 0.22 + (r() - 0.5) * 0.4, 0, 1);
        g.strokeStyle = 'hsl(' + (128 + r() * 22) + ',' + (32 + r() * 14) + '%,' + (17 + lit * 30) + '%)'; g.lineWidth = 1.3 + r() * 1.6;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + sx * (5 + r() * 6), y + 4 + r() * 8); g.stroke();
      }
    }
    return (TX.conif = cut(c));
  };
  G.tTuft = function () {
    if (TX.tuft) return TX.tuft;
    const [c, g] = U.canvas(128, 64), r = U.rng(61);
    g.lineCap = 'round';
    for (let i = 0; i < 150; i++) {
      const x = 64 + (r() + r() + r() - 1.5) * 70, edge = Math.abs(x - 64) / 64, h = (14 + r() * 46) * (1 - 0.7 * edge * edge), lean = (r() - 0.5) * 30 + (x - 64) * 0.25, l = 26 + r() * 30;
      g.strokeStyle = 'hsl(' + (70 + r() * 30) + ',' + (8 + r() * 14) + '%,' + (l + 26) + '%)'; g.lineWidth = 1.2 + r() * 1.4;
      g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + lean * 0.2, 64 - h * 0.6, x + lean, 64 - h); g.stroke();
    }
    return (TX.tuft = cut(c));
  };
  // weicher Schatten (Fleck) unter dem Auto
  G.tBlob = function () {
    if (TX.blob) return TX.blob;
    const [c, g] = U.canvas(64, 128), im = g.createImageData(64, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
      const dx = Math.max(0, Math.abs(x - 31.5) / 31.5 - 0.42) / 0.58, dy = Math.max(0, Math.abs(y - 63.5) / 63.5 - 0.6) / 0.4, d = Math.min(1, Math.hypot(dx, dy)), q = (y * 64 + x) * 4;
      im.data[q + 3] = 255 * Math.pow(1 - d, 1.7);
    }
    g.putImageData(im, 0, 0);
    return (TX.blob = keep(U.tex(c)));
  };
  // Wasser-Wellen
  G.tWaterN = function () {
    if (TX.watN) return TX.watN;
    return (TX.watN = normalTex(256, (u, v) => tfbm(u, v, 4, 4, 8) * 1.4 + 0.25 * Math.sin((u * 9 + tfbm(u, v, 3, 2, 9) * 2) * 6.283), 5));
  };
  // Glasfassade: Farbe + Karte für Glanz (G = Rauheit, B = Metall)
  G.tFacade = function () {
    if (TX.fac) return TX.fac;
    const [c, g] = U.canvas(256, 256), [c2, g2] = U.canvas(256, 256), [c3, g3] = U.canvas(256, 256), r = U.rng(21);
    g.fillStyle = '#8f949b'; g.fillRect(0, 0, 256, 256); g2.fillStyle = '#000'; g2.fillRect(0, 0, 256, 256); g3.fillStyle = 'rgb(0,225,0)'; g3.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const lit = r() < 0.4, px = x * 32 + 4, py = y * 32 + 5;
      const gr = g.createLinearGradient(0, py, 0, py + 23); gr.addColorStop(0, lit ? '#ffedc4' : '#31465c'); gr.addColorStop(1, lit ? '#e8c98e' : '#1a2836');
      g.fillStyle = gr; g.fillRect(px, py, 24, 23);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(px + 11.5, py, 1.2, 23);
      if (lit) { g2.fillStyle = r() < 0.8 ? '#ffd58a' : '#bfe3ff'; g2.fillRect(px, py, 24, 23); }
      g3.fillStyle = 'rgb(0,' + (lit ? 60 : 18) + ',' + (lit ? 40 : 235) + ')'; g3.fillRect(px, py, 24, 23);
    }
    for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(0,0,0,' + r() * 0.05 + ')'; g.fillRect(r() * 256, r() * 256, 2 + r() * 5, 6 + r() * 30); }
    TX.fac = keep(U.tex(c, { repeat: true })); TX.facE = keep(U.tex(c2, { repeat: true }));
    TX.facR = keep(U.tex(c3, { repeat: true })); TX.facR.encoding = THREE.LinearEncoding;
    return TX.fac;
  };
  G.tFacadeE = function () { G.tFacade(); return TX.facE; };
  G.tFacadeR = function () { G.tFacade(); return TX.facR; };

  // ---------- Material-Erweiterungen ----------
  // hängt eigene Zeilen in die eingebauten Three.js-Shader ein
  G.inject = function (mat, o) {
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, o.uniforms || {});
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\n' + (o.vsPars || ''))
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef USE_INSTANCING\nvWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif\n' + (o.vsMain || ''));
      if (o.vsPos) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + o.vsPos);
      let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\n' + (o.fsPars || ''));
      if (o.color) f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + o.color);
      if (o.rough) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + o.rough);
      if (o.normal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + o.normal);
      if (o.out) f = f.replace('#include <tonemapping_fragment>', o.out + '\n#include <tonemapping_fragment>');
      sh.fragmentShader = f;
    };
    mat.customProgramCacheKey = function () { return o.key; };
    return mat;
  };
  // Material je nach Grafikstufe: mit Glanz und Umgebungslicht (Hoch/Mittel) oder einfach (Niedrig)
  G.mat = function (p) {
    if (G.pbr) return new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, p));
    const o = {};
    for (const k in p) if (!/^(roughness|metalness|normalMap|normalScale|roughnessMap|metalnessMap|envMapIntensity|flatShading)$/.test(k)) o[k] = p[k];
    return new THREE.MeshLambertMaterial(o);
  };
  const PARS = 'uniform sampler2D tDet; uniform float uWet;\n';
  // Wiese, Kies, Sand, Beton: Struktur aus der Detailkarte, Belag kommt aus uv.x (0 Gras, 1 Kies/Sand, 2 Beton/Fels)
  G.ground = function (p) {
    G.tDetail();
    return G.inject(G.mat(Object.assign({ vertexColors: true, roughness: 0.96 }, p)), {
      key: 'ground', uniforms: { tDet: G.u.tDet, uWet: G.u.uWet },
      vsPars: 'varying float vKind;', vsMain: 'vKind = uv.x;',
      fsPars: PARS + 'varying float vKind;',
      color: [
        'vec2 gp = vWPos.xz; float gd = distance(vWPos, cameraPosition);',
        'vec3 gk = vec3(1.0 - smoothstep(0.0, 1.0, vKind), 1.0 - min(1.0, abs(vKind - 1.0)), smoothstep(1.0, 2.0, vKind));',
        'float gA = dot(texture2D(tDet, gp * 0.37).rgb, gk), gB = dot(texture2D(tDet, gp * 0.043 + 0.31).rgb, gk);',
        'vec3 gM = texture2D(tDet, gp * 0.0047 + 0.7).rgb;',
        'float gf = smoothstep(18.0, 140.0, gd);',
        'diffuseColor.rgb *= mix(gA * 2.0, 1.0, gf * 0.75) * mix(1.0, gB * 2.0, 0.55 * (1.0 - 0.85 * smoothstep(110.0, 520.0, gd))) * (0.74 + 0.52 * gM.b);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 1.14, 0.62), gk.x * smoothstep(0.5, 0.72, gM.r * 0.6 + gB * 0.4) * 0.35);',
        'diffuseColor.rgb *= mix(1.0, 0.7, uWet);',
      ].join('\n'),
      rough: 'roughnessFactor = mix(roughnessFactor, 0.5, uWet * 0.75);',
    });
  };
  // Asphalt: Körnung, Flecken, Gummi auf der Ideallinie, Nässe mit Pfützen und Spiegelung
  G.road = function (p, planar) {
    G.tDetail();
    const m = G.inject(G.mat(Object.assign({ vertexColors: true, roughness: 0.88, map: G.tAsphalt(), normalMap: G.tAsphaltN(), normalScale: new THREE.Vector2(0.42, 0.42), envMapIntensity: 0.35 }, p)), {
      key: 'road' + (planar ? 'P' : ''),
      uniforms: { tDet: G.u.tDet, uWet: G.u.uWet, tRefl: G.u.tRefl, uReflMat: G.u.uReflMat, uReflOn: G.u.uReflOn, uTime: G.u.uTime },
      fsPars: PARS + 'uniform sampler2D tRefl; uniform mat4 uReflMat; uniform float uReflOn; uniform float uTime; float rAsph; float rPool; float rRub;',
      color: [
        'vec2 rp = vWPos.xz;',
        'float rM1 = texture2D(tDet, rp * 0.019).b, rM2 = texture2D(tDet, rp * 0.0041 + 0.5).g * 1.6, rM3 = texture2D(tDet, rp * 0.11 + 0.2).b;',
        'rAsph = step(vColor.r, 1.0);',
        'rRub = rAsph * clamp((1.0 - vColor.r / 0.36) / 0.3, 0.0, 1.0);',
        'diffuseColor.rgb *= mix(1.0, (0.7 + 0.6 * rM1) * (0.82 + 0.3 * rM2) * (0.9 + 0.2 * rM3), rAsph);',
        'rPool = uWet * smoothstep(0.5, 0.64, rM1 * 0.55 + rM2 * 0.3 + rM3 * 0.15 + uWet * 0.1);',
        'diffuseColor.rgb *= mix(1.0, 0.5, uWet * (0.6 + 0.4 * rAsph));',
      ].join('\n'),
      rough: 'roughnessFactor = mix(roughnessFactor - 0.16 * rRub, mix(0.34, 0.05, rPool), min(1.0, uWet * 1.6));',
      normal: 'normal = normalize(mix(normal, geometryNormal, max(rPool, uWet * 0.55)));',
      out: planar ? [
        '#ifdef USE_PLANAR',
        'if (uReflOn > 0.0 && uWet > 0.02) {',
        '  vec4 rc = uReflMat * vec4(vWPos, 1.0);',
        '  vec2 ruv = rc.xy / rc.w + (normal.xy - geometryNormal.xy) * 0.08;',
        '  float rnv = clamp(dot(normalize(vViewPosition), geometryNormal), 0.0, 1.0);',
        '  float rfr = 0.03 + 0.97 * pow(1.0 - rnv, 4.0);',
        '  vec3 rcol = texture2D(tRefl, ruv, mix(3.2, 0.0, rPool)).rgb;',
        '  float rk = uReflOn * rfr * mix(0.3, 0.92, rPool) * min(1.0, uWet * 1.5) * (1.0 - smoothstep(90.0, 230.0, length(vViewPosition)));',
        '  gl_FragColor.rgb = gl_FragColor.rgb * (1.0 - rk * 0.75) + rcol * rk;',
        '}',
        '#endif',
      ].join('\n') : null,
    });
    if (planar && G.pbr) m.defines = Object.assign(m.defines || {}, { USE_PLANAR: '' });
    return m;
  };
  // Lack: bekommt zusätzlich das laufend erneuerte Abbild der Umgebung
  G.livePaint = function (mat, amt, lod) {
    G.inject(mat, {
      key: 'paint' + amt + '_' + lod, uniforms: { tLive: G.u.tLive, uLive: G.u.uLive },
      fsPars: 'uniform samplerCube tLive; uniform float uLive;',
      out: [
        '#ifdef USE_LIVE',
        '{ vec3 lN = geometry.normal; float lnv = clamp(dot(lN, geometry.viewDir), 0.0, 1.0);',
        '  vec3 lR = inverseTransformDirection(reflect(-geometry.viewDir, lN), viewMatrix);',
        '  vec3 lC = textureCubeLodEXT(tLive, lR, ' + lod.toFixed(1) + ').rgb;',
        '  gl_FragColor.rgb += min(lC, vec3(1.6)) * (0.04 + 0.96 * pow(1.0 - lnv, 5.0)) * uLive * ' + amt.toFixed(2) + '; }',
        '#endif',
      ].join('\n'),
    });
    mat.defines = Object.assign(mat.defines || {}, G.liveOn ? { USE_LIVE: '' } : {});
    return mat;
  };

  // ---------- Himmel ----------
  G.sky = function (pal, o) {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, defines: { OCT: o.oct || 4 },
      uniforms: {
        top: { value: U.col(pal.top) }, hor: { value: U.col(pal.hor) }, bot: { value: U.col(pal.bot) }, sunDir: { value: o.dir }, sunCol: { value: U.col(pal.disc) },
        cloudCol: { value: U.col(pal.cloud).multiplyScalar(pal.cloudI) }, cloudShade: { value: U.col(pal.cloudS) },
        sunAmt: { value: pal.discAmt }, discI: { value: pal.discI }, flash: { value: 0 }, uTime: G.u.uTime, cover: { value: pal.cover }, stars: { value: o.stars || 0 }, envCap: { value: 0 },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'uniform vec3 top; uniform vec3 hor; uniform vec3 bot; uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 cloudCol; uniform vec3 cloudShade;',
        'uniform float sunAmt; uniform float discI; uniform float flash; uniform float uTime; uniform float cover; uniform float stars; uniform float envCap; varying vec3 vDir;',
        'float h21(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }',
        'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }',
        'float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < OCT; i++){ v += a * vn(p); p = p * 2.07 + vec2(13.7, 7.3); a *= 0.5; } return v; }',
        'void main(){',
        '  vec3 d = normalize(vDir); float h = d.y, hp = max(h, 0.0);',
        '  vec3 c = h > 0.0 ? mix(hor, top, pow(hp, 0.45)) : mix(hor, bot, pow(min(1.0, -h * 5.0), 0.7));',
        '  float sd = max(dot(d, sunDir), 0.0), hz = pow(1.0 - hp, 5.0);',
        '  c += sunCol * sunAmt * (pow(sd, 5.0) * 0.1 + pow(sd, 48.0) * 0.3 + hz * pow(sd, 2.5) * 0.3);',
        '  if (stars > 0.0 && h > 0.0) { vec2 sp = d.xz / (h + 0.35) * 85.0, ip = floor(sp); float r = h21(ip);',
        '    vec2 fp = fract(sp) - 0.5 - (vec2(h21(ip + 3.1), h21(ip + 7.7)) - 0.5) * 0.6;',
        '    c += vec3(0.8, 0.88, 1.0) * smoothstep(0.1, 0.0, length(fp)) * step(0.9, r) * stars * (0.5 + 3.0 * fract(r * 37.0)) * smoothstep(0.0, 0.25, h); }',
        '  float cl = 0.0;',
        '  if (h > -0.02 && cover > 0.0) {',
        '    vec2 p = d.xz / (hp + 0.11) * 0.55 + vec2(uTime * 0.004, uTime * 0.0015);',
        '    float n = fbm(p), n2 = fbm(p + sunDir.xz * 0.1);',
        '    float dens = smoothstep(1.0 - cover, 1.0 - cover + 0.26, n + 0.22 * fbm(p * 3.1 + 5.0) - 0.1);',
        '    vec3 cc = mix(cloudShade, cloudCol, clamp(0.5 + (n - n2) * 4.5, 0.0, 1.0)) + sunCol * sunAmt * pow(sd, 10.0) * 0.6 * (1.0 - dens * 0.7);',
        '    cl = dens * smoothstep(-0.02, 0.08, h);',
        '    c = mix(c, mix(hor, cc, smoothstep(0.0, 0.2, hp) * 0.85 + 0.15), cl);',
        '  }',
        '  c += sunCol * smoothstep(0.99972, 0.99992, sd) * sunAmt * discI * (1.0 - cl) * (1.0 - envCap * 0.95);',
        '  c += vec3(0.75, 0.8, 1.0) * flash;',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '}',
      ].join('\n'),
    });
  };
})();
