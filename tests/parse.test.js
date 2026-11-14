'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { XD, XLSX, workbook, table, csv, encode1256, col, values, ms, serial, dcell } = require('./helper.js');
const P = XD.parse;

/* ------------------------------------------------------------------ */
test('normalizeDigits: Arabic-Indic, Persian digits and separators', () => {
  assert.equal(P.normalizeDigits('١٢٣٤٥٦٧٨٩٠'), '1234567890');
  assert.equal(P.normalizeDigits('۱۲۳۴۵۶۷۸۹۰'), '1234567890');
  assert.equal(P.normalizeDigits('١٬٢٣٤٫٥٦'), '1,234.56');
  assert.equal(P.normalizeDigits('٪٥٠'), '%50');
  assert.equal(P.normalizeDigits('‏١٢‎'), '12');
  assert.equal(P.normalizeDigits('abc'), 'abc');
  assert.equal(P.normalizeDigits(null), '');
  assert.equal(P.normalizeDigits(42), '42');
});

test('parseNumber: numbers stored as text', () => {
  const cases = [
    ['1,200.50', 1200.5], ['١٢٠٠', 1200], ['۱۲۰۰', 1200], ['12%', 0.12], ['٪١٢٫٥', 0.125], ['ر.ع 500', 500], ['500 ر.ع.', 500],
    ['ر.س 1,250.75', 1250.75], ['٣٬٤٥٠٫٧٥ ر.س', 3450.75], ['75 د.إ', 75], ['1,000 ج.م', 1000], ['OMR 1,200.500', 1200.5],
    ['SAR 10', 10], ['AED 99.5', 99.5], ['USD 3', 3], ['$1,000', 1000], ['€20', 20], ['£7.5', 7.5], ['-$5', -5],
    ['(1,234)', -1234], ['(OMR 150.000)', -150], ['123-', -123], ['-42', -42], ['+7', 7],
    ['1.234,56', 1234.56], ['12,5', 12.5], ['1 200', 1200], ['1 200,5', 1200.5], ['1.2e3', 1200], ['.5', 0.5], ['1,23,456', 123456]
  ];
  for (const [text, expected] of cases) assert.equal(P.parseNumber(text), expected, text);
  for (const text of ['abc', '', '00123', '+968 9123 4567', '12-05-2024', '1234567890123456', '$3k', '1,2,3', 'A12', '12 apples', '-'])
    assert.ok(Number.isNaN(P.parseNumber(text)), text);
});

test('parseDate: ISO, dd/mm/yyyy, month names in English and Arabic', () => {
  const d = (s, o) => { const v = P.parseDate(s, o); return v == null ? null : new Date(v).toISOString().slice(0, 16); };
  assert.equal(d('2024-01-05'), '2024-01-05T00:00');
  assert.equal(d('2024/01/05'), '2024-01-05T00:00');
  assert.equal(d('25/12/2024'), '2024-12-25T00:00');
  assert.equal(d('12/25/2024'), '2024-12-25T00:00');          // only valid as month/day
  assert.equal(d('03/04/2024'), '2024-04-03T00:00');          // ambiguous: day/month by default
  assert.equal(d('03/04/2024', 'mdy'), '2024-03-04T00:00');
  assert.equal(d('5-1-24'), '2024-01-05T00:00');
  assert.equal(d('٥ يناير ٢٠٢٤'), '2024-01-05T00:00');
  assert.equal(d('5 أكتوبر 2025'), '2025-10-05T00:00');
  assert.equal(d('الأحد 5 أكتوبر 2025'), '2025-10-05T00:00');
  assert.equal(d('15 كانون الثاني 2023'), '2023-01-15T00:00');
  assert.equal(d('Jan 5, 2024'), '2024-01-05T00:00');
  assert.equal(d('5 January 2024'), '2024-01-05T00:00');
  assert.equal(d('5-Jan-24'), '2024-01-05T00:00');
  assert.equal(d('Monday, March 4th 2024'), '2024-03-04T00:00');
  assert.equal(d('March 2024'), '2024-03-01T00:00');
  assert.equal(d('يناير 2024'), '2024-01-01T00:00');
  assert.equal(d('2024-03'), '2024-03-01T00:00');
  assert.equal(d('Q2 2024'), '2024-04-01T00:00');
  assert.equal(d('2024-01-05T13:45:00Z'), '2024-01-05T13:45');
  assert.equal(d('01/02/2024 10:30 PM'), '2024-02-01T22:30');
  for (const bad of ['31/02/2024', 'hello 5', '2024', '12', 'Jan', '1445/05/12', '99/99/2024']) assert.equal(P.parseDate(bad), null, bad);
});

