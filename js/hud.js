/* STADTLINIE – Anzeige: Armaturen, Meldungen, Karte, Anfahrhilfe */
(function () {
  'use strict';
  const SB = window.SB, U = SB.U;
  const $ = (id) => document.getElementById(id), last = {}, H = { $ };

  H.put = function (id, v) { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } };
  H.html = function (id, v) { if (last[id] !== v) { last[id] = v; $(id).innerHTML = v; } };
  H.cls = function (id, c, on) { const k = id + '|' + c; on = !!on; if (last[k] !== on) { last[k] = on; $(id).classList.toggle(c, on); } };
  H.show = function (id, on) { H.cls(id, 'hide', !on); };
  H.mmss = function (t) { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  H.clock = function (sec) { sec = Math.floor(sec); return String(Math.floor(sec / 3600) % 24).padStart(2, '0') + ':' + String(Math.floor(sec / 60) % 60).padStart(2, '0'); };
  H.m = function (v) { return v.toFixed(1).replace('.', ','); };

  // kurze Meldung oben in der Mitte; kind: good, bad, info
  H.msg = function (text, kind, dur) {
    const box = $('hMsg'), d = document.createElement('div');
    d.className = 'msg ' + (kind || 'info'); d.textContent = text; box.appendChild(d);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => { d.classList.add('out'); setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 400); }, (dur || 2.6) * 1000);
  };
  H.clearMsg = function () { $('hMsg').innerHTML = ''; };
  let cardT = 0;
  H.card = function (html, dur) { const c = $('hCard'); c.innerHTML = html; c.classList.remove('hide'); clearTimeout(cardT); cardT = setTimeout(() => c.classList.add('hide'), (dur || 6) * 1000); };
  H.hideCard = function () { clearTimeout(cardT); $('hCard').classList.add('hide'); };
  H.tip = function (text) { if (last.tip === text) return; last.tip = text; const t = $('hTip'); t.classList.toggle('hide', !text); if (text) { t.innerHTML = text; t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop'); } };

  // Anfahrhilfe: along = Meter vor (−) oder hinter (+) dem Haltestellenschild, gap = Abstand zum Bordstein
  H.aid = function (on, along, gap) {
    H.show('hAid', on); if (!on) return;
    const a = Math.abs(along), okA = a <= 0.6, okG = gap >= 0 && gap <= 0.5;
    H.put('aTxt', okA ? 'Genau richtig!' : along < 0 ? 'noch ' + H.m(a) + ' m' : H.m(a) + ' m zu weit');
    H.cls('aTxt', 'good', okA); H.cls('aTxt', 'bad', along > 2.5);
    H.put('aGap', gap < 0 ? 'auf dem Bordstein!' : 'Bordstein ' + H.m(gap) + ' m');
    H.cls('aGap', 'good', okG); H.cls('aGap', 'bad', gap < 0 || gap > 1.2);
    const p = 50 + U.clamp(along / 14, -1, 1) * 46, k = Math.round(p * 5) / 5;
    if (last.aDot !== k) { last.aDot = k; $('aDot').style.left = k + '%'; }
    H.cls('aDot', 'good', okA);
  };

  // Karte: Fahrtrichtung zeigt nach oben
  let mc = null, mg = null;
  H.map = function (o) {
    if (!mc) { mc = $('map'); mg = mc.getContext('2d'); }
    const W = mc.width, Hh = mc.height, g = mg, city = o.city, k = o.scale || 0.8, bx = o.x, bz = o.z, s = Math.sin(o.yaw), c = Math.cos(o.yaw), R = (W / k) * 0.9;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, Hh);
    g.fillStyle = 'rgba(14,17,22,.86)'; g.fillRect(0, 0, W, Hh);
    g.setTransform(-k * c, -k * s, k * s, -k * c, W / 2, Hh * 0.66); g.translate(-bx, -bz);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = '#586170'; g.lineWidth = 11;
    g.beginPath();
    for (const e of city.edges) {
      if (Math.min(Math.abs(e.a.x - bx), Math.abs(e.b.x - bx)) > R || Math.min(Math.abs(e.a.z - bz), Math.abs(e.b.z - bz)) > R) continue;
      g.moveTo(e.a.x, e.a.z); g.lineTo(e.b.x, e.b.z);
    }
    g.stroke();
    const y = city.yard;
    g.fillStyle = '#2b313a'; g.fillRect(y.x0, y.z0, y.x1 - y.x0, y.z1 - y.z0);
    if (o.route) {
      const r = o.route, a = Math.max(0, Math.floor(o.s) - 30), b = Math.min(r.n - 1, Math.floor(o.s) + 520);
      g.strokeStyle = '#ffb300'; g.lineWidth = 3.4; g.beginPath(); g.moveTo(r.px[a], r.pz[a]);
      for (let i = a + 3; i <= b; i += 3) g.lineTo(r.px[i], r.pz[i]);
      g.stroke();
      r.stops.forEach((st, i) => {
        if (Math.abs(st.sx - bx) > R || Math.abs(st.sz - bz) > R) return;
        const nx = i === o.next; if (i < o.next && !nx) return;
        g.beginPath(); g.arc(st.sx, st.sz, nx ? 7.5 : 4.6, 0, 6.283); g.fillStyle = nx ? '#ffb300' : '#e9edf2'; g.fill();
        g.lineWidth = 2; g.strokeStyle = '#14171c'; g.stroke();
      });
    }
    if (o.cars) { g.fillStyle = '#9aa3ae'; for (let i = 0; i < o.cars.count; i++) { const cr = o.cars.list[i]; if (cr.on && Math.abs(cr.x - bx) < R && Math.abs(cr.z - bz) < R) { g.beginPath(); g.arc(cr.x, cr.z, 2.6, 0, 6.283); g.fill(); } } }
    if (o.extra) o.extra(g);
    // der Bus
    g.setTransform(1, 0, 0, 1, W / 2, Hh * 0.66);
    const l = Math.max(30, (o.len || 12) * k), w = Math.max(8, 2.6 * k);
    g.fillStyle = '#ffb300'; g.strokeStyle = '#14171c'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -l * 0.72 - 5); g.lineTo(w, -l * 0.72 + 4); g.lineTo(w, l * 0.28); g.lineTo(-w, l * 0.28); g.lineTo(-w, -l * 0.72 + 4); g.closePath(); g.fill(); g.stroke();
  };

  SB.Hud = H;
})();
