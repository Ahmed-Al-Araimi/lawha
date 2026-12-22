// XD.viz public API: render() / handle lifecycle, type metadata for the visual picker.
(function (XD) {
  'use strict';
  var viz = (XD.viz = XD.viz || {});

  var CANVAS = { bar: 1, column: 1, line: 1, area: 1, combo: 1, pie: 1, donut: 1, scatter: 1, treemap: 1, gauge: 1, heatmap: 1, radar: 1, funnel: 1, waterfall: 1, sunburst: 1, sankey: 1, race: 1 };
  var DOM = { kpi: 1, table: 1, matrix: 1 };
  var states = new WeakMap();
  var seq = 0;

  function U() { return viz._u; }
  function warn(e) { if (globalThis.console && console.error) console.error('[XD.viz]', e); }

  // ---------------------------------------------------------------- state
  function createState(container) {
    var u = U();
    var doc = container.ownerDocument || document;
    u.ensureStyles(doc);
    var root = doc.createElement('div');
    root.className = 'xdv-root';
    container.appendChild(root);
    var st = {
      id: ++seq, container: container, root: root, kind: null, chart: null, chartEl: null, chartType: null,
      built: null, mem: {}, size: null, pending: false, disposed: false, raf: 0, ro: null,
      visual: null, result: null, ctx: null, noAnim: false, _markEvt: null
    };
    st.redraw = function () { if (!st.disposed) draw(st); };
    st.handle = {
      resize: function () { resize(st); },
      dispose: function () { dispose(st); },
      toPNG: function (opts) { return toPNG(st, opts); },
      /** KPI cards: the value font size this card would choose on its own, or null. */
      kpiFit: function () { return !st.disposed && st.kind === 'kpi' && st.kpiNatural ? { fontSize: st.kpiNatural } : null; },
      /** The underlying ECharts instance for canvas visuals, else null. */
      getChart: function () { return st.chart; }
    };
    if (typeof ResizeObserver === 'function') {
      st.ro = new ResizeObserver(function () {
        if (st.disposed || st.raf) return;
        st.raf = requestAnimationFrame(function () { st.raf = 0; resize(st); });
      });
      st.ro.observe(root);
    }
    return st;
  }

  function teardownKind(st) {
    if (st.chart) {
      try { st.chart.dispose(); } catch (e) { warn(e); }
      st.chart = null;
    }
    stopRace(st);
    if (st.raceEl) { st.raceEl = null; st.root.classList.remove('has-race'); }
    if (st.mem.kpiRaf) { cancelAnimationFrame(st.mem.kpiRaf); st.mem.kpiRaf = 0; }
    st.chartEl = null;
    st.chartType = null;
    st.built = null;
    if (st.mem.table && st.mem.table.cleanup) { st.mem.table.cleanup(); st.mem.table.cleanup = null; }
    while (st.root.firstChild) st.root.removeChild(st.root.firstChild);
    st.kind = null;
  }

  function setKind(st, kind) {
    if (st.kind === kind) return;
    teardownKind(st);
    st.kind = kind;
  }

  function showEmpty(st, env, message) {
    setKind(st, 'empty');
    viz._dom.empty(st, env, message);
  }

  // ---------------------------------------------------------------- drawing
  function draw(st) {
    var u = U();
    var ctx = st.ctx || {}, visual = st.visual || {}, result = st.result;
    var root = st.root;
    var T = u.tokens(ctx), P = u.palette(ctx);
    var rtl = ctx.dir === 'rtl';
    root.dir = rtl ? 'rtl' : 'ltr';
    if (ctx.lang) root.lang = ctx.lang;
    root.setAttribute('data-theme', T.theme);
    root.setAttribute('data-type', String(visual.type || ''));
    root.classList.toggle('print', !!ctx.print && (visual.type === 'table' || visual.type === 'matrix'));
    u.cssVars(root, T, P);

    var w = root.clientWidth, h = root.clientHeight;
    st.size = { w: w, h: h };
    st.pending = false;
    var type = String(visual.type || '');
    var env = null;
    try {
      var N = u.normalize(result, visual, ctx);
      env = {
        type: type, visual: visual, result: result, N: N, ctx: ctx, T: T, P: P,
        F: u.formatter(ctx, visual, result),
        size: { w: w || 320, h: h || 220 },
        sel: u.selectedIndices(N.keys, ctx.selected),
        reduced: u.reducedMotion(ctx)
      };
      if (!CANVAS[type] && !DOM[type]) { showEmpty(st, env, u.t(ctx, 'viz.error')); return; }
      if (!result || typeof result !== 'object') { showEmpty(st, env); return; }

      if (type === 'kpi') {
        // No rows under the filters: the card keeps its label and shows a dash, like its neighbours show 0.
        setKind(st, 'kpi');
        viz._dom.kpi(st, env);
        return;
      }
      if (type === 'table') {
        var hasRows = Array.isArray(result.rows) ? result.rows.length > 0 : N.n > 0 && N.series.length > 0;
        if (!hasRows) { showEmpty(st, env); return; }
        setKind(st, 'table');
        viz._dom.table(st, env);
        return;
      }
      if (type === 'matrix') {
        if (!N.hasData) { showEmpty(st, env); return; }
        setKind(st, 'matrix');
        viz._dom.matrix(st, env);
        return;
      }

      // canvas visuals
      if (type === 'gauge') {
        if (viz.gaugeScale(visual, result, ctx).value == null) { showEmpty(st, env); return; }
      } else if (!N.hasData) { showEmpty(st, env); return; }
      if (typeof globalThis.echarts === 'undefined') { showEmpty(st, env, u.t(ctx, 'viz.error')); return; }
      if (!w || !h) {
        // Not laid out yet: ECharts cannot size itself. Draw on the first resize.
        st.pending = true;
        return;
      }
      var built = viz._charts[type](env);
      if (!built) { showEmpty(st, env); return; }
      if (built.empty) { showEmpty(st, env, u.t(ctx, built.empty)); return; }
      drawChart(st, env, built);
    } catch (e) {
      warn(e);
      try { showEmpty(st, env || { ctx: ctx, size: { w: w || 320, h: h || 220 } }, u.t(ctx, 'viz.error')); } catch (e2) { warn(e2); }
    }
  }

  function drawChart(st, env, built) {
    var type = env.type, option = built.option;
    setKind(st, 'chart');
    if (!st.chart) {
      var el = (st.root.ownerDocument || document).createElement('div');
      el.className = 'xdv-chart';
      st.root.appendChild(el);
      st.chartEl = el;
      st.chart = globalThis.echarts.init(el, null, { renderer: 'canvas' });
      bindChart(st);
      bindKeys(st);
    } else {
      var cw = st.chart.getWidth(), ch = st.chart.getHeight();
      if (cw !== st.size.w || ch !== st.size.h) st.chart.resize();
    }
    st.chartEl.setAttribute('role', 'img');
    st.chartEl.tabIndex = 0;
    st.chartEl.setAttribute('aria-label', describe(env, built));

    var sameType = st.chartType === type;
    if (type !== 'race' && st.raceEl) { stopRace(st); st.raceEl.remove(); st.raceEl = null; st.root.classList.remove('has-race'); }
    if (sameType) carryOverViewState(st, built);
    if (st.noAnim) option.animation = false;
    st.built = built;
    if (sameType) {
      st.chart.setOption(option, { replaceMerge: ['series', 'xAxis', 'yAxis', 'grid', 'legend', 'dataZoom'], lazyUpdate: false });
    } else {
      st.chart.setOption(option, { notMerge: true, lazyUpdate: false });
    }
    st.chartType = type;
    st.zoomN = built.zoomN || 0;
    if (st.navIdx != null && st.navIdx >= navCount(st)) st.navIdx = null;
    if (built.treemap) fitTreemapLabels(st, env, built);
    if (built.race) setupRace(st, env, built);
  }

  // ---------------------------------------------------------------- race (bars that overtake each other over time)
  function stopRace(st) {
    if (st.raceTimer) { clearTimeout(st.raceTimer); st.raceTimer = 0; }
    if (st.race) st.race.playing = false;
  }
  function setupRace(st, env, built) {
    var u = U(), R = built.race, ctx = env.ctx, last = R.frames.length - 1;
    stopRace(st);
    var first = !st.raceEl;
    if (!first) st.raceEl.remove();
    if (ctx.print || env.size.h < 150) { st.raceEl = null; st.root.classList.remove('has-race'); st.chart.resize(); return; }
    var bar = u.el('div', 'xdv-race'), btn = u.el('button'), range = u.el('input'), out = u.el('output');
    btn.type = 'button';
    range.type = 'range'; range.min = 0; range.max = last; range.step = 1; range.value = last;
    range.setAttribute('aria-label', u.t(ctx, 'viz.timeline'));
    bar.appendChild(btn); bar.appendChild(range); bar.appendChild(out);
    ['click', 'pointerdown'].forEach(function (e) { bar.addEventListener(e, function (x) { x.stopPropagation(); }); });
    st.root.appendChild(bar);
    st.raceEl = bar;
    st.root.classList.add('has-race');
    st.chart.resize();
    var race = st.race = { at: last, playing: false };
    function face() {
      btn.setAttribute('aria-label', u.t(ctx, race.playing ? 'viz.pause' : 'viz.play'));
      btn.title = btn.getAttribute('aria-label');
      while (btn.firstChild) btn.removeChild(btn.firstChild);
      var svg = u.svg('svg', { viewBox: '0 0 12 12', fill: 'currentColor', 'aria-hidden': 'true' });
      svg.appendChild(u.svg('path', { d: race.playing ? 'M2.5 1.5h2.4v9H2.5zM7.1 1.5h2.4v9H7.1z' : 'M3 1.2v9.6L10.8 6z' }));
      btn.appendChild(svg);
    }
    function show(i, ms) {
      race.at = i;
      range.value = i;
      out.textContent = R.labels[i];
      range.setAttribute('aria-valuetext', R.labels[i]);
      try { st.chart.setOption(R.option(i, ms), { lazyUpdate: false }); } catch (e) { warn(e); }
    }
    function step() {
      if (st.disposed || st.race !== race || !race.playing) return;
      if (race.at >= last) { race.playing = false; face(); return; }
      show(race.at + 1, R.step);
      st.raceTimer = setTimeout(step, R.step);
    }
    function play() {
      if (race.at >= last) show(0, 0);
      race.playing = true; face();
      st.raceTimer = setTimeout(step, 260);
    }
    btn.addEventListener('click', function () { if (race.playing) { stopRace(st); face(); } else play(); });
    range.addEventListener('input', function () { stopRace(st); face(); show(+range.value, 260); });
    face();
    show(last, 0);
    // It runs by itself once, when it is first put in front of the reader; never under "reduce motion" or while editing.
    if (first && !env.reduced && !st.noAnim && (ctx.onSelect || ctx.autoplay)) play();
  }

  /** Spoken summary of a chart: its title and its largest values. */
  function describe(env, built) {
    var N = env.N, F = env.F, ctx = env.ctx;
    var title = String((ctx && ctx.title) || env.visual.title || (N.series[0] && N.series[0].name) || env.type);
    var s0 = N.series[0], items = [];
    if (s0 && !N.noCats && env.type !== 'gauge') {
      for (var i = 0; i < N.n; i++) if (s0.data[i] != null) items.push({ name: N.cats[i], v: s0.data[i] });
      if (!env.timeAxis) items.sort(function (a, b) { return b.v - a.v; });
      else items = items.slice(-5);
    } else if (s0 && N.total.length && N.total[0] != null) items.push({ name: s0.name, v: N.total[0] });
    var text = items.slice(0, 5).map(function (it) { return it.name + ' ' + F.full(it.v, 0); }).join('; ');
    var more = items.length > 5 ? '; ' + U().t(ctx, 'viz.more', { n: F.int(items.length - 5) }) : '';
    return (text ? title + ': ' + text + more : title).replace(/[\u202A-\u202E\u200E\u200F\u2066-\u2069]/g, '');
  }

  /**
   * A treemap tile too small for its name shows no label at all rather than two letters and an ellipsis;
   * a short tile keeps the name and drops the value line. Runs on the laid-out tiles.
   */
  function fitTreemapLabels(st, env, built) {
    var u = U();
    try {
      var series = st.chart.getModel().getSeriesByIndex(0);
      var tree = series && series.getData().tree;
      var data = built.option.series[0].data;
      if (!tree || !tree.root || !data) return;
      var font = '600 12px ' + env.T.fontFamily, changed = false;
      tree.root.children.forEach(function (node) {
        var lay = node.getLayout(), raw = tree.data.getRawDataItem(node.dataIndex);
        var item = raw && typeof raw._p === 'number' ? data[raw._p] : null;
        if (!lay || !item) return;
        var name = String(item.name);
        var need = Math.min(u.textWidth(name, font), u.textWidth(name.slice(0, 5) + '\u2026', font)) + 18;
        var show = lay.width >= need && lay.height >= 26;
        var nameOnly = show && lay.height < 44;
        var want = show ? (nameOnly ? 'name' : 'both') : 'none';
        if ((item._fit || 'both') === want) return;
        item._fit = want;
        item.label = Object.assign({}, item.label, { show: show });
        if (nameOnly) item.label.formatter = function (p) { return '{n|' + env.F.cLabel(p.name) + '}'; };
        else delete item.label.formatter;
        changed = true;
      });
      if (changed) st.chart.setOption({ series: [{ id: 's0', data: data, animationDurationUpdate: 0 }] }, { lazyUpdate: false });
    } catch (e) { warn(e); }
  }

  // ---------------------------------------------------------------- keyboard
  function navCount(st) {
    var b = st.built;
    if (!b || b.treemap || b.byData || b.pick === 'none') return 0;
    if (b.indexMap) return b.indexMap.length;
    return b.keys ? b.keys.length : 0;
  }
  function navShow(st, on) {
    if (!st.chart || st.navIdx == null) return;
    try {
      st.chart.dispatchAction({ type: 'downplay', seriesIndex: 0 });
      if (!on) { st.chart.dispatchAction({ type: 'hideTip' }); return; }
      if (st.zoomN) {
        // Bring the mark into the scrolled window first.
        var dz = (st.chart.getOption().dataZoom || [])[0];
        if (dz && isFinite(+dz.startValue) && isFinite(+dz.endValue) && (st.navIdx < +dz.startValue || st.navIdx > +dz.endValue)) {
          var span = +dz.endValue - +dz.startValue;
          var start = Math.max(0, Math.min(st.navIdx - Math.floor(span / 2), st.zoomN - 1 - span));
          st.chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, startValue: start, endValue: start + span });
        }
      }
      st.chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: st.navIdx });
      st.chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: st.navIdx });
    } catch (e) { warn(e); }
  }
  /** Arrows walk the marks (with their tooltip), Enter / Space selects like a click, Escape clears. */
  function bindKeys(st) {
    var u = U(), el = st.chartEl;
    el.addEventListener('keydown', function (e) {
      if (st.disposed || !st.chart || !st.built) return;
      var b = st.built, ctx = st.ctx || {};
      if (e.key === 'Escape') {
        navShow(st, false);
        if (Array.isArray(ctx.selected) && ctx.selected.length && typeof ctx.onSelect === 'function') {
          e.preventDefault(); e.stopPropagation();
          u.clearSelect(ctx);
        }
        return;
      }
      var n = navCount(st);
      if (!n) return;
      var rtl = ctx.dir === 'rtl', step = 0, to = null;
      if (e.key === 'ArrowDown') step = 1;
      else if (e.key === 'ArrowUp') step = -1;
      else if (e.key === 'ArrowRight') step = rtl ? -1 : 1;
      else if (e.key === 'ArrowLeft') step = rtl ? 1 : -1;
      else if (e.key === 'Home') to = 0;
      else if (e.key === 'End') to = n - 1;
      else if (e.key === 'Enter' || e.key === ' ') {
        if (st.navIdx == null) return;
        e.preventDefault();
        var idx = b.indexMap ? b.indexMap[st.navIdx] : st.navIdx;
        if (idx != null && idx >= 0) u.clickSelect(ctx, b.keys, idx, e);
        return;
      } else return;
      e.preventDefault();
      st.navIdx = to != null ? to : st.navIdx == null ? (step > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, st.navIdx + step));
      navShow(st, true);
    });
    el.addEventListener('blur', function () { navShow(st, false); });
  }

  /** Keep what the user did to the chart (legend toggles, zoom window) across re-renders. */
  function carryOverViewState(st, built) {
    var cur;
    try { cur = st.chart.getOption(); } catch (e) { return; }
    if (!cur) return;
    var option = built.option;
    var lg = cur.legend && cur.legend[0];
    if (lg && lg.selected && option.legend && option.legend.show) {
      var names = Object.create(null), keep = {}, any = false;
      (option.legend.data || []).forEach(function (d) { names[typeof d === 'string' ? d : d.name] = true; });
      Object.keys(lg.selected).forEach(function (k) { if (names[k] && lg.selected[k] === false) { keep[k] = false; any = true; } });
      if (any) option.legend.selected = keep;
    }
    var dz = cur.dataZoom && cur.dataZoom[0];
    if (dz && built.zoomN && st.zoomN === built.zoomN && option.dataZoom && option.dataZoom.length) {
      var start = +dz.startValue;
      if (isFinite(start)) {
        var span = option.dataZoom[0].endValue - option.dataZoom[0].startValue;
        start = Math.max(0, Math.min(start, built.zoomN - 1 - span));
        option.dataZoom.forEach(function (z) { z.startValue = start; z.endValue = start + span; });
      }
    }
  }

  function bindChart(st) {
    var u = U(), chart = st.chart;
    chart.on('click', function (p) {
      var b = st.built;
      if (!b || b.pick !== 'mark' || !p || p.componentType !== 'series') return;
      var nativeEvt = p.event && p.event.event;
      st._markEvt = nativeEvt || true;
      var idx = p.dataIndex;
      if (b.treemap || b.byData) idx = p.data && typeof p.data._i === 'number' ? p.data._i : -1;
      else if (b.indexMap) idx = b.indexMap[p.dataIndex];
      if (idx == null || idx < 0) return; // a locally folded "Other" slice has no key
      u.clickSelect(st.ctx, b.keys, idx, nativeEvt);
    });
    chart.getZr().on('click', function (e) {
      var nativeEvt = e.event;
      var pt = [e.offsetX, e.offsetY], blank = !e.target;
      setTimeout(function () {
        if (st.disposed || !st.chart) return;
        if (st._markEvt) {
          var handled = st._markEvt === true || st._markEvt === nativeEvt;
          st._markEvt = null;
          if (handled) return;
        }
        var b = st.built;
        if (!b) return;
        if (b.pick === 'nearest' || b.pick === 'column') {
          var idx = pickCategory(st, b, pt);
          if (idx >= 0) { u.clickSelect(st.ctx, b.keys, idx, nativeEvt); return; }
          if (idx === -2) return; // inside the plot but not on a mark, and not blank canvas
        }
        if (blank) u.clearSelect(st.ctx);
      }, 0);
    });
  }

  /** Line/area: map a click inside the plot to a category index. -1 = miss, -2 = ignore. */
  function pickCategory(st, b, pt) {
    var chart = st.chart, idx;
    try {
      if (!chart.containPixel({ gridIndex: 0 }, pt)) return -1;
      idx = chart.convertFromPixel({ xAxisIndex: 0 }, pt[0]);
    } catch (e) { return -1; }
    idx = Math.round(+idx);
    if (!(idx >= 0) || !b.keys || idx >= b.keys.length) return -1;
    if (b.pick === 'column') return idx;
    var best = Infinity;
    (b.series || []).forEach(function (s, si) {
      var v = s.data[idx];
      if (v == null) return;
      try {
        var px = chart.convertToPixel({ seriesIndex: si }, [idx, v]);
        if (px && isFinite(px[0]) && isFinite(px[1])) best = Math.min(best, Math.hypot(px[0] - pt[0], px[1] - pt[1]));
      } catch (e) { /* series hidden by the legend */ }
    });
    return best <= 36 ? idx : -1;
  }

  // ---------------------------------------------------------------- lifecycle
  function resize(st) {
    if (st.disposed) return;
    var w = st.root.clientWidth, h = st.root.clientHeight;
    if (st.size && st.size.w === w && st.size.h === h && !st.pending) return;
    if (!w || !h) { st.size = { w: w, h: h }; return; }
    if (!st.visual) return;
    st.noAnim = true;
    try { draw(st); } finally { st.noAnim = false; }
  }

  function dispose(st) {
    if (st.disposed) return;
    st.disposed = true;
    if (st.ro) { try { st.ro.disconnect(); } catch (e) { warn(e); } st.ro = null; }
    if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
    teardownKind(st);
    if (st.root.parentNode) st.root.parentNode.removeChild(st.root);
    if (states.get(st.container) === st) states.delete(st.container);
    st.visual = st.result = st.ctx = null;
    st.mem = {};
  }

  function toPNG(st, opts) {
    if (st.disposed || !st.chart || st.kind !== 'chart') return null;
    opts = opts || {};
    try {
      return st.chart.getDataURL({
        type: 'png',
        pixelRatio: opts.pixelRatio || 2,
        backgroundColor: opts.backgroundColor || U().tokens(st.ctx || {}).surface,
        excludeComponents: ['toolbox', 'dataZoom', 'visualMap']
      });
    } catch (e) { warn(e); return null; }
  }

  var NULL_HANDLE = { resize: function () {}, dispose: function () {}, toPNG: function () { return null; }, getChart: function () { return null; } };

  /**
   * Render (or update) a visual inside `container`. Idempotent: calling it again
   * with the same container updates in place and returns the same handle.
   */
  viz.render = function (container, visual, result, ctx) {
    if (!container || container.nodeType !== 1) return NULL_HANDLE;
    var st = states.get(container);
    if (st && (st.disposed || st.root.parentNode !== container)) {
      // The shell emptied or replaced our DOM: start clean.
      if (!st.disposed) dispose(st);
      st = null;
    }
    if (!st) {
      st = createState(container);
      states.set(container, st);
    }
    st.visual = visual || {};
    st.result = result;
    st.ctx = ctx || {};
    draw(st);
    return st.handle;
  };

  /** Handle previously returned for this container, or null. */
  viz.get = function (container) {
    var st = container && states.get(container);
    return st && !st.disposed ? st.handle : null;
  };
  viz.dispose = function (container) {
    var st = container && states.get(container);
    if (st) dispose(st);
  };

  // ---------------------------------------------------------------- type metadata
  function icon(inner) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  }
  var FILL = ' fill="currentColor" stroke="none"';
  var ICONS = {
    kpi: icon('<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M7 9.5h4"/><path d="M7 15l3-2.6 2.4 1.6L17 10"/>'),
    bar: icon('<path d="M4 3.5v17"/><rect x="4" y="5.5" width="14" height="3.4" rx="1.2"' + FILL + '/><rect x="4" y="10.3" width="9.5" height="3.4" rx="1.2"' + FILL + ' opacity=".6"/><rect x="4" y="15.1" width="6" height="3.4" rx="1.2"' + FILL + ' opacity=".35"/>'),
    column: icon('<path d="M3.5 20h17"/><rect x="5.5" y="11" width="3.4" height="9" rx="1.2"' + FILL + ' opacity=".45"/><rect x="10.3" y="5" width="3.4" height="15" rx="1.2"' + FILL + '/><rect x="15.1" y="8.5" width="3.4" height="11.5" rx="1.2"' + FILL + ' opacity=".7"/>'),
    line: icon('<path d="M3.5 20h17" opacity=".45"/><path d="M4 15.5l4.5-5 4 3 7.5-8"/><circle cx="20" cy="5.5" r="1.4"' + FILL + '/>'),
    area: icon('<path d="M4 20V15l4.5-5 4 3L20 6v14z"' + FILL + ' opacity=".22"/><path d="M4 15l4.5-5 4 3L20 6"/><path d="M3.5 20h17" opacity=".45"/>'),
    combo: icon('<rect x="5" y="12" width="3.4" height="8" rx="1.2"' + FILL + ' opacity=".4"/><rect x="10.3" y="9" width="3.4" height="11" rx="1.2"' + FILL + ' opacity=".4"/><rect x="15.6" y="13.5" width="3.4" height="6.5" rx="1.2"' + FILL + ' opacity=".4"/><path d="M4 9.5l5.5-4 5 3 5.5-4.5"/>'),
    pie: icon('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5V12l6.2 5.8"/><path d="M12 12h8.5A8.5 8.5 0 0 0 12 3.5z"' + FILL + ' opacity=".3"/>'),
    donut: icon('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.2"/><path d="M12 3.5v4.3"/><path d="M15.2 14.8l3 3"/>'),
    scatter: icon('<path d="M4 4v16h16" opacity=".45"/><circle cx="8.5" cy="15" r="1.6"' + FILL + '/><circle cx="12" cy="10.5" r="1.6"' + FILL + '/><circle cx="16" cy="13" r="1.6"' + FILL + ' opacity=".6"/><circle cx="17.5" cy="6.5" r="2.1"' + FILL + '/>'),
    treemap: icon('<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M12.5 4v16"/><path d="M12.5 12.5h8"/><path d="M16.5 12.5V20"/><rect x="3.5" y="4" width="9" height="16" rx="2.5"' + FILL + ' opacity=".22"/>'),
    gauge: icon('<path d="M4.2 17.5a8.5 8.5 0 1 1 15.6 0"/><path d="M12 14l3.6-4.6"/><circle cx="12" cy="14" r="1.3"' + FILL + '/>'),
    heatmap: icon('<rect x="3.5" y="4" width="4.8" height="4.6" rx="1.2"' + FILL + ' opacity=".25"/><rect x="9.6" y="4" width="4.8" height="4.6" rx="1.2"' + FILL + '/><rect x="15.7" y="4" width="4.8" height="4.6" rx="1.2"' + FILL + ' opacity=".5"/><rect x="3.5" y="9.7" width="4.8" height="4.6" rx="1.2"' + FILL + ' opacity=".7"/><rect x="9.6" y="9.7" width="4.8" height="4.6" rx="1.2"' + FILL + ' opacity=".35"/><rect x="15.7" y="9.7" width="4.8" height="4.6" rx="1.2"' + FILL + '/><rect x="3.5" y="15.4" width="4.8" height="4.6" rx="1.2"' + FILL + '/><rect x="9.6" y="15.4" width="4.8" height="4.6" rx="1.2"' + FILL + ' opacity=".55"/><rect x="15.7" y="15.4" width="4.8" height="4.6" rx="1.2"' + FILL + ' opacity=".2"/>'),
    radar: icon('<path d="M12 3.5l8 5.8-3 9.4H7L4 9.300z" opacity=".5"/><path d="M12 7l4.800 3.500-1.400 5.200-5.800.8L7.200 10z"' + FILL + ' opacity=".35"/><path d="M12 7l4.800 3.500-1.400 5.200-5.800.8L7.200 10z"/>'),
    funnel: icon('<path d="M3.500 4.500h17l-2.200 4H5.700z"' + FILL + '/><path d="M6.400 10h11.200l-2 4H8.400z"' + FILL + ' opacity=".6"/><path d="M9.200 15.500h5.600L13.400 20h-2.800z"' + FILL + ' opacity=".35"/>'),
    waterfall: icon('<path d="M3.500 20h17" opacity=".45"/><rect x="4" y="11" width="3" height="9" rx="1"' + FILL + '/><rect x="8.300" y="7" width="3" height="4" rx="1"' + FILL + ' opacity=".5"/><rect x="12.600" y="4.500" width="3" height="5" rx="1"' + FILL + ' opacity=".5"/><rect x="16.900" y="9.500" width="3" height="10.500" rx="1"' + FILL + '/>'),
    sunburst: icon('<circle cx="12" cy="12" r="3"' + FILL + ' opacity=".35"/><circle cx="12" cy="12" r="5.600"/><circle cx="12" cy="12" r="8.800"/><path d="M12 3.200v5.200M19.600 16.400l-4.700-2.600M4.400 16.400l4.700-2.600M20.300 9.200l-2.900 1M6.500 19l1.700-2.500"/>'),
    sankey: icon('<path d="M4 4v6M4 13.500V20M20 4v9M20 16v4"/><path d="M4.800 7C12 7 12 8 19.200 8M4.800 16.500C12 16.500 12 11 19.200 11M4.800 18.500c7.200 0 7.200-.5 14.400-.5" stroke-width="2.600" opacity=".45"/>'),
    race: icon('<path d="M4 3.500v17"/><rect x="4" y="5" width="15" height="3.600" rx="1.200"' + FILL + '/><rect x="4" y="10.200" width="10" height="3.600" rx="1.200"' + FILL + ' opacity=".55"/><rect x="4" y="15.400" width="6.500" height="3.600" rx="1.200"' + FILL + ' opacity=".3"/><path d="M17 12l3 0M18.700 10.500L20.300 12l-1.600 1.500"/>'),
    table: icon('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17"/><path d="M3.5 14.5h17"/><path d="M9.5 9.5v10"/>'),
    matrix: icon('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17"/><path d="M3.5 14.5h17"/><path d="M9.2 4.5v15"/><path d="M14.9 4.5v15"/><rect x="9.2" y="9.5" width="5.7" height="5"' + FILL + ' opacity=".55"/><rect x="14.9" y="14.5" width="5.6" height="5"' + FILL + ' opacity=".25"/>')
  };

  // needs.dimension / needs.series: true = required for the visual to make sense,
  // false = not required. `optional` lists fields the visual can also use.
  // measures: [min, max].
  function T(type, group, dom, needs, optional, en, ar) {
    return {
      type: type, labelKey: 'viz.' + type, label: { en: en, ar: ar }, icon: ICONS[type],
      group: group, dom: dom, needs: needs, optional: optional
    };
  }
  viz.types = [
    T('kpi', 'figure', true, { dimension: false, measures: [1, 4], series: false }, { dimension: true, series: false }, 'Card', 'بطاقة رقم'),
    T('column', 'comparison', false, { dimension: true, measures: [1, 8], series: false }, { dimension: true, series: true }, 'Column chart', 'أعمدة'),
    T('bar', 'comparison', false, { dimension: true, measures: [1, 8], series: false }, { dimension: true, series: true }, 'Bar chart', 'أشرطة أفقية'),
    T('line', 'trend', false, { dimension: true, measures: [1, 8], series: false }, { dimension: true, series: true }, 'Line chart', 'خطّي'),
    T('area', 'trend', false, { dimension: true, measures: [1, 8], series: false }, { dimension: true, series: true }, 'Area chart', 'مساحي'),
    T('combo', 'trend', false, { dimension: true, measures: [2, 6], series: false }, { dimension: true, series: false }, 'Columns + line', 'أعمدة وخط'),
    T('pie', 'part', false, { dimension: true, measures: [1, 1], series: false }, { dimension: true, series: false }, 'Pie chart', 'دائري'),
    T('donut', 'part', false, { dimension: true, measures: [1, 1], series: false }, { dimension: true, series: false }, 'Donut chart', 'حلقي'),
    T('treemap', 'part', false, { dimension: true, measures: [1, 1], series: false }, { dimension: true, series: false }, 'Treemap', 'خريطة شجرية'),
    T('sunburst', 'part', false, { dimension: true, measures: [1, 1], series: false }, { dimension: true, series: true }, 'Sunburst', 'شمسي'),
    T('funnel', 'part', false, { dimension: true, measures: [1, 1], series: false }, { dimension: true, series: false }, 'Funnel', 'قمع'),
    T('waterfall', 'comparison', false, { dimension: true, measures: [1, 1], series: false }, { dimension: true, series: false }, 'Waterfall', 'شلال'),
    T('race', 'trend', false, { dimension: true, measures: [1, 1], series: true }, { dimension: true, series: true }, 'Bar race', 'سباق الأشرطة'),
    T('heatmap', 'trend', false, { dimension: true, measures: [1, 1], series: false }, { dimension: true, series: true }, 'Heatmap', 'خريطة حرارية'),
    T('sankey', 'relation', false, { dimension: true, measures: [1, 1], series: true }, { dimension: true, series: true }, 'Flow', 'تدفق'),
    T('radar', 'comparison', false, { dimension: true, measures: [1, 6], series: false }, { dimension: true, series: true }, 'Radar', 'راداري'),
    T('scatter', 'relation', false, { dimension: true, measures: [2, 3], series: false }, { dimension: true, series: false }, 'Scatter chart', 'مبعثر'),
    T('gauge', 'figure', false, { dimension: false, measures: [1, 2], series: false }, { dimension: false, series: false }, 'Gauge', 'مقياس'),
    T('table', 'table', true, { dimension: false, measures: [0, 30], series: false }, { dimension: true, series: false }, 'Table', 'جدول'),
    T('matrix', 'table', true, { dimension: true, measures: [1, 6], series: false }, { dimension: true, series: true }, 'Matrix', 'مصفوفة')
  ];
  viz.typeMap = {};
  viz.types.forEach(function (t) { viz.typeMap[t.type] = t; });
  viz.version = '2.0.0';
})(globalThis.XD = globalThis.XD || {});
