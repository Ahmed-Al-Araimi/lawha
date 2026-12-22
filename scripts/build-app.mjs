// Builds the installable phone / tablet / desktop web app: docs/app/, served by GitHub Pages at
// https://ahmed-al-araimi.github.io/lawha/app/. It is dist/Lawha.html (the same single file) plus what a browser needs
// to install it and start it offline: a manifest, icons and a small service worker (scripts/app/sw.js).
// docs/index.html and docs/pages.json are NOT touched here: the exe's Online mode reads them and they must stay signed
// (scripts/dist-exe.mjs).
// Usage: npm run build && node scripts/build-app.mjs [--icons]   (--icons redraws assets/app/*.png with a local browser)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs', 'app');
const icons = path.join(root, 'assets', 'app');
const src = path.join(root, 'dist', 'Lawha.html');
if (!fs.existsSync(src)) { console.error('dist/Lawha.html is missing: run "npm run build" first.'); process.exit(1); }

const ICONS = [['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['icon-maskable-512.png', 512, 1], ['apple-touch-icon.png', 180, 1]];
if (process.argv.includes('--icons') || ICONS.some(([f]) => !fs.existsSync(path.join(icons, f)))) {
  const { default: puppeteer } = await import('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: process.platform === 'linux' ? ['--no-sandbox'] : [] });
  const page = await browser.newPage();
  const svg = fs.readFileSync(path.join(root, 'assets', 'icon.svg'), 'utf8');
  fs.mkdirSync(icons, { recursive: true });
  for (const [file, size, full] of ICONS) {
    await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
    // A maskable icon fills the square (the phone cuts its own shape), with the drawing inside the safe middle.
    const art = full ? svg.replace(/<rect x="38"[^>]*\/>/, '<rect width="1024" height="1024" fill="url(#bg)"/>').replace(/(<rect x="219" y="219"[\s\S]*)<\/svg>/, '<g transform="translate(92 92) scale(.82)">$1</g></svg>') : svg;
    await page.setContent(`<style>*{margin:0}body{background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${art}`);
    fs.writeFileSync(path.join(icons, file), await page.screenshot({ omitBackground: !full, type: 'png' }));
  }
  await browser.close();
  console.log('assets/app: icons drawn');
}

let html = fs.readFileSync(src, 'utf8');
const version = (/<meta name="lawha-build" content="([^"]+)">/.exec(html.slice(0, 8192)) || [])[1];
const anchor = '<meta name="application-name" content="Lawha">';
if (!version || !html.includes(anchor)) { console.error('dist/Lawha.html does not look like a Lawha build'); process.exit(1); }
// The promise on the first screen, enforced by the browser: this page can talk to its own folder and to nothing else.
const csp = "default-src 'none'; script-src 'unsafe-inline' 'self'; style-src 'unsafe-inline'; font-src data:; img-src data: blob: 'self'; connect-src 'self' data: blob:; manifest-src 'self'; worker-src 'self'; form-action 'none'; base-uri 'none'";
html = html.replace(anchor, () => [anchor,
  `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
  '<link rel="manifest" href="manifest.webmanifest">',
  '<link rel="icon" type="image/png" href="icon-192.png">',
  '<link rel="apple-touch-icon" href="apple-touch-icon.png">',
  '<meta name="apple-mobile-web-app-capable" content="yes">', '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="Lawha">', '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">'
].join('\n'));

const sheets = { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'], 'application/vnd.ms-excel': ['.xls'], 'application/vnd.ms-excel.sheet.macroenabled.12': ['.xlsm'], 'text/csv': ['.csv'], 'text/tab-separated-values': ['.tsv'] };
const manifest = {
  id: '/lawha/app/', name: 'Lawha · لوحة', short_name: 'Lawha', description: 'Excel and CSV to dashboards, insights and answers. Works offline; your data never leaves this device.',
  start_url: './', scope: './', display: 'standalone', orientation: 'any', background_color: '#0a2f39', theme_color: '#0a2f39', lang: 'en', dir: 'auto', categories: ['business', 'productivity', 'utilities'],
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ],
  share_target: { action: './share', method: 'POST', enctype: 'multipart/form-data', params: { files: [{ name: 'file', accept: [...Object.keys(sheets), ...Object.values(sheets).flat()] }] } },
  file_handlers: [{ action: './', accept: sheets }],
  launch_handler: { client_mode: 'focus-existing' }
};

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');
for (const [f] of ICONS) fs.copyFileSync(path.join(icons, f), path.join(out, f));
const sw = fs.readFileSync(path.join(root, 'scripts', 'app', 'sw.js'), 'utf8');
const hash = crypto.createHash('sha256').update(html).update(JSON.stringify(manifest)).update(sw);
for (const [f] of ICONS) hash.update(fs.readFileSync(path.join(icons, f)));
fs.writeFileSync(path.join(out, 'sw.js'), sw.replace('__HASH__', () => version + '-' + hash.digest('hex').slice(0, 12)));
console.log(`docs/app: version ${version}, ${(fs.statSync(path.join(out, 'index.html')).size / 1048576).toFixed(2)} MB`);
