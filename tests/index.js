'use strict';
// Entry point for `node --test tests/` (npm test): on Node 22 a directory argument resolves to
// this file, so it loads every *.test.js suite that sits next to it.
const fs = require('node:fs');
const path = require('node:path');

fs.readdirSync(__dirname)
  .filter((f) => f.endsWith('.test.js'))
  .sort()
  .forEach((f) => require(path.join(__dirname, f)));
