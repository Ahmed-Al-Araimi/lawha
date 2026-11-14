// End-to-end check of the BUILT desktop exe, driven over the Chrome DevTools Protocol with puppeteer-core. No real
// network is used: GitHub (API, release downloads, Pages) is a local mock server on 127.0.0.1, reached through the
// LAWHA_UPDATE_API / LAWHA_PAGES_URL test overrides, and everything it serves is signed with a throwaway test key.
//
// Three exes:
//   tests/tmp/build-test/Lawha-<version>-portable.exe   TEST build of this version (test hooks on, trusts the test key)
//   tests/tmp/build-next/Lawha-<next>-portable.exe      TEST build of the next patch version (the update)
//   release/Lawha-<version>-portable.exe                the RELEASE build: checked to ignore every test hook
// Usage (PowerShell or cmd):
//   npm run dist:exe
//   node scripts/dist-exe.mjs --skip-web --test-build --out tests/tmp/build-test
//   node scripts/dist-exe.mjs --skip-web --test-build --version 1.0.1 --out tests/tmp/build-next
//   node tests/desktop.e2e.mjs                           (or everything at once: npm run test:all)
// Screenshots: tests/screens/desktop-*.png. Everything else goes to tests/tmp/desktop-e2e and is removed at the end.
// Every launch runs with LAWHA_TEST_HIDDEN=1: the app's windows are created hidden and off-screen, never shown or
// focused, the launcher shows no splash, and native dialogs are answered in the log, so nothing appears on the screen.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import dgram from 'node:dgram';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from 'puppeteer-core';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const EXE = path.join(root, 'tests', 'tmp', 'build-test', `Lawha-${pkg.version}-portable.exe`);
const RELEASE_EXE = path.join(root, 'release', `Lawha-${pkg.version}-portable.exe`);
const NEXT_VERSION = process.env.NEXT_VERSION || (() => { const [a, b, c] = pkg.version.split('.').map(Number); return `${a}.${b}.${c + 1}`; })();
const NEXT_EXE = path.join(root, 'tests', 'tmp', 'build-next', `Lawha-${NEXT_VERSION}-portable.exe`);
const TEST_KEY = path.join(root, 'tests', 'tmp', 'test-signing', 'test-key.pem');
const tmp = path.join(root, 'tests', 'tmp', 'desktop-e2e');
const screens = path.join(root, 'tests', 'screens');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.env.LAWHA_TEST_HIDDEN = '1'; // inherited by every process this test starts, including the relaunched exe

for (const f of [EXE, NEXT_EXE, RELEASE_EXE, TEST_KEY]) if (!fs.existsSync(f)) { console.error('missing ' + path.relative(root, f) + ' (see the usage at the top of this file)'); process.exit(1); }
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });
fs.mkdirSync(screens, { recursive: true });

const signing = require('../desktop/signing.js');
const testKey = fs.readFileSync(TEST_KEY, 'utf8');

let passed = 0, failed = 0;
const failures = [];
let scope = '';
function ok(cond, label, extra) {
  if (cond) passed++; else { failed++; failures.push(`[${scope}] ${label}`); }
  console.log((cond ? '  PASS ' : '  FAIL ') + label + (extra !== undefined && !cond ? '  ' + JSON.stringify(extra).slice(0, 700) : ''));
  return !!cond;
}
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

/* ---------- mock GitHub (API + release downloads + Pages), everything signed with the test key ---------- */
const nextBytes = fs.readFileSync(NEXT_EXE);
const nextName = path.basename(NEXT_EXE);
const nextSha = crypto.createHash('sha256').update(nextBytes).digest('hex');
const pagesHtml = Buffer.from(fs.readFileSync(path.join(root, 'dist', 'Lawha.html'), 'utf8')
  .replace('</head>', '<script>window.__servedByPages = true;</script></head>'));
const pagesSha = crypto.createHash('sha256').update(pagesHtml).digest('hex');
// pages: true | false (unreachable) | 'slow' | 'tampered' (index.html differs from pages.json) | 'older' | 'unsigned'
// manifest: 'ok' | 'tampered' (signed, wrong sha256) | 'unsigned' (signed by another key)
const mock = { pages: true, manifest: 'ok', hits: [] };
function pagesDoc() {
  const doc = { version: mock.pages === 'older' ? '0.9.0' : pkg.version, sha256: mock.pages === 'tampered' ? pagesSha.replace(/^./, (c) => (c === 'a' ? 'b' : 'a')) : pagesSha, size: pagesHtml.length };
  if (mock.pages === 'unsigned') return signing.sign(doc, 'pages', crypto.generateKeyPairSync('ed25519').privateKey);
  return signing.sign(doc, 'pages', testKey);
}
function latestDoc() {
  const doc = { version: NEXT_VERSION, exe: nextName, size: nextBytes.length, sha256: mock.manifest === 'tampered' ? nextSha.replace(/^./, (c) => (c === 'a' ? 'b' : 'a')) : nextSha,
    notes_en: 'Test release.', notes_ar: 'إصدار تجريبي.' };
  if (mock.manifest === 'unsigned') return signing.sign(doc, 'latest', crypto.generateKeyPairSync('ed25519').privateKey);
  return signing.sign(doc, 'latest', testKey);
}
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  mock.hits.push(u.pathname);
  const base = `http://127.0.0.1:${server.address().port}`;
  if (u.pathname === '/api/releases/latest') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({
      tag_name: 'v' + NEXT_VERSION,
      html_url: `https://github.com/Ahmed-Al-Araimi/lawha/releases/tag/v${NEXT_VERSION}`,
      assets: [
        { name: nextName, size: nextBytes.length, browser_download_url: `${base}/dl/${nextName}` },
        { name: 'latest.json', size: 600, browser_download_url: `${base}/dl/latest.json` }
      ]
    }));
  }
  if (u.pathname === '/dl/latest.json') {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    return res.end(JSON.stringify(latestDoc()));
  }
  if (u.pathname === '/dl/' + nextName) {
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': nextBytes.length });
    return res.end(nextBytes);
  }
  if (u.pathname.startsWith('/pages/') && mock.pages === 'slow') return undefined; // never answers: the 6 s limit applies
  if (u.pathname.startsWith('/pages/') && mock.pages === false) { req.socket.destroy(); return undefined; } // "unreachable"
  if (u.pathname === '/pages/pages.json') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(pagesDoc()));
  }
  if (u.pathname === '/pages/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(pagesHtml);
  }
  res.writeHead(404); return res.end('not found');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const MOCK = `http://127.0.0.1:${server.address().port}`;

/* ---------- listeners standing in for a remote STUN / TURN server (WebRTC egress check) ---------- */
const egress = { udp: 0, tcp: 0 };
const udp = dgram.createSocket('udp4');
udp.on('message', () => { egress.udp++; });
await new Promise((r) => udp.bind(0, '127.0.0.1', r));
const tcp = net.createServer((s) => { egress.tcp++; s.on('error', () => {}); s.destroy(); });
await new Promise((r) => tcp.listen(0, '127.0.0.1', r));
// In the page: WebRTC is gone from the window; an iframe's own copy (the one place a page could still find the
// constructor) is used to try STUN over UDP and TURN over UDP and TCP, with a "secret" user name.
const tryWebRTC = (page) => page.evaluate(async (udpPort, tcpPort) => {
  const out = { main: typeof window.RTCPeerConnection, mainWebkit: typeof window.webkitRTCPeerConnection, dataChannel: typeof window.RTCDataChannel };
  const f = document.createElement('iframe');
  document.body.appendChild(f);
  const PC = f.contentWindow.RTCPeerConnection;
  out.iframe = typeof PC;
  if (PC) {
    const pc = new PC({ iceServers: [{ urls: `stun:127.0.0.1:${udpPort}` }, { urls: `turn:127.0.0.1:${udpPort}?transport=udp`, username: 'SECRET-ROW', credential: 'x' },
      { urls: `turn:127.0.0.1:${tcpPort}?transport=tcp`, username: 'SECRET-ROW', credential: 'x' }] });
    pc.createDataChannel('x');
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((r) => setTimeout(r, 5000));
    pc.close();
  }
  f.remove();
  return out;
}, udp.address().port, tcp.address().port);

