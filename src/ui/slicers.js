// XD.app.slicers: the slicer bar. List / dropdown (with search), date range and number range slicers,
// chips for active cross-filters, the filtered row count and "clear all".
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var S = (app.slicers = {});
  var DAY = 86400000;
  var INLINE_MAX = 6;
  var RENDER_MAX = 250;
  var bar = null;

  function D() { return app.dom; }
  function st() { return app.state; }
  function t(k, v) { return app.t(k, v); }
  function h() { return app.dom.h.apply(null, arguments); }

  function keyOf(sl) { return 's:' + sl.id; }
  function current(sl) { return st().slicerState[sl.id] || null; }
  function apply(sl, filter) {
    var s = st();
    try {
      if (!filter) { delete s.slicerState[sl.id]; s.model.clearFilter(keyOf(sl)); }
      else { s.slicerState[sl.id] = filter; s.model.setFilter(keyOf(sl), filter); }
    } catch (err) { console.warn('[Lawha] slicer filter failed', err); }
  }
  function values(sl) {
    try {
      // Every member of the column, whatever the other filters leave of it: an option that currently matches
      // no row is shown dimmed instead of vanishing, and the order never follows the filtered counts.
      var list = st().model.distinctValues(sl.field, { ignoreKeys: [keyOf(sl)], includeZero: true, lang: st().lang, digits: st().digits });
      list = Array.isArray(list) ? list : [];
      var order = app.fieldOrder(sl.field);
      if (order) {
        list = list.map(function (it, i) { var p = order.index.get(app.memberKey(it.value)); return { it: it, i: i, p: p === undefined ? 1e9 : p }; })
          .sort(function (a, b) { return a.p - b.p || a.i - b.i; }).map(function (x) { return x.it; });
      }
      return list;
    } catch (err) { console.warn('[Lawha] distinctValues failed', err); return []; }
  }
  function labelOf(item, col) {
    return item.value != null && typeof item.label === 'string' && item.label ? item.label : app.fields.format(item.value, col);
  }
  function same(a, b) { return a === b || (a == null && b == null) || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b)); }
  function has(list, v) { for (var i = 0; i < list.length; i++) if (same(list[i], v)) return true; return false; }

  S.defaultKind = function (col) {
    if (!col) return 'dropdown';
    if (col.type === 'date') return 'dateRange';
    if (col.type === 'number' && col.role !== 'dimension' && (col.distinct || 99) > 12) return 'numberRange';
    return (col.distinct || 99) <= INLINE_MAX ? 'list' : 'dropdown';
  };

  function summary(sl, col) {
    var f = current(sl);
    if (!f) return t('slicer.all');
    if (f.kind === 'range') {
      var a = f.min == null ? '…' : app.fields.format(col && col.type === 'date' ? f.min : f.min, col);
      var b = f.max == null ? '…' : app.fields.format(f.maxExclusive && col && col.type === 'date' ? f.max - 86400000 : f.max, col);
      return a + ' – ' + b;
    }
    var vals = f.values || [];
    if (vals.length === 1) return app.fields.format(vals[0], col);
    return t('slicer.nSelected', { n: XD.i18n.num(vals.length) });
  }

  /* ---------- bar ---------- */
  S.render = function (el) {
    if (el) bar = el;
    if (!bar || !st().dash) return;
    var s = st();
    var focusKey = bar.contains(document.activeElement) ? document.activeElement.getAttribute('data-fk') : null;
    var keepScroll = bar.firstChild && bar.firstChild.classList && bar.firstChild.classList.contains('slicers') ? bar.firstChild.scrollLeft : 0;
    D().clear(bar);
    var list = h('div.slicers');
    s.dash.slicers.forEach(function (sl) { list.appendChild(control(sl)); });
    if (!s.dash.slicers.length && s.edit) list.appendChild(h('span.slicers-hint', { text: t('slicer.none') }));
    var any = chips(list);
    bar.appendChild(list);
    bar.appendChild(side(any));
    bar.appendChild(D().btn({ label: t('nav.done'), kind: 'primary', class: 'slicer-done', onClick: function () { app.mobile.filters(false); } }));
    // The bar keeps one line and one height: a filter chip appearing never pushes the charts down
    // from under the pointer. What does not fit scrolls sideways (wheel, drag, keyboard focus).
    bar.hidden = false;
    list.scrollLeft = keepScroll;
    var fade = function () {
      var max = list.scrollWidth - list.clientWidth, x = Math.abs(list.scrollLeft);
      bar.classList.toggle('has-more-start', max > 2 && x > 2);
      bar.classList.toggle('has-more-end', max > 2 && x < max - 2);
    };
    list.addEventListener('scroll', fade, { passive: true });
    list.addEventListener('wheel', function (e) {
      if (list.scrollWidth <= list.clientWidth + 2 || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      var before = list.scrollLeft;
      list.scrollLeft += (D().isRTL() ? -1 : 1) * e.deltaY;
      if (list.scrollLeft !== before) e.preventDefault(); // at either end the wheel goes back to the page
    }, { passive: false });
    fade();
    if (focusKey) {
      var again = bar.querySelector('[data-fk="' + focusKey.replace(/["\\]/g, '\\$&') + '"]');
      if (again) again.focus();
    }
  };
  S.refresh = function () { S.render(); };
  // Turns filters into slicer choices, adding a slicer for a column that has none. (The questions box uses it.)
  S.applyAll = function (filters) {
    var s = st(), fresh = filters.filter(function (f) { return !s.dash.slicers.some(function (sl) { return sl.field === f.field; }); });
    if (fresh.length) app.change(function (d) { fresh.forEach(function (f) { d.slicers.push({ id: D().uid('s'), field: f.field, kind: S.defaultKind(app.fields.column(f.field)) }); }); });
    filters.forEach(function (f) {
      var sl = s.dash.slicers.filter(function (x) { return x.field === f.field; })[0];
      if (!sl) return;
      var col = app.fields.column(f.field), g = Object.assign({}, f);
      if (g.kind === 'range' && g.maxExclusive && col && col.type === 'date') { g.max -= 86400000; if (col.max > g.max) g.max += 86399999; delete g.maxExclusive; }
      apply(sl, g);
    });
  };

  // Chips for the cross-filters made by clicking charts. -> true when any filter (chip or slicer) is active
  function chips(box) {
    var s = st();
    var any = Object.keys(s.slicerState).length > 0;
    Object.keys(s.selections).forEach(function (id) {
      var v = app.findVisual(id);
      if (!v) return;
      any = true;
      var keys = s.selections[id];
      var card = app.workspace.cards[id];
      var labels = keys.map(function (k) {
        var r = card && card.result;
        if (r && Array.isArray(r.keys)) for (var i = 0; i < r.keys.length; i++) if (same(r.keys[i], k)) return String(r.categories[i]);
        return typeof k === 'object' ? '…' : app.fields.format(k, app.fields.column(v.dimension));
      });
      var text = labels.length > 2 ? labels.slice(0, 2).join(t('common.listSep')) + ' +' + XD.i18n.num(labels.length - 2) : labels.join(t('common.listSep'));
      box.appendChild(h('span.chip', { title: app.fields.title(v) }, [
        h('span.chip-field', null, h('bdi', { text: v.dimension })),
        h('span.chip-value', null, h('bdi', { text: text })),
        h('button.chip-x', { type: 'button', 'aria-label': t('filter.remove', { name: v.dimension }), 'data-fk': 'chip:' + id, on: { click: function () { app.crossFilter(id, null); } } }, D().icon('close', 12))
      ]));
    });
    return any;
  }
  function side(any) {
    var s = st();
    var box = h('div.slicer-side');
    var total = s.table.rows.length, shown = total;
    try { shown = s.model.filteredRowCount(); } catch (_) { shown = total; }
    box.appendChild(h('span.rowcount', { 'aria-live': 'polite' }, shown === total
      ? t('filter.rows', { n: XD.i18n.num(total), count: total })
      : [h('strong', { text: XD.i18n.num(shown) }), ' ' + t('filter.rowsOf', { total: XD.i18n.num(total), count: total })]));
    if (any) box.appendChild(D().btn({ label: t('filter.clearAll'), kind: 'quiet', class: 'btn--link', onClick: function () { app.clearFilters(); } }));
    return box;
  }

  function control(sl) {
    var s = st();
    var col = app.fields.column(sl.field);
    var wrap = h('div.slicer', { class: current(sl) ? 'is-active' : '' });
    if (!col) {
      wrap.classList.add('is-missing');
      wrap.appendChild(h('span.slicer-btn', { title: t('slicer.missing', { name: sl.field }) }, [D().icon('warning', 14), h('span.slicer-name', null, h('bdi', { text: sl.field }))]));
      wrap.appendChild(removeBtn(sl));
      return wrap;
    }
    var kind = sl.kind || S.defaultKind(col);
    var vals = kind === 'list' ? values(sl) : null;
    if (kind === 'list' && vals.length <= INLINE_MAX && vals.length > 0) {
      var f = current(sl);
      var chosen = f && f.kind === 'in' ? f.values : [];
      wrap.classList.add('slicer--inline');
      wrap.appendChild(h('span.slicer-name', null, h('bdi', { text: sl.field })));
      var group = h('div.seg', { role: 'group', 'aria-label': sl.field });
      vals.forEach(function (item, i) {
        var on = has(chosen, item.value);
        group.appendChild(h('button.seg-btn', {
          type: 'button', 'aria-pressed': String(on), class: (on ? 'is-on' : '') + (!item.count && !on ? ' is-zero' : ''), dir: 'auto', 'data-fk': sl.id + ':' + i,
          text: labelOf(item, col),
          on: { click: function (e) {
            var next = on ? chosen.filter(function (v) { return !same(v, item.value); }) : ((e.ctrlKey || e.metaKey || e.shiftKey || chosen.length) ? chosen.concat([item.value]) : [item.value]);
            apply(sl, next.length && next.length < vals.length ? { field: sl.field, kind: 'in', values: next } : null);
          } }
        }));
      });
      wrap.appendChild(group);
    } else {
      var btn = h('button.slicer-btn', {
        type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'data-fk': sl.id,
        on: { click: function () { openPopover(sl, col, kind, btn); } }
      }, [
        h('span.slicer-name', null, h('bdi', { text: sl.field })),
        h('span.slicer-value', null, h('bdi', { text: summary(sl, col) })),
        D().icon('chevronDown', 12)
      ]);
      wrap.appendChild(btn);
    }
    if (s.edit) {
      var more = D().btn({ label: t('slicer.options', { name: sl.field }), icon: 'more', iconOnly: true, kind: 'quiet', class: 'slicer-more', onClick: function () { optionsMenu(sl, col, more); } });
      wrap.appendChild(more);
    }
    return wrap;
  }
  function removeBtn(sl) {
    return D().btn({ label: t('slicer.remove', { name: sl.field }), icon: 'close', iconOnly: true, kind: 'quiet', class: 'slicer-more', onClick: function () { remove(sl); } });
  }
  function remove(sl) {
    app.change(function (d) { d.slicers = d.slicers.filter(function (x) { return x.id !== sl.id; }); });
  }
  function optionsMenu(sl, col, anchor) {
    var kind = sl.kind || S.defaultKind(col);
    var kinds = col.type === 'date' ? ['dateRange', 'dropdown'] : col.type === 'number' ? ['numberRange', 'dropdown', 'list'] : ['list', 'dropdown'];
    var items = [{ heading: t('slicer.style') }];
    kinds.forEach(function (k) {
      items.push({ label: t('slicer.kind.' + k), checked: kind === k, onSelect: function () {
        apply(sl, null);
        app.change(function (d) { d.slicers.forEach(function (x) { if (x.id === sl.id) x.kind = k; }); });
      } });
    });
    items.push({ sep: true }, { label: t('slicer.removeShort'), icon: 'trash', danger: true, onSelect: function () { remove(sl); } });
    D().menu(anchor, items);
  }

  // Edit mode: choose a column to add as a slicer.
  S.pickField = function (anchor) {
    var s = st();
    var used = {};
    s.dash.slicers.forEach(function (sl) { used[sl.field] = true; });
    var cols = app.fields.columns().filter(function (c) { return !used[c.name] && c.role !== 'id' && c.type !== 'text'; });
    if (!cols.length) cols = app.fields.columns().filter(function (c) { return !used[c.name]; });
    if (!cols.length) { D().toast({ text: t('slicer.allUsed') }); return; }
    D().menu(anchor, [{ heading: t('slicer.pickField') }].concat(cols.map(function (c) {
      return { label: c.name, icon: app.fields.typeIcon(c), onSelect: function () {
        app.change(function (d) { d.slicers.push({ id: D().uid('s'), field: c.name, kind: S.defaultKind(c) }); });
      } };
    })));
  };

  /* ---------- popovers ---------- */
  function openPopover(sl, col, kind, anchor) {
    var body = kind === 'dateRange' && col.type === 'date' ? dateBody(sl, col)
      : kind === 'numberRange' && col.type === 'number' ? numberBody(sl, col)
      : listBody(sl, col);
    D().popover(anchor, body, { label: sl.field, className: 'pop--slicer' });
  }

  function listBody(sl, col) {
    var all = values(sl);
    var f = current(sl);
    var chosen = f && f.kind === 'in' ? f.values.slice() : [];
    var query = '';
    var listEl = h('div.optlist', { role: 'group', 'aria-label': sl.field });
    var note = h('p.pop-note', { hidden: true });
    function commit() {
      apply(sl, chosen.length && chosen.length < all.length ? { field: sl.field, kind: 'in', values: chosen.slice() } : (chosen.length === all.length ? null : null));
    }
    function visible() {
      if (!query) return all;
      var q = query.toLowerCase();
      var qn = app.has('parse.normalizeDigits') ? XD.parse.normalizeDigits(q) : q;
      return all.filter(function (item) {
        var label = labelOf(item, col).toLowerCase();
        return label.indexOf(q) !== -1 || label.indexOf(qn) !== -1 || String(item.value).toLowerCase().indexOf(qn) !== -1;
      });
    }
    function draw() {
      D().clear(listEl);
      var vis = visible();
      vis.slice(0, RENDER_MAX).forEach(function (item) {
        var input = h('input', { type: 'checkbox', checked: has(chosen, item.value), on: { change: function () {
          if (input.checked) { if (!has(chosen, item.value)) chosen.push(item.value); }
          else chosen = chosen.filter(function (v) { return !same(v, item.value); });
          commit();
        } } });
        listEl.appendChild(h('label.opt', { class: item.count ? '' : 'is-zero' }, [input, h('span.opt-label', null, h('bdi', { text: labelOf(item, col) })), h('span.opt-count', { text: XD.i18n.num(item.count || 0) })]));
      });
      if (!vis.length) listEl.appendChild(h('p.pop-empty', { text: query ? t('slicer.noMatch', { q: query }) : t('slicer.noValues') }));
      note.hidden = vis.length <= RENDER_MAX;
      note.textContent = t('slicer.tooMany', { shown: XD.i18n.num(RENDER_MAX), total: XD.i18n.num(vis.length) });
    }
    var search = h('input.input', { type: 'search', placeholder: t('slicer.search'), 'aria-label': t('slicer.search'), on: { input: function () { query = search.value.trim(); draw(); } } });
    draw();
    return h('div.slicer-pop', null, [
      h('div.pop-head', null, [h('strong', { text: sl.field, dir: 'auto' }), h('span.pop-sub', { text: XD.i18n.count('values', all.length) })]),
      all.length > 8 ? h('div.pop-search', null, [D().icon('search', 14), search]) : null,
      listEl, note,
      h('div.pop-foot', null, [
        D().btn({ label: t('slicer.selectShown'), kind: 'quiet', onClick: function () {
          visible().forEach(function (item) { if (!has(chosen, item.value)) chosen.push(item.value); });
          commit(); draw();
        } }),
        D().btn({ label: t('slicer.clear'), kind: 'quiet', onClick: function () { chosen = []; commit(); draw(); } })
      ])
    ]);
  }

  function iso(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function parseIso(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function dateBody(sl, col) {
    var lo = typeof col.min === 'number' ? col.min : null;
    var hi = typeof col.max === 'number' ? col.max : null;
    var f = current(sl);
    var from = h('input.input', { type: 'date', min: lo != null ? iso(lo) : null, max: hi != null ? iso(hi) : null, value: f && f.min != null ? iso(f.min) : '' });
    var to = h('input.input', { type: 'date', min: lo != null ? iso(lo) : null, max: hi != null ? iso(hi) : null, value: f && f.max != null ? iso(f.max) : '' });
    function commit() {
      var a = parseIso(from.value), b = parseIso(to.value);
      if (a != null && b != null && a > b) { var tmp = a; a = b; b = tmp; }
      if (a == null && b == null) return apply(sl, null);
      // The end day is included whole, whichever way the engine treats the upper bound.
      apply(sl, { field: sl.field, kind: 'range', min: a == null ? lo : a, max: b == null ? (hi == null ? null : hi + DAY - 1) : b + DAY - 1 });
    }
    from.addEventListener('change', commit);
    to.addEventListener('change', commit);
    function preset(label, a, b) {
      return h('button.preset', { type: 'button', text: label, on: { click: function () {
        from.value = a == null ? '' : iso(Math.max(a, lo == null ? a : lo));
        to.value = b == null ? '' : iso(b);
        commit();
      } } });
    }
    var presets = [preset(t('slicer.allDates'), null, null)];
    if (hi != null) {
      var end = new Date(hi);
      var y = end.getUTCFullYear(), m = end.getUTCMonth();
      presets.push(preset(t('slicer.lastN', { n: 30 }), hi - 29 * DAY, hi));
      presets.push(preset(t('slicer.lastN', { n: 90 }), hi - 89 * DAY, hi));
      presets.push(preset(t('slicer.thisMonth', { m: XD.i18n.monthYear(hi) }), Date.UTC(y, m, 1), hi));
      presets.push(preset(t('slicer.year', { y: XD.i18n.plain(y) }), Date.UTC(y, 0, 1), hi));
      if (lo != null && new Date(lo).getUTCFullYear() < y) presets.push(preset(t('slicer.year', { y: XD.i18n.plain(y - 1) }), Date.UTC(y - 1, 0, 1), Date.UTC(y - 1, 11, 31)));
    }
    return h('div.slicer-pop', null, [
      h('div.pop-head', null, [h('strong', { text: sl.field, dir: 'auto' }), lo != null && hi != null ? h('span.pop-sub', { text: app.fields.format(lo, col) + ' – ' + app.fields.format(hi, col) }) : null]),
      h('div.range-row', null, [D().field(t('slicer.from'), from), D().field(t('slicer.to'), to)]),
      h('div.presets', null, presets)
    ]);
  }

  function numberBody(sl, col) {
    var lo = typeof col.min === 'number' ? col.min : 0;
    var hi = typeof col.max === 'number' ? col.max : 0;
    if (hi < lo) { var sw = lo; lo = hi; hi = sw; }
    var span = hi - lo;
    var step = span <= 0 ? 1 : (lo % 1 === 0 && hi % 1 === 0 && span >= 100) ? Math.max(1, Math.round(span / 200)) : span / 200;
    var f = current(sl);
    var a = f && f.min != null ? f.min : lo, b = f && f.max != null ? f.max : hi;
    var minIn = h('input.input', { type: 'text', value: tidy(a), inputMode: 'decimal', dir: 'ltr', autocomplete: 'off', spellcheck: false });
    var maxIn = h('input.input', { type: 'text', value: tidy(b), inputMode: 'decimal', dir: 'ltr', autocomplete: 'off', spellcheck: false });
    var r1 = h('input.range', { type: 'range', min: lo, max: hi, step: step, value: a, 'aria-label': t('slicer.min') });
    var r2 = h('input.range', { type: 'range', min: lo, max: hi, step: step, value: b, 'aria-label': t('slicer.max') });
    var track = h('div.dual', { dir: 'ltr' }, [h('div.dual-fill'), r1, r2]);
    function tidy(v) { return app.numText(Math.round(v * 1000) / 1000); }
    function paint() {
      var p1 = span ? (a - lo) / span * 100 : 0, p2 = span ? (b - lo) / span * 100 : 100;
      track.style.setProperty('--from', p1 + '%');
      track.style.setProperty('--to', p2 + '%');
    }
    function commit() {
      if (a > b) { var tmp = a; a = b; b = tmp; }
      paint();
      apply(sl, a <= lo && b >= hi ? null : { field: sl.field, kind: 'range', min: a, max: b });
    }
    var lazy = D().debounce(commit, 120);
    r1.addEventListener('input', function () { a = Math.min(+r1.value, b); r1.value = a; minIn.value = tidy(a); paint(); lazy(); });
    r2.addEventListener('input', function () { b = Math.max(+r2.value, a); r2.value = b; maxIn.value = tidy(b); paint(); lazy(); });
    minIn.addEventListener('change', function () { var v = app.numParse(minIn.value); a = isFinite(v) ? v : lo; r1.value = a; minIn.value = tidy(a); commit(); });
    maxIn.addEventListener('change', function () { var v = app.numParse(maxIn.value); b = isFinite(v) ? v : hi; r2.value = b; maxIn.value = tidy(b); commit(); });
    paint();
    return h('div.slicer-pop', null, [
      h('div.pop-head', null, [h('strong', { text: sl.field, dir: 'auto' }), h('span.pop-sub', { text: app.fields.format(lo, col) + ' – ' + app.fields.format(hi, col) })]),
      track,
      h('div.range-row', null, [D().field(t('slicer.min'), minIn), D().field(t('slicer.max'), maxIn)]),
      h('div.pop-foot', null, [D().btn({ label: t('slicer.clear'), kind: 'quiet', onClick: function () {
        a = lo; b = hi; r1.value = a; r2.value = b; minIn.value = tidy(a); maxIn.value = tidy(b); commit();
      } })])
    ]);
  }
})(globalThis.XD = globalThis.XD || {});
