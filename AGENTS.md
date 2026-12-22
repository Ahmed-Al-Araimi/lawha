# Lawha (لوحة) — Excel Dashboard Studio

Offline tool: drop any Excel/CSV file (Arabic or English) and get an interactive,
Power BI-style dashboard. Ships as ONE file, `dist/Lawha.html`, that runs by
double-click in any modern browser on any PC. No server, no install, no network.

## Hard rules

1. **Fully offline, file:// safe.** No CDN, no fetch of remote URLs, no ES modules
   (`import`/`export`), no web workers loaded from files.
   Everything is inlined by `scripts/build.mjs`. The one exception is the hosted copy `docs/app/` (`scripts/build-app.mjs`),
   which adds a manifest, icons, a strict CSP and a service worker (`scripts/app/sw.js`) around the same page; the page itself
   must keep working without any of them (`app.mobile.hosted()` guards every use).
2. **Plain browser JS** (ES2020). Every source file is an IIFE that attaches to
   the single global namespace `XD`:
   `(function (XD) { 'use strict'; ... })(globalThis.XD = globalThis.XD || {});`
   Never touch another module's namespace at load time, only inside functions
   (load order between modules is not guaranteed; `src/ui/app.js` loads last).
3. `src/core/**` must not touch `window`/`document` — it runs in Node for tests.
   It may use the global `XLSX` (SheetJS) only.
4. Arabic is first-class: RTL layout, Arabic-Indic digits (٠-٩ and ۰-۹), Arabic
   decimal/thousands separators (٫ ٬), Arabic headers, mixed-language sheets.
5. The user's data never leaves the machine. Never `innerHTML` unescaped cell text.
6. Build: `npm run build`. Tests: `npm test`. Samples: `npm run samples`. Everything, exe included: `npm run test:all`. End to end: `npm run e2e`
   (headless Edge against `dist/Lawha.html`, screenshots in `tests/screens/`; launch it from PowerShell or cmd,
   headless Edge exits at once when started from Git Bash).
7. `src/viz/*.js` keeps invisible characters as backslash-u escapes; run `node scripts/viz-escape.mjs` after editing them.

## File ownership