/* ---------- launching the exe ---------- */
const launched = [];
const freePort = () => new Promise((resolve) => {
  const srv = net.createServer();
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});
async function launch({ exe = EXE, userData, args = [], env = {}, cwd, cdp = true }) {
  const port = cdp ? await freePort() : 0;
  const child = spawn(exe, [...(cdp ? [`--remote-debugging-port=${port}`] : []), ...args], {
    env: { ...process.env, LAWHA_TEST_HIDDEN: '1', LAWHA_USER_DATA: userData, LAWHA_UPDATE_API: `${MOCK}/api`, LAWHA_PAGES_URL: `${MOCK}/pages`,
      LAWHA_TEST_DOWNLOAD_DIR: path.join(tmp, 'downloads'), LAWHA_TEST_AUTOCONFIRM: 'later', ...env }, // native dialogs cannot be clicked
    stdio: 'ignore', windowsHide: true, cwd: cwd || path.dirname(exe)
  });
  const exited = new Promise((r) => child.on('exit', r));
  launched.push(child.pid);
  return { child, port, exited };
}
async function connect(run, timeout = 90000) {
  const t0 = Date.now();
  for (;;) {
    try {
      const r = await fetch(`http://127.0.0.1:${run.port}/json/version`);
      if (r.ok) break;
    } catch (_) { /* not up yet */ }
    if (Date.now() - t0 > timeout) throw new Error('the app did not open its debugging port');
    await sleep(300);
  }
  return puppeteer.connect({ browserURL: `http://127.0.0.1:${run.port}`, defaultViewport: null, protocolTimeout: 120000 });
}
async function pageFor(browser, test, timeout = 60000) {
  const target = await browser.waitForTarget((t) => t.type() === 'page' && test(t.url()), { timeout });
  return target.page();
}
function killTree(pid) { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true }); } catch (_) { /* exited */ } }
async function quit(browser, run) {
  try { await browser.close(); } catch (_) { /* already gone */ }
  await Promise.race([run.exited, sleep(30000)]);
  killTree(run.child.pid);
  await sleep(1500);
}
// Stops every process started from one of these exe files (the update tests start them through the swap helper).
function killExe(files) {
  const list = files.map((f) => `'${f.replace(/'/g, "''")}'`).join(',');
  try {
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      `$f = @(${list}); Get-CimInstance Win32_Process | Where-Object { $f -contains $_.ExecutablePath } | ForEach-Object { taskkill /F /T /PID $_.ProcessId | Out-Null }`],
    { stdio: 'ignore', windowsHide: true });
  } catch (_) { /* nothing left */ }
}
async function waitDashboard(page, timeout = 120000) {
  await page.waitForFunction(() => {
    const s = window.XD && XD.app && XD.app.state;
    return s && s.screen === 'workspace' && !document.querySelector('.busy') && document.querySelectorAll('.card').length > 0;
  }, { timeout, polling: 250 });
  await sleep(1200);
}
const isApp = (u) => u.startsWith('lawha://app/');
const isMode = (u) => u.startsWith('file:') && u.includes('mode.html');
const blockedFetch = (page, url) => page.evaluate((u) => fetch(u, { cache: 'no-store' }).then(() => 'reached', (e) => 'blocked: ' + e.message), url);
// Screenshots come from the app itself (lawhaTest.capture(), hidden mode only): a never-shown window produces no
// frames for a CDP screenshot.
async function shot(page, name) {
  const b64 = await page.evaluate(() => window.lawhaTest.capture());
  fs.writeFileSync(path.join(screens, name), Buffer.from(b64, 'base64'));
}
// Titles of visible top-level windows that belong to a Lawha process (launcher or app). Must stay empty.
function visibleLawhaWindows() {
  const script = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class LawhaWin { public delegate bool P(IntPtr h, IntPtr l);
[DllImport("user32.dll")] public static extern bool EnumWindows(P p, IntPtr l);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n); }
"@
$ids = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'Lawha*.exe' } | ForEach-Object { [uint32]$_.ProcessId })
$out = New-Object System.Collections.ArrayList
[LawhaWin]::EnumWindows({ param($h, $l)
  if ([LawhaWin]::IsWindowVisible($h)) { $p = 0; [void][LawhaWin]::GetWindowThreadProcessId($h, [ref]$p)
    if ($ids -contains $p) { $sb = New-Object System.Text.StringBuilder 256; [void][LawhaWin]::GetWindowText($h, $sb, 256); [void]$out.Add([string]$p + '=' + $sb.ToString()) } }
  $true }, [IntPtr]::Zero) | Out-Null
