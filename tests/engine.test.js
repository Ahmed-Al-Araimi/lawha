'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { XD, ms, time } = require('./helper.js');
const E = XD.engine;

/* A small deterministic table built directly in the contract shape. */
function fixture() {
  const regions = ['North', 'South', 'East', 'West'];
  const products = ['Laptop', 'Phone', 'Tablet', 'Monitor', 'Cable', 'Mouse', 'Desk'];
  const rows = [];
  for (let i = 0; i < 240; i++) {
    const region = i % 23 === 0 ? null : regions[(i * 7) % 4];
    const product = products[(i * 3 + (i >> 3)) % 7];
    const date = ms(2023, 1, 1) + ((i * 5) % 730) * 86400000;
    const sales = i % 31 === 0 ? null : ((i * 37) % 500) + 10.5;
    const units = (i % 9) + 1;
    rows.push([i + 1, date, region, product, sales, units, 'C' + (i % 50)]);
  }
  const num = (name, role, kind) => ({ name, type: 'number', role, distinct: 0, nulls: 0, format: { kind: kind || 'number', decimals: kind === 'integer' ? 0 : 2, symbol: '' }, lang: 'en' });
  const cat = (name) => ({ name, type: 'category', role: 'dimension', distinct: 0, nulls: 0, format: { kind: 'text', decimals: 0, symbol: '' }, lang: 'en' });
  return {
    name: 'T', lang: 'en', headerRow: 0, warnings: [],
    columns: [num('ID', 'id', 'integer'), { name: 'Date', type: 'date', role: 'time', distinct: 0, nulls: 0, format: { kind: 'date', decimals: 0, symbol: '' }, lang: 'en' },
      cat('Region'), cat('Product'), num('Sales', 'measure'), num('Units', 'measure', 'integer'), cat('Customer')],
    rows
  };
}
const IDX = { ID: 0, Date: 1, Region: 2, Product: 3, Sales: 4, Units: 5, Customer: 6 };

