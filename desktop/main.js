// Lawha desktop (Electron main process). Shows the start-mode choice, then the app in one window.
//   Offline (default): the copy of Lawha.html built into the exe; nothing leaves the computer (desktop/policy.js).
//   Online: the latest web version from GitHub Pages when its signed pages.json vouches for it and it is not older
//           than the built-in copy (else the built-in copy, also when Pages does not answer within 6 s), plus signed
//           update checks for the exe. The page itself still never reaches the network.
// Either way the page is served as lawha://app/index.html, so saved dashboards are shared by both modes.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { app, Menu, ipcMain, nativeTheme, protocol, screen, session } = require('electron');
const C = require('./constants');
const log = require('./log');
const settings = require('./settings');
const policy = require('./policy');
const strings = require('./strings');
const signing = require('./signing');
const swap = require('./swap');
const { createUpdater, newer, parseVersion, readCapped } = require('./updater');
const hidden = require('./hidden');

/* ---------- before ready ---------- */
// LAWHA_USER_DATA: test builds, or a hidden (test) run of the release exe, so a check never touches the user's data.
const userDataOverride = process.env.LAWHA_USER_DATA && (C.TEST_BUILD || hidden.HIDDEN) ? path.resolve(process.env.LAWHA_USER_DATA) : null;
const userData = userDataOverride || path.join(app.getPath('appData'), 'Lawha');
app.setPath('userData', userData);
log.init(userData);
settings.load(userData);
const RELEASE = !C.TEST_BUILD;
const droppedSwitches = policy.quietSwitches(app, hidden.HIDDEN, { release: RELEASE, extraHosts: policy.systemProxyHosts() });
if (droppedSwitches.length) log.warn('release build: ignored command-line switches', droppedSwitches);
if (C.ignoredTestVars().length) log.warn('release build: ignored test variables', C.ignoredTestVars());
if (process.env.LAWHA_USER_DATA && !userDataOverride) log.warn('release build: LAWHA_USER_DATA ignored (only honoured with LAWHA_TEST_HIDDEN=1)');
// Test builds only: pretend this version is broken (it quits at once, exit code 0), for the update rollback test.
if (C.testEnv('LAWHA_TEST_BREAK_VERSION') === app.getVersion()) {
  log.warn('LAWHA_TEST_BREAK_VERSION: this version quits at start');
  app.exit(0);
}
app.setAppUserModelId('com.aivision.lawha');
protocol.registerSchemesAsPrivileged([{
  scheme: C.APP_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true }
}]);

const DEV = !app.isPackaged || process.argv.includes('--dev');
const FILE_RE = /\.(xlsx|xlsm|xlsb|xls|csv|tsv|txt|ods)$/i;
const MAX_OPEN_BYTES = 512 * 1024 * 1024;
const UPDATER_DIR = path.join(userData, 'updater');
const CSP = [
  "default-src 'none'", "script-src 'unsafe-inline' 'unsafe-eval'", "style-src 'unsafe-inline'",
  'font-src data:', 'img-src data: blob:', 'media-src data: blob:', 'connect-src data: blob:', 'worker-src blob:',
  "frame-src 'none'", "child-src blob:", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "manifest-src 'none'"
].join('; ');

let mode = settings.get('mode') || 'offline';   // the mode the app is running in now
let html = null;                                 // Buffer served as lawha://app/index.html
let source = 'bundled';                          // 'bundled' | 'online' | 'bundled-fallback'
let fallbackReason = null;                       // 'unreachable' | 'unverified' | 'older' with 'bundled-fallback'
let mainWin = null;
let modeWin = null;
let modeResolve = null;
let pendingFile = null;                          // absolute path handed over by "Open with" / drag onto the exe
let missingFiles = [];                           // file arguments that could not be found (told once the page is up)
let pageLang = null;
let menuLang = null;
let booting = true;                              // until the main window exists
let rolledBack = null;                           // version of an update that was rolled back (told once)
// The session the main process uses for GitHub (Pages, updates). The page's own session never reaches the network
// in either mode (desktop/policy.js); only this one may, and only in Online mode. Created when the app is ready.
let netSession = null;
const osLang = (() => {
  let l = '';
  try { l = (app.getPreferredSystemLanguages && app.getPreferredSystemLanguages()[0]) || ''; } catch (_) { l = ''; }
  if (!l) try { l = app.getLocale() || ''; } catch (_) { l = ''; }
  return /^ar\b/i.test(l) ? 'ar' : 'en';
})();
const uiLang = () => pageLang || osLang;

