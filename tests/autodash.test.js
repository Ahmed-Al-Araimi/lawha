'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { XD, table, dcell, readSample } = require('./helper.js');
const A = XD.autodash, P = XD.parse, E = XD.engine;

const TYPES = ['kpi', 'bar', 'column', 'line', 'area', 'pie', 'donut', 'scatter', 'treemap', 'table', 'matrix', 'combo', 'gauge'];
const AGGS = ['sum', 'avg', 'count', 'distinct', 'min', 'max', 'median'];

/** Structural checks every generated dashboard must pass, plus: every visual must be queryable. */
function checkDashboard(dash, t) {
  assert.equal(dash.version, 1);
  assert.ok(dash.title && typeof dash.title === 'string');
  assert.ok(dash.lang === 'ar' || dash.lang === 'en');
  assert.equal(dash.theme, 'light');
  assert.equal(dash.palette, 'default');
  assert.equal(dash.sheet, t.name);
  assert.equal(dash.pages.length, 1);
  const names = new Set(t.columns.map((c) => c.name));
  const visuals = dash.pages[0].visuals, ids = new Set(), cells = new Set();
  const model = E.createModel(t);
  for (const v of visuals) {
    assert.ok(!ids.has(v.id), 'unique id ' + v.id); ids.add(v.id);
    assert.ok(TYPES.includes(v.type), v.type);
    assert.equal(typeof v.title, 'string');
    assert.ok(v.title.length > 0, 'explicit title');
    if (v.dimension != null) assert.ok(names.has(v.dimension), 'dimension exists: ' + v.dimension);
    if (v.series != null) assert.ok(names.has(v.series), 'series exists: ' + v.series);
    for (const m of v.measures) { assert.ok(m.field === '*' || names.has(m.field), 'measure exists: ' + m.field); assert.ok(AGGS.includes(m.agg)); }
    assert.ok(['value', 'label'].includes(v.sort.by) && ['asc', 'desc'].includes(v.sort.dir));
    assert.equal(typeof v.stacked, 'boolean');
    assert.equal(typeof v.showLabels, 'boolean');
    const l = v.layout;
    assert.ok(Number.isInteger(l.x) && Number.isInteger(l.y) && Number.isInteger(l.w) && Number.isInteger(l.h));
    assert.ok(l.x >= 0 && l.w >= 1 && l.x + l.w <= 12 && l.y >= 0 && l.h >= 1, 'inside the 12-col grid: ' + JSON.stringify(l));
    for (let x = l.x; x < l.x + l.w; x++) for (let y = l.y; y < l.y + l.h; y++) {
      assert.ok(!cells.has(x + ':' + y), 'no overlap at ' + x + ',' + y + ' (' + v.title + ')');
      cells.add(x + ':' + y);
    }
    const res = model.query(v);
    assert.ok(Array.isArray(res.categories) && Array.isArray(res.series) && Array.isArray(res.total));
    if (v.type === 'table') assert.ok(Array.isArray(res.rows) && Array.isArray(res.columns));
  }
  // rows of the grid are fully used (no ragged right edge)
  const byRow = new Map();
  for (const v of visuals) byRow.set(v.layout.y, (byRow.get(v.layout.y) || 0) + v.layout.w);
  for (const [y, w] of byRow) assert.equal(w, 12, 'row at y=' + y + ' fills 12 columns');
  const sids = new Set();
  for (const s of dash.slicers) {
    assert.ok(!sids.has(s.id)); sids.add(s.id);
    assert.ok(names.has(s.field));
    assert.ok(['list', 'dropdown', 'dateRange', 'numberRange'].includes(s.kind));
    const c = t.columns.find((x) => x.name === s.field);
    if (s.kind === 'dateRange') assert.equal(c.type, 'date');
  }
  assert.deepEqual(JSON.parse(JSON.stringify(dash)), dash, 'plain JSON');
  return visuals;
}
const kinds = (visuals) => visuals.map((v) => v.type);
const count = (visuals, type) => visuals.filter((v) => v.type === type).length;

