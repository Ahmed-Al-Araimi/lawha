// Preload of the main window (sandboxed, context-isolated, runs in every frame). Removes WebRTC from the page, exposes
// window.lawhaHost to the page and draws the small host notice. It never gives the page access to Node, files or the
// network.
'use strict';
const { contextBridge, ipcRenderer, webFrame } = require('electron');

/* ---------- no WebRTC in any frame, before any page script runs ---------- */
// Peer connections use their own sockets (STUN / TURN), outside the session's request filter, so the page must not
// have them at all. Runs in every frame (nodeIntegrationInSubFrames), so an iframe cannot hand them back either.
function scrubRTC() {
  var names = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate',
    'RTCRtpSender', 'RTCRtpReceiver', 'RTCRtpTransceiver', 'RTCDtlsTransport', 'RTCIceTransport', 'RTCSctpTransport',
    'RTCCertificate', 'RTCDTMFSender', 'RTCPeerConnectionIceEvent', 'RTCPeerConnectionIceErrorEvent', 'RTCDataChannelEvent',
    'RTCTrackEvent', 'RTCError', 'RTCErrorEvent', 'RTCStatsReport', 'RTCEncodedAudioFrame', 'RTCEncodedVideoFrame', 'RTCRtpScriptTransform'];
  for (var i = 0; i < names.length; i++) {
    try { Object.defineProperty(window, names[i], { value: undefined, writable: false, configurable: false, enumerable: false }); }
    catch (_) { try { delete window[names[i]]; } catch (__) { /* not present */ } }
  }
  return true;
}
try {
  if (contextBridge.executeInMainWorld) contextBridge.executeInMainWorld({ func: scrubRTC });
  else webFrame.executeJavaScript('(' + scrubRTC.toString() + ')()');
} catch (_) { webFrame.executeJavaScript('(' + scrubRTC.toString() + ')()'); }

