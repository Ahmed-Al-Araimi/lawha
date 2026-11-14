// Network policy for the whole app, applied at the Electron session and Chromium level.
//   Offline: only local schemes. Online: the main process (updater, fetching the latest web version) may also reach
//   the fixed GitHub addresses in constants.ONLINE_PREFIXES. A page never reaches the network in either mode.
// Layers (each one alone would block the leak it is there for):
//   1. session.webRequest: every URL request (fetch, XHR, images, WebSocket, navigation) outside the rules is cancelled.
//   2. Proxy: the page's session always uses a dead fixed proxy on 127.0.0.1:9 (loopback included), so anything that
//      bypasses webRequest but honours the proxy (WebRTC TCP candidates, TURN over TCP) goes nowhere, and no WPAD /
//      PAC lookup ever happens. The main process reaches GitHub through its own in-memory session ('lawha-net'),
//      which uses the system proxy in Online mode (corporate proxies keep working) and the dead proxy otherwise.
//   3. WebRTC: every webContents gets the 'disable_non_proxied_udp' policy (no STUN / TURN over UDP), and the preloads
//      remove RTCPeerConnection & co. from every frame of the page before its scripts run.
//   4. DNS: host-resolver-rules let only the GitHub hosts Lawha uses (plus the system proxy's own host) be resolved;
//      every other name fails at once inside the app, so dns-prefetch and the like cannot leak a name.
//   5. No WPAD: --no-proxy-server from the first moment, until Online mode asks for the system proxy.
'use strict';
const { spawnSync } = require('child_process');
const C = require('./constants');
const log = require('./log');

const LOCAL = new Set(['file:', 'data:', 'blob:', 'devtools:', 'chrome-extension:', C.APP_SCHEME + ':']);
const DEAD_PROXY = { mode: 'fixed_servers', proxyRules: 'http://127.0.0.1:9', proxyBypassRules: '<-loopback>' };
const PERMITTED = new Set(['fileSystem']);   // reading the file the user picked (File System Access API)

function normalise(url) {
  try { return new URL(url).href; } catch (_) { return null; }
}

// fromPage: the request comes from a web page (a renderer), not from the main process.
function allowed(url, mode, fromPage) {
  const href = normalise(url);
  if (!href) return false;
  const scheme = href.slice(0, href.indexOf(':') + 1).toLowerCase();
  if (LOCAL.has(scheme)) return true;
  if (mode !== 'online' || fromPage) return false;
  return C.ONLINE_PREFIXES.some((p) => href.startsWith(p));
}

// Permissions: only the app page (lawha://app) and only what it uses. -> boolean. Pure, for the tests.
function permits(permission, origin) {
  const o = String(origin || '');
  return PERMITTED.has(permission) && (o === C.APP_ORIGIN || o.startsWith(C.APP_ORIGIN + '/'));
}

function install(ses, getMode) {
  ses.webRequest.onBeforeRequest((details, callback) => {
    // The page's session: local schemes only, in both modes (the main process uses its own session for GitHub).
    const fromPage = details.webContentsId != null;
    const ok = allowed(details.url, 'offline', true);
    if (!ok) log.info('blocked', getMode(), fromPage ? 'page' : 'main', String(details.url).slice(0, 200));
    callback({ cancel: !ok });
  });
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const ok = permits(permission, details && (details.requestingUrl || details.securityOrigin));
    if (!ok) log.info('permission refused', permission, String(details && details.requestingUrl || '').slice(0, 120));
    callback(ok);
  });
  ses.setPermissionCheckHandler((wc, permission, requestingOrigin) => permits(permission, requestingOrigin));
  try { ses.setSpellCheckerEnabled(false); } catch (_) { /* older runtime */ }
  try { ses.setSpellCheckerDictionaryDownloadURL('https://localhost.invalid/'); } catch (_) { /* not available */ }
}

// Every webContents (main window, start-mode window, anything else): no WebRTC over UDP, no webviews.
function lockWebContents(contents) {
  try { contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); } catch (err) { log.warn('webrtc policy', err); }
  contents.on('will-attach-webview', (ev) => ev.preventDefault());
}

