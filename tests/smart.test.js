'use strict';
// XD.forecast, XD.insights, XD.ask and visual filters. Expected numbers are computed here, not read back.
const test = require('node:test');
const assert = require('node:assert/strict');
const { XD, readSample, table, ms } = require('./helper.js');

const load = (f) => { const wb = readSample(f); const b = XD.parse.bestSheet(wb); return XD.engine.createModel(XD.parse.sheetToTable(wb, b.name || b)); };
const plain = (s) => String(s).replace(/[\u2066-\u2069\u200E\u200F]/g, '');
const en = load('sales-en.xlsx'), ar = load('sales-ar.xlsx'), hr = load('hr-ar.csv');
const ix = (m, n) => m.table.columns.findIndex((c) => c.name === n);
const total = (m, field, keep) => m.table.rows.reduce((s, r) => s + (!keep || keep(r) ? r[ix(m, field)] || 0 : 0), 0);
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test('visual filters apply to one visual only, on top of the dashboard filters', () => {
  const v = { type: 'kpi', measures: [{ field: 'Sales', agg: 'sum' }], filters: [{ field: 'Region', kind: 'in', values: ['North'] }] };
  near(en.query(v).total[0], total(en, 'Sales', (r) => r[ix(en, 'Region')] === 'North'));
  near(en.query({ ...v, filters: null }).total[0], total(en, 'Sales'));
  en.setFilter('x', { field: 'Category', kind: 'in', values: ['Furniture'] });
  near(en.query(v).total[0], total(en, 'Sales', (r) => r[ix(en, 'Region')] === 'North' && r[ix(en, 'Category')] === 'Furniture'));
  en.clearAll();
});
test('visual filters follow a renamed column and report a missing one', () => {
  const t = table([['region', 'Sales'], ['N', 1], ['S', 2]]);
  const d = { version: 1, pages: [{ id: 'p', name: 'p', visuals: [{ id: 'a', type: 'kpi', measures: [{ field: 'Sales', agg: 'sum' }], filters: [{ field: 'Region', kind: 'in', values: ['N'] }] }, { id: 'b', type: 'kpi', measures: [{ field: 'Sales', agg: 'sum' }], filters: [{ field: 'Gone', kind: 'in', values: ['N'] }] }] }], slicers: [] };
  const r = XD.autodash.rebind(d, t);
  assert.equal(r.dashboard.pages[0].visuals[0].filters[0].field, 'region');
  assert.deepEqual(r.dashboard.pages[0].visuals[1].missing, ['Gone']);
});

test('forecast: a straight line continues, a season repeats, noise stays flat, too little data is refused', () => {
  const line = XD.forecast.run(Array.from({ length: 24 }, (_, i) => 100 + 10 * i), { horizon: 3 });
  assert.equal(line.method, 'trend');
  assert.ok(line.values[0] > 325 && line.values[0] < 350, String(line.values[0]));
  const wave = Array.from({ length: 48 }, (_, i) => 1000 + 300 * Math.sin((i % 12) / 12 * 2 * Math.PI));
  const s = XD.forecast.run(wave, { horizon: 12, season: 12 });
  assert.equal(s.method, 'season');
  s.values.forEach((v, i) => assert.ok(Math.abs(v - wave[i]) < 60, `month ${i}: ${v} vs ${wave[i]}`));
  assert.equal(XD.forecast.run([1, 2, 3], { horizon: 2 }), null);
  assert.equal(XD.forecast.run([], {}), null);
});
test('forecast: the range brackets the value, widens, and never goes below zero for counts', () => {
  const f = XD.forecast.run([5, 0, 3, 9, 1, 0, 7, 2, 4, 0, 6, 1], { horizon: 6 });
  f.values.forEach((v, i) => { assert.ok(f.lo[i] >= 0 && f.lo[i] <= v && v <= f.hi[i]); if (i) assert.ok(f.hi[i] - f.values[i] >= f.hi[i - 1] - f.values[i - 1] - 1e-9); });
});
test('forecast: the 80% range holds about 8 times out of 10 on series it has not seen', () => {
  let a = 12345; const rnd = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  let hit = 0, n = 0;
  for (let k = 0; k < 300; k++) { const y = Array.from({ length: 31 }, (_, i) => 500 + (k % 3) * 4 * i + 40 * gauss()); const f = XD.forecast.run(y.slice(0, 30), { horizon: 1 }); n++; if (y[30] >= f.lo[0] && y[30] <= f.hi[0]) hit++; }
  assert.ok(hit / n > 0.72 && hit / n < 0.95, `coverage ${hit / n}`);
});
test('next buckets step by calendar periods', () => {
  const b = XD.forecast.nextBuckets({ min: ms(2024, 12, 1), max: ms(2025, 1, 1) }, 'month', 2);
  assert.deepEqual(b, [{ min: ms(2025, 1, 1), max: ms(2025, 2, 1) }, { min: ms(2025, 2, 1), max: ms(2025, 3, 1) }]);
});

