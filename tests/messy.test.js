'use strict';
// Messy real-world sheets: layouts and value shapes that used to produce wrong numbers.
const test = require('node:test');
const assert = require('node:assert/strict');
const { XD, table, csv, encode1256, col, values, ms, dcell } = require('./helper.js');
const P = XD.parse, A = XD.autodash, E = XD.engine, F = XD.format;

const REGIONS = ['Muscat', 'Salalah', 'Sohar', 'Nizwa'];
const warn = (t, key) => t.warningDetails.find((w) => w.key === key);
const warnFor = (t, key, column) => t.warningDetails.find((w) => w.key === key && w.params.col === column);
const names = (t) => t.columns.map((c) => c.name);
const sumBy = (t, dim, measure) => {
  const r = E.createModel(t).query({ type: 'bar', dimension: dim, measures: [{ field: measure, agg: 'sum' }], sort: { by: 'label', dir: 'asc' } });
  return Object.fromEntries(r.categories.map((c, i) => [c, r.series[0].data[i]]));
};

/* ---------------------------------------------------------------- totals */

test('subtotal rows per group and page totals are dropped once their numbers add up', () => {
  const rows = [['Region', 'Product', 'Amount']];
  let all = 0;
  for (const rg of REGIONS) {
    let sub = 0;
    for (let i = 0; i < 5; i++) { const a = 10 * (i + 1) + rg.length; sub += a; all += a; rows.push([rg, 'P' + i, a]); }
    rows.push([rg + ' Total', null, sub]);
  }
  rows.push(['Grand Total', null, all]);
  const t = table(rows);
  assert.equal(t.rows.length, 20);
  assert.equal(col(t, 'Amount').sum, all);
  assert.equal(col(t, 'Region').distinct, 4);
  assert.deepEqual(warn(t, 'warn.totalsExcluded').params, { n: 5 });

  // Arabic labels, in the first or the second column
  const ar = [['المنطقة', 'المنتج', 'المبلغ']];
  let arAll = 0;
  ['مسقط', 'صلالة', 'صحار'].forEach((rg, k) => {
    let sub = 0;
    for (let i = 0; i < 5; i++) { const a = 10 * (i + 1) + k; sub += a; arAll += a; ar.push([rg, 'م' + i, a]); }
    ar.push(k === 0 ? ['إجمالي ' + rg, null, sub] : k === 1 ? [null, 'المجموع الفرعي', sub] : [rg, 'الإجمالي', sub]);
  });
  ar.push(['الإجمالي العام', null, arAll]);
  const ta = table(ar);
  assert.equal(ta.rows.length, 15);
  assert.equal(col(ta, 'المبلغ').sum, arAll);
  assert.deepEqual(Object.keys(sumBy(ta, 'المنطقة', 'المبلغ')).sort(), ['صحار', 'صلالة', 'مسقط']);

  // a printed report: header repeated on every page, each page closed by "Page Total"
  const pages = [];
  let total = 0;
  for (let p = 0; p < 3; p++) {
    pages.push(['Date', 'Region', 'Amount']);
    let ps = 0;
    for (let i = 0; i < 10; i++) { const a = p * 10 + i + 1; total += a; ps += a; pages.push([dcell(2024, 1, 1 + p * 10 + i, 'dd/mm/yyyy'), REGIONS[i % 4], a]); }
    pages.push(['Page Total', null, ps]);
    pages.push([]);
  }
  pages.push(['Grand Total', null, total]);
  const tp = table(pages);
  assert.equal(tp.rows.length, 30);
  assert.equal(col(tp, 'Amount').sum, total);
  assert.equal(col(tp, 'Date').nulls, 0);
  assert.equal(warn(tp, 'warn.totalsExcluded').params.n, 4);
  assert.equal(warn(tp, 'warn.repeatedHeader').params.n, 2);

  // numbers stored as text (CSV) are added up the same way
  let text = 'Region,Product,Amount\n', csvAll = 0;
  for (const rg of REGIONS) {
    let sub = 0;
    for (let i = 0; i < 5; i++) { const a = 10.25 * (i + 1); sub += a; csvAll += a; text += `${rg},P${i},"${a.toFixed(2)}"\n`; }
    text += `${rg} Total,,${sub.toFixed(2)}\n`;
  }
  const tc = csv(text + `Grand Total,,${csvAll.toFixed(2)}\n`).table;
  assert.equal(tc.rows.length, 20);
  assert.equal(col(tc, 'Amount').sum, csvAll);
});

test('a record whose name merely starts with "Total" is kept; real totals in the same shape are not', () => {
  const rows = [['Customer', 'City', 'Amount']];
  ['Acme', 'Bahwan', 'Omantel', 'OQ', 'Shell Oman', 'Total Energies'].forEach((c, i) => rows.push([c, REGIONS[i % 4], 100 * (i + 1)]));
  const t = table(rows);
  assert.equal(t.rows.length, 6);
  assert.equal(col(t, 'Amount').sum, 2100);
  assert.ok(values(t, 'Customer').includes('Total Energies'));
  assert.equal(warn(t, 'warn.totalsExcluded'), undefined);

  const mixed = table([['Account', 'Amount'], ['Cash', 100], ['Receivables', 200], ['Inventory', 300], ['Total Assets', 400], ['Payables', 500], ['Loans', 600], ['Total Liabilities', 700], ['Net Assets', 800]]);
  assert.equal(mixed.rows.length, 8, 'labels that do not add up are data');

  const sheet = table([['Account', 'Amount'], ['Cash', 100], ['Receivables', 200], ['Inventory', 300], ['Total Assets', 600], ['Payables', 150], ['Loans', 250], ['Total Liabilities', 400], ['Net Assets', 200]]);
  assert.deepEqual(values(sheet, 'Account'), ['Cash', 'Receivables', 'Inventory', 'Payables', 'Loans', 'Net Assets']);
  assert.equal(warn(sheet, 'warn.totalsExcluded').params.n, 2);
});

test('an invoice footer (Subtotal / VAT / Total) is not counted as items', () => {
  const rows = [['Customer:', 'ACME'], ['Date:', '2024-01-01'], ['Ref:', 'X-1'], [], ['Item', 'Qty', 'Price', 'Total']];
  for (let i = 0; i < 8; i++) rows.push(['It' + i, i + 1, 2.5, (i + 1) * 2.5]);
  rows.push([null, null, 'Subtotal', 90]); rows.push([null, null, 'VAT 5%', 4.5]); rows.push([null, null, 'Total', 94.5]);
  const t = table(rows);
  assert.equal(t.headerRow, 4);
  assert.equal(t.rows.length, 8);
  assert.equal(col(t, 'Total').sum, 90);
  assert.equal(col(t, 'Price').type, 'number');
});

