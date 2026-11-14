/* XD.format — Intl based number / compact / percent / currency / date formatting (ar + en). */
(function (XD) {
  'use strict';

  var F = XD.format = XD.format || {};

  /** Default digit system used when a call does not pass one: 'latn' | 'arab'. */
  F.digits = F.digits || 'latn';

  var nfCache = Object.create(null);
  var dfCache = Object.create(null);

  function normLang(lang) { return lang === 'ar' ? 'ar' : 'en'; }

  function digitsOf(opts) {
    var d = opts == null ? null : (typeof opts === 'string' ? opts : opts.digits);
    d = d || F.digits;
    return d === 'arab' ? 'arab' : 'latn';
  }

  function localeOf(lang, digits) {
    return (normLang(lang) === 'ar' ? 'ar-EG-u-ca-gregory-nu-' : 'en-US-u-ca-gregory-nu-') + digits;
  }

  function nf(lang, digits, options) {
    var key = lang + '|' + digits + '|' + JSON.stringify(options);
    var f = nfCache[key];
    if (!f) {
      try { f = new Intl.NumberFormat(localeOf(lang, digits), options); }
      catch (e) { f = new Intl.NumberFormat('en-US', {}); }
      nfCache[key] = f;
    }
    return f;
  }

  function df(lang, digits, options) {
    var key = lang + '|' + digits + '|' + JSON.stringify(options);
    var f = dfCache[key];
    if (!f) {
      options.timeZone = 'UTC';
      try { f = new Intl.DateTimeFormat(localeOf(lang, digits), options); }
      catch (e) { f = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC' }); }
      dfCache[key] = f;
    }
    return f;
  }

  function clampDec(d, dflt) {
    d = Number(d);
    if (!(d >= 0)) return dflt;
    return d > 10 ? 10 : Math.floor(d);
  }

  var AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  /** Convert ASCII digits in a string to the requested digit system. */
  F.localizeDigits = function (str, opts) {
    str = String(str == null ? '' : str);
    if (digitsOf(opts) !== 'arab') return str;
    return str.replace(/[0-9]/g, function (d) { return AR_DIGITS[d.charCodeAt(0) - 48]; });
  };

  function isNum(v) { return typeof v === 'number' && v === v && v !== Infinity && v !== -Infinity; }

  var UNIT_CODES = /^(PCS|KGS|LTR|TON|BOX|HRS|MIN|DAY|SQM|KWH|MWH|GMS|LBS|PKT|SET|NOS|QTY)$/;
  // A value that is not zero must not print as "0.00": show its first two significant digits instead.
  function tiny(v, d) { return v !== 0 && Math.abs(v) < 0.5 * Math.pow(10, -d); }

  function withSymbol(text, symbol, lang) {
    if (!symbol) return text;
    // Single-glyph symbols lead in English; codes and Arabic symbols trail (reads naturally in RTL).
    if (lang !== 'ar' && /^[$€£¥₹]$/.test(symbol)) {
      return text.charAt(0) === '-' ? '-' + symbol + text.slice(1) : symbol + text;
    }
    // Currency codes lead in English ("OMR 5.000"); units ("12 kg", "36.50 h") always trail.
    if (lang !== 'ar' && (/^[A-Z]{3}$/.test(symbol) || symbol === 'Rs') && !UNIT_CODES.test(symbol)) return symbol + ' ' + text;
    return text + ' ' + symbol;
  }

  /**
   * Format a number using a Column.format ({kind, decimals, symbol, grouping?}).
   * opts: 'latn' | 'arab' | { digits }
   */
  F.number = function (v, fmt, lang, opts) {
    if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) v = Number(v);
    if (!isNum(v)) return '';
    lang = normLang(lang);
    var digits = digitsOf(opts);
    fmt = fmt || null;
    var kind = fmt && fmt.kind;
    var grouping = !(fmt && fmt.grouping === false);
    var d;
    if (kind === 'percent') {
      d = clampDec(fmt.decimals, 1);
      if (tiny(v * 100, d)) return nf(lang, digits, { style: 'percent', maximumSignificantDigits: 2 }).format(v);
      return nf(lang, digits, { style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
    }
    if (kind === 'integer') {
      return nf(lang, digits, { maximumFractionDigits: 0, useGrouping: grouping }).format(v);
    }
    if (kind === 'currency') {
      d = clampDec(fmt.decimals, 2);
      if (tiny(v, d)) return withSymbol(nf(lang, digits, { maximumSignificantDigits: 2 }).format(v), fmt.symbol, lang);
      return withSymbol(nf(lang, digits, { minimumFractionDigits: d, maximumFractionDigits: d }).format(v), fmt.symbol, lang);
    }
    if (kind === 'number') {
      d = clampDec(fmt.decimals, 2);
      if (tiny(v, d)) return nf(lang, digits, { maximumSignificantDigits: 2 }).format(v);
      return nf(lang, digits, { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: grouping }).format(v);
    }
    // No / unknown format: integers stay integers, everything else gets up to 2 decimals.
    if (tiny(v, 2)) return nf(lang, digits, { maximumSignificantDigits: 2 }).format(v);
    return nf(lang, digits, { maximumFractionDigits: Number.isInteger(v) ? 0 : 2 }).format(v);
  };

  F.percent = function (v, decimals, lang, opts) {
    return F.number(v, { kind: 'percent', decimals: decimals == null ? 1 : decimals }, lang, opts);
  };

  F.currency = function (v, symbol, decimals, lang, opts) {
    return F.number(v, { kind: 'currency', decimals: decimals == null ? 2 : decimals, symbol: symbol || '' }, lang, opts);
  };

  /**
   * Compact notation (1.2K / 3.4M, ١٫٢ ألف ...). opts: 'latn' | 'arab' | { digits, format }
   * where format is an optional Column.format so percent/currency keep their meaning.
   */
  F.compact = function (v, lang, opts) {
    if (!isNum(v)) return '';
    lang = normLang(lang);
    var digits = digitsOf(opts);
    var fmt = opts && typeof opts === 'object' ? opts.format : null;
    if (fmt && fmt.kind === 'percent') return F.number(v, { kind: 'percent', decimals: Math.min(clampDec(fmt.decimals, 1), 1) }, lang, digits);
    var abs = Math.abs(v), text;
    var precise = !!(opts && typeof opts === 'object' && opts.precise);
    if (abs > 0 && abs < 1) {
      // small rates and averages keep their leading digits: 0.004, not 0
      text = nf(lang, digits, { maximumSignificantDigits: precise ? 3 : 2 }).format(v);
    } else if (abs < 1000) {
      var maxd = Number.isInteger(v) ? 0 : (abs < 10 ? 2 : 1);
      if (fmt && fmt.kind === 'integer') maxd = Number.isInteger(v) ? 0 : 1;
      text = nf(lang, digits, { maximumFractionDigits: maxd }).format(v);
    } else {
      // precise: three significant digits for headline numbers (1.05M, not 1M)
      var lead = abs / Math.pow(1000, Math.floor(Math.log10(abs) / 3 + 1e-9));
      var frac = precise && lead < 10 ? 2 : 1;
      text = nf(lang, digits, { notation: 'compact', compactDisplay: 'short', maximumFractionDigits: frac }).format(v);
    }
    if (fmt && fmt.kind === 'currency') return withSymbol(text, fmt.symbol, lang);
    return text;
  };

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  /**
   * Format an epoch-ms date (UTC) for a grain: 'year' | 'quarter' | 'month' | 'week' | 'day' | undefined.
   * Without a grain: a date, plus the time when the value is not at UTC midnight.
   */
  F.date = function (ms, grain, lang, opts) {
    if (ms instanceof Date) ms = ms.getTime();
    if (!isNum(ms)) return '';
    lang = normLang(lang);
    var digits = digitsOf(opts);
    var d = new Date(ms);
    if (isNaN(d.getTime())) return '';
    var y = d.getUTCFullYear();
    switch (grain) {
      case 'year':
        return F.localizeDigits(String(y), digits);
      case 'quarter': {
        var q = Math.floor(d.getUTCMonth() / 3) + 1;
        return F.localizeDigits(lang === 'ar' ? 'الربع ' + q + ' ' + y : 'Q' + q + ' ' + y, digits);
      }
      case 'month':
        return df(lang, digits, { month: 'short', year: 'numeric' }).format(d);
      case 'week':
      case 'day':
        return df(lang, digits, { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
      default: {
        var s = df(lang, digits, { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
        if (ms % 86400000 !== 0) {
          s += ' ' + F.localizeDigits(pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()), digits);
        }
        return s;
      }
    }
  };

  /** ISO yyyy-mm-dd for an epoch-ms date (UTC); handy for <input type=date> and exports. */
  F.isoDate = function (ms) {
    if (!isNum(ms)) return '';
    var d = new Date(ms);
    if (isNaN(d.getTime())) return '';
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  };

  /** Format any raw cell value according to its Column (type + format + grain). */
  F.value = function (v, column, lang, opts) {
    if (v == null || v === '') return '';
    if (column && column.type === 'date' && typeof v === 'number') return F.date(v, column.grain || undefined, lang, opts);
    if (typeof v === 'number') return F.number(v, column ? column.format : null, lang, opts);
    return String(v);
  };
})(globalThis.XD = globalThis.XD || {});