function salesRows(n) {
  const regions = ['North', 'South', 'East', 'West'], cats = ['Hardware', 'Software', 'Services'];
  const products = Array.from({ length: 14 }, (_, i) => 'Product ' + (i + 1));
  const rows = [['Order ID', 'Order Date', 'Region', 'Category', 'Product', 'Units', 'Unit Price', 'Sales']];
  for (let i = 0; i < n; i++) {
    const units = 1 + (i * 7) % 9, price = 10 + (i * 13) % 90;
    rows.push([1000 + i, dcell(2023, 1 + (i % 12), 1 + (i % 28)), regions[i % 4], cats[(i >> 2) % 3], products[(i * 5) % 14], units, price, units * price]);
  }
  return rows;
}

test('build: a typical sales sheet gets KPIs, a trend, ranked bars, a donut, a stacked view, a table and slicers', () => {
  const t = table(salesRows(300));
  const dash = A.build(t);
  const v = checkDashboard(dash, t);
  assert.equal(dash.lang, 'en');
  const kpis = v.filter((x) => x.type === 'kpi');
  assert.ok(kpis.length >= 3 && kpis.length <= 5, 'kpis: ' + kpis.length);
  // cards sit above the charts; with a date column each one carries a monthly series for its sparkline / change
  assert.ok(kpis.every((k) => k.layout.y < 4 && k.layout.h === 2));
  assert.ok(kpis.every((k) => k.dimension === 'Order Date' && k.dateGrain === 'month' && k.sort.by === 'label'));
  if (kpis.length === 5) assert.deepEqual(kpis.map((k) => [k.layout.x, k.layout.y, k.layout.w]), [[0, 0, 4], [4, 0, 4], [8, 0, 4], [0, 2, 6], [6, 2, 6]]);
  assert.equal(E.createModel(t).query(kpis[0]).total[0], t.columns.find((c) => c.name === 'Sales').sum, 'the headline is still the grand total');
  assert.deepEqual(kpis[0].measures, [{ field: 'Sales', agg: 'sum' }]);              // the best measure leads
  assert.equal(kpis[0].title, 'Total Sales');
  assert.ok(kpis.some((k) => k.measures[0].field === '*' && k.measures[0].agg === 'count' && k.title === 'Records'));
  assert.ok(kpis.some((k) => k.measures[0].field === 'Unit Price' && k.measures[0].agg === 'avg'), 'prices are averaged, not summed');
  assert.ok(!v.some((x) => x.measures.some((m) => m.field === 'Order ID')), 'ids are never measures');
  const trend = v.find((x) => x.type === 'line');
  assert.deepEqual([trend.dimension, trend.dateGrain, trend.topN, trend.sort.by], ['Order Date', 'auto', null, 'label']);
  assert.equal(trend.title, 'Sales trend');
  const donut = v.find((x) => x.type === 'donut');
  assert.ok(['Region', 'Category'].includes(donut.dimension));
  const bars = v.filter((x) => x.type === 'bar' || x.type === 'treemap');
  assert.ok(bars.length >= 1);
  assert.ok(bars.some((b) => b.dimension === 'Product' && b.topN === 10 && b.others === true), 'high-cardinality dimension is ranked with topN');
  assert.ok(bars.every((b) => /^.+ by .+$/.test(b.title)));
  const stacked = v.find((x) => x.series);
  assert.ok(stacked && stacked.stacked === true && stacked.series !== stacked.dimension);
  assert.equal(v[v.length - 1].type, 'table');
  assert.equal(v[v.length - 1].layout.w, 12);
  assert.equal(count(v, 'table'), 1);
  assert.ok(v.length <= 12);
  assert.deepEqual(dash.slicers[0], { id: 's1', field: 'Order Date', kind: 'dateRange' });
  assert.ok(dash.slicers.length >= 3 && dash.slicers.length <= 5);
  assert.ok(dash.slicers.some((s) => s.field === 'Region' && s.kind === 'list'));
  assert.ok(dash.slicers.some((s) => s.field === 'Product' && s.kind === 'dropdown'));
  assert.equal(new Set(v.map((x) => x.title)).size, v.length, 'titles are unique');
  // the chosen language can be forced
  const forced = A.build(t, { lang: 'ar', title: 'لوحتي', theme: 'dark' });
  assert.deepEqual([forced.lang, forced.title, forced.theme], ['ar', 'لوحتي', 'dark']);
  assert.equal(forced.pages[0].visuals[0].title, 'إجمالي Sales');
});

