// Builds dist/Lawha.html: ONE self-contained file (no network, works from file://).
// Usage: node scripts/build.mjs [--out <file>]   (default: dist/Lawha.html)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const list = (dir, ext) =>
  fs.existsSync(path.join(root, dir))
    ? fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith(ext)).sort().map((f) => `${dir}/${f}`)
    : [];
// Inline <script> content must never contain a literal closing tag.
const safeJs = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

const FONT_DIR = 'node_modules/@fontsource/ibm-plex-sans-arabic/files';
const FONT_RANGES = {
  arabic: 'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC',
  latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
};
let fontCss = '';
for (const subset of ['arabic', 'latin']) {
  for (const w of [400, 500, 600, 700]) {
    const f = path.join(root, FONT_DIR, `ibm-plex-sans-arabic-${subset}-${w}-normal.woff2`);
    const b64 = fs.readFileSync(f).toString('base64');
    fontCss += `@font-face{font-family:"IBM Plex Sans Arabic";font-style:normal;font-display:swap;font-weight:${w};src:url(data:font/woff2;base64,${b64}) format("woff2");unicode-range:${FONT_RANGES[subset]}}\n`;
  }
}

// The display face: a geometric Kufi for the product name and the big titles only.
for (const subset of ['arabic', 'latin']) {
  const b64 = fs.readFileSync(path.join(root, 'node_modules/@fontsource/reem-kufi/files', `reem-kufi-${subset}-600-normal.woff2`)).toString('base64');
  fontCss += `@font-face{font-family:"Reem Kufi";font-style:normal;font-display:swap;font-weight:600;src:url(data:font/woff2;base64,${b64}) format("woff2");unicode-range:${FONT_RANGES[subset]}}\n`;
}

const vendor = ['node_modules/xlsx/dist/xlsx.full.min.js', 'node_modules/echarts/dist/echarts.min.js'];
// The chart library measures text through an LRU cache whose index is a plain object ({}), so a label that
// is exactly "__proto__", "constructor" or "toString" reads an inherited member instead of a cache entry:
// "__proto__" links Object.prototype into the list (every object then enumerates "prev" / "next"), the
// others corrupt the list. A prototype-less index cannot be reached that way. Any sheet can contain such a
// cell, so the build refuses to ship if the library changed and the fix no longer applies.
const patchVendor = (file, code) => {
  if (!file.endsWith('echarts.min.js')) return code;
  const hits = code.split('this._map={}').length - 1;
  if (hits !== 2) throw new Error(`echarts LRU patch: expected 2 "this._map={}" sites, found ${hits}. Check the new echarts build before shipping.`);
  return code.split('this._map={}').join('this._map=Object.create(null)');
};
const uiJs = list('src/ui', '.js');
// app.js boots the app, so it always goes last.
uiJs.sort((a, b) => (a.endsWith('/app.js') ? 1 : 0) - (b.endsWith('/app.js') ? 1 : 0) || a.localeCompare(b));
const sources = [...list('src/core', '.js'), ...list('src/viz', '.js'), ...uiJs];
const css = list('src/ui', '.css').map(read).join('\n');

const script = (code, label) => `<script>/* ${label} */\n${safeJs(code)}\n</script>`;
// Function replacers: the payload contains "$" sequences that String.replace would otherwise interpret.
let html = read('src/ui/index.html');
const put = (token, value) => {
  if (!html.includes(token)) throw new Error(`index.html is missing ${token}`);
  html = html.replace(token, () => value);
};
// The build's version, readable without running the page: the desktop app compares it before it prefers the copy
// on GitHub Pages over the one built into the exe (desktop/main.js).
const pkgVersion = JSON.parse(read('package.json')).version;
if (!/^\d+\.\d+\.\d+$/.test(pkgVersion)) throw new Error('package.json version must be x.y.z');
if (!read('src/ui/brand.js').includes(`B.DEFAULT_VERSION = '${pkgVersion}';`)) throw new Error('src/ui/brand.js DEFAULT_VERSION must match package.json version');
put('<meta name="application-name" content="Lawha">', `<meta name="application-name" content="Lawha">\n<meta name="lawha-build" content="${pkgVersion}">`);
put('/*__FONTS__*/', fontCss);
put('/*__CSS__*/', css);
put('<!--__VENDOR__-->', vendor.map((v) => script(patchVendor(v, read(v)), path.basename(v))).join('\n'));
put('<!--__APP__-->', sources.map((s) => script(read(s), s)).join('\n'));

