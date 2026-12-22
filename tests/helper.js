'use strict';
// Shared loader for the node:test suites: puts SheetJS and the core modules on globalThis.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

globalThis.XLSX = require('xlsx');
for (const f of ['format', 'parse', 'engine', 'autodash', 'forecast', 'insights', 'ask']) require(path.join('..', 'src', 'core', f + '.js'));
const XD = globalThis.XD;
const XLSX = globalThis.XLSX;
const root = path.resolve(__dirname, '..');
const samplesDir = path.join(root, 'samples');
const SAMPLES = ['sales-en.xlsx', 'sales-en-updated.xlsx', 'sales-ar.xlsx', 'messy-mixed.xlsx', 'hr-ar.csv', 'big.xlsx', 'expected.json'];

function ensureSamples() {
  if (SAMPLES.every((f) => fs.existsSync(path.join(samplesDir, f)))) return;
  execFileSync(process.execPath, [path.join(root, 'scripts', 'make-samples.mjs')], { stdio: 'ignore' });
}
function toArrayBuffer(buf) { return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength); }
function readSample(name) {
  ensureSamples();
  return XD.parse.readWorkbook(toArrayBuffer(fs.readFileSync(path.join(samplesDir, name))), name);
}
/** Build a real workbook file in memory from arrays of arrays, then read it back through XD.parse. */
function workbook(sheets, opts) {
  opts = opts || {};
  const wb = XLSX.utils.book_new();
  for (const name of Object.keys(sheets)) {
    const def = sheets[name];
    const ws = XLSX.utils.aoa_to_sheet(Array.isArray(def) ? def : def.rows);
    if (def.merges) ws['!merges'] = def.merges.map((m) => (typeof m === 'string' ? XLSX.utils.decode_range(m) : m));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  if (opts.date1904) wb.Workbook = { WBProps: { date1904: true } };
  const bookType = opts.bookType || 'xlsx';
  const out = XLSX.write(wb, { type: 'array', bookType });
  return XD.parse.readWorkbook(out, opts.fileName || 'test.' + bookType);
}
function table(rows, opts) {
  opts = opts || {};
  const wb = workbook({ Sheet1: { rows, merges: opts.merges } }, opts);
  return XD.parse.sheetToTable(wb, 'Sheet1', opts.parse);
}
function csv(text, fileName, encoder) {
  const bytes = encoder ? encoder(text) : new TextEncoder().encode(text);
  const wb = XD.parse.readWorkbook(bytes, fileName || 'data.csv');
  return { wb, table: XD.parse.sheetToTable(wb, wb.sheets[0].name) };
}
function encode1256(text) {
  const map = new Map();
  XD.parse._cp1256.forEach((cp, i) => map.set(cp, 0x80 + i));
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); out[i] = c < 0x80 ? c : map.get(c); }
  return out;
}
const col = (t, name) => t.columns.find((c) => c.name === name);
const values = (t, name) => { const i = t.columns.findIndex((c) => c.name === name); return t.rows.map((r) => r[i]); };
const strip = (s) => String(s).replace(/[‎‏؜]/g, '').replace(/[  ]/g, ' ');
const ms = (y, m, d) => Date.UTC(y, m - 1, d);
const serial = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000 + 25569;
const dcell = (y, m, d, z) => ({ t: 'n', v: serial(y, m, d), z: z || 'yyyy-mm-dd' });
const time = (fn) => { const t0 = performance.now(); const out = fn(); return { out, ms: performance.now() - t0 }; };

module.exports = { XD, XLSX, root, samplesDir, ensureSamples, readSample, workbook, table, csv, encode1256, col, values, strip, ms, serial, dcell, time, toArrayBuffer };
