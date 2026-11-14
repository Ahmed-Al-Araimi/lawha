'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { XD, strip, ms } = require('./helper.js');
const F = XD.format;

test('format.number: kinds, decimals, grouping', () => {
  assert.equal(F.number(1234.5, { kind: 'number', decimals: 2 }, 'en'), '1,234.50');
  assert.equal(F.number(1234.4, { kind: 'integer', decimals: 0 }, 'en'), '1,234');
  assert.equal(F.number(10023, { kind: 'integer', decimals: 0, grouping: false }, 'en'), '10023');
  assert.equal(F.number(0.125, { kind: 'percent', decimals: 1 }, 'en'), '12.5%');
  assert.equal(F.number(1200.5, { kind: 'currency', decimals: 2, symbol: '$' }, 'en'), '$1,200.50');
  assert.equal(F.number(-5, { kind: 'currency', decimals: 2, symbol: '$' }, 'en'), '-$5.00');
  assert.equal(F.number(5, { kind: 'currency', decimals: 3, symbol: 'OMR' }, 'en'), 'OMR 5.000');
  assert.equal(F.number(12, null, 'en'), '12');
  assert.equal(F.number(12.3456, null, 'en'), '12.35');
  assert.equal(F.number(null, null, 'en'), '');
  assert.equal(F.number(NaN, null, 'en'), '');
  assert.equal(F.number('abc', null, 'en'), '');
});

test('format: Arabic keeps Western digits by default, Arabic-Indic on request', () => {
  assert.equal(strip(F.number(1234.5, { kind: 'number', decimals: 1 }, 'ar')), '1,234.5');
  assert.equal(strip(F.number(1200.5, { kind: 'currency', decimals: 3, symbol: 'ر.ع' }, 'ar')), '1,200.500 ر.ع');
  assert.equal(strip(F.number(1234.5, { kind: 'number', decimals: 1 }, 'ar', 'arab')), '١٬٢٣٤٫٥');
  assert.equal(strip(F.number(1234.5, { kind: 'number', decimals: 1 }, 'ar', { digits: 'arab' })), '١٬٢٣٤٫٥');
  assert.match(strip(F.percent(0.125, 1, 'ar')), /12\.5/);
  assert.match(strip(F.percent(0.125, 1, 'ar', 'arab')), /١٢٫٥/);
  assert.equal(F.currency(3, 'OMR', 3, 'en'), 'OMR 3.000');
  assert.equal(F.localizeDigits('2024', 'arab'), '٢٠٢٤');
  assert.equal(F.localizeDigits('2024'), '2024');
});

test('format.compact', () => {
  assert.equal(F.compact(1234567, 'en'), '1.2M');
  assert.equal(F.compact(950, 'en'), '950');
  assert.equal(F.compact(15300, 'en'), '15.3K');
  assert.match(strip(F.compact(1234567, 'ar')), /1\.2\s*مليون/);
  assert.match(strip(F.compact(1234567, 'ar', 'arab')), /١٫٢/);
  assert.equal(F.compact(2500000, 'en', { format: { kind: 'currency', decimals: 2, symbol: '$' } }), '$2.5M');
  assert.equal(F.compact(0.256, 'en', { format: { kind: 'percent', decimals: 2 } }), '25.6%');
  assert.equal(F.compact(null, 'en'), '');
});

test('format.date by grain, ar + en', () => {
  const d = ms(2024, 3, 5);
  assert.equal(F.date(d, 'year', 'en'), '2024');
  assert.equal(F.date(d, 'quarter', 'en'), 'Q1 2024');
  assert.equal(F.date(d, 'month', 'en'), 'Mar 2024');
  assert.equal(F.date(d, 'day', 'en'), 'Mar 5, 2024');
  assert.equal(strip(F.date(d, 'month', 'ar')), 'مارس 2024');
  assert.equal(strip(F.date(d, 'quarter', 'ar')), 'الربع 1 2024');
  assert.match(strip(F.date(d, 'day', 'ar')), /5 مارس.*2024/);
  assert.match(strip(F.date(d, 'month', 'ar', 'arab')), /مارس ٢٠٢٤/);
  assert.equal(F.date(d + 13.5 * 3600000, undefined, 'en'), 'Mar 5, 2024 13:30');
  assert.equal(F.date(null, 'day', 'en'), '');
  assert.equal(F.isoDate(d), '2024-03-05');
});

test('format.value dispatches on the column', () => {
  assert.equal(F.value(ms(2024, 1, 1), { type: 'date', grain: 'year' }, 'en'), '2024');
  assert.equal(F.value(0.5, { type: 'number', format: { kind: 'percent', decimals: 0 } }, 'en'), '50%');
  assert.equal(F.value('x', { type: 'category' }, 'en'), 'x');
  assert.equal(F.value(null, { type: 'number' }, 'en'), '');
});