// ---- checks on the sources being shipped (pure functions only; the browser walk is `npm run e2e`) ----
// They guard the things a spreadsheet user would see as wrong numbers or missing words.
function selfCheck() {
  const box = { console, Intl, Math, JSON, Date, Object, Array, String, Number, RegExp, Map, Set, WeakMap, isFinite, parseFloat, parseInt };
  box.globalThis = box;
  vm.createContext(box);
  for (const f of [...list('src/core', '.js').filter((x) => /format|parse/.test(x)), 'src/viz/00-color.js', 'src/viz/10-util.js', 'src/ui/i18n.js']) {
    vm.runInContext(read(f), box, { filename: f });
  }
  const { viz, i18n, format } = box.XD;
  const u = viz._u;
  const eq = (got, want, what) => { if (got !== want) throw new Error(`self-check failed: ${what}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); };
  const bare = (s) => String(s).replace(/[‎‏؜‪-‮⁦-⁩]/g, '');
  const toLatin = (s) => bare(s).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, '.').replace(/٬/g, '');
  // Arabic-Indic numerals: every digit survives, separators are localised, dates keep their punctuation.
  eq(u.fixDigits('420', 'arab', 'rtl'), '٤٢٠', 'fixDigits 420');
  eq(u.fixDigits('8,635', 'arab', 'rtl'), '٨٬٦٣٥', 'fixDigits 8,635');
  eq(u.fixDigits('831.5', 'arab', 'rtl'), '٨٣١٫٥', 'fixDigits 831.5');
  eq(toLatin(u.fixDigits('-284,000', 'arab', 'rtl')), '-284000', 'fixDigits -284,000');
  eq(u.fixDigits('26 يناير 2023 04:00', 'arab', 'rtl', 'date'), '٢٦ يناير ٢٠٢٣ ٠٤:٠٠', 'fixDigits date with time');
  eq(u.fixDigits('2023-01-26', 'arab', 'rtl', 'date'), '٢٠٢٣-٠١-٢٦', 'fixDigits ISO date');
  eq(u.fixDigits('٤٢٠', 'latn', 'rtl'), '420', 'fixDigits back to Western');
  for (const n of [0, 7, 420, 8635, 831.5, -284000, 1018.02, 123456789.25]) {
    for (const lang of ['ar', 'en']) {
      const F = u.formatter({ lang, dir: lang === 'ar' ? 'rtl' : 'ltr', digits: 'arab', format }, { measures: [{ field: 'x', agg: 'sum' }] }, { series: [{ name: 'x', field: 'x', agg: 'sum', data: [n], format: { kind: 'number', decimals: 2, symbol: '' } }] });
      eq(Number(toLatin(F.full(n, 0)).replace(/,/g, '')), Number(n.toFixed(2)), `formatter.full(${n}) in ${lang} with Arabic-Indic numerals`);
    }
  }
  // Mixed Arabic / Latin labels carry their own direction (an exported image has no RTL canvas around it).
  eq(u.label('شاحن USB-C', 'rtl').charCodeAt(0), 0x202B, 'mixed label is embedded right-to-left in an RTL interface');
  eq(u.label('USB-C', 'rtl').charCodeAt(0), 0x202A, 'Latin label is embedded left-to-right in an RTL interface');
  eq(u.label('USB-C', 'ltr'), 'USB-C', 'Latin label is untouched in an LTR interface');
  eq(u.safeName('__proto__') === '__proto__', false, '"__proto__" is never handed to the chart library as is');
  // Every palette has a name in both languages, and every colour holds 3:1 on its card.
  for (const name of Object.keys(viz.palettes)) {
    for (const lang of ['en', 'ar']) if (!(('palette.' + name) in i18n.strings[lang])) throw new Error(`self-check failed: palette.${name} has no ${lang} name in src/ui/i18n.js`);
    for (const c of viz.palettes[name].light) if (viz.color.contrast(c, '#ffffff') < 3) throw new Error(`self-check failed: ${name} ${c} is under 3:1 on white`);
  }
  // Counted nouns pick the Arabic plural form.
  i18n.setLang('ar');
  eq(i18n.count('cols', 9), '9 أعمدة', 'Arabic "9 columns"');
  eq(i18n.count('rows', 286), '286 صفاً', 'Arabic "286 rows"');
  eq(i18n.count('values', 2), 'قيمتان', 'Arabic "2 values"');
  // Every key the two tables define exists in both (plural variants aside).
  const base = (k) => k.replace(/_(one|two|few|many|other)$/, '');
  for (const [a, b] of [['en', 'ar'], ['ar', 'en']]) {
    const have = new Set(Object.keys(i18n.strings[b]).map(base));
    for (const k of Object.keys(i18n.strings[a])) if (!have.has(base(k))) throw new Error(`self-check failed: i18n key ${k} exists in ${a} but not in ${b}`);
  }
  for (const k of viz.i18nKeys) if (!i18n.has(k)) throw new Error(`self-check failed: viz string ${k} is missing from src/ui/i18n.js`);
}
selfCheck();

const outArg = process.argv.indexOf('--out');
const out = outArg > 0 && process.argv[outArg + 1] ? path.resolve(process.argv[outArg + 1]) : path.join(root, 'dist', 'Lawha.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
if (/(src|href)=["']https?:\/\//i.test(html.replace(/<script[\s\S]*?<\/script>/gi, ''))) {
  console.warn('WARNING: markup references a network URL; the app must stay fully offline.');
}
console.log(`Built ${path.relative(root, out)} (${(fs.statSync(out).size / 1048576).toFixed(2)} MB) from ${sources.length} source files`);