test('build: Arabic data gets Arabic titles ("المبيعات حسب المنطقة")', () => {
  const regions = ['مسقط', 'ظفار', 'الباطنة', 'الداخلية', 'الشرقية', 'البريمي', 'الوسطى', 'مسندم'], cats = ['إلكترونيات', 'أثاث', 'ملابس'];
  const rows = [['التاريخ', 'المنطقة', 'الفئة', 'الكمية', 'المبيعات']];
  for (let i = 0; i < 200; i++) rows.push([dcell(2024, 1 + (i % 12), 1 + (i % 27)), regions[i % 8], cats[i % 3], 1 + (i % 6), 50 + (i * 17) % 400]);
  const t = table(rows);
  const dash = A.build(t);
  const v = checkDashboard(dash, t);
  assert.equal(dash.lang, 'ar');
  assert.equal(dash.title, 'لوحة المعلومات');
  assert.equal(dash.pages[0].name, 'نظرة عامة');
  const titles = v.map((x) => x.title);
  assert.ok(titles.includes('المبيعات حسب المنطقة'), titles.join(' | '));
  assert.ok(titles.includes('إجمالي المبيعات'));
  assert.ok(titles.includes('عدد السجلات'));
  assert.ok(titles.includes('اتجاه المبيعات'));
  assert.ok(titles.includes('تفاصيل البيانات'));
  assert.ok(titles.includes('المبيعات حسب الفئة'));
  assert.ok(titles.some((x) => /^المبيعات حسب التاريخ و/.test(x)));
  assert.ok(titles.every((x) => !/[A-Za-z]/.test(x)), 'no English leaks into an Arabic dashboard');
});

test('build degrades gracefully: no numeric column -> counts', () => {
  const rows = [['Name', 'Department', 'City', 'Status']];
  const deps = ['HR', 'IT', 'Sales', 'Ops', 'Finance', 'Legal', 'Support'];
  for (let i = 0; i < 80; i++) rows.push(['Person ' + i, deps[i % 7], ['Muscat', 'Sohar', 'Nizwa'][i % 3], i % 5 ? 'Active' : 'Inactive']);
  const t = table(rows);
  const v = checkDashboard(A.build(t), t);
  const kpis = v.filter((x) => x.type === 'kpi');
  assert.deepEqual(kpis[0].measures, [{ field: '*', agg: 'count' }]);
  // a distinct count is only a headline for a dimension with a real number of members:
  // not "2 statuses" / "3 cities", and not a name column with one member per row
  assert.deepEqual(kpis.slice(1).map((k) => k.measures[0]), [{ field: 'Department', agg: 'distinct' }]);
  assert.equal(kpis[1].title, 'Distinct Department');
  assert.ok(!v.some((x) => x.dimension === 'Name' || x.series === 'Name'), 'no chart counts rows per unique name');
  const charts = v.filter((x) => x.type !== 'kpi' && x.type !== 'table');
  assert.ok(charts.length >= 2);
  assert.ok(charts.every((c) => c.measures.every((m) => m.field === '*' && m.agg === 'count')));
  assert.ok(charts.some((c) => c.title === 'Records by Department'));
  assert.ok(!v.some((x) => x.type === 'line'));
});

