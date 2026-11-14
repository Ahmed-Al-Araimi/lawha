'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { XD, samplesDir, ensureSamples, readSample, col, values, ms, time, toArrayBuffer } = require('./helper.js');
const P = XD.parse, E = XD.engine, A = XD.autodash;

ensureSamples();
const expected = JSON.parse(fs.readFileSync(path.join(samplesDir, 'expected.json'), 'utf8'));
const near = (a, b, eps) => assert.ok(Math.abs(a - b) <= (eps || 1e-6) * Math.max(1, Math.abs(b)), a + ' vs ' + b);

function overlapFree(dash) {
  const cells = new Set();
  for (const v of dash.pages[0].visuals) {
    const l = v.layout;
    assert.ok(l.x >= 0 && l.x + l.w <= 12);
    for (let x = l.x; x < l.x + l.w; x++) for (let y = l.y; y < l.y + l.h; y++) { assert.ok(!cells.has(x + ':' + y), v.title); cells.add(x + ':' + y); }
  }
}

test('samples/sales-en.xlsx', () => {
  const wb = readSample('sales-en.xlsx');
  assert.deepEqual(wb.sheets, [{ name: 'Sales', rowCount: 2001, colCount: 11, hidden: false, rtl: false }]);
  const t = P.sheetToTable(wb, 'Sales');
  assert.equal(t.rows.length, 2000);
  assert.equal(t.headerRow, 0);
  assert.deepEqual(t.warnings, []);
  assert.equal(t.lang, 'en');
  assert.deepEqual(t.columns.map((c) => [c.name, c.type, c.role]), [
    ['Order ID', 'number', 'id'], ['Order Date', 'date', 'time'], ['Region', 'category', 'dimension'], ['Category', 'category', 'dimension'],
    ['Product', 'category', 'dimension'], ['Sales Rep', 'category', 'dimension'], ['Units', 'number', 'measure'], ['Unit Price', 'number', 'measure'],
    ['Discount', 'number', 'measure'], ['Sales', 'number', 'measure'], ['Profit', 'number', 'measure']]);
  assert.deepEqual(col(t, 'Sales').format, { kind: 'currency', decimals: 2, symbol: '$' });
  assert.deepEqual(col(t, 'Discount').format, { kind: 'percent', decimals: 0, symbol: '' });
  assert.deepEqual(col(t, 'Units').format, { kind: 'integer', decimals: 0, symbol: '' });
  assert.deepEqual([col(t, 'Region').distinct, col(t, 'Category').distinct, col(t, 'Product').distinct, col(t, 'Sales Rep').distinct], [5, 4, 20, 12]);
  const dates = values(t, 'Order Date');
  assert.ok(dates.every((d) => d % 86400000 === 0 && d >= ms(2023, 1, 1) && d <= ms(2024, 12, 31)), 'dates are UTC midnights in range');
  const dash = A.build(t);
  overlapFree(dash);
  assert.equal(dash.lang, 'en');
  assert.equal(dash.title, 'Sales');
  const m = E.createModel(t);
  const trend = m.query(dash.pages[0].visuals.find((v) => v.type === 'line'));
  assert.equal(trend.grain, 'month');
  assert.equal(trend.categories.length, 24);
  assert.deepEqual([trend.categories[0], trend.categories[23]], ['Jan 2023', 'Dec 2024']);
  near(trend.series[0].data.reduce((a, b) => a + b, 0), col(t, 'Sales').sum);
});

