// XD.app.insights: "What stands out" above the cards, the chart behind each finding, and "Explain the change".
// The findings themselves come from XD.insights and follow the filters.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var N = (app.insights = {});
  var ICON = { change: null, mover: 'swap', trend: null, odd: 'warning', peak: 'crown', leader: 'crown', pareto: 'layout', next: 'clockAhead', month: 'calendar', weekday: 'calendar', relation: 'swap', gaps: 'warning' };
  var cache = { key: null, list: [] }, timer = 0;

  function D() { return app.dom; }
  function st() { return app.state; }
  function t(k, v) { return app.t(k, v); }
  function h() { return app.dom.h.apply(null, arguments); }
  function opts() { return { lang: st().lang, digits: st().digits }; }
  function reader() { return st().embedded && st().viewer; }

  N.get = function () {
    var s = st();
    if (!s.model) return [];
    var key = [s.lang, s.digits, JSON.stringify(s.model.getFilters())].join('|');
    if (cache.model === s.model && cache.key === key) return cache.list;
    var list = [];
    try { list = XD.insights.build(s.model, opts()); } catch (err) { console.error('[Lawha] insights failed', err); }
    cache = { model: s.model, key: key, list: list };
    return list;
  };
  function glyph(it) { return D().icon(ICON[it.kind] || (it.tone === 'down' ? 'fall' : 'rise'), 16); }
  function note(it, onOpen) {
    return h('button.note', { type: 'button', class: 'is-' + it.tone, disabled: !it.visual, title: it.visual ? t('insights.open') : null, on: { click: function () { if (onOpen) onOpen(); N.show(it); } } }, [
      h('span.note-ico', { 'aria-hidden': 'true' }, glyph(it)),
      h('span.note-main', null, [h('strong.note-title', { text: it.title }), h('span.note-text', { text: it.text })])
    ]);
  }

  /* ---------- the strip above the cards ---------- */
  N.hidden = function () { return !!XD.store.getSettings().insightsHidden; };
  N.toggle = function () { XD.store.setSettings({ insightsHidden: !N.hidden() }); N.refresh(true); if (app.workspace.renderTabs) app.workspace.renderTabs(); };
  // Worked out after the cards are on screen, so opening a file or a filter click never waits for it.
  N.refresh = function (now) {
    clearTimeout(timer);
    timer = setTimeout(draw, now ? 0 : 160);
  };
  function draw() {
    var el = app.workspace.el && app.workspace.el.insights, s = st();
    if (!el || s.screen !== 'workspace') return;
    if (N.hidden() || s.edit || !s.model) { el.hidden = true; D().clear(el); el._sig = ''; return; }
    var list = N.get().slice(0, 6), sig = s.lang + JSON.stringify(list.map(function (x) { return x.title + x.text; }));
    if (el._sig === sig && !el.hidden) return;
    el._sig = sig;
    var keep = el.querySelector('.notes-row'), left = keep ? keep.scrollLeft : 0;
    el.hidden = false;
    D().clear(el);
    var row = h('div.notes-row', { tabIndex: -1 }, list.length ? list.map(function (it) { return note(it); }) : h('p.notes-none', { text: t('insights.none') }));
    D().add(el, [
      h('div.notes-head', null, [D().icon('bulb', 18), h('h2', { text: t('insights.title') }), D().btn({ label: t('insights.hide'), icon: 'close', iconOnly: true, kind: 'quiet', class: 'notes-hide', onClick: N.toggle })]),
      row
    ]);
    row.scrollLeft = left;
  }
  // Every finding, as a list (the phone's Insights sheet, or "summary" typed as a question).
  N.list = function (onOpen) {
    var list = N.get();
    return h('div.notes-list', null, list.length ? list.map(function (it) { return note(it, onOpen); }) : h('p.notes-none', { text: t('insights.none') }));
  };
  N.openList = function () {
    var dlg = null;
    D().dialog({ title: t('insights.title'), className: 'dialog--sheet', body: N.list(function () { if (dlg) dlg.click(); }), actions: [{ label: t('common.close'), value: null }], dismissValue: null, onOpen: function (b) { dlg = b.querySelector('.dialog-foot button'); } });
  };

  /* ---------- the chart behind a finding ---------- */
  function chartIn(frame, v, res, more) {
    try { return XD.viz.render(frame, Object.assign({ id: 'note' }, v), res || st().model.query(v, opts()), app.ctxPlain(v, more)); } catch (err) { console.error('[Lawha] chart failed', err); return null; }
  }
  N.show = function (it) {
    var frame = h('div.sheet-chart'), actions = [];
    if (!reader()) actions.push({ label: t('ask.add'), value: 'add', kind: 'ghost', icon: 'plus' });
    actions.push({ label: t('common.close'), value: null, kind: 'primary' });
    var handle = null;
    D().dialog({
      title: it.title, text: it.text, className: 'dialog--sheet dialog--chart', body: frame, actions: actions, dismissValue: null,
      onOpen: function () { requestAnimationFrame(function () { handle = chartIn(frame, it.visual); }); }
    }).then(function (v) {
      if (handle) handle.dispose();
      if (v === 'add') app.ask.addVisual(it.visual);
    });
  };

  /* ---------- explain a change ---------- */
  N.canExplain = function (v) {
    if (!v || !XD.autodash.profile(st().table).time) return false;
    var m = (v.measures || [])[0];
    return !!m && (m.field === '*' || m.agg === 'sum' || m.agg === 'count');
  };
  N.explainBody = function (visual, onDone) {
    var ex = null, wrap = h('div.explain');
    try { ex = XD.insights.explain(st().model, visual, opts()); } catch (err) { console.error('[Lawha] explain failed', err); }
    if (!ex) { wrap.appendChild(h('p.ask-answer', { text: t('insights.noExplain') })); return wrap; }
    var name = XD.autodash.measureTitle(ex.measure, st().lang), num = function (x, sign) {
      return '\u2068' + (sign ? (x < 0 ? '\u2212' : '+') : '') + XD.format.compact(sign ? Math.abs(x) : x, st().lang, { digits: st().digits, format: ex.format && ex.format.kind !== 'integer' ? ex.format : null, precise: true }) + '\u2069';
    };
    wrap.appendChild(h('h2.ask-answer', { text: t('insights.explainTitle', { m: '\u2068' + name + '\u2069' }) }));
    if (!ex.delta || !ex.dims.length) { wrap.appendChild(h('p.explain-text', { text: t('insights.noChange') })); return wrap; }
    wrap.appendChild(h('p.explain-text', { text: t('insights.explainText', { a: num(ex.from), b: num(ex.to), t0: '\u2068' + ex.t0 + '\u2069', t1: '\u2068' + ex.t1 + '\u2069', d: num(ex.delta, true) + (ex.pct != null ? ' (' + '\u2068' + (ex.pct < 0 ? '\u2212' : '+') + XD.format.percent(Math.abs(ex.pct), Math.abs(ex.pct) < 0.1 ? 1 : 0, st().lang, st().digits) + '\u2069' + ')' : '') }) }));
    var frame = h('div.sheet-chart'), tabs = h('div.seg', { role: 'group', 'aria-label': t('insights.by') });
    function pick(i) {
      Array.prototype.forEach.call(tabs.children, function (b, q) { b.classList.toggle('is-on', q === i); b.setAttribute('aria-pressed', String(q === i)); });
      var v = { type: 'waterfall', dimension: ex.dims[i].field, measures: [ex.measure] };
      chartIn(frame, v, XD.insights.steps(ex, i, st().lang, D().phone() ? 4 : 6));
    }
    ex.dims.slice(0, 5).forEach(function (d, i) { tabs.appendChild(h('button.seg-btn', { type: 'button', on: { click: function () { pick(i); } } }, h('bdi', { text: d.field }))); });
    D().add(wrap, [h('div.explain-by', null, [h('span.ask-read-label', { text: t('insights.by') }), tabs]), frame]);
    requestAnimationFrame(function () { pick(0); });
    void onDone;
    return wrap;
  };
  N.explain = function (visual) {
    D().dialog({ title: '', className: 'dialog--sheet dialog--chart', body: N.explainBody(visual), actions: [{ label: t('common.close'), value: null, kind: 'primary' }], dismissValue: null });
  };
})(globalThis.XD = globalThis.XD || {});