process.on('uncaughtException', (err) => log.error('uncaught', err));
process.on('unhandledRejection', (err) => log.error('unhandled rejection', err));

/* ---------- helpers ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function bundledPath() {
  return app.isPackaged ? path.join(process.resourcesPath, 'Lawha.html') : path.join(__dirname, '..', 'dist', 'Lawha.html');
}
function iconPath() {
  const p = path.join(__dirname, '..', 'build', 'icon.ico');
  return !app.isPackaged && fs.existsSync(p) ? p : undefined;
}
// The version a built page carries (<meta name="lawha-build">, scripts/build.mjs). -> 'x.y.z' | null
function pageVersion(buf) {
  if (!buf) return null;
  const m = /<meta name="lawha-build" content="(\d+\.\d+\.\d+)">/.exec(buf.subarray(0, 8192).toString('utf8'));
  return m ? m[1] : null;
}
// A file argument -> absolute path. The portable launcher starts the app in its own unpack folder, so a relative path
// is tried against the folder Lawha was started from (LAWHA_LAUNCH_CWD, kept by the launcher; see
// scripts/dist-exe.mjs), the exe's own folder, then the current folder.
function fileFromArgv(argv, cwd) {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  const bases = [cwd, process.env.LAWHA_LAUNCH_CWD, process.env.PORTABLE_EXECUTABLE_DIR, process.cwd()].filter(Boolean);
  for (const a of args) {
    if (!a || a.startsWith('-') || a === '.' || !FILE_RE.test(a)) continue;
    const tries = path.isAbsolute(a) ? [a] : bases.map((b) => path.resolve(b, a));
    const found = tries.find((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } });
    if (found) return found;
    log.warn('file argument not found', a, tries);
    missingFiles.push(path.basename(a));
  }
  return null;
}
// Links go to the system browser only when the main process asks (menu, About, update dialog) and only for the
// project's own pages (constants.externalUrl). A page can never open one: everything it tries is refused and logged.
function openExternal(url) {
  const href = C.externalUrl(url);
  if (href) { hidden.openExternal(href); return true; }
  log.info('refused to open', String(url).slice(0, 200));
  return false;
}
function refusePageLink(url) { log.info('refused a link from the page', String(url).slice(0, 200)); }
function fromApp(e) {
  const url = (e.senderFrame && e.senderFrame.url) || '';
  return url.startsWith(C.APP_ORIGIN + '/') && !e.senderFrame.parent && !!mainWin && !mainWin.isDestroyed() && e.sender === mainWin.webContents;
}
function appLoaded() {
  return !!(mainWin && !mainWin.isDestroyed() && mainWin.webContents.getURL().startsWith(C.APP_ORIGIN + '/'));
}
function refreshPageLang() {
  if (!appLoaded()) return Promise.resolve(uiLang());
  return mainWin.webContents.executeJavaScript('(function(){try{return XD.app.state.lang}catch(e){return null}})()', true)
    .then((l) => { if (l === 'ar' || l === 'en') pageLang = l; applyLang(); return uiLang(); }, () => uiLang());
}
// Window title and menus follow the page's language.
function applyLang() {
  const lang = uiLang();
  if (mainWin && !mainWin.isDestroyed()) mainWin.setTitle(strings.pick(lang).windowTitle);
  if (menuLang !== lang + mode) {
    menuLang = lang + mode;
    Menu.setApplicationMenu(buildMenu());
    log.info('window language', lang, strings.pick(lang).windowTitle);
  }
}
// The notice in the window: text (one language) or { texts: { en, ar } } (both, the page's language first).
function toast(msg, progress, duration) {
  if (!mainWin || mainWin.isDestroyed()) return;
  const m = msg && typeof msg === 'object' ? msg : { text: msg || null };
  mainWin.webContents.send('lawha:toast', { ...m, progress: progress == null ? null : progress, duration: duration == null ? null : duration });
}
// Saves what the page still holds (XD.app.flushNow, src/ui/app.js). At most 2 s.
async function flushPage() {
  if (!appLoaded()) return;
  const js = '(function(){try{return window.XD&&XD.app&&XD.app.flushNow?Promise.resolve(XD.app.flushNow()).then(function(){return true}):false}catch(e){return false}})()';
  const r = await Promise.race([mainWin.webContents.executeJavaScript(js, true).catch(() => false), sleep(2000).then(() => 'timeout')]);
  log.info('page saved before closing', r);
}

// Holding Shift while Lawha starts (until the start window would appear) shows the mode choice even when a choice is
// remembered. A PowerShell probe starts before the app is ready and looks every 100 ms for 1.6 s.
function shiftProbe() {
  if (C.testEnv('LAWHA_TEST_SHIFT') === '1' && hidden.HIDDEN) { log.info('LAWHA_TEST_SHIFT: Shift counts as held'); return Promise.resolve(true); }
  if (process.platform !== 'win32' || hidden.HIDDEN) return Promise.resolve(false);
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = 'Add-Type -AssemblyName System.Windows.Forms; for ($i = 0; $i -lt 16; $i++) { if (([int][System.Windows.Forms.Control]::ModifierKeys -band 0x10000) -ne 0) { "SHIFT"; exit }; Start-Sleep -Milliseconds 100 }; "NO"';
  return new Promise((resolve) => {
    execFile(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 4000 },
      (err, out) => resolve(/SHIFT/.test(String(out || ''))));
  });
}

/* ---------- the page: bundled copy or latest from GitHub Pages ---------- */
// -> { buf, version } or { reason: 'unreachable' | 'unverified' | 'older' }
async function fetchPages(bundledVersion) {
  const deadline = Date.now() + C.PAGES_TIMEOUT_MS;
  const get = async (url, max) => {
    const left = deadline - Date.now();
    if (left <= 200) throw new Error('no time left');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), left);
    try {
      const res = await netSession.fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': C.USER_AGENT, 'Cache-Control': 'no-cache' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await readCapped(res, max);
    } finally { clearTimeout(timer); }
  };
  let manifest;
  try { manifest = JSON.parse((await get(C.PAGES_URL + 'pages.json', C.MAX_JSON_BYTES)).toString('utf8')); }
  catch (err) { log.info('pages unreachable', C.PAGES_URL + 'pages.json', String(err && err.message)); return { reason: 'unreachable' }; }
  if (!signing.verify(manifest, 'pages', C.PUBLIC_KEYS) || !parseVersion(manifest.version) || !/^[a-f0-9]{64}$/i.test(String(manifest.sha256 || ''))) {
    log.warn('pages: pages.json is not signed by the release key; using the built-in copy');
    return { reason: 'unverified' };
  }
  if (newer(bundledVersion, manifest.version)) {
    log.info('pages older than bundled', { pages: manifest.version, bundled: bundledVersion });
    return { reason: 'older' };
  }
  let buf;
  try { buf = await get(C.PAGES_URL + 'index.html', C.MAX_PAGE_BYTES); }
  catch (err) { log.info('pages unreachable', C.PAGES_URL + 'index.html', String(err && err.message)); return { reason: 'unreachable' }; }
  const sha = require('crypto').createHash('sha256').update(buf).digest('hex');
  if (sha !== String(manifest.sha256).toLowerCase() || pageVersion(buf) !== manifest.version) {
    log.warn('pages: index.html does not match the signed pages.json', { sha, expected: manifest.sha256, meta: pageVersion(buf), version: manifest.version });
    return { reason: 'unverified' };
  }
  log.info('pages: latest web version loaded', { version: manifest.version, bytes: buf.length });
  return { buf, version: manifest.version };
}
async function prepareHtml() {
  const bundled = fs.readFileSync(bundledPath());
  fallbackReason = null;
  if (mode === 'online') {
    const r = await fetchPages(pageVersion(bundled) || app.getVersion());
    if (r.buf) { html = r.buf; source = 'online'; return; }
    source = 'bundled-fallback';
    fallbackReason = r.reason;
  } else source = 'bundled';
  html = bundled;
}
function serve(request) {
  let u;
  try { u = new URL(request.url); } catch (_) { return new Response('Bad request', { status: 400 }); }
  if (u.host === 'app' && (u.pathname === '/' || u.pathname === '/index.html') && html) {
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP, 'cache-control': 'no-store' } });
  }
  return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
}