/* ---------------------------------------------------------------- headers */

test('header rows made of periods, years or day numbers are headers', () => {
  const body = (label, n) => { const out = []; for (let i = 0; i < 6; i++) out.push([label + i].concat(Array.from({ length: n }, (_, k) => k + 1))); return out; };
  const cases = [
    ['Region', 'Jan-24', 'Feb-24', 'Mar-24', 'Apr-24', 'May-24', 'Jun-24'],
    ['Region', 'Q1 2024', 'Q2 2024', 'Q3 2024', 'Q4 2024'],
    ['البند', 'يناير 2024', 'فبراير 2024', 'مارس 2024'],
    ['Item', '01/2024', '02/2024', '03/2024'],
    ['Region', 2021, 2022, 2023, 2024]
  ];
  for (const header of cases) {
    const t = table([header].concat(body('R', header.length - 1)));
    assert.equal(t.headerRow, 0, header.join('|'));
    assert.deepEqual(names(t), header.map(String));
    assert.equal(t.rows.length, 6);
    assert.equal(t.columns.filter((c) => c.role === 'measure').length, header.length - 1, header.join('|'));
    assert.equal(warn(t, 'warn.noHeader'), undefined);
  }
  // month dates as headers
  const md = table([['Region', dcell(2024, 1, 1, 'mmm-yy'), dcell(2024, 2, 1, 'mmm-yy')], ['R0', 1, 2], ['R1', 3, 4], ['R2', 5, 6]]);
  assert.deepEqual(names(md), ['Region', '2024-01-01', '2024-02-01']);
  assert.equal(md.rows.length, 3);

  // attendance sheet: day numbers over P / A marks
  const att = [['Name', 'Dept', '1', '2', '3', '4', '5', '6', '7']];
  for (let i = 0; i < 6; i++) att.push(['n' + i, 'D' + (i % 2), 'P', 'A', 'P', 'P', 'A', 'P', 'P']);
  const ta = table(att);
  assert.equal(ta.headerRow, 0);
  assert.deepEqual(names(ta), ['Name', 'Dept', '1', '2', '3', '4', '5', '6', '7']);
  assert.equal(ta.rows.length, 6);

  // 1, 2, 3 as text or as numbers over amounts
  for (const header of [['Name', '1', '2', '3'], ['Name', 1, 2, 3]]) {
    const rows = [header];
    for (let i = 0; i < 8; i++) rows.push(['n' + i, i + 5, i * 2, i * 3]);
    const t = table(rows);
    assert.equal(t.headerRow, 0);
    assert.equal(t.rows.length, 8);
    assert.equal(col(t, '2').sum, 56);
  }
});

test('a sheet without a header keeps its first record, also when the row holds a date or a number', () => {
  const rows = [];
  for (let i = 0; i < 12; i++) rows.push([REGIONS[i % 4], dcell(2024, 1, 1 + i, 'dd/mm/yyyy'), 100 + i]);
  const t = table(rows);
  assert.equal(t.headerRow, -1);
  assert.equal(t.rows.length, 12);
  assert.ok(t.warnings.includes('warn.noHeader'));
  assert.deepEqual(names(t), ['Column 1', 'Column 2', 'Column 3']);
  assert.equal(col(t, 'Column 2').type, 'date');
  assert.equal(col(t, 'Column 2').min, ms(2024, 1, 1));

  const four = [];
  for (let i = 0; i < 12; i++) four.push([REGIONS[i % 4], 'P' + i, dcell(2024, 1, 1 + i, 'dd/mm/yyyy'), 100 + i]);
  assert.equal(table(four).rows.length, 12);

  const noDate = [];
  for (let i = 0; i < 12; i++) noDate.push([REGIONS[i % 4], 100 + i, 5.5 * i]);
  const tn = table(noDate);
  assert.equal(tn.headerRow, -1);
  assert.equal(tn.rows.length, 12);

  // the last row of such a sheet is not a header either
  assert.equal(table([['Muscat', 500, 'x']]).rows.length, 1);
});

test('a two-row header whose second row is years is joined, not summed into the data', () => {
  const rows = [['Region', 'Sales', null, 'Cost', null], [null, 2023, 2024, 2023, 2024]];
  for (let i = 0; i < 12; i++) rows.push([REGIONS[i % 4], 10 + i, 20 + i, 5 + i, 6 + i]);
  const t = table(rows, { merges: ['B1:C1', 'D1:E1', 'A1:A2'] });
  assert.equal(t.headerRow, 1);
  assert.deepEqual(names(t), ['Region', 'Sales 2023', 'Sales 2024', 'Cost 2023', 'Cost 2024']);
  assert.equal(t.rows.length, 12);
  assert.equal(col(t, 'Sales 2023').sum, 186);
  assert.equal(col(t, 'Sales 2023').max, 21);
  assert.equal(col(t, 'Region').nulls, 0);
  // period strings as the second row
  const q = [['Region', 'Sales', null, 'Cost', null], [null, 'Jan-24', 'Feb-24', 'Jan-24', 'Feb-24']];
  for (let i = 0; i < 6; i++) q.push([REGIONS[i % 4], 1, 2, 3, 4]);
  assert.deepEqual(names(table(q, { merges: ['B1:C1', 'D1:E1'] })), ['Region', 'Sales Jan-24', 'Sales Feb-24', 'Cost Jan-24', 'Cost Feb-24']);
  // a first data row of years under a plain header stays data
  const plain = table([['Region', 'Start', 'End'], ['A', 2020, 2024], ['B', 2021, 2023], ['C', 2019, 2022]]);
  assert.equal(plain.rows.length, 3);
});

test('a second table stacked on the sheet is left out and reported; the first one is never thrown away', () => {
  const rows = [['Region', 'Amount']];
  for (let i = 0; i < 10; i++) rows.push([REGIONS[i % 4], 10]);
  rows.push([]); rows.push(['Product', 'Qty']);
  for (let i = 0; i < 4; i++) rows.push(['P' + i, 1000]);
  const t = table(rows);
  assert.equal(t.rows.length, 10);
  assert.equal(col(t, 'Amount').sum, 100);
  assert.ok(!values(t, 'Region').includes('Product'));
  assert.deepEqual(warn(t, 'warn.otherTable').params, { row: 13, n: 5 });
  assert.match(P.warningText(warn(t, 'warn.otherTable'), 'en'), /row 13/);
  // the user can still pick it with the header-row override
  const second = table(rows, { parse: { headerRow: 12 } });
  assert.deepEqual(names(second), ['Product', 'Qty']);
  assert.equal(col(second, 'Qty').sum, 4000);

  const small = table([['Region', 'Amount'], ['A', 1], ['B', 2], ['C', 3], [], [], ['Product', 'Qty', 'Price'], ['P1', 5, 2], ['P2', 6, 3]]);
  assert.equal(small.headerRow, 0);
  assert.deepEqual(names(small), ['Region', 'Amount']);
  assert.equal(small.rows.length, 3);
  assert.equal(warn(small, 'warn.otherTable').params.row, 7);

  // a row of the same table that happens to be all text is not a new table
  const same = [['Region', 'Amount']];
  for (let i = 0; i < 8; i++) rows.length && same.push([REGIONS[i % 4], 10]);
  same.push([]); same.push(['Muscat', 'pending']); same.push(['Sohar', 5]);
  const ts = table(same);
  assert.equal(ts.rows.length, 10);
  assert.equal(warn(ts, 'warn.otherTable'), undefined);
});

