// Generates the sample workbooks used by the tests and for manual checks: npm run samples
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
globalThis.XLSX = XLSX;
require('../src/core/parse.js');                      // for the Windows-1256 table (XD.parse._cp1256)

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'samples');
fs.mkdirSync(outDir, { recursive: true });

function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const weighted = (r, list, weights) => {
  let x = r() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { x -= weights[i]; if (x < 0) return list[i]; }
  return list[list.length - 1];
};
const DAY = 86400000;
const serial = (ms) => ms / DAY + 25569;
const dateCell = (ms, z = 'yyyy-mm-dd') => ({ t: 'n', v: serial(ms), z });
const num = (v, z) => ({ t: 'n', v, z });
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const arDigits = (s) => String(s).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const pad = (n, w = 2) => String(n).padStart(w, '0');
const dmy = (ms) => { const d = new Date(ms); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };

function save(wb, name) {
  const file = path.join(outDir, name);
  XLSX.writeFile(wb, file, { compression: true });
  console.log('  ' + name.padEnd(26) + (fs.statSync(file).size / 1024).toFixed(0).padStart(7) + ' KB');
}

/* ---------------- sales-en.xlsx + sales-en-updated.xlsx ---------------- */
const EN_REGIONS = ['North', 'South', 'East', 'West', 'Central'];
const EN_CATS = {
  Electronics: ['Laptop', 'Tablet', 'Smartphone', 'Monitor', 'Headphones'],
  Furniture: ['Desk', 'Office Chair', 'Bookshelf', 'Cabinet', 'Sofa'],
  'Office Supplies': ['Paper', 'Pens', 'Stapler', 'Folders', 'Printer Ink'],
  Clothing: ['Jacket', 'Shoes', 'T-Shirt', 'Jeans', 'Cap']
};
const EN_PRICE = { Laptop: 950, Tablet: 420, Smartphone: 700, Monitor: 260, Headphones: 85, Desk: 310, 'Office Chair': 180, Bookshelf: 140, Cabinet: 220, Sofa: 640, Paper: 6, Pens: 3, Stapler: 12, Folders: 8, 'Printer Ink': 45, Jacket: 90, Shoes: 75, 'T-Shirt': 18, Jeans: 48, Cap: 14 };
const EN_REPS = ['Alice Carter', 'Ben Hughes', 'Chloe Martin', 'Daniel Reed', 'Emma Stone', 'Farid Nasser', 'Grace Kim', 'Hassan Ali', 'Ivy Brooks', 'Jack Turner', 'Lina Haddad', 'Omar Said'];
const CHANNELS = ['Online', 'Retail', 'Wholesale'];