/* ---------- the start-mode window ---------- */
function askMode(current) {
  if (modeWin && !modeWin.isDestroyed()) { hidden.focus(modeWin); return new Promise((r) => { const prev = modeResolve; modeResolve = (v) => { if (prev) prev(v); r(v); }; }); }
  return new Promise((resolve) => {
    modeResolve = resolve;
    const dark = nativeTheme.shouldUseDarkColors;
    modeWin = hidden.create({
      width: 880, height: 648, useContentSize: true, resizable: false, maximizable: false, fullscreenable: false,
      show: false, title: strings.pick(osLang).windowTitle, backgroundColor: dark ? '#0a0b0b' : '#f1f5f5', icon: iconPath(),
      parent: mainWin && !mainWin.isDestroyed() ? mainWin : undefined, modal: !!(mainWin && !mainWin.isDestroyed()),
      webPreferences: { preload: path.join(__dirname, 'mode-preload.js'), contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: true, sandbox: true, spellcheck: false, devTools: DEV }
    });
    modeWin.removeMenu();
    modeWin.setContentSize(880, 648); // a fixed-size frame on Windows can come out taller than asked
    modeWin.on('page-title-updated', (e) => e.preventDefault());
    modeWin.webContents.setWindowOpenHandler(({ url }) => { refusePageLink(url); return { action: 'deny' }; });
    modeWin.webContents.on('will-navigate', (e, url) => { e.preventDefault(); refusePageLink(url); });
    modeWin.webContents.once('did-finish-load', () => swap.reportHealthy(UPDATER_DIR, app.getVersion()));
    modeWin.once('ready-to-show', () => { hidden.show(modeWin); hidden.focus(modeWin); });
    modeWin.on('closed', () => { modeWin = null; const r = modeResolve; modeResolve = null; if (r) r(null); });
    modeWin.loadFile(path.join(__dirname, 'mode.html'), {
      query: { lang: osLang, version: app.getVersion(), current: current || '', remember: settings.get('remember') ? '1' : '' }
    });
  });
}
ipcMain.handle('lawha-mode:choose', (e, choice) => {
  if (!modeWin || e.sender !== modeWin.webContents) return false;
  const m = choice && (choice.mode === 'online' || choice.mode === 'offline') ? choice.mode : null;
  if (!m) return false;
  settings.set({ mode: m, remember: !!choice.remember });
  const r = modeResolve; modeResolve = null;
  if (r) r(m);
  setImmediate(() => { if (modeWin && !modeWin.isDestroyed()) modeWin.close(); });
  return true;
});

