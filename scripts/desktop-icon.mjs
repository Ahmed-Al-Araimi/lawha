// Renders assets/icon.svg into build/icon.ico (16..256, PNG frames; 16-24 px from the simplified assets/icon-small.svg)
// and build/icon.png (256), and draws build/splash.bmp: the picture the portable exe shows the moment it is
// double-clicked, while it unpacks (package.json build.portable.splashImage). Uses headless Edge via puppeteer-core,
// no other tools. Launch from PowerShell or cmd (headless Edge exits at once under Git Bash).
// Usage: node scripts/desktop-icon.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const out = path.join(root, 'build');
const profile = path.join(root, 'tests', 'tmp', 'edge-profile-icon');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const SMALL = 24; // frames up to this size use the simplified mark
const svg = fs.readFileSync(path.join(root, 'assets', 'icon.svg'), 'utf8');
const svgSmall = fs.readFileSync(path.join(root, 'assets', 'icon-small.svg'), 'utf8');
const FONT_DIR = path.join(root, 'node_modules/@fontsource/ibm-plex-sans-arabic/files');
const fontFaces = ['arabic', 'latin'].flatMap((subset) => [400, 600].map((w) =>
  `@font-face{font-family:"Plex";font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(FONT_DIR, `ibm-plex-sans-arabic-${subset}-${w}-normal.woff2`)).toString('base64')}) format("woff2")}`)).join('\n');

// 24-bit bottom-up BMP from RGBA pixels (what the NSIS splash plugin reads).
function bmp(width, height, rgba) {
  const rowBytes = Math.ceil((width * 3) / 4) * 4;
  const size = 54 + rowBytes * height;
  const b = Buffer.alloc(size);
  b.write('BM', 0); b.writeUInt32LE(size, 2); b.writeUInt32LE(54, 10);
  b.writeUInt32LE(40, 14); b.writeInt32LE(width, 18); b.writeInt32LE(height, 22);
  b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28); b.writeUInt32LE(0, 30); b.writeUInt32LE(rowBytes * height, 34);
  b.writeInt32LE(2835, 38); b.writeInt32LE(2835, 42);
  for (let y = 0; y < height; y++) {
    const dst = 54 + (height - 1 - y) * rowBytes;
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      b[dst + x * 3] = rgba[s + 2]; b[dst + x * 3 + 1] = rgba[s + 1]; b[dst + x * 3 + 2] = rgba[s];
    }
  }
  return b;
}

fs.mkdirSync(out, { recursive: true });
fs.rmSync(profile, { recursive: true, force: true });
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, userDataDir: profile, args: ['--force-color-profile=srgb'] });
try {
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><html><head><style>${fontFaces}</style></head><body></body></html>`);
  const url = (s) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');

  const pngs = await page.evaluate(async (big, small, sizes, smallMax) => {
    const load = async (u) => { const img = new Image(); img.src = u; await img.decode(); return img; };
    const [imgBig, imgSmall] = [await load(big), await load(small)];
    return sizes.map((s) => {
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(s <= smallMax ? imgSmall : imgBig, 0, 0, s, s);
      return c.toDataURL('image/png').split(',')[1];
    });
  }, url(svg), url(svgSmall), SIZES, SMALL);
  const frames = pngs.map((b64) => Buffer.from(b64, 'base64'));

  // ICO: 6-byte header, 16-byte directory entry per frame, then the PNG streams.
  const head = Buffer.alloc(6 + 16 * frames.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(frames.length, 4);
  let offset = head.length;
  frames.forEach((png, i) => {
    const s = SIZES[i], e = 6 + 16 * i;
    head.writeUInt8(s >= 256 ? 0 : s, e); head.writeUInt8(s >= 256 ? 0 : s, e + 1);
    head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  fs.writeFileSync(path.join(out, 'icon.ico'), Buffer.concat([head, ...frames]));
  fs.writeFileSync(path.join(out, 'icon.png'), frames[SIZES.indexOf(256)]);

  // The start-up splash: icon, both names, "Starting…" in both languages, the company.
  const W = 440, H = 260;
  const splash = await page.evaluate(async (icon, W, H) => {
    await Promise.all([400, 600].map((w) => document.fonts.load(`${w} 20px Plex`, 'Lawha لوحة')));
    const img = new Image(); img.src = icon; await img.decode();
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#f1f5f5'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#c9d4d5'; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2);
    g.fillStyle = '#58c2d6'; g.fillRect(0, H - 6, W, 6);
    g.drawImage(img, (W - 76) / 2, 30, 76, 76);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#141a1b';
    g.font = '600 26px Plex';
    g.direction = 'ltr'; g.fillText('Lawha', W / 2 - 52, 146);
    g.fillStyle = '#7b8a8c'; g.fillText('·', W / 2, 146);
    g.fillStyle = '#141a1b'; g.direction = 'rtl'; g.fillText('لوحة', W / 2 + 46, 146);
    g.font = '400 16px Plex'; g.fillStyle = '#3d4a4c';
    g.direction = 'ltr'; g.fillText('Starting…', W / 2, 182);
    g.direction = 'rtl'; g.fillText('جارٍ التشغيل…', W / 2, 206);
    g.direction = 'ltr'; g.font = '600 12px Plex'; g.fillStyle = '#7b8a8c'; g.fillText('AI Vision', W / 2, 236);
    return Array.from(g.getImageData(0, 0, W, H).data);
  }, url(svg), W, H);
  fs.writeFileSync(path.join(out, 'splash.bmp'), bmp(W, H, Uint8Array.from(splash)));
  // A PNG copy to look at (the BMP is what the exe uses).
  const preview = await page.evaluate((W, H, px) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    c.getContext('2d').putImageData(new ImageData(Uint8ClampedArray.from(px), W, H), 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  }, W, H, splash);
  fs.writeFileSync(path.join(out, 'splash-preview.png'), Buffer.from(preview, 'base64'));

  console.log(`build/icon.ico (${SIZES.join(', ')}), build/icon.png and build/splash.bmp written`);
} finally {
  await browser.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
