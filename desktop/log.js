// Quiet log for the main process: userData/logs/main.log, rotated at 1 MB. Never throws.
'use strict';
const fs = require('fs');
const path = require('path');

let file = null;

function init(userData) {
  try {
    const dir = path.join(userData, 'logs');
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, 'main.log');
    try {
      if (fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, path.join(dir, 'main.old.log'));
    } catch (_) { /* no log yet */ }
  } catch (_) { file = null; }
  return file;
}

function write(level, args) {
  if (!file) return;
  try {
    const text = args.map((a) => (a instanceof Error ? (a.stack || a.message) : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    fs.appendFileSync(file, `[${new Date().toISOString()}] ${level} ${text}\n`, 'utf8');
  } catch (_) { /* disk full or locked: logging is best effort */ }
}

module.exports = {
  init,
  path: () => file,
  info: (...a) => write('INFO', a),
  warn: (...a) => write('WARN', a),
  error: (...a) => write('ERROR', a)
};
