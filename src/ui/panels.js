// XD.app.panels: the side panel. Visual picker + properties (live preview), and the data panel
// (sheet, header row, column types/roles, preview, reading notes).
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var P = (app.panels = {});
  var AGGS = ['sum', 'avg', 'count', 'distinct', 'min', 'max', 'median'];
  var GRAINS = ['auto', 'year', 'quarter', 'month', 'week', 'day'];
  var FALLBACK_TYPES = [
    ['kpi', false, [1, 4], false], ['column', true, [1, 6], true], ['bar', true, [1, 6], true], ['line', true, [1, 6], true],
    ['area', true, [1, 6], true], ['combo', true, [2, 4], false], ['pie', true, [1, 1], false], ['donut', true, [1, 1], false],
    ['treemap', true, [1, 1], false], ['scatter', true, [2, 3], true], ['gauge', false, [1, 2], false], ['table', true, [0, 12], false], ['matrix', true, [1, 4], true]
  ].map(function (r) { return { type: r[0], labelKey: 'viz.' + r[0], icon: '', needs: { dimension: r[1], measures: r[2], series: r[3] } }; });
  var SIZE = { kpi: [3, 2], gauge: [3, 4], table: [12, 5], matrix: [12, 5], pie: [4, 4], donut: [4, 4] };

  function D() { return app.dom; }
  function st() { return app.state; }
  function t(k, v) { return app.t(k, v); }
  function h() { return app.dom.h.apply(null, arguments); }

  /* ---------- visual types ---------- */
  P.types = function () {
    var list = app.has('viz.types') && Array.isArray(XD.viz.types) && XD.viz.types.length ? XD.viz.types : FALLBACK_TYPES;
    return list;
  };
  P.typeInfo = function (type) {
    var list = P.types();
    for (var i = 0; i < list.length; i++) if (list[i].type === type) return list[i];
    for (var j = 0; j < FALLBACK_TYPES.length; j++) if (FALLBACK_TYPES[j].type === type) return FALLBACK_TYPES[j];
    return { type: type, needs: { dimension: true, measures: [1, 6], series: true } };
  };
  P.typeLabel = function (info) {
    if (info.labelKey && XD.i18n.has(info.labelKey)) return t(info.labelKey);
    if (XD.i18n.has('viz.' + info.type)) return t('viz.' + info.type);
    var own = info.label && (info.label[st().lang] || info.label.en);
    return own ? String(own) : info.type;
  };
  function needs(type) {
    var info = P.typeInfo(type);
    var n = info.needs || {}, opt = info.optional || null;
    var m = Array.isArray(n.measures) ? n.measures : [1, 6];
    return {
      dimension: n.dimension === true || (opt ? !!opt.dimension : n.dimension !== false),
      dimensionRequired: n.dimension === true,
      series: !!n.series || !!(opt && opt.series),
      min: Math.max(0, +m[0] || 0), max: Math.max(1, +m[1] || 6)
    };
  }
  // Grid of visual types. onPick(type); current highlights the active one.
  P.typeGrid = function (onPick, current) {
    var grid = h('div.typegrid', { role: 'group', 'aria-label': t('props.type') });
    P.types().forEach(function (info) {
      var ico = h('span.type-ico', { 'aria-hidden': 'true' });
      if (info.icon && /^\s*<svg[\s>]/i.test(info.icon)) ico.innerHTML = info.icon; // static markup shipped by XD.viz
      else ico.appendChild(D().icon('layout', 20));
      grid.appendChild(h('button.type-btn', {
        type: 'button', class: info.type === current ? 'is-on' : '', 'aria-pressed': String(info.type === current), 'data-fk': 'type:' + info.type,
        on: { click: function () { onPick(info.type); } }
      }, [ico, h('span', { text: P.typeLabel(info) })]));
    });
    return grid;
  };

  /* ---------- defaults ---------- */
  function cols(pred) { return app.fields.columns().filter(pred); }
  function defaultDimension(type) {
    var time = cols(function (c) { return c.role === 'time' || c.type === 'date'; })[0];
    var dims = cols(function (c) { return c.role === 'dimension' && (c.distinct || 0) > 1; });
    dims.sort(function (a, b) { return score(a) - score(b); });
    function score(c) { var d = c.distinct || 0; return d >= 3 && d <= 12 ? 0 : d <= 30 ? 1 : 2; }
    if ((type === 'line' || type === 'area' || type === 'combo') && time) return time.name;
    var any = dims[0] || time || cols(function (c) { return c.type !== 'number' && c.role !== 'id'; })[0] || app.fields.columns()[0];
    return any ? any.name : null;
  }
  function defaultMeasure(used) {
    var ms = cols(function (c) { return c.role === 'measure' && c.type === 'number'; });
    for (var i = 0; i < ms.length; i++) if (used.indexOf(ms[i].name) === -1) return { field: ms[i].name, agg: 'sum' };
    if (used.indexOf('*') === -1 || !ms.length) return { field: '*', agg: 'count' };
    return { field: ms[0].name, agg: 'avg' };
  }
  // Makes a visual valid for its type: measure count, dimension presence, sensible sort / topN.
  function adapt(v) {
    var n = needs(v.type);
    v.measures = (v.measures || []).slice(0, n.max);
    while (v.measures.length < n.min) v.measures.push(defaultMeasure(v.measures.map(function (m) { return m.field; })));
    if (!n.dimension) { v.dimension = null; v.series = null; }
    else if (!v.dimension && n.dimensionRequired) v.dimension = defaultDimension(v.type);
    if (!n.series) v.series = null;
    if (v.type === 'race') { var tcol = v.dimension && app.fields.column(v.dimension); if (!tcol || tcol.type !== 'date') { var was = v.dimension, tm = cols(function (c) { return c.type === 'date'; })[0]; if (tm) { v.dimension = tm.name; v.dateGrain = 'month'; if (!v.series) v.series = was; } } }
    if ((v.type === 'race' || v.type === 'sankey') && (!v.series || v.series === v.dimension)) { var other = cols(function (c) { return c.role === 'dimension' && c.name !== v.dimension && (c.distinct || 0) > 1 && (c.distinct || 0) <= 60; })[0]; if (other) v.series = other.name; }
    if (v.type === 'heatmap' && v.dimension && !v.series) { var hc = app.fields.column(v.dimension); if (hc && hc.type === 'date') { if (!hc.grain) v.dateGrain = 'day'; } }
    if (v.type !== 'line' && v.type !== 'area') delete v.forecast;
    var dim = v.dimension ? app.fields.column(v.dimension) : null;
    var isTime = !!dim && dim.type === 'date';
    v.dateGrain = isTime ? (v.dateGrain || 'auto') : null;
    if (!v.sort) v.sort = { by: 'value', dir: 'desc' };
    if (isTime) { v.sort = { by: 'label', dir: 'asc' }; v.topN = null; }
    else if (/^(pie|donut|treemap|bar|column|radar|funnel|waterfall|sunburst|sankey)$/.test(v.type) && v.topN == null && dim && (dim.distinct || 0) > 12) { v.topN = v.type === 'pie' || v.type === 'donut' ? 6 : 10; v.others = true; }
    return v;
  }
  P.newVisual = function (type) {
    if (app.has('autodash.defaultVisual')) {
      try {
        var made = XD.autodash.defaultVisual(st().table, type, st().lang);
        if (made && made.type) {
          made.id = D().uid('v');
          made.layout = app.grid.sane(made.layout);
          if (!Array.isArray(made.measures)) made.measures = [];
          return made;
        }
      } catch (err) { console.warn('[Lawha] defaultVisual failed, using the built-in defaults', err); }
    }
    var size = SIZE[type] || [6, 4];
    return adapt({
      id: D().uid('v'), type: type, title: '', dimension: null, dateGrain: null, series: null, measures: [],
      sort: null, topN: null, others: true, stacked: false, showLabels: false,
      layout: { x: 0, y: 0, w: size[0], h: size[1] }
    });
  };

  /* ---------- panel shell ---------- */
  P.render = function () {
    var s = st(), el = app.workspace.el.panel;
    if (!el) return;
    var shell = app.workspace.el.shell;
    var open = !!s.panel && s.screen === 'workspace';
    shell.classList.toggle('has-panel', open);
    el.hidden = !open;
    var body = el.querySelector('.panel-body');
    var keepScroll = body && el.getAttribute('data-kind') === s.panel + ':' + (s.selected || '') ? body.scrollTop : 0;
    var fk = el.contains(document.activeElement) ? document.activeElement.getAttribute('data-fk') : null;
    D().clear(el);
    if (!open) return;
    el.setAttribute('data-kind', s.panel + ':' + (s.selected || ''));
    var isData = s.panel === 'data';
    var v = !isData && s.selected ? app.findVisual(s.selected) : null;
    el.setAttribute('aria-label', isData ? t('data.title') : t('props.title'));
    var head = h('div.panel-head', null, [
      h('h2', { text: isData ? t('data.title') : v ? t('props.title') : t('edit.addVisual') }),
      D().btn({ label: t('common.close'), icon: 'close', iconOnly: true, kind: 'quiet', onClick: function () { app.workspace.closePanel(); } })
    ]);
    body = h('div.panel-body');
    if (isData) dataPanel(body);
    else if (v) propsPanel(body, v);
    else addPanel(body);
    D().add(el, [head, body]);
    body.scrollTop = keepScroll;
    if (fk) {
      var again = el.querySelector('[data-fk="' + fk.replace(/["\\]/g, '\\$&') + '"]');
      if (again) again.focus({ preventScroll: true });
    }
  };

  function section(title, kids, hint) {
    return h('section.psec', null, [title ? h('h3.psec-title', { text: title }) : null, hint ? h('p.psec-hint', { text: hint }) : null].concat(kids));
  }

  function addPanel(body) {
    body.appendChild(section(null, [
      h('p.psec-lead', { text: t('edit.pickHint') }),
      P.typeGrid(function (type) { app.workspace.addVisual(type); }, null)
    ]));
    body.appendChild(section(t('edit.tipsTitle'), [h('ul.tips', null, ['edit.tipSelect', 'edit.tipMove', 'edit.tipResize', 'edit.tipKeys'].map(function (k) { return h('li', { text: t(k) }); }))]));
  }

  /* ---------- properties ---------- */
  function propsPanel(body, v) {
    var id = v.id;
    var n = needs(v.type);
    function edit(fn, opts) {
      app.change(function () {
        var cur = app.findVisual(id);
        if (!cur) return;
        // A title the app wrote ("Sales by Region") follows the fields: once the fields change it would name
        // the wrong thing, so it becomes automatic again. A title the user typed is kept as it is.
        var before = cur.title, wasAuto = false;
        try { wasAuto = !!before && before === app.fields.autoTitle(Object.assign({}, cur, { title: '' })); } catch (_) { wasAuto = false; }
        fn(cur);
        if (wasAuto && cur.title === before) cur.title = '';
        delete cur.missing;
      }, opts);
    }
    function structural(fn) { edit(function (cur) { fn(cur); adapt(cur); }); P.render(); }

    var missing = app.fields.missing(v).concat((v.missing || []).filter(function (x) { return !app.fields.column(x); })).filter(function (x, i, a) { return a.indexOf(x) === i; });
    if (missing.length) {
      var keep = !app.fields.missing(v).length ? h('button.linkbtn', { type: 'button', text: t('props.missingKeep'), on: { click: function () { edit(function (cur) { cur.title = cur.title || ''; cur.missing = []; }); P.render(); } } }) : null;
      body.appendChild(h('div.notice', { role: 'status' }, [D().icon('warning'), h('div', null, [
        h('p', { text: t('props.missingNote', { fields: missing.map(function (m) { return '«' + m + '»'; }).join(t('common.listSep')) }) }), keep,
        h('button.linkbtn', { type: 'button', text: t('data.match'), on: { click: function () { app.data.matchColumns(); } } })
      ])]));
    }

    body.appendChild(section(t('props.type'), [P.typeGrid(function (type) {
      if (type === v.type) return;
      structural(function (cur) { cur.type = type; });
    }, v.type)]));

    var title = h('input.input', { type: 'text', value: v.title || '', placeholder: app.fields.autoTitle(v), dir: 'auto', maxLength: 140, 'data-fk': 'title',
      on: { input: function () { edit(function (cur) { cur.title = title.value; }, { coalesce: 'vtitle:' + id }); } } });
    body.appendChild(section(null, [D().field(t('props.titleField'), title, t('props.titleHint'))]));

    // Fields
    var fieldKids = [];
    var colOpts = function (currentName, allowNone, pred) {
      var opts = allowNone ? [{ value: '', label: t('props.none') }] : [];
      var found = false;
      app.fields.columns().forEach(function (c) {
        if (pred && !pred(c) && c.name !== currentName) return;
        if (c.name === currentName) found = true;
        opts.push({ value: c.name, label: c.name });
      });
      if (currentName && !found) opts.push({ value: currentName, label: t('props.missingOption', { name: currentName }) });
      return opts;
    };
    var invalid = function (sel, name) { if (name && !app.fields.column(name)) sel.classList.add('is-invalid'); return sel; };

    if (n.dimension) {
      var dimSel = D().select({ value: v.dimension || '', options: colOpts(v.dimension, !n.dimensionRequired || v.type === 'table', null), onChange: function (val) {
        structural(function (cur) { cur.dimension = val || null; cur.dateGrain = null; if (cur.series === cur.dimension) cur.series = null; });
      } });
      dimSel.setAttribute('data-fk', 'dim');
      fieldKids.push(D().field(t(v.type === 'scatter' ? 'props.points' : 'props.dimension'), invalid(dimSel, v.dimension)));
      var dimCol = v.dimension ? app.fields.column(v.dimension) : null;
      if (dimCol && dimCol.type === 'date') {
        var grain = D().select({ value: v.dateGrain || 'auto', options: GRAINS.map(function (g) { return { value: g, label: t('grain.' + g) }; }), onChange: function (val) { edit(function (cur) { cur.dateGrain = val; }); } });
        grain.setAttribute('data-fk', 'grain');
        fieldKids.push(D().field(t('props.dateGrain'), grain));
      }
    }
    if (n.series) {
      var serSel = D().select({ value: v.series || '', options: colOpts(v.series, true, function (c) { return c.name !== v.dimension && c.type !== 'number' || c.role === 'dimension'; }), onChange: function (val) {
        structural(function (cur) { cur.series = val || null; });
      } });
      serSel.setAttribute('data-fk', 'series');
      fieldKids.push(D().field(t('props.series'), invalid(serSel, v.series), t('props.seriesHint')));
    }

    var mList = h('div.measures');
    (v.measures || []).forEach(function (m, i) {
      var col = m.field && m.field !== '*' ? app.fields.column(m.field) : null;
      var numeric = !col || col.type === 'number' || col.type === 'date';
      var fOpts = [{ value: '*', label: t('agg.rowCount') }].concat(colOpts(m.field === '*' ? null : m.field, false, null));
      var fSel = D().select({ value: m.field || '*', label: t('props.measureField', { n: i + 1 }), options: fOpts, onChange: function (val) {
        structural(function (cur) {
          var mm = cur.measures[i];
          if (!mm) return;
          mm.field = val;
          delete mm.label;
          var c2 = val === '*' ? null : app.fields.column(val);
          if (val === '*') mm.agg = 'count';
          else if (c2 && c2.type !== 'number' && mm.agg !== 'count' && mm.agg !== 'distinct') mm.agg = c2.type === 'date' ? 'max' : 'distinct';
          else if (c2 && c2.type === 'number' && (mm.agg === 'count' && m.field === '*')) mm.agg = 'sum';
        });
      } });
      fSel.setAttribute('data-fk', 'mf' + i);
      invalid(fSel, m.field === '*' ? null : m.field);
      var allowed = m.field === '*' ? ['count'] : numeric ? (col && col.type === 'date' ? ['count', 'distinct', 'min', 'max'] : AGGS) : ['count', 'distinct'];
      if (allowed.indexOf(m.agg) === -1) allowed = allowed.concat([m.agg || 'sum']);
      var aSel = D().select({ value: m.agg || 'sum', label: t('props.measureAgg', { n: i + 1 }), disabled: m.field === '*', options: allowed.map(function (a) { return { value: a, label: t('agg.' + a) }; }), onChange: function (val) {
        edit(function (cur) { if (cur.measures[i]) cur.measures[i].agg = val; });
        P.render();
      } });
      aSel.setAttribute('data-fk', 'ma' + i);
      var row = h('div.measure', null, [fSel, aSel]);
      if ((v.measures || []).length > n.min) {
        row.appendChild(D().btn({ label: t('props.removeMeasure'), icon: 'close', iconOnly: true, kind: 'quiet', onClick: function () { structural(function (cur) { cur.measures.splice(i, 1); }); } }));
      }
      mList.appendChild(row);
    });
    var mKids = [h('div.field-label', { text: t(v.type === 'table' ? 'props.columns' : 'props.measures') }), mList];
    if ((v.measures || []).length < n.max) {
      mKids.push(D().btn({ label: t('props.addMeasure'), icon: 'plus', kind: 'quiet', class: 'btn--add', onClick: function () {
        structural(function (cur) { cur.measures.push(defaultMeasure(cur.measures.map(function (m) { return m.field; }))); });
      } }));
    }
    fieldKids.push(h('div.field', null, mKids));
    body.appendChild(section(t('props.fields'), fieldKids));

    // Sort and limit
    if (n.dimension && v.dimension && v.type !== 'scatter') {
      var sort = v.sort || { by: 'value', dir: 'desc' };
      var bySel = D().select({ value: sort.by, label: t('props.sortBy'), options: [{ value: 'value', label: t('sort.value') }, { value: 'label', label: t('sort.label') }], onChange: function (val) {
        edit(function (cur) { cur.sort = { by: val, dir: (cur.sort && cur.sort.dir) || 'desc' }; });
        P.render();
      } });
      // "Largest first" means nothing for names or dates: A to Z, or oldest / newest, there.
      var sortCol = app.fields.column(v.dimension);
      var byName = sort.by === 'label', byDate = byName && !!sortCol && sortCol.type === 'date';
      var descLabel = byDate ? t('sort.newest') : byName ? t('sort.za') : t('sort.desc');
      var ascLabel = byDate ? t('sort.oldest') : byName ? t('sort.az') : t('sort.asc');
      bySel.setAttribute('data-fk', 'sortby');
      var dirSel = D().select({ value: sort.dir, label: t('props.sortDir'), options: byName ? [{ value: 'asc', label: ascLabel }, { value: 'desc', label: descLabel }] : [{ value: 'desc', label: descLabel }, { value: 'asc', label: ascLabel }], onChange: function (val) {
        edit(function (cur) { cur.sort = { by: (cur.sort && cur.sort.by) || 'value', dir: val }; });
      } });
      dirSel.setAttribute('data-fk', 'sortdir');
      var top = h('input.input', { type: 'text', value: v.topN == null ? '' : app.numText(v.topN), placeholder: t('props.topAll'), inputMode: 'numeric', dir: 'ltr', autocomplete: 'off', spellcheck: false, maxLength: 4, 'data-fk': 'topn',
        on: { input: function () {
          var num = Math.round(app.numParse(top.value));
          edit(function (cur) { cur.topN = isFinite(num) && num > 0 ? Math.min(500, num) : null; }, { coalesce: 'topn:' + id });
          others.querySelector('input').disabled = !(isFinite(num) && num > 0);
        } } });
      var others = D().toggle(t('props.others'), v.others !== false, function (on) { edit(function (cur) { cur.others = on; }); });
      others.querySelector('input').disabled = v.topN == null;
      body.appendChild(section(t('props.sortLimit'), [
        h('div.field', null, [h('div.field-label', { text: t('props.sort') }), h('div.pair', null, [bySel, dirSel])]),
        D().field(t('props.topN'), top, t('props.topNHint')),
        others
      ]));
    }

    // Display
    var display = [];
    var multi = (v.measures || []).length > 1 || !!v.series;
    if (/^(bar|column|area|line|combo)$/.test(v.type) && multi) display.push(D().toggle(t('props.stacked'), !!v.stacked, function (on) { edit(function (cur) { cur.stacked = on; }); }));
    if (v.type !== 'table' && v.type !== 'matrix' && v.type !== 'kpi') display.push(D().toggle(t('props.showLabels'), !!v.showLabels, function (on) { edit(function (cur) { cur.showLabels = on; }); }));
    if (v.type === 'kpi') display.push(D().toggle(t('props.highlight'), !!v.highlight, function (on) { edit(function (cur) { if (on) cur.highlight = true; else delete cur.highlight; }); }));
    if (v.type === 'race') display.push(D().toggle(t('props.cumulative'), v.cumulative !== false, function (on) { edit(function (cur) { if (on) delete cur.cumulative; else cur.cumulative = false; }); }));
    var axis = v.dimension ? app.fields.column(v.dimension) : null;
    if ((v.type === 'line' || v.type === 'area') && axis && axis.type === 'date' && !v.series && (v.measures || []).length === 1) {
      var ahead = h('input.input', { type: 'text', value: v.forecast ? app.numText(v.forecast) : '', inputMode: 'numeric', dir: 'ltr', autocomplete: 'off', spellcheck: false, maxLength: 2, 'data-fk': 'forecast', on: { input: function () {
        var q = Math.round(app.numParse(ahead.value));
        edit(function (cur) { if (isFinite(q) && q > 0) cur.forecast = Math.min(60, q); else delete cur.forecast; }, { coalesce: 'fc:' + id });
      } } });
      display.push(D().field(t('props.forecast'), ahead, t('props.forecastHint')));
    }
    if ((v.filters || []).length) body.appendChild(section(t('props.cardFilters'), [h('ul.cardfilters', null, v.filters.map(function (f, i) {
      return h('li', null, [h('bdi', { text: XD.ask.describe(f, st().model, st().lang, st().digits) }), D().btn({ label: t('props.removeFilter'), icon: 'close', iconOnly: true, kind: 'quiet', onClick: function () { structural(function (cur) { cur.filters.splice(i, 1); if (!cur.filters.length) delete cur.filters; }); } })]);
    }))]));
    if (display.length) body.appendChild(section(t('props.display'), display));

    body.appendChild(h('div.panel-foot', null, [
      D().btn({ label: t('card.duplicate'), icon: 'copy', onClick: function () { app.workspace.duplicateVisual(id); } }),
      D().btn({ label: t('card.delete'), icon: 'trash', kind: 'danger', onClick: function () { app.workspace.removeVisual(id); } })
    ]));
  }

  /* ---------- data ---------- */
  // A reading note the shell has no wording for (the parser learns new ones): the parser words it itself
  // in the interface language, so the user never sees a raw key such as "warn.mergedSpellings".
  function coreWarning(w) {
    if (!app.has('parse.warningText')) return '';
    try {
      var key = typeof w === 'string' ? w : w && w.key;
      var text = String(XD.parse.warningText(w, app.state.lang) || '');
      return text && text !== key && !/^warn\.\w+$/.test(text) ? text : '';
    } catch (_) { return ''; }
  }
  function warningText(w) {
    if (w == null) return '';
    if (typeof w === 'object') {
      var key = w.key || w.code;
      if (key && XD.i18n.has(key)) return t(key, w.vars || w);
      if (w.message || w.text) return String(w.message || w.text);
      return coreWarning({ key: key, params: w.vars || w.params || {} }) || String(key || '');
    }
    var s = String(w);
    if (XD.i18n.has(s)) return t(s);
    if (XD.i18n.has('warn.' + s)) return t('warn.' + s);
    var own = coreWarning(s) || coreWarning('warn.' + s);
    if (own) return own;
    var m = /^([A-Za-z][\w.]*):(.*)$/.exec(s); // "key:detail"
    if (m && XD.i18n.has(m[1])) return t(m[1], { detail: m[2].trim(), n: m[2].trim() });
    return s;
  }
  function dataPanel(body) {
    var s = st(), table = s.table;
    var locked = !s.wb;
    var fileKids = [];
    if (s.file && s.file.name) fileKids.push(h('p.data-file', null, [D().icon('sheet'), h('span', { text: s.file.name, dir: 'auto' })]));
    fileKids.push(h('p.data-size', { text: XD.i18n.count('rows', table.rows.length) + ' · ' + XD.i18n.count('cols', table.columns.length) }));
    var sheets = s.wb ? s.wb.sheets : [{ name: s.sheet || table.name || '' }];
    var sheetSel = D().select({ value: s.sheet, disabled: locked || sheets.length < 2, options: sheets.map(function (sh) {
      return { value: sh.name, label: sh.rowCount != null ? t('data.sheetOption', { name: sh.name, rows: XD.i18n.count('rows', sh.rowCount) }) : sh.name };
    }), onChange: function (val) { app.data.setSheet(val); } });
    sheetSel.setAttribute('data-fk', 'sheet');
    fileKids.push(D().field(t('data.sheet'), sheetSel, sheets.length < 2 && !locked ? t('data.oneSheet') : null));
    // A text box, not type=number: the browser would print a number input in its own locale's digits.
    var hr = h('input.input', { type: 'text', value: app.numText((table.headerRow || 0) + 1), disabled: locked, inputMode: 'numeric', dir: 'ltr', autocomplete: 'off', spellcheck: false, maxLength: 6, 'data-fk': 'hrow',
      on: { change: function () {
        var num = Math.round(app.numParse(hr.value));
        if (!isFinite(num) || num < 1) { hr.value = app.numText((table.headerRow || 0) + 1); return; }
        app.data.setHeaderRow(num - 1);
      } } });
    var auto = D().btn({ label: t('data.headerAuto'), kind: 'ghost', disabled: locked || s.headerRow == null, onClick: function () { app.data.setHeaderRow(null); } });
    fileKids.push(h('div.field', null, [
      h('label.field-label', { for: (hr.id = D().uid('f')), text: t('data.headerRow') }),
      h('div.pair.pair--btn', null, [hr, auto]),
      h('p.field-hint', { text: s.headerRow == null ? t('data.headerHintAuto') : t('data.headerHintManual') })
    ]));
    if (locked) fileKids.push(h('div.notice', null, [D().icon('info'), h('p', { text: t('data.lockedNote') })]));
    fileKids.push(D().btn({ label: t('top.refresh'), icon: 'refresh', onClick: function () { app.data.refresh(); } }));
    body.appendChild(section(t('data.source'), fileKids));

    var designKids = [];
    if (app.data.missingNames().length) designKids.push(D().btn({ label: t('data.match'), icon: 'refresh', onClick: function () { app.data.matchColumns(); } }));
    designKids.push(D().btn({ label: t('data.rebuild'), icon: 'layout', onClick: function () { app.data.rebuildDash(); } }));
    body.appendChild(section(t('data.design'), designKids, t('data.rebuildHint')));

    var details = Array.isArray(table.warningDetails) && table.warningDetails.length ? table.warningDetails.map(function (d) { return { key: d.key, vars: d.params || {} }; }) : (table.warnings || []);
    var warns = details.map(warningText).filter(Boolean).filter(function (w, i, a) { return a.indexOf(w) === i; });
    if (warns.length) {
      body.appendChild(section(t('data.notes'), [h('ul.notes', null, warns.map(function (w) { return h('li', { text: w }); }))], t('data.notesHint')));
    }

    var TYPES = ['number', 'date', 'category', 'text'];
    var ROLES = ['measure', 'dimension', 'time', 'id', 'text'];
    var list = h('div.cols');
    table.columns.forEach(function (c, i) {
      var over = s.overrides[c.name];
      var typeSel = D().select({ value: c.type, label: t('data.typeOf', { name: c.name }), options: TYPES.map(function (x) { return { value: x, label: t('type.' + x) }; }), onChange: function (val) { app.data.setOverride(c.name, { type: val }); } });
      typeSel.setAttribute('data-fk', 'ct' + i);
      var roleSel = D().select({ value: c.role, label: t('data.roleOf', { name: c.name }), options: ROLES.map(function (x) { return { value: x, label: t('role.' + x) }; }), onChange: function (val) { app.data.setOverride(c.name, { role: val }); } });
      roleSel.setAttribute('data-fk', 'cr' + i);
      var meta = t('data.colMeta', { n: c.distinct || 0 }) + (c.nulls ? t('common.listSep') + t('data.colBlank', { n: c.nulls }) : '');
      list.appendChild(h('div.col', { class: over ? 'is-over' : '' }, [
        h('div.col-head', null, [
          D().icon(app.fields.typeIcon(c), 14),
          h('span.col-name', { title: c.name }, h('bdi', { text: c.name })),
          over ? h('button.linkbtn', { type: 'button', text: t('data.reset'), 'data-fk': 'rs' + i, on: { click: function () { app.data.setOverride(c.name, null); } } }) : null
        ]),
        h('p.col-meta', { text: meta }),
        h('div.pair', null, [typeSel, roleSel])
      ]));
    });
    body.appendChild(section(t('data.columns'), [list], t('data.columnsHint')));

    var prev = h('table.preview');
    prev.appendChild(h('thead', null, h('tr', null, table.columns.map(function (c) { return h('th', { class: c.type === 'number' ? 'num' : '' }, h('bdi', { text: c.name })); }))));
    var tb = h('tbody');
    table.rows.slice(0, 8).forEach(function (r) {
      tb.appendChild(h('tr', null, table.columns.map(function (c, i) {
        var val = r[i];
        return h('td', { class: (c.type === 'number' ? 'num' : '') + (val == null || val === '' ? ' is-blank' : '') }, h('bdi', { text: val == null || val === '' ? '—' : app.fields.format(val, c) }));
      })));
    });
    prev.appendChild(tb);
    body.appendChild(section(t('data.preview'), [h('div.preview-wrap', { tabIndex: 0, role: 'region', 'aria-label': t('data.preview') }, prev)], t('data.previewHint', { n: Math.min(8, table.rows.length) })));
  }
})(globalThis.XD = globalThis.XD || {});
