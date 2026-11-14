// Desktop settings in userData/settings.json: start mode, "remember my choice", skipped update, window bounds.
'use strict';
const fs = require('fs');
const path = require('path');
const log = require('./log');

const DEFAULTS = { mode: null, remember: false, skipVersion: null, bounds: null, maximized: false };
let file = null;
let data = { ...DEFAULTS };

function load(userData) {
  file = path.join(userData, 'settings.json');
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object') data = { ...DEFAULTS, ...parsed };
  } catch (_) { data = { ...DEFAULTS }; }
  if (data.mode !== 'online' && data.mode !== 'offline') data.mode = null;
  data.remember = data.remember === true && !!data.mode;
  return data;
}

function save() {
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) { log.warn('settings not saved', err); }
}

function get(key) { return data[key]; }
function set(patch) { data = { ...data, ...patch }; save(); return data; }

module.exports = { load, get, set, all: () => ({ ...data }) };