test('build degrades gracefully: no dimension, single column, tiny, empty and huge sheets', () => {
  // measures only
  const nums = table([['Height', 'Weight']].concat(Array.from({ length: 40 }, (_, i) => [150 + (i * 7) % 40, 50 + (i * 11) % 45])));
  const vn = checkDashboard(A.build(nums), nums);
  assert.ok(count(vn, 'kpi') >= 3);
  assert.equal(count(vn, 'scatter'), 1);
  assert.equal(vn.find((x) => x.type === 'scatter').dimension, null);
  // one numeric column
  const one = table([['Amount']].concat(Array.from({ length: 25 }, (_, i) => [(i * 37) % 101])));
  const vo = checkDashboard(A.build(one), one);
  assert.deepEqual(vo.filter((x) => x.type === 'kpi').map((k) => k.measures[0].agg), ['sum', 'avg', 'min', 'max', 'count']);
  assert.deepEqual(kinds(vo).filter((k) => k !== 'kpi'), ['table']);
  // one text column
  const names = table([['City']].concat(Array.from({ length: 30 }, (_, i) => [['Muscat', 'Sohar', 'Nizwa', 'Sur'][i % 4]])));
  const vt = checkDashboard(A.build(names), names);
  assert.ok(count(vt, 'kpi') >= 1);
  assert.ok(vt.some((x) => x.type === 'bar' && x.dimension === 'City'));
  // one free-text column: nothing to chart, still a valid dashboard
  const free = table([['Note']].concat(Array.from({ length: 80 }, (_, i) => ['A long unique remark number ' + i + ' about something'])));
  const vf = checkDashboard(A.build(free), free);
  assert.deepEqual(kinds(vf), ['kpi', 'table']);
  // tiny: header + one row, header only, nothing at all
  const tiny = table([['Region', 'Sales'], ['North', 5]]);
  checkDashboard(A.build(tiny), tiny);
  const headerOnly = table([['Region', 'Sales']]);
  assert.equal(headerOnly.rows.length, 0);
  checkDashboard(A.build(headerOnly), headerOnly);
  const nothing = P.tableFromRows([], 'Empty');
  const ve = checkDashboard(A.build(nothing), nothing);
  assert.deepEqual(kinds(ve), ['kpi']);
  assert.doesNotThrow(() => A.build(null));
  assert.doesNotThrow(() => A.build({ name: 'x' }));
  // three rows
  const three = table([['Team', 'Score'], ['A', 5], ['B', 7], ['C', 6]]);
  const v3 = checkDashboard(A.build(three), three);
  assert.ok(v3.some((x) => x.dimension === 'Team'));
  assert.ok(!v3.some((x) => x.series), 'no stacked view on a 3-row sheet');
  // huge: many columns and a dimension with thousands of members
  const wide = [['Date', 'Customer', 'Segment'].concat(Array.from({ length: 40 }, (_, i) => 'Metric ' + (i + 1)))];
  for (let i = 0; i < 6000; i++) wide.push([dcell(2022 + (i % 3), 1 + (i % 12), 1 + (i % 28)), 'Customer ' + (i % 2500), ['SMB', 'Mid', 'Enterprise'][i % 3]].concat(Array.from({ length: 40 }, (_, k) => (i * (k + 3)) % 97)));
  const big = P.tableFromRows(wide.map((r) => r.map((c) => (c && c.t ? new Date((c.v - 25569) * 86400000) : c))), 'Wide');
  const vb = checkDashboard(A.build(big), big);
  assert.ok(count(vb, 'kpi') <= 5);
  assert.ok(vb.length <= 12);
  assert.ok(vb.filter((x) => x.dimension === 'Customer').every((x) => x.topN > 0), 'huge dimensions are always ranked');
  assert.ok(!A.build(big).slicers.some((s) => s.field === 'Customer' && s.kind === 'list'));
});

test('build: year + month sheets trend over the derived period; calendar months stay in order', () => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
  const rows = [['Year', 'Month', 'Branch', 'Revenue']];
  for (let y = 2022; y <= 2024; y++) months.forEach((m, k) => ['A', 'B', 'C'].forEach((b, j) => rows.push([y, m, b, 100 + y - 2022 + k * 3 + j])));
  const t = table(rows);
  const v = checkDashboard(A.build(t), t);
  const trend = v.find((x) => x.type === 'line');
  assert.equal(trend.dimension, 'Period');
  const res = E.createModel(t).query(trend);
  assert.equal(res.grain, 'month');
  assert.equal(res.categories[0], 'Jan 2022');
  // month names alone (no year): a column chart in calendar order
  const m = table([['Month', 'Sales'], ['Mar', 3], ['Jan', 1], ['Feb', 2], ['Jan', 4], ['Dec', 9], ['Mar', 1]]);
  const vm = checkDashboard(A.build(m), m);
  const cal = vm.find((x) => x.dimension === 'Month' && x.type === 'column');
  assert.deepEqual(E.createModel(m).query(cal).categories, ['Jan', 'Feb', 'Mar', 'Dec']);
});

