// The phone app and the 2.0 features, driven by touch in a phone-sized headless browser.
//   part 1: dist/Lawha.html over file://  layout, navigation, filters, questions, insights, presentation, new charts
//   part 2: docs/app/ over http://localhost  installable, starts with the server gone, takes a shared file, updates
// Usage: npm run build && npm run build:app && npm run e2e:phone   (EDGE_PATH picks the browser)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screens = path.join(root, 'tests', 'screens');
const app = path.join(root, 'docs', 'app');
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0, failed = 0;
const ok = (c, label, extra) => { c ? passed++ : failed++; console.log((c ? '  PASS ' : '  FAIL ') + label + (c || extra === undefined ? '' : '  ' + JSON.stringify(extra).slice(0, 700))); return !!c; };
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--allow-file-access-from-files', '--hide-scrollbars', '--lang=en-US'] });
let problems = [];
async function phone(opts = {}) {
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage();
  await page.setViewport({ width: opts.w || 390, height: opts.h || 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + String(e.stack || e).slice(0, 400)));
  return page;
}
const quiet = (label) => { ok(!problems.length, label, problems.slice(0, 4)); problems = []; };
const sample = async (page, id, lang) => {
  await page.waitForSelector('.shell');
  await page.evaluate((l) => XD.app.setLang(l, true), lang);
  await page.evaluate((s) => XD.app.data.openSample(s), id);
  await page.waitForFunction(() => XD.app.state.screen === 'workspace' && !document.querySelector('.busy'), { timeout: 30000 });
  await sleep(1300);
};
// Everything a finger must hit is at least 38 px, nothing sticks out of the screen sideways.
const layout = (page) => page.evaluate(() => {
  const W = innerWidth, wide = [], small = [];
  document.querySelectorAll('.card, .phonebar, .topbar, .note, .dialog, .pop, .ask-panel, .slicerbar').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.notes-row')) return; if (r.left < -1 || r.right > W + 1) wide.push(e.className + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); });
  document.querySelectorAll('.phonebar button, .card-actions button, .pop button, .slicer button, .dialog-foot button').forEach((b) => { const r = b.getBoundingClientRect(); if (r.width && Math.min(r.width, r.height) < 37) small.push((b.getAttribute('aria-label') || b.textContent).trim() + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); });
  return { scroll: document.documentElement.scrollWidth <= W, wide, small };
});
async function checkLayout(page, what) { const l = await layout(page); ok(l.scroll && !l.wide.length, what + ': nothing sticks out sideways', l.wide.slice(0, 5)); ok(!l.small.length, what + ': touch targets are big enough', l.small.slice(0, 6)); }
const nav = (page, k) => page.tap(`[data-nav="${k}"]`).then(() => sleep(450));