test('title blocks above the header still lose to the real header', () => {
  const gov = [['سلطنة عمان', null, null, null, 'Sultanate of Oman'], ['وزارة التجارة', null, null, null, 'Ministry of Commerce'], ['تقرير المبيعات الشهري', null, 'الفترة:', 'يناير 2024', null], [], ['م', 'المحافظة', 'المنتج', 'الكمية', 'المبلغ (ر.ع)']];
  let s = 0;
  for (let i = 0; i < 25; i++) { s += 10.5 * i; gov.push([i + 1, ['مسقط', 'ظفار', 'الباطنة'][i % 3], 'منتج ' + (i % 4), i + 2, 10.5 * i]); }
  gov.push(['الإجمالي', null, null, 350, s]); gov.push([]); gov.push(['ملاحظة: الأرقام أولية']); gov.push(['أعدّه: فلان', null, null, 'التوقيع:']);
  const t = table(gov);
  assert.equal(t.headerRow, 4);
  assert.equal(t.rows.length, 25);
  assert.equal(col(t, 'المبلغ (ر.ع)').sum, s);
  assert.equal(col(t, 'المحافظة').nulls, 0);
  assert.equal(warn(t, 'warn.footerRows').params.n, 2);
  assert.equal(warn(t, 'warn.titleRows').params.n, 3);
  assert.equal(warn(t, 'warn.otherTable'), undefined);

  const kv = [['Invoice No:', 1234], ['Date:', new Date(Date.UTC(2024, 0, 5))], ['Customer:', 'ACME'], [], ['Item', 'Qty', 'Price', 'Total']];
  for (let i = 0; i < 8; i++) kv.push(['It' + i, i + 1, 2.5, (i + 1) * 2.5]);
  const tk = P.tableFromRows(kv, 'S');
  assert.equal(tk.headerRow, 4);
  assert.equal(tk.rows.length, 8);
});

/* ---------------------------------------------------------------- rows */

test('merged or outline-style group labels are filled down', () => {
  const rows = [['Region', 'Product', 'Amount']];
  for (const rg of REGIONS) for (let i = 0; i < 5; i++) rows.push([i === 0 ? rg : null, 'P' + i, 10 * (i + 1)]);
  for (const opts of [undefined, { merges: ['A2:A6', 'A7:A11', 'A12:A16', 'A17:A21'] }]) {
    const t = table(rows, opts);
    assert.equal(col(t, 'Region').nulls, 0);
    assert.deepEqual(sumBy(t, 'Region', 'Amount'), { Muscat: 150, Nizwa: 150, Salalah: 150, Sohar: 150 });
    assert.deepEqual(warn(t, 'warn.filledDown').params, { col: 'Region', n: 16 });
  }
  // two outline levels behind a serial-number column
  const two = [['No', 'Region', 'City', 'Product', 'Amount']];
  let k = 1;
  for (const rg of ['North', 'South']) for (const ct of ['A', 'B']) for (let i = 0; i < 3; i++) two.push([k++, ct === 'A' && i === 0 ? rg : null, i === 0 ? rg[0] + ct : null, 'P' + i, 10]);
  const t2 = table(two);
  assert.equal(col(t2, 'Region').nulls, 0);
  assert.equal(col(t2, 'City').nulls, 0);
  assert.deepEqual(sumBy(t2, 'City', 'Amount'), { NA: 30, NB: 30, SA: 30, SB: 30 });
  // a merged label in a later column is filled too; a merged amount is not copied
  const later = [['Item', 'Owner', 'Budget'], ['a', 'Ali', 100], ['b', null, null], ['c', null, null], ['d', 'Sara', 50]];
  const tl = table(later, { merges: ['B2:B4', 'C2:C4'] });
  assert.deepEqual(values(tl, 'Owner'), ['Ali', 'Ali', 'Ali', 'Sara']);
  assert.equal(col(tl, 'Budget').sum, 150);
  // ordinary gaps are left alone
  const sparse = [['Name', 'Manager', 'Amount']];
  for (let i = 0; i < 20; i++) sparse.push(['n' + i, i % 2 === 0 ? 'm' + i : null, 10]);
  assert.equal(col(table(sparse), 'Manager').nulls, 10);
  const notes = [['Notes', 'Product', 'Amount']];
  for (let i = 0; i < 20; i++) notes.push([i % 2 === 0 ? 'note ' + i : null, 'P' + i, 10]);
  assert.equal(col(table(notes), 'Notes').nulls, 10);
});

test('signature rows and group title rows are not records', () => {
  const rows = [['Region', 'Product', 'Qty', 'Amount']];
  for (let i = 0; i < 10; i++) rows.push([REGIONS[i % 4], 'P' + (i % 3), i, 10 * i]);
  const signed = table(rows.concat([[], ['Prepared by: Ali', null, null, 'Approved by: Sara']]));
  assert.equal(signed.rows.length, 10);
  assert.equal(col(signed, 'Amount').nulls, 0);
  assert.equal(warn(signed, 'warn.footerRows').params.n, 1);
  assert.equal(warn(signed, 'warn.invalidValues'), undefined);
  // without a blank row in between, a text-only row is data
  const attached = table(rows.concat([['Muscat', 'P9: special', null, null]]));
  assert.equal(attached.rows.length, 11);

  const grouped = [['Item', 'Qty', 'Amount']];
  for (const g of ['Fruits', 'Vegetables', 'Dairy']) { grouped.push([g]); for (let i = 0; i < 4; i++) grouped.push([g[0] + i, i + 1, 10 * (i + 1)]); }
  const t = table(grouped);
  assert.equal(t.rows.length, 12);
  assert.ok(!values(t, 'Item').includes('Fruits'));
  assert.deepEqual(names(t), ['Item', 'Qty', 'Amount', 'Group']);
  assert.equal(col(t, 'Group').derived, true);
  assert.deepEqual(sumBy(t, 'Group', 'Amount'), { Dairy: 100, Fruits: 100, Vegetables: 100 });
  assert.deepEqual(warn(t, 'warn.groupRows').params, { n: 3, col: 'Group' });
  assert.equal(P.headerSignature(t), 'item|qty|amount');
  // one lone label is not a group structure
  const one = [['Item', 'Qty', 'Amount'], ['a', 1, 2], ['orphan'], ['b', 3, 4], ['c', 5, 6]];
  assert.equal(table(one).rows.length, 4);
});