function salesEn(rows, seed, start, end, updated) {
  const r = rng(seed);
  const header = updated
    ? ['Order ID', 'Order Date', 'Region', 'Category', 'Product', 'Channel', 'Units', 'Unit Price', 'Discount', 'Sales', 'Profit']
    : ['Order ID', 'Order Date', 'Region', 'Category', 'Product', 'Sales Rep', 'Units', 'Unit Price', 'Discount', 'Sales', 'Profit'];
  const aoa = [header], span = end - start;
  const dates = [];
  for (let i = 0; i < rows; i++) dates.push(start + Math.floor(Math.pow(r(), 0.85) * span / DAY) * DAY);
  dates.sort((a, b) => a - b);
  for (let i = 0; i < rows; i++) {
    const cat = weighted(r, Object.keys(EN_CATS), [4, 2, 3, 2]);
    const product = pick(r, EN_CATS[cat]);
    const region = weighted(r, EN_REGIONS, [3, 2, 2.5, 2, 1]);
    const units = 1 + Math.floor(r() * r() * 30);
    const price = round(EN_PRICE[product] * (0.9 + r() * 0.2));
    const discount = pick(r, [0, 0, 0, 0.05, 0.1, 0.15, 0.2]);
    const sales = round(units * price * (1 - discount));
    const profit = round(sales * (0.08 + r() * 0.3) - (discount > 0.15 ? sales * 0.12 : 0));
    aoa.push([
      10001 + i, dateCell(dates[i]), region, cat, product,
      updated ? weighted(r, CHANNELS, [5, 3, 2]) : pick(r, EN_REPS),
      units, num(price, '"$"#,##0.00'), num(discount, '0%'), num(sales, '"$"#,##0.00'), num(profit, '"$"#,##0.00')
    ]);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = header.map((h) => ({ wch: Math.max(12, h.length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sales');
  return wb;
}

/* ---------------- sales-ar.xlsx ---------------- */
function salesAr() {
  const r = rng(77);
  const regions = { 'مسقط': ['السيب', 'مطرح', 'بوشر'], 'ظفار': ['صلالة', 'طاقة'], 'الباطنة': ['صحار', 'الرستاق', 'بركاء'], 'الداخلية': ['نزوى', 'بهلاء'], 'الشرقية': ['صور', 'إبراء'], 'البريمي': ['البريمي'] };
  const cats = { 'إلكترونيات': ['حاسوب محمول', 'هاتف ذكي', 'شاشة', 'سماعات'], 'أثاث': ['مكتب', 'كرسي', 'خزانة'], 'مستلزمات مكتبية': ['ورق طباعة', 'أقلام', 'ملفات'], 'ملابس': ['دشداشة', 'عباءة', 'حذاء'], 'أغذية': ['تمر', 'قهوة', 'عسل'] };
  const price = { 'حاسوب محمول': 320, 'هاتف ذكي': 210, 'شاشة': 95, 'سماعات': 28, 'مكتب': 110, 'كرسي': 60, 'خزانة': 85, 'ورق طباعة': 2.5, 'أقلام': 1.2, 'ملفات': 3, 'دشداشة': 18, 'عباءة': 35, 'حذاء': 22, 'تمر': 4.5, 'قهوة': 6, 'عسل': 15 };
  const reps = ['أحمد العريمي', 'سالم البلوشي', 'فاطمة الحارثي', 'مريم الزدجالي', 'خالد المعمري', 'نورة الكندي', 'يوسف الهنائي', 'عائشة الرواحي'];
  const header = ['رقم الطلب', 'التاريخ', 'المنطقة', 'المدينة', 'الفئة', 'المنتج', 'المندوب', 'الكمية', 'سعر الوحدة', 'المبلغ'];
  const aoa = [['تقرير المبيعات السنوي ٢٠٢٤'], [], header];
  const start = Date.UTC(2024, 0, 1), rows = 600, dates = [];
  for (let i = 0; i < rows; i++) dates.push(start + Math.floor(r() * 366) * DAY);
  dates.sort((a, b) => a - b);
  let qtyTotal = 0, amtTotal = 0;
  for (let i = 0; i < rows; i++) {
    const region = weighted(r, Object.keys(regions), [5, 3, 3, 2, 2, 1]);
    const cat = weighted(r, Object.keys(cats), [4, 2, 3, 2, 3]);
    const product = pick(r, cats[cat]);
    const qty = 1 + Math.floor(r() * 24);
    const p = round(price[product] * (0.9 + r() * 0.2), 3);
    const amount = round(qty * p, 3);
    qtyTotal += qty; amtTotal += amount;
    aoa.push([5001 + i, dateCell(dates[i], 'dd/mm/yyyy'), region, pick(r, regions[region]), cat, product, pick(r, reps),
      arDigits(qty), num(p, '#,##0.000'), num(amount, '#,##0.000 "ر.ع."')]);
  }
  aoa.push(['الإجمالي', null, null, null, null, null, null, arDigits(qtyTotal), null, num(round(amtTotal, 3), '#,##0.000 "ر.ع."')]);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: header.length - 1 } }];
  ws['!cols'] = header.map(() => ({ wch: 16 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'المبيعات');
  wb.Workbook = { Views: [{ RTL: true }] };
  return { wb, rows, qtyTotal, amtTotal: round(amtTotal, 3) };
}

/* ---------------- messy-mixed.xlsx ---------------- */
function messy() {
  const r = rng(2024);
  const branches = ['مسقط', 'صلالة', 'صحار', 'نزوى'];
  const products = ['Router', 'Switch', 'Firewall', 'Access Point', 'Cable Pack', 'UPS'];
  const price = { Router: 45, Switch: 120, Firewall: 380, 'Access Point': 65, 'Cable Pack': 9.5, UPS: 150 };
  const status = ['Paid', 'Paid', 'مدفوع', 'Pending', 'قيد الانتظار', 'Paid'];
  const header = ['Date', 'الفرع', 'Product', 'Amount (OMR)', 'الكمية', 'Status', 'Notes'];
  const aoa = [['Monthly Sales Report - تقرير المبيعات الشهري'], [], ['Generated: 15/01/2025'], header];
  const fmt = (v) => (v < 0 ? '(OMR ' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ')' : 'OMR ' + v.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
  const start = Date.UTC(2024, 0, 1), n = 120;
  let total = 0, dataRows = 0, sub = 0;
  for (let i = 0; i < n; i++) {
    const ms = start + Math.floor(i * 3.03) * DAY;
    const product = pick(r, products), qty = 1 + Math.floor(r() * 15);
    let amount = round(qty * price[product] * (0.9 + r() * 0.2), 3);
    if (i % 29 === 7) amount = -round(amount / 4, 3);                   // a refund, written in parentheses
    const missing = i % 41 === 13;
    if (!missing) { total += amount; sub += amount; }
    aoa.push([dmy(ms), pick(r, branches), product, missing ? 'N/A' : fmt(amount), i % 9 === 4 ? arDigits(qty) : qty, pick(r, status), i % 17 === 3 ? 'عميل جديد / new customer' : null]);
    dataRows++;
    if (i === 59) { aoa.push(['Subtotal', null, null, fmt(round(sub, 3)), null, null, null]); }
    if (i % 30 === 29 && i < n - 1) aoa.push([]);
  }
  aoa.push(['Total', null, null, fmt(round(total, 3)), null, null, null]);
  aoa.push([]);
  aoa.push(['* Figures are provisional - الأرقام أولية وقابلة للتعديل']);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: header.length - 1 } }];
  ws['!cols'] = header.map(() => ({ wch: 18 }));
  const ws2 = XLSX.utils.aoa_to_sheet([
    ['Branch / الفرع', 'Target', 'Manager'],
    ['مسقط', 52000, 'Ahmed'], ['صلالة', 31000, 'Salim'], ['صحار', 27500, 'Fatma'], ['نزوى', 18000, 'Khalid']
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data 2024');
  XLSX.utils.book_append_sheet(wb, ws2, 'Targets - الأهداف');
  return { wb, dataRows, total: round(total, 3) };
}

/* ---------------- hr-ar.csv (Windows-1256) ---------------- */
function encode1256(text) {
  const table = globalThis.XD.parse._cp1256, map = new Map();
  table.forEach((cp, i) => map.set(cp, 0x80 + i));
  const out = Buffer.alloc(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) out[i] = c;
    else if (map.has(c)) out[i] = map.get(c);
    else throw new Error('Character not in Windows-1256: ' + text[i]);
  }
  return out;
}
function hrCsv() {
  const r = rng(11);
  const first = ['أحمد', 'محمد', 'سالم', 'خالد', 'يوسف', 'سعيد', 'علي', 'فاطمة', 'مريم', 'عائشة', 'نورة', 'زينب', 'هدى', 'ليلى'];
  const last = ['العريمي', 'البلوشي', 'الحارثي', 'المعمري', 'الكندي', 'الهنائي', 'الرواحي', 'الزدجالي', 'السعدي', 'الشكيلي'];
  const depts = ['الموارد البشرية', 'المالية', 'تقنية المعلومات', 'المبيعات', 'التسويق', 'العمليات', 'خدمة العملاء'];
  const titles = ['موظف', 'أخصائي', 'مشرف', 'مدير', 'محلل'];
  const govs = ['مسقط', 'ظفار', 'شمال الباطنة', 'الداخلية', 'جنوب الشرقية'];
  const female = new Set(['فاطمة', 'مريم', 'عائشة', 'نورة', 'زينب', 'هدى', 'ليلى']);
  const lines = ['الرقم الوظيفي,الاسم,القسم,المسمى الوظيفي,الجنس,تاريخ التعيين,الراتب الأساسي,العمر,المحافظة'];
  for (let i = 0; i < 300; i++) {
    const f = pick(r, first), title = weighted(r, titles, [5, 3, 2, 1, 2]);
    const base = { 'موظف': 650, 'أخصائي': 900, 'مشرف': 1200, 'مدير': 2100, 'محلل': 1000 }[title];
    const hire = Date.UTC(2010, 0, 1) + Math.floor(r() * 5400) * DAY;
    const salary = Math.round(base * (0.85 + r() * 0.5) / 5) * 5;
    lines.push([1001 + i, f + ' ' + pick(r, last), pick(r, depts), title, female.has(f) ? 'أنثى' : 'ذكر', dmy(hire), '"' + salary.toLocaleString('en-US') + '.000"', 22 + Math.floor(r() * 36), pick(r, govs)].join(','));
  }
  fs.writeFileSync(path.join(outDir, 'hr-ar.csv'), encode1256(lines.join('\r\n') + '\r\n'));
  console.log('  ' + 'hr-ar.csv'.padEnd(26) + (fs.statSync(path.join(outDir, 'hr-ar.csv')).size / 1024).toFixed(0).padStart(7) + ' KB  (Windows-1256)');
}

/* ---------------- big.xlsx (100k rows) ---------------- */
function big(rows) {
  const r = rng(999);
  const regions = ['North', 'South', 'East', 'West', 'Central', 'Coastal', 'Interior', 'Islands'];
  const countries = Array.from({ length: 25 }, (_, i) => 'Country ' + pad(i + 1));
  const cats = ['Hardware', 'Software', 'Services', 'Accessories', 'Training', 'Support'];
  const products = Array.from({ length: 200 }, (_, i) => 'Product ' + pad(i + 1, 3));
  const customers = Array.from({ length: 5000 }, (_, i) => 'Customer ' + pad(i + 1, 4));
  const header = ['Txn ID', 'Date', 'Region', 'Country', 'Category', 'Product', 'Customer', 'Channel', 'Units', 'Unit Price', 'Revenue', 'Cost'];
  const aoa = new Array(rows + 1);
  aoa[0] = header;
  const start = Date.UTC(2021, 0, 1), spanDays = 4 * 365;
  for (let i = 0; i < rows; i++) {
    const units = 1 + Math.floor(r() * 20), p = round(5 + r() * 495), rev = round(units * p);
    aoa[i + 1] = [
      500000 + i, dateCell(start + Math.floor(i / rows * spanDays) * DAY), pick(r, regions), pick(r, countries), pick(r, cats),
      products[Math.floor(r() * r() * 200)], customers[Math.floor(r() * 5000)], pick(r, CHANNELS), units,
      num(p, '#,##0.00'), num(rev, '#,##0.00'), num(round(rev * (0.5 + r() * 0.35)), '#,##0.00')
    ];
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Transactions');
  return wb;
}

console.log('Writing samples to ' + outDir);
save(salesEn(2000, 42, Date.UTC(2023, 0, 1), Date.UTC(2024, 11, 31), false), 'sales-en.xlsx');
save(salesEn(2600, 43, Date.UTC(2023, 0, 1), Date.UTC(2025, 5, 30), true), 'sales-en-updated.xlsx');
const ar = salesAr();
save(ar.wb, 'sales-ar.xlsx');
const ms = messy();
save(ms.wb, 'messy-mixed.xlsx');
hrCsv();
save(big(100000), 'big.xlsx');
fs.writeFileSync(path.join(outDir, 'expected.json'), JSON.stringify({
  'sales-ar': { rows: ar.rows, qtyTotal: ar.qtyTotal, amtTotal: ar.amtTotal },
  'messy-mixed': { rows: ms.dataRows, total: ms.total }
}, null, 2));
console.log('Done.');