try {
  for (const [lang, id] of [['en', 'retail-en'], ['ar', 'retail-ar']]) {
    console.log(`\n== phone, ${lang} ==`);
    const page = await phone();
    await page.goto(pathToFileURL(path.join(root, 'dist', 'Lawha.html')).href);
    await page.evaluate((l) => XD.app.setLang(l, true), lang); await sleep(600);
    await checkLayout(page, 'first screen');
    if (lang === 'ar') await page.screenshot({ path: path.join(screens, 'phone-landing-ar.png') });
    await sample(page, id, lang);
    await checkLayout(page, 'dashboard');
    ok(await page.evaluate(() => { const v = (s) => { const e = document.querySelector(s); return !!e && e.getBoundingClientRect().height > 0; }; return v('.phonebar') && !v('.slicerbar') && !v('.askbar') && v('.notes-strip'); }), 'bottom bar and findings are shown, desktop controls are not');
    await page.screenshot({ path: path.join(screens, `phone-${lang}.png`) });

    await nav(page, 'filters');
    await checkLayout(page, 'filters');
    await page.evaluate(() => document.querySelector('.slicer .seg-btn').scrollIntoView());
    await page.tap('.slicer .seg-btn'); await sleep(600);
    const f = await page.evaluate(() => ({ shown: XD.app.state.model.filteredRowCount(), all: XD.app.state.table.rows.length, badge: document.querySelector('.phonebar-badge') && document.querySelector('.phonebar-badge').textContent, open: document.querySelector('.shell').classList.contains('show-filters') }));
    ok(f.shown < f.all && f.badge === '1' && f.open, 'a filter applies, the sheet stays open and the bar counts it', f);
    await page.tap('.slicer-done'); await sleep(400);
    ok(await page.evaluate(() => document.querySelector('.slicerbar').getBoundingClientRect().height === 0), 'the button closes the filters');
    await page.evaluate(() => XD.app.clearFilters()); await sleep(500);

    await nav(page, 'ask');
    ok(await page.evaluate(() => document.querySelectorAll('.ask-q').length >= 5), 'the questions box suggests questions');
    await page.type('.ask-input', lang === 'ar' ? 'أعلى 5 منتجات' : 'top 5 products'); await sleep(1300);
    const a = await page.evaluate(() => ({ text: document.querySelector('.ask-answer').textContent, canvas: !!document.querySelector('.ask-chart canvas') }));
    ok(a.canvas && a.text.length > 20, 'it answers with a sentence and a chart', a);
    await checkLayout(page, 'answer');
    if (lang === 'ar') await page.screenshot({ path: path.join(screens, 'phone-ask-ar.png') });
    const n0 = await page.evaluate(() => XD.app.page().visuals.length);
    await page.tap('.ask-actions .btn--primary'); await sleep(1300);
    const added = await page.evaluate(() => { const v = XD.app.page().visuals.slice(-1)[0], r = XD.app.workspace.cards[v.id].el.getBoundingClientRect(); return { n: XD.app.page().visuals.length, topN: v.topN, seen: r.top < innerHeight && r.bottom > 0, open: !!document.querySelector('.ask-panel') }; });
    ok(added.n === n0 + 1 && added.topN === 5 && added.seen && !added.open, 'the answer joins the dashboard and is scrolled into view', added);

    await nav(page, 'insights');
    ok(await page.evaluate(() => document.querySelectorAll('.dialog .note').length >= 4), 'Insights lists the findings');
    await checkLayout(page, 'insights');
    await page.tap('.dialog .note'); await sleep(1300);
    ok(await page.evaluate(() => !!document.querySelector('.dialog--chart canvas')), 'a finding opens the chart behind it');
    await page.keyboard.press('Escape'); await sleep(300);
    await page.evaluate(() => XD.app.insights.explain(XD.app.page().visuals[0])); await sleep(1200);
    ok(await page.evaluate(() => !!document.querySelector('.explain canvas')), 'a change is explained with a chart');
    await page.keyboard.press('Escape'); await sleep(300);

    await nav(page, 'more');
    await checkLayout(page, 'more');
    ok(await page.evaluate(() => { const r = document.querySelector('.pop--sheet').getBoundingClientRect(); return Math.abs(r.bottom - innerHeight) < 2 && r.width === innerWidth; }), 'More opens as a sheet at the bottom edge');
    await page.keyboard.press('Escape'); await sleep(300);
    await page.evaluate(() => XD.app.present.start()); await sleep(900);
    const s1 = await page.evaluate(() => document.querySelector('.present-count').textContent);
    await page.evaluate((rtl) => { const el = document.querySelector('.present'), t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 }); const a = rtl ? 60 : 330, b = rtl ? 330 : 60; el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(a)], changedTouches: [t(a)], bubbles: true })); el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(b)], bubbles: true })); }, lang === 'ar'); await sleep(900);
    const s2 = await page.evaluate(() => ({ count: document.querySelector('.present-count').textContent, text: (document.querySelector('.slide-text') || {}).textContent, canvas: !!document.querySelector('.slide canvas') }));
    ok(s1 !== s2.count && s2.canvas && s2.text, 'the presentation moves with a swipe and captions its chart', { s1, s2 });
    await page.keyboard.press('Escape'); await sleep(300);
    ok(await page.evaluate(() => !document.querySelector('.present')), 'Esc leaves the presentation');
    quiet('no errors on the phone');

    /* every chart type, on the phone and wide, light and dark */
    for (const [w, h, touch] of [[390, 844, true], [1280, 900, false]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch }); await sleep(400);
      await page.waitForFunction(() => window.XD && XD.app.state.screen === 'workspace' && XD.app.workspace.el.grid && !document.querySelector('.busy'), { timeout: 30000 }); // switching the device mode reloads the page
      const bad = await page.evaluate(async (dark) => {
        const A = XD.app, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [];
        A.setTheme(dark ? 'dark' : 'light');
        const types = XD.viz.types.map((t) => t.type);
        A.change((d) => { d.pages = d.pages.filter((p) => p.id !== 'all'); d.pages.push({ id: 'all', name: 'All', visuals: types.map((t, i) => Object.assign(XD.autodash.defaultVisual(A.state.table, t, A.state.lang), { id: 'all' + i, layout: { x: (i % 2) * 6, y: Math.floor(i / 2) * 5, w: 6, h: 5 } }, t === 'line' ? { forecast: 4 } : {})) }); });
        A.workspace.gotoPage('all'); await wait(1600); A.workspace.flushDraw();
        A.page().visuals.forEach((v) => {
          const c = A.workspace.cards[v.id], root = c.viz.querySelector('.xdv-root'), cv = c.viz.querySelector('canvas');
          if (!c.state.hidden || !root || root.querySelector('.xdv-empty')) { out.push(v.type + ': ' + (root ? root.textContent.slice(0, 60) : 'no drawing')); return; }
          if (!cv) { if (!root.textContent.trim()) out.push(v.type + ': blank'); return; }
          const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let hits = 0; for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 0) hits++;
          if (hits < 20) out.push(v.type + ': empty canvas');
        });
        return out;
      }, !touch);
      ok(!bad.length, `all ${await page.evaluate(() => XD.viz.types.length)} visual types draw at ${w} px`, bad);
    }
    if (lang === 'en') {
      const race = await page.evaluate(async () => { const v = XD.app.page().visuals.find((x) => x.type === 'race'), el = XD.app.workspace.cards[v.id].viz; el.scrollIntoView({ block: 'center' }); const b = el.querySelector('.xdv-race button'), o = el.querySelector('output'); if (b.getAttribute('aria-label') !== XD.app.t('viz.pause')) b.click(); await new Promise((r) => setTimeout(r, 1700)); const mid = o.textContent; b.click(); await new Promise((r) => setTimeout(r, 1200)); return { mid, held: o.textContent }; });
      ok(race.mid && race.mid === race.held, 'the bar race plays and pauses', race);
      const html = await page.evaluate(() => { XD.app.workspace.gotoPage(XD.app.state.dash.pages[0].id); return XD.exporter.buildHTML(); });
      const file = path.join(root, 'tests', 'tmp', 'phone-export.html'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, html);
      const copy = await phone(); await copy.goto(pathToFileURL(file).href); await copy.waitForFunction(() => document.querySelectorAll('.card').length > 3, { timeout: 20000 }); await sleep(1500);
      ok(await copy.evaluate(() => XD.app.state.viewer && !!document.querySelector('.phonebar') && document.querySelectorAll('.note').length > 2 && !document.querySelector('link[rel="manifest"]')), 'an exported dashboard is phone friendly and carries the findings');
      await nav(copy, 'more'); ok(await copy.evaluate((l) => !Array.from(document.querySelectorAll('.menu-item')).some((b) => b.textContent.includes(l)), await copy.evaluate(() => XD.app.t('top.refresh'))), 'a reader is offered no data tools');
      await copy.close(); fs.rmSync(file, { force: true });
    }
    quiet('no errors with any chart');
    await page.close();
  }

  /* ---------- the installed app ---------- */
  console.log('\n== installable app (docs/app) ==');
  const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', webmanifest: 'application/manifest+json', png: 'image/png' };
  let override = {}, asked = [];
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname; asked.push(req.method + ' ' + p);
    let name = p.replace(/^\/lawha\/app\//, '') || 'index.html'; const f = path.join(app, path.basename(name));
    if (!p.startsWith('/lawha/app/') || !fs.existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/octet-stream' }).end(override[path.basename(f)] || fs.readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://localhost:${server.address().port}/lawha/app/`;
  const page = await phone();
  const outside = []; page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  await page.goto(base); await page.waitForSelector('.shell');
  await page.evaluate(() => navigator.serviceWorker.ready); await sleep(1500);
  const cdp = await page.createCDPSession();
  const man = await cdp.send('Page.getAppManifest');
  ok(man.data && !man.errors.length, 'the manifest is valid', man.errors);
  const inst = await cdp.send('Page.getInstallabilityErrors');
  const real = inst.installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
  ok(!real.length, 'the browser accepts it as an installable app', real);
  ok((await page.evaluate(() => fetch('https://example.com/').then(() => 'sent', () => 'refused'))) === 'refused', 'the page is not allowed to contact any other site');
  problems = []; outside.length = 0; // that refusal is the expected console error
  await page.reload(); await page.waitForSelector('.shell');

  /* a real workbook handed over by the share menu */
  const before = asked.length;
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), fd = new FormData();
    fd.append('file', new File([bytes], 'مبيعات الفرع.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const r = await fetch('./share', { method: 'POST', body: fd, redirect: 'manual' });
    window.__share = r.type;
  }, fs.readFileSync(path.join(root, 'samples', 'sales-ar.xlsx')).toString('base64'));
  ok(!asked.slice(before).some((x) => x.startsWith('POST')), 'the shared file never reaches the server', asked.slice(before));
  await page.goto(base + '?shared=1');
  await page.waitForFunction(() => window.XD && XD.app.state.screen === 'workspace' && !document.querySelector('.busy'), { timeout: 30000 }); await sleep(800);
  const got = await page.evaluate(async () => ({ name: XD.app.state.file.name, rows: XD.app.state.table.rows.length, left: !!(await (await caches.open('lawha-shared')).match('file')), url: location.search }));
  ok(got.name === 'مبيعات الفرع.xlsx' && got.rows === 600 && !got.left && !got.url, 'an Excel file shared to the app opens as a dashboard and is not left behind', got);

  /* a new version on the server */
  await page.evaluate(() => XD.app.flushNow());
  override = { 'sw.js': fs.readFileSync(path.join(app, 'sw.js'), 'utf8').replace(/lawha-app-[^']+/, 'lawha-app-next') };
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update())); await sleep(3000);
  ok(await page.evaluate(() => Array.from(document.querySelectorAll('.toast')).some((x) => x.textContent.includes(XD.app.t('app.updateReady')))), 'a new version is offered, not forced');
  await Promise.all([page.waitForNavigation({ timeout: 15000 }), page.evaluate(() => { const l = XD.app.t('app.updateNow'); Array.from(document.querySelectorAll('.toast button')).find((b) => b.textContent.includes(l)).click(); })]);
  await page.waitForFunction(() => window.XD && XD.app.state.screen === 'workspace' && !document.querySelector('.busy'), { timeout: 30000 });
  ok((await page.evaluate(() => caches.keys())).filter((k) => k.startsWith('lawha-app-')).join() === 'lawha-app-next', 'accepting it switches over, clears the old copy and keeps the open dashboard');

  await new Promise((r) => { server.closeAllConnections(); server.close(r); });
  await page.reload(); await page.waitForFunction(() => window.XD && XD.app.state.screen === 'workspace' && !document.querySelector('.busy'), { timeout: 30000 });
  ok(await page.evaluate(() => XD.app.state.table.rows.length === 600), 'with the server gone the app starts and restores the last dashboard');
  ok(!outside.length, 'nothing was requested from anywhere else', outside.slice(0, 3));
  quiet('no errors in the installed app');
} catch (err) { ok(false, 'run crashed: ' + err.message, String(err.stack).split('\n').slice(0, 6)); }
await browser.close();
console.log(`\nPhone E2E: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
