// XD.app: application state, settings, history (undo/redo), shared field helpers and boot.
// This file is loaded last; every other module is only touched from inside functions.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var D = app.dom;

  var st = (app.state = {
    screen: 'landing',
    lang: 'ar', theme: 'light', digits: 'latn', langExplicit: false,
    dash: null, table: null, baseTable: null, model: null, unsub: null,
    wb: null, buffer: null, handle: null,
    file: null,            // { name, refreshedAt, sample }
    sessionId: null, sheet: null, headerRow: null, overrides: {},
    pageId: null, edit: false, selected: null, panel: null, focusId: null,
    embedded: false,
    viewer: false,         // a shared copy shown as a reader's view (no authoring chrome) until "Edit a copy"
    tableView: {},         // visual id -> true: a chart temporarily shown as a table (not saved)
    selections: {},        // visual id -> keys cross-filtered from that visual
    slicerState: {},       // slicer id -> filter object
    lost: {},              // visual id -> field names that vanished in the last data update
    past: [], future: [], lastCoalesce: null, lastChangeAt: 0,
    blobDirty: false
  });

  app.TABLE_PAGE = 1000; // rows a table card loads at once (the table virtualises; sorting asks the engine for the full data)
  app.t = function (key, vars) { return XD.i18n.t(key, vars); };
  app.has = function (path) {
    var o = XD, parts = path.split('.');
    for (var i = 0; i < parts.length; i++) { if (o == null) return false; o = o[parts[i]]; }
    return o != null;
  };

  /* ---------- chrome: language, direction, theme ---------- */
  var tokenCache = null, fontEpoch = 0;
  app.applyChrome = function () {
    var root = document.documentElement;
    XD.i18n.setLang(st.lang);
    XD.i18n.setDigits(st.digits);
    // One switch for every formatter: anything that forgets to pass the numeral system still follows it.
    if (XD.format) XD.format.digits = st.digits;
    root.lang = st.lang;
    root.dir = XD.i18n.dir;
    root.setAttribute('data-theme', st.theme);
    tokenCache = null;
    // the strip around a phone's clock takes the colour of the top bar
    var bar = document.querySelector('meta[name="theme-color"]');
    if (!bar) { bar = D.h('meta', { name: 'theme-color' }); document.head.appendChild(bar); }
    bar.content = getComputedStyle(root).getPropertyValue('--chrome').trim() || '#0a2f39';
    var title = st.dash && st.screen === 'workspace' ? (st.dash.title || app.t('app.untitled')) + ' · ' + app.t('app.windowTitle') : app.t('app.windowTitle');
    document.title = title;
  };
  // Resolved colours for visuals: ctx.tokens.
  app.tokens = function () {
    if (tokenCache) return tokenCache;
    var cs = getComputedStyle(document.documentElement);
    var v = function (name) { return cs.getPropertyValue(name).trim(); };
    tokenCache = {
      bg: v('--surface'), surface: v('--surface'), surface2: v('--raised'),
      text: v('--text'), muted: v('--muted'), grid: v('--grid'), border: v('--border'),
      accent: v('--accent'), positive: v('--positive'), negative: v('--negative'),
      frame: v('--frame'), rule: v('--rule'),
      // The chart library caches text widths per font string. A face that arrives after a chart was measured gets a
      // new (equivalent) font string, so nothing is laid out with widths taken from the fallback font.
      fontFamily: (v('--font') || '"IBM Plex Sans Arabic", system-ui, sans-serif') + (fontEpoch ? ', "xd-font-' + fontEpoch + '"' : '')
    };
    return tokenCache;
  };
  var FALLBACK_PALETTE = {
    light: ['#1b6c80', '#2f70bb', '#a86f0c', '#7a5a9a', '#3d7d4f', '#b3475f', '#5d6b78', '#0f8f8f'],
    dark: ['#4fb3c8', '#6ea4e6', '#d9a23c', '#b294cf', '#67b57c', '#e07f95', '#9aa7b3', '#45c4c4']
  };
  app.palettes = function () {
    var p = app.has('viz.palettes') ? XD.viz.palettes : null;
    return p && Object.keys(p).length ? p : { default: FALLBACK_PALETTE };
  };
  app.palette = function (name) {
    var all = app.palettes();
    var p = all[name || (st.dash && st.dash.palette) || 'default'] || all.default || all[Object.keys(all)[0]];
    var list = p && (p[st.theme] || p.light || p);
    return Array.isArray(list) && list.length ? list : FALLBACK_PALETTE[st.theme];
  };

  // Titles the app wrote itself (auto-built cards, the default page name, the default dashboard title)
  // follow the interface language; anything the user typed is left alone.
  function retitle(oldLang, newLang) {
    var dash = st.dash;
    if (!dash || !st.table || oldLang === newLang || !app.has('autodash.build')) return;
    var a, b;
    try { a = XD.autodash.build(st.table, { lang: oldLang }); b = XD.autodash.build(st.table, { lang: newLang }); } catch (_) { return; }
    var sig = function (v) { return [v.type, v.dimension || '', v.series || '', (v.measures || []).map(function (m) { return m.field + ':' + m.agg; }).join(',')].join('\u0001'); };
    var map = Object.create(null);
    var av = (a.pages && a.pages[0] && a.pages[0].visuals) || [], bv = (b.pages && b.pages[0] && b.pages[0].visuals) || [];
    av.forEach(function (v, i) { if (bv[i] && v.title) map[sig(v) + '\u0002' + v.title] = bv[i].title || ''; });
    var oldPage = a.pages && a.pages[0] ? a.pages[0].name : null, newPage = b.pages && b.pages[0] ? b.pages[0].name : null;
    var oldStrings = XD.i18n.strings[oldLang] || {}, newStrings = XD.i18n.strings[newLang] || {};
    (dash.pages || []).forEach(function (p, i) {
      if (oldPage && newPage && p.name === oldPage) p.name = newPage;
      else if (oldStrings['page.defaultName'] && newStrings['page.defaultName']) {
        var m = /^(\D*)([0-9\u0660-\u0669]+)(\D*)$/.exec(String(p.name));
        var pattern = String(oldStrings['page.defaultName']).split('{n}');
        if (m && pattern.length === 2 && m[1] === pattern[0] && m[3] === pattern[1]) p.name = String(newStrings['page.defaultName']).replace('{n}', m[2]);
      }
      (p.visuals || []).forEach(function (v) {
        if (!v.title) return;
        var k = sig(v) + '\u0002' + v.title;
        if (k in map) { v.title = map[k]; return; }
        try { if (v.title === XD.autodash.titleFor(Object.assign({}, v, { title: '' }), oldLang)) v.title = ''; } catch (_) { /* keep the title */ }
      });
    });
    if (dash.titleAuto && dash.title === a.title && b.title) dash.title = b.title;
  }
  app.setLang = function (lang, explicit) {
    if (lang !== 'ar' && lang !== 'en') return;
    retitle(st.lang, lang);
    st.lang = lang;
    if (explicit) st.langExplicit = true;
    if (st.dash) st.dash.lang = lang;
    XD.store.setSettings({ lang: lang, langExplicit: st.langExplicit });
    app.render();
    app.persist();
  };
  app.setTheme = function (theme) {
    st.theme = theme === 'dark' ? 'dark' : 'light';
    if (st.dash) st.dash.theme = st.theme;
    XD.store.setSettings({ theme: st.theme });
    app.applyChrome();
    if (st.screen === 'workspace') { app.workspace.renderTop(); app.workspace.updateData(true); }
    else app.render();
    app.persist();
  };
  app.setDigits = function (digits) {
    st.digits = digits === 'arab' ? 'arab' : 'latn';
    XD.store.setSettings({ digits: st.digits });
    app.render();
  };
  app.setPalette = function (name) {
    app.change(function (dash) { dash.palette = name; });
    app.workspace.updateData(true);
  };

  /* ---------- lookups ---------- */
  app.page = function () {
    var pages = (st.dash && st.dash.pages) || [];
    for (var i = 0; i < pages.length; i++) if (pages[i].id === st.pageId) return pages[i];
    return pages[0] || null;
  };
  app.findVisual = function (id) {
    var pages = (st.dash && st.dash.pages) || [];
    for (var i = 0; i < pages.length; i++) {
      var vs = pages[i].visuals || [];
      for (var j = 0; j < vs.length; j++) if (vs[j].id === id) return vs[j];
    }
    return null;
  };
  app.meta = function () {
    return { fileName: st.file ? st.file.name : '', sheet: st.sheet || (st.table && st.table.name) || '', signature: XD.store.headerSignature(st.table) };
  };

  /* ---------- field helpers ---------- */
  var F = (app.fields = {});
  F.columns = function () { return (st.table && st.table.columns) || []; };
  F.column = function (name) {
    var cols = F.columns();
    for (var i = 0; i < cols.length; i++) if (cols[i].name === name) return cols[i];
    return null;
  };
  F.usedBy = function (v) {
    var out = [];
    if (v.dimension) out.push(v.dimension);
    if (v.series) out.push(v.series);
    (v.measures || []).forEach(function (m) { if (m && m.field && m.field !== '*') out.push(m.field); });
    (v.filters || []).forEach(function (f) { if (f && f.field != null) out.push(f.field); });
    return out;
  };
  // Field names a visual refers to that are not in the current table.
  F.missing = function (v) {
    var seen = {};
    return F.usedBy(v).filter(function (n) { if (seen[n] || F.column(n)) return false; seen[n] = true; return true; });
  };
  // Can this aggregation be computed on this column? Sums and averages need numbers; the earliest /
  // latest also work on dates; counting works on anything.
  F.aggFits = function (agg, col) {
    if (!col) return true;
    agg = agg || 'sum';
    if (agg === 'count' || agg === 'distinct') return true;
    if (agg === 'min' || agg === 'max') return col.type === 'number' || col.type === 'date';
    return col.type === 'number';
  };
  // Measures of a visual whose column is there but no longer numeric. -> column names
  F.typeIssues = function (v) {
    var out = [];
    (v.measures || []).forEach(function (m) {
      if (!m || !m.field || m.field === '*') return;
      var col = F.column(m.field);
      if (col && !F.aggFits(m.agg, col) && out.indexOf(col.name) === -1) out.push(col.name);
    });
    return out;
  };
  F.measureLabel = function (m) {
    if (!m) return '';
    if (m.label) return m.label;
    // The engine words measures in the construct state ("متوسط الكمية"), which a generic "{agg} {field}" cannot.
    if (app.has('engine.measureLabel')) { try { var own = XD.engine.measureLabel(m, st.lang); if (own) return String(own); } catch (_) { /* own wording below */ } }
    if (m.field === '*' || !m.field) return app.t('agg.rowCount');
    if (!m.agg || m.agg === 'sum') return m.field;
    return app.t('agg.of', { agg: app.t('agg.' + m.agg), field: m.field });
  };
  F.autoTitle = function (v) {
    if (app.has('autodash.titleFor')) {
      try { var auto = XD.autodash.titleFor(Object.assign({}, v, { title: '' }), st.lang); if (auto) return String(auto); } catch (_) { /* own wording below */ }
    }
    var ms = (v.measures || []).map(F.measureLabel).filter(Boolean);
    var m = ms.length > 2 ? ms.slice(0, 2).join(app.t('common.listSep')) + '…' : ms.join(app.t('common.and'));
    if (v.type === 'table' && !m) return v.dimension || app.t('viz.table');
    if (!m) m = v.dimension || app.t('viz.' + v.type);
    if (v.dimension && v.type !== 'kpi' && v.type !== 'gauge' && m !== v.dimension) {
      return v.series ? app.t('card.titleBy2', { m: m, d: v.dimension, s: v.series }) : app.t('card.titleBy', { m: m, d: v.dimension });
    }
    return m;
  };
  // "حسب التاريخ وRegion": the Arabic "and" is written attached to an Arabic word, but needs a space before a Latin one.
  function polish(v, title) {
    if (title.indexOf(' و') === -1) return title;
    F.usedBy(v).forEach(function (n) {
      if (/^[A-Za-z0-9(\[]/.test(n)) title = title.split(' و' + n).join(' و ' + n);
    });
    return title;
  }
  F.title = function (v) { return polish(v, (v.title && String(v.title).trim()) || F.autoTitle(v)); };
  // The title as DOM nodes, each field name in its own bidi isolate: a Latin column name inside an Arabic
  // sentence (or the reverse) can no longer reorder the words around it.
  F.titleNodes = function (v, title) {
    title = String(title == null ? F.title(v) : title);
    var names = F.usedBy(v).filter(function (n, i, a) { return n && a.indexOf(n) === i; }).sort(function (x, y) { return y.length - x.length; });
    var parts = [title];
    names.forEach(function (name) {
      var next = [];
      parts.forEach(function (part) {
        if (typeof part !== 'string') { next.push(part); return; }
        var bits = part.split(name);
        bits.forEach(function (bit, i) {
          if (bit) next.push(bit);
          if (i < bits.length - 1) next.push(D.h('bdi', { text: name }));
        });
      });
      parts = next;
    });
    return parts.map(function (p) { return typeof p === 'string' ? document.createTextNode(p) : p; });
  };
  // Formats a raw cell value for display in the shell (slicers, preview, chips).
  F.format = function (value, col) {
    if (value == null || value === '') return app.t('common.blank');
    var fmt = XD.format || {};
    try {
      if (col && col.type === 'date' && typeof value === 'number') {
        if (fmt.date) return String(fmt.date(value, 'day', st.lang, st.digits));
        return XD.i18n.date(value);
      }
      if (typeof value === 'number') {
        if (col && col.type === 'number' && fmt.number) return String(fmt.number(value, col.format, st.lang, st.digits));
        return XD.i18n.num(value);
      }
    } catch (_) { /* fall through to plain text */ }
    return String(value);
  };
  F.typeIcon = function (col) {
    return col.type === 'number' ? 'hash' : col.type === 'date' ? 'calendar' : col.type === 'text' ? 'text' : 'tag';
  };

  /* ---------- history ---------- */
  app.resetHistory = function () { st.past = []; st.future = []; st.lastCoalesce = null; };
  // change(mutator, { coalesce: key, panel: true, quiet: true })
  app.change = function (fn, opts) {
    if (!st.dash) return;
    opts = opts || {};
    var before, after;
    try {
      before = JSON.stringify(st.dash);
      fn(st.dash);
      after = JSON.stringify(st.dash);
    } catch (err) {
      console.error('[Lawha] change failed', err);
      if (before) { try { st.dash = JSON.parse(before); } catch (_) { /* keep what we have */ } }
      app.oops();
      return;
    }
    if (after === before) return;
    var now = Date.now();
    var merge = opts.coalesce && st.lastCoalesce === opts.coalesce && now - st.lastChangeAt < 1500;
    if (!merge) { st.past.push(before); if (st.past.length > 80) st.past.shift(); }
    st.future = [];
    st.lastCoalesce = opts.coalesce || null;
    st.lastChangeAt = now;
    app.afterChange(opts);
  };
  app.afterChange = function (opts) {
    app.tidy();
    if (st.screen === 'workspace') app.workspace.sync(opts || {});
    app.persist();
  };
  function restore(json) {
    st.dash = JSON.parse(json);
    st.dash.lang = st.lang;
    st.dash.theme = st.theme;
    st.lastCoalesce = null;
    app.afterChange({ panel: true, full: true });
  }
  app.undo = function () {
    if (!st.past.length) return;
    st.future.push(JSON.stringify(st.dash));
    restore(st.past.pop());
  };
  app.redo = function () {
    if (!st.future.length) return;
    st.past.push(JSON.stringify(st.dash));
    restore(st.future.pop());
  };
  // Keeps ids, selection and filters consistent with the spec after any change.
  app.tidy = function () {
    var dash = st.dash;
    if (!dash) return;
    if (!Array.isArray(dash.pages) || !dash.pages.length) dash.pages = [{ id: D.uid('p'), name: app.t('page.defaultName', { n: 1 }), visuals: [] }];
    if (!Array.isArray(dash.slicers)) dash.slicers = [];
    var seen = {};
    dash.pages.forEach(function (p, i) {
      if (!p.id || seen[p.id]) p.id = D.uid('p');
      seen[p.id] = true;
      if (!p.name) p.name = app.t('page.defaultName', { n: i + 1 });
      if (!Array.isArray(p.visuals)) p.visuals = [];
      p.visuals.forEach(function (v) {
        if (!v.id || seen[v.id]) v.id = D.uid('v');
        seen[v.id] = true;
        v.layout = app.grid.sane(v.layout);
        if (!Array.isArray(v.measures)) v.measures = [];
      });
    });
    dash.slicers.forEach(function (s) { if (!s.id || seen[s.id]) s.id = D.uid('s'); seen[s.id] = true; });
    if (!dash.pages.some(function (p) { return p.id === st.pageId; })) st.pageId = dash.pages[0].id;
    var page = app.page();
    var onPage = {};
    page.visuals.forEach(function (v) { onPage[v.id] = v; });
    if (st.selected && !onPage[st.selected]) st.selected = null;
    if (st.focusId && !onPage[st.focusId]) st.focusId = null;
    // Drop filters whose owner is gone (or whose visual changed its dimension).
    if (st.model) {
      var filters = {};
      try { filters = st.model.getFilters() || {}; } catch (_) { filters = {}; }
      Object.keys(filters).forEach(function (key) {
        var id = key.slice(2), stale = false;
        if (key.indexOf('v:') === 0) stale = !onPage[id] || onPage[id].dimension !== filters[key].field;
        else if (key.indexOf('s:') === 0) stale = !dash.slicers.some(function (s) { return s.id === id && s.field === filters[key].field; });
        if (stale) {
          delete st.selections[id]; delete st.slicerState[id];
          try { st.model.clearFilter(key); } catch (_) { /* engine keeps going */ }
        }
      });
    }
  };

  /* ---------- cross-filtering ---------- */
  app.crossFilter = function (id, keys) {
    var v = app.findVisual(id);
    if (!v || !st.model) return;
    var key = 'v:' + id;
    try {
      if (!keys || !keys.length || !v.dimension) { delete st.selections[id]; st.model.clearFilter(key); }
      else { st.selections[id] = keys.slice(); st.model.setFilter(key, { field: v.dimension, kind: 'in', values: keys.slice() }); }
    } catch (err) { console.warn('[Lawha] cross-filter failed', err); }
  };
  app.clearFilters = function () {
    st.selections = {};
    st.slicerState = {};
    try { st.model.clearAll(); } catch (err) { console.warn('[Lawha] clearAll failed', err); }
  };
  /* ---------- stable order and colour of a field's members ---------- */
  // Members of a field in one fixed order taken from the unfiltered data (calendar order when the column
  // has one, otherwise most frequent first). Slicers list their options in it and charts take colours from
  // it, so neither moves when a filter changes. -> { values: [], index: Map(key -> position) } | null
  var orderCache = { model: null, map: null };
  function memberKey(v) { return v == null ? 'null' : typeof v + ':' + v; }
  app.memberKey = memberKey;
  // Number boxes are plain text fields (a native number input follows the browser's locale, not the app's
  // numeral setting): these two turn a value into the text shown and back.
  app.numText = function (v) {
    if (v == null || v === '') return '';
    var s = String(v);
    return st.digits === 'arab' && XD.format && XD.format.localizeDigits ? XD.format.localizeDigits(s, 'arab') : s;
  };
  app.numParse = function (text) {
    var s = String(text == null ? '' : text);
    if (app.has('parse.normalizeDigits')) { try { s = XD.parse.normalizeDigits(s); } catch (_) { /* keep raw */ } }
    s = s.replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : NaN;
  };
  app.fieldOrder = function (field) {
    if (!st.model) return null;
    if (orderCache.model !== st.model) orderCache = { model: st.model, map: Object.create(null) };
    var key = 'f:' + field;
    if (key in orderCache.map) return orderCache.map[key];
    var out = null, col = F.column(field);
    if (col) {
      try {
        var all = Object.keys(st.model.getFilters() || {});
        var list = st.model.distinctValues(field, { ignoreKeys: all, includeZero: true, lang: st.lang, digits: st.digits }) || [];
        if (Array.isArray(col.order) && col.order.length) {
          var pos = Object.create(null);
          col.order.forEach(function (name, i) { pos['k' + name] = i; });
          var rank = function (it) { var p = pos['k' + it.value]; return p === undefined ? 1e9 : p; };
          list = list.map(function (it, i) { return { it: it, i: i }; }).sort(function (x, y) { return rank(x.it) - rank(y.it) || x.i - y.i; }).map(function (x) { return x.it; });
        }
        var index = new Map();
        list.forEach(function (it, i) { index.set(memberKey(it.value), i); });
        out = { values: list.map(function (it) { return it.value; }), index: index };
      } catch (err) { console.warn('[Lawha] member order unavailable for', field, err); out = null; }
    }
    orderCache.map[key] = out;
    return out;
  };
  // Colour slot of one member of a field (ctx.colorSlot for the visuals), or -1 when it has none.
  app.colorSlot = function (field, key) {
    if (key && typeof key === 'object') return -1; // date buckets and the folded "Other"
    var col = F.column(field);
    if (!col || col.type === 'date') return -1;
    var o = app.fieldOrder(field);
    if (!o || o.values.length > 400) return -1;
    var i = o.index.get(memberKey(key));
    if (i === undefined && key != null) i = o.index.get('string:' + key);
    return i === undefined ? -1 : i;
  };

  // A highlighted number card is painted in the deep brand colour, with its own inks.
  var HERO = { spark: '#7fe3ec' };
  app.heroTokens = function () {
    var tk = app.tokens();
    var bg = getComputedStyle(document.documentElement).getPropertyValue('--hero').trim() || '#0b5c6a';
    return Object.assign({}, tk, { bg: bg, surface: bg, surface2: bg, text: '#ffffff', muted: '#c5e4e8', grid: '#2b7683', border: bg, accent: HERO.spark, positive: '#9af0c0', negative: '#ffc2b8' });
  };
  // The same drawing context for a chart shown outside the grid (an answer, a slide): nothing in it filters the page.
  app.ctxPlain = function (v, more) {
    return Object.assign(app.ctxFor(Object.assign({ id: '\u0001plain' }, v)), { onSelect: null, selected: null, kpi: null, autoplay: true }, more || {});
  };

  app.ctxFor = function (v) {
    var card = app.workspace.cards[v.id];
    return {
      lang: st.lang, dir: XD.i18n.dir, theme: st.theme, digits: st.digits,
      palette: app.palette(), tokens: v.highlight && v.type === 'kpi' ? app.heroTokens() : app.tokens(),
      selected: st.selections[v.id] || null,
      // While editing, a click on a chart selects the card; it must not also filter the whole dashboard.
      onSelect: st.edit ? null : function (keys) { app.crossFilter(v.id, keys); },
      colorSlot: app.colorSlot,
      hero: v.highlight && v.type === 'kpi' ? { spark: HERO.spark } : null,
      title: F.title(v),
      print: !!app.workspace.printing,
      kpi: card && card.kpiCap ? { fontSize: card.kpiCap } : null,
      format: XD.format, t: app.t,
      table: st.table, columns: st.table ? st.table.columns : [],
      // Full-data sort / paging for table visuals (the first query only carries one page).
      queryTable: function (o) {
        o = o || {};
        return st.model.query(v, { ignoreKeys: ['v:' + v.id], lang: st.lang, digits: st.digits, sort: o.sort || null, offset: o.offset || 0, limit: o.limit || app.TABLE_PAGE });
      }
    };
  };

  /* ---------- persistence ---------- */
  var saveWarned = false;
  function saveFailed() {
    if (saveWarned) return;
    saveWarned = true;
    D.toast({ kind: 'warning', text: app.t('toast.saveFailed'), duration: 14000 });
  }
  // The last save in flight (resolves when IndexedDB has committed it).
  var lastSave = Promise.resolve(true);
  // -> Promise that settles once the session is in IndexedDB (or undefined when there was nothing to save).
  app.persist = D.debounce(function () {
    if (!st.dash || !st.table || st.embedded || st.screen !== 'workspace') return undefined;
    var meta = app.meta();
    if (!XD.store.saveSpec(meta, st.dash)) saveFailed();
    if (!st.sessionId) return undefined;
    var session = {
      id: st.sessionId, fileName: meta.fileName, sheet: meta.sheet, signature: meta.signature,
      title: st.dash.title || '', lang: st.lang, rowCount: st.table.rows.length, colCount: st.table.columns.length,
      refreshedAt: st.file ? st.file.refreshedAt : Date.now(), headerRow: st.headerRow, overrides: st.overrides,
      sample: st.file ? st.file.sample || null : null, hasHandle: !!st.handle
    };
    var blob = st.blobDirty && st.buffer ? { buffer: st.buffer, handle: st.handle } : null;
    st.blobDirty = false;
    var sid = st.sessionId;
    XD.store.setSettings({ lastSession: st.sessionId });
    lastSave = XD.store.saveSession(session, blob).then(function (ok) {
      if (ok) return true;
      if (blob && st.sessionId === sid) st.blobDirty = true; // the file bytes are still owed: try again with the next save
      saveFailed();
      return false;
    }, function () { saveFailed(); return false; });
    return lastSave;
  }, 700);
  // Saves now whatever is waiting and resolves once it is stored. The desktop app awaits this before it closes the
  // window or restarts for an update (desktop/main.js), so an edit made just before closing is never lost.
  app.flushNow = function () {
    var pending = app.persist.flush();
    return Promise.resolve(pending || lastSave).then(function () { return true; }, function () { return false; });
  };

  /* ---------- screens ---------- */
  app.render = function () {
    app.applyChrome();
    D.closePopover();
    var root = document.getElementById('app');
    if (st.screen === 'workspace' && st.dash && st.table) app.workspace.render(root);
    else { st.screen = 'landing'; app.landing.render(root); }
  };
  app.goHome = function () {
    app.persist.flush();
    if (st.unsub) { try { st.unsub(); } catch (_) { /* already gone */ } st.unsub = null; }
    app.workspace.teardown();
    st.screen = 'landing';
    st.dash = null; st.table = null; st.baseTable = null; st.model = null; st.wb = null; st.buffer = null; st.handle = null;
    st.file = null; st.sessionId = null; st.edit = false; st.selected = null; st.panel = null; st.focusId = null;
    st.selections = {}; st.slicerState = {}; st.lost = {}; st.embedded = false; st.viewer = false; st.tableView = {};
    app.resetHistory();
    XD.store.setSettings({ lastSession: null });
    app.render();
  };

  // An unexpected failure is said once in a while instead of leaving a page that silently stopped reacting.
  var lastOops = 0;
  app.oops = function () {
    var now = Date.now();
    if (now - lastOops < 15000) return;
    lastOops = now;
    try { D.toast({ kind: 'error', text: app.t('toast.error') }); } catch (_) { /* the page is in worse shape than a toast can tell */ }
  };

  /* ---------- global events ---------- */
  function typing(e) {
    var t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  }
  function onKey(e) {
    if (st.screen !== 'workspace') return;
    var mod = e.ctrlKey || e.metaKey;
    if ((e.key === '/' && !mod && !e.altKey && !typing(e)) || (mod && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K'))) {
      if (document.querySelector('.present, #xd-layer .backdrop')) return;
      e.preventDefault();
      app.ask.open();
      return;
    }
    if (mod && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
      if (typing(e)) return;
      e.preventDefault();
      if (e.key === 'y' || e.key === 'Y' || e.shiftKey) app.redo(); else app.undo();
      return;
    }
    if (e.key === 'Escape' && st.focusId) { e.preventDefault(); app.workspace.setFocus(null); return; }
    // Escape drops the cross-filters made by clicking charts (slicer choices stay).
    if (e.key === 'Escape' && !e.defaultPrevented && !typing(e) && !document.querySelector('#xd-layer .pop, #xd-layer .backdrop') && Object.keys(st.selections).length) {
      e.preventDefault();
      Object.keys(st.selections).forEach(function (id) { app.crossFilter(id, null); });
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && st.edit && st.selected && !typing(e) && e.target.classList && e.target.classList.contains('card')) {
      e.preventDefault();
      app.workspace.removeVisual(st.selected);
    }
  }
  var dragDepth = 0;
  function hasFiles(e) {
    var types = e.dataTransfer && e.dataTransfer.types;
    return !!types && Array.prototype.indexOf.call(types, 'Files') !== -1;
  }
  function dropVeil(show) {
    var veil = document.getElementById('xd-dropveil');
    if (!show) { if (veil) veil.remove(); return; }
    if (veil) return;
    veil = D.h('div', { id: 'xd-dropveil' }, D.h('div.dropveil-box', null, [
      D.icon('upload', 24),
      D.h('p', { text: st.screen === 'workspace' ? app.t('update.dropHint') : app.t('landing.dropHint') })
    ]));
    document.body.appendChild(veil);
  }
  function bindGlobal() {
    document.addEventListener('keydown', onKey);
    window.addEventListener('dragenter', function (e) { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; dropVeil(true); });
    window.addEventListener('dragover', function (e) { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    window.addEventListener('dragleave', function (e) { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) dropVeil(false); });
    window.addEventListener('drop', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      dropVeil(false);
      app.data.fromDrop(e.dataTransfer).then(function (src) {
        if (!src) return;
        if (st.screen === 'workspace') app.data.askUpdateOrNew(src);
        else app.data.open(src, 'new');
      });
    });
    window.addEventListener('beforeprint', function () { app.workspace.printMode(true); });
    window.addEventListener('afterprint', function () { app.workspace.printMode(false); });
    window.addEventListener('pagehide', function () { app.persist.flush(); });
    window.addEventListener('error', function (e) { console.error('[Lawha]', e.message); if (e && e.error) app.oops(); });
    window.addEventListener('unhandledrejection', function (e) { console.error('[Lawha] unhandled', e && e.reason); });
  }

  // Charts measure and draw text on canvas, which only uses the embedded font once it is loaded. Load every weight up
  // front (Latin and Arabic), and redraw if a face arrives after the first paint, so labels are never sized with a fallback.
  // -> Promise that settles when the faces are usable (or after a short wait, so a blocked font never blocks the app).
  function preloadFonts() {
    try {
      if (!document.fonts || !document.fonts.load) return Promise.resolve();
      var family = '"IBM Plex Sans Arabic"', sample = 'Aa0 لوحة ١٢٣';
      var redraw = D.debounce(function () {
        fontEpoch++;
        tokenCache = null;
        if (st.screen === 'workspace' && app.workspace.el.grid) app.workspace.updateData(true);
      }, 60);
      var all = Promise.all([400, 500, 600, 700].map(function (w) { return document.fonts.load(w + ' 14px ' + family, sample); })).then(function () { /* loaded */ }, function () { /* fallback font stays */ });
      if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', redraw);
      return Promise.race([all, new Promise(function (resolve) { setTimeout(resolve, 1500); })]);
    } catch (_) { return Promise.resolve(); /* no font loading API: nothing to wait for */ }
  }

  app.boot = function () {
    var settings = XD.store.getSettings();
    var nav = '';
    try { nav = String(navigator.language || ''); } catch (_) { nav = ''; }
    st.lang = settings.lang === 'ar' || settings.lang === 'en' ? settings.lang : (/^en/i.test(nav) ? 'en' : 'ar');
    st.langExplicit = !!settings.langExplicit;
    st.digits = settings.digits === 'arab' ? 'arab' : 'latn';
    var prefersDark = false;
    try { prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (_) { prefersDark = false; }
    st.theme = settings.theme === 'dark' || settings.theme === 'light' ? settings.theme : (prefersDark ? 'dark' : 'light');
    app.brand.init();
    bindGlobal();
    app.mobile.init();
    var fonts = preloadFonts();

    var embedded = null;
    try { embedded = XD.exporter.readEmbedded(); } catch (err) { console.warn('[Lawha] embedded data unreadable', err); }
    if (embedded) {
      // A shared copy draws its charts straight away: wait for the embedded font so the first paint is the right one.
      app.applyChrome();
      fonts.then(function () { if (!app.data.loadEmbedded(embedded)) app.render(); });
      return;
    }
    app.render();
    if (app.mobile.expectingFile()) return; // a file was shared to the app: it opens instead of the last session
    if (settings.lastSession) fonts.then(function () { app.data.restoreSession(settings.lastSession, true); });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', app.boot);
  else app.boot();
})(globalThis.XD = globalThis.XD || {});
