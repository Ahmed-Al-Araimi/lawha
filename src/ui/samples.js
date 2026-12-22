// XD.app.samples: small built-in datasets (Arabic and English), generated in JS and written to a real
// .xlsx in memory so they travel through exactly the same reading pipeline as a user's file.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var S = (app.samples = {});

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(r, list, weights) {
    if (!weights) return list[Math.floor(r() * list.length)];
    var total = 0, i;
    for (i = 0; i < weights.length; i++) total += weights[i];
    var x = r() * total;
    for (i = 0; i < list.length; i++) { x -= weights[i]; if (x <= 0) return list[i]; }
    return list[list.length - 1];
  }
  function day(year, dayOfYear) { return new Date(Date.UTC(year, 0, 1 + dayOfYear)); }
  function round(v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; }

  /* ---------- retail sales (one generator, two languages) ---------- */
  var RETAIL = {
    ar: {
      fileName: 'مبيعات التجزئة 2025.xlsx', sheet: 'المبيعات',
      head: ['التاريخ', 'الفرع', 'الفئة', 'المنتج', 'مندوب المبيعات', 'طريقة الدفع', 'الكمية', 'سعر الوحدة', 'المبيعات', 'التكلفة', 'الربح'],
      branches: ['مسقط', 'صلالة', 'صحار', 'نزوى', 'صور', 'البريمي'],
      reps: ['سالم الحارثي', 'مريم البلوشية', 'خالد المعمري', 'فاطمة الكندية', 'ناصر الهنائي', 'عائشة الرواحية', 'يوسف الشكيلي', 'هدى السيابية'],
      pay: ['بطاقة', 'نقداً', 'تحويل بنكي', 'دفع إلكتروني'],
      cats: [
        ['الإلكترونيات', [['هاتف ذكي', 185], ['حاسوب محمول', 320], ['سماعات لاسلكية', 28], ['ساعة ذكية', 75], ['جهاز لوحي', 140]]],
        ['الأجهزة المنزلية', [['مكيف هواء', 210], ['ثلاجة', 260], ['غسالة', 190], ['مكنسة كهربائية', 55]]],
        ['الأثاث', [['كرسي مكتب', 42], ['طاولة طعام', 150], ['خزانة ملابس', 175], ['أريكة', 230]]],
        ['المستلزمات المكتبية', [['طابعة', 68], ['ورق تصوير', 3.5], ['حبر طابعة', 14], ['حقيبة حاسوب', 12]]],
        ['العناية الشخصية', [['عطر', 24], ['مجفف شعر', 18], ['ماكينة حلاقة', 22]]]
      ]
    },
    en: {
      fileName: 'Retail sales 2025.xlsx', sheet: 'Sales',
      head: ['Date', 'Branch', 'Category', 'Product', 'Sales rep', 'Payment', 'Units', 'Unit price', 'Revenue', 'Cost', 'Profit'],
      branches: ['Muscat', 'Salalah', 'Sohar', 'Nizwa', 'Sur', 'Buraimi'],
      reps: ['Salim Al Harthy', 'Maryam Al Balushi', 'Khalid Al Maamari', 'Fatma Al Kindi', 'Nasser Al Hinai', 'Aisha Al Rawahi', 'Yousuf Al Shukaili', 'Huda Al Siyabi'],
      pay: ['Card', 'Cash', 'Bank transfer', 'Online'],
      cats: [
        ['Electronics', [['Smartphone', 185], ['Laptop', 320], ['Wireless earbuds', 28], ['Smart watch', 75], ['Tablet', 140]]],
        ['Home appliances', [['Air conditioner', 210], ['Refrigerator', 260], ['Washing machine', 190], ['Vacuum cleaner', 55]]],
        ['Furniture', [['Office chair', 42], ['Dining table', 150], ['Wardrobe', 175], ['Sofa', 230]]],
        ['Office supplies', [['Printer', 68], ['Copy paper', 3.5], ['Printer ink', 14], ['Laptop bag', 12]]],
        ['Personal care', [['Perfume', 24], ['Hair dryer', 18], ['Shaver', 22]]]
      ]
    }
  };
  function retail(lang) {
    var L = RETAIL[lang];
    var r = rng(20250101); // same seed: the Arabic and English files hold the same business
    var rows = [L.head];
    var branchW = [34, 16, 18, 12, 11, 9];
    var catW = [30, 22, 16, 20, 12];
    var payW = [46, 22, 12, 20];
    var season = [0.86, 0.82, 1.18, 1.05, 0.96, 0.9, 0.84, 0.92, 1.0, 1.06, 1.22, 1.34];
    for (var i = 0; i < 1240; i++) {
      var d = day(2025, Math.floor(r() * 365));
      var m = d.getUTCMonth();
      if (r() > season[m] / 1.34) { i--; continue; }
      var b = L.branches.indexOf(pick(r, L.branches, branchW));
      var ci = L.cats.indexOf(pick(r, L.cats, catW));
      var prod = pick(r, L.cats[ci][1]);
      var units = 1 + Math.floor(Math.pow(r(), 2.2) * (prod[1] < 30 ? 24 : 6));
      var price = round(prod[1] * (0.92 + r() * 0.2), 3);
      var revenue = round(units * price, 3);
      var cost = round(revenue * (0.58 + ci * 0.035 + r() * 0.08), 3);
      rows.push([d, L.branches[b], L.cats[ci][0], prod[0], L.reps[(b + Math.floor(r() * 3)) % L.reps.length], pick(r, L.pay, payW), units, price, revenue, cost, round(revenue - cost, 3)]);
    }
    rows.sort(function (a, b2) { return a === L.head ? -1 : b2 === L.head ? 1 : a[0] - b2[0]; });
    return { fileName: L.fileName, sheet: L.sheet, rows: rows, widths: [12, 12, 20, 20, 20, 14, 8, 11, 11, 11, 11] };
  }

  /* ---------- workforce (Arabic) ---------- */
  function workforce() {
    var r = rng(77123);
    var head = ['رقم الموظف', 'القسم', 'المسمى الوظيفي', 'المحافظة', 'نوع العقد', 'الجنس', 'تاريخ التعيين', 'الراتب الأساسي', 'البدلات', 'أيام الإجازة المستخدمة', 'تقييم الأداء'];
    var depts = [
      ['المبيعات', ['مندوب مبيعات', 'مشرف مبيعات', 'مدير حسابات'], 720],
      ['تقنية المعلومات', ['مهندس برمجيات', 'محلل نظم', 'فني دعم'], 980],
      ['المالية', ['محاسب', 'محلل مالي', 'مدقق داخلي'], 860],
      ['الموارد البشرية', ['أخصائي توظيف', 'أخصائي تدريب'], 760],
      ['العمليات', ['منسق عمليات', 'مشرف مخزن', 'مراقب جودة'], 640],
      ['خدمة العملاء', ['موظف خدمة عملاء', 'قائد فريق'], 560]
    ];
    var govs = ['مسقط', 'ظفار', 'شمال الباطنة', 'الداخلية', 'جنوب الشرقية', 'البريمي', 'الظاهرة'];
    var rows = [head];
    for (var i = 0; i < 286; i++) {
      var d = pick(r, depts, [26, 16, 12, 8, 22, 16]);
      var title = pick(r, d[1]);
      var seniority = Math.pow(r(), 1.6);
      var hired = day(2012, Math.floor((1 - seniority) * 365 * 13.4));
      var base = round(d[2] * (0.85 + seniority * 1.1 + r() * 0.2), 0);
      rows.push([
        'م-' + String(1001 + i),
        d[0], title, pick(r, govs, [38, 14, 16, 12, 9, 5, 6]),
        pick(r, ['دائم', 'مؤقت', 'دوام جزئي'], [74, 19, 7]),
        pick(r, ['ذكر', 'أنثى'], [58, 42]),
        hired, base, round(base * (0.12 + r() * 0.1), 0),
        Math.floor(r() * 31),
        round(2.4 + r() * 2.6, 1)
      ]);
    }
    return { fileName: 'بيانات الموظفين.xlsx', sheet: 'الموظفون', rows: rows, widths: [12, 16, 18, 16, 12, 8, 13, 14, 10, 20, 12] };
  }

  /* ---------- support tickets (English) ---------- */
  function tickets() {
    var r = rng(4410);
    var head = ['Ticket', 'Opened', 'Team', 'Channel', 'Priority', 'Status', 'First reply (min)', 'Resolution (hours)', 'Satisfaction'];
    var teams = ['Billing', 'Onboarding', 'Technical', 'Accounts', 'Logistics'];
    var rows = [head];
    for (var i = 0; i < 912; i++) {
      var opened = day(2025, Math.floor(r() * 300));
      var pr = pick(r, ['Low', 'Normal', 'High', 'Urgent'], [22, 48, 22, 8]);
      var speed = { Low: 1.5, Normal: 1, High: 0.6, Urgent: 0.3 }[pr];
      var status = pick(r, ['Solved', 'Open', 'Waiting on customer', 'Escalated'], [78, 9, 8, 5]);
      var solved = status === 'Solved';
      rows.push([
        'T-' + String(20400 + i), opened, pick(r, teams, [20, 16, 34, 14, 16]),
        pick(r, ['Email', 'Chat', 'Phone', 'WhatsApp'], [38, 30, 14, 18]),
        pr, status,
        Math.max(1, Math.round((6 + r() * 70) * speed)),
        solved ? round((1.5 + Math.pow(r(), 2) * 60) * speed, 1) : null,
        solved && r() > 0.35 ? pick(r, [1, 2, 3, 4, 5], [4, 6, 13, 34, 43]) : null
      ]);
    }
    rows.sort(function (a, b) { return a === head ? -1 : b === head ? 1 : a[1] - b[1]; });
    return { fileName: 'Support tickets 2025.xlsx', sheet: 'Tickets', rows: rows, widths: [10, 12, 13, 11, 10, 20, 15, 17, 12] };
  }

  var GEN = {
    'retail-ar': function () { return retail('ar'); },
    'retail-en': function () { return retail('en'); },
    'workforce-ar': workforce,
    'tickets-en': tickets
  };
  // Row and column counts are stated on the landing screen; they are checked against the data at build time.
  S.list = [
    { id: 'retail-ar', lang: 'ar', titleKey: 'sample.retailAr', descKey: 'sample.retailArDesc', rows: 1240, cols: 11 },
    { id: 'workforce-ar', lang: 'ar', titleKey: 'sample.workforce', descKey: 'sample.workforceDesc', rows: 286, cols: 11 },
    { id: 'retail-en', lang: 'en', titleKey: 'sample.retailEn', descKey: 'sample.retailEnDesc', rows: 1240, cols: 11 },
    { id: 'tickets-en', lang: 'en', titleKey: 'sample.tickets', descKey: 'sample.ticketsDesc', rows: 912, cols: 9 }
  ];

  // -> { fileName, buffer: ArrayBuffer }
  S.build = function (id) {
    var gen = GEN[id];
    if (!gen) throw new Error('Unknown sample: ' + id);
    if (typeof XLSX === 'undefined') throw new Error('XLSX is not available');
    var data = gen();
    var ws = XLSX.utils.aoa_to_sheet(data.rows, { cellDates: true, UTC: true });
    ws['!cols'] = data.widths.map(function (w) { return { wch: w }; });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, data.sheet);
    var out = XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true });
    var buffer = out instanceof ArrayBuffer ? out : out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
    return { fileName: data.fileName, buffer: buffer, rowCount: data.rows.length - 1 };
  };
})(globalThis.XD = globalThis.XD || {});