test('insights: the stated leader and share are true', () => {
  const it = XD.insights.build(en, { lang: 'en' }).find((x) => x.kind === 'leader' && x.visual.dimension === 'Category');
  const share = total(en, 'Sales', (r) => r[ix(en, 'Category')] === 'Electronics') / total(en, 'Sales');
  assert.match(plain(it.title), new RegExp(`^Electronics brings in ${Math.round(share * 100)}%`));
});
test('insights: random numbers with no pattern raise no pattern', () => {
  let a = 7; const rnd = () => { a = (a * 48271) % 2147483647; return a / 2147483647; };
  const rows = [['Day', 'Shop', 'Amount']];
  for (let i = 0; i < 1200; i++) rows.push([new Date(ms(2024, 1, 1) + (i % 300) * 864e5).toISOString().slice(0, 10), 'ABCD'[Math.floor(rnd() * 4)], Math.round(90 + rnd() * 20)]);
  const kinds = XD.insights.build(XD.engine.createModel(table(rows)), { lang: 'en' }).map((x) => x.kind);
  for (const k of ['weekday', 'month', 'odd', 'pareto', 'relation', 'trend']) assert.ok(!kinds.includes(k), `${k} was claimed in noise`);
});
test('insights: a planted spike is found, by its period', () => {
  const rows = [['Month', 'Amount']];
  for (let i = 0; i < 24; i++) rows.push([`${2023 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-10`, i === 14 ? 900 : 200 + (i % 3) * 5]);
  const it = XD.insights.build(XD.engine.createModel(table(rows)), { lang: 'en' }).find((x) => x.kind === 'odd');
  assert.ok(it && /Mar 2024/.test(plain(it.title)), it && plain(it.title));
});
test('insights: both languages, no unfilled placeholders, and they follow the filters', () => {
  for (const m of [en, ar, hr]) for (const lang of ['en', 'ar']) {
    const list = XD.insights.build(m, { lang });
    assert.ok(list.length >= 3);
    list.forEach((x) => { assert.doesNotMatch(x.title + x.text, /\{\w+\}|undefined|NaN|Infinity/); if (x.visual) assert.ok(m.query({ ...x.visual }).rowCount > 0); });
  }
  const before = JSON.stringify(XD.insights.build(en, { lang: 'en' }));
  en.setFilter('x', { field: 'Region', kind: 'in', values: ['West'] });
  assert.notEqual(JSON.stringify(XD.insights.build(en, { lang: 'en' })), before);
  en.setFilter('x', { field: 'Region', kind: 'in', values: ['nowhere'] });
  assert.deepEqual(XD.insights.build(en, { lang: 'en' }), []);
  en.clearAll();
});
test('explain: the parts add up to the change, for every split', () => {
  for (const m of [en, ar]) {
    const ex = XD.insights.explain(m, null, { lang: 'en' });
    assert.ok(ex.dims.length >= 2);
    ex.dims.forEach((d, i) => {
      near(d.items.reduce((s, x) => s + x.delta, 0), ex.delta);
      const st = XD.insights.steps(ex, i, 'en'), v = st.series[0].data;
      near(v.slice(0, -1).reduce((s, x) => s + x, 0), v[v.length - 1]);
    });
  }
});

