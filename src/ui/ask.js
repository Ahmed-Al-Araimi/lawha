// XD.app.ask: the questions box. Reads a question while it is typed, shows the answer as a sentence and a chart,
// says how it was read, and can put the chart on the page or turn it into filters. All matching is XD.ask.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var K = (app.ask = {});
  var box = null;

  function D() { return app.dom; }
  function st() { return app.state; }
  function t(k, v) { return app.t(k, v); }
  function h() { return app.dom.h.apply(null, arguments); }
  function opts() { return { lang: st().lang, digits: st().digits }; }

  // The field in the page head that opens the box.
  K.trigger = function () {
    return h('button.askbar', { type: 'button', 'aria-haspopup': 'dialog', 'aria-keyshortcuts': 'Control+K', on: { click: function () { K.open(); } } }, [
      D().icon('search'), h('span.askbar-text', { text: t('ask.open') }), h('kbd.askbar-key', { text: '/', 'aria-hidden': 'true' })
    ]);
  };

  // A figure on its own says more with its history under it.
  K.dress = function (v) {
    if (v.type !== 'kpi' || v.dimension) return v;
    var prof = XD.autodash.profile(st().table), time = prof.time;
    if (!time || prof.entity) return v;
    return Object.assign({}, v, { dimension: time.name, dateGrain: time.grain === 'year' || time.grain === 'quarter' ? time.grain : 'month', sort: { by: 'label', dir: 'asc' } });
  };

  // Adds a visual made elsewhere (an answer, an insight) to the page and shows where it went.
  K.addVisual = function (v, title) {
    var id = D().uid('v'), size = { kpi: [4, 2], gauge: [4, 4], table: [12, 5], matrix: [12, 5], donut: [5, 4], heatmap: [12, 4], race: [8, 5], sankey: [8, 5], area: [8, 4], line: [8, 4] }[v.type] || [6, 4];
    app.change(function () {
      var page = app.page(), items = page.visuals.map(function (x) { return app.grid.sane(x.layout); });
      var made = Object.assign({ id: id, title: '', dateGrain: null, series: null, topN: null, others: true, stacked: false, showLabels: false, sort: { by: 'value', dir: 'desc' } }, JSON.parse(JSON.stringify(v)), { id: id });
      if (title) made.title = title;
      delete made._bottom;
      made.layout = app.grid.findSlot(items, size[0], size[1]);
      page.visuals.push(made);
    });
    var c = app.workspace.cards[id];
    if (c) {
      c.el.scrollIntoView({ block: 'center', behavior: D().reducedMotion() ? 'auto' : 'smooth' });
      c.el.classList.add('is-new');
      setTimeout(function () { c.el.classList.remove('is-new'); }, 2400);
    }
    D().toast({ kind: 'success', text: t('ask.added', { page: app.page().name }), action: { label: t('top.undo'), onClick: app.undo } });
    return id;
  };

  K.close = function () { if (box) box.close(); };
  K.open = function (question) {
    if (st().screen !== 'workspace' || !st().model) return;
    if (box) { box.input.focus(); return; }
    D().closePopover();
    var prev = document.activeElement;
    var input = h('input.ask-input', { type: 'text', placeholder: t('ask.placeholder'), 'aria-label': t('ask.open'), dir: 'auto', autocomplete: 'off', spellcheck: false, maxLength: 200, enterKeyHint: 'search' });
    var clear = D().btn({ label: t('ask.clear'), icon: 'close', iconOnly: true, kind: 'quiet', onClick: function () { if (!input.value) { box.close(); return; } input.value = ''; draw(); input.focus(); } });
    var body = h('div.ask-body', { 'aria-live': 'polite' });
    var panel = h('div.ask-panel', { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('ask.open') }, [
      h('form.ask-form', { on: { submit: function (e) { e.preventDefault(); draw.flush(); input.blur(); } } }, [D().icon('search', 18), input, clear]),
      body,
      h('p.ask-foot', null, [D().icon('shield', 14), h('span', { text: t('ask.local') })])
    ]);
    var back = h('div.backdrop.ask-back', { on: { pointerdown: function (e) { if (e.target === back) box.close(); } } }, panel);
    var chart = null;
    function wipe() { if (chart) { try { chart.dispose(); } catch (_) { /* gone */ } chart = null; } D().clear(body); }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (input.value && document.activeElement === input) { input.value = ''; draw.flush(); show(); return; } box.close(); return; }
      if (e.key !== 'Tab') return;
      var f = Array.prototype.filter.call(panel.querySelectorAll('button:not([disabled]), input, [tabindex="0"]'), function (x) { return x.offsetParent; });
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
    function use(q) { input.value = q; show(); }

    function suggestions() {
      var list = [];
      try { list = XD.ask.suggest(st().model, st().lang); } catch (err) { console.warn('[Lawha] suggestions failed', err); }
      return h('div.ask-try', null, [h('h2.ask-label', { text: t('ask.try') }), h('ul.ask-list', null, list.map(function (q) {
        return h('li', null, h('button.ask-q', { type: 'button', dir: 'auto', on: { click: function () { use(q); } } }, [h('span', { text: XD.format.localizeDigits(q, st().digits) }), D().icon(D().isRTL() ? 'prev' : 'next', 14)]));
      }))]);
    }
    function show() {
      wipe();
      var q = input.value.trim();
      if (!q) { body.appendChild(suggestions()); return; }
      var r;
      try { r = XD.ask.run(q, st().model, opts()); } catch (err) { console.error('[Lawha] question failed', err); r = { ok: false, unused: [] }; }
      if (!r.ok) {
        var names = app.fields.columns().slice(0, 14).map(function (c) { return '\u2068' + c.name + '\u2069'; }).join(t('common.listSep'));
        D().add(body, [h('div.ask-miss', null, [h('h2.ask-answer', { text: t('ask.unknownTitle') }), h('p', { text: t('ask.unknownText', { cols: names }) })]), suggestions()]);
        return;
      }
      if (r.intent === 'insights') { body.appendChild(app.insights.list(function () { box.close(); })); return; }
      if (r.intent === 'why') { body.appendChild(app.insights.explainBody(r.visual, function () { box.close(); })); notes(r); return; }
      body.appendChild(h('p.ask-answer', { text: r.answer }));
      notes(r);
      if (r.empty) return;
      var v = K.dress(r.visual), res = v === r.visual ? r.result : st().model.query(v, opts());
      var frame = h('div.ask-chart', { class: 'ask-chart--' + v.type });
      body.appendChild(frame);
      try { chart = XD.viz.render(frame, Object.assign({ id: 'ask' }, v, v.type === 'kpi' ? { title: app.fields.title(v) } : null), res, app.ctxPlain(v)); } catch (err2) { console.error('[Lawha] answer chart failed', err2); }
      var acts = h('div.ask-actions');
      if (!(st().embedded && st().viewer)) acts.appendChild(D().btn({ label: t('ask.add'), icon: 'plus', kind: 'primary', onClick: function () { box.close(false); K.addVisual(v); } }));
      var fl = (r.visual.filters || []).filter(function (f) { return f.kind === 'range' || !(f.values || []).some(function (x) { return x && typeof x === 'object'; }); });
      if (fl.length && fl.length === (r.visual.filters || []).length) acts.appendChild(D().btn({ label: t('ask.filter'), icon: 'filter', onClick: function () { box.close(false); app.slicers.applyAll(fl); } }));
      if (acts.firstChild) body.appendChild(acts);
    }
    function notes(r) {
      var chips = h('div.ask-read', null, [h('span.ask-read-label', { text: t('ask.read') })].concat((r.understood || []).map(function (u) { return h('span.ask-chip', { class: 'is-' + u.kind }, h('bdi', { text: u.text })); })));
      if ((r.understood || []).length) body.appendChild(chips);
      if ((r.unused || []).length) body.appendChild(h('p.ask-unused', { text: t('ask.unused', { words: r.unused.map(function (w) { return '\u2068' + w + '\u2069'; }).join(t('common.listSep')) }) }));
      if (Object.keys(st().model.getFilters()).length) body.appendChild(h('p.ask-note', { text: t('ask.filtersOn') }));
    }
    var draw = D().debounce(show, st().table.rows.length > 50000 ? 420 : 180);
    input.addEventListener('input', draw);
    var closed = false;
    box = {
      input: input,
      close: function (refocus) {
        if (closed) return;
        closed = true;
        draw.cancel(); wipe();
        document.removeEventListener('keydown', onKey, true);
        back.remove(); box = null;
        if (refocus !== false && prev && document.body.contains(prev) && prev.focus) prev.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onKey, true);
    D().layer().appendChild(back);
    if (typeof question === 'string') input.value = question;
    show();
    input.focus();
  };
})(globalThis.XD = globalThis.XD || {});