test('titleFor / defaultVisual / place helpers', () => {
  assert.equal(A.titleFor({ type: 'bar', dimension: 'Region', measures: [{ field: 'Sales', agg: 'sum' }] }, 'en'), 'Sales by Region');
  assert.equal(A.titleFor({ type: 'bar', dimension: 'المنطقة', measures: [{ field: 'المبيعات', agg: 'sum' }] }, 'ar'), 'المبيعات حسب المنطقة');
  assert.equal(A.titleFor({ type: 'bar', dimension: 'المنطقة', series: 'الفئة', measures: [{ field: 'المبيعات', agg: 'avg' }] }, 'ar'), 'متوسط المبيعات حسب المنطقة والفئة');
  assert.equal(A.titleFor({ type: 'kpi', measures: [{ field: 'Sales', agg: 'sum' }] }, 'en'), 'Total Sales');
  assert.equal(A.titleFor({ type: 'kpi', measures: [{ field: 'Total Sales', agg: 'sum' }] }, 'en'), 'Total Sales');
  assert.equal(A.titleFor({ type: 'kpi', measures: [{ field: '*', agg: 'count' }] }, 'ar'), 'عدد السجلات');
  assert.equal(A.titleFor({ type: 'table', measures: [] }, 'ar'), 'تفاصيل البيانات');
  assert.equal(A.titleFor({ type: 'scatter', measures: [{ field: 'A', agg: 'sum' }, { field: 'B', agg: 'sum' }] }, 'en'), 'A vs B');
  assert.equal(A.titleFor({ type: 'line', dimension: 'Date', measures: [{ field: '*', agg: 'count' }] }, 'en'), 'Records by Date');
  const t = table(salesRows(120));
  const names = new Set(t.columns.map((c) => c.name));
  const model = E.createModel(t);
  for (const type of ['kpi', 'bar', 'column', 'line', 'area', 'pie', 'donut', 'scatter', 'treemap', 'table', 'matrix', 'combo', 'gauge']) {
    const v = A.defaultVisual(t, type, 'en');
    assert.equal(v.type, type);
    assert.equal(v.title, '');
    if (v.dimension) assert.ok(names.has(v.dimension), type);
    if (v.series) assert.ok(names.has(v.series), type);
    v.measures.forEach((m) => assert.ok(m.field === '*' || names.has(m.field)));
    assert.doesNotThrow(() => model.query(v), type);
  }
  assert.equal(A.defaultVisual(t, 'line').dimension, 'Order Date');
  assert.equal(A.defaultVisual(t, 'combo').measures.length, 2);
  assert.doesNotThrow(() => A.defaultVisual({ columns: [], rows: [] }, 'bar'));
  const existing = [{ layout: { x: 0, y: 0, w: 6, h: 4 } }, { layout: { x: 6, y: 0, w: 3, h: 2 } }];
  assert.deepEqual(A.place(existing, 3, 2), { x: 9, y: 0, w: 3, h: 2 });
  assert.deepEqual(A.place(existing, 6, 4), { x: 6, y: 2, w: 6, h: 4 });
  assert.deepEqual(A.place(existing, 12, 3), { x: 0, y: 4, w: 12, h: 3 });
  assert.deepEqual(A.place([], 6, 4), { x: 0, y: 0, w: 6, h: 4 });
});