/* ---------- the main window ---------- */
function startBounds() {
  const area = screen.getPrimaryDisplay().workAreaSize;
  const def = { width: Math.min(1440, area.width), height: Math.min(900, area.height) };
  const b = settings.get('bounds');
  if (!b || !(b.width >= 600) || !(b.height >= 400)) return def;
  const d = screen.getDisplayMatching(b).workArea;
  const visible = b.x < d.x + d.width - 80 && b.x + b.width > d.x + 80 && b.y >= d.y - 10 && b.y < d.y + d.height - 60;
  return visible ? b : def;
}
function createMain() {
  const b = startBounds();
  mainWin = hidden.create({
    ...b, minWidth: 1024, minHeight: 700, show: false, title: strings.pick(uiLang()).windowTitle, autoHideMenuBar: true, icon: iconPath(),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0b0b' : '#f1f5f5',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: true, sandbox: true, spellcheck: false, devTools: DEV, webSecurity: true }
  });
  if (settings.get('maximized')) hidden.maximize(mainWin);
  const win = mainWin;
  const wc = win.webContents;
  win.on('page-title-updated', (e) => e.preventDefault());
  wc.setWindowOpenHandler(({ url }) => { refusePageLink(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(C.APP_ORIGIN + '/')) { e.preventDefault(); refusePageLink(url); } });
  wc.on('will-redirect', (e, url) => { if (!url.startsWith(C.APP_ORIGIN + '/')) e.preventDefault(); });
  wc.on('did-finish-load', () => {
    if (!wc.getURL().startsWith(C.APP_ORIGIN + '/')) return;
    swap.reportHealthy(UPDATER_DIR, app.getVersion());
    refreshPageLang();
    if (source === 'bundled-fallback' && (fallbackReason === 'unreachable' || fallbackReason === 'unverified')) {
      const key = fallbackReason === 'unreachable' ? 'fallbackOffline' : 'fallbackUnverified';
      setTimeout(() => toast({ texts: strings.both(key) }, null, 20000), 1200);
    }
    if (rolledBack) {
      const v = rolledBack; rolledBack = null;
      setTimeout(() => toast({ texts: strings.both('rolledBack', v, app.getVersion()) }, null, 0), 1500);
    }
    if (missingFiles.length) {
      const names = missingFiles.join(', '); missingFiles = [];
      setTimeout(() => toast({ texts: strings.both('fileNotFound', names) }, null, 20000), 1800);
    }
    if (pendingFile) deliverFile();
  });
  wc.on('render-process-gone', (e, d) => log.error('renderer gone', d));
  wc.on('context-menu', (e, p) => contextMenu(p));
  // The first close waits (at most 2 s) for the page to save the last edit, then closes for real.
  let flushed = false;
  win.on('close', (e) => {
    if (!hidden.HIDDEN) { try { settings.set({ bounds: win.getNormalBounds(), maximized: win.isMaximized() }); } catch (_) { /* closing */ } }
    if (flushed) return;
    e.preventDefault();
    flushed = true;
    flushPage().finally(() => { if (!win.isDestroyed()) win.destroy(); });
  });
  win.on('closed', () => { if (mainWin === win) mainWin = null; });
  return win;
}
async function loadApp() {
  const win = mainWin;
  let shown = win.isVisible();
  const show = () => { if (!shown && !win.isDestroyed()) { shown = true; hidden.show(win); } };
  win.once('ready-to-show', show);
  setTimeout(show, 8000);
  await policy.applyProxy(netSession, mode);
  if (mode === 'online') {
    await win.loadFile(path.join(__dirname, 'splash.html'), { query: { lang: osLang } }).catch((err) => log.warn('splash', err));
    show();
  }
  await prepareHtml();
  log.info('loading app', { mode, source, reason: fallbackReason, bytes: html.length, page: pageVersion(html) });
  applyLang();
  await win.loadURL(C.APP_URL).catch((err) => log.error('load app', err));
  show();
}