test('serialToMs: 1900 leap-year bug and 1904 system', () => {
  assert.equal(P.serialToMs(1, false), ms(1900, 1, 1));
  assert.equal(P.serialToMs(59, false), ms(1900, 2, 28));
  assert.equal(P.serialToMs(61, false), ms(1900, 3, 1));
  assert.equal(P.serialToMs(45292, false), ms(2024, 1, 1));
  assert.equal(P.serialToMs(45292.5, false), ms(2024, 1, 1) + 12 * 3600000);
  assert.equal(P.serialToMs(0, true), ms(1904, 1, 1));
});

/* ------------------------------------------------------------------ */
test('CSV: delimiter sniffing , ; tab |', () => {
  assert.equal(P.sniffDelimiter('a,b,c\n1,2,3\n4,5,6'), ',');
  assert.equal(P.sniffDelimiter('a;b;c\n1,5;2,5;3\n4;5;6'), ';');
  assert.equal(P.sniffDelimiter('a\tb\tc\n1\t2\t3'), '\t');
  assert.equal(P.sniffDelimiter('a|b|c\n1|2|3'), '|');
  assert.equal(P.sniffDelimiter('"x,y";b\n"p,q";2'), ';');
  for (const [text, delim] of [['Name,Qty\nA,1\nB,2', ','], ['Name;Qty\nA;1,5\nB;2,5', ';'], ['Name\tQty\nA\t1\nB\t2', '\t'], ['Name|Qty\nA|1\nB|2', '|']]) {
    const { wb, table: t } = csv(text);
    assert.equal(wb.delimiter, delim);
    assert.deepEqual(t.columns.map((c) => c.name), ['Name', 'Qty']);
    assert.equal(t.rows.length, 2);
    assert.equal(col(t, 'Qty').type, 'number');
  }
  assert.deepEqual(values(csv('Name;Qty\nA;1,5\nB;2,5').table, 'Qty'), [1.5, 2.5]);
});

test('CSV: quotes, embedded newlines, CRLF, trailing empties, sep= hint', () => {
  const rows = P.parseCSV('a,"b ""q"", x",c\r\n1,"line1\nline2",\r\n,,3\r\n', ',');
  assert.deepEqual(rows, [['a', 'b "q", x', 'c'], ['1', 'line1\nline2', null], [null, null, '3']]);
  const { wb, table: t } = csv('sep=;\nCity;Total sales\nMuscat;10\nSohar;20\n');
  assert.equal(wb.delimiter, ';');
  assert.deepEqual(values(t, 'Total sales'), [10, 20]);
  assert.equal(csv('Name\tQty\nA\t1\n', 'x.tsv').wb.delimiter, '\t');
});

test('CSV encodings: UTF-8 with and without BOM, UTF-16, Windows-1256', () => {
  const text = 'المنطقة,المبيعات\nمسقط,1200\nظفار,800\n';
  const utf8 = new TextEncoder().encode(text);
  const bom = new Uint8Array(utf8.length + 3);
  bom.set([0xEF, 0xBB, 0xBF]); bom.set(utf8, 3);
  const u16 = new Uint8Array(2 + text.length * 2);
  u16.set([0xFF, 0xFE]);
  for (let i = 0; i < text.length; i++) { u16[2 + i * 2] = text.charCodeAt(i) & 255; u16[3 + i * 2] = text.charCodeAt(i) >> 8; }
  const cases = [[utf8, 'utf-8'], [bom, 'utf-8'], [u16, 'utf-16le'], [encode1256(text), 'windows-1256']];
  for (const [bytes, enc] of cases) {
    const wb = P.readWorkbook(bytes, 'بيانات.csv');
    assert.equal(wb.encoding, enc);
    assert.equal(wb.kind, 'text');
    const t = P.sheetToTable(wb, wb.sheets[0].name);
    assert.deepEqual(t.columns.map((c) => c.name), ['المنطقة', 'المبيعات'], enc);
    assert.deepEqual(t.rows, [['مسقط', 1200], ['ظفار', 800]], enc);
    assert.equal(t.lang, 'ar');
  }
  // ArrayBuffer input works as well as Uint8Array
  assert.equal(P.readWorkbook(utf8.buffer.slice(0), 'a.csv').sheets[0].rowCount, 3);
  // the built-in Windows-1256 table agrees with the platform decoder
  const all = new Uint8Array(128).map((_, i) => 128 + i);
  assert.equal(String.fromCharCode(...P._cp1256), new TextDecoder('windows-1256').decode(all));
  // Western legacy text is not mistaken for Arabic
  const latin = Uint8Array.from('Name,City\nJos\xe9,M\xe1laga\nZo\xeb,Z\xfcrich\n', (ch) => ch.charCodeAt(0));
  assert.equal(P.decodeText(latin).encoding, 'windows-1252');
  assert.match(P.decodeText(latin).text, /José,Málaga/);
});