| Area | Files | Namespace |
|---|---|---|
| Core data | `src/core/*.js`, `tests/*.test.js` (`smart.test.js` covers forecast, insights, ask and visual filters; `viz-util.test.js` covers the pure helpers in `src/viz/10-util.js`), `tests/index.js` (loads every test file; `node --test tests/` needs it), `scripts/make-samples.mjs`, `samples/*` | `XD.parse`, `XD.engine`, `XD.autodash`, `XD.format`, `XD.forecast`, `XD.insights`, `XD.ask` |
| Visuals | `src/viz/*.js` | `XD.viz` |
| App shell | `src/ui/index.html`, `src/ui/*.css`, `src/ui/*.js`, `assets/icon.svg` | `XD.i18n`, `XD.app`, `XD.store`, `XD.exporter`, `XD.version` |
| Phone app | `scripts/build-app.mjs`, `scripts/app/sw.js`, `assets/app/*` (icons, `--icons` redraws them), `docs/app/` (generated), `tests/phone.e2e.mjs` | `XD.app.mobile` |
| Build | `scripts/build.mjs` (also runs a self-check of digits, labels, palettes and i18n keys), `scripts/viz-escape.mjs` | — |
| Desktop exe | `desktop/*` (Electron main process, preloads, start-mode window, updater, signing), `package.json` (`build` config for electron-builder), `assets/*` except `assets/icon.svg` (`assets/icon-small.svg` included), `scripts/dist-exe.mjs`, `scripts/desktop-prepare.mjs`, `scripts/desktop-icon.mjs`, `scripts/release-notes.json`, `scripts/test-all.mjs`, `build/` (generated; only `build/icon.ico` and `build/splash.bmp` are versioned), `private/` (the release signing key; never committed), `scripts/release.mjs` (one-command release, Windows), `docs/` (generated GitHub Pages site), `tests/desktop.e2e.mjs` | `window.lawhaHost` |
| Repository | `README.md` (public GitHub landing page, English then Arabic), `LICENSE` (MIT), `THIRD-PARTY-NOTICES.md`, `.gitignore`, `release/RELEASE_NOTES.md` (body of the GitHub release) | — |
| End to end | `tests/e2e.mjs`, `tests/screens/*` (the run's browser profile and downloads go to `tests/tmp/`, which it removes when it ends; keep throwaway scripts there too and delete them) | — |

`src/ui/index.html` must contain these four placeholders, which the build fills:
`/*__FONTS__*/` and `/*__CSS__*/` inside one `<style>`, `<!--__VENDOR__-->`
(defines globals `XLSX`, `echarts`) and `<!--__APP__-->` just before `</body>`.
The embedded font families are `"IBM Plex Sans Arabic"` (400/500/600/700, Latin + Arabic, all text and figures) and `"Reem Kufi"`
(600, product name and large titles only: `--display`).

## Contract

This section describes the code as it is. When you change an interface, change it here too.

### Table (output of parsing)

```js
Table = {
  name: 'Sheet1',            // sheet name
  columns: Column[],
  rows: any[][],             // rows[r][c]; number | string | null. Dates are epoch-ms numbers (UTC midnight for date-only)
  headerRow: 0,              // 0-based index of the last header row in the sheet; -1 when no header was found
  headerRows: 1,             // how many sheet rows were joined into the header (2 for a two-row header)
  lang: 'ar' | 'en',
  weekStart: 0 | 1,          // first weekday for the week grain: Sunday for Arabic tables, Monday for English
  warnings: string[],        // i18n keys: warn.titleRows, warn.totalsExcluded, warn.blankRows, warn.footerRows,
                             // warn.repeatedHeader, warn.multiHeader, warn.noHeader, warn.duplicateColumns, warn.unnamedColumns,
                             // warn.invalidValues, warn.ambiguousDates, warn.derivedPeriod, warn.headerOverride, warn.empty,
                             // warn.mergedSpellings, warn.filledDown, warn.otherTable, warn.groupRows, warn.keptAsText,
                             // warn.numericDate, warn.mixedDateOrder, warn.mixedCurrency, warn.unitStripped,
                             // warn.decimalComma, warn.ambiguousNumbers  (every key has en + ar text in src/ui/i18n.js,
                             // and XD.parse.warningText words any of them as a fallback)
  warningDetails: [{ key, params }]   // same warnings with counts / column names for the message
}
Column = {
  name: 'المبيعات',           // header text, trimmed, unique within table (dupes get " (2)")
  type: 'number' | 'date' | 'category' | 'text',
  role: 'measure' | 'dimension' | 'time' | 'id' | 'text',
  distinct: 12, nulls: 0,
  min, max, sum,             // number/date columns
  format: { kind: 'number' | 'currency' | 'percent' | 'integer' | 'date' | 'text', decimals: 0, symbol: '', grouping?: false },
                             // units use kind 'currency' with the unit as symbol: 'h' / 'min' (durations, summable), 'kg', ...
  lang: 'ar' | 'en',         // dominant script of header + values
  grain?: 'year' | 'quarter' | 'month',   // year-only / year-month columns
  order?: string[],          // calendar order for month / weekday name columns, and Hijri years (an ordered category)
  derived?: true             // e.g. the "Period" / "الفترة" date built from separate Year and Month columns, or the
                             // "Group" / "المجموعة" column made from group-title rows (warn.groupRows)
}
```
Percent values are stored as fractions ("12%" is 0.12). Id columns print without thousands separators.
Spelling variants of one member (case, spaces, tatweel, diacritics, Persian letters, alef / ta marbuta forms) are merged
and shown in their most frequent spelling. Elapsed times ([h]:mm cells, or "7:30" under an hours / duration header) become
hours; clock times stay categories sorted by the clock.

### XD.parse

```js
XD.parse.readWorkbook(arrayBuffer | Uint8Array, fileName)
  -> { fileName, kind: 'workbook' | 'text', sheets: [{ name, rowCount, colCount, hidden, rtl }], _wb, encoding?, delimiter? }
XD.parse.sheetToTable(workbook, sheetName, opts?) -> Table
  // opts: { headerRow?: number, types?: { [column]: type }, roles?: { [column]: role } }  (types/roles: the column override panel)
XD.parse.tableFromRows(aoa, name, opts?) -> Table      // no workbook needed
XD.parse.normalizeDigits(str) -> str     // Arabic-Indic/Persian digits and separators -> ASCII
XD.parse.detectLang(table) -> 'ar' | 'en'
XD.parse.bestSheet(workbook), headerSignature(table), normName(s), warningText(keyOrDetail, lang),
XD.parse.parseNumber(s), parseDate(s, 'dmy' | 'mdy'), serialToMs(v, date1904), decodeText(bytes), sniffDelimiter(text), parseCSV(text, delim)
```
Copes with: title rows above the header, merged / two-row headers, blank rows and columns, totals rows
("Total", "الإجمالي", "المجموع": excluded and reported), numbers stored as text ("1,200.50", "١٢٠٠", "12%",
"ر.ع 500"), Excel serial dates, text dates (dd/mm/yyyy, yyyy-mm-dd, Arabic month names),
.xlsx/.xls/.xlsm/.csv/.tsv (CSV in UTF-8, Windows-1256 or Windows-1252), 200k rows.
Not handled: unpivoting wide crosstabs, full Hijri dates (stay text; a Hijri year column is an ordered category);
fully ambiguous dd/mm vs mm/dd reads as dd/mm with a warning. Engine: sum / avg / median of a non-numeric column is null
(never a row count); an unknown field name is treated as absent, never thrown on.

### XD.engine

```js
model = XD.engine.createModel(table)         // columns are encoded lazily on first use; model.prepare(names?) forces it
model.table, model.rowCount, model.lang, model.column(name)
model.setFilter(key, filter)   // { field, kind: 'in', values: [] } | { field, kind: 'range', min, max, maxExclusive? }
                               // 'in' values may be raw values, date buckets { min, max } (half-open) or the Others key
                               // { other: true, except: [...] }. An empty 'in' list clears the filter.
model.setFilters(map)          // several at once, one change event
model.clearFilter(key); model.clearAll(); model.getFilters() -> { [key]: filter }
model.onChange(cb) -> unsubscribe            // fired after any filter change
model.query(visual, opts?) -> Result
  // opts: { ignoreKeys?: string[], lang, digits, maxCategories (2000), maxSeries (12; 50 for matrix), fillGaps,
  //         limit (200), offset, sort: { column, dir }, maxPoints (2000) }
model.distinctValues(field, opts?) -> [{ value, count, label }]   // opts: { ignoreKeys, limit, search, includeZero, lang, digits }
model.fieldRange(field, opts?) -> { min, max, fullMin, fullMax }
model.filteredRowCount() -> number
XD.engine.measureLabel(measure, lang), autoGrain(minMs, maxMs), aggregations, grains

Result = {
  categories: string[],                      // formatted dimension labels (date buckets already labelled)
  keys: any[],                               // raw value per category, usable in an 'in' filter; null = blank member
  series: [{ name, field, agg, data: number[], format, key? }],
  total: number[],                           // per measure, over all filtered rows (for KPI cards)
  formats[], measureLabels[], dimension: { field, type, grain }, seriesField, grain, rowCount, truncated, othersCount,
  rowTotals?, colTotals?,                    // with a series dimension (the matrix shape)
  // table visual: raw rows, or one row per member when visual.dimension is set
  rows?, columns?, columnInfo?, rowKeys?, totalRows?, offset?, limit?, summarised?,
  // scatter: points?, pointCount?, sampled?
}
```
Aggregations: `sum | avg | count | distinct | min | max | median`.
Date grains: `year | quarter | month | week | day` (`auto` picks by span). Empty periods inside a time axis are filled.
`topN` keeps the N largest and folds the rest into an "Other"/"أخرى" bucket when `others: true` (ignored for date dimensions).
No dimension gives one category ('All' / 'الكل', key null). Blank members are '(Blank)' / '(فارغ)'.

### Dashboard spec (what is saved, exported, and re-applied to refreshed data)

```js
Dashboard = {
  version: 1, title, lang: 'ar' | 'en', theme: 'light' | 'dark', palette: 'muscat' (new dashboards) | 'default' | 'oasis' | 'sunset' | 'jewel' | 'slate' | 'vivid',
  sheet: 'Sheet1',
  pages: [{ id, name, visuals: Visual[] }],
  slicers: [{ id, field, kind: 'list' | 'dropdown' | 'dateRange' | 'numberRange' }]
}
Visual = {
  id, type: 'kpi' | 'bar' | 'column' | 'line' | 'area' | 'pie' | 'donut' | 'scatter' | 'treemap' | 'table' | 'matrix' | 'combo' | 'gauge'
        | 'heatmap' | 'radar' | 'funnel' | 'waterfall' | 'sunburst' | 'sankey' | 'race',
  title,                       // '' = auto title from fields (XD.autodash.titleFor)
  dimension: 'Region' | null,  // column NAME (specs bind by name so a new file with the same headers just works)
  dateGrain: 'auto' | 'year' | 'quarter' | 'month' | 'week' | 'day' | null,
  series: 'Category' | null,   // optional second dimension (stacked/grouped/legend); seriesGrain? when it is a date
  measures: [{ field: 'Sales' | '*', agg: 'sum', label? }],   // field '*' + agg 'count' = row count
  sort: { by: 'value' | 'label', dir: 'asc' | 'desc' }, topN: 10 | null, others: true,
  stacked: false, showLabels: false,
  filters?: Filter[],          // apply to this visual only, on top of the dashboard's; part of its fields (rebind, missing)
  forecast?: 6,                // line / area, one measure over a date: periods to look ahead (XD.forecast)
  highlight?: true,            // kpi: painted in the brand colour (app.heroTokens)
  cumulative?: false,          // race: each period alone instead of running totals
  layout: { x, y, w, h },      // 12-column grid units
  missing?: string[],          // fields that vanished in the last data update; the shell shows "pick a replacement"
  // optional per type: table { columns?, tableSort?, pageSize?, dataBars? }, matrix { heat?, totals? },
  // gauge { target?, min?, max? }, kpi { invertDelta?, showLabel? }
}
```
```js
XD.autodash.build(table, { lang?, title?, theme?, palette? }) -> Dashboard   // KPI cards, trend, breakdowns, table, slicers; explicit titles
  // KPI cards: up to 4 in one row; 5 wrap as 3 + 2. With a date column each card also gets
  //   { dimension: <date column>, dateGrain: 'month' (or the column's year / quarter grain), sort: label asc }:
  //   the headline is still result.total, the series feeds the sparkline and "vs previous" (no series on a
  //   one-row-per-person sheet or a birth / expiry date).
  // One row per person (an id that never repeats, and no sales-like measure): charts count rows ("people by
  //   department") and the numbers are averaged; nothing adds salaries up by hire month.
  // Breakdowns skip a dimension whose members all come out within 3% of each other (unless it is the only one).
  // Ranked lists longer than 1.5 x topN drop the "Other" bar (others: false) and say "(top N)" in the title;
  //   the longest dimension nobody else charts gets a top-10 bar. A measure with negative values is never a donut.
XD.autodash.rebind(dashboard, table) -> { dashboard, missing: string[], typeChanged: string[] }
  // exact name, then normalised name (case, spacing, Arabic letter variants), rewritten to the table's spelling.
  // Nothing is thrown away: a field that is not there keeps its name, the visual gets visual.missing = [names], and
  // it works again when the column comes back; slicers are kept. Aggregations are never changed: a measure whose
  // column stopped being numeric is listed in typeChanged. Input is not mutated. (The shell's own XD.app.data.rebind
  // follows the same rules and adds { lost, fit }.)
XD.autodash.titleFor(visual, lang), defaultVisual(table, type, lang), place(visuals, w, h)
  // titleFor appends " (top N)" / " (أعلى N)" when topN is set and others is false
XD.format.number(v, column.format, lang, opts?) ; XD.format.compact(v, lang, opts?) ; XD.format.date(ms, grain, lang, opts?)
  // opts: 'latn' | 'arab' | { digits }. compact also takes { format } (keeps currency / percent) and { precise: true }
  // (three significant digits: 1.05M). Also: percent, currency, value(v, column, lang), isoDate, localizeDigits, XD.format.digits.
```

### XD.forecast, XD.insights, XD.ask (pure, bilingual, no network, no language model)

```js
XD.forecast.run(series, { horizon, season }) -> null | { values, lo, hi, method: 'level' | 'trend' | 'season', error, sigma, n }
  // three smoothing models compete on held-back periods; lo..hi should hold about 8 times in 10; error = typical miss (share)
XD.forecast.season(grain), nextBuckets(lastKey, grain, count)
XD.autodash.profile(table) -> { n, measures, dims, cal, time, entity, primary }   // "the" measure; shared by all of these
XD.insights.build(model, { lang, digits, limit }) -> [{ id, kind, tone, score, title, text, visual }]   // follows the filters
  // kinds: change, mover, trend, odd, peak, next, leader, pareto, month, weekday, relation, gaps. A pattern needs a guard
  // against noise (see the thresholds); every sentence must be checkable from its visual.
XD.insights.explain(model, visual, opts) -> null | { measure, from, to, delta, pct, t0, t1, format, grain, dims: [{ field, items }] }
XD.insights.steps(explained, dimIndex, lang, max) -> a waterfall Result (result.steps: 'total' | 'delta')
XD.ask.parse(question, model, { lang }) -> { ok, intent: 'chart' | 'why' | 'insights', visual, understood, unused, reason }
XD.ask.run(...) -> parse + { result, answer, empty? };  XD.ask.answer(visual, model, opts);  XD.ask.suggest(model, lang);  XD.ask.describe(filter, model, lang)
  // Words -> longest column / value match -> bilingual idea lines (IDEAS) -> one-slip typos. New vocabulary goes in IDEAS / STOP.
```
Names from the sheet are wrapped in U+2068..U+2069 inside sentences, so they never reorder the other script.

### XD.viz

```js
handle = XD.viz.render(container, visual, result, ctx)   // idempotent: call again to update the same container
handle.resize(); handle.dispose(); handle.toPNG() -> dataURL | null (null for kpi/table/matrix/empty); handle.getChart()
ctx = {
  lang, dir, theme, digits,              // 'ar'|'en', 'rtl'|'ltr', 'light'|'dark', 'latn'|'arab'
  palette: string[],                     // resolved colours for the current theme
  tokens: { bg, surface, surface2, text, muted, grid, border, accent, positive, negative, fontFamily, frame, rule },
  selected: any[] | null,                // keys currently cross-filtered FROM this visual (highlight them, dim the rest)
  onSelect(keys | null),                 // user clicked a mark (ctrl/cmd-click = multi); null clears
  format: XD.format, t(key, vars),       // i18n lookup; viz has Arabic/English fallbacks for its own keys
  table, columns,                        // current Table / its columns (column formats)
  queryTable({ sort: { column, dir }, offset, limit }) -> Result   // full-data sort / paging for a table that shows one page
  kpi: { fontSize } | null               // the shell hands every KPI card of a row the smallest figure size (handle.kpiFit())
}
XD.viz.types -> [{ type, labelKey, label: { en, ar }, icon, group, dom, needs: { dimension, measures: [min,max], series }, optional: { dimension, series } }]
XD.viz.palettes -> { name: { light: [8], dark: [8] } }
XD.viz.get(container), dispose(container), typeMap, paletteFor(name, theme), i18nKeys, i18nFallback
```
Charts use ECharts (global `echarts`), canvas renderer. KPI, table and matrix are DOM. Slicers are rendered by the app
shell, not by XD.viz. RTL: category axis reads right to left, value axis on the right for horizontal bars, legends start
from the right; numbers stay in Western digits unless `ctx.digits` is 'arab'. Long category lists scroll inside the card
(a slim slider) instead of shrinking the bars; time axes keep flat labels and drop some rather than tilting.
The shell loads `app.TABLE_PAGE` (1000) table rows per card; a header sort goes through `ctx.queryTable` so it sorts
the whole filtered data.
i18n keys viz calls: `empty.noData, viz.total, viz.other, viz.blank, viz.share, viz.more, viz.error, viz.target,
viz.ofTarget, viz.rows, viz.showingFirst, viz.sortBy, kpi.vsPrevious` (all defined in `src/ui/i18n.js`).

### App shell (XD.app, XD.i18n, XD.store, XD.exporter)

XD.app is split across `app.js` (state, history, boot), `dom.js`, `data.js`, `workspace.js`, `grid.js`, `slicers.js`,
`panels.js`, `landing.js`, `samples.js`, `brand.js`. The whole UI is built from JS into `<div id="app">`.

- 2.0 modules: `ask.js` (`app.ask`, key `/` or Ctrl+K), `insights.js` (`app.insights`, strip above the grid + `explain`), `present.js`
  (`app.present`), `mobile.js` (`app.mobile`: bottom bar, filter sheet, share menu, install, shared files), `hero.js` (landing mosaic).
  Phone = `app.dom.phone()` = the media query at the top of `80-phone.css` (keep both equal); there popovers and dialogs are bottom sheets.
- Landing: drop zone + file picker + four built-in samples (bilingual, generated in JS) + recent dashboards.
- Multi-sheet picker; header-row override; column type / role override panel (*Data*). Overrides are re-parsed by
  `sheetToTable(..., { types, roles })`; an exported standalone copy (no workbook) converts values in the shell.
- Auto-built dashboard, then **edit mode**: add/remove/duplicate visuals, change type/fields/aggregation/sort/topN/title,
  drag to move, drag corner to resize on the 12-col grid, pages (tabs), undo/redo (Ctrl+Z / Ctrl+Y).
- Cross-filtering between visuals (filter key `v:<visualId>`, `result.keys` passed straight through), slicer bar
  (`s:<slicerId>`), "clear filters", filtered-row count. A visual ignores its own cross-filter (`ignoreKeys`).
- **Update data**: "Update data" re-reads the same file via the File System Access API when a handle exists
  (Chrome/Edge), otherwise re-pick/drop a file. The dashboard is re-applied by column name (`XD.app.data.rebind`, same
  rules as `XD.autodash.rebind`): nothing is dropped, missing fields are listed in a toast with "Match columns", the
  affected cards show "pick a replacement", a column that stopped holding numbers gets a warning, and design changes
  made by the update go into undo history (the previous data itself is not restored). A file that has less than half of the columns the design uses asks first ("Use it anyway" / "Keep the
  current data"); a reused design can be replaced with a fresh one ("Start fresh").
  Files that are not tables (PDF or picture under a spreadsheet name, binary noise, plain prose, empty) are refused
  with a dialog (`error.fileContent` / `error.fileType` / `error.notTable` / `error.emptyFile`); never a crash.
- Titles: a visual title the app wrote follows its fields (an edit in the properties panel turns it back into an
  automatic title); a title the user typed is kept.
- Persistence: dashboard spec per (fileName + sheet + header signature) in localStorage; last dataset in IndexedDB
  (database `lawha`) so reopening restores the session. All storage is wrapped in try/catch. `app.persist()` is debounced
  (700 ms; a newly opened file is saved at once); `app.persist.flush()` returns the save's promise and `XD.app.flushNow()`
  -> Promise<boolean> settles once IndexedDB has committed (the desktop host awaits it before closing or updating).
- Export (`XD.exporter`): standalone read-only dashboard HTML (`buildHTML` / `downloadHTML`; data + spec embedded in
  `<script type="application/json" id="xd-embedded">`, still interactive and offline), PNG of the page or one card
  (`composePNG`), print/PDF stylesheet, spec JSON import/export. `app.dom.download(blob, name)` -> Promise<{ state:
  'completed' | 'cancelled' | 'interrupted' | 'unknown', file?, folder? }> ('unknown' in a browser; the desktop host reports the
  Save dialog's outcome through `lawhaHost.onDownload`); `XD.exporter.reportSaved(outcome, name, browserText)` words it
  (`export.savedTo` with the folder, nothing for a cancelled dialog).
- UI language toggle AR/EN (auto-picked from the data until the user chooses), light/dark theme (follows the OS until
  chosen), palettes, Western or Arabic-Indic numerals.
- i18n: `XD.i18n.t(key, vars)`, plural forms `key_one/_two/_few/_many/_other` chosen by `vars.count` (or numeric `vars.n`).
- Keyboard accessible, visible focus, `prefers-reduced-motion` respected.

### Branding and the desktop host (`src/ui/brand.js` = `XD.app.brand`, `src/ui/50-brand.css`)

Exact wording (i18n keys `brand.*`, `status.*`, `about.*`, `update.*`, `mode.error`, `app.windowTitle`; both tables complete):
product "Lawha" / "لوحة", company "AI Vision" (Latin script in Arabic text too), "Prepared by Ahmed Al Araimi — AI & Cybersecurity
Expert" / "إعداد: أحمد العريمي — خبير الذكاء الاصطناعي والأمن السيبراني", offline promise "Works 100% offline. Your data never leaves
this device." / "يعمل دون اتصال بالإنترنت بالكامل. بياناتك لا تغادر جهازك أبداً." Online mode of the exe does not claim to be offline:
`brand.online*` "Your data never leaves this computer" + "Online mode: connects only to GitHub, for the app and its updates." (`B.privacyKey()`
picks `offline` / `online`). Browser tab title "Lawha — AI Vision" (`app.windowTitle`; a dashboard is "<title> · Lawha — AI Vision"); the
exe's window title is "Lawha · لوحة — AI Vision" ("لوحة · Lawha — AI Vision" in Arabic). `<meta name="author" content="Ahmed Al Araimi">` and
`<meta name="lawha-build" content="<version>">` (written by scripts/build.mjs) in the app; the author meta in every standalone export too.
Copyright holder everywhere: "© 2026 Ahmed Al Araimi · AI Vision".

- Landing: offline badge (`.offline-badge`) under the drop zone, footer credit `.land-credit` ("Lawha by AI Vision · Prepared by …"),
  version and an About link. Top bars (landing and workspace): status pill `.status-pill` (Offline / Online, the tooltip explains it, a
  click opens About) and an About button `.btn--about` (info icon). About (`app.brand.about()`, `.dialog--about`): names in both
  scripts, version, company, author (with the line in the other language too), the offline promise, and, only inside the desktop host,
  the start mode and its buttons. Esc closes it and returns focus.
- Credit "Made with Lawha by AI Vision" / "أُنشئت باستخدام «لوحة» من AI Vision" (`brand.madeWith`): `.made-with` under the cards, shown
  in a shared (embedded) copy and on paper; `composePNG` draws it at the bottom edge of every PNG.
- Mark: `app.dom.markSVG(size, { bg, fg, accent })` / `app.dom.mark(size)`: two number tiles over three rising columns, the tallest in
  the accent. The same mark is the tab icon (a data: URI added at boot) and `assets/icon.svg` (1024 square app icon for the exe).
- `XD.version`: `window.lawhaHost.version` when the host gives one, otherwise `app.brand.DEFAULT_VERSION` (raise it with package.json).

`window.lawhaHost` is set by the desktop exe preload before the page scripts run. It is absent in a browser, where everything above
still works and About shows no desktop buttons. Every member is feature-detected and a throwing member is caught:

```js
lawhaHost.version            // string, e.g. '1.0.3'
lawhaHost.mode               // 'online' | 'offline' (anything else counts as offline)
lawhaHost.chooseMode()       // -> void | Promise<any>; shows the host's start-mode chooser. A rejection shows mode.error.
lawhaHost.checkForUpdates()  // -> void | Promise<{ status: 'latest' | 'available' | 'ready' | 'error', version?: string }>
                             //    offered only when mode === 'online'; the status picks the toast (update.latest / available / ready / error);
                             //    any other status (the exe's 'later', 'installing', ...) closes the "Checking for updates…" toast and shows
                             //    nothing more: the host has already reported it.
lawhaHost.onDownload(cb)     // cb({ state, name, file, folder }) when an export finished (Save dialog answered)
```
The page also offers a hook to the host:
```js
XD.app.openFile(arrayBuffer, fileName, { ask? }) -> Promise<boolean>   // src/ui/data.js
  // a file handed to the exe. Without ask it opens as a new dashboard; with ask (a second start of Lawha while a
  // dashboard is open) it asks "update this dashboard or open as new" like a dropped file, worded for an opened file
  // (update.askOpenText; a dropped file uses update.askText).
XD.app.flushNow() -> Promise<boolean>   // src/ui/app.js: the last edit is stored
```

### Desktop exe (`desktop/`, Electron)

`npm run dist:exe` = `npm run build` + `scripts/dist-exe.mjs`: ONE portable exe `release/Lawha-<version>-portable.exe` (x64, asar,
unsigned, fuses: no ELECTRON_RUN_AS_NODE / NODE_OPTIONS / --inspect, embedded asar integrity, app only from asar, checked after every
build) with the fresh `dist/Lawha.html` as an extra resource, plus `release/latest.json`
`{ version, exe, sha256, size, notes_en, notes_ar, sig }` (notes from `scripts/release-notes.json`), `release/<exe>.sha256` and
`release/Lawha-<version>.html` (the page for macOS / Linux browsers). It also copies the page to `docs/index.html` with a signed
`docs/pages.json` `{ version, sha256, size, sig }` (+ `docs/.nojekyll`): the GitHub Pages site (branch `main`, folder `/docs`) that Online
mode loads, so commit `docs/` with every release. The updater reads `latest.json` and the exe from the GitHub release
`Ahmed-Al-Araimi/lawha`: upload the four files of `release/` other than `RELEASE_NOTES.md`, which is the release body.
`build/icon.ico` is drawn from `assets/icon.svg` (16-24 px frames from `assets/icon-small.svg`) and `build/splash.bmp` (the launcher's
splash, `build.portable.splashImage`) by `scripts/desktop-icon.mjs` (`npm run desktop:icon`, or automatically when an input is newer;
`--icon` forces it). dist-exe patches electron-builder's portable launcher template for the duration of the build only: no splash when
`LAWHA_TEST_HIDDEN=1`, `LAWHA_LAUNCH_CWD` (the folder Lawha was started from), and the OriginalFilename / InternalName file properties.
`npm run desktop` runs it unpackaged.

- **Signing** (`desktop/signing.js`, Ed25519 over a canonical form with a kind label): `latest.json` and `docs/pages.json` must be signed by
  the release key whose public half is `RELEASE_PUBLIC_KEY` in `desktop/constants.js`. The private key is
  `private/release-signing/lawha-update-ed25519.pem` (git-ignored; or `LAWHA_SIGNING_KEY`), kept offline by the owner, never in GitHub.
  dist-exe refuses to build a release without it or with a key that does not match. Test builds use a throwaway key in
  `tests/tmp/test-signing/`.
- **Test builds**: `--test-build` (only with `--out tests/tmp/...`) writes `lawhaTestBuild: true` and the test public key into the packaged
  package.json. Only a test build (or `electron .`) honours the test hooks: `LAWHA_UPDATE_API`, `LAWHA_PAGES_URL` (loopback only),
  `LAWHA_TEST_AUTOCONFIRM` (`update` / `later` / `skip`), `LAWHA_TEST_DOWNLOAD_DIR`, `LAWHA_TEST_SAVE_AS` (exact path or `cancel`),
  `LAWHA_TEST_SHIFT=1` (with hidden), `LAWHA_TEST_HEALTH_SECONDS`, `LAWHA_TEST_BREAK_VERSION` (that version quits at start), the test key and
  the Chromium switches below. The release exe ignores and logs them; it honours only `LAWHA_TEST_HIDDEN=1` and, with it, `LAWHA_USER_DATA`.
- Start mode (`desktop/mode.html`, bilingual, OS language first): Offline (default) or Online, "remember my choice" in
  `%APPDATA%\Lawha\settings.json`; About → Change start mode, the menu, `--choose-mode`, `lawhaHost.chooseMode()` and Shift held at start
  (sampled every 100 ms for 1.6 s from the very start) ask again.
- The page is always served as `lawha://app/index.html` (so both modes share localStorage / IndexedDB in `%APPDATA%\Lawha`). Offline: the
  bundled copy. Online: the main process reads `https://ahmed-al-araimi.github.io/lawha/pages.json`, and uses `index.html` only when that is
  signed, not older than the bundled copy (`lawha-build` meta) and matches its SHA-256 and version; else the bundled copy (also when Pages
  takes > 6 s). Unreachable or unverified: a bilingual notice (page language first, 20 s, closable).
- Network (`desktop/policy.js`): the page's session never reaches the network in either mode (webRequest allows only `file: data: blob:
  devtools: chrome-extension: lawha:`, and its proxy is a dead fixed proxy on 127.0.0.1:9, loopback included, so WebRTC TCP / TURN goes
  nowhere). The main process reaches GitHub through its own in-memory session `lawha-net` (Online: system proxy, only
  `constants.ONLINE_PREFIXES`; Offline: nothing). Every webContents gets WebRTC policy `disable_non_proxied_udp`; the preloads (run in every
  frame) remove RTCPeerConnection & co. from the page's main world. Switches: `no-proxy-server` (no WPAD),
  `host-resolver-rules` (every name NOTFOUND except the GitHub hosts, loopback and the system proxy's own host), no background services.
  A release build drops `remote-debugging-*`, `proxy-*`, `host-resolver-rules`, `log-net-log`, `inspect`, `js-flags` and similar switches.
  Permissions: only `fileSystem`, only for `lawha://app`. Links: only `constants.externalUrl()` pages (the repo, its releases, one release
  tag; parsed, no query / fragment), and only when the main process asks; anything a page opens or navigates to is refused and logged.
- Updates (`desktop/updater.js`, Online only): GitHub `releases/latest`, asset `/^Lawha-(\d+\.\d+\.\d+)-portable\.exe$/` + `latest.json`
  (signed, size 50-400 MB, JSON capped at 1 MB), a bilingual dialog, free-space check, download with taskbar progress, size + SHA-256 check,
  the page saves (`XD.app.flushNow`), then `desktop/swap.js`: a hidden PowerShell helper (started with no path on the command line; it
  writes `started.flag` first) replaces the exe (keeps `.old`), starts it and waits up to 90 s for `updater/healthy-<version>`, which the new
  version writes when its first window has loaded. No marker (or the new version exited): it is stopped, moved to `.failed`, the previous exe
  is restored and restarted, and `updater/failed-<version>` makes that version skipped and reported. Logs: `%APPDATA%\Lawha\logs\main.log`.
- "Open with" / a file on the command line (relative paths resolved against `LAWHA_LAUNCH_CWD`, the exe folder, then the current folder; a
  missing file is logged and reported in both languages): once the page has booted and restored its last session, handed to
  `XD.app.openFile(arrayBuffer, fileName, { ask })` (`ask` is true for a file from a second start while Lawha is open), else
  `XD.app.data.open({ buffer, fileName }, 'new')` in a page without the hook.
- Closing: the window's first close waits (max 2 s) for `XD.app.flushNow()`; the page's `window.close()` is routed through the host.
- Menus and titles follow the page's language (role items labelled in strings.js); "Check for updates" only in Online mode; the menu's
  About opens the page's bilingual About (the native box is the fallback while the page is not loaded).
- Host API (preload, `contextBridge`): `lawhaHost = { version, mode, source: 'bundled' | 'online' | 'bundled-fallback', platform: 'win32',
  pendingFile, chooseMode(), checkForUpdates(), about(), takePendingFile(), onFile(cb), onDownload(cb), closeWindow() }`.
  `checkForUpdates()` resolves `{ status, detail, version? }`: `status` is `'latest'` / `'error'` (the page toasts them) or the updater's own
  outcome (`later`, `skipped`, `refused`, `installing`, `saved`, `release-page`, `offline`, ...) that a native dialog already reported.
- Tests: `npm run test:all` (PowerShell) builds everything (release exe, a test-build exe and a "newer" test-build exe) and runs every suite.
  By hand: `node scripts/dist-exe.mjs --skip-web --test-build --out tests/tmp/build-test`, `node scripts/dist-exe.mjs --skip-web --test-build
  --version 1.0.1 --out tests/tmp/build-next`, then `npm run e2e:desktop`. The desktop test covers the offline guarantees (net-log without
  DNS / WPAD, WebRTC egress in both modes, refused links, permissions), signed / tampered / older Pages, unsigned and tampered updates, a
  verified update with health handshake, a broken update rolled back, the Save dialog outcomes, closing right after an edit, relative paths,
  Shift, a "clean PC" (copies in `tests/tmp/clean/` and a folder with spaces and Arabic letters, bare environment), and that the RELEASE exe
  ignores `--remote-debugging-port`, Chromium proxy / resolver switches, every test variable and `ELECTRON_RUN_AS_NODE`.
  **Every launch of Electron or the exe by a test or an agent sets `LAWHA_TEST_HIDDEN=1`**: windows are created hidden (never shown or
  focused, outside the taskbar), the launcher shows no splash, native dialogs (safe "cancel" answer), menus and hand-offs to the browser /
  Explorer are logged instead, and screenshots come from `window.lawhaTest.capture()` (hidden mode only; `lawhaTest.notice()` reads the
  host notice).
