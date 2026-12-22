// XD.viz DOM visuals: KPI card, table (virtualised), matrix (heat-shaded pivot), empty state.
// Every drawer has the signature (st, env) where st.root is the visual's root
// element and st.mem is a per-container bag that survives re-renders
// (sort order, scroll position). Cell text is only ever set via textContent.
(function (XD) {
  'use strict';
  var viz = (XD.viz = XD.viz || {});
  var dom = (viz._dom = viz._dom || {});

  function U() { return viz._u; }
  function C() { return viz.color; }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  // ---------------------------------------------------------------- empty state
  dom.empty = function (st, env, message) {
    var u = U(), root = st.root;
    clear(root);
    var box = u.el('div', 'xdv-empty');
    box.setAttribute('role', 'status');
    box.appendChild(u.icon('empty'));
    box.appendChild(u.el('span', null, message || u.t(env.ctx, 'empty.noData')));
    if (env.size.h < 70) box.firstChild.style.display = 'none';
    root.appendChild(box);
  };

  // ---------------------------------------------------------------- KPI
  function trendOf(env) {
    var u = U(), N = env.N, r = env.result || {}, visual = env.visual;
    var data = null;
    if (Array.isArray(r.trend)) data = r.trend;
    else if (r.trend && typeof r.trend === 'object') data = r.trend.data || r.trend.values || null;
    if (!data && N.n >= 2 && N.series[0]) {
      var k0 = N.keys && N.keys[0];
      var rd = r.dimension && typeof r.dimension === 'object' ? r.dimension : null;
      var timeLike = (rd ? rd.type === 'date' || !!rd.grain : (k0 !== null && typeof k0 === 'object') || (!!visual.dimension && !!visual.dateGrain)) ||
        (function () { var m = u.columnMeta(env.ctx, visual.dimension); return !!m && (m.type === 'date' || m.role === 'time'); })();
      if (timeLike) data = N.series[0].data;
    }
    if (!Array.isArray(data)) return null;
    data = data.map(u.num).filter(function (v) { return v !== null; });
    return data.length >= 2 ? data : null;
  }

  var DAY_MS = 86400000;
  // True when the newest period on the axis is still filling up (data ends before the period does),
  // so "vs previous" compares the last two complete periods instead of a half month with a full one.
  function lastPeriodPartial(env) {
    var u = U(), N = env.N, keys = N.keys;
    var k = keys && keys.length ? keys[keys.length - 1] : null;
    if (!k || typeof k !== 'object' || !u.isNum(k.max) || !u.isNum(k.min) || k.max - k.min <= 7 * DAY_MS) return false;
    var meta = u.columnMeta(env.ctx, env.visual.dimension);
    if (!meta || !u.isNum(meta.max) || !(meta.distinct > N.n * 2)) return false; // one date per period: nothing is partial
    var s0 = N.series[0];
    if (!s0 || s0.data[N.n - 1] == null) return false;
    return meta.max < k.max - DAY_MS;
  }

  dom.kpi = function (st, env) {
    var u = U(), root = st.root;
    var N = env.N, F = env.F, T = env.T, ctx = env.ctx, visual = env.visual, r = env.result || {};
    var w = env.size.w, h = env.size.h;
    clear(root);

    var s0 = N.series[0];
    var value = N.total.length ? N.total[0] : null;
    if (value == null && s0) {
      var vals = s0.data.filter(function (x) { return x != null; });
      if (vals.length === 1) value = vals[0];
      else if (vals.length && u.additive(s0.agg)) value = vals.reduce(function (a, b) { return a + b; }, 0);
    }
    var m0 = (Array.isArray(visual.measures) && visual.measures[0]) || {};
    var label = visual.title || m0.label || (Array.isArray(r.measureLabels) && r.measureLabels[0]) || (s0 && s0.name) ||
      (m0.field && m0.field !== '*' ? m0.field : '') || '';

    var trend = trendOf(env);
    var delta = u.num(r.delta);
    if (delta == null && trend) {
      var end = trend.length - 1;
      if (trend.length >= 3 && lastPeriodPartial(env)) end--;
      var last = trend[end], prev = trend[end - 1];
      if (prev !== 0) delta = (last - prev) / Math.abs(prev);
    }
    var showLabel = visual.showLabel !== false && !!label && h >= 54;
    var showMeta = delta != null && h >= 92;
    var showSpark = !!trend && h >= 124 && w >= 130;
    var extras = [];
    for (var i = 1; i < Math.min(N.total.length, 4); i++) {
      if (N.total[i] == null) continue;
      var mi = (visual.measures || [])[i] || {};
      extras.push({ name: mi.label || (N.series[i] && N.series[i].name) || mi.field || '', value: F.compact(N.total[i], i), full: F.full(N.total[i], i) });
    }
    var showExtras = extras.length > 0 && h >= (showSpark ? 190 : 118);

    var box = u.el('div', 'xdv-kpi' + (showSpark ? ' has-spark' : ''));
    if (showLabel) {
      var lab = u.el('div', 'xdv-kpi-label', label);
      lab.title = label;
      lab.dir = 'auto';
      box.appendChild(lab);
    }

    var fullStr = F.full(value, 0);
    var str = value != null && Math.abs(value) >= 1e5 ? F.compact(value, 0, true) : fullStr;
    var maxFs = u.clamp(h * 0.29, 20, 42);
    var fontOf = function (px) { return '700 ' + px + 'px ' + T.fontFamily; };
    var availW = Math.max(40, w - 38);
    var tw = u.textWidth(str, fontOf(maxFs));
    if (tw > availW && str === fullStr && value != null && Math.abs(value) >= 1000) {
      str = F.compact(value, 0, true);
      tw = u.textWidth(str, fontOf(maxFs));
    }
    var fs = tw > availW ? Math.max(14, Math.floor(maxFs * availW / tw)) : Math.round(maxFs);
    // The shell reads the size each card would pick on its own and hands every card of a row the
    // smallest one (ctx.kpi.fontSize), so neighbouring figures share one size.
    st.kpiNatural = fs;
    var cap = ctx.kpi && u.isNum(ctx.kpi.fontSize) ? ctx.kpi.fontSize : null;
    if (cap != null && cap < fs) fs = Math.max(12, Math.round(cap));
    var val = u.el('div', 'xdv-kpi-value' + (value == null ? ' is-blank' : ''), str);
    val.style.setProperty('--xdv-kpi-fs', fs + 'px');
    val.title = fullStr;
    box.appendChild(val);
    countUp(st, env, val, value, str);

    if (showMeta) {
      var meta = u.el('div', 'xdv-kpi-meta');
      var dirn = Math.abs(delta) < 0.0005 ? 'flat' : delta > 0 ? 'up' : 'down';
      var good = dirn === 'flat' ? 'flat' : ((dirn === 'up') !== !!visual.invertDelta ? 'up' : 'down');
      var chip = u.el('span', 'xdv-delta ' + good);
      chip.appendChild(u.icon(dirn));
      chip.appendChild(u.el('span', 'xdv-num', F.pct(Math.abs(delta), 1)));
      meta.appendChild(chip);
      var vs = u.t(ctx, 'kpi.vsPrevious');
      // all of the words or none of them
      if (u.textWidth(vs, '11.5px ' + T.fontFamily) + u.textWidth(chip.textContent, '600 12px ' + T.fontFamily) + 38 + 40 <= w) meta.appendChild(u.el('span', 'xdv-kpi-vs', vs));
      else chip.title = vs;
      box.appendChild(meta);
    }

    if (showExtras) {
      var ex = u.el('div', 'xdv-kpi-extra');
      extras.forEach(function (e) {
        var cell = u.el('div');
        var nm = u.el('span', null, e.name);
        nm.dir = 'auto';
        cell.appendChild(nm);
        var b = u.el('b', 'xdv-num', e.value);
        b.title = e.full;
        cell.appendChild(b);
        ex.appendChild(cell);
      });
      box.appendChild(ex);
    }

    if (showSpark) {
      var sp = sparkline(env, trend, st), sig = trend.join(',');
      if (!env.reduced && !ctx.print && st.mem.spark !== sig) sp.classList.add('draw');
      st.mem.spark = sig;
      box.appendChild(sp);
    }
    root.appendChild(box);
  };

  // The figure runs from what the card showed before to the new value (from zero the first time), then settles on
  // the exact text. A re-render with the same value (the row agreeing on one size) picks the run up where it is.
  function countUp(st, env, el, to, text) {
    var u = U(), F = env.F, prev = st.mem.kpi;
    if (st.mem.kpiRaf) { cancelAnimationFrame(st.mem.kpiRaf); st.mem.kpiRaf = 0; }
    if (to == null || env.reduced || env.ctx.print || typeof requestAnimationFrame !== 'function') { st.mem.kpi = { to: to, done: true }; return; }
    if (typeof document !== 'undefined' && document.hidden) { st.mem.kpi = { to: to, done: true }; return; }
    var run = prev && prev.to === to ? prev : { from: prev && u.isNum(prev.now != null ? prev.now : prev.to) ? (prev.now != null ? prev.now : prev.to) : 0, to: to, t0: performance.now(), done: false };
    st.mem.kpi = run;
    if (run.done || run.from === to) { run.done = true; return; }
    var fullStr = F.full(to, 0), whole = text === fullStr, ms = 720;
    var f = F.formatOf(0), round = whole && Number.isInteger(to) && !(f && f.kind === 'percent');
    // Never narrower or wider than the final text while it runs: the box is sized by the real figure.
    function frame(now) {
      st.mem.kpiRaf = 0;
      if (st.disposed || !el.isConnected) { run.done = true; return; }
      var p = Math.min(1, Math.max(0, (now - run.t0) / ms)), e = 1 - Math.pow(1 - p, 4);
      run.now = run.from + (to - run.from) * e;
      if (p >= 1) { el.textContent = text; run.done = true; run.now = null; return; }
      var x = round ? Math.round(run.now) : run.now;
      el.textContent = whole ? F.full(x, 0) : F.compact(x, 0, true);
      st.mem.kpiRaf = requestAnimationFrame(frame);
    }
    frame(performance.now());
  }

  var sparkSeq = 0;
  function sparkline(env, data, st) {
    var u = U(), c = C(), T = env.T, rtl = env.F.dir === 'rtl';
    var color = (env.ctx.hero && env.ctx.hero.spark) || env.P[0] || T.accent;
    var min = Math.min.apply(null, data), max = Math.max.apply(null, data);
    var span = max - min || 1, m = data.length;
    var pts = data.map(function (v, i) {
      var x = (i / (m - 1)) * 100;
      if (rtl) x = 100 - x;
      var y = max === min ? 50 : 10 + (1 - (v - min) / span) * 78;
      return [x, y];
    });
    // a gentle curve through every point: handles stay level with the neighbours, so it never overshoots
    var line = pts.map(function (p, i) {
      if (!i) return 'M' + p[0].toFixed(2) + ' ' + p[1].toFixed(2);
      var q = pts[i - 1], mx = ((q[0] + p[0]) / 2).toFixed(2);
      return 'C' + mx + ' ' + q[1].toFixed(2) + ' ' + mx + ' ' + p[1].toFixed(2) + ' ' + p[0].toFixed(2) + ' ' + p[1].toFixed(2);
    }).join('');
    var first = pts[0], lastPt = pts[m - 1];
    var area = line + 'L' + lastPt[0].toFixed(2) + ' 100L' + first[0].toFixed(2) + ' 100Z';
    var wrap = u.el('div', 'xdv-spark');
    wrap.setAttribute('aria-hidden', 'true');
    var svg = u.svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
    var gid = 'xdv-sg' + (st.id || 0) + '-' + (++sparkSeq);
    var defs = u.svg('defs');
    var grad = u.svg('linearGradient', { id: gid, x1: '0', y1: '0', x2: '0', y2: '1' });
    grad.appendChild(u.svg('stop', { offset: '0', 'stop-color': color, 'stop-opacity': '0.3' }));
    grad.appendChild(u.svg('stop', { offset: '1', 'stop-color': color, 'stop-opacity': '0' }));
    defs.appendChild(grad);
    svg.appendChild(defs);
    svg.appendChild(u.svg('path', { d: area, fill: 'url(#' + gid + ')', stroke: 'none' }));
    svg.appendChild(u.svg('path', {
      d: line, fill: 'none', stroke: color, 'stroke-width': '2.5', 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
      'vector-effect': 'non-scaling-stroke'
    }));
    wrap.appendChild(svg);
    var dot = u.el('i');
    dot.style.left = 'calc(7px + (100% - 14px) * ' + (lastPt[0] / 100).toFixed(4) + ')';
    dot.style.top = lastPt[1] + '%';
    dot.style.background = color;
    wrap.appendChild(dot);
    return wrap;
  }

  // ---------------------------------------------------------------- table
  var ROW_H = 32, HEAD_H = 34, OVERSCAN = 8;

  function tableModel(env) {
    var u = U(), r = env.result || {}, N = env.N, visual = env.visual;
    var columns, rows, keys = null;
    if (Array.isArray(r.rows) && Array.isArray(r.columns)) {
      columns = r.columns.map(function (c2) { return c2 == null ? '' : String(c2); });
      rows = r.rows;
      if (Array.isArray(r.rowKeys) && r.rowKeys.length === rows.length) keys = r.rowKeys;
      else if (Array.isArray(r.keys) && r.keys.length === rows.length && rows.length) keys = r.keys;
    } else if (Array.isArray(r.rows) && r.rows.length) {
      var width = 0;
      for (var q = 0; q < Math.min(r.rows.length, 50); q++) if (Array.isArray(r.rows[q])) width = Math.max(width, r.rows[q].length);
      columns = [];
      for (var cix = 0; cix < width; cix++) columns.push(String(cix + 1));
      rows = r.rows;
    } else {
      // Aggregated result: one row per category.
      columns = [visual.dimension || ''].concat(N.series.map(function (s) { return s.name; }));
      rows = N.cats.map(function (cat, i) { return [cat].concat(N.series.map(function (s) { return s.data[i]; })); });
      keys = N.keys;
      if (!N.n) rows = [];
    }
    var info = Array.isArray(r.columnInfo) && r.columnInfo.length === columns.length ? r.columnInfo : null;
    var totalRows = u.isNum(r.totalRows) && r.totalRows > rows.length ? r.totalRows : rows.length;
    return { columns: columns, rows: rows, keys: keys, info: info, totalRows: totalRows };
  }

  function analyseColumns(env, model) {
    var u = U(), F = env.F, N = env.N, visual = env.visual, ctx = env.ctx;
    var rows = model.rows, total = rows.length;
    var step = Math.max(1, Math.floor(total / 300));
    var measures = Array.isArray(visual.measures) ? visual.measures : [];
    return model.columns.map(function (name, ci) {
      var meta = (model.info && model.info[ci] && typeof model.info[ci] === 'object' && model.info[ci]) || u.columnMeta(ctx, name);
      var nums = 0, seen = 0, epoch = 0, ints = true;
      for (var i = 0; i < total; i += step) {
        var row = rows[i], v = row ? row[ci] : null;
        if (v == null || v === '') continue;
        seen++;
        if (typeof v === 'number' && isFinite(v)) {
          nums++;
          if (v > 1e11 && v < 5e12 && v % 1000 === 0) epoch++;
          if (!Number.isInteger(v)) ints = false;
        }
      }
      var kind = 'text';
      var metaFmt = meta && meta.format && typeof meta.format === 'object' && /^(number|integer|currency|percent)$/.test(meta.format.kind) ? meta.format : null;
      if (meta && meta.type === 'date') kind = nums ? 'date' : 'text';
      else if (meta && (meta.type === 'category' || meta.type === 'text') && !metaFmt && seen && nums / seen < 1) kind = 'text';
      else if (seen && nums / seen >= 0.9) kind = !meta && epoch === nums && nums > 0 ? 'date' : 'num';
      var si = -1;
      N.series.forEach(function (s, k) { if (si < 0 && s.name === name) si = k; });
      if (si < 0) measures.forEach(function (m, k) { if (si < 0 && m && (m.label === name || m.field === name) && N.series[k]) si = k; });
      var fmt;
      if (kind === 'date') fmt = function (v) { return F.date(v, (meta && meta.grain) || undefined); };
      else if (kind === 'num') {
        if (si >= 0) fmt = function (v) { return F.full(v, si); };
        else if (metaFmt) fmt = function (v) { return F.withFormat(v, metaFmt); };
        else if (meta && (meta.role === 'id' || meta.type === 'category' || meta.type === 'text')) fmt = function (v) { return F.fixDigits(String(v)); };
        else fmt = function (v) { return F.full(v, '\u0000' + ci); };
      } else fmt = null;
      var isMeasure = kind === 'num' && (si >= 0 || measures.some(function (m) { return m && m.field === name; }) || (meta && meta.role === 'measure'));
      return { name: name, index: ci, kind: kind, fmt: fmt, meta: meta, isMeasure: isMeasure, isId: !!(meta && meta.role === 'id'), ints: ints };
    });
  }

  function cellText(col, v) {
    if (v == null || v === '') return '';
    if (col.kind !== 'text' && typeof v === 'number' && isFinite(v)) return col.fmt(v);
    return String(v);
  }

  dom.table = function (st, env) {
    var u = U(), root = st.root, T = env.T, F = env.F, ctx = env.ctx, visual = env.visual;
    var mem = (st.mem.table = st.mem.table || { sort: null, scrollTop: 0, scrollLeft: 0, sig: '' });
    var model = tableModel(env);
    var rows = model.rows, keys = model.keys, total = rows.length;
    var print = !!ctx.print, PRINT_ROWS = 40;
    var cols = analyseColumns(env, model);
    var sig = model.columns.join('\u0001');
    if (mem.sig !== sig) { mem.sort = null; mem.scrollTop = 0; mem.scrollLeft = 0; mem.sig = sig; }
    else {
      var oldScroll = root.querySelector('.xdv-scroll');
      if (oldScroll) { mem.scrollTop = oldScroll.scrollTop; mem.scrollLeft = oldScroll.scrollLeft; }
    }
    if (mem.cleanup) { mem.cleanup(); mem.cleanup = null; }
    clear(root);

    // Main measure column gets in-cell data bars.
    var barCol = -1;
    if (visual.dataBars !== false) {
      cols.forEach(function (c2) { if (barCol < 0 && c2.isMeasure) barCol = c2.index; });
      if (barCol < 0) cols.forEach(function (c2) { if (barCol < 0 && c2.kind === 'num' && !c2.isId && !(c2.meta && c2.meta.role !== 'measure')) barCol = c2.index; });
    }
    var barMax = 0, barRoom = 0;
    if (barCol >= 0) {
      for (var bi = 0; bi < total; bi++) {
        var bv = rows[bi] ? rows[bi][barCol] : null;
        if (typeof bv === 'number' && isFinite(bv) && Math.abs(bv) > barMax) barMax = Math.abs(bv);
      }
      if (!(barMax > 0)) barCol = -1;
      // Every number of the column gets the same width, so the bar tracks beside them line up.
      else {
        var barColumn = cols.filter(function (c) { return c.index === barCol; })[0] || cols[0];
        for (var bj = 0; bj < total; bj += Math.max(1, Math.floor(total / 200))) {
          var bt = rows[bj] ? cellText(barColumn, rows[bj][barCol]) : '';
          if (bt.length > barRoom) barRoom = bt.length;
        }
        barRoom = Math.min(22, barRoom);
      }
    }

    // Column widths from a sample, so virtual scrolling never reflows columns.
    var headFont = '600 12px ' + T.fontFamily, cellFont = '13px ' + T.fontFamily;
    var step = Math.max(1, Math.floor(total / 120));
    var widths = cols.map(function (col) {
      var wd = u.textWidth(col.name, headFont) + 42;
      for (var i = 0; i < total; i += step) {
        var row = rows[i];
        if (!row) continue;
        var tx = cellText(col, row[col.index]);
        if (tx) wd = Math.max(wd, u.textWidth(tx.length > 60 ? tx.slice(0, 60) : tx, cellFont) + 26);
      }
      if (col.index === barCol && !print) wd = Math.max(wd + 66, 150);
      return Math.round(u.clamp(wd, 56, col.kind === 'text' ? 300 : 220));
    });
    var sumW = widths.reduce(function (a, b) { return a + b; }, 0);

    // Sort order.
    var order = null;
    var sort = mem.sort;
    var partial = model.totalRows > total;
    if (sort) {
      var sc = cols.filter(function (c2) { return c2.name === sort.name; })[0];
      if (!sc) mem.sort = sort = null;
      else {
        // Only a page of the rows is loaded: let the host sort the full set when it offers to.
        var remote = null;
        if (partial && typeof ctx.queryTable === 'function') {
          try { remote = ctx.queryTable({ sort: { column: sort.name, dir: sort.dir }, offset: 0, limit: total }); } catch (e) { remote = null; }
        }
        if (remote && Array.isArray(remote.rows) && remote.rows.length) {
          rows = remote.rows;
          total = rows.length;
          keys = Array.isArray(remote.rowKeys) && remote.rowKeys.length === total ? remote.rowKeys : null;
        } else order = sortOrder(rows, sc, sort.dir, F.lang);
      }
    }
    function rowAt(i) { return order ? order[i] : i; }
    // On paper nothing scrolls: print the first rows and say how many there are.
    var fullCount = Math.max(model.totalRows, total);
    if (print && total > PRINT_ROWS) { total = PRINT_ROWS; partial = true; }

    var sel = u.selectedIndices(keys, ctx.selected);
    var selectable = !!keys && typeof ctx.onSelect === 'function';

    var wrap = u.el('div', 'xdv-tablewrap');
    var scroll = u.el('div', 'xdv-scroll');
    scroll.tabIndex = 0;
    var table = u.el('table', 'xdv-table' + (selectable ? ' sel' : '') + (F.dir === 'rtl' ? ' rtl' : ''));
    if (!print) table.style.minWidth = sumW + 'px';
    var cg = u.el('colgroup');
    widths.forEach(function (wd) { var c2 = u.el('col'); c2.style.width = print ? (wd / sumW * 100).toFixed(3) + '%' : wd + 'px'; cg.appendChild(c2); });
    table.appendChild(cg);

    var thead = u.el('thead'), htr = u.el('tr');
    cols.forEach(function (col) {
      var th = u.el('th', col.kind === 'text' ? '' : 'n');
      th.scope = 'col';
      var active = sort && sort.name === col.name;
      th.setAttribute('aria-sort', active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
      var btn = u.el('button', 'xdv-th');
      btn.type = 'button';
      btn.title = u.t(ctx, 'viz.sortBy') + ' ' + col.name;
      var nm = u.el('span', null, col.name);
      nm.dir = 'auto';
      btn.appendChild(nm);
      btn.appendChild(u.icon('sort'));
      btn.addEventListener('click', function () {
        var firstDir = col.kind === 'text' ? 'asc' : 'desc';
        var cur = mem.sort && mem.sort.name === col.name ? mem.sort.dir : null;
        mem.sort = cur === null ? { name: col.name, dir: firstDir }
          : cur === firstDir ? { name: col.name, dir: firstDir === 'asc' ? 'desc' : 'asc' } : null;
        mem.scrollTop = 0;
        mem.focusCol = col.name;
        var sc2 = root.querySelector('.xdv-scroll');
        if (sc2) sc2.scrollTop = 0;
        if (typeof st.redraw === 'function') st.redraw();
      });
      th.appendChild(btn);
      htr.appendChild(th);
      if (mem.focusCol === col.name) mem.focusEl = btn;
    });
    thead.appendChild(htr);
    table.appendChild(thead);

    var tbody = u.el('tbody');
    table.appendChild(tbody);
    scroll.appendChild(table);
    wrap.appendChild(scroll);

    if (env.size.h >= 150 || print) {
      var foot = u.el('div', 'xdv-foot');
      foot.appendChild(u.el('span', null, partial
        ? u.t(ctx, 'viz.showingFirst', { n: F.int(total), total: F.int(fullCount) })
        : u.t(ctx, 'viz.rowCount', { n: F.int(total), count: total })));
      wrap.appendChild(foot);
    }
    root.appendChild(wrap);

    var ncol = cols.length;
    function buildRow(ri) {
      var src = rowAt(ri), row = rows[src] || [];
      var tr = u.el('tr', 'xdv-row');
      tr.setAttribute('data-i', src);
      if (sel) tr.className += sel.has(src) ? ' is-sel' : ' is-dim';
      for (var ci = 0; ci < ncol; ci++) {
        var col = cols[ci], v = row[col.index];
        var td = document.createElement('td');
        var tx = cellText(col, v);
        if (col.kind !== 'text') {
          td.className = 'n';
          var sp = document.createElement('span');
          sp.className = 'xdv-num';
          sp.textContent = tx;
          if (col.index === barCol && typeof v === 'number' && isFinite(v)) {
            td.className = 'n b';
            var cell = document.createElement('div');
            cell.className = 'xdv-cell';
            var track = document.createElement('i');
            track.className = 'xdv-bar';
            track.setAttribute('aria-hidden', 'true');
            var fill = document.createElement('b');
            if (v < 0) fill.className = 'neg';
            fill.style.width = (Math.min(1, Math.abs(v) / barMax) * 100).toFixed(2) + '%';
            track.appendChild(fill);
            cell.appendChild(track);
            sp.style.minWidth = barRoom + 'ch';
            cell.appendChild(sp);
            td.appendChild(cell);
          } else td.appendChild(sp);
        } else {
          td.textContent = tx;
          td.dir = 'auto';
          if (tx.length > 18) td.title = tx;
        }
        tr.appendChild(td);
      }
      return tr;
    }
    function spacer(px) {
      var tr = u.el('tr');
      tr.setAttribute('aria-hidden', 'true');
      var td = u.el('td', 'xdv-spacer');
      td.colSpan = ncol || 1;
      td.style.height = px + 'px';
      tr.appendChild(td);
      return tr;
    }

    var from = -1, to = -1;
    function paint(force) {
      var viewH = scroll.clientHeight || env.size.h;
      var topPx = Math.max(0, scroll.scrollTop);
      var a = Math.max(0, Math.floor(topPx / ROW_H) - OVERSCAN);
      var b = Math.min(total, Math.ceil((topPx + viewH - HEAD_H) / ROW_H) + OVERSCAN);
      if (total <= 120 || print) { a = 0; b = total; }
      if (!force && a === from && b === to) return;
      from = a; to = b;
      var frag = document.createDocumentFragment();
      if (a > 0) frag.appendChild(spacer(a * ROW_H));
      for (var i = a; i < b; i++) frag.appendChild(buildRow(i));
      if (b < total) frag.appendChild(spacer((total - b) * ROW_H));
      clear(tbody);
      tbody.appendChild(frag);
    }
    var raf = 0;
    function onScroll() {
      if (raf) return;
      raf = requestAnimationFrame(function () { raf = 0; paint(false); });
    }
    scroll.addEventListener('scroll', onScroll, { passive: true });
    if (selectable) {
      tbody.addEventListener('click', function (e) {
        var tr = e.target && e.target.closest ? e.target.closest('tr.xdv-row') : null;
        if (!tr) return;
        u.clickSelect(st.ctx, keys, +tr.getAttribute('data-i'), e);
      });
      scroll.addEventListener('click', function (e) {
        if (e.target === scroll) u.clearSelect(st.ctx);
      });
    }
    mem.cleanup = function () {
      if (raf) cancelAnimationFrame(raf);
      scroll.removeEventListener('scroll', onScroll);
    };
    mem.repaint = function () { paint(true); };

    paint(true);
    if (mem.scrollTop || mem.scrollLeft) {
      scroll.scrollTop = mem.scrollTop;
      scroll.scrollLeft = mem.scrollLeft;
      paint(false);
    }
    if (mem.focusEl) {
      try { mem.focusEl.focus({ preventScroll: true }); } catch (e) { /* focus is best-effort */ }
      mem.focusEl = null; mem.focusCol = null;
    }
  };

  function sortOrder(rows, col, dir, lang) {
    var n = rows.length, ci = col.index, i;
    var order = new Array(n);
    for (i = 0; i < n; i++) order[i] = i;
    var sign = dir === 'asc' ? 1 : -1;
    var numeric = col.kind !== 'text';
    var collator = null;
    try { collator = new Intl.Collator(lang === 'ar' ? 'ar' : 'en', { numeric: true, sensitivity: 'base' }); } catch (e) { collator = null; }
    function val(i2) { var r = rows[i2]; var v = r ? r[ci] : null; return v === '' || v === undefined ? null : v; }
    order.sort(function (a, b) {
      var x = val(a), y = val(b);
      if (x === null || y === null) return x === y ? a - b : x === null ? 1 : -1; // blanks always last
      var d;
      if (numeric && typeof x === 'number' && typeof y === 'number') d = x - y;
      else if (typeof x === 'number' && typeof y === 'number') d = x - y;
      else d = collator ? collator.compare(String(x), String(y)) : (String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0);
      if (d !== d) d = 0;
      return d ? d * sign : a - b;
    });
    return order;
  }

  // ---------------------------------------------------------------- matrix
  var MAX_MATRIX_ROWS = 300, MAX_MATRIX_COLS = 40;

  dom.matrix = function (st, env) {
    var u = U(), c = C(), root = st.root;
    var N = env.N, F = env.F, T = env.T, ctx = env.ctx, visual = env.visual;
    var mem = (st.mem.matrix = st.mem.matrix || { scrollTop: 0, scrollLeft: 0 });
    var old = root.querySelector('.xdv-scroll');
    if (old) { mem.scrollTop = old.scrollTop; mem.scrollLeft = old.scrollLeft; }
    clear(root);

    var series = N.series.slice(0, MAX_MATRIX_COLS);
    var nRows = Math.min(N.n, ctx.print ? 40 : MAX_MATRIX_ROWS);
    var S = series.length;
    // Columns are either values of the series dimension (one shared scale) or
    // separate measures (each column shaded on its own scale, no row totals).
    var bySeriesDim = !!visual.series || S === 1 || series.every(function (s) { return s.field === series[0].field && s.agg === series[0].agg; });
    var allAdditive = series.every(function (s) { return u.additive(s.agg); });
    var r = env.result || {};
    var rowTotalsIn = Array.isArray(r.rowTotals) && r.rowTotals.length === N.n ? r.rowTotals : null;
    var colTotalsIn = Array.isArray(r.colTotals) && r.colTotals.length === N.series.length ? r.colTotals : null;
    var showRowTotal = bySeriesDim && S > 1 && (allAdditive || !!rowTotalsIn) && visual.totals !== false;
    var showColTotal = visual.totals !== false && nRows > 1 &&
      (allAdditive || !!colTotalsIn || (!bySeriesDim && N.total.length >= S) || series.every(function (s) { return s.agg === 'min' || s.agg === 'max'; }));
    var shade = visual.heat !== false;
    var hue = env.P[0] || T.accent;

    // Scales.
    var scales = [];
    function scan(list) {
      var lo = 0, hi = 0, pmin = Infinity, nmax = -Infinity;
      list.forEach(function (s) {
        for (var i = 0; i < N.n; i++) {
          var v = s.data[i];
          if (v == null) continue;
          if (v > hi) hi = v;
          if (v < lo) lo = v;
          if (v >= 0 && v < pmin) pmin = v;
          if (v < 0 && v > nmax) nmax = v;
        }
      });
      return { lo: lo, hi: hi, pmin: pmin, nmax: nmax };
    }
    // Position within the observed range, with a floor so the smallest value keeps a tint.
    function level(v, from, to) { return to === from ? 1 : 0.14 + 0.86 * ((v - from) / (to - from)); }
    if (bySeriesDim) { var all = scan(series); series.forEach(function () { scales.push(all); }); }
    else series.forEach(function (s) { scales.push(scan([s])); });

    function paintCell(td, v, si) {
      if (!shade || v == null) return;
      var sc = scales[si], bg;
      var top = T.theme === 'dark' ? 0.6 : 0.82;
      if (v >= 0) { if (!(sc.hi > 0)) return; bg = c.heat(hue, level(v, sc.pmin, sc.hi) * top, T.surface); }
      else { if (!(sc.lo < 0)) return; bg = c.heat(T.negative, level(v, sc.nmax, sc.lo) * top, T.surface); }
      td.style.background = bg;
      td.style.color = c.contrast(T.text, bg) >= 4.5 ? T.text : c.inkOn(bg);
    }

    var sel = u.selectedIndices(N.keys, ctx.selected);
    var selectable = !!N.keys && typeof ctx.onSelect === 'function';

    var wrap = u.el('div', 'xdv-tablewrap');
    var scroll = u.el('div', 'xdv-scroll');
    scroll.tabIndex = 0;
    var table = u.el('table', 'xdv-matrix' + (selectable ? ' sel' : '') + (env.size.h < 200 ? ' flow' : ''));

    var thead = u.el('thead'), htr = u.el('tr');
    var corner = u.el('th', 'r', visual.dimension || '');
    corner.dir = 'auto';
    corner.scope = 'col';
    htr.appendChild(corner);
    series.forEach(function (s) {
      var th = u.el('th', null, s.name);
      th.scope = 'col';
      th.title = s.name;
      th.dir = 'auto';
      th.style.textAlign = 'end';
      htr.appendChild(th);
    });
    if (showRowTotal) { var tt = u.el('th', null, u.t(ctx, 'viz.total')); tt.scope = 'col'; htr.appendChild(tt); }
    thead.appendChild(htr);
    table.appendChild(thead);

    var tbody = u.el('tbody');
    var colTotals = series.map(function () { return null; });
    for (var i = 0; i < N.n; i++) {
      var rowTotal = null;
      var tr = i < nRows ? u.el('tr') : null;
      var th = null;
      if (tr) {
        if (sel) tr.className = sel.has(i) ? 'is-sel' : 'is-dim';
        th = u.el('th', 'r', N.cats[i]);
        th.scope = 'row';
        th.dir = 'auto';
        th.style.textAlign = 'start';
        if (N.cats[i].length > 20) th.title = N.cats[i];
        if (selectable) {
          th.tabIndex = 0;
          th.setAttribute('data-i', i);
          th.setAttribute('role', 'button');
        }
        tr.appendChild(th);
      }
      for (var si = 0; si < S; si++) {
        var v = series[si].data[i];
        if (v != null) {
          rowTotal = (rowTotal || 0) + v;
          var agg = series[si].agg;
          if (colTotals[si] == null) colTotals[si] = v;
          else if (agg === 'min') colTotals[si] = Math.min(colTotals[si], v);
          else if (agg === 'max') colTotals[si] = Math.max(colTotals[si], v);
          else colTotals[si] += v;
        }
        if (tr) {
          var td = document.createElement('td');
          if (v == null) { td.className = 'e'; td.textContent = '\u2013'; }
          else {
            td.textContent = F.full(v, si);
            td.title = N.cats[i] + ' \u00B7 ' + series[si].name;
            paintCell(td, v, si);
          }
          tr.appendChild(td);
        }
      }
      if (tr) {
        if (rowTotalsIn) rowTotal = u.num(rowTotalsIn[i]);
        if (showRowTotal) tr.appendChild(u.el('td', 't', rowTotal == null ? '\u2013' : F.full(rowTotal, 0)));
        tbody.appendChild(tr);
      }
    }
    table.appendChild(tbody);

    if (showColTotal) {
      var tfoot = u.el('tfoot'), ftr = u.el('tr');
      var fth = u.el('th', 'r', u.t(ctx, 'viz.total'));
      fth.scope = 'row';
      ftr.appendChild(fth);
      var grand = null;
      series.forEach(function (s, si2) {
        var tv = colTotals[si2];
        if (colTotalsIn) tv = u.num(colTotalsIn[si2]);
        else if (!bySeriesDim && N.total[si2] != null) tv = N.total[si2];
        else if (!u.additive(s.agg) && s.agg !== 'min' && s.agg !== 'max') tv = null;
        if (tv != null) grand = (grand || 0) + tv;
        ftr.appendChild(u.el('td', null, tv == null ? '\u2013' : F.full(tv, si2)));
      });
      if (showRowTotal) {
        if (bySeriesDim && N.total.length && N.total[0] != null && (allAdditive || colTotalsIn)) grand = N.total[0];
        ftr.appendChild(u.el('td', 't', grand == null ? '\u2013' : F.full(grand, 0)));
      }
      tfoot.appendChild(ftr);
      table.appendChild(tfoot);
    }

    scroll.appendChild(table);
    wrap.appendChild(scroll);
    if (N.n > nRows || N.series.length > S) {
      var foot = u.el('div', 'xdv-foot');
      foot.appendChild(u.el('span', null, u.t(ctx, 'viz.showingFirst', {
        n: F.int(N.n > nRows ? nRows : S), total: F.int(N.n > nRows ? N.n : N.series.length)
      })));
      wrap.appendChild(foot);
    }
    root.appendChild(wrap);

    if (selectable) {
      var pick = function (e) {
        var th2 = e.target && e.target.closest ? e.target.closest('th[data-i]') : null;
        if (!th2) {
          if (e.type === 'click' && (e.target === scroll || e.target === table)) u.clearSelect(st.ctx);
          return;
        }
        if (e.type === 'keydown') {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
        }
        u.clickSelect(st.ctx, N.keys, +th2.getAttribute('data-i'), e);
      };
      scroll.addEventListener('click', pick);
      scroll.addEventListener('keydown', pick);
    }
    if (mem.scrollTop || mem.scrollLeft) { scroll.scrollTop = mem.scrollTop; scroll.scrollLeft = mem.scrollLeft; }
  };
})(globalThis.XD = globalThis.XD || {});
