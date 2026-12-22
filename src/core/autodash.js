/* XD.autodash — builds a sensible default dashboard from a Table, and re-binds a saved
   dashboard to refreshed data by column name. */
(function (XD) {
  'use strict';

  var A = XD.autodash = XD.autodash || {};

  var T = {
    en: {
      dashboard: 'Dashboard', overview: 'Overview', records: 'Records', details: 'Data details',
      by: ' by ', and: ' and ', total: 'Total ', avg: 'Average ', min: 'Lowest ', max: 'Highest ', median: 'Median ',
      countOf: 'Number of ', distinct: 'Distinct ', trend: ' trend', vs: ' vs ', top: ' (top {n})'
    },
    ar: {
      dashboard: 'لوحة المعلومات', overview: 'نظرة عامة', records: 'عدد السجلات', details: 'تفاصيل البيانات',
      by: ' حسب ', and: ' و', total: 'إجمالي ', avg: 'متوسط ', min: 'أدنى ', max: 'أعلى ', median: 'وسيط ',
      countOf: 'عدد ', distinct: 'عدد القيم المختلفة في ', trend: 'اتجاه ', vs: ' مقابل ', top: ' (أعلى {n})'
    }
  };
  function tr(lang) { return T[lang === 'ar' ? 'ar' : 'en']; }

  function norm(s) {
    return ' ' + String(s == null ? '' : s).replace(/[ً-ٰٟـ]/g, '').replace(/[آأإ]/g, 'ا')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-.\/\\()\[\]:#]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase() + ' ';
  }

  var M_STRONG = /(sales|revenue|amount|amt|turnover|income|profit|net|value|total|gmv|مبيعات|ايراد|مبلغ|قيمة|قيمه|اجمالي|صافي|ربح|ارباح|دخل)/;
  var M_MEDIUM = /(quantity|qty|units|cost|expense|salary|wage|budget|paid|payment|balance|spend|target|كمية|كميه|تكلفة|تكلفه|مصروف|راتب|رواتب|ميزانية|مدفوع|رصيد|عدد|هدف|بدل|علاوة|علاوه|رسوم|ايجار|ضريبة|ضريبه|عمولة|عموله|مكافاة|مكافأة|قسط)/;
  // short English words are matched whole: "rent" must not fire on "Parent" or "Current"
  var M_MEDIUM_W = / (bonus|allowance|allowances|fee|fees|rent|tax|commission|deduction|deductions|overtime|loan|deposit|debit|credit|charge|charges) /;
  var M_AVG = /(price|rate|ratio|score|rating|age|percent|pct|discount|margin|avg|average|mean|temperature|duration|days|grade|level|floor|stars|rank|سعر|مستوى|طابق|تقدير|نسبة|نسبه|معدل|متوسط|عمر|تقييم|درجة|درجه|خصم|هامش|مدة|مده)/;
  var D_HINT = /(region|country|city|state|area|category|type|status|department|dept|product|branch|segment|channel|group|class|gender|brand|store|team|customer|supplier|منطقة|منطقه|دولة|دوله|مدينة|مدينه|فئة|فئه|نوع|حالة|حاله|قسم|ادارة|اداره|منتج|فرع|قطاع|قناة|قناه|مجموعة|مجموعه|تصنيف|جنس|محافظة|محافظه|ولاية|ولايه|علامة|متجر|فريق|عميل|مورد)/;
  var T_BAD = /(birth|dob|expiry|expire|ميلاد|انتهاء)/;
  var TOTALISH = /^(total|net|gross|sum|إجمالي|اجمالي|مجموع|صافي|المجموع|الإجمالي|الاجمالي)/i;

  function rowsOf(table) { return (table && table.rows ? table.rows.length : 0); }

  // coordinates are numbers, but neither their sum nor their average is a headline figure
  var GEO = / (lat|latitude|lng|lon|long|longitude) |خط الطول|خط العرض|احداثي/;

  function aggFor(col) {
    if (col.format && col.format.kind === 'percent') return 'avg';
    if (/[%٪]/.test(String(col.name))) return 'avg';                     // "Completion %": a share, never a sum
    var nm = norm(col.name);
    if (M_AVG.test(nm) && !M_STRONG.test(nm)) return 'avg';
    // A small whole-number scale nobody labelled (1-5 codes, yes/no flags as 0/1): its average says something,
    // its sum does not. Period columns of a crosstab ("2021", "Q1", "Jan") hold counts and stay sums.
    var period = /[0-9٠-٩]/.test(String(col.name)) || !!(XD.parse && XD.parse._internals && XD.parse._internals.monthOf(String(col.name).trim()));
    if (!period && col.format && col.format.kind === 'integer' && (col.distinct || 0) <= 10 && col.max <= 10 && col.min >= 0 && !M_STRONG.test(nm) && !(M_MEDIUM.test(nm) || M_MEDIUM_W.test(nm))) return 'avg';
    return 'sum';
  }
  function hinted(col) {
    var nm = norm(col.name), kind = col.format && col.format.kind;
    return M_STRONG.test(nm) || (M_MEDIUM.test(nm) || M_MEDIUM_W.test(nm)) || M_AVG.test(nm) || kind === 'currency' || kind === 'percent' || /[%٪]/.test(String(col.name));
  }

  function analyse(table) {
    var n = rowsOf(table), cols = (table && table.columns) || [];
    var measures = [], dims = [], cal = [], times = [];
    cols.forEach(function (col, i) {
      var fill = n ? 1 - (col.nulls || 0) / n : 0, nm = norm(col.name), score;
      if (col.role === 'measure' && col.type === 'number') {
        if (fill <= 0) return;
        score = 1 + (M_STRONG.test(nm) ? 3 : 0) + ((M_MEDIUM.test(nm) || M_MEDIUM_W.test(nm)) ? 2 : 0) + (col.format && col.format.kind === 'currency' ? 1.5 : 0)
          - (col.format && col.format.kind === 'percent' ? 1 : 0) - (M_AVG.test(nm) && !M_STRONG.test(nm) ? 0.5 : 0);
        if ((col.distinct || 0) <= 1) score -= 5;
        if (GEO.test(nm)) score -= 5;
        score = score * (0.5 + fill / 2) - i * 0.001;
        measures.push({ col: col, score: score, agg: aggFor(col), hint: hinted(col) });
      } else if (col.role === 'time' && col.type === 'date') {
        if ((col.distinct || 0) < 2 || fill <= 0) return;
        score = (col.grain === 'year' ? 1.5 : 3) + (T_BAD.test(nm) ? -2 : 0);
        score = score * (0.4 + 0.6 * fill) - i * 0.001;
        times.push({ col: col, score: score });
      } else if (col.role === 'dimension' && (col.type === 'category' || col.type === 'text')) {
        var d = col.distinct || 0;
        if (d < 2 || fill <= 0) return;
        score = d <= 6 ? 2.5 : d <= 15 ? 3 : d <= 30 ? 2 : d <= 100 ? 1 : 0.3;
        if (D_HINT.test(nm)) score += 1;
        if (n >= 8 && d / n > 0.8) score *= 0.3;                    // (nearly) one member per row: nothing to compare
        score = score * (0.3 + 0.7 * fill) - i * 0.001;
        (Array.isArray(col.order) && col.order.length ? cal : dims).push({ col: col, score: score, d: d });
      }
    });
    function desc(a, b) { return b.score - a.score; }
    measures.sort(desc); dims.sort(desc); times.sort(desc); cal.sort(desc);
    return { n: n, measures: measures, dims: dims, cal: cal, times: times };
  }

  /**
   * What the sheet is about, in the order a reader cares: used by the automatic dashboard, the insights and the
   * questions box, so the three always agree on "the" measure.
   * -> { n, measures: [{ field, agg, col }], dims: [{ col, d }], cal: [{ col, d }], time: Column | null, entity, primary: { field, agg } }
   */
  A.profile = function (table) {
    var info = analyse(table), n = info.n;
    var M = info.measures.filter(function (m) { return m.score > -2; });
    var named = M.filter(function (m) { return m.hint; });
    M = named.concat(M.filter(function (m) { return !m.hint; }));
    var entity = n >= 8 && M.length > 0 && !M_STRONG.test(norm(M[0].col.name)) && ((table && table.columns) || []).some(function (c) {
      return c.role === 'id' && (c.distinct || 0) >= n * 0.98 && !(c.nulls > 0);
    });
    var count = { field: '*', agg: 'count' };
    return {
      n: n, entity: entity,
      measures: M.map(function (m) { return { field: m.col.name, agg: entity ? 'avg' : m.agg, col: m.col }; }),
      dims: info.dims.map(function (d) { return { col: d.col, d: d.d }; }),
      cal: info.cal.map(function (d) { return { col: d.col, d: d.d }; }),
      time: info.times[0] && !T_BAD.test(norm(info.times[0].col.name)) ? info.times[0].col : null,
      primary: !M.length || entity ? count : { field: M[0].col.name, agg: M[0].agg }
    };
  };
  /** The aggregation that suits a numeric column ('sum' or 'avg'). */
  A.aggFor = aggFor;
  A.kpiTitle = function (m, lang) { return kpiTitle(m, lang); };
  A.measureTitle = function (m, lang) { return measureTitle(m, lang); };

  // Value per member of a dimension for one measure (sum / avg / count), straight from the rows.
  function memberValues(table, dimName, m) {
    var cols = table.columns || [], di = -1, mi = -1, i;
    for (i = 0; i < cols.length; i++) { if (cols[i].name === dimName) di = i; if (m && cols[i].name === m.field) mi = i; }
    if (di < 0) return [];
    var acc = new Map(), rows = table.rows || [];
    for (i = 0; i < rows.length; i++) {
      var r = rows[i]; if (!r) continue;
      var k = r[di]; if (k == null || k === '') continue;
      var a = acc.get(k); if (!a) { a = { s: 0, n: 0 }; acc.set(k, a); }
      if (mi < 0 || m.agg === 'count') { a.s++; a.n++; continue; }
      var v = r[mi]; if (typeof v !== 'number' || !isFinite(v)) continue;
      a.s += v; a.n++;
    }
    var out = [];
    acc.forEach(function (a) { if (a.n) out.push(m && m.agg === 'avg' ? a.s / a.n : a.s); });
    return out;
  }
  // True when every member comes out (nearly) the same: a ranked chart of equal bars tells the reader nothing.
  function lowSpread(table, dimName, m) {
    var vals = memberValues(table, dimName, m);
    if (vals.length < 3) return false;
    var lo = Infinity, hi = -Infinity;
    vals.forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; });
    var top = Math.max(Math.abs(lo), Math.abs(hi));
    return top > 0 && (hi - lo) / top < 0.03;
  }

  function kpiTitle(m, lang) {
    var t = tr(lang), f = m.field;
    if (f === '*') return t.records;
    switch (m.agg) {
      case 'sum': return TOTALISH.test(String(f).trim()) ? String(f) : t.total + f;
      case 'avg': return /^(average|avg|متوسط|معدل)/i.test(String(f).trim()) ? String(f) : t.avg + f;
      case 'min': return t.min + f;
      case 'max': return t.max + f;
      case 'median': return t.median + f;
      case 'distinct': return t.distinct + f;
      case 'count': return t.countOf + f;
      default: return String(f);
    }
  }
  function measureTitle(m, lang) {
    var t = tr(lang), f = m.field;
    if (m.label) return String(m.label);
    if (f === '*' || f == null) return t.records;
    switch (m.agg) {
      case 'avg': return /^(average|avg|متوسط|معدل)/i.test(String(f).trim()) ? String(f) : t.avg + f;
      case 'min': return t.min + f;
      case 'max': return t.max + f;
      case 'median': return t.median + f;
      case 'distinct': return t.distinct + f;
      case 'count': return t.countOf + f;
      default: return String(f);
    }
  }

  /** Auto title for a visual (what an empty `title` means). */
  A.titleFor = function (visual, lang) {
    if (!visual) return '';
    var t = tr(lang), ms = (visual.measures && visual.measures.length ? visual.measures : [{ field: '*', agg: 'count' }]);
    if (visual.type === 'table' && !visual.dimension) return t.details;
    if (visual.type === 'kpi' || visual.type === 'gauge') return kpiTitle(ms[0], lang);
    if (visual.type === 'scatter' && ms.length >= 2 && !visual.dimension) return measureTitle(ms[0], lang) + t.vs + measureTitle(ms[1], lang);
    var names = ms.slice(0, 3).map(function (m) { return measureTitle(m, lang); });
    var head = names.join(lang === 'ar' ? ' و' : ', ');
    if (visual.type === 'scatter' && ms.length >= 2) head = names[0] + t.vs + names[1];
    if (!visual.dimension) return head;
    var out = head + t.by + visual.dimension;
    if (visual.series) out += t.and + visual.series;
    // a ranked list without its "Other" bar shows only part of the members: say so
    if (visual.topN > 0 && visual.others === false && visual.type !== 'table' && visual.type !== 'matrix') out += t.top.replace('{n}', String(visual.topN));
    return out;
  };

  function baseVisual(type, extra) {
    var v = {
      id: '', type: type, title: '', dimension: null, dateGrain: null, series: null,
      measures: [{ field: '*', agg: 'count' }], sort: { by: 'value', dir: 'desc' }, topN: null, others: true,
      stacked: false, showLabels: false, layout: { x: 0, y: 0, w: 6, h: 4 }
    };
    for (var k in extra) v[k] = extra[k];
    return v;
  }

  // A ranked chart over a long list: the top N alone, because an "Other" bar holding most of the total
  // would flatten every real bar. Short lists (up to 1.5 x N members) keep their "Other" bar.
  function ranked(v, d, n, lang) {
    v.topN = n;
    if (d > n * 1.5) { v.others = false; v.title = A.titleFor(v, lang); }
    return v;
  }

  function genericName(name) { return !name || /^(sheet|ورقة|ورقه|feuil|data)\s*\d*$/i.test(String(name).trim()); }

  /**
   * XD.autodash.build(table, { lang?, title?, theme?, palette? }) -> Dashboard
   */
  A.build = function (table, opts) {
    opts = opts || {};
    table = table || { name: '', columns: [], rows: [] };
    var lang = opts.lang === 'ar' || opts.lang === 'en' ? opts.lang
      : (table.lang === 'ar' || table.lang === 'en' ? table.lang : (XD.parse && XD.parse.detectLang ? XD.parse.detectLang(table) : 'en'));
    var t = tr(lang), info = analyse(table), n = info.n;
    var M = info.measures.filter(function (m) { return m.score > -2; }), D = info.dims, TM = info.times[0] || null, CAL = info.cal[0] || null;
    // Columns whose name or format says "amount" come first; plain numbers nobody labelled (codes, grades,
    // counters) only get headline cards when there is nothing better.
    var named = M.filter(function (m) { return m.hint; });
    var KM = named.length ? named : M;
    M = named.concat(M.filter(function (m) { return !m.hint; }));
    var count = { field: '*', agg: 'count' };
    // one member per row: counting rows by that column draws bars that are all 1
    function flat(dim) { return dim.d >= n - (dim.col.nulls || 0); }
    var primary = M.length ? { field: M[0].col.name, agg: M[0].agg } : count;
    // One row per person / asset / item (an id that never repeats) and no money-flow column such as sales:
    // the rows themselves are what the charts should count ("Employees by department"), and the numbers
    // (salary, age) are attributes that read best as averages. Adding up salaries by hire month says nothing.
    var entity = n >= 8 && M.length > 0 && !M_STRONG.test(norm(M[0].col.name)) && (table.columns || []).some(function (c) {
      return c.role === 'id' && (c.distinct || 0) >= n * 0.98 && !(c.nulls > 0);
    });
    var attr = M.length ? { field: M[0].col.name, agg: 'avg' } : count;
    if (entity) primary = count;
    // charts that split a whole need an additive measure
    var additive = primary.agg === 'sum' || primary.agg === 'count' ? primary : (function () {
      for (var i = 0; i < M.length; i++) if (M[i].agg === 'sum') return { field: M[i].col.name, agg: 'sum' };
      return count;
    })();
    var visuals = [], seq = 0;
    function add(v) { v.id = 'v' + (++seq); visuals.push(v); return v; }
    function cp(m) { return { field: m.field, agg: m.agg }; }

    /* --- KPI cards (3-5) --- */
    var kpis = [];
    KM.slice(0, 4).forEach(function (m) { kpis.push({ field: m.col.name, agg: m.agg }); });
    if (KM.length === 1) {
      var only = KM[0].col.name;
      if (KM[0].agg === 'sum') kpis.push({ field: only, agg: 'avg' });
      if (!D.length && !TM) { kpis.push({ field: only, agg: 'min' }); kpis.push({ field: only, agg: 'max' }); }
    } else if (KM.length === 2 || KM.length === 3) {
      if (KM[0].agg === 'sum' && kpis.length < 4) kpis.push({ field: KM[0].col.name, agg: 'avg' });
    }
    kpis = kpis.slice(0, 4);
    kpis.push(cp(count));
    if (kpis.length < 3) {
      // no numbers to add up: say how many different members the larger dimensions have
      // ("2 genders" or one member per row would tell the reader nothing)
      var pool = D.concat(info.cal);
      for (var pi = 0; pi < pool.length && kpis.length < 4; pi++) if (pool[pi].d > 6 && !flat(pool[pi])) kpis.push({ field: pool[pi].col.name, agg: 'distinct' });
    }
    if (!(table.columns || []).length) kpis = [cp(count)];
    // Five cards do not fit one row of 12 columns at a readable size: three on top, two below.
    var rowsOfKpis = kpis.length === 5 ? [[4, 4, 4], [6, 6]] : [{ 1: [12], 2: [6, 6], 3: [4, 4, 4], 4: [3, 3, 3, 3] }[kpis.length] || [12]];
    // With a date column each card also gets a monthly series: the card draws a sparkline and the change
    // against the previous (complete) period. Its headline figure is still the total over every row.
    var kpiTime = TM && n > 1 && !entity && !T_BAD.test(norm(TM.col.name)) ? TM.col : null;
    var ki = 0;
    rowsOfKpis.forEach(function (widths, ry) {
      var x = 0;
      widths.forEach(function (w) {
        var m = kpis[ki++];
        var extra = { title: kpiTitle(m, lang), measures: [m], layout: { x: x, y: ry * 2, w: w, h: 2 } };
        if (kpiTime) {
          extra.dimension = kpiTime.name;
          extra.dateGrain = kpiTime.grain === 'year' ? 'year' : kpiTime.grain === 'quarter' ? 'quarter' : 'month';
          extra.sort = { by: 'label', dir: 'asc' };
        }
        if (ki === 1) extra.highlight = true; // the first figure is the headline of the page
        add(baseVisual('kpi', extra));
        x += w;
      });
    });
    var kpiRows = rowsOfKpis.length * 2;

    /* --- charts --- */
    var tiles = [], usedDims = Object.create(null);
    var small = D.filter(function (d) { return d.d >= 2 && d.d <= 6; });
    var donutDim = small[0] || null;
    var rankDims = D.filter(function (d) { return !donutDim || d !== donutDim; });
    var singleDim = D.length === 1 ? D[0] : null;

    if (n > 1 && TM) {
      tiles.push({ w: 8, v: baseVisual('line', {
        title: lang === 'ar' ? t.trend + measureTitle(primary, lang) : measureTitle(primary, lang) + t.trend,
        dimension: TM.col.name, dateGrain: 'auto', measures: [cp(primary)], sort: { by: 'label', dir: 'asc' }
      }) });
    } else if (n > 1 && CAL) {
      tiles.push({ w: 8, v: baseVisual('column', {
        title: measureTitle(primary, lang) + t.by + CAL.col.name,
        dimension: CAL.col.name, measures: [cp(primary)], sort: { by: 'label', dir: 'asc' }
      }) });
      usedDims[CAL.col.name] = true;
    }
    // with a single dimension the donut shows the row counts and the bar the measure, unless every member
    // has exactly one row (then the counts are all 1 and the measure is the only thing worth splitting)
    var dm = singleDim && primary.field !== '*' && !flat(singleDim) ? cp(count) : cp(additive);
    if (n > 1 && donutDim && !(singleDim && additive.field === '*' && primary.field === '*') && !(dm.field === '*' && flat(donutDim))) {
      // a share of a whole needs parts that are all positive (a loss cannot be a slice)
      var dmCol = dm.field === '*' ? null : (table.columns || []).filter(function (c) { return c.name === dm.field; })[0];
      var signed = !!dmCol && typeof dmCol.min === 'number' && dmCol.min < 0;
      tiles.push({ w: 4, v: baseVisual(signed ? 'bar' : 'donut', {
        title: measureTitle(dm, lang) + t.by + donutDim.col.name,
        dimension: donutDim.col.name, measures: [dm], showLabels: !signed
      }) });
      usedDims[donutDim.col.name] = true;
    }
    if (primary.field === '*') rankDims = rankDims.filter(function (d) { return !flat(d); });
    // skip a breakdown whose members all come out the same (equal bars say nothing)
    var spreadOk = function (d, m) { return !(n >= 8 && lowSpread(table, d.col.name, m)); };
    var bar1 = null;
    for (var r1 = 0; r1 < rankDims.length && n > 0; r1++) if (spreadOk(rankDims[r1], primary)) { bar1 = rankDims[r1]; break; }
    // ...unless it is the only breakdown there is
    if (!bar1 && n > 0) bar1 = rankDims[0] || singleDim;
    if (bar1 && primary.field === '*' && flat(bar1)) bar1 = null;
    if (bar1) {
      var b1 = baseVisual('bar', {
        title: measureTitle(primary, lang) + t.by + bar1.col.name,
        dimension: bar1.col.name, measures: [cp(primary)]
      });
      if (bar1.d > 10) ranked(b1, bar1.d, 10, lang);
      tiles.push({ w: tiles.length === 1 && tiles[0].w === 4 ? 8 : 6, v: b1 });
      usedDims[bar1.col.name] = true;
    }
    // second-dimension stacked view
    var stackable = additive;
    if (n >= 8 && donutDim && D.length >= 2) {
      if (TM) {
        tiles.push({ w: 6, v: baseVisual('column', {
          title: measureTitle(stackable, lang) + t.by + TM.col.name + t.and + donutDim.col.name,
          dimension: TM.col.name, dateGrain: 'auto', series: donutDim.col.name, measures: [cp(stackable)],
          sort: { by: 'label', dir: 'asc' }, stacked: true
        }) });
      } else if (bar1 && bar1 !== donutDim && bar1.d <= 40) {
        tiles.push({ w: 6, v: baseVisual('bar', {
          title: measureTitle(stackable, lang) + t.by + bar1.col.name + t.and + donutDim.col.name,
          dimension: bar1.col.name, series: donutDim.col.name, measures: [cp(stackable)], topN: bar1.d > 10 ? 10 : null, others: !(bar1.d > 15), stacked: true
        }) });
      }
    } else if (n >= 8 && TM && donutDim && singleDim) {
      tiles.push({ w: 6, v: baseVisual('column', {
        title: measureTitle(stackable, lang) + t.by + TM.col.name + t.and + donutDim.col.name,
        dimension: TM.col.name, dateGrain: 'auto', series: donutDim.col.name, measures: [cp(stackable)],
        sort: { by: 'label', dir: 'asc' }, stacked: true
      }) });
    }
    // one more ranked breakdown, using the second measure when there is one
    var bar2 = null;
    for (var bi = 0; bi < rankDims.length; bi++) if (!usedDims[rankDims[bi].col.name] && rankDims[bi].score > 0.5 && spreadOk(rankDims[bi], m2)) { bar2 = rankDims[bi]; break; }
    var m2 = entity ? attr : (M.length > 1 ? { field: M[1].col.name, agg: M[1].agg } : primary);
    if (n >= 8 && bar2 && tiles.length < 5 && !(m2.field === '*' && flat(bar2))) {
      var b2 = baseVisual(bar2.d > 12 && (m2.agg === 'sum' || m2.agg === 'count') ? 'treemap' : 'bar', {
        title: measureTitle(m2, lang) + t.by + bar2.col.name,
        dimension: bar2.col.name, measures: [cp(m2)]
      });
      if (bar2.d > 10) ranked(b2, bar2.d, bar2.d > 12 ? 15 : 10, lang);
      tiles.push({ w: 6, v: b2 });
      usedDims[bar2.col.name] = true;
    }
    // people per department is shown above; their average salary per department is the other half of the story
    if (entity && !bar2 && bar1 && attr.field !== '*' && tiles.length < 5 && spreadOk(bar1, attr)) {
      var ba = baseVisual('bar', { title: measureTitle(attr, lang) + t.by + bar1.col.name, dimension: bar1.col.name, measures: [cp(attr)] });
      if (bar1.d > 10) ranked(ba, bar1.d, 10, lang);
      tiles.push({ w: 6, v: ba });
    }
    // the biggest list nobody has looked at yet (customers, products): its top 10 by the main measure
    if (n >= 20 && !entity && primary.field !== '*' && tiles.length < 6) {
      var topDim = null;
      D.forEach(function (d) {
        if (usedDims[d.col.name] || d.d <= 15 || d.d > n * 0.9) return;
        if (!topDim || d.d > topDim.d) topDim = d;
      });
      if (topDim && spreadOk(topDim, primary)) {
        tiles.push({ w: 6, v: ranked(baseVisual('bar', {
          title: measureTitle(primary, lang) + t.by + topDim.col.name,
          dimension: topDim.col.name, measures: [cp(primary)]
        }), topDim.d, 10, lang) });
        usedDims[topDim.col.name] = true;
      }
    }
    // two measures and nothing to slice by: show how they relate
    if (n > 2 && M.length >= 2 && !D.length && !TM && !CAL) {
      tiles.push({ w: 12, v: baseVisual('scatter', {
        title: M[0].col.name + t.vs + M[1].col.name,
        measures: [{ field: M[0].col.name, agg: 'sum' }, { field: M[1].col.name, agg: 'sum' }], sort: { by: 'label', dir: 'asc' }
      }) });
    }
    // de-duplicate titles and pack tiles into rows of 12
    var y = kpiRows, rowTiles = [], rowW = 0, seenTitles = Object.create(null);
    function flush() {
      if (!rowTiles.length) return;
      var extra = 12 - rowW, cx = 0;
      rowTiles.forEach(function (tile, i) {
        var w = tile.w + (i === rowTiles.length - 1 ? extra : 0);
        tile.v.layout = { x: cx, y: y, w: w, h: 4 };
        cx += w;
        add(tile.v);
      });
      y += 4; rowTiles = []; rowW = 0;
    }
    tiles.forEach(function (tile) {
      if (seenTitles[tile.v.title]) return;
      seenTitles[tile.v.title] = true;
      if (rowW + tile.w > 12) flush();
      rowTiles.push(tile); rowW += tile.w;
    });
    flush();

    /* --- detail table --- */
    if ((table.columns || []).length) {
      add(baseVisual('table', { title: t.details, measures: [], sort: { by: 'label', dir: 'asc' }, layout: { x: 0, y: y, w: 12, h: 5 } }));
    }

    /* --- slicers --- */
    var slicers = [], sseq = 0;
    if (TM && n > 1) slicers.push({ id: 's' + (++sseq), field: TM.col.name, kind: 'dateRange' });
    var sl = D.filter(function (d) { return d.d >= 2 && d.d <= 200 && !(n > 20 && d.d / n > 0.5); }).slice(0, TM ? 3 : 4);
    if (n > 1) {
      sl.forEach(function (d) { slicers.push({ id: 's' + (++sseq), field: d.col.name, kind: d.d <= 6 ? 'list' : 'dropdown' }); });
      if (!sl.length && CAL) slicers.push({ id: 's' + (++sseq), field: CAL.col.name, kind: 'dropdown' });
    }

    return {
      version: 1,
      title: opts.title || (genericName(table.name) ? t.dashboard : String(table.name)),
      lang: lang,
      theme: opts.theme === 'dark' ? 'dark' : 'light',
      palette: opts.palette || 'muscat',
      sheet: table.name || '',
      pages: [{ id: 'p1', name: t.overview, visuals: visuals }],
      slicers: slicers
    };
  };

  /**
   * A new visual of the given type bound to the most sensible fields of the table
   * (for the editor's "add visual"). Title is '' (auto), layout is a default size.
   */
  A.defaultVisual = function (table, type, lang) {
    var info = analyse(table || { columns: [], rows: [] });
    var M = info.measures, D = info.dims, TM = info.times[0], CAL = info.cal[0];
    var primary = M.length ? { field: M[0].col.name, agg: M[0].agg } : { field: '*', agg: 'count' };
    var dim = D[0] ? D[0].col.name : (CAL ? CAL.col.name : (TM ? TM.col.name : null));
    var smallDim = D.filter(function (d) { return d.d <= 8; })[0];
    var v;
    switch (type) {
      case 'kpi': case 'gauge':
        v = baseVisual(type, { measures: [primary], layout: { x: 0, y: 0, w: 3, h: 2 } }); break;
      case 'line': case 'area':
        v = baseVisual(type, { dimension: TM ? TM.col.name : dim, dateGrain: TM ? 'auto' : null, measures: [primary], sort: { by: 'label', dir: 'asc' } }); break;
      case 'pie': case 'donut':
        v = baseVisual(type, { dimension: smallDim ? smallDim.col.name : dim, measures: [primary.agg === 'avg' ? { field: '*', agg: 'count' } : primary], topN: 6, showLabels: true, layout: { x: 0, y: 0, w: 4, h: 4 } }); break;
      case 'scatter':
        v = baseVisual(type, { dimension: M.length >= 2 ? dim : null, measures: M.length >= 2 ? [{ field: M[0].col.name, agg: M[0].agg }, { field: M[1].col.name, agg: M[1].agg }] : [primary, { field: '*', agg: 'count' }], sort: { by: 'label', dir: 'asc' } }); break;
      case 'combo':
        v = baseVisual(type, { dimension: TM ? TM.col.name : dim, dateGrain: TM ? 'auto' : null, measures: [primary, M.length >= 2 ? { field: M[1].col.name, agg: M[1].agg } : { field: '*', agg: 'count' }], sort: TM ? { by: 'label', dir: 'asc' } : { by: 'value', dir: 'desc' }, topN: TM ? null : 12 }); break;
      case 'table':
        v = baseVisual(type, { measures: [], sort: { by: 'label', dir: 'asc' }, layout: { x: 0, y: 0, w: 12, h: 5 } }); break;
      case 'matrix':
        v = baseVisual(type, { dimension: dim, series: D[1] ? D[1].col.name : (smallDim && smallDim.col.name !== dim ? smallDim.col.name : null), measures: [primary], sort: { by: 'label', dir: 'asc' }, layout: { x: 0, y: 0, w: 12, h: 5 } }); break;
      case 'race':
        v = baseVisual(type, { dimension: TM ? TM.col.name : dim, dateGrain: TM ? 'month' : null, series: dim && (!TM || dim !== TM.col.name) ? dim : null, measures: [primary.agg === 'avg' ? { field: '*', agg: 'count' } : primary], sort: { by: 'label', dir: 'asc' }, layout: { x: 0, y: 0, w: 8, h: 5 } }); break;
      case 'heatmap':
        v = TM ? baseVisual(type, { dimension: TM.col.name, dateGrain: TM.col.grain || 'day', measures: [primary], sort: { by: 'label', dir: 'asc' }, layout: { x: 0, y: 0, w: 12, h: 4 } })
          : baseVisual(type, { dimension: dim, series: D[1] ? D[1].col.name : null, measures: [primary], layout: { x: 0, y: 0, w: 8, h: 5 } }); break;
      case 'sankey': case 'sunburst':
        v = baseVisual(type, { dimension: smallDim ? smallDim.col.name : dim, series: (D.filter(function (d) { return d.col.name !== (smallDim ? smallDim.col.name : dim) && d.d <= 20; })[0] || { col: { name: null } }).col.name, measures: [primary.agg === 'avg' ? { field: '*', agg: 'count' } : primary], topN: 12, layout: { x: 0, y: 0, w: type === 'sankey' ? 8 : 5, h: 5 } }); break;
      case 'radar':
        v = baseVisual(type, { dimension: (D.filter(function (d) { return d.d >= 3 && d.d <= 12; })[0] || D[0] || { col: { name: dim } }).col.name, measures: [primary], topN: 8, layout: { x: 0, y: 0, w: 5, h: 5 } }); break;
      case 'funnel': case 'waterfall':
        v = baseVisual(type, { dimension: dim, measures: [primary.agg === 'avg' ? { field: '*', agg: 'count' } : primary], topN: 8 }); break;
      case 'treemap':
        v = baseVisual(type, { dimension: dim, measures: [primary.agg === 'avg' ? { field: '*', agg: 'count' } : primary], topN: 20 }); break;
      default:
        v = baseVisual(type || 'bar', { dimension: dim, measures: [primary], topN: D[0] && D[0].d > 10 ? 10 : null });
        if (v.dimension && TM && v.dimension === TM.col.name) { v.dateGrain = 'auto'; v.sort = { by: 'label', dir: 'asc' }; }
    }
    void lang;
    return v;
  };

  /** Lowest free { x, y, w, h } on the 12-column grid for a new visual. */
  A.place = function (visuals, w, h) {
    w = Math.max(1, Math.min(12, w || 6)); h = Math.max(1, h || 4);
    var list = (visuals || []).map(function (v) { return v.layout; }).filter(Boolean);
    function free(x, y) {
      for (var i = 0; i < list.length; i++) {
        var l = list[i];
        if (x < l.x + l.w && x + w > l.x && y < l.y + l.h && y + h > l.y) return false;
      }
      return true;
    }
    for (var y = 0; y < 2000; y++) for (var x = 0; x + w <= 12; x++) if (free(x, y)) return { x: x, y: y, w: w, h: h };
    return { x: 0, y: 0, w: w, h: h };
  };

  /* ------------------------------------------------------------------ */
  /* rebind                                                              */
  /* ------------------------------------------------------------------ */

  function normKey(s) {
    if (XD.parse && XD.parse.normName) return XD.parse.normName(s);
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase();
  }

  /**
   * XD.autodash.rebind(dashboard, table) -> { dashboard, missing: string[], typeChanged: string[] }
   * Re-applies a saved spec to new data WITHOUT throwing anything away. Fields are matched by exact name, then
   * by a normalised name (case, spacing, Arabic letter variants) and rewritten to the table's spelling. A field
   * that is not there is left in place, flagged on the visual as `visual.missing = [names]` and listed once in
   * `missing`, so the card asks for a replacement now and simply works again when the column comes back (the
   * engine treats an unknown field as absent, never throws). Slicers are never dropped. Aggregations are never
   * changed: a measure whose column stopped being numeric is listed in `typeChanged` (the engine then returns
   * null for its sum / average rather than a misleading row count). The input is not mutated.
   */
  A.rebind = function (dashboard, table) {
    var dash = JSON.parse(JSON.stringify(dashboard || {}));
    var cols = (table && table.columns) || [], exact = Object.create(null), loose = Object.create(null), missing = [], typeChanged = [];
    cols.forEach(function (c) { exact[c.name] = c; var k = normKey(c.name); if (!(k in loose)) loose[k] = c; });
    function find(name) {
      if (name == null || name === '*') return null;
      return exact[name] || loose[normKey(name)] || null;
    }
    function use(name, gone) {
      var c = find(name);
      if (c) return c.name;
      if (missing.indexOf(name) < 0) missing.push(name);
      if (gone && gone.indexOf(name) < 0) gone.push(name);
      return name;
    }
    if (!Array.isArray(dash.pages)) dash.pages = [];
    if (!Array.isArray(dash.slicers)) dash.slicers = [];
    dash.version = dash.version || 1;
    dash.pages = dash.pages.filter(function (p) { return p && typeof p === 'object'; });
    dash.pages.forEach(function (page) {
      if (!Array.isArray(page.visuals)) page.visuals = [];
      page.visuals = page.visuals.filter(function (v) { return v && typeof v === 'object'; });
      page.visuals.forEach(function (v) {
        var gone = [], c;
        if (v.dimension != null) {
          v.dimension = use(v.dimension, gone);
          c = find(v.dimension);
          if (c) { if (c.type === 'date') { if (!v.dateGrain) v.dateGrain = 'auto'; } else v.dateGrain = null; }
        }
        if (v.series != null) v.series = use(v.series, gone);
        v.measures = (Array.isArray(v.measures) ? v.measures : []).filter(function (m) { return m && typeof m === 'object'; });
        v.measures.forEach(function (m) {
          if (m.field == null || m.field === '*') { m.field = '*'; m.agg = 'count'; return; }
          m.field = use(m.field, gone);
          var col = find(m.field);
          if (!col) return;
          var ct = col.type, plain = m.agg === 'count' || m.agg === 'distinct';
          if (!plain && ((ct !== 'number' && ct !== 'date') || (ct === 'date' && (m.agg === 'sum' || m.agg === 'avg' || m.agg === 'median')))) {
            if (typeChanged.indexOf(col.name) < 0) typeChanged.push(col.name);
          }
        });
        if (Array.isArray(v.filters)) v.filters = v.filters.filter(function (f) { return f && f.field != null; }).map(function (f) { return Object.assign({}, f, { field: use(f.field, gone) }); });
        if (Array.isArray(v.columns)) v.columns = v.columns.filter(function (nm) { return nm != null; }).map(function (nm) { return use(nm, gone); });
        if (v.tableSort && v.tableSort.column != null) { c = find(v.tableSort.column); if (c) v.tableSort.column = c.name; }
        if (gone.length) v.missing = gone; else delete v.missing;
      });
    });
    dash.slicers = dash.slicers.filter(function (s) { return s && typeof s === 'object' && s.field != null; });
    dash.slicers.forEach(function (s) {
      s.field = use(s.field, null);
      var col = find(s.field);
      if (!col) return;
      var type = col.type;
      if (s.kind === 'dateRange' && type !== 'date') s.kind = type === 'number' ? 'numberRange' : 'dropdown';
      else if (s.kind === 'numberRange' && type !== 'number') s.kind = type === 'date' ? 'dateRange' : 'dropdown';
      else if ((s.kind === 'list' || s.kind === 'dropdown') && type === 'date') s.kind = 'dateRange';
    });
    if (table && table.name != null) dash.sheet = table.name;
    return { dashboard: dash, missing: missing, typeChanged: typeChanged };
  };
})(globalThis.XD = globalThis.XD || {});
