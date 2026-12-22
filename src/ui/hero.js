// XD.app.hero: the moving mosaic on the first screen. The same 231 tiles are a sheet of numbers, then columns, a ring,
// a calendar and the word لوحة / Lawha: what the app does, without a caption. Drawn on one canvas, paused when it is
// out of sight, and a still picture when the system asks for less motion.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var H = (app.hero = {});
  var N = 231, HOLD = 2300, MOVE = 1500, STAGGER = 620;
  var INK = ['#2bb5c4', '#f08a3e', '#8593f5', '#e5b341', '#d17cc0', '#6cc476'];

  function rnd(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function mix(a, b, t) { return XD.viz.color.mix(a, b, t); }

  /* every scene: 231 places { x, y, s (side), a (angle), c (colour), o (opacity), d (digit shown) } in a w x h box */
  function sheet(w, h, r) {
    var s = Math.min(w / 21, h / 11), x0 = (w - s * 21) / 2, y0 = (h - s * 11) / 2, out = [];
    for (var i = 0; i < N; i++) { var c = i % 21, q = Math.floor(i / 21); out.push({ x: x0 + (c + 0.5) * s, y: y0 + (q + 0.5) * s, s: s * 0.86, a: 0, c: q === 0 ? '#e5b341' : mix('#0a2f39', '#7fd6df', 0.16 + r() * 0.2), o: 1, d: q === 0 ? 0 : 1 }); }
    return out;
  }
  function columns(w, h) {
    var rows = [5, 7, 6, 9, 11, 10, 13, 16, 15, 23], s = Math.min(h / 23.4, w / 34), gap = s * 1.25, tw = 10 * 2 * s + 9 * gap, x0 = (w - tw) / 2, y1 = (h + 23 * s) / 2, out = [];
    rows.forEach(function (n, c) { for (var q = 0; q < n; q++) for (var k = 0; k < 2; k++) out.push({ x: x0 + c * (2 * s + gap) + (k + 0.5) * s, y: y1 - (q + 0.5) * s, s: s * 0.86, a: 0, c: c === 9 ? mix(INK[1], '#ffffff', q / 60) : mix(INK[0], '#0a2f39', 0.42 - q / n * 0.4), o: 1, d: 0 }); });
    out.push({ x: x0 + tw - s, y: y1 - 22.5 * s, s: s * 0.3, a: 0, c: INK[1], o: 0, d: 0 });
    return out;
  }
  function ring(w, h) {
    var R = Math.min(w, h) / 2, counts = [37, 43, 49, 51, 51], out = [], share = [0.38, 0.63, 0.82, 1], pal = [INK[0], INK[1], INK[2], INK[3]];
    counts.forEach(function (n, q) {
      var rad = R * (0.56 + q * 0.093);
      for (var i = 0; i < n; i++) {
        var t = (i + 0.5) / n, k = 0; while (t > share[k]) k++;
        out.push({ x: w / 2 + Math.sin(t * 2 * Math.PI) * rad, y: h / 2 - Math.cos(t * 2 * Math.PI) * rad, s: Math.min(R * 0.082, 2 * Math.PI * rad / n * 0.86), a: t * 2 * Math.PI, c: mix(pal[k], '#0a2f39', (4 - q) * 0.07), o: 1, d: 0 });
      }
    });
    return out;
  }
  function calendar(w, h, r) {
    var s = Math.min(w / 33, h / 8), x0 = (w - 33 * s) / 2, y0 = (h - 7 * s) / 2, out = [];
    for (var i = 0; i < N; i++) { var c = Math.floor(i / 7), q = i % 7, v = 0.5 + 0.42 * Math.sin(c / 4.6 - 0.8) * (q > 4 ? 0.35 : 1) + (r() - 0.5) * 0.4; v = Math.max(0.05, Math.min(1, v)); out.push({ x: x0 + (c + 0.5) * s, y: y0 + (q + 0.5) * s, s: s * 0.84, a: 0, c: v > 0.88 ? INK[1] : mix('#123e49', '#5fe0ea', v), o: 1, d: 0 }); }
    return out;
  }
  // The word, laid in square tiles like a Kufic panel.
  function word(w, h, text) {
    var cv = document.createElement('canvas'), W = 420, HH = 200, g; cv.width = W; cv.height = HH; g = cv.getContext('2d', { willReadFrequently: true });
    var size = 150; g.textAlign = 'center'; g.textBaseline = 'middle';
    do { g.font = '600 ' + size + 'px "Reem Kufi", "IBM Plex Sans Arabic", sans-serif'; size -= 6; } while (g.measureText(text).width > W - 24 && size > 40);
    g.fillText(text, W / 2, HH / 2);
    var px = g.getImageData(0, 0, W, HH).data, best = null;
    for (var step = 14; step >= 6; step -= 0.5) {
      var pts = [];
      for (var y = step / 2; y < HH; y += step) for (var x = step / 2; x < W; x += step) {
        var hit = 0; for (var k = -1; k <= 1; k++) for (var j = -1; j <= 1; j++) { var X = Math.round(x + k * step / 3.2), Y = Math.round(y + j * step / 3.2); if (X >= 0 && Y >= 0 && X < W && Y < HH && px[(Y * W + X) * 4 + 3] > 110) hit++; }
        if (hit >= 5) pts.push([x, y]);
      }
      if (pts.length > N) break;
      best = { pts: pts, step: step };
    }
    if (!best || best.pts.length < 40) return null;
    var xs = best.pts.map(function (p) { return p[0]; }), ys = best.pts.map(function (p) { return p[1]; }), l = Math.min.apply(null, xs), rr = Math.max.apply(null, xs), t = Math.min.apply(null, ys), b = Math.max.apply(null, ys);
    var z = Math.min(w / (rr - l + best.step * 2), h / (b - t + best.step * 2)), out = best.pts.map(function (p) { return { x: w / 2 + (p[0] - (l + rr) / 2) * z, y: h / 2 + (p[1] - (t + b) / 2) * z, s: best.step * z * 0.88, a: 0, c: mix('#f4fbfb', INK[0], (p[1] - t) / (b - t + 1) * 0.75), o: 1, d: 0 }; });
    while (out.length < N) { var q = out[(out.length * 7) % best.pts.length]; out.push({ x: q.x, y: q.y, s: q.s * 0.2, a: 0, c: q.c, o: 0, d: 0 }); }
    return out;
  }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // -> <canvas>. It stops by itself when it leaves the page.
  H.canvas = function () {
    var cv = app.dom.h('canvas.hero-board', { 'aria-hidden': 'true' }), g = cv.getContext('2d'), scenes = null, w = 0, h = 0, raf = 0, at = 0, t0 = 0, seen = true, still = app.dom.reducedMotion();
    var r0 = rnd(7), delay = [], digits = [], ar = app.state.lang === 'ar';
    for (var i = 0; i < N; i++) { delay.push(r0()); digits.push((ar ? '٠١٢٣٤٥٦٧٨٩' : '0123456789').charAt(Math.floor(r0() * 10))); }
    function build() {
      var dpr = Math.min(2, window.devicePixelRatio || 1); w = cv.clientWidth; h = cv.clientHeight;
      if (!w || !h) return false;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      var bw = w * 0.94, bh = h * 0.9, list = [sheet(bw, bh, rnd(3)), columns(bw, bh), ring(bw, bh), calendar(bw, bh, rnd(5)), word(bw, bh, ar ? 'لوحة' : 'Lawha')].filter(Boolean);
      list.forEach(function (sc) { sc.forEach(function (p) { p.x += w * 0.03; p.y += h * 0.05; }); });
      // The chart grows from the reading side of the language.
      if (ar) [1, 3].forEach(function (k) { if (list[k]) list[k].forEach(function (p) { p.x = w - p.x; }); });
      scenes = list;
      return true;
    }
    function paint(a, b, t) {
      g.clearRect(0, 0, w, h);
      for (var i = 0; i < N; i++) {
        var p = a[i], q = b[i], k = 0;
        if (t > 0) { k = ease(Math.max(0, Math.min(1, (t - delay[i] * STAGGER) / (MOVE - STAGGER)))); }
        var x = p.x + (q.x - p.x) * k, y = p.y + (q.y - p.y) * k - Math.sin(k * Math.PI) * (18 + delay[i] * 34), s = p.s + (q.s - p.s) * k, o = p.o + (q.o - p.o) * k, an = p.a + (q.a - p.a) * k;
        if (o <= 0.01) continue;
        g.globalAlpha = o; g.fillStyle = k <= 0 ? p.c : k >= 1 ? q.c : mix(p.c, q.c, Math.round(k * 12) / 12);
        g.save(); g.translate(x, y); if (an) g.rotate(an);
        g.beginPath(); if (g.roundRect) g.roundRect(-s / 2, -s / 2, s, s, s * 0.2); else g.rect(-s / 2, -s / 2, s, s); g.fill();
        var dg = p.d * (1 - Math.min(1, k * 3)) + q.d * Math.max(0, k * 3 - 2);
        if (dg > 0.02 && s > 9) { g.globalAlpha = o * dg * 0.85; g.fillStyle = '#d9f4f6'; g.font = '500 ' + Math.round(s * 0.62) + 'px "IBM Plex Sans Arabic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(digits[i], 0, s * 0.04); }
        g.restore();
      }
      g.globalAlpha = 1;
    }
    function frame(now) {
      raf = 0;
      if (!cv.isConnected) { if (io) io.disconnect(); if (ro) ro.disconnect(); return; }
      if (!scenes && !build()) { raf = requestAnimationFrame(frame); return; }
      if (still) { paint(scenes[1], scenes[1], 0); return; }
      if (!t0) t0 = now;
      var t = now - t0 - (at === 0 ? HOLD * 0.45 : HOLD), nx = (at + 1) % scenes.length;
      if (t >= MOVE) { at = nx; t0 = now; paint(scenes[at], scenes[at], 0); }
      else paint(scenes[at], scenes[nx], Math.max(0, t));
      if (seen && !document.hidden) raf = requestAnimationFrame(frame);
    }
    function wake() { if (!raf && cv.isConnected && seen && !document.hidden) { t0 = 0; raf = requestAnimationFrame(frame); } }
    var io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; wake(); }) : null, ro = typeof ResizeObserver === 'function' ? new ResizeObserver(function () { if (cv.clientWidth && (Math.abs(cv.clientWidth - w) > 1 || Math.abs(cv.clientHeight - h) > 1)) { scenes = null; wake(); } }) : null;
    if (io) io.observe(cv);
    if (ro) ro.observe(cv);
    document.addEventListener('visibilitychange', wake);
    // the word needs its own face; until it is there the other scenes run
    if (document.fonts && document.fonts.load) document.fonts.load('600 40px "Reem Kufi"', 'لوحة Lawha').then(function () { scenes = null; wake(); }, function () { /* the text face stands in */ });
    raf = requestAnimationFrame(frame);
    return cv;
  };
})(globalThis.XD = globalThis.XD || {});