test('rebind: same headers just work; renamed spellings match; vanished fields are kept and flagged', () => {
  const t1 = table(salesRows(100));
  const dash = A.build(t1);
  dash.pages[0].visuals.push({ id: 'x1', type: 'table', title: 'Picked', dimension: null, dateGrain: null, series: null, measures: [], columns: ['Region', 'Units', 'Sales'], tableSort: { column: 'Units', dir: 'desc' }, sort: { by: 'label', dir: 'asc' }, topN: null, others: true, stacked: false, showLabels: false, layout: { x: 0, y: 40, w: 12, h: 4 } });
  dash.slicers.push({ id: 's9', field: 'Units', kind: 'numberRange' });
  const frozen = JSON.stringify(dash);
  // identical layout, more rows
  const same = A.rebind(dash, table(salesRows(150)));
  assert.deepEqual(same.missing, []);
  assert.deepEqual(same.dashboard, JSON.parse(frozen));
  assert.equal(JSON.stringify(dash), frozen, 'input is not mutated');
  assert.notEqual(same.dashboard, dash);
  // headers with different case / spacing / Arabic letter variants still bind
  const renamed = salesRows(60);
  renamed[0] = ['order id', 'ORDER  DATE', ' region', 'Category', 'product', 'Units', 'unit_price', 'SALES'];
  const loose = A.rebind(dash, table(renamed));
  assert.deepEqual(loose.missing, []);
  assert.equal(loose.dashboard.pages[0].visuals[0].measures[0].field, 'SALES');
  assert.equal(loose.dashboard.slicers[0].field, 'ORDER DATE');
  const arDash = { version: 1, pages: [{ id: 'p', name: 'x', visuals: [{ id: 'v', type: 'bar', dimension: 'المنطقة', series: null, measures: [{ field: 'إجمالي المبيعات', agg: 'sum' }], layout: { x: 0, y: 0, w: 6, h: 4 } }] }], slicers: [] };
  const arRes = A.rebind(arDash, table([['المنطقه', 'اجمالي  المبيعات'], ['مسقط', 5], ['ظفار', 6]]));
  assert.deepEqual(arRes.missing, []);
  assert.equal(arRes.dashboard.pages[0].visuals[0].dimension, 'المنطقه');
  // a column removed, another added, one changed type
  const changed = salesRows(80).map((r, i) => {
    const out = r.slice();
    out.splice(3, 1);                                         // drop Category
    out[6] = i === 0 ? 'Sales' : 'n/a ' + i;                  // Sales is now text
    out.push(i === 0 ? 'Channel' : ['Web', 'Shop'][i % 2]);   // new column
    out[4] = i === 0 ? 'Units' : out[4];
    return out;
  });
  const t3 = table(changed);
  const res = A.rebind(dash, t3);
  // Category vanished; Sales is still there but no longer numeric: reported, never silently turned into a count
  assert.deepEqual(res.missing, ['Category']);
  assert.deepEqual(res.typeChanged, ['Sales']);
  const model = E.createModel(t3);
  let flagged = 0;
  res.dashboard.pages[0].visuals.forEach((v, i) => {
    const before = dash.pages[0].visuals[i];
    // nothing is thrown away: names, aggregations and titles stay as saved
    assert.equal(v.dimension, before.dimension);
    assert.equal(v.series, before.series);
    assert.deepEqual(v.measures, before.measures);
    assert.equal(v.title, before.title);
    const expected = [];
    if (before.dimension === 'Category' || before.series === 'Category') expected.push('Category');
    assert.deepEqual(v.missing || [], expected, before.title);
    if (v.missing) flagged++;
    assert.doesNotThrow(() => model.query(v));
    const q = model.query(v);
    if (v.type === 'kpi' && v.measures[0].field === 'Sales' && (v.measures[0].agg === 'sum' || v.measures[0].agg === 'avg')) {
      assert.equal(q.total[0], null, 'a text column has no total, not a row count');
    }
  });
  assert.ok(flagged >= 1);
  assert.equal(res.dashboard.slicers.length, dash.slicers.length, 'slicers are kept');
  assert.equal(res.dashboard.pages[0].visuals.length, dash.pages[0].visuals.length, 'visuals are kept, not deleted');
  // the column comes back in a later file: the saved design works again unchanged
  const back = A.rebind(res.dashboard, table(salesRows(90)));
  assert.deepEqual(back.missing, []);
  back.dashboard.pages[0].visuals.forEach((v) => assert.equal(v.missing, undefined));
  // nothing left at all
  const gone = A.rebind(dash, table([['Totally', 'Different'], ['a', 1], ['b', 2]]));
  assert.ok(gone.missing.length >= 5);
  assert.equal(gone.dashboard.slicers.length, dash.slicers.length);
  const m2 = E.createModel(table([['Totally', 'Different'], ['a', 1], ['b', 2]]));
  gone.dashboard.pages[0].visuals.forEach((v) => assert.doesNotThrow(() => m2.query(v)));
  const picked = gone.dashboard.pages[0].visuals.find((v) => v.id === 'x1');
  assert.deepEqual(picked.columns, ['Region', 'Units', 'Sales']);
  assert.deepEqual(picked.missing, ['Region', 'Units', 'Sales']);
  // junk input never throws
  assert.deepEqual(A.rebind(null, null), { dashboard: { pages: [], slicers: [], version: 1 }, missing: [], typeChanged: [] });
  assert.doesNotThrow(() => A.rebind({ pages: [{ visuals: [{ measures: null }, {}] }, {}], slicers: [null, {}] }, t1));
});