test('samples/sales-ar.xlsx: Arabic headers, title row, totals row, Arabic-Indic digits as text, RTL', () => {
  const wb = readSample('sales-ar.xlsx');
  assert.equal(wb.sheets[0].name, 'المبيعات');
  assert.equal(wb.sheets[0].rtl, true);
  const t = P.sheetToTable(wb, 'المبيعات');
  assert.equal(t.headerRow, 2);
  assert.equal(t.rows.length, expected['sales-ar'].rows);
  assert.deepEqual(t.warnings, ['warn.titleRows', 'warn.totalsExcluded']);
  assert.equal(t.lang, 'ar');
  assert.deepEqual(t.columns.map((c) => c.name), ['رقم الطلب', 'التاريخ', 'المنطقة', 'المدينة', 'الفئة', 'المنتج', 'المندوب', 'الكمية', 'سعر الوحدة', 'المبلغ']);
  assert.ok(t.columns.every((c) => c.lang === 'ar'));
  assert.deepEqual([col(t, 'رقم الطلب').role, col(t, 'التاريخ').role, col(t, 'المنطقة').role, col(t, 'الكمية').role], ['id', 'time', 'dimension', 'measure']);
  const qty = col(t, 'الكمية');
  assert.equal(qty.type, 'number');                                  // "١٢" stored as text became a number
  assert.equal(qty.sum, expected['sales-ar'].qtyTotal);               // and the totals row was not double counted
  near(col(t, 'المبلغ').sum, expected['sales-ar'].amtTotal);
  assert.deepEqual(col(t, 'المبلغ').format, { kind: 'currency', decimals: 3, symbol: 'ر.ع' });
  assert.ok(values(t, 'الكمية').every((v) => Number.isInteger(v)));
  const dash = A.build(t);
  overlapFree(dash);
  assert.equal(dash.lang, 'ar');
  const titles = dash.pages[0].visuals.map((v) => v.title);
  assert.ok(titles.includes('إجمالي المبلغ') && titles.includes('المبلغ حسب المنطقة') && titles.includes('عدد السجلات'), titles.join(' | '));
  const m = E.createModel(t);
  const byRegion = m.query(dash.pages[0].visuals.find((v) => v.title === 'المبلغ حسب المنطقة'));
  assert.equal(byRegion.categories.length, 6);
  assert.ok(byRegion.categories.includes('مسقط'));
  assert.match(m.query(dash.pages[0].visuals.find((v) => v.type === 'line')).categories[0], /يناير 2024/);
  assert.equal(XD.format.number(col(t, 'المبلغ').sum, col(t, 'المبلغ').format, 'ar').replace(/[‎‏]/g, '').endsWith(' ر.ع'), true);
});

test('samples/messy-mixed.xlsx: merged title, blank rows, currency text, text dates, two sheets', () => {
  const wb = readSample('messy-mixed.xlsx');
  assert.deepEqual(wb.sheets.map((s) => s.name), ['Data 2024', 'Targets - الأهداف']);
  assert.equal(P.bestSheet(wb), 'Data 2024');
  const t = P.sheetToTable(wb, 'Data 2024');
  assert.equal(t.headerRow, 3);
  assert.equal(t.rows.length, expected['messy-mixed'].rows);
  assert.deepEqual(t.columns.map((c) => c.name), ['Date', 'الفرع', 'Product', 'Amount (OMR)', 'الكمية', 'Status', 'Notes']);
  const detail = Object.fromEntries(t.warningDetails.map((w) => [w.key, w.params.n]));
  assert.deepEqual(detail, { 'warn.titleRows': 2, 'warn.totalsExcluded': 2, 'warn.blankRows': 3, 'warn.footerRows': 1 });
  const date = col(t, 'Date');
  assert.deepEqual([date.type, date.role, date.nulls], ['date', 'time', 0]);
  assert.equal(values(t, 'Date')[0], ms(2024, 1, 1));
  assert.equal(values(t, 'Date')[5], ms(2024, 1, 16));                // 16/01/2024 read as day/month
  assert.equal(date.max, ms(2024, 12, 26));
  const amt = col(t, 'Amount (OMR)');
  assert.deepEqual([amt.type, amt.role, amt.nulls], ['number', 'measure', 3]);      // three "N/A" cells
  assert.deepEqual(amt.format, { kind: 'currency', decimals: 3, symbol: 'OMR' });
  near(amt.sum, expected['messy-mixed'].total);
  assert.ok(amt.min < 0, 'parenthesised refunds are negative');
  assert.equal(col(t, 'الكمية').type, 'number');
  assert.ok(values(t, 'الكمية').every((v) => Number.isInteger(v)));
  assert.equal(col(t, 'الفرع').lang, 'ar');
  assert.equal(col(t, 'Product').lang, 'en');
  const dash = A.build(t);
  overlapFree(dash);
  const m = E.createModel(t);
  dash.pages[0].visuals.forEach((v) => assert.doesNotThrow(() => m.query(v)));
  const t2 = P.sheetToTable(wb, 'Targets - الأهداف');
  assert.deepEqual(t2.rows.length, 4);
  assert.deepEqual(t2.columns.map((c) => [c.name, c.type]), [['Branch / الفرع', 'category'], ['Target', 'number'], ['Manager', 'category']]);
  assert.equal(col(t2, 'Target').sum, 128500);
  assert.equal(A.build(t2).title, 'Targets - الأهداف');
});