/* ------------------------------------------------------------------ */
test('workbook formats: xlsx, xlsm, xls, multiple sheets, hidden flag, bestSheet', () => {
  const rows = [['Region', 'Sales'], ['North', 10], ['South', 20.5]];
  for (const bookType of ['xlsx', 'xlsm', 'xls', 'biff8', 'xlsb', 'ods']) {
    const wb = workbook({ Data: rows, Other: [['x'], [1]] }, { bookType, fileName: 'f.' + (bookType === 'biff8' ? 'xls' : bookType) });
    assert.equal(wb.kind, 'workbook');
    assert.deepEqual(wb.sheets.map((s) => s.name), ['Data', 'Other'], bookType);
    assert.equal(wb.sheets[0].rowCount, 3);
    assert.equal(wb.sheets[0].colCount, 2);
    const t = P.sheetToTable(wb, 'Data');
    assert.deepEqual(t.rows, [['North', 10], ['South', 20.5]], bookType);
    assert.equal(t.name, 'Data');
  }
  const wb = workbook({ Empty: [[]], Data: rows });
  assert.equal(P.bestSheet(wb), 'Data');
  assert.throws(() => P.sheetToTable(wb, 'Nope'), /Sheet not found/);
  const empty = P.sheetToTable(wb, 'Empty');
  assert.equal(empty.rows.length, 0);
  assert.deepEqual(empty.warnings, ['warn.empty']);
});

test('header detection: title rows above the header, blank rows and columns trimmed', () => {
  const t = table([
    [null, 'Annual Sales Report 2024'],
    [null, null],
    [null, 'Prepared by', 'Finance'],
    [null, null, null, null, null],
    [null, 'Region', 'Product', null, 'Units', 'Sales'],
    [null, 'North', 'Laptop', null, 3, 3000],
    [null, null, null, null, null, null],
    [null, 'South', 'Phone', null, 5, 2500],
    [null, 'East', 'Tablet', null, 2, 800],
    [null, null],
    [null, null]
  ]);
  assert.equal(t.headerRow, 4);
  assert.deepEqual(t.columns.map((c) => c.name), ['Region', 'Product', 'Units', 'Sales']);
  assert.deepEqual(t.rows, [['North', 'Laptop', 3, 3000], ['South', 'Phone', 5, 2500], ['East', 'Tablet', 2, 800]]);
  assert.ok(t.warnings.includes('warn.titleRows'));
  assert.ok(t.warnings.includes('warn.blankRows'));
  assert.equal(t.warningDetails.find((w) => w.key === 'warn.titleRows').params.n, 2);
  assert.match(P.warningText(t.warningDetails[0], 'ar'), /[؀-ۿ]/);
  assert.match(P.warningText('warn.titleRows', 'en'), /title row/);
});

