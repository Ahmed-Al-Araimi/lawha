/* XD.parse — workbook reading, header detection, cleaning and type inference.
   Runs in the browser and in Node (tests). Uses only the global XLSX (SheetJS). */
(function (XD) {
  'use strict';

  var P = XD.parse = XD.parse || {};

  var DAY = 86400000;
  var TOLERANCE = 0.9;           // a column is numeric/date when >= 90% of its non-null values parse
  var DISTINCT_CAP = 60000;      // stop exact distinct counting of numbers past this size

  /* ------------------------------------------------------------------ */
  /* Digits, script helpers                                              */
  /* ------------------------------------------------------------------ */

  var NORM_RE = /[٠-٬۰-۹،−‎‏‪-‮⁦-⁩؜    ]/;

  /** Arabic-Indic / Persian digits and Arabic separators -> ASCII; drops bidi marks. */
  function normalizeDigits(str) {
    if (str == null) return '';
    if (typeof str !== 'string') str = String(str);
    if (!NORM_RE.test(str)) return str;
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0x0660 && c <= 0x0669) out += String.fromCharCode(c - 0x0660 + 48);
      else if (c >= 0x06F0 && c <= 0x06F9) out += String.fromCharCode(c - 0x06F0 + 48);
      else if (c === 0x066B) out += '.';
      else if (c === 0x066C || c === 0x060C) out += ',';
      else if (c === 0x066A) out += '%';
      else if (c === 0x2212) out += '-';
      else if (c === 0x00A0 || c === 0x202F || c === 0x2007 || c === 0x2009) out += ' ';
      else if (c === 0x200E || c === 0x200F || c === 0x061C || (c >= 0x202A && c <= 0x202E) || (c >= 0x2066 && c <= 0x2069)) continue;
      else out += str.charAt(i);
    }
    return out;
  }
  P.normalizeDigits = normalizeDigits;

  var TASHKEEL_RE = /[ً-ٰٟـ]/g;
  /** Loose Arabic normalisation for matching words (not for display). */
  function normAr(s) {
    return String(s).replace(TASHKEEL_RE, '').replace(/[آأإٱ]/g, 'ا').replace(/ى/g, 'ي');
  }

  /** Normalised form of a header used to match columns across files. */
  function normName(s) {
    return normAr(normalizeDigits(String(s == null ? '' : s))).replace(/ة/g, 'ه').replace(/[\s_\-]+/g, ' ').trim().toLowerCase();
  }
  P.normName = normName;

  function countScripts(s, acc) {
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if ((c >= 0x0621 && c <= 0x064A) || (c >= 0x0671 && c <= 0x06D3) || (c >= 0xFB50 && c <= 0xFDFF) || (c >= 0xFE70 && c <= 0xFEFC)) acc.ar++;
      else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) acc.en++;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Number parsing                                                      */
  /* ------------------------------------------------------------------ */

  // token -> canonical symbol
  var CUR = [
    ['ر.ع.', 'ر.ع'], ['ر.ع', 'ر.ع'], ['ريال عماني', 'ر.ع'], ['ر.س.', 'ر.س'], ['ر.س', 'ر.س'], ['ريال سعودي', 'ر.س'],
    ['د.إ.', 'د.إ'], ['د.إ', 'د.إ'], ['د.ا', 'د.إ'], ['ج.م.', 'ج.م'], ['ج.م', 'ج.م'], ['د.ك.', 'د.ك'], ['د.ك', 'د.ك'],
    ['د.ب.', 'د.ب'], ['د.ب', 'د.ب'], ['ر.ق.', 'ر.ق'], ['ر.ق', 'ر.ق'], ['د.أ', 'د.أ'],
    ['ريال', 'ريال'], ['درهم', 'درهم'], ['دينار', 'دينار'], ['جنيه', 'جنيه'], ['دولار', '$'], ['يورو', '€'],
    ['OMR', 'OMR'], ['SAR', 'SAR'], ['AED', 'AED'], ['USD', 'USD'], ['EUR', 'EUR'], ['GBP', 'GBP'], ['KWD', 'KWD'],
    ['BHD', 'BHD'], ['QAR', 'QAR'], ['EGP', 'EGP'], ['JOD', 'JOD'], ['INR', 'INR'], ['US$', '$'], ['R.O.', 'OMR'], ['RO', 'OMR'],
    ['SR', 'SAR'], ['QR', 'QAR'], ['KD', 'KWD'], ['BD', 'BHD'], ['LE', 'EGP'], ['Rs.', 'Rs'], ['Rs', 'Rs'], ['PKR', 'PKR'], ['CHF', 'CHF'],
    ['درهم إماراتي', 'د.إ'], ['درهم اماراتي', 'د.إ'], ['دينار كويتي', 'د.ك'], ['دينار بحريني', 'د.ب'], ['ريال قطري', 'ر.ق'],
    ['جنيه مصري', 'ج.م'], ['دينار أردني', 'د.أ'], ['دينار اردني', 'د.أ'], ['دولار أمريكي', '$'], ['دولار امريكي', '$'],
    ['جنيه إسترليني', '£'], ['جنيه استرليني', '£'],
    ['$', '$'], ['€', '€'], ['£', '£'], ['¥', '¥'], ['₹', '₹']
  ];
  var CUR_MAP = Object.create(null);
  var CUR_ALT = CUR.map(function (p) {
    CUR_MAP[p[0].toLowerCase()] = p[1];
    return p[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).sort(function (a, b) { return b.length - a.length; }).join('|');
  var CUR_PRE = new RegExp('^(' + CUR_ALT + ')\\s*(?=[\\d(.+\\-])', 'i');
  var CUR_SUF = new RegExp('([\\d).%])\\s*(' + CUR_ALT + ')$', 'i');

  function canonSymbol(tok) {
    if (!tok) return '';
    var t = normalizeDigits(String(tok)).trim();
    return CUR_MAP[t.toLowerCase()] || CUR_MAP[t.replace(/\.$/, '').toLowerCase()] || t;
  }

  // side-channel for the last successful parseNumber call (avoids per-cell allocations)
  // sep: 0 no separator evidence, 1 the comma is the decimal mark, 2 the dot is the decimal mark,
  //      3 ambiguous "d,ddd", 4 ambiguous "d.ddd"
  var NI = { percent: false, symbol: '', decimals: 0, sep: 0 };

  /**
   * Parse a number stored as text. Returns NaN when the text is not a number.
   * Handles thousands separators, Arabic/Persian digits, percent, currency symbols and
   * codes, parentheses negatives and trailing minus. Leading-zero codes ("00123") and
   * very long digit strings stay text on purpose.
   * conv 'comma' reads the ambiguous shapes "1.250" / "300,250" with the comma as the decimal mark
   * (decided per column); without it "d,ddd" is thousands and "d.ddd" is a decimal.
   */
  function parseNumber(input, conv) {
    if (typeof input === 'number') { NI.percent = false; NI.symbol = ''; NI.decimals = 0; NI.sep = 0; return input; }
    if (typeof input !== 'string') return NaN;
    var s = input;
    if (s.length > 48) return NaN;
    s = normalizeDigits(s).trim();
    if (!s || !/\d/.test(s)) return NaN;
    var neg = false, pct = false, sym = '', m, guard = 0, changed = true;
    while (changed && guard++ < 6) {
      changed = false;
      if (s.charAt(0) === '(' && s.charAt(s.length - 1) === ')') { neg = !neg; s = s.slice(1, -1).trim(); changed = true; }
      if ((m = CUR_PRE.exec(s))) { sym = sym || m[1]; s = s.slice(m[0].length).trim(); changed = true; }
      if ((m = CUR_SUF.exec(s))) { sym = sym || m[2]; s = s.slice(0, m.index + 1).trim(); changed = true; }
      var last = s.charAt(s.length - 1), first = s.charAt(0);
      if (last === '%') { pct = true; s = s.slice(0, -1).trim(); changed = true; }
      else if (last === '-') { neg = !neg; s = s.slice(0, -1).trim(); changed = true; }
      if (first === '%') { pct = true; s = s.slice(1).trim(); changed = true; }
      else if (first === '-') { neg = !neg; s = s.slice(1).trim(); changed = true; }
      else if (first === '+') { s = s.slice(1).trim(); changed = true; }
    }
    if (!s) return NaN;
    var exp = '';
    if ((m = /^([\d.,]+)e([+-]?\d{1,3})$/i.exec(s))) { s = m[1]; exp = 'e' + m[2]; }
    if (!/^[\d.,' ]+$/.test(s) || !/^[\d.,]/.test(s)) return NaN;
    if (s.indexOf(' ') >= 0) { if (!/^\d{1,3}( \d{3})+([.,]\d+)?$/.test(s)) return NaN; s = s.replace(/ /g, ''); }
    if (s.indexOf("'") >= 0) { if (!/^\d{1,3}('\d{3})+([.,]\d+)?$/.test(s)) return NaN; s = s.replace(/'/g, ''); }
    var hasC = s.indexOf(',') >= 0, hasD = s.indexOf('.') >= 0, dec = 0, body, sep = 0;
    if (hasC && hasD) {
      var lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
      if (ld > lc) {                       // 1,234.56
        if (!/^\d{1,3}(,\d{2,3})*\.\d*$/.test(s) && !/^\d+\.\d*$/.test(s.replace(/,/g, ''))) return NaN;
        if (s.indexOf('.') !== ld) return NaN;
        body = s.replace(/,/g, ''); sep = 2;
      } else {                             // 1.234,56
        if (s.indexOf(',') !== lc) return NaN;
        if (!/^\d{1,3}(\.\d{3})*,\d*$/.test(s)) return NaN;
        body = s.replace(/\./g, '').replace(',', '.'); sep = 1;
      }
      dec = body.length - body.indexOf('.') - 1;
    } else if (hasC) {
      if (/^[1-9]\d{0,2},\d{3}$/.test(s)) {                      // "1,250": thousands unless the column says otherwise
        sep = 3;
        if (conv === 'comma') { body = s.replace(',', '.'); dec = 3; } else body = s.replace(',', '');
      } else if (/^[1-9]\d{0,2}(,\d{3})+$/.test(s) || /^\d{1,2}(,\d{2})+,\d{3}$/.test(s)) { body = s.replace(/,/g, ''); sep = 2; }
      else if (/^\d*,\d+$/.test(s)) { body = s.replace(',', '.'); dec = body.length - body.indexOf('.') - 1; sep = 1; }
      else return NaN;
    } else if (hasD) {
      if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) { body = s.replace(/\./g, ''); sep = 1; }
      else if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) {                // "1.250": a decimal unless the column says otherwise
        sep = 4;
        if (conv === 'comma') body = s.replace('.', ''); else { body = s; dec = 3; }
      } else if (/^\d*\.\d*$/.test(s) && s !== '.') { body = s; dec = s.length - s.indexOf('.') - 1; sep = 2; }
      else return NaN;
    } else {
      body = s;
      if (!sym && !pct && body.length > 1 && body.charAt(0) === '0') return NaN;   // codes such as 00123
      if (body.length > 15) return NaN;                                              // card / account numbers
    }
    var v = Number(body + exp);
    if (v !== v || v === Infinity) return NaN;
    if (neg) v = -v;
    if (pct) v = v / 100;
    NI.percent = pct; NI.symbol = sym; NI.decimals = dec; NI.sep = sep;
    return v;
  }
  P.parseNumber = function (s) { return parseNumber(s); };

  /* ------------------------------------------------------------------ */
  /* Date parsing                                                        */
  /* ------------------------------------------------------------------ */

  var MONTHS = Object.create(null);
  (function () {
    var en = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    en.forEach(function (name, i) { MONTHS[name] = i + 1; MONTHS[name.slice(0, 3)] = i + 1; });
    MONTHS.sept = 9;
    var ar = [
      ['يناير', 'كانون_الثاني', 'جانفي'], ['فبراير', 'شباط', 'فيفري'], ['مارس', 'اذار'], ['ابريل', 'نيسان', 'افريل'],
      ['مايو', 'ايار', 'ماي'], ['يونيو', 'يونيه', 'حزيران', 'جوان'], ['يوليو', 'يوليه', 'تموز', 'جويلية'],
      ['اغسطس', 'اب', 'اوت'], ['سبتمبر', 'ايلول'], ['اكتوبر', 'تشرين_الاول'], ['نوفمبر', 'تشرين_الثاني'], ['ديسمبر', 'كانون_الاول']
    ];
    ar.forEach(function (list, i) { list.forEach(function (name) { MONTHS[name] = i + 1; }); });
  })();
  var AR_MONTH_NAMES = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var EN_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var WEEKDAYS = Object.create(null);
  (function () {
    ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].forEach(function (n, i) { WEEKDAYS[n] = i + 1; WEEKDAYS[n.slice(0, 3)] = i + 1; });
    ['الاثنين', 'الثلاثاء', 'الاربعاء', 'الخميس', 'الجمعة', 'السبت', 'الاحد'].forEach(function (n, i) { WEEKDAYS[n] = i + 1; });
    WEEKDAYS['الإثنين'] = 1; WEEKDAYS['tues'] = 2; WEEKDAYS['thur'] = 4; WEEKDAYS['thurs'] = 4;
  })();

  function monthKey(tok) { return normAr(tok).toLowerCase().replace(/\.$/, ''); }
  function monthOf(tok) { return MONTHS[monthKey(tok)] || 0; }
  function weekdayOf(tok) { return WEEKDAYS[monthKey(tok)] || 0; }

  function daysInMonth(y, m) { return m === 2 ? ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28) : (m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31); }
  function validYMD(y, m, d) { return y >= 1700 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m); }
  function expandYear(y, len) { return len <= 2 ? (y < 50 ? 2000 + y : 1900 + y) : y; }

  var TIME_RE = /(?:[ T]+|^)(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(am|pm|a\.m\.|p\.m\.|ص|م)?\s*(?:z|[+-]\d{2}:?\d{2})?$/i;
  var HAS_LETTER_RE = /[A-Za-zء-ي]/;
  var ERA_RE = /(\d)\s*(م|هـ|ه|ad|ce|ah)\.?$/i;

  /**
   * Parse a text date into parts. Returns null or
   * { y, m, d, t, noDay, q, amb, p1, p2 } — amb=true means "p1/p2/y" whose order is decided per column.
   */
  function parseDateText(input) {
    if (typeof input !== 'string') return null;
    if (input.length < 4 || input.length > 48) return null;
    var s = normalizeDigits(input).trim();
    if (!/\d/.test(s)) return null;
    var t = 0, m;
    if (s.indexOf(':') > 0 && (m = TIME_RE.exec(s))) {
      var hh = +m[1], mi = +m[2], ss = m[3] ? +m[3] : 0, ap = (m[4] || '').toLowerCase();
      if (hh > 24 || mi > 59 || ss > 59) return null;
      if (ap) { var pm = ap.charAt(0) === 'p' || ap === 'م'; if (hh === 12) hh = pm ? 12 : 0; else if (pm) hh += 12; }
      t = (hh * 3600 + mi * 60 + ss) * 1000;
      s = s.slice(0, m.index).trim();
      if (!s) return null;
    }
    // era marker after the year: "2024م" / "2024 AD" are Gregorian; "1446هـ" is Hijri and stays text
    if ((m = ERA_RE.exec(s))) {
      if (/^(هـ|ه|ah)$/i.test(m[2])) return null;
      s = s.slice(0, m.index + 1);
    }
    var y, mo, d;
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/.exec(s))) {
      y = +m[1]; mo = +m[2]; d = +m[3];
      return validYMD(y, mo, d) ? { y: y, m: mo, d: d, t: t } : null;
    }
    if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})$/.exec(s))) {
      var p1 = +m[1], p2 = +m[2];
      y = expandYear(+m[3], m[3].length);
      if (y < 1700 || y > 2200) return null;
      var okDMY = validYMD(y, p2, p1), okMDY = validYMD(y, p1, p2);
      if (!okDMY && !okMDY) return null;
      return { y: y, p1: p1, p2: p2, amb: true, t: t, okDMY: okDMY, okMDY: okMDY };
    }
    if (!t && (m = /^(\d{4})[-\/](\d{1,2})$/.exec(s))) {
      y = +m[1]; mo = +m[2];
      return validYMD(y, mo, 1) ? { y: y, m: mo, d: 1, t: 0, noDay: true } : null;
    }
    if (!t && (m = /^(\d{1,2})[-\/](\d{4})$/.exec(s))) {
      y = +m[2]; mo = +m[1];
      return validYMD(y, mo, 1) ? { y: y, m: mo, d: 1, t: 0, noDay: true } : null;
    }
    if (!t && ((m = /^q([1-4])[\s\-\/]*(\d{4})$/i.exec(s)) || (m = /^(\d{4})[\s\-\/]*q([1-4])$/i.exec(s)))) {
      var qFirst = /^q/i.test(s);
      y = +(qFirst ? m[2] : m[1]); var q = +(qFirst ? m[1] : m[2]);
      return validYMD(y, 1, 1) ? { y: y, m: (q - 1) * 3 + 1, d: 1, t: 0, noDay: true, q: true } : null;
    }
    if (!HAS_LETTER_RE.test(s)) return null;
    // Month-name forms: "5 Jan 2024", "Jan 5, 2024", "January 2024", "5-Jan-24", "٥ يناير ٢٠٢٤", "الأحد 5 يناير 2024"
    var txt = normAr(s).replace(/كانون\s+الثاني/g, 'كانون_الثاني').replace(/كانون\s+الاول/g, 'كانون_الاول')
      .replace(/تشرين\s+الاول/g, 'تشرين_الاول').replace(/تشرين\s+الثاني/g, 'تشرين_الثاني');
    var toks = txt.split(/[\s,\-\/.]+/), nums = [], lens = [], month = 0, monthPos = -1;
    for (var i = 0; i < toks.length; i++) {
      var tk = toks[i];
      if (!tk) continue;
      if (/^\d+$/.test(tk)) { nums.push(+tk); lens.push(tk.length); continue; }
      var om = /^(\d{1,2})(st|nd|rd|th)$/i.exec(tk);
      if (om) { nums.push(+om[1]); lens.push(om[1].length); continue; }
      var mv = monthOf(tk);
      if (mv) { if (month) return null; month = mv; monthPos = nums.length; continue; }
      if (weekdayOf(tk) || tk === 'من' || tk === 'of' || tk === 'م') continue;
      return null;
    }
    if (!month) return null;
    if (nums.length === 1) {
      if (t) return null;
      y = expandYear(nums[0], lens[0]);
      if (lens[0] !== 4 && lens[0] !== 2) return null;
      return validYMD(y, month, 1) ? { y: y, m: month, d: 1, t: 0, noDay: true } : null;
    }
    if (nums.length === 2) {
      var a = nums[0], b = nums[1];
      if (lens[0] === 4) { y = a; d = b; }
      else if (lens[1] === 4) { y = b; d = a; }
      else if (monthPos === 2) { y = expandYear(a, 2); d = b; if (!validYMD(y, month, d)) { y = expandYear(b, 2); d = a; } }
      else { d = a; y = expandYear(b, lens[1]); }
      return validYMD(y, month, d) ? { y: y, m: month, d: d, t: t } : null;
    }
    return null;
  }

  function partsToMs(p, order) {
    if (!p) return NaN;
    if (!p.amb) return Date.UTC(p.y, p.m - 1, p.d) + p.t;
    if (order === 'mdy') {
      if (p.okMDY) return Date.UTC(p.y, p.p1 - 1, p.p2) + p.t;
      return p.okDMY ? Date.UTC(p.y, p.p2 - 1, p.p1) + p.t : NaN;
    }
    if (p.okDMY) return Date.UTC(p.y, p.p2 - 1, p.p1) + p.t;
    return p.okMDY ? Date.UTC(p.y, p.p1 - 1, p.p2) + p.t : NaN;
  }

  /** Parse one text date to epoch ms (UTC). order: 'dmy' (default) | 'mdy' for ambiguous dd/mm vs mm/dd. Returns null if not a date. */
  P.parseDate = function (s, order) {
    var ms = partsToMs(parseDateText(s), order || 'dmy');
    return ms === ms ? ms : null;
  };

  /** Excel serial -> epoch ms (UTC), honouring the 1900 leap-year bug and the 1904 system. */
  function serialToMs(v, date1904) {
    if (date1904) v += 1462;
    else if (v < 60) v += 1;
    return Math.round((v - 25569) * 86400) * 1000;
  }
  P.serialToMs = serialToMs;

  /* ------------------------------------------------------------------ */
  /* Text decoding + CSV                                                 */
  /* ------------------------------------------------------------------ */

  var CP1256_HIGH = [
    0x20AC, 0x067E, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0679, 0x2039, 0x0152, 0x0686, 0x0698, 0x0688,
    0x06AF, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x06A9, 0x2122, 0x0691, 0x203A, 0x0153, 0x200C, 0x200D, 0x06BA,
    0x00A0, 0x060C, 0x00A2, 0x00A3, 0x00A4, 0x00A5, 0x00A6, 0x00A7, 0x00A8, 0x00A9, 0x06BE, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x00AF,
    0x00B0, 0x00B1, 0x00B2, 0x00B3, 0x00B4, 0x00B5, 0x00B6, 0x00B7, 0x00B8, 0x00B9, 0x061B, 0x00BB, 0x00BC, 0x00BD, 0x00BE, 0x061F,
    0x06C1, 0x0621, 0x0622, 0x0623, 0x0624, 0x0625, 0x0626, 0x0627, 0x0628, 0x0629, 0x062A, 0x062B, 0x062C, 0x062D, 0x062E, 0x062F,
    0x0630, 0x0631, 0x0632, 0x0633, 0x0634, 0x0635, 0x0636, 0x00D7, 0x0637, 0x0638, 0x0639, 0x063A, 0x0640, 0x0641, 0x0642, 0x0643,
    0x00E0, 0x0644, 0x00E2, 0x0645, 0x0646, 0x0647, 0x0648, 0x00E7, 0x00E8, 0x00E9, 0x00EA, 0x00EB, 0x0649, 0x064A, 0x00EE, 0x00EF,
    0x064B, 0x064C, 0x064D, 0x064E, 0x00F4, 0x064F, 0x0650, 0x00F7, 0x0651, 0x00F9, 0x0652, 0x00FB, 0x00FC, 0x200E, 0x200F, 0x06D2
  ];
  P._cp1256 = CP1256_HIGH;

  function isValidUtf8(b) {
    var i = 0, n = b.length, high = false;
    while (i < n) {
      var c = b[i];
      if (c < 0x80) { i++; continue; }
      high = true;
      var need;
      if (c >= 0xC2 && c <= 0xDF) need = 1;
      else if (c >= 0xE0 && c <= 0xEF) need = 2;
      else if (c >= 0xF0 && c <= 0xF4) need = 3;
      else return 0;
      if (i + need >= n) { if (n - i < 8 && n > 64) return 2; return 0; }   // truncated tail of a slice
      for (var k = 1; k <= need; k++) if ((b[i + k] & 0xC0) !== 0x80) return 0;
      i += need + 1;
    }
    return high ? 2 : 1;
  }

  function decodeWith(label, bytes) {
    try {
      if (typeof TextDecoder !== 'undefined') return new TextDecoder(label).decode(bytes);
    } catch (e) { /* label unsupported: fall through to the manual tables */ }
    var out = [], chunk = [], i, c;
    for (i = 0; i < bytes.length; i++) {
      c = bytes[i];
      chunk.push(c < 0x80 || label !== 'windows-1256' ? c : CP1256_HIGH[c - 0x80]);
      if (chunk.length === 8192) { out.push(String.fromCharCode.apply(null, chunk)); chunk = []; }
    }
    if (chunk.length) out.push(String.fromCharCode.apply(null, chunk));
    return out.join('');
  }

  /** Decode a text file: UTF-8 (with/without BOM), UTF-16 (BOM or detected), else Windows-1256 / Windows-1252. */
  function decodeText(bytes) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    var n = bytes.length;
    if (n >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return { text: decodeWith('utf-8', bytes.subarray(3)), encoding: 'utf-8' };
    if (n >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) return { text: decodeWith('utf-16le', bytes.subarray(2)), encoding: 'utf-16le' };
    if (n >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) return { text: decodeWith('utf-16be', bytes.subarray(2)), encoding: 'utf-16be' };
    var probe = Math.min(n, 4000), zOdd = 0, zEven = 0, i;
    for (i = 0; i < probe; i++) if (bytes[i] === 0) { if (i & 1) zOdd++; else zEven++; }
    if (probe > 8 && zOdd > probe * 0.2 && zEven < probe * 0.05) return { text: decodeWith('utf-16le', bytes), encoding: 'utf-16le' };
    if (probe > 8 && zEven > probe * 0.2 && zOdd < probe * 0.05) return { text: decodeWith('utf-16be', bytes), encoding: 'utf-16be' };
    if (isValidUtf8(bytes)) return { text: decodeWith('utf-8', bytes), encoding: 'utf-8' };
    // Legacy single-byte: Arabic text has runs of high bytes, Western text has isolated accents.
    var high = 0, paired = 0, lim = Math.min(n, 200000);
    for (i = 0; i < lim; i++) {
      if (bytes[i] >= 0x80) {
        high++;
        if ((i > 0 && bytes[i - 1] >= 0x80) || (i + 1 < lim && bytes[i + 1] >= 0x80)) paired++;
      }
    }
    var enc = high && paired / high < 0.4 ? 'windows-1252' : 'windows-1256';
    return { text: decodeWith(enc, bytes), encoding: enc };
  }
  P.decodeText = decodeText;

  /** Guess the delimiter of delimited text: one of , ; tab | */
  function sniffDelimiter(text) {
    var cands = [',', ';', '\t', '|'];
    var lines = [], pos = 0, inQ = false, start = 0, limit = Math.min(text.length, 200000);
    for (; pos < limit && lines.length < 40; pos++) {
      var ch = text.charCodeAt(pos);
      if (ch === 34) inQ = !inQ;
      else if ((ch === 10 || ch === 13) && !inQ) {
        if (pos > start) lines.push(text.slice(start, pos));
        start = pos + 1;
      }
    }
    if (pos > start && lines.length < 40) lines.push(text.slice(start, pos));
    if (!lines.length) return ',';
    function score(delim, strictComma) {
      var counts = [], li, k;
      for (li = 0; li < lines.length; li++) {
        var line = lines[li], q = false, cnt = 0;
        for (k = 0; k < line.length; k++) {
          var c = line.charAt(k);
          if (c === '"') q = !q;
          else if (c === delim && !q) {
            if (strictComma && delim === ',' && /\d/.test(line.charAt(k - 1)) && /\d/.test(line.charAt(k + 1))) continue;
            cnt++;
          }
        }
        counts.push(cnt);
      }
      var freq = Object.create(null), best = 0, bestN = 0;
      counts.forEach(function (cnt) { if (cnt > 0) { freq[cnt] = (freq[cnt] || 0) + 1; if (freq[cnt] > bestN || (freq[cnt] === bestN && cnt > best)) { bestN = freq[cnt]; best = cnt; } } });
      return best ? (bestN / counts.length) * (1 + Math.min(best, 20) / 20) : 0;
    }
    var bestD = '', bestS = 0;
    cands.forEach(function (d) { var sc = score(d, true); if (sc > bestS + 1e-9) { bestS = sc; bestD = d; } });
    if (!bestD) cands.forEach(function (d) { var sc = score(d, false); if (sc > bestS + 1e-9) { bestS = sc; bestD = d; } });
    return bestD || ',';
  }
  P.sniffDelimiter = sniffDelimiter;

  /** RFC-4180 style parser. Returns rows of strings (empty cells are null). */
  function parseCSV(text, delim) {
    var rows = [], row = [], n = text.length, i = 0, dc = (delim || ',').charCodeAt(0);
    var start, c, field;
    while (i < n) {
      c = text.charCodeAt(i);
      if (c === 34) {                                   // quoted field
        field = ''; i++; start = i;
        for (;;) {
          var q = text.indexOf('"', i);
          if (q < 0) { field += text.slice(start); i = n; break; }
          if (text.charCodeAt(q + 1) === 34) { field += text.slice(start, q + 1); i = q + 2; start = i; continue; }
          field += text.slice(start, q); i = q + 1; break;
        }
        start = i;
        while (i < n) { c = text.charCodeAt(i); if (c === dc || c === 10 || c === 13) break; i++; }
        if (i > start) field += text.slice(start, i);
        row.push(field);
      } else {
        start = i;
        while (i < n) { c = text.charCodeAt(i); if (c === dc || c === 10 || c === 13) break; i++; }
        row.push(i > start ? text.slice(start, i) : null);
      }
      if (i >= n) break;
      c = text.charCodeAt(i);
      if (c === dc) { i++; if (i >= n) row.push(null); continue; }
      if (c === 13 && text.charCodeAt(i + 1) === 10) i++;
      i++;
      rows.push(row); row = [];
    }
    if (row.length) rows.push(row);
    return rows;
  }
  P.parseCSV = parseCSV;

  /* ------------------------------------------------------------------ */
  /* Workbook reading                                                    */
  /* ------------------------------------------------------------------ */

  function toBytes(data) {
    if (data instanceof Uint8Array) return data;
    if (data && data.buffer instanceof ArrayBuffer && typeof data.byteLength === 'number') return new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength);
    return new Uint8Array(data);
  }

  function sheetBaseName(fileName) {
    var base = String(fileName || '').replace(/^.*[\\\/]/, '').replace(/\.[A-Za-z0-9]{1,5}$/, '');
    return base || 'Sheet1';
  }

  function gridStats(rows) {
    var maxC = 0;
    for (var r = 0; r < rows.length; r++) if (rows[r] && rows[r].length > maxC) maxC = rows[r].length;
    return maxC;
  }

  /**
   * Read a workbook from an ArrayBuffer / Uint8Array.
   * Returns { fileName, sheets: [{ name, rowCount, colCount, hidden, rtl }], _wb, kind, encoding?, delimiter? }.
   */
  P.readWorkbook = function (arrayBuffer, fileName) {
    var bytes = toBytes(arrayBuffer);
    fileName = String(fileName || '');
    var ext = (/\.([A-Za-z0-9]+)$/.exec(fileName) || [, ''])[1].toLowerCase();
    var isZip = bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4B;
    var isCfb = bytes.length > 7 && bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0;
    var isBiff = bytes.length > 3 && bytes[0] === 0x09 && (bytes[1] === 0x08 || bytes[1] === 0x04 || bytes[1] === 0x02 || bytes[1] === 0x00);
    var textLike = !isZip && !isCfb && !isBiff;
    if (textLike) {
      var dec = decodeText(bytes), text = dec.text;
      var head = text.slice(0, 600).replace(/^\s+/, '').toLowerCase();
      var markup = head.charAt(0) === '<' && /^<(\?xml|html|!doctype|table|workbook|meta|head|body|style)/.test(head);
      var sylk = /^ID;P/i.test(text) || /^\{\\rtf/.test(text);
      if (!markup && !sylk) {
        var delim = ext === 'tsv' || ext === 'tab' ? '\t' : null;
        var m = /^sep=(.)\r?\n/i.exec(text);
        if (m) { delim = m[1]; text = text.slice(m[0].length); }
        if (!delim) delim = sniffDelimiter(text);
        var grid = parseCSV(text, delim);
        var name = sheetBaseName(fileName);
        var sheetsObj = {};
        // a semicolon-separated file usually comes from a locale whose decimal mark is the comma
        sheetsObj[name] = { rows: grid, merges: [], colZ: [], decimalComma: delim === ';' };
        return {
          fileName: fileName, kind: 'text', encoding: dec.encoding, delimiter: delim,
          sheets: [{ name: name, rowCount: grid.length, colCount: gridStats(grid), hidden: false, rtl: false }],
          _wb: { grids: sheetsObj }
        };
      }
    }
    if (typeof XLSX === 'undefined' || !XLSX || !XLSX.read) throw new Error('XLSX library is not loaded');
    var wb = XLSX.read(bytes, { type: 'array', dense: true, cellNF: true, cellText: false, cellDates: false, cellFormula: false, cellHTML: false, cellStyles: false });
    var meta = (wb.Workbook && wb.Workbook.Sheets) || [];
    var rtl = !!(wb.Workbook && wb.Workbook.Views && wb.Workbook.Views[0] && wb.Workbook.Views[0].RTL);
    var sheets = wb.SheetNames.map(function (nm, i) {
      var ws = wb.Sheets[nm], rc = 0, cc = 0;
      if (ws && ws['!ref']) {
        try { var rg = XLSX.utils.decode_range(ws['!ref']); rc = rg.e.r + 1; cc = rg.e.c + 1; } catch (e) { /* ignore a broken !ref */ }
      }
      if (ws && ws['!data'] && ws['!data'].length > rc) rc = ws['!data'].length;
      return { name: nm, rowCount: rc, colCount: cc, hidden: !!(meta[i] && meta[i].Hidden), rtl: rtl };
    });
    return { fileName: fileName, kind: 'workbook', sheets: sheets, _wb: wb };
  };

  /** Name of the sheet a user most likely wants: first visible sheet with real content. */
  P.bestSheet = function (workbook) {
    var sheets = (workbook && workbook.sheets) || [];
    var vis = sheets.filter(function (s) { return !s.hidden && s.rowCount > 1 && s.colCount > 0; });
    if (vis.length) return vis[0].name;
    var any = sheets.filter(function (s) { return s.rowCount > 0; });
    return any.length ? any[0].name : (sheets[0] ? sheets[0].name : null);
  };

  /* --- number-format (cell.z) analysis --- */
  var zCache = Object.create(null);
  function analyseZ(z) {
    var info = zCache[z];
    if (info) return info;
    info = { isDate: false, timeOnly: false, elapsed: '', percent: false, symbol: '', decimals: -1, general: false };
    var str = String(z);
    // elapsed-time formats ([h]:mm:ss, [m]:ss) are durations: amounts that can be added up
    var el = /\[(h+|m+|s+)\]/i.exec(str);
    if (el) info.elapsed = el[1].charAt(0).toLowerCase() === 'h' ? 'h' : 'min';
    if (/^general$/i.test(str) || str === '@') { info.general = true; zCache[z] = info; return info; }
    var bare = str.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
    try { info.isDate = !!XLSX.SSF.is_date(str); } catch (e) { info.isDate = /[dmyhs]/i.test(bare) && !/[0#]/.test(bare); }
    if (info.isDate) {
      info.timeOnly = !/[dy]/i.test(bare) && !/m{3,}/i.test(bare) && /[hs]/i.test(bare);
    } else {
      var first = str.split(';')[0];
      var bareFirst = first.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
      info.percent = bareFirst.indexOf('%') >= 0;
      var dm = /\.([0#?]+)/.exec(bareFirst);
      info.decimals = /[0#?]/.test(bareFirst) ? (dm ? dm[1].length : 0) : -1;
      var cm = /\[\$([^\-\]]+)(?:-[0-9A-Fa-f]+)?\]/.exec(first), sym = '';
      if (cm) sym = cm[1];
      else {
        var qm = /"([^"]+)"/.exec(first);
        if (qm && CUR_MAP[normalizeDigits(qm[1]).trim().replace(/\.$/, '').toLowerCase()] !== undefined) sym = qm[1];
        else if (qm && CUR_MAP[normalizeDigits(qm[1]).trim().toLowerCase()] !== undefined) sym = qm[1];
        else { var sm = /[$€£¥₹]/.exec(bareFirst); if (sm) sym = sm[0]; }
      }
      info.symbol = canonSymbol(sym);
    }
    zCache[z] = info;
    return info;
  }

  function gridFromSheet(wb, ws) {
    var date1904 = !!(wb.Workbook && wb.Workbook.WBProps && wb.Workbook.WBProps.date1904);
    var rows = [], colZ = [], r, c, cell;
    function conv(cell, c) {
      if (!cell) return null;
      var t = cell.t, v = cell.v;
      if (t === 'n') {
        if (typeof v !== 'number') return null;
        var z = cell.z;
        if (z != null && z !== 'General') {
          var info = analyseZ(z);
          if (info.elapsed) {
            var dz = colZ[c] || (colZ[c] = { n: 0, map: Object.create(null) });
            dz.dur = (dz.dur || 0) + 1;
            if (info.elapsed === 'h') dz.durH = (dz.durH || 0) + 1;
            return v;                                  // days; scaled to hours / minutes once the column is known
          }
          if (info.isDate) {
            if (info.timeOnly || v < 0) { try { return XLSX.SSF.format(String(z), v); } catch (e) { return v; } }
            return new Date(serialToMs(v, date1904));
          }
          var zc = colZ[c] || (colZ[c] = { n: 0, map: Object.create(null) });
          if (zc.n < 400) { zc.n++; zc.map[z] = (zc.map[z] || 0) + 1; }
        }
        return v;
      }
      if (t === 's' || t === 'str') return v == null || v === '' ? null : (typeof v === 'string' ? v : String(v));
      if (t === 'b') return v ? 'TRUE' : 'FALSE';
      if (t === 'd') {
        if (v instanceof Date && !isNaN(v.getTime())) return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes(), v.getSeconds()));
        return null;
      }
      return null;
    }
    var data = ws['!data'];
    if (data) {
      for (r = 0; r < data.length; r++) {
        var src = data[r];
        if (!src) { rows.push(null); continue; }
        var out = new Array(src.length);
        for (c = 0; c < src.length; c++) { cell = src[c]; out[c] = cell ? conv(cell, c) : null; }
        rows.push(out);
      }
    } else if (ws['!ref']) {
      var rg = XLSX.utils.decode_range(ws['!ref']);
      for (r = 0; r <= rg.e.r; r++) {
        var line = new Array(rg.e.c + 1);
        for (c = 0; c <= rg.e.c; c++) line[c] = conv(ws[XLSX.utils.encode_cell({ r: r, c: c })], c);
        rows.push(line);
      }
    }
    return { rows: rows, merges: ws['!merges'] || [], colZ: colZ, date1904: date1904 };
  }

  /* ------------------------------------------------------------------ */
  /* Grid -> Table                                                       */
  /* ------------------------------------------------------------------ */

  var NULL_TOKENS = { '-': 1, '--': 1, '—': 1, '–': 1, 'n/a': 1, '#n/a': 1, 'null': 1, 'nan': 1, 'nil': 1, '#value!': 1, '#div/0!': 1, '#ref!': 1, '#name?': 1, '#num!': 1, '#null!': 1, 'غير متوفر': 1, 'لا يوجد': 1, 'غير متاح': 1 };

  var TOTAL_EXACT = /^(grand |sub ?|sub-|net |overall )?totals?( general| amount| sum| value)?$|^sum$|^(ال)?(مجموع|اجمالي)( (ال)?(كلي|عام|فرعي|نهائي))?$|^المجموع الاجمالي$|^الاجمالي الكلي$/;
  // a label that starts or ends with a totals word: "Total Sales", "Muscat Total", "Page Total", "إجمالي مسقط"
  var TOTAL_HEAD = /^((grand |sub ?|sub-|page |net |overall |running )?totals?\b|(ال)?(مجموع|اجمالي)(\s|$))/;
  var TOTAL_TAIL = /(^|\s)((sub ?|sub-)?totals?|(ال)?(مجموع|اجمالي))$/;

  function labelKey(v) {
    return normAr(String(v)).replace(/[:：\s]+$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isBlankCell(v) { return v == null || (typeof v === 'string' && (v === '' || !/\S/.test(v))); }

  function isTextCell(v) {
    if (typeof v !== 'string') return false;
    if (isBlankCell(v)) return false;
    if (parseNumber(v) === parseNumber(v)) return false;
    return !parseDateText(v);
  }

  function headerText(v) {
    if (v == null) return '';
    if (v instanceof Date) {
      var iso = v.toISOString();
      return iso.slice(11, 19) === '00:00:00' ? iso.slice(0, 10) : iso.slice(0, 16).replace('T', ' ');
    }
    return String(v).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  var W = {
    en: {
      'warn.empty': 'The sheet is empty.',
      'warn.noHeader': 'No header row was found, so columns were named automatically.',
      'warn.titleRows': '{n} title row(s) above the header were skipped.',
      'warn.multiHeader': 'The header spans {n} rows; they were joined into single column names.',
      'warn.totalsExcluded': '{n} totals row(s) were excluded so numbers are not double counted.',
      'warn.blankRows': '{n} blank row(s) were skipped.',
      'warn.repeatedHeader': '{n} repeated header row(s) were skipped.',
      'warn.footerRows': '{n} note row(s) below the data were skipped.',
      'warn.duplicateColumns': 'Duplicate column names were renamed: {cols}.',
      'warn.unnamedColumns': '{n} column(s) without a header were named automatically.',
      'warn.invalidValues': '{n} value(s) in "{col}" could not be read as {type} and were left empty.',
      'warn.ambiguousDates': 'Dates in "{col}" could be day/month or month/day; day/month was assumed.',
      'warn.derivedPeriod': 'A "{col}" column was built from the year and month columns.',
      'warn.headerOverride': 'Row {n} is used as the header row.',
      'warn.filledDown': '{n} blank cell(s) in "{col}" were filled with the label above them.',
      'warn.otherTable': 'Another table starts at row {row} and was left out ({n} row(s)). To use it instead, set the header row to {row}.',
      'warn.groupRows': '{n} group title row(s) were moved into a new "{col}" column.',
      'warn.mixedDateOrder': 'Dates in "{col}" mix day/month and month/day; {n} were read in the less common order. Please check them.',
      'warn.mixedCurrency': '"{col}" mixes several currencies ({symbols}), so its values are added as plain numbers.',
      'warn.keptAsText': 'Most values in "{col}" are {type}, but {n} are not, so the column was kept as text. You can change its type in the Data panel.',
      'warn.numericDate': 'The numbers in "{col}" were read as dates.',
      'warn.ambiguousNumbers': 'Numbers in "{col}" use the comma and the dot inconsistently, so some values may have the wrong size. Please check them.',
      'warn.decimalComma': 'Numbers in "{col}" were read with the comma as the decimal mark.',
      'warn.mergedSpellings': '{n} spelling variant(s) in "{col}" (letter case, spacing or letter forms) were merged with their matching value.',
      'warn.unitStripped': 'The unit "{unit}" was taken out of "{col}" so that its values can be added up.'
    },
    ar: {
      'warn.empty': 'الورقة فارغة.',
      'warn.noHeader': 'لم يتم العثور على صف عناوين، لذلك تمت تسمية الأعمدة تلقائياً.',
      'warn.titleRows': 'تم تجاوز {n} من صفوف العنوان أعلى صف العناوين.',
      'warn.multiHeader': 'صف العناوين يمتد على {n} صفوف وتم دمجها في أسماء أعمدة موحدة.',
      'warn.totalsExcluded': 'تم استبعاد {n} من صفوف الإجمالي حتى لا تُحسب الأرقام مرتين.',
      'warn.blankRows': 'تم تجاوز {n} من الصفوف الفارغة.',
      'warn.repeatedHeader': 'تم تجاوز {n} من صفوف العناوين المكررة.',
      'warn.footerRows': 'تم تجاوز {n} من صفوف الملاحظات أسفل البيانات.',
      'warn.duplicateColumns': 'تمت إعادة تسمية الأعمدة المكررة: {cols}.',
      'warn.unnamedColumns': 'تمت تسمية {n} من الأعمدة التي ليس لها عنوان تلقائياً.',
      'warn.invalidValues': 'تعذرت قراءة {n} من القيم في "{col}" كـ{type} وتُركت فارغة.',
      'warn.ambiguousDates': 'التواريخ في "{col}" قد تكون يوم/شهر أو شهر/يوم؛ تم اعتماد يوم/شهر.',
      'warn.derivedPeriod': 'تم إنشاء عمود "{col}" من عمودي السنة والشهر.',
      'warn.headerOverride': 'تم استخدام الصف {n} كصف للعناوين.',
      'warn.filledDown': 'تمت تعبئة {n} من الخلايا الفارغة في "{col}" بالتسمية التي تعلوها.',
      'warn.otherTable': 'يوجد جدول آخر يبدأ من الصف {row} ولم يُدرج (عدد صفوفه {n}). لاستخدامه بدلاً من هذا الجدول اجعل صف العناوين {row}.',
      'warn.groupRows': 'تم نقل {n} من صفوف عناوين المجموعات إلى عمود جديد باسم "{col}".',
      'warn.mixedDateOrder': 'التواريخ في "{col}" تخلط بين يوم/شهر وشهر/يوم؛ قُرئت {n} منها بالترتيب الأقل شيوعاً، يُرجى مراجعتها.',
      'warn.mixedCurrency': 'العمود "{col}" يحتوي على أكثر من عملة ({symbols})، لذلك تُجمع قيمه كأرقام مجردة.',
      'warn.keptAsText': 'معظم قيم "{col}" {type}، لكن {n} منها ليست كذلك، فبقي العمود نصاً. يمكنك تغيير نوعه من لوحة البيانات.',
      'warn.numericDate': 'قُرئت الأرقام في "{col}" كتواريخ.',
      'warn.ambiguousNumbers': 'الأرقام في "{col}" تستخدم الفاصلة والنقطة بشكل غير متسق، وقد تُقرأ بعض القيم بحجم خاطئ؛ يُرجى مراجعتها.',
      'warn.decimalComma': 'قُرئت الأرقام في "{col}" باعتبار الفاصلة علامة عشرية.',
      'warn.mergedSpellings': 'تم دمج {n} من صور الكتابة المختلفة في "{col}" (حالة الأحرف أو المسافات أو أشكال الحروف) مع القيمة المطابقة لها.',
      'warn.unitStripped': 'أُزيلت الوحدة "{unit}" من "{col}" حتى يمكن جمع قيمه.'
    }
  };
  var TYPE_WORDS = { en: { number: 'numbers', date: 'dates' }, ar: { number: 'أرقام', date: 'تواريخ' } };

  /**
   * Human text for a warning. Accepts a key from table.warnings or an entry of
   * table.warningDetails ({ key, params }).
   */
  P.warningText = function (w, lang) {
    lang = lang === 'ar' ? 'ar' : 'en';
    var key = typeof w === 'string' ? w : (w && w.key), params = (w && w.params) || {};
    var tpl = W[lang][key];
    if (!tpl) return String(key == null ? '' : key);
    return tpl.replace(/\{(\w+)\}/g, function (_, k) {
      var v = params[k];
      if (k === 'type') return (TYPE_WORDS[lang][v] || v || '');
      return v == null ? '' : String(v);
    });
  };

  /* --- column name knowledge --- */
  function tokenised(name) {
    return ' ' + normAr(normalizeDigits(String(name))).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-.\/\\()\[\]:#]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase() + ' ';
  }
  var ID_EN = / (id|ids|code|no|num|number|nr|serial|sku|zip|postal|postcode|phone|mobile|tel|barcode|ref|reference|key|index|sn|uuid|guid|iban) /;
  var NOT_ID_EN = / (number|no|num|count|qty|quantity) of /;
  var ID_AR = / (ال)?(رقم|كود|رمز|معرف|مسلسل|تسلسل|هاتف|جوال|موبايل|باركود|هويه|هوية|مرجع) /;
  // names that mean "identifier" only when the values are (nearly) unique whole numbers
  var ID_WEAK = / (po|invoice|inv|order|account|acct|civil|national|passport|emp|employee|staff|customer|client|member|student|patient|ticket|voucher|receipt|policy|badge|payroll|crn|trn) | (ال)?(فاتوره|فاتورة|طلب|حساب|موظف|عميل|مدني|وطني|جواز|تذكره|تذكرة|سند|ايصال|قيد|ملف) /;
  var YEAR_NAME = / (year|yr|fy|fiscal|years) | (ال)?(سنه|سنة|عام) /;
  var YEARISH_NAME = / (founded|established|est|built|born|birth|vintage|model|season|cohort|graduation|graduated|joined|hired|opened|launched|released|intake|batch) | (ال)?(تاسيس|انشاء|ميلاد|تخرج|موديل|دفعه|دفعة|موسم) /;
  var HIJRI_NAME = /هجري|هـ| hijri | ah /;
  var MONTH_NAME = / (month|mon|mth|months) | (ال)?(شهر|اشهر) /;
  var DATE_NAME = / (date|dated|dt|day|dob) | (ال)?(تاريخ|يوم) /;
  var PERIOD_NAME = / (period|yyyymm|yearmonth|ym) | (ال)?(فتره|فترة) /;
  var PCT_NAME = / (percent|percentage|pct|perc) | (مئويه|مئوية|بالمئه|بالمئة|بالمائه|بالمائة) /;
  var AMPM_RE = /(?:[ap]\.?m\.?|[صم])\s*$/i;
  var DUR_NAME = / (hours|hrs|hr|duration|elapsed|overtime|ot|worked|spent|talk|handle|aht|downtime|uptime|delay|wait) | (ال)?(ساعات|مده|مدة|المده|المدة|اضافي|تاخير|انتظار) /;
  var NOTE_NAME = / (note|notes|remark|remarks|comment|comments|description|desc|flag) | (ال)?(ملاحظه|ملاحظة|ملاحظات|بيان|وصف|تعليق) /;
  var MEASURE_NAME = new RegExp(' (amount|amt|sales|price|total|salary|qty|quantity|units|cost|revenue|profit|value|count|balance|budget|score|turnover|income|net|gross|gmv|' +
    'expense|expenses|wage|wages|paid|payment|payments|spend|target|bonus|allowance|allowances|basic|pay|fee|fees|rent|tax|discount|commission|deduction|deductions|' +
    'debit|credit|charge|charges|rate|weight|volume|hours|days|points|marks|stock|loan|deposit|premium|overtime) ' +
    '| (ال)?(مبلغ|سعر|راتب|رواتب|كميه|كمية|قيمه|قيمة|اجمالي|مبيعات|عدد|تكلفه|تكلفة|ربح|ارباح|ايرادات|ايراد|رصيد|صافي|دخل|مصروف|مصروفات|ميزانيه|ميزانية|مدفوع|هدف|' +
    'بدل|بدلات|علاوه|علاوة|رسوم|ايجار|ضريبه|ضريبة|خصم|عموله|عمولة|مكافاه|مكافاة|اساسي|مستحق|قسط|وزن|ساعات|درجه|درجة|نقاط) ');

  function isIdName(name) {
    var raw = String(name).trim();
    if (raw === '#' || raw === 'م' || raw === 'ت' || raw === 'ر.م' || /^(no|sr|s\.?n)\.?$/i.test(raw)) return true;
    var t = tokenised(name);
    if (NOT_ID_EN.test(t)) return false;
    return ID_EN.test(t) || ID_AR.test(t) || /#\s*$/.test(raw);
  }

  /** A header that names a period ("2024", "Q1", "Jan", "يناير"): the column of a crosstab, not an identifier. */
  function isPeriodName(name) {
    var raw = String(name).trim();
    return /[0-9٠-٩۰-۹]/.test(raw) || !!monthOf(raw) || !!weekdayOf(raw);
  }

  function zSummary(zc) {
    var out = { percent: false, symbol: '', decimals: -1, mixed: null };
    if (!zc || !zc.n) return out;
    var best = null, bestN = 0, k, syms = Object.create(null), symN = 0;
    for (k in zc.map) {
      if (zc.map[k] > bestN) { bestN = zc.map[k]; best = k; }
      var sy = analyseZ(k).symbol;
      if (sy) { syms[sy] = (syms[sy] || 0) + zc.map[k]; symN += zc.map[k]; }
    }
    if (best == null) return out;
    var info = analyseZ(best);
    out.percent = info.percent; out.symbol = info.symbol; out.decimals = info.decimals;
    out.mixed = mixedSymbols(syms, symN);
    return out;
  }

  // two or more currencies that each cover a real share of the cells -> their symbols, else null
  function mixedSymbols(counts, total) {
    var list = [], k;
    for (k in counts) list.push([k, counts[k]]);
    if (list.length < 2 || !total) return null;
    list.sort(function (a, b) { return b[1] - a[1]; });
    if (list[1][1] / total < 0.1) return null;
    return list.filter(function (p) { return p[1] / total >= 0.05; }).map(function (p) { return p[0]; });
  }

  /* --- text clean-up used to group spellings of the same category --- */
  var INVIS_RE = /[​‎‏‪-‮⁠-⁩﻿؜­]/g;
  var JOINER_RE = /[‌‍]/g;
  /** Display form: no bidi / zero-width marks, any run of white space (tab, NBSP, line break) is one space. */
  function cleanText(s) { return s.replace(INVIS_RE, '').replace(/\s+/g, ' ').trim(); }
  /** Grouping key: display form without diacritics / tatweel, Persian kaf and yeh as Arabic, case-folded. */
  function foldKey(s) {
    return cleanText(s).replace(JOINER_RE, '').replace(TASHKEEL_RE, '').replace(/ک/g, 'ك').replace(/[یے]/g, 'ي')
      .replace(/[ہھ]/g, 'ه').toLowerCase();
  }
  /** Looser key (alef forms, alef maqsura, ta marbuta): only used to join members that would otherwise split. */
  function foldKey2(k) { return k.replace(/[آأإٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه'); }

  var CLOCK_RE = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?(?:\s*(am|pm|a\.m\.|p\.m\.|ص|م))?$/i;
  function clockSeconds(s) {
    var m = CLOCK_RE.exec(normalizeDigits(s).trim());
    if (!m) return -1;
    var h = +m[1], ap = (m[4] || '').toLowerCase();
    if (ap) { var pm = ap.charAt(0) === 'p' || ap === 'م'; if (h > 12) return -1; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    return h * 3600 + (+m[2]) * 60 + (m[3] ? +m[3] : 0);
  }

  // "<number><short unit>": 12 kg, 3 days, 5K
  var UNIT_RE = /^([(+\-]?\s*\d[\d.,' ]*\)?)\s*([^\d\s.,()%+\-'][^\d()]{0,11})$/;
  var SCALE = { k: 1e3, K: 1e3, M: 1e6, MN: 1e6, Mn: 1e6, B: 1e9, BN: 1e9, Bn: 1e9 };
  function splitUnit(v) {
    var s = normalizeDigits(v).trim(), m = UNIT_RE.exec(s);
    if (!m) return null;
    var unit = m[2].trim(), x = parseNumber(m[1].trim());
    if (!unit || x !== x) return null;
    return { value: x, unit: unit, glued: !/\s$/.test(m[1]) };
  }

  /**
   * Infer one column. raw is mutated/consumed. Returns { values, col }.
   * hints: { decimalComma } (the file is semicolon-separated).
   */
  function inferColumn(raw, name, zc, forceType, warn, hints) {
    var n = raw.length, i, v, t, x;
    var nNum = 0, nDate = 0, nStr = 0;
    for (i = 0; i < n; i++) {
      v = raw[i];
      if (v == null) { raw[i] = null; continue; }
      if (typeof v === 'number') { if (v !== v || v === Infinity || v === -Infinity) raw[i] = null; else nNum++; continue; }
      if (typeof v === 'string') {
        t = v.trim();
        if (!t || (t.length < 12 && NULL_TOKENS[t.toLowerCase()] === 1)) { raw[i] = null; continue; }
        if (t !== v) raw[i] = t;
        nStr++; continue;
      }
      if (v instanceof Date) { if (isNaN(v.getTime())) raw[i] = null; else nDate++; continue; }
      if (typeof v === 'boolean') { raw[i] = v ? 'TRUE' : 'FALSE'; nStr++; continue; }
      raw[i] = String(v); nStr++;
    }
    var total = nNum + nDate + nStr;
    var col = { name: name, type: 'text', role: 'text', distinct: 0, nulls: n - total, format: { kind: 'text', decimals: 0, symbol: '' }, lang: 'en' };

    // language: header first, then a sample of text values
    var sc = { ar: 0, en: 0 }, vs = { ar: 0, en: 0 }, seen = 0;
    countScripts(name, sc);
    for (i = 0; i < n && seen < 200; i++) if (typeof raw[i] === 'string') { countScripts(raw[i], vs); seen++; }
    var hAr = sc.ar * 3 + vs.ar, hEn = sc.en * 3 + vs.en;
    if (sc.ar + sc.en === 0) { hAr = vs.ar; hEn = vs.en; }
    col.lang = hAr > 0 && hAr >= hEn ? 'ar' : 'en';
    col._hdrLang = sc.ar > sc.en ? 'ar' : (sc.en > 0 ? 'en' : '');
    col._valLang = vs.ar > vs.en ? 'ar' : (vs.en > 0 ? 'en' : '');

    if (total === 0) { return { values: raw, col: col }; }

    // elapsed time typed as text ("7:30", "36:15:00") under an hours / duration header: hours, so it can be totalled
    var textDur = false;
    if (nStr && (forceType == null || forceType === 'number') && DUR_NAME.test(tokenised(name))) {
      var durOk = 0, durBad = 0, secs2;
      for (i = 0; i < n && durBad <= nStr * 0.1; i++) {
        if (typeof raw[i] !== 'string') continue;
        if (AMPM_RE.test(raw[i])) { durBad++; continue; }
        if (clockSeconds(raw[i]) >= 0) durOk++; else durBad++;
      }
      if (durOk >= 2 && durOk >= nStr * 0.9) {
        textDur = true;
        for (i = 0; i < n; i++) {
          if (typeof raw[i] !== 'string') continue;
          secs2 = clockSeconds(raw[i]);
          if (secs2 >= 0 && !AMPM_RE.test(raw[i])) { raw[i] = Math.round(secs2 / 3600 * 1e6) / 1e6; nStr--; nNum++; }
        }
      }
    }

    // Sample the strings to decide which expensive parsers are worth a full pass. The sample is spread
    // over the whole column: sorted or grouped exports often start with a block of placeholders.
    var sampleN = 0, sNum = 0, sDate = 0, sUnit = 0;
    function sample() {
      sampleN = sNum = sDate = sUnit = 0;
      if (!nStr) return;
      var stride = nStr > 450 ? Math.floor(nStr / 300) : 1, ord = 0;
      for (i = 0; i < n; i++) {
        v = raw[i];
        if (typeof v !== 'string') continue;
        if (ord++ % stride) continue;
        sampleN++;
        x = parseNumber(v);
        if (x === x) sNum++;
        else if (parseDateText(v)) sDate++;
        else if (splitUnit(v)) sUnit++;
      }
    }
    sample();

    // numbers written with a unit ("12 kg", "3 days") or a scale letter ("5K", "2M")
    var unitSym = '';
    if (sUnit && sUnit / sampleN >= 0.5 && (forceType == null || forceType === 'number') && !isIdName(name)) {
      var units = Object.create(null), spell = Object.create(null), uN = 0, scaleN = 0, plainN = 0, parts = new Array(n), u;
      for (i = 0; i < n; i++) {
        v = raw[i];
        if (typeof v !== 'string') continue;
        x = parseNumber(v);
        if (x === x) { plainN++; continue; }
        u = splitUnit(v);
        if (!u) continue;
        parts[i] = u; uN++;
        var uk = u.unit.toLowerCase();
        units[uk] = (units[uk] || 0) + 1;
        spell[u.unit] = (spell[u.unit] || 0) + 1;
        if (u.glued && SCALE[u.unit] !== undefined) scaleN++;
      }
      var domU = '', domN = 0, k0;
      for (k0 in units) if (units[k0] > domN) { domN = units[k0]; domU = k0; }
      if (uN && scaleN === uN && (uN + plainN) / nStr >= 0.9) {
        for (i = 0; i < n; i++) if (parts[i]) { raw[i] = parts[i].value * SCALE[parts[i].unit]; nNum++; nStr--; }
        sample();
      } else if (domN / nStr >= 0.5 && (domN + plainN) / nStr >= 0.9) {
        var bestSp = '', bestSpN = 0;
        for (k0 in spell) if (k0.toLowerCase() === domU && spell[k0] > bestSpN) { bestSpN = spell[k0]; bestSp = k0; }
        for (i = 0; i < n; i++) if (parts[i] && parts[i].unit.toLowerCase() === domU) { raw[i] = parts[i].value; nNum++; nStr--; }
        unitSym = bestSp;
        warn('warn.unitStripped', { col: name, unit: bestSp });
        sample();
      }
    }

    var tryNum = nStr > 0 && (forceType === 'number' || (forceType == null && sNum / sampleN >= 0.5));
    var tryDate = nStr > 0 && (forceType === 'date' || (forceType == null && (sDate / sampleN >= 0.5 || (nDate > 0 && sDate > 0))));
    var pNum = null, pDate = null, strNum = 0, strDate = 0;
    var pctN = 0, symCount = Object.create(null), symN = 0, maxDec = 0, oddSep = false;
    if (tryNum) {
      pNum = new Float64Array(n);
      var ev1 = 0, ev2 = 0, amb3 = 0, amb4 = 0, conv = null;
      for (i = 0; i < n; i++) {
        v = raw[i];
        if (typeof v !== 'string') { pNum[i] = NaN; continue; }
        x = parseNumber(v);
        pNum[i] = x;
        if (x === x) {
          strNum++;
          if (NI.percent) pctN++;
          if (NI.symbol) { var cs = canonSymbol(NI.symbol); symCount[cs] = (symCount[cs] || 0) + 1; symN++; }
          if (NI.decimals > maxDec) maxDec = NI.decimals;
          if (NI.sep === 1) ev1++; else if (NI.sep === 2) ev2++; else if (NI.sep === 3) amb3++; else if (NI.sep === 4) amb4++;
        }
      }
      // one decimal mark per column: "1.250" next to "12,5" is one thousand two hundred and fifty
      if (amb3 || amb4) {
        if (ev1 && !ev2) conv = 'comma';
        else if (ev1 && ev2) oddSep = true;
        else if (!ev1 && !ev2 && amb3 && !amb4 && hints && hints.decimalComma) { conv = 'comma'; oddSep = 'comma'; }
      }
      if (conv) {
        maxDec = 0;
        for (i = 0; i < n; i++) {
          if (pNum[i] !== pNum[i]) continue;
          x = parseNumber(raw[i], conv);
          if (x === x) { pNum[i] = x; if (NI.decimals > maxDec) maxDec = NI.decimals; }
        }
      }
    }
    if (tryDate) {
      pDate = new Array(n);
      for (i = 0; i < n; i++) {
        v = raw[i];
        if (typeof v !== 'string') continue;
        var dp = parseDateText(v);
        if (dp) { pDate[i] = dp; strDate++; }
      }
    }
    // plain numbers inside a date column are treated as Excel serials
    var serialish = 0;
    if (nNum && (nDate + strDate) > 0) for (i = 0; i < n; i++) { v = raw[i]; if (typeof v === 'number' && v >= 1 && v < 2958466) serialish++; }

    // The rest of a mostly numeric / date column is a handful of repeated notes ("pending", "TBC")?
    function fewNotes(isDate) {
      var notes = Object.create(null), nn = 0, noteN = 0, vals = new Set(), j, w;
      for (j = 0; j < n; j++) {
        w = raw[j];
        if (w == null) continue;
        if (typeof w === 'string' && !(isDate ? (pDate && pDate[j]) : (pNum && pNum[j] === pNum[j]))) {
          if (w.length > 24 || /[0-9٠-٩۰-۹]/.test(w)) return false;      // "12 pcs", "30/02/46": values, not placeholders
          var key = w.toLowerCase();
          noteN++;
          if (!notes[key]) { notes[key] = 1; if (++nn > 5) return false; }
        } else if (vals.size < 16) vals.add(typeof w === 'string' ? (isDate ? w : pNum[j]) : +w);
      }
      // a placeholder repeats; five different texts in a column are five real values
      return nn > 0 && (nn === 1 || noteN >= 2 * nn) && vals.size >= Math.max(5, 3 * nn);
    }

    var dateN = nDate + strDate, numShare = (nNum + strNum) / total, dateShare = dateN > 0 && dateN >= serialish ? (dateN + serialish) / total : 0;
    var type;
    if (forceType === 'number' || forceType === 'date' || forceType === 'category' || forceType === 'text') type = forceType;
    else if (dateShare >= TOLERANCE) type = 'date';
    else if (numShare >= TOLERANCE) type = 'number';
    else if (dateShare >= 0.6 && dateShare >= numShare && fewNotes(true)) type = 'date';
    else if (numShare >= 0.6 && fewNotes(false)) type = 'number';
    else type = 'string';

    var out = new Array(n), invalid = 0, min = Infinity, max = -Infinity, sum = 0, cnt = 0;
    var set, capped = false, x2;

    if (type === 'date') {
      var order = 'dmy', provesD = 0, provesM = 0, anyAmb = false, allNoDay = strDate > 0 && nDate === 0, allQ = allNoDay;
      if (pDate) for (i = 0; i < n; i++) {
        var p = pDate[i];
        if (!p) continue;
        if (p.amb) { anyAmb = true; if (p.p1 > 12) provesD++; if (p.p2 > 12) provesM++; }
        if (!p.noDay) allNoDay = false;
        if (!p.q) allQ = false;
      }
      if (provesM > provesD) order = 'mdy';
      if (anyAmb && !provesD && !provesM) warn('warn.ambiguousDates', { col: name });
      else if (provesD && provesM) warn('warn.mixedDateOrder', { col: name, n: Math.min(provesD, provesM) });
      set = new Set();
      for (i = 0; i < n; i++) {
        v = raw[i];
        if (v == null) { out[i] = null; continue; }
        if (v instanceof Date) x2 = v.getTime();
        else if (typeof v === 'number') x2 = (v >= 1 && v < 2958466) ? serialToMs(v, false) : NaN;
        else x2 = pDate && pDate[i] ? partsToMs(pDate[i], order) : NaN;
        if (x2 !== x2) { out[i] = null; invalid++; continue; }
        out[i] = x2; cnt++;
        if (x2 < min) min = x2;
        if (x2 > max) max = x2;
        if (set.size < DISTINCT_CAP) set.add(x2); else capped = true;
      }
      col.type = 'date'; col.role = 'time';
      col.format = { kind: 'date', decimals: 0, symbol: '' };
      if (allNoDay && cnt) col.grain = allQ ? 'quarter' : 'month';
      col.distinct = set.size;
      if (cnt) { col.min = min; col.max = max; }
      col.nulls = n - cnt;
      if (invalid) warn('warn.invalidValues', { col: name, n: invalid, type: 'date' });
      return { values: out, col: col };
    }

    if (type === 'number') {
      var allInt = true, textDec = 0;
      // elapsed-time cells hold days: show them as hours (or minutes) so they can be totalled
      var durScale = 1, durSym = '';
      if (zc && zc.dur && zc.dur >= nNum / 2) {
        if (zc.durH) { durScale = 24; durSym = col.lang === 'ar' ? 'س' : 'h'; }
        else { durScale = 1440; durSym = col.lang === 'ar' ? 'د' : 'min'; }
      }
      if (textDur) durSym = col.lang === 'ar' ? 'س' : 'h';
      set = new Set();
      for (i = 0; i < n; i++) {
        v = raw[i];
        if (v == null) { out[i] = null; continue; }
        if (typeof v === 'number') x2 = durScale === 1 ? v : Math.round(v * durScale * 1e6) / 1e6;
        else if (typeof v === 'string') x2 = pNum ? pNum[i] : parseNumber(v);
        else x2 = NaN;
        if (x2 !== x2) { out[i] = null; invalid++; continue; }
        out[i] = x2; cnt++; sum += x2;
        if (x2 < min) min = x2;
        if (x2 > max) max = x2;
        if (allInt && x2 % 1 !== 0) allInt = false;
        if (set.size < DISTINCT_CAP) set.add(x2); else capped = true;
      }
      col.type = 'number'; col.role = 'measure';
      col.distinct = set.size; col.nulls = n - cnt;
      if (cnt) { col.min = min; col.max = max; col.sum = sum; }
      if (invalid) warn('warn.invalidValues', { col: name, n: invalid, type: 'number' });
      if (oddSep === 'comma') warn('warn.decimalComma', { col: name });
      else if (oddSep) warn('warn.ambiguousNumbers', { col: name });
      // format: cell number formats first, then the shapes of text values
      var zs = zSummary(zc), fmt = { kind: 'number', decimals: 2, symbol: '' };
      var bestSym = '', bestSymN = 0, sk;
      for (sk in symCount) if (symCount[sk] > bestSymN) { bestSymN = symCount[sk]; bestSym = sk; }
      textDec = Math.min(maxDec, 4);
      var isPct = zs.percent || (strNum > 0 && pctN / strNum >= 0.5);
      var symbol = zs.symbol || (bestSymN && bestSymN / Math.max(1, strNum) >= 0.3 ? bestSym : '');
      // several currencies in one column cannot share a symbol (or a meaningful total)
      var mixed = zs.mixed || mixedSymbols(symCount, symN);
      if (mixed && !isPct) { symbol = ''; warn('warn.mixedCurrency', { col: name, symbols: mixed.join(', ') }); }
      var decimals = zs.decimals >= 0 ? Math.min(zs.decimals, 6) : (strNum > nNum ? textDec : (allInt ? 0 : 2));
      if (durSym) fmt = { kind: 'currency', decimals: 2, symbol: durSym };
      else if (isPct) fmt = { kind: 'percent', decimals: zs.percent && zs.decimals >= 0 ? Math.min(zs.decimals, 4) : textDec, symbol: '' };
      else if (symbol) fmt = { kind: 'currency', decimals: decimals, symbol: symbol };
      else if (unitSym) fmt = { kind: 'currency', decimals: allInt ? 0 : 2, symbol: canonSymbol(unitSym) };
      else if (decimals === 0) fmt = { kind: 'integer', decimals: 0, symbol: '' };
      else fmt = { kind: 'number', decimals: decimals, symbol: '' };
      col.format = fmt;
      col._allInt = allInt && cnt > 0;
      col._capped = capped;
      col._unit = !!(durSym || unitSym);
      return { values: out, col: col };
    }

    // text / category
    var cmap = new Map(), lenSum = 0, s;
    for (i = 0; i < n; i++) {
      v = raw[i];
      if (v == null) { out[i] = null; continue; }
      if (typeof v === 'string') s = v;
      else if (v instanceof Date) s = headerText(v);
      else s = String(v);
      out[i] = s; cnt++; lenSum += s.length;
      cmap.set(s, (cmap.get(s) || 0) + 1);
    }
    var ratio = cnt ? cmap.size / cnt : 0, avgLen = cnt ? lenSum / cnt : 0;
    var asCategory = forceType === 'category' || (forceType !== 'text' && avgLen <= 80 && (cmap.size <= 50 || (ratio <= 0.5 && cmap.size <= 5000)));
    var idText = forceType == null && isIdName(name) && ratio > 0.9 && cnt > 10;

    // One member per category: the same label typed in another case, with extra or odd spaces, hidden
    // direction marks, tatweel, diacritics or Persian letter forms is still the same label.
    var vals = null;
    if (asCategory && !idText && cmap.size > 1) {
      var groups = new Map(), merged = 0, g;
      cmap.forEach(function (count, orig) {
        var key = foldKey(orig);
        g = groups.get(key);
        if (!g) groups.set(key, { key: key, best: orig, bestN: count, members: [orig] });
        else { g.members.push(orig); if (count > g.bestN) { g.best = orig; g.bestN = count; } }
      });
      // alef / yeh / ta-marbuta spellings are joined only when that is what keeps two members apart
      var loose = new Map();
      groups.forEach(function (grp) {
        var k2 = foldKey2(grp.key), first = loose.get(k2);
        if (!first) { loose.set(k2, grp); return; }
        first.members = first.members.concat(grp.members);
        if (grp.bestN > first.bestN) { first.best = grp.best; first.bestN = grp.bestN; }
        groups.delete(grp.key);
      });
      var remap = new Map(), changed = false;
      groups.forEach(function (grp) {
        var disp = cleanText(grp.best);
        grp.members.forEach(function (orig) {
          remap.set(orig, disp);
          if (orig === disp) return;
          changed = true;
          // a variant spelling (not just stray outer spaces) joined another member
          if (grp.members.length > 1 && orig.trim() !== disp) merged++;
        });
      });
      if (changed) {
        cnt = 0; lenSum = 0;
        vals = new Set();
        for (i = 0; i < n; i++) {
          s = out[i];
          if (s == null) continue;
          s = remap.get(s);
          if (!s) { out[i] = null; continue; }
          out[i] = s; cnt++; lenSum += s.length; vals.add(s);
        }
        ratio = cnt ? vals.size / cnt : 0;
      }
      if (merged) warn('warn.mergedSpellings', { col: name, n: merged });
    }
    if (!vals) { vals = new Set(); cmap.forEach(function (_, key) { vals.add(key); }); }

    col.distinct = vals.size; col.nulls = n - cnt;
    if (asCategory) { col.type = 'category'; col.role = 'dimension'; }
    else { col.type = 'text'; col.role = 'text'; }
    if (idText) { col.type = 'text'; col.role = 'id'; }
    // a column that is mostly numbers / dates but stays text deserves a note: the user can override it
    if (forceType == null && total >= 4) {
      if (numShare >= 0.5) warn('warn.keptAsText', { col: name, n: total - nNum - strNum, type: 'number' });
      else if (dateShare >= 0.5) warn('warn.keptAsText', { col: name, n: total - dateN - serialish, type: 'date' });
    }
    // calendar-ordered categories (month / weekday names), clock times in time order
    if (col.type === 'category' && vals.size >= 2 && vals.size <= 14) {
      var ord = [], okM = true, okW = true;
      vals.forEach(function (val) {
        var mv = monthOf(val), wv = weekdayOf(val);
        if (!mv) okM = false;
        if (!wv) okW = false;
        ord.push({ v: val, m: mv, w: wv });
      });
      if (okM || okW) {
        ord.sort(function (a, b) { return okM ? a.m - b.m : a.w - b.w; });
        col.order = ord.map(function (o) { return o.v; });
        if (okM) col._monthOf = function (val) { return monthOf(val); };
        else col._weekdays = true;
      }
    }
    if (col.type === 'category' && !col.order && vals.size >= 2 && vals.size <= 1500) {
      var clock = [], okC = true;
      vals.forEach(function (val) {
        if (!okC) return;
        var secs = clockSeconds(val);
        if (secs < 0) okC = false; else clock.push({ v: val, s: secs });
      });
      if (okC) {
        clock.sort(function (a, b) { return a.s - b.s; });
        col.order = clock.map(function (o) { return o.v; });
        col._clock = true;
      }
    }
    return { values: out, col: col };
  }

  function toCategory(col, values, order) {
    col.type = 'category'; col.role = 'dimension';
    col.format = { kind: 'text', decimals: 0, symbol: '' };
    if (order) col.order = order;
    delete col.min; delete col.max; delete col.sum;
    return values;
  }

  function toDates(col, values, conv, grain) {
    var set = new Set(), mn = Infinity, mx = -Infinity, i, v;
    for (i = 0; i < values.length; i++) {
      v = values[i];
      if (v == null) continue;
      v = conv(v); values[i] = v; set.add(v);
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    col.type = 'date'; col.role = 'time';
    if (grain) col.grain = grain;
    col.format = { kind: 'date', decimals: 0, symbol: '' };
    col.min = mn; col.max = mx; delete col.sum;
    col.distinct = set.size;
    return values;
  }

  var THIS_YEAR = new Date().getFullYear();

  /**
   * Second look at a numeric column: years, dates stored as numbers, month numbers, identifiers and
   * percentages are not amounts. ctx: { warn, otherNumeric, date1904 }.
   */
  function postNumberRole(col, values, forced, ctx) {
    if (col.type !== 'number' || forced) return values;
    var name = col.name, tk = tokenised(name), cnt = values.length - col.nulls, i, v;
    var allInt = col._allInt, idName = isIdName(name), measureName = MEASURE_NAME.test(tk);
    if (!cnt || col._unit) return values;
    var warn = ctx.warn, yearName = YEAR_NAME.test(tk), dateName = DATE_NAME.test(tk);

    // dates stored as plain numbers: 20240131, 202401, or an unformatted Excel serial under a date header
    if (allInt && !idName && (dateName || !measureName) && cnt >= 2 && col.min >= 19000101 && col.max <= 21001231) {
      var okYmd = true;
      for (i = 0; i < values.length && okYmd; i++) { v = values[i]; if (v != null && !validYMD(Math.floor(v / 10000), Math.floor(v / 100) % 100, v % 100)) okYmd = false; }
      if (okYmd && (cnt >= 5 || dateName)) {
        warn('warn.numericDate', { col: name });
        return toDates(col, values, function (x) { return Date.UTC(Math.floor(x / 10000), Math.floor(x / 100) % 100 - 1, x % 100); });
      }
    }
    if (allInt && !idName && (dateName || !measureName) && cnt >= 2 && col.min >= 190001 && col.max <= 210012) {
      var okYm = true;
      for (i = 0; i < values.length && okYm; i++) { v = values[i]; if (v != null && (v % 100 < 1 || v % 100 > 12)) okYm = false; }
      var named = dateName || yearName || MONTH_NAME.test(tk) || PERIOD_NAME.test(tk);
      var tight = !measureName && cnt >= 6 && col.min >= 199001 && col.max <= (THIS_YEAR + 5) * 100 + 12 && (col._capped ? false : col.distinct <= Math.max(3, cnt / 2));
      if (okYm && (named || tight)) {
        warn('warn.numericDate', { col: name });
        return toDates(col, values, function (x) { return Date.UTC(Math.floor(x / 100), x % 100 - 1, 1); }, 'month');
      }
    }
    if (dateName && !idName && col.min >= 20000 && col.max < 60000) {
      warn('warn.numericDate', { col: name });
      return toDates(col, values, function (x) { return serialToMs(x, !!ctx.date1904); });
    }

    // Hijri year: an ordered label, never a sum
    if (allInt && col.min >= 1300 && col.max <= 1500 && (yearName || HIJRI_NAME.test(tk))) {
      var hy = [], hseen = Object.create(null);
      for (i = 0; i < values.length; i++) { v = values[i]; if (v != null) { if (!hseen[v]) { hseen[v] = 1; hy.push(v); } values[i] = String(v); } }
      hy.sort(function (a, b) { return a - b; });
      return toCategory(col, values, hy.map(String));
    }
    // year column -> time
    if (allInt && col.min >= 1900 && col.max <= 2100) {
      var strong = yearName || YEARISH_NAME.test(tk), likely = false;
      if (!strong && !idName && !measureName && cnt >= 3 && col.min >= 1950 && col.max <= THIS_YEAR + 15 && col.max - col.min < 40 && (ctx.otherNumeric || (!col._capped && col.distinct <= cnt / 2))) {
        // without a telling name the values themselves must look like calendar years, not round amounts
        var round = 0;
        for (i = 0; i < values.length; i++) { v = values[i]; if (v != null && v % 10 === 0) round++; }
        likely = round / cnt < 0.6;
      }
      if (strong || likely) return toDates(col, values, function (x) { return Date.UTC(x, 0, 1); }, 'year');
    }
    // month number column -> calendar-ordered category
    if (allInt && col.min >= 1 && col.max <= 12 && MONTH_NAME.test(tk)) {
      var names = col._hdrLang === 'ar' ? AR_MONTH_NAMES : EN_MONTH_NAMES, present = {};
      for (i = 0; i < values.length; i++) { v = values[i]; if (v != null) { present[v] = 1; values[i] = names[v - 1]; } }
      col._monthOf = function (val) { return names.indexOf(val) + 1; };
      return toCategory(col, values, names.filter(function (_, k) { return present[k + 1]; }));
    }
    // percentages typed as 0-100 under a "%" header: store them as fractions like every other percent
    if (col.format.kind !== 'percent' && !/\d\s*[%٪]/.test(normalizeDigits(name)) && (/[%٪]/.test(name) || PCT_NAME.test(tk))) {
      var top = Math.max(Math.abs(col.min), Math.abs(col.max));
      if (top > 1 && top <= 1000 && (top >= 5 || allInt)) {
        var s2 = 0, anyFrac = false;
        for (i = 0; i < values.length; i++) { v = values[i]; if (v != null) { if (v % 1 !== 0) anyFrac = true; v = v / 100; values[i] = v; s2 += v; } }
        col.min = col.min / 100; col.max = col.max / 100; col.sum = s2;
        col.format = { kind: 'percent', decimals: anyFrac ? 1 : 0, symbol: '' };
        return values;
      }
      if (top <= 1 && !allInt) { col.format = { kind: 'percent', decimals: 1, symbol: '' }; return values; }
    }
    var ratio = col._capped ? 1 : col.distinct / cnt;
    if (allInt && idName) {
      if (col.distinct > 50 || ratio >= 0.5) {
        col.role = 'id';
        col.format = { kind: 'integer', decimals: 0, symbol: '', grouping: false };
      } else {
        // a small set of integer codes (branch no, store code): a dimension, never a sum
        for (i = 0; i < values.length; i++) if (values[i] != null) values[i] = String(values[i]);
        toCategory(col, values);
      }
      return values;
    }
    if (allInt && !measureName && cnt >= 8 && col.min >= 0) {
      // unique whole numbers that are identifiers by name (invoice, account, civil no) or by shape
      // (every value has the same 7+ digits: national ids, phone numbers, document numbers)
      var unique = !col._capped && col.distinct === cnt;
      var sameLen = unique && col.min >= 1e6 && String(col.min).length === String(col.max).length;
      // (several such columns side by side, or one under a period header, are a crosstab of large amounts)
      if ((ratio >= 0.9 && ID_WEAK.test(tk)) || (sameLen && ctx.bigInts <= 1 && !isPeriodName(name))) {
        col.role = 'id';
        col.format = { kind: 'integer', decimals: 0, symbol: '', grouping: false };
        return values;
      }
    }
    // unlabeled running row number
    if (allInt && cnt >= 10 && col.max - col.min + 1 === cnt && !measureName) {
      var prev = null, running = true;
      for (i = 0; i < values.length && running; i++) {
        v = values[i];
        if (v == null) continue;
        if (prev != null && v !== prev + 1) running = false;
        prev = v;
      }
      if (running) {
        col.role = 'id';
        col.format = { kind: 'integer', decimals: 0, symbol: '', grouping: false };
      }
    }
    return values;
  }

  function buildTable(grid, sheetName, opts) {
    opts = opts || {};
    var rows = grid.rows, merges = grid.merges || [], nR = rows.length;
    var warnings = [], details = [];
    function warn(key, params) { warnings.push(key); details.push({ key: key, params: params || {} }); }
    var table = { name: sheetName, columns: [], rows: [], headerRow: 0, warnings: warnings, warningDetails: details, headerRows: 1, lang: 'en', weekStart: 1 };
    var r, c, row, v;

    // A. fill counts
    var rowFilled = new Int32Array(nR), nC = 0;
    for (r = 0; r < nR; r++) { row = rows[r]; if (row && row.length > nC) nC = row.length; }
    var colFilled = new Int32Array(nC), firstRow = -1, lastRow = -1;
    for (r = 0; r < nR; r++) {
      row = rows[r];
      if (!row) continue;
      var f = 0;
      for (c = 0; c < row.length; c++) {
        v = row[c];
        if (v == null) continue;
        if (typeof v === 'string' && (v === '' || !/\S/.test(v))) { row[c] = null; continue; }
        f++; colFilled[c]++;
      }
      rowFilled[r] = f;
      if (f) { if (firstRow < 0) firstRow = r; lastRow = r; }
    }
    if (firstRow < 0) { warn('warn.empty'); table.headerRow = -1; return table; }
    function cell(rr, cc) { var rw = rows[rr]; return rw && cc < rw.length ? rw[cc] : null; }

    // merge lookup for the top region only (headers live there)
    var topLimit = Math.min(lastRow, firstRow + 80), mergeAt = Object.create(null), rowHasHMerge = Object.create(null);
    for (var mi = 0; mi < merges.length; mi++) {
      var mg = merges[mi];
      if (!mg || !mg.s || !mg.e || mg.s.r > topLimit) continue;
      var hspan = mg.e.c > mg.s.c;
      for (r = mg.s.r; r <= Math.min(mg.e.r, topLimit); r++) {
        for (c = mg.s.c; c <= mg.e.c; c++) {
          if (r === mg.s.r && c === mg.s.c) continue;
          mergeAt[r + ':' + c] = { r: mg.s.r, c: mg.s.c, h: hspan, v: mg.e.r > mg.s.r };
        }
        if (hspan && r === mg.s.r) rowHasHMerge[r] = true;
      }
    }
    // header-view of a row: merged cells take the value of their anchor (title rows are left alone)
    function hview(rr) {
      var out = new Array(nC), fromMerge = new Array(nC), rawN = rowFilled[rr], spanAll = false;
      for (var cc = 0; cc < nC; cc++) {
        var val = cell(rr, cc), mm = mergeAt[rr + ':' + cc];
        if (val == null && mm) {
          if (mm.r === rr && rawN < 2 && !mm.v) { spanAll = true; }   // lone merged title
          else { val = cell(mm.r, mm.c); fromMerge[cc] = mm.r === rr ? 'h' : 'v'; }
        }
        out[cc] = val;
      }
      return { vals: out, fromMerge: fromMerge, title: spanAll };
    }
    function viewFilled(view) { var k = 0; for (var cc = 0; cc < nC; cc++) if (view.vals[cc] != null) k++; return k; }

    // typical width of a data row
    var widths = [];
    for (r = firstRow; r <= lastRow && widths.length < 300; r++) if (rowFilled[r]) widths.push(rowFilled[r]);
    widths.sort(function (a, b) { return a - b; });
    var typical = widths[Math.floor(widths.length * 0.6)] || 1;

    // what a cell holds: 0 nothing, 1 text, 2 a number, 3 a date or period
    function kindOf(val) {
      if (val == null) return 0;
      if (typeof val === 'number') return 2;
      if (typeof val === 'string') { var pn = parseNumber(val); if (pn === pn) return 2; return parseDateText(val) ? 3 : 1; }
      if (val instanceof Date) return 3;
      return 1;
    }
    function numOf(val) { return typeof val === 'number' ? val : (typeof val === 'string' ? parseNumber(val) : NaN); }
    var kindCache = Object.create(null);
    function kindsOf(rr) {
      var kk = kindCache[rr];
      if (kk) return kk;
      kk = new Uint8Array(nC);
      var rw = rows[rr];
      if (rw) for (var cc = 0; cc < rw.length; cc++) kk[cc] = kindOf(rw[cc]);
      kindCache[rr] = kk;
      return kk;
    }

    // B. header detection
    // What sits below a candidate row: per column, how many cells and of which kind.
    function bodyStats(rr) {
      var st = { lookN: 0, first: -1, fb: new Int32Array(nC), nT: new Int32Array(nC), nN: new Int32Array(nC), nD: new Int32Array(nC), nY: new Int32Array(nC),
        // the block right under the row, up to the first blank row: its width and, per column, the kinds seen (bit mask)
        blockN: 0, blockWide: 0, bKinds: new Uint8Array(nC) };
      var ws = [], block = true;
      for (var rb = rr + 1; rb <= lastRow && st.lookN < 25; rb++) {
        if (!rowFilled[rb]) { block = false; continue; }
        if (st.first < 0) st.first = rb;
        st.lookN++;
        if (block) { st.blockN++; ws.push(rowFilled[rb]); }
        var kk = kindsOf(rb), rw = rows[rb];
        for (var cc = 0; cc < nC; cc++) {
          var kd = kk[cc];
          if (!kd) continue;
          st.fb[cc]++;
          if (block) st.bKinds[cc] |= 1 << kd;
          if (kd === 1) st.nT[cc]++;
          else if (kd === 3) st.nD[cc]++;
          else { st.nN[cc]++; var yv = numOf(rw[cc]); if (yv >= 1900 && yv <= 2100 && yv % 1 === 0) st.nY[cc]++; }
        }
      }
      if (ws.length) { ws.sort(function (a, b) { return a - b; }); st.blockWide = ws[Math.floor(ws.length * 0.6)]; }
      return st;
    }
    // How header-like each cell of a row is. Text always is; a period ("Jan-24", "Q1 2024", a date), a year
    // or a 1, 2, 3... run counts when the cells below it are of another kind, so that a row of data is
    // not taken for a header just because it contains a date or a year.
    function headerInfo(view, st) {
      var vals = view.vals, kk = new Uint8Array(nC), nums = new Float64Array(nC), inRun = new Uint8Array(nC), fc = [], cc, j;
      for (cc = 0; cc < nC; cc++) {
        kk[cc] = kindOf(vals[cc]);
        if (kk[cc]) fc.push(cc);
        if (kk[cc] === 2) nums[cc] = numOf(vals[cc]);
      }
      var i0 = 0;
      for (var q = 1; q <= fc.length; q++) {
        var cont = q < fc.length && kk[fc[q]] === 2 && kk[fc[q - 1]] === 2 && nums[fc[q]] % 1 === 0 && nums[fc[q]] === nums[fc[q - 1]] + 1;
        if (cont) continue;
        if (q - i0 >= 3) {
          // 1, 2, 3 ... across the row: day or month numbers, unless the row below counts on the same way
          var same = true;
          if (st.first >= 0) {
            var fk = kindsOf(st.first), fr = rows[st.first];
            for (j = i0; j < q && same; j++) {
              if (fk[fc[j]] !== 2) same = false;
              else if (j > i0 && numOf(fr[fc[j]]) !== numOf(fr[fc[j - 1]]) + 1) same = false;
            }
          }
          if (!same) for (j = i0; j < q; j++) inRun[fc[j]] = 1;
        }
        i0 = q;
      }
      // tidy: the block under the row is a table of its own (one kind per column, and not text under every label)
      var info = { w: new Float64Array(nC), texts: 0, strong: 0, hl: 0, hcount: 0, contrast: 0, dataLike: 0, uniq: 0, longest: 0, tidy: false };
      var uniq = new Set(), oneKind = true, blockContrast = false;
      for (cc = 0; cc < nC; cc++) {
        var kd = kk[cc], val = vals[cc], fb = st.fb[cc], w = 0, bk = st.bKinds[cc];
        if (!kd) continue;
        if (bk && bk !== 2 && bk !== 4 && bk !== 8) oneKind = false;
        if (kd === 1) {
          w = 1; info.texts++;
          if (fb && (fb - st.nT[cc]) / fb >= 0.6) info.contrast++;
          if (bk === 4 || bk === 8) blockContrast = true;
        } else if (!st.lookN) w = 0;                                  // nothing below to tell a label from a value
        else if (kd === 3) {
          if (!fb || st.nD[cc] / fb < 0.5) { w = 0.9; info.strong++; info.contrast++; blockContrast = true; }
        } else if (inRun[cc]) { w = 0.9; info.strong++; info.contrast++; blockContrast = true; }
        else if (fb && st.nN[cc] / fb < 0.5) w = 0.9;                                                          // a number over text
        else if (nums[cc] >= 1900 && nums[cc] <= 2100 && nums[cc] % 1 === 0 && fb && st.nY[cc] / fb < 0.5) w = 0.9;   // a year over amounts
        if (!w) { info.dataLike++; continue; }
        info.w[cc] = w; info.hl += w; info.hcount++;
        var label = headerText(val);
        uniq.add(labelKey(label));
        if (typeof val === 'string' && val.length > info.longest) info.longest = val.length;
      }
      info.uniq = uniq.size;
      info.tidy = st.blockN >= 2 && oneKind && blockContrast;
      return info;
    }

    var hStart = -1, hEnd = -1, auto = true;
    if (opts.headerRow != null && opts.headerRow >= 0 && opts.headerRow < nR && isFinite(opts.headerRow)) {
      hStart = hEnd = Math.floor(opts.headerRow); auto = false;
    } else {
      var best = -1, bestScore = -Infinity, seenRows = 0, bestSolid = false;
      for (r = firstRow; r <= lastRow && seenRows < 40; r++) {
        if (!rowFilled[r]) continue;
        var view = hview(r), vf = viewFilled(view), order = seenRows++;
        if (view.title) continue;
        var st = bodyStats(r), lt = Math.min(typical, st.blockWide || typical);
        if (vf < Math.max(lt >= 3 ? 2 : 1, Math.ceil(lt * 0.5))) continue;
        var hi = headerInfo(view, st);
        if (!hi.texts && (hi.hcount < 2 || !st.lookN)) continue;
        var strFrac = hi.hl / vf;
        if (strFrac <= 0.5) continue;
        if (hi.dataLike && !hi.contrast) continue;            // same kinds as the rows below: a row of data
        var firm = hi.texts + hi.strong;
        var score = strFrac * 2 + (hi.hcount ? hi.uniq / hi.hcount : 0) * 0.5 + Math.min(1, vf / typical) + (firm ? hi.contrast / firm : 0)
          - order * 0.03 - (hi.longest > 80 ? 0.5 : 0) - (st.lookN === 0 && order > 0 ? 1 : 0);
        // An earlier row that already looks like a complete header is only beaten by a clear margin: a row as
        // wide as the sheet's rows, or the header of a first, narrower table (a second table further down
        // must not turn the first one into "title rows").
        if (score > bestScore + (bestSolid ? 0.5 : 1e-9)) {
          bestScore = score; best = r;
          bestSolid = firm === vf && hi.longest <= 80 && (vf >= typical * 0.8 || (hi.tidy && vf >= st.blockWide * 0.8));
        }
      }
      if (best >= 0) {
        hStart = hEnd = best;
        // multi-row header: extend downwards while the next row is a row of sub-headers
        for (var ext = 0; ext < 2; ext++) {
          var nx = hEnd + 1;
          if (nx > lastRow || !rowFilled[nx]) break;
          var top = hview(hEnd), need = 0, subOk = true, subN = 0, merged = false, oddSub = 0, sst = null, shi = null;
          for (c = 0; c < nC; c++) {
            var sv = cell(nx, c);
            if (sv == null) continue;
            subN++;
            if (!isTextCell(sv)) {
              // years / periods under a group label ("Sales" over 2023 | 2024) are sub-headers too
              if (!shi) { sst = bodyStats(nx); shi = headerInfo(hview(nx), sst); }
              if (!(shi.w[c] > 0)) { subOk = false; break; }
              oddSub++;
            }
            if (top.fromMerge[c] === 'h') { need++; merged = true; }
            else if (top.vals[c] == null) need++;
          }
          if (!subOk || !subN) break;
          if (!(merged || rowHasHMerge[hEnd]) && need < 2) break;
          if (!merged && !rowHasHMerge[hEnd] && subN < Math.ceil(typical * 0.5)) break;
          if (oddSub) {
            // ...as long as the row leaves a plain label column empty, which a row of data would not
            var labelOnly = false;
            for (c = 0; c < nC && !labelOnly; c++) if (top.vals[c] != null && !top.fromMerge[c] && cell(nx, c) == null && sst.fb[c] > 0) labelOnly = true;
            if (!labelOnly) break;
          }
          // there must still be data after it
          var after = false;
          for (var ra = nx + 1; ra <= lastRow; ra++) if (rowFilled[ra]) { after = true; break; }
          if (!after) break;
          hEnd = nx;
        }
        // or upwards: a sparse row of merged group labels directly above
        if (hEnd === hStart && hStart > firstRow && rowFilled[hStart - 1]) {
          var up = hStart - 1, upView = hview(up), upText = true, upN = 0, firstC = -1, usedFirst = -1;
          for (c = 0; c < nC; c++) {
            if (usedFirst < 0 && colFilled[c]) usedFirst = c;
            if (upView.vals[c] == null) continue;
            if (firstC < 0) firstC = c;
            upN++;
            if (!isTextCell(upView.vals[c])) { upText = false; break; }
          }
          // without merge info: a label followed by blanks that sit above real sub-headers
          var spans = false;
          if (upText && !rowHasHMerge[up]) {
            for (c = 0; c + 1 < nC; c++) {
              if (cell(up, c) != null && cell(up, c + 1) == null && cell(hStart, c) != null && cell(hStart, c + 1) != null) { spans = true; break; }
            }
          }
          if (upText && !upView.title && upN >= 2 && (rowHasHMerge[up] || spans)) hStart = up;
        }
      }
    }

    // C. column names
    var hasHeader = hStart >= 0, names = new Array(nC), c2;
    if (hasHeader) {
      var views = [];
      for (r = hStart; r <= hEnd; r++) views.push(hview(r));
      var lastView = views[views.length - 1];
      for (c = 0; c < nC; c++) {
        var parts = [];
        for (var vi = 0; vi < views.length; vi++) {
          var hv = views[vi].vals[c];
          if (hv == null && vi < views.length - 1 && lastView.vals[c] != null) {
            // unmerged group label: carry it from the left while the cells below it are sub-headers
            for (c2 = c - 1; c2 >= 0; c2--) {
              if (views[vi].vals[c2] != null) { if (lastView.vals[c2] != null && views[vi].fromMerge[c2] !== 'v') hv = views[vi].vals[c2]; break; }
              if (lastView.vals[c2] == null) break;
            }
          }
          var ht = headerText(hv);
          if (ht && parts.indexOf(ht) < 0) parts.push(ht);
        }
        names[c] = parts.join(' ');
      }
      table.headerRow = hEnd;
      table.headerRows = hEnd - hStart + 1;
      if (table.headerRows > 1) warn('warn.multiHeader', { n: table.headerRows });
      if (!auto) warn('warn.headerOverride', { n: hStart + 1 });
      var titleRows = 0;
      for (r = firstRow; r < hStart; r++) if (rowFilled[r]) titleRows++;
      if (titleRows) warn('warn.titleRows', { n: titleRows });
    } else {
      table.headerRow = -1;
      for (c = 0; c < nC; c++) names[c] = '';
      warn('warn.noHeader');
    }

    // D. data rows
    var dataStart = hasHeader ? hEnd + 1 : firstRow;
    var headerKeys = names.map(function (nm) { return nm ? labelKey(nm) : ''; });

    // vertically merged labels belong to every row of the merge
    var mergeFill = Object.create(null);
    for (mi = 0; mi < merges.length; mi++) {
      mg = merges[mi];
      if (!mg || !mg.s || !mg.e || mg.e.r <= mg.s.r || mg.s.r < dataStart || mg.s.r > lastRow || mg.s.c >= nC) continue;
      var av = cell(mg.s.r, mg.s.c);
      if (av == null || kindOf(av) === 2) continue;             // a merged amount belongs to one row only
      for (r = mg.s.r + 1; r <= mg.e.r && r <= lastRow; r++) {
        row = rows[r];
        if (!row || !rowFilled[r] || row[mg.s.c] != null) continue;
        row[mg.s.c] = av; rowFilled[r]++;
        mergeFill[mg.s.c] = (mergeFill[mg.s.c] || 0) + 1;
      }
    }

    function isRepeatedHeader(rw) {
      if (!hasHeader) return false;
      var same = 0, cmp = 0;
      for (var cc = 0; cc < rw.length; cc++) {
        var val = rw[cc];
        if (val == null) continue;
        cmp++;
        if (typeof val === 'string' && headerKeys[cc] && labelKey(val) === headerKeys[cc]) same++;
      }
      return cmp >= 2 && same === cmp;
    }
    function totalLabel(val) {
      if (typeof val !== 'string') return '';
      var lk = labelKey(val);
      return lk.length <= 40 && (TOTAL_EXACT.test(lk) || TOTAL_HEAD.test(lk) || TOTAL_TAIL.test(lk)) ? lk : '';
    }
    function firstFilled(rw) { for (var cc = 0; cc < rw.length; cc++) if (rw[cc] != null) return cc; return -1; }

    // Another table further down the sheet (a blank row, then a header of its own): the data stops before it.
    var lastUse = lastRow, numericCol = null, usedAbove = null, checks = 0, prevBlank = false, seenData = 0;
    function isOtherHeader(rr) {
      var rw = rows[rr], cc, nxr = -1, q;
      if (isRepeatedHeader(rw) || totalLabel(rw[firstFilled(rw)])) return false;
      for (q = rr + 1; q <= lastRow; q++) if (rowFilled[q]) { nxr = q; break; }
      if (nxr < 0) return false;
      if (!numericCol) {
        numericCol = new Uint8Array(nC); usedAbove = new Uint8Array(nC);
        var fl = new Int32Array(nC), nt = new Int32Array(nC), look = 0;
        for (q = dataStart; q < rr && look < 30; q++) {
          if (!rowFilled[q]) continue;
          look++;
          var kq = kindsOf(q);
          for (cc = 0; cc < nC; cc++) if (kq[cc]) { fl[cc]++; if (kq[cc] !== 1) nt[cc]++; }
        }
        for (cc = 0; cc < nC; cc++) { usedAbove[cc] = fl[cc] || names[cc] ? 1 : 0; numericCol[cc] = fl[cc] && nt[cc] / fl[cc] >= 0.8 ? 1 : 0; }
      }
      var clash = false, under = false, nrow = rows[nxr], fcx = -1;
      for (cc = 0; cc < rw.length; cc++) {
        if (rw[cc] == null) continue;
        if (fcx < 0) fcx = cc;
        if (numericCol[cc] || !usedAbove[cc]) clash = true;
        if (cc < nrow.length && nrow[cc] != null && kindOf(nrow[cc]) !== 1) under = true;
      }
      if (!clash || !under) return false;
      // its first label must be new to that column: "Muscat | pending" is a row of this table
      var key = String(rw[fcx]).trim().toLowerCase();
      for (q = Math.max(dataStart, rr - 20000); q < rr; q++) {
        var pv0 = cell(q, fcx);
        if (typeof pv0 === 'string' && pv0.trim().toLowerCase() === key) return false;
      }
      return true;
    }
    for (r = dataStart; r <= lastRow; r++) {
      if (!rowFilled[r]) { prevBlank = true; continue; }
      if (prevBlank && seenData >= 1 && rowFilled[r] >= 2 && checks < 60) {
        var allTxt = true;
        row = rows[r];
        for (c = 0; c < row.length && allTxt; c++) if (row[c] != null && kindOf(row[c]) !== 1) allTxt = false;
        if (allTxt) {
          checks++;
          if (isOtherHeader(r)) {
            var left = 0;
            for (var ro = r; ro <= lastRow; ro++) if (rowFilled[ro]) left++;
            warn('warn.otherTable', { row: r + 1, n: left });
            lastUse = r - 1;
            while (lastUse > dataStart && !rowFilled[lastUse]) lastUse--;
            break;
          }
        }
      }
      prevBlank = false; seenData++;
    }

    var dataIdx = [], blank = 0, totals = 0, repeated = 0, footer = 0;
    // trailing note rows: a single text cell under a wide table, or a signature line after a blank row
    var end = lastUse;
    if (typical >= 3) {
      var numericTable = null;
      var isNumericTable = function () {
        if (numericTable != null) return numericTable;
        var withNum = 0, look = 0;
        for (var q = dataStart; q <= lastUse && look < 30; q++) {
          if (!rowFilled[q]) continue;
          look++;
          var kq = kindsOf(q), any = false;
          for (var cc = 0; cc < nC && !any; cc++) if (kq[cc] > 1) any = true;
          if (any) withNum++;
        }
        numericTable = look > 0 && withNum / look >= 0.6;
        return numericTable;
      };
      var isProse = function (rw) {
        for (var cc = 0; cc < rw.length; cc++) { var val = rw[cc]; if (typeof val === 'string' && (val.length > 30 || /[:：*]/.test(val))) return true; }
        return false;
      };
      var noteKind = function (rr) {
        var rw = rows[rr], cc, val;
        if (rowFilled[rr] === 1) {
          val = rw[firstFilled(rw)];
          return typeof val === 'string' && !TOTAL_EXACT.test(labelKey(val)) ? 1 : 0;
        }
        if (rowFilled[rr] >= typical || !isProse(rw)) return 0;
        for (cc = 0; cc < rw.length; cc++) if (rw[cc] != null && kindOf(rw[cc]) !== 1) return 0;
        if (totalLabel(rw[firstFilled(rw)])) return 0;
        return isNumericTable() ? 2 : 0;
      };
      var cand = [], candKind = [];
      while (end > dataStart) {
        if (!rowFilled[end]) { end--; continue; }
        var nk = noteKind(end);
        if (!nk) break;
        cand.push(end); candKind.push(nk); end--;
      }
      if (cand.length) {
        cand.reverse(); candKind.reverse();
        // candidates before the first blank separator are attached to the data
        var sepAt = cand.length, qi;
        for (qi = 0; qi < cand.length; qi++) if (cand[qi] - (qi === 0 ? end : cand[qi - 1]) > 1) { sepAt = qi; break; }
        var from = 0;
        for (qi = 0; qi < sepAt; qi++) if (candKind[qi] === 2) from = qi + 1;      // an attached multi-cell text row is data
        var prose = false;
        for (qi = from; qi < cand.length && !prose; qi++) prose = isProse(rows[cand[qi]]);
        // single-cell notes count when they are separated from the data or clearly prose
        if (sepAt === cand.length && !prose) from = cand.length;
        footer = cand.length - from;
        end = footer ? (from > 0 ? cand[from - 1] : end) : lastUse;
      }
    }
    var lastData = end;
    while (lastData > dataStart && !rowFilled[lastData]) lastData--;
    var tailStart = lastData;      // the last two non-blank rows get the looser totals test
    for (var back = 0, rr2 = lastData - 1; rr2 >= dataStart && back < 1; rr2--) if (rowFilled[rr2]) { tailStart = rr2; back++; }

    // Running sums per column, built only when a candidate totals row needs them: a row labelled
    // "Muscat Total", "Page Total" or "إجمالي مسقط" is dropped when its numbers add up to the rows above it.
    var sums = Object.create(null), segStartK = 0;
    function advance(cc) {
      var st0 = sums[cc] || (sums[cc] = { k: 0, total: 0, atSeg: 0 });
      while (st0.k < dataIdx.length) {
        if (st0.k === segStartK) st0.atSeg = st0.total;
        var xv = numOf(cell(dataIdx[st0.k], cc));
        if (xv === xv) st0.total += xv;
        st0.k++;
      }
      if (st0.k === segStartK) st0.atSeg = st0.total;
      return st0;
    }
    function closeSegment() {
      segStartK = dataIdx.length;
      for (var key in sums) advance(+key);
    }
    function near(a, b, nRows) {
      if (b === 0) return false;
      return Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-6, Math.min(0.0051 * nRows, Math.abs(b) * 0.001));
    }
    function addsUp(rw, labelCol, lk) {
      var nums = 0, match = 0, segRows = dataIdx.length - segStartK, run = -1;
      var group = lk.replace(TOTAL_HEAD, '').replace(TOTAL_TAIL, '').trim();
      for (var cc = 0; cc < rw.length; cc++) {
        if (cc === labelCol || rw[cc] == null) continue;
        var xv = numOf(rw[cc]);
        if (xv !== xv) continue;
        nums++;
        var st0 = advance(cc);
        if (segRows >= 2 && near(xv, st0.total - st0.atSeg, segRows)) { match++; continue; }
        if (dataIdx.length >= 2 && near(xv, st0.total, dataIdx.length)) { match++; continue; }
        if (group) {
          // "Muscat Total": the rows just above that are labelled Muscat
          if (run < 0) {
            run = 0;
            while (run < dataIdx.length) {
              var gv = cell(dataIdx[dataIdx.length - 1 - run], labelCol);
              if (typeof gv !== 'string' || labelKey(gv) !== group) break;
              run++;
            }
          }
          if (run >= 1) {
            var acc0 = 0;
            for (var q = 0; q < run; q++) { var gx = numOf(cell(dataIdx[dataIdx.length - 1 - q], cc)); if (gx === gx) acc0 += gx; }
            if (near(xv, acc0, run)) match++;
          }
        }
      }
      return nums > 0 && match >= 1 && match * 2 >= nums;
    }

    // lone labels in the first column between the rows ("Fruits", then its items) are group titles
    var firstCol = 0;
    while (firstCol < nC && !colFilled[firstCol]) firstCol++;
    var lone = [], marks = [], lastTotalK = -1, lastTotalCol = -1;

    for (r = dataStart; r <= end; r++) {
      row = rows[r];
      if (!row || !rowFilled[r]) { if (r <= lastData) blank++; continue; }
      // totals checks look at the first two filled cells
      var seenCells = 0, isTotal = false, hasNum = false, candCol = -1, candKey = '', headKey = '', exactCol = -1;
      for (c = 0; c < row.length; c++) {
        v = row[c];
        if (v == null) continue;
        if (typeof v === 'number') hasNum = true;
        else if (typeof v === 'string') {
          if (seenCells < 2) {
            var lk = labelKey(v);
            if (lk.length <= 40) {
              if (TOTAL_EXACT.test(lk)) { isTotal = true; if (exactCol < 0) exactCol = c; }
              else if (candCol < 0 && (TOTAL_HEAD.test(lk) || TOTAL_TAIL.test(lk))) { candCol = c; candKey = lk; if (TOTAL_HEAD.test(lk)) headKey = lk; }
            }
          } else if (!hasNum && parseNumber(v) === parseNumber(v)) hasNum = true;
        }
        seenCells++;
      }
      if (!isTotal && candCol >= 0) {
        if (addsUp(row, candCol, candKey)) isTotal = true;
        // a sparse closing row ("Total: 94.5" under an invoice) whose numbers come from elsewhere
        else if (headKey && r >= tailStart && hasNum && rowFilled[r] < typical) isTotal = true;
      }
      if (isTotal) {
        // the lines between two totals rows of a closing block ("Subtotal", "VAT 5%", "Total") are not records
        var tcol = exactCol >= 0 ? exactCol : candCol, since = lastTotalK < 0 ? 0 : dataIdx.length - lastTotalK;
        if (since >= 1 && since <= 4 && tcol === lastTotalCol) {
          var between = true;
          for (var qb = lastTotalK; qb < dataIdx.length && between; qb++) {
            if (rowFilled[dataIdx[qb]] >= typical || typeof cell(dataIdx[qb], tcol) !== 'string') between = false;
          }
          if (between) {
            totals += since; dataIdx.length = lastTotalK;
            while (lone.length && lone[lone.length - 1] >= lastTotalK) lone.pop();
            sums = Object.create(null);
          }
        }
        totals++; closeSegment();
        lastTotalK = dataIdx.length; lastTotalCol = tcol;
        continue;
      }
      if (isRepeatedHeader(row)) { repeated++; continue; }
      if (typical >= 3 && rowFilled[r] === 1 && typeof row[firstCol] === 'string' && row[firstCol].length <= 60 && kindOf(row[firstCol]) === 1) lone.push(dataIdx.length);
      dataIdx.push(r);
    }
    // group titles are only believed when there are several and each is followed by rows of its own
    if (lone.length >= 2) {
      var isLone = new Uint8Array(dataIdx.length + 1), titles = [], li;
      for (li = 0; li < lone.length; li++) isLone[lone[li]] = 1;
      for (li = 0; li < lone.length; li++) if (lone[li] + 1 < dataIdx.length && !isLone[lone[li] + 1]) titles.push(lone[li]);
      if (titles.length >= 2 && titles.length <= dataIdx.length * 0.34) {
        var keep = [], ti = 0;
        for (var pd = 0; pd < dataIdx.length; pd++) {
          if (ti < titles.length && titles[ti] === pd) { marks.push({ k: keep.length, label: rows[dataIdx[pd]][firstCol] }); ti++; }
          else keep.push(dataIdx[pd]);
        }
        dataIdx = keep;
      }
    }
    // unlabeled totals row: last row whose numbers equal the column sums and whose text cells are empty
    if (dataIdx.length >= 4) {
      var lr = rows[dataIdx[dataIdx.length - 1]], numCols = [], textCell = false;
      for (c = 0; c < lr.length; c++) { v = lr[c]; if (v == null) continue; if (typeof v === 'number') numCols.push(c); else textCell = true; }
      if (!textCell && numCols.length && numCols.length < typical) {
        var okSum = 0;
        for (var qn = 0; qn < numCols.length; qn++) {
          var cc3 = numCols[qn], acc = 0, cntN = 0;
          for (var di = 0; di < dataIdx.length - 1; di++) { v = cell(dataIdx[di], cc3); if (typeof v === 'number') { acc += v; cntN++; } }
          if (cntN >= 3 && Math.abs(acc - lr[cc3]) <= Math.max(1e-6, Math.abs(acc) * 1e-9) && acc !== 0) okSum++;
        }
        if (okSum === numCols.length) { dataIdx.pop(); totals++; }
      }
    }
    if (totals) warn('warn.totalsExcluded', { n: totals });
    if (blank) warn('warn.blankRows', { n: blank });
    if (repeated) warn('warn.repeatedHeader', { n: repeated });
    if (footer) warn('warn.footerRows', { n: footer });

    var nD = dataIdx.length, useCols = [], dataFilled = new Int32Array(nC), k;
    for (k = 0; k < nD; k++) { row = rows[dataIdx[k]]; for (c = 0; c < row.length; c++) if (row[c] != null) dataFilled[c]++; }
    for (c = 0; c < nC; c++) if (dataFilled[c] || names[c]) useCols.push(c);
    if (!useCols.length) { warn('warn.empty'); return table; }

    // unique, non-empty names (language of generated names follows the other headers)
    var hs = { ar: 0, en: 0 };
    useCols.forEach(function (cc) { countScripts(names[cc] || '', hs); });
    if (hs.ar + hs.en === 0) {
      for (var si = 0; si < Math.min(nD, 50); si++) { row = rows[dataIdx[si]]; for (c = 0; c < row.length; c++) if (typeof row[c] === 'string') countScripts(row[c], hs); }
    }
    var genAr = hs.ar > hs.en, used = Object.create(null), dupes = [], unnamed = 0;
    var finalNames = useCols.map(function (cc) {
      var nm = names[cc];
      if (!nm) { nm = (genAr ? 'عمود ' : 'Column ') + (cc + 1); if (hasHeader) unnamed++; }
      return nm;
    });
    finalNames = finalNames.map(function (nm) {
      var key = nm.toLowerCase(), outName = nm, kk = 2;
      if (used[key]) {
        while (used[(nm + ' (' + kk + ')').toLowerCase()]) kk++;
        outName = nm + ' (' + kk + ')';
        if (dupes.indexOf(nm) < 0) dupes.push(nm);
      }
      used[outName.toLowerCase()] = true;
      return outName;
    });
    if (dupes.length) warn('warn.duplicateColumns', { cols: dupes.join(', ') });
    if (unnamed) warn('warn.unnamedColumns', { n: unnamed });
    function freeName(base) {
      var nm = base, kk = 2;
      while (used[nm.toLowerCase()]) nm = base + ' (' + (kk++) + ')';
      used[nm.toLowerCase()] = true;
      return nm;
    }

    // Outline layout: the group label is written once and the cells under it are left empty. Fill a leading
    // text column down when its blanks all sit under a label and make up a large part of the column.
    for (var ui = 0; ui < useCols.length && ui < 3 && nD >= 3; ui++) {
      c = useCols[ui];
      var nn = 0, txt = 0, gaps = 0, leadGap = false, seenVals = new Set();
      for (k = 0; k < nD; k++) {
        v = cell(dataIdx[k], c);
        if (v == null) { if (!nn) { leadGap = true; break; } gaps++; continue; }
        nn++;
        if (typeof v === 'string' && kindOf(v) === 1) { txt++; if (seenVals.size < 5000) seenVals.add(v); }
      }
      if (!leadGap && !gaps) {
        if (txt / nn < 0.5) continue;                        // a complete serial-number column: look at the next one
        break;
      }
      var outline = !leadGap && nn >= 1 && txt / nn >= 0.9 && gaps >= nD * 0.4 && seenVals.size >= Math.min(txt, 5000) * 0.5 && !NOTE_NAME.test(tokenised(finalNames[ui]));
      if (!outline) break;
      var lastVal = null;
      for (k = 0; k < nD; k++) {
        row = rows[dataIdx[k]];
        v = c < row.length ? row[c] : null;
        if (v == null) row[c] = lastVal; else lastVal = v;
      }
      mergeFill[c] = (mergeFill[c] || 0) + gaps;
    }
    useCols.forEach(function (cc, idx) { if (mergeFill[cc]) warn('warn.filledDown', { col: finalNames[idx], n: mergeFill[cc] }); });

    // E. per-column inference
    var C = useCols.length, colVals = new Array(C), cols = new Array(C), forced = new Array(C);
    var forceTypes = opts.types || {}, forceRoles = opts.roles || {}, hints = { decimalComma: !!grid.decimalComma };
    var ci, nm, res;
    for (ci = 0; ci < C; ci++) {
      var sc = useCols[ci], raw = new Array(nD);
      for (k = 0; k < nD; k++) { row = rows[dataIdx[k]]; v = sc < row.length ? row[sc] : null; raw[k] = v === undefined ? null : v; }
      nm = finalNames[ci];
      var ft = Object.prototype.hasOwnProperty.call(forceTypes, nm) ? forceTypes[nm] : null;
      if (ft !== 'number' && ft !== 'date' && ft !== 'category' && ft !== 'text') ft = null;
      res = inferColumn(raw, nm, grid.colZ && grid.colZ[sc], ft, warn, hints);
      colVals[ci] = res.values; cols[ci] = res.col; forced[ci] = !!ft;
    }
    // second look at the numeric columns, now that the rest of the table is known
    var ctx = { warn: warn, date1904: !!grid.date1904, otherNumeric: false, bigInts: 0 }, numCols2 = 0;
    cols.forEach(function (cl) {
      if (cl.type !== 'number') return;
      numCols2++;
      if (cl._allInt && cl.min >= 1e6 && !isIdName(cl.name) && !ID_WEAK.test(tokenised(cl.name))) ctx.bigInts++;
    });
    ctx.otherNumeric = numCols2 > 1;
    for (ci = 0; ci < C; ci++) {
      nm = finalNames[ci];
      colVals[ci] = postNumberRole(cols[ci], colVals[ci], forced[ci], ctx);
      var fr = Object.prototype.hasOwnProperty.call(forceRoles, nm) ? forceRoles[nm] : null;
      if (fr === 'measure' || fr === 'dimension' || fr === 'time' || fr === 'id' || fr === 'text') cols[ci].role = fr;
    }

    // derived group column from the group title rows
    if (marks.length && nD) {
      var gname = freeName(genAr ? 'المجموعة' : 'Group'), gv2 = new Array(nD), gi = 0, cur = null, gset = new Set(), gnull = 0, gsc = { ar: 0, en: 0 };
      for (k = 0; k < nD; k++) {
        while (gi < marks.length && marks[gi].k <= k) { cur = cleanText(marks[gi].label); gi++; }
        gv2[k] = cur;
        if (cur == null) gnull++; else gset.add(cur);
      }
      gset.forEach(function (val) { countScripts(val, gsc); });
      cols.push({ name: gname, type: 'category', role: 'dimension', distinct: gset.size, nulls: gnull, format: { kind: 'text', decimals: 0, symbol: '' }, lang: gsc.ar > gsc.en ? 'ar' : 'en', derived: true, _hdrLang: genAr ? 'ar' : 'en', _valLang: gsc.ar > gsc.en ? 'ar' : (gsc.en ? 'en' : '') });
      colVals.push(gv2); C++;
      warn('warn.groupRows', { n: marks.length, col: gname });
    }

    // derived period column: Year + Month name/number columns and no real date column
    var hasRealDate = cols.some(function (cl) { return cl.type === 'date' && cl.grain !== 'year'; });
    if (!hasRealDate && nD) {
      var yi = -1, mIdx = -1;
      cols.forEach(function (cl, idx) {
        if (yi < 0 && cl.type === 'date' && cl.grain === 'year') yi = idx;
        if (mIdx < 0 && cl._monthOf) mIdx = idx;
      });
      if (yi >= 0 && mIdx >= 0) {
        var pv = new Array(nD), mOf = cols[mIdx]._monthOf, mCache = Object.create(null), pset = new Set(), pmin = Infinity, pmax = -Infinity, pn = 0;
        for (var pk = 0; pk < nD; pk++) {
          var yv2 = colVals[yi][pk], mvv = colVals[mIdx][pk];
          if (yv2 == null || mvv == null) { pv[pk] = null; continue; }
          var mnum = mCache[mvv] || (mCache[mvv] = mOf(mvv));
          var pms = Date.UTC(new Date(yv2).getUTCFullYear(), mnum - 1, 1);
          pv[pk] = pms; pset.add(pms); pn++;
          if (pms < pmin) pmin = pms;
          if (pms > pmax) pmax = pms;
        }
        if (pn) {
          var pname = freeName(genAr ? 'الفترة' : 'Period');
          cols.push({ name: pname, type: 'date', role: 'time', distinct: pset.size, nulls: nD - pn, min: pmin, max: pmax, format: { kind: 'date', decimals: 0, symbol: '' }, lang: genAr ? 'ar' : 'en', grain: 'month', derived: true, _hdrLang: genAr ? 'ar' : 'en', _valLang: '' });
          colVals.push(pv); C++;
          warn('warn.derivedPeriod', { col: pname });
        }
      }
    }

    // assemble rows
    var outRows = new Array(nD);
    for (var ri = 0; ri < nD; ri++) {
      var orow = new Array(C);
      for (var cj = 0; cj < C; cj++) orow[cj] = colVals[cj][ri];
      outRows[ri] = orow;
    }
    // table language
    var arS = 0, enS = 0;
    cols.forEach(function (cl) {
      if (cl._hdrLang === 'ar') arS += 2; else if (cl._hdrLang === 'en') enS += 2;
      if (cl.type === 'category' || cl.type === 'text') { if (cl._valLang === 'ar') arS += 1; else if (cl._valLang === 'en') enS += 1; }
    });
    table.lang = arS > 0 && arS >= enS ? 'ar' : 'en';
    // The week starts on Sunday in Arabic-language sheets (Oman and the Gulf), on Monday otherwise: the
    // engine's week buckets follow table.weekStart, and Arabic weekday names are always listed from Sunday.
    table.weekStart = table.lang === 'ar' ? 0 : 1;
    cols.forEach(function (cl) {
      if (cl._weekdays && cl.order && (table.weekStart === 0 || cl._valLang === 'ar')) {
        cl.order = cl.order.map(function (val) { return { v: val, w: weekdayOf(val) % 7 }; }).sort(function (a, b) { return a.w - b.w; }).map(function (o) { return o.v; });
      }
      // strip the private helpers
      delete cl._hdrLang; delete cl._valLang; delete cl._allInt; delete cl._capped; delete cl._monthOf; delete cl._weekdays; delete cl._clock; delete cl._unit;
    });
    table.columns = cols;
    table.rows = outRows;
    return table;
  }

  /**
   * Turn one sheet into a clean, typed Table.
   * opts: { headerRow?: number (0-based sheet row), types?: { [columnName]: 'number'|'date'|'category'|'text' },
   *         roles?: { [columnName]: 'measure'|'dimension'|'time'|'id'|'text' } }
   */
  P.sheetToTable = function (workbook, sheetName, opts) {
    if (!workbook || !workbook._wb) throw new Error('readWorkbook() result expected');
    if (sheetName == null) sheetName = P.bestSheet(workbook);
    var grid;
    if (workbook._wb.grids) {
      var g = workbook._wb.grids[sheetName];
      if (!g) throw new Error('Sheet not found: ' + sheetName);
      // rows are consumed by inference, so work on a shallow copy to keep re-parsing possible
      grid = { rows: g.rows.map(function (rw) { return rw ? rw.slice() : rw; }), merges: g.merges, colZ: g.colZ, decimalComma: !!g.decimalComma };
    } else {
      var ws = workbook._wb.Sheets && workbook._wb.Sheets[sheetName];
      if (!ws) throw new Error('Sheet not found: ' + sheetName);
      grid = gridFromSheet(workbook._wb, ws);
    }
    return buildTable(grid, sheetName, opts);
  };

  /**
   * Build a Table straight from an array of arrays (first rows may contain titles/headers,
   * exactly like a sheet). Values may be numbers, strings, booleans, Date objects or null.
   */
  P.tableFromRows = function (aoa, name, opts) {
    var rows = (aoa || []).map(function (rw) {
      if (!rw) return null;
      var out = new Array(rw.length);
      for (var i = 0; i < rw.length; i++) {
        var v = rw[i];
        if (v instanceof Date) v = isNaN(v.getTime()) ? null : new Date(v.getTime());
        out[i] = v === undefined ? null : v;
      }
      return out;
    });
    return buildTable({ rows: rows, merges: (opts && opts.merges) || [], colZ: [] }, name || 'Sheet1', opts);
  };

  /** Dominant language of a table: 'ar' when its headers/values are mostly Arabic script. */
  P.detectLang = function (table) {
    if (!table || !table.columns) return 'en';
    var ar = 0, en = 0;
    table.columns.forEach(function (col, ci) {
      var h = { ar: 0, en: 0 };
      countScripts(String(col.name || ''), h);
      if (h.ar > h.en) ar += 2; else if (h.en > 0) en += 2;
      if (col.type === 'category' || col.type === 'text') {
        var vs = { ar: 0, en: 0 }, seen = 0, rows = table.rows || [];
        for (var r = 0; r < rows.length && seen < 60; r++) { var v = rows[r][ci]; if (typeof v === 'string') { countScripts(v, vs); seen++; } }
        if (vs.ar > vs.en) ar += 1; else if (vs.en > 0) en += 1;
      }
    });
    return ar > 0 && ar >= en ? 'ar' : 'en';
  };

  /** Stable signature of the header set (for persisting a dashboard per file layout). */
  P.headerSignature = function (table) {
    return ((table && table.columns) || []).filter(function (c) { return !c.derived; }).map(function (c) { return normName(c.name); }).join('|');
  };

  P._internals = { parseDateText: parseDateText, isIdName: isIdName, analyseZ: analyseZ, monthOf: monthOf };
})(globalThis.XD = globalThis.XD || {});
