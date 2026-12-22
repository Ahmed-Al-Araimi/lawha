// XD.app.present: the dashboard as slides. A cover with the figures, then one chart at a time with a sentence that
// says what it shows. Keys, swipes and buttons move; it can also run by itself.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var P = (app.present = {});
  var live = null;

  function D() { return app.dom; }
  function st() { return app.state; }
  function t(k, v) { return app.t(k, v); }
  function h() { return app.dom.h.apply(null, arguments); }

  function caption(v) {
    var o = { lang: st().lang, digits: st().digits };
    try {
      // a finding about the same fields says more than the plain reading of the chart
      var hit = app.insights.get().filter(function (it) {
        var x = it.visual;
        return x && x.dimension === v.dimension && (x.series || null) === (v.series || null) && (v.measures || [])[0] && x.measures[0].field === v.measures[0].field && x.measures[0].agg === v.measures[0].agg;
      })[0];
      if (hit) return hit.title + '. ' + hit.text;
      if (v.type === 'table' && !v.dimension) return '';
      return XD.ask.answer(JSON.parse(JSON.stringify(v)), st().model, o).answer || '';
    } catch (_) { return ''; }
  }
  P.slides = function () {
    var s = st(), out = [];
    s.dash.pages.forEach(function (p) {
      var vis = (p.visuals || []).filter(function (v) { return !app.fields.missing(v).length && !app.fields.typeIssues(v).length; })
        .slice().sort(function (a, b) { return a.layout.y - b.layout.y || a.layout.x - b.layout.x; });
      var kpis = vis.filter(function (v) { return v.type === 'kpi'; });
      if (kpis.length) out.push({ kind: 'cover', title: s.dash.pages.length > 1 ? p.name : s.dash.title, kpis: kpis.slice(0, 6) });
      vis.forEach(function (v) { if (v.type !== 'kpi') out.push({ kind: 'chart', visual: v, title: app.fields.title(v) }); });
    });
    return out;
  };

  P.start = function () {
    if (live || st().screen !== 'workspace') return;
    D().closePopover();
    var slides = P.slides();
    if (!slides.length) return;
    var at = -1, handles = [], auto = 0, prev = document.activeElement;
    var stage = h('div.present-stage', { 'aria-live': 'polite' }), count = h('span.present-count'), bar = h('i');
    var play = D().btn({ label: t('present.play'), icon: 'play', iconOnly: true, kind: 'quiet', onClick: function () { setAuto(!auto); } });
    var rtl = D().isRTL();
    var root = h('div.present', { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('present.start'), tabIndex: -1 }, [
      stage,
      h('footer.present-bar', null, [
        h('span.present-brand', null, [D().mark(20), h('span', { text: st().dash.title || t('app.untitled'), dir: 'auto' })]),
        h('div.present-nav', null, [
          D().btn({ label: t('present.prev'), icon: rtl ? 'next' : 'prev', iconOnly: true, kind: 'quiet', onClick: function () { setAuto(false); go(at - 1); } }), count,
          D().btn({ label: t('present.next'), icon: rtl ? 'prev' : 'next', iconOnly: true, kind: 'quiet', onClick: function () { setAuto(false); go(at + 1); } }), play,
          D().btn({ label: t('present.exit'), icon: 'close', iconOnly: true, kind: 'quiet', onClick: stop })
        ])
      ]),
      h('div.present-progress', { 'aria-hidden': 'true' }, bar)
    ]);
    function setAuto(on) {
      clearTimeout(auto); auto = 0;
      if (on) auto = setTimeout(tick, 7000);
      play.classList.toggle('is-on', !!on);
      D().clear(play).appendChild(D().icon(on ? 'pause' : 'play'));
      play.setAttribute('aria-label', t(on ? 'present.pause' : 'present.play')); play.title = play.getAttribute('aria-label');
    }
    function tick() { if (at >= slides.length - 1) go(0); else go(at + 1); auto = setTimeout(tick, 7000); }
    function wipe() { handles.forEach(function (x) { try { x.dispose(); } catch (_) { /* gone */ } }); handles = []; D().clear(stage); }
    function put(el, v, more) {
      var res = st().model.query(v, { lang: st().lang, digits: st().digits, limit: v.type === 'table' ? 200 : undefined });
      var x = XD.viz.render(el, v, res, app.ctxPlain(v, more)); if (x) handles.push(x);
    }
    function go(i) {
      i = Math.max(0, Math.min(slides.length - 1, i));
      if (i === at) return;
      var back = i < at;
      at = i; wipe();
      var s = slides[i], el;
      if (s.kind === 'cover') {
        var grid = h('div.present-kpis', { data: { n: s.kpis.length } });
        el = h('section.slide.slide--cover', null, [h('h1.slide-title', { text: s.title || t('app.untitled'), dir: 'auto' }), grid]);
        stage.appendChild(el);
        s.kpis.forEach(function (v) { var c = h('div.present-kpi', { class: v.highlight ? 'card--hero' : '' }); grid.appendChild(c); put(c, v); });
      } else {
        var frame = h('div.slide-chart'), text = caption(s.visual);
        el = h('section.slide', null, [h('h1.slide-title', null, app.fields.titleNodes(s.visual, s.title)), text ? h('p.slide-text', { text: text }) : null, frame]);
        stage.appendChild(el);
        put(frame, s.visual);
      }
      el.classList.add(back ? 'from-start' : 'from-end');
      count.textContent = t('present.of', { n: i + 1, total: slides.length });
      bar.style.width = ((i + 1) / slides.length * 100) + '%';
    }
    function onKey(e) {
      var fwd = rtl ? 'ArrowLeft' : 'ArrowRight', bk = rtl ? 'ArrowRight' : 'ArrowLeft', inRange = e.target && e.target.type === 'range';
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); return; }
      if (inRange) return;
      if (e.key === fwd || e.key === 'PageDown' || (e.key === ' ' && e.target.tagName !== 'BUTTON')) { e.preventDefault(); e.stopPropagation(); setAuto(false); go(at + 1); }
      else if (e.key === bk || e.key === 'PageUp') { e.preventDefault(); e.stopPropagation(); setAuto(false); go(at - 1); }
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(slides.length - 1);
      else if (e.key === 'Tab') {
        var f = root.querySelectorAll('button, input, [tabindex="0"]');
        if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === root)) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      } else e.stopPropagation();
    }
    var x0 = null, y0 = null;
    root.addEventListener('touchstart', function (e) { if (e.touches.length !== 1 || (e.target.closest && e.target.closest('.xdv-race, .xdv-scroll'))) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    root.addEventListener('touchend', function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      setAuto(false); go(at + ((dx < 0) !== rtl ? 1 : -1));
    }, { passive: true });
    function onFull() { if (wasFull && !document.fullscreenElement) stop(); }
    var wasFull = false;
    function stop() {
      if (!live) return;
      live = null; setAuto(false); wipe();
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('fullscreenchange', onFull);
      root.remove();
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () { /* already out */ });
      if (prev && document.body.contains(prev) && prev.focus) prev.focus({ preventScroll: true });
    }
    live = { stop: stop, go: go };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('fullscreenchange', onFull);
    document.body.appendChild(root);
    root.focus();
    go(0);
    // Full screen where the browser allows it; the slides cover the window either way.
    try { if (root.requestFullscreen) root.requestFullscreen().then(function () { wasFull = true; }, function () { /* stays in the window */ }); } catch (_) { /* not supported */ }
  };
  P.stop = function () { if (live) live.stop(); };
  P.active = function () { return !!live; };
})(globalThis.XD = globalThis.XD || {});