test('header detection: merged title + merged group headers joined across two rows', () => {
  const t = table([
    ['Quarterly figures', null, null, null, null],
    ['Region', 'Q1', null, 'Q2', null],
    [null, 'Sales', 'Units', 'Sales', 'Units'],
    ['North', 100, 10, 120, 12],
    ['South', 200, 20, 210, 21]
  ], { merges: ['A1:E1', 'A2:A3', 'B2:C2', 'D2:E2'] });
  assert.deepEqual(t.columns.map((c) => c.name), ['Region', 'Q1 Sales', 'Q1 Units', 'Q2 Sales', 'Q2 Units']);
  assert.equal(t.headerRow, 2);
  assert.equal(t.headerRows, 2);
  assert.ok(t.warnings.includes('warn.multiHeader'));
  assert.deepEqual(t.rows, [['North', 100, 10, 120, 12], ['South', 200, 20, 210, 21]]);
  // same layout without merge information (group label only in its first cell)
  const u = table([
    ['Region', 'Q1', null, 'Q2', null],
    [null, 'Sales', 'Units', 'Sales', 'Units'],
    ['North', 100, 10, 120, 12],
    ['South', 200, 20, 210, 21]
  ]);
  assert.deepEqual(u.columns.map((c) => c.name), ['Region', 'Q1 Sales', 'Q1 Units', 'Q2 Sales', 'Q2 Units']);
});