/* ---------- opening a file passed on the command line ---------- */
// Waits until the app has booted and finished restoring the last session, then hands the file to the page:
// XD.app.openFile(buffer, name, { ask }) (src/ui/data.js), or XD.app.data.open(..., 'new') in an older page.
// ask = the window was already in use (a second start of Lawha): an open dashboard asks "update or open as new".
const DELIVER = (ask) => `(function () {
  var host = window.lawhaHost; if (!host || !host.takePendingFile) return false;
  var t0 = Date.now();
  function ready() {
    var a = window.XD && XD.app;
    return a && a.data && typeof a.data.open === 'function' && a.state && !document.querySelector('.busy') &&
      (!document.fonts || document.fonts.status === 'loaded') && Date.now() - t0 > 1800;
  }
  function go() {
    if (!ready()) { if (Date.now() - t0 < 60000) setTimeout(go, 200); return; }
    host.takePendingFile().then(function (f) {
      if (!f) return;
      var buf = f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength);
      if (typeof XD.app.openFile === 'function') XD.app.openFile(buf, f.name, { ask: ${ask ? 'true' : 'false'} });
      else XD.app.data.open({ buffer: buf, fileName: f.name }, 'new');
    });
  }
  go();
  return true;
})()`;
function deliverFile(ask) {
  if (!appLoaded()) return;
  mainWin.webContents.executeJavaScript(DELIVER(!!ask), true).catch((err) => log.warn('deliver file', err));
  mainWin.webContents.send('lawha:file-ready', path.basename(pendingFile));
}
ipcMain.handle('lawha:take-file', (e) => {
  if (!fromApp(e) || !pendingFile) return null;
  const p = pendingFile; pendingFile = null;
  try {
    const st = fs.statSync(p);
    if (!st.isFile() || st.size > MAX_OPEN_BYTES) return null;
    return { name: path.basename(p), data: new Uint8Array(fs.readFileSync(p)) };
  } catch (err) { log.warn('could not read', p, err); return null; }
});

