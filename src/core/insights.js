/* XD.insights — reads the (filtered) data and says what stands out, in Arabic or English.
   Everything is plain statistics computed on the device: period changes, leaders, concentration, the member
   behind a change, unusual periods, seasons, columns that move together, gaps in the data. Each insight names
   its numbers and carries the chart that shows it, so a reader can check it. */
(function (XD) {
  'use strict';
  var I = XD.insights = XD.insights || {};
  var DAY = 86400000;

  /* ---------- wording ---------- */
  var W = {
    en: {
      up: '{m} rose {p} in {t}', down: '{m} fell {p} in {t}',
      changeText: 'It went from {a} in {t0} to {b}.',
      peak: '{t} was the best {g} for {m}', peakText: '{a}, which is {p} above the usual {g}.',
      growth: '{m} is on the way up', decline: '{m} is on the way down',
      slopeText: 'A typical {g} went from about {a} at the start to about {b} at the end ({p}).',
      odd: '{t} looks unusual', oddLow: '{m} was {a}, about {p} below the {gs} around it.', oddHigh: '{m} was {a}, about {p} above the {gs} around it.',
      leadShare: '{x} brings in {p} of {m}', leadShareText: '{a}, ahead of {y} with {b}. Seen by {d}.',
      leadAvg: '{x} has the highest {m}', leadAvgText: '{a}, ahead of {y} with {b}. The lowest is {z} with {c}.',
      pareto: '{k} of {n} {d} values make up {p} of {m}', paretoText: 'The other {r} share the rest. Losing one of the top names would show at once.',
      moverUp: '{x} drove the rise in {t}', moverDown: '{x} drove the drop in {t}', moverText: '{m} for {x} changed by {a}; the total changed by {b}.',
      month: '{x} is the strong month', monthText: 'Over the years in this data, {x} averages {p} above a normal month.',
      weekday: '{x} is the busiest day', weekdayText: 'An average {x} brings {p} more {m} than an average day.',
      together: '{x} and {y} move together', opposite: 'When {x} goes up, {y} goes down',
      relText: 'Correlation {r} over {n}. That is a link, not proof that one causes the other.',
      gaps: '{x} is empty in {p} of the rows', gapsText: 'Figures that use {x} only count the {n} that have a value.',
      next: 'Next {g}: about {a}', nextText: 'Likely between {lo} and {hi} for {t}, if the pattern so far holds.', nextErr: ' On past {gs} this method missed by about {e}.',
      grain: { year: 'year', quarter: 'quarter', month: 'month', week: 'week', day: 'day' }, grains: { year: 'years', quarter: 'quarters', month: 'months', week: 'weeks', day: 'days' },
      rows: 'row count', rowsN: '{n} rows', other: 'Everything else', before: 'Before', after: 'After'
    },
    ar: {
      up: 'ارتفاع {m} بنسبة {p} في {t}', down: 'انخفاض {m} بنسبة {p} في {t}',
      changeText: 'من {a} في {t0} إلى {b}.',
      peak: 'أفضل {g} من حيث {m}: {t}', peakText: '{a}، أي أعلى من المعتاد بنسبة {p}.',
      growth: '{m} في اتجاه صاعد', decline: '{m} في اتجاه هابط',
      slopeText: 'انتقل المستوى المعتاد من نحو {a} في البداية إلى نحو {b} في النهاية ({p}).',
      odd: 'قيمة غير معتادة في {t}', oddLow: 'بلغ {m} {a}، أي أقل بنحو {p} من الفترات المجاورة.', oddHigh: 'بلغ {m} {a}، أي أعلى بنحو {p} من الفترات المجاورة.',
      leadShare: '{x}: ‏{p} من {m}', leadShareText: '{a}، يليه {y} بمقدار {b}. حسب {d}.',
      leadAvg: 'أعلى {m}: {x}', leadAvgText: '{a}، يليه {y} بمقدار {b}. والأدنى {z} بمقدار {c}.',
      pareto: '{k} من أصل {n} في «{d}» تشكّل {p} من {m}', paretoText: 'أما البقية وعددها {r} فتتقاسم الباقي. أي تراجع لدى أحد الأوائل سيظهر أثره فوراً.',
      moverUp: '{x} وراء الارتفاع في {t}', moverDown: '{x} وراء الانخفاض في {t}', moverText: 'تغيّر {m} لدى {x} بمقدار {a}، بينما تغيّر الإجمالي بمقدار {b}.',
      month: '{x} هو الشهر الأقوى', monthText: 'على مدى السنوات في هذه البيانات يزيد متوسط {x} بنسبة {p} على الشهر العادي.',
      weekday: '{x} هو اليوم الأنشط', weekdayText: 'يزيد {m} في متوسط يوم {x} بنسبة {p} على اليوم العادي.',
      together: '{x} و {y} يتحركان معاً', opposite: 'كلما ارتفع {x} انخفض {y}',
      relText: 'معامل الارتباط {r} على {n}. هذا ترابط، وليس دليلاً على أن أحدهما سبب للآخر.',
      gaps: '«{x}» فارغ في {p} من الصفوف', gapsText: 'الأرقام المبنية على «{x}» تحسب فقط {n} فيها قيمة.',
      next: 'المتوقع في الفترة القادمة: نحو {a}', nextText: 'غالباً بين {lo} و {hi} في {t} إذا استمر النمط الحالي.', nextErr: ' كان متوسط خطأ هذه الطريقة في الفترات السابقة نحو {e}.',
      grain: { year: 'سنة', quarter: 'ربع', month: 'شهر', week: 'أسبوع', day: 'يوم' }, grains: { year: 'سنوات', quarter: 'أرباع', month: 'أشهر', week: 'أسابيع', day: 'أيام' },
      rows: 'عدد الصفوف', rowsN: '{n} صف', other: 'البقية', before: 'قبل', after: 'بعد'
    }
  };
  function words(lang) { return W[lang === 'ar' ? 'ar' : 'en']; }
  // Names from the sheet are isolated so a Latin name cannot reorder an Arabic sentence (and the reverse).
  function iso(s) { return '\u2068' + String(s) + '\u2069'; }
  function fill(s, vars) { return s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] == null ? m : vars[k]; }); }

  function tools(model, opts) {
    var lang = opts.lang === 'ar' ? 'ar' : 'en', digits = opts.digits === 'arab' ? 'arab' : 'latn';
    var w = words(lang);
    return {
      lang: lang, digits: digits, w: w,
      num: function (v, fmt, signed) {
        if (fmt && fmt.kind === 'integer' && Math.abs(v) < 1000) v = Math.round(v);
        var s = XD.format.compact(Math.abs(v), lang, { digits: digits, format: fmt && fmt.kind !== 'integer' ? fmt : null, precise: true });
        return iso((v < 0 ? '\u2212' : signed ? '+' : '') + s);
      },
      pct: function (v, signed) {
        var a = Math.abs(v), s = XD.format.percent(a, a < 0.1 ? 1 : 0, lang, digits);
        return iso((signed ? (v < 0 ? '\u2212' : '+') : '') + s);
      },
      int: function (v) { return iso(XD.format.number(v, { kind: 'integer' }, lang, digits)); },
      name: function (m) { return m.field === '*' ? w.rows : iso(XD.autodash.measureTitle(m, lang)); },
      q: function (visual, o) { return model.query(visual, Object.assign({ lang: lang, digits: digits, ignoreKeys: opts.ignoreKeys || null }, o || {})); }
    };
  }
  function additive(m) { return m.field === '*' || m.agg === 'sum' || m.agg === 'count'; }
  function median(a) {
    if (!a.length) return NaN;
    var b = a.slice().sort(function (x, y) { return x - y; }), h = b.length >> 1;
    return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2;
  }
  function mean(a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; }

  /* ---------- a time series ready to compare ---------- */
  // The last period is left out while it is still filling up (the data stops before the period does).
  function timeline(model, T, time, measure, filters, grain) {
    if (!time) return null;
    var tryGrain = function (g) {
      var r = T.q({ type: 'line', dimension: time.name, dateGrain: g, measures: [measure], sort: { by: 'label', dir: 'asc' }, filters: filters || null });
      var out = { grain: r.grain, keys: [], labels: [], values: [], format: r.formats[0], partial: false };
      r.keys.forEach(function (k, i) {
        if (!k || typeof k !== 'object') return;
        out.keys.push(k); out.labels.push(r.categories[i]);
        var v = r.series[0] ? r.series[0].data[i] : null;
        out.values.push(v == null && additive(measure) ? 0 : v);
      });
      return out;
    };
    var s = tryGrain(grain || 'auto');
    if (!grain && s.keys.length < 5 && !time.grain) {
      var finer = { year: 'quarter', quarter: 'month', month: 'week', week: 'day' }[s.grain];
      while (finer && s.keys.length < 5) { s = tryGrain(finer); finer = { quarter: 'month', month: 'week', week: 'day' }[s.grain]; }
    }
    var n = s.keys.length, last = s.keys[n - 1];
    if (n > 2 && last && last.max - last.min > DAY && typeof time.max === 'number' && (time.distinct || 0) > n * 2 && time.max < last.max - (last.max - last.min > 7 * DAY ? 1.01 : 1) * DAY) {
      s.partial = true;
      s.keys.pop(); s.labels.pop(); s.values.pop();
    }
    return s;
  }
  I._timeline = function (model, opts, time, measure, filters, grain) { return timeline(model, tools(model, opts || {}), time, measure, filters, grain); };

  function lineVisual(time, grain, m, extra) {
    return Object.assign({ type: 'area', dimension: time.name, dateGrain: grain, measures: [{ field: m.field, agg: m.agg }], sort: { by: 'label', dir: 'asc' } }, extra || {});
  }
  function barVisual(dim, m, d, extra) {
    return Object.assign({ type: 'bar', dimension: dim, measures: [{ field: m.field, agg: m.agg }], sort: { by: 'value', dir: 'desc' }, topN: d > 10 ? 10 : null, others: !(d > 15) }, extra || {});
  }

  /* ---------- what changed, and who is behind it ---------- */
  // Splits the change of an additive measure between two periods by the members of each dimension.
  function contributions(model, T, prof, measure, time, k0, k1, filters) {
    var out = [];
    prof.dims.concat(prof.cal).slice(0, 6).forEach(function (d) {
      if (d.d > 300) return;
      var at = function (k) {
        var r = T.q({ type: 'bar', dimension: d.col.name, measures: [measure], filters: (filters || []).concat([{ field: time.name, kind: 'range', min: k.min, max: k.max, maxExclusive: true }]) });
        var m = new Map();
        r.keys.forEach(function (key, i) { m.set(key, { v: r.series[0].data[i] || 0, label: r.categories[i] }); });
        return m;
      };
      var a = at(k0), b = at(k1), items = [];
      new Set(Array.from(a.keys()).concat(Array.from(b.keys()))).forEach(function (key) {
        var x = a.get(key), y = b.get(key);
        items.push({ key: key, name: (y || x).label, from: x ? x.v : 0, to: y ? y.v : 0, delta: (y ? y.v : 0) - (x ? x.v : 0) });
      });
      items.sort(function (p, q) { return Math.abs(q.delta) - Math.abs(p.delta); });
      var churn = items.reduce(function (s, it) { return s + Math.abs(it.delta); }, 0);
      if (items.length > 1 && churn > 0) out.push({ field: d.col.name, items: items, focus: Math.abs(items[0].delta) / churn - 1 / items.length });
    });
    return out.sort(function (p, q) { return q.focus - p.focus; });
  }

  /**
   * I.explain(model, visual, opts) -> null | { measure, from, to, delta, pct, t0, t1, format, dims: [{ field, items }] }
   * The last complete period against the one before it (the same comparison a number card shows).
   */
  I.explain = function (model, visual, opts) {
    opts = opts || {};
    var prof = XD.autodash.profile(model.table), T = tools(model, opts);
    var m = (visual && visual.measures && visual.measures[0]) || prof.primary;
    var col = visual && visual.dimension ? model.column(visual.dimension) : null;
    var time = col && col.type === 'date' ? col : prof.time;
    if (!time || !additive(m)) return null;
    var filters = (visual && visual.filters) || [];
    var s = timeline(model, T, time, m, filters, col && col === time && visual.dateGrain && visual.dateGrain !== 'auto' ? visual.dateGrain : null);
    var n = s ? s.values.length : 0;
    if (n < 2) return null;
    var a = s.values[n - 2] || 0, b = s.values[n - 1] || 0;
    return {
      measure: m, from: a, to: b, delta: b - a, pct: a ? (b - a) / Math.abs(a) : null, t0: s.labels[n - 2], t1: s.labels[n - 1],
      format: s.format, grain: s.grain, dims: contributions(model, T, prof, m, time, s.keys[n - 2], s.keys[n - 1], filters)
    };
  };
  /** Rows for a waterfall: before, the biggest movers of one dimension, the rest, after. */
  I.steps = function (ex, dimIndex, lang, max) {
    var d = ex.dims[dimIndex || 0], w = words(lang);
    if (!d) return null;
    max = max || 6;
    var items = d.items.filter(function (it) { return it.delta; }), top = items.slice(0, max), rest = items.slice(max);
    top.sort(function (a, b) { return b.delta - a.delta; });
    var cats = [ex.t0], vals = [ex.from], kinds = ['total'];
    top.forEach(function (it) { cats.push(it.name); vals.push(it.delta); kinds.push('delta'); });
    if (rest.length) { cats.push(w.other); vals.push(rest.reduce(function (s, it) { return s + it.delta; }, 0)); kinds.push('delta'); }
    cats.push(ex.t1); vals.push(ex.to); kinds.push('total');
    return { categories: cats, keys: null, steps: kinds, series: [{ name: ex.measure.field === '*' ? w.rows : XD.autodash.measureTitle(ex.measure, lang), field: ex.measure.field, agg: ex.measure.agg, data: vals, format: ex.format }], total: [ex.to] };
  };

  /* ---------- the list ---------- */
  /**
   * I.build(model, { lang, digits, limit }) -> [{ id, kind, tone: 'up'|'down'|'neutral'|'warn', score, title, text, visual }]
   * Best first. Follows the model's current filters.
   */
  I.build = function (model, opts) {
    opts = opts || {};
    var prof = XD.autodash.profile(model.table), T = tools(model, opts), w = T.w, out = [];
    var rows = model.filteredRowCount();
    if (!rows || !(model.table.columns || []).length) return [];
    var m = prof.primary, name = T.name(m), add = additive(m);
    function push(kind, tone, score, title, text, vars, visual) {
      title = fill(title, vars); title = title.replace(/^(\u2068?)([a-z])/, function (x, p, c) { return p + c.toUpperCase(); });
      out.push({ id: kind + ':' + out.length, kind: kind, tone: tone, score: score, title: title, text: fill(text, vars), visual: visual || null });
    }

    /* time */
    var s = null;
    try { s = prof.time ? timeline(model, T, prof.time, m, null, null) : null; } catch (_) { s = null; }
    if (s && s.values.length >= 3) {
      var v = s.values, n = v.length, g = w.grain[s.grain], gs = w.grains[s.grain];
      var known = v.filter(function (x) { return x != null; }), avg = mean(known), med = median(known);
      var a = v[n - 2], b = v[n - 1], change = a ? (b - a) / Math.abs(a) : null;
      if (change != null && Math.abs(change) >= 0.02) {
        push('change', change > 0 ? 'up' : 'down', 70 + Math.min(20, Math.abs(change) * 60), change > 0 ? w.up : w.down, w.changeText,
          { m: name, p: T.pct(change), t: iso(s.labels[n - 1]), t0: iso(s.labels[n - 2]), a: T.num(a, s.format), b: T.num(b, s.format) }, lineVisual(prof.time, s.grain, m));
        if (add) {
          var cs = contributions(model, T, prof, m, prof.time, s.keys[n - 2], s.keys[n - 1], null), c0 = null;
          cs.some(function (c) { var it = c.items[0]; if ((it.delta > 0) === (b > a) && Math.abs(it.delta) >= 0.3 * Math.abs(b - a) && Math.abs(it.delta) <= 2 * Math.abs(b - a) && it.key != null) { c0 = { c: c, it: it }; return true; } return false; });
          if (c0) push('mover', b > a ? 'up' : 'down', 78, b > a ? w.moverUp : w.moverDown, w.moverText,
            { x: iso(c0.it.name), t: iso(s.labels[n - 1]), m: name, a: T.num(c0.it.delta, s.format, true), b: T.num(b - a, s.format, true) },
            lineVisual(prof.time, s.grain, m, { series: c0.c.items.length <= 8 ? c0.c.field : null, type: 'line', filters: c0.c.items.length <= 8 ? null : [{ field: c0.c.field, kind: 'in', values: [c0.it.key] }] }));
        }
      }
      if (n >= 5 && known.length === n) {
        /* direction: first and last third, medians so one spike cannot make a trend */
        var third = Math.max(2, Math.floor(n / 3)), head = median(v.slice(0, third)), tail = median(v.slice(n - third)), rel = head ? (tail - head) / Math.abs(head) : 0;
        var rises = 0; for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) rises += v[j] > v[i] ? 1 : v[j] < v[i] ? -1 : 0;
        var tau = rises / (n * (n - 1) / 2);
        if (Math.abs(rel) >= 0.08 && Math.abs(tau) >= 0.25 && (rel > 0) === (tau > 0)) push('trend', rel > 0 ? 'up' : 'down', 72 + Math.min(16, Math.abs(tau) * 16), rel > 0 ? w.growth : w.decline, w.slopeText,
          { m: name, g: g, a: T.num(head, s.format), b: T.num(tail, s.format), p: T.pct(rel, true) }, lineVisual(prof.time, s.grain, m));
        /* one period that does not fit its neighbours */
        var res = v.map(function (x, q) { return x - median(v.slice(Math.max(0, q - 3), q).concat(v.slice(q + 1, q + 4))); });
        var spread = median(res.map(function (x) { return Math.abs(x - median(res)); })) * 1.4826, oi = -1;
        res.forEach(function (x, q) { if (oi < 0 || Math.abs(x) > Math.abs(res[oi])) oi = q; });
        var around = v[oi] - res[oi], off = around ? res[oi] / Math.abs(around) : 0;
        if (n >= 8 && spread > 0 && Math.abs(res[oi]) > 3.5 * spread && Math.abs(off) >= 0.2) push('odd', 'warn', 74 + Math.min(14, Math.abs(res[oi]) / spread), w.odd, off < 0 ? w.oddLow : w.oddHigh,
          { t: iso(s.labels[oi]), m: name, a: T.num(v[oi], s.format), p: T.pct(off), gs: gs }, lineVisual(prof.time, s.grain, m));
        var pi = v.indexOf(Math.max.apply(null, v));
        if (med > 0 && pi !== oi && (v[pi] - med) / med >= 0.15) push('peak', 'neutral', 52 + Math.min(12, (v[pi] - med) / med * 10), w.peak, w.peakText,
          { t: iso(s.labels[pi]), g: g, m: name, a: T.num(v[pi], s.format), p: T.pct((v[pi] - med) / med) }, lineVisual(prof.time, s.grain, m));
        /* a careful look ahead */
        var fc = XD.forecast ? XD.forecast.run(v, { horizon: 3, season: XD.forecast.season(s.grain) }) : null;
        if (fc && n >= 8 && avg > 0 && fc.error != null && fc.error < 0.35) {
          var nb = XD.forecast.nextBuckets(s.keys[n - 1], s.grain, 1)[0];
          push('next', 'neutral', 66 - fc.error * 40, w.next, w.nextText + w.nextErr,
            { g: g, gs: gs, a: T.num(fc.values[0], s.format), lo: T.num(fc.lo[0], s.format), hi: T.num(fc.hi[0], s.format), t: iso(XD.format.date(nb.min, s.grain, T.lang, T.digits)), e: T.pct(fc.error) },
            lineVisual(prof.time, s.grain, m, { type: 'line', forecast: Math.max(3, Math.min(12, Math.round(n / 4))) }));
        }
      }
      season(model, T, prof, m, s, push);
    }

    /* who leads */
    var lead = 0;
    prof.dims.forEach(function (d) {
      if (lead >= 2 || d.d < 2 || d.d > 500 || (prof.n > 20 && d.d / prof.n > 0.8)) return;
      var r = T.q({ type: 'bar', dimension: d.col.name, measures: [m], sort: { by: 'value', dir: 'desc' } });
      var data = r.series[0].data, live = [];
      r.keys.forEach(function (k, q) { if (k != null && data[q] != null) live.push(q); });
      if (live.length < 2) return;
      var x = live[0], y = live[1], z = live[live.length - 1], tot = r.total[0], fmt = r.formats[0], share = add && tot > 0 ? data[x] / tot : null;
      if (add && live.every(function (q) { return data[q] >= 0; })) {
        if (share == null || share < 0.05 || share < 1.15 / live.length) return;
        lead++;
        push('leader', 'neutral', 62 + Math.min(18, (share - 1 / live.length) * 40) - lead * 3, w.leadShare, w.leadShareText,
          { x: iso(r.categories[x]), y: iso(r.categories[y]), p: T.pct(share), m: name, a: T.num(data[x], fmt), b: T.num(data[y], fmt), d: iso(d.col.name) }, barVisual(d.col.name, m, d.d));
        if (live.length >= 8) {
          var acc = 0, k = 0;
          while (k < live.length && acc < 0.8 * tot) acc += data[live[k++]];
          if (k / live.length <= 0.5) push('pareto', 'neutral', 60 + (0.5 - k / live.length) * 40, w.pareto, w.paretoText,
            { k: T.int(k), n: T.int(live.length), r: T.int(live.length - k), d: iso(d.col.name), p: T.pct(acc / tot), m: name }, barVisual(d.col.name, m, d.d, { topN: Math.min(25, Math.max(10, k)), others: false }));
        }
      } else if (!add && data[y] && Math.abs(data[x] - data[z]) / Math.max(Math.abs(data[x]), 1e-9) >= 0.08) {
        lead++;
        push('leader', 'neutral', 60 - lead * 3, w.leadAvg, w.leadAvgText,
          { x: iso(r.categories[x]), y: iso(r.categories[y]), z: iso(r.categories[z]), m: name, a: T.num(data[x], fmt), b: T.num(data[y], fmt), c: T.num(data[z], fmt) }, barVisual(d.col.name, m, d.d));
      }
    });
    if (prof.entity && prof.measures[0]) {
      prof.dims.slice(0, 2).some(function (d) {
        var am = { field: prof.measures[0].field, agg: 'avg' }, r = T.q({ type: 'bar', dimension: d.col.name, measures: [am], sort: { by: 'value', dir: 'desc' } }), data = r.series[0].data, L = r.keys.length;
        if (L < 2 || r.keys[0] == null || !(data[0] > 0) || (data[0] - data[L - 1]) / data[0] < 0.08) return false;
        push('leader', 'neutral', 68, w.leadAvg, w.leadAvgText, { x: iso(r.categories[0]), y: iso(r.categories[1]), z: iso(r.categories[L - 1]), m: T.name(am), a: T.num(data[0], r.formats[0]), b: T.num(data[1], r.formats[0]), c: T.num(data[L - 1], r.formats[0]) }, barVisual(d.col.name, am, d.d));
        return true;
      });
    }
    relation(model, T, prof, push);

    /* gaps */
    prof.measures.slice(0, 3).map(function (x) { return x.col; }).concat(prof.dims.slice(0, 4).map(function (x) { return x.col; })).some(function (c) {
      var p = (c.nulls || 0) / Math.max(1, prof.n);
      if (p < 0.1) return false;
      push('gaps', 'warn', 40 + p * 30, w.gaps, w.gapsText, { x: iso(c.name), p: T.pct(p), n: fill(w.rowsN, { n: T.int(prof.n - c.nulls) }) }, null);
      return true;
    });
    out.sort(function (x, y) { return y.score - x.score; });
    return out.slice(0, opts.limit || 8);
  };

  // Strong month over several years, or strong weekday over many weeks.
  function season(model, T, prof, m, s, push) {
    var time = prof.time, w = T.w;
    if (!additive(m)) return;
    if (s.grain === 'month' && s.values.length >= 24) {
      var sum = new Array(12).fill(0), cnt = new Array(12).fill(0);
      s.keys.forEach(function (k, i) { var mo = new Date(k.min).getUTCMonth(); sum[mo] += s.values[i]; cnt[mo]++; });
      var avgs = sum.map(function (x, i) { return cnt[i] ? x / cnt[i] : null; }), known = avgs.filter(function (x) { return x != null; }), avg = mean(known), hi = avgs.indexOf(Math.max.apply(null, known));
      var steady = s.keys.every(function (k, i) { return new Date(k.min).getUTCMonth() !== hi || s.values[i] > avg; });
      if (avg > 0 && steady && (avgs[hi] - avg) / avg >= 0.12) push('month', 'neutral', 64, w.month, w.monthText,
        { x: iso(new Intl.DateTimeFormat(T.lang === 'ar' ? 'ar' : 'en', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, hi, 1))), p: T.pct((avgs[hi] - avg) / avg) }, { type: 'column', dimension: time.name, dateGrain: 'month', measures: [{ field: m.field, agg: m.agg }], sort: { by: 'label', dir: 'asc' } });
      return;
    }
    if (time.grain || (time.distinct || 0) < 56 || (time.max - time.min) / DAY < 56 || (time.max - time.min) / DAY > 4000) return;
    var r = T.q({ type: 'line', dimension: time.name, dateGrain: 'day', measures: [m], sort: { by: 'label', dir: 'asc' } }, { maxCategories: 5000 });
    var ws = new Array(7).fill(0), wc = new Array(7).fill(0), q2 = 0, qn = 0;
    r.keys.forEach(function (k, i) { if (!k) return; var d = new Date(k.min).getUTCDay(), x = r.series[0].data[i]; ws[d] += x || 0; wc[d]++; q2 += (x || 0) * (x || 0); qn++; });
    if (wc.some(function (c) { return c < 8; })) return;
    var wa = ws.map(function (x, i) { return x / wc[i]; }), all = mean(wa), top = wa.indexOf(Math.max.apply(null, wa)), lift = all > 0 ? (wa[top] - all) / all : 0;
    // far enough from an average day to be more than the luck of the draw (seven days are compared at once)
    var sd = Math.sqrt(Math.max(0, q2 / qn - Math.pow(ws.reduce(function (t, x) { return t + x; }, 0) / qn, 2)));
    if (lift >= 0.18 && sd > 0 && (wa[top] - all) / (sd / Math.sqrt(wc[top])) >= 2.8) push('weekday', 'neutral', 50 + Math.min(14, lift * 20), w.weekday, w.weekdayText,
      { x: iso(new Intl.DateTimeFormat(T.lang === 'ar' ? 'ar' : 'en', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 7 + top))), p: T.pct(lift), m: T.name(m) }, { type: 'heatmap', dimension: time.name, dateGrain: 'day', measures: [{ field: m.field, agg: m.agg }], sort: { by: 'label', dir: 'asc' } });
  }

  function relation(model, T, prof, push) {
    var cols = prof.measures.slice(0, 5).map(function (x) { return model._col(x.field); }), mask = model._mask(null).mask, n = model.rowCount, best = null, w = T.w;
    for (var a = 0; a < cols.length; a++) for (var b = a + 1; b < cols.length; b++) {
      var x = cols[a].num, y = cols[b].num, c = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (var i = 0; i < n; i++) { if (!mask[i] || x[i] !== x[i] || y[i] !== y[i]) continue; c++; sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; syy += y[i] * y[i]; sxy += x[i] * y[i]; }
      if (c < 30) continue;
      var vx = sxx - sx * sx / c, vy = syy - sy * sy / c, r = vx > 0 && vy > 0 ? (sxy - sx * sy / c) / Math.sqrt(vx * vy) : 0;
      // 0.995 and above is the same column twice (a total and its net), which tells the reader nothing
      if (Math.abs(r) >= 0.5 && Math.abs(r) < 0.995 && (!best || Math.abs(r) > Math.abs(best.r))) best = { r: r, a: a, b: b, n: c };
    }
    if (!best) return;
    var fa = prof.measures[best.a].field, fb = prof.measures[best.b].field;
    push('relation', 'neutral', 44 + Math.abs(best.r) * 12, best.r > 0 ? w.together : w.opposite, w.relText,
      { x: iso(fa), y: iso(fb), r: iso(XD.format.number(best.r, { kind: 'number', decimals: 2 }, T.lang, T.digits)), n: fill(w.rowsN, { n: T.int(best.n) }) },
      { type: 'scatter', dimension: null, measures: [{ field: fa, agg: 'sum' }, { field: fb, agg: 'sum' }], sort: { by: 'label', dir: 'asc' } });
  }
})(globalThis.XD = globalThis.XD || {});