/* question -> what it must be read as */
const shape = (v) => [v.type, v.dimension, v.series, v.measures.map((x) => x.agg + ':' + x.field).join('+')];
const CASES = [
  [en, 'total sales', ['kpi', null, null, 'sum:Sales']],
  [en, 'sales by region', ['bar', 'Region', null, 'sum:Sales']],
  [en, 'salse by regoin', ['bar', 'Region', null, 'sum:Sales']],
  [en, 'average unit price by category', ['bar', 'Category', null, 'avg:Unit Price']],
  [en, 'how many orders', ['kpi', null, null, 'count:*']],
  [en, 'how many products', ['kpi', null, null, 'distinct:Product']],
  [en, 'share of sales by category', ['donut', 'Category', null, 'sum:Sales']],
  [en, 'monthly profit trend', ['area', 'Order Date', null, 'sum:Profit']],
  [en, 'sales by region and category', ['bar', 'Region', 'Category', 'sum:Sales']],
  [en, 'relationship between units and profit', ['scatter', null, null, 'sum:Units+sum:Profit']],
  [en, 'المبيعات حسب المنطقة', ['bar', 'Region', null, 'sum:Sales']],
  [ar, 'sales by city', ['bar', 'المدينة', null, 'sum:المبلغ']],
  [ar, 'المبلغ حسب المنطقة والفئة', ['bar', 'المنطقة', 'الفئة', 'sum:المبلغ']],
  [ar, 'متوسط سعر الوحدة لكل فئة', ['bar', 'الفئة', null, 'avg:سعر الوحدة']],
  [ar, 'كم عدد الطلبات', ['kpi', null, null, 'count:*']],
  [ar, 'المبلغ شهريا', ['area', 'التاريخ', null, 'sum:المبلغ']],
  [hr, 'number of rows by القسم', ['bar', 'القسم', null, 'count:*']],
  [hr, 'عدد الصفوف حسب القسم', ['bar', 'القسم', null, 'count:*']],
  [hr, 'كم عدد الموظفين حسب القسم', ['bar', 'القسم', null, 'count:*']],
  [hr, 'متوسط الراتب حسب القسم', ['bar', 'القسم', null, 'avg:الراتب الأساسي']]
];
for (const [m, q, want] of CASES) test('ask: ' + q, () => {
  const p = XD.ask.parse(q, m, { lang: /[\u0600-\u06FF]/.test(q) ? 'ar' : 'en' });
  assert.ok(p.ok, p.reason);
  assert.deepEqual(shape(p.visual), want);
});
test('ask: filters, years, comparisons and exceptions give the right totals', () => {
  const yr = (r) => new Date(r[ix(en, 'Order Date')]).getUTCFullYear(), c = (n) => (r) => r[ix(en, n)];
  const run = (q) => XD.ask.run(q, en, { lang: 'en' }).result.total[0];
  near(run('sales in North in 2024'), total(en, 'Sales', (r) => c('Region')(r) === 'North' && yr(r) === 2024));
  near(run('profit without electronics'), total(en, 'Profit', (r) => c('Category')(r) !== 'Electronics'));
  near(run('Q3 2024 profit'), total(en, 'Profit', (r) => yr(r) === 2024 && [6, 7, 8].includes(new Date(r[ix(en, 'Order Date')]).getUTCMonth())));
  near(run('sales north vs south'), total(en, 'Sales', (r) => ['North', 'South'].includes(c('Region')(r))));
  assert.equal(run('orders over 5000'), en.table.rows.filter((r) => r[ix(en, 'Sales')] >= 5000).length);
  const dubai = XD.ask.run('المبيعات في مسقط', ar, { lang: 'ar' });
  near(dubai.result.total[0], total(ar, 'المبلغ', (r) => r[ix(ar, 'المنطقة')] === 'مسقط'));
});
test('ask: top and bottom lists hold exactly the right members', () => {
  const by = {}; en.table.rows.forEach((r) => { const k = r[ix(en, 'Product')]; by[k] = (by[k] || 0) + r[ix(en, 'Profit')]; });
  const order = Object.keys(by).sort((a, b) => by[b] - by[a]);
  assert.deepEqual(XD.ask.run('top 5 products by profit', en, { lang: 'en' }).result.categories, order.slice(0, 5));
  assert.deepEqual(XD.ask.run('bottom 3 products by profit', en, { lang: 'en' }).result.categories, order.slice(-3).reverse());
  assert.deepEqual(XD.ask.run('أعلى ٥ منتجات من حيث الربح', en, { lang: 'ar' }).result.categories, order.slice(0, 5));
});
test('ask: nonsense is refused, unused words are listed, nothing throws', () => {
  assert.equal(XD.ask.parse('weather tomorrow', en, {}).ok, false);
  assert.equal(XD.ask.parse('', en, {}).ok, false);
  assert.deepEqual(XD.ask.parse('sales by region zebra', en, {}).unused, ['zebra']);
  for (const q of ['؟؟؟', '%%%', '__proto__', 'constructor', 'by by by', 'top', '5', 'top 5', 'sales sales sales', '<script>alert(1)</script>', 'a'.repeat(400), 'بين و', 'last 3', '2024 2023 2022']) for (const m of [en, ar, hr]) for (const lang of ['ar', 'en']) assert.doesNotThrow(() => XD.ask.run(q, m, { lang }), q);
});
test('ask: every suggested question is understood and answered', () => {
  for (const m of [en, ar, hr]) for (const lang of ['en', 'ar']) for (const q of XD.ask.suggest(m, lang)) {
    const r = XD.ask.run(q, m, { lang });
    assert.ok(r.ok, q);
    assert.deepEqual(r.unused, [], q);
    if (r.intent === 'chart') { assert.ok(r.answer && !r.empty, q); assert.doesNotMatch(r.answer, /undefined|NaN|\{\w+\}/); }
  }
});