function brute(rows, keyFn, valFn, agg) {
  const groups = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const out = new Map();
  for (const [k, list] of groups) out.set(k, aggregate(list, valFn, agg));
  return out;
}
function aggregate(list, valFn, agg) {
  if (agg === 'rows') return list.length;
  const vals = list.map(valFn).filter((v) => v != null);
  switch (agg) {
    case 'sum': return vals.reduce((a, b) => a + b, 0);
    case 'count': return vals.length;
    case 'avg': return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    case 'min': return vals.length ? Math.min(...vals) : null;
    case 'max': return vals.length ? Math.max(...vals) : null;
    case 'distinct': return new Set(vals).size;
    case 'median': {
      if (!vals.length) return null;
      const s = vals.slice().sort((a, b) => a - b), h = s.length >> 1;
      return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
    }
  }
}
const near = (a, b, msg) => { if (a == null || b == null) assert.equal(a, b, msg); else assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`); };

test('all aggregations match a brute-force computation, per group and in total', () => {
  const t = fixture(), m = E.createModel(t);
  for (const agg of ['sum', 'avg', 'count', 'distinct', 'min', 'max', 'median']) {
    const res = m.query({ type: 'bar', dimension: 'Region', measures: [{ field: 'Sales', agg }, { field: '*', agg: 'count' }] });
    const exp = brute(t.rows, (r) => r[IDX.Region], (r) => r[IDX.Sales], agg);
    const cnt = brute(t.rows, (r) => r[IDX.Region], null, 'rows');
    assert.equal(res.categories.length, 5, agg);                              // 4 regions + (Blank)
    res.keys.forEach((key, i) => {
      near(res.series[0].data[i], exp.get(key), agg + ' ' + key);
      assert.equal(res.series[1].data[i], cnt.get(key));
    });
    near(res.total[0], aggregate(t.rows, (r) => r[IDX.Sales], agg), 'total ' + agg);
    assert.equal(res.total[1], 240);
    assert.equal(res.series[0].agg, agg);
    assert.equal(res.series[0].field, 'Sales');
  }
  const blank = m.query({ type: 'bar', dimension: 'Region', measures: [{ field: 'Sales', agg: 'sum' }], sort: { by: 'label', dir: 'asc' } });
  assert.deepEqual(blank.categories, ['East', 'North', 'South', 'West', '(Blank)']);
  assert.equal(blank.keys[4], null);
  // distinct count of a text field, count of a text field; a sum of text has no value (never a silent count)
  const d = m.query({ type: 'kpi', dimension: null, measures: [{ field: 'Customer', agg: 'distinct' }, { field: 'Region', agg: 'count' }, { field: 'Region', agg: 'sum' }] });
  assert.deepEqual(d.total, [50, 240 - t.rows.filter((r) => r[IDX.Region] == null).length, null]);
  assert.deepEqual(d.invalid, ['Region']);
  assert.deepEqual(d.categories, ['All']);
});

test('sum / avg / min / max / median of a text column give empty values, not row counts', () => {
  const t = fixture(), m = E.createModel(t);
  for (const agg of ['sum', 'avg', 'min', 'max', 'median']) {
    const res = m.query({ type: 'bar', dimension: 'Region', measures: [{ field: 'Customer', agg }] });
    assert.equal(res.categories.length, 5, agg);
    assert.ok(res.series[0].data.every((v) => v === null), agg);
    assert.deepEqual(res.total, [null], agg);
    assert.deepEqual(res.invalid, ['Customer'], agg);
    const stacked = m.query({ type: 'column', dimension: 'Region', series: 'Product', measures: [{ field: 'Customer', agg }] });
    assert.equal(stacked.series.length, 7, agg);
    assert.ok(stacked.series.every((s) => s.data.every((v) => v === null)), agg + ' with series');
  }
  // a date column can be counted and has a first / last value, but no total
  const dt = m.query({ type: 'kpi', measures: [{ field: 'Date', agg: 'sum' }, { field: 'Date', agg: 'max' }, { field: 'Date', agg: 'count' }] });
  assert.equal(dt.total[0], null);
  assert.equal(typeof dt.total[1], 'number');
  assert.ok(dt.total[2] > 0);
  assert.equal(m.query({ type: 'kpi', measures: [{ field: 'Sales', agg: 'sum' }] }).invalid, undefined);
});

test('week buckets start on the day the table asks for (Sunday for Arabic sheets)', () => {
  const day = (y, mo, d) => Date.UTC(y, mo - 1, d);
  const rows = [];
  for (let i = 0; i < 21; i++) rows.push([day(2024, 1, 1) + i * 86400000, 1]);      // Mon 1 Jan 2024 .. Sun 21 Jan
  const cols = [
    { name: 'D', type: 'date', role: 'time', distinct: 21, nulls: 0, min: rows[0][0], max: rows[20][0], format: { kind: 'date', decimals: 0, symbol: '' }, lang: 'en' },
    { name: 'V', type: 'number', role: 'measure', distinct: 1, nulls: 0, min: 1, max: 1, sum: 21, format: { kind: 'integer', decimals: 0, symbol: '' }, lang: 'en' }
  ];
  const q = { type: 'line', dimension: 'D', dateGrain: 'week', measures: [{ field: 'V', agg: 'sum' }], sort: { by: 'label', dir: 'asc' } };
  const mon = E.createModel({ name: 't', columns: cols, rows, lang: 'en' }).query(q);
  assert.deepEqual(mon.series[0].data, [7, 7, 7]);
  assert.equal(mon.keys[0].min, day(2024, 1, 1));
  const sun = E.createModel({ name: 't', columns: cols, rows, lang: 'ar', weekStart: 0 }).query(q);
  assert.deepEqual(sun.series[0].data, [6, 7, 7, 1]);
  assert.equal(sun.keys[0].min, day(2023, 12, 31));
  assert.equal(new Date(sun.keys[1].min).getUTCDay(), 0);
  const sat = E.createModel({ name: 't', columns: cols, rows, lang: 'ar', weekStart: 6 });
  assert.equal(new Date(sat.query(q).keys[1].min).getUTCDay(), 6);
  sat.weekStart = 1;                                                               // a setting can change it later
  assert.equal(new Date(sat.query(q).keys[1].min).getUTCDay(), 1);
});

test('date grains: year, quarter, month, week, day and auto', () => {
  const t = fixture(), m = E.createModel(t);
  const label = { year: (d) => String(d.getUTCFullYear()), quarter: (d) => 'Q' + (Math.floor(d.getUTCMonth() / 3) + 1) + ' ' + d.getUTCFullYear() };
  for (const grain of ['year', 'quarter', 'month', 'week', 'day']) {
    const res = m.query({ type: 'line', dimension: 'Date', dateGrain: grain, measures: [{ field: 'Units', agg: 'sum' }] });
    assert.equal(res.grain, grain);
    // every row falls in exactly one [min, max) bucket and bucket sums match
    let total = 0;
    res.keys.forEach((k, i) => {
      const inside = t.rows.filter((r) => r[IDX.Date] >= k.min && r[IDX.Date] < k.max);
      assert.equal(res.series[0].data[i], inside.reduce((a, r) => a + r[IDX.Units], 0), grain + ' ' + res.categories[i]);
      total += inside.length;
      if (i) assert.equal(k.min, res.keys[i - 1].max, 'contiguous buckets (gaps are filled)');
      if (label[grain]) assert.equal(res.categories[i], label[grain](new Date(k.min)));
    });
    assert.equal(total, 240, grain);
  }
  const y = m.query({ type: 'line', dimension: 'Date', dateGrain: 'year', measures: [{ field: '*', agg: 'count' }] });
  assert.deepEqual(y.categories, ['2023', '2024']);
  assert.deepEqual(y.keys[0], { min: ms(2023, 1, 1), max: ms(2024, 1, 1) });
  const q = m.query({ type: 'line', dimension: 'Date', dateGrain: 'quarter', measures: [{ field: '*', agg: 'count' }] });
  assert.equal(q.categories.length, 8);
  const mo = m.query({ type: 'line', dimension: 'Date', dateGrain: 'month', measures: [{ field: '*', agg: 'count' }] }, { lang: 'ar' });
  assert.equal(mo.categories.length, 24);
  assert.match(mo.categories[0], /يناير/);
  const w = m.query({ type: 'line', dimension: 'Date', dateGrain: 'week', measures: [{ field: '*', agg: 'count' }] });
  assert.equal(new Date(w.keys[0].min).getUTCDay(), 1);                        // weeks start on Monday
  assert.equal(w.keys[0].max - w.keys[0].min, 7 * 86400000);
  // auto picks by the span of the (filtered) data
  assert.equal(m.query({ type: 'line', dimension: 'Date', dateGrain: 'auto', measures: [] }).grain, 'month');
  m.setFilter('s', { field: 'Date', kind: 'range', min: ms(2023, 3, 1), max: ms(2023, 3, 20) });
  assert.equal(m.query({ type: 'line', dimension: 'Date', dateGrain: 'auto', measures: [] }).grain, 'day');
  m.setFilter('s', { field: 'Date', kind: 'range', min: ms(2023, 3, 1), max: ms(2023, 7, 1) });
  assert.equal(m.query({ type: 'line', dimension: 'Date', dateGrain: null, measures: [] }).grain, 'week');
  assert.equal(E.autoGrain(ms(2000, 1, 1), ms(2024, 1, 1)), 'year');
  assert.equal(E.autoGrain(ms(2016, 1, 1), ms(2024, 1, 1)), 'quarter');
  // a year-only column never goes finer than a year
  const yt = { name: 'Y', lang: 'en', columns: [{ name: 'Year', type: 'date', role: 'time', grain: 'year', format: { kind: 'date' } }, { name: 'V', type: 'number', role: 'measure', format: { kind: 'integer', decimals: 0 } }], rows: [[ms(2021, 1, 1), 1], [ms(2022, 1, 1), 2], [ms(2024, 1, 1), 4]] };
  const yr = E.createModel(yt).query({ type: 'line', dimension: 'Year', dateGrain: 'month', measures: [{ field: 'V', agg: 'sum' }] });
  assert.deepEqual(yr.categories, ['2021', '2022', '2023', '2024']);
  assert.deepEqual(yr.series[0].data, [1, 2, 0, 4]);                           // empty year shown as zero
});

test('series (second dimension) pivots the first measure', () => {
  const t = fixture(), m = E.createModel(t);
  const res = m.query({ type: 'column', dimension: 'Product', series: 'Region', measures: [{ field: 'Sales', agg: 'sum' }], sort: { by: 'label', dir: 'asc' }, stacked: true });
  assert.deepEqual(res.categories, ['Cable', 'Desk', 'Laptop', 'Monitor', 'Mouse', 'Phone', 'Tablet']);
  assert.equal(res.series.length, 5);
  assert.equal(res.series[res.series.length - 1].name, '(Blank)');
  assert.equal(res.seriesField, 'Region');
  const exp = brute(t.rows, (r) => r[IDX.Product] + '|' + r[IDX.Region], (r) => r[IDX.Sales], 'sum');
  res.series.forEach((s) => res.categories.forEach((c, i) => near(s.data[i], exp.get(c + '|' + s.key) || 0, c + '/' + s.name)));
  // series are ordered by their totals (largest first), row/column totals are provided
  const totals = res.series.slice(0, 4).map((s) => s.data.reduce((a, b) => a + b, 0));
  assert.deepEqual(totals, totals.slice().sort((a, b) => b - a));
  res.colTotals.forEach((v, j) => near(v, res.series[j].data.reduce((a, b) => a + b, 0), 'col total'));
  res.rowTotals.forEach((v, i) => near(v, res.series.reduce((a, s) => a + s.data[i], 0), 'row total'));
  near(res.total[0], aggregate(t.rows, (r) => r[IDX.Sales], 'sum'), 'grand total');
  // average pivots use null for empty cells and a real average for totals
  const avg = m.query({ type: 'matrix', dimension: 'Region', series: 'Product', measures: [{ field: 'Sales', agg: 'avg' }] });
  const expAvg = brute(t.rows, (r) => r[IDX.Region], (r) => r[IDX.Sales], 'avg');
  avg.keys.forEach((k, i) => near(avg.rowTotals[i], expAvg.get(k), 'avg row total'));
  // too many series members are folded into "Other"
  const many = m.query({ type: 'column', dimension: 'Region', series: 'Customer', measures: [{ field: 'Units', agg: 'sum' }] }, { maxSeries: 6 });
  assert.equal(many.series.length, 6);
  assert.equal(many.series[5].name, 'Other');
  assert.equal(many.series[5].key.other, true);
  near(many.series.reduce((a, s) => a + s.data.reduce((x, y) => x + y, 0), 0), aggregate(t.rows, (r) => r[IDX.Units], 'sum'), 'nothing lost');
  // a date series uses date buckets
  const ds = m.query({ type: 'column', dimension: 'Region', series: 'Date', seriesGrain: 'year', measures: [{ field: '*', agg: 'count' }] });
  assert.deepEqual(ds.series.map((s) => s.name), ['2023', '2024']);
});

test('sort by value / label, both directions; month-ordered categories', () => {
  const t = fixture(), m = E.createModel(t);
  const v = (sort) => m.query({ type: 'bar', dimension: 'Product', measures: [{ field: 'Units', agg: 'sum' }], sort });
  const desc = v({ by: 'value', dir: 'desc' }).series[0].data, asc = v({ by: 'value', dir: 'asc' }).series[0].data;
  assert.deepEqual(desc, desc.slice().sort((a, b) => b - a));
  assert.deepEqual(asc, desc.slice().reverse());
  assert.deepEqual(v({ by: 'label', dir: 'desc' }).categories, ['Tablet', 'Phone', 'Mouse', 'Monitor', 'Laptop', 'Desk', 'Cable']);
  assert.deepEqual(v(undefined).series[0].data, desc);                          // default: value desc for categories
  const mt = { name: 'M', lang: 'en', columns: [{ name: 'Month', type: 'category', role: 'dimension', order: ['Jan', 'Feb', 'Mar', 'Dec'], format: { kind: 'text' } }, { name: 'V', type: 'number', role: 'measure', format: { kind: 'integer', decimals: 0 } }],
    rows: [['Dec', 1], ['Feb', 9], ['Jan', 3], ['Mar', 5], ['Feb', 1]] };
  assert.deepEqual(E.createModel(mt).query({ type: 'column', dimension: 'Month', measures: [{ field: 'V', agg: 'sum' }] }).categories, ['Jan', 'Feb', 'Mar', 'Dec']);
  // numeric dimension sorts numerically, natural sort for text with numbers
  assert.deepEqual(m.query({ type: 'bar', dimension: 'Units', measures: [{ field: '*', agg: 'count' }] }).categories, ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  const cust = m.query({ type: 'bar', dimension: 'Customer', measures: [{ field: '*', agg: 'count' }], sort: { by: 'label', dir: 'asc' } }).categories;
  assert.deepEqual(cust.slice(0, 4).concat(cust.slice(-1)), ['C0', 'C1', 'C2', 'C3', 'C49']);
});

test('topN keeps the largest and folds the rest into Other / أخرى', () => {
  const t = fixture(), m = E.createModel(t);
  const all = m.query({ type: 'bar', dimension: 'Customer', measures: [{ field: 'Sales', agg: 'sum' }, { field: 'Sales', agg: 'avg' }, { field: 'ID', agg: 'distinct' }, { field: 'Sales', agg: 'median' }] });
  const top = m.query({ type: 'bar', dimension: 'Customer', measures: [{ field: 'Sales', agg: 'sum' }, { field: 'Sales', agg: 'avg' }, { field: 'ID', agg: 'distinct' }, { field: 'Sales', agg: 'median' }], topN: 5, others: true });
  assert.equal(all.categories.length, 50);
  assert.equal(top.categories.length, 6);
  assert.deepEqual(top.categories.slice(0, 5), all.categories.slice(0, 5));
  assert.equal(top.categories[5], 'Other');
  assert.equal(top.othersCount, 45);
  assert.deepEqual(top.keys[5], { other: true, except: top.keys.slice(0, 5) });
  const rest = t.rows.filter((r) => !top.keys.slice(0, 5).includes(r[IDX.Customer]));
  near(top.series[0].data[5], aggregate(rest, (r) => r[IDX.Sales], 'sum'), 'others sum');
  near(top.series[1].data[5], aggregate(rest, (r) => r[IDX.Sales], 'avg'), 'others avg');
  near(top.series[2].data[5], rest.length, 'others distinct');
  near(top.series[3].data[5], aggregate(rest, (r) => r[IDX.Sales], 'median'), 'others median');
  near(top.total[0], all.total[0], 'total unchanged');
  // the Others key works as a cross-filter
  m.setFilter('x', { field: 'Customer', kind: 'in', values: [top.keys[5]] });
  assert.equal(m.filteredRowCount(), rest.length);
  m.clearAll();
  const noOthers = m.query({ type: 'bar', dimension: 'Customer', measures: [{ field: 'Sales', agg: 'sum' }], topN: 5, others: false });
  assert.equal(noOthers.categories.length, 5);
  near(noOthers.total[0], all.total[0], 'total still covers everything');
  assert.equal(m.query({ type: 'bar', dimension: 'Customer', measures: [], topN: 3 }, { lang: 'ar' }).categories[3], 'أخرى');
  // topN with a series keeps Other as a row
  const ts = m.query({ type: 'bar', dimension: 'Customer', series: 'Region', measures: [{ field: 'Units', agg: 'sum' }], topN: 4 });
  assert.equal(ts.categories.length, 5);
  near(ts.series.reduce((a, s) => a + s.data.reduce((x, y) => x + y, 0), 0), aggregate(t.rows, (r) => r[IDX.Units], 'sum'), 'pivot with others');
  // hard cap protects charts from huge category counts
  const capped = m.query({ type: 'bar', dimension: 'ID', measures: [{ field: 'Units', agg: 'sum' }] }, { maxCategories: 20 });
  assert.equal(capped.categories.length, 20);
  assert.equal(capped.truncated, true);
});

test('filters: in / range, combination, ignoreKeys, clear, robustness', () => {
  const t = fixture(), m = E.createModel(t);
  const count = (fn) => t.rows.filter(fn).length;
  assert.equal(m.filteredRowCount(), 240);
  m.setFilter('a', { field: 'Region', kind: 'in', values: ['North', 'East'] });
  assert.equal(m.filteredRowCount(), count((r) => r[IDX.Region] === 'North' || r[IDX.Region] === 'East'));
  m.setFilter('b', { field: 'Sales', kind: 'range', min: 100, max: 300 });
  const both = (r) => (r[IDX.Region] === 'North' || r[IDX.Region] === 'East') && r[IDX.Sales] >= 100 && r[IDX.Sales] <= 300;
  assert.equal(m.filteredRowCount(), count(both));
  assert.equal(m.query({ type: 'kpi', measures: [{ field: '*', agg: 'count' }] }).total[0], count(both));
  assert.equal(m.query({ type: 'kpi', measures: [] }, { ignoreKeys: ['b'] }).total[0], count((r) => r[IDX.Region] === 'North' || r[IDX.Region] === 'East'));
  assert.deepEqual(Object.keys(m.getFilters()).sort(), ['a', 'b']);
  m.getFilters().a.values.push('West');                                         // returned filters are copies
  assert.deepEqual(m.getFilters().a.values, ['North', 'East']);
  m.clearFilter('a');
  assert.equal(m.filteredRowCount(), count((r) => r[IDX.Sales] >= 100 && r[IDX.Sales] <= 300));
  m.clearAll();
  assert.equal(m.filteredRowCount(), 240);
  // null (blank) members, date bucket keys, open ranges, exact numbers
  m.setFilter('n', { field: 'Region', kind: 'in', values: [null] });
  assert.equal(m.filteredRowCount(), count((r) => r[IDX.Region] == null));
  const months = m.query({ type: 'line', dimension: 'Date', dateGrain: 'month', measures: [] }, { ignoreKeys: ['n'] });
  m.setFilters({ d: { field: 'Date', kind: 'in', values: [months.keys[0], months.keys[5]] } });
  assert.equal(m.filteredRowCount(), months.series[0].data[0] + months.series[0].data[5]);
  m.setFilters({ r: { field: 'Date', kind: 'range', min: ms(2024, 1, 1), max: null } });
  assert.equal(m.filteredRowCount(), count((r) => r[IDX.Date] >= ms(2024, 1, 1)));
  m.setFilters({ u: { field: 'Units', kind: 'in', values: [1, '2'] } });
  assert.equal(m.filteredRowCount(), count((r) => r[IDX.Units] === 1 || r[IDX.Units] === 2));
  // unknown fields, unknown values and empty selections never throw and never hide everything by accident
  m.setFilters({ z: { field: 'Nope', kind: 'in', values: ['x'] } });
  assert.equal(m.filteredRowCount(), 240);
  m.setFilter('e', { field: 'Region', kind: 'in', values: [] });
  assert.deepEqual(Object.keys(m.getFilters()), ['z']);
  m.setFilter('q', { field: 'Region', kind: 'in', values: ['Atlantis'] });
  assert.equal(m.filteredRowCount(), 0);
  const empty = m.query({ type: 'bar', dimension: 'Product', measures: [{ field: 'Sales', agg: 'sum' }, { field: 'Sales', agg: 'avg' }] });
  assert.deepEqual([empty.categories, empty.total], [[], [0, null]]);
  assert.deepEqual(m.query({ type: 'table' }).rows, []);
});

test('onChange fires after every filter change and can be unsubscribed', () => {
  const m = E.createModel(fixture());
  const seen = [];
  const off = m.onChange((filters) => seen.push(Object.keys(filters).join(',')));
  m.setFilter('a', { field: 'Region', kind: 'in', values: ['North'] });
  m.setFilter('b', { field: 'Units', kind: 'range', min: 2, max: 4 });
  m.clearFilter('a');
  m.clearFilter('missing');                    // nothing changed: no event
  m.clearAll();
  m.clearAll();                                // already empty: no event
  m.setFilters({ c: { field: 'Region', kind: 'in', values: ['South'] } });
  assert.deepEqual(seen, ['a', 'a,b', 'b', '', 'c']);
  off();
  m.clearAll();
  assert.equal(seen.length, 5);
  m.onChange(() => { throw new Error('listener bug'); });
  const realError = console.error; console.error = () => {};
  try { assert.doesNotThrow(() => m.setFilter('a', { field: 'Region', kind: 'in', values: ['North'] })); } finally { console.error = realError; }
});

test('distinctValues respects the other filters but not its own; fieldRange', () => {
  const t = fixture(), m = E.createModel(t);
  const all = m.distinctValues('Region');
  assert.deepEqual(all.map((x) => x.count), all.map((x) => x.count).slice().sort((a, b) => b - a));
  assert.equal(all.reduce((a, x) => a + x.count, 0), 240);
  assert.ok(all.some((x) => x.value === null && x.label === '(Blank)'));
  m.setFilter('slicer:Region', { field: 'Region', kind: 'in', values: ['North'] });
  m.setFilter('slicer:Product', { field: 'Product', kind: 'in', values: ['Laptop', 'Phone'] });
  const reg = m.distinctValues('Region');
  const expected = brute(t.rows.filter((r) => r[IDX.Product] === 'Laptop' || r[IDX.Product] === 'Phone'), (r) => r[IDX.Region], null, 'rows');
  assert.equal(reg.length, expected.size);
  reg.forEach((x) => assert.equal(x.count, expected.get(x.value)));
  const prod = m.distinctValues('Product');
  assert.equal(prod.reduce((a, x) => a + x.count, 0), t.rows.filter((r) => r[IDX.Region] === 'North').length);
  assert.deepEqual(m.distinctValues('Product', { search: 'lap' }).map((x) => x.value), ['Laptop']);
  assert.equal(m.distinctValues('Customer', { limit: 5 }).length, 5);
  assert.deepEqual(m.distinctValues('Nope'), []);
  // a selected value stays listed even when the other filters leave it with no rows
  m.setFilter('slicer:Region', { field: 'Region', kind: 'in', values: ['North'] });
  m.setFilter('x', { field: 'ID', kind: 'range', min: 2, max: 2 });
  const kept = m.distinctValues('Region');
  assert.ok(kept.some((x) => x.value === 'North' && x.count === 0));
  m.clearAll();
  const units = m.distinctValues('Units');
  assert.equal(units.length, 9);
  assert.equal(typeof units[0].value, 'number');
  m.setFilter('p', { field: 'Region', kind: 'in', values: ['South'] });
  m.setFilter('d', { field: 'Date', kind: 'range', min: ms(2023, 6, 1), max: ms(2023, 6, 30) });
  const range = m.fieldRange('Date');
  const south = t.rows.filter((r) => r[IDX.Region] === 'South').map((r) => r[IDX.Date]);
  assert.deepEqual(range, { min: Math.min(...south), max: Math.max(...south), fullMin: ms(2023, 1, 1), fullMax: Math.max(...t.rows.map((r) => r[IDX.Date])) });
  assert.deepEqual(m.fieldRange('Region'), { min: null, max: null, fullMin: null, fullMax: null });
});

test('table results: paging, limits, sorting, chosen columns, summarised tables', () => {
  const t = fixture(), m = E.createModel(t);
  const first = m.query({ type: 'table' });
  assert.deepEqual(first.columns, ['ID', 'Date', 'Region', 'Product', 'Sales', 'Units', 'Customer']);
  assert.equal(first.rows.length, 200);
  assert.equal(first.totalRows, 240);
  assert.deepEqual(first.rows[0], t.rows[0]);
  assert.equal(first.columnInfo[1].type, 'date');
  const page = m.query({ type: 'table', columns: ['Product', 'Sales', 'Nope'] }, { limit: 10, offset: 235 });
  assert.deepEqual(page.columns, ['Product', 'Sales']);
  assert.equal(page.rows.length, 5);
  assert.deepEqual(page.rows[4], [t.rows[239][IDX.Product], t.rows[239][IDX.Sales]]);
  const sorted = m.query({ type: 'table' }, { limit: 240, sort: { column: 'Sales', dir: 'desc' } }).rows.map((r) => r[IDX.Sales]);
  const nonNull = sorted.filter((v) => v != null);
  assert.deepEqual(nonNull, nonNull.slice().sort((a, b) => b - a));
  assert.equal(sorted[239], null);                                              // empty cells last
  const byText = m.query({ type: 'table', tableSort: { column: 'Product', dir: 'asc' } }, { limit: 240 }).rows.map((r) => r[IDX.Product]);
  assert.deepEqual(byText, byText.slice().sort());
  m.setFilter('f', { field: 'Region', kind: 'in', values: ['West'] });
  const filtered = m.query({ type: 'table' }, { limit: 1000 });
  assert.equal(filtered.rows.length, t.rows.filter((r) => r[IDX.Region] === 'West').length);
  assert.ok(filtered.rows.every((r) => r[IDX.Region] === 'West'));
  assert.deepEqual(filtered.total, [filtered.rows.length]);
  m.clearAll();
  const sum = m.query({ type: 'table', dimension: 'Region', measures: [{ field: 'Sales', agg: 'sum' }, { field: '*', agg: 'count' }] }, { limit: 3 });
  assert.deepEqual(sum.columns, ['Region', 'Sales', 'Records']);
  assert.equal(sum.rows.length, 3);
  assert.equal(sum.totalRows, 5);
  assert.equal(sum.rows[0][1], sum.series[0].data[0]);
});

test('matrix and scatter results', () => {
  const t = fixture(), m = E.createModel(t);
  const mx = m.query({ type: 'matrix', dimension: 'Product', series: 'Region', measures: [{ field: '*', agg: 'count' }], sort: { by: 'label', dir: 'asc' } });
  assert.equal(mx.categories.length, 7);
  assert.equal(mx.series.length, 5);
  assert.equal(mx.rowTotals.reduce((a, b) => a + b, 0), 240);
  assert.equal(mx.colTotals.reduce((a, b) => a + b, 0), 240);
  assert.equal(mx.total[0], 240);
  // scatter with a dimension: one point per member (two aggregated measures)
  const sc = m.query({ type: 'scatter', dimension: 'Customer', measures: [{ field: 'Sales', agg: 'sum' }, { field: 'Units', agg: 'avg' }] });
  assert.equal(sc.points.length, 50);
  assert.deepEqual(sc.points[3], [sc.series[0].data[3], sc.series[1].data[3]]);
  assert.equal(sc.sampled, false);
  // scatter without a dimension: raw rows, sampled down to a cap
  const raw = m.query({ type: 'scatter', dimension: null, measures: [{ field: 'Sales', agg: 'sum' }, { field: 'Units', agg: 'sum' }] }, { maxPoints: 50 });
  const valid = t.rows.filter((r) => r[IDX.Sales] != null).length;
  assert.equal(raw.pointCount, valid);
  assert.ok(raw.points.length <= 50 && raw.points.length >= 45);
  assert.equal(raw.sampled, true);
  assert.deepEqual(raw.points[0], [t.rows[1][IDX.Sales], t.rows[1][IDX.Units]]);
  const full = m.query({ type: 'scatter', measures: [{ field: 'Sales', agg: 'sum' }, { field: 'Units', agg: 'sum' }, { field: 'ID', agg: 'sum' }] });
  assert.equal(full.points.length, valid);
  assert.equal(full.points[0].length, 3);
  assert.equal(full.sampled, false);
  assert.deepEqual(m.query({ type: 'scatter', measures: [{ field: 'Sales', agg: 'sum' }] }).points, []);
});

test('result metadata: labels, formats, Arabic labels; vanished fields degrade gracefully', () => {
  const t = fixture(), m = E.createModel(t);
  const res = m.query({ type: 'bar', dimension: 'Region', measures: [{ field: 'Sales', agg: 'avg' }, { field: 'Units', agg: 'sum', label: 'Pieces' }, { field: '*', agg: 'count' }] }, { lang: 'ar' });
  assert.deepEqual(res.series.map((s) => s.name), ['متوسط Sales', 'Pieces', 'عدد السجلات']);
  assert.deepEqual(res.formats.map((f) => f.kind), ['number', 'integer', 'integer']);
  assert.ok(res.categories.includes('(فارغ)'));
  assert.deepEqual(res.dimension, { field: 'Region', type: 'category', grain: null });
  assert.equal(res.rowCount, 240);
  assert.equal(E.measureLabel({ field: 'Sales', agg: 'sum' }, 'en'), 'Sales');
  assert.equal(E.measureLabel({ field: '*', agg: 'count' }, 'en'), 'Records');
  const gone = m.query({ type: 'bar', dimension: 'Gone', series: 'AlsoGone', measures: [{ field: 'Missing', agg: 'sum' }] });
  assert.deepEqual(gone.categories, ['All']);
  assert.deepEqual(gone.series.map((s) => [s.field, s.agg, s.data]), [['*', 'count', [240]]]);
  assert.doesNotThrow(() => m.query({}));
  assert.doesNotThrow(() => m.query(null));
  const emptyModel = E.createModel({ name: 'E', columns: [], rows: [] });
  assert.equal(emptyModel.filteredRowCount(), 0);
  assert.deepEqual(emptyModel.query({ type: 'kpi', measures: [] }).total, [0]);
  assert.deepEqual(emptyModel.query({ type: 'table' }).rows, []);
});

test('performance: 200k rows x 30 columns', () => {
  const N = 200000, C = 30;
  const columns = [], rows = new Array(N);
  for (let c = 0; c < C; c++) {
    if (c === 0) columns.push({ name: 'Date', type: 'date', role: 'time', format: { kind: 'date' } });
    else if (c < 10) columns.push({ name: 'Dim' + c, type: 'category', role: 'dimension', format: { kind: 'text' } });
    else columns.push({ name: 'M' + c, type: 'number', role: 'measure', format: { kind: 'number', decimals: 2 } });
  }
  const cards = [0, 4, 8, 20, 50, 200, 1000, 5000, 3, 12];
  const labels = cards.map((k, c) => Array.from({ length: k }, (_, i) => 'D' + c + '-' + i));
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const start = ms(2019, 1, 1);
  for (let i = 0; i < N; i++) {
    const r = new Array(C);
    r[0] = start + Math.floor(rnd() * 2000) * 86400000;
    for (let c = 1; c < 10; c++) r[c] = labels[c][Math.floor(rnd() * cards[c])];
    for (let c = 10; c < C; c++) r[c] = Math.round(rnd() * 100000) / 100;
    rows[i] = r;
  }
  const table = { name: 'Big', lang: 'en', columns, rows };
  const timings = {};
  const model = time(() => E.createModel(table));
  timings.createModel = model.ms;
  const m = model.out;
  const run = (name, fn) => { const r = time(fn); timings[name] = r.ms; return r.out; };
  run('kpi sum (cold column)', () => m.query({ type: 'kpi', measures: [{ field: 'M10', agg: 'sum' }] }));
  run('bar by Dim3 (2 measures)', () => m.query({ type: 'bar', dimension: 'Dim3', measures: [{ field: 'M10', agg: 'sum' }, { field: 'M11', agg: 'avg' }], topN: 10 }));
  run('line by month', () => m.query({ type: 'line', dimension: 'Date', dateGrain: 'auto', measures: [{ field: 'M12', agg: 'sum' }] }));
  run('stacked Dim2 x Dim8', () => m.query({ type: 'column', dimension: 'Dim2', series: 'Dim8', measures: [{ field: 'M13', agg: 'sum' }], stacked: true }));
  run('matrix Dim5 x Dim9', () => m.query({ type: 'matrix', dimension: 'Dim5', series: 'Dim9', measures: [{ field: 'M14', agg: 'sum' }] }));
  run('topN over 5000 members', () => m.query({ type: 'bar', dimension: 'Dim7', measures: [{ field: 'M15', agg: 'sum' }], topN: 15 }));
  run('median + distinct by Dim4', () => m.query({ type: 'bar', dimension: 'Dim4', measures: [{ field: 'M16', agg: 'median' }, { field: 'Dim7', agg: 'distinct' }] }));
  run('set 2 filters', () => { m.setFilter('a', { field: 'Dim1', kind: 'in', values: ['D1-0', 'D1-2'] }); m.setFilter('b', { field: 'Date', kind: 'range', min: ms(2020, 1, 1), max: ms(2022, 12, 31) }); });
  const filtered = run('filtered bar by Dim3', () => m.query({ type: 'bar', dimension: 'Dim3', measures: [{ field: 'M10', agg: 'sum' }] }));
  run('distinctValues Dim6', () => m.distinctValues('Dim6'));
  run('table page sorted by M10', () => m.query({ type: 'table' }, { limit: 100, sort: { column: 'M10', dir: 'desc' } }));
  run('scatter raw (sampled)', () => m.query({ type: 'scatter', measures: [{ field: 'M10', agg: 'sum' }, { field: 'M11', agg: 'sum' }] }));
  run('warm dashboard refresh (8 queries)', () => {
    m.setFilter('a', { field: 'Dim1', kind: 'in', values: ['D1-1'] });
    for (let k = 0; k < 4; k++) m.query({ type: 'kpi', measures: [{ field: 'M1' + k, agg: 'sum' }] });
    m.query({ type: 'line', dimension: 'Date', dateGrain: 'auto', measures: [{ field: 'M12', agg: 'sum' }] });
    m.query({ type: 'bar', dimension: 'Dim3', measures: [{ field: 'M10', agg: 'sum' }], topN: 10 });
    m.query({ type: 'donut', dimension: 'Dim8', measures: [{ field: 'M10', agg: 'sum' }] });
    m.query({ type: 'table' }, { limit: 100 });
  });
  console.log('\n  engine timings, 200,000 rows x 30 columns (ms):');
  for (const [k, v] of Object.entries(timings)) console.log('    ' + k.padEnd(36) + v.toFixed(1).padStart(8));
  // correctness spot check under filters
  let expected = 0, count = 0;
  for (const r of rows) if ((r[1] === 'D1-0' || r[1] === 'D1-2') && r[0] >= ms(2020, 1, 1) && r[0] <= ms(2022, 12, 31)) { expected += r[10]; count++; }
  near(filtered.total[0], expected, 'filtered total');
  assert.equal(filtered.rowCount, count);
  // generous ceilings: an interactive dashboard needs every query well under a second
  assert.ok(timings.createModel < 1500, 'createModel ' + timings.createModel);
  for (const [k, v] of Object.entries(timings)) assert.ok(v < 2500, k + ' took ' + v.toFixed(0) + 'ms');
  assert.ok(timings['warm dashboard refresh (8 queries)'] < 1500);
});
