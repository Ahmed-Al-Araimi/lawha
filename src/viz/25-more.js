// XD.viz ECharts option builders, second set: heatmap, radar, funnel, waterfall, sunburst, sankey (flow), race.
// Same contract as 20-charts.js: builder(env) -> { option, keys, indexMap?, pick, byData? }.
// byData: the clicked mark carries its category index in data._i.
(function (XD) {
  'use strict';
  var viz = (XD.viz = XD.viz || {});
  var charts = (viz._charts = viz._charts || {});
  var DAY = 86400000;

  function U() { return viz._u; }
  function C() { return viz.color; }
  function S() { return viz._chartParts; }
  function tooltip(env, fn, extra) { return Object.assign(U().tooltipBase(env.ctx, env.T), { trigger: 'item', formatter: fn }, extra || {}); }
  function posneg(env) { return env.N.series.some(function (s) { return s.data.some(function (x) { return x != null && x > 0; }); }); }

  // ---------------------------------------------------------------- heatmap
  // A date dimension by day, alone: a calendar (weeks across, weekdays down). Otherwise categories x series.
  charts.heatmap = function (env) {
    var N = env.N, k0 = N.keys && N.keys.filter(function (k) { return k && typeof k === 'object' && U().isNum(k.min); })[0];
    var grain = env.result && env.result.grain;
    if (k0 && grain === 'day' && N.series.length === 1 && !env.visual.series) return calendar(env);
    return grid(env);
  };

  function scaleBar(env, min, max, color, top) {
    var T = env.T, F = env.F, rtl = F.dir === 'rtl', o = {
      type: 'continuous', show: true, min: min, max: max, calculable: false, orient: 'horizontal', itemWidth: 8, itemHeight: 84, top: top || 0, padding: 0, textGap: 6, hoverLink: false, inverse: rtl,
      text: rtl ? [F.cCompact(max, 0), F.cCompact(min, 0)] : [F.cCompact(max, 0), F.cCompact(min, 0)], textStyle: { color: T.muted, fontSize: 11, fontFamily: T.fontFamily },
      inRange: { color: C().ramp(color, 6, T.surface) }, seriesIndex: []
    };
    o[rtl ? 'left' : 'right'] = 4;
    return o;
  }

  function calendar(env) {
    var u = U(), c = C(), T = env.T, F = env.F, N = env.N, ctx = env.ctx, sel = env.sel, rtl = F.dir === 'rtl', w = env.size.w, h = env.size.h;
    var ws = ctx.table && (ctx.table.weekStart === 0 || ctx.table.weekStart === 6) ? ctx.table.weekStart : 1, color = env.P[0];
    var byDay = new Map(), first = Infinity, last = -Infinity, min = Infinity, max = -Infinity;
    N.keys.forEach(function (k, i) {
      if (!k || !u.isNum(k.min)) return;
      byDay.set(k.min, i);
      if (k.min < first) first = k.min;
      if (k.min > last) last = k.min;
      var v = N.series[0].data[i];
      if (v != null) { if (v < min) min = v; if (v > max) max = v; }
    });
    if (!(first <= last) || min > max) return null;
    var startOfWeek = function (ms) { return ms - ((new Date(ms).getUTCDay() - ws + 7) % 7) * DAY; };
    var w0 = startOfWeek(first), total = Math.round((startOfWeek(last) - w0) / (7 * DAY)) + 1;
    var dayW = w >= 300 ? 40 : 28, topPad = 34, cell = Math.min(26, (h - topPad - 30) / 7), fit = Math.max(4, Math.floor((w - dayW - 10) / Math.min(cell, 11))), shown = Math.min(total, fit);
    w0 += (total - shown) * 7 * DAY;
    // the most common value would drown in one busy day: the colour runs on the square root
    var span = Math.sqrt(Math.max(0, max)) - Math.sqrt(Math.max(0, min)) || 1, neg = min < 0;
    var toT = function (v) { return neg ? (v - min) / ((max - min) || 1) : (Math.sqrt(v) - Math.sqrt(Math.max(0, min))) / span; };
    var data = [], weeks = [], lab = [], prevM = -1;
    for (var x = 0; x < shown; x++) {
      var ms = w0 + x * 7 * DAY, d = new Date(ms + 6 * DAY), m = d.getUTCMonth();
      weeks.push(String(x));
      lab.push(m !== prevM && (prevM !== -1 || new Date(ms).getUTCDate() <= 14) ? F.date(Date.UTC(d.getUTCFullYear(), m, 1), 'month') : '');
      if (m !== prevM) prevM = m;
      for (var y = 0; y < 7; y++) {
        var day = ms + y * DAY, i = byDay.get(day);
        if (day < first || day > last) continue;
        var v = i === undefined ? null : N.series[0].data[i];
        var none = v == null || (v === 0 && !neg);
        data.push({ value: [x, y, v == null ? 0 : v], _i: i === undefined ? -1 : i, _d: day, _v: v, itemStyle: { color: none ? c.mix(T.surface, T.text, T.theme === 'dark' ? 0.08 : 0.05) : c.heat(color, 0.12 + 0.88 * toT(v), T.surface), opacity: sel && !sel.has(i) ? 0.25 : 1 } });
      }
    }
    // month names closer than their own width would run together
    var step = (w - dayW - 10) / shown, need = u.maxTextWidth(lab, '11px ' + T.fontFamily) + 8, lastAt = -1e9;
    lab = lab.map(function (t, q) { if (!t) return ''; if ((q - lastAt) * Math.min(cell, step) < need || (shown - q) * Math.min(cell, step) < need - 14) return ''; lastAt = q; return t; });
    var side = Math.min(cell, step), plotH = side * 7, gridTop = Math.max(topPad, topPad + (h - topPad - 26 - plotH) / 2);
    var names = []; for (var q = 0; q < 7; q++) names.push(new Intl.DateTimeFormat((ctx.lang === 'ar' ? 'ar' : 'en') + '-u-ca-gregory', { weekday: dayW > 30 ? 'short' : 'narrow', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 7 + (ws + q) % 7)));
    var option = S().base(env);
    option.legend = { show: false };
    option.tooltip = tooltip(env, function (p) {
      var it = p.data; if (!it) return '';
      return u.tip(ctx, T, { title: new Intl.DateTimeFormat((ctx.lang === 'ar' ? 'ar' : 'en') + '-u-ca-gregory-nu-' + F.digits, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(it._d), rows: [{ color: it.itemStyle.color, name: N.series[0].name, value: it._v == null ? '\u2014' : F.full(it._v, 0) }] });
    });
    var g = { top: gridTop, height: plotH, containLabel: false }; g[rtl ? 'right' : 'left'] = dayW; g.width = side * shown;
    option.grid = [g];
    option.xAxis = [{ type: 'category', data: weeks, inverse: rtl, axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { interval: 0, color: T.muted, fontSize: 11, fontFamily: T.fontFamily, margin: 8, align: rtl ? 'right' : 'left', formatter: function (v) { return F.cLabel(lab[+v]); } } }];
    option.yAxis = [{ type: 'category', data: names, inverse: true, position: rtl ? 'right' : 'left', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: T.muted, fontSize: 11, fontFamily: T.fontFamily, interval: 0, formatter: function (v, ix) { return side < 14 && ix % 2 ? '' : F.cLabel(v); } } }];
    option.dataZoom = [];
    if (w >= 260) option.visualMap = [scaleBar(env, Math.max(min, neg ? min : 0), max, color)];
    option.series = [{ id: 's0', type: 'heatmap', data: data, progressive: 0, itemStyle: { borderColor: T.surface, borderWidth: side > 13 ? 3 : 2, borderRadius: side > 13 ? 5 : 3 }, emphasis: { itemStyle: { borderColor: T.text, borderWidth: 1.5 } } }];
    if (shown < total) {
      var note = { id: 'win', type: 'text', silent: true, top: 0, style: { text: u.numLabel(u.t(ctx, 'viz.weeks', { n: F.int(shown), total: F.int(total) }), F.dir), fill: T.muted, font: '11px ' + T.fontFamily } };
      note[rtl ? 'right' : 'left'] = 4;
      option.graphic = [note];
    } else option.graphic = [{ id: 'win', type: 'text', silent: true, invisible: true, style: { text: '' } }];
    return { option: option, keys: N.keys, pick: 'mark', byData: true };
  }

  function grid(env) {
    var u = U(), c = C(), T = env.T, F = env.F, N = env.N, ctx = env.ctx, sel = env.sel, rtl = F.dir === 'rtl', w = env.size.w, h = env.size.h, color = env.P[0];
    var rows = N.series, min = Infinity, max = -Infinity, n = N.n, data = [];
    rows.forEach(function (s) { s.data.forEach(function (v) { if (v != null) { if (v < min) min = v; if (v > max) max = v; } }); });
    if (min > max) return null;
    if (min > 0 && min / max < 0.6) min = 0;
    var font = '12px ' + T.fontFamily, labW = Math.round(u.clamp(u.maxTextWidth(rows.map(function (s) { return s.name; }), font) + 14, 40, Math.min(170, w * 0.34)));
    var step = (w - labW - 14) / n, ch = (h - 34 - 34) / rows.length, showNum = step >= 44 && ch >= 20;
    rows.forEach(function (s, r) {
      for (var i = 0; i < n; i++) {
        var v = s.data[i], fill = v == null ? c.mix(T.surface, T.text, 0.04) : c.heat(color, max > min ? (v - min) / (max - min) : 0.5, T.surface);
        data.push({ value: [i, r, v == null ? 0 : v], _i: i, _v: v, itemStyle: { color: fill, opacity: sel && !sel.has(i) ? 0.25 : 1 }, label: { color: c.inkOn(fill) } });
      }
    });
    var option = S().base(env);
    option.legend = { show: false };
    option.tooltip = tooltip(env, function (p) {
      var it = p.data; if (!it) return '';
      return u.tip(ctx, T, { title: N.cats[it.value[0]], rows: [{ color: it.itemStyle.color, name: rows[it.value[1]].name, value: it._v == null ? '\u2014' : F.full(it._v, it.value[1]) }] });
    });
    var g = { top: 30, bottom: 28, containLabel: false }; g[rtl ? 'right' : 'left'] = labW; g[rtl ? 'left' : 'right'] = 8;
    option.grid = [g];
    option.xAxis = [{ type: 'category', data: N.cats, inverse: rtl, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: T.text2, fontSize: 12, fontFamily: T.fontFamily, hideOverlap: true, width: Math.max(48, step * 1.6), overflow: 'truncate', formatter: function (v) { return F.cLabel(v); } } }];
    option.yAxis = [{ type: 'category', data: rows.map(function (s) { return s.name; }), inverse: true, position: rtl ? 'right' : 'left', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: T.text2, fontSize: 12, fontFamily: T.fontFamily, width: labW - 10, overflow: 'truncate', interval: ch < 13 ? 'auto' : 0, formatter: function (v) { return F.cLabel(v); } } }];
    option.dataZoom = [];
    option.visualMap = w >= 260 && max > min ? [scaleBar(env, min, max, color)] : [];
    option.series = [{ id: 's0', type: 'heatmap', data: data, progressive: 0, label: { show: showNum, fontSize: 11, fontFamily: T.fontFamily, formatter: function (p) { return p.data._v == null ? '' : F.cCompact(p.data._v, p.data.value[1]); } }, itemStyle: { borderColor: T.surface, borderWidth: 2, borderRadius: 5 }, emphasis: { itemStyle: { borderColor: T.text, borderWidth: 1.5 } } }];
    return { option: option, keys: N.keys, pick: 'mark', byData: true };
  }

  // ---------------------------------------------------------------- radar
  charts.radar = function (env) {
    var u = U(), c = C(), T = env.T, F = env.F, N = env.N, ctx = env.ctx, w = env.size.w, h = env.size.h, P = S();
    var n = Math.min(N.n, 14), series = N.series.slice(0, 6), multiM = !env.visual.series && series.length > 1;
    if (n < 3 || !posneg(env)) return N.n < 3 ? { empty: 'viz.radarFew' } : P.noShare(env);
    var slots = env.visual.series ? P.slotsFor(env, env.visual.series, series.map(function (s) { return s.key !== undefined ? s.key : s.name; })) : null;
    var colors = series.map(function (s, i) { return slots ? (slots[i] === -2 ? P.otherColor(env) : P.colorAt(env, slots[i])) : P.colorAt(env, i); });
    var top = series.map(function (s) { return Math.max.apply(null, s.data.slice(0, n).map(function (x) { return x || 0; })); }), all = Math.max.apply(null, top);
    var names = N.cats.slice(0, n), lg = series.length > 1, option = P.base(env), rtl = F.dir === 'rtl';
    // Measures on different scales are drawn as a share of their own largest value; the tooltip has the figures.
    option.legend = lg ? P.legend(env, series.map(function (s) { return { name: s.name, icon: 'circle' }; })) : { show: false };
    var R = Math.max(24, Math.min(w * 0.5 - 64, (h - (lg ? 34 : 6)) / 2 - 24));
    option.radar = [{ center: [w / 2, (h + (lg ? 28 : 0)) / 2 + 2], radius: R, startAngle: 90, splitNumber: 4, shape: 'polygon', clockwise: !rtl,
      indicator: names.map(function (nm) { return { name: nm, max: multiM ? 1 : all * 1.04 }; }),
      axisName: { color: T.text2, fontSize: 12, fontFamily: T.fontFamily, formatter: function (v) { return F.cLabel(u.truncate(v, w < 360 ? 11 : 18)); } },
      axisNameGap: 10, axisLine: { lineStyle: { color: T.grid } }, splitLine: { lineStyle: { color: T.grid } }, splitArea: { show: false } }];
    option.tooltip = tooltip(env, function (p) {
      var si = p.dataIndex, s = series[si];
      if (!s) return '';
      return u.tip(ctx, T, { title: s.name, rows: names.slice(0, 12).map(function (nm, i) { return { color: colors[si], name: nm, value: F.full(s.data[i], si) }; }) });
    });
    option.series = [{ id: 's0', type: 'radar', symbol: 'circle', symbolSize: 7, data: series.map(function (s, si) {
      return { name: s.name, value: s.data.slice(0, n).map(function (x) { x = Math.max(0, x || 0); return multiM ? (top[si] > 0 ? x / top[si] : 0) : x; }), lineStyle: { width: 2.5, color: colors[si] }, itemStyle: { color: colors[si], borderColor: T.surface, borderWidth: 1.5 }, areaStyle: { color: c.alpha(colors[si], lg ? 0.12 : 0.24) } };
    }), emphasis: { focus: 'self', lineStyle: { width: 3 } } }];
    return { option: option, keys: N.keys, pick: 'none' };
  };

  // ---------------------------------------------------------------- funnel
  charts.funnel = function (env) {
    var u = U(), c = C(), T = env.T, F = env.F, N = env.N, ctx = env.ctx, sel = env.sel, w = env.size.w, h = env.size.h, P = S();
    var parts = P.slices(env, 12);
    if (!parts.length) return P.noShare(env);
    if (!(env.visual.sort && env.visual.sort.by === 'label')) parts.sort(function (a, b) { return (a.other ? 1 : 0) - (b.other ? 1 : 0) || b.value - a.value; });
    var first = parts[0].value, dark = T.theme === 'dark', hue = env.P[0], wide = w >= 360, rtl = F.dir === 'rtl';
    var rowH = (h - 8) / parts.length;
    parts.forEach(function (p, i) { p.color = c.mix(hue, T.surface, (dark ? 0.45 : 0.5) * (parts.length > 1 ? i / (parts.length - 1) : 0)); });
    var option = P.base(env);
    option.legend = { show: false };
    option.tooltip = tooltip(env, function (p) {
      var it = parts[p.dataIndex]; if (!it) return '';
      return u.tip(ctx, T, { title: it.name, rows: [{ color: it.color, name: (N.series[it.si] || {}).name || '', value: F.full(it.value, it.si) }, { name: u.t(ctx, 'viz.ofFirst'), value: F.pct(it.value / first, 1) }] });
    });
    option.series = [{ id: 's0', type: 'funnel', sort: 'none', gap: 3, minSize: '6%', maxSize: '100%', top: 4, bottom: 4, left: wide ? (rtl ? '6%' : '30%') : 4, right: wide ? (rtl ? '30%' : '6%') : 4, funnelAlign: 'center',
      label: wide ? { show: true, position: rtl ? 'right' : 'left', color: T.text, fontSize: 12.5, fontFamily: T.fontFamily, formatter: function (p) { return F.cLabel(u.truncate(p.name, 20)); } } : { show: rowH >= 18, position: 'inside', fontSize: 11.5, fontFamily: T.fontFamily, formatter: function (p) { return F.cLabel(u.truncate(p.name, 16)) + '  ' + F.cCompact(+p.value, 0); } },
      labelLine: { show: wide, length: 12, lineStyle: { color: T.border } }, itemStyle: { borderWidth: 0 }, emphasis: { label: { fontWeight: 600 } },
      data: parts.map(function (p) { return { name: p.name, value: p.value, _i: p.idx, itemStyle: { color: p.color, opacity: sel && !(p.idx >= 0 && sel.has(p.idx)) ? P.DIM : 1, borderRadius: 4 }, label: wide ? {} : { color: c.inkOn(p.color) } }; }) }];
    if (wide) {
      // the figure inside, the name beside it
      option.series.push(Object.assign({}, option.series[0], { id: 's1', silent: true, tooltip: { show: false }, labelLine: { show: false }, itemStyle: { color: 'transparent' }, data: parts.map(function (p) { return { name: p.name, value: p.value, itemStyle: { color: 'transparent' }, label: { show: rowH >= 17, position: 'inside', color: p.value / first < 0.16 ? T.text : c.inkOn(p.color), fontWeight: 600, fontSize: 12, fontFamily: T.fontFamily, formatter: function () { return F.cCompact(p.value, p.si); } } }; }) }));
    }
    return { option: option, keys: N.keys, pick: 'mark', byData: true };
  };

  // ---------------------------------------------------------------- waterfall
  // result.steps ('total' | 'delta' per category) marks standing totals; without it every category is a step
  // and a closing total is added.
  charts.waterfall = function (env) {
    var u = U(), c = C(), T = env.T, F = env.F, N = env.N, ctx = env.ctx, sel = env.sel, w = env.size.w, h = env.size.h, P = S(), rtl = F.dir === 'rtl';
    var steps = env.result.steps, cats = N.cats.slice(0, 40), vals = N.series[0].data.slice(0, 40);
    if (!steps) { cats = cats.concat([u.t(ctx, 'viz.total')]); vals = vals.concat([null]); steps = cats.map(function (x, i) { return i === cats.length - 1 ? 'total' : 'delta'; }); }
    var run = 0, bars = vals.map(function (v, i) {
      if (steps[i] === 'total') { var t = v == null ? run : v; run = t; return { from: 0, to: t, v: t, total: true }; }
      var a = run; run += v || 0; return { from: a, to: run, v: v || 0, total: false };
    });
    var hi = Math.max.apply(null, bars.map(function (b) { return Math.max(b.from, b.to); }).concat([0])), lo = Math.min.apply(null, bars.map(function (b) { return Math.min(b.from, b.to); }).concat([0]));
    // Two big totals around small changes: start the axis just under the action, and say so by showing its values.
    var inner = bars.filter(function (b) { return !b.total; }), floor = 0;
    if (inner.length && lo >= 0) { var m = Math.min.apply(null, inner.map(function (b) { return Math.min(b.from, b.to); })), r = hi - m; if (r > 0 && m > r * 1.2) floor = Math.max(0, m - r * 0.6); }
    if (floor) { var mag = Math.pow(10, Math.floor(Math.log10(hi - floor))); floor = Math.floor(floor / mag) * mag; }
    // Parts that only add up are parts, not gains: green and red are kept for real rises and falls.
    var parts = !env.result.steps && inner.every(function (b) { return b.v >= 0; }), plus = parts ? '' : '+';
    var color = function (b) { return b.total ? env.P[0] : parts ? c.mix(env.P[0], T.surface, 0.42) : b.v >= 0 ? T.positive : T.negative; };
    var slot = (w - 70) / cats.length, two = Object.create(null), font = '12px ' + T.fontFamily;
    cats.forEach(function (x) { two[x] = P.wrapTwo(x, slot - 6, font).map(function (l) { while (l.length > 3 && u.textWidth(l, font) > slot - 4) l = l.slice(0, -2) + '\u2026'; return F.cLabel(l); }).join('\n'); });
    var option = P.base(env);
    option.legend = { show: false };
    option.tooltip = tooltip(env, function (p) {
      var b = bars[p.dataIndex]; if (!b) return '';
      var rows = [{ color: color(b), name: N.series[0].name, value: (!b.total && b.v > 0 ? plus : '') + F.full(b.v, 0) }];
      if (!b.total) rows.push({ name: u.t(ctx, 'viz.total'), value: F.full(b.to, 0) });
      return u.tip(ctx, T, { title: cats[p.dataIndex], rows: rows });
    });
    option.grid = [{ left: 6, right: 10, top: 24, bottom: 4, containLabel: true }];
    option.xAxis = [{ type: 'category', data: cats, inverse: rtl, axisLine: { show: true, lineStyle: { color: T.border } }, axisTick: { show: false }, axisLabel: { color: T.text2, fontSize: 12, lineHeight: 15, fontFamily: T.fontFamily, interval: slot < 26 ? 'auto' : 0, formatter: function (v) { return two[v]; } } }];
    option.yAxis = [P.valueAxis(env, 0, { position: rtl ? 'right' : 'left', min: floor || undefined, splitNumber: h < 220 ? 3 : 4 }, hi)];
    option.dataZoom = [];
    option.series = [{ id: 's0', type: 'custom', clip: true, encode: { x: 0, y: [1, 2] }, data: bars.map(function (b, i) { return { value: [i, Math.max(floor, b.from), b.to, b.v], _i: i < N.n ? i : -1 }; }),
      renderItem: function (params, api) {
        var i = api.value(0), b = bars[i], a = api.coord([i, Math.max(floor, api.value(1))]), z = api.coord([i, api.value(2)]), bw = Math.min(46, api.size([1, 0])[0] * 0.62), y0 = Math.min(a[1], z[1]), hgt = Math.max(2, Math.abs(a[1] - z[1])), kids = [];
        var dim = sel && !sel.has(i) ? P.DIM : 1;
        kids.push({ type: 'rect', shape: { x: a[0] - bw / 2, y: y0, width: bw, height: hgt, r: Math.min(5, hgt / 2) }, style: { fill: color(b), opacity: dim }, transition: ['shape'], enterFrom: { shape: { y: a[1], height: 0 } } });
        if (i < bars.length - 1) { var nx = api.coord([i + 1, b.to]); kids.push({ type: 'line', silent: true, shape: { x1: a[0] + (nx[0] > a[0] ? bw / 2 : -bw / 2), y1: z[1], x2: nx[0] + (nx[0] > a[0] ? -bw / 2 : bw / 2), y2: z[1] }, style: { stroke: T.muted, lineWidth: 1, opacity: 0.55 } }); }
        var lab = (!b.total && b.v > 0 ? plus : '') + F.compact(b.v, 0);
        var lf = api.size([1, 0])[0] < 60 ? 10.5 : 11.5;
        if (u.textWidth(lab, '600 ' + lf + 'px ' + T.fontFamily) <= api.size([1, 0])[0] + 6) kids.push({ type: 'text', silent: true, style: { text: u.numLabel(lab, F.dir), x: a[0], y: b.v < 0 && !b.total ? y0 + hgt + 5 : y0 - 5, textAlign: 'center', textVerticalAlign: b.v < 0 && !b.total ? 'top' : 'bottom', fill: T.text2, font: '600 ' + lf + 'px ' + T.fontFamily } });
        return { type: 'group', children: kids };
      } }];
    return { option: option, keys: N.keys, pick: N.keys ? 'mark' : 'none', byData: true };
  };

  // ---------------------------------------------------------------- sunburst
  charts.sunburst = function (env) {
    var u = U(), c = C(), T = env.T, F = env.F, N = env.N, ctx = env.ctx, sel = env.sel, w = env.size.w, h = env.size.h, P = S();
    var two = N.series.length > 1 && !!env.visual.series, slots = env.visual.dimension && N.keys ? P.slotsFor(env, env.visual.dimension, N.keys) : null, total = 0, nodes = [];
    for (var i = 0; i < N.n; i++) {
      var kids = [], sum = 0;
      N.series.forEach(function (s, si) { var v = s.data[i]; if (v != null && v > 0) { sum += v; kids.push({ name: s.name, value: v, _i: i, _si: si }); } });
      if (sum > 0) { nodes.push({ i: i, name: N.cats[i], value: sum, kids: kids }); total += sum; }
    }
    if (!nodes.length) return P.noShare(env);
    nodes.sort(function (a, b) { return b.value - a.value; });
    var R = Math.max(20, Math.min(w, h) / 2 - 6), font = '600 12px ' + T.fontFamily;
    var data = nodes.map(function (nd, q) {
      var other = N.keys && N.keys[nd.i] && N.keys[nd.i].other, col = other ? P.otherColor(env) : P.colorAt(env, slots ? (slots[nd.i] === -2 ? q : slots[nd.i]) : q), op = sel && !sel.has(nd.i) ? P.DIM : 1;
      nd.kids.sort(function (a, b) { return b.value - a.value; });
      var fits = nd.value / total > 0.05 && u.textWidth(nd.name, font) <= R * (two ? 0.38 : 0.7) - 8;
      var o = { name: nd.name, _i: nd.i, itemStyle: { color: col, opacity: op }, label: { show: fits, color: c.inkOn(col) } };
      if (two) o.children = nd.kids.map(function (k, z) { var kc = c.mix(col, T.surface, 0.28 + 0.42 * (nd.kids.length > 1 ? z / (nd.kids.length - 1) : 0)); return Object.assign(k, { itemStyle: { color: kc, opacity: op }, label: { show: k.value / total > 0.03 && u.textWidth(k.name, '11.5px ' + T.fontFamily) <= R * 0.33 - 10, color: c.inkOn(kc) } }); });
      else o.value = nd.value;
      return o;
    });
    var option = P.base(env);
    option.legend = { show: false };
    option.tooltip = tooltip(env, function (p) {
      var d = p.data; if (!d || typeof d._i !== 'number') return '';
      var parent = N.cats[d._i], v = +p.value;
      return u.tip(ctx, T, { title: d._si != null ? parent + ' \u203A ' + d.name : parent, rows: [{ color: d.itemStyle.color, name: N.series.length > 1 && env.visual.series ? (env.result.measureLabels || [])[0] || '' : N.series[0].name, value: F.full(v, 0) }, { name: u.t(ctx, 'viz.share'), value: F.pct(v / total, 1) }] });
    });
    option.series = [{ id: 's0', type: 'sunburst', center: ['50%', '50%'], radius: [R * 0.28, R], nodeClick: false, sort: null, startAngle: 90, clockwise: F.dir !== 'rtl', data: data,
      itemStyle: { borderColor: T.surface, borderWidth: 2, borderRadius: 5 }, emphasis: { focus: 'ancestor' }, blur: { itemStyle: { opacity: 0.35 } },
      label: { fontFamily: T.fontFamily, fontSize: 11.5, minAngle: 9, rotate: 'radial', formatter: function (p) { return F.cLabel(p.name); } },
      levels: [{}, { r0: R * 0.28, r: two ? R * 0.66 : R, label: { rotate: nodes.length <= 6 ? 0 : 'radial', fontWeight: 600, fontSize: 12 } }, { r0: R * 0.67, r: R }] }];
    var str = F.compact(total, 0), fs = Math.round(u.clamp(R * 0.13, 11, 22));
    while (fs > 9 && u.textWidth(str, '700 ' + fs + 'px ' + T.fontFamily) > R * 0.48) fs--;
    option.graphic = [{ id: 'ctr', type: 'text', silent: true, left: 'center', top: 'middle', invisible: R < 60, style: { text: u.numLabel(str, F.dir), fill: T.text, font: '700 ' + fs + 'px ' + T.fontFamily, textAlign: 'center' } }];
    return { option: option, keys: N.keys, pick: 'mark', byData: true };
  };

  // ---------------------------------------------------------------- sankey (flow from a group to another)
  charts.sankey = function (env) {
    var u = U(), T = env.T, F = env.F, N = env.N, ctx = env.ctx, sel = env.sel, w = env.size.w, h = env.size.h, P = S(), rtl = F.dir === 'rtl';
    if (!env.visual.series || N.series.length < 1) return { empty: 'viz.needSplit' };
    var slots = env.visual.dimension && N.keys ? P.slotsFor(env, env.visual.dimension, N.keys) : null, nodes = [], links = [], total = 0, left = N.series.map(function () { return 0; });
    for (var i = 0; i < Math.min(N.n, 16); i++) {
      var sum = 0;
      N.series.forEach(function (s, si) {
        var v = s.data[i]; if (!(v > 0)) return;
        sum += v; left[si] += v;
        // In a right-to-left interface the flow starts on the right: the same links, drawn from the other end.
        links.push({ source: rtl ? 'b' + si : 'a' + i, target: rtl ? 'a' + i : 'b' + si, value: v, _i: i, _si: si, lineStyle: { opacity: sel && !sel.has(i) ? 0.06 : 0.34 } });
      });
      if (sum > 0) { total += sum; var other = N.keys && N.keys[i] && N.keys[i].other; nodes.push({ name: 'a' + i, _t: N.cats[i], _v: sum, _i: i, itemStyle: { color: other ? P.otherColor(env) : P.colorAt(env, slots && slots[i] !== -2 ? slots[i] : i) }, label: { position: rtl ? 'left' : 'right' } }); }
    }
    if (!links.length) return P.noShare(env);
    N.series.forEach(function (s, si) { if (left[si] > 0) nodes.push({ name: 'b' + si, _t: s.name, _v: left[si], _i: -1, itemStyle: { color: viz.color.mix(T.text, T.surface, 0.45) }, label: { position: rtl ? 'right' : 'left' } }); });
    var by = Object.create(null); nodes.forEach(function (n) { by[n.name] = n; });
    var option = P.base(env);
    option.legend = { show: false };
    option.tooltip = tooltip(env, function (p) {
      var d = p.data; if (!d) return '';
      var name = (env.result.measureLabels || [])[0] || '';
      if (d._si != null && d.source) return u.tip(ctx, T, { title: N.cats[d._i] + (rtl ? ' \u2190 ' : ' \u2192 ') + N.series[d._si].name, rows: [{ color: by['a' + d._i].itemStyle.color, name: name, value: F.full(d.value, 0) }, { name: u.t(ctx, 'viz.share'), value: F.pct(d.value / total, 1) }] });
      return u.tip(ctx, T, { title: d._t, rows: [{ color: d.itemStyle.color, name: name, value: F.full(d._v, 0) }, { name: u.t(ctx, 'viz.share'), value: F.pct(d._v / total, 1) }] });
    });
    links.forEach(function (l) { l.lineStyle.color = by['a' + l._i].itemStyle.color; });
    option.series = [{ id: 's0', type: 'sankey', left: 6, right: 6, top: 8, bottom: 8, nodeWidth: 12, nodeGap: Math.max(4, Math.min(14, h / 26)), nodeAlign: 'justify', draggable: false, layoutIterations: 48, data: nodes, links: links,
      itemStyle: { borderWidth: 0, borderRadius: 4 }, lineStyle: { curveness: 0.5 }, emphasis: { focus: 'adjacency', lineStyle: { opacity: 0.6 } }, blur: { lineStyle: { opacity: 0.06 } },
      label: { color: T.text, fontSize: 12, fontFamily: T.fontFamily, distance: 7, formatter: function (p) { return F.cLabel(u.truncate(p.data._t, w < 420 ? 12 : 22)); }, textBorderColor: T.surface, textBorderWidth: 3 }, labelLayout: { hideOverlap: true } }];
    return { option: option, keys: N.keys, pick: 'mark', byData: true };
  };

  // ---------------------------------------------------------------- race
  // dimension: a date; series: who is racing. Running totals by default (visual.cumulative === false: each period alone).
  charts.race = function (env) {
    var u = U(), c = C(), T = env.T, F = env.F, N = env.N, ctx = env.ctx, w = env.size.w, h = env.size.h, P = S(), rtl = F.dir === 'rtl';
    var racers = N.series.filter(function (s) { return !(s.key && typeof s.key === 'object' && s.key.other); });
    if (!env.visual.series || racers.length < 2 || N.n < 2) return { empty: 'viz.needRace' };
    var add = u.additive(racers[0].agg) && env.visual.cumulative !== false, frames = [], run = racers.map(function () { return 0; });
    for (var i = 0; i < N.n; i++) frames.push(racers.map(function (s, q) { var v = s.data[i]; if (add) { run[q] += v || 0; return run[q]; } return v == null ? 0 : v; }));
    var slots = P.slotsFor(env, env.visual.series, racers.map(function (s) { return s.key !== undefined ? s.key : s.name; }));
    var ctl = h >= 150 && !ctx.print ? 38 : 0, rowsN = Math.min(racers.length, Math.max(3, Math.min(10, Math.floor((h - ctl - 20) / 26)))), names = racers.map(function (s) { return s.name; });
    var labW = Math.round(u.clamp(u.maxTextWidth(names, '12.5px ' + T.fontFamily) + 6, 36, Math.min(180, w * 0.34)));
    var colors = racers.map(function (s, q) { return P.colorAt(env, slots ? slots[q] : q); });
    var valW = u.textWidth(F.compact(Math.max.apply(null, frames[frames.length - 1]), 0) + '00', '600 12px ' + T.fontFamily) + 12;
    var option = P.base(env), fs = Math.round(u.clamp(h * 0.13, 18, 44));
    function big(i) { var g = { id: 'when', type: 'text', silent: true, z: 1, bottom: ctl ? 6 : 14, invisible: w < 300, style: { text: u.label(N.cats[i], F.dir), fill: c.alpha(T.text, 0.16), font: '700 ' + fs + 'px ' + T.fontFamily } }; g[rtl ? 'left' : 'right'] = 12; return g; }
    function data(i) { return frames[i].map(function (v, q) { return { value: v, itemStyle: { color: colors[q] } }; }); }
    option.legend = { show: false };
    option.animationDelay = 0;
    option.tooltip = tooltip(env, function (p) { return u.tip(ctx, T, { title: names[p.dataIndex], rows: [{ color: colors[p.dataIndex], name: (env.result.measureLabels || [])[0] || '', value: F.full(+p.value, 0) }] }); });
    var g = { top: 6, bottom: 6, containLabel: false }; g[rtl ? 'right' : 'left'] = labW + 8; g[rtl ? 'left' : 'right'] = valW;
    option.grid = [g];
    option.xAxis = [{ type: 'value', inverse: rtl, max: 'dataMax', axisLabel: { show: false }, splitLine: { show: true, lineStyle: { color: T.grid } }, axisLine: { show: false }, axisTick: { show: false }, splitNumber: 4 }];
    option.yAxis = [{ type: 'category', data: names, inverse: true, max: rowsN - 1, position: rtl ? 'right' : 'left', axisLine: { show: false }, axisTick: { show: false }, animationDuration: 260, animationDurationUpdate: 260, axisLabel: { color: T.text, fontSize: 12.5, fontFamily: T.fontFamily, width: labW, overflow: 'truncate', formatter: function (v) { return F.cLabel(v); } } }];
    option.dataZoom = [];
    var last = frames.length - 1, step = Math.max(180, Math.min(900, 11000 / frames.length));
    option.series = [{ id: 's0', type: 'bar', realtimeSort: true, data: data(last), barWidth: '68%', z: 3, itemStyle: { borderRadius: rtl ? [6, 0, 0, 6] : [0, 6, 6, 0] }, emphasis: { disabled: true },
      label: { show: true, position: rtl ? 'left' : 'right', valueAnimation: true, color: T.text, fontWeight: 600, fontSize: 12, fontFamily: T.fontFamily, formatter: function (p) { return F.cCompact(+p.value, 0); } } }];
    option.graphic = [big(last)];
    return { option: option, keys: null, pick: 'none', race: { frames: frames, labels: N.cats, step: step, option: function (i, ms) {
      return { animationDuration: 0, animationDurationUpdate: ms, animationEasingUpdate: 'linear', animation: ms > 0, series: [{ id: 's0', data: data(i) }], graphic: [big(i)] };
    } } };
  };
})(globalThis.XD = globalThis.XD || {});
