// XD.app.dom: tiny DOM toolkit for the shell (element builder, icons, menus, popovers, dialogs, toasts).
// Everything user-visible is created with textContent; innerHTML is only used for the static icon set below.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var D = (app.dom = {});
  var doc = document;

  D.add = function (el, kids) {
    if (kids == null || kids === false) return el;
    if (Array.isArray(kids)) {
      for (var i = 0; i < kids.length; i++) D.add(el, kids[i]);
    } else if (kids.nodeType) {
      el.appendChild(kids);
    } else {
      el.appendChild(doc.createTextNode(String(kids)));
    }
    return el;
  };

  // h('button.btn.btn--ghost', { text, on: { click }, 'aria-label': '…' }, [children])
  D.h = function (spec, props, kids) {
    var parts = String(spec).split('.');
    var el = doc.createElement(parts[0] || 'div');
    if (parts.length > 1) el.className = parts.slice(1).join(' ');
    if (props) {
      for (var k in props) {
        if (!Object.prototype.hasOwnProperty.call(props, k)) continue;
        var v = props[k];
        if (v == null || v === false) continue;
        if (k === 'text') el.textContent = v;
        else if (k === 'class') el.className = (el.className ? el.className + ' ' : '') + v;
        else if (k === 'on') { for (var e in v) el.addEventListener(e, v[e]); }
        else if (k === 'style') { for (var s in v) { if (s.charAt(0) === '-') el.style.setProperty(s, v[s]); else el.style[s] = v[s]; } }
        else if (k === 'data') { for (var d in v) el.dataset[d] = v[d]; }
        else if (k.indexOf('aria-') === 0 || k === 'role' || k === 'for' || k === 'list') el.setAttribute(k, v === true ? 'true' : v);
        else if (k in el) { try { el[k] = v; } catch (_) { el.setAttribute(k, v); } }
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    return D.add(el, kids);
  };

  D.clear = function (el) { while (el && el.firstChild) el.removeChild(el.firstChild); return el; };
  D.clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
  D.uid = function (prefix) {
    return (prefix || 'x') + Math.random().toString(36).slice(2, 8) + (Date.now() % 46656).toString(36);
  };
  D.debounce = function (fn, ms) {
    var t = null;
    var wrapped = function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { t = null; fn.apply(self, args); }, ms);
    };
    // Runs a pending call now and returns what it returns (undefined when nothing was pending).
    wrapped.flush = function () { if (t) { clearTimeout(t); t = null; return fn(); } return undefined; };
    wrapped.cancel = function () { clearTimeout(t); t = null; };
    return wrapped;
  };
  // Lets the browser paint (progress text, spinners) before a long synchronous step.
  D.nextFrame = function () {
    return new Promise(function (resolve) {
      var done = false;
      var finish = function () { if (!done) { done = true; resolve(); } };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { setTimeout(finish, 0); });
      setTimeout(finish, 60); // hidden tabs do not fire rAF
    });
  };
  D.isRTL = function () { return doc.documentElement.dir === 'rtl'; };
  D.reducedMotion = function () {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
  };

  // Saves a file through the browser (or the desktop app's Save dialog).
  // -> Promise<{ state: 'completed' | 'cancelled' | 'interrupted' | 'unknown', file?, folder? }>. In a browser the
  // outcome cannot be known ('unknown', at once); inside the desktop app it resolves once the Save dialog has been
  // answered and the file written (window.lawhaHost.onDownload).
  var downloadWaiters = [], downloadHooked = false;
  function hookDownloads() {
    if (downloadHooked) return true;
    var host = null;
    try { host = window.lawhaHost; } catch (_) { host = null; }
    try {
      if (!host || typeof host.onDownload !== 'function') return false;
      host.onDownload(function (d) {
        var i = -1;
        for (var k = 0; k < downloadWaiters.length; k++) if (downloadWaiters[k].name === d.name) { i = k; break; }
        if (i < 0 && downloadWaiters.length) i = 0;
        if (i < 0) return;
        var w = downloadWaiters.splice(i, 1)[0];
        w.resolve({ state: d.state || 'unknown', file: d.file || '', folder: d.folder || '' });
      });
      downloadHooked = true;
    } catch (_) { return false; }
    return true;
  }
  D.download = function (blob, fileName) {
    // On a phone the file goes to the share menu (WhatsApp, mail, Files); a plain download is the fallback.
    if (app.mobile && app.mobile.touch() && !hookDownloads()) return app.mobile.shareFile(blob, fileName).then(function (used) { return used ? { state: 'shared' } : saveFile(blob, fileName); });
    return saveFile(blob, fileName);
  };
  function saveFile(blob, fileName) {
    var url = URL.createObjectURL(blob);
    var a = D.h('a', { href: url, download: fileName, style: { display: 'none' } });
    var hooked = hookDownloads();
    var outcome = hooked
      ? new Promise(function (resolve) { downloadWaiters.push({ name: fileName, resolve: resolve }); })
      : Promise.resolve({ state: 'unknown' });
    doc.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 1500);
    if (hooked) outcome.then(function () { URL.revokeObjectURL(url); });
    else setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    return outcome;
  }
  // One hidden file input for the whole app. -> Promise<File | null> (null when the dialog is cancelled).
  // Safari before 16.4 has no "cancel" event: there the dialog closing hands focus back to the window,
  // and a pick that produced no file by then is treated as cancelled, so nothing is left pending.
  var fileInput = null, pendingPick = null;
  D.chooseFile = function (accept) {
    return new Promise(function (resolve) {
      if (pendingPick) pendingPick(null);
      if (!fileInput) {
        fileInput = D.h('input', { type: 'file', style: { display: 'none' }, tabIndex: -1, 'aria-hidden': 'true' });
        fileInput.addEventListener('change', function () { if (pendingPick) pendingPick(fileInput.files && fileInput.files[0] ? fileInput.files[0] : null); });
        fileInput.addEventListener('cancel', function () { if (pendingPick) pendingPick(null); });
        doc.body.appendChild(fileInput);
      }
      var onFocus = function () {
        setTimeout(function () { if (pendingPick === mine && !(fileInput.files && fileInput.files.length)) mine(null); }, 1200);
      };
      var mine = function (file) {
        if (pendingPick !== mine) return;
        pendingPick = null;
        window.removeEventListener('focus', onFocus);
        resolve(file);
      };
      pendingPick = mine;
      fileInput.accept = accept || '';
      try { fileInput.value = ''; } catch (_) { /* some engines only allow the empty string, which this is */ }
      window.addEventListener('focus', onFocus);
      fileInput.click();
    });
  };
  D.safeFileName = function (name, fallback) {
    var s = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    return s || fallback || 'lawha';
  };

  /* ---------- icons: one outline set, 16px, 1.5 stroke ---------- */
  var P = {
    upload: '<path d="M8 10.5V2.5M5 5.2 8 2.3l3 2.9M2.5 10v2.2c0 .7.6 1.3 1.3 1.3h8.4c.7 0 1.3-.6 1.3-1.3V10"/>',
    download: '<path d="M8 2.5v8M5 7.8l3 2.9 3-2.9M2.5 10v2.2c0 .7.6 1.3 1.3 1.3h8.4c.7 0 1.3-.6 1.3-1.3V10"/>',
    file: '<path d="M9 1.8H4.6c-.6 0-1.1.5-1.1 1.1v10.2c0 .6.5 1.1 1.1 1.1h6.8c.6 0 1.1-.5 1.1-1.1V5.3L9 1.8Z"/><path d="M9 1.8v3.5h3.5"/>',
    sheet: '<rect x="2" y="2.5" width="12" height="11" rx="1.3"/><path d="M2 6.2h12M2 9.8h12M6 6.2v7.3"/>',
    refresh: '<path d="M13.3 8a5.3 5.3 0 0 1-9.6 3.1M2.7 8a5.3 5.3 0 0 1 9.6-3.1"/><path d="M12.6 2.2v2.9H9.7M3.4 13.8v-2.9h2.9"/>',
    edit: '<path d="m10.9 2.6 2.5 2.5-7.6 7.6-3.2.7.7-3.2 7.6-7.6Z"/><path d="m9.4 4.1 2.5 2.5"/>',
    undo: '<path d="M5.5 3 2.5 6l3 3"/><path d="M2.8 6h6.4a4 4 0 0 1 0 8H6.5"/>',
    redo: '<path d="m10.5 3 3 3-3 3"/><path d="M13.2 6H6.8a4 4 0 0 0 0 8h2.7"/>',
    sun: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/>',
    moon: '<path d="M13.4 9.6A5.6 5.6 0 0 1 6.4 2.6a5.6 5.6 0 1 0 7 7Z"/>',
    palette: '<path d="M8 1.8a6.2 6.2 0 1 0 0 12.4c.9 0 1.4-.6 1.4-1.3 0-.9-.6-1.2-.6-1.9 0-.6.5-1.1 1.2-1.1h1.5a2.7 2.7 0 0 0 2.7-2.7C14.2 4.2 11.4 1.8 8 1.8Z"/><circle cx="5" cy="7.4" r=".6"/><circle cx="7.3" cy="4.9" r=".6"/><circle cx="10.4" cy="5.4" r=".6"/>',
    more: '<circle cx="8" cy="3.4" r=".7"/><circle cx="8" cy="8" r=".7"/><circle cx="8" cy="12.6" r=".7"/>',
    close: '<path d="m3.5 3.5 9 9M12.5 3.5l-9 9"/>',
    plus: '<path d="M8 3v10M3 8h10"/>',
    check: '<path d="m3 8.4 3.2 3.1L13 4.6"/>',
    chevronDown: '<path d="m4 6 4 4 4-4"/>',
    search: '<circle cx="7" cy="7" r="4.3"/><path d="m10.2 10.2 3.3 3.3"/>',
    filter: '<path d="M2 3.5h12l-4.6 5.3v3.9l-2.8 1V8.8L2 3.5Z"/>',
    maximize: '<path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9.2 6.8M2.5 13.5l4.3-4.3"/>',
    minimize: '<path d="M13.5 6.5h-4v-4M2.5 9.5h4v4M9.5 6.5l4-4M6.5 9.5l-4 4"/>',
    copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.3"/><path d="M10.5 5.5V3.8c0-.7-.6-1.3-1.3-1.3H3.8c-.7 0-1.3.6-1.3 1.3v5.4c0 .7.6 1.3 1.3 1.3h1.7"/>',
    trash: '<path d="M2.8 4.2h10.4M6.3 4.2V2.8h3.4v1.4M4.2 4.2l.6 8.3c0 .6.5 1 1.1 1h4.2c.6 0 1.1-.4 1.1-1l.6-8.3M6.7 7v3.6M9.3 7v3.6"/>',
    image: '<rect x="2" y="2.5" width="12" height="11" rx="1.3"/><circle cx="5.6" cy="6" r="1.1"/><path d="m2.3 11.6 3.3-3 2.6 2.3 2-1.7 3.5 3"/>',
    database: '<ellipse cx="8" cy="4" rx="5" ry="2"/><path d="M3 4v8c0 1.1 2.2 2 5 2s5-.9 5-2V4M3 8c0 1.1 2.2 2 5 2s5-.9 5-2"/>',
    grip: '<circle cx="6" cy="4" r=".8"/><circle cx="10" cy="4" r=".8"/><circle cx="6" cy="8" r=".8"/><circle cx="10" cy="8" r=".8"/><circle cx="6" cy="12" r=".8"/><circle cx="10" cy="12" r=".8"/>',
    warning: '<path d="M8 2.3 14.3 13H1.7L8 2.3Z"/><path d="M8 6.5v3.2M8 11.4v.1"/>',
    info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.3v3.6M8 5.1v.1"/>',
    print: '<path d="M4.5 5.5v-3h7v3M4.5 11h-1c-.6 0-1-.4-1-1V6.5c0-.6.4-1 1-1h9c.6 0 1 .4 1 1V10c0 .6-.4 1-1 1h-1"/><rect x="4.5" y="9" width="7" height="4.5"/>',
    code: '<path d="m5.5 4.5-3.5 3.5 3.5 3.5M10.5 4.5 14 8l-3.5 3.5"/>',
    layout: '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="3" rx="1"/><rect x="9" y="7" width="5" height="7" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/>',
    calendar: '<rect x="2" y="3" width="12" height="11" rx="1.3"/><path d="M2 6.5h12M5.2 1.8v2.4M10.8 1.8v2.4"/>',
    hash: '<path d="M6.2 2.5 5 13.5M11 2.5 9.8 13.5M2.8 6h10.8M2.4 10h10.8"/>',
    text: '<path d="M3 4V3h10v1M8 3v10M6 13h4"/>',
    tag: '<path d="M2.5 2.5h5.2l6 6-5.2 5.2-6-6V2.5Z"/><circle cx="5.4" cy="5.4" r=".7"/>',
    home: '<path d="M2.5 7.4 8 2.5l5.5 4.9v5.3c0 .5-.4.8-.8.8H9.8V9.6H6.2v3.9H3.3c-.4 0-.8-.3-.8-.8V7.4Z"/>',
    clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.3 1.5"/>',
    shield: '<path d="M8 1.8 13 3.6v4.1c0 3-2 5.400-5 6.500-3-1.100-5-3.500-5-6.500V3.600L8 1.800Z"/><path d="m5.800 8 1.600 1.600 2.900-3"/>',
    arrowStart: '<path d="M13 8H3M7 4 3 8l4 4"/>',
    resize: '<path d="M13 6.500 6.500 13M13 10.500 10.500 13"/>',
    json: '<path d="M5.500 2.500c-1.200 0-1.700.6-1.700 1.700v2c0 .9-.5 1.500-1.300 1.800.8.3 1.300.9 1.300 1.800v2c0 1.100.5 1.700 1.700 1.700M10.500 2.500c1.200 0 1.700.6 1.700 1.700v2c0 .9.5 1.500 1.300 1.800-.8.3-1.300.9-1.300 1.800v2c0 1.100-.5 1.700-1.700 1.700"/>',
    bulb: '<path d="M5.800 11.200C4.300 10.300 3.500 8.900 3.500 7.300a4.500 4.500 0 0 1 9 0c0 1.600-.8 3-2.300 3.900v1.100c0 .4-.3.700-.7.700h-3c-.4 0-.7-.3-.7-.7v-1.100Z"/><path d="M6.600 14.700h2.800"/>',
    rise: '<path d="M2.500 11.500 6.300 7.700l2.500 2.300 4.700-5"/><path d="M10 4.800h3.600v3.600"/>',
    fall: '<path d="M2.500 4.800 6.300 8.600l2.500-2.300 4.700 5"/><path d="M10 11.500h3.600V7.900"/>',
    crown: '<path d="M2.500 5.300 5 8l3-4.500L11 8l2.500-2.700-1 6.700h-9l-1-6.700Z"/>',
    swap: '<path d="M3 5.500h9M9.700 3l2.500 2.500L9.700 8M13 10.500H4M6.300 8l-2.500 2.500L6.300 13"/>',
    sliders: '<path d="M2.500 4.800h5M11 4.800h2.500M2.500 11.200H5M8.500 11.200h5"/><circle cx="9.200" cy="4.800" r="1.700"/><circle cx="6.800" cy="11.200" r="1.700"/>',
    share: '<path d="M8 9.500v-7M5.300 4.900 8 2.300l2.700 2.600"/><path d="M5 7H4c-.7 0-1.200.5-1.200 1.200v4.300c0 .7.5 1.200 1.200 1.200h8c.7 0 1.200-.5 1.200-1.200V8.200C13.200 7.500 12.700 7 12 7h-1"/>',
    screen: '<rect x="2" y="2.800" width="12" height="8.200" rx="1.300"/><path d="M6.700 5.200v3.400L9.600 6.900 6.700 5.200ZM8 11v2.500M5.500 13.500h5"/>',
    phone: '<rect x="4.200" y="1.800" width="7.600" height="12.400" rx="1.600"/><path d="M7.200 12h1.600"/>',
    menu: '<path d="M2.500 4.500h11M2.500 8h11M2.500 11.500h7"/>',
    play: '<path d="M5 3.200v9.600L12.500 8 5 3.200Z"/>',
    pause: '<path d="M5.500 3.500v9M10.500 3.500v9"/>',
    next: '<path d="m6 3.500 4.500 4.500L6 12.500"/>',
    prev: '<path d="M10 3.500 5.500 8l4.500 4.500"/>',
    clockAhead: '<path d="M13.900 8A5.900 5.900 0 1 1 8 2.100"/><path d="M8 4.800V8l2.200 1.400M11 2.300l2.400 1.700-1.700 2.300"/>',
    globe: '<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c1.800 1.700 2.700 3.700 2.700 6S9.800 12.300 8 14c-1.800-1.700-2.700-3.700-2.700-6S6.200 3.700 8 2Z"/>',
    rows: '<path d="M2.500 4h11M2.500 8h11M2.500 12h11"/>'
  };
  D.icon = function (name, size) {
    var span = doc.createElement('span');
    span.className = 'ico';
    span.setAttribute('aria-hidden', 'true');
    var s = size || 16;
    span.innerHTML = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + (P[name] || '') + '</svg>';
    return span;
  };
  // The product mark: a board (لوح) laid out as a dashboard, two number tiles over three rising columns, the
  // tallest in the accent. Drawn on a 24-unit grid with nothing thinner than 3 units, so it holds at 16px and at 256px.
  // c: { bg, fg, accent } colours (CSS values); the default follows the theme tokens.
  D.markSVG = function (size, c) {
    c = c || { bg: 'var(--primary)', fg: 'var(--on-primary)', accent: 'var(--mark-accent)' };
    var s = size || 24;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none">' +
      '<rect x="2" y="2" width="20" height="20" rx="5.5" fill="' + c.bg + '"/>' +
      '<rect x="6" y="6" width="5.3" height="3" rx="1" fill="' + c.fg + '" opacity=".55"/>' +
      '<rect x="12.7" y="6" width="5.3" height="3" rx="1" fill="' + c.fg + '" opacity=".55"/>' +
      '<rect x="6" y="15" width="3.2" height="3" rx="1" fill="' + c.fg + '" opacity=".8"/>' +
      '<rect x="10.4" y="12.6" width="3.2" height="5.4" rx="1" fill="' + c.fg + '" opacity=".9"/>' +
      '<rect x="14.8" y="10.4" width="3.2" height="7.6" rx="1" fill="' + c.accent + '"/></svg>';
  };
  D.mark = function (size) {
    var span = doc.createElement('span');
    span.className = 'mark';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = D.markSVG(size || 24);
    return span;
  };

  /* ---------- buttons ---------- */
  // btn({ label, icon, kind: 'primary'|'ghost'|'quiet'|'danger', iconOnly, title, onClick, pressed, disabled })
  D.btn = function (o) {
    var b = D.h('button.btn', {
      type: 'button',
      class: 'btn--' + (o.kind || 'ghost') + (o.iconOnly ? ' btn--icon' : '') + (o.class ? ' ' + o.class : ''),
      title: o.title || (o.iconOnly ? o.label : null),
      'aria-label': o.iconOnly ? o.label : null,
      'aria-pressed': o.pressed == null ? null : String(!!o.pressed),
      disabled: !!o.disabled,
      on: o.onClick ? { click: o.onClick } : null
    });
    if (o.icon) b.appendChild(D.icon(o.icon));
    if (o.label && !o.iconOnly) b.appendChild(D.h('span.btn-label', { text: o.label }));
    if (o.caret) b.appendChild(D.icon('chevronDown', 12));
    return b;
  };

  /* ---------- floating layer ---------- */
  D.layer = layer;
  function layer() {
    var l = doc.getElementById('xd-layer');
    if (!l) { l = D.h('div', { id: 'xd-layer' }); doc.body.appendChild(l); }
    return l;
  }
  var openPop = null;

  // On a phone a menu or a filter opens as a sheet at the bottom edge, where the thumb is.
  D.phone = function () { try { return window.matchMedia('(max-width: 760px), (max-width: 960px) and (max-height: 480px) and (pointer: coarse)').matches; } catch (_) { return false; } };
  D.place = function (pop, anchor, opts) {
    var sheet = D.phone();
    pop.classList.toggle('pop--sheet', sheet);
    if (sheet) { pop.style.left = pop.style.top = pop.style.maxHeight = ''; return; }
    var r = anchor.getBoundingClientRect();
    var pw = pop.offsetWidth, ph = pop.offsetHeight;
    var rtl = D.isRTL();
    var start = (opts && opts.align) !== 'end';
    var left = start !== rtl ? r.left : r.right - pw;
    left = D.clamp(left, 8, Math.max(8, window.innerWidth - pw - 8));
    var top = r.bottom + 6;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    pop.style.maxHeight = Math.max(160, window.innerHeight - 16) + 'px';
  };

  D.closePopover = function () { if (openPop) openPop.close(); };

  // popover(anchor, contentEl, { align, onClose, className, label }) -> { el, close, reposition }
  D.popover = function (anchor, content, opts) {
    opts = opts || {};
    D.closePopover();
    var pop = D.h('div.pop', { class: opts.className || '', role: opts.role || 'dialog', 'aria-label': opts.label || null, tabIndex: -1 }, content);
    layer().appendChild(pop);
    D.place(pop, anchor, opts);
    var closed = false;
    var api = {
      el: pop,
      reposition: function () { if (!closed && doc.body.contains(anchor)) D.place(pop, anchor, opts); },
      close: function (keepFocus) {
        if (closed) return;
        closed = true;
        if (openPop === api) openPop = null;
        doc.removeEventListener('pointerdown', onDown, true);
        doc.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', onResize);
        pop.remove();
        if (anchor && anchor.setAttribute) anchor.setAttribute('aria-expanded', 'false');
        if (keepFocus !== false && anchor && doc.body.contains(anchor) && anchor.focus) { try { anchor.focus({ preventScroll: true }); } catch (_) { /* detached */ } }
        if (opts.onClose) opts.onClose();
      }
    };
    // The keyboard of a phone resizes the window; that must not close the sheet being typed into.
    function onResize() { if (D.phone() && pop.classList.contains('pop--sheet')) return; api.close(); }
    function onDown(e) {
      if (pop.contains(e.target) || (anchor && anchor.contains && anchor.contains(e.target))) return;
      api.close(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); api.close(); }
    }
    setTimeout(function () {
      if (closed) return;
      doc.addEventListener('pointerdown', onDown, true);
      doc.addEventListener('keydown', onKey, true);
      window.addEventListener('resize', onResize);
    }, 0);
    if (anchor && anchor.setAttribute) anchor.setAttribute('aria-expanded', 'true');
    openPop = api;
    var first = pop.querySelector('[autofocus], input, select, button, [tabindex="0"]');
    if (pop.classList.contains('pop--sheet')) first = null; // no keyboard sliding up over the choices
    try { (first || pop).focus({ preventScroll: true }); } catch (_) { /* not focusable */ }
    return api;
  };

  // menu(anchor, items, opts). item: { label, icon, hint, checked, danger, disabled, onSelect, swatches } | { sep: true } | { heading }
  D.menu = function (anchor, items, opts) {
    var list = D.h('div.menu', { role: 'menu' });
    var api;
    items.forEach(function (it) {
      if (!it) return;
      if (it.sep) { list.appendChild(D.h('div.menu-sep', { role: 'separator' })); return; }
      if (it.heading) { list.appendChild(D.h('div.menu-heading', { text: it.heading })); return; }
      var checkable = it.checked != null;
      var row = D.h('button.menu-item', {
        type: 'button',
        role: checkable ? 'menuitemradio' : 'menuitem',
        'aria-checked': checkable ? String(!!it.checked) : null,
        class: (it.danger ? 'is-danger' : '') + (it.checked ? ' is-checked' : ''),
        disabled: !!it.disabled,
        on: { click: function () { api.close(); if (it.onSelect) it.onSelect(); } }
      });
      if (checkable) row.appendChild(it.checked ? D.icon('check') : D.h('span.ico'));
      else if (it.icon) row.appendChild(D.icon(it.icon));
      var body = D.h('span.menu-text', null, [D.h('span', { text: it.label })]);
      if (it.hint) body.appendChild(D.h('small', { text: it.hint }));
      row.appendChild(body);
      if (it.swatches) {
        row.appendChild(D.h('span.swatches', { 'aria-hidden': 'true' }, it.swatches.slice(0, 6).map(function (c) {
          return D.h('i', { style: { background: c } });
        })));
      }
      list.appendChild(row);
    });
    list.addEventListener('keydown', function (e) {
      var rows = Array.prototype.filter.call(list.querySelectorAll('.menu-item'), function (b) { return !b.disabled; });
      var i = rows.indexOf(doc.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); rows[(i + 1) % rows.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); rows[(i - 1 + rows.length) % rows.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); rows[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); rows[rows.length - 1].focus(); }
      else if (e.key === 'Tab') { api.close(); }
    });
    api = D.popover(anchor, list, Object.assign({ role: 'presentation', className: 'pop--menu' }, opts || {}));
    return api;
  };

  /* ---------- dialog ---------- */
  // dialog({ title, text, body, actions: [{ label, value, kind, icon }], dismissValue, wide, className, onOpen }) -> Promise<value>
  D.dialog = function (o) {
    D.closePopover();
    return new Promise(function (resolve) {
      var prev = doc.activeElement;
      var titleId = D.uid('dlg');
      var done = false;
      function finish(v) {
        if (done) return;
        done = true;
        doc.removeEventListener('keydown', onKey, true);
        back.remove();
        if (prev && prev.focus && doc.body.contains(prev)) { try { prev.focus(); } catch (_) { /* gone */ } }
        resolve(v);
      }
      var foot = D.h('div.dialog-foot');
      (o.actions || []).forEach(function (a) {
        var b = D.btn({ label: a.label, kind: a.kind || 'ghost', icon: a.icon, onClick: function () { finish(a.value); } });
        if (a.kind === 'primary' || a.autofocus) b.setAttribute('data-autofocus', '');
        foot.appendChild(b);
      });
      var box = D.h('div.dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, class: (o.wide ? 'dialog--wide' : '') + (o.className ? ' ' + o.className : '') }, [
        D.h('h2.dialog-title', { id: titleId, text: o.title || '' }),
        o.text ? D.h('p.dialog-text', { text: o.text }) : null,
        o.body || null,
        foot
      ]);
      if (o.onOpen) { try { o.onOpen(box); } catch (_) { /* optional hook */ } }
      var back = D.h('div.backdrop', { on: { pointerdown: function (e) { if (e.target === back) finish(o.dismissValue); } } }, box);
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(o.dismissValue); return; }
        if (e.key !== 'Tab') return;
        var f = box.querySelectorAll('button:not([disabled]), input, select, textarea, [tabindex="0"]');
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (!box.contains(doc.activeElement)) { e.preventDefault(); first.focus(); }
      }
      doc.addEventListener('keydown', onKey, true);
      layer().appendChild(back);
      var target = box.querySelector('[data-autofocus]') || box.querySelector('button, input');
      if (target) target.focus();
    });
  };

  /* ---------- toasts ---------- */
  // toast({ text, list: [], kind: 'info'|'success'|'warning'|'error', action: { label, onClick }, duration })
  D.toast = function (o) {
    if (typeof o === 'string') o = { text: o };
    var host = doc.getElementById('xd-toasts');
    if (!host) {
      host = D.h('div', { id: 'xd-toasts', role: 'status', 'aria-live': 'polite' });
      doc.body.appendChild(host);
    }
    var kind = o.kind || 'info';
    var el = D.h('div.toast', { class: 'toast--' + kind });
    var icon = kind === 'success' ? 'check' : kind === 'info' ? 'info' : 'warning';
    el.appendChild(D.icon(icon));
    var body = D.h('div.toast-body', null, [D.h('p', { text: o.text })]);
    if (o.list && o.list.length) {
      body.appendChild(D.h('ul', null, o.list.slice(0, 8).map(function (s) { return D.h('li', null, D.h('bdi', { text: s })); })));
      if (o.list.length > 8 && o.more) body.appendChild(D.h('p.toast-more', { text: o.more }));
    }
    el.appendChild(body);
    var timer = null;
    function close() { clearTimeout(timer); el.classList.add('is-leaving'); setTimeout(function () { el.remove(); }, 180); }
    if (o.action) {
      el.appendChild(D.btn({ label: o.action.label, kind: 'quiet', onClick: function () { close(); o.action.onClick(); } }));
    }
    el.appendChild(D.btn({ label: (app.t ? app.t('common.dismiss') : 'Dismiss'), icon: 'close', iconOnly: true, kind: 'quiet', onClick: close }));
    host.appendChild(el);
    while (host.children.length > 4) host.firstChild.remove();
    var ms = o.duration != null ? o.duration : (o.list && o.list.length) || kind === 'error' ? 12000 : 5000;
    if (ms > 0) {
      timer = setTimeout(close, ms);
      el.addEventListener('pointerenter', function () { clearTimeout(timer); });
      el.addEventListener('focusin', function () { clearTimeout(timer); });
    }
    return { close: close };
  };

  /* ---------- busy overlay (file reading / building) ---------- */
  var busyEl = null;
  D.busy = function (title, step) {
    if (!busyEl) {
      busyEl = D.h('div.busy', { role: 'alert', 'aria-busy': 'true' }, [
        D.h('div.busy-box', null, [
          D.h('div.busy-title'),
          D.h('div.busy-bar', null, D.h('i')),
          D.h('div.busy-step')
        ])
      ]);
      layer().appendChild(busyEl);
    }
    busyEl.querySelector('.busy-title').textContent = title || '';
    busyEl.querySelector('.busy-step').textContent = step || '';
    return D.nextFrame();
  };
  D.idle = function () { if (busyEl) { busyEl.remove(); busyEl = null; } };

  /* ---------- small form helpers ---------- */
  // select({ value, options: [{ value, label, disabled }], onChange, label })
  D.select = function (o) {
    var sel = D.h('select.input', { 'aria-label': o.label || null, id: o.id || null, disabled: !!o.disabled });
    (o.options || []).forEach(function (op) {
      var el = D.h('option', { value: op.value == null ? '' : String(op.value), text: op.label, disabled: !!op.disabled });
      if (String(op.value == null ? '' : op.value) === String(o.value == null ? '' : o.value)) el.selected = true;
      sel.appendChild(el);
    });
    if (o.onChange) sel.addEventListener('change', function () { o.onChange(sel.value); });
    return sel;
  };
  D.field = function (label, control, hint) {
    var id = control.id || D.uid('f');
    control.id = id;
    return D.h('div.field', null, [
      D.h('label.field-label', { for: id, text: label }),
      control,
      hint ? D.h('p.field-hint', { text: hint }) : null
    ]);
  };
  D.toggle = function (label, checked, onChange) {
    var input = D.h('input', { type: 'checkbox', checked: !!checked, on: { change: function () { onChange(input.checked); } } });
    return D.h('label.check', null, [input, D.h('span', { text: label })]);
  };
})(globalThis.XD = globalThis.XD || {});