/* ---------------------------------------------------------------- column types */

test('amounts that happen to fall between 1950 and 2100 stay amounts', () => {
  const rows = [['Branch', 'Bonus', 'Target', 'Allowance', 'العلاوة']];
  for (let i = 0; i < 20; i++) rows.push([REGIONS[i % 4], 2000 + (i % 5) * 10, 1950 + (i % 7) * 20, 1990 + i, 2001 + i]);
  const t = table(rows);
  for (const name of ['Bonus', 'Target', 'Allowance', 'العلاوة']) {
    assert.equal(col(t, name).type, 'number', name);
    assert.equal(col(t, name).role, 'measure', name);
  }
  assert.equal(col(t, 'Bonus').sum, 40400);
  const d = A.build(t);
  assert.ok(!d.slicers.some((s) => s.kind === 'dateRange'));
  assert.ok(d.pages[0].visuals.some((v) => v.type === 'kpi' && v.measures[0].field === 'Bonus'));
  // real year columns are still recognised, by name or by their values
  const years = [['Dept', 'Year', 'Founded', 'Y', 'Sales']];
  for (let i = 0; i < 30; i++) years.push([REGIONS[i % 4], 2015 + (i % 8), 1960 + (i % 9) * 5, 2018 + (i % 6), 100 + i * 3.5]);
  const ty = table(years);
  for (const name of ['Year', 'Founded', 'Y']) { assert.equal(col(ty, name).type, 'date', name); assert.equal(col(ty, name).grain, 'year', name); }
  assert.equal(col(ty, 'Sales').type, 'number');
});

test('a Hijri year column is an ordered label, never a sum', () => {
  const rows = [['السنة الهجرية', 'القسم', 'المبلغ']];
  for (let i = 0; i < 20; i++) rows.push([1445 - (i % 6), REGIONS[i % 4], 10 + i]);
  const t = table(rows), c = col(t, 'السنة الهجرية');
  assert.equal(c.type, 'category');
  assert.equal(c.role, 'dimension');
  assert.equal(c.sum, undefined);
  assert.deepEqual(c.order, ['1440', '1441', '1442', '1443', '1444', '1445']);
  assert.equal(values(t, 'السنة الهجرية')[0], '1445');
  const d = A.build(t);
  assert.ok(!d.pages[0].visuals.some((v) => v.measures.some((m) => m.field === 'السنة الهجرية')));
  assert.ok(d.pages[0].visuals.some((v) => v.dimension === 'السنة الهجرية'));
});

test('dates stored as plain numbers: serials under a date header, YYYYMMDD and YYYYMM', () => {
  const serials = [['Date', 'Amount']];
  for (let i = 0; i < 12; i++) serials.push([45292 + i * 3, 10 + i]);
  const ts = table(serials);
  assert.equal(col(ts, 'Date').type, 'date');
  assert.equal(col(ts, 'Date').min, ms(2024, 1, 1));
  assert.equal(col(ts, 'Date').max, ms(2024, 2, 3));
  assert.deepEqual(warn(ts, 'warn.numericDate').params, { col: 'Date' });
  assert.ok(A.build(ts).pages[0].visuals.some((v) => v.type === 'line' && v.dimension === 'Date'));

  const ymd = [['Posting Date', 'Amount']];
  for (let i = 0; i < 20; i++) ymd.push([20240101 + i, 5 + i]);
  const ty = table(ymd);
  assert.equal(col(ty, 'Posting Date').type, 'date');
  assert.equal(col(ty, 'Posting Date').role, 'time');
  assert.equal(values(ty, 'Posting Date')[19], ms(2024, 1, 20));

  const ym = [['City', 'Period', 'Qty']];
  for (let i = 0; i < 40; i++) ym.push([REGIONS[i % 4], 202401 + (i % 12), 1 + (i % 5)]);
  const tm = table(ym);
  assert.equal(col(tm, 'Period').type, 'date');
  assert.equal(col(tm, 'Period').grain, 'month');
  assert.equal(col(tm, 'Period').max, ms(2024, 12, 1));
  // not dates: an amount in the same range, an id, an impossible month
  const no = [['Amount', 'Ref No', 'Code']];
  for (let i = 0; i < 12; i++) no.push([45292 + i * 3, 20240101 + i, 202413 + i]);
  const tn = table(no);
  assert.equal(col(tn, 'Amount').type, 'number');
  assert.equal(col(tn, 'Ref No').role, 'id');
  assert.equal(col(tn, 'Code').type, 'number');
});

test('identifier numbers are not measures: unique same-length numbers, invoice / account style names', () => {
  const rows = [['Name', 'Civil', 'PO', 'Invoice', 'Emp', 'Salary']];
  for (let i = 0; i < 30; i++) rows.push(['n' + (i % 7), 10203040 + i * 977, 450000 + i * 3, 2024001 + i, 1001 + i * 2, 500 + (i * 37) % 300]);
  const t = table(rows);
  for (const name of ['Civil', 'PO', 'Invoice', 'Emp']) {
    assert.equal(col(t, name).role, 'id', name);
    assert.equal(col(t, name).format.grouping, false, name);
  }
  assert.equal(col(t, 'Salary').role, 'measure');
  const kpis = A.build(t).pages[0].visuals.filter((v) => v.type === 'kpi').map((v) => v.measures[0].field);
  assert.ok(kpis.includes('Salary'));
  assert.ok(!kpis.some((f) => ['Civil', 'PO', 'Invoice', 'Emp'].includes(f)));
  // a crosstab of large amounts is not a set of identifiers
  const big = [['Name', 'Jan', 'Feb']];
  for (let i = 0; i < 12; i++) big.push(['n' + i, 1000000 + i * 7919, 2000000 + i * 104729]);
  const tb = table(big);
  assert.equal(col(tb, 'Jan').role, 'measure');
  assert.equal(col(tb, 'Feb').role, 'measure');
});