test('rebind on the shipped refresh sample: sales-en -> sales-en-updated', () => {
  const t1 = P.sheetToTable(readSample('sales-en.xlsx'), 'Sales');
  const t2 = P.sheetToTable(readSample('sales-en-updated.xlsx'), 'Sales');
  const dash = A.build(t1);
  const usesRep = JSON.stringify(dash).includes('Sales Rep');
  const res = A.rebind(dash, t2);
  assert.deepEqual(res.missing, usesRep ? ['Sales Rep'] : []);
  const model = E.createModel(t2);
  const kpi = model.query(res.dashboard.pages[0].visuals[0]);
  assert.ok(Math.abs(kpi.total[0] - t2.columns.find((c) => c.name === 'Sales').sum) < 1e-6);
  assert.equal(model.query(res.dashboard.pages[0].visuals.find((v) => v.type === 'table')).totalRows, 2600);
  // the new column is available to a fresh auto-dashboard
  assert.ok(JSON.stringify(A.build(t2)).includes('Channel'));
});

test('build: one row per person counts people, a loss is never a slice, equal bars are skipped, the longest list gets a top 10', () => {
  // HR-style sheet: an employee number that never repeats and no sales-like column
  const deps = ['HR', 'IT', 'Sales', 'Ops', 'Finance', 'Legal', 'Support'];
  const hr = [['Emp No', 'Department', 'Gender', 'Hire Date', 'Salary', 'Age']];
  for (let i = 0; i < 120; i++) hr.push([5000 + i, deps[(i * 3) % 7 < 2 ? 0 : i % 7], i % 3 ? 'M' : 'F', dcell(2015 + (i % 9), 1 + (i % 12), 1 + (i % 27)), 600 + (i * 37) % 900, 22 + (i * 7) % 38]);
  const th = table(hr);
  const vh = checkDashboard(A.build(th), th);
  const charts = vh.filter((v) => v.type !== 'kpi' && v.type !== 'table');
  assert.ok(!charts.some((v) => v.measures.some((m) => m.field === 'Salary' && m.agg === 'sum')), 'salaries are not added up by hire month or department');
  assert.ok(charts.some((v) => v.dimension === 'Department' && v.measures[0].field === '*'), 'people are counted per department');
  assert.ok(charts.some((v) => v.measures.some((m) => m.field === 'Salary' && m.agg === 'avg')));
  assert.ok(vh.filter((v) => v.type === 'kpi').every((v) => v.dimension === null), 'no "vs previous month" on a hire date');
  // a measure with losses: the share-of-whole chart becomes a bar
  const pl = [['Date', 'Unit', 'Branch', 'Profit']];
  for (let i = 0; i < 60; i++) pl.push([dcell(2024, 1 + (i % 12), 1 + (i % 27)), ['A', 'B', 'C'][i % 3], 'Br ' + (i % 9), (i % 4 === 0 ? -1 : 1) * (40 + (i * 13) % 70)]);
  const tp = table(pl);
  const vp = checkDashboard(A.build(tp), tp);
  assert.ok(!vp.some((v) => (v.type === 'donut' || v.type === 'pie') && v.measures.some((m) => m.field === 'Profit')));
  // members that all come out the same are not ranked
  const flatRows = [['Region', 'Shift', 'Amount']];
  for (let i = 0; i < 90; i++) flatRows.push([['N', 'S', 'E', 'W', 'C', 'X', 'Y', 'Z'][i % 8], ['Morning', 'Evening', 'Night'][Math.floor(i / 30)], 100 + (i % 8) * 25]);
  const tf = table(flatRows);
  const vf = checkDashboard(A.build(tf), tf);
  assert.ok(!vf.some((v) => v.type === 'bar' && v.dimension === 'Shift' && v.measures[0].field === 'Amount'), 'three equal bars are skipped');
  // a long customer list nobody else charts gets a ranked top 10
  const cust = [['Date', 'Region', 'Customer', 'Revenue']];
  for (let i = 0; i < 400; i++) cust.push([dcell(2024, 1 + (i % 12), 1 + (i % 27)), ['N', 'S', 'E'][i % 3], 'Customer ' + ((i * 7) % 60), 10 + (i * 31) % 500]);
  const tc = table(cust);
  const top = checkDashboard(A.build(tc), tc).find((v) => v.dimension === 'Customer');
  assert.ok(top && top.topN === 10 && top.measures[0].field === 'Revenue');
  assert.equal(top.others, false, 'no "Other" bar holding most of the total next to ten short bars');
  assert.equal(top.title, 'Revenue by Customer (top 10)');
  assert.equal(A.titleFor(Object.assign({}, top, { title: '' }), 'ar'), 'Revenue حسب Customer (أعلى 10)');
});