if (process.isMainFrame) {
  const info = ipcRenderer.sendSync('lawha:info') || {};
  const fileListeners = [];
  const downloadListeners = [];

  contextBridge.exposeInMainWorld('lawhaHost', {
    version: String(info.version || ''),
    mode: info.mode === 'online' ? 'online' : 'offline',
    source: String(info.source || 'bundled'),            // 'bundled' | 'online' | 'bundled-fallback'
    platform: 'win32',
    pendingFile: info.pendingFile || null,                // name of a file passed via "Open with", if any
    chooseMode: () => ipcRenderer.invoke('lawha:choose-mode'),           // -> Promise<'offline' | 'online'>
    checkForUpdates: () => ipcRenderer.invoke('lawha:check-updates'),    // -> Promise<{ status, version?, ... }>
    about: () => ipcRenderer.invoke('lawha:about'),
    takePendingFile: () => ipcRenderer.invoke('lawha:take-file'),        // -> Promise<{ name, data: Uint8Array } | null>
    onFile: (cb) => { if (typeof cb === 'function') fileListeners.push(cb); },
    // Closes the window the normal way (the host first lets the page save). window.close() is routed here.
    closeWindow: () => ipcRenderer.send('lawha:close-window'),
    // A finished export: cb({ state: 'completed' | 'cancelled' | 'interrupted', name, file, folder })
    onDownload: (cb) => { if (typeof cb === 'function') downloadListeners.push(cb); }
  });

  // window.close() from the page would tear the page down at once, before its last save is stored. Route it through
  // the host, which closes the window like its close button does (desktop/main.js waits for the page to save).
  const routeClose = function () {
    try {
      const h = window.lawhaHost;
      Object.defineProperty(window, 'close', { value: function close() { h.closeWindow(); }, writable: true, configurable: true });
    } catch (_) { /* keep the default */ }
    return true;
  };
  try { if (contextBridge.executeInMainWorld) contextBridge.executeInMainWorld({ func: routeClose }); } catch (_) { /* keep the default */ }

  // The window title and menus follow the page's language (the page sets <html lang>).
  let sentLang = null;
  const tellLang = () => {
    const l = document.documentElement && document.documentElement.lang;
    if ((l === 'ar' || l === 'en') && l !== sentLang) { sentLang = l; ipcRenderer.send('lawha:lang', l); }
  };
  document.addEventListener('DOMContentLoaded', () => {
    tellLang();
    try { new MutationObserver(tellLang).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] }); } catch (_) { /* no observer */ }
  });

  ipcRenderer.on('lawha:file-ready', (e, name) => {
    fileListeners.forEach((cb) => { try { cb(String(name || '')); } catch (_) { /* page listener failed */ } });
  });
  ipcRenderer.on('lawha:download-done', (e, d) => {
    const msg = { state: String(d && d.state || ''), name: String(d && d.name || ''), file: String(d && d.file || ''), folder: String(d && d.folder || '') };
    downloadListeners.forEach((cb) => { try { cb(msg); } catch (_) { /* page listener failed */ } });
  });

  /* ---------- in-window notice (update progress, fallback message) ---------- */
  // msg: { text?: string, texts?: { en, ar }, progress?: number, duration?: ms (0 = until closed) }. texts shows both
  // languages, the page's own language first.
  let host = null, label = null, bar = null, hideTimer = null;
  function remove() { if (host) host.remove(); host = null; label = null; bar = null; }
  function ensureBox() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.setAttribute('data-lawha-host-toast', '');
    host.style.cssText = 'position:fixed;inset-inline-end:16px;bottom:16px;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'closed' });
    const css = document.createElement('style');
    css.textContent = [
      '.t{position:relative;font:500 13px/1.5 "IBM Plex Sans Arabic","Segoe UI",system-ui,sans-serif;color:#fff;background:#141a1b;',
      'border-radius:8px;padding:10px 34px 10px 14px;min-width:240px;max-width:420px;box-shadow:0 12px 32px rgba(16,21,22,.24)}',
      '.l>p{margin:0;unicode-bidi:plaintext}.l>p+p{margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,.14)}',
      '.x{position:absolute;top:6px;right:6px;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:#cfd8d9;font:16px/1 system-ui;cursor:pointer}',
      '.x:hover,.x:focus-visible{background:rgba(255,255,255,.12);color:#fff;outline:none}',
      '.b{height:4px;border-radius:2px;background:rgba(255,255,255,.18);margin-top:8px;overflow:hidden}',
      '.b>i{display:block;height:100%;width:0;background:#58c2d6;transition:width .2s}',
      '@media (prefers-reduced-motion:reduce){.b>i{transition:none}}'
    ].join('');
    const box = document.createElement('div');
    box.className = 't';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    label = document.createElement('div');
    label.className = 'l';
    const close = document.createElement('button');
    close.className = 'x';
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close · إغلاق');
    close.addEventListener('click', () => { clearTimeout(hideTimer); remove(); });
    const track = document.createElement('div');
    track.className = 'b';
    bar = document.createElement('i');
    track.appendChild(bar);
    box.append(label, close, track);
    root.append(css, box);
    (document.body || document.documentElement).appendChild(host);
  }
  function para(text, lang) {
    const p = document.createElement('p');
    p.textContent = text;
    p.lang = lang;
    p.dir = lang === 'ar' ? 'rtl' : 'ltr';
    return p;
  }
  ipcRenderer.on('lawha:toast', (e, msg) => {
    clearTimeout(hideTimer);
    if (!msg || (!msg.text && !msg.texts)) { remove(); return; }
    ensureBox();
    label.textContent = '';
    if (msg.texts) {
      const first = document.documentElement.lang === 'ar' ? 'ar' : 'en';
      const second = first === 'ar' ? 'en' : 'ar';
      if (msg.texts[first]) label.appendChild(para(String(msg.texts[first]), first));
      if (msg.texts[second]) label.appendChild(para(String(msg.texts[second]), second));
    } else {
      const text = String(msg.text);
      label.appendChild(para(text, /[؀-ۿ]/.test(text) ? 'ar' : 'en'));
    }
    const hasProgress = typeof msg.progress === 'number';
    bar.parentNode.style.display = hasProgress ? '' : 'none';
    if (hasProgress) bar.style.width = Math.round(Math.max(0, Math.min(1, msg.progress)) * 100) + '%';
    const duration = typeof msg.duration === 'number' ? msg.duration : 7000;
    if (!hasProgress && duration > 0) hideTimer = setTimeout(remove, duration);
  });

  // Test runs only (LAWHA_TEST_HIDDEN=1, desktop/hidden.js): a screenshot of this never-shown window, and the text of
  // the host notice (its shadow root is closed).
  if (info.hidden === true) {
    contextBridge.exposeInMainWorld('lawhaTest', {
      capture: () => ipcRenderer.invoke('lawha:test-capture'),
      notice: () => (label ? Array.from(label.children).map((p) => ({ lang: p.lang, dir: p.dir, text: p.textContent })) : null)
    });
  }
}