test('percentages typed as 0-100 under a "%" header become real percentages and are averaged', () => {
  const rows = [['Dept', 'Completion %', 'Margin', 'VAT 5%', 'نسبة الإنجاز ٪']];
  for (let i = 0; i < 12; i++) rows.push([REGIONS[i % 4], 50 + i * 4, { t: 'n', v: 0.1 + i / 100, z: '0%' }, 4.5 + i, 10 + i * 2.5]);
  const t = table(rows), c = col(t, 'Completion %');
  assert.deepEqual(c.format, { kind: 'percent', decimals: 0, symbol: '' });
  assert.equal(values(t, 'Completion %')[0], 0.5);
  assert.equal(c.max, 0.94);
  assert.ok(Math.abs(c.sum - 8.64) < 1e-9);
  assert.equal(col(t, 'نسبة الإنجاز ٪').format.kind, 'percent');
  assert.equal(values(t, 'نسبة الإنجاز ٪')[2], 0.15);
  assert.equal(col(t, 'VAT 5%').format.kind, 'number', 'a rate named in the header is not a percent column');
  assert.equal(values(t, 'VAT 5%')[0], 4.5);
  const d = A.build(t);
  for (const v of d.pages[0].visuals) for (const m of v.measures) if (m.field === 'Completion %') assert.equal(m.agg, 'avg', v.title);
  const kpi = d.pages[0].visuals.find((v) => v.type === 'kpi' && v.measures[0].field === 'Completion %');
  assert.equal(kpi.title, 'Average Completion %');
  assert.equal(F.number(E.createModel(t).query(kpi).total[0], c.format, 'en'), '72%');
  // percent sign in the header, plain numbers that are not percentages of anything, are averaged at least
  assert.equal(A.build(table([['K', 'Odd %'], ['a', 5000], ['b', 7000], ['c', 9000]])).pages[0].visuals[0].measures[0].agg, 'avg');
});

test('a numeric column with repeated placeholder notes is still a number, and says what it dropped', () => {
  const rows = [['Item', 'Qty', 'When']];
  for (let i = 0; i < 40; i++) rows.push(['i' + (i % 5), i % 5 === 4 ? 'pending' : i, i % 4 === 3 ? 'TBD' : `2024-01-${String(1 + (i % 28)).padStart(2, '0')}`]);
  const t = table(rows);
  assert.equal(col(t, 'Qty').type, 'number');
  assert.equal(col(t, 'Qty').nulls, 8);
  assert.equal(col(t, 'Qty').sum, 608);
  assert.deepEqual(warnFor(t, 'warn.invalidValues', 'Qty').params, { col: 'Qty', n: 8, type: 'number' });
  assert.equal(col(t, 'When').type, 'date');
  assert.equal(warnFor(t, 'warn.invalidValues', 'When').params.n, 10);
  assert.ok(A.build(t).pages[0].visuals.some((v) => v.type === 'kpi' && v.title === 'Total Qty'));
  // real mixed content stays text, with a note that names the column
  const mixed = [['Item', 'Size']];
  for (let i = 0; i < 20; i++) mixed.push(['i' + i, i < 13 ? i : 'size ' + i]);
  const tm = table(mixed);
  assert.notEqual(col(tm, 'Size').type, 'number');
  assert.deepEqual(warn(tm, 'warn.keptAsText').params, { col: 'Size', n: 7, type: 'number' });
  assert.match(P.warningText(warn(tm, 'warn.keptAsText'), 'en'), /"Size"/);
  assert.match(P.warningText(warn(tm, 'warn.keptAsText'), 'ar'), /أرقام/);
  // a few grade letters among numbers are values, not placeholders
  const grades = [['Student', 'Grade']];
  for (let i = 0; i < 20; i++) grades.push(['s' + i, i % 3 === 0 ? 'A' : 1 + (i % 3)]);
  assert.notEqual(col(table(grades), 'Grade').type, 'number');
});

test('type inference looks at the whole column, not at the first 300 strings', () => {
  let text = 'Region,Amount,When\n', expected = 0;
  for (let i = 0; i < 10000; i++) {
    if (i >= 350) expected += i;
    text += `${REGIONS[i % 4]},${i < 350 ? 'TBC' : i},${i < 350 ? 'unknown' : '2024-01-' + String(1 + (i % 28)).padStart(2, '0')}\n`;
  }
  const t = csv(text).table;
  assert.equal(col(t, 'Amount').type, 'number');
  assert.equal(col(t, 'Amount').sum, expected);
  assert.equal(col(t, 'Amount').nulls, 350);
  assert.equal(warnFor(t, 'warn.invalidValues', 'Amount').params.n, 350);
  assert.equal(col(t, 'When').type, 'date');
  assert.equal(col(t, 'When').nulls, 350);
});

test('one category, however it was typed: case, spaces, hidden marks, tatweel, diacritics, letter forms', () => {
  const en = table([['Region', 'Amount'], ['Muscat', 10], ['muscat', 10], ['MUSCAT', 10], [' Muscat', 10], ['Muscat ', 10], ['Muscat ', 10],
    ['Al  Batinah', 5], ['Al Batinah', 5], ['Al Batinah', 5], ['Al Batinah\n', 5], ['Al\tBatinah', 5]]);
  assert.deepEqual(sumBy(en, 'Region', 'Amount'), { 'Al Batinah': 25, Muscat: 60 });
  assert.equal(col(en, 'Region').distinct, 2);
  assert.equal(warn(en, 'warn.mergedSpellings').params.col, 'Region');

  const ar = table([['المحافظة', 'المبلغ'], ['مسقط', 10], ['مســقط', 10], ['مسقط‏', 10], ['الداخلية', 10], ['الداخليه', 10], ['الداخلية', 10],
    ['أحمد', 1], ['احمد', 1], ['أحمد', 1], ['مصطفى', 1], ['مصطفي', 1], ['مصطفى', 1], ['مُحَمَّد', 1], ['محمد', 1], ['محمد', 1], ['ك', 3], ['ک', 3], ['علي', 4], ['علی', 4]]);
  assert.deepEqual(sumBy(ar, 'المحافظة', 'المبلغ'), { 'أحمد': 3, 'الداخلية': 30, 'علي': 8, 'ك': 6, 'محمد': 3, 'مسقط': 30, 'مصطفى': 3 });
  const members = E.createModel(ar).distinctValues('المحافظة').map((d) => d.value);
  assert.equal(members.length, 7, 'slicers list each member once');
  assert.equal(warn(ar, 'warn.mergedSpellings').params.n, 8, 'eight spellings differ from the one shown');
  // identifiers and free text are left exactly as typed
  const ids = [['Code', 'V']];
  for (let i = 0; i < 30; i++) ids.push([(i % 2 ? 'ab' : 'AB') + '-' + Math.floor(i / 2), i]);
  assert.equal(col(table(ids), 'Code').distinct, 30);
});

