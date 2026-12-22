// XD.app.mobile: the phone side of the app. Bottom navigation, the filter sheet, sharing through the phone's own
// share menu, swiping between pages, and (only in the hosted copy, docs/app/) installing and offline start.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var M = (app.mobile = {});
  var prompt = null, waiting = null, shared = false;

  function D() { return app.dom; }
  function st() { return app.state; }
  function t(k, v) { return app.t(k, v); }
  function h() { return app.dom.h.apply(null, arguments); }

  /* ---------- hosted app: install, offline, files handed over ---------- */
  M.hosted = function () { try { return /^https?:$/.test(location.protocol) && !!document.querySelector('link[rel="manifest"]') && 'serviceWorker' in navigator; } catch (_) { return false; } };
  M.standalone = function () { try { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (_) { return false; } };
  function ios() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  M.canInstall = function () { return M.hosted() && !M.standalone() && (!!prompt || ios()); };
  M.install = function () {
    if (prompt) { var p = prompt; prompt = null; p.prompt(); return; }
    D().dialog({ title: t('app.install'), text: t('app.installText') + ' ' + t('app.installIos'), className: 'dialog--sheet', actions: [{ label: t('common.ok'), value: 1, kind: 'primary' }] });
  };
  M.expectingFile = function () { return shared; };

  M.init = function () {
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); prompt = e; if (st().screen === 'landing') app.render(); });
    window.addEventListener('appinstalled', function () { prompt = null; D().toast({ kind: 'success', text: t('app.installed') }); if (st().screen === 'landing') app.render(); });
    if (!M.hosted()) return;
    try { shared = /[?&]shared=1/.test(location.search); } catch (_) { shared = false; }
    var had = !!navigator.serviceWorker.controller, asked = false;
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      function ready(w) { if (w && had) { waiting = w; offerUpdate(); } }
      if (reg.waiting) ready(reg.waiting);
      reg.addEventListener('updatefound', function () { var w = reg.installing; if (w) w.addEventListener('statechange', function () { if (w.state === 'installed') ready(w); }); });
      // an app left open for days still hears about a new version
      document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () { /* offline */ }); });
    }).catch(function (err) { console.warn('[Lawha] offline start is not available', err); });
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (asked) location.reload(); });
    function offerUpdate() {
      D().toast({ text: t('app.updateReady'), duration: 0, action: { label: t('app.updateNow'), onClick: function () { asked = true; app.flushNow().then(function () { waiting.postMessage('activate'); }); } } });
    }
    if (shared) {
      try { history.replaceState(null, '', location.pathname); } catch (_) { /* the address keeps its query */ }
      caches.open('lawha-shared').then(function (c) {
        return c.match('file').then(function (res) {
          if (!res) return null;
          var name = decodeURIComponent(res.headers.get('X-File-Name') || 'data.xlsx');
          return res.arrayBuffer().then(function (b) { c.delete('file'); return { buffer: b, fileName: name }; });
        });
      }).then(function (src) { shared = false; if (src) app.data.open(src, 'new'); }).catch(function (err) { shared = false; console.warn('[Lawha] shared file unavailable', err); });
    }
    // "Open with Lawha" on a computer where it is installed from the browser
    if ('launchQueue' in window && window.launchQueue.setConsumer) {
      window.launchQueue.setConsumer(function (p) {
        if (!p.files || !p.files.length) return;
        p.files[0].getFile().then(function (f) { var src = { file: f, handle: p.files[0] }; if (st().screen === 'workspace') app.data.askUpdateOrNew(src); else app.data.open(src, 'new'); });
      });
    }
  };

  /* ---------- sharing ---------- */
  // The phone's share menu when it takes files (WhatsApp, mail, AirDrop…). -> true when it was used
  M.shareFile = function (blob, name) {
    var file;
    try { file = new File([blob], name, { type: blob.type || 'application/octet-stream' }); if (!navigator.canShare || !navigator.canShare({ files: [file] })) return Promise.resolve(false); } catch (_) { return Promise.resolve(false); }
    return navigator.share({ files: [file], title: name.replace(/\.[^.]+$/, '') }).then(function () { return true; }, function (err) { return !!err && err.name === 'AbortError'; });
  };
  M.touch = function () { try { return window.matchMedia('(pointer: coarse)').matches; } catch (_) { return false; } };

  /* ---------- bottom navigation ---------- */
  M.nav = function () {
    var s = st(), items = [
      ['dash', 'layout', 'nav.dash', function () { M.filters(false); app.workspace.el.scroll.scrollTo({ top: 0, behavior: D().reducedMotion() ? 'auto' : 'smooth' }); }],
      ['insights', 'bulb', 'nav.insights', function () { M.filters(false); app.insights.openList(); }],
      ['ask', 'search', 'nav.ask', function () { M.filters(false); app.ask.open(); }],
      ['filters', 'sliders', 'nav.filters', function () { M.filters(); }],
      ['more', 'menu', 'nav.more', function (b) { M.filters(false); more(b); }]
    ];
    void s;
    return h('nav.phonebar', { 'aria-label': t('nav.main') }, items.map(function (it) {
      var b = h('button.phonebar-btn', { type: 'button', class: 'is-' + it[0], 'data-nav': it[0], on: { click: function () { it[3](b); } } }, [h('span.phonebar-ico', null, D().icon(it[1], 22)), h('span', { text: t(it[2]) })]);
      return b;
    }));
  };
  M.badge = function () {
    var el = app.workspace.el && app.workspace.el.nav;
    if (!el || !st().model) return;
    var b = el.querySelector('[data-nav="filters"] .phonebar-ico'), n = Object.keys(st().model.getFilters()).length, old = b.querySelector('.phonebar-badge');
    if (old) old.remove();
    if (n) b.appendChild(h('i.phonebar-badge', { text: XD.i18n.num(n) }));
  };
  M.filters = function (on) {
    var el = app.workspace.el && app.workspace.el.shell;
    if (!el) return;
    if (on == null) on = !el.classList.contains('show-filters');
    el.classList.toggle('show-filters', on);
    var b = app.workspace.el.nav && app.workspace.el.nav.querySelector('[data-nav="filters"]');
    if (b) b.setAttribute('aria-expanded', String(on));
    if (app.workspace.el.filterVeil) app.workspace.el.filterVeil.hidden = !on;
  };
  function more(anchor) {
    var s = st(), reader = s.embedded && s.viewer, items = [];
    items.push({ label: t('present.start'), icon: 'screen', onSelect: function () { app.present.start(); } });
    items.push({ label: t('nav.share'), hint: t('export.pngHint'), icon: 'share', onSelect: function () { XD.exporter.downloadPNG(); } });
    if (!reader) items.push(
      { sep: true },
      { label: t('top.refresh'), icon: 'refresh', onSelect: function () { app.data.refresh(); } },
      { label: s.edit ? t('top.done') : t('top.edit'), icon: s.edit ? 'check' : 'edit', onSelect: function () { app.workspace.setEdit(!s.edit); } },
      { label: t('top.data'), icon: 'database', onSelect: function () { app.workspace.openPanel('data'); } },
      { label: t('export.html'), icon: 'code', onSelect: function () { XD.exporter.exportHTML(); } });
    items.push(
      { sep: true },
      { label: s.lang === 'ar' ? 'English' : 'العربية', icon: 'globe', onSelect: function () { app.setLang(s.lang === 'ar' ? 'en' : 'ar', true); } },
      { label: s.theme === 'dark' ? t('top.light') : t('top.dark'), icon: s.theme === 'dark' ? 'sun' : 'moon', onSelect: function () { app.setTheme(s.theme === 'dark' ? 'light' : 'dark'); } },
      { label: t('top.appearance'), icon: 'palette', onSelect: function () { app.workspace.lookMenu(anchor); } });
    items.push({ sep: true });
    if (M.canInstall()) items.push({ label: t('app.install'), icon: 'phone', onSelect: M.install });
    items.push({ label: t('about.open'), icon: 'info', onSelect: function () { app.brand.about(); } }, { label: t('top.home'), icon: 'home', onSelect: function () { app.goHome(); } });
    D().menu(anchor, items);
  }

  /* ---------- swipe between pages ---------- */
  M.swipe = function (el) {
    var x0 = null, y0 = 0, t0 = 0;
    el.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1 || !D().phone() || st().dash.pages.length < 2 || (e.target.closest && e.target.closest('.notes-row, .xdv-scroll, .xdv-race, .slicerbar, .tabs'))) { x0 = null; return; }
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
    }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - t0 > 600) return;
      var pages = st().dash.pages, i = pages.indexOf(app.page()) + ((dx < 0) !== D().isRTL() ? 1 : -1);
      if (pages[i]) app.workspace.gotoPage(pages[i].id);
    }, { passive: true });
  };
})(globalThis.XD = globalThis.XD || {});