test('samples/hr-ar.csv: Windows-1256 Arabic CSV', () => {
  const wb = readSample('hr-ar.csv');
  assert.deepEqual([wb.kind, wb.encoding, wb.delimiter], ['text', 'windows-1256', ',']);
  const t = P.sheetToTable(wb, wb.sheets[0].name);
  assert.equal(t.rows.length, 300);
  assert.equal(t.lang, 'ar');
  assert.deepEqual(t.columns.map((c) => [c.name, c.type, c.role]), [
    ['الرقم الوظيفي', 'number', 'id'], ['الاسم', 'category', 'dimension'], ['القسم', 'category', 'dimension'], ['المسمى الوظيفي', 'category', 'dimension'],
    ['الجنس', 'category', 'dimension'], ['تاريخ التعيين', 'date', 'time'], ['الراتب الأساسي', 'number', 'measure'], ['العمر', 'number', 'measure'], ['المحافظة', 'category', 'dimension']]);
  assert.deepEqual(new Set(values(t, 'الجنس')), new Set(['ذكر', 'أنثى']));
  assert.ok(values(t, 'الراتب الأساسي').every((v) => v >= 500 && v <= 3000 && v % 5 === 0));
  assert.ok(values(t, 'تاريخ التعيين').every((v) => v >= ms(2010, 1, 1) && v < ms(2025, 1, 1)));
  const dash = A.build(t);
  overlapFree(dash);
  assert.equal(dash.lang, 'ar');
  assert.ok(dash.pages[0].visuals.some((v) => v.title === 'متوسط العمر'), 'age is averaged');
  assert.ok(dash.slicers.some((s) => s.field === 'القسم'));
  const m = E.createModel(t);
  m.setFilter('s', { field: 'الجنس', kind: 'in', values: ['أنثى'] });
  assert.equal(m.filteredRowCount(), values(t, 'الجنس').filter((v) => v === 'أنثى').length);
});

test('samples/big.xlsx: 100k rows parse + dashboard queries (timings printed)', () => {
  const file = path.join(samplesDir, 'big.xlsx');
  const T = {};
  const step = (name, fn) => { const r = time(fn); T[name] = r.ms; return r.out; };
  const buf = fs.readFileSync(file);
  const wb = step('readWorkbook (unzip + XML)', () => P.readWorkbook(toArrayBuffer(buf), 'big.xlsx'));
  const t = step('sheetToTable (clean + infer)', () => P.sheetToTable(wb, 'Transactions'));
  assert.equal(t.rows.length, 100000);
  assert.equal(t.columns.length, 12);
  assert.deepEqual(t.warnings, []);
  assert.deepEqual(t.columns.map((c) => c.role), ['id', 'time', 'dimension', 'dimension', 'dimension', 'dimension', 'dimension', 'dimension', 'measure', 'measure', 'measure', 'measure']);
  assert.deepEqual([col(t, 'Region').distinct, col(t, 'Country').distinct, col(t, 'Category').distinct, col(t, 'Customer').distinct, col(t, 'Channel').distinct], [8, 25, 6, 5000, 3]);
  const dash = step('autodash.build', () => A.build(t));
  overlapFree(dash);
  const m = step('createModel', () => E.createModel(t));
  const visuals = dash.pages[0].visuals;
  const results = step('first render: ' + visuals.length + ' visuals (cold)', () => visuals.map((v) => m.query(v)));
  step('slicer lists (' + dash.slicers.length + ')', () => dash.slicers.forEach((s) => (s.kind === 'dateRange' ? m.fieldRange(s.field) : m.distinctValues(s.field))));
  step('cross-filter + re-render all', () => { m.setFilter('x', { field: 'Region', kind: 'in', values: ['North', 'Coastal'] }); visuals.forEach((v) => m.query(v)); });
  step('date range + re-render all', () => { m.setFilter('d', { field: 'Date', kind: 'range', min: ms(2022, 1, 1), max: ms(2022, 12, 31) }); visuals.forEach((v) => m.query(v)); });
  step('top 10 of 5,000 customers', () => m.query({ type: 'bar', dimension: 'Customer', measures: [{ field: 'Revenue', agg: 'sum' }], topN: 10 }));
  step('matrix Product x Country', () => m.query({ type: 'matrix', dimension: 'Product', series: 'Country', measures: [{ field: 'Revenue', agg: 'sum' }] }));
  step('table sorted by Revenue', () => m.query({ type: 'table' }, { sort: { column: 'Revenue', dir: 'desc' }, limit: 100 }));
  m.clearAll();
  console.log('\n  big.xlsx (' + (buf.length / 1048576).toFixed(1) + ' MB, 100,000 rows x 12 columns) timings (ms):');
  for (const [k, v] of Object.entries(T)) console.log('    ' + k.padEnd(40) + v.toFixed(1).padStart(9));
  const kpi = results[0];
  near(kpi.total[0], col(t, visuals[0].measures[0].field).sum, 1e-9);
  const trend = results[visuals.findIndex((v) => v.type === 'line')];
  assert.equal(trend.grain, 'month');
  assert.equal(trend.categories.length, 48);
  assert.ok(T['sheetToTable (clean + infer)'] < 5000, 'sheetToTable ' + T['sheetToTable (clean + infer)']);
  assert.ok(T['cross-filter + re-render all'] < 1500);
  assert.ok(T['date range + re-render all'] < 1500);
});