test('one decimal mark per column: "1.250" next to "12,5" is 1250', () => {
  const t = table([['Item', 'Preis'], ['a', '1.234,56'], ['b', '12,50'], ['c', '0,75'], ['d', '1.250'], ['e', '250'], ['f', '3,5'], ['g', '2.000']]);
  assert.deepEqual(values(t, 'Preis'), [1234.56, 12.5, 0.75, 1250, 250, 3.5, 2000]);
  assert.equal(warn(t, 'warn.ambiguousNumbers'), undefined);
  // semicolon CSV in Windows-1256
  const text = 'المنطقة;المنتج;المبلغ;التاريخ\r\nمسقط;قهوة;1.250,500;05/01/2024\r\nصلالة;شاي;300,250;15/01/2024\r\nمسقط;شاي;12,5;25/01/2024\r\nصحار;قهوة;7;01/02/2024\r\n';
  const r = csv(text, 'data.csv', encode1256);
  assert.deepEqual(values(r.table, 'المبلغ'), [1250.5, 300.25, 12.5, 7]);
  assert.equal(col(r.table, 'المبلغ').sum, 1570.25);
  // only ambiguous cells: a semicolon file means decimal commas (and says so); a comma file means thousands
  const semi = csv('Item;Amount\na;300,250\nb;120,500\nc;7\n').table;
  assert.deepEqual(values(semi, 'Amount'), [300.25, 120.5, 7]);
  assert.deepEqual(warn(semi, 'warn.decimalComma').params, { col: 'Amount' });
  const comma = csv('Item,Amount\na,"1,250"\nb,"2,500"\nc,7\n').table;
  assert.deepEqual(values(comma, 'Amount'), [1250, 2500, 7]);
  assert.equal(comma.warnings.length, 0);
  // Omani rial amounts with three decimals stay decimals
  assert.deepEqual(values(csv('Item,Price\na,1.250\nb,0.500\nc,12.750\n').table, 'Price'), [1.25, 0.5, 12.75]);
  // contradicting evidence in one column: each cell is read on its own, with a warning
  const odd = table([['Item', 'Price'], ['a', '1.250'], ['b', '0.750'], ['c', '3,5'], ['d', '1,23,456'], ['e', '12.5'], ['f', '7']]);
  assert.equal(col(odd, 'Price').type, 'number');
  assert.deepEqual(warn(odd, 'warn.ambiguousNumbers').params, { col: 'Price' });
  assert.equal(P.parseNumber('0,750'), 0.75);
});

test('durations can be totalled; clock times sort by the clock', () => {
  const rows = [['Agent', 'Talk time', 'Call', 'Start', 'V']];
  const starts = ['14:00', '8:30', '09:15', '7:05 PM', '12:00 AM'];
  for (let i = 0; i < 10; i++) rows.push(['a' + (i % 3), { t: 'n', v: 1.5 + i / 10, z: '[h]:mm:ss' }, { t: 'n', v: (3 + i) / 1440, z: '[m]:ss' }, starts[i % 5], i]);
  const t = table(rows), talk = col(t, 'Talk time');
  assert.equal(talk.type, 'number');
  assert.equal(talk.role, 'measure');
  assert.equal(values(t, 'Talk time')[0], 36);
  assert.ok(Math.abs(talk.sum - 468) < 1e-6);
  assert.deepEqual(talk.format, { kind: 'currency', decimals: 2, symbol: 'h' });
  assert.equal(F.number(36.5, talk.format, 'en'), '36.50 h');
  assert.equal(values(t, 'Call')[0], 3);
  assert.equal(col(t, 'Call').format.symbol, 'min');
  assert.equal(col(t, 'Start').type, 'category');
  assert.deepEqual(col(t, 'Start').order, ['12:00 AM', '8:30', '09:15', '14:00', '7:05 PM']);
  // a clock-time cell stays a label
  const clock = table([['T', 'V'], [{ t: 'n', v: 0.5, z: 'h:mm' }, 1], [{ t: 'n', v: 0.25, z: 'h:mm' }, 2], [{ t: 'n', v: 0.75, z: 'h:mm' }, 3]]);
  assert.deepEqual(col(clock, 'T').order, ['6:00', '12:00', '18:00']);
  // hours typed as text under an hours header are hours; the same text under "Start" is a clock time
  const ts = table([['Shift', 'Start', 'Hours', 'ساعات العمل'], ['A', '08:30', '7:30', '٨:١٥'], ['B', '14:00', '8:00', '7:45'], ['A', '08:30', '7:45', '36:30']]);
  assert.equal(col(ts, 'Start').type, 'category');
  assert.equal(col(ts, 'Hours').type, 'number');
  assert.deepEqual(values(ts, 'Hours'), [7.5, 8, 7.75]);
  assert.equal(col(ts, 'Hours').format.symbol, 'h');
  assert.deepEqual(values(ts, 'ساعات العمل'), [8.25, 7.75, 36.5]);
});

test('dates: mixed day/month orders are reported; an era suffix does not break parsing', () => {
  const mixed = table([['Date', 'V'], ['25/01/2024', 1], ['26/01/2024', 2], ['02/13/2024', 3], ['27/01/2024', 4], ['03/04/2024', 5]]);
  assert.equal(col(mixed, 'Date').type, 'date');
  assert.deepEqual(values(mixed, 'Date'), [ms(2024, 1, 25), ms(2024, 1, 26), ms(2024, 2, 13), ms(2024, 1, 27), ms(2024, 4, 3)]);
  assert.deepEqual(warn(mixed, 'warn.mixedDateOrder').params, { col: 'Date', n: 1 });
  // the majority decides the ambiguous cells
  const us = table([['Date', 'V'], ['1/13/2024', 1], ['1/14/2024', 2], ['25/1/2024', 3], ['3/4/2024', 4]]);
  assert.equal(values(us, 'Date')[3], ms(2024, 3, 4));
  assert.equal(warn(us, 'warn.mixedDateOrder').params.n, 1);
  assert.equal(warn(table([['Date', 'V'], ['25/01/2024', 1], ['03/04/2024', 2], ['05/06/2024', 3]]), 'warn.mixedDateOrder'), undefined);

  assert.equal(P.parseDate('١ مارس ٢٠٢٤م'), ms(2024, 3, 1));
  assert.equal(P.parseDate('01/01/2024م'), ms(2024, 1, 1));
  assert.equal(P.parseDate('1 مارس 2024 م'), ms(2024, 3, 1));
  assert.equal(P.parseDate('5 Jan 2024 AD'), ms(2024, 1, 5));
  assert.equal(P.parseDate('7/1/24 9:05 م'), ms(2024, 1, 7) + (21 * 60 + 5) * 60000, 'م after a time is still PM');
  assert.equal(P.parseDate('01/01/1446هـ'), null);
  assert.equal(P.parseDate('15/02/1446 هـ'), null);
  const era = table([['التاريخ', 'V'], ['٠٥/٠١/٢٠٢٤', 1], ['٢٥/٠١/٢٠٢٤', 2], ['٢٠٢٤-٠٢-٠١', 3], ['15/3/24', 4], ['١ مارس ٢٠٢٤م', 5]]);
  assert.equal(col(era, 'التاريخ').type, 'date');
  assert.equal(values(era, 'التاريخ')[4], ms(2024, 3, 1));
  // Hijri-looking dates stay text and say why the column is not a date
  const hijri = table([['التاريخ', 'V'], ['01/01/1446هـ', 1], ['15/02/1446 هـ', 2], ['29/03/1446هـ', 3]]);
  assert.notEqual(col(hijri, 'التاريخ').type, 'date');
});

