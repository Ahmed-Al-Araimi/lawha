// XD.app.data: getting data in. File picking and dropping, the reading pipeline with progress,
// new dashboards, the update/refresh flow, sheet / header-row / column-type overrides, sessions, embedded data.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var Dt = (app.data = {});
  var EXT = /\.(xlsx|xlsm|xlsb|xls|csv|tsv|txt|ods)$/i;
  var ACCEPT = '.xlsx,.xlsm,.xlsb,.xls,.csv,.tsv,.txt,.ods';

  function D() { return app.dom; }
  function st() { return app.state; }
  function t(k, v) { return app.t(k, v); }

  /* ---------- acquiring a file ---------- */
  Dt.accepts = function (name) { return EXT.test(String(name || '')); };

  // -> Promise<{ file, handle } | null>. Prefers the File System Access API so Refresh can re-read the same file.
  Dt.pickFile = function () {
    var viaInput = function () {
      return D().chooseFile(ACCEPT).then(function (file) { return file ? { file: file, handle: null } : null; });
    };
    if (typeof window.showOpenFilePicker !== 'function') return viaInput();
    return window.showOpenFilePicker({
      multiple: false,
      types: [{
        description: t('landing.fileTypes'),
        accept: {
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx', '.xlsm'],
          'application/vnd.ms-excel': ['.xls', '.xlsb'],
          'text/csv': ['.csv', '.tsv', '.txt']
        }
      }]
    }).then(function (handles) {
      var handle = handles && handles[0];
      if (!handle) return null;
      return handle.getFile().then(function (file) { return { file: file, handle: handle }; });
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return null;
      return viaInput(); // picker blocked in this context (some file:// setups): fall back to a plain input
    });
  };

  // Must be called synchronously inside the drop event (handles are only obtainable then).
  Dt.fromDrop = function (dt) {
    var file = dt && dt.files && dt.files[0];
    if (!file) return Promise.resolve(null);
    var handleP = Promise.resolve(null);
    try {
      var item = dt.items && dt.items[0];
      if (item && typeof item.getAsFileSystemHandle === 'function') {
        handleP = item.getAsFileSystemHandle().then(function (h) { return h && h.kind === 'file' ? h : null; }).catch(function () { return null; });
      }
    } catch (_) { handleP = Promise.resolve(null); }
    return handleP.then(function (handle) { return { file: file, handle: handle }; });
  };

  function readBytes(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error || new Error('read failed')); };
      fr.readAsArrayBuffer(file);
    });
  }

  /* ---------- sheets and tables ---------- */
  Dt.chooseSheet = function (wb, preferred) {
    var sheets = (wb && wb.sheets) || [];
    if (!sheets.length) return null;
    if (preferred) for (var i = 0; i < sheets.length; i++) if (sheets[i].name === preferred) return preferred;
    var size = function (s) { return Math.max(0, s.rowCount || 0) * Math.max(0, s.colCount || 0); };
    var best = sheets[0];
    sheets.forEach(function (s) { if (size(s) > size(best) * 2 || (size(best) === 0 && size(s) > 0)) best = s; });
    return best.name;
  };

  // overrides ({ column: { type, role } }) are handed to the parser, which re-reads the raw cells with the forced type.
  function parseTable(wb, sheet, headerRow, overrides) {
    var opts = {};
    if (headerRow != null) opts.headerRow = headerRow;
    var types = {}, roles = {}, any = false;
    Object.keys(overrides || {}).forEach(function (name) {
      var o = overrides[name] || {};
      if (o.type) { types[name] = o.type; any = true; }
      if (o.role) { roles[name] = o.role; any = true; }
    });
    if (any) { opts.types = types; opts.roles = roles; }
    var table = XD.parse.sheetToTable(wb, sheet, opts);
    if (!table || !Array.isArray(table.columns) || !Array.isArray(table.rows)) throw new Error('sheetToTable returned no table');
    if (!Array.isArray(table.warnings)) table.warnings = [];
    return table;
  }

  var DAY = 86400000;
  function toNumber(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (v == null) return null;
    var s = String(v);
    if (app.has('parse.normalizeDigits')) { try { s = XD.parse.normalizeDigits(s); } catch (_) { /* keep raw */ } }
    var pct = s.indexOf('%') !== -1;
    var neg = /^\s*\(.*\)\s*$/.test(s);
    s = s.replace(/[^0-9.\-]/g, '');
    if (!s || s === '-' || s === '.') return null;
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    if (neg) n = -Math.abs(n);
    return pct ? n / 100 : n;
  }
  function toDate(v, from) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') {
      if (from === 'date') return v;
      if (v > 59 && v < 110000) return Math.round((v - 25569) * DAY); // Excel serial day
      if (Math.abs(v) > 1e11) return v;
      if (v >= 1800 && v <= 2200 && v % 1 === 0) return Date.UTC(v, 0, 1); // a bare year
      return null;
    }
    var s = String(v);
    if (app.has('parse.normalizeDigits')) { try { s = XD.parse.normalizeDigits(s); } catch (_) { /* keep raw */ } }
    var m = /^\s*(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\s*$/.exec(s);
    if (m) {
      var y = +m[3]; if (y < 100) y += y < 50 ? 2000 : 1900;
      return Date.UTC(y, +m[2] - 1, +m[1]);
    }
    var ms = Date.parse(s);
    if (isNaN(ms)) return null;
    var d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function toText(v, from) {
    if (v == null) return null;
    if (from === 'date' && typeof v === 'number') return new Date(v).toISOString().slice(0, 10);
    return String(v);
  }
  function defaultRole(type) {
    return type === 'number' ? 'measure' : type === 'date' ? 'time' : type === 'text' ? 'text' : 'dimension';
  }
  // Applies the user's column type / role overrides to a parsed table. Returns a new table; the base is untouched.
  Dt.applyOverrides = function (base, overrides) {
    overrides = overrides || {};
    var touched = base.columns.some(function (c) { return overrides[c.name]; });
    if (!touched) return base;
    var conv = [];
    var cols = base.columns.map(function (c, i) {
      var o = overrides[c.name];
      var col = Object.assign({}, c);
      if (!o) return col;
      if (o.type && o.type !== c.type) {
        conv.push({ i: i, from: c.type, to: o.type });
        col.type = o.type;
        col.role = defaultRole(o.type);
      }
      if (o.role) col.role = o.role;
      return col;
    });
    var out = Object.assign({}, base, { columns: cols });
    if (!conv.length) return out;
    var rows = base.rows.map(function (r) { return r.slice(); });
    conv.forEach(function (c) {
      var col = cols[c.i];
      var seen = new Set();
      var nulls = 0, min = null, max = null, sum = 0, frac = false;
      for (var r = 0; r < rows.length; r++) {
        var v = rows[r][c.i];
        v = c.to === 'number' ? toNumber(v) : c.to === 'date' ? toDate(v, c.from) : toText(v, c.from);
        rows[r][c.i] = v;
        if (v == null || v === '') { nulls++; continue; }
        seen.add(v);
        if (typeof v === 'number') {
          if (min == null || v < min) min = v;
          if (max == null || v > max) max = v;
          sum += v;
          if (v % 1 !== 0) frac = true;
        }
      }
      col.distinct = seen.size;
      col.nulls = nulls;
      if (c.to === 'number' || c.to === 'date') { col.min = min; col.max = max; col.sum = c.to === 'number' ? sum : undefined; }
      else { delete col.min; delete col.max; delete col.sum; }
      if (c.to === 'number') col.format = { kind: frac ? 'number' : 'integer', decimals: frac ? 2 : 0, symbol: '' };
    });
    out.rows = rows;
    return out;
  };

  // Re-parses the current sheet with the current header-row and type overrides.
  Dt.rebuildTable = function () {
    var s = st();
    if (s.wb) s.baseTable = parseTable(s.wb, s.sheet, s.headerRow, s.overrides);
    s.table = current();
    return s.table;
  };

  // With a workbook the parser has already applied the overrides; an embedded table is converted here.
  function current() {
    var s = st();
    return s.wb ? s.baseTable : Dt.applyOverrides(s.baseTable, s.overrides);
  }

  Dt.setModel = function () {
    var s = st();
    if (s.unsub) { try { s.unsub(); } catch (_) { /* stale */ } s.unsub = null; }
    s.model = XD.engine.createModel(s.table);
    s.selections = {};
    // Slicer choices survive a data update when their field still exists.
    var keep = {};
    ((s.dash && s.dash.slicers) || []).forEach(function (sl) {
      var f = s.slicerState[sl.id];
      if (f && f.field === sl.field && app.fields.column(sl.field)) {
        try { s.model.setFilter('s:' + sl.id, f); keep[sl.id] = f; } catch (_) { /* skip */ }
      }
    });
    s.slicerState = keep;
    if (typeof s.model.onChange === 'function') {
      s.unsub = s.model.onChange(function () { if (app.state.screen === 'workspace') app.workspace.onFilters(); });
    }
  };

  /* ---------- specs ---------- */
  function buildDash(table) {
    var s = st();
    var dash = XD.autodash.build(table, { lang: s.lang });
    if (!dash || !Array.isArray(dash.pages)) throw new Error('autodash.build returned no dashboard');
    dash.titleAuto = true; // the title was made up by the app; the user has not named this dashboard yet
    return dash;
  }
  // Header names are matched the way the parser normalises them: case, spacing, Arabic letter variants.
  function normKey(name) {
    try { if (app.has('parse.normName')) return String(XD.parse.normName(name)); } catch (_) { /* plain form below */ }
    return String(name == null ? '' : name).replace(/\s+/g, ' ').trim().toLowerCase();
  }
  // -> function (name) -> Column | null (exact name first, then the normalised name)
  function resolver(table) {
    var exact = Object.create(null), loose = Object.create(null);
    ((table && table.columns) || []).forEach(function (c) {
      exact[c.name] = c;
      var k = normKey(c.name);
      if (!(k in loose)) loose[k] = c;
    });
    return function (name) {
      if (name == null || name === '*') return null;
      return exact[name] || loose[normKey(name)] || null;
    };
  }
  // Every column name a dashboard refers to (visual fields, table columns, slicers), once each.
  Dt.references = function (dash) {
    var seen = Object.create(null), out = [];
    var add = function (n) { if (n != null && n !== '*' && !seen[n]) { seen[n] = true; out.push(n); } };
    ((dash && dash.pages) || []).forEach(function (p) {
      (p.visuals || []).forEach(function (v) {
        app.fields.usedBy(v).forEach(add);
        if (Array.isArray(v.columns)) v.columns.forEach(add);
      });
    });
    ((dash && dash.slicers) || []).forEach(function (sl) { if (sl) add(sl.field); });
    return out;
  };
  // How much of a dashboard a table can feed. -> { total, found }
  Dt.fit = function (dash, table) {
    var find = resolver(table), refs = Dt.references(dash), found = 0;
    refs.forEach(function (n) { if (find(n)) found++; });
    return { total: refs.length, found: found };
  };
  // A design is worth keeping when at least half of the columns it uses are there.
  function fits(f) { return f.total === 0 || f.found * 2 >= f.total; }

  /**
   * Re-applies a spec to a table WITHOUT throwing anything away. Names that resolve (exactly or by their
   * normalised form) are rewritten to the table's spelling; names that do not are left in place and listed,
   * so the visual shows "pick a replacement" now and simply works again when the column comes back.
   * Aggregations are never changed: a measure whose column stopped being numeric is reported instead.
   * -> { dashboard, missing: [names], lost: { visualId: [names] }, typeChanged: [names], fit: { total, found } }
   */
  Dt.rebind = function (dash, table) {
    var out = JSON.parse(JSON.stringify(dash || {}));
    var find = resolver(table);
    var missing = [], lost = {}, typeChanged = [];
    if (!Array.isArray(out.pages)) out.pages = [];
    if (!Array.isArray(out.slicers)) out.slicers = [];
    var use = function (name, gone) {
      var col = find(name);
      if (col) return col.name;
      if (missing.indexOf(name) === -1) missing.push(name);
      if (gone && gone.indexOf(name) === -1) gone.push(name);
      return name;
    };
    out.pages.forEach(function (p) {
      if (!Array.isArray(p.visuals)) p.visuals = [];
      p.visuals.forEach(function (v) {
        var gone = [];
        if (v.dimension != null) v.dimension = use(v.dimension, gone);
        if (v.series != null) v.series = use(v.series, gone);
        v.measures = (Array.isArray(v.measures) ? v.measures : []).filter(function (m) { return m && typeof m === 'object'; });
        v.measures.forEach(function (m) {
          if (m.field == null || m.field === '*') { m.field = '*'; m.agg = 'count'; return; }
          m.field = use(m.field, gone);
          var col = find(m.field);
          if (col && !app.fields.aggFits(m.agg, col) && typeChanged.indexOf(col.name) === -1) typeChanged.push(col.name);
        });
        if (Array.isArray(v.filters)) v.filters = v.filters.filter(function (f) { return f && f.field != null; }).map(function (f) { return Object.assign({}, f, { field: use(f.field, gone) }); });
        if (Array.isArray(v.columns)) v.columns = v.columns.map(function (n) { return use(n, gone); });
        if (v.tableSort && v.tableSort.column != null) { var sc = find(v.tableSort.column); if (sc) v.tableSort.column = sc.name; }
        if (gone.length) { v.missing = gone; if (v.id) lost[v.id] = gone; } else delete v.missing;
      });
    });
    out.slicers = out.slicers.filter(function (sl) { return sl && sl.field != null; });
    out.slicers.forEach(function (sl) { sl.field = use(sl.field, null); });
    if (table && table.name != null) out.sheet = table.name;
    return { dashboard: out, missing: missing, lost: lost, typeChanged: typeChanged, fit: Dt.fit(out, table) };
  };
  function reportMissing(missing) {
    if (!missing || !missing.length) return;
    D().toast({
      kind: 'warning',
      text: t('update.missing', { n: missing.length }),
      list: missing,
      more: missing.length > 8 ? t('update.missingMore', { n: missing.length - 8 }) : null,
      action: { label: t('map.action'), onClick: function () { Dt.matchColumns(); } }
    });
  }
  function reportTypes(names) {
    if (!names || !names.length) return;
    D().toast({ kind: 'warning', text: t('update.typeChanged', { n: names.length }), list: names });
  }

  /* ---------- one step to repair renamed columns ---------- */
  // Names the current dashboard uses that the current table does not have.
  Dt.missingNames = function () {
    var s = st();
    if (!s.dash || !s.table) return [];
    return Dt.references(s.dash).filter(function (n) { return !app.fields.column(n); });
  };
  function bigrams(str) {
    var k = normKey(str), out = [];
    for (var i = 0; i < k.length - 1; i++) out.push(k.slice(i, i + 2));
    return out;
  }
  function similarity(a, b) {
    var x = bigrams(a), y = bigrams(b);
    if (!x.length || !y.length) return normKey(a) === normKey(b) ? 1 : 0;
    var pool = y.slice(), hit = 0;
    x.forEach(function (g) { var i = pool.indexOf(g); if (i !== -1) { hit++; pool.splice(i, 1); } });
    return 2 * hit / (x.length + y.length);
  }
  // What kind of column a missing name was, judged from how the dashboard uses it.
  function expectedType(name) {
    var s = st(), type = null;
    (s.dash.pages || []).forEach(function (p) {
      (p.visuals || []).forEach(function (v) {
        (v.measures || []).forEach(function (m) { if (m && m.field === name && /^(sum|avg|median|min|max)$/.test(m.agg || 'sum')) type = type || 'number'; });
        if (v.dimension === name && v.dateGrain) type = type || 'date';
      });
    });
    (s.dash.slicers || []).forEach(function (sl) {
      if (sl.field !== name) return;
      if (sl.kind === 'dateRange') type = type || 'date';
      else if (sl.kind === 'numberRange') type = type || 'number';
    });
    return type || 'category';
  }
  function guess(name, cols, used) {
    var want = expectedType(name);
    var family = function (c) { return c.type === 'number' || c.type === 'date' ? c.type : 'category'; };
    var best = null, bestScore = 0;
    cols.forEach(function (c) {
      var score = similarity(name, c.name) + (family(c) === want ? 0.15 : -0.2) + (used[c.name] ? -0.15 : 0);
      if (score > bestScore) { bestScore = score; best = c; }
    });
    if (best && bestScore >= 0.5) return best.name;
    // The only column of the right kind that nothing uses yet: almost certainly the renamed one.
    var free = cols.filter(function (c) { return !used[c.name] && family(c) === want; });
    return free.length === 1 && want !== 'category' ? free[0].name : '';
  }
  // Replaces column names everywhere in the design (visuals and slicers) in one undoable step.
  Dt.replaceColumns = function (map) {
    var s = st(), n = 0;
    var swap = function (name) { return name != null && Object.prototype.hasOwnProperty.call(map, name) && map[name] ? map[name] : name; };
    Object.keys(map).forEach(function (k) { if (map[k]) n++; });
    if (!n) return 0;
    app.change(function (d) {
      (d.pages || []).forEach(function (p) {
        (p.visuals || []).forEach(function (v) {
          v.dimension = swap(v.dimension);
          v.series = swap(v.series);
          if (v.series && v.series === v.dimension) v.series = null;
          (v.measures || []).forEach(function (m) { if (m) m.field = swap(m.field); });
          (v.filters || []).forEach(function (f) { if (f) f.field = swap(f.field); });
          if (Array.isArray(v.columns)) v.columns = v.columns.map(swap);
          if (v.tableSort && v.tableSort.column != null) v.tableSort.column = swap(v.tableSort.column);
          var still = app.fields.missing(v);
          if (still.length) v.missing = still; else delete v.missing;
        });
      });
      (d.slicers || []).forEach(function (sl) {
        var next = swap(sl.field);
        if (next === sl.field) return;
        sl.field = next;
        sl.kind = app.slicers.defaultKind(app.fields.column(next));
      });
    }, { panel: true });
    s.lost = {};
    app.workspace.updateData(true);
    return n;
  };
  Dt.matchColumns = function () {
    var s = st();
    var miss = Dt.missingNames();
    if (!miss.length) return Promise.resolve(0);
    var cols = app.fields.columns();
    var used = {};
    Dt.references(s.dash).forEach(function (n) { if (app.fields.column(n)) used[n] = true; });
    var taken = {};
    var rows = miss.map(function (name) {
      var pick = guess(name, cols, used);
      if (pick && taken[pick]) pick = '';
      if (pick) taken[pick] = true;
      var sel = D().select({
        value: pick, label: name,
        options: [{ value: '', label: t('map.none') }].concat(cols.map(function (c) { return { value: c.name, label: c.name }; }))
      });
      return { name: name, sel: sel };
    });
    var body = D().h('div.maplist', null, rows.map(function (r) {
      return D().h('div.maprow', null, [
        D().h('span.map-old', { title: r.name }, D().h('bdi', { text: r.name })),
        D().icon('arrowStart', 14),
        r.sel
      ]);
    }));
    return D().dialog({
      title: t('map.title'), text: t('map.text'), body: body, wide: true,
      actions: [{ label: t('common.cancel'), value: false }, { label: t('map.apply'), value: true, kind: 'primary' }],
      dismissValue: false
    }).then(function (ok) {
      if (!ok) return 0;
      var map = {};
      rows.forEach(function (r) { if (r.sel.value) map[r.name] = r.sel.value; });
      var n = Dt.replaceColumns(map);
      D().toast(n ? { kind: 'success', text: t('map.done', { n: n }) } : { text: t('map.noChoice') });
      return n;
    });
  };

  /* ---------- opening ---------- */
  function fail(err, name) {
    D().idle();
    var code = err && err.lawha;
    // a file we refuse on purpose (not a table, empty) is the user's news, not a program error
    if (code) console.warn('[Lawha] file refused:', code); else console.error('[Lawha] could not open file', err);
    D().dialog({
      title: t('error.openTitle'),
      text: code ? t(code, { name: name || '' }) : t('error.openText', { name: name || '' }),
      body: err && err.message && !code ? D().h('p.dialog-detail', { text: err.message, dir: 'auto' }) : null,
      actions: [{ label: t('common.ok'), value: true, kind: 'primary' }]
    });
    return false;
  }
  function coded(key) { var e = new Error(key); e.lawha = key; return e; }

  // Refuses content that cannot be a table before the parser tries to read it as text:
  // a PDF, a picture or an archive under a spreadsheet name, or plain binary noise.
  function sniff(buffer, name) {
    var take = Math.min(buffer.byteLength, 4096);
    var b = buffer instanceof ArrayBuffer ? new Uint8Array(buffer, 0, take) : new Uint8Array(buffer.buffer, buffer.byteOffset || 0, take);
    var ext = ((/\.([a-z0-9]+)$/i.exec(String(name || '')) || [])[1] || '').toLowerCase();
    var is = function (sig) { for (var i = 0; i < sig.length; i++) if (b[i] !== sig[i]) return false; return b.length >= sig.length; };
    var book = /^(xlsx|xlsm|xlsb|xls|ods)$/.test(ext);
    var foreign = is([0x25, 0x50, 0x44, 0x46]) /* %PDF */ || is([0x89, 0x50, 0x4E, 0x47]) /* PNG */ || is([0xFF, 0xD8, 0xFF]) /* JPEG */ ||
      is([0x47, 0x49, 0x46, 0x38]) /* GIF */ || is([0x52, 0x61, 0x72, 0x21]) /* RAR */ || is([0x37, 0x7A, 0xBC, 0xAF]) /* 7z */ ||
      is([0x1F, 0x8B]) /* gzip */ || is([0x42, 0x4D]) && b.length > 14 && b[6] === 0 && b[7] === 0 && b[8] === 0 && b[9] === 0 /* BMP */;
    if (foreign) throw coded(book ? 'error.fileContent' : 'error.fileType');
    if (is([0x50, 0x4B]) || is([0xD0, 0xCF, 0x11, 0xE0])) return;              // ZIP (xlsx, ods) or OLE (xls): the parser's business
    if (ext === 'xls' && b[0] === 0x09 && (b[1] === 0 || b[1] === 2 || b[1] === 4 || b[1] === 8)) return; // very old Excel
    var utf16 = (b[0] === 0xFF && b[1] === 0xFE) || (b[0] === 0xFE && b[1] === 0xFF);
    if (utf16) return;
    var nul = 0, ctrl = 0;
    for (var i = 0; i < b.length; i++) {
      var c = b[i];
      if (c === 0) nul++;
      else if (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12 && c !== 27) ctrl++;
    }
    if (nul > 0 || ctrl > b.length * 0.02) throw coded(book ? 'error.fileContent' : 'error.fileType');
  }
  // A text file whose cells are almost all sentences (and that has no number or date column) is prose, not
  // data; commas inside the sentences may have split it into a couple of ragged columns.
  function looksLikeProse(wb, table) {
    if (!wb || wb.kind !== 'text' || table.columns.length > 3) return false;
    if (table.columns.some(function (c) { return c.type === 'number' || c.type === 'date'; })) return false;
    var cells = 0, wordy = 0, chars = 0;
    var see = function (v) {
      v = String(v == null ? '' : v).trim();
      if (!v) return;
      cells++; chars += v.length;
      if (/\S\s+\S+\s+\S/.test(v)) wordy++;
    };
    table.columns.forEach(function (c) { see(c.name); });
    for (var i = 0; i < Math.min(table.rows.length, 50); i++) table.rows[i].forEach(see);
    return cells > 0 && wordy / cells >= 0.7 && chars / cells >= 28;
  }

  // src: { file, handle } | { buffer, fileName, sample }. mode: 'new' | 'update'. -> Promise<boolean>
  Dt.open = function (src, mode) {
    var s = st();
    var name = src.fileName || (src.file && src.file.name) || 'data.xlsx';
    var title = t(mode === 'update' ? 'progress.updating' : 'progress.opening', { name: name });
    var buffer, wb;
    if (!app.has('parse.readWorkbook') || !app.has('engine.createModel') || !app.has('autodash.build')) {
      return Promise.resolve(fail(coded('error.modules'), name));
    }
    if (src.file && !src.sample && !Dt.accepts(name)) return Promise.resolve(fail(coded('error.fileType'), name));
    return D().busy(title, t('progress.reading'))
      .then(function () { return src.buffer || readBytes(src.file); })
      .then(function (buf) {
        buffer = buf;
        if (!buffer || !buffer.byteLength) throw coded('error.emptyFile');
        if (!src.sample) sniff(buffer, name);
        return D().busy(title, t('progress.parsing'));
      })
      .then(function () {
        // The parser may transfer or mutate bytes; keep our own copy for IndexedDB.
        wb = XD.parse.readWorkbook(buffer.slice(0), name);
        if (!wb || !wb.sheets || !wb.sheets.length) throw coded('error.noSheets');
        return D().busy(title, t('progress.columns'));
      })
      .then(function () {
        var update = mode === 'update' && s.dash;
        var sheet = Dt.chooseSheet(wb, src.sheet || (update ? s.sheet : null));
        var sheetChanged = update && sheet !== s.sheet;
        var headerRow = src.headerRow != null ? src.headerRow : (update && !sheetChanged ? s.headerRow : null);
        var overrides = update ? (sheetChanged ? {} : s.overrides) : (src.overrides || {});
        var base;
        try { base = parseTable(wb, sheet, headerRow, overrides); }
        catch (err) { if (headerRow == null) throw err; headerRow = null; base = parseTable(wb, sheet, null, overrides); }
        if (!base.columns.length || !base.rows.length) throw coded('error.noData');
        if (!src.sample && !src.sessionId && looksLikeProse(wb, base)) throw coded('error.notTable');
        // Nothing of the open dashboard is touched until here, so a wrong file can still be turned away.
        var commit = function () {
          return D().busy(title, t('progress.building')).then(function () {
            s.wb = wb; s.buffer = buffer; s.handle = src.handle || null; s.embedded = false;
            s.sheet = sheet; s.headerRow = headerRow; s.baseTable = base;
            s.file = { name: name, refreshedAt: Date.now(), sample: src.sample || null };
            s.blobDirty = true;
            s.overrides = overrides;
            if (update) finishUpdate(sheetChanged); else finishNew(src);
            D().idle();
            return true;
          });
        };
        if (!update) return commit();
        var f = Dt.fit(s.dash, base);
        if (fits(f) && f.found > 0 || f.total === 0) return commit();
        D().idle();
        return D().dialog({
          title: t('update.confirmTitle'),
          text: f.found ? t('update.confirmSome', { name: name, found: f.found, total: f.total }) : t('update.confirmNone', { name: name, total: f.total }),
          actions: [{ label: t('update.confirmUse'), value: true }, { label: t('update.confirmKeep'), value: false, kind: 'primary' }],
          dismissValue: false
        }).then(function (useIt) {
          if (useIt) return commit();
          D().toast({ text: t('update.kept') });
          return false;
        });
      })
      .catch(function (err) { return fail(err, name); });
  };

  function finishNew(src) {
    var s = st();
    s.table = current();
    if (!s.langExplicit && !src.keepLang && app.has('parse.detectLang')) {
      try { var l = XD.parse.detectLang(s.table); if (l === 'ar' || l === 'en') s.lang = l; } catch (_) { /* keep UI language */ }
    }
    var meta = { fileName: s.file.name, sheet: s.sheet, signature: XD.store.headerSignature(s.table) };
    var info = src.spec ? { spec: src.spec, exact: true, fileName: s.file.name } : XD.store.loadSpecInfo(meta);
    var saved = info ? info.spec : null;
    var missing = [], types = [], reusedFrom = null;
    s.lost = {};
    if (saved) {
      var res = Dt.rebind(saved, s.table);
      if (!fits(res.fit)) saved = null;
      else {
        s.dash = res.dashboard; s.lost = res.lost; missing = res.missing; types = res.typeChanged;
        if (!info.exact && info.fileName && info.fileName !== s.file.name) reusedFrom = info.fileName;
      }
    }
    if (!saved) s.dash = buildDash(s.table);
    if (saved && !s.langExplicit && (s.dash.lang === 'ar' || s.dash.lang === 'en')) s.lang = s.dash.lang;
    s.dash.lang = s.lang;
    if (saved && (s.dash.theme === 'dark' || s.dash.theme === 'light') && src.adoptTheme) s.theme = s.dash.theme;
    s.dash.theme = s.theme;
    if (!s.dash.palette) s.dash.palette = 'default';
    if (reusedFrom && s.dash.titleAuto) {
      // The design came from another file with the same headers; a title the app made up for that file
      // ("Sales Jan") must not sit on top of this one.
      try { s.dash.title = buildDash(s.table).title; } catch (_) { s.dash.title = ''; }
    }
    if (!s.dash.title) { s.dash.title = String(s.file.name).replace(/\.[^.]+$/, ''); s.dash.titleAuto = true; }
    s.sessionId = src.sessionId || 'f' + XD.store.hash(s.file.name + '\u001e' + meta.signature);
    s.pageId = null; s.edit = false; s.selected = null; s.panel = null; s.focusId = null;
    s.slicerState = {};
    app.resetHistory();
    s.screen = 'workspace';
    app.tidy();
    Dt.setModel();
    app.tidy();
    app.render();
    // A newly opened file is saved at once (not after the usual short pause), so it survives even an abrupt end.
    app.persist();
    app.persist.flush();
    reportMissing(missing);
    reportTypes(types);
    if (reusedFrom && !src.quiet) {
      D().toast({
        text: t('store.reused', { name: reusedFrom }), duration: 9000,
        action: { label: t('store.startFresh'), onClick: function () { Dt.rebuildDash(true); } }
      });
    }
    if (s.wb.sheets.length > 1 && !src.quiet) {
      D().toast({
        text: t('data.manySheets', { n: s.wb.sheets.length, sheet: s.sheet }),
        action: { label: t('data.changeSheet'), onClick: function () { app.workspace.openPanel('data'); } },
        duration: 9000
      });
    }
  }

  function finishUpdate(sheetChanged) {
    var s = st();
    var before = s.table ? s.table.rows.length : 0;
    var prevSpec = JSON.stringify(s.dash);
    s.table = current();
    var res = Dt.rebind(s.dash, s.table);
    s.dash = res.dashboard;
    s.dash.lang = s.lang; s.dash.theme = s.theme;
    s.lost = res.lost;
    // Undo steps back to the design as it was before the update (renamed fields included).
    if (JSON.stringify(s.dash) !== prevSpec) { s.past.push(prevSpec); if (s.past.length > 80) s.past.shift(); s.future = []; s.lastCoalesce = null; }
    app.tidy();
    Dt.setModel();
    app.tidy();
    app.render();
    app.persist();
    if (res.missing.length) reportMissing(res.missing);
    else if (!res.typeChanged.length) {
      D().toast({ kind: 'success', text: t('update.done', { rows: XD.i18n.count('rows', s.table.rows.length), delta: deltaText(s.table.rows.length - before) }) });
    }
    reportTypes(res.typeChanged);
    if (sheetChanged) D().toast({ kind: 'warning', text: t('update.sheetChanged', { sheet: s.sheet }) });
  }
  function deltaText(d) {
    if (!d) return t('update.deltaSame');
    return t(d > 0 ? 'update.deltaMore' : 'update.deltaFewer', { n: Math.abs(d) });
  }

  Dt.openSample = function (id) {
    var built;
    return D().busy(t('progress.sample'), t('progress.reading')).then(function () {
      built = app.samples.build(id);
      return Dt.open({ buffer: built.buffer, fileName: built.fileName, sample: id, quiet: true }, 'new');
    }).catch(function (err) { return fail(err, id); });
  };

  /* ---------- update / refresh ---------- */
  // "Refresh": same file through its handle when we have one, otherwise ask for the new file.
  Dt.refresh = function () {
    var s = st();
    if (s.file && s.file.sample && !s.handle) return Dt.pickForUpdate();
    if (!s.handle) return Dt.pickForUpdate();
    var handle = s.handle;
    return XD.store.ensureReadable(handle).then(function (ok) {
      if (!ok) { D().toast({ kind: 'warning', text: t('update.noAccess') }); return Dt.pickForUpdate(); }
      return handle.getFile().then(function (file) {
        return Dt.open({ file: file, handle: handle }, 'update');
      }, function () {
        D().toast({ kind: 'warning', text: t('update.fileGone', { name: s.file ? s.file.name : '' }) });
        return Dt.pickForUpdate();
      });
    });
  };
  Dt.pickForUpdate = function () {
    return Dt.pickFile().then(function (src) { return src ? Dt.open(src, 'update') : false; });
  };
  // A file dropped on an open dashboard (or handed to the desktop app, how: 'open'): ask what the user means.
  Dt.askUpdateOrNew = function (src, how) {
    var s = st();
    return D().dialog({
      title: t('update.askTitle'),
      text: t(how === 'open' ? 'update.askOpenText' : 'update.askText', { name: src.fileName || (src.file && src.file.name) || '', title: s.dash.title || t('app.untitled') }),
      actions: [
        { label: t('common.cancel'), value: null },
        { label: t('update.askNew'), value: 'new' },
        { label: t('update.askUpdate'), value: 'update', kind: 'primary' }
      ],
      dismissValue: null
    }).then(function (choice) {
      if (!choice) return false;
      // The open dashboard stays on screen until the new file has been read: if it cannot be, nothing is lost.
      if (choice === 'new') app.persist.flush();
      return Dt.open(src, choice);
    });
  };
  // Desktop host hook: a file handed to the exe ("Open with", dropped on its icon, or a second start of Lawha).
  // At start it opens as a new dashboard. opts.ask means the window was already in use: an open dashboard then asks
  // "update this dashboard or open as new", exactly like a file dropped on it. -> Promise<boolean>
  app.openFile = function (buffer, fileName, opts) {
    var s = st();
    var src = { buffer: buffer, fileName: String(fileName || 'data.xlsx') };
    if (opts && opts.ask && s.screen === 'workspace' && s.dash) return Dt.askUpdateOrNew(src, 'open');
    return Dt.open(src, 'new');
  };

  /* ---------- data panel actions ---------- */
  function freshState() {
    var s = st();
    s.dash.lang = s.lang; s.dash.theme = s.theme;
    if (!s.dash.palette) s.dash.palette = 'default';
    if (!s.dash.title) { s.dash.title = String(s.file ? s.file.name : '').replace(/\.[^.]+$/, ''); s.dash.titleAuto = true; }
    app.resetHistory();
    s.pageId = null; s.selected = null; s.lost = {};
  }
  // The table changed shape on purpose (another sheet, another header row). The design of the table we
  // are leaving is already saved under its own key and is not re-bound to the new columns; the new table
  // gets the design saved for it earlier, or a freshly built one. A -> B -> A returns A untouched.
  function adopt(kind, vars) {
    var s = st();
    var info = XD.store.loadSpecInfo(app.meta());
    var res = info ? Dt.rebind(info.spec, s.table) : null;
    if (res && fits(res.fit)) {
      s.dash = res.dashboard;
      freshState();
      s.lost = res.lost;
      D().toast({ text: t(kind === 'sheet' ? 'data.sheetBack' : 'data.headerBack', vars) });
      reportMissing(res.missing);
    } else {
      s.dash = buildDash(s.table);
      freshState();
      D().toast({ text: t(kind === 'sheet' ? 'data.sheetBuilt' : 'data.headerBuilt', vars) });
    }
  }
  function showTable() {
    var s = st();
    app.tidy();
    Dt.setModel();
    app.tidy();
    s.blobDirty = true;
    app.render();
    app.persist();
  }
  function guarded(work, restoreState) {
    return D().busy(t('progress.reparse'), '').then(function () {
      try { work(); }
      catch (err) {
        console.error('[Lawha] re-parse failed', err);
        restoreState();
        try { Dt.rebuildTable(); } catch (_) { /* keep previous table */ }
        D().toast({ kind: 'error', text: t('error.reparse') });
      }
      D().idle();
    });
  }
  Dt.setSheet = function (name) {
    var s = st();
    if (!s.wb || name === s.sheet) return Promise.resolve();
    var prev = { sheet: s.sheet, headerRow: s.headerRow, overrides: s.overrides };
    app.persist.flush();
    XD.store.saveSpec(app.meta(), s.dash); // the design of the sheet we are leaving, whatever the debounce state
    return guarded(function () {
      s.sheet = name; s.headerRow = null; s.overrides = {};
      var table = Dt.rebuildTable();
      if (!table.columns.length || !table.rows.length) throw coded('error.noData');
      s.slicerState = {};
      adopt('sheet', { sheet: name });
      showTable();
    }, function () { s.sheet = prev.sheet; s.headerRow = prev.headerRow; s.overrides = prev.overrides; });
  };
  // row: 0-based sheet row, or null for automatic detection.
  Dt.setHeaderRow = function (row) {
    var s = st();
    if (!s.wb) return Promise.resolve();
    var prev = s.headerRow;
    app.persist.flush();
    XD.store.saveSpec(app.meta(), s.dash);
    return guarded(function () {
      s.headerRow = row;
      var table = Dt.rebuildTable();
      if (!table.columns.length) throw coded('error.noData');
      var res = Dt.rebind(s.dash, table);
      if (fits(res.fit) && res.fit.found > 0) {
        // Same columns, give or take: keep the design; anything that vanished is flagged, not removed.
        s.dash = res.dashboard; s.lost = res.lost;
        reportMissing(res.missing);
      } else {
        s.slicerState = {};
        adopt('header');
      }
      showTable();
    }, function () { s.headerRow = prev; });
  };
  // patch: { type } | { role } | null (reset)
  Dt.setOverride = function (colName, patch) {
    var s = st();
    var prev = JSON.stringify(s.overrides);
    return guarded(function () {
      var next = Object.assign({}, s.overrides);
      if (!patch) delete next[colName];
      else {
        var cur = Object.assign({}, next[colName] || {}, patch);
        if (patch.type) delete cur.role; // a new type starts from its natural role
        next[colName] = cur;
      }
      s.overrides = next;
      Dt.rebuildTable();
      app.tidy();
      Dt.setModel();
      app.render();
      app.persist();
      // A measure that can no longer be added up is said out loud; its cards show the same notice.
      var col = app.fields.column(colName);
      if (col && Dt.rebind(s.dash, s.table).typeChanged.indexOf(col.name) !== -1) reportTypes([col.name]);
    }, function () { s.overrides = JSON.parse(prev); });
  };
  // Escape hatch: throw the current layout away and let the app build one from the columns. Undoable.
  // keepQuiet: no toast (the caller shows its own).
  Dt.rebuildDash = function (keepQuiet) {
    var s = st();
    if (!s.dash || !s.table) return;
    var fresh;
    try { fresh = buildDash(s.table); } catch (err) { console.error('[Lawha] rebuild failed', err); D().toast({ kind: 'error', text: t('error.reparse') }); return; }
    s.past.push(JSON.stringify(s.dash));
    if (s.past.length > 80) s.past.shift();
    s.future = []; s.lastCoalesce = null;
    if (!s.dash.titleAuto && s.dash.title) { fresh.title = s.dash.title; delete fresh.titleAuto; }
    fresh.palette = s.dash.palette || 'muscat';
    s.dash = fresh;
    s.dash.lang = s.lang; s.dash.theme = s.theme;
    s.pageId = null; s.selected = null; s.lost = {};
    app.clearFilters();
    app.afterChange({ full: true, panel: true });
    app.workspace.updateData(true);
    if (!keepQuiet) D().toast({ kind: 'success', text: t('data.rebuilt'), action: { label: t('top.undo'), onClick: app.undo } });
  };

  /* ---------- sessions ---------- */
  Dt.restoreSession = function (id, silent) {
    return XD.store.getSession(id).then(function (rec) {
      if (!rec || !rec.blob || !rec.blob.buffer) {
        if (!silent) D().toast({ kind: 'warning', text: t('landing.sessionGone') });
        if (rec) XD.store.deleteSession(id);
        if (silent) XD.store.setSettings({ lastSession: null });
        return false;
      }
      var se = rec.session;
      return Dt.open({
        buffer: rec.blob.buffer, fileName: se.fileName, handle: rec.blob.handle || null, sample: se.sample || null,
        sheet: se.sheet, headerRow: se.headerRow == null ? null : se.headerRow, overrides: se.overrides || {},
        sessionId: se.id, quiet: true, adoptTheme: false
      }, 'new').then(function (ok) {
        if (ok && se.refreshedAt && app.state.file) {
          app.state.file.refreshedAt = se.refreshedAt;
          app.state.blobDirty = false;
          app.workspace.renderTop();
        }
        return ok;
      });
    });
  };

  /* ---------- embedded (exported standalone dashboard) ---------- */
  Dt.loadEmbedded = function (payload) {
    var s = st();
    try {
      if (!app.has('engine.createModel')) throw new Error('engine missing');
      var table = XD.exporter.decodeTable(payload.table);
      var dash = payload.spec;
      if (!table || !dash || !Array.isArray(dash.pages)) throw new Error('embedded payload incomplete');
      s.embedded = true; s.wb = null; s.buffer = null; s.handle = null;
      s.baseTable = table; s.table = table; s.overrides = {}; s.headerRow = null;
      s.sheet = table.name || dash.sheet || '';
      s.file = { name: (payload.meta && payload.meta.fileName) || '', refreshedAt: (payload.meta && payload.meta.refreshedAt) || null, sample: null };
      var settings = XD.store.getSettings();
      s.lang = settings.langExplicit && settings.lang ? settings.lang : (dash.lang === 'en' ? 'en' : 'ar');
      s.theme = settings.theme || (dash.theme === 'dark' ? 'dark' : 'light');
      if (payload.meta && payload.meta.digits && !settings.digits) s.digits = payload.meta.digits;
      s.dash = dash; s.dash.lang = s.lang; s.dash.theme = s.theme;
      s.sessionId = null; s.edit = false; s.panel = null; s.selected = null; s.lost = {};
      s.viewer = true; // a shared copy opens as a reader's view; the editing tools are one click away
      s.screen = 'workspace';
      app.resetHistory();
      app.tidy();
      Dt.setModel();
      app.render();
      return true;
    } catch (err) {
      console.error('[Lawha] embedded dashboard could not be opened', err);
      s.embedded = false; s.screen = 'landing'; s.dash = null; s.table = null;
      return false;
    }
  };
})(globalThis.XD = globalThis.XD || {});
