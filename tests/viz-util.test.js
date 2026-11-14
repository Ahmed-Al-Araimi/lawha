'use strict';
// Pure helpers of the visuals layer that decide what number a reader sees (no DOM needed).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
function load() {
  const box = { console, Intl, Math, JSON, Date, Object, Array, String, Number, RegExp, Map, Set, WeakMap, isFinite, parseFloat, parseInt };
  box.globalThis = box;
  vm.createContext(box);
  for (const f of ['src/core/format.js', 'src/core/parse.js', 'src/viz/00-color.js', 'src/viz/10-util.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), box, { filename: f });
  }
  return box.XD;
}
const XD = load();
const u = XD.viz._u;
const bare = (s) => String(s).replace(/[‎‏؜‪-‮⁦-⁩]/g, '');
const toLatin = (s) => bare(s).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, '.').replace(/٬/g, ',');

test('fixDigits: Arabic-Indic numerals keep every digit and use Arabic separators', () => {
  assert.equal(u.fixDigits('420', 'arab', 'rtl'), '٤٢٠');
  assert.equal(u.fixDigits('8,635', 'arab', 'rtl'), '٨٬٦٣٥');
  assert.equal(u.fixDigits('831.5', 'arab', 'rtl'), '٨٣١٫٥');
  assert.equal(toLatin(u.fixDigits('-284,000', 'arab', 'rtl')), '-284,000');
  assert.equal(bare(u.fixDigits('-284 ألف', 'arab', 'rtl')), '-٢٨٤ ألف');
  assert.equal(u.fixDigits('٤٢٠', 'latn', 'rtl'), '420');
});

test('fixDigits: dates keep their punctuation', () => {
  assert.equal(u.fixDigits('26 يناير 2023 04:00', 'arab', 'rtl', 'date'), '٢٦ يناير ٢٠٢٣ ٠٤:٠٠');
  assert.equal(u.fixDigits('2023-01-26', 'arab', 'rtl', 'date'), '٢٠٢٣-٠١-٢٦');
});

test('fixDigits: a trailing unit stays after the figure in a right-to-left interface only', () => {
  const rtl = u.fixDigits('892.20 $', 'latn', 'rtl');
  assert.equal(rtl.charCodeAt(0), 0x200F);
  assert.equal(bare(rtl), '892.20 $');
  assert.equal(u.fixDigits('892.20 $', 'latn', 'ltr'), '892.20 $');
});

test('formatter: figures shown with Arabic-Indic numerals read back to the same number', () => {
  for (const n of [0, 7, 420, 8635, 831.5, -284000, 1018.02, 123456789.25]) {
    for (const lang of ['ar', 'en']) {
      const F = u.formatter({ lang, dir: lang === 'ar' ? 'rtl' : 'ltr', digits: 'arab', format: XD.format }, { measures: [{ field: 'x', agg: 'sum' }] },
        { series: [{ name: 'x', field: 'x', agg: 'sum', data: [n], format: { kind: 'number', decimals: 2, symbol: '' } }] });
      assert.equal(Number(toLatin(F.full(n, 0)).replace(/,/g, '')), Number(n.toFixed(2)), `${n} in ${lang}`);
    }
  }
});

test('labels carry their own direction; reserved names never reach the chart library', () => {
  assert.equal(u.label('شاحن USB-C', 'rtl').charCodeAt(0), 0x202B);
  assert.equal(u.label('USB-C', 'rtl').charCodeAt(0), 0x202A);
  assert.equal(u.label('USB-C', 'ltr'), 'USB-C');
  assert.notEqual(u.safeName('__proto__'), '__proto__');
  assert.equal(u.safeName('constructor'), 'constructor', 'the build makes the chart library cache prototype-free for the rest');
});
