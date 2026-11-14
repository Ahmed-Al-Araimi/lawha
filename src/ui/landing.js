// XD.app.landing: the first screen. Drop zone, file picker, built-in samples, recent sessions.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var L = (app.landing = {});

  function D() { return app.dom; }
  function st() { return app.state; }
  function t(k, v) { return app.t(k, v); }
  function h() { return app.dom.h.apply(null, arguments); }

  L.render = function (root) {
    var s = st();
    D().clear(root);
    var top = h('header.topbar', null, [
      h('div.brand.brand--static', null, [D().mark(24), h('span.brand-name', { text: t('app.name') })]),
      h('div.doc'),
      h('div.top-actions', null, [
        app.brand.statusPill(),
        h('span.top-sep'),
        app.brand.aboutButton(),
        D().btn({ label: s.lang === 'ar' ? 'English' : 'العربية', class: 'btn--lang', kind: 'quiet', title: t('top.language'), onClick: function () { app.setLang(st().lang === 'ar' ? 'en' : 'ar', true); } }),
        D().btn({ label: s.theme === 'dark' ? t('top.light') : t('top.dark'), icon: s.theme === 'dark' ? 'sun' : 'moon', iconOnly: true, kind: 'quiet', onClick: function () { app.setTheme(st().theme === 'dark' ? 'light' : 'dark'); } })
      ])
    ]);

    var choose = D().btn({ label: t('landing.choose'), icon: 'upload', kind: 'primary', class: 'btn--lg', onClick: function () {
      app.data.pickFile().then(function (src) { if (src) app.data.open(src, 'new'); });
    } });
    var zone = h('div.dropzone', null, [
      h('div.dropzone-grid', { 'aria-hidden': 'true' }, gridMark()),
      h('p.dropzone-title', { text: t('landing.dropTitle') }),
      h('p.dropzone-sub', { text: t('landing.dropSub') }),
      choose,
      h('p.dropzone-formats', { text: t('landing.formats') })
    ]);
    var facts = h('ul.facts', null, ['landing.fact1', 'landing.fact2', 'landing.fact3'].map(function (k) {
      return h('li', null, [D().icon('check', 14), h('span', { text: t(k) })]);
    }));
    var main = h('section.land-main', null, [
      h('h1.land-title', { text: t('landing.title') }),
      h('p.land-lead', { text: t('landing.lead') }),
      zone,
      app.brand.offlineBadge(),
      facts
    ]);

    var samples = h('ul.picklist');
    app.samples.list.forEach(function (sm) {
      samples.appendChild(h('li', null, h('button.pick', { type: 'button', on: { click: function () { app.data.openSample(sm.id); } } }, [
        h('span.pick-main', null, [
          h('span.pick-title', { text: t(sm.titleKey, { y: XD.i18n.plain(2025) }), lang: sm.lang, dir: 'auto' }),
          h('span.pick-desc', { text: t(sm.descKey) })
        ]),
        h('span.pick-meta', null, [
          h('span.pill', { text: sm.lang === 'ar' ? t('landing.langAr') : t('landing.langEn') }),
          h('span.pick-size', { text: XD.i18n.count('rows', sm.rows) + ' · ' + XD.i18n.count('cols', sm.cols) })
        ])
      ])));
    });

    var recents = h('div.recents', null, h('p.empty-line', { text: t('landing.recentLoading') }));
    var side = h('aside.land-side', null, [
      h('section', null, [h('h2.side-title', { text: t('landing.samples') }), h('p.side-hint', { text: t('landing.samplesHint') }), samples]),
      h('section', null, [h('h2.side-title', { text: t('landing.recent') }), recents])
    ]);

    root.appendChild(h('div.shell.shell--landing', null, [top, h('div.sheet', null, h('main.landing', null, [main, side, app.brand.footer()]))]));
    fillRecents(recents);
  };

  // A drawn 12-column board: the thing a sheet becomes.
  function gridMark() {
    var cells = [[0, 0, 3, 1], [3, 0, 3, 1], [6, 0, 3, 1], [9, 0, 3, 1], [0, 1, 7, 3], [7, 1, 5, 3], [0, 4, 4, 2], [4, 4, 8, 2]];
    return cells.map(function (c, i) {
      return h('i', { class: i === 4 ? 'is-accent' : '', style: { gridColumn: (c[0] + 1) + ' / span ' + c[2], gridRow: (c[1] + 1) + ' / span ' + c[3] } });
    });
  }

  function fillRecents(box) {
    XD.store.listSessions().then(function (list) {
      if (st().screen !== 'landing' || !document.body.contains(box)) return;
      D().clear(box);
      if (!list.length) {
        var storage = XD.store.status();
        box.appendChild(h('p.empty-line', { text: storage.idb && storage.local ? t('landing.recentEmpty') : t('landing.recentBlocked') }));
        return;
      }
      var ul = h('ul.picklist');
      list.forEach(function (se) {
        var li = h('li.pick-row');
        li.appendChild(h('button.pick', { type: 'button', on: { click: function () { app.data.restoreSession(se.id, false); } } }, [
          h('span.pick-main', null, [
            h('span.pick-title', { text: se.title || se.fileName, dir: 'auto' }),
            h('span.pick-desc', { text: se.fileName + (se.sheet ? ' · ' + se.sheet : ''), dir: 'auto' })
          ]),
          h('span.pick-meta', null, [
            h('span.pick-size', { text: XD.i18n.count('rows', se.rowCount || 0) }),
            h('span.pick-size', { text: XD.i18n.when(se.savedAt) })
          ])
        ]));
        li.appendChild(D().btn({ label: t('landing.forget', { name: se.title || se.fileName }), icon: 'close', iconOnly: true, kind: 'quiet', onClick: function () {
          XD.store.deleteSession(se.id).then(function () { fillRecents(box); });
        } }));
        ul.appendChild(li);
      });
      box.appendChild(ul);
    });
  }
})(globalThis.XD = globalThis.XD || {});