/* ---------- menus and dialogs ---------- */
// The menu's and context menu's "About" open the page's own bilingual About; the native box is the fallback while
// the page is not loaded (and what lawhaHost.about() asks for).
async function about() {
  if (appLoaded()) {
    const ok = await mainWin.webContents.executeJavaScript('(function(){try{if(XD.app.brand&&XD.app.brand.about){XD.app.brand.about();return true}}catch(e){}return false})()', true).catch(() => false);
    if (ok) return null;
  }
  return nativeAbout();
}
async function nativeAbout() {
  await refreshPageLang();
  const T = strings.pick(uiLang());
  const online = mode === 'online';
  const v = app.getVersion();
  const buttons = [T.ok, T.changeMode].concat(online ? [T.checkUpdates] : [], [T.projectPage]);
  const r = await hidden.messageBox(mainWin, {
    type: 'info', title: T.about, message: T.windowTitle,
    detail: T.aboutDetail(v, online ? T.modeOnline : T.modeOffline, online),
    buttons, defaultId: 0, cancelId: 0, noLink: true
  });
  const picked = buttons[r.response];
  if (picked === T.changeMode) return chooseMode();
  if (picked === T.checkUpdates) return updater.check(true);
  if (picked === T.projectPage) openExternal(C.REPO_URL);
  return null;
}
async function chooseMode() {
  const chosen = await askMode(mode);
  if (!chosen) return mode;
  if (chosen !== mode) {
    await flushPage();
    mode = chosen;
    log.info('mode changed', mode);
    pageLang = null;
    menuLang = null;
    await loadApp();
    if (mode === 'online') setTimeout(() => updater.check(false), 2500);
  }
  return mode;
}
function buildMenu() {
  const T = strings.pick(uiLang());
  const online = mode === 'online';
  return Menu.buildFromTemplate([
    { label: T.menuApp, submenu: [
      { label: T.about, click: () => about() },
      { label: T.startMode, click: () => chooseMode() }
    ].concat(online ? [{ label: T.checkUpdates, click: () => updater.check(true) }] : [], [
      { label: T.projectPage, click: () => openExternal(C.REPO_URL) },
      { type: 'separator' },
      { label: T.quit, role: 'quit' }
    ]) },
    // Shown for discoverability; the keys themselves stay with the page (its own Ctrl+Z / Ctrl+Y undo).
    { label: T.menuEdit, submenu: [
      { label: T.undo, role: 'undo', registerAccelerator: false }, { label: T.redo, role: 'redo', registerAccelerator: false }, { type: 'separator' },
      { label: T.cut, role: 'cut', registerAccelerator: false }, { label: T.copy, role: 'copy', registerAccelerator: false },
      { label: T.paste, role: 'paste', registerAccelerator: false }, { label: T.selectAll, role: 'selectAll', registerAccelerator: false }
    ] },
    { label: T.menuView, submenu: [
      { label: T.reload, accelerator: 'CmdOrCtrl+R', click: async () => { if (mainWin) { await flushPage(); mainWin.webContents.reload(); } } },
      { label: T.fullscreen, accelerator: 'F11', click: () => { if (mainWin) hidden.setFullScreen(mainWin, !mainWin.isFullScreen()); } },
      { type: 'separator' },
      { label: T.zoomIn, role: 'zoomIn' }, { label: T.zoomOut, role: 'zoomOut' }, { label: T.zoomReset, role: 'resetZoom' }
    ].concat(DEV ? [{ type: 'separator' }, { label: T.devtools, accelerator: 'F12', click: () => { if (mainWin) mainWin.webContents.toggleDevTools(); } }] : []) }
  ]);
}
function contextMenu(p) {
  refreshPageLang();
  const T = strings.pick(uiLang());
  const items = [];
  if (p.isEditable) {
    items.push({ label: T.cut, role: 'cut', enabled: p.editFlags.canCut }, { label: T.copy, role: 'copy', enabled: p.editFlags.canCopy },
      { label: T.paste, role: 'paste', enabled: p.editFlags.canPaste }, { label: T.selectAll, role: 'selectAll' });
  } else if (p.selectionText && p.selectionText.trim()) items.push({ label: T.copy, role: 'copy' });
  if (items.length) items.push({ type: 'separator' });
  items.push({ label: T.startMode, click: () => chooseMode() });
  if (mode === 'online') items.push({ label: T.checkUpdates, click: () => updater.check(true) });
  items.push({ label: T.about, click: () => about() });
  hidden.popup(Menu.buildFromTemplate(items), mainWin);
}

