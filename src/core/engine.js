/* XD.engine — in-memory analytical model: filters -> row mask -> single-pass grouped queries.
   Columns are encoded lazily (numbers/dates to Float64Array, text to integer codes). */
(function (XD) {
  'use strict';

  var E = XD.engine = XD.engine || {};
  var DAY = 86400000;
  var GRAINS = ['day', 'week', 'month', 'quarter', 'year'];
  var AGGS = ['sum', 'avg', 'count', 'distinct', 'min', 'max', 'median'];
  E.aggregations = AGGS.slice();
  E.grains = GRAINS.slice();

  var WORDS = {
    en: { other: 'Other', blank: '(Blank)', all: 'All', records: 'Records' },
    ar: { other: 'أخرى', blank: '(فارغ)', all: 'الكل', records: 'عدد السجلات' }
  };
  function words(lang) { return WORDS[lang === 'ar' ? 'ar' : 'en']; }

  /** Display label of a measure ({ field, agg, label? }). */
  E.measureLabel = function (measure, lang) {
    if (!measure) return '';
    if (measure.label) return String(measure.label);
    var ar = lang === 'ar', f = measure.field, agg = measure.agg || 'sum';
    if (f === '*' || f == null) return words(lang).records;
    switch (agg) {
      case 'avg': return ar ? 'متوسط ' + f : 'Average ' + f;
      case 'count': return ar ? 'عدد ' + f : 'Count of ' + f;
      case 'distinct': return ar ? 'عدد ' + f + ' (بدون تكرار)' : 'Distinct ' + f;
      case 'min': return ar ? 'أدنى ' + f : 'Min ' + f;
      case 'max': return ar ? 'أعلى ' + f : 'Max ' + f;
      case 'median': return ar ? 'وسيط ' + f : 'Median ' + f;
      default: return String(f);
    }
  };

  /* ---------------- calendar math (UTC, no Date objects in hot loops) ---------------- */

  function ymFromDays(z) {
    z += 719468;
    var era = Math.floor(z / 146097);
    var doe = z - era * 146097;
    var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    var doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    var mp = Math.floor((5 * doy + 2) / 153);
    var y = yoe + era * 400, m = mp < 10 ? mp + 2 : mp - 10;   // m: 0..11
    if (m <= 1) y++;
    return y * 12 + m;
  }
  // Weeks start on Monday (off 3), Sunday (off 4) or Saturday (off 5): 1 Jan 1970 was a Thursday.
  function weekOffset(weekStart) { return weekStart === 0 ? 4 : weekStart === 6 ? 5 : 3; }
  function bucketNum(ms, grain, off) {
    var days = Math.floor(ms / DAY);
    if (grain === 'day') return days;
    if (grain === 'week') return Math.floor((days + (off || 3)) / 7);
    var ym = ymFromDays(days);
    if (grain === 'month') return ym;
    if (grain === 'quarter') return Math.floor(ym / 3);
    return Math.floor(ym / 12);
  }
  function bucketStart(num, grain, off) {
    if (grain === 'day') return num * DAY;
    if (grain === 'week') return (num * 7 - (off || 3)) * DAY;
    if (grain === 'month') return Date.UTC(Math.floor(num / 12), num - Math.floor(num / 12) * 12, 1);
    if (grain === 'quarter') return Date.UTC(Math.floor(num / 4), (num - Math.floor(num / 4) * 4) * 3, 1);
    return Date.UTC(num, 0, 1);
  }
  E._bucketNum = bucketNum;
  E._bucketStart = bucketStart;

  function autoGrain(spanDays) {
    if (spanDays <= 45) return 'day';
    if (spanDays <= 200) return 'week';
    if (spanDays <= 1500) return 'month';
    if (spanDays <= 4100) return 'quarter';
    return 'year';
  }
  /** The grain 'auto' resolves to for a date range (ms). */
  E.autoGrain = function (min, max) { return autoGrain((max - min) / DAY); };

  function coarser(a, b) { return GRAINS.indexOf(a) >= GRAINS.indexOf(b) ? a : b; }

  /* ---------------- model ---------------- */

  function Model(table) {
    table = table || { name: '', columns: [], rows: [] };
    this.table = table;
    this.rowCount = (table.rows || []).length;
    this.lang = table.lang === 'ar' || table.lang === 'en' ? table.lang
      : (XD.parse && XD.parse.detectLang ? XD.parse.detectLang(table) : 'en');
    this._n = this.rowCount;
    this._colIndex = Object.create(null);
    var cols = table.columns || [];
    for (var i = 0; i < cols.length; i++) if (!(cols[i].name in this._colIndex)) this._colIndex[cols[i].name] = i;
    this._enc = Object.create(null);
    this._filters = Object.create(null);
    this._listeners = [];
    this._maskCache = Object.create(null);
    this._collators = Object.create(null);
    // first day of the week for the week grain: 0 Sunday, 1 Monday, 6 Saturday (the parser sets it from the table language)
    this.weekStart = table.weekStart === 0 || table.weekStart === 6 ? table.weekStart : 1;
  }

  /** model = XD.engine.createModel(table) */
  E.createModel = function (table) { return new Model(table); };

  Model.prototype.column = function (name) {
    var i = this._colIndex[name];
    return i === undefined ? null : this.table.columns[i];
  };

  Model.prototype._col = function (name) {
    if (name == null) return null;
    var e = this._enc[name];
    if (e) return e;
    var idx = this._colIndex[name];
    if (idx === undefined) return null;
    var col = this.table.columns[idx], rows = this.table.rows, n = this._n, i, v;
    if (col.type === 'number' || col.type === 'date') {
      var num = new Float64Array(n);
      for (i = 0; i < n; i++) { v = rows[i][idx]; num[i] = typeof v === 'number' ? v : NaN; }
      e = { kind: 'num', isDate: col.type === 'date', num: num, col: col, idx: idx, name: name, buckets: Object.create(null) };
    } else {
      var map = new Map(), dict = [], codes = new Int32Array(n), code;
      for (i = 0; i < n; i++) {
        v = rows[i][idx];
        if (v == null || v === '') { codes[i] = -1; continue; }
        if (typeof v !== 'string') v = String(v);
        code = map.get(v);
        if (code === undefined) { code = dict.length; dict.push(v); map.set(v, code); }
        codes[i] = code;
      }
      e = { kind: 'dict', isDate: false, codes: codes, dict: dict, map: map, col: col, idx: idx, name: name };
    }
    this._enc[name] = e;
    return e;
  };

  // dictionary over the distinct values of a numeric column (for grouping / distinct counts)
  function numDict(e) {
    if (e.ncodes) return e;
    var n = e.num.length, map = new Map(), dict = [], codes = new Int32Array(n), i, v, c;
    for (i = 0; i < n; i++) {
      v = e.num[i];
      if (v !== v) { codes[i] = -1; continue; }
      c = map.get(v);
      if (c === undefined) { c = dict.length; dict.push(v); map.set(v, c); }
      codes[i] = c;
    }
    e.ncodes = codes; e.ndict = dict; e.nmap = map;
    return e;
  }

  function dateBuckets(e, grain, off) {
    var slot = grain === 'week' ? 'week' + off : grain, b = e.buckets[slot];
    if (b) return b;
    var n = e.num.length, nums = new Float64Array(n), min = Infinity, max = -Infinity, i, v, k;
    for (i = 0; i < n; i++) {
      v = e.num[i];
      if (v !== v) { nums[i] = NaN; continue; }
      k = bucketNum(v, grain, off); nums[i] = k;
      if (k < min) min = k;
      if (k > max) max = k;
    }
    var codes = new Int32Array(n), size = min <= max ? max - min + 1 : 0;
    for (i = 0; i < n; i++) { k = nums[i]; codes[i] = k === k ? k - min : -1; }
    b = e.buckets[slot] = { codes: codes, base: min <= max ? min : 0, size: size };
    return b;
  }

  Model.prototype._collator = function (lang) {
    var c = this._collators[lang];
    if (!c) {
      try { c = new Intl.Collator(lang === 'ar' ? 'ar' : 'en', { numeric: true, sensitivity: 'base' }); }
      catch (err) { c = { compare: function (a, b) { return a < b ? -1 : a > b ? 1 : 0; } }; }
      this._collators[lang] = c;
    }
    return c;
  };

  /** Encode columns ahead of the first query (all columns, or the given names). Optional: encoding is lazy. */
  Model.prototype.prepare = function (names) {
    var self = this;
    (Array.isArray(names) ? names : (this.table.columns || []).map(function (c) { return c.name; })).forEach(function (nm) { self._col(nm); });
    return this;
  };

  /* ---------------- filters ---------------- */

  function cloneFilter(f) {
    var out = { field: f.field, kind: f.kind === 'range' ? 'range' : 'in' };
    if (out.kind === 'in') out.values = Array.isArray(f.values) ? f.values.slice() : (f.values == null ? [] : [f.values]);
    else { out.min = f.min == null || f.min === '' ? null : Number(f.min); out.max = f.max == null || f.max === '' ? null : Number(f.max); if (f.maxExclusive) out.maxExclusive = true; }
    return out;
  }

  Model.prototype._changed = function () {
    this._maskCache = Object.create(null);
    var ls = this._listeners.slice();
    for (var i = 0; i < ls.length; i++) {
      try { ls[i](this.getFilters()); } catch (err) { if (typeof console !== 'undefined' && console.error) console.error(err); }
    }
  };

  /** filter: { field, kind: 'in', values: [] } | { field, kind: 'range', min, max }. A null/empty filter clears the key. */
  Model.prototype.setFilter = function (key, filter) {
    key = String(key);
    var empty = !filter || filter.field == null ||
      (filter.kind !== 'range' && (!filter.values || (Array.isArray(filter.values) && !filter.values.length))) ||
      (filter.kind === 'range' && (filter.min == null || filter.min === '') && (filter.max == null || filter.max === ''));
    if (empty) { this.clearFilter(key); return; }
    this._filters[key] = cloneFilter(filter);
    this._changed();
  };
  /** Replace every filter at once ({ [key]: filter }); fires a single change. */
  Model.prototype.setFilters = function (map) {
    this._filters = Object.create(null);
    for (var k in (map || {})) {
      var f = map[k];
      if (f && f.field != null) this._filters[k] = cloneFilter(f);
    }
    this._changed();
  };
  Model.prototype.clearFilter = function (key) {
    if (!(key in this._filters)) return;
    delete this._filters[key];
    this._changed();
  };
  Model.prototype.clearAll = function () {
    var any = false, k;
    for (k in this._filters) { any = true; break; }
    if (!any) return;
    this._filters = Object.create(null);
    this._changed();
  };
  Model.prototype.getFilters = function () {
    var out = {};
    for (var k in this._filters) out[k] = cloneFilter(this._filters[k]);
    return out;
  };
  Model.prototype.onChange = function (cb) {
    var ls = this._listeners;
    if (typeof cb !== 'function') return function () {};
    ls.push(cb);
    return function () { var i = ls.indexOf(cb); if (i >= 0) ls.splice(i, 1); };
  };

  function isRangeObj(v) { return v && typeof v === 'object' && !v.other && ('min' in v || 'max' in v); }

  function matcherNum(values) {
    // exact numbers, [min,max) ranges, null
    var exact = new Set(), ranges = [], allowNull = false, i, v;
    for (i = 0; i < values.length; i++) {
      v = values[i];
      if (v == null || v === '') allowNull = true;
      else if (isRangeObj(v)) ranges.push([v.min == null ? -Infinity : +v.min, v.max == null ? Infinity : +v.max]);
      else if (v instanceof Date) exact.add(v.getTime());
      else if (typeof v === 'number') exact.add(v);
      else if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) exact.add(Number(v));
    }
    var nr = ranges.length, hasExact = exact.size > 0;
    return function (x) {
      if (x !== x) return allowNull;
      if (hasExact && exact.has(x)) return true;
      for (var r = 0; r < nr; r++) if (x >= ranges[r][0] && x < ranges[r][1]) return true;
      return false;
    };
  }

  Model.prototype._applyFilter = function (mask, f) {
    var e = this._col(f.field), n = this._n, i;
    if (!e) return;                                   // column vanished after a refresh: ignore
    if (f.kind === 'range') {
      if (e.kind !== 'num') return;
      var lo = f.min == null || f.min !== f.min ? -Infinity : f.min, hi = f.max == null || f.max !== f.max ? Infinity : f.max, num = e.num, x;
      if (f.maxExclusive) { for (i = 0; i < n; i++) { if (mask[i]) { x = num[i]; if (!(x >= lo && x < hi)) mask[i] = 0; } } }
      else { for (i = 0; i < n; i++) { if (mask[i]) { x = num[i]; if (!(x >= lo && x <= hi)) mask[i] = 0; } } }
      return;
    }
    var values = f.values || [];
    if (!values.length) return;
    var other = null, plain = [], k;
    for (k = 0; k < values.length; k++) { if (values[k] && typeof values[k] === 'object' && values[k].other) other = values[k]; else plain.push(values[k]); }
    if (e.kind === 'dict') {
      var D = e.dict.length, allowed = new Uint8Array(D + 1), codes = e.codes, c;
      var mark = function (list, val) {
        for (var j = 0; j < list.length; j++) {
          var v = list[j];
          if (v == null || v === '') { allowed[D] = val; continue; }
          var code = e.map.get(typeof v === 'string' ? v : String(v));
          if (code !== undefined) allowed[code] = val;
        }
      };
      if (other) { allowed.fill(1); mark(other.except || [], 0); }
      mark(plain, 1);
      for (i = 0; i < n; i++) { if (mask[i]) { c = codes[i]; if (!allowed[c < 0 ? D : c]) mask[i] = 0; } }
    } else {
      var inPlain = matcherNum(plain), inExcept = other ? matcherNum(other.except || []) : null, nm = e.num, y;
      var hasPlain = plain.length > 0;
      for (i = 0; i < n; i++) {
        if (!mask[i]) continue;
        y = nm[i];
        if (hasPlain && inPlain(y)) continue;
        if (inExcept && !inExcept(y)) continue;
        mask[i] = 0;
      }
    }
  };

  // extra: filters that belong to one visual (visual.filters), applied on top of the dashboard's.
  Model.prototype._mask = function (ignoreKeys, ignoreField, extra) {
    var keys = [], k, f;
    extra = Array.isArray(extra) ? extra.filter(function (x) { return x && x.field != null && (x.kind === 'range' || (Array.isArray(x.values) && x.values.length)); }) : [];
    for (k in this._filters) {
      f = this._filters[k];
      if (ignoreKeys && ignoreKeys.indexOf(k) >= 0) continue;
      if (ignoreField != null && f.field === ignoreField) continue;
      keys.push(k);
    }
    keys.sort();
    var sig = keys.join('\u0001') + (extra.length ? '\u0002' + JSON.stringify(extra) : ''), hit = this._maskCache[sig];
    if (hit) return hit;
    var n = this._n, mask = new Uint8Array(n), count = 0, i;
    mask.fill(1);
    for (i = 0; i < keys.length; i++) this._applyFilter(mask, this._filters[keys[i]]);
    for (i = 0; i < extra.length; i++) this._applyFilter(mask, cloneFilter(extra[i]));
    if (keys.length || extra.length) { for (i = 0; i < n; i++) count += mask[i]; } else count = n;
    hit = this._maskCache[sig] = { mask: mask, count: count };
    return hit;
  };

  Model.prototype.filteredRowCount = function () { return this._mask(null).count; };

  /* ---------------- helpers for grouped queries ---------------- */

  function labelOfValue(e, v, lang, digits) {
    if (v == null) return words(lang).blank;
    if (e.kind === 'dict') return String(v);
    if (e.isDate) return XD.format.date(v, e.col.grain || undefined, lang, digits);
    return XD.format.number(v, e.col.format, lang, digits);
  }

  function sanitizeMeasures(model, list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (m) {
      if (!m) return;
      var field = m.field == null ? '*' : m.field, agg = AGGS.indexOf(m.agg) >= 0 ? m.agg : 'sum', enc = null, bad = false;
      if (field === '*') agg = 'count';
      else {
        enc = model._col(field);
        if (!enc) return;                                           // vanished column
        // Adding up or averaging text (or dates) has no answer. The measure stays in the result with empty
        // values, so a card never shows a row count under a title that says "Total".
        if (agg !== 'count' && agg !== 'distinct') {
          if (enc.kind === 'dict') bad = true;
          else if (enc.isDate && (agg === 'sum' || agg === 'avg' || agg === 'median')) bad = true;
        }
      }
      out.push({ field: field, agg: agg, label: m.label, enc: enc, bad: bad });
    });
    if (!out.length) out.push({ field: '*', agg: 'count', label: undefined, enc: null, bad: false });
    return out;
  }

  function measureFormat(m) {
    if (m.agg === 'count' || m.agg === 'distinct' || !m.enc || m.bad) return { kind: 'integer', decimals: 0, symbol: '' };
    var f = m.enc.col.format || { kind: 'number', decimals: 2, symbol: '' };
    if (m.enc.isDate) return { kind: 'date', decimals: 0, symbol: '' };
    if ((m.agg === 'avg' || m.agg === 'median') && f.kind === 'integer') return { kind: 'number', decimals: 1, symbol: '' };
    return { kind: f.kind, decimals: f.decimals, symbol: f.symbol || '' };
  }

  // count of distinct non-null codes per group
  function distinctBy(codes, card, ridx, n, groupOf, groups) {
    var keys = new Float64Array(n), p = 0, i, id, c, g;
    for (i = 0; i < n; i++) {
      id = ridx[i];
      if (id < 0) continue;
      c = codes[i];
      if (c < 0) continue;
      g = groupOf(id);
      if (g < 0) continue;
      keys[p++] = g * card + c;
    }
    var out = new Float64Array(groups);
    if (!p) return out;
    keys = keys.subarray(0, p);
    keys.sort();
    var prev = -1;
    for (i = 0; i < p; i++) { if (keys[i] !== prev) { prev = keys[i]; out[Math.floor(prev / card)]++; } }
    return out;
  }

  // median of non-null values per group (NaN for empty groups)
  function medianBy(num, ridx, n, groupOf, groups) {
    var counts = new Int32Array(groups + 1), i, id, g, v;
    var gOf = new Int32Array(n);
    for (i = 0; i < n; i++) {
      id = ridx[i];
      if (id < 0) { gOf[i] = -1; continue; }
      v = num[i];
      if (v !== v) { gOf[i] = -1; continue; }
      g = groupOf(id); gOf[i] = g;
      if (g >= 0) counts[g + 1]++;
    }
    for (g = 0; g < groups; g++) counts[g + 1] += counts[g];
    var vals = new Float64Array(counts[groups]), pos = counts.slice(0, groups);
    for (i = 0; i < n; i++) { g = gOf[i]; if (g >= 0) vals[pos[g]++] = num[i]; }
    var out = new Float64Array(groups);
    for (g = 0; g < groups; g++) {
      var a = counts[g], b = counts[g + 1], len = b - a;
      if (!len) { out[g] = NaN; continue; }
      var seg = vals.subarray(a, b);
      seg.sort();
      out[g] = len % 2 ? seg[(len - 1) / 2] : (seg[len / 2 - 1] + seg[len / 2]) / 2;
    }
    return out;
  }

  function newAcc(measures, size) {
    return measures.map(function (m) {
      var a = { num: null, codes: null, sum: null, cnt: null, min: null, max: null };
      if (!m.enc || m.bad) return a;
      a.cnt = new Float64Array(size);
      if (m.enc.kind === 'num') {
        a.num = m.enc.num; a.sum = new Float64Array(size);
        a.min = new Float64Array(size).fill(Infinity); a.max = new Float64Array(size).fill(-Infinity);
      } else a.codes = m.enc.codes;
      return a;
    });
  }

  function basicValue(m, a, rows, idx) {
    if (m.bad) return null;
    switch (m.agg) {
      case 'count': return m.enc ? a.cnt[idx] : rows[idx];
      case 'sum': return a.sum ? a.sum[idx] : 0;
      case 'avg': return a.cnt[idx] ? a.sum[idx] / a.cnt[idx] : null;
      case 'min': return a.cnt[idx] ? a.min[idx] : null;
      case 'max': return a.cnt[idx] ? a.max[idx] : null;
      default: return null;
    }
  }

  function resolveGrain(model, e, requested, mask) {
    var colGrain = GRAINS.indexOf(e.col.grain) >= 0 ? e.col.grain : null, grain;
    if (GRAINS.indexOf(requested) >= 0) grain = requested;
    else {
      var num = e.num, n = num.length, min = Infinity, max = -Infinity, i, v;
      for (i = 0; i < n; i++) { if (mask[i]) { v = num[i]; if (v === v) { if (v < min) min = v; if (v > max) max = v; } } }
      grain = min <= max ? autoGrain((max - min) / DAY) : 'month';
    }
    return colGrain ? coarser(grain, colGrain) : grain;
  }

  // Describe how rows map to groups for a dimension (or for "no dimension").
  function groupSpec(model, name, grainReq, mask) {
    var e = model._col(name);
    if (!e) return { type: 'none', codes: null, G: 0, e: null };
    if (e.kind === 'dict') return { type: 'dict', codes: e.codes, G: e.dict.length, e: e };
    if (e.isDate) {
      var grain = resolveGrain(model, e, grainReq, mask), off = weekOffset(model.weekStart), b = dateBuckets(e, grain, off);
      return { type: 'date', codes: b.codes, G: b.size, e: e, grain: grain, base: b.base, off: off };
    }
    numDict(e);
    return { type: 'num', codes: e.ncodes, G: e.ndict.length, e: e };
  }

  function groupKey(spec, g) {
    if (g >= spec.G) return null;
    if (spec.type === 'dict') return spec.e.dict[g];
    if (spec.type === 'num') return spec.e.ndict[g];
    if (spec.type === 'date') return { min: bucketStart(spec.base + g, spec.grain, spec.off), max: bucketStart(spec.base + g + 1, spec.grain, spec.off) };
    return null;
  }
  function groupLabel(spec, g, lang, digits) {
    if (spec.type === 'none') return words(lang).all;
    if (g >= spec.G) return words(lang).blank;
    if (spec.type === 'dict') return spec.e.dict[g];
    if (spec.type === 'num') return XD.format.number(spec.e.ndict[g], spec.e.col.format, lang, digits);
    return XD.format.date(bucketStart(spec.base + g, spec.grain, spec.off), spec.grain, lang, digits);
  }

  function labelComparator(model, spec, lang) {
    if (spec.type === 'date') return function (a, b) { return a - b; };
    if (spec.type === 'num') { var nd = spec.e.ndict; return function (a, b) { return (a >= spec.G ? Infinity : nd[a]) - (b >= spec.G ? Infinity : nd[b]) || a - b; }; }
    if (spec.type !== 'dict') return function (a, b) { return a - b; };
    var dict = spec.e.dict, G = spec.G, order = spec.e.col.order, rank = null;
    if (Array.isArray(order) && order.length) {
      rank = new Float64Array(G).fill(1e9);
      order.forEach(function (v, i) { var c = spec.e.map.get(v); if (c !== undefined) rank[c] = i; });
    }
    var coll = G > 20000 ? null : model._collator(lang);
    return function (a, b) {
      if (a >= G || b >= G) return (a >= G ? 1 : 0) - (b >= G ? 1 : 0);
      if (rank) { var d = rank[a] - rank[b]; if (d) return d; }
      if (coll) return coll.compare(dict[a], dict[b]);
      return dict[a] < dict[b] ? -1 : dict[a] > dict[b] ? 1 : 0;
    };
  }

  function byValueDesc(vals) {
    return function (a, b) {
      var x = vals[a], y = vals[b];
      var xn = x == null || x !== x, yn = y == null || y !== y;
      if (xn || yn) return (xn ? 1 : 0) - (yn ? 1 : 0) || a - b;
      return y - x || a - b;
    };
  }

  /* ---------------- grouped query ---------------- */

  Model.prototype._queryGroups = function (visual, opts, m) {
    var self = this, n = this._n, mask = m.mask, lang = opts.lang || this.lang, digits = opts.digits;
    var measures = sanitizeMeasures(this, visual.measures), K = measures.length, k;
    var gs = groupSpec(this, visual.dimension, visual.dateGrain, mask);
    var ss = visual.series != null && visual.series !== visual.dimension ? groupSpec(this, visual.series, visual.seriesGrain || 'auto', mask) : { type: 'none', codes: null, G: 0, e: null };
    var hasSeries = ss.type !== 'none';
    var G = gs.G, GB = G + 1, gc = gs.codes, S = ss.G, sc = ss.codes, i, gi, si, idx, v, a;
    var needIdx = measures.some(function (mm) { return !mm.bad && (mm.agg === 'distinct' || mm.agg === 'median'); });

    // series slots (limit the legend to the biggest members, fold the rest into "Other")
    var maxSeries = Math.max(1, opts.maxSeries || visual.maxSeries || ({ matrix: 50, race: 60, heatmap: 30, sankey: 20, sunburst: 20 }[visual.type] || 12));
    var smap = null, slots = null, SB = 1;
    if (hasSeries) {
      smap = new Int32Array(S + 1);
      if (S + 1 > maxSeries) {
        var pre = newAcc([measures[0]], S + 1)[0], preRows = new Float64Array(S + 1);
        for (i = 0; i < n; i++) {
          if (!mask[i]) continue;
          si = sc[i]; if (si < 0) si = S;
          preRows[si]++;
          if (pre.num) { v = pre.num[i]; if (v === v) { pre.sum[si] += v; pre.cnt[si]++; if (v < pre.min[si]) pre.min[si] = v; if (v > pre.max[si]) pre.max[si] = v; } }
          else if (pre.codes && pre.codes[i] >= 0) pre.cnt[si]++;
        }
        var sval = new Array(S + 1), sord = [];
        for (si = 0; si <= S; si++) {
          if (!preRows[si]) continue;
          v = basicValue(measures[0], pre, preRows, si);
          sval[si] = v == null ? preRows[si] : v; sord.push(si);
        }
        if (sord.length > maxSeries) {
          var keepN = Math.max(1, maxSeries - 1);
          if (ss.type === 'date') sord = sord.slice(sord.length - keepN);            // keep the most recent periods
          else { sord.sort(byValueDesc(sval)); sord = sord.slice(0, keepN); }
          slots = sord.map(function (s) { return { s: s }; });
          smap.fill(slots.length);
          sord.forEach(function (s, j) { smap[s] = j; });
          slots.push({ other: true, except: sord.map(function (s) { return groupKey(ss, s); }) });
        }
      }
      if (!slots) { slots = []; for (si = 0; si <= S; si++) { smap[si] = si; slots.push({ s: si }); } }
      SB = slots.length;
    }

    var size = GB * SB;
    var rows = new Float64Array(size), acc = newAcc(measures, size);
    var ridx = needIdx ? new Int32Array(n).fill(-1) : null;
    for (i = 0; i < n; i++) {
      if (!mask[i]) continue;
      if (gc) { gi = gc[i]; if (gi < 0) gi = G; } else gi = 0;
      if (sc) { si = sc[i]; si = smap[si < 0 ? S : si]; idx = gi * SB + si; } else idx = gi;
      rows[idx]++;
      if (ridx) ridx[i] = idx;
      for (k = 0; k < K; k++) {
        a = acc[k];
        if (a.num) { v = a.num[i]; if (v === v) { a.sum[idx] += v; a.cnt[idx]++; if (v < a.min[idx]) a.min[idx] = v; if (v > a.max[idx]) a.max[idx] = v; } }
        else if (a.codes) { if (a.codes[i] >= 0) a.cnt[idx]++; }
      }
    }

    // fold (g, s) cells along one axis: returns accumulators indexed by the kept axis
    function fold(srcAcc, srcRows, groups, mapIdx) {
      var outRows = new Float64Array(groups), out = newAcc(measures, groups), j, t, kk, x, y;
      for (j = 0; j < srcRows.length; j++) {
        if (!srcRows[j]) continue;
        t = mapIdx(j);
        if (t < 0) continue;
        outRows[t] += srcRows[j];
        for (kk = 0; kk < K; kk++) {
          x = srcAcc[kk]; y = out[kk];
          if (!x.cnt) continue;
          y.cnt[t] += x.cnt[j];
          if (x.sum) { y.sum[t] += x.sum[j]; if (x.min[j] < y.min[t]) y.min[t] = x.min[j]; if (x.max[j] > y.max[t]) y.max[t] = x.max[j]; }
        }
      }
      return { rows: outRows, acc: out };
    }
    function special(kk, groupOf, groups) {
      var mm = measures[kk];
      if (mm.bad) return null;
      if (mm.agg === 'distinct') {
        var en = mm.enc, codes = en.kind === 'dict' ? en.codes : numDict(en).ncodes, card = Math.max(1, en.kind === 'dict' ? en.dict.length : en.ndict.length);
        return distinctBy(codes, card, ridx, n, groupOf, groups);
      }
      if (mm.agg === 'median') return medianBy(mm.enc.num, ridx, n, groupOf, groups);
      return null;
    }
    function valueAt(kk, table, spec, idx2) {
      var mm = measures[kk];
      if (mm.bad) return null;
      if (mm.agg === 'distinct') return spec[kk][idx2];
      if (mm.agg === 'median') { var mv = spec[kk][idx2]; return mv === mv ? mv : null; }
      return basicValue(mm, table.acc[kk], table.rows, idx2);
    }
    function specials(groupOf, groups) {
      var out = new Array(K);
      if (needIdx) for (var kk = 0; kk < K; kk++) out[kk] = special(kk, groupOf, groups);
      return out;
    }

    // per-dimension-member totals (across series) for ranking
    var byG = hasSeries ? fold(acc, rows, GB, function (j) { return Math.floor(j / SB); }) : { rows: rows, acc: acc };
    var byGSpec = new Array(K);
    if (!measures[0].bad && (measures[0].agg === 'distinct' || measures[0].agg === 'median')) byGSpec[0] = special(0, hasSeries ? function (id) { return Math.floor(id / SB); } : function (id) { return id; }, GB);
    var present = [], rank = new Array(GB);
    for (gi = 0; gi < GB; gi++) { if (byG.rows[gi]) { present.push(gi); rank[gi] = valueAt(0, byG, byGSpec, gi); } }

    // sort / topN / others
    var isTime = gs.type === 'date';
    var sortBy = visual.sort && (visual.sort.by === 'label' || visual.sort.by === 'value') ? visual.sort.by : (isTime || gs.type === 'num' || (gs.e && gs.e.col.order) ? 'label' : 'value');
    var sortDir = visual.sort && (visual.sort.dir === 'asc' || visual.sort.dir === 'desc') ? visual.sort.dir : (sortBy === 'label' ? 'asc' : 'desc');
    var topN = !isTime && visual.topN > 0 ? Math.floor(visual.topN) : 0;
    var cap = Math.max(1, opts.maxCategories || 2000);
    var kept = present, othersList = null, truncated = false, othersCount = 0;
    if (topN && present.length > topN) {
      var ranked = present.slice().sort(byValueDesc(rank));
      kept = ranked.slice(0, topN);
      if (visual.others !== false) { othersList = ranked.slice(topN); othersCount = othersList.length; }
    }
    if (kept.length > cap) {
      truncated = true;
      kept = isTime ? kept.slice(kept.length - cap) : kept.slice().sort(byValueDesc(rank)).slice(0, cap);
    }
    var cmp;
    if (sortBy === 'label') cmp = labelComparator(this, gs, lang);
    else { var desc = byValueDesc(rank); cmp = desc; }
    kept = kept.slice().sort(cmp);
    if (sortDir === (sortBy === 'label' ? 'desc' : 'asc')) kept.reverse();
    // time axes: show empty periods inside the range so trends are honest
    if (isTime && sortBy === 'label' && kept.length > 1 && opts.fillGaps !== false && visual.fillGaps !== false) {
      var real = kept.filter(function (g) { return g < G; });
      if (real.length > 1) {
        var lo = Math.min(real[0], real[real.length - 1]), hi = Math.max(real[0], real[real.length - 1]);
        if (hi - lo + 1 <= cap && hi - lo + 1 > real.length) {
          var full = [];
          for (gi = lo; gi <= hi; gi++) full.push(gi);
          if (sortDir === 'desc') full.reverse();
          if (kept.length > real.length) full.push(G);
          kept = full;
        }
      }
    }

    // final index: kept groups, then the Others bucket
    var NG = kept.length + (othersList ? 1 : 0), gmap = new Int32Array(GB).fill(-1);
    kept.forEach(function (g, j) { gmap[g] = j; });
    if (othersList) othersList.forEach(function (g) { gmap[g] = kept.length; });
    var cellOf = hasSeries ? function (id) { var t = gmap[Math.floor(id / SB)]; return t < 0 ? -1 : t * SB + (id % SB); } : function (id) { return gmap[id]; };
    var rowOf = hasSeries ? function (id) { return gmap[Math.floor(id / SB)]; } : function (id) { return gmap[id]; };
    var cells = fold(acc, rows, NG * SB, cellOf), cellSpec = specials(cellOf, NG * SB);
    var rowsT = hasSeries ? fold(acc, rows, NG, rowOf) : cells, rowSpec = hasSeries ? specials(rowOf, NG) : cellSpec;
    var all = fold(acc, rows, 1, function () { return 0; }), allSpec = specials(function () { return 0; }, 1);

    var categories = new Array(NG), keys = new Array(NG), j;
    for (j = 0; j < kept.length; j++) { categories[j] = groupLabel(gs, kept[j], lang, digits); keys[j] = groupKey(gs, kept[j]); }
    if (othersList) {
      categories[kept.length] = words(lang).other;
      keys[kept.length] = { other: true, except: kept.map(function (g) { return groupKey(gs, g); }) };
    }
    if (gs.type === 'none' && !NG) { categories = []; keys = []; }

    var total = new Array(K), formats = measures.map(measureFormat);
    for (k = 0; k < K; k++) total[k] = valueAt(k, all, allSpec, 0);

    var series = [], result;
    if (hasSeries) {
      var colT = fold(cells.acc, cells.rows, SB, function (id) { return id % SB; });
      var colSpec = specials(function (id) { var t = gmap[Math.floor(id / SB)]; return t < 0 ? -1 : id % SB; }, SB);
      var colVals = new Array(SB), sOrder = [];
      for (si = 0; si < SB; si++) { if (colT.rows[si]) { sOrder.push(si); colVals[si] = valueAt(0, colT, colSpec, si); } }
      var blankSlot = -1, otherSlot = -1;
      slots.forEach(function (sl, q) { if (sl.other) otherSlot = q; else if (sl.s >= S) blankSlot = q; });
      var sCmp = ss.type === 'dict' && !(ss.e.col.order) ? byValueDesc(colVals) : (function () {
        var lc = labelComparator(self, ss, lang);
        return function (x, y) { return lc(slots[x].s, slots[y].s); };
      })();
      sOrder.sort(function (x, y) {
        var px = x === otherSlot ? 2 : x === blankSlot ? 1 : 0, py = y === otherSlot ? 2 : y === blankSlot ? 1 : 0;
        return px - py || sCmp(x, y);
      });
      sOrder.forEach(function (q) {
        var sl = slots[q], data = new Array(NG);
        for (var t = 0; t < NG; t++) data[t] = cells.rows[t * SB + q] ? valueAt(0, cells, cellSpec, t * SB + q) : (!measures[0].bad && (measures[0].agg === 'sum' || measures[0].agg === 'count' || measures[0].agg === 'distinct') ? 0 : null);
        series.push({
          name: sl.other ? words(lang).other : groupLabel(ss, sl.s, lang, digits),
          field: measures[0].field, agg: measures[0].agg, data: data,
          key: sl.other ? { other: true, except: sl.except } : groupKey(ss, sl.s), format: formats[0]
        });
      });
      var rowTotals = new Array(NG);
      for (j = 0; j < NG; j++) rowTotals[j] = valueAt(0, rowsT, rowSpec, j);
      result = { categories: categories, keys: keys, series: series, total: total, rowTotals: rowTotals, colTotals: sOrder.map(function (q) { return colVals[q]; }) };
    } else {
      for (k = 0; k < K; k++) {
        var d = new Array(NG);
        for (j = 0; j < NG; j++) {
          v = valueAt(k, cells, cellSpec, j);
          d[j] = v;
        }
        series.push({ name: E.measureLabel(measures[k], lang), field: measures[k].field, agg: measures[k].agg, data: d, format: formats[k] });
      }
      result = { categories: categories, keys: keys, series: series, total: total };
    }
    result.formats = formats;
    // measures that cannot be computed (a sum of a text column, say): their values are null
    var invalid = measures.filter(function (mm) { return mm.bad; }).map(function (mm) { return mm.field; });
    if (invalid.length) result.invalid = invalid;
    result.measureLabels = measures.map(function (mm) { return E.measureLabel(mm, lang); });
    result.dimension = gs.e ? { field: gs.e.name, type: gs.e.col.type, grain: gs.grain || null } : null;
    result.seriesField = hasSeries ? ss.e.name : null;
    result.grain = gs.grain || null;
    result.rowCount = m.count;
    result.truncated = truncated;
    result.othersCount = othersCount;
    if (visual.type === 'scatter') {
      result.points = categories.map(function (_, t) {
        var p = [series[0] ? series[0].data[t] : null, series[1] ? series[1].data[t] : null];
        if (series[2]) p.push(series[2].data[t]);
        return p;
      });
      result.pointCount = NG; result.sampled = false;
    }
    return result;
  };

  /* ---------------- scatter of raw rows ---------------- */

  Model.prototype._queryPoints = function (visual, opts, m) {
    var lang = opts.lang || this.lang, n = this._n, mask = m.mask;
    var ms = sanitizeMeasures(this, visual.measures).filter(function (x) { return x.enc && x.enc.kind === 'num'; });
    var base = this._queryGroups({ type: 'kpi', dimension: null, measures: visual.measures }, opts, m);
    var out = { categories: [], keys: [], series: [], total: base.total, formats: base.formats, measureLabels: base.measureLabels, points: [], pointCount: 0, sampled: false, rowCount: m.count, dimension: null, seriesField: null, grain: null, truncated: false, othersCount: 0 };
    if (ms.length < 2) return out;
    var x = ms[0].enc.num, y = ms[1].enc.num, z = ms[2] ? ms[2].enc.num : null, count = 0, i;
    for (i = 0; i < n; i++) if (mask[i] && x[i] === x[i] && y[i] === y[i]) count++;
    var capN = Math.max(10, opts.maxPoints || visual.maxPoints || 2000), step = count > capN ? count / capN : 1, next = 0, seen = 0, pts = [];
    for (i = 0; i < n; i++) {
      if (!(mask[i] && x[i] === x[i] && y[i] === y[i])) continue;
      if (seen >= next) { pts.push(z ? [x[i], y[i], z[i] === z[i] ? z[i] : null] : [x[i], y[i]]); next += step; }
      seen++;
    }
    out.points = pts; out.pointCount = count; out.sampled = count > pts.length;
    out.series = ms.slice(0, 3).map(function (mm, q) {
      return { name: mm.label || mm.field, field: mm.field, agg: 'none', data: pts.map(function (p) { return p[q]; }), format: measureFormat({ agg: 'sum', enc: mm.enc }) };
    });
    void lang;
    return out;
  };

  /* ---------------- table (detail rows, paged + sorted) ---------------- */

  Model.prototype._queryTable = function (visual, opts, m) {
    var self = this, n = this._n, mask = m.mask, lang = opts.lang || this.lang;
    var limit = opts.limit != null ? Math.max(0, Math.floor(opts.limit)) : (visual.pageSize > 0 ? Math.floor(visual.pageSize) : 200);
    var offset = Math.max(0, Math.floor(opts.offset || 0));
    var sort = opts.sort || visual.tableSort || null, i, j;

    if (visual.dimension && this._col(visual.dimension)) {
      // summarised table: one row per dimension member
      var gv = { type: 'bar', dimension: visual.dimension, dateGrain: visual.dateGrain, measures: visual.measures, sort: visual.sort, topN: visual.topN, others: visual.others };
      var res = this._queryGroups(gv, { lang: lang, digits: opts.digits, maxCategories: opts.maxCategories || 100000 }, m);
      var order = res.categories.map(function (_, q) { return q; });
      if (sort && sort.column != null) {
        var ci = [visual.dimension].concat(res.measureLabels).indexOf(sort.column);
        if (ci > 0) { var data = res.series[ci - 1].data; order.sort(byValueDesc(data)); if (sort.dir !== 'desc') order.reverse(); }
        else if (ci === 0 && sort.dir === 'desc') order.reverse();
      }
      var page = order.slice(offset, offset + limit);
      res.columns = [visual.dimension].concat(res.measureLabels);
      res.columnInfo = [{ name: visual.dimension, type: 'category', format: { kind: 'text', decimals: 0, symbol: '' } }].concat(res.series.map(function (s) { return { name: s.name, type: 'number', format: s.format }; }));
      res.rows = page.map(function (q) { return [res.categories[q]].concat(res.series.map(function (s) { return s.data[q]; })); });
      res.rowKeys = page.map(function (q) { return res.keys[q]; });
      res.totalRows = order.length; res.offset = offset; res.limit = limit; res.summarised = true;
      return res;
    }

    var allCols = this.table.columns, names;
    if (Array.isArray(visual.columns) && visual.columns.length) names = visual.columns.filter(function (nm) { return self._colIndex[nm] !== undefined; });
    if (!names || !names.length) names = allCols.slice(0, opts.maxColumns || 60).map(function (c) { return c.name; });
    var idxs = names.map(function (nm) { return self._colIndex[nm]; });
    var ids = new Int32Array(m.count), p = 0;
    for (i = 0; i < n; i++) if (mask[i]) ids[p++] = i;
    if (sort && sort.column != null && this._colIndex[sort.column] !== undefined) {
      var e = this._col(sort.column), dir = sort.dir === 'desc' ? -1 : 1;
      if (e.kind === 'num') {
        var num = e.num;
        ids.sort(function (x, y) {
          var a = num[x], b = num[y];
          if (a !== a || b !== b) return (a !== a ? 1 : 0) - (b !== b ? 1 : 0) || x - y;      // empty cells last
          return (a - b) * dir || x - y;
        });
      } else {
        var D = e.dict.length, ord = new Array(D), rank = new Int32Array(D + 1), codes = e.codes;
        for (j = 0; j < D; j++) ord[j] = j;
        var cmpL = labelComparator(this, { type: 'dict', e: e, G: D }, lang);
        ord.sort(cmpL);
        for (j = 0; j < D; j++) rank[ord[j]] = j;
        ids.sort(function (x, y) {
          var a = codes[x], b = codes[y];
          if (a < 0 || b < 0) return (a < 0 ? 1 : 0) - (b < 0 ? 1 : 0) || x - y;
          return (rank[a] - rank[b]) * dir || x - y;
        });
      }
    }
    var src = this.table.rows, outRows = [], end = Math.min(p, offset + limit);
    for (i = offset; i < end; i++) {
      var r = src[ids[i]], line = new Array(idxs.length);
      for (j = 0; j < idxs.length; j++) line[j] = r[idxs[j]];
      outRows.push(line);
    }
    return {
      categories: [], keys: [], series: [], total: [m.count],
      rows: outRows, columns: names,
      columnInfo: idxs.map(function (ix) { var c = allCols[ix]; return { name: c.name, type: c.type, role: c.role, format: c.format, grain: c.grain || null }; }),
      totalRows: p, rowCount: m.count, offset: offset, limit: limit, summarised: false,
      formats: [{ kind: 'integer', decimals: 0, symbol: '' }], measureLabels: [words(lang).records],
      dimension: null, seriesField: null, grain: null, truncated: false, othersCount: 0
    };
  };

  /**
   * model.query(visual, opts?) -> Result
   * opts: { ignoreKeys?: string[], lang?, digits?, maxCategories?, maxSeries?, fillGaps?,
   *         limit?, offset?, sort?: { column, dir } (table), maxPoints? (scatter) }
   */
  Model.prototype.query = function (visual, opts) {
    visual = visual || {}; opts = opts || {};
    var m = this._mask(opts.ignoreKeys || null, null, visual.filters);
    if (visual.type === 'table') return this._queryTable(visual, opts, m);
    if (visual.type === 'scatter' && (visual.dimension == null || !this._col(visual.dimension))) return this._queryPoints(visual, opts, m);
    return this._queryGroups(visual, opts, m);
  };

  /**
   * Distinct values of a field with row counts, for slicers. Filters on the same field are
   * ignored (so a slicer keeps showing its other options); every other filter applies.
   * opts: { ignoreKeys?, limit?, search?, includeZero?, lang?, digits? } -> [{ value, count, label }] sorted by count desc.
   */
  Model.prototype.distinctValues = function (field, opts) {
    opts = opts || {};
    var e = this._col(field);
    if (!e) return [];
    var lang = opts.lang || this.lang, m = this._mask(opts.ignoreKeys || null, field), mask = m.mask, n = this._n, i, c;
    var codes, dict;
    if (e.kind === 'dict') { codes = e.codes; dict = e.dict; } else { numDict(e); codes = e.ncodes; dict = e.ndict; }
    var D = dict.length, counts = new Float64Array(D + 1);
    for (i = 0; i < n; i++) { if (mask[i]) { c = codes[i]; counts[c < 0 ? D : c]++; } }
    var keep = Object.create(null), k, f, self = this;
    for (k in this._filters) {
      f = this._filters[k];
      if (f.field !== field || f.kind !== 'in') continue;
      (f.values || []).forEach(function (v) {
        if (v == null) { keep[D] = 1; return; }
        if (typeof v === 'object') return;
        var code = e.kind === 'dict' ? e.map.get(String(v)) : e.nmap.get(Number(v));
        if (code !== undefined) keep[code] = 1;
      });
    }
    void self;
    var out = [], search = opts.search ? String(opts.search).toLowerCase() : '';
    for (c = 0; c <= D; c++) {
      if (!counts[c] && !opts.includeZero && !keep[c]) continue;
      if (c === D && !counts[c] && !keep[c]) continue;
      var value = c === D ? null : dict[c], label = labelOfValue(e, value, lang, opts.digits);
      if (search && label.toLowerCase().indexOf(search) < 0) continue;
      out.push({ value: value, count: counts[c], label: label });
    }
    var coll = out.length > 20000 ? null : this._collator(lang);
    out.sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      if (a.value == null || b.value == null) return (a.value == null ? 1 : 0) - (b.value == null ? 1 : 0);
      if (typeof a.value === 'number' && typeof b.value === 'number') return a.value - b.value;
      return coll ? coll.compare(a.label, b.label) : (a.label < b.label ? -1 : a.label > b.label ? 1 : 0);
    });
    if (opts.limit > 0 && out.length > opts.limit) out.length = Math.floor(opts.limit);
    return out;
  };

  /**
   * Min/max of a number or date field under the other filters (for range slicers).
   * -> { min, max, fullMin, fullMax } (nulls when the column is empty / not numeric)
   */
  Model.prototype.fieldRange = function (field, opts) {
    opts = opts || {};
    var e = this._col(field), out = { min: null, max: null, fullMin: null, fullMax: null };
    if (!e || e.kind !== 'num') return out;
    var mask = this._mask(opts.ignoreKeys || null, field).mask, num = e.num, n = this._n, min = Infinity, max = -Infinity, fmin = Infinity, fmax = -Infinity, i, v;
    for (i = 0; i < n; i++) {
      v = num[i];
      if (v !== v) continue;
      if (v < fmin) fmin = v;
      if (v > fmax) fmax = v;
      if (mask[i]) { if (v < min) min = v; if (v > max) max = v; }
    }
    if (fmin <= fmax) { out.fullMin = fmin; out.fullMax = fmax; }
    if (min <= max) { out.min = min; out.max = max; }
    return out;
  };
})(globalThis.XD = globalThis.XD || {});
