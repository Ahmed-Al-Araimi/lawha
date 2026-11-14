// Invisible test mode. With LAWHA_TEST_HIDDEN=1 nothing Lawha does may appear on the screen of the person using
// this computer: every window is created hidden and off-screen, outside the taskbar and unable to take focus, is
// never shown or focused, and every native dialog, context menu or hand-off to another program (browser, Explorer)
// is replaced by a log line and a default answer. Pages still render (paintWhenInitiallyHidden, no background
// throttling), so tests can drive them over the DevTools protocol and take screenshots.
'use strict';
const { BrowserWindow, dialog, shell } = require('electron');
const log = require('./log');

const HIDDEN = process.env.LAWHA_TEST_HIDDEN === '1';

// BrowserWindow options -> the same options, made invisible in hidden mode.
function windowOptions(opts) {
  if (!HIDDEN) return opts;
  return {
    ...opts,
    show: false, skipTaskbar: true, focusable: false, parent: undefined, modal: false,
    webPreferences: { ...(opts.webPreferences || {}), paintWhenInitiallyHidden: true, backgroundThrottling: false }
  };
}
function create(opts) { return new BrowserWindow(windowOptions(opts)); }

function show(win) { if (!HIDDEN && win && !win.isDestroyed()) win.show(); }
function focus(win) {
  if (HIDDEN || !win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.focus();
}
function maximize(win) { if (!HIDDEN && win && !win.isDestroyed()) win.maximize(); } // maximize() would show it
function setFullScreen(win, on) { if (!HIDDEN && win && !win.isDestroyed()) win.setFullScreen(on); }
function setProgressBar(win, f) { if (!HIDDEN && win && !win.isDestroyed()) win.setProgressBar(f); }

// dialog.showMessageBox with the window when there is one. Hidden: the cancel answer (else the default), logged.
async function messageBox(win, opts) {
  if (HIDDEN) {
    const response = typeof opts.cancelId === 'number' ? opts.cancelId : typeof opts.defaultId === 'number' ? opts.defaultId : 0;
    log.info('hidden: message box', { message: opts.message, buttons: opts.buttons, response });
    return { response, checkboxChecked: false };
  }
  return win && !win.isDestroyed() ? dialog.showMessageBox(win, opts) : dialog.showMessageBox(opts);
}
function errorBox(title, text) {
  if (HIDDEN) { log.error('hidden: error box', title, text); return; }
  dialog.showErrorBox(title, text);
}
function openExternal(url) {
  if (HIDDEN) { log.info('hidden: would open in the browser', url); return; }
  shell.openExternal(url);
}
function showItemInFolder(file) {
  if (HIDDEN) { log.info('hidden: would show in Explorer', file); return; }
  shell.showItemInFolder(file);
}
// Test screenshots: CDP screenshots of a never-shown window wait forever for a frame, Electron's capturePage does
// not. The first capture of a hidden page can return the last frame it drew before it was hidden, so it is taken
// twice. -> base64 PNG of the sender's page, or null outside hidden mode.
async function capture(sender) {
  if (!HIDDEN || !sender || sender.isDestroyed()) return null;
  await sender.capturePage(undefined, { stayHidden: false });
  await new Promise((r) => setTimeout(r, 350));
  if (sender.isDestroyed()) return null;
  const img = await sender.capturePage(undefined, { stayHidden: false });
  return img.toPNG().toString('base64');
}
function popup(menu, win) {
  if (HIDDEN) { log.info('hidden: context menu not shown'); return; }
  menu.popup({ window: win });
}

module.exports = { HIDDEN, windowOptions, create, show, focus, maximize, setFullScreen, setProgressBar, messageBox, errorBox, openExternal, showItemInFolder, popup, capture };
