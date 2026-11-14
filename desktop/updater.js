// Auto-update for the portable exe (electron-updater does not support the portable target).
// Online mode only. Asks GitHub for the latest release and reads its latest.json, which must carry a valid Ed25519
// signature by the release key (constants.PUBLIC_KEYS): a release uploaded by anyone else, even through the GitHub
// account, is refused. Downloads the exe over HTTPS, checks size and SHA-256 against the signed manifest, then swaps
// the exe and restarts (swap.js, with a health check and rollback).
// Every failure is logged and reported to the caller; nothing here ever blocks or crashes the app.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');
const C = require('./constants');
const log = require('./log');
const settings = require('./settings');
const strings = require('./strings');
const signing = require('./signing');
const swap = require('./swap');
const hidden = require('./hidden');

// Every request of the updater goes through the app's network session (desktop/main.js netSession), never through
// the page's session. Set by createUpdater.
let fetchImpl = null;
function netFetch(url, opts) {
  if (!fetchImpl) throw new Error('no network session');
  return fetchImpl(url, opts);
}

function parseVersion(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function newer(a, b) { // a > b
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

function allowedDownload(url) {
  try {
    const href = new URL(url).href;
    if (C.TEST_MODE && C.isLoopback(href)) return true;
    return href.startsWith(`https://github.com/${C.OWNER}/${C.REPO}/releases/download/`);
  } catch (_) { return false; }
}

// The manifest checks, pure (for the tests). -> null when fine, else the reason.
function manifestProblem(manifest, exeAsset, keys) {
  if (!manifest || typeof manifest !== 'object') return 'no manifest';
  if (!signing.verify(manifest, 'latest', keys || C.PUBLIC_KEYS)) return 'latest.json is not signed by the release key';
  const version = C.EXE_RE.exec(String(exeAsset && exeAsset.name || ''));
  if (!version || manifest.version !== version[1] || manifest.exe !== exeAsset.name) return 'latest.json does not describe the release exe';
  if (!/^[a-f0-9]{64}$/i.test(String(manifest.sha256 || ''))) return 'bad sha256';
  const size = Number(manifest.size);
  if (!Number.isInteger(size) || size < C.MIN_UPDATE_BYTES || size > C.MAX_UPDATE_BYTES) return 'size outside the allowed range';
  if (exeAsset.size && Number(exeAsset.size) !== size) return 'asset size differs from latest.json';
  return null;
}

async function fetchWithTimeout(url, ms, extra = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await netFetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': C.USER_AGENT, 'Cache-Control': 'no-cache', ...(extra.headers || {}) }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const body = await readCapped(res, extra.max || C.MAX_JSON_BYTES);
    return { res, body };
  } finally { clearTimeout(timer); }
}
// The whole body, refusing anything larger than max bytes.
async function readCapped(res, max) {
  const len = Number(res.headers.get('content-length'));
  if (len > max) throw new Error(`response larger than ${max} bytes`);
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { try { await reader.cancel(); } catch (_) { /* closing */ } throw new Error(`response larger than ${max} bytes`); }
    parts.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
  }
  return Buffer.concat(parts);
}
async function getJson(url, api) {
  const { res, body } = await fetchWithTimeout(url, C.API_TIMEOUT_MS, { headers: api ? { Accept: 'application/vnd.github+json' } : {} });
  if (api && !/json/i.test(String(res.headers.get('content-type') || ''))) throw new Error('GitHub API did not answer with JSON');
  return JSON.parse(body.toString('utf8'));
}

// -> { status: 'newer' | 'current', version, current, exeAsset, manifest, release }
async function lookup() {
  const release = await getJson(`${C.API_BASE}/releases/latest`, true);
  const assets = Array.isArray(release && release.assets) ? release.assets : [];
  const exeAsset = assets.find((a) => a && C.EXE_RE.test(String(a.name)));
  const jsonAsset = assets.find((a) => a && a.name === 'latest.json');
  const current = app.getVersion();
  if (!exeAsset || !jsonAsset) return { status: 'current', current, version: null };
  const version = C.EXE_RE.exec(exeAsset.name)[1];
  if (!newer(version, current)) return { status: 'current', current, version };
  if (!allowedDownload(jsonAsset.browser_download_url) || !allowedDownload(exeAsset.browser_download_url)) {
    throw new Error('release asset outside the allowed download address');
  }
  const manifest = await getJson(jsonAsset.browser_download_url, false);
  const problem = manifestProblem(manifest, exeAsset);
  if (problem) { const err = new Error(problem); err.code = 'manifest'; throw err; }
  return { status: 'newer', current, version, exeAsset, manifest, release };
}