// The main process's own network session (GitHub Pages and updates): no page ever uses it. Online mode lets it reach
// constants.ONLINE_PREFIXES; Offline mode, nothing.
function installNet(ses, getMode) {
  ses.webRequest.onBeforeRequest((details, callback) => {
    const ok = details.webContentsId == null && allowed(details.url, getMode(), false);
    if (!ok) log.info('blocked', getMode(), 'net', String(details.url).slice(0, 200));
    callback({ cancel: !ok });
  });
  ses.setPermissionRequestHandler((wc, permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
}

// The proxy of a session: 'online' -> the system's proxy settings (corporate proxies keep working); anything else ->
// the dead proxy (nothing leaves, no WPAD / PAC lookup). The page's session always stays on the dead proxy.
async function applyProxy(ses, mode) {
  const cfg = mode === 'online' ? { mode: 'system' } : DEAD_PROXY;
  try {
    await ses.setProxy(cfg);
    if (ses.closeAllConnections) await ses.closeAllConnections();
    log.info('proxy', mode === 'online' ? 'system' : 'none', ses.isPersistent() ? 'page session' : 'app network session');
  } catch (err) { log.warn('proxy not set', err); }
}

// Host names of the system proxy (manual proxy server and PAC script address), so Online mode can still resolve them
// under the host-resolver-rules. Read from the registry before the app is ready. -> string[]
function systemProxyHosts() {
  if (process.platform !== 'win32') return [];
  const hosts = new Set();
  try {
    const sys = process.env.SystemRoot || 'C:\\Windows';
    const r = spawnSync(sys + '\\System32\\reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      { encoding: 'utf8', windowsHide: true, timeout: 1500 });
    const out = String(r.stdout || '');
    const value = (name) => { const m = new RegExp('^\\s*' + name + '\\s+REG_\\w+\\s+(.*)$', 'mi').exec(out); return m ? m[1].trim() : ''; };
    if (/^0x0*1$/i.test(value('ProxyEnable'))) {
      for (const part of value('ProxyServer').split(';')) {
        const hp = part.replace(/^[a-z]+=/i, '').replace(/^[a-z]+:\/\//i, '');
        const host = hp.replace(/^\[([^\]]+)\].*$/, '$1').replace(/:\d+$/, '');
        if (host) hosts.add(host.toLowerCase());
      }
    }
    const pac = value('AutoConfigURL');
    if (pac) try { hosts.add(new URL(pac).hostname.toLowerCase()); } catch (_) { /* not a URL */ }
  } catch (_) { /* no registry access: nothing extra */ }
  return [...hosts].filter((h) => /^[a-z0-9.\-:]+$/i.test(h));
}

// The host-resolver-rules value: every name fails except the given hosts. Pure, for the tests.
function resolverRules(extraHosts) {
  const hosts = [...new Set(C.RESOLVABLE_HOSTS.concat(extraHosts || []))];
  return ['MAP * ~NOTFOUND'].concat(hosts.map((h) => 'EXCLUDE ' + h)).join(', ');
}

// Chromium switches that would let a shortcut or another local program point a release build somewhere else, or
// open a remote-control port on it. A release build drops them; a test build keeps them (the tests use them).
const RISKY_SWITCHES = ['remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address', 'remote-allow-origins',
  'proxy-server', 'proxy-pac-url', 'proxy-bypass-list', 'proxy-auto-detect', 'host-resolver-rules', 'host-rules',
  'log-net-log', 'net-log-capture-mode', 'inspect', 'inspect-brk', 'js-flags', 'enable-logging', 'user-data-dir'];

// Before ready. hiddenTest: LAWHA_TEST_HIDDEN=1 (desktop/hidden.js): hidden windows must keep rendering for test
// screenshots, so Chromium may not treat them as occluded or in the background. release: strip RISKY_SWITCHES.
// -> the list of switches that were dropped.
function quietSwitches(app, hiddenTest, opts = {}) {
  const cl = app.commandLine;
  const dropped = [];
  if (opts.release) {
    for (const s of RISKY_SWITCHES) if (cl.hasSwitch(s)) { cl.removeSwitch(s); dropped.push(s); }
  }
  const off = ['NetworkTimeServiceQuerying', 'OptimizationHints', 'MediaRouter', 'Translate', 'AutofillServerCommunication',
    'SpareRendererForSitePerProcess', 'WebRtcHideLocalIpsWithMdns', 'DnsOverHttps', 'AsyncDns'];
  if (hiddenTest) {
    off.push('CalculateNativeWinOcclusion');
    cl.appendSwitch('disable-backgrounding-occluded-windows');
    cl.appendSwitch('disable-renderer-backgrounding');
    cl.appendSwitch('disable-background-timer-throttling');
  }
  cl.appendSwitch('disable-background-networking');
  cl.appendSwitch('disable-component-update');
  cl.appendSwitch('disable-domain-reliability');
  cl.appendSwitch('disable-breakpad');
  cl.appendSwitch('no-pings');
  cl.appendSwitch('no-proxy-server');                 // no WPAD / PAC discovery; Online turns the system proxy on later  cl.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
  if (!cl.hasSwitch('host-resolver-rules')) cl.appendSwitch('host-resolver-rules', resolverRules(opts.extraHosts));
  cl.appendSwitch('disable-features', off.join(','));
  return dropped;
}

module.exports = { allowed, permits, install, installNet, lockWebContents, applyProxy, systemProxyHosts, resolverRules, quietSwitches, RISKY_SWITCHES, DEAD_PROXY };