test('parsing pipeline at 200k rows x 30 columns (no file I/O)', () => {
  const N = 200000;
  const header = ['Date'].concat(Array.from({ length: 9 }, (_, i) => 'Dim ' + (i + 1)), Array.from({ length: 16 }, (_, i) => 'Measure ' + (i + 1)), ['Text Amt 1', 'Text Amt 2', 'Text Date', 'Code']);
  const aoa = new Array(N + 1);
  aoa[0] = header;
  const cards = [4, 8, 20, 50, 200, 1000, 3, 12, 6];
  const labels = cards.map((k, c) => Array.from({ length: k }, (_, i) => 'D' + c + '-' + i));
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const start = ms(2020, 1, 1);
  for (let i = 0; i < N; i++) {
    const r = new Array(30);
    r[0] = new Date(start + Math.floor(rnd() * 1500) * 86400000);
    for (let c = 0; c < 9; c++) r[1 + c] = labels[c][Math.floor(rnd() * cards[c])];
    for (let c = 0; c < 16; c++) r[10 + c] = Math.round(rnd() * 100000) / 100;
    r[26] = '1,' + String(100 + (i % 900)) + '.50';
    r[27] = 'ر.ع ' + (i % 5000);
    r[28] = String(1 + (i % 28)).padStart(2, '0') + '/' + String(1 + (i % 12)).padStart(2, '0') + '/2023';
    r[29] = 'A' + (i % 300);
    aoa[i + 1] = r;
  }
  const r = time(() => P.tableFromRows(aoa, 'Synthetic'));
  const t = r.out;
  console.log('\n  tableFromRows 200,000 rows x 30 columns (4 text-typed columns): ' + r.ms.toFixed(0) + ' ms');
  assert.equal(t.rows.length, N);
  assert.equal(t.columns.length, 30);
  assert.equal(t.columns.filter((c) => c.type === 'number').length, 18);
  assert.equal(t.columns.filter((c) => c.type === 'date').length, 2);
  let expectedSum = 0;
  for (let i = 0; i < N; i++) expectedSum += 1100 + (i % 900) + 0.5;
  assert.equal(col(t, 'Text Amt 1').sum, expectedSum);
  assert.deepEqual(col(t, 'Text Amt 2').format, { kind: 'currency', decimals: 0, symbol: 'ر.ع' });
  assert.equal(t.rows[0][28], ms(2023, 1, 1));
  assert.ok(r.ms < 15000, 'tableFromRows took ' + r.ms.toFixed(0) + 'ms');
});
