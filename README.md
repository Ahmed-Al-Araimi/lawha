<div align="center">

<img src="assets/icon.svg" alt="Lawha icon" width="96" height="96">

# Lawha · لوحة

**Turn any Excel or CSV sheet, Arabic or English, into an interactive dashboard in seconds.**

**Lawha by AI Vision** · Prepared by **Ahmed Al Araimi — AI & Cybersecurity Expert**

[**Open the phone app**](https://ahmed-al-araimi.github.io/lawha/app/) · [**Download for Windows**](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest/download/Lawha-2.0.0-portable.exe) · [All downloads](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest) · [العربية](#lawha-ar)

<sub>On the release page, pick <b>Lawha-2.0.0-portable.exe</b> from the <b>Assets</b> list.</sub>

</div>

> **Works 100% offline. Your data never leaves this device.**
>
> يعمل دون اتصال بالإنترنت بالكامل. بياناتك لا تغادر جهازك أبداً.

![An Arabic sales dashboard in Lawha, light theme](tests/screens/ar-light.png)

| English, dark theme | Edit mode |
|---|---|
| ![An English dashboard in the dark theme](tests/screens/en-dark.png) | ![Edit mode: moving, resizing and configuring cards](tests/screens/edit-mode.png) |

<p align="center">
<img src="tests/screens/phone-ar.png" alt="Lawha on a phone, Arabic" width="230">&nbsp;
<img src="tests/screens/phone-ask-ar.png" alt="Asking a question on a phone" width="230">&nbsp;
<img src="tests/screens/phone-en.png" alt="Lawha on a phone, English" width="230">
</p>

## What it does

Drop a spreadsheet on Lawha and it builds a Power BI-style dashboard for you: number cards with the change against the previous period, a trend over time, breakdowns and top-10 lists, a table and filters. Click any bar or slice to filter everything else. Rearrange and restyle it, then update it with next month's file and the design stays.

- **Ask your data.** Type "top 5 products", "why did sales drop" or «المبيعات حسب المنطقة» and get a sentence and a chart. It says how it read the question, and works across languages: English questions on an Arabic sheet, and the reverse. There is no cloud AI behind it; the matching runs on your device.
- **What stands out.** Changes, who is behind them, leaders, unusual periods, strong months and days, columns that move together. Each finding opens the chart it came from.
- **Look ahead.** Forecasts with a likely range, back-tested on your own past periods, with the typical miss stated.
- **Present.** The dashboard as slides, each with a caption, by keyboard, swipe or on its own.
- **20 visuals**, including bar race, calendar heatmap, flow, sunburst, radar, funnel and waterfall.
- **Arabic first.** Right-to-left layout, Arabic headers, Arabic-Indic digits (٠١٢٣), Arabic month names, mixed-language sheets.
- **Real-world sheets.** Title rows, merged and two-row headers, totals rows, numbers stored as text, units and currency signs, text dates, `.xlsx` `.xls` `.xlsm` `.csv` `.tsv`, up to hundreds of thousands of rows.
- **Private by design.** Everything runs on your computer. No account, no upload, no tracking.
- **Share safely.** Export a read-only interactive HTML file, a PNG image, a PDF, or the design as JSON.

## Phone and tablet

Open **<https://ahmed-al-araimi.github.io/lawha/app/>** and add it to your home screen: on Android press **Install Lawha** on the first screen; on iPhone, in Safari, tap **Share**, then **Add to Home Screen**. After the first visit it opens without internet. On Android you can also share an Excel file from WhatsApp, mail or Files straight to Lawha. Files are read on the phone; the page is not allowed to contact any other site, and nothing is uploaded.

## Download

**Windows 10 / 11 (64-bit):** download [`Lawha-2.0.0-portable.exe`](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest/download/Lawha-2.0.0-portable.exe) (on the [release page](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest) it is in the **Assets** list) and double-click it. It is one file: nothing to install, nothing else needed. A small "Lawha · لوحة, Starting…" picture shows at once while it unpacks (a few seconds on the first start); there is no need to double-click again.

The exe's file name carries its version: everything described on this page needs 2.0 or newer.

**macOS, Linux or any other computer:** download `Lawha-2.0.0.html` from the [same release](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest) and open it in any modern browser (Chrome, Edge, Firefox, Safari). It is the whole app in one file and works offline too.

The other files in the release are for the app itself: `latest.json` is read by the updater, and `Lawha-2.0.0-portable.exe.sha256` lets you check your download (`Get-FileHash Lawha-2.0.0-portable.exe` in PowerShell must print the same value).

### First download: three warnings you may see

Lawha is not code-signed yet (a certificate is a paid yearly subscription), so Windows and your browser do not know it yet. On a new PC:

1. **The browser** may say *"Lawha-2.0.0-portable.exe isn't commonly downloaded"*. In Edge: point at the download, click the **…** menu, then **Keep**, then **Show more** and **Keep anyway**. In Chrome: **Keep** (or **Download suspicious file**).
2. **Windows SmartScreen** may show a blue window, *"Windows protected your PC"*. Click the small **More info** link under the message (it is text, not a button), then the **Run anyway** button. Windows remembers this for that file. On Windows set to another language the window and its buttons are in that language (in Arabic: «مزيد من المعلومات» then «تشغيل على أي حال»).
3. **Smart App Control** (some Windows 11 PCs): if Windows says *"Smart App Control blocked an app that may be unsafe"* and offers no way to run it, the exe cannot run on that PC until it is signed. Use `Lawha-2.0.0.html` in your browser instead: it is the same app and also works fully offline.

## Start modes: Offline or Online

When the Windows app starts it asks how to run. Tick **Remember my choice** to skip the question next time. To choose again later, open **About → Change start mode** (or the **Lawha** menu), or hold **Shift** from the double-click until the start window appears.

<img src="tests/screens/desktop-mode-en.png" alt="The start-mode window: Offline (recommended) or Online, in English and Arabic" width="720">

| | **Offline** (default, recommended) | **Online** |
|---|---|---|
| Which version | The version built into the exe | The latest web version from GitHub Pages (the built-in one if that does not answer within 6 seconds) |
| Internet use | None at all: every network request is blocked (WebRTC, DNS lookups and proxy auto-discovery too) | Only GitHub: the Lawha web page, the release information and the update download |
| App updates | Never checked | Checked at start and from **About → Check for updates** |
| Your files | Processed only on this computer | Processed only on this computer; the page itself still cannot reach the internet |

In both modes your data never leaves this computer. If the internet cannot be reached in Online mode, Lawha says so (in Arabic and English) and uses the version built into the exe.

Settings, saved dashboards and the log live in `%APPDATA%\Lawha`, shared by both modes.

### Automatic updates (Online mode)

When a newer release is published, Lawha asks before doing anything. If you agree, it downloads the new exe from this repository's releases and checks it against the release's `latest.json`, which must carry AI Vision's digital signature (Ed25519): an update that is not signed with AI Vision's key is ignored, even if it appears on GitHub. The size and SHA-256 must match too. Lawha then replaces the old exe (keeping a `.old` copy) and restarts. If the new version does not start correctly within 90 seconds, the previous one is put back automatically and that update is not offered again. The web version loaded in Online mode is checked the same way (a signed `pages.json`); an older or unverified copy is never used.

## How to use

1. **Open Lawha**: the phone app, the Windows app, or `Lawha-2.0.0.html` in your browser.
2. **Drop a file** on the window, or press **Choose a file**. No file at hand? Try one of the built-in samples. On Windows you can also right-click an Excel file → **Open with** → **Choose another app** → **Choose an app on your PC**, and select the Lawha exe (Lawha does not register itself, so it is not in the list at first). Keep the exe's file name and folder after an update so this keeps working. From a command prompt: `Lawha-2.0.0-portable.exe "C:\Reports\Sales.xlsx"` (a path relative to the current folder works too).
3. **Explore.** Click a bar or slice to filter every other visual (Ctrl-click to add more). Use the filter bar at the top; **Clear filters** resets. Language (العربية / English), light or dark theme, colours and numerals are in the top bar.
4. **Ask.** Press **/** (or the round button on a phone) and type a question. **Add to the dashboard** keeps the answer; **Filter the dashboard by this** applies its conditions. In the menu of a number card, **Explain the change** splits the latest change into its parts.
5. **Edit.** Press **Edit** to drag cards, resize them from the corner, **Add visual**, or change a card's type, fields, aggregation, sort and title. Ctrl+Z / Ctrl+Y undo and redo. Wrong header row, sheet or column type? Open **Data**.
6. **Update the data.** Next month, press **Update data** and pick the new file (or drop it on the dashboard). The design is kept and re-applied by column name; if a column has gone, the affected cards tell you and offer a replacement.
7. **Export and share.** **Export** gives a standalone interactive HTML file you can email, a PNG image, print / PDF, or the design as JSON to reuse on another file.

Your dashboards are remembered on this computer, so reopening Lawha continues where you left off.

## Build from source

Needs Node.js 20 or newer and, for the browser tests and the icon, Microsoft Edge. Run the commands from PowerShell or cmd on Windows (headless Edge exits at once under Git Bash).

```
npm install
npm run samples      # regenerate the sample files in samples/
npm test             # unit tests: parsing (incl. messy sheets), query engine, auto-dashboard, formatting
npm run build        # dist/Lawha.html, the whole web app in one file (plus a self-check)
npm run e2e          # drives dist/Lawha.html in headless Edge with the network off
npm run build:app    # docs/app/, the installable phone app (GitHub Pages)
npm run e2e:phone    # the phone app and the 2.0 features: touch, install, offline start, shared files
npm run dist:exe     # release/Lawha-<version>-portable.exe, signed latest.json, .sha256, Lawha-<version>.html; syncs docs/
npm run test:all     # all of the above plus the desktop end-to-end test of the built exe
```

To publish a version from Windows in one command: `npm run release` (tests, builds, signs, asks, then pushes and creates the release). By hand: set `version` in `package.json`, add its notes to `scripts/release-notes.json`, run `npm run test:all`, commit (including `docs/index.html` and `docs/pages.json`, which GitHub Pages serves to Online mode), then create a GitHub release tagged `v<version>` whose body is `release/RELEASE_NOTES.md`, with the four files from `release/`: the exe, `latest.json`, the `.sha256` and `Lawha-<version>.html`. `npm run dist:exe` signs `latest.json` and `docs/pages.json` with the release key (`private/release-signing/`, or the PEM file named by `LAWHA_SIGNING_KEY`): keep that key offline and backed up, and never commit or upload it. Without it no update can be published that installed copies accept. Source layout and module contracts are in [AGENTS.md](AGENTS.md).

Known limits: wide "months as columns" sheets are read as they are (no unpivot); full Hijri dates stay text (a Hijri year column keeps its order); a date that could be day/month or month/day is read as day/month, with a warning under **Data**.

## Credits and license

**Lawha** by **AI Vision**. Prepared by **Ahmed Al Araimi — AI & Cybersecurity Expert**.

Released under the [MIT License](LICENSE), © 2026 Ahmed Al Araimi · AI Vision. Lawha includes SheetJS (Apache-2.0), Apache ECharts (Apache-2.0) and the IBM Plex Sans Arabic and Reem Kufi fonts (SIL Open Font License 1.1); the Windows app is built on Electron (MIT). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

---

<a id="lawha-ar"></a>

<div dir="rtl">

<div align="center">

# لوحة · Lawha

**حوّل أي ملف Excel أو CSV، بالعربية أو الإنجليزية، إلى لوحة معلومات تفاعلية خلال ثوانٍ.**

**«لوحة» من AI Vision** · إعداد: **أحمد العريمي — خبير الذكاء الاصطناعي والأمن السيبراني**

[**فتح تطبيق الهاتف**](https://ahmed-al-araimi.github.io/lawha/app/) · [**التنزيل لنظام Windows**](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest/download/Lawha-2.0.0-portable.exe) · [كل الملفات](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest)

<sub>في صفحة الإصدار، نزّل الملف <b>Lawha-2.0.0-portable.exe</b> من قائمة <b>Assets</b>.</sub>

</div>

> **يعمل دون اتصال بالإنترنت بالكامل. بياناتك لا تغادر جهازك أبداً.**

## ماذا تفعل «لوحة»؟

أفلِت جدول البيانات على «لوحة» فتبني لك لوحة معلومات على طريقة Power BI: بطاقات أرقام مع التغيّر عن الفترة السابقة، واتجاهاً زمنياً، ومقارنات وقوائم لأعلى ١٠، وجدولاً وعوامل تصفية. انقر على أي عمود أو شريحة لتصفية بقية العناصر. رتّب اللوحة ونسّقها كما تريد، ثم حدّثها بملف الشهر التالي ويبقى التصميم كما هو.

- **اسأل بياناتك.** اكتب «أعلى 5 منتجات» أو «لماذا انخفضت المبيعات» لتحصل على جملة ورسم. تبيّن لك «لوحة» كيف فهمت السؤال، وتعمل بين اللغتين: أسئلة بالإنجليزية على جدول عربي والعكس. لا يوجد ذكاء اصطناعي سحابي وراءها، فالمطابقة تجري على جهازك.
- **أبرز ما في البيانات.** التغيّرات ومن وراءها، والأوائل، والفترات غير المعتادة، والأشهر والأيام القوية، والأعمدة التي تتحرك معاً. وكل نتيجة تفتح الرسم الذي جاءت منه.
- **نظرة إلى الأمام.** توقعات بنطاق مرجّح، مُختبرة على فتراتك السابقة، مع ذكر متوسط الخطأ.
- **عرض تقديمي.** اللوحة كشرائح مع تعليق على كل رسم، بلوحة المفاتيح أو بالسحب أو تلقائياً.
- **20 نوعاً من الرسوم**، منها سباق الأشرطة والتقويم الحراري والتدفق والشمسي والراداري والقمع والشلال.
- **العربية أولاً.** اتجاه من اليمين إلى اليسار، وعناوين عربية، والأرقام العربية المشرقية (٠١٢٣)، وأسماء الأشهر بالعربية، وجداول تجمع اللغتين.
- **جداول من الواقع.** صفوف عنوان، وعناوين مدمجة أو من صفين، وصفوف إجمالي، وأرقام مخزّنة نصاً، ووحدات ورموز عملات، وتواريخ مكتوبة نصاً، وصيغ ‎`.xlsx`‎ و‎`.xls`‎ و‎`.xlsm`‎ و‎`.csv`‎ و‎`.tsv`‎، حتى مئات الآلاف من الصفوف.
- **الخصوصية في الأساس.** كل شيء يعمل على جهازك. لا حساب ولا رفع ملفات ولا تتبّع.
- **مشاركة آمنة.** صدّر ملف HTML تفاعلياً للقراءة فقط، أو صورة PNG، أو PDF، أو التصميم بصيغة JSON.

## الهاتف والجهاز اللوحي

افتح **<https://ahmed-al-araimi.github.io/lawha/app/>** وأضفه إلى الشاشة الرئيسية: في Android اضغط **تثبيت «لوحة»** في الشاشة الأولى، وفي iPhone من Safari اضغط زر **المشاركة** ثم **إضافة إلى الشاشة الرئيسية**. بعد الزيارة الأولى يفتح دون إنترنت. وفي Android يمكنك أيضاً مشاركة ملف Excel من WhatsApp أو البريد أو الملفات إلى «لوحة» مباشرة. تُقرأ الملفات على الهاتف، ولا يُسمح للصفحة بالاتصال بأي موقع آخر، ولا يُرفع أي شيء.

## التنزيل

**Windows 10 و 11 (64 بت):** نزّل الملف [`Lawha-2.0.0-portable.exe`](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest/download/Lawha-2.0.0-portable.exe) (تجده في صفحة [الإصدار](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest) ضمن قائمة **Assets**) وانقر عليه نقراً مزدوجاً. إنه ملف واحد: لا تثبيت ولا أي برنامج إضافي. تظهر فوراً صورة صغيرة «لوحة · Lawha، جارٍ التشغيل…» أثناء فك الملفات (بضع ثوانٍ في التشغيل الأول)، فلا حاجة إلى النقر مرة ثانية.

يحمل اسم الملف رقم إصداره، وكل ما ورد في هذه الصفحة يتطلب الإصدار 2.0 أو أحدث.

**macOS أو Linux أو أي جهاز آخر:** نزّل الملف `Lawha-2.0.0.html` من [الإصدار نفسه](https://github.com/Ahmed-Al-Araimi/lawha/releases/latest) وافتحه في أي متصفح حديث (Chrome أو Edge أو Firefox أو Safari). التطبيق كله في هذا الملف، ويعمل دون اتصال أيضاً.

أما بقية ملفات الإصدار فهي للتطبيق نفسه: يقرأ برنامج التحديث الملف `latest.json`، ويتيح لك الملف `Lawha-2.0.0-portable.exe.sha256` التحقق من سلامة التنزيل (يجب أن يطبع الأمر `Get-FileHash Lawha-2.0.0-portable.exe` في PowerShell القيمة نفسها).

### التنزيل الأول: ثلاثة تنبيهات قد تظهر لك

«لوحة» غير موقَّعة رقمياً بعد (شهادة التوقيع اشتراك سنوي مدفوع)، لذلك لا يعرفها Windows ولا المتصفح بعد. على جهاز جديد:

1. **المتصفح** قد يقول إن الملف «لا يتم تنزيله بشكل شائع». في Edge: مرّر المؤشر على التنزيل، وانقر قائمة **…**، ثم «الاحتفاظ»، ثم «إظهار المزيد»، ثم «الاحتفاظ على أي حال». وفي Chrome: «الاحتفاظ» (أو «تنزيل الملف المشبوه»).
2. **Windows SmartScreen** قد يعرض نافذة زرقاء بعنوان «قام Windows بحماية الكمبيوتر». انقر الرابط الصغير «مزيد من المعلومات» تحت الرسالة (وهو نص وليس زراً)، ثم زر «تشغيل على أي حال». يتذكّر Windows اختيارك لهذا الملف. وفي Windows باللغة الإنجليزية تظهر الكلمات بالإنجليزية: **More info** ثم **Run anyway**، وعنوان النافذة *Windows protected your PC*. وقد تختلف صياغة العنوان قليلاً بين إصدارات Windows.
3. **التحكم الذكي في التطبيقات** (Smart App Control، في بعض أجهزة Windows 11): إذا قال Windows إنه حظر تطبيقاً قد يكون غير آمن ولم يعرض أي طريقة للتشغيل، فلا يمكن تشغيل الملف على هذا الجهاز حتى يُوقَّع رقمياً. استخدم بدلاً منه الملف `Lawha-2.0.0.html` في متصفحك: إنه التطبيق نفسه، ويعمل دون اتصال بالإنترنت بالكامل أيضاً.

## وضعا التشغيل: دون اتصال أو متصل

يسألك تطبيق Windows عند بدء التشغيل عن الوضع المطلوب. فعّل **تذكّر اختياري** لتجاوز السؤال في المرات القادمة. وللاختيار من جديد لاحقاً افتح **حول «لوحة» ← تغيير وضع التشغيل** (أو قائمة **لوحة**)، أو اضغط مع الاستمرار على **Shift** منذ النقر المزدوج حتى تظهر نافذة البدء.

<img src="tests/screens/desktop-mode-ar.png" alt="نافذة اختيار وضع التشغيل: دون اتصال (موصى به) أو متصل" width="720">

| | **دون اتصال** (الافتراضي والموصى به) | **متصل** |
|---|---|---|
| النسخة المستخدمة | النسخة المضمّنة في التطبيق | أحدث نسخة ويب من GitHub Pages (أو النسخة المضمّنة إذا لم تستجب خلال ٦ ثوانٍ) |
| استخدام الإنترنت | لا شيء إطلاقاً: كل طلب شبكة محظور (ومنه WebRTC والاستعلام عن أسماء النطاقات واكتشاف الوكيل تلقائياً) | GitHub فقط: صفحة «لوحة» ومعلومات الإصدار وتنزيل التحديث |
| تحديث التطبيق | لا يُبحث عن تحديثات | عند التشغيل ومن **حول «لوحة» ← البحث عن تحديثات** |
| ملفاتك | تُعالج على هذا الجهاز فقط | تُعالج على هذا الجهاز فقط، والصفحة نفسها لا تستطيع الوصول إلى الإنترنت |

في الوضعين لا تغادر بياناتك جهازك أبداً. وإذا تعذّر الوصول إلى الإنترنت في الوضع المتصل تخبرك «لوحة» بذلك (بالعربية والإنجليزية) وتستخدم النسخة المدمجة في التطبيق.

تُحفظ الإعدادات واللوحات والسجل في `%APPDATA%\Lawha`، ويشترك فيها الوضعان.

### التحديث التلقائي (في الوضع المتصل)

عند صدور إصدار أحدث تستأذنك «لوحة» قبل أي خطوة. إذا وافقت، تنزّل الملف الجديد من إصدارات هذا المستودع وتتحقق منه مقابل الملف `latest.json` المنشور مع الإصدار، والذي يجب أن يحمل التوقيع الرقمي لشركة AI Vision (Ed25519): أي تحديث غير موقَّع بمفتاح AI Vision يُتجاهل حتى لو ظهر على GitHub. ويجب أن يطابق الحجم وبصمة SHA-256 أيضاً. بعدها تستبدل الملف القديم (مع الاحتفاظ بنسخة ‎`.old`‎) وتعيد التشغيل. وإذا لم يعمل الإصدار الجديد بشكل صحيح خلال ٩٠ ثانية، يُعاد الإصدار السابق تلقائياً ولا يُعرض ذلك التحديث مرة أخرى. ويُتحقق بالطريقة نفسها من نسخة الويب التي يحمّلها الوضع المتصل (ملف `pages.json` موقَّع)، فلا تُستخدم أبداً نسخة أقدم أو غير موثَّقة.

## طريقة الاستخدام

1. **افتح «لوحة»**: تطبيق Windows، أو الملف `Lawha-2.0.0.html` في متصفحك.
2. **أفلِت ملفك** على النافذة أو اضغط **اختيار ملف**. ليس لديك ملف الآن؟ جرّب إحدى البيانات النموذجية المضمّنة. وفي Windows يمكنك أيضاً النقر بزر الفأرة الأيمن على ملف Excel ← **فتح باستخدام** ← **اختيار تطبيق آخر** ← **اختيار تطبيق على الكمبيوتر**، ثم اختيار ملف «لوحة» (exe). لا تسجّل «لوحة» نفسها في Windows، لذلك لا تظهر في القائمة في المرة الأولى. أبقِ اسم الملف ومجلده كما هما بعد التحديث ليستمر ذلك في العمل.
3. **استكشف.** انقر على عمود أو شريحة لتصفية بقية العناصر (Ctrl مع النقر لاختيار أكثر من قيمة). استخدم شريط التصفية في الأعلى، و**مسح التصفية** يعيد كل شيء. اللغة والمظهر الفاتح أو الداكن والألوان وشكل الأرقام في الشريط العلوي.
4. **اسأل.** اضغط **/** (أو الزر الدائري في الهاتف) واكتب سؤالك. **إضافة إلى اللوحة** تحتفظ بالإجابة، و**تصفية اللوحة بهذا** تطبّق شروطها. ومن قائمة أي بطاقة رقم، يقسّم **تفسير التغيّر** آخر تغيّر إلى أجزائه.
5. **عدّل.** اضغط **تعديل** لسحب البطاقات، وتغيير حجمها من الزاوية، و**إضافة عنصر**، أو لتغيير نوع البطاقة وحقولها وطريقة التجميع والترتيب والعنوان. التراجع والإعادة بـ Ctrl+Z و Ctrl+Y. إن كان صف العناوين أو الورقة أو نوع عمود غير صحيح فافتح **البيانات**.
6. **حدّث البيانات.** في الشهر التالي اضغط **تحديث البيانات** واختر الملف الجديد (أو أفلِته على اللوحة). يبقى التصميم ويُعاد ربطه بأسماء الأعمدة، وإذا اختفى عمود تنبّهك البطاقات المتأثرة وتقترح بديلاً.
7. **صدّر وشارك.** من **تصدير**: ملف HTML تفاعلي مستقل يمكن إرساله بالبريد، أو صورة PNG، أو طباعة / PDF، أو التصميم بصيغة JSON لاستخدامه مع ملف آخر.

تُحفظ لوحاتك على هذا الجهاز، فإذا أعدت فتح «لوحة» أكملت من حيث توقفت.

## البناء من المصدر

يتطلب Node.js 20 أو أحدث، و Microsoft Edge لاختبارات المتصفح ولرسم الأيقونة. شغّل الأوامر من PowerShell أو cmd في Windows (لا من Git Bash).

<div dir="ltr">

```
npm install
npm run samples      # إعادة توليد الملفات النموذجية في samples/
npm test             # اختبارات القراءة ومحرك الاستعلام والبناء التلقائي والتنسيق
npm run build        # dist/Lawha.html: التطبيق كله في ملف واحد
npm run e2e          # يشغّل dist/Lawha.html في Edge دون واجهة ودون شبكة
npm run dist:exe     # ملف exe و latest.json الموقَّع و .sha256 و Lawha-<version>.html في release/، ويحدّث docs/
npm run test:all     # كل ما سبق مع اختبار تطبيق Windows المبني من البداية إلى النهاية
```

</div>

لنشر إصدار من Windows بأمر واحد: `npm run release`. ويدوياً: عدّل `version` في `package.json`، وأضف ملاحظاته إلى `scripts/release-notes.json`، وشغّل `npm run test:all`، ثم احفظ التغييرات (ومنها `docs/index.html` الذي تعرضه GitHub Pages للوضع المتصل)، وأنشئ إصداراً على GitHub بالوسم `v<version>` نصّه `release/RELEASE_NOTES.md` ويضم الملفات الأربعة من `release/`: ملف exe و`latest.json` و`.sha256` و`Lawha-<version>.html`. يوقّع الأمر `npm run dist:exe` الملفين `latest.json` و`docs/pages.json` بمفتاح الإصدار (في `private/release-signing/` أو الملف المحدد في `LAWHA_SIGNING_KEY`): احفظ هذا المفتاح خارج الإنترنت مع نسخة احتياطية، ولا ترفعه إلى أي مكان أبداً. تفاصيل بنية المصدر في [AGENTS.md](AGENTS.md).

حدود معروفة: الجداول العريضة التي تكون فيها الأشهر أعمدة تُقرأ كما هي، والتواريخ الهجرية الكاملة تبقى نصاً (عمود السنة الهجرية يحافظ على ترتيبه)، والتاريخ الذي يحتمل يوم/شهر أو شهر/يوم يُقرأ يوم/شهر مع تنبيه في **البيانات**.

## الإشادة والترخيص

**«لوحة»** من **AI Vision**. إعداد: **أحمد العريمي — خبير الذكاء الاصطناعي والأمن السيبراني**.

صدر بموجب [ترخيص MIT](LICENSE)، © 2026 Ahmed Al Araimi · AI Vision. تتضمّن «لوحة» مكتبة SheetJS (Apache-2.0) ومكتبة Apache ECharts (Apache-2.0) وخطي IBM Plex Sans Arabic و Reem Kufi (SIL Open Font License 1.1)، ويعتمد تطبيق Windows على Electron (MIT). التفاصيل في [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

</div>