test('header detection: all-text tables, no header at all, explicit override', () => {
  const t = table([['Name', 'City'], ['Ali', 'Muscat'], ['Sara', 'Sohar']]);
  assert.equal(t.headerRow, 0);
  assert.equal(t.rows.length, 2);
  const n = table([[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
  assert.equal(n.headerRow, -1);
  assert.deepEqual(n.columns.map((c) => c.name), ['Column 1', 'Column 2', 'Column 3']);
  assert.equal(n.rows.length, 3);
  assert.ok(n.warnings.includes('warn.noHeader'));
  const o = table([['Name', 'City'], ['Label', 'Town'], ['Ali', 'Muscat'], ['Sara', 'Sohar']], { parse: { headerRow: 1 } });
  assert.deepEqual(o.columns.map((c) => c.name), ['Label', 'Town']);
  assert.equal(o.headerRow, 1);
  assert.equal(o.rows.length, 2);
});

test('header names: trimmed, unique (dupes get " (2)"), blanks named, repeated header rows dropped', () => {
  const t = table([
    ['  Sales ', 'Sales', 'sales', null, 'Line\nbreak'],
    [1, 2, 3, 4, 'a'],
    ['Sales', 'Sales', 'sales', null, 'Line\nbreak'],
    [5, 6, 7, 8, 'b']
  ]);
  assert.deepEqual(t.columns.map((c) => c.name), ['Sales', 'Sales (2)', 'sales (3)', 'Column 4', 'Line break']);
  assert.equal(t.rows.length, 2);
  assert.ok(t.warnings.includes('warn.duplicateColumns'));
  assert.ok(t.warnings.includes('warn.unnamedColumns'));
  assert.ok(t.warnings.includes('warn.repeatedHeader'));
  const ar = table([['الاسم', null], ['علي', 5], ['سارة', 6]]);
  assert.deepEqual(ar.columns.map((c) => c.name), ['الاسم', 'عمود 2']);
});

test('totals rows are excluded and reported (English, Arabic, subtotals, unlabeled)', () => {
  for (const label of ['Total', 'TOTAL', 'Grand Total', 'Total:', 'الإجمالي', 'المجموع', 'الاجمالي', 'إجمالي', 'المجموع الكلي', 'الإجمالي العام', 'Sum']) {
    const t = table([['Item', 'Qty', 'Amount'], ['A', 1, 10], ['B', 2, 20], ['C', 3, 30], [label, 6, 60]]);
    assert.equal(t.rows.length, 3, label);
    assert.equal(col(t, 'Amount').sum, 60, label);
    assert.ok(t.warnings.includes('warn.totalsExcluded'), label);
  }
  const sub = table([['Item', 'Qty'], ['A', 1], ['B', 2], ['Subtotal', 3], ['C', 4], ['D', 5], ['Subtotal', 9], ['Total sales', 12]]);
  assert.deepEqual(values(sub, 'Item'), ['A', 'B', 'C', 'D']);
  assert.equal(sub.warningDetails.find((w) => w.key === 'warn.totalsExcluded').params.n, 3);
  const unl = table([['Item', 'Qty', 'Amount'], ['A', 1, 10], ['B', 2, 20], ['C', 3, 30], ['D', 4, 40], [null, 10, 100]]);
  assert.equal(unl.rows.length, 4);
  // a real category that merely starts with the word is kept
  const keep = table([['Company', 'Qty'], ['Total Fitness LLC', 1], ['Acme', 2], ['Zed', 3]]);
  assert.equal(keep.rows.length, 3);
  // footnotes under the table are dropped too
  const foot = table([['Item', 'Qty', 'Amount'], ['A', 1, 10], ['B', 2, 20], [], ['Source: finance system, figures unaudited']]);
  assert.equal(foot.rows.length, 2);
  assert.ok(foot.warnings.includes('warn.footerRows'));
});

/* ------------------------------------------------------------------ */
test('type inference: 90% tolerance for numbers, bad cells become null and are reported', () => {
  const rows = [['Val', 'Mixed']];
  for (let i = 0; i < 20; i++) rows.push([i < 19 ? i : 'n.a. yet', i < 15 ? i : 'text' + i]);
  const t = table(rows);
  assert.equal(col(t, 'Val').type, 'number');
  assert.equal(col(t, 'Val').nulls, 1);
  assert.equal(values(t, 'Val')[19], null);
  const w = t.warningDetails.find((x) => x.key === 'warn.invalidValues');
  assert.deepEqual(w.params, { col: 'Val', n: 1, type: 'number' });
  assert.notEqual(col(t, 'Mixed').type, 'number');           // only 75% numeric
  assert.equal(values(t, 'Mixed')[3], '3');
});

test('type inference: numbers as text, null tokens, stats', () => {
  const t = table([
    ['Plain', 'Arabic', 'Persian', 'Pct', 'Rial', 'Neg', 'Code'],
    ['1,200.50', '١٢٠٠', '۱۲', '12%', 'ر.ع 500', '(1,234)', '00123'],
    ['300', '٣٫٥', '۳۴', '7.5%', 'ر.ع 1,250.500', '123-', '00456'],
    ['N/A', '١٬٠٠٠', '۵', '100%', 'ر.ع 20', '-', '00789'],
    ['4', '٧', '۶', '0%', 'ر.ع 0.250', '15', '01000']
  ]);
  assert.deepEqual(values(t, 'Plain'), [1200.5, 300, null, 4]);
  assert.deepEqual(values(t, 'Arabic'), [1200, 3.5, 1000, 7]);
  assert.deepEqual(values(t, 'Persian'), [12, 34, 5, 6]);
  assert.deepEqual(values(t, 'Pct'), [0.12, 0.075, 1, 0]);
  assert.deepEqual(values(t, 'Rial'), [500, 1250.5, 20, 0.25]);
  assert.deepEqual(values(t, 'Neg'), [-1234, -123, null, 15]);
  assert.deepEqual(values(t, 'Code'), ['00123', '00456', '00789', '01000']);       // leading zeros = codes, kept as text
  const plain = col(t, 'Plain');
  assert.deepEqual([plain.type, plain.role, plain.nulls, plain.distinct, plain.min, plain.max, plain.sum], ['number', 'measure', 1, 3, 4, 1200.5, 1504.5]);
  assert.deepEqual(col(t, 'Pct').format, { kind: 'percent', decimals: 1, symbol: '' });
  assert.deepEqual(col(t, 'Rial').format, { kind: 'currency', decimals: 3, symbol: 'ر.ع' });
  assert.equal(col(t, 'Code').type, 'category');
});

test('formats from cell number formats (z)', () => {
  const n = (v, z) => ({ t: 'n', v, z });
  const t = table([
    ['Int', 'Dec', 'Pct', 'Usd', 'Omr', 'Sar', 'Eur', 'Plain'],
    [n(1000, '#,##0'), n(1.5, '0.000'), n(0.25, '0.0%'), n(9.99, '"$"#,##0.00'), n(12.5, '#,##0.000 "ر.ع."'), n(3, '[$SAR] #,##0.00'), n(7, '[$€-407] #,##0.00'), 1.25],
    [n(2000, '#,##0'), n(2.5, '0.000'), n(0.5, '0.0%'), n(19.99, '"$"#,##0.00'), n(2.25, '#,##0.000 "ر.ع."'), n(4, '[$SAR] #,##0.00'), n(8, '[$€-407] #,##0.00'), 2.5]
  ]);
  assert.deepEqual(col(t, 'Int').format, { kind: 'integer', decimals: 0, symbol: '' });
  assert.deepEqual(col(t, 'Dec').format, { kind: 'number', decimals: 3, symbol: '' });
  assert.deepEqual(col(t, 'Pct').format, { kind: 'percent', decimals: 1, symbol: '' });
  assert.deepEqual(col(t, 'Usd').format, { kind: 'currency', decimals: 2, symbol: '$' });
  assert.deepEqual(col(t, 'Omr').format, { kind: 'currency', decimals: 3, symbol: 'ر.ع' });
  assert.deepEqual(col(t, 'Sar').format, { kind: 'currency', decimals: 2, symbol: 'SAR' });
  assert.deepEqual(col(t, 'Eur').format, { kind: 'currency', decimals: 2, symbol: '€' });
  assert.deepEqual(col(t, 'Plain').format, { kind: 'number', decimals: 2, symbol: '' });
  assert.deepEqual(values(t, 'Pct'), [0.25, 0.5]);
});

test('dates: Excel serial cells (1900 + 1904 systems), date-times, time-only cells', () => {
  const rows = [['When', 'Stamp', 'Clock'],
    [dcell(2024, 1, 15), { t: 'n', v: serial(2024, 1, 15) + 0.5, z: 'yyyy-mm-dd hh:mm' }, { t: 'n', v: 0.75, z: 'h:mm' }],
    [dcell(1900, 2, 28), { t: 'n', v: serial(2024, 3, 1) + 0.25, z: 'yyyy-mm-dd hh:mm' }, { t: 'n', v: 0.25, z: 'h:mm' }],
    [{ t: 'n', v: 45000, z: 'dd/mm/yyyy' }, null, null]];
  const t = table(rows);
  const when = col(t, 'When');
  assert.deepEqual([when.type, when.role], ['date', 'time']);
  assert.deepEqual(values(t, 'When'), [ms(2024, 1, 15), ms(1900, 2, 28), ms(2023, 3, 15)]);
  assert.equal(when.min, ms(1900, 2, 28));
  assert.equal(when.max, ms(2024, 1, 15));
  assert.deepEqual(values(t, 'Stamp'), [ms(2024, 1, 15) + 12 * 3600000, ms(2024, 3, 1) + 6 * 3600000, null]);
  assert.notEqual(col(t, 'Clock').type, 'date');
  // dates survive the legacy .xls container too
  assert.deepEqual(values(table(rows, { bookType: 'biff8', fileName: 'x.xls' }), 'When'), [ms(2024, 1, 15), ms(1900, 2, 28), ms(2023, 3, 15)]);
  // 1904 date system: serial 0 is 1 Jan 1904
  const t4 = table([['D'], [{ t: 'n', v: 0, z: 'yyyy-mm-dd' }], [{ t: 'n', v: 366, z: 'yyyy-mm-dd' }]], { date1904: true });
  assert.deepEqual(values(t4, 'D'), [ms(1904, 1, 1), ms(1905, 1, 1)]);
});

test('text dates: dd/mm vs mm/dd decided by scanning the column', () => {
  const dm = table([['Date'], ['03/04/2024'], ['13/04/2024'], ['05/06/2024']]);
  assert.deepEqual(values(dm, 'Date'), [ms(2024, 4, 3), ms(2024, 4, 13), ms(2024, 6, 5)]);
  const md = table([['Date'], ['03/04/2024'], ['04/13/2024'], ['05/06/2024']]);
  assert.deepEqual(values(md, 'Date'), [ms(2024, 3, 4), ms(2024, 4, 13), ms(2024, 5, 6)]);
  const amb = table([['Date'], ['03/04/2024'], ['05/06/2024'], ['01/02/2024']]);
  assert.deepEqual(values(amb, 'Date'), [ms(2024, 4, 3), ms(2024, 6, 5), ms(2024, 2, 1)]);
  assert.ok(amb.warnings.includes('warn.ambiguousDates'));
  assert.ok(!dm.warnings.includes('warn.ambiguousDates'));
  const mixed = table([['When'], ['2024-01-05'], ['٥ فبراير ٢٠٢٤'], ['March 7, 2024'], [dcell(2024, 4, 9)], ['not a date'], ['10-May-2024'],
    ['11/06/2024'], ['2024-07-12'], ['2024-08-13'], ['2024-09-14'], ['2024-10-15']]);
  assert.equal(col(mixed, 'When').type, 'date');
  assert.deepEqual(values(mixed, 'When').slice(0, 7), [ms(2024, 1, 5), ms(2024, 2, 5), ms(2024, 3, 7), ms(2024, 4, 9), null, ms(2024, 5, 10), ms(2024, 6, 11)]);
  assert.equal(col(mixed, 'When').nulls, 1);
});

test('year, year-month and month columns', () => {
  const t = table([['Year', 'السنة', 'Period', 'Sales'], [2021, '٢٠٢١', '2021-03', 5], [2022, '٢٠٢٢', '2022-04', 6], [2023, '٢٠٢٣', '2023-05', 7]]);
  for (const name of ['Year', 'السنة']) {
    const c = col(t, name);
    assert.deepEqual([c.type, c.role, c.grain], ['date', 'time', 'year'], name);
    assert.deepEqual(values(t, name), [ms(2021, 1, 1), ms(2022, 1, 1), ms(2023, 1, 1)]);
  }
  assert.deepEqual([col(t, 'Period').type, col(t, 'Period').grain], ['date', 'month']);
  assert.deepEqual(values(t, 'Period'), [ms(2021, 3, 1), ms(2022, 4, 1), ms(2023, 5, 1)]);
  assert.equal(col(t, 'Sales').role, 'measure');

  // Year + Month (numbers or names) and no real date: a derived monthly period column is added
  const ym = table([['Year', 'Month', 'Amount'], [2023, 11, 5], [2023, 12, 6], [2024, 1, 7], [2024, 2, 8]]);
  const month = col(ym, 'Month');
  assert.deepEqual([month.type, month.role], ['category', 'dimension']);
  assert.deepEqual(month.order, ['Jan', 'Feb', 'Nov', 'Dec']);
  assert.deepEqual(values(ym, 'Month'), ['Nov', 'Dec', 'Jan', 'Feb']);
  const period = col(ym, 'Period');
  assert.deepEqual([period.type, period.role, period.grain, period.derived], ['date', 'time', 'month', true]);
  assert.deepEqual(values(ym, 'Period'), [ms(2023, 11, 1), ms(2023, 12, 1), ms(2024, 1, 1), ms(2024, 2, 1)]);
  assert.ok(ym.warnings.includes('warn.derivedPeriod'));

  const ar = table([['السنة', 'الشهر', 'المبلغ'], [2024, 'مارس', 5], [2024, 'يناير', 6], [2024, 'فبراير', 7]]);
  assert.deepEqual(col(ar, 'الشهر').order, ['يناير', 'فبراير', 'مارس']);
  assert.deepEqual(values(ar, 'الفترة'), [ms(2024, 3, 1), ms(2024, 1, 1), ms(2024, 2, 1)]);
  // a numeric column that only looks like years but is named as a measure stays a measure
  const notYear = table([['Sales', 'X'], [2000, 'a'], [2010, 'b'], [2020, 'c'], [2005, 'd'], [2015, 'e']]);
  assert.equal(col(notYear, 'Sales').role, 'measure');
});

test('roles: ids are not measures, codes become dimensions, text vs category', () => {
  const rows = [['Order ID', 'رقم الفاتورة', 'كود الفرع', 'Store No', '#', 'Qty', 'Number of Units', 'Customer', 'Comment', 'Email ID']];
  for (let i = 0; i < 400; i++) {
    rows.push([10000 + i * 7, 5000 + i * 3, 1 + (i % 4), 100 + (i % 6), i + 1, 1 + (i * 7) % 13, (i * 5) % 17, 'Customer ' + (i % 40),
      'Free text note number ' + i + ' with details', 'user' + i + '@example.com']);
  }
  const t = table(rows);
  const role = (n) => [col(t, n).type, col(t, n).role];
  assert.deepEqual(role('Order ID'), ['number', 'id']);
  assert.deepEqual(role('رقم الفاتورة'), ['number', 'id']);
  assert.deepEqual(role('#'), ['number', 'id']);
  assert.deepEqual(role('كود الفرع'), ['category', 'dimension']);        // 4 integer codes
  assert.deepEqual(role('Store No'), ['category', 'dimension']);
  assert.equal(values(t, 'Store No')[0], '100');
  assert.deepEqual(role('Qty'), ['number', 'measure']);
  assert.deepEqual(role('Number of Units'), ['number', 'measure']);
  assert.deepEqual(role('Customer'), ['category', 'dimension']);
  assert.deepEqual(role('Comment'), ['text', 'text']);
  assert.deepEqual(role('Email ID'), ['text', 'id']);
  assert.equal(col(t, 'Order ID').format.grouping, false);
  // an unlabeled running row number is an id too
  const seq = table([['S', 'Amount']].concat(Array.from({ length: 30 }, (_, i) => [i + 1, (i * 37) % 11])));
  assert.equal(col(seq, 'S').role, 'id');
  assert.equal(col(seq, 'Amount').role, 'measure');
});

test('overrides: column types and roles can be forced when re-parsing', () => {
  const rows = [['Code', 'When', 'Score'], [101, '2024-01-05', 5], [102, '2024-02-06', 6], [103, '2024-03-07', 7], [101, '2024-03-08', 7]];
  const wb = workbook({ S: rows });
  const a = P.sheetToTable(wb, 'S');
  assert.equal(col(a, 'When').type, 'date');
  const b = P.sheetToTable(wb, 'S', { types: { Code: 'category', When: 'text', Score: 'category' }, roles: { When: 'dimension' } });
  assert.deepEqual([col(b, 'Code').type, col(b, 'When').type, col(b, 'When').role, col(b, 'Score').type], ['category', 'text', 'dimension', 'category']);
  assert.deepEqual(values(b, 'Code'), ['101', '102', '103', '101']);
  assert.equal(values(b, 'When')[0], '2024-01-05');
  // parsing the same workbook again is repeatable
  assert.deepEqual(P.sheetToTable(wb, 'S').rows, a.rows);
  const c = csv('A,B\n1,x\n2,y\n');
  assert.deepEqual(P.sheetToTable(c.wb, c.wb.sheets[0].name).rows, c.table.rows);
});

test('language detection and header signature', () => {
  const ar = table([['المنطقة', 'المبيعات'], ['مسقط', 5], ['ظفار', 6]]);
  const en = table([['Region', 'Sales'], ['North', 5], ['South', 6]]);
  const mixed = table([['Region', 'المبيعات', 'Product'], ['مسقط', 5, 'Laptop'], ['ظفار', 6, 'Phone']]);
  assert.equal(ar.lang, 'ar'); assert.equal(P.detectLang(ar), 'ar');
  assert.equal(en.lang, 'en'); assert.equal(P.detectLang(en), 'en');
  assert.equal(P.detectLang(mixed), 'en');
  assert.equal(col(mixed, 'المبيعات').lang, 'ar');
  assert.equal(col(mixed, 'Region').lang, 'en');
  assert.equal(P.detectLang({ columns: [], rows: [] }), 'en');
  assert.equal(P.headerSignature(en), 'region|sales');
  assert.equal(P.headerSignature(table([[' REGION ', 'sales'], ['x', 1]])), 'region|sales');
});

test('tableFromRows builds a table without a workbook; booleans, errors and odd shapes are safe', () => {
  const t = P.tableFromRows([['Name', 'Active', 'When'], ['A', true, new Date(Date.UTC(2024, 0, 2))], ['B', false, new Date(Date.UTC(2024, 0, 3))], ['C', true, null]], 'Mine');
  assert.equal(t.name, 'Mine');
  assert.deepEqual(values(t, 'Active'), ['TRUE', 'FALSE', 'TRUE']);
  assert.deepEqual(values(t, 'When'), [ms(2024, 1, 2), ms(2024, 1, 3), null]);
  assert.equal(P.tableFromRows([], 'E').rows.length, 0);
  assert.equal(P.tableFromRows([['Only']], 'E').rows.length, 0);
  const ragged = P.tableFromRows([['A', 'B', 'C'], [1], [1, 2, 3, 4], [undefined, 5]], 'R');
  assert.equal(ragged.rows.length, 3);
  assert.equal(ragged.columns.length, 4);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([['A', 'B'], [1, { t: 'e', v: 7, w: '#DIV/0!' }], [2, { t: 'b', v: true }]]);
  XLSX.utils.book_append_sheet(wb, ws, 'S');
  const e = P.sheetToTable(P.readWorkbook(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), 'e.xlsx'), 'S');
  assert.deepEqual(e.rows, [[1, null], [2, 'TRUE']]);
  assert.throws(() => P.readWorkbook(new Uint8Array([0x50, 0x4B, 3, 4, 0, 0, 0, 0]), 'broken.xlsx'));
});
