/* STADTLINIE – Ton: alles wird im Browser erzeugt (keine Tondateien) */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U;
  let ctx = null, master = null, vol = 0.7, nbuf = null, eng = null, rainN = null, hornN = null, amb = null;
  const A = { ok: false };

  function noise() {
    if (nbuf) return nbuf;
    nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nbuf.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * 0.6 + w * 0.4; d[i] = w * 0.6 + b * 0.4; }
    return nbuf;
  }
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to || master); return g; };
  function src(loop, to) { const s = ctx.createBufferSource(); s.buffer = noise(); s.loop = !!loop; s.connect(to); return s; }
  function filt(type, f, q, to) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q || 0.7; b.connect(to); return b; }
  // kurzer Ton mit Hüllkurve
  function tone(type, f0, f1, dur, g0, at, to) {
    const t = ctx.currentTime + (at || 0), o = ctx.createOscillator(), g = gain(0, to);
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); o.start(t); o.stop(t + dur + 0.05);
  }
  // Rauschen mit Hüllkurve (Zischen, Krachen)
  function burst(type, f, q, dur, g0, at, att) {
    const t = ctx.currentTime + (at || 0), g = gain(0), fl = filt(type, f, q, g), s = src(false, fl);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0, t + (att || 0.02)); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.start(t, Math.random() * 1.2); s.stop(t + dur + 0.05);
  }

  A.init = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    try {
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
      master = ctx.createGain(); master.gain.value = vol; master.connect(comp);
      // Motor: zwei Schwingungen plus Brummen, dahinter ein Filter
      const g = gain(0), lp = filt('lowpass', 220, 0.9, g), o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g2 = ctx.createGain(), rg = ctx.createGain();
      o1.type = 'sawtooth'; o2.type = 'square'; g2.gain.value = 0.5; rg.gain.value = 0.5;
      o1.connect(lp); o2.connect(g2); g2.connect(lp);
      const rf = filt('lowpass', 90, 0.5, rg); rg.connect(g); const rs = src(true, rf);
      o1.start(); o2.start(); rs.start();
      eng = { g, lp, o1, o2, rg };
      const ag = gain(0), af = filt('lowpass', 420, 0.3, ag), as = src(true, af); as.start(); amb = ag;
      A.ok = true;
    } catch (e) { ctx = null; return false; }
    return true;
  };
  A.setVol = function (v) { vol = v; if (master) master.gain.value = v; };
  A.pause = function (p) { if (ctx) { if (p) ctx.suspend(); else ctx.resume(); } };
  // v in m/s, thr 0…1
  A.engine = function (v, thr, on) {
    if (!eng) return;
    const t = ctx.currentTime, av = Math.abs(v), B = [0, 4.2, 8.6, 13.5, 21];
    let k = 0; while (k < 3 && av > B[k + 1]) k++;
    const f = U.clamp((av - B[k]) / (B[k + 1] - B[k]), 0, 1), hz = 31 + 30 * f + 9 * thr + k * 2;
    eng.o1.frequency.setTargetAtTime(hz, t, 0.07); eng.o2.frequency.setTargetAtTime(hz * 0.5, t, 0.07);
    eng.lp.frequency.setTargetAtTime(170 + 420 * thr + 160 * f, t, 0.09);
    eng.g.gain.setTargetAtTime(on ? 0.07 + 0.1 * thr + 0.03 * f : 0, t, 0.12);
    eng.rg.gain.setTargetAtTime(0.35 + Math.min(1, av / 14) * 0.9, t, 0.2);
    if (amb) amb.gain.setTargetAtTime(on ? 0.035 : 0, t, 0.4);
  };
  A.rain = function (on) {
    if (!ctx) return;
    if (on && !rainN) { const g = gain(0), f = filt('bandpass', 2600, 0.4, g), s = src(true, f); s.start(); g.gain.setTargetAtTime(0.11, ctx.currentTime, 0.6); rainN = { g, s }; }
    else if (!on && rainN) { const r = rainN; rainN = null; r.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2); setTimeout(() => { try { r.s.stop(); } catch (e) { /* egal */ } }, 900); }
  };
  A.hiss = function (dur, g) { if (ctx) burst('highpass', 2400, 0.5, dur || 0.5, g || 0.16, 0, 0.03); };
  A.door = function (open) { if (!ctx) return; burst('highpass', 3000, 0.5, 0.55, 0.14, 0, 0.04); tone('sine', 150, 70, 0.14, 0.18, open ? 1.15 : 1.2); if (!open) burst('lowpass', 380, 0.8, 0.12, 0.3, 1.2, 0.005); };
  A.tick = function (hi) { if (ctx) tone('square', hi ? 1500 : 1100, hi ? 1500 : 1100, 0.03, 0.05); };
  A.bell = function () { if (!ctx) return; tone('sine', 987, 987, 0.9, 0.2); tone('sine', 1974, 1974, 0.4, 0.05); tone('sine', 784, 784, 1.2, 0.2, 0.42); tone('sine', 1568, 1568, 0.5, 0.05, 0.42); };
  A.horn = function (on) {
    if (!ctx) return;
    if (on && !hornN) { const g = gain(0), f = filt('lowpass', 1500, 0.6, g), os = [330, 415].map((hz) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(f); o.start(); return o; }); g.gain.setTargetAtTime(0.16, ctx.currentTime, 0.02); hornN = { g, os }; }
    else if (!on && hornN) { const h = hornN; hornN = null; h.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); setTimeout(() => h.os.forEach((o) => { try { o.stop(); } catch (e) { /* egal */ } }), 250); }
  };
  A.thump = function () { if (!ctx) return; tone('sine', 95, 42, 0.2, 0.5); burst('lowpass', 300, 0.7, 0.16, 0.3, 0, 0.004); };
  A.crash = function () { if (!ctx) return; burst('lowpass', 1400, 0.4, 0.55, 0.7, 0, 0.004); tone('sine', 80, 30, 0.4, 0.7); burst('highpass', 3200, 0.6, 0.35, 0.22, 0.03, 0.004); };
  A.beep = function () { if (ctx) tone('square', 1050, 1050, 0.22, 0.045); };
  A.good = function () { if (!ctx) return; tone('sine', 660, 660, 0.25, 0.14); tone('sine', 880, 880, 0.25, 0.14, 0.13); tone('sine', 1320, 1320, 0.5, 0.14, 0.26); };
  A.ok2 = function () { if (!ctx) return; tone('sine', 660, 660, 0.2, 0.12); tone('sine', 880, 880, 0.35, 0.12, 0.13); };
  A.bad = function () { if (!ctx) return; tone('sawtooth', 190, 120, 0.32, 0.13); };
  A.click = function () { if (ctx) tone('sine', 520, 520, 0.05, 0.08); };
  A.step = function () { if (ctx) tone('sine', 200 + Math.random() * 60, 120, 0.06, 0.07); };

  SB.Audio = A;
})();
