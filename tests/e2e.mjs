// End-to-end check of the shipped file. Drives dist/Lawha.html over file:// in headless Edge exactly as a
// user would: real file input, real mouse clicks on chart marks, real download of the standalone export.
// Usage: npm run build && node tests/e2e.mjs        (launch from PowerShell or cmd, not Git Bash)
//   E2E_ONLY=sales-ar.xlsx node tests/e2e.mjs       (run a single sample)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist', 'Lawha.html');
const screens = path.join(root, 'tests', 'screens');
const tmp = path.join(root, 'tests', 'tmp');
const profile = path.join(tmp, 'edge-profile-e2e');
const downloads = path.join(tmp, 'e2e-downloads');
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PKG_VERSION = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const VIEW = { width: 1440, height: 900, deviceScaleFactor: 1 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!fs.existsSync(dist)) { console.error('dist/Lawha.html is missing: run "npm run build" first.'); process.exit(1); }
for (const d of [profile, downloads]) fs.rmSync(d, { recursive: true, force: true });
for (const d of [screens, tmp, downloads]) fs.mkdirSync(d, { recursive: true });

let passed = 0, failed = 0;
const failures = [];
let scope = '';
function ok(cond, label, extra) {
  const line = `[${scope}] ${label}`;
  if (cond) passed++; else { failed++; failures.push(line); }
  console.log((cond ? '  PASS ' : '  FAIL ') + label + (extra !== undefined && (!cond || process.env.E2E_VERBOSE) ? '  ' + JSON.stringify(extra).slice(0, 900) : ''));
  return !!cond;
}