test('numbers with a unit, a scale letter or a regional currency code are numbers', () => {
  const rows = [['Item', 'Weight', 'Budget', 'Dur', 'Code', 'Mix', 'الوزن']];
  for (let i = 0; i < 12; i++) rows.push(['i' + i, (i + 1) + ' kg', (i + 1) + 'K', (i + 1) + ' days', (100 + i) + 'X', i % 2 ? (i + 1) + ' kg' : (i + 1) + ' lb', (i + 1) + ' كجم']);
  const t = table(rows);
  assert.equal(col(t, 'Weight').type, 'number');
  assert.equal(col(t, 'Weight').sum, 78);
  assert.deepEqual(col(t, 'Weight').format, { kind: 'currency', decimals: 0, symbol: 'kg' });
  assert.equal(F.number(12, col(t, 'Weight').format, 'en'), '12 kg');
  assert.deepEqual(warnFor(t, 'warn.unitStripped', 'Weight').params, { col: 'Weight', unit: 'kg' });
  assert.equal(col(t, 'Budget').sum, 78000);
  assert.equal(col(t, 'Dur').sum, 78);
  assert.equal(col(t, 'الوزن').format.symbol, 'كجم');
  assert.notEqual(col(t, 'Code').type, 'number', 'codes keep their letter');
  assert.notEqual(col(t, 'Mix').type, 'number', 'two different units cannot be added');
  const scale = table([['Item', 'Rev'], ['a', '1.5M'], ['b', '250K'], ['c', '2M'], ['d', '900']]);
  assert.deepEqual(values(scale, 'Rev'), [1500000, 250000, 2000000, 900]);
  for (const [text, expected] of [['SR 500', 500], ['QR 20', 20], ['Rs. 500', 500], ['KD 1.250', 1.25], ['500 درهم إماراتي', 500], ['LE 75', 75]]) assert.equal(P.parseNumber(text), expected, text);
  const sar = table([['Item', 'Price'], ['a', 'SR 500'], ['b', 'SR 20'], ['c', 'SR 7.5']]);
  assert.equal(col(sar, 'Price').format.symbol, 'SAR');
});

test('several currencies in one column are flagged and lose the single symbol', () => {
  const t = table([['Item', 'Price'], ['a', '$100'], ['b', '€200'], ['c', 'OMR 50'], ['d', '$10'], ['e', '£5']]);
  assert.equal(col(t, 'Price').type, 'number');
  assert.equal(col(t, 'Price').format.symbol, '');
  assert.notEqual(col(t, 'Price').format.kind, 'currency');
  const w = warn(t, 'warn.mixedCurrency');
  assert.equal(w.params.col, 'Price');
  assert.deepEqual(w.params.symbols.split(', ').sort(), ['$', 'OMR', '£', '€'].sort());
  // one stray symbol in a long column is not "mixed"
  const rows = [['Item', 'Price']];
  for (let i = 0; i < 60; i++) rows.push(['i' + i, (i === 7 ? '€' : '$') + (10 + i)]);
  const one = table(rows);
  assert.equal(col(one, 'Price').format.symbol, '$');
  assert.equal(warn(one, 'warn.mixedCurrency'), undefined);
  // cell formats in two currencies
  const z = table([['Item', 'Price'], ['a', { t: 'n', v: 5, z: '[$OMR] #,##0.000' }], ['b', { t: 'n', v: 6, z: '[$USD] #,##0.00' }], ['c', { t: 'n', v: 7, z: '[$OMR] #,##0.000' }]]);
  assert.equal(col(z, 'Price').format.symbol, '');
  assert.ok(warn(z, 'warn.mixedCurrency'));
});

test('weekdays: Sunday first for Arabic data, and the week grain follows the table', () => {
  const wd = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const rows = [['اليوم', 'التاريخ', 'المبلغ']];
  for (let i = 0; i < 21; i++) rows.push([wd[(i * 3) % 7], dcell(2024, 1, 1 + i), 1]);
  const t = table(rows);
  assert.equal(t.lang, 'ar');
  assert.equal(t.weekStart, 0);
  assert.deepEqual(col(t, 'اليوم').order, wd);
  const m = E.createModel(t);
  assert.deepEqual(m.query({ type: 'bar', dimension: 'اليوم', measures: [{ field: 'المبلغ', agg: 'sum' }], sort: { by: 'label', dir: 'asc' } }).categories, wd);
  const weeks = m.query({ type: 'line', dimension: 'التاريخ', dateGrain: 'week', measures: [{ field: 'المبلغ', agg: 'sum' }], sort: { by: 'label', dir: 'asc' } });
  assert.equal(new Date(weeks.keys[0].min).getUTCDay(), 0);
  assert.deepEqual(weeks.series[0].data, [6, 7, 7, 1]);
  // Arabic weekday names inside an otherwise English sheet are still listed from Sunday; English from Monday
  const mixed = table([['اليوم', 'Week', 'Band', 'Amt'], ['السبت', 'W1', 'a', 1], ['الأحد', 'W2', 'b', 2], ['الإثنين', 'W3', 'c', 3]]);
  assert.equal(mixed.weekStart, 1);
  assert.deepEqual(col(mixed, 'اليوم').order, ['الأحد', 'الإثنين', 'السبت']);
  const en = table([['Day', 'V'], ['Sunday', 1], ['Monday', 2], ['Saturday', 3]]);
  assert.equal(en.weekStart, 1);
  assert.deepEqual(col(en, 'Day').order, ['Monday', 'Saturday', 'Sunday']);
});

/* ---------------------------------------------------------------- dashboard */