function freeBytes(dir) {
  try { const s = fs.statfsSync(dir); return Number(s.bavail) * Number(s.bsize); } catch (_) { return Infinity; }
}

// Streams url into file, hashing on the way. onProgress(fraction 0..1).
async function download(url, file, expectedSize, onProgress) {
  const ctrl = new AbortController();
  let idle = setTimeout(() => ctrl.abort(), C.DOWNLOAD_IDLE_MS);
  const bump = () => { clearTimeout(idle); idle = setTimeout(() => ctrl.abort(), C.DOWNLOAD_IDLE_MS); };
  const hash = crypto.createHash('sha256');
  let got = 0;
  const out = fs.openSync(file, 'w');
  try {
    const res = await netFetch(url, { signal: ctrl.signal, headers: { 'User-Agent': C.USER_AGENT, Accept: 'application/octet-stream' } });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} for the exe`);
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bump();
      const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      got += buf.length;
      if (got > expectedSize) { try { await reader.cancel(); } catch (_) { /* closing */ } throw new Error('download is larger than published'); }
      fs.writeSync(out, buf);
      hash.update(buf);
      onProgress(Math.min(1, got / expectedSize));
    }
  } finally {
    clearTimeout(idle);
    fs.closeSync(out);
  }
  return { size: got, sha256: hash.digest('hex') };
}

function writableDir(dir) {
  const probe = path.join(dir, `.lawha-write-test-${process.pid}`);
  try { fs.writeFileSync(probe, ''); fs.unlinkSync(probe); return true; } catch (_) { return false; }
}
function removeQuietly(f) { try { fs.unlinkSync(f); } catch (_) { /* already gone */ } }

function createUpdater(host) {
  // host: { window(), lang(), mode(), toast(text | { texts }, progress?, duration?), beforeQuit() -> Promise, fetch(url, opts) }
  fetchImpl = host.fetch;
  let busy = null;
  const autoAnswer = () => C.testEnv('LAWHA_TEST_AUTOCONFIRM'); // test builds only: native dialogs cannot be clicked there

  async function ask(T, info, win) {
    const auto = autoAnswer();
    if (auto === 'update') return 0;
    if (auto === 'later') return 1;
    if (auto === 'skip') return 2;
    const notes = host.lang() === 'ar' ? (info.manifest.notes_ar || info.manifest.notes_en) : (info.manifest.notes_en || info.manifest.notes_ar);
    const r = await hidden.messageBox(win, {
      type: 'info', title: T.appName, message: T.updateTitle(info.version),
      detail: T.updateDetail(info.current, info.version, notes ? String(notes).slice(0, 1500) : ''),
      buttons: [T.updateNow, T.later, T.skip], defaultId: 0, cancelId: 1, noLink: true
    });
    return r.response;
  }
  async function tell(win, type, message, detail, buttons) {
    if (autoAnswer()) { log.info('dialog answered by LAWHA_TEST_AUTOCONFIRM', message); return 0; }
    const T = strings.pick(host.lang());
    const list = buttons || [T.ok];
    const r = await hidden.messageBox(win, { type, title: T.appName, message, detail, buttons: list, defaultId: 0, cancelId: list.length - 1, noLink: true });
    return r.response;
  }

  async function install(info, T, win) {
    const portable = process.env.PORTABLE_EXECUTABLE_FILE;
    if (!portable || !fs.existsSync(portable)) {
      log.info('not running as the portable exe: opening the release page');
      const go = await tell(win, 'info', T.devUpdate, T.devUpdateDetail, [T.openPage, T.later]);
      const page = C.externalUrl(info.release && info.release.html_url) || C.RELEASES_URL;
      if (go === 0) hidden.openExternal(page);
      return { status: 'release-page', version: info.version };
    }
    const dir = path.dirname(portable);
    const inPlace = writableDir(dir);
    const dest = inPlace ? portable + '.new' : path.join(app.getPath('downloads'), info.manifest.exe);
    const part = dest + '.part';
    const size = Number(info.manifest.size);
    if (freeBytes(path.dirname(dest)) < size + 50 * 1024 * 1024) {
      log.error('update not downloaded: not enough free space in', path.dirname(dest));
      await tell(win, 'error', T.downloadFailed, T.noSpaceDetail);
      return { status: 'no-space', version: info.version };
    }
    removeQuietly(part);
    let result;
    try {
      host.toast(T.downloading(0), 0);
      result = await download(info.exeAsset.browser_download_url, part, size, (f) => {
        hidden.setProgressBar(win, f);
        host.toast(T.downloading(Math.round(f * 100)), f);
      });
    } catch (err) {
      removeQuietly(part);
      hidden.setProgressBar(win, -1);
      host.toast(null);
      log.error('download failed', err);
      await tell(win, 'error', T.downloadFailed, T.downloadFailedDetail);
      return { status: 'download-failed', version: info.version, error: String(err && err.message) };
    }
    host.toast(T.verifying, 1);
    hidden.setProgressBar(win, -1);
    if (result.size !== size || result.sha256.toLowerCase() !== String(info.manifest.sha256).toLowerCase()) {
      removeQuietly(part);
      host.toast(null);
      log.error('update refused: checksum mismatch', { expected: info.manifest.sha256, got: result.sha256, size: result.size });
      await tell(win, 'error', T.hashBad, T.hashBadDetail);
      return { status: 'refused', reason: 'sha256', version: info.version };
    }
    removeQuietly(dest);
    fs.renameSync(part, dest);
    log.info('update verified', { version: info.version, dest, sha256: result.sha256 });
    if (!inPlace) {
      host.toast(null);
      const r = await tell(win, 'info', T.savedToDownloads, T.savedToDownloadsDetail(dest), [T.showFile, T.ok]);
      if (r === 0) hidden.showItemInFolder(dest);
      return { status: 'saved', file: dest, version: info.version };
    }
    host.toast(T.restarting, 1);
    const workDir = path.join(app.getPath('userData'), 'updater');
    const health = Number(C.testEnv('LAWHA_TEST_HEALTH_SECONDS')) || 90;
    try { swap.expect(workDir, info.version, info.current); } catch (err) { log.warn('expect.json', err); }
    const started = await swap.start({
      target: portable, newFile: dest, waitPids: [process.pid, process.ppid], workDir, logFile: log.path(),
      version: info.version, healthSeconds: health
    });
    if (!started) {
      removeQuietly(dest);
      host.toast(null);
      await tell(win, 'error', T.downloadFailed, T.swapFailedDetail);
      return { status: 'swap-failed', version: info.version };
    }
    // Save what the page still holds, then quit; the helper waits for this process to exit.
    setImmediate(async () => {
      try { await host.beforeQuit(); } catch (err) { log.warn('flush before update', err); }
      app.quit();
    });
    return { status: 'installing', version: info.version, file: dest };
  }

  // manual: started by the user (menu, About, lawhaHost.checkForUpdates): reports "up to date" / "failed" and ignores a
  // skipped version. fromPage: asked by the page, which shows those two outcomes itself (src/ui/brand.js), so no
  // native dialog for them.
  async function run(manual, fromPage) {
    const win = host.window();
    const T = strings.pick(host.lang());
    const say = manual && !fromPage;
    if (host.mode() !== 'online') {
      if (say) await tell(win, 'info', T.offlineNoUpdates, T.offlineNoUpdatesDetail);
      return { status: 'offline' };
    }
    let info;
    try { info = await lookup(); } catch (err) {
      log.warn('update check failed', err);
      if (err && err.code === 'manifest') {
        if (say || !manual) host.toast({ texts: strings.both('updateUnverified') }, null, 20000);
      } else if (say) await tell(win, 'warning', T.updateFailed, T.updateFailedDetail);
      return { status: 'error', error: String(err && err.message) };
    }
    log.info('update check', { current: info.current, latest: info.version, status: info.status });
    if (info.status !== 'newer') {
      if (say) await tell(win, 'info', T.upToDate, T.upToDateDetail(info.current));
      return { status: 'current', version: info.current, latest: info.version };
    }
    if (!manual && settings.get('skipVersion') === info.version) return { status: 'skipped', version: info.version };
    const choice = await ask(T, info, win);
    if (choice === 2) { settings.set({ skipVersion: info.version }); return { status: 'skipped', version: info.version }; }
    if (choice !== 0) return { status: 'later', version: info.version };
    return install(info, T, win);
  }

  // The page's view of a result: status uses the words src/ui/brand.js knows ('latest' | 'error'; anything else was
  // already shown in a native dialog), detail keeps the updater's own outcome.
  function forPage(r) {
    const detail = r && r.status;
    const status = detail === 'current' ? 'latest' : detail;
    return { ...r, status, detail };
  }

  return {
    // -> Promise<{ status, version?, ... }>; never rejects.
    check(manual, opts) {
      const fromPage = !!(opts && opts.fromPage);
      if (!busy) {
        busy = run(!!manual, fromPage).catch((err) => { log.error('updater', err); return { status: 'error', error: String(err && err.message) }; })
          .finally(() => { busy = null; });
      }
      return fromPage ? busy.then(forPage) : busy;
    }
  };
}

module.exports = { createUpdater, newer, parseVersion, allowedDownload, manifestProblem, readCapped };