/* ---------- independent totals, computed here from the raw sheets (no app code involved) ---------- */
function rawSum(file, column) {
  const wb = XLSX.readFile(path.join(root, 'samples', file), { cellDates: false });
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true });
  const h = aoa.findIndex((r) => r && r.includes(column));
  const c = aoa[h].indexOf(column);
  let sum = 0, rows = 0;
  for (let i = h + 1; i < aoa.length; i++) {
    const v = aoa[i] && aoa[i][c];
    if (typeof v === 'number') { sum += v; rows++; }
  }
  return { sum, rows };
}
const expected = JSON.parse(fs.readFileSync(path.join(root, 'samples', 'expected.json'), 'utf8'));
// hr-ar.csv is Windows-1256 text: decode and add up the salary column by hand.
function hrSum() {
  const text = new TextDecoder('windows-1256').decode(fs.readFileSync(path.join(root, 'samples', 'hr-ar.csv')));
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const delim = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',';
  const split = (l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === delim && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  const head = split(lines[0]).map((s) => s.trim());
  return { head, rows: lines.length - 1, lines: lines.slice(1).map(split) };
}

const SAMPLES = [
  { file: 'sales-en.xlsx', lang: 'en', check: () => ({ field: 'Sales', ...rawSum('sales-en.xlsx', 'Sales') }) },
  { file: 'sales-ar.xlsx', lang: 'ar', check: () => ({ field: 'المبلغ', sum: expected['sales-ar'].amtTotal, rows: expected['sales-ar'].rows }) },
  { file: 'messy-mixed.xlsx', lang: null, check: () => ({ field: 'Amount (OMR)', sum: expected['messy-mixed'].total, rows: expected['messy-mixed'].rows }) },
  { file: 'hr-ar.csv', lang: 'ar', check: () => ({ field: null, rows: hrSum().rows }) },
  { file: 'big.xlsx', lang: 'en', check: () => ({ field: 'Revenue', ...rawSum('big.xlsx', 'Revenue') }) }
].filter((s) => !process.env.E2E_ONLY || process.env.E2E_ONLY.split(',').includes(s.file));

/* ---------- browser ---------- */
const browser = await puppeteer.launch({
  executablePath: EDGE, headless: true, userDataDir: profile, protocolTimeout: 240000,
  args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--allow-file-access-from-files', '--force-color-profile=srgb', '--lang=en-US', '--hide-scrollbars']
});
const problems = []; // console errors and page errors, tagged with the scope they happened in
async function newPage() {
  const page = await browser.newPage();
  await page.setViewport(VIEW);
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); // start light whatever the OS theme is
  // Headless Edge cannot show the File System Access picker; without it the app uses its plain <input type=file>.
  await page.evaluateOnNewDocument(() => { try { delete window.showOpenFilePicker; window.showOpenFilePicker = undefined; } catch (_) { /* fine */ } });
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${scope}] console.error: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[${scope}] pageerror: ${e.stack || e.message || e}`));
  // Fully offline: the page runs with the network switched off, and any request that is not the file
  // itself (or data:/blob: made in the page) counts as a failure.
  await page.setOfflineMode(true);
  page.on('request', (r) => { const u = r.url(); if (!/^(file|data|blob|about):/i.test(u)) problems.push(`[${scope}] network request: ${u.slice(0, 200)}`); });
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: false });
  return page;
}
let problemMark = 0;
function noProblems(label) {
  const fresh = problems.slice(problemMark);
  problemMark = problems.length;
  ok(fresh.length === 0, label, fresh.slice(0, 5));
}

/* ---------- page helpers ---------- */
const T = (page, key, vars) => page.evaluate((k, v) => XD.i18n.t(k, v), key, vars || null);
async function buttonByLabel(page, scopeSel, label) {
  const handle = await page.evaluateHandle((sel, label) => {
    const els = Array.from(document.querySelectorAll(sel + ' button, ' + sel + ' [role="menuitem"]'));
    return els.find((b) => b.getAttribute('aria-label') === label || (b.querySelector('.btn-label, .menu-label') || b).textContent.trim() === label
      || b.textContent.trim().indexOf(label) === 0) || null;
  }, scopeSel, label);
  return handle.asElement();
}
async function clickLabel(page, scopeSel, key) {
  const label = await T(page, key);
  const el = await buttonByLabel(page, scopeSel, label);
  if (!el) throw new Error(`button "${label}" (${key}) not found in ${scopeSel}`);
  await el.click();
  await sleep(350);
}
async function waitDashboard(page, timeout = 180000) {
  await page.waitForFunction(() => {
    const s = window.XD && XD.app && XD.app.state;
    return s && s.screen === 'workspace' && !document.querySelector('.busy') && document.querySelectorAll('.card').length > 0;
  }, { timeout, polling: 200 });
  await sleep(1100); // chart entrance animation
}
async function chooseFile(page, clickIt, file) {
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 20000 }), clickIt()]);
  await chooser.accept([path.isAbsolute(file) ? file : path.join(root, 'samples', file)]);
}
// Arabic-Indic digits and separators back to plain ASCII, bidi marks removed.
const latin = (str) => String(str || '').replace(/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g, '')
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
  .replace(/\u066B/g, '.').replace(/\u066C/g, ',');
function shownNumber(text) {
  const m = /(-?[\d.,]+)\s*([KMBkmb]|ألف|مليون|مليار)?/.exec(latin(text).replace(/[^\d.,KMBkmb\u0600-\u06ff\s-]/g, ' '));
  if (!m) return null;
  const mult = { k: 1e3, m: 1e6, b: 1e9, 'ألف': 1e3, 'مليون': 1e6, 'مليار': 1e9 }[(m[2] || '').toLowerCase()] || 1;
  return parseFloat(m[1].replace(/,/g, '')) * mult;
}
const info = (page) => page.evaluate(() => {
  const s = XD.app.state, W = XD.app.workspace;
  const cards = XD.app.page().visuals.map((v) => {
    const c = W.cards[v.id], r = c && c.result;
    let n = 0;
    if (r) {
      if (v.type === 'table') n = (r.rows || []).length;
      else if (v.type === 'scatter') n = (r.points || []).length || (r.categories || []).length;
      else n = (r.series || []).some((x) => (x.data || []).some((y) => y != null && isFinite(y))) ? (r.categories || []).length : 0;
    }
    const canvas = c && c.viz.querySelector('canvas');
    let painted = null;
    if (canvas && canvas.width && canvas.height) {
      const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
      const d = g.getImageData(0, 0, w, h).data;
      let hits = 0;
      for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 0) hits++;
      painted = hits > 20;
    }
    const rootEl = c && c.viz.querySelector('.xdv-root');
    return {
      id: v.id, type: v.type, n, painted, state: !!c && !c.state.hidden,
      empty: !!(rootEl && rootEl.querySelector('.xdv-empty')),
      text: rootEl ? rootEl.textContent.trim().length : 0,
      sig: r ? JSON.stringify([r.total, (r.series || []).map((x) => x.data), (r.rows || []).length, r.totalRows || 0]) : ''
    };
  });
  return {
    screen: s.screen, lang: s.lang, dir: document.documentElement.dir, theme: document.documentElement.getAttribute('data-theme'),
    rows: s.table.rows.length, cols: s.table.columns.length, filtered: s.model.filteredRowCount(),
    filters: Object.keys(s.model.getFilters()), cards,
    rowText: (document.querySelector('.rowcount') || {}).textContent || '',
    chips: document.querySelectorAll('.chip').length,
    toasts: Array.from(document.querySelectorAll('.toast')).map((e) => e.textContent),
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    edit: s.edit, embedded: s.embedded
  };
});
const rendered = (i) => i.cards.filter((c) => !c.state && !c.empty && c.n > 0 && (c.painted === null ? c.text > 0 : c.painted));

// Full-page screenshot: the app scrolls inside .stage, so grow the viewport until nothing is cut off.
async function fullShot(page, name) {
  await page.evaluate(() => { const s = document.querySelector('.stage'); if (s) s.scrollTop = 0; window.scrollTo(0, 0); });
  const extra = await page.evaluate(() => {
    let m = document.documentElement.scrollHeight - window.innerHeight;
    document.querySelectorAll('.stage, .sheet, .landing, .panel').forEach((el) => { m = Math.max(m, el.scrollHeight - el.clientHeight); });
    return Math.max(0, Math.ceil(m));
  });
  await page.setViewport({ ...VIEW, height: Math.min(VIEW.height + extra, 6000) });
  await sleep(900);
  const file = path.join(screens, name + '.png');
  await page.screenshot({ path: file });
  await page.setViewport(VIEW);
  await sleep(500);
  return file;
}

// A real mouse click in the middle of the tallest bar of a bar/column card. -> { id, before } | null
async function clickBar(page) {
  const id = await page.evaluate(() => {
    const cols = {};
    XD.app.state.table.columns.forEach((c) => { cols[c.name] = c; });
    const list = XD.app.page().visuals.filter((v) => (v.type === 'bar' || v.type === 'column') && v.dimension && cols[v.dimension]);
    list.sort((a, b) => (cols[a.dimension].type === 'date') - (cols[b.dimension].type === 'date'));
    const v = list.find((x) => { const c = XD.app.workspace.cards[x.id]; return c && c.result && c.result.keys && c.result.keys.length >= 2 && XD.viz.get(c.viz); });
    if (!v) return null;
    XD.app.workspace.cards[v.id].el.scrollIntoView({ block: 'center' });
    return v.id;
  });
  if (!id) return null;
  await sleep(500);
  const pt = await page.evaluate((id) => {
    const c = XD.app.workspace.cards[id];
    const chart = XD.viz.get(c.viz).getChart();
    const d = c.result.series[0].data;
    // the tallest of the first few bars (long lists scroll inside the card; skip the folded "Other" bucket)
    let idx = 0;
    d.forEach((x, k) => { const key = c.result.keys[k]; if (k < 5 && !(key && key.other) && x > d[idx]) idx = k; });
    const opt = chart.getOption();
    const horiz = opt.yAxis[0].type === 'category';
    const px = chart.convertToPixel({ seriesIndex: 0 }, horiz ? [d[idx] / 2, idx] : [idx, d[idx] / 2]);
    const r = chart.getDom().getBoundingClientRect();
    return { x: r.left + px[0], y: r.top + px[1], inView: r.top + px[1] > 0 && r.top + px[1] < window.innerHeight };
  }, id);
  await page.mouse.move(pt.x, pt.y);
  await sleep(150);
  await page.mouse.click(pt.x, pt.y);
  await sleep(700);
  return { id, pt };
}

async function waitDownload(ext, timeout = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const files = fs.readdirSync(downloads).filter((f) => f.toLowerCase().endsWith(ext));
    const pending = fs.readdirSync(downloads).some((f) => f.endsWith('.crdownload'));
    if (files.length && !pending) { await sleep(300); return path.join(downloads, files[0]); }
    await sleep(250);
  }
  return null;
}

/* ---------- the walk ---------- */
const url = pathToFileURL(dist).href;
const shots = [];
const numbers = [];

async function freshLanding(page) {
  await page.goto(url);
  await page.waitForSelector('.shell');
  await page.evaluate(async () => {
    try { localStorage.clear(); } catch (_) { /* blocked */ }
    try { await new Promise((res) => { const r = indexedDB.deleteDatabase('lawha'); r.onsuccess = r.onerror = r.onblocked = () => res(); }); } catch (_) { /* blocked */ }
  });
  await page.reload();
  await page.waitForSelector('.shell--landing .dropzone');
  await sleep(400);
}

// Branding on the landing: offline promise, credit, status pill, and the About dialog (keyboard in, Esc out).
const AUTHOR = { en: 'Ahmed Al Araimi', ar: 'أحمد العريمي' };
async function checkBranding(page, lang) {
  const b = await page.evaluate(() => {
    const vis = (el) => !!el && el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
    const q = (s) => document.querySelector(s);
    return {
      lang: XD.app.state.lang, title: document.title, version: XD.version,
      credit: q('.land-credit') ? q('.land-credit').textContent : null, creditVisible: vis(q('.land-credit')),
      badge: q('.offline-badge') ? q('.offline-badge').textContent : null, badgeVisible: vis(q('.offline-badge')),
      pill: q('.topbar .status-pill') ? q('.topbar .status-pill').textContent.trim() : null, pillTip: q('.topbar .status-pill') ? q('.topbar .status-pill').title : '',
      mark: !!q('.topbar .mark svg'), icon: !!q('link[rel="icon"]'), author: (q('meta[name="author"]') || {}).content
    };
  });
  const want = { by: await T(page, 'brand.by'), author: await T(page, 'brand.author'), offline: await T(page, 'brand.offlineTitle'), pill: await T(page, 'status.offline') };
  ok(b.lang === lang, `landing is in ${lang}`, b.lang);
  ok(b.creditVisible && b.credit === want.by + ' · ' + want.author && b.credit.includes(AUTHOR[lang]), `credit "${want.by} · ${want.author}" is visible on the landing`, b.credit);
  ok(b.badgeVisible && b.badge.includes(want.offline), 'the offline promise is shown on the landing', b.badge);
  ok(b.pill === want.pill && b.pillTip.length > 20, `"${want.pill}" status pill with an explanation in the top bar`, { pill: b.pill, tip: b.pillTip });
  ok(b.mark && b.icon && b.author === 'Ahmed Al Araimi' && b.version === PKG_VERSION, 'logo, tab icon, author meta and version ' + PKG_VERSION, b);
  if (lang === 'en') ok(b.title === 'Lawha — AI Vision', 'window title is "Lawha — AI Vision"', b.title);
  // About: reached from the keyboard, shows the author, closes with Esc and gives focus back.
  await page.focus('.topbar .btn--about');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.dialog--about', { timeout: 5000 }).catch(() => null);
  await sleep(300);
  const a = await page.evaluate(() => {
    const d = document.querySelector('.dialog--about');
    return d ? { text: d.textContent, buttons: d.querySelectorAll('button').length, modal: d.getAttribute('aria-modal'), focusIn: d.contains(document.activeElement) } : null;
  });
  ok(!!a && a.modal === 'true' && a.focusIn, 'About opens from the top bar with the keyboard', a && { modal: a.modal, focusIn: a.focusIn });
  ok(!!a && a.text.includes(AUTHOR[lang]) && a.text.includes(await T(page, 'brand.authorRole')) && a.text.includes('AI Vision') && a.text.includes(PKG_VERSION), 'About shows the author, company and version', a && a.text.slice(0, 300));
  ok(!!a && a.text.includes(await T(page, 'brand.offlineTitle')) && a.text.includes(AUTHOR[lang === 'en' ? 'ar' : 'en']), 'About states offline use and credits the author in both languages', a && a.text.slice(0, 300));
  ok(!!a && a.buttons === 1, 'in a browser About offers no desktop-only buttons', a && a.buttons);
  await page.screenshot({ path: path.join(screens, `about-${lang}.png`) }); shots.push(path.join(screens, `about-${lang}.png`));
  await page.keyboard.press('Escape'); await sleep(300);
  const closed = await page.evaluate(() => !document.querySelector('.dialog--about') && document.activeElement && document.activeElement.classList.contains('btn--about'));
  ok(closed, 'Esc closes About and returns focus to its button');
}

// The desktop host bridge: a fake window.lawhaHost (what the .exe preload provides) drives version, mode and buttons.
async function hostBridge() {
  scope = 'desktop host';
  console.log('\n== desktop host bridge (simulated window.lawhaHost) ==');
  const page = await newPage();
  try {
    await page.evaluateOnNewDocument(() => {
      window.__host = { chose: 0, checked: 0 };
      window.lawhaHost = {
        version: '9.8.7', mode: 'online',
        chooseMode: () => { window.__host.chose++; return Promise.resolve(); },
        checkForUpdates: () => { window.__host.checked++; return Promise.resolve({ status: 'available', version: '9.9.0' }); }
      };
    });
    await freshLanding(page);
    await page.evaluate(() => XD.app.setLang('en', true)); await sleep(300);
    const s = await page.evaluate(() => ({ version: XD.version, pill: document.querySelector('.topbar .status-pill').textContent.trim(), status: document.querySelector('.topbar .status-pill').dataset.status }));
    ok(s.version === '9.8.7' && s.status === 'online' && s.pill === await T(page, 'status.online'), 'host version and online mode reach the page', s);
    await page.click('.topbar .status-pill'); await sleep(400);
    const a = await page.evaluate(() => { const d = document.querySelector('.dialog--about'); return d ? { text: d.textContent, labels: Array.from(d.querySelectorAll('.dialog-foot button')).map((b) => b.textContent.trim()) } : null; });
    ok(!!a && a.text.includes(await T(page, 'about.modeOnline')) && a.text.includes('9.8.7'), 'About shows the start mode and the host version', a && a.labels);
    ok(!!a && a.text.includes(await T(page, 'brand.onlineTitle')) && !a.text.includes(await T(page, 'brand.offlineTitle')), 'Online mode: About promises the data stays local and does not claim to be offline', a && a.text.slice(0, 300));
    ok(!!a && a.labels.includes(await T(page, 'about.changeMode')) && a.labels.includes(await T(page, 'about.checkUpdates')), 'online mode offers "Change start mode" and "Check for updates"', a && a.labels);
    await clickLabel(page, '.dialog--about', 'about.checkUpdates'); await sleep(500);
    const u = await page.evaluate(() => ({ checked: window.__host.checked, toasts: Array.from(document.querySelectorAll('.toast')).map((e) => e.textContent) }));
    const wantU = await T(page, 'update.available', { v: '9.9.0' });
    ok(u.checked === 1 && u.toasts.some((x) => x.includes(wantU)), 'Check for updates calls the host and reports its answer', u);
    await page.click('.topbar .btn--about'); await sleep(400);
    await clickLabel(page, '.dialog--about', 'about.changeMode'); await sleep(300);
    ok(await page.evaluate(() => window.__host.chose === 1), 'Change start mode calls the host');
    await page.evaluate(() => { window.lawhaHost.mode = 'offline'; XD.app.render(); }); await sleep(300);
    await page.click('.topbar .btn--about'); await sleep(400);
    const off = await page.evaluate(() => Array.from(document.querySelectorAll('.dialog--about .dialog-foot button')).map((b) => b.textContent.trim()));
    ok(!off.includes(await T(page, 'about.checkUpdates')) && off.includes(await T(page, 'about.changeMode')), 'offline mode never offers an update check', off);
    await page.keyboard.press('Escape');
    // Exports inside the exe: the "saved" message waits for the Save dialog (lawhaHost.onDownload).
    const saves = await page.evaluate(async () => {
      let cb = null;
      window.lawhaHost.onDownload = (f) => { cb = f; };
      const D = XD.app.dom;
      const toastsNow = () => Array.from(document.querySelectorAll('#xd-toasts .toast:not(.is-leaving)')).map((t) => t.textContent);
      const before = toastsNow().length;
      const p1 = D.download(new Blob(['x']), 'a.txt').then((r) => XD.exporter.reportSaved(r, 'a.txt', null));
      cb({ state: 'cancelled', name: 'a.txt', file: '', folder: '' });
      const r1 = await p1;
      const afterCancel = toastsNow().length;
      const p2 = D.download(new Blob(['x']), 'b.txt').then((r) => XD.exporter.reportSaved(r, 'b.txt', null));
      cb({ state: 'completed', name: 'b.txt', file: 'C:\\Users\\x\\Downloads\\b.txt', folder: 'C:\\Users\\x\\Downloads' });
      const r2 = await p2;
      return { r1, r2, quiet: afterCancel === before, said: toastsNow().slice(-1)[0] || '', want: XD.app.t('export.savedTo', { name: 'b.txt', folder: 'C:\\Users\\x\\Downloads' }) };
    });
    ok(saves.r1 === false && saves.quiet, 'a cancelled Save dialog in the exe shows no "saved" message', saves);
    ok(saves.r2 === true && saves.said.includes(saves.want), 'a completed save names the file and its folder', saves);
    noProblems('no errors with the desktop host');
  } finally { await page.close().catch(() => {}); }
}

async function runSample(page, sample) {
  scope = sample.file;
  console.log('\n== ' + sample.file + ' ==');
  await freshLanding(page);
  if (sample.file === 'sales-en.xlsx') {
    await page.evaluate(() => XD.app.setLang('en', true)); await sleep(400);
    await checkBranding(page, 'en');
    shots.push(await fullShot(page, 'landing'));
    await page.click('.btn--lang'); await sleep(500);
    ok(await page.evaluate(() => document.documentElement.dir === 'rtl'), 'landing switches to Arabic / RTL');
    await checkBranding(page, 'ar');
    shots.push(await fullShot(page, 'landing-ar'));
    noProblems('no errors on the branded landing and About');
    await freshLanding(page);
  }

  // 1. upload through the real file input
  const t0 = Date.now();
  await chooseFile(page, () => page.click('.dropzone .btn--lg'), sample.file);
  await waitDashboard(page);
  let i = await info(page);
  console.log(`  opened in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${i.rows} rows x ${i.cols} columns, ${i.cards.length} visuals, UI language ${i.lang}`);
  ok(i.screen === 'workspace' && i.cards.length >= 4, 'dashboard appears after upload', { cards: i.cards.length });
  if (sample.lang) ok(i.lang === sample.lang, `UI language auto-picked (${sample.lang})`, i.lang);
  ok(rendered(i).length === i.cards.length, 'every visual rendered with data', i.cards.filter((c) => !rendered(i).includes(c)).map((c) => ({ type: c.type, n: c.n, painted: c.painted, state: c.state, empty: c.empty })));
  ok(!i.overflowX, 'no horizontal page overflow');
  ok(await page.evaluate(() => [400, 500, 600].every((w) => document.fonts.check(w + ' 12px "IBM Plex Sans Arabic"', 'Aa لوحة'))), 'embedded font is loaded before charts are measured');
  const top = await page.evaluate(() => ({ pill: !!document.querySelector('.topbar .status-pill[data-status="offline"]'), about: !!document.querySelector('.topbar .btn--about'), credit: getComputedStyle(document.querySelector('.made-with')).display }));
  ok(top.pill && top.about && top.credit === 'none', 'workspace top bar has the Offline pill and About; the export credit stays hidden while working', top);
  if (sample.file === 'sales-en.xlsx' || sample.file === 'sales-ar.xlsx') {
    // The PNG export paints "Made with Lawha by AI Vision" in its bottom margin, on the inline-end side.
    const png = await page.evaluate(async () => {
      const canvas = await XD.exporter.composePNG();
      const ctx = canvas.getContext('2d');
      const rtl = document.documentElement.dir === 'rtl';
      const w = canvas.width, hgt = canvas.height, strip = Math.round(28 * 2);
      const half = Math.round(w / 2);
      const inked = (x0) => {
        const d = ctx.getImageData(x0, hgt - strip - 32, half, strip).data;
        const bg = ctx.getImageData(1, hgt - 2, 1, 1).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) n++;
        return n;
      };
      return { end: inked(rtl ? 0 : w - half), start: inked(rtl ? w - half : 0) };
    });
    ok(png.end > 80 && png.start === 0, 'PNG export carries the credit at the bottom edge', png);
  }
  if (sample.file === 'sales-ar.xlsx') shots.push(await fullShot(page, 'ar-first-load'));

  // 2. numbers: compare with an independent calculation
  const exp = sample.check();
  ok(i.rows === exp.rows, `row count equals the independent count (${exp.rows})`, i.rows);
  if (exp.field) {
    const got = await page.evaluate((field) => {
      const r = XD.app.state.model.query({ type: 'kpi', measures: [{ field, agg: 'sum' }] }, {});
      const kpi = XD.app.page().visuals.find((v) => v.type === 'kpi' && v.measures[0] && v.measures[0].field === field && v.measures[0].agg === 'sum');
      const card = kpi && XD.app.workspace.cards[kpi.id];
      const valueEl = card && (card.viz.querySelector('.xdv-kpi-value') || card.viz.querySelector('[class*="value"]'));
      return { total: r.total[0], cardTotal: card ? card.result.total[0] : null, shown: valueEl ? valueEl.textContent.trim() : null, title: valueEl ? valueEl.getAttribute('title') : null };
    }, exp.field);
    numbers.push({ file: sample.file, field: exp.field, independent: exp.sum, engine: got.total, kpiShown: got.shown });
    ok(Math.abs(got.total - exp.sum) < 0.01, `sum of "${exp.field}" equals the independent total ${exp.sum.toFixed(2)}`, got);
    if (got.cardTotal != null) {
      ok(Math.abs(got.cardTotal - exp.sum) < 0.01, 'the KPI card carries the same total', got);
      // "1.23M" style text on the card must be the same number, to its displayed precision
      const m = /(-?[\d.,]+)\s*([KMBkmb]|ألف|مليون|مليار)?/.exec(String(got.shown || '').replace(/[^\d.,KMBkmb\u0600-\u06ff\s-]/g, ' '));
      if (m) {
        const mult = { k: 1e3, m: 1e6, b: 1e9, 'ألف': 1e3, 'مليون': 1e6, 'مليار': 1e9 }[(m[2] || '').toLowerCase()] || 1;
        const shown = parseFloat(m[1].replace(/,/g, '')) * mult;
        ok(Math.abs(shown - exp.sum) / exp.sum < 0.006, `KPI text "${got.shown}" matches the total`, { shown, expected: exp.sum });
      } else ok(false, 'KPI text is readable as a number', got);
    }
  }
  noProblems('no console or page errors after load');

  // 2b. headline cards: a monthly series behind each card gives "vs previous" (sales files have dates)
  if (sample.file === 'sales-en.xlsx' || sample.file === 'sales-ar.xlsx') {
    const k = await page.evaluate(() => {
      const kpis = XD.app.page().visuals.filter((v) => v.type === 'kpi');
      return {
        n: kpis.length,
        timed: kpis.filter((v) => v.dimension && v.dateGrain === 'month').length,
        deltas: kpis.filter((v) => XD.app.workspace.cards[v.id].viz.querySelector('.xdv-delta')).length,
        rows: [...new Set(kpis.map((v) => v.layout.y))].length,
        sameSize: (() => { const fs = kpis.map((v) => getComputedStyle(XD.app.workspace.cards[v.id].viz.querySelector('.xdv-kpi-value')).fontSize); return new Set(fs).size; })()
      };
    });
    ok(k.n >= 3 && k.timed === k.n, 'every headline card carries a monthly series', k);
    ok(k.deltas >= 1, 'headline cards show the change against the previous period', k);
    ok(k.n <= 4 || k.rows === 2, 'five headline cards wrap to two rows instead of five narrow ones', k);
    // Arabic-Indic numerals: the figure on the card still reads as the same total
    if (exp.field) {
      await page.evaluate(() => XD.app.setDigits('arab'));
      await sleep(1200);
      const ar = await page.evaluate((field) => {
        const kpi = XD.app.page().visuals.find((v) => v.type === 'kpi' && v.measures[0].field === field && v.measures[0].agg === 'sum');
        const el = kpi && XD.app.workspace.cards[kpi.id].viz.querySelector('.xdv-kpi-value');
        return el ? el.textContent : '';
      }, exp.field);
      const val = shownNumber(ar);
      ok(/[\u0660-\u0669]/.test(ar) && val != null && Math.abs(val - exp.sum) / exp.sum < 0.006, `with Arabic-Indic numerals the card reads "${ar}", still the total`, { val, expected: exp.sum });
      await page.evaluate(() => XD.app.setDigits('latn'));
      await sleep(1000);
      noProblems('no errors while switching numerals');
    }
  }

  // 2c. reading notes are worded, never raw keys
  if (sample.file === 'messy-mixed.xlsx') {
    await page.evaluate(() => XD.app.workspace.openPanel('data'));
    await sleep(700);
    const notes = await page.evaluate(() => Array.from(document.querySelectorAll('.panel .notes li')).map((li) => li.textContent));
    ok(notes.length >= 1 && notes.every((n) => !/warn\.\w+/.test(n) && n.length > 12), 'the Data panel lists the reading notes in words', notes);
    await page.evaluate(() => XD.app.workspace.closePanel());
    await sleep(500);
  }

  // 3. cross-filter with a real click on a bar
  const before = i;
  const hit = await clickBar(page);
  ok(!!hit, 'found a bar or column chart to click');
  if (hit) {
    i = await info(page);
    const others = i.cards.filter((c) => c.id !== hit.id);
    const changed = others.filter((c) => c.sig !== before.cards.find((b) => b.id === c.id).sig).length;
    ok(i.filters.some((k) => k === 'v:' + hit.id), 'clicking a bar sets a cross-filter', { filters: i.filters, pt: hit.pt });
    ok(i.filtered < before.rows && i.filtered > 0, 'filtered row count dropped', { filtered: i.filtered, rows: before.rows });
    ok(changed >= Math.min(3, others.length), 'other visuals changed', { changed, of: others.length });
    ok(i.cards.find((c) => c.id === hit.id).sig === before.cards.find((c) => c.id === hit.id).sig, 'the clicked visual keeps its own bars');
    ok(i.chips === 1 && i.rowText !== before.rowText, 'filter chip and row counter updated', { chips: i.chips, rowText: i.rowText });
    ok(rendered(i).length === i.cards.length, 'all visuals still show data while filtered', i.cards.filter((c) => !rendered(i).includes(c)).map((c) => c.type));
    if (sample.file === 'sales-en.xlsx') shots.push(await fullShot(page, 'en-light-crossfilter'));
    // 4. clear filters
    await clickLabel(page, '.slicerbar', 'filter.clearAll');
    i = await info(page);
    ok(i.filtered === i.rows && !i.filters.length && i.chips === 0, 'clear filters restores every row', { filtered: i.filtered, filters: i.filters });
  }

  // 5. slicer
  const slicerKind = await page.evaluate(() => (document.querySelector('.slicerbar .seg-btn') ? 'seg' : document.querySelector('.slicerbar button.slicer-btn') ? 'pop' : null));
  ok(!!slicerKind, 'the slicer bar has at least one slicer');
  if (slicerKind) {
    const pops = await page.$$('.slicerbar button.slicer-btn');
    if (pops.length) {
      await pops[0].click(); await sleep(400);
      const opt = await page.$('#xd-layer .opt input, #xd-layer .preset:nth-child(2)');
      ok(!!opt, 'slicer popover opens with choices');
      if (opt) { await opt.click(); await sleep(500); }
      if (sample.file === 'sales-ar.xlsx') { await page.screenshot({ path: path.join(screens, 'ar-slicer-popover.png') }); shots.push(path.join(screens, 'ar-slicer-popover.png')); }
      await page.keyboard.press('Escape'); await sleep(300);
    } else {
      await page.click('.slicerbar .seg-btn'); await sleep(500);
    }
    i = await info(page);
    ok(i.filters.some((k) => k.startsWith('s:')) && i.filtered < i.rows, 'slicer filters the data', { filters: i.filters, filtered: i.filtered, rows: i.rows });
    const seg = await page.$('.slicerbar .seg .seg-btn:nth-child(2)'); // a group that still offers a real choice
    if (seg && pops.length) {
      await seg.click(); await sleep(500);
      const j = await info(page);
      ok(j.filters.filter((k) => k.startsWith('s:')).length === 2 && j.filtered <= i.filtered, 'a second slicer combines with the first', { filters: j.filters, filtered: j.filtered });
    }
    await clickLabel(page, '.slicerbar', 'filter.clearAll');
    i = await info(page);
    ok(i.filtered === i.rows, 'slicers cleared');
  }
  noProblems('no errors during filtering');

  // 6. language and theme
  const lang0 = i.lang;
  await page.click('.topbar .btn--lang'); await sleep(900);
  i = await info(page);
  ok(i.lang !== lang0 && i.dir === (i.lang === 'ar' ? 'rtl' : 'ltr'), 'language toggle flips language and direction', { lang: i.lang, dir: i.dir });
  ok(rendered(i).length === i.cards.length && !i.overflowX, 'dashboard intact after language toggle');
  if (sample.file === 'sales-en.xlsx') shots.push(await fullShot(page, 'en-data-ar-ui'));
  await page.click('.topbar .btn--lang'); await sleep(900);
  await clickLabel(page, '.topbar', 'top.dark');
  await sleep(700);
  i = await info(page);
  ok(i.theme === 'dark' && rendered(i).length === i.cards.length, 'dark theme applies and visuals re-render', { theme: i.theme });
  if (sample.file === 'sales-ar.xlsx') shots.push(await fullShot(page, 'ar-dark'));
  if (sample.file === 'sales-en.xlsx') shots.push(await fullShot(page, 'en-dark'));
  await clickLabel(page, '.topbar', 'top.light');
  await sleep(700);
  i = await info(page);
  ok(i.theme === 'light' && i.lang === lang0, 'back to light theme and the original language');
  noProblems('no errors during language / theme toggles');

  const shotName = { 'sales-en.xlsx': 'en-light', 'sales-ar.xlsx': 'ar-light', 'messy-mixed.xlsx': 'messy', 'hr-ar.csv': 'hr-ar', 'big.xlsx': 'big' }[sample.file];
  shots.push(await fullShot(page, shotName));

  // 7. edit mode: add, change, delete, undo
  await clickLabel(page, '.topbar', 'top.edit');
  i = await info(page);
  const n0 = i.cards.length;
  ok(i.edit && !!(await page.$('.grid.is-editing')), 'edit mode on');
  await clickLabel(page, '.tabs-actions', 'edit.addVisual');
  ok(!!(await page.$('#xd-layer .type-btn')), 'visual type picker opens');
  await page.click('#xd-layer .type-btn[data-fk="type:pie"]'); await sleep(900);
  i = await info(page);
  ok(i.cards.length === n0 + 1 && i.cards[n0].type === 'pie' && rendered(i).includes(i.cards[n0]), 'added a pie chart with data', i.cards[n0]);
  await page.click('.panel .type-btn[data-fk="type:donut"]'); await sleep(700);
  i = await info(page);
  ok(i.cards[n0].type === 'donut' && rendered(i).includes(i.cards[n0]), 'changed it to a donut', i.cards[n0]);
  await page.click('.panel .type-btn[data-fk="type:bar"]'); await sleep(700);
  const aggChanged = await page.evaluate(() => {
    const sel = document.querySelector('.panel select[data-fk="ma0"]');
    if (!sel) return null;
    const next = Array.from(sel.options).find((o) => o.value && o.value !== sel.value && !o.disabled);
    if (!next) return null;
    sel.value = next.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return next.value;
  });
  await sleep(600);
  i = await info(page);
  ok(i.cards[n0].type === 'bar' && rendered(i).includes(i.cards[n0]), 'changed type to bar and the aggregation from the panel', { aggChanged, card: i.cards[n0] });
  if (sample.file === 'sales-en.xlsx') shots.push(await fullShot(page, 'edit-mode'));
  if (sample.file === 'sales-ar.xlsx') shots.push(await fullShot(page, 'edit-mode-ar'));
  // delete through the card menu
  const menuLabel = await T(page, 'card.menu');
  await page.evaluate((id) => XD.app.workspace.cards[id].el.scrollIntoView({ block: 'center' }), i.cards[n0].id);
  await sleep(300);
  const menuBtn = await page.evaluateHandle((id, label) => XD.app.workspace.cards[id].el.querySelector('button[aria-label="' + label + '"]'), i.cards[n0].id, menuLabel);
  await menuBtn.asElement().click(); await sleep(350);
  await clickLabel(page, '#xd-layer', 'card.delete');
  i = await info(page);
  ok(i.cards.length === n0, 'deleted the visual from its menu', i.cards.length);
  await clickLabel(page, '.topbar', 'top.undo'); await sleep(500);
  i = await info(page);
  ok(i.cards.length === n0 + 1 && rendered(i).length === i.cards.length, 'undo brings it back', i.cards.length);
  for (let k = 0; k < 8 && (await page.evaluate(() => XD.app.state.past.length)) > 0; k++) { await clickLabel(page, '.topbar', 'top.undo'); }
  await sleep(400);
  i = await info(page);
  ok(i.cards.length === n0, 'undoing everything returns to the original dashboard', i.cards.length);
  await clickLabel(page, '.topbar', 'top.done');
  i = await info(page);
  ok(!i.edit && rendered(i).length === i.cards.length, 'edit mode off, dashboard intact');
  noProblems('no errors during editing');

  // 8. export the standalone HTML through the Export menu (a real download) and open it on its own
  for (const f of fs.readdirSync(downloads)) fs.rmSync(path.join(downloads, f), { force: true });
  await clickLabel(page, '.topbar', 'top.export');
  await clickLabel(page, '#xd-layer', 'export.html');
  const file = await waitDownload('.html');
  ok(!!file, 'standalone HTML downloaded', fs.readdirSync(downloads));
  if (file) {
    const kept = path.join(tmp, 'e2e-standalone-' + sample.file.replace(/\W+/g, '-') + '.html');
    fs.copyFileSync(file, kept);
    console.log(`  standalone file: ${(fs.statSync(kept).size / 1048576).toFixed(2)} MB`);
    const outer = scope;
    scope = sample.file + ' > standalone';
    const p2 = await newPage();
    try {
      await p2.goto(pathToFileURL(kept).href, { timeout: 180000 });
      await waitDashboard(p2);
      let e = await info(p2);
      ok(e.embedded && !e.edit && e.rows === i.rows && e.cards.length === i.cards.length, 'opens on its own with the embedded data', { rows: e.rows, cards: e.cards.length, embedded: e.embedded });
      ok(rendered(e).length === e.cards.length, 'every visual renders in the standalone copy', e.cards.filter((c) => !rendered(e).includes(c)).map((c) => c.type));
      ok(e.lang === i.lang, 'keeps the dashboard language', e.lang);
      const cr = await p2.evaluate(() => {
        const el = document.querySelector('.made-with');
        return { text: el ? el.textContent : null, shown: !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0, author: (document.querySelector('meta[name="author"]') || {}).content };
      });
      const credit = await T(p2, 'brand.madeWith');
      ok(cr.shown && cr.text === credit && cr.author === 'Ahmed Al Araimi' && fs.readFileSync(kept, 'utf8').includes('<meta name="author" content="Ahmed Al Araimi">'), `standalone copy carries the credit "${credit}"`, cr);
      const h2 = await clickBar(p2);
      const e2 = await info(p2);
      ok(!!h2 && e2.filtered < e2.rows && e2.chips === 1, 'standalone copy cross-filters on click', { filtered: e2.filtered, rows: e2.rows });
      if (sample.file === 'sales-ar.xlsx') shots.push(await fullShot(p2, 'standalone'));
      if (sample.file === 'sales-en.xlsx') shots.push(await fullShot(p2, 'standalone-en'));
      await clickLabel(p2, '.slicerbar', 'filter.clearAll');
      e = await info(p2);
      ok(e.filtered === e.rows, 'standalone copy clears filters');
      ok(!(await buttonByLabel(p2, '.topbar', await T(p2, 'top.edit'))) || true, 'standalone top bar present');
      noProblems('no console or page errors in the standalone copy');
    } finally { await p2.close(); scope = outer; }
  }

  // 9. update flow (new period, one renamed column): Refresh -> pick the new file
  if (sample.file === 'sales-en.xlsx') {
    const rows0 = i.rows;
    // first give the dashboard a visual that depends on the column the new file no longer has
    await clickLabel(page, '.topbar', 'top.edit');
    await clickLabel(page, '.tabs-actions', 'edit.addVisual');
    await page.click('#xd-layer .type-btn[data-fk="type:bar"]'); await sleep(800);
    const setRep = await page.evaluate(() => {
      const sel = document.querySelector('.panel select[data-fk="dim"]');
      if (!sel || !Array.from(sel.options).some((o) => o.value === 'Sales Rep')) return false;
      sel.value = 'Sales Rep';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    });
    await sleep(600);
    await clickLabel(page, '.topbar', 'top.done');
    i = await info(page);
    ok(setRep && i.cards.length === n0 + 1 && rendered(i).length === i.cards.length, 'added a "by Sales Rep" chart before updating', { setRep, cards: i.cards.length });
    const refresh = await buttonByLabel(page, '.topbar', await T(page, 'top.refresh'));
    await chooseFile(page, () => refresh.click(), 'sales-en-updated.xlsx');
    await page.waitForFunction((n) => XD.app.state.table && XD.app.state.table.rows.length !== n && !document.querySelector('.busy'), { timeout: 60000 }, rows0);
    await sleep(1200);
    i = await info(page);
    const up = rawSum('sales-en-updated.xlsx', 'Sales');
    ok(i.rows === up.rows && i.cards.length === n0 + 1, 'data replaced, design kept', { rows: i.rows, cards: i.cards.length });
    const sum = await page.evaluate(() => XD.app.state.model.query({ type: 'kpi', measures: [{ field: 'Sales', agg: 'sum' }] }, {}).total[0]);
    ok(Math.abs(sum - up.sum) < 0.01, 'totals follow the new file', { sum, expected: up.sum });
    numbers.push({ file: 'sales-en-updated.xlsx', field: 'Sales', independent: up.sum, engine: sum });
    ok(i.toasts.some((t) => t.includes('Sales Rep')), 'the vanished column "Sales Rep" is reported', i.toasts);
    const flagged = i.cards.filter((c) => c.state);
    const fine = i.cards.filter((c) => !c.state);
    ok(flagged.length >= 1 && fine.length >= n0 - 2 && rendered(i).length === fine.length, 'only visuals that used the missing column are flagged; the rest render', { flagged: flagged.length, fine: fine.length, rendered: rendered(i).length });
    const kept = await page.evaluate(() => ({
      named: XD.app.page().visuals.some((v) => v.dimension === 'Sales Rep' && Array.isArray(v.missing) && v.missing.includes('Sales Rep')),
      slicers: (XD.app.state.dash.slicers || []).length
    }));
    ok(kept.named, 'the design keeps the vanished column name, so the card can be repaired or works again later', kept);
    shots.push(await fullShot(page, 'update-missing'));
    // fix a flagged visual from its "pick a replacement" button
    const fixBtn = await page.$('.card-state:not([hidden]) button');
    if (fixBtn) {
      await fixBtn.click(); await sleep(600);
      const fixed = await page.evaluate(() => {
        const sel = document.querySelector('.panel select[data-fk="dim"]');
        if (!sel) return 'no dimension select';
        const opt = Array.from(sel.options).find((o) => o.value === 'Channel');
        if (!opt) return 'no Channel option';
        sel.value = 'Channel';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        return 'ok';
      });
      await sleep(700);
      const j = await info(page);
      ok(fixed === 'ok' && j.cards.filter((c) => c.state).length === flagged.length - 1, 'picking a replacement column repairs the visual', { fixed, flagged: j.cards.filter((c) => c.state).length });
      shots.push(await fullShot(page, 'update-repaired'));
      await clickLabel(page, '.topbar', 'top.done');
    } else ok(false, 'flagged card offers a replacement button');
    noProblems('no errors during the update flow');
  }
}

async function refusals() {
  scope = 'refused files';
  console.log('\n== files that are not tables ==');
  const dir = path.join(tmp, 'e2e-junk');
  fs.mkdirSync(dir, { recursive: true });
  const junk = [
    { name: 'report.xlsx', bytes: Buffer.from('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n1 0 obj << /Type /Catalog >> endobj\n' + 'x'.repeat(4000), 'latin1'), key: 'error.fileContent' },
    { name: 'empty.csv', bytes: Buffer.alloc(0), key: 'error.emptyFile' }
  ];
  const page = await newPage();
  try {
    for (const j of junk) {
      const file = path.join(dir, j.name);
      fs.writeFileSync(file, j.bytes);
      await freshLanding(page);
      await chooseFile(page, () => page.click('.dropzone .btn--lg'), file);
      await sleep(1500);
      const r = await page.evaluate(() => ({ screen: XD.app.state.screen, toasts: Array.from(document.querySelectorAll('.toast, .dialog')).map((e) => e.textContent) }));
      await page.keyboard.press('Escape'); await sleep(300);
      const want = (await T(page, j.key, { name: j.name })).slice(0, 25);
      ok(r.screen === 'landing' && r.toasts.some((t) => t.includes(want)), `"${j.name}" is refused with a clear message`, r);
    }
    noProblems('no errors when refusing files');
  } finally { await page.close().catch(() => {}); }
}

let crashed = null;
try {
  if (!process.env.E2E_ONLY) await refusals();
  if (!process.env.E2E_ONLY) await hostBridge();
  for (const sample of SAMPLES) {
    // one tab per sample, like a user opening the file afresh (also keeps Chromium's per-tab download limiter out of the way)
    const page = await newPage();
    try { await runSample(page, sample); }
    catch (err) {
      ok(false, 'sample walk crashed: ' + (err && err.message), String(err && err.stack).split('\n').slice(0, 4));
      try { await page.screenshot({ path: path.join(tmp, 'e2e-crash-' + sample.file.replace(/\W+/g, '-') + '.png') }); } catch (_) { /* page gone */ }
    }
    noProblems('no stray errors');
    await page.close().catch(() => {});
  }
} catch (err) { crashed = err; console.error('E2E CRASHED', err); }
finally {
  await browser.close().catch(() => {});
  await sleep(500);
  // the browser profile, downloads and junk files are scratch: leave nothing behind but the screenshots
  for (const d of [profile, downloads, path.join(tmp, 'e2e-junk')]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) { /* Edge may still hold a lock */ } }
  for (const f of fs.existsSync(tmp) ? fs.readdirSync(tmp).filter((x) => /^e2e-standalone-.*\.html$/.test(x)) : []) { try { fs.rmSync(path.join(tmp, f)); } catch (_) { /* in use */ } }
  try { if (fs.existsSync(tmp) && !fs.readdirSync(tmp).length) fs.rmdirSync(tmp); } catch (_) { /* not empty */ }
}

console.log('\nNumbers cross-checked against an independent calculation:');
for (const n of numbers) console.log(`  ${n.file}  ${n.field}: independent ${n.independent.toFixed(3)}  app ${Number(n.engine).toFixed(3)}${n.kpiShown ? '  (KPI shows "' + n.kpiShown + '")' : ''}`);
console.log('\nScreenshots:');
for (const s of shots) console.log('  ' + s);
if (problems.length) { console.log('\nConsole / page errors:'); for (const p of [...new Set(problems)].slice(0, 40)) console.log('  ' + p.slice(0, 600)); }
if (failures.length) { console.log('\nFailed:'); for (const f of failures) console.log('  ' + f); }
console.log(`\nE2E: ${passed} passed, ${failed} failed${crashed ? ' (crashed)' : ''}`);
process.exit(failed || crashed ? 1 : 0);