'procs=' + $ids.Count + ';' + ($out -join '|')`;
  const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true }).trim();
  const [procs, list] = out.split(';');
  return { procs: Number(procs.split('=')[1]), visible: list ? list.split('|') : [] };
}
function noWindowOnScreen(label) {
  const v = visibleLawhaWindows();
  ok(v.procs > 0 && v.visible.length === 0, `nothing on screen while ${label} (${v.procs} Lawha processes, 0 visible windows)`, v);
}
// The in-app About dialog (src/ui/brand.js) opened from the top bar: its button labels, and a click on one by i18n key.
async function openAbout(page) {
  await page.waitForFunction(() => document.querySelector('.topbar .btn--about') && !document.querySelector('.busy, .backdrop'), { timeout: 20000, polling: 200 })
    .catch(() => { throw new Error('openAbout: no About button free to click'); });
  await page.evaluate(() => document.querySelector('.topbar .btn--about').click());
  await page.waitForSelector('.dialog--about', { timeout: 10000 }).catch(() => { throw new Error('openAbout: the About dialog did not open'); });
  return page.evaluate(() => ({
    labels: Array.from(document.querySelectorAll('.dialog--about .dialog-foot button')).map((b) => b.textContent.trim()),
    changeMode: XD.app.t('about.changeMode'), checkUpdates: XD.app.t('about.checkUpdates'),
    text: document.querySelector('.dialog--about').textContent
  }));
}
// Clicks from inside the page and returns at once (the click may reload the page).
const clickAboutButton = (page, key) => page.evaluate((k) => {
  const label = XD.app.t(k);
  const b = Array.from(document.querySelectorAll('.dialog--about .dialog-foot button')).find((x) => x.textContent.trim() === label);
  if (!b) return false;
  setTimeout(() => b.click(), 0);
  return true;
}, key);
const logText = (userData) => { try { return fs.readFileSync(path.join(userData, 'logs', 'main.log'), 'utf8'); } catch (_) { return ''; } };
const lastStart = (userData) => logText(userData).split('INFO start').pop();
async function waitLog(userData, re, timeout = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (re.test(logText(userData))) return true; await sleep(300); }
  return false;
}
// The host notice (desktop/preload.js) as [{ lang, dir, text }], or null.
const notice = (page) => page.evaluate(() => window.lawhaTest && window.lawhaTest.notice());
const toasts = (page) => page.evaluate(() => Array.from(document.querySelectorAll('#xd-toasts .toast:not(.is-leaving)')).map((t) => t.textContent));
function onlineSettings(dir, extra = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ mode: 'online', remember: true, ...extra }));
  return dir;
}
// Chromium net-log -> event type counts and resolved host names.
function netlogSummary(file) {
  let txt = fs.readFileSync(file, 'utf8').trim();
  if (!txt.endsWith('}')) txt = txt.replace(/,\s*$/, '') + ']}';
  const j = JSON.parse(txt);
  const types = Object.fromEntries(Object.entries(j.constants.logEventTypes).map(([k, v]) => [v, k]));
  // connects: addresses a socket connected or sent to (a UDP_LOCAL_ADDRESS is only the local end, not egress).
  const counts = {}, hosts = new Set(), connects = new Set();
  for (const e of j.events) {
    const t = types[e.type];
    counts[t] = (counts[t] || 0) + 1;
    const p = e.params || {};
    if (/HOST_RESOLVER/.test(t) && p.host) hosts.add(typeof p.host === 'string' ? p.host : JSON.stringify(p.host));
    if (/^(TCP_CONNECT_ATTEMPT|UDP_BYTES_SENT|TCP_CONNECT_JOB_CONNECTOR_CONNECT_START)$/.test(t)) {
      for (const k of ['address', 'remote_address']) if (typeof p[k] === 'string') connects.add(p[k]);
    }
  }
  return { counts, hosts: [...hosts], connects: [...connects] };
}

try {
  /* ===== 0. pure parts: network policy, links, signatures, test gate, resolver rules ===== */
  scope = 'pure';
  console.log('\n== pure checks ==');
  const policy = require('../desktop/policy.js');
  const C = require('../desktop/constants.js');
  const updater = (() => { try { return require('../desktop/updater.js'); } catch (_) { return null; } })();
  const cases = [
    ['file:///C:/x.html', 'offline', true, true], ['data:text/plain,x', 'offline', true, true], ['blob:lawha://app/1', 'offline', true, true],
    ['lawha://app/index.html', 'offline', true, true], ['https://example.com/', 'offline', false, false],
    ['https://api.github.com/repos/Ahmed-Al-Araimi/lawha/releases/latest', 'offline', false, false],
    ['https://api.github.com/repos/Ahmed-Al-Araimi/lawha/releases/latest', 'online', false, true],
    ['https://api.github.com/repos/Ahmed-Al-Araimi/lawha/releases/latest', 'online', true, false],
    ['https://ahmed-al-araimi.github.io/lawha/', 'online', false, true], ['https://ahmed-al-araimi.github.io/other/', 'online', false, false],
    ['https://ahmed-al-araimi.github.io.evil.example/lawha/', 'online', false, false],
    ['https://github.com/Ahmed-Al-Araimi/lawha/releases/download/v1/Lawha-1.0.1-portable.exe', 'online', false, true],
    ['https://github.com/Ahmed-Al-Araimi/other/releases/download/v1/x.exe', 'online', false, false],
    ['https://release-assets.githubusercontent.com/x', 'online', false, true], ['https://objects.githubusercontent.com/x', 'online', false, true],
    ['https://example.com/', 'online', false, false], ['http://api.github.com/repos/Ahmed-Al-Araimi/lawha/x', 'online', false, false],
    ['wss://example.com/', 'online', false, false]
  ];
  const wrong = cases.filter(([u, m, fromPage, want]) => policy.allowed(u, m, fromPage) !== want);
  ok(!wrong.length, `session policy allows / blocks ${cases.length} sample addresses as specified`, wrong);
  const links = [
    ['https://github.com/Ahmed-Al-Araimi/lawha', true], ['https://github.com/Ahmed-Al-Araimi/lawha/releases/latest', true],
    ['https://github.com/Ahmed-Al-Araimi/lawha/releases/tag/v1.0.1', true],
    ['https://github.com/Ahmed-Al-Araimi/lawha?leak=Revenue%201%2C234', false], ['https://github.com/Ahmed-Al-Araimi/lawha/issues/new?body=SECRET', false],
    ['https://github.com/Ahmed-Al-Araimi/lawha#SECRET', false], ['https://github.com/Ahmed-Al-Araimi/lawha/../../evil/repo/issues/new?body=SECRET', false],
    ['https://github.com/Ahmed-Al-Araimi/lawha/%2e%2e/%2e%2e/login/oauth/authorize', false], ['https://user:pw@github.com/Ahmed-Al-Araimi/lawha', false],
    ['https://github.com:8443/Ahmed-Al-Araimi/lawha', false], ['http://github.com/Ahmed-Al-Araimi/lawha', false], ['https://github.com.evil.example/Ahmed-Al-Araimi/lawha', false],
    ['https://github.com/Ahmed-Al-Araimi/lawha/blob/main/x', false]
  ];
  const badLinks = links.filter(([u, want]) => !!C.externalUrl(u) !== want);
  ok(!badLinks.length, `only the project's own pages may open in the browser (${links.length} links, no query, fragment or "/../")`, badLinks);
  ok(policy.permits('fileSystem', 'lawha://app') && !policy.permits('clipboard-read', 'lawha://app') && !policy.permits('fullscreen', 'lawha://app') &&
    !policy.permits('fileSystem', 'file://') && !policy.permits('fileSystem', 'https://example.com'), 'permissions: only the file picker, only for lawha://app');
  const rules = policy.resolverRules(['proxy.corp.example']);
  ok(rules.startsWith('MAP * ~NOTFOUND') && /EXCLUDE ahmed-al-araimi\.github\.io/.test(rules) && /EXCLUDE api\.github\.com/.test(rules) && /EXCLUDE proxy\.corp\.example/.test(rules),
    'host-resolver-rules: every name fails except GitHub, loopback and the system proxy', rules);
  ok(C.isTestBuild(false, {}) && C.isTestBuild(true, { lawhaTestBuild: true }) && !C.isTestBuild(true, {}) && !C.isTestBuild(true, { lawhaTestBuild: 'yes' }),
    'test hooks: only an unpackaged run or a test build');
  ok(C.testEnv('LAWHA_UPDATE_API', { LAWHA_UPDATE_API: 'http://127.0.0.1:1' }, false) === null && C.testEnv('LAWHA_UPDATE_API', { LAWHA_UPDATE_API: 'http://127.0.0.1:1' }, true) === 'http://127.0.0.1:1',
    'a release build reads no test variable');
  const { privateKey: k2 } = crypto.generateKeyPairSync('ed25519');
  const pub = signing.publicKeyBase64(testKey);
  const signed = signing.sign({ version: '1.2.3', exe: 'Lawha-1.2.3-portable.exe', sha256: 'a'.repeat(64), size: 99 * 1048576 }, 'latest', testKey);
  ok(signing.verify(signed, 'latest', [pub]), 'a signed latest.json verifies');
  ok(!signing.verify({ ...signed, size: signed.size + 1 }, 'latest', [pub]) && !signing.verify({ ...signed, sha256: 'b'.repeat(64) }, 'latest', [pub]), 'any change to a signed latest.json breaks the signature');
  ok(!signing.verify(signing.sign({ ...signed, sig: undefined }, 'latest', k2), 'latest', [pub]), 'a latest.json signed by another key is refused');
  ok(!signing.verify(signed, 'pages', [pub]), 'a latest.json signature is not valid as a pages.json signature');
  ok(!signing.verify({ ...signed, sig: undefined }, 'latest', [pub]), 'an unsigned latest.json is refused');
  ok(C.RELEASE_PUBLIC_KEY && !C.PUBLIC_KEYS.includes(pub), 'the source tree trusts only the release key (the test key lives in test builds only)');
  if (updater) ok(true, 'updater module loads outside Electron');

  /* ===== 0b. the swap helper itself: a user-data path with %USERNAME% in it, rollback of a version that never reports healthy ===== */
  scope = 'swap helper';
  console.log('\n== swap helper ==');
  {
    const swap = require('../desktop/swap.js');
    const dir = path.join(tmp, 'pct %USERNAME% & x', 'لوحة');
    fs.mkdirSync(dir, { recursive: true });
    const sys = process.env.SystemRoot || 'C:\\Windows';
    const target = path.join(dir, 'Lawha.exe');
    const newFile = target + '.new';
    fs.copyFileSync(path.join(sys, 'System32', 'rundll32.exe'), target); // a GUI program that exits at once, silently
    fs.writeFileSync(newFile, Buffer.concat([fs.readFileSync(target), Buffer.from('lawha-new-version')]));
    const before = sha(target), newSha = sha(newFile);
    const logFile = path.join(dir, 'swap.log');
    const started = await swap.start({ target, newFile, waitPids: [], workDir: path.join(dir, 'updater'), logFile, version: '9.9.9', healthSeconds: 20 });
    ok(started === true, 'the helper starts (started.flag seen) although the folder name contains %USERNAME%');
    let swapLog = '';
    for (let i = 0; i < 120 && !/previous version restarted|rollback failed/.test(swapLog); i++) { await sleep(500); try { swapLog = fs.readFileSync(logFile, 'utf8'); } catch (_) { /* not yet */ } }
    ok(/SWAP replaced/.test(swapLog), 'it swapped the files', swapLog.slice(-400));
    ok(/did not start correctly/.test(swapLog) && /previous version restarted/.test(swapLog), 'a version that exits without reporting healthy is rolled back', swapLog.slice(-400));
    ok(fs.existsSync(target) && sha(target) === before && fs.existsSync(target + '.failed') && sha(target + '.failed') === newSha, 'the previous exe is back in place; the failed one is kept as .failed');
    ok(fs.existsSync(path.join(dir, 'updater', 'failed-9.9.9')), 'the failed version is recorded for the app (not offered again)');
    await sleep(1000);
    killExe([target]);
  }

  /* ===== 1. first launch: mode window, Offline + remember; offline guarantees ===== */
  scope = 'offline';
  console.log('\n== first launch, Offline ==');
  const udOffline = path.join(tmp, 'ud-offline');
  const netlogFile = path.join(tmp, 'offline.netlog.json');
  let run = await launch({ userData: udOffline, args: [`--log-net-log=${netlogFile}`] });
  let browser = await connect(run);
  const modePage = await pageFor(browser, isMode);
  await modePage.waitForFunction(() => document.fonts.status === 'loaded' && document.activeElement && document.activeElement.id === 'offline', { timeout: 15000, polling: 200 });
  ok(true, 'first launch shows the start-mode window with Offline focused');
  noWindowOnScreen('the start-mode window is open');
  const modeInfo = await modePage.evaluate(() => ({
    text: document.body.innerText,
    lang: document.documentElement.lang,
    title: document.title,
    rtc: typeof window.RTCPeerConnection,
    fonts: [400, 600, 700].every((w) => document.fonts.check(`${w} 14px "IBM Plex Sans Arabic"`, 'Aa لوحة')),
    overflow: document.documentElement.scrollHeight > window.innerHeight + 1 || document.documentElement.scrollWidth > window.innerWidth + 1 ||
      document.querySelector('.credit').getBoundingClientRect().bottom > document.querySelector('.sheet').getBoundingClientRect().bottom - 8
  }));
  for (const s of ['Both modes: your data never leaves this computer. Offline mode works 100% without the internet.', 'في الوضعين: بياناتك لا تغادر جهازك أبداً. ووضع «دون اتصال» يعمل دون إنترنت بالكامل.',
    'Ahmed Al Araimi', 'أحمد العريمي', 'AI & Cybersecurity Expert', 'خبير الذكاء الاصطناعي والأمن السيبراني', 'AI Vision', 'Remember my choice', 'تذكّر اختياري',
    'About → Change start mode', 'اضغط مع الاستمرار على Shift حتى تظهر هذه النافذة', 'من إنتاج AI Vision', 'ابدأ في الوضع المتصل', '© 2026 Ahmed Al Araimi · AI Vision']) {
    ok(modeInfo.text.includes(s), `mode window says "${s}"`);
  }
  ok(modeInfo.rtc === 'undefined', 'no WebRTC in the start-mode window');
  ok(modeInfo.fonts, 'mode window uses the bundled IBM Plex Sans Arabic');
  ok(!modeInfo.overflow, 'mode window content fits without scrolling');
  ok(await modePage.evaluate(() => window.innerWidth === 880 && window.innerHeight === 648), 'mode window is 880 x 648', await modePage.evaluate(() => [window.innerWidth, window.innerHeight]));
  // Screenshots in both reading orders (the window picks the order from the OS language).
  const setLang = (l) => modePage.evaluate((l) => {
    const r = document.documentElement; r.lang = l; r.dir = l === 'ar' ? 'rtl' : 'ltr'; r.setAttribute('data-first', l);
  }, l);
  await modePage.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await setLang('en'); await sleep(300);
  await shot(modePage, 'desktop-mode-en.png');
  await setLang('ar'); await sleep(300);
  await shot(modePage, 'desktop-mode-ar.png');
  await modePage.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]); await sleep(300);
  await shot(modePage, 'desktop-mode-ar-dark.png');
  await modePage.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await setLang(modeInfo.lang);
  // Keyboard: arrow to Online and back, then tick "remember" with Space and start with Enter on Offline.
  await modePage.keyboard.press(modeInfo.lang === 'ar' ? 'ArrowLeft' : 'ArrowRight');
  ok(await modePage.evaluate(() => document.activeElement.id) === 'online', 'arrow key moves to Online');
  await modePage.keyboard.press(modeInfo.lang === 'ar' ? 'ArrowRight' : 'ArrowLeft');
  ok(await modePage.evaluate(() => document.activeElement.id) === 'offline', 'arrow key moves back to Offline');
  await modePage.focus('#remember');
  await modePage.keyboard.press('Space');
  ok(await modePage.evaluate(() => document.getElementById('remember').checked), '"remember my choice" ticks from the keyboard');
  await modePage.focus('#offline');
  await modePage.keyboard.press('Enter').catch(() => { /* the window closes before the key-up arrives */ });

  let page = await pageFor(browser, isApp);
  await page.waitForFunction(() => window.XD && XD.app && XD.app.state && document.querySelector('.shell'), { timeout: 60000, polling: 250 });
  const settings1 = JSON.parse(fs.readFileSync(path.join(udOffline, 'settings.json'), 'utf8'));
  ok(settings1.mode === 'offline' && settings1.remember === true, 'choice saved to userData/settings.json', settings1);
  const host = await page.evaluate(() => ({ ...window.lawhaHost, keys: Object.keys(window.lawhaHost) }));
  ok(host.version === pkg.version && host.mode === 'offline' && host.platform === 'win32' && host.source === 'bundled', 'window.lawhaHost reports version, mode, platform', host);
  ok(['chooseMode', 'checkForUpdates', 'about', 'takePendingFile', 'onFile', 'onDownload'].every((k) => host.keys.includes(k)), 'window.lawhaHost has its functions', host.keys);
  ok(await page.evaluate(() => typeof window.require === 'undefined' && typeof window.process === 'undefined'), 'no Node access in the page');
  ok(await page.evaluate(() => typeof window.showOpenFilePicker === 'function' && window.isSecureContext), 'File System Access API available (secure context)');
  ok((await blockedFetch(page, 'https://example.com/')).startsWith('blocked'), 'page fetch to https://example.com is blocked');
  ok((await blockedFetch(page, `${MOCK}/pages/`)).startsWith('blocked'), 'page fetch to 127.0.0.1 is blocked too');
  const perms = await page.evaluate(async () => {
    const q = async (name) => { try { return (await navigator.permissions.query({ name })).state; } catch (e) { return 'error'; } };
    return { clipboardRead: await q('clipboard-read') };
  });
  ok(perms.clipboardRead !== 'granted', 'the page cannot read the clipboard', perms);
  // Links: a page can never hand anything to the browser, with or without a query string.
  await page.evaluate(() => {
    window.open('https://github.com/Ahmed-Al-Araimi/lawha?leak=Revenue%20Q1%3D1%2C234');
    window.open('https://github.com/Ahmed-Al-Araimi/lawha');
    const a = document.createElement('a'); a.href = 'https://github.com/Ahmed-Al-Araimi/lawha/issues/new?body=SECRET-ROW-DATA'; document.body.appendChild(a); a.click(); a.remove();
  });
  await sleep(800);
  const linkLog = logText(udOffline);
  ok(/refused a link from the page https:\/\/github\.com\/Ahmed-Al-Araimi\/lawha\?leak/.test(linkLog) && !/would open in the browser/.test(linkLog),
    'window.open / link clicks from the page are refused (nothing goes to the browser)', linkLog.split('\n').filter((l) => /link|browser/.test(l)));
  // DNS: a dns-prefetch the page adds resolves nothing (checked in the net-log after this run).
  await page.evaluate(() => { const l = document.createElement('link'); l.rel = 'dns-prefetch'; l.href = 'https://dnsprefetch-probe.example.org'; document.head.appendChild(l); });
  const offlineUpd = await page.evaluate(() => window.lawhaHost.checkForUpdates());
  ok(offlineUpd && offlineUpd.status === 'offline', 'no update check in Offline mode', offlineUpd);
  const badge = await page.evaluate(() => { const b = document.querySelector('.offline-badge'); return b ? b.textContent : ''; });
  ok(badge.includes(await page.evaluate(() => XD.app.t('brand.offlineTitle'))), 'Offline: the landing promise says it works 100% offline', badge);

  // Load a sample through the real file input (the native picker cannot be driven, so hide it for this step).
  await page.evaluateOnNewDocument(() => { try { window.showOpenFilePicker = undefined; } catch (_) { /* fine */ } });
  await page.reload();
  await page.waitForSelector('.shell--landing .dropzone', { timeout: 60000 });
  await sleep(600);
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 20000 }), page.click('.dropzone .btn--lg')]);
  await chooser.accept([path.join(root, 'samples', 'sales-ar.xlsx')]);
  await waitDashboard(page);
  const dash = await page.evaluate(() => ({ cards: document.querySelectorAll('.card').length, lang: XD.app.state.lang, file: XD.app.state.file && XD.app.state.file.name, rows: XD.app.state.model.rowCount }));
  ok(dash.cards >= 4 && dash.file === 'sales-ar.xlsx', 'sales-ar.xlsx opens into a dashboard', dash);
  await shot(page, 'desktop-main-offline.png');
  noWindowOnScreen('the main window shows a dashboard');
  // Exports go through the session's download handler (a Save dialog for users; a fixed folder in this test).
  await page.evaluate(() => XD.exporter.downloadHTML({ columns: 'all' }));
  const dl = path.join(tmp, 'downloads');
  const t0 = Date.now();
  let saved = [];
  while (Date.now() - t0 < 20000) { saved = fs.existsSync(dl) ? fs.readdirSync(dl).filter((f) => f.endsWith('.html')) : []; if (saved.length) break; await sleep(300); }
  ok(saved.length === 1 && fs.statSync(path.join(dl, saved[0])).size > 100000, 'standalone HTML export is saved', saved);
  await sleep(800);
  const savedToast = await toasts(page);
  ok(savedToast.some((t) => t.includes(dl) && t.includes(saved[0] || '?')), 'the "saved" message names the file and its folder', savedToast);
  await sleep(1500);
  await quit(browser, run);
  const nl = netlogSummary(netlogFile);
  // The page's dns-prefetch still reaches Chromium's resolver, but host-resolver-rules maps every name to NOTFOUND:
  // no DNS task runs, so no query leaves. (Chromium's IPv6 reachability check is a UDP connect() that sends nothing.)
  const osLookups = Object.keys(nl.counts).filter((k) => /^HOST_RESOLVER_(SYSTEM_TASK|DNS_TASK|MANAGER_JOB|DNS)|^PAC_FILE_DECIDER|^WPAD/.test(k));
  ok(osLookups.length === 0 && nl.hosts.every((h) => /~notfound/i.test(h)), 'Offline net-log: no DNS lookup (every name maps to NOTFOUND, dns-prefetch included), no WPAD / PAC discovery', { osLookups, hosts: nl.hosts });
  ok(!nl.counts.UDP_BYTES_SENT && !nl.counts.SOCKET_BYTES_SENT, 'Offline net-log: no byte sent on any socket', nl.counts);
  const outside = nl.connects.filter((a) => !/^(127\.0\.0\.1|\[::1\])(:\d+)?$/.test(a));
  ok(outside.length === 0, 'Offline net-log: no connection to any address outside this computer (only the dead proxy on 127.0.0.1:9)', { outside, all: nl.connects });

  /* ===== 2. relaunch: remembered choice, restored session ===== */
  console.log('\n== relaunch ==');
  run = await launch({ userData: udOffline });
  browser = await connect(run);
  page = await pageFor(browser, (u) => isApp(u) || isMode(u));
  ok(isApp(page.url()), 'relaunch skips the mode window', page.url());
  await waitDashboard(page);
  ok(await page.evaluate(() => XD.app.state.file && XD.app.state.file.name) === 'sales-ar.xlsx', 'the last dashboard is restored after a restart (storage persists in userData)');
  ok(fs.existsSync(path.join(udOffline, 'IndexedDB')) || fs.existsSync(path.join(udOffline, 'Local Storage')), 'browser storage lives in the chosen userData folder');
  // WebRTC egress (kept out of the net-log run above, whose log must show the app's own traffic only).
  egress.udp = 0; egress.tcp = 0;
  const rtcOff = await tryWebRTC(page);
  ok(rtcOff.main === 'undefined' && rtcOff.mainWebkit === 'undefined' && rtcOff.dataChannel === 'undefined', 'Offline: RTCPeerConnection, webkitRTCPeerConnection and RTCDataChannel are gone from the page', rtcOff);
  ok(egress.udp === 0 && egress.tcp === 0, `Offline: WebRTC (STUN / TURN over UDP and TCP) sends nothing out (${egress.udp} UDP packets, ${egress.tcp} TCP connections)`, egress);
  // An edit made just before closing the window survives (the close waits for the page to save).
  await page.evaluate(() => { XD.app.change((d) => { d.title = 'EDITED-BEFORE-CLOSE'; }); setTimeout(() => window.close(), 100); });
  const closeExit = await Promise.race([run.exited.then((c) => 'exited ' + c), sleep(30000).then(() => 'still running')]);
  ok(/^exited/.test(closeExit), 'closing the window ends the app', closeExit);
  try { browser.disconnect(); } catch (_) { /* gone */ }
  killTree(run.child.pid);
  await sleep(1500);
  ok(/page saved before closing true/.test(lastStart(udOffline)), 'the window waited for the page to save before closing');

  /* ===== 3. "Open with": a RELATIVE file path from the folder Lawha was started in; second instance; missing file ===== */
  console.log('\n== open with ==');
  run = await launch({ userData: udOffline, args: ['sales-en.xlsx'], cwd: path.join(root, 'samples') });
  browser = await connect(run);
  page = await pageFor(browser, isApp);
  await page.waitForFunction(() => window.XD && XD.app.state && XD.app.state.file && XD.app.state.file.name === 'sales-en.xlsx' && XD.app.state.screen === 'workspace' && !document.querySelector('.busy'), { timeout: 60000, polling: 300 })
    .then(() => ok(true, 'a relative file path, given in the folder Lawha was started from, opens as a dashboard'), (e) => ok(false, 'a relative file path opens', String(e)));
  // The edit from step 2 was kept (that dashboard is still in the recent list).
  const recent = await page.evaluate(() => XD.store.listSessions().then((l) => l.map((s) => s.title)));
  ok(recent.includes('EDITED-BEFORE-CLOSE'), 'an edit made 100 ms before closing the window was saved', recent);
  // A second start with a file while Lawha is open hands the file to the running window and exits. The open
  // dashboard then asks "update this dashboard or open as new" (XD.app.openFile with ask), worded for an opened file.
  await sleep(1500);
  const titleBefore = await page.evaluate(() => XD.app.state.dash && XD.app.state.dash.title);
  const second = await launch({ userData: udOffline, args: [path.join(root, 'samples', 'sales-en-updated.xlsx')] });
  const secondExit = await Promise.race([second.exited.then(() => 'exited'), sleep(60000).then(() => 'still running')]);
  ok(secondExit === 'exited', 'the second instance exits', secondExit);
  await page.waitForFunction(() => { const d = document.querySelector('.dialog'); return d && d.textContent.includes('sales-en-updated.xlsx'); }, { timeout: 60000, polling: 300 });
  const ask = await page.evaluate(() => ({ labels: Array.from(document.querySelectorAll('.dialog .dialog-foot button')).map((b) => b.textContent.trim()), text: document.querySelector('.dialog').textContent }));
  ok(ask.labels.includes(await page.evaluate(() => XD.app.t('update.askUpdate'))) && ask.labels.includes(await page.evaluate(() => XD.app.t('update.askNew'))),
    'a file handed to the running window asks "update this dashboard or open as new"', ask.labels);
  const askOpen = await page.evaluate(() => XD.app.t('update.askOpenText', { name: 'sales-en-updated.xlsx', title: XD.app.state.dash.title }));
  ok(ask.text.includes(askOpen) && !ask.text.includes(await page.evaluate(() => XD.app.t('update.askText', { name: '', title: '' }).slice(0, 10))),
    'the question says the file was opened with Lawha, not dropped', ask.text.slice(0, 200));
  await page.click('.dialog .dialog-foot button[data-autofocus]');
  await page.waitForFunction(() => XD.app.state.file && XD.app.state.file.name === 'sales-en-updated.xlsx' && XD.app.state.screen === 'workspace' && !document.querySelector('.busy'), { timeout: 60000, polling: 300 });
  ok(await page.evaluate(() => XD.app.state.dash && XD.app.state.dash.title) === titleBefore, '"Update" puts its data into the open dashboard (design and title kept)');
  const third = await launch({ userData: udOffline, args: ['no-such-file.xlsx'], cwd: tmp });
  await Promise.race([third.exited, sleep(60000)]);
  await page.waitForFunction(() => { const n = window.lawhaTest.notice(); return n && n.length === 2; }, { timeout: 20000, polling: 300 }).catch(() => {});
  const missing = await notice(page);
  ok(missing && missing.some((p) => p.lang === 'en' && p.text.includes('File not found: no-such-file.xlsx')) && missing.some((p) => p.lang === 'ar' && p.dir === 'rtl' && p.text.includes('تعذّر العثور على الملف')),
    'a file argument that cannot be found is reported in both languages', missing);
  ok(/file argument not found no-such-file\.xlsx/.test(logText(udOffline)), 'and logged');
  await quit(browser, run);
  const offLog = logText(udOffline);
  ok(!/update check/.test(offLog) && !mock.hits.some((h) => h.startsWith('/api') || h.startsWith('/pages')), 'Offline mode made no update or Pages request', mock.hits);

  /* ===== 3b. Save dialog outcomes: an exact path chosen, and a cancelled dialog ===== */
  console.log('\n== save dialog ==');
  const saveAs = path.join(tmp, 'save as', 'مجلد', 'my dashboard.lawha.json');
  run = await launch({ userData: udOffline, env: { LAWHA_TEST_SAVE_AS: saveAs } });
  browser = await connect(run);
  page = await pageFor(browser, isApp);
  await waitDashboard(page);
  await page.evaluate(() => XD.exporter.downloadSpec());
  ok(await waitLog(udOffline, /download completed/, 20000) && fs.existsSync(saveAs), 'the export is written to the exact path chosen in the Save dialog', saveAs);
  await sleep(600);
  ok((await toasts(page)).some((t) => t.includes('my dashboard.lawha.json') && t.includes(path.dirname(saveAs))), 'and the message names that file and folder', await toasts(page));
  await quit(browser, run);
  run = await launch({ userData: udOffline, env: { LAWHA_TEST_SAVE_AS: 'cancel' } });
  browser = await connect(run);
  page = await pageFor(browser, isApp);
  await waitDashboard(page);
  const doneText = await page.evaluate(() => XD.app.t('export.htmlDone', { size: '', rows: '', cols: '' }).slice(0, 18));
  const r = await page.evaluate(() => XD.exporter.downloadHTML({ columns: 'all' }));
  await sleep(1200);
  const afterCancel = await toasts(page);
  ok(r === false && /download cancelled/.test(lastStart(udOffline)) && !afterCancel.some((t) => t.includes(doneText)), 'a cancelled Save dialog says nothing was exported', { r, afterCancel });
  await quit(browser, run);

  /* ===== 3c. a remembered choice can be overridden; switching modes keeps the saved dashboards ===== */
  console.log('\n== change the start mode ==');
  mock.hits = []; mock.pages = true;
  run = await launch({ userData: udOffline, env: { LAWHA_TEST_SHIFT: '1' } });
  browser = await connect(run);
  let mp = await pageFor(browser, (u) => isApp(u) || isMode(u));
  ok(isMode(mp.url()), 'Shift held at start shows the mode window although a choice is remembered', mp.url());
  await mp.click('#offline').catch(() => { /* window closes */ });
  await quit(browser, run);
  run = await launch({ userData: udOffline, args: ['--choose-mode'] });
  browser = await connect(run);
  mp = await pageFor(browser, (u) => isApp(u) || isMode(u));
  ok(isMode(mp.url()), '--choose-mode shows the mode window although a choice is remembered', mp.url());
  ok(await mp.evaluate(() => document.getElementById('remember').checked), 'the window shows the remembered state');
  await mp.click('#offline').catch(() => { /* window closes */ });
  page = await pageFor(browser, isApp);
  await waitDashboard(page);
  ok(await page.evaluate(() => lawhaHost.mode) === 'offline', 'Offline chosen again');
  // The in-app About (src/ui/brand.js) inside the exe: start mode shown, "Change start mode" works, no update button offline.
  const aboutOff = await openAbout(page);
  ok(aboutOff.labels.includes(aboutOff.changeMode) && !aboutOff.labels.includes(aboutOff.checkUpdates),
    'in-app About (Offline) offers "Change start mode" and no update check', aboutOff.labels);
  ok(aboutOff.text.includes('AI Vision') && aboutOff.text.includes(pkg.version), 'in-app About shows the company and the exe version', aboutOff.text.slice(0, 300));
  await page.keyboard.press('Escape');
  await sleep(300);
  // The menu's About opens the same in-page About (not a left-to-right native box).
  await page.evaluate(() => { document.querySelectorAll('.dialog--about').forEach((d) => d.remove()); });
  await openAbout(page);
  ok(await clickAboutButton(page, 'about.changeMode'), 'clicked "Change start mode" in the in-app About');
  mp = await pageFor(browser, isMode);
  await mp.waitForSelector('#online');
  ok(await mp.evaluate(() => document.activeElement && document.activeElement.id) === 'offline', 'the in-app button opens the mode window on the current mode');
  await mp.evaluate(() => { document.getElementById('remember').checked = false; });
  await mp.click('#online').catch(() => { /* window closes */ });
  await sleep(2500);
  page = await pageFor(browser, isApp);
  await page.waitForFunction(() => window.lawhaHost && lawhaHost.mode === 'online' && window.XD && XD.app && XD.app.state, { timeout: 60000, polling: 250 });
  await waitDashboard(page);
  const sw = await page.evaluate(() => ({ mode: lawhaHost.mode, source: lawhaHost.source, file: XD.app.state.file && XD.app.state.file.name }));
  ok(sw.mode === 'online' && sw.source === 'online' && sw.file === 'sales-en-updated.xlsx', 'switching to Online reloads the app and keeps the saved dashboard', sw);
  const st2 = JSON.parse(fs.readFileSync(path.join(udOffline, 'settings.json'), 'utf8'));
  ok(st2.mode === 'online' && st2.remember === false, 'unticked "remember" is saved', st2);
  await quit(browser, run);

  /* ===== 4. Online: signed latest web version, update detected, WebRTC still sends nothing ===== */
  scope = 'online';
  console.log('\n== Online, Pages reachable ==');
  const udOnline = onlineSettings(path.join(tmp, 'ud-online'));
  mock.hits = []; mock.pages = true; mock.manifest = 'ok';
  run = await launch({ userData: udOnline, env: { LAWHA_TEST_AUTOCONFIRM: 'later' } });
  browser = await connect(run);
  page = await pageFor(browser, isApp);
  await page.waitForFunction(() => window.XD && XD.app && XD.app.state && document.querySelector('.shell'), { timeout: 60000, polling: 250 });
  const on = await page.evaluate(() => ({ mode: lawhaHost.mode, source: lawhaHost.source, pages: !!window.__servedByPages }));
  ok(on.mode === 'online' && on.source === 'online' && on.pages, 'Online mode shows the latest web version from Pages (signed pages.json, matching SHA-256)', on);
  ok(mock.hits.includes('/pages/pages.json') && mock.hits.includes('/pages/index.html'), 'it read pages.json, then index.html', mock.hits);
  ok((await blockedFetch(page, 'https://example.com/')).startsWith('blocked'), 'page fetch to https://example.com is still blocked online');
  ok((await blockedFetch(page, `${MOCK}/pages/`)).startsWith('blocked'), 'the page itself cannot reach even the Pages origin');
  egress.udp = 0; egress.tcp = 0;
  const rtcOn = await tryWebRTC(page);
  ok(rtcOn.main === 'undefined' && egress.udp === 0 && egress.tcp === 0, `Online: no WebRTC in the page, nothing sent (${egress.udp} UDP packets, ${egress.tcp} TCP connections)`, { rtcOn, egress });
  const onBadge = await page.evaluate(() => ({ text: document.querySelector('.offline-badge') ? document.querySelector('.offline-badge').textContent : '', offline: XD.app.t('brand.offlineTitle'), online: XD.app.t('brand.onlineTitle') }));
  ok(onBadge.text.includes(onBadge.online) && !onBadge.text.includes(onBadge.offline), 'Online: the landing promise does not claim "works 100% offline"', onBadge);
  // Window title and menus follow the page's language.
  await page.evaluate(() => XD.app.setLang('ar', true)); await sleep(800);
  await page.evaluate(() => XD.app.setLang('en', true)); await sleep(800);
  const langLog = lastStart(udOnline);
  ok(/window language ar لوحة · Lawha — AI Vision/.test(langLog) && /window language en Lawha · لوحة — AI Vision/.test(langLog.split('window language ar').pop()),
    'the window title and menus switch with the page language (Arabic, then English)', langLog.split('\n').filter((l) => /window language/.test(l)));
  const later = await page.evaluate(() => lawhaHost.checkForUpdates());
  ok(later && later.status === 'later' && later.version === NEXT_VERSION, `newer version ${NEXT_VERSION} detected (signed latest.json)`, later);
  await sleep(500);
  ok(mock.hits.includes('/api/releases/latest') && mock.hits.includes('/dl/latest.json'), 'updater asked the (mock) GitHub API and read latest.json', mock.hits);
  ok(/update check/.test(logText(udOnline)), 'automatic update check ran after start');
  // The in-app About in Online mode: "Check for updates" asks the exe's updater, and the page's "Checking..." toast closes.
  const aboutOn = await openAbout(page);
  ok(aboutOn.labels.includes(aboutOn.checkUpdates) && aboutOn.labels.includes(aboutOn.changeMode), 'in-app About (Online) offers "Check for updates" and "Change start mode"', aboutOn.labels);
  ok(!aboutOn.text.includes(await page.evaluate(() => XD.app.t('brand.offlineTitle'))), 'Online About does not claim "works 100% offline"', aboutOn.text.slice(0, 300));
  const apiHits = mock.hits.filter((h) => h === '/api/releases/latest').length;
  await clickAboutButton(page, 'about.checkUpdates');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('#xd-toasts .toast')).some((t) => t.textContent.includes(XD.app.t('update.checking'))), { timeout: 5000, polling: 50 })
    .then(() => ok(true, 'the in-app button shows "Checking for updates"'), () => ok(false, 'the in-app button shows "Checking for updates"'));
  await page.waitForFunction(() => !Array.from(document.querySelectorAll('#xd-toasts .toast:not(.is-leaving)')).some((t) => t.textContent.includes(XD.app.t('update.checking'))), { timeout: 30000, polling: 200 })
    .then(() => ok(true, 'the "Checking" toast closes once the exe has answered'), () => ok(false, 'the "Checking" toast closes once the exe has answered'));
  ok(mock.hits.filter((h) => h === '/api/releases/latest').length > apiHits, 'the in-app button reached the exe updater (GitHub API asked again)', mock.hits);
  await page.keyboard.press('Escape');
  await sleep(400);
  await shot(page, 'desktop-main-online.png');
  noWindowOnScreen('Online mode runs');
  await quit(browser, run);

  /* ===== 4b. Pages that cannot be trusted, or older than the built-in copy ===== */
  console.log('\n== Online, untrusted or older Pages ==');
  for (const [state, wantNotice] of [['tampered', true], ['unsigned', true], ['older', false]]) {
    mock.hits = []; mock.pages = state;
    run = await launch({ userData: udOnline });
    browser = await connect(run);
    page = await pageFor(browser, isApp);
    await page.waitForFunction(() => window.XD && XD.app && XD.app.state && document.querySelector('.shell'), { timeout: 60000, polling: 250 });
    const s = await page.evaluate(() => ({ source: lawhaHost.source, pages: !!window.__servedByPages }));
    ok(s.source === 'bundled-fallback' && !s.pages, `Pages ${state}: the built-in copy is shown instead`, s);
    if (state === 'older') ok(/pages older than bundled/.test(lastStart(udOnline)) && !mock.hits.includes('/pages/index.html'), 'an older Pages build is not even downloaded', mock.hits);
    if (state === 'unsigned') ok(!mock.hits.includes('/pages/index.html'), 'an unsigned pages.json stops before index.html', mock.hits);
    await sleep(2500);
    const n = await notice(page);
    ok(wantNotice ? !!n && n.length === 2 : !n, `Pages ${state}: ${wantNotice ? 'a bilingual notice says the latest version could not be verified' : 'no notice (the built-in copy is newer)'}`, n);
    await quit(browser, run);
  }

  /* ===== 4c. a clean PC: the exe alone, copied away from this project, a bare environment, fresh userData ===== */
  // Run twice: from tests/tmp/clean/ and from a folder whose path has spaces and Arabic letters. No test overrides
  // except LAWHA_TEST_HIDDEN and LAWHA_USER_DATA, the working directory is the copy's folder, PATH is only Windows.
  scope = 'clean';
  const cleanRoot = path.join(root, 'tests', 'tmp', 'clean');
  fs.rmSync(cleanRoot, { recursive: true, force: true });
  const places = [
    { dir: cleanRoot, exe: 'Lawha.exe', data: 'sales.xlsx' },
    { dir: path.join(cleanRoot, 'مجلد لوحة', 'My Apps (x64)'), exe: 'Lawha نسخة 1.exe', data: 'مبيعات الربع الأول.xlsx' }
  ];
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  for (const [i, place] of places.entries()) {
    console.log(`\n== clean PC ${i + 1}: ${path.relative(root, place.dir) || '.'} ==`);
    fs.mkdirSync(place.dir, { recursive: true });
    const exe = path.join(place.dir, place.exe);
    fs.copyFileSync(EXE, exe);
    fs.copyFileSync(path.join(root, 'samples', 'sales-ar.xlsx'), path.join(place.dir, place.data));
    const ud = path.join(place.dir, 'بيانات المستخدم ' + (i + 1));
    const bare = {};
    for (const k of ['SystemRoot', 'SystemDrive', 'windir', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'COMPUTERNAME', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'CommonProgramFiles', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS', 'PATHEXT']) {
      if (process.env[k]) bare[k] = process.env[k];
    }
    bare.PATH = `${sysRoot}\\System32;${sysRoot};${sysRoot}\\System32\\Wbem`;
    bare.LAWHA_TEST_HIDDEN = '1';
    bare.LAWHA_USER_DATA = ud;
    const port = await freePort();
    const child = spawn(exe, [`--remote-debugging-port=${port}`, path.join(place.dir, place.data)], { env: bare, cwd: place.dir, stdio: 'ignore', windowsHide: true });
    launched.push(child.pid);
    const cleanRun = { child, port, exited: new Promise((r) => child.on('exit', r)) };
    browser = await connect(cleanRun);
    const cmp = await pageFor(browser, (u) => isApp(u) || isMode(u));
    ok(isMode(cmp.url()), 'fresh userData: the start-mode window comes first', cmp.url());
    await cmp.waitForSelector('#offline');
    await cmp.click('#offline').catch(() => { /* window closes */ });
    page = await pageFor(browser, isApp);
    await page.waitForFunction((n) => window.XD && XD.app.state && XD.app.state.file && XD.app.state.file.name === n && XD.app.state.screen === 'workspace' && !document.querySelector('.busy') && document.querySelectorAll('.card').length > 3, { timeout: 90000, polling: 300 }, place.data)
      .then(() => ok(true, `the copied exe opens "${place.data}" passed to it as a dashboard`), (e) => ok(false, `the copied exe opens "${place.data}" passed to it as a dashboard`, String(e)));
    const ch = await page.evaluate(() => ({ mode: lawhaHost.mode, source: lawhaHost.source, version: lawhaHost.version }));
    ok(ch.mode === 'offline' && ch.source === 'bundled' && ch.version === pkg.version, 'the copy runs Offline on its own built-in page', ch);
    noWindowOnScreen('the copied exe runs');
    const startLine = (logText(ud).match(/INFO start (\{.*\})/) || [])[1];
    let st = null;
    try { st = JSON.parse(startLine); } catch (_) { st = null; }
    const inProject = (p) => !!p && path.resolve(p).toLowerCase().startsWith(root.toLowerCase() + path.sep) && !path.resolve(p).toLowerCase().startsWith(cleanRoot.toLowerCase());
    ok(st && st.packaged === true && st.portable === exe && !inProject(st.exe) && !inProject(st.page),
      'its app files and built-in page come from the exe itself (unpacked to TEMP), not from this project', st);
    ok(fs.existsSync(path.join(ud, 'settings.json')), 'the choice is saved in the fresh userData folder');
    // Every DLL / file the Lawha processes have loaded: none may come from this project (node_modules, dist, desktop ...).
    const mods = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      `$r = $env:LAWHA_CHECK_ROOT.ToLower(); $c = $env:LAWHA_CHECK_CLEAN.ToLower(); $n = 0; $bad = @();
       Get-Process | Where-Object { $_.ProcessName -like 'Lawha*' } | ForEach-Object { $n++; try { $_.Modules | ForEach-Object { $f = $_.FileName.ToLower(); if ($f.StartsWith($r) -and -not $f.StartsWith($c)) { $bad += $f } } } catch {} };
       'procs=' + $n + ';bad=' + $bad.Count`], { encoding: 'utf8', windowsHide: true, env: { ...process.env, LAWHA_CHECK_ROOT: root + path.sep, LAWHA_CHECK_CLEAN: cleanRoot } }).trim();
    ok(/procs=[1-9]\d*;bad=0$/.test(mods), 'no loaded module comes from the project folder', mods);
    try { await browser.close(); } catch (_) { /* gone */ }
    await Promise.race([cleanRun.exited, sleep(30000)]);
    killTree(child.pid);
    await sleep(1500);
  }
  try { fs.rmSync(cleanRoot, { recursive: true, force: true }); } catch (_) { console.log('  (tests/tmp/clean is still locked; remove it later)'); }

  /* ===== 5. Online, Pages unreachable -> bundled copy + lasting bilingual notice; unsigned and tampered updates refused ===== */
  scope = 'updates';
  console.log('\n== Online, Pages down, untrusted updates ==');
  const upd = path.join(tmp, 'updtest');
  fs.mkdirSync(upd, { recursive: true });
  const copy = path.join(upd, path.basename(EXE));
  fs.copyFileSync(EXE, copy);
  const oldSha = sha(copy);
  mock.hits = []; mock.pages = false; mock.manifest = 'unsigned';
  const t1 = Date.now();
  run = await launch({ exe: copy, userData: udOnline, env: { LAWHA_TEST_AUTOCONFIRM: 'update' } });
  browser = await connect(run);
  page = await pageFor(browser, isApp);
  await page.waitForFunction(() => window.XD && XD.app && XD.app.state && document.querySelector('.shell'), { timeout: 60000, polling: 250 });
  const fb = await page.evaluate(() => ({ source: lawhaHost.source, pages: !!window.__servedByPages }));
  ok(fb.source === 'bundled-fallback' && !fb.pages, 'Pages unreachable: the built-in copy is shown', fb);
  ok(Date.now() - t1 < 30000, 'fallback happens quickly', Date.now() - t1);
  await sleep(2500);
  const fbNotice = await notice(page);
  ok(fbNotice && fbNotice.length === 2 && fbNotice.some((p) => p.lang === 'en' && p.dir === 'ltr' && p.text.startsWith('No internet connection')) &&
    fbNotice.some((p) => p.lang === 'ar' && p.dir === 'rtl' && p.text.startsWith('لا يوجد اتصال بالإنترنت')), 'the fallback notice is in both languages', fbNotice);
  await sleep(9000);
  ok(!!(await notice(page)), 'the fallback notice is still there after 11 s');
  const unsigned = await page.evaluate(() => lawhaHost.checkForUpdates());
  ok(unsigned && unsigned.status === 'error' && /not signed/.test(unsigned.error || ''), 'an update whose latest.json is not signed by the release key is refused', unsigned);
  ok(!mock.hits.includes('/dl/' + nextName), 'and its exe is never downloaded', mock.hits);
  mock.manifest = 'tampered';
  const refused = await page.evaluate(() => lawhaHost.checkForUpdates());
  ok(refused && refused.status === 'refused' && refused.reason === 'sha256', 'a signed update whose download does not match its SHA-256 is refused', refused);
  ok(sha(copy) === oldSha && !fs.existsSync(copy + '.new') && !fs.existsSync(copy + '.new.part'), 'nothing was replaced or left behind');
  ok(mock.hits.includes('/dl/' + nextName), 'the exe was downloaded before being refused', mock.hits);
  await quit(browser, run);

  /* ===== 6. verified update: swap the exe, health handshake, relaunch ===== */
  console.log('\n== update and relaunch ==');
  mock.hits = []; mock.manifest = 'ok'; mock.pages = 'slow';
  run = await launch({ exe: copy, userData: udOnline, env: { LAWHA_TEST_AUTOCONFIRM: 'update' } });
  browser = await connect(run);
  page = await pageFor(browser, isApp);
  await page.waitForFunction(() => window.lawhaHost && window.XD && XD.app, { timeout: 60000, polling: 250 });
  const slow = await page.evaluate(() => lawhaHost.source);
  ok(slow === 'bundled-fallback' && /pages unreachable/.test(lastStart(udOnline)), 'Pages too slow (no answer in 6 s): the built-in copy is shown', slow);
  // The automatic check (3 s after start, answered "Update now") may already be installing; checkForUpdates() shares it.
  const installing = await page.evaluate(() => lawhaHost.checkForUpdates()).catch((e) => ({ status: 'disconnected', error: e.message }));
  ok(installing && (installing.status === 'installing' || installing.status === 'disconnected'), 'verified download hands over to the swap helper', installing);
  try { browser.disconnect(); } catch (_) { /* app quitting */ }
  const code = await Promise.race([run.exited.then((c) => 'exited ' + c), sleep(60000).then(() => 'still running')]);
  console.log('  portable launcher: ' + code);
  let swapped = false;
  const t2 = Date.now();
  while (Date.now() - t2 < 90000) {
    try { if (sha(copy) === nextSha) { swapped = true; break; } } catch (_) { /* being moved */ }
    await sleep(500);
  }
  ok(swapped, `the exe in ${path.relative(root, upd)} was replaced by version ${NEXT_VERSION}`);
  ok(fs.existsSync(copy + '.old') && sha(copy + '.old') === oldSha, 'the previous exe is kept as .old');
  ok(await waitLog(udOnline, new RegExp(`INFO start \\{"version":"${NEXT_VERSION.replace(/\./g, '\\.')}"`), 90000), `the new version (${NEXT_VERSION}) started after the swap`);
  ok(await waitLog(udOnline, /SWAP healthy: version/, 90000), 'the new version reported healthy to the swap helper');
  ok(/page saved before closing true/.test(logText(udOnline)), 'the page saved its last edit before the app quit for the update');
  ok(/SWAP replaced/.test(logText(udOnline)) && /SWAP relaunched/.test(logText(udOnline)) && !/restoring the previous one/.test(logText(udOnline)), 'swap helper logged replace + relaunch, no rollback');
  await sleep(3000);
  noWindowOnScreen('the updated exe runs after the swap');
  await sleep(2000);
  killExe([copy]);
  await sleep(1500);

  /* ===== 7. an update that does not start: rolled back, and not offered again ===== */
  console.log('\n== broken update, rollback ==');
  const upd2 = path.join(tmp, 'updtest2');
  fs.mkdirSync(upd2, { recursive: true });
  const copy2 = path.join(upd2, path.basename(EXE));
  fs.copyFileSync(EXE, copy2);
  const udRoll = onlineSettings(path.join(tmp, 'ud-rollback'));
  mock.hits = []; mock.manifest = 'ok'; mock.pages = false;
  run = await launch({ exe: copy2, userData: udRoll, env: { LAWHA_TEST_AUTOCONFIRM: 'update', LAWHA_TEST_BREAK_VERSION: NEXT_VERSION, LAWHA_TEST_HEALTH_SECONDS: '60' } });
  browser = await connect(run);
  page = await pageFor(browser, isApp);
  await page.waitForFunction(() => window.lawhaHost && window.XD && XD.app, { timeout: 60000, polling: 250 });
  await page.evaluate(() => lawhaHost.checkForUpdates()).catch(() => null);
  try { browser.disconnect(); } catch (_) { /* app quitting */ }
  await Promise.race([run.exited, sleep(60000)]);
  ok(await waitLog(udRoll, /SWAP version .* did not start correctly/, 120000), 'the swap helper notices that the new version never reported healthy');
  ok(await waitLog(udRoll, /SWAP previous version restarted/, 60000), 'it restores and restarts the previous version');
  ok(fs.existsSync(copy2) && sha(copy2) === oldSha && fs.existsSync(copy2 + '.failed') && sha(copy2 + '.failed') === nextSha, 'the previous exe is back; the broken one is kept as .failed');
  ok(await waitLog(udRoll, new RegExp(`WARN update to ${NEXT_VERSION.replace(/\./g, '\\.')} was rolled back`), 90000), 'the restarted version knows the update was rolled back');
  await sleep(6000);
  const rollSettings = JSON.parse(fs.readFileSync(path.join(udRoll, 'settings.json'), 'utf8'));
  ok(rollSettings.skipVersion === NEXT_VERSION, 'that version is not offered again automatically', rollSettings);
  ok((logText(udRoll).match(/swap helper started/g) || []).length === 1, 'no update loop: the helper ran once', (logText(udRoll).match(/swap helper started/g) || []).length);
  killExe([copy2]);
  await sleep(1500);

  /* ===== 8. the RELEASE exe ignores every test hook and remote-control switch ===== */
  scope = 'release exe';
  console.log('\n== release exe ==');
  const udRel = path.join(tmp, 'ud-release');
  fs.mkdirSync(udRel, { recursive: true });
  fs.writeFileSync(path.join(udRel, 'settings.json'), JSON.stringify({ mode: 'offline', remember: true }));
  mock.hits = [];
  const relPort = await freePort();
  const rel = await launch({ exe: RELEASE_EXE, userData: udRel, cdp: false,
    args: [`--remote-debugging-port=${relPort}`, '--proxy-server=127.0.0.1:1', '--host-resolver-rules=MAP * 127.0.0.1'],
    env: { LAWHA_TEST_SHIFT: '1', LAWHA_TEST_AUTOCONFIRM: 'update', LAWHA_TEST_SAVE_AS: path.join(tmp, 'x.json') } });
  ok(await waitLog(udRel, /INFO loading app/, 90000), 'the release exe starts (hidden, its own userData)');
  const relLog = logText(udRel);
  const listening = await new Promise((resolve) => {
    const s = net.connect(relPort, '127.0.0.1');
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
  });
  ok(!listening, '--remote-debugging-port is ignored: no DevTools port opens');
  ok(/release build: ignored command-line switches .*remote-debugging-port.*proxy-server.*host-resolver-rules/.test(relLog), 'the dropped switches are logged', relLog.split('\n').filter((l) => /ignored/.test(l)));
  ok(/release build: ignored test variables .*LAWHA_UPDATE_API.*LAWHA_TEST_AUTOCONFIRM/.test(relLog) && /"testBuild":false/.test(relLog), 'test variables are ignored by the release build', relLog.split('\n').filter((l) => /ignored|start/.test(l)));
  ok(!/LAWHA_TEST_SHIFT/.test(relLog.replace(/ignored test variables.*/, '')) && /"remembered":"offline"/.test(relLog), 'the Shift test hook does nothing in the release build');
  noWindowOnScreen('the release exe runs hidden');
  killTree(rel.child.pid);
  await sleep(1500);
  // ELECTRON_RUN_AS_NODE is fused off: the exe never runs as a plain Node interpreter.
  const marker = path.join(tmp, 'run-as-node.txt');
  const asNode = await launch({ exe: RELEASE_EXE, userData: udRel, cdp: false, args: ['-e', `require('fs').writeFileSync(${JSON.stringify(marker)}, 'node')`], env: { ELECTRON_RUN_AS_NODE: '1' } });
  await Promise.race([asNode.exited, sleep(15000)]);
  killTree(asNode.child.pid);
  ok(!fs.existsSync(marker), 'ELECTRON_RUN_AS_NODE=1 does not turn the exe into a Node interpreter');
  ok(!mock.hits.length, 'the release exe never contacted the test server', mock.hits);
  await sleep(1500);
} catch (err) {
  failed++;
  failures.push(`[${scope}] crashed: ${err && err.stack}`);
  console.error(err);
} finally {
  for (const pid of launched) killTree(pid);
  killExe([path.join(tmp, 'updtest', path.basename(EXE)), path.join(tmp, 'updtest2', path.basename(EXE))]);
  server.closeAllConnections();
  server.close();
  udp.close();
  tcp.close();
  await sleep(2000);
  if (failed && process.env.KEEP_TMP !== '0') console.log('  kept ' + path.relative(root, tmp) + ' for inspection');
  else try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { console.log('  (tests/tmp/desktop-e2e is still locked; remove it later)'); }
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
