// XD.exporter: standalone interactive HTML, PNG of the page / of one visual, print, spec JSON in and out.
(function (XD) {
  'use strict';
  var E = (XD.exporter = XD.exporter || {});
  var DAY = 86400000;

  function app() { return XD.app; }
  function D() { return XD.app.dom; }
  function st() { return XD.app.state; }
  function t(k, v) { return XD.app.t(k, v); }
  function baseName() { return D().safeFileName(st().dash && st().dash.title, 'Lawha'); }

  /* ---------- compact table encoding (for the embedded payload) ---------- */
  // Columnar: text columns become a dictionary + indexes, whole-day dates become day numbers.
  E.encodeTable = function (table) {
    var rows = table.rows, n = rows.length;
    var cols = table.columns.map(function (c, ci) {
      var i, v;
      if (c.type === 'date') {
        var days = new Array(n), whole = true;
        for (i = 0; i < n; i++) {
          v = rows[i][ci];
          if (v == null) { days[i] = null; continue; }
          if (typeof v !== 'number' || v % DAY !== 0) { whole = false; break; }
          days[i] = v / DAY;
        }
        if (whole) return { k: 'd', v: days };
      }
      var dict = [], index = new Map(), idx = new Array(n), strings = 0;
      for (i = 0; i < n; i++) {
        v = rows[i][ci];
        if (v == null) { idx[i] = -1; continue; }
        if (typeof v === 'string') strings++;
        var key = typeof v + ':' + v;
        var at = index.get(key);
        if (at === undefined) { at = dict.length; dict.push(v); index.set(key, at); }
        idx[i] = at;
      }
      if (strings && dict.length <= Math.max(16, n * 0.5)) return { k: 'x', d: dict, i: idx };
      var raw = new Array(n);
      for (i = 0; i < n; i++) { v = rows[i][ci]; raw[i] = v === undefined ? null : v; }
      return { k: 'v', v: raw };
    });
    return { name: table.name, headerRow: table.headerRow || 0, headerRows: table.headerRows, lang: table.lang, warnings: table.warnings || [], warningDetails: table.warningDetails || [], columns: table.columns, n: n, cols: cols };
  };
  E.decodeTable = function (p) {
    if (!p || !Array.isArray(p.columns)) return null;
    if (Array.isArray(p.rows)) return { name: p.name, columns: p.columns, rows: p.rows, headerRow: p.headerRow || 0, warnings: p.warnings || [] };
    var n = p.n | 0, nc = p.columns.length;
    var rows = new Array(n);
    for (var r = 0; r < n; r++) rows[r] = new Array(nc);
    (p.cols || []).forEach(function (c, ci) {
      var i, v;
      if (c.k === 'd') for (i = 0; i < n; i++) { v = c.v[i]; rows[i][ci] = v == null ? null : v * DAY; }
      else if (c.k === 'x') for (i = 0; i < n; i++) { v = c.i[i]; rows[i][ci] = v < 0 || v == null ? null : c.d[v]; }
      else for (i = 0; i < n; i++) { v = c.v[i]; rows[i][ci] = v === undefined ? null : v; }
    });
    return { name: p.name, columns: p.columns, rows: rows, headerRow: p.headerRow || 0, headerRows: p.headerRows, lang: p.lang, warnings: p.warnings || [], warningDetails: p.warningDetails || [] };
  };
  E.readEmbedded = function () {
    var el = document.getElementById('xd-embedded');
    if (!el) return null;
    var payload = JSON.parse(el.textContent);
    return payload && payload.table && payload.spec ? payload : null;
  };

  /* ---------- (a) standalone HTML ---------- */
  function escHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function safeJs(s) { return String(s).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'); }
  function safeJson(obj) {
    // "<" is escaped so the payload can never close its own script element.
    return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  }
  // Columns the dashboard needs to work: every field of every visual and slicer. A table card that lists
  // the raw rows shows every column, so then all of them are in use.
  E.usedColumns = function () {
    var s = st(), a = app();
    var all = s.table.columns.map(function (c) { return c.name; });
    var rawTable = (s.dash.pages || []).some(function (p) {
      return (p.visuals || []).some(function (v) { return v.type === 'table' && !v.dimension && !(Array.isArray(v.columns) && v.columns.length); });
    });
    if (rawTable) return all;
    var refs = a.data.references(s.dash);
    return all.filter(function (n) { return refs.indexOf(n) !== -1; });
  };
  function subsetTable(table, names) {
    var keep = [];
    table.columns.forEach(function (c, i) { if (names.indexOf(c.name) !== -1) keep.push(i); });
    return {
      name: table.name, headerRow: table.headerRow, headerRows: table.headerRows, lang: table.lang,
      warnings: [], warningDetails: [], // reading notes can name the columns that were left out
      columns: keep.map(function (i) { return table.columns[i]; }),
      rows: table.rows.map(function (r) { return keep.map(function (i) { return r[i]; }); })
    };
  }
  // Rebuilds a complete document from this page's own inline style and scripts plus the data and design.
  // opts.columns: 'all' (default) | 'used' (only the columns the dashboard refers to are embedded).
  E.buildHTML = function (opts) {
    var s = st();
    var table = opts && opts.columns === 'used' ? subsetTable(s.table, E.usedColumns()) : s.table;
    var styleEl = document.getElementById('xd-style');
    var css = styleEl ? styleEl.textContent : Array.prototype.map.call(document.querySelectorAll('style'), function (x) { return x.textContent; }).join('\n');
    var scripts = Array.prototype.filter.call(document.querySelectorAll('script'), function (x) {
      return !x.src && (!x.type || x.type === 'text/javascript') && x.textContent.trim();
    });
    if (!css || !scripts.length) throw new Error('page sources unavailable');
    var payload = {
      v: 1, app: 'lawha',
      meta: { fileName: s.file ? s.file.name : '', refreshedAt: s.file ? s.file.refreshedAt : null, exportedAt: Date.now(), digits: s.digits },
      spec: s.dash,
      table: E.encodeTable(table)
    };
    var title = (s.dash.title || t('app.untitled')) + ' · ' + t('app.windowTitle');
    return '<!doctype html>\n<html lang="' + s.lang + '" dir="' + XD.i18n.dir + '" data-theme="' + s.theme + '">\n<head>\n<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="color-scheme" content="light dark">\n' +
      '<meta name="generator" content="Lawha ' + escHtml(XD.version || '') + ' by AI Vision">\n<meta name="author" content="' + escHtml(app().brand.AUTHOR) + '">\n' +
      '<title>' + escHtml(title) + '</title>\n<style id="xd-style">\n' + css.replace(/<\/style/gi, '<\\/style') + '\n</style>\n</head>\n<body>\n<div id="app"></div>\n' +
      '<script type="application/json" id="xd-embedded">' + safeJson(payload) + '</script>\n' +
      scripts.map(function (x) { return '<script>' + safeJs(x.textContent) + '</script>'; }).join('\n') +
      '\n</body>\n</html>\n';
  };
  function nameList(names) {
    var max = 14;
    var shown = names.slice(0, max).map(function (n) { return '«' + n + '»'; }).join(t('common.listSep'));
    return names.length > max ? t('export.namesMore', { names: shown, n: names.length - max }) : shown;
  }
  // The Export menu entry. When the sheet has columns the dashboard does not use, the user decides whether
  // they travel with the file (the safe choice, leaving them out, is preselected) and sees their names.
  E.exportHTML = function () {
    var s = st();
    var all = s.table.columns.map(function (c) { return c.name; });
    var used = E.usedColumns();
    var left = all.filter(function (n) { return used.indexOf(n) === -1; });
    if (!left.length) return E.downloadHTML({ columns: 'all' });
    var h = D().h, group = D().uid('exp');
    var rUsed = h('input', { type: 'radio', name: group, checked: true });
    var rAll = h('input', { type: 'radio', name: group });
    var body = h('div.choices', { role: 'radiogroup', 'aria-label': t('export.dlgTitle') }, [
      h('label.choice', null, [rUsed, h('span.choice-text', null, [
        h('strong', { text: t('export.onlyUsed') }),
        h('small', { text: t('export.included', { n: used.length, names: nameList(used) }) }),
        h('small', { text: t('export.left', { n: left.length, names: nameList(left) }) })
      ])]),
      h('label.choice', null, [rAll, h('span.choice-text', null, [
        h('strong', { text: t('export.allCols') }),
        h('small', { text: XD.i18n.count('cols', all.length) })
      ])])
    ]);
    return D().dialog({
      title: t('export.dlgTitle'),
      text: t('export.dlgText', { rows: XD.i18n.count('rows', s.table.rows.length), cols: XD.i18n.count('cols', all.length) }),
      body: body, wide: true,
      actions: [{ label: t('common.cancel'), value: false }, { label: t('export.go'), value: true, kind: 'primary' }],
      dismissValue: false
    }).then(function (go) {
      if (!go) return false;
      return E.downloadHTML({ columns: rAll.checked ? 'all' : 'used' });
    });
  };
  E.downloadHTML = function (opts) {
    return D().busy(t('export.working'), t('export.html')).then(function () {
      var html = E.buildHTML(opts);
      var cols = opts && opts.columns === 'used' ? E.usedColumns().length : st().table.columns.length;
      var name = baseName() + '.html';
      var saving = D().download(new Blob([html], { type: 'text/html;charset=utf-8' }), name);
      D().idle();
      var done = t('export.htmlDone', { size: XD.i18n.num(Math.round(html.length / 104857.6) / 10), rows: XD.i18n.count('rows', st().table.rows.length), cols: XD.i18n.count('cols', cols) });
      return saving.then(function (r) { return E.reportSaved(r, name, done); });
    }).catch(function (err) {
      D().idle();
      console.error('[Lawha] HTML export failed', err);
      D().toast({ kind: 'error', text: t('export.failed') });
      return false;
    });
  };

  /* ---------- (b) PNG ---------- */
  function loadImage(url) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
  }
  function fontsReady(family) {
    try {
      if (!document.fonts || !document.fonts.load) return Promise.resolve();
      return Promise.all([document.fonts.load('400 14px ' + family, 'لوحة Aa'), document.fonts.load('600 14px ' + family, 'لوحة Aa'), document.fonts.ready])
        .catch(function () { /* draw with fallback font */ });
    } catch (_) { return Promise.resolve(); }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function clip(ctx, text, maxW) {
    text = String(text == null ? '' : text);
    if (ctx.measureText(text).width <= maxW) return text;
    var lo = 0, hi = text.length;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (ctx.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid; else hi = mid - 1;
    }
    return lo > 0 ? text.slice(0, lo) + '…' : '';
  }
  function wrap(ctx, text, maxW, maxLines) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    words.forEach(function (w) {
      var probe = line ? line + ' ' + w : w;
      if (ctx.measureText(probe).width <= maxW || !line) line = probe;
      else { lines.push(line); line = w; }
    });
    if (line) lines.push(line);
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = clip(ctx, lines[maxLines - 1] + ' …', maxW); }
    return lines;
  }
  // Painter bound to one canvas: knows direction, so callers think in inline-start / inline-end.
  function painter(ctx, tk, rtl) {
    var p = { ctx: ctx, tk: tk, rtl: rtl };
    p.font = function (weight, size) { ctx.font = weight + ' ' + size + 'px ' + tk.fontFamily; };
    // Text anchored at the inline-start (or end) edge of the box [x, x + w].
    p.text = function (str, x, y, w, o) {
      o = o || {};
      p.font(o.weight || 400, o.size || 13);
      ctx.fillStyle = o.color || tk.text;
      ctx.textBaseline = o.baseline || 'middle';
      var end = o.align === 'end', center = o.align === 'center';
      ctx.direction = rtl ? 'rtl' : 'ltr';
      ctx.textAlign = center ? 'center' : end ? 'end' : 'start';
      var ax = center ? x + w / 2 : (end !== rtl ? x + w : x);
      ctx.fillText(o.noClip ? String(str) : clip(ctx, str, w), ax, y);
    };
    return p;
  }
  function measureValue(m, total) {
    var a = app();
    if (total == null || (typeof total === 'number' && !isFinite(total))) return '—';
    var col = m && m.field && m.field !== '*' ? a.fields.column(m.field) : null;
    var counting = !m || m.field === '*' || m.agg === 'count' || m.agg === 'distinct';
    try {
      // Cards show large figures in short form on screen; the image does the same.
      var digits = st().digits;
      var fmt = counting ? { kind: 'integer', decimals: 0, symbol: '' } : (col && col.format) || null;
      if (!counting && col && col.type === 'date' && XD.format && XD.format.date) return String(XD.format.date(total, 'day', st().lang, digits));
      if (typeof total === 'number' && Math.abs(total) >= 1e5 && XD.format && XD.format.compact) return String(XD.format.compact(total, st().lang, { digits: digits, format: fmt, precise: true }));
      if (XD.format && XD.format.number && (fmt || !counting)) return String(XD.format.number(total, fmt, st().lang, digits));
    } catch (_) { /* plain number below */ }
    return XD.i18n.num(total);
  }
  function drawKPI(p, c) {
    var ctx = p.ctx, v = c.visual, r = c.result || {};
    var ms = v.measures || [];
    var totals = Array.isArray(r.total) ? r.total : [];
    var n = Math.max(1, Math.min(ms.length || totals.length || 1, 4));
    var x0 = c.x + 20, w = c.w - 40, top = c.y + 16, hgt = c.h - 32;
    var colW = w / n;
    for (var i = 0; i < n; i++) {
      var k = p.rtl ? n - 1 - i : i;
      var cx = x0 + k * colW;
      var label = n === 1 ? c.title : app().fields.measureLabel(ms[i]);
      var value = measureValue(ms[i], totals[i]);
      var size = Math.max(18, Math.min(30, hgt * 0.36));
      p.font(600, size);
      while (size > 16 && ctx.measureText(value).width > colW - 12) { size -= 2; p.font(600, size); }
      p.text(label, cx, top + hgt * 0.26, colW - 12, { size: 13, color: p.tk.muted, weight: 500 });
      p.text(value, cx, top + hgt * 0.66, colW - 12, { size: size, weight: 600 });
      if (i > 0) {
        ctx.fillStyle = p.tk.border;
        ctx.fillRect(p.rtl ? cx + colW - 6 : cx - 6, top + 4, 1, hgt - 8);
      }
    }
  }
  function drawTable(p, c) {
    var ctx = p.ctx, a = app(), r = c.result || {}, v = c.visual;
    var header, rows;
    if (Array.isArray(r.columns) && Array.isArray(r.rows)) { header = r.columns; rows = r.rows; }
    else {
      header = [v.dimension || ''].concat((r.series || []).map(function (s) { return s.name; }));
      rows = (r.categories || []).map(function (cat, i) { return [cat].concat((r.series || []).map(function (s) { return s.data[i]; })); });
    }
    var x0 = c.bx + 16, w = c.bw - 32, y0 = c.by + 4, hgt = c.bh - 12;
    var maxCols = Math.max(1, Math.floor(w / 104));
    var nc = Math.min(header.length, maxCols);
    if (!nc) return;
    var colW = w / nc, rowH = 30, headH = 32;
    var fit = Math.max(0, Math.floor((hgt - headH - (rows.length * rowH > hgt - headH ? 22 : 0)) / rowH));
    var shown = rows.slice(0, fit);
    var metaCols = header.map(function (name) { return a.fields.column(String(name)); });
    var numeric = header.map(function (name, ci) {
      if (metaCols[ci]) return metaCols[ci].type === 'number';
      for (var i = 0; i < Math.min(rows.length, 20); i++) { var val = rows[i][ci]; if (val != null) return typeof val === 'number'; }
      return false;
    });
    var cellX = function (ci) { return x0 + (p.rtl ? nc - 1 - ci : ci) * colW; };
    for (var ci = 0; ci < nc; ci++) {
      p.text(header[ci], cellX(ci) + 6, y0 + headH / 2, colW - 12, { size: 12, color: p.tk.muted, weight: 500, align: numeric[ci] ? 'end' : 'start' });
    }
    ctx.fillStyle = p.tk.border;
    ctx.fillRect(x0, y0 + headH - 1, w, 1);
    shown.forEach(function (row, ri) {
      var y = y0 + headH + ri * rowH;
      for (var cj = 0; cj < nc; cj++) {
        var val = row[cj];
        var blank = val == null || val === '';
        var txt = blank ? '—' : typeof val === 'number' ? (metaCols[cj] ? a.fields.format(val, metaCols[cj]) : XD.i18n.num(val)) : String(val);
        p.text(txt, cellX(cj) + 6, y + rowH / 2, colW - 12, { size: 13, color: blank ? p.tk.muted : p.tk.text, align: numeric[cj] ? 'end' : 'start' });
      }
      ctx.fillStyle = p.tk.rule || p.tk.border;
      ctx.fillRect(x0, y + rowH - 1, w, 1);
    });
    var hiddenRows = rows.length - shown.length, hiddenCols = header.length - nc;
    if (hiddenRows > 0 || hiddenCols > 0) {
      var note = [];
      if (hiddenRows > 0) note.push(t('export.moreRows', { n: hiddenRows }));
      if (hiddenCols > 0) note.push(t('export.moreCols', { n: hiddenCols }));
      p.text(note.join(' · '), x0 + 6, y0 + headH + shown.length * rowH + 12, w - 12, { size: 12, color: p.tk.muted });
    }
  }
  function drawCard(p, c) {
    var v = c.visual, hero = v.type === 'kpi' && v.highlight;
    if (hero) p = painter(p.ctx, app().heroTokens(), p.rtl);
    var ctx = p.ctx, tk = p.tk;
    roundRect(ctx, c.x + 0.5, c.y + 0.5, c.w - 1, c.h - 1, 14);
    ctx.fillStyle = tk.surface; ctx.fill();
    ctx.strokeStyle = tk.border; ctx.lineWidth = 1; ctx.stroke();
    var isKpi = v.type === 'kpi';
    if (!isKpi) {
      var headH = Math.max(36, c.by - c.y);
      p.text(c.title, c.x + 16, c.y + headH / 2 + 1, c.w - 32, { size: 14, weight: 600 });
    }
    if (c.stateText) {
      p.font(400, 13);
      var lines = wrap(ctx, c.stateText, c.bw - 48, 4);
      lines.forEach(function (line, i) {
        p.text(line, c.bx + 24, c.by + c.bh / 2 + (i - (lines.length - 1) / 2) * 20, c.bw - 48, { size: 13, color: tk.muted, align: 'center', noClip: true });
      });
      return Promise.resolve();
    }
    var url = null;
    if (c.handle && typeof c.handle.toPNG === 'function') { try { url = c.handle.toPNG(); } catch (_) { url = null; } }
    if (url) {
      return loadImage(url).then(function (img) {
        if (img) ctx.drawImage(img, c.bx, c.by, c.bw, c.bh);
        else if (isKpi) drawKPI(p, c);
      });
    }
    ctx.save();
    roundRect(ctx, c.x, c.y, c.w, c.h, 14);
    ctx.clip();
    if (isKpi || v.type === 'gauge') drawKPI(p, c);
    else drawTable(p, c);
    ctx.restore();
    return Promise.resolve();
  }
  // -> Promise<HTMLCanvasElement>. onlyId: export a single visual instead of the page.
  E.composePNG = function (onlyId) {
    var a = app(), s = st();
    var snap = a.workspace.snapshot(onlyId);
    if (!snap || !snap.cards.length) return Promise.reject(new Error('nothing to export'));
    var tk = a.tokens();
    var rtl = XD.i18n.dir === 'rtl';
    var pad = onlyId ? 16 : 32;
    var headH = onlyId ? 0 : 76;
    var footH = onlyId ? 20 : 28; // the "Made with Lawha" credit under the cards
    var ox = pad, oy = pad + headH;
    var width, height;
    if (onlyId) {
      var only = snap.cards[0];
      ox = pad - only.x; oy = pad - only.y;
      width = only.w + pad * 2; height = only.h + pad * 2 + footH;
    } else {
      width = snap.width + pad * 2;
      var bottom = 0;
      snap.cards.forEach(function (c) { bottom = Math.max(bottom, c.y + c.h); });
      height = oy + bottom + pad + footH;
    }
    var scale = 2;
    while (scale > 1 && width * scale * height * scale > 60e6) scale -= 0.5;
    if (width * height > 60e6) return Promise.reject(new Error('page too large'));
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    var ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    var p = painter(ctx, tk, rtl);
    return fontsReady(tk.fontFamily).then(function () {
      ctx.fillStyle = onlyId ? tk.surface : tk.frame || tk.surface2;
      ctx.fillRect(0, 0, width, height);
      if (!onlyId) {
        p.text(s.dash.title || t('app.untitled'), pad, pad + 16, width - pad * 2, { size: 22, weight: 600 });
        var bits = [];
        var page = a.page();
        if (s.dash.pages.length > 1 && page) bits.push(page.name);
        if (s.file && s.file.name) bits.push(s.file.name);
        if (s.file && s.file.refreshedAt) bits.push(t('top.updated', { time: XD.i18n.dateTime(s.file.refreshedAt) }));
        var total = s.table.rows.length, shown = total;
        try { shown = s.model.filteredRowCount(); } catch (_) { shown = total; }
        bits.push(shown === total ? t('filter.rows', { n: XD.i18n.num(total), count: total }) : XD.i18n.num(shown) + ' ' + t('filter.rowsOf', { total: XD.i18n.num(total), count: total }));
        p.text(bits.join('  ·  '), pad, pad + 46, width - pad * 2, { size: 13, color: tk.muted });
      }
      var chain = Promise.resolve();
      snap.cards.forEach(function (c) {
        var moved = Object.assign({}, c, { x: c.x + ox, y: c.y + oy, bx: c.bx + ox, by: c.by + oy });
        chain = chain.then(function () { return drawCard(p, moved); });
      });
      return chain.then(function () {
        // Discreet, at the inline end of the bottom margin.
        p.text(t('brand.madeWith'), pad, height - (pad + footH) / 2, width - pad * 2, { size: onlyId ? 10 : 11, color: tk.muted, align: 'end' });
      });
    }).then(function () { return canvas; });
  };
  function savePNG(onlyId, name) {
    return D().busy(t('export.working'), t('export.png')).then(function () { return E.composePNG(onlyId); }).then(function (canvas) {
      return new Promise(function (resolve, reject) {
        if (canvas.toBlob) canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error('toBlob failed')); }, 'image/png');
        else reject(new Error('toBlob unsupported'));
      });
    }).then(function (blob) {
      D().idle();
      return D().download(blob, name + '.png').then(function (r) { return E.reportSaved(r, name + '.png', null); });
    }).catch(function (err) {
      D().idle();
      console.error('[Lawha] PNG export failed', err);
      D().toast({ kind: 'error', text: t('export.failed') });
      return false;
    });
  }
  E.downloadPNG = function () {
    var page = app().page();
    var multi = st().dash.pages.length > 1;
    return savePNG(null, baseName() + (multi && page ? ' - ' + D().safeFileName(page.name, 'page') : ''));
  };
  E.downloadVisualPNG = function (id) {
    var v = app().findVisual(id);
    return savePNG(id, D().safeFileName(v ? app().fields.title(v) : '', 'visual'));
  };

  /* ---------- (c) print ---------- */
  E.print = function () {
    D().closePopover();
    app().workspace.printMode(true); // browsers that fire beforeprint late still get a prepared page
    setTimeout(function () {
      try { window.print(); } catch (err) { console.error('[Lawha] print failed', err); }
      setTimeout(function () { app().workspace.printMode(false); }, 400);
    }, 60);
  };

  /* ---------- (d) spec JSON ---------- */
  E.downloadSpec = function () {
    var s = st();
    var doc = {
      app: 'lawha', version: 1, exportedAt: new Date().toISOString(),
      source: { fileName: s.file ? s.file.name : '', sheet: s.sheet, columns: s.table.columns.map(function (c) { return c.name; }) },
      dashboard: s.dash
    };
    var name = baseName() + '.lawha.json';
    return D().download(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), name)
      .then(function (r) { return E.reportSaved(r, name, null); });
  };
  // What a finished save says. r: D.download's outcome. In a browser ('unknown') only `browserText`, when given, is
  // shown, as before; in the desktop app nothing is said for a cancelled Save dialog, a failure is reported, and a
  // saved file is named with its folder. -> true when the file was (or may have been) saved.
  E.reportSaved = function (r, name, browserText) {
    var state = r && r.state;
    if (state === 'cancelled') return false;
    if (state === 'shared') return true;
    if (state === 'interrupted') { D().toast({ kind: 'error', text: t('export.failed') }); return false; }
    if (state === 'completed') {
      var file = String(r.file || '');
      var base = file ? file.replace(/^.*[\\/]/, '') : name;
      var where = t('export.savedTo', { name: base, folder: r.folder || '' });
      D().toast({ kind: 'success', duration: 12000, text: browserText ? browserText + ' ' + where : where });
      return true;
    }
    if (browserText) D().toast({ kind: 'success', duration: 9000, text: browserText });
    return true;
  };
  E.applySpec = function (doc) {
    var a = app(), s = st();
    var dash = doc && doc.dashboard && Array.isArray(doc.dashboard.pages) ? doc.dashboard : doc;
    if (!dash || !Array.isArray(dash.pages) || !dash.pages.length) throw new Error('not a Lawha design');
    dash = JSON.parse(JSON.stringify(dash));
    var res = a.data.rebind(dash, s.table);
    s.past.push(JSON.stringify(s.dash));
    s.future = [];
    s.dash = res.dashboard;
    s.dash.lang = s.lang; s.dash.theme = s.theme;
    if (!s.dash.palette) s.dash.palette = 'default';
    s.lost = res.lost;
    s.pageId = null; s.selected = null;
    a.afterChange({ full: true, panel: true });
    a.workspace.updateData(true);
    if (res.missing.length) D().toast({ kind: 'warning', text: t('update.missing', { n: res.missing.length }), list: res.missing, more: t('update.missingMore', { n: res.missing.length - 8 }) });
    else D().toast({ kind: 'success', text: t('export.specApplied') });
  };
  E.importSpec = function () {
    return D().chooseFile('.json,application/json').then(function (file) {
      if (!file) return;
      var read = file.text ? file.text() : new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result)); };
        fr.onerror = function () { reject(fr.error); };
        fr.readAsText(file);
      });
      return read.then(function (text) { E.applySpec(JSON.parse(text)); }).catch(function (err) {
        console.error('[Lawha] design import failed', err);
        D().toast({ kind: 'error', text: t('export.specBad') });
      });
    });
  };
})(globalThis.XD = globalThis.XD || {});