/* ---------- the page's host API (preload.js) ---------- */
ipcMain.on('lawha:info', (e) => { e.returnValue = { version: app.getVersion(), mode, source, pendingFile: pendingFile ? path.basename(pendingFile) : null, hidden: hidden.HIDDEN }; });
ipcMain.on('lawha:test-hidden', (e) => { e.returnValue = hidden.HIDDEN; });
ipcMain.on('lawha:close-window', (e) => { if (fromApp(e)) mainWin.close(); });
ipcMain.on('lawha:lang', (e, l) => { if (fromApp(e) && (l === 'ar' || l === 'en') && l !== pageLang) { pageLang = l; applyLang(); } });
ipcMain.handle('lawha:test-capture', (e) => hidden.capture(e.sender));
ipcMain.handle('lawha:choose-mode', (e) => (fromApp(e) ? chooseMode() : null));
ipcMain.handle('lawha:check-updates', (e) => (fromApp(e) ? updater.check(true, { fromPage: true }) : null));
ipcMain.handle('lawha:about', (e) => (fromApp(e) ? nativeAbout().then(() => true) : null));

const updater = createUpdater({ window: () => mainWin, lang: uiLang, mode: () => mode, toast, beforeQuit: flushPage,
  fetch: (url, opts) => netSession.fetch(url, opts) });

