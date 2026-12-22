/* XD.forecast — short-range forecasts of a regular time series, computed on the device.
   Three plain models compete (level, damped trend, trend + season); the one that would have predicted the
   most recent periods best is used. Nothing is claimed that the back-test does not support: `error` is the
   typical miss measured on periods the model had not seen. */
(function (XD) {
  'use strict';
  var F = XD.forecast = XD.forecast || {};

  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }

  // Fills gaps between known values on a straight line; leading gaps take the first known value.
  function clean(series) {
    var out = [], last = -1, i, j;
    for (i = 0; i < series.length; i++) {
      var v = series[i];
      if (typeof v === 'number' && isFinite(v)) {
        if (last < 0) for (j = 0; j < i; j++) out[j] = v;
        else for (j = last + 1; j < i; j++) out[j] = out[last] + (v - out[last]) * (j - last) / (i - last);
        out[i] = v; last = i;
      }
    }
    return last < 0 ? [] : out.slice(0, last + 1);
  }

  // Additive exponential smoothing with an optional damped trend and season.
  function fit(y, p) {
    var n = y.length, m = p.m || 0, phi = 0.92, i;
    var level, trend = 0, s = [];
    if (m) {
      var a1 = mean(y.slice(0, m)), a2 = mean(y.slice(m, 2 * m));
      level = a1; trend = p.b ? (a2 - a1) / m : 0;
      for (i = 0; i < m; i++) s[i] = y[i] - a1;
    } else {
      level = y[0];
      if (p.b) trend = (y[Math.min(n - 1, 3)] - y[0]) / Math.min(n - 1, 3);
    }
    var sse = 0, cnt = 0, warm = m || 1;
    for (i = m ? 0 : 1; i < n; i++) {
      var se = m ? s[i % m] : 0, f = level + phi * trend + se, e = y[i] - f;
      if (i >= warm) { sse += e * e; cnt++; }
      var nl = level + phi * trend + p.a * e;
      trend = p.b ? phi * trend + p.a * p.b * e : 0;
      level = nl;
      if (m) s[i % m] = se + p.g * (1 - p.a) * e;
    }
    return { level: level, trend: trend, s: s, phi: phi, m: m, n: n, p: p, sse: sse, sigma: Math.sqrt(sse / Math.max(1, cnt - 1)) };
  }
  function project(f, h) {
    var out = [], damp = 0;
    for (var k = 1; k <= h; k++) {
      damp += Math.pow(f.phi, k);
      out.push(f.level + damp * f.trend + (f.m ? f.s[(f.n + k - 1) % f.m] : 0));
    }
    return out;
  }
  function best(y, kind, m) {
    var A = [0.1, 0.25, 0.4, 0.6, 0.8], B = kind === 'level' ? [0] : [0.05, 0.15, 0.35], G = kind === 'season' ? [0.1, 0.3, 0.6] : [0];
    var top = null;
    A.forEach(function (a) { B.forEach(function (b) { G.forEach(function (g) {
      var f = fit(y, { a: a, b: b, g: g, m: kind === 'season' ? m : 0 });
      if (!top || f.sse < top.sse) top = f;
    }); }); });
    return top;
  }
  function mae(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / Math.max(1, a.length); }

  /** Periods in one cycle for a date grain (0: none worth modelling). */
  F.season = function (grain) { return { month: 12, quarter: 4, day: 7, week: 52 }[grain] || 0; };

  /**
   * F.run(series, { horizon, season }) -> null | { values, lo, hi, method: 'level'|'trend'|'season', error, sigma, n }
   * lo / hi: the range that should hold about 8 times out of 10. error: typical miss as a share of the average
   * value on held-back periods, or null when the series is too short to test.
   */
  F.run = function (series, opts) {
    opts = opts || {};
    var y = clean(Array.isArray(series) ? series : []), n = y.length;
    if (n < 6) return null;
    var h = Math.max(1, Math.min(60, Math.floor(opts.horizon || Math.max(2, Math.round(n / 6)))));
    var m = Math.floor(opts.season || 0);
    if (!(m >= 2 && n >= 2 * m + 1)) m = 0;
    var kinds = ['level', 'trend'].concat(m ? ['season'] : []);
    var k = Math.max(2, Math.min(h, Math.floor(n / 4))), pick = null, error = null;
    if (n - k >= 5) {
      var head = y.slice(0, n - k), tail = y.slice(n - k), scale = mean(tail.map(Math.abs));
      kinds.forEach(function (kind) {
        if (kind === 'season' && head.length < 2 * m) return;
        var miss = mae(project(best(head, kind, m), k), tail);
        if (!pick || miss < pick.miss * 0.98) pick = { kind: kind, miss: miss };
      });
      if (scale > 0) error = pick.miss / scale;
    }
    if (!pick) pick = { kind: m ? 'season' : 'level' };
    var model = best(y, pick.kind, m), values = project(model, h);
    var nonNeg = y.every(function (v) { return v >= 0; }), lo = [], hi = [], acc = 0, a = model.p.a, b = model.p.b;
    var sigma = Math.max(model.sigma, pick.miss ? pick.miss * 1.1 : 0);
    for (var i = 0; i < h; i++) {
      if (i > 0) { var c = a * (1 + (b ? b * i * 0.6 : 0)); acc += c * c; }
      var w = 1.2816 * sigma * Math.sqrt(1 + acc);
      lo.push(values[i] - w); hi.push(values[i] + w);
      if (nonNeg) { values[i] = Math.max(0, values[i]); lo[i] = Math.max(0, lo[i]); hi[i] = Math.max(0, hi[i]); }
    }
    return { values: values, lo: lo, hi: hi, method: pick.kind, error: error, sigma: sigma, n: n };
  };

  /** Start of the k-th period after the bucket { min, max } for a grain (UTC ms). */
  F.nextBuckets = function (last, grain, count) {
    var out = [], start = last.max, DAY = 86400000;
    for (var i = 0; i < count; i++) {
      var d = new Date(start), end;
      if (grain === 'day') end = start + DAY;
      else if (grain === 'week') end = start + 7 * DAY;
      else if (grain === 'month') end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
      else if (grain === 'quarter') end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1);
      else end = Date.UTC(d.getUTCFullYear() + 1, 0, 1);
      out.push({ min: start, max: end });
      start = end;
    }
    return out;
  };
})(globalThis.XD = globalThis.XD || {});
