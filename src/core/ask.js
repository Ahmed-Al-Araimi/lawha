/* XD.ask — answers a question typed in plain Arabic or English with a chart and a sentence.
   No language model and no network: the words are matched against the columns and values of the sheet, a
   bilingual vocabulary ("sales" finds المبيعات and the reverse), dates, rankings and comparisons. What was
   understood is returned word for word, and words that were not used are listed, so a wrong reading shows. */
(function (XD) {
  'use strict';
  var A = XD.ask = XD.ask || {};
  var DAY = 86400000;

  /* ---------- text ---------- */
  function N(s) {
    s = String(s == null ? '' : s);
    if (XD.parse && XD.parse.normalizeDigits) s = XD.parse.normalizeDigits(s);
    return s.replace(/[\u064B-\u065F\u0670\u0640\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ک/g, 'ك').replace(/ی/g, 'ي')
      .replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/(\d)[,\u066C](?=\d{3}\b)/g, '$1').replace(/['’`]s\b/g, '').replace(/[^\p{L}\p{N}.%<>=]+/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
  }
  // Loose stem: Arabic article and joined prepositions, common plural endings in both languages.
  function stem(w) {
    if (/[\u0600-\u06FF]/.test(w)) {
      var a = w;
      if (a.length > 4) a = a.replace(/^(وال|بال|فال|كال|لل|ال)/, '');
      else if (a.length === 4) a = a.replace(/^ال/, '');
      if (a.length > 5) a = a.replace(/(ات|ين|ون)$/, '');
      if (a.length > 3) a = a.replace(/ه$/, '');
      return a;
    }
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 4 && /(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /[^su]s$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function stems(s) { return N(s).split(' ').filter(Boolean).map(stem); }
  function near(a, b) { // one slip in a word of five letters, two in nine
    if (a === b) return true;
    var la = a.length, lb = b.length, max = Math.min(la, lb) >= 9 ? 2 : Math.min(la, lb) >= 5 ? 1 : 0;
    if (!max || Math.abs(la - lb) > max || a.charAt(0) !== b.charAt(0)) return false;
    var prev = [], back = null, i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      var cur = [i];
      for (j = 1; j <= lb; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], back[j - 2] + 1); // two letters swapped
      }
      back = prev; prev = cur;
    }
    return prev[lb] <= max;
  }

  /* ---------- vocabulary ---------- */
  // One idea per line; a word on the line finds a column whose name holds any other word of the line.
  var IDEAS = [
    'sales sale revenue turnover income amount مبيعات بيع ايراد ايرادات مبلغ دخل عائد', 'profit earnings margin ربح ارباح ربحيه مكسب', 'cost costs expense expenses spend spending تكلفه تكاليف مصروف مصاريف مصروفات انفاق',
    'quantity qty units unit volume pieces كميه كميات وحدات قطع', 'price rate سعر اسعار', 'discount خصم خصومات', 'salary salaries wage pay راتب رواتب اجر', 'target goal هدف مستهدف',
    'region area zone territory منطقه مناطق اقليم', 'governorate province محافظه محافظات', 'city town مدينه مدن ولايه', 'country nation دوله دول بلد', 'branch store shop outlet فرع فروع متجر محل معرض', 'product item article sku منتج منتجات صنف اصناف سلعه',
    'category type kind class فئه فئات نوع انواع تصنيف', 'customer client buyer عميل عملاء زبون زبائن', 'supplier vendor مورد موردين', 'rep salesperson seller agent representative مندوب مندوبين بائع', 'employee staff worker person people موظف موظفين عامل',
    'department dept division قسم اقسام اداره ادارات دائره', 'team group فريق فرق مجموعه', 'channel source medium قناه قنوات مصدر', 'status state stage حاله حالات مرحله', 'priority urgency اولويه', 'gender sex جنس نوع', 'age عمر سن', 'job position title role وظيفه مسمي منصب',
    'rating satisfaction score review تقييم رضا درجه', 'order invoice transaction ticket طلب طلبات فاتوره معامله تذكره', 'date day time period تاريخ يوم زمن فتره', 'payment method دفع سداد طريقه', 'budget ميزانيه موازنه', 'project مشروع مشاريع', 'nationality جنسيه', 'brand ماركه علامه', 'resolution حل', 'reply response رد استجابه'
  ].map(function (l) { return l.split(' ').map(function (w) { return stem(N(w)); }); });

  var PEOPLE = IDEAS.filter(function (l) { return l.indexOf('employee') >= 0; })[0];
  var P = { // patterns on the normalised question; the first capture, when there is one, is a number
    top: /(?:\b(?:top|best|highest|largest|biggest|leading)\s+(\d+)|(?:اعلي|افضل|اكبر|اكثر|اول|اهم)\s+(\d+)|(?:^|\s)(\d+)\s+(?:best|highest|largest|biggest|top|اعلي|افضل|اكبر))/,
    bottom: /(?:\b(?:bottom|worst|lowest|smallest|least)\s+(\d+)|(?:ادني|اقل|اسوا|اصغر|اضعف)\s+(\d+)|(?:^|\s)(\d+)\s+(?:worst|lowest|smallest))/
  };
  var AGG = [
    ['avg', /(?:^|\s)(average|avg|mean|typical|متوسط|معدل|وسطي)(?=\s|$)/], ['median', /(?:^|\s)(median|وسيط)(?=\s|$)/],
    ['distinct', /(?:^|\s)(how many (?:different|distinct|unique)|number of (?:different|distinct|unique)|(?:different|distinct|unique)|مختلفه?|كم نوع)(?=\s|$)/],
    ['count', /(?:^|\s)(how many|number of|count of|count|كم عدد|عدد|كم)(?=\s|$)/],
    ['sum', /(?:^|\s)(total|sum of|sum|overall|اجمالي|مجموع|كامل)(?=\s|$)/]
  ];
  var TYPE = [
    ['donut', /(?:^|\s)(pie|donut|doughnut|دائري|دائره|حلقي)(?=\s|$)/], ['line', /(?:^|\s)(line chart|line|خطي|خط بياني)(?=\s|$)/], ['column', /(?:^|\s)(column chart|columns|column|اعمده)(?=\s|$)/],
    ['bar', /(?:^|\s)(bar chart|bars|bar|اشرطه)(?=\s|$)/], ['treemap', /(?:^|\s)(treemap|tree map|خريطه شجريه)(?=\s|$)/], ['heatmap', /(?:^|\s)(heatmap|heat map|calendar|خريطه حراريه|تقويم)(?=\s|$)/],
    ['table', /(?:^|\s)(table|list|rows|جدول|قائمه|صفوف)(?=\s|$)/], ['radar', /(?:^|\s)(radar|راداري?)(?=\s|$)/], ['funnel', /(?:^|\s)(funnel|قمع)(?=\s|$)/], ['race', /(?:^|\s)(race|سباق)(?=\s|$)/],
    ['sankey', /(?:^|\s)(sankey|flow|تدفق)(?=\s|$)/], ['sunburst', /(?:^|\s)(sunburst|شمسي)(?=\s|$)/], ['waterfall', /(?:^|\s)(waterfall|شلال|شلالي)(?=\s|$)/], ['matrix', /(?:^|\s)(matrix|pivot|مصفوفه)(?=\s|$)/]
  ];
  var GRAIN = [
    ['day', /(?:^|\s)(daily|by day|per day|each day|يوميا|يومي|يوميه|(?:حسب|لكل|كل) (?:ال)?يوم)(?=\s|$)/], ['week', /(?:^|\s)(weekly|by week|per week|each week|اسبوعيا|اسبوعي|اسبوعيه|(?:حسب|لكل|كل) (?:ال)?اسبوع)(?=\s|$)/],
    ['month', /(?:^|\s)(monthly|by months?|per month|each month|every month|شهريا|شهري|شهريه|(?:حسب|لكل|كل) (?:ال)?(?:شهر|اشهر|شهور))(?=\s|$)/],
    ['quarter', /(?:^|\s)(quarterly|by quarters?|per quarter|each quarter|(?:ال)?ربع سنوي|ربعي|(?:حسب|لكل|كل) (?:ال)?ربع)(?=\s|$)/], ['year', /(?:^|\s)(yearly|annual|annually|by years?|per year|each year|سنويا|سنوي|سنويه|(?:حسب|لكل|كل) (?:ال)?(?:سنه|عام|سنوات))(?=\s|$)/]
  ];
  var INTENT = {
    forecast: /(?:^|\s)(forecast|predict|prediction|projection|expect|expected|next (?:months?|years?|quarters?|weeks?)|توقع|توقعات|تنبا|تنبؤ|المتوقع|متوقع|القادمه?|القادم)(?=\s|$)/,
    why: /(?:^|\s)(why|what (?:caused|drove|changed)|reason|لماذا|ليش|لمادا|سبب|ما الذي تغير|وش السبب)(?=\s|$)/,
    insights: /(?:^|\s)(insights?|summary|summari[sz]e|overview|what stands out|interesting|important|ملخص|لخص|ابرز|اهم النتائج|الخلاصه|تحليل)(?=\s|$)/,
    trend: /(?:^|\s)(trend|trends|over time|through time|timeline|evolution|growth|develop(?:ed|ment)?|history|اتجاه|عبر الزمن|تطور|نمو|مع الوقت|عبر الوقت)(?=\s|$)/,
    share: /(?:^|\s)(share|shares|percentage|percent|proportion|split|breakdown|distribution|نسبه|نسب|حصه|حصص|توزيع)(?=\s|$)/,
    relation: /(?:^|\s)(relationship|relation|correlation|correlate|related|علاقه|ارتباط|العلاقه)(?=\s|$)/,
    desc: /(?:^|\s)(highest|top|best|most|largest|biggest|leading|اعلي|افضل|اكبر|اكثر|الاعلي|الافضل|الاكثر)(?=\s|$)/,
    asc: /(?:^|\s)(lowest|bottom|worst|least|smallest|weakest|ادني|اقل|اسوا|اصغر|اضعف|الاقل|الادني)(?=\s|$)/
  };
  var BY = /^(by|per|across|each|every|for each|حسب|لكل|بحسب|وفق|كل|في كل)$/;
  var NOT = /^(except|excluding|without|not|عدا|ماعدا|باستثناء|بدون|غير|الا)$/;
  var STOP = {};
  ('a an the of in on for to from with is are was were be been do does did what which who whom whose where when how much show me give display plot draw chart graph please can you i we my our us it its this that these those and or vs versus between against compare compared comparison than have has had get got tell all by per across each every value values number data only just most made drop dropped fall fell rise rose increase increased decrease decreased go going went up down change changed there sold about ' +
    'في من الي على علي عن هو هي هل ما ماذا كم اي ايه اعرض اعطني اعطيني ارني وريني اظهر رسم ارسم بياني مخطط لي لنا كل جميع و او مع بين مقابل مقارنه قارن حسب لكل بحسب خلال التي الذي كان كانت هذا هذه ذلك تم يتم بيانات قيمه لو سمحت ابغي اريد ابي شو وش وين ايش لدي عندي ال ب ل فقط انخفض انخفضت انخفاض ارتفع ارتفعت ارتفاع زاد زادت نقص نقصت تراجع تراجعت تغير تغيرت مبيعا حيث ناحيه هناك يوجد').split(' ').forEach(function (w) { STOP[N(w)] = 1; });

  var MONTH_EN = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)$/;
  function monthOf(w) { var f = XD.parse && XD.parse._internals && XD.parse._internals.monthOf; if (!f) return 0; if (/[a-z]/.test(w) && !MONTH_EN.test(w)) return 0; return f(w) || f(w.replace(/^ال/, '')) || 0; }

  /* ---------- vocabulary of this sheet ---------- */
  function index(model) {
    if (model._askIndex) return model._askIndex;
    var cols = (model.table.columns || []).map(function (c) { return { col: c, words: stems(c.name), raw: N(c.name).split(' '), text: stems(c.name).join(' ') }; });
    var values = new Map();
    cols.forEach(function (c) {
      if (c.col.type === 'number' || c.col.type === 'date' || c.col.role === 'id' || (c.col.distinct || 0) > 5000) return;
      var e = model._col(c.col.name);
      if (!e || e.kind !== 'dict') return;
      e.dict.forEach(function (v) {
        var k = stems(v).join(' ');
        if (k.length < 2 || /^[\d. ]+$/.test(k)) return;
        if (!values.has(k)) values.set(k, []);
        values.get(k).push({ col: c.col, value: v });
      });
    });
    return (model._askIndex = { cols: cols, values: values });
  }

  /* ---------- parsing ---------- */
  /**
   * A.parse(question, model, { lang, digits }) ->
   *   { ok, intent: 'chart'|'why'|'insights', visual, understood: [{ kind, text }], unused: [words], reason? }
   */
  A.parse = function (question, model, opts) {
    opts = opts || {};
    var lang = opts.lang === 'ar' ? 'ar' : 'en', digits = opts.digits;
    var ix = index(model), prof = XD.autodash.profile(model.table), time = prof.time;
    var text = ' ' + N(question) + ' ', got = [], filters = [], i;
    var out = { ok: false, intent: 'chart', visual: null, understood: got, unused: [], reason: 'empty' };
    if (!text.trim()) return out;
    function note(kind, label) { if (!got.some(function (g) { return g.kind === kind && g.text === label; })) got.push({ kind: kind, text: String(label) }); }
    // Words taken by a rule are blanked so no later rule reads them again; "|" keeps their place.
    function take(re) { var m = re.exec(text); if (!m) return null; text = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length); return m; }

    /* 1. whole-question intents and rankings, before single words are read */
    var intent = {};
    Object.keys(INTENT).forEach(function (k) { intent[k] = INTENT[k].test(text); });
    var n = null, dir = null, m;
    if ((m = take(P.bottom))) { n = +(m[1] || m[2] || m[3]); dir = 'asc'; }
    else if ((m = take(P.top))) { n = +(m[1] || m[2] || m[3]); dir = 'desc'; }
    if (n != null && !(n > 0 && n <= 200)) n = null;

    // "number of rows" is a count, not a request for a table of rows
    var rowsAsked = !!take(/(?:^|\s)(?:how many|number of|count of|count|كم عدد|عدد|كم)\s+(?:rows?|records?|(?:ال)?(?:صفوف|سجلات))(?=\s)/);

    /* 2. dates */
    var grain = null;
    GRAIN.some(function (g) { var hit = take(g[1]); if (hit) grain = g[0]; return !!hit; });
    var range = time ? readDates() : null;
    function readDates() {
      var maxD = typeof time.max === 'number' ? new Date(time.max) : null, r, y, q;
      function label(a, b) { return XD.format.date(a, undefined, lang, digits) + ' \u2013 ' + XD.format.date(b - DAY, undefined, lang, digits); }
      function span(a, b, l) { return { min: a, max: b, label: l || label(a, b) }; }
      if ((r = take(/(?:^|\s)(?:last|past|previous|latest|اخر|الاخيره|السابقه)\s+(\d+)\s+(day|week|month|quarter|year|يوم|ايام|اسبوع|اسابيع|شهر|اشهر|شهور|ربع|ارباع|سنه|سنوات|عام|اعوام)s?(?=\s)/)) && maxD) {
        var k = +r[1], u = { day: 'd', 'يوم': 'd', 'ايام': 'd', week: 'w', 'اسبوع': 'w', 'اسابيع': 'w', month: 'm', 'شهر': 'm', 'اشهر': 'm', 'شهور': 'm', quarter: 'q', 'ربع': 'q', 'ارباع': 'q' }[r[2]] || 'y';
        var end = Math.floor(time.max / DAY) * DAY + DAY, Y = maxD.getUTCFullYear(), M = maxD.getUTCMonth();
        if (u === 'd' || u === 'w') return span(end - k * (u === 'w' ? 7 : 1) * DAY, end);
        if (u === 'y') return span(Date.UTC(Y - k + 1, 0, 1), Date.UTC(Y + 1, 0, 1));
        var step = u === 'q' ? 3 : 1, base = u === 'q' ? Math.floor(M / 3) * 3 : M;
        return span(Date.UTC(Y, base - (k - 1) * step, 1), Date.UTC(Y, base + step, 1));
      }
      if (maxD && take(/(?:^|\s)(?:this year|هذا العام|هذه السنه|السنه الحاليه|العام الحالي)(?=\s)/)) { y = maxD.getUTCFullYear(); return span(Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1), XD.format.date(Date.UTC(y, 0, 1), 'year', lang, digits)); }
      if (maxD && take(/(?:^|\s)(?:last year|previous year|العام الماضي|السنه الماضيه|العام السابق)(?=\s)/)) { y = maxD.getUTCFullYear() - 1; return span(Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1), XD.format.date(Date.UTC(y, 0, 1), 'year', lang, digits)); }
      if (maxD && take(/(?:^|\s)(?:this month|هذا الشهر|الشهر الحالي)(?=\s)/)) return span(Date.UTC(maxD.getUTCFullYear(), maxD.getUTCMonth(), 1), Date.UTC(maxD.getUTCFullYear(), maxD.getUTCMonth() + 1, 1), XD.format.date(time.max, 'month', lang, digits));
      if (maxD && take(/(?:^|\s)(?:last month|previous month|الشهر الماضي|الشهر السابق)(?=\s)/)) { q = Date.UTC(maxD.getUTCFullYear(), maxD.getUTCMonth() - 1, 1); return span(q, Date.UTC(maxD.getUTCFullYear(), maxD.getUTCMonth(), 1), XD.format.date(q, 'month', lang, digits)); }
      var qn = null;
      if ((r = take(/(?:^|\s)q([1-4])(?=\s)/)) || (r = take(/(?:^|\s)(?:quarter|الربع)\s+([1-4])(?=\s)/))) qn = +r[1];
      else if ((r = take(/(?:^|\s)(?:الربع)\s+(الاول|الثاني|الثالث|الرابع)(?=\s)/))) qn = { 'الاول': 1, 'الثاني': 2, 'الثالث': 3, 'الرابع': 4 }[r[1]];
      // "from 2022 to 2024", then a month (with or without a year), then a year
      if ((r = take(/(?:^|\s)(?:from|between|من|بين)\s+(19\d\d|20\d\d)\s+(?:to|and|until|الي|حتي|و)\s*(19\d\d|20\d\d)(?=\s)/)) || (r = take(/(?:^|\s)(19\d\d|20\d\d)\s*(?:to|until|الي|حتي)\s*(19\d\d|20\d\d)(?=\s)/))) {
        var a = Math.min(+r[1], +r[2]), b = Math.max(+r[1], +r[2]);
        return span(Date.UTC(a, 0, 1), Date.UTC(b + 1, 0, 1), XD.format.localizeDigits(a + ' \u2013 ' + b, digits === 'arab' ? 'arab' : 'latn'));
      }
      var mo = 0;
      text.trim().split(' ').some(function (w) { var g = monthOf(w); if (!g && /^(و|ل|ب|ف)/.test(w)) g = monthOf(w.slice(1)); if (g && w.length > 2) { mo = g; take(new RegExp('(?:^|\\s)(?:شهر\\s+)?' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\s)')); return true; } return false; });
      r = take(/(?:^|\s)(?:year\s+|سنه\s+|عام\s+)?(19\d\d|20\d\d)(?=\s)/); y = r ? +r[1] : null;
      if (mo || qn) {
        if (y == null && maxD) { // the latest year that has it
          y = maxD.getUTCFullYear();
          if ((mo ? mo - 1 : (qn - 1) * 3) > maxD.getUTCMonth()) y--;
        }
        if (mo) return span(Date.UTC(y, mo - 1, 1), Date.UTC(y, mo, 1), XD.format.date(Date.UTC(y, mo - 1, 1), 'month', lang, digits));
        return span(Date.UTC(y, (qn - 1) * 3, 1), Date.UTC(y, qn * 3, 1), XD.format.date(Date.UTC(y, (qn - 1) * 3, 1), 'quarter', lang, digits));
      }
      if (y != null) return span(Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1), XD.format.date(Date.UTC(y, 0, 1), 'year', lang, digits));
      return null;
    }
    if (range) { filters.push({ field: time.name, kind: 'range', min: range.min, max: range.max, maxExclusive: true }); note('filter', range.label); }

    /* 3. number conditions: "more than 500" */
    var cond = null;
    if ((m = take(/(?:^|\s)(?:between|بين)\s+(\d+(?:\.\d+)?)\s+(?:and|to|و|الي)\s*(\d+(?:\.\d+)?)(?=\s)/))) cond = { min: +m[1], max: +m[2] };
    else if ((m = take(/(?:^|\s)(?:more than|greater than|over|above|at least|اكثر من|اكبر من|اعلي من|فوق|تزيد عن|>=?)\s*(\d+(?:\.\d+)?)(?=\s)/))) cond = { min: +m[1], max: null };
    else if ((m = take(/(?:^|\s)(?:less than|fewer than|under|below|at most|اقل من|اصغر من|ادني من|تحت|تقل عن|<=?)\s*(\d+(?:\.\d+)?)(?=\s)/))) cond = { min: null, max: +m[1] };

    /* 4. columns and values, longest match first */
    var words = text.trim().split(' ').filter(Boolean), st = words.map(stem), used = new Array(words.length).fill(false), hits = [];
    // an Arabic "and" is written joined to its word: "المنطقة والفئة"
    var joined = words.map(function (w, q) { return /^و./.test(w) && w.length > 3 && !ix.values.has(st[q]) ? stem(w.slice(1)) : null; });
    function free(a, b) { for (var q = a; q < b; q++) if (used[q]) return false; return true; }
    function claim(a, b, hit) { for (var q = a; q < b; q++) used[q] = true; hit.at = a; hit.end = b; hits.push(hit); }
    function phrase(a, b) { var p = []; for (var q = a; q < b; q++) p.push(q === a && joined[q] ? joined[q] : st[q]); return p.join(' '); }
    for (var len = Math.min(5, words.length); len >= 1; len--) {
      for (i = 0; i + len <= words.length; i++) {
        if (!free(i, i + len)) continue;
        var forms = [st.slice(i, i + len).join(' ')];
        if (joined[i]) forms.push(phrase(i, i + len));
        var col = null, vals = null;
        forms.some(function (f) {
          col = ix.cols.filter(function (c) { return c.text === f; })[0] || null;
          vals = ix.values.get(f) || null;
          return col || vals;
        });
        if (col) claim(i, i + len, { col: col.col });
        else if (vals && !(len === 1 && STOP[words[i]])) claim(i, i + len, { col: vals[0].col, value: vals[0].value, not: i > 0 && NOT.test(words[i - 1]) || (i > 1 && /^ما$/.test(words[i - 2]) && words[i - 1] === 'عدا') });
      }
    }
    // "How many employees" on a staff list counts the rows, even when a job title happens to be "Employee".
    var countish = /(?:^|\s)(?:how many|number of|count of|كم عدد|عدد|كم)\s*$/;
    hits = hits.filter(function (h) {
      if (h.value === undefined || !prof.entity || h.end - h.at !== 1) return true;
      if (!countish.test(' ' + words.slice(0, h.at).join(' ')) || PEOPLE.indexOf(st[h.at]) < 0) return true;
      h.noun = true;
      return false;
    });
    // one word of a longer column name ("sales" for "Net sales (OMR)"), a synonym, then a small typo
    var measureCols = prof.measures.map(function (x) { return x.col.name; });
    function rank(c) { var q = measureCols.indexOf(c.name); return q >= 0 ? q : c.role === 'dimension' ? 20 : c.type === 'date' ? 70 : 60; }
    function bestCol(test) { var c = ix.cols.filter(test).sort(function (a, b) { return a.words.length - b.words.length || rank(a.col) - rank(b.col); }); return c[0] ? c[0].col : null; }
    for (i = 0; i < words.length; i++) {
      if (used[i] || (STOP[words[i]] && !joined[i]) || /^\d/.test(words[i])) continue;
      var tries = [st[i]].concat(joined[i] ? [joined[i]] : []), c1 = null;
      tries.some(function (w) {
        if (w.length < 2) return false;
        c1 = bestCol(function (c) { return c.words.indexOf(w) >= 0; });
        if (!c1) {
          var ideas = IDEAS.filter(function (l) { return l.indexOf(w) >= 0; });
          ideas.some(function (l) { c1 = bestCol(function (c) { return c.words.some(function (x) { return l.indexOf(x) >= 0; }); }); return !!c1; });
        }
        return !!c1;
      });
      if (c1) { claim(i, i + 1, { col: c1 }); continue; }
    }
    var rest = ' ' + words.map(function (w, q) { return used[q] ? '|' : w; }).join(' ') + ' ';
    function word(re) { var x = re.exec(rest); if (!x) return null; rest = rest.replace(x[0], x[0].replace(/[^ ]+/g, '~')); return x; }
    var type = null; TYPE.some(function (y) { if (word(y[1])) type = y[0]; return !!type; });
    var agg = null; AGG.some(function (y) { if (word(y[1])) agg = y[0]; return !!agg; });
    Object.keys(INTENT).forEach(function (k) { while (word(INTENT[k])) { /* every word of the idea */ } });
    rest.trim().split(' ').forEach(function (w, q) { // typos last, so they never beat a real word
      if (w === '|' || w === '~' || STOP[w] || BY.test(w) || NOT.test(w) || /^\d/.test(w) || w.length < 4) return;
      var s1 = stem(w), c2 = bestCol(function (c) { return c.words.some(function (x) { return near(s1, x); }) || c.raw.some(function (x) { return near(w, x); }); }), v2 = null;
      if (!c2) ix.values.forEach(function (list, k) { if (!v2 && near(s1, k)) v2 = list[0]; });
      if (c2) claim(q, q + 1, { col: c2 }); else if (v2) claim(q, q + 1, { col: v2.col, value: v2.value });
      if (c2 || v2) rest = ' ' + rest.trim().split(' ').map(function (x, z) { return z === q ? '|' : x; }).join(' ') + ' ';
    });
    hits.sort(function (a, b) { return a.at - b.at; });
    out.unused = rest.trim().split(' ').filter(function (w) { return w !== '|' && w !== '~' && !STOP[w] && !BY.test(w) && !NOT.test(w) && w.length > 1; });

    /* 5. put the pieces together */
    var measures = [], dims = [], byVal = Object.create(null), named = null;
    hits.forEach(function (h) {
      if (h.value !== undefined) { var key = h.col.name + (h.not ? '\u0001not' : ''); (byVal[key] = byVal[key] || { col: h.col, not: !!h.not, values: [] }).values.push(h.value); return; }
      var prevWord = h.at > 0 ? words[h.at - 1] : '', isBy = BY.test(prevWord);
      var numeric = h.col.type === 'number' && h.col.role !== 'id';
      if (h.col.type === 'date') { if (!grain) grain = 'auto'; return; }
      if (h.col.role === 'id' && !isBy) { named = h.col; return; } // "orders": the rows themselves
      if (numeric && (!isBy || h.col.role === 'measure')) { if (!measures.some(function (x) { return x.field === h.col.name; })) measures.push({ field: h.col.name, agg: null }); return; }
      if (dims.indexOf(h.col) < 0) dims.push(h.col);
    });
    // "How many customers": a count of the thing itself, not a split by it.
    if ((agg === 'count' || agg === 'distinct') && dims.length && !measures.length) {
      var first = hits.filter(function (h) { return h.value === undefined && dims.indexOf(h.col) >= 0; })[0];
      if (first && !BY.test(first.at > 0 ? words[first.at - 1] : '')) {
        dims.splice(dims.indexOf(first.col), 1);
        measures.push(first.col.role === 'id' && first.col.distinct >= prof.n * 0.98 ? { field: '*', agg: 'count' } : { field: first.col.name, agg: 'distinct' });
      }
    }
    if ((agg === 'count' || rowsAsked || (named && !agg)) && !measures.length) measures.push({ field: '*', agg: 'count' });
    var why = intent.why, looks = intent.insights && !hits.length;
    var known = hits.length || rowsAsked || got.length || agg || grain || type || intent.trend || intent.forecast || why;
    if (looks) { out.ok = true; out.intent = 'insights'; return out; }
    if (!known) { out.reason = 'unknown'; return out; }
    if (!measures.length) measures.push({ field: prof.primary.field, agg: prof.primary.agg === 'sum' && agg && agg !== 'count' ? agg : prof.primary.agg, auto: true });
    measures.forEach(function (x) {
      var pc = prof.measures.filter(function (y) { return y.field === x.field; })[0];
      if (!x.agg) x.agg = agg && agg !== 'count' && agg !== 'distinct' ? agg : (pc ? pc.agg : XD.autodash.aggFor(model.column(x.field) || { name: x.field }));
      note('measure', XD.autodash.kpiTitle(x, lang)); delete x.auto;
    });
    if (cond) {
      var target = measures[0].field !== '*' ? measures[0].field : (prof.measures[0] || {}).field;
      if (target) { filters.push({ field: target, kind: 'range', min: cond.min, max: cond.max }); note('filter', A.describe(filters[filters.length - 1], model, lang, digits)); }
    }
    Object.keys(byVal).forEach(function (k) {
      var g = byVal[k];
      filters.push({ field: g.col.name, kind: 'in', values: g.not ? [{ other: true, except: g.values }] : g.values });
      note('filter', A.describe(filters[filters.length - 1], model, lang, digits));
      // Two values of one column are there to be compared.
      if (!g.not && g.values.length > 1 && dims.indexOf(g.col) < 0) dims.push(g.col);
    });
    if (why) { out.ok = true; out.intent = 'why'; out.visual = { type: 'kpi', dimension: time ? time.name : null, dateGrain: grain || 'auto', measures: [measures[0]], filters: filters.length ? filters.filter(function (f) { return f.field !== (time && time.name); }) : null }; return out; }

    var asc = dir === 'asc' || (intent.asc && !intent.desc), ranked = n != null || intent.asc || intent.desc;
    // "Which region sells the most" names what to rank; "highest sales" on its own ranks nothing.
    var overTime = !!time && (intent.trend || intent.forecast || (!!grain && !(dims.length && grain === 'auto')));
    if (type === 'line' && time && !dims.length) overTime = true;
    if (ranked && !dims.length && !overTime && n != null && prof.dims[0]) dims.push((prof.dims.filter(function (d) { return d.d > n; }).sort(function (a, b) { return prof.entity ? b.d - a.d : a.d - b.d; })[0] || prof.dims[0]).col);
    if (intent.share && !dims.length && prof.dims[0]) dims.push(prof.dims[0].col);
    var v = { type: 'kpi', title: '', dimension: null, dateGrain: null, series: null, measures: measures.slice(0, 6).map(function (x) { return { field: x.field, agg: x.agg }; }), sort: { by: 'value', dir: 'desc' }, topN: null, others: true, stacked: false, showLabels: false };
    if (filters.length) v.filters = filters;
    if (intent.relation && measures.length >= 2 && !type) {
      v.type = 'scatter'; v.measures = v.measures.slice(0, 3); v.dimension = dims[0] ? dims[0].name : null; v.sort = { by: 'label', dir: 'asc' };
      if (!v.dimension) v.measures.forEach(function (x) { x.agg = 'sum'; });
    } else if (overTime) {
      v.type = dims.length ? 'line' : 'area'; v.dimension = time.name; v.dateGrain = grain || 'auto'; v.sort = { by: 'label', dir: 'asc' };
      if (dims.length) { v.series = dims[0].name; v.measures = v.measures.slice(0, 1); }
      note('group', dims.length ? time.name + ' \u00D7 ' + dims[0].name : time.name);
    } else if (dims.length) {
      var d0 = dims[0], cnt = d0.distinct || 0, ordered = Array.isArray(d0.order) && d0.order.length && !ranked;
      v.dimension = d0.name; v.type = ordered ? 'column' : 'bar';
      v.sort = ordered ? { by: 'label', dir: 'asc' } : { by: 'value', dir: asc ? 'asc' : 'desc' };
      if (dims[1]) { v.series = dims[1].name; v.stacked = true; v.measures = v.measures.slice(0, 1); }
      if (intent.share && !dims[1] && /^(sum|count)$/.test(v.measures[0].agg)) { v.type = cnt <= 8 ? 'donut' : 'treemap'; v.measures = v.measures.slice(0, 1); v.showLabels = true; if (cnt > 25) v.topN = 20; }
      else if (n != null) { v.others = false; v.topN = n; if (asc) v.topN = null; v.showLabels = n <= 25; }
      else if (cnt > 15 && !ordered && !asc) { v.topN = 15; v.others = false; }
      else v.showLabels = cnt <= 15 && !dims[1];
      if (asc) v._bottom = n || (cnt > 15 ? 15 : null);
      note('group', dims.slice(0, 2).map(function (d) { return d.name; }).join(' \u00D7 '));
    } else if (type === 'table') v.measures = [];
    if (type) shape(type);
    function shape(y) {
      if (y === 'table') { v.type = 'table'; if (!v.dimension) v.measures = []; return; }
      var noDim = !v.dimension && prof.dims[0];
      if (y === 'heatmap') { if (time) { v.type = 'heatmap'; if (dims.length) { v.dimension = time.name; v.dateGrain = grain && grain !== 'day' ? grain : 'month'; v.series = dims[0].name; } else { v.dimension = time.name; v.dateGrain = 'day'; } v.sort = { by: 'label', dir: 'asc' }; v.stacked = false; } return; }
      if (y === 'race') { if (time && (dims[0] || prof.dims[0])) { v.type = 'race'; v.dimension = time.name; v.dateGrain = grain || 'month'; v.series = (dims[0] || prof.dims[0].col).name; v.sort = { by: 'label', dir: 'asc' }; v.stacked = false; v.topN = null; } return; }
      if ((y === 'line') && time && !overTime && !dims.length) { v.dimension = time.name; v.dateGrain = grain || 'auto'; v.sort = { by: 'label', dir: 'asc' }; }
      if (noDim && y !== 'line') v.dimension = prof.dims[0].col.name;
      if ((y === 'sankey' || y === 'sunburst' || y === 'matrix') && !v.series) { var o = prof.dims.filter(function (d) { return d.col.name !== v.dimension && d.d <= 40; })[0]; if (o) v.series = o.col.name; }
      if (/^(donut|treemap|funnel|waterfall)$/.test(y)) { v.series = null; v.measures = v.measures.slice(0, 1); v.stacked = false; }
      if (/^(sankey|sunburst|radar)$/.test(y)) v.stacked = false;
      v.type = y;
      if (!v.topN && /^(donut|radar)$/.test(y)) v.topN = 8;
    }
    if (intent.forecast && /^(line|area)$/.test(v.type) && !v.series) { v.forecast = 6; v.measures = v.measures.slice(0, 1); note('group', lang === 'ar' ? 'توقّع' : 'forecast'); }
    out.ok = true; out.visual = v; out.reason = null;
    return out;
  };

  /** A filter in words: "Region: North, East", "Sales: over 500". */
  A.describe = function (f, model, lang, digits) {
    var col = model.column(f.field), ar = lang === 'ar', sep = ar ? '\u060C ' : ', ';
    function val(v) { return v == null ? (ar ? '(فارغ)' : '(Blank)') : typeof v === 'object' && v.min != null ? XD.format.date(v.min, undefined, lang, digits) : XD.format.value(v, col, lang, digits); }
    if (f.kind === 'range') {
      if (col && col.type === 'date' && f.maxExclusive) { // whole years, quarters and months are named, not spelled out
        var from = new Date(f.min), to = new Date(f.max), months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
        if (from.getUTCDate() === 1 && to.getUTCDate() === 1 && f.min % DAY === 0 && f.max % DAY === 0) {
          if (months === 1) return XD.format.date(f.min, 'month', lang, digits);
          if (months === 3 && from.getUTCMonth() % 3 === 0) return XD.format.date(f.min, 'quarter', lang, digits);
          var g = months % 12 === 0 && from.getUTCMonth() === 0 ? 'year' : 'month', a1 = XD.format.date(f.min, g, lang, digits), b1 = XD.format.date(f.max - DAY, g, lang, digits);
          return a1 === b1 ? a1 : a1 + ' \u2013 ' + b1;
        }
      }
      if (col && col.type === 'date') return XD.format.date(f.min, undefined, lang, digits) + ' \u2013 ' + XD.format.date(f.max - (f.maxExclusive ? DAY : 0), undefined, lang, digits);
      var a = f.min != null ? val(f.min) : null, b = f.max != null ? val(f.max) : null;
      return f.field + ': ' + (a && b ? a + ' \u2013 ' + b : a ? (ar ? 'من ' + a + ' فأكثر' : a + ' or more') : (ar ? 'حتى ' + b : 'up to ' + b));
    }
    var vals = f.values || [], o = vals.filter(function (v) { return v && typeof v === 'object' && v.other; })[0];
    if (o) return f.field + ': ' + (ar ? 'ما عدا ' : 'without ') + (o.except || []).map(val).join(sep);
    return f.field + ': ' + vals.slice(0, 5).map(val).join(sep) + (vals.length > 5 ? '\u2026' : '');
  };

  /* ---------- the answer ---------- */
  function iso(s) { return '\u2068' + String(s) + '\u2069'; }
  /**
   * A.run(question, model, { lang, digits }) -> parse result + { result, answer }
   * Follows the dashboard filters that are on.
   */
  A.run = function (question, model, opts) {
    var p = A.parse(question, model, opts);
    if (!p.ok || p.intent !== 'chart') return p;
    return Object.assign(p, A.answer(p.visual, model, opts));
  };
  /** The sentence that goes with any visual (also the caption of a slide). -> { result, answer, empty? } */
  A.answer = function (v, model, opts) {
    opts = opts || {};
    var p = {}, lang = opts.lang === 'ar' ? 'ar' : 'en', ar = lang === 'ar', q = { lang: lang, digits: opts.digits };
    var bottom = v._bottom; delete v._bottom;
    if (bottom && v.dimension) { // the engine keeps the largest; for "lowest 5" keep exactly those members
      var all = model.query(Object.assign({}, v, { series: null, topN: null, others: false, sort: { by: 'value', dir: 'asc' } }), q);
      var keep = all.keys.filter(function (k, i) { return k != null && all.series[0].data[i] != null; }).slice(0, bottom);
      if (keep.length) v.filters = (v.filters || []).concat([{ field: v.dimension, kind: 'in', values: keep }]);
    }
    var r = p.result = model.query(v, Object.assign({ limit: 200 }, q)), m = v.measures[0], s0 = r.series && r.series[0];
    function num(x, i) { return iso(XD.format.number(x, r.formats[i || 0], lang, opts.digits)); }
    function short(x) { return Math.abs(x) >= 1e4 ? iso(XD.format.compact(x, lang, { digits: opts.digits, format: r.formats[0], precise: true })) : num(x); }
    function pct(x) { return iso(XD.format.percent(x, x < 0.1 ? 1 : 0, lang, opts.digits)); }
    var add = m && (m.agg === 'sum' || m.agg === 'count'), name = m ? iso(XD.autodash.kpiTitle(m, lang)) : '', fl = (v.filters || []).filter(function (f) { return !(bottom && f.field === v.dimension); });
    var where = fl.length ? ' (' + fl.map(function (f) { return iso(A.describe(f, model, lang, opts.digits)); }).join(ar ? '\u061B ' : '; ') + ')' : '';
    if (!r.rowCount) { p.answer = ar ? 'لا توجد صفوف تطابق هذا السؤال' + where + '.' : 'No rows match that question' + where + '.'; p.empty = true; return p; }
    if (v.type === 'table' && !v.dimension) { p.answer = ar ? 'عدد الصفوف المطابقة: ' + iso(XD.format.number(r.totalRows, { kind: 'integer' }, lang, opts.digits)) + where + '.' : iso(XD.format.number(r.totalRows, { kind: 'integer' }, lang, opts.digits)) + ' matching rows' + where + '.'; return p; }
    if (v.type === 'scatter') {
      var X = r.series[0].data, Y = r.series[1].data, c = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
      X.forEach(function (x, i) { var y = Y[i]; if (x == null || y == null) return; c++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; });
      var vx = xx - sx * sx / c, vy = yy - sy * sy / c, R = c > 2 && vx > 0 && vy > 0 ? (xy - sx * sy / c) / Math.sqrt(vx * vy) : null, z = Math.abs(R);
      if (R == null) p.answer = ar ? 'لا توجد نقاط كافية لقياس العلاقة.' : 'There are not enough points to measure a link.';
      else p.answer = (ar ? 'معامل الارتباط ' + iso(XD.format.number(R, { kind: 'number', decimals: 2 }, lang, opts.digits)) + ': ' + (z >= 0.7 ? 'علاقة قوية' : z >= 0.4 ? 'علاقة متوسطة' : z >= 0.2 ? 'علاقة ضعيفة' : 'لا توجد علاقة واضحة') + (z >= 0.2 ? (R > 0 ? '، يرتفعان معاً.' : '، يرتفع أحدهما حين ينخفض الآخر.') : '.')
        : 'Correlation ' + iso(XD.format.number(R, { kind: 'number', decimals: 2 }, lang, opts.digits)) + ': ' + (z >= 0.7 ? 'a strong link' : z >= 0.4 ? 'a moderate link' : z >= 0.2 ? 'a weak link' : 'no clear link') + (z >= 0.2 ? (R > 0 ? '; they rise together.' : '; one rises as the other falls.') : '.'));
      return p;
    }
    var total = r.total[0];
    if (!v.dimension) {
      p.answer = name + where + ': ' + (total == null ? '\u2014' : num(total)) + '.';
      if (add && fl.length && total != null) {
        var whole = model.query({ type: 'kpi', measures: [m] }, q).total[0];
        if (whole > 0 && total >= 0 && total < whole) p.answer += ar ? ' وهذا ' + pct(total / whole) + ' من الكل.' : ' That is ' + pct(total / whole) + ' of the whole.';
      }
      return p;
    }
    var isTime = r.dimension && r.dimension.type === 'date', data = v.series ? r.rowTotals || s0.data : s0.data, live = [];
    data.forEach(function (x, i) { if (x != null && !(r.keys[i] && r.keys[i].other)) live.push(i); });
    if (!live.length) { p.answer = name + where + ': \u2014'; return p; }
    var hi = live[0], lo = live[0];
    live.forEach(function (i) { if (data[i] > data[hi]) hi = i; if (data[i] < data[lo]) lo = i; });
    if (isTime) {
      p.answer = ar ? name + where + ': الأعلى في ' + iso(r.categories[hi]) + ' (' + short(data[hi]) + ')' + (live.length > 1 ? '، والأدنى في ' + iso(r.categories[lo]) + ' (' + short(data[lo]) + ').' : '.')
        : name + where + ': highest in ' + iso(r.categories[hi]) + ' (' + short(data[hi]) + ')' + (live.length > 1 ? ', lowest in ' + iso(r.categories[lo]) + ' (' + short(data[lo]) + ').' : '.');
      if (v.forecast && XD.forecast) {
        var tl = XD.insights._timeline(model, q, model.column(v.dimension), m, v.filters, v.dateGrain === 'auto' ? null : v.dateGrain), f = tl && XD.forecast.run(tl.values, { horizon: v.forecast, season: XD.forecast.season(tl.grain) });
        if (f) {
          var nb = XD.forecast.nextBuckets(tl.keys[tl.keys.length - 1], tl.grain, 1)[0], when = iso(XD.format.date(nb.min, tl.grain, lang, opts.digits));
          p.answer = ar ? 'المتوقع في ' + when + ': نحو ' + short(f.values[0]) + '، وغالباً بين ' + short(f.lo[0]) + ' و ' + short(f.hi[0]) + '.' : 'About ' + short(f.values[0]) + ' in ' + when + ', likely between ' + short(f.lo[0]) + ' and ' + short(f.hi[0]) + '.';
          if (f.error != null) p.answer += ar ? ' متوسط الخطأ في الفترات السابقة نحو ' + pct(f.error) + '.' : ' On past periods this method missed by about ' + pct(f.error) + '.';
        } else p.answer = ar ? 'لا توجد فترات كافية للتوقّع (يلزم ست فترات على الأقل).' : 'There are too few periods to forecast (at least six are needed).';
      }
      return p;
    }
    var low = v.sort && v.sort.dir === 'asc' && v.sort.by === 'value', pick = low ? lo : hi, tot2 = add && data.every(function (x) { return x == null || x >= 0; }) ? (bottom || (v.topN && v.others === false) ? model.query(Object.assign({}, { type: 'kpi', measures: [m], filters: fl }), q).total[0] : total) : null;
    var order = live.slice().sort(function (a, b) { return low ? data[a] - data[b] : data[b] - data[a]; }), second = order[1];
    p.answer = ar ? iso(r.categories[pick]) + (low ? ' هو الأدنى من حيث ' : ' هو الأعلى من حيث ') + name + where + ': ' + short(data[pick]) : iso(r.categories[pick]) + (low ? ' is lowest for ' : ' is highest for ') + name + where + ': ' + short(data[pick]);
    if (tot2 > 0 && !low) p.answer += ' (' + pct(data[pick] / tot2) + (ar ? (fl.length ? ' من المعروض)' : ' من الكل)') : (fl.length ? ' of these)' : ' of the whole)'));
    p.answer += second != null ? (ar ? '، ثم ' + iso(r.categories[second]) + ' (' + short(data[second]) + ').' : ', then ' + iso(r.categories[second]) + ' (' + short(data[second]) + ').') : '.';
    return p;
  };

  /** Questions this sheet can answer, worded with its own columns. -> string[] */
  A.suggest = function (model, lang) {
    var prof = XD.autodash.profile(model.table), ar = lang === 'ar', out = [], m = prof.primary, m2 = prof.measures[1], time = prof.time;
    var mn = m.field === '*' ? (ar ? 'عدد الصفوف' : 'number of rows') : m.agg === 'avg' ? (ar ? 'متوسط ' : 'average ') + m.field : m.field;
    var small = prof.dims.filter(function (d) { return d.d >= 2 && d.d <= 12; }), big = prof.dims.filter(function (d) { return d.d > 6; }).sort(function (a, b) { return b.d - a.d; })[0], d0 = small[0] || prof.dims[0], d1 = small[1];
    if (d0) out.push(ar ? mn + ' حسب ' + d0.col.name : mn + ' by ' + d0.col.name);
    if (time && !prof.entity) out.push(ar ? 'توقع ' + mn + ' للفترة القادمة' : 'Forecast ' + mn);
    if (big && !prof.entity) out.push(ar ? 'أعلى 5 في ' + big.col.name + ' حسب ' + mn : 'Top 5 ' + big.col.name + ' by ' + mn);
    if (time && m.field !== '*' && m.agg === 'sum') out.push(ar ? 'لماذا تغير ' + mn : 'Why did ' + mn + ' change');
    if (prof.entity && prof.measures[0] && d0) out.push(ar ? 'متوسط ' + prof.measures[0].field + ' حسب ' + d0.col.name : 'Average ' + prof.measures[0].field + ' by ' + d0.col.name);
    if (time && d0) out.push(ar ? 'اتجاه ' + mn + ' حسب ' + d0.col.name : mn + ' trend by ' + d0.col.name);
    if (d0) { var top = model.distinctValues(d0.col.name, { limit: 2 }).filter(function (x) { return x.value != null; }); if (top.length === 2) out.push(ar ? mn + ' ' + top[0].value + ' مقابل ' + top[1].value : mn + ' ' + top[0].value + ' vs ' + top[1].value); }
    if (d1) out.push(ar ? 'نسبة ' + mn + ' حسب ' + d1.col.name : 'Share of ' + mn + ' by ' + d1.col.name);
    if (m2 && m.field !== '*') out.push(ar ? 'العلاقة بين ' + m.field + ' و ' + m2.field : 'Relationship between ' + m.field + ' and ' + m2.field);
    out = out.map(function (q) { return q.charAt(0).toUpperCase() + q.slice(1); });
    return out.slice(0, 8);
  };
})(globalThis.XD = globalThis.XD || {});