/* ---------- exports (downloads) ---------- */
// Users get the Save dialog. Test runs save without one: LAWHA_TEST_SAVE_AS (test builds: an exact path, or 'cancel'),
// LAWHA_TEST_DOWNLOAD_DIR (test builds), or userData/test-downloads (hidden mode). The page hears the outcome
// (lawhaHost.onDownload) and only then says "saved", with the folder.
function onDownload(e, item, contents) {
  const name = item.getFilename();
  const saveAs = C.testEnv('LAWHA_TEST_SAVE_AS');
  const dir = C.testEnv('LAWHA_TEST_DOWNLOAD_DIR') || (hidden.HIDDEN ? path.join(userData, 'test-downloads') : null);
  if (saveAs === 'cancel') { log.info('download cancelled by LAWHA_TEST_SAVE_AS', name); setImmediate(() => item.cancel()); }
  else if (saveAs) { fs.mkdirSync(path.dirname(saveAs), { recursive: true }); item.setSavePath(saveAs); }
  else if (dir) { try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { /* reported by the download */ } item.setSavePath(path.join(dir, name)); }
  else item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('downloads'), name) });
  item.once('done', (ev, state) => {
    const file = state === 'completed' ? item.getSavePath() : '';
    log.info('download', state, name, file);
    const target = contents && !contents.isDestroyed() ? contents : (mainWin && !mainWin.isDestroyed() ? mainWin.webContents : null);
    if (target) target.send('lawha:download-done', { state, name, file, folder: file ? path.dirname(file) : '' });
  });
}

/* ---------- start ---------- */
function main() {
  if (!app.requestSingleInstanceLock()) {
    swap.reportHealthy(UPDATER_DIR, app.getVersion()); // this version runs fine; another Lawha already has the window
    app.quit();
    return;
  }
  pendingFile = fileFromArgv(process.argv);
  const remembered = settings.get('remember') ? settings.get('mode') : null;
  const shift = remembered && !process.argv.includes('--choose-mode') ? shiftProbe() : Promise.resolve(false);
  rolledBack = swap.takeFailed(UPDATER_DIR);
  if (rolledBack) { settings.set({ skipVersion: rolledBack }); log.warn('update to', rolledBack, 'was rolled back; it will not be offered automatically'); }

  app.on('second-instance', (e, argv, cwd) => {
    const f = fileFromArgv(argv, cwd);
    const win = mainWin || modeWin;
    hidden.focus(win);
    if (f) { pendingFile = f; deliverFile(true); }
    else if (missingFiles.length && appLoaded()) {
      const names = missingFiles.join(', '); missingFiles = [];
      toast({ texts: strings.both('fileNotFound', names) }, null, 20000);
    }
  });
  app.on('window-all-closed', () => { if (!booting && !modeResolve) app.quit(); });
  app.on('will-quit', () => log.info('quit'));
  app.on('web-contents-created', (e, contents) => {
    policy.lockWebContents(contents);
    contents.setWindowOpenHandler(({ url }) => { refusePageLink(url); return { action: 'deny' }; });
  });

  app.whenReady().then(async () => {
    policy.install(session.defaultSession, () => mode);
    await policy.applyProxy(session.defaultSession, 'offline'); // the page's session: never any network, whatever the mode
    netSession = session.fromPartition('lawha-net');           // in memory only
    policy.installNet(netSession, () => mode);
    await policy.applyProxy(netSession, 'offline');            // until Online is chosen
    protocol.handle(C.APP_SCHEME, serve);
    session.defaultSession.on('will-download', onDownload);
    log.info('start', { version: app.getVersion(), packaged: app.isPackaged, testBuild: C.TEST_BUILD, portable: process.env.PORTABLE_EXECUTABLE_FILE || null,
      exe: process.execPath, page: bundledPath(), remembered, osLang, hidden: hidden.HIDDEN });
    applyLang();

    let chosen = remembered;
    if (!remembered || process.argv.includes('--choose-mode') || await shift) chosen = await askMode(remembered);
    if (!chosen) { app.quit(); return; }
    mode = chosen;
    createMain();
    booting = false;
    await loadApp();
    if (mode === 'online') setTimeout(() => updater.check(false), 3000);
  }).catch((err) => {
    log.error('start failed', err);
    hidden.errorBox('Lawha', String(err && err.message));
    app.exit(1); // a non-zero exit, so the update helper (desktop/swap.js) sees the failure too
  });
}

main();
