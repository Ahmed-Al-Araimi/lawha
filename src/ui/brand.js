// XD.app.brand: product identity (Lawha by AI Vision), the offline statement, the status pill, the About dialog,
// and the optional desktop host. In a plain browser there is no host and everything here is read-only branding.
//
// Desktop host (the packaged .exe) exposes window.lawhaHost before the page scripts run:
//   lawhaHost.version            string               app version shown in About (falls back to XD.version)
//   lawhaHost.mode               'online' | 'offline'  how this window was started
//   lawhaHost.chooseMode()       -> void | Promise     shows the host's start-mode chooser
//   lawhaHost.checkForUpdates()  -> void | Promise<{ status: 'latest' | 'available' | 'ready' | 'error', version?: string }>
//                                   any other status (the exe's 'later', 'installing', ...) was reported by the host
//                                   itself, so only the "Checking..." toast is closed
// Every member is feature-detected; a missing or throwing member is never fatal.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var B = (app.brand = {});

  B.DEFAULT_VERSION = '2.0.0';
  B.NAMES = { en: 'Lawha', ar: 'لوحة' };
  B.COMPANY = 'AI Vision';
  B.AUTHOR = 'Ahmed Al Araimi';
  // Icon colours of the light theme, for places with no CSS (favicon, the exe icon in assets/icon.svg).
  B.ICON_COLORS = { bg: '#0a2f39', fg: '#ffffff', accent: '#ff9a4d' };

  B.host = function () {
    try {
      var h = typeof window !== 'undefined' ? window.lawhaHost : null;
      return h && (typeof h === 'object' || typeof h === 'function') ? h : null;
    } catch (_) { return null; }
  };
  B.version = function () {
    var h = B.host(), v = null;
    try { v = h && h.version; } catch (_) { v = null; }
    return typeof v === 'string' && v.trim() ? v.trim() : B.DEFAULT_VERSION;
  };
  XD.version = B.version();
  // 'online' | 'offline' inside the desktop app, null in a browser.
  B.mode = function () {
    var h = B.host();
    if (!h) return null;
    var m = null;
    try { m = h.mode; } catch (_) { m = null; }
    return m === 'online' ? 'online' : 'offline';
  };
  // The status the pill shows. A browser copy is the offline file itself, so it says Offline too.
  B.status = function () { return B.mode() === 'online' ? 'online' : 'offline'; };
  function can(name) {
    var h = B.host();
    try { return !!h && typeof h[name] === 'function'; } catch (_) { return false; }
  }

  function D() { return app.dom; }
  function t(k, v) { return app.t(k, v); }
  function h() { return app.dom.h.apply(null, arguments); }
  function otherLang() { return XD.i18n.lang === 'ar' ? 'en' : 'ar'; }
  // The same string in the other language, for the bilingual lines in About.
  function tOther(key) {
    var table = XD.i18n.strings[otherLang()] || {};
    return key in table ? table[key] : '';
  }
  function otherLine(cls, key) {
    var lang = otherLang();
    return h(cls, { text: tOther(key), lang: lang, dir: lang === 'ar' ? 'rtl' : 'ltr' });
  }

  // Once at boot: the tab icon and the shared version.
  B.init = function () {
    XD.version = B.version();
    try {
      var head = document.head;
      if (head && !document.querySelector('link[rel="icon"]')) {
        var svg = D().markSVG(64, B.ICON_COLORS);
        head.appendChild(h('link', { rel: 'icon', type: 'image/svg+xml', href: 'data:image/svg+xml,' + encodeURIComponent(svg) }));
      }
    } catch (_) { /* no icon is fine */ }
  };

  /* ---------- pieces used by the screens ---------- */
  // "Offline" / "Online" in the top bar; opens About, where the mode is explained in full.
  B.statusPill = function () {
    var s = B.status();
    var label = t('status.' + s), tip = t('status.' + s + 'Tip');
    return h('button.status-pill', {
      type: 'button', class: 'is-' + s, title: tip, 'aria-label': label + '. ' + tip,
      data: { status: s }, on: { click: function () { B.about(); } }
    }, [h('i.status-dot', { 'aria-hidden': 'true' }), h('span.status-label', { text: label })]);
  };
  B.aboutButton = function () {
    var b = D().btn({ label: t('about.open'), icon: 'info', iconOnly: true, kind: 'quiet', class: 'btn--about', onClick: function () { B.about(); } });
    b.setAttribute('aria-haspopup', 'dialog');
    return b;
  };
  // The privacy promise, as a quiet green panel. Offline (and in a browser): "Works 100% offline. Your data never
  // leaves this computer." Online mode of the desktop app does not claim to be offline: it leads with the data promise
  // and says what it connects to.
  B.privacyKey = function () { return B.mode() === 'online' ? 'online' : 'offline'; };
  B.offlineBadge = function (compact) {
    var k = B.privacyKey();
    return h('div.offline-badge', { class: compact ? 'offline-badge--compact' : '', role: 'note', data: { privacy: k } }, [
      h('span.offline-ico', { 'aria-hidden': 'true' }, D().icon('shield', compact ? 16 : 20)),
      h('span.offline-copy', null, [
        h('strong.offline-title', { text: t('brand.' + k + 'Title') }),
        h('span.offline-text', { text: t('brand.' + k + 'Text') })
      ])
    ]);
  };
  // Landing footer: who made it, the version, and the way into About.
  B.footer = function () {
    return h('footer.land-foot', null, [
      D().mark(20),
      h('p.land-credit', null, [
        h('span.credit-by', { text: t('brand.by') }),
        h('span.credit-sep', { text: ' · ', 'aria-hidden': 'true' }),
        h('span.credit-author', { text: t('brand.author') })
      ]),
      h('span.land-ver', { text: t('brand.version', { v: B.version() }), dir: 'auto' }),
      h('button.linkbtn.land-about', { type: 'button', text: t('about.open'), 'aria-haspopup': 'dialog', on: { click: function () { B.about(); } } })
    ]);
  };
  // The discreet credit under an exported or printed dashboard.
  B.madeWith = function () {
    return h('footer.made-with', null, [D().mark(14), h('span', { text: t('brand.madeWith') })]);
  };

  /* ---------- About ---------- */
  function fact(label, value, extra) {
    return h('div.about-fact', null, [h('dt', { text: label }), h('dd', null, [value, extra || null])]);
  }
  B.about = function () {
    var lang = XD.i18n.lang;
    var mode = B.mode();
    var other = lang === 'ar' ? 'en' : 'ar';
    var head = h('div.about-head', null, [
      D().mark(56),
      h('div.about-names', null, [
        h('p.about-name', null, [
          h('span', { text: B.NAMES[lang] }),
          h('span.about-name-alt', { text: B.NAMES[other], lang: other, dir: other === 'ar' ? 'rtl' : 'ltr' })
        ]),
        h('p.about-tag', { text: t('app.tagline') })
      ])
    ]);
    var facts = h('dl.about-facts', null, [
      fact(t('about.version'), h('span.num', { text: B.version(), dir: 'ltr' })),
      fact(t('about.company'), h('span', { text: B.COMPANY, dir: 'ltr' })),
      fact(t('about.preparedBy'),
        h('span.about-author', { text: t('brand.authorName') + ' — ' + t('brand.authorRole') }),
        h('span.about-alt', { text: tOther('brand.authorName') + ' — ' + tOther('brand.authorRole'), lang: other, dir: other === 'ar' ? 'rtl' : 'ltr' })),
      mode ? fact(t('about.mode'), h('span.about-mode', null, [
        h('span.status-pill.is-static', { class: 'is-' + mode }, [h('i.status-dot', { 'aria-hidden': 'true' }), h('span.status-label', { text: t('status.' + mode) })]),
        h('span', { text: t(mode === 'online' ? 'about.modeOnline' : 'about.modeOffline') })
      ])) : null
    ]);
    var privacy = h('div.about-privacy', null, [B.offlineBadge(true), otherLine('p.about-alt', 'brand.' + B.privacyKey())]);
    var actions = [];
    if (can('chooseMode')) actions.push({ label: t('about.changeMode'), value: 'mode', kind: 'ghost' });
    if (mode === 'online' && can('checkForUpdates')) actions.push({ label: t('about.checkUpdates'), value: 'update', kind: 'ghost', icon: 'refresh' });
    actions.push({ label: t('common.close'), value: null, kind: 'primary' });
    return D().dialog({
      title: t('about.title'), className: 'dialog--about',
      body: h('div.about', null, [head, privacy, facts]),
      actions: actions, dismissValue: null
    }).then(function (v) {
      if (v === 'mode') B.chooseMode();
      else if (v === 'update') B.checkUpdates();
      return v;
    });
  };

  B.chooseMode = function () {
    if (!can('chooseMode')) return Promise.resolve(false);
    var fail = function (err) { console.warn('[Lawha] chooseMode failed', err); D().toast({ text: t('mode.error'), kind: 'error' }); return false; };
    try { return Promise.resolve(B.host().chooseMode()).then(function () { return true; }, fail); }
    catch (err) { return Promise.resolve(fail(err)); }
  };
  B.checkUpdates = function () {
    if (!can('checkForUpdates')) return Promise.resolve(null);
    var waiting = D().toast({ text: t('update.checking'), kind: 'info' });
    var done = function (res) {
      var status = res && typeof res === 'object' ? res.status : null;
      var v = res && res.version ? String(res.version) : B.version();
      if (status === 'latest' || status === 'available' || status === 'ready' || status === 'error') {
        waiting.close();
        D().toast({ text: t('update.' + status, { v: v }), kind: status === 'error' ? 'error' : status === 'latest' ? 'success' : 'info' });
      } else if (status) {
        // Any other outcome ('later', 'installing', ...) was already reported by the host itself.
        waiting.close();
      }
      return res || null;
    };
    var fail = function (err) {
      console.warn('[Lawha] checkForUpdates failed', err);
      return done({ status: 'error' });
    };
    try { return Promise.resolve(B.host().checkForUpdates()).then(done, fail); }
    catch (err) { return Promise.resolve(fail(err)); }
  };
})(globalThis.XD = globalThis.XD || {});