test('a measure that turned into text in the updated file is reported, never shown as a row count', () => {
  const first = [['Region', 'Sales']], second = [['Region', 'Sales']];
  for (let i = 0; i < 40; i++) { first.push([REGIONS[i % 4], 100 + i]); second.push([REGIONS[i % 4], i % 2 ? 'see note ' + i : 100 + i]); }
  const dash = A.build(table(first)), t2 = table(second);
  assert.notEqual(col(t2, 'Sales').type, 'number');
  const res = A.rebind(dash, t2);
  // the column is still there, so nothing is "missing"; it is reported as changed and the spec is left alone
  assert.deepEqual(res.missing, []);
  assert.deepEqual(res.typeChanged, ['Sales']);
  const model = E.createModel(t2);
  for (const v of res.dashboard.pages[0].visuals) {
    const before = dash.pages[0].visuals.find((x) => x.id === v.id);
    assert.deepEqual(v.measures, before.measures, 'the aggregation is never rewritten to a count');
    assert.equal(v.title, before.title);
    assert.equal(v.missing, undefined);
    const q = model.query(v);
    if (v.type === 'kpi' && v.measures[0].field === 'Sales' && v.measures[0].agg !== 'count' && v.measures[0].agg !== 'distinct') {
      assert.deepEqual(q.total, [null], before.title);
    }
  }
  // a saved spec applied without rebind (or an old export): the engine gives no value rather than a count
  const kpi = dash.pages[0].visuals.find((v) => v.type === 'kpi' && v.measures[0].agg === 'sum');
  assert.deepEqual(model.query(kpi).total, [null]);
  assert.deepEqual(model.query(kpi).invalid, ['Sales']);
  // counting or distinct-counting a text column is still fine
  const counted = JSON.parse(JSON.stringify(dash));
  counted.pages[0].visuals[0].measures = [{ field: 'Sales', agg: 'distinct' }];
  assert.deepEqual(A.rebind(counted, t2).dashboard.pages[0].visuals[0].measures, [{ field: 'Sales', agg: 'distinct' }]);
});

test('auto dashboard: no charts or cards that say nothing', () => {
  // one row per member: no "Records by Region" donut of ones; the measure is split instead
  const crosstab = [['Region', 'Q1', 'Q2', 'Total']];
  for (let i = 0; i < 6; i++) crosstab.push(['R' + i, 10 + i, 20 + i, 30 + 2 * i]);
  const d1 = A.build(table(crosstab));
  const flat = d1.pages[0].visuals.filter((v) => v.dimension === 'Region');
  assert.ok(flat.length >= 1);
  assert.ok(flat.every((v) => v.measures.every((m) => m.field !== '*')), 'no row counts per unique member');
  // all-text sheet with unique names: nothing is counted per name
  const people = [['Name', 'City', 'Notes']];
  for (let i = 0; i < 20; i++) people.push(['Person ' + i, REGIONS[i % 4], 'note ' + i]);
  const d2 = A.build(table(people));
  assert.ok(!d2.pages[0].visuals.some((v) => v.dimension === 'Name' || v.dimension === 'Notes'));
  assert.ok(d2.pages[0].visuals.some((v) => v.dimension === 'City'));
  assert.ok(!d2.pages[0].visuals.some((v) => v.type === 'kpi' && v.measures[0].agg === 'distinct'), 'no "Distinct City = 4" card');
  // Arabic: a distinct count is worded differently from a count
  const arRows = [['الاسم', 'القسم']];
  for (let i = 0; i < 40; i++) arRows.push(['س' + i, 'قسم ' + (i % 9)]);
  const d3 = A.build(table(arRows));
  const distinct = d3.pages[0].visuals.find((v) => v.type === 'kpi' && v.measures[0].agg === 'distinct');
  assert.equal(distinct.title, 'عدد القيم المختلفة في القسم');
  assert.notEqual(A.titleFor({ type: 'kpi', measures: [{ field: 'القسم', agg: 'distinct' }] }, 'ar'), A.titleFor({ type: 'kpi', measures: [{ field: 'القسم', agg: 'count' }] }, 'ar'));
  // coordinates and unlabelled code-like numbers do not take the headline cards from real amounts
  const geo = [['City', 'Latitude', 'Longitude', 'Grade', 'Floor', 'Line Total', 'Qty']];
  for (let i = 0; i < 40; i++) geo.push([REGIONS[i % 4], 23.5 + i / 100, 58.3 + i / 100, 1 + (i % 5), i % 3, 2.5 * (1 + (i % 7)), 1 + (i % 5)]);
  const d4 = A.build(table(geo));
  const kpiFields = d4.pages[0].visuals.filter((v) => v.type === 'kpi').map((v) => v.measures[0]);
  assert.ok(!kpiFields.some((m) => m.field === 'Latitude' || m.field === 'Longitude'));
  assert.ok(kpiFields.some((m) => m.field === 'Line Total' && m.agg === 'sum'));
  assert.ok(!kpiFields.some((m) => (m.field === 'Grade' || m.field === 'Floor') && m.agg === 'sum'), 'a 1-5 scale is never totalled');
});

test('format: tiny values keep their digits; units trail, currency codes lead', () => {
  assert.equal(F.compact(0.004, 'en', { precise: true }), '0.004');
  assert.equal(F.compact(0.0456, 'en', { precise: true }), '0.0456');
  assert.equal(F.compact(0.004, 'en'), '0.004');
  assert.equal(F.compact(0.35, 'en'), '0.35');
  assert.equal(F.compact(-0.004, 'en', { precise: true }), '-0.004');
  assert.equal(F.compact(0, 'en', { precise: true }), '0');
  assert.equal(F.compact(0.5, 'en'), '0.5');
  assert.equal(F.number(0.004, { kind: 'number', decimals: 2 }, 'en'), '0.004');
  assert.equal(F.number(0.004, { kind: 'number', decimals: 1 }, 'en'), '0.004');
  assert.equal(F.number(0.0004, { kind: 'currency', decimals: 3, symbol: 'OMR' }, 'en'), 'OMR 0.0004');
  assert.equal(F.number(0.00004, { kind: 'percent', decimals: 1 }, 'en'), '0.004%');
  assert.equal(F.number(0, { kind: 'number', decimals: 2 }, 'en'), '0.00');
  assert.equal(F.number(0.25, { kind: 'number', decimals: 2 }, 'en'), '0.25');
  assert.equal(F.number(12, { kind: 'currency', decimals: 0, symbol: 'kg' }, 'en'), '12 kg');
  assert.equal(F.number(5, { kind: 'currency', decimals: 2, symbol: 'min' }, 'en'), '5.00 min');
  assert.equal(F.number(5, { kind: 'currency', decimals: 3, symbol: 'OMR' }, 'en'), 'OMR 5.000');
  assert.equal(F.number(5, { kind: 'currency', decimals: 0, symbol: 'PCS' }, 'en'), '5 PCS');
});
