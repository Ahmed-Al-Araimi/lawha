// XD.app.workspace: the dashboard screen. Top bar, page tabs, the card grid, visual lifecycle
// (query -> XD.viz.render), edit mode, focus mode and print preparation.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var W = (app.workspace = {});
  W.el = {};
  W.cards = {};       // visual id -> { el, viz, state, titleEl, handle, type, result, sig, ro }
  W.dataVersion = 0;
  var filterTick = 0;
  var gridBound = null;

  function D() { return app.dom; }
  function st() { return app.state; }
  function t(k, v) { return app.t(k, v); }
  function h() { return app.dom.h.apply(null, arguments); }

  /* ---------- skeleton ---------- */
  W.render = function (root) {
    W.teardown();
    var s = st();
    D().clear(root);
    var el = (W.el = {});
    el.top = h('header.topbar');
    el.tabs = h('div.tabsrow');
    el.slicers = h('div.slicerbar');
    el.grid = h('section.grid', { 'aria-label': t('a11y.dashboard') });
    el.printTitle = h('h1.print-title');
    // The stage is the one scroll container: the sticky head and the grid share its edges (and its scrollbar).
    el.zero = h('div.notice.zero-note', { hidden: true, role: 'status' });
    // The credit under the cards shows in a shared (exported) copy and on paper; the PNG draws its own.
    el.credit = app.brand.madeWith();
    el.insights = h('section.notes-strip', { hidden: true, 'aria-label': t('insights.title') });
    el.stage = h('main.stage', null, [h('div.stage-head', null, [el.printTitle, el.tabs, el.slicers]), h('div.stage-canvas', null, [el.zero, el.insights, el.grid, el.credit])]);
    el.scroll = el.stage;
    el.panel = h('aside.panel', { hidden: true });
    el.sheet = h('div.sheet', null, [el.stage, el.panel]);
    // Phone: a bar at the thumb instead of a row of buttons at the top (hidden by the style sheet on wider screens).
    el.nav = app.mobile.nav();
    el.filterVeil = h('div.filter-veil', { hidden: true, on: { click: function () { app.mobile.filters(false); } } });
    el.shell = h('div.shell.shell--work', { class: s.embedded ? 'is-embedded' : '' }, [el.top, el.sheet, el.filterVeil, el.nav]);
    app.mobile.swipe(el.stage);
    root.appendChild(el.shell);
    gridBound = null;
    bindGrid();
    W.renderTop();
    W.renderTabs();
    app.slicers.render(el.slicers);
    W.renderGrid();
    app.panels.render();
    if (s.embedded && !W.embeddedNoted) {
      W.embeddedNoted = true;
      D().toast({ text: t('toast.embedded'), duration: 7000 });
    }
  };
  W.teardown = function () {
    drawToken++; pendingDraw = null;
    Object.keys(W.cards).forEach(function (id) { dropCard(id); });
    W.cards = {};
  };

  /* ---------- top bar ---------- */
  W.renderTop = function () {
    var s = st(), el = W.el.top;
    if (!el) return;
    D().clear(el);
    var title = h('input.doc-title', {
      type: 'text', value: s.dash.title || '', placeholder: t('app.untitled'), 'aria-label': t('top.titleLabel'),
      dir: 'auto', spellcheck: false, maxLength: 120,
      on: {
        input: function () {
          fit(title);
          app.change(function (d) { d.title = title.value; delete d.titleAuto; }, { coalesce: 'title' });
          document.title = (title.value || t('app.untitled')) + ' · ' + t('app.windowTitle');
        },
        keydown: function (e) { if (e.key === 'Enter' || e.key === 'Escape') title.blur(); }
      }
    });
    function fit(input) { input.style.width = Math.max(6, Math.min(40, (input.value || input.placeholder).length + 2)) + 'ch'; }
    fit(title);
    var metaBits = [];
    if (s.file && s.file.name) metaBits.push(h('span.doc-file', { text: s.file.name, dir: 'auto', title: s.file.name }));
    if (s.file && s.file.refreshedAt) metaBits.push(h('span.doc-time', { text: t('top.updated', { time: XD.i18n.when(s.file.refreshedAt) }), title: XD.i18n.dateTime(s.file.refreshedAt) }));
    if (s.embedded) metaBits.push(h('span.pill', { text: t('top.sharedCopy') }));

    var editBtn = D().btn({
      label: s.edit ? t('top.done') : t('top.edit'), icon: s.edit ? 'check' : 'edit', kind: s.edit ? 'primary' : 'ghost', class: 'btn--edit',
      pressed: s.edit, onClick: function () { W.setEdit(!st().edit); }
    });
    var exportBtn = D().btn({ label: t('top.export'), icon: 'download', caret: true, onClick: function () { exportMenu(exportBtn); } });
    exportBtn.setAttribute('aria-haspopup', 'menu');
    var lookBtn = D().btn({ label: t('top.appearance'), icon: 'palette', iconOnly: true, onClick: function () { lookMenu(lookBtn); } });
    lookBtn.setAttribute('aria-haspopup', 'menu');
    W.el.undo = D().btn({ label: t('top.undo'), icon: D().isRTL() ? 'redo' : 'undo', iconOnly: true, kind: 'quiet', class: 'btn--edit', onClick: app.undo });
    W.el.redo = D().btn({ label: t('top.redo'), icon: D().isRTL() ? 'undo' : 'redo', iconOnly: true, kind: 'quiet', class: 'btn--edit', onClick: app.redo });

    var langBtn = D().btn({ label: s.lang === 'ar' ? 'English' : 'العربية', class: 'btn--lang', kind: 'quiet', title: t('top.language'), onClick: function () { app.setLang(st().lang === 'ar' ? 'en' : 'ar', true); } });
    var themeBtn = D().btn({ label: s.theme === 'dark' ? t('top.light') : t('top.dark'), icon: s.theme === 'dark' ? 'sun' : 'moon', iconOnly: true, kind: 'quiet', onClick: function () { app.setTheme(st().theme === 'dark' ? 'light' : 'dark'); } });
    var aboutBtn = app.brand.aboutButton();
    var statusPill = app.brand.statusPill();
    var brand = h('button.brand', { type: 'button', title: t('top.home'), 'aria-label': t('top.home'), on: { click: confirmHome } }, [D().mark(24), h('span.brand-name', { text: t('app.name') })]);
    if (s.embedded && s.viewer) {
      // A shared copy is for reading: no data tools, no undo. Editing is one deliberate click away.
      title.readOnly = true;
      D().add(el, [
        brand,
        h('div.doc', null, [title, h('div.doc-meta', null, metaBits)]),
        h('div.top-actions', null, [
          D().btn({ label: t('top.editCopy'), icon: 'edit', kind: 'quiet', title: t('top.editCopyHint'), onClick: function () { st().viewer = false; W.setEdit(true); } }),
          h('span.top-sep'),
          statusPill, langBtn, themeBtn, lookBtn, aboutBtn, exportBtn
        ])
      ]);
      if (W.el.printTitle) W.el.printTitle.textContent = s.dash.title || t('app.untitled');
      W.el.undo = W.el.redo = null;
      return;
    }
    D().add(el, [
      brand,
      h('div.doc', null, [title, h('div.doc-meta', null, metaBits)]),
      h('div.top-actions', null, [
        statusPill,
        h('span.top-sep'),
        D().btn({ label: t('top.refresh'), icon: 'refresh', class: 'btn--keep', title: s.handle ? t('top.refreshSame', { name: s.file.name }) : t('top.refreshPick'), onClick: function () { app.data.refresh(); } }),
        D().btn({ label: t('top.data'), icon: 'database', pressed: s.panel === 'data', onClick: function () { st().panel === 'data' ? W.closePanel() : W.openPanel('data'); } }),
        h('span.top-sep'),
        W.el.undo, W.el.redo, editBtn,
        h('span.top-sep'),
        langBtn, themeBtn, lookBtn, aboutBtn, exportBtn
      ])
    ]);
    if (W.el.printTitle) W.el.printTitle.textContent = s.dash.title || t('app.untitled');
    W.updateTopState();
  };
  W.updateTopState = function () {
    var s = st();
    if (W.el.undo) W.el.undo.disabled = !s.past.length;
    if (W.el.redo) W.el.redo.disabled = !s.future.length;
  };
  function confirmHome() {
    if (st().embedded) { app.goHome(); return; }
    app.goHome();
  }
  function exportMenu(anchor) {
    D().menu(anchor, [
      { label: t('export.html'), hint: t('export.htmlHint'), icon: 'code', onSelect: function () { XD.exporter.exportHTML(); } },
      { label: t('export.png'), hint: t('export.pngHint'), icon: 'image', onSelect: function () { XD.exporter.downloadPNG(); } },
      { label: t('export.print'), hint: t('export.printHint'), icon: 'print', onSelect: function () { XD.exporter.print(); } },
      { sep: true },
      { label: t('export.spec'), hint: t('export.specHint'), icon: 'json', onSelect: function () { XD.exporter.downloadSpec(); } },
      { label: t('export.importSpec'), icon: 'upload', onSelect: function () { XD.exporter.importSpec(); } }
    ], { align: 'end' });
  }
  W.lookMenu = lookMenu;
  function lookMenu(anchor) {
    var s = st();
    var items = [{ heading: t('look.palette') }];
    var all = app.palettes();
    Object.keys(all).forEach(function (name) {
      var key = 'palette.' + name;
      items.push({
        label: XD.i18n.has(key) ? t(key) : name.charAt(0).toUpperCase() + name.slice(1),
        checked: (s.dash.palette || 'default') === name, swatches: app.palette(name),
        onSelect: function () { app.setPalette(name); }
      });
    });
    items.push({ sep: true }, { heading: t('look.numerals') },
      { label: t('look.western'), hint: '0123456789', checked: s.digits === 'latn', onSelect: function () { app.setDigits('latn'); } },
      { label: t('look.arabicIndic'), hint: '٠١٢٣٤٥٦٧٨٩', checked: s.digits === 'arab', onSelect: function () { app.setDigits('arab'); } });
    D().menu(anchor, items, { align: 'end' });
  }

  /* ---------- page tabs ---------- */
  W.renderTabs = function () {
    var s = st(), el = W.el.tabs;
    if (!el) return;
    D().clear(el);
    var list = h('div.tabs', { role: 'tablist', 'aria-label': t('page.tabs') });
    s.dash.pages.forEach(function (p) {
      var active = p.id === s.pageId;
      var tab = h('button.tab', {
        type: 'button', role: 'tab', 'aria-selected': String(active), tabIndex: active ? 0 : -1, class: active ? 'is-active' : '', dir: 'auto',
        on: {
          click: function () { W.gotoPage(p.id); },
          dblclick: function () { if (st().edit) renamePage(p, tab); },
          keydown: function (e) {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            var tabs = Array.prototype.slice.call(list.querySelectorAll('.tab'));
            var dir = (e.key === 'ArrowRight') !== D().isRTL() ? 1 : -1;
            var next = tabs[(tabs.indexOf(tab) + dir + tabs.length) % tabs.length];
            if (next) { next.focus(); next.click(); }
          }
        }
      }, h('span.tab-name', { text: p.name }));
      list.appendChild(tab);
      if (active && s.edit) {
        var more = D().btn({ label: t('page.options'), icon: 'more', iconOnly: true, kind: 'quiet', class: 'tab-more', onClick: function () { pageMenu(p, more, tab); } });
        list.appendChild(more);
      }
    });
    if (s.edit) list.appendChild(D().btn({ label: t('page.add'), icon: 'plus', iconOnly: true, kind: 'quiet', onClick: addPage }));
    el.appendChild(list);
    el.classList.toggle('is-single', s.dash.pages.length < 2 && !s.edit);
    if (!s.edit) {
      var hidden = app.insights.hidden();
      el.appendChild(h('div.tabs-tools', null, [
        app.ask.trigger(),
        hidden ? D().btn({ label: t('insights.show'), icon: 'bulb', iconOnly: true, kind: 'quiet', onClick: app.insights.toggle }) : null,
        D().btn({ label: t('present.start'), icon: 'screen', kind: 'ghost', class: 'btn--present', onClick: function () { app.present.start(); } })
      ]));
    }
    if (s.edit) {
      var addV = D().btn({ label: t('edit.addVisual'), icon: 'plus', kind: 'ghost', onClick: function () { W.pickVisual(addV); } });
      var addS = D().btn({ label: t('slicer.add'), icon: 'filter', kind: 'ghost', onClick: function () { app.slicers.pickField(addS); } });
      el.appendChild(h('div.tabs-actions', null, [addV, addS]));
    }
  };
  W.gotoPage = function (id) {
    var s = st();
    if (s.pageId === id) return;
    Object.keys(s.selections).forEach(function (vid) { try { s.model.clearFilter('v:' + vid); } catch (_) { /* fine */ } });
    s.selections = {};
    s.pageId = id; s.selected = null; s.focusId = null;
    W.renderTabs();
    W.renderGrid();
    app.slicers.refresh();
    app.panels.render();
    W.el.scroll.scrollTop = 0;
  };
  function addPage() {
    var id = D().uid('p');
    app.change(function (d) { d.pages.push({ id: id, name: t('page.defaultName', { n: d.pages.length + 1 }), visuals: [] }); });
    W.gotoPage(id);
  }
  function renamePage(p, tab) {
    var input = h('input.tab-input', { type: 'text', value: p.name, maxLength: 60, 'aria-label': t('page.rename'), dir: 'auto' });
    var done = false;
    function commit(save) {
      if (done) return;
      done = true;
      var name = input.value.trim();
      if (save && name && name !== p.name) app.change(function (d) { d.pages.forEach(function (x) { if (x.id === p.id) x.name = name; }); });
      else W.renderTabs();
    }
    input.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') commit(true); else if (e.key === 'Escape') commit(false); });
    input.addEventListener('blur', function () { commit(true); });
    input.addEventListener('click', function (e) { e.stopPropagation(); });
    D().clear(tab).appendChild(input);
    input.focus();
    input.select();
  }
  function pageMenu(p, anchor, tab) {
    var s = st();
    var idx = s.dash.pages.indexOf(p);
    var move = function (delta) {
      app.change(function (d) {
        var i = -1;
        d.pages.forEach(function (x, k) { if (x.id === p.id) i = k; });
        var j = i + delta;
        if (i < 0 || j < 0 || j >= d.pages.length) return;
        var tmp = d.pages[i]; d.pages[i] = d.pages[j]; d.pages[j] = tmp;
      });
    };
    D().menu(anchor, [
      { label: t('page.rename'), icon: 'edit', onSelect: function () { renamePage(p, tab); } },
      { label: t('page.duplicate'), icon: 'copy', onSelect: function () {
        var id = D().uid('p');
        app.change(function (d) {
          var copy = JSON.parse(JSON.stringify(p));
          copy.id = id; copy.name = t('common.copyOf', { name: p.name });
          copy.visuals.forEach(function (v) { v.id = D().uid('v'); });
          d.pages.splice(idx + 1, 0, copy);
        });
        W.gotoPage(id);
      } },
      { label: t('page.moveBack'), disabled: idx === 0, onSelect: function () { move(-1); } },
      { label: t('page.moveForward'), disabled: idx === s.dash.pages.length - 1, onSelect: function () { move(1); } },
      { sep: true },
      { label: t('page.delete'), icon: 'trash', danger: true, disabled: s.dash.pages.length < 2, onSelect: function () {
        app.change(function (d) { d.pages = d.pages.filter(function (x) { return x.id !== p.id; }); });
        D().toast({ text: t('toast.pageDeleted', { name: p.name }), action: { label: t('top.undo'), onClick: app.undo } });
      } }
    ]);
  }

  /* ---------- grid + cards ---------- */
  function bindGrid() {
    if (gridBound === W.el.grid) return;
    gridBound = W.el.grid;
    app.grid.attach(W.el.grid, {
      getItems: function () {
        return app.page().visuals.map(function (v) { var l = app.grid.sane(v.layout); return { id: v.id, x: l.x, y: l.y, w: l.w, h: l.h }; });
      },
      preview: function (items, skipId) {
        var rows = 0;
        items.forEach(function (it) {
          rows = Math.max(rows, it.y + it.h);
          var c = W.cards[it.id];
          if (!c) return;
          if (it.id === skipId) { c.el.style.setProperty('--w', it.w); c.el.style.setProperty('--h', it.h); return; }
          place(c.el, it);
        });
        W.el.grid.style.setProperty('--rows', rows);
      },
      commit: function (items, focusId) {
        var map = {};
        items.forEach(function (it) { map[it.id] = it; });
        app.change(function () {
          app.page().visuals.forEach(function (v) { var it = map[v.id]; if (it) v.layout = { x: it.x, y: it.y, w: it.w, h: it.h }; });
        });
        if (focusId && W.cards[focusId]) W.cards[focusId].el.focus();
      },
      select: function (id) { W.select(id); },
      scroller: function () { return W.el.scroll; }
    });
  }
  function place(el, l) {
    el.style.setProperty('--x', l.x); el.style.setProperty('--y', l.y);
    el.style.setProperty('--w', l.w); el.style.setProperty('--h', l.h);
  }

  W.renderGrid = function () {
    var s = st(), grid = W.el.grid;
    if (!grid) return;
    var page = app.page();
    grid.classList.toggle('is-editing', !!s.edit);
    W.el.shell.classList.toggle('is-editing', !!s.edit);
    var keep = {}, rows = 0;
    var empty = grid.querySelector('.grid-empty');
    if (empty) empty.remove();
    page.visuals.forEach(function (v) {
      var c = W.cards[v.id] || (W.cards[v.id] = createCard(v));
      keep[v.id] = true;
      chrome(c, v);
      rows = Math.max(rows, v.layout.y + v.layout.h);
      if (c.el.parentNode !== grid) grid.appendChild(c.el);
    });
    Object.keys(W.cards).forEach(function (id) { if (!keep[id]) dropCard(id); });
    grid.style.setProperty('--rows', rows);
    var veil = W.el.scroll.querySelector('.focus-veil');
    if (s.focusId && !veil) W.el.scroll.appendChild(h('div.focus-veil', { on: { click: function () { W.setFocus(null); } } }));
    if (!s.focusId && veil) veil.remove();
    W.el.scroll.classList.toggle('has-focus', !!s.focusId);
    if (!page.visuals.length) {
      var add = D().btn({ label: t('edit.addVisual'), icon: 'plus', kind: 'primary', onClick: function () { if (!st().edit) W.setEdit(true); W.pickVisual(add); } });
      grid.appendChild(h('div.grid-empty', null, [
        h('h2', { text: t('state.emptyPageTitle') }),
        h('p', { text: t('state.emptyPageText') }),
        add
      ]));
    }
    W.updateData(false);
  };

  function createCard(v) {
    var c = { type: null, handle: null, result: null, sig: null };
    c.titleEl = h('h3.card-title'); // follows the UI direction; a mixed-language title must not jump sides
    var focusBtn = D().btn({ label: t('card.focus'), icon: 'maximize', iconOnly: true, kind: 'quiet', onClick: function (e) { e.stopPropagation(); W.setFocus(st().focusId === v.id ? null : v.id); } });
    var menuBtn = D().btn({ label: t('card.menu'), icon: 'more', iconOnly: true, kind: 'quiet', onClick: function (e) { e.stopPropagation(); cardMenu(v.id, menuBtn); } });
    menuBtn.setAttribute('aria-haspopup', 'menu');
    c.focusBtn = focusBtn;
    c.viz = h('div.card-viz');
    c.state = h('div.card-state', { hidden: true });
    c.el = h('article.card', { data: { id: v.id } }, [
      h('header.card-head', null, [h('span.card-grip', { 'aria-hidden': 'true' }, D().icon('grip')), c.titleEl, h('div.card-actions', null, [focusBtn, menuBtn])]),
      h('div.card-body', null, [c.viz, c.state]),
      h('div.card-resize', { 'aria-hidden': 'true' }, D().icon('resize'))
    ]);
    c.el.addEventListener('click', function () { if (st().edit) W.select(v.id); });
    c.el.addEventListener('focus', function () { if (st().edit && st().selected !== v.id) W.select(v.id); });
    if (typeof ResizeObserver === 'function') {
      var raf = 0;
      c.ro = new ResizeObserver(function () {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(function () { safeResize(c); if (c.type === 'kpi') laterKpis(); });
      });
      c.ro.observe(c.viz);
    }
    return c;
  }
  function safeResize(c) {
    if (c.handle && typeof c.handle.resize === 'function') { try { c.handle.resize(); } catch (_) { /* visual keeps its size */ } }
  }
  function dropCard(id) {
    var c = W.cards[id];
    if (!c) return;
    if (c.ro) c.ro.disconnect();
    disposeHandle(c);
    c.el.remove();
    delete W.cards[id];
  }
  function disposeHandle(c) {
    if (c.handle && typeof c.handle.dispose === 'function') { try { c.handle.dispose(); } catch (_) { /* already disposed */ } }
    c.handle = null; c.type = null; c.sig = null;
    D().clear(c.viz);
  }
  function chrome(c, v) {
    var s = st();
    place(c.el, v.layout);
    var title = app.fields.title(v);
    if (c.titleText !== title + '\u0001' + s.lang) {
      c.titleText = title + '\u0001' + s.lang;
      D().add(D().clear(c.titleEl), app.fields.titleNodes(v, title));
    }
    c.el.setAttribute('aria-label', title);
    c.el.classList.toggle('card--kpi', v.type === 'kpi');
    c.el.classList.toggle('card--hero', v.type === 'kpi' && !!v.highlight);
    cardFilters(c, v);
    c.el.classList.toggle('card--table', viewType(v) === 'table' || v.type === 'matrix');
    c.el.classList.toggle('is-selected', !!s.edit && s.selected === v.id);
    var focused = s.focusId === v.id;
    if (c.el.classList.contains('is-focus') !== focused) {
      c.el.classList.toggle('is-focus', focused);
      D().clear(c.focusBtn).appendChild(D().icon(focused ? 'minimize' : 'maximize'));
      c.focusBtn.setAttribute('aria-label', focused ? t('card.unfocus') : t('card.focus'));
      c.focusBtn.title = focused ? t('card.unfocus') : t('card.focus');
    }
    if (s.edit) { c.el.tabIndex = 0; c.el.setAttribute('aria-description', t('a11y.cardEdit')); }
    else { c.el.removeAttribute('tabindex'); c.el.removeAttribute('aria-description'); }
  }
  // A card with filters of its own says so next to its title.
  function cardFilters(c, v) {
    var list = (v.filters || []).filter(function (f) { return f && f.field != null; }), text = '';
    if (list.length && st().model) { try { text = list.map(function (f) { return XD.ask.describe(f, st().model, st().lang, st().digits); }).join(t('common.listSep')); } catch (_) { text = list.map(function (f) { return f.field; }).join(t('common.listSep')); } }
    if (c.filterText === text) return;
    c.filterText = text;
    if (c.filterEl) { c.filterEl.remove(); c.filterEl = null; }
    if (!text) return;
    c.filterEl = h('span.card-filter', { title: text }, [D().icon('filter', 12), h('bdi', { text: text })]);
    c.titleEl.parentNode.insertBefore(c.filterEl, c.titleEl.nextSibling);
  }
  var CHARTS = /^(bar|column|line|area|combo|pie|donut|treemap|scatter|heatmap|radar|funnel|waterfall|sunburst|sankey|race)$/;
  // A chart can be read as a table for a while (keyboard and screen-reader friendly); nothing is saved.
  function viewType(v) { return st().tableView[v.id] && CHARTS.test(v.type) && v.dimension ? 'table' : v.type; }
  function cardMenu(id, anchor) {
    var s = st(), v = app.findVisual(id);
    var reader = s.embedded && s.viewer;
    var items = [];
    if (!reader) {
      items.push({ label: t('card.edit'), icon: 'edit', onSelect: function () { W.editVisual(id); } });
      items.push({ label: t('card.duplicate'), icon: 'copy', onSelect: function () { W.duplicateVisual(id); } });
    }
    items.push({ label: s.focusId === id ? t('card.unfocus') : t('card.focus'), icon: s.focusId === id ? 'minimize' : 'maximize', onSelect: function () { W.setFocus(s.focusId === id ? null : id); } });
    if (v && app.insights.canExplain(v)) items.push({ label: t('insights.explain'), icon: 'swap', onSelect: function () { app.insights.explain(v); } });
    if (v && CHARTS.test(v.type) && v.dimension) {
      var asTable = !!s.tableView[id];
      items.push({ label: asTable ? t('card.asChart') : t('card.asTable'), icon: asTable ? 'layout' : 'rows', onSelect: function () {
        if (asTable) delete st().tableView[id]; else st().tableView[id] = true;
        var c = W.cards[id], cur = app.findVisual(id);
        if (c && cur) { chrome(c, cur); drawCard(c, cur, true); }
      } });
    }
    items.push({ label: t('card.exportPng'), icon: 'image', onSelect: function () { XD.exporter.downloadVisualPNG(id); } });
    if (!reader) {
      items.push({ sep: true });
      items.push({ label: t('card.delete'), icon: 'trash', danger: true, onSelect: function () { W.removeVisual(id); } });
    }
    D().menu(anchor, items, { align: 'end' });
  }

  /* ---------- drawing visuals ---------- */
  function showState(c, o) {
    c.viz.hidden = true;
    c.state.hidden = false;
    D().clear(c.state);
    c.state.className = 'card-state card-state--' + (o.kind || 'info');
    D().add(c.state, [
      D().icon(o.icon || 'info', 20),
      h('p.state-title', { text: o.title }),
      o.text ? h('p.state-text', { text: o.text, dir: 'auto' }) : null,
      h('div.state-actions', null, (o.actions || (o.action ? [o.action] : [])).map(function (a) {
        return D().btn({ label: a.label, kind: 'ghost', onClick: function (e) { e.stopPropagation(); a.onClick(); } });
      }))
    ]);
    c.sig = null;
  }
  function drawCard(c, v, force) {
    var s = st();
    var miss = app.fields.missing(v);
    if (Array.isArray(v.missing)) v.missing.forEach(function (n) { if (miss.indexOf(n) === -1 && !app.fields.column(n)) miss.push(n); });
    if (miss.length) {
      disposeHandle(c);
      showState(c, {
        kind: 'warning', icon: 'warning', title: t('state.missingTitle'),
        text: t('state.missingText', { fields: miss.map(function (n) { return '«' + n + '»'; }).join(t('common.listSep')) }),
        actions: [
          { label: t('state.pickReplacement'), onClick: function () { W.editVisual(v.id); } },
          { label: t('map.action'), onClick: function () { app.data.matchColumns(); } }
        ]
      });
      return;
    }
    // A measure whose column turned into text: say so instead of drawing a count under a "Total" title.
    var notNum = app.fields.typeIssues(v);
    if (notNum.length) {
      disposeHandle(c);
      showState(c, {
        kind: 'warning', icon: 'warning', title: t('state.typeTitle'),
        text: t('state.typeText', { fields: notNum.map(function (n) { return '«' + n + '»'; }).join(t('common.listSep')) }),
        actions: [
          { label: t('state.treatNumber'), onClick: function () { app.data.setOverride(notNum[0], { type: 'number' }); } },
          { label: t('card.edit'), onClick: function () { W.editVisual(v.id); } }
        ]
      });
      return;
    }
    if (!app.has('viz.render')) {
      showState(c, { kind: 'error', icon: 'warning', title: t('state.errorTitle'), text: t('error.modules') });
      return;
    }
    var view = viewType(v) === v.type ? v : Object.assign({}, v, { type: 'table' });
    var spec = Object.assign({}, view, { layout: null });
    var sig = W.dataVersion + '|' + s.lang + s.theme + s.digits + (s.dash.palette || '') + (s.edit ? 'e' : 'v') + (W.printing ? 'p' : '') + '|' + JSON.stringify(spec) + '|' + JSON.stringify(s.selections[v.id] || null);
    if (!force && c.sig === sig && c.handle) return;
    var result;
    try { result = s.model.query(view, { ignoreKeys: ['v:' + v.id], lang: s.lang, digits: s.digits, limit: view.type === 'table' ? (v.pageSize || app.TABLE_PAGE) : undefined }); }
    catch (err) {
      console.error('[Lawha] query failed for', v.id, err);
      disposeHandle(c);
      showState(c, { kind: 'error', icon: 'warning', title: t('state.errorTitle'), text: t('state.errorQuery'), action: { label: t('card.edit'), onClick: function () { W.editVisual(v.id); } } });
      return;
    }
    c.result = result;
    if (c.type && c.type !== view.type) disposeHandle(c);
    var wasHidden = c.viz.hidden;
    c.viz.hidden = false;
    c.state.hidden = true;
    try {
      var out = XD.viz.render(c.viz, view, result, app.ctxFor(v));
      if (out) c.handle = out;
      c.type = view.type;
      c.sig = sig;
      if (wasHidden) safeResize(c);
    } catch (err2) {
      console.error('[Lawha] render failed for', v.id, err2);
      disposeHandle(c);
      showState(c, { kind: 'error', icon: 'warning', title: t('state.errorTitle'), text: t('state.errorRender'), action: { label: t('common.retry'), onClick: function () { drawCard(c, v, true); } } });
    }
  }
  // Re-queries and re-renders every card on the page. force: ignore the unchanged-spec shortcut.
  // Cards in view are drawn at once. On a heavy page the ones further down follow in the next frames, so a
  // filter click answers immediately instead of freezing while every off-screen visual is recomputed.
  var drawToken = 0, pendingDraw = null, BUDGET = 120;
  function clock() { return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now(); }
  W.updateData = function (force) {
    if (!W.el.grid) return;
    if (force) W.dataVersion++;
    var token = ++drawToken;
    var near = [], far = [];
    var port = W.el.scroll.getBoundingClientRect();
    app.page().visuals.forEach(function (v) {
      var c = W.cards[v.id];
      if (!c) return;
      var r = c.el.getBoundingClientRect();
      (r.bottom >= port.top - 240 && r.top <= port.bottom + 240 ? near : far).push(v);
    });
    var queue = near.concat(far), i = 0;
    var run = function (budget) {
      var start = clock();
      while (i < queue.length) {
        var v = queue[i++], c = W.cards[v.id];
        if (c) drawCard(c, v, false);
        if (budget && i >= near.length && i < queue.length && clock() - start > budget) {
          pendingDraw = { token: token, run: run };
          requestAnimationFrame(function () { if (token === drawToken && pendingDraw && pendingDraw.token === token) run(budget); });
          return;
        }
      }
      if (pendingDraw && pendingDraw.token === token) pendingDraw = null;
      afterDraw();
    };
    run(W.printing ? 0 : BUDGET);
  };
  // Finishes a deferred pass now (before an export reads the cards).
  W.flushDraw = function () { if (pendingDraw && pendingDraw.token === drawToken) pendingDraw.run(0); };
  function afterDraw() {
    normKpis();
    zeroNote();
    app.insights.refresh();
    app.mobile.badge();
  }
  // KPI cards that sit side by side show their figures at one size: the smallest any of them needs.
  function normKpis() {
    if (!W.el.grid || !app.has('viz.render')) return;
    var groups = {};
    app.page().visuals.forEach(function (v) {
      var c = W.cards[v.id];
      if (!c || v.type !== 'kpi' || c.viz.hidden || !c.handle || typeof c.handle.kpiFit !== 'function') return;
      var fit = c.handle.kpiFit();
      if (!fit) return;
      var key = v.layout.y + ':' + v.layout.h;
      (groups[key] = groups[key] || []).push({ c: c, v: v, fs: fit.fontSize });
    });
    Object.keys(groups).forEach(function (key) {
      var g = groups[key];
      var min = Math.min.apply(null, g.map(function (x) { return x.fs; }));
      g.forEach(function (x) {
        var want = x.fs > min ? min : null;
        if ((x.c.kpiCap || null) === want) return;
        x.c.kpiCap = want;
        try { XD.viz.render(x.c.viz, x.v, x.c.result, app.ctxFor(x.v)); } catch (err) { console.warn('[Lawha] KPI size pass failed', err); }
      });
    });
  }
  var kpiRaf = 0;
  function laterKpis() {
    if (kpiRaf) return;
    kpiRaf = requestAnimationFrame(function () { kpiRaf = 0; if (st().screen === 'workspace') normKpis(); });
  }
  // Filters that leave no row at all: one clear message with the way out, above the cards.
  function zeroNote() {
    var s = st(), el = W.el.zero;
    if (!el) return;
    var none = false;
    try { none = s.table.rows.length > 0 && s.model.filteredRowCount() === 0; } catch (_) { none = false; }
    if (el.hidden === !none) return;
    el.hidden = !none;
    D().clear(el);
    if (none) D().add(el, [D().icon('info'), h('p', { text: t('state.noRows') }), D().btn({ label: t('filter.clearAll'), kind: 'ghost', onClick: function () { app.clearFilters(); } })]);
  }
  W.redraw = function (id) {
    var v = app.findVisual(id), c = W.cards[id];
    if (v && c) drawCard(c, v, true);
  };
  // Filters changed in the model (slicer or cross-filter): coalesce into one repaint.
  W.onFilters = function () {
    if (filterTick) return;
    filterTick = requestAnimationFrame(function () {
      filterTick = 0;
      if (st().screen !== 'workspace' || !W.el.grid) return;
      W.dataVersion++;
      W.updateData(false);
      app.slicers.refresh();
    });
    setTimeout(function () { if (filterTick) { cancelAnimationFrame(filterTick); filterTick = 0; W.dataVersion++; W.updateData(false); app.slicers.refresh(); } }, 120);
  };

  // After any spec change.
  W.sync = function (opts) {
    if (!W.el.grid) return;
    if (opts.full) W.renderTop(); else W.updateTopState();
    W.renderTabs();
    app.slicers.render(W.el.slicers);
    W.renderGrid();
    if (opts.panel) app.panels.render();
  };

  /* ---------- actions ---------- */
  W.select = function (id) {
    var s = st();
    if (s.selected === id) return;
    s.selected = id;
    Object.keys(W.cards).forEach(function (k) { W.cards[k].el.classList.toggle('is-selected', !!s.edit && k === id); });
    if (s.edit) s.panel = 'props';
    app.panels.render();
  };
  W.setEdit = function (on) {
    var s = st();
    s.edit = !!on;
    app.mobile.filters(false);
    if (s.edit) { if (!s.panel) s.panel = 'props'; }
    else { s.selected = null; if (s.panel === 'props') s.panel = null; }
    W.renderTop();
    W.renderTabs();
    app.slicers.render(W.el.slicers);
    W.renderGrid();
    app.panels.render();
  };
  W.editVisual = function (id) {
    var s = st();
    if (s.focusId) s.focusId = null;
    s.edit = true; s.selected = id; s.panel = 'props';
    W.renderTop(); W.renderTabs(); app.slicers.render(W.el.slicers); W.renderGrid(); app.panels.render();
    var c = W.cards[id];
    if (c && c.el.scrollIntoView) c.el.scrollIntoView({ block: 'nearest', behavior: D().reducedMotion() ? 'auto' : 'smooth' });
  };
  W.openPanel = function (name) {
    st().panel = name;
    W.renderTop();
    app.panels.render();
  };
  W.closePanel = function () {
    st().panel = null;
    W.renderTop();
    app.panels.render();
  };
  W.setFocus = function (id) {
    st().focusId = id || null;
    W.renderGrid();
    var c = id && W.cards[id];
    if (c) { safeResize(c); c.focusBtn.focus(); }
  };
  W.pickVisual = function (anchor) {
    var pop = D().popover(anchor, app.panels.typeGrid(function (type) { pop.close(false); W.addVisual(type); }, null), { label: t('edit.addVisual'), className: 'pop--types' });
  };
  W.addVisual = function (type) {
    var v = app.panels.newVisual(type);
    app.change(function () {
      var page = app.page();
      var items = page.visuals.map(function (x) { var l = app.grid.sane(x.layout); return { x: l.x, y: l.y, w: l.w, h: l.h }; });
      var slot = app.grid.findSlot(items, v.layout.w, v.layout.h);
      v.layout = slot;
      page.visuals.push(v);
    });
    st().selected = null;
    W.editVisual(v.id);
  };
  W.duplicateVisual = function (id) {
    var src = app.findVisual(id);
    if (!src) return;
    var copy = JSON.parse(JSON.stringify(src));
    copy.id = D().uid('v');
    if (copy.title) copy.title = t('common.copyOf', { name: copy.title });
    app.change(function () {
      var page = app.page();
      var items = page.visuals.map(function (x) { var l = app.grid.sane(x.layout); return { x: l.x, y: l.y, w: l.w, h: l.h }; });
      copy.layout = app.grid.findSlot(items, copy.layout.w, copy.layout.h);
      page.visuals.push(copy);
    });
    if (st().edit) W.select(copy.id);
    var c = W.cards[copy.id];
    if (c && c.el.scrollIntoView) c.el.scrollIntoView({ block: 'nearest' });
  };
  W.removeVisual = function (id) {
    var v = app.findVisual(id);
    if (!v) return;
    var name = app.fields.title(v);
    app.change(function () {
      var page = app.page();
      page.visuals = page.visuals.filter(function (x) { return x.id !== id; });
      var items = page.visuals.map(function (x) { var l = app.grid.sane(x.layout); return { id: x.id, x: l.x, y: l.y, w: l.w, h: l.h }; });
      app.grid.arrange(items, null);
      items.forEach(function (it, i) { page.visuals[i].layout = { x: it.x, y: it.y, w: it.w, h: it.h }; });
    }, { panel: true });
    D().toast({ text: t('toast.visualDeleted', { name: name }), action: { label: t('top.undo'), onClick: app.undo } });
  };

  /* ---------- print + image export support ---------- */
  var printPrev = null;
  W.printMode = function (on) {
    var s = st();
    if (s.screen !== 'workspace' || !W.el.grid) return;
    var root = document.documentElement;
    if (on) {
      if (printPrev) return;
      printPrev = { theme: s.theme };
      W.printing = true;
      root.classList.add('is-printing');
      if (s.theme !== 'light') { s.theme = 'light'; app.applyChrome(); }
      // Sizes change for paper (shorter rows, tables flow instead of scrolling): draw everything for that layout now.
      Object.keys(W.cards).forEach(function (id) { safeResize(W.cards[id]); });
      W.updateData(true);
    } else if (printPrev) {
      W.printing = false;
      root.classList.remove('is-printing');
      if (printPrev.theme !== s.theme) { s.theme = printPrev.theme; app.applyChrome(); }
      W.updateData(true);
      printPrev = null;
      requestAnimationFrame(function () { Object.keys(W.cards).forEach(function (id) { safeResize(W.cards[id]); }); });
    }
  };
  // Geometry and data of the current page for XD.exporter (PNG composition).
  W.snapshot = function (onlyId) {
    var grid = W.el.grid;
    if (!grid) return null;
    W.flushDraw();
    var g = grid.getBoundingClientRect();
    var cards = [];
    app.page().visuals.forEach(function (v) {
      var c = W.cards[v.id];
      if (!c || (onlyId && v.id !== onlyId)) return;
      var r = c.el.getBoundingClientRect();
      var b = c.viz.hidden ? c.state.getBoundingClientRect() : c.viz.getBoundingClientRect();
      cards.push({
        visual: v, title: app.fields.title(v), result: c.result, handle: c.viz.hidden ? null : c.handle,
        stateText: c.viz.hidden ? c.state.textContent : null,
        x: r.left - g.left, y: r.top - g.top, w: r.width, h: r.height,
        bx: b.left - g.left, by: b.top - g.top, bw: b.width, bh: b.height
      });
    });
    return { width: g.width, height: grid.scrollHeight, cards: cards };
  };
})(globalThis.XD = globalThis.XD || {});
