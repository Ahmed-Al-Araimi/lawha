// XD.viz shared helpers: theme tokens, i18n fallback, number/bidi formatting,
// result normalisation, selection logic, tooltip DOM, injected stylesheet.
(function (XD) {
  'use strict';
  var viz = (XD.viz = XD.viz || {});
  var u = (viz._u = viz._u || {});

  // ---------------------------------------------------------------- tokens
  var FONT = '"IBM Plex Sans Arabic", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif';
  var DEFAULT_TOKENS = {
    light: {
      bg: '#f4f6f9', surface: '#ffffff', surface2: '#f2f4f7', text: '#161a22', muted: '#667085',
      grid: '#e9ecf1', border: '#dde2ea', accent: '#2f6fde', positive: '#12805c', negative: '#c7362f',
      fontFamily: FONT
    },
    dark: {
      bg: '#0f1217', surface: '#171a21', surface2: '#1f242d', text: '#eef1f6', muted: '#98a2b3',
      grid: '#272c37', border: '#2f3644', accent: '#4182f3', positive: '#3fbf8f', negative: '#f0736a',
      fontFamily: FONT
    }
  };

  u.tokens = function (ctx) {
    var theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light';
    var base = DEFAULT_TOKENS[theme], given = (ctx && ctx.tokens) || {}, out = {};
    Object.keys(base).forEach(function (k) {
      var v = given[k];
      out[k] = typeof v === 'string' && v.trim() ? v.trim() : base[k];
    });
    // Secondary ink for axis category labels and legends: between text and muted.
    out.text2 = viz.color.mix(out.text, out.muted, 0.45);
    out.theme = theme;
    return out;
  };

  u.palette = function (ctx) {
    var p = ctx && ctx.palette;
    if (Array.isArray(p)) {
      p = p.filter(function (c) { return typeof c === 'string' && viz.color.parse(c); });
      if (p.length) return p;
    }
    if (typeof p === 'string' && viz.palettes[p]) return viz.paletteFor(p, ctx.theme);
    return viz.paletteFor('default', ctx && ctx.theme);
  };

  // ---------------------------------------------------------------- i18n
  // Used only when ctx.t is missing or does not know the key.
  var FALLBACK = {
    en: {
      'empty.noData': 'No data to show',
      'viz.total': 'Total',
      'viz.other': 'Other',
      'viz.blank': '(Blank)',
      'viz.share': 'Share',
      'viz.more': '+{n} more',
      'viz.forecast': 'Expected',
      'viz.likely': 'Likely range',
      'viz.play': 'Play',
      'viz.pause': 'Pause',
      'viz.timeline': 'Period',
      'viz.ofFirst': 'Of the first stage',
      'viz.weeks': 'The latest {n} of {total} weeks',
      'viz.radarFew': 'A radar needs at least three groups',
      'viz.needSplit': 'Choose a second column under "Split by"',
      'viz.needRace': 'A race needs a date to group by and a column to split by',
      'viz.error': 'This visual could not be drawn',
      'viz.target': 'Target',
      'viz.ofTarget': 'of target',
      'viz.rows': 'rows',
      'viz.rowCount': '{n} rows',
      'viz.noShare': 'Negative values cannot be shown as shares of a whole',
      'viz.periods': 'Showing {n} of {total} periods',
      'viz.showingFirst': 'Showing the first {n} of {total}',
      'viz.sortBy': 'Sort by',
      'kpi.vsPrevious': 'vs previous'
    },
    ar: {
      'empty.noData': 'لا توجد بيانات للعرض',
      'viz.total': 'الإجمالي',
      'viz.other': 'أخرى',
      'viz.blank': '(فارغ)',
      'viz.share': 'النسبة',
      'viz.more': '+{n} أخرى',
      'viz.forecast': 'المتوقع',
      'viz.likely': 'النطاق المرجّح',
      'viz.play': 'تشغيل',
      'viz.pause': 'إيقاف مؤقت',
      'viz.timeline': 'الفترة',
      'viz.ofFirst': 'من المرحلة الأولى',
      'viz.weeks': 'أحدث {n} من {total} أسبوعاً',
      'viz.radarFew': 'يحتاج المخطط الراداري إلى ثلاث مجموعات على الأقل',
      'viz.needSplit': 'اختر عموداً ثانياً في \u00ABالتقسيم حسب\u00BB',
      'viz.needRace': 'يحتاج السباق إلى تاريخ للتجميع وعمود للتقسيم',
      'viz.error': 'تعذّر رسم هذا العنصر',
      'viz.target': 'الهدف',
      'viz.ofTarget': 'من الهدف',
      'viz.rows': 'صف',
      'viz.rowCount': '{n} صفاً',
      'viz.noShare': 'لا يمكن عرض القيم السالبة كحصص من الكل',
      'viz.periods': 'يُعرض {n} من {total} فترة',
      'viz.showingFirst': 'عرض أول {n} من {total}',
      'viz.sortBy': 'ترتيب حسب',
      'kpi.vsPrevious': 'عن الفترة السابقة'
    }
  };
  viz.i18nKeys = Object.keys(FALLBACK.en);
  viz.i18nFallback = FALLBACK;

  u.t = function (ctx, key, vars) {
    var s;
    try { s = ctx && typeof ctx.t === 'function' ? ctx.t(key, vars) : null; } catch (e) { s = null; }
    if (typeof s !== 'string' || !s || s === key) {
      var lang = ctx && ctx.lang === 'ar' ? 'ar' : 'en';
      s = FALLBACK[lang][key] || FALLBACK.en[key] || key;
    }
    if (vars) {
      Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
    }
    return s;
  };

  // ---------------------------------------------------------------- misc
  u.isNum = function (v) { return typeof v === 'number' && isFinite(v); };
  u.num = function (v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (v == null || v === '' || typeof v === 'boolean' || typeof v === 'object') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  };
  u.clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };

  u.el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  };
  var SVG_NS = 'http://www.w3.org/2000/svg';
  u.svg = function (tag, attrs) {
    var e = document.createElementNS(SVG_NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  };

  u.reducedMotion = function (ctx) {
    if (ctx && typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
    try {
      return !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  };

  // A finger rather than a mouse: bigger handles, and dragging a chart must leave the page free to scroll.
  u.coarse = function () {
    try { return !!(globalThis.matchMedia && globalThis.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; }
  };

  // Text measurement on a shared canvas.
  var measureCtx = null;
  u.textWidth = function (text, font) {
    try {
      measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
      if (measureCtx.font !== font) measureCtx.font = font;
      return measureCtx.measureText(String(text)).width;
    } catch (e) { return String(text).length * 7; }
  };
  u.maxTextWidth = function (list, font, sampleLimit) {
    var max = 0, n = list.length, step = Math.max(1, Math.ceil(n / (sampleLimit || 200)));
    // Sample evenly, but always include the longest strings by character count.
    var longest = '', i;
    for (i = 0; i < n; i++) if (String(list[i]).length > longest.length) longest = String(list[i]);
    for (i = 0; i < n; i += step) max = Math.max(max, u.textWidth(list[i], font));
    return Math.max(max, u.textWidth(longest, font));
  };

  // ---------------------------------------------------------------- bidi
  var RTL_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;
  var STRONG_RE = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;
  var LRE = '\u202A', RLE = '\u202B', PDF = '\u202C';

  u.hasRtl = function (s) { return RTL_RE.test(s); };
  /** Direction of the first strong character: 'rtl' | 'ltr' | null. */
  u.firstStrong = function (s) {
    var m = STRONG_RE.exec(s);
    return m ? (RTL_RE.test(m[0]) ? 'rtl' : 'ltr') : null;
  };
  var LTR_RE = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;
  /**
   * Canvas text takes its base direction from the canvas, and an exported image is painted on a
   * canvas that is not in the page (always left to right). So a label never relies on that base:
   * in an RTL interface every label carries an explicit embedding (Arabic or mixed text reads
   * right to left, pure Latin left to right); in an LTR interface only pure Arabic needs one.
   */
  u.label = function (s, dir) {
    s = String(s == null ? '' : s);
    var hasR = RTL_RE.test(s), hasL = LTR_RE.test(s);
    if (dir === 'rtl') {
      if (!hasR && !hasL) return s;
      return (hasR ? RLE : LRE) + s + PDF;
    }
    return hasR && !hasL ? RLE + s + PDF : s;
  };
  /** Formatted numbers on canvas: keep sign/percent/currency glued in LTR order under an RTL base. */
  u.numLabel = function (s, dir) {
    s = String(s == null ? '' : s);
    var r = RTL_RE.test(s) || s.charCodeAt(0) === 0x200F;
    if (dir !== 'rtl') return r ? RLE + s + PDF : s;
    return (r ? RLE : LRE) + s + PDF;
  };
  /**
   * The chart library keeps plain-object caches keyed by the text it measures; a label that is
   * exactly "__proto__" would reach Object.prototype through them. Same look, different string.
   */
  u.safeName = function (s) { return s === '__proto__' ? s + '\u200B' : s; };
  u.truncate = function (s, max) {
    s = String(s == null ? '' : s);
    return s.length > max ? s.slice(0, Math.max(1, max - 1)).trimEnd() + '\u2026' : s;
  };

  // ---------------------------------------------------------------- numbers
  var nfCache = Object.create(null);
  function nf(locale, opts) {
    var key = locale + '|' + JSON.stringify(opts);
    var f = nfCache[key];
    if (!f) {
      try { f = new Intl.NumberFormat(locale, opts); }
      catch (e) { f = { format: function (v) { return String(v); } }; }
      nfCache[key] = f;
    }
    return f;
  }
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  var SIGNED_RE = /[-\u2212+][0-9٠-٩\u06F0-\u06F9][0-9٠-٩\u06F0-\u06F9.,\u066B\u066C]*%?/g;
  // Anything next to the figure that is not a digit, separator, sign or bracket: a currency sign or code.
  var UNIT_RE = /[^\s0-9٠-٩\u06F0-\u06F9.,\u066B\u066C%+\-\u2212()\u2013\u2014\u2026\u200E\u200F\u202A-\u202C]/;

  function toDigits(s, digits) {
    if (digits === 'arab') return s.replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; });
    return s
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
  }
  /**
   * Puts an already formatted string into the requested numeral system.
   * kind 'number' (default): also localises the decimal point and the thousands separator, and keeps the
   * sign and the unit in reading order for the interface direction. kind 'date': digits only, so a time
   * ("04:00") or an ISO date ("2023-01-26") keeps its punctuation.
   */
  u.fixDigits = function (s, digits, dir, kind) {
    s = String(s);
    if (kind === 'date') return toDigits(s.replace(/[\u200F\u061C]/g, ''), digits);
    if (RTL_RE.test(s.replace(/\u061C/g, ''))) {
      // "-23 ألف": drop the locale's invisible marks and embed the signed number
      // left-to-right so the sign stays on its left in any base direction.
      s = s.replace(/[\u200E\u200F\u061C]/g, '').replace(SIGNED_RE, function (m) { return LRE + m + PDF; });
    } else {
      s = s.replace(/[\u200F\u061C]/g, '');
      // "892.20 $" in an RTL interface: the figure comes first and its unit follows on the left,
      // exactly as "657.877 ر.ع" does, whatever script the unit is written in.
      if (dir === 'rtl' && UNIT_RE.test(s) && /\s/.test(s)) s = '\u200F' + s.replace(SIGNED_RE, function (m) { return LRE + m + PDF; });
    }
    if (digits === 'arab') {
      return toDigits(s, 'arab')
        .replace(/([٠-٩])\.(?=[٠-٩])/g, '$1\u066B')
        .replace(/([٠-٩]),(?=[٠-٩])/g, '$1\u066C');
    }
    return toDigits(s, 'latn').replace(/\u066B/g, '.').replace(/\u066C/g, ',');
  };

  function columnsOf(ctx) {
    var cols = ctx.columns || (ctx.table && ctx.table.columns) || (ctx.model && ctx.model.table && ctx.model.table.columns);
    return Array.isArray(cols) ? cols : null;
  }
  u.columnMeta = function (ctx, name) {
    if (name == null || name === '*') return null;
    var cols = columnsOf(ctx || {});
    if (!cols) return null;
    for (var i = 0; i < cols.length; i++) if (cols[i] && cols[i].name === name) return cols[i];
    return null;
  };

  /**
   * Formatter bound to one render. All numbers go through ctx.format (XD.format)
   * when it is available, with Intl as the fallback, then get the digit system
   * requested by ctx.digits.
   */
  u.formatter = function (ctx, visual, result) {
    var lang = ctx.lang === 'ar' ? 'ar' : 'en';
    var digits = ctx.digits === 'arab' ? 'arab' : 'latn';
    var dir = ctx.dir === 'rtl' ? 'rtl' : 'ltr';
    var locale = (lang === 'ar' ? 'ar' : 'en-US') + '-u-nu-' + digits;
    var api = ctx.format || {};
    var series = (result && Array.isArray(result.series) && result.series) || [];
    var measures = (visual && Array.isArray(visual.measures) && visual.measures) || [];
    var fmtCache = {};

    function fixDigits(s) { return u.fixDigits(s, digits, dir, 'number'); }

    /** Column format for series index si (or a field name), or null when unknown. */
    function formatOf(si) {
      var ck = (typeof si === 'string' ? 'f:' : 'i:') + si;
      if (ck in fmtCache) return fmtCache[ck];
      var f = null, field = null, agg = null;
      if (typeof si === 'string') field = si;
      else {
        var s = series[si] || {}, m = measures[si] || (measures.length === 1 ? measures[0] : {}) || {};
        f = (s.format && typeof s.format === 'object' && s.format) || (m.format && typeof m.format === 'object' && m.format) || null;
        field = s.field != null ? s.field : m.field;
        agg = s.agg || m.agg || null;
      }
      if (agg === 'count' || agg === 'distinct') f = { kind: 'integer', decimals: 0, symbol: '' };
      if (!f && field != null && field !== '*') {
        try { if (typeof ctx.columnFormat === 'function') f = ctx.columnFormat(field) || null; } catch (e) { f = null; }
        if (!f) { var meta = u.columnMeta(ctx, field); f = (meta && meta.format) || null; }
      }
      if (f && (agg === 'avg' || agg === 'median') && f.kind !== 'percent' && !(f.decimals > 0)) {
        f = { kind: f.kind === 'integer' ? 'number' : f.kind, decimals: 1, symbol: f.symbol || '' };
      }
      fmtCache[ck] = f;
      return f;
    }

    function fallbackFull(v, f) {
      var d = Math.max(0, Math.min(6, f.decimals | 0));
      if (f.kind === 'percent') return nf(locale, { style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
      var s = nf(locale, { minimumFractionDigits: f.guess ? 0 : d, maximumFractionDigits: d }).format(v);
      if (f.kind === 'currency' && f.symbol) s = lang === 'ar' ? s + ' ' + f.symbol : f.symbol + s;
      return s;
    }

    function full(v, si) {
      if (!u.isNum(v)) return '\u2014';
      var f = formatOf(si == null ? 0 : si);
      if (!f) {
        var a = Math.abs(v);
        f = { kind: 'number', decimals: Number.isInteger(v) ? 0 : a < 1 ? 3 : a < 1000 ? 2 : a < 1e6 ? 1 : 0, symbol: '', guess: true };
        if (!f.decimals) f.kind = 'integer';
      }
      var s = null;
      if (typeof api.number === 'function') {
        try { s = api.number(v, { kind: f.kind, decimals: f.decimals, symbol: f.symbol || '' }, lang, digits); } catch (e) { s = null; }
      }
      if (typeof s !== 'string' || !s) s = fallbackFull(v, f);
      return fixDigits(s);
    }

    /** Compact number (1.2K). rich = keep the measure's currency symbol (headline figures). */
    function compact(v, si, rich) {
      if (!u.isNum(v)) return '\u2014';
      var f = formatOf(si == null ? 0 : si);
      if (f && f.kind === 'percent') return full(v, si);
      var a = Math.abs(v), s = null;
      if (typeof api.compact === 'function') {
        try {
          s = rich ? api.compact(v, lang, { digits: digits, format: f && f.kind === 'currency' ? f : null, precise: true }) : api.compact(v, lang, digits);
        } catch (e) { s = null; }
      }
      if (typeof s !== 'string' || !s) {
        s = a < 1000
          ? nf(locale, { maximumFractionDigits: Number.isInteger(v) ? 0 : a < 10 ? 2 : 1 }).format(v)
          : nf(locale, { notation: 'compact', maximumFractionDigits: a < 1e4 ? 2 : 1 }).format(v);
      }
      return fixDigits(s);
    }

    /** Format with an explicit Column.format. */
    function withFormat(v, f) {
      if (!u.isNum(v)) return '\u2014';
      var s = null;
      if (typeof api.number === 'function') {
        try { s = api.number(v, f, lang, digits); } catch (e) { s = null; }
      }
      if (typeof s !== 'string' || !s) s = fallbackFull(v, f);
      return fixDigits(s);
    }

    function pct(frac, decimals) {
      if (!u.isNum(frac)) return '\u2014';
      var d = decimals == null ? (Math.abs(frac) < 0.1 ? 1 : 0) : decimals;
      return fixDigits(nf(locale, { style: 'percent', maximumFractionDigits: d }).format(frac));
    }

    function int(v) {
      return u.isNum(v) ? fixDigits(nf(locale, { maximumFractionDigits: 0 }).format(v)) : '\u2014';
    }

    function date(ms, grain) {
      if (!u.isNum(ms)) return '';
      var s = null;
      if (typeof api.date === 'function') {
        try { s = api.date(ms, grain || undefined, lang, digits); } catch (e) { s = null; }
      }
      if (typeof s !== 'string' || !s) {
        try {
          s = new Intl.DateTimeFormat(locale + '-ca-gregory', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(ms));
        } catch (e) { s = new Date(ms).toISOString().slice(0, 10); }
      }
      return u.fixDigits(s, digits, dir, 'date');
    }

    // One unit for a whole value axis ("0.5M, 1M, 1.5M", never "500K, 1M"). -> function (v) -> text
    function axisScale(maxAbs, si) {
      var f = formatOf(si == null ? 0 : si);
      if (f && f.kind === 'percent') return function (v) { return full(v, si); };
      var div = maxAbs >= 1e9 ? 1e9 : maxAbs >= 1e6 ? 1e6 : maxAbs >= 1e4 ? 1e3 : 1;
      var plain = function (v, dec) { return fixDigits(nf(locale, { maximumFractionDigits: dec }).format(v)); };
      if (div === 1) return function (v) { return u.isNum(v) ? plain(v, maxAbs < 10 ? 2 : maxAbs < 100 ? 1 : 0) : '\u2014'; };
      // The unit word comes from the same formatter the cards use ("1K", "1 ألف"); only the figure changes.
      var unit = compact(div, si).replace(/[\u202A-\u202C\u200E\u200F]/g, '');
      var one = /[1١]/.exec(unit);
      if (!one) return function (v) { return compact(v, si); };
      var head = unit.slice(0, one.index), tail = unit.slice(one.index + 1);
      return function (v) {
        if (!u.isNum(v)) return '\u2014';
        if (v === 0) return plain(0, 0);
        return fixDigits(head + nf(locale, { maximumFractionDigits: 2 }).format(v / div) + tail);
      };
    }

    return {
      lang: lang, dir: dir, digits: digits, locale: locale,
      full: full, compact: compact, pct: pct, int: int, date: date, formatOf: formatOf, fixDigits: fixDigits, withFormat: withFormat,
      axisScale: axisScale,
      // canvas variants (bidi-wrapped)
      cFull: function (v, si) { return u.numLabel(full(v, si), dir); },
      cCompact: function (v, si) { return u.numLabel(compact(v, si), dir); },
      cPct: function (v, d) { return u.numLabel(pct(v, d), dir); },
      cLabel: function (s) { return u.label(s, dir); }
    };
  };

  // ---------------------------------------------------------------- result
  /** Defensive, uniform view of an engine Result. */
  u.normalize = function (result, visual, ctx) {
    result = result && typeof result === 'object' ? result : {};
    var measures = (visual && Array.isArray(visual.measures) && visual.measures) || [];
    var rawCats = Array.isArray(result.categories) ? result.categories : [];
    var rawSeries = Array.isArray(result.series) ? result.series : [];
    var n = rawCats.length;
    rawSeries.forEach(function (s) {
      if (s && Array.isArray(s.data) && s.data.length > n && !rawCats.length) n = s.data.length;
    });
    var blank = u.t(ctx, 'viz.blank');
    var cats = [];
    for (var i = 0; i < n; i++) {
      var c = rawCats[i];
      cats.push(c == null || c === '' ? blank : u.safeName(String(c)));
    }
    var used = Object.create(null);
    var series = rawSeries.filter(function (s) { return s && typeof s === 'object'; }).map(function (s, si) {
      var m = measures[si] || {};
      var name = s.name != null && s.name !== '' ? String(s.name) : (m.label || (m.field && m.field !== '*' ? String(m.field) : '') || String(si + 1));
      name = u.safeName(name);
      // ECharts needs unique series names for its legend.
      var base = name, k = 2;
      while (used[name]) name = base + ' (' + k++ + ')';
      used[name] = true;
      var data = [], src = Array.isArray(s.data) ? s.data : [], any = false;
      for (var j = 0; j < n; j++) {
        var v = u.num(src[j]);
        if (v !== null) any = true;
        data.push(v);
      }
      return { name: name, field: s.field, agg: s.agg, data: data, any: any, idx: si, key: s.key };
    });
    var keys = Array.isArray(result.keys) && result.keys.length === n ? result.keys : null;
    var total = Array.isArray(result.total) ? result.total.map(u.num) : (u.isNum(result.total) ? [result.total] : []);
    return {
      cats: cats, keys: keys, series: series, total: total, n: n, noCats: !rawCats.length,
      hasData: n > 0 && series.some(function (s) { return s.any; })
    };
  };

  u.additive = function (agg) { return !agg || agg === 'sum' || agg === 'count'; };

  // ---------------------------------------------------------------- selection
  u.keyStr = function (k) {
    if (k === null) return 'null';
    var t = typeof k;
    if (t === 'object') { try { return 'o:' + JSON.stringify(k); } catch (e) { return 'o:?'; } }
    return t[0] + ':' + String(k);
  };
  /** Set of category indices currently selected, or null when nothing is. */
  u.selectedIndices = function (keys, selected) {
    if (!keys || !Array.isArray(selected) || !selected.length) return null;
    var want = Object.create(null);
    selected.forEach(function (k) { want[u.keyStr(k)] = true; });
    var out = new Set();
    for (var i = 0; i < keys.length; i++) if (want[u.keyStr(keys[i])]) out.add(i);
    return out;
  };
  /** Apply a click on category index idx: plain click selects/clears, ctrl/cmd toggles. */
  u.clickSelect = function (ctx, keys, idx, evt) {
    if (!ctx || typeof ctx.onSelect !== 'function' || !keys) return;
    if (!(idx >= 0 && idx < keys.length) || keys[idx] === undefined) return;
    var key = keys[idx], ks = u.keyStr(key);
    var cur = Array.isArray(ctx.selected) ? ctx.selected : [];
    var has = cur.some(function (k) { return u.keyStr(k) === ks; });
    var multi = !!(evt && (evt.ctrlKey || evt.metaKey));
    var next;
    if (multi) next = has ? cur.filter(function (k) { return u.keyStr(k) !== ks; }) : cur.concat([key]);
    else next = has && cur.length === 1 ? [] : [key];
    try { ctx.onSelect(next.length ? next : null); } catch (e) { if (globalThis.console) console.error(e); }
  };
  u.clearSelect = function (ctx) {
    if (!ctx || typeof ctx.onSelect !== 'function') return;
    if (!Array.isArray(ctx.selected) || !ctx.selected.length) return;
    try { ctx.onSelect(null); } catch (e) { if (globalThis.console) console.error(e); }
  };

  // ---------------------------------------------------------------- tooltip DOM
  u.cssVars = function (el, T, palette) {
    var s = el.style, c = viz.color;
    s.setProperty('--xdv-font', T.fontFamily);
    s.setProperty('--xdv-surface', T.surface);
    s.setProperty('--xdv-surface2', T.surface2);
    s.setProperty('--xdv-text', T.text);
    s.setProperty('--xdv-text2', T.text2);
    s.setProperty('--xdv-muted', T.muted);
    s.setProperty('--xdv-grid', T.grid);
    s.setProperty('--xdv-border', T.border);
    s.setProperty('--xdv-accent', T.accent);
    s.setProperty('--xdv-pos', T.positive);
    s.setProperty('--xdv-neg', T.negative);
    s.setProperty('--xdv-pos-bg', c.alpha(T.positive, 0.12));
    s.setProperty('--xdv-neg-bg', c.alpha(T.negative, 0.12));
    s.setProperty('--xdv-hover', c.alpha(T.text, T.theme === 'dark' ? 0.055 : 0.035));
    s.setProperty('--xdv-sel', c.alpha((palette && palette[0]) || T.accent, T.theme === 'dark' ? 0.2 : 0.11));
    s.setProperty('--xdv-bar', c.alpha((palette && palette[0]) || T.accent, T.theme === 'dark' ? 0.42 : 0.3));
    s.setProperty('--xdv-bar-edge', c.alpha((palette && palette[0]) || T.accent, T.theme === 'dark' ? 0.8 : 0.7));
  };

  /**
   * Tooltip content as DOM (textContent only - cell text is never parsed as HTML).
   * spec: { title, rows: [{ color, name, value, strong }], foot: [{ name, value }] }
   */
  u.tip = function (ctx, T, spec) {
    var box = u.el('div', 'xdv-tt');
    box.dir = ctx.dir === 'rtl' ? 'rtl' : 'ltr';
    u.cssVars(box, T);
    if (spec.title != null && spec.title !== '') {
      var h = u.el('div', 'xdv-tt-h', spec.title);
      h.dir = 'auto';
      box.appendChild(h);
    }
    function row(r, cls) {
      var line = u.el('div', 'xdv-tt-r' + (cls ? ' ' + cls : ''));
      if (r.color) {
        var k = u.el('span', 'xdv-tt-k');
        k.style.background = r.color;
        line.appendChild(k);
      }
      var n = u.el('span', 'xdv-tt-n', r.name);
      n.dir = 'auto';
      line.appendChild(n);
      if (r.value != null) line.appendChild(u.el('span', 'xdv-tt-v xdv-num', r.value));
      return line;
    }
    (spec.rows || []).forEach(function (r) { box.appendChild(row(r, r.dim ? 'xdv-tt-dim' : '')); });
    if (spec.more) box.appendChild(u.el('div', 'xdv-tt-more', spec.more));
    if (spec.foot && spec.foot.length) {
      box.appendChild(u.el('div', 'xdv-tt-sep'));
      spec.foot.forEach(function (r) { box.appendChild(row(r, 'xdv-tt-foot')); });
    }
    return box;
  };

  u.tooltipBase = function (ctx, T) {
    return {
      show: true,
      appendToBody: true,
      confine: true,
      enterable: false,
      backgroundColor: T.surface,
      borderColor: T.border,
      borderWidth: 1,
      padding: 0,
      transitionDuration: u.reducedMotion(ctx) ? 0 : 0.12,
      textStyle: { color: T.text, fontFamily: T.fontFamily, fontSize: 12 },
      extraCssText:
        'border-radius:12px;z-index:99999;pointer-events:none;box-shadow:0 8px 28px ' +
        (T.theme === 'dark' ? 'rgba(0,0,0,.5)' : 'rgba(16,24,40,.14)') + ';direction:' +
        (ctx.dir === 'rtl' ? 'rtl' : 'ltr') + ';text-align:' + (ctx.dir === 'rtl' ? 'right' : 'left') + ';'
    };
  };

  // ---------------------------------------------------------------- stylesheet
  var CSS = [
    '.xdv-root{position:relative;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;box-sizing:border-box;',
    'font-family:var(--xdv-font);color:var(--xdv-text);font-size:13px;line-height:1.4;-webkit-font-smoothing:antialiased;text-align:start}',
    '.xdv-root *,.xdv-root *::before,.xdv-root *::after{box-sizing:border-box}',
    '.xdv-chart{position:absolute;inset:0}',
    '.xdv-num{unicode-bidi:plaintext;font-variant-numeric:tabular-nums}',
    '.xdv-empty{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;',
    'padding:12px;color:var(--xdv-muted);text-align:center;font-size:12.5px}',
    '.xdv-empty svg{width:34px;height:34px;opacity:.5;flex:none}',
    '.xdv-empty span{max-width:26ch}',
    // KPI
    '.xdv-kpi{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:12px 18px 12px;gap:4px;min-width:0}',
    '.xdv-kpi.has-spark{justify-content:flex-start;padding-bottom:0}',
    '.xdv-kpi-label{color:var(--xdv-muted);font-size:12.5px;font-weight:500;line-height:1.3;overflow:hidden;flex:none;white-space:normal;overflow-wrap:anywhere;',
    'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}',
    '.xdv-kpi-value.is-blank{color:var(--xdv-muted)}',
    '.xdv-kpi-value{font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums;line-height:1.15;white-space:nowrap;flex:none;font-size:var(--xdv-kpi-fs,30px);',
    'unicode-bidi:plaintext;text-align:start;overflow:hidden;text-overflow:ellipsis}',
    // plaintext isolates the figure, which also makes "start" follow the figure's own direction: a bare number
    // in an Arabic card would sit on the far left, away from its label. Pin it to the interface side.
    '.xdv-root[dir=rtl] .xdv-kpi-value,.xdv-root[dir=rtl] .xdv-kpi-label{text-align:right}',
    '.xdv-root[dir=ltr] .xdv-kpi-value,.xdv-root[dir=ltr] .xdv-kpi-label{text-align:left}',
    '.xdv-kpi-meta{display:flex;align-items:center;gap:8px;flex:none;min-width:0;flex-wrap:nowrap;overflow:hidden;margin-top:2px}',
    '.xdv-delta{display:inline-flex;align-items:center;gap:3px;font-size:12px;font-weight:600;padding:1px 7px 1px 5px;border-radius:999px;flex:none;',
    'color:var(--xdv-muted);background:var(--xdv-hover);direction:ltr}',
    '.xdv-delta svg{width:11px;height:11px;flex:none}',
    '.xdv-delta.up{color:var(--xdv-pos);background:var(--xdv-pos-bg)}',
    '.xdv-delta.down{color:var(--xdv-neg);background:var(--xdv-neg-bg)}',
    '.xdv-kpi-vs{color:var(--xdv-muted);font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}',
    '.xdv-kpi-extra{display:flex;gap:14px;flex:none;min-width:0;overflow:hidden;margin-top:4px}',
    '.xdv-kpi-extra div{display:flex;flex-direction:column;min-width:0}',
    '.xdv-kpi-extra span{color:var(--xdv-muted);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.xdv-kpi-extra b{font-weight:600;font-size:13px;white-space:nowrap}',
    '.xdv-spark{position:relative;flex:1 1 0;min-height:0;max-height:72px;margin:6px -18px 0;align-self:stretch}',
    '.xdv-spark svg{position:absolute;inset:0 7px;width:calc(100% - 14px);height:100%;display:block;overflow:visible}',
    '.xdv-spark.draw svg{animation:xdv-draw .9s cubic-bezier(.3,0,.1,1) both}','[dir=rtl] .xdv-spark.draw svg{animation-name:xdv-draw-rtl}','.xdv-spark.draw i{animation:xdv-fade .25s .8s linear both}',
    '@keyframes xdv-draw{from{clip-path:inset(-8px 100% -8px 0)}to{clip-path:inset(-8px 0 -8px 0)}}','@keyframes xdv-draw-rtl{from{clip-path:inset(-8px 0 -8px 100%)}to{clip-path:inset(-8px 0 -8px 0)}}','@keyframes xdv-fade{from{opacity:0}}',
    // race controls
    '.xdv-race{position:absolute;inset-inline:0;bottom:0;height:34px;display:flex;align-items:center;gap:10px;padding-inline:2px 6px}',
    '.xdv-race button{all:unset;box-sizing:border-box;flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;cursor:pointer;background:var(--xdv-text);color:var(--xdv-surface)}',
    '.xdv-race button:focus-visible{outline:2px solid var(--xdv-accent);outline-offset:2px}','.xdv-race button svg{width:12px;height:12px}',
    '.xdv-race input{flex:1;min-width:0;accent-color:var(--xdv-accent);height:24px;margin:0}','.xdv-race output{flex:none;min-width:74px;text-align:end;font-weight:600;font-size:12.5px;font-variant-numeric:tabular-nums}',
    '.xdv-root.has-race .xdv-chart{bottom:38px}','.xdv-root.print .xdv-race{display:none}',
    '.xdv-spark i{position:absolute;width:8px;height:8px;border-radius:50%;margin:-4px;box-shadow:0 0 0 2px var(--xdv-surface)}',
    // table
    '.xdv-tablewrap{position:absolute;inset:0;display:flex;flex-direction:column}',
    '.xdv-scroll{flex:1 1 0;min-height:0;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--xdv-border) transparent;outline:none}',
    '.xdv-scroll:focus-visible{box-shadow:inset 0 0 0 2px var(--xdv-accent)}',
    '.xdv-scroll::-webkit-scrollbar{width:9px;height:9px}',
    '.xdv-scroll::-webkit-scrollbar-thumb{background:var(--xdv-border);border-radius:9px;border:2px solid var(--xdv-surface)}',
    '.xdv-scroll::-webkit-scrollbar-corner{background:transparent}',
    '.xdv-table{border-collapse:separate;border-spacing:0;table-layout:fixed;width:100%}',
    '.xdv-table th{position:sticky;top:0;z-index:2;background:var(--xdv-surface);padding:0;height:34px;font-weight:600;font-size:12px;',
    'color:var(--xdv-muted);text-align:start;border-bottom:1px solid var(--xdv-border);white-space:nowrap}',
    '.xdv-th{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:4px;width:100%;height:34px;padding:0 12px;cursor:pointer;',
    'font:inherit;color:inherit;overflow:hidden}',
    '.xdv-th span{overflow:hidden;text-overflow:ellipsis;min-width:0}',
    '.xdv-th svg{width:10px;height:10px;flex:none;opacity:0;transition:opacity .12s}',
    '.xdv-th:hover{color:var(--xdv-text)}',
    '.xdv-th:hover svg{opacity:.45}',
    'th[aria-sort="ascending"] .xdv-th,th[aria-sort="descending"] .xdv-th{color:var(--xdv-text)}',
    'th[aria-sort="ascending"] .xdv-th svg,th[aria-sort="descending"] .xdv-th svg{opacity:1}',
    'th[aria-sort="ascending"] .xdv-th svg{transform:rotate(180deg)}',
    '.xdv-th:focus-visible{outline:2px solid var(--xdv-accent);outline-offset:-3px;border-radius:6px}',
    // End-aligned headers: the sort caret sits before the name, so the name shares its edge with the numbers below.
    '.xdv-table th.n .xdv-th{flex-direction:row-reverse;justify-content:flex-start}',
    '.xdv-table td{height:32px;padding:0 12px;border-bottom:1px solid var(--xdv-grid);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
    'font-size:13px;text-align:start}',
    '.xdv-table td[dir]{text-align:left}',
    '.xdv-table.rtl td[dir]{text-align:right}',
    '.xdv-table td.n{text-align:end}',
    '.xdv-table tr.xdv-row:hover td{background:var(--xdv-hover)}',
    '.xdv-table.sel tr.xdv-row{cursor:pointer}',
    '.xdv-table tr.is-sel td{background:var(--xdv-sel)}',
    '.xdv-table tr.is-dim td{opacity:.45}',
    '.xdv-table td.xdv-spacer{height:0;padding:0;border:0}',
    // data bar: a fixed track right beside its number
    '.xdv-cell{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:0}',
    '.xdv-cell>.xdv-num{flex:none;text-align:end}',
    '.xdv-bar{flex:none;width:56px;height:8px;border-radius:2px;background:var(--xdv-hover);overflow:hidden;display:flex}',
    '.xdv-bar>b{display:block;height:100%;border-radius:2px;background:var(--xdv-bar);box-shadow:inset 0 0 0 1px var(--xdv-bar-edge)}',
    '.xdv-bar>b.neg{background:var(--xdv-neg-bg);box-shadow:inset 0 0 0 1px var(--xdv-neg)}',
    '.xdv-table td.xdv-none{height:auto;padding:18px 12px;text-align:center;color:var(--xdv-muted);border-bottom:0;white-space:normal}',
    '.xdv-foot{flex:none;display:flex;justify-content:space-between;gap:12px;padding:5px 12px 6px;color:var(--xdv-muted);font-size:11.5px;',
    'border-top:1px solid var(--xdv-grid);white-space:nowrap;overflow:hidden}',
    // matrix
    '.xdv-matrix{border-collapse:separate;border-spacing:2px;width:100%}',
    '.xdv-matrix th,.xdv-matrix td{height:30px;padding:0 10px;white-space:nowrap;font-size:12.5px}',
    '.xdv-matrix thead th{position:sticky;top:0;z-index:3;background:var(--xdv-surface);color:var(--xdv-muted);font-weight:600;font-size:12px;',
    'text-align:end;max-width:150px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 0 var(--xdv-surface)}',
    '.xdv-matrix thead th:first-child{z-index:4}',
    '.xdv-matrix th.r{position:sticky;inset-inline-start:0;z-index:2;background:var(--xdv-surface);text-align:start;font-weight:500;',
    'color:var(--xdv-text);max-width:200px;overflow:hidden;text-overflow:ellipsis;box-shadow:2px 0 0 var(--xdv-surface),-2px 0 0 var(--xdv-surface)}',
    '.xdv-matrix.sel tbody th.r{cursor:pointer}',
    '.xdv-matrix.sel tbody th.r:hover{color:var(--xdv-accent)}',
    '.xdv-matrix.sel tbody th.r:focus-visible{outline:2px solid var(--xdv-accent);outline-offset:-2px;border-radius:5px}',
    '.xdv-matrix td{text-align:end;border-radius:5px;font-variant-numeric:tabular-nums;unicode-bidi:plaintext}',
    '.xdv-matrix td.e{color:var(--xdv-muted)}',
    '.xdv-matrix td.t,.xdv-matrix tfoot td{font-weight:600;background:var(--xdv-surface2);color:var(--xdv-text)}',
    '.xdv-matrix tfoot th,.xdv-matrix tfoot td{position:sticky;bottom:0;z-index:3}',
    '.xdv-matrix tfoot th.r{z-index:4;font-weight:600}',
    '.xdv-matrix.flow tfoot th,.xdv-matrix.flow tfoot td{position:static}',
    '.xdv-matrix.flow tfoot th.r{position:sticky}',
    '.xdv-matrix tfoot td{box-shadow:0 -2px 0 var(--xdv-surface),0 2px 0 var(--xdv-surface)}',
    '.xdv-matrix tr.is-dim td,.xdv-matrix tr.is-dim th{opacity:.4}',
    '.xdv-matrix tr.is-sel th.r{color:var(--xdv-accent);font-weight:600}',
    // tooltip (lives under <body>)
    '.xdv-tt{font-family:var(--xdv-font);font-size:12px;line-height:1.45;color:var(--xdv-text);padding:10px 12px;min-width:132px;max-width:340px;text-align:start}',
    '.xdv-tt-h{font-weight:600;margin-bottom:6px;white-space:normal;overflow-wrap:anywhere;text-align:start}',
    '.xdv-tt-r{display:flex;align-items:center;gap:8px;padding:1.5px 0;white-space:nowrap}',
    '.xdv-tt-k{flex:none;width:10px;height:3px;border-radius:2px}',
    '.xdv-tt-n{flex:1 1 auto;min-width:0;max-width:190px;overflow:hidden;text-overflow:ellipsis;color:var(--xdv-muted);text-align:start}',
    '.xdv-tt-v{flex:none;font-weight:600;margin-inline-start:14px}',
    '.xdv-tt-dim{opacity:.55}',
    '.xdv-tt-more{color:var(--xdv-muted);font-size:11px;padding-top:2px}',
    '.xdv-tt-sep{border-top:1px solid var(--xdv-border);margin:6px 0 4px}',
    '.xdv-tt-foot .xdv-tt-n{color:var(--xdv-text2)}',
    '@media (prefers-reduced-motion:reduce){.xdv-th svg{transition:none}}',
    // print / PDF (the shell passes ctx.print): tables flow on the page instead of scrolling inside the card
    '.xdv-root.print{height:auto;overflow:visible}',
    '.xdv-root.print .xdv-tablewrap{position:static;display:block}',
    '.xdv-root.print .xdv-scroll{overflow:visible}',
    '.xdv-root.print .xdv-table,.xdv-root.print .xdv-matrix{table-layout:fixed;width:100%;min-width:0}',
    '.xdv-root.print .xdv-table th,.xdv-root.print .xdv-matrix th{position:static;height:auto;white-space:normal;overflow-wrap:anywhere}',
    '.xdv-root.print .xdv-th{height:auto;min-height:24px;padding:4px 6px;white-space:normal;overflow-wrap:anywhere;cursor:default}',
    '.xdv-root.print .xdv-th svg,.xdv-root.print .xdv-bar{display:none}',
    '.xdv-root.print .xdv-table td,.xdv-root.print .xdv-matrix td,.xdv-root.print .xdv-matrix th{height:auto;padding:3px 6px;font-size:11px;line-height:1.35;white-space:normal;overflow-wrap:anywhere;max-width:none}',
    '.xdv-root.print .xdv-table tr,.xdv-root.print .xdv-matrix tr{break-inside:avoid}',
    '.xdv-root.print .xdv-foot{border-top:0;padding:6px 6px 0;break-before:avoid}',
    '.xdv-chart:focus-visible{outline:2px solid var(--xdv-accent);outline-offset:-2px;border-radius:6px}',
    '@media print{.xdv-scroll{overflow:visible}.xdv-table th,.xdv-matrix thead th,.xdv-matrix tfoot td,.xdv-matrix tfoot th{position:static}}'
  ].join('');

  u.ensureStyles = function (doc) {
    doc = doc || document;
    if (doc.getElementById('xdv-styles')) return;
    var s = doc.createElement('style');
    s.id = 'xdv-styles';
    s.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(s);
  };
  viz.css = CSS;

  // ---------------------------------------------------------------- icons
  u.icon = function (name) {
    var svg = u.svg('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    var paths = {
      empty: ['M4 20h16', 'M7.5 16.5v-4', 'M12 16.5v-8', 'M16.5 16.5v-6'],
      up: ['M12 19V6', 'M6.5 11.5L12 6l5.5 5.5'],
      down: ['M12 5v13', 'M6.5 12.5L12 18l5.5-5.5'],
      flat: ['M5 12h14'],
      sort: ['M6 9l6 6 6-6']
    }[name] || [];
    if (name === 'up' || name === 'down' || name === 'flat' || name === 'sort') svg.setAttribute('stroke-width', '2.4');
    paths.forEach(function (d) { svg.appendChild(u.svg('path', { d: d })); });
    return svg;
  };
})(globalThis.XD = globalThis.XD || {});
