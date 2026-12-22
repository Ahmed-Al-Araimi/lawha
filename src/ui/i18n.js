// XD.i18n: Arabic and English string tables, t(key, vars), plural forms, number/date helpers.
// Plurals: pass vars.count; the table may define key_one / key_two / key_few / key_many / key_other.
(function (XD) {
  'use strict';
  var I = (XD.i18n = XD.i18n || {});

  var en = {
    'app.name': 'Lawha',
    'app.tagline': 'Excel to dashboard',
    'app.untitled': 'Untitled dashboard',
    'app.windowTitle': 'Lawha — AI Vision',

    // branding (company names stay in Latin script in both languages)
    'brand.company': 'AI Vision',
    'brand.by': 'Lawha by AI Vision',
    'brand.author': 'Prepared by Ahmed Al Araimi — AI & Cybersecurity Expert',
    'brand.authorName': 'Ahmed Al Araimi', 'brand.authorRole': 'AI & Cybersecurity Expert',
    'brand.offlineTitle': 'Works 100% offline',
    'brand.offlineText': 'Your data never leaves this device.',
    'brand.offline': 'Works 100% offline. Your data never leaves this device.',
    'brand.onlineTitle': 'Your data never leaves this device',
    'brand.onlineText': 'Online mode: connects only to GitHub, for the app and its updates.',
    'brand.online': 'Your data never leaves this device. Online mode connects only to GitHub, for the app and its updates.',
    'brand.madeWith': 'Made with Lawha by AI Vision',
    'brand.version': 'Version {v}',
    'status.offline': 'Offline', 'status.online': 'Online',
    'status.offlineTip': 'Offline: Lawha needs no internet. Your files are read and charted on this device, and nothing is sent anywhere.',
    'status.onlineTip': 'Online: Lawha checks for updates and opens its latest version. Your files are still read on this device and never uploaded.',
    'about.open': 'About Lawha', 'about.title': 'About Lawha',
    'about.version': 'Version', 'about.company': 'Company', 'about.preparedBy': 'Prepared by', 'about.mode': 'Start mode',
    'about.modeOffline': 'Offline: the built-in copy, with every network connection blocked',
    'about.modeOnline': 'Online: the latest version, with automatic updates',
    'about.changeMode': 'Change start mode', 'about.checkUpdates': 'Check for updates',
    'update.checking': 'Checking for updates…',
    'update.latest': 'You have the latest version ({v}).',
    'update.available': 'Version {v} is available and is downloading now.',
    'update.ready': 'Version {v} is ready. It is installed the next time Lawha starts.',
    'update.error': 'Could not check for updates. Check the internet connection and try again.',
    'mode.error': 'The start mode could not be changed.',

    'common.ok': 'OK', 'common.cancel': 'Cancel', 'common.close': 'Close', 'common.dismiss': 'Dismiss', 'common.retry': 'Try again',
    'common.blank': '(Blank)', 'common.and': ' and ', 'common.listSep': ', ', 'common.copyOf': '{name} (copy)',

    'landing.title': 'Your spreadsheet, seen clearly',
    'landing.lead': 'Give Lawha an Excel or CSV file. It draws the dashboard, tells you what stands out, and answers questions in Arabic or English.',
    'landing.dropTitle': 'Drop your file here',
    'landing.dropSub': 'or choose one from this device',
    'landing.choose': 'Choose a file',
    'landing.formats': 'Excel (.xlsx, .xls, .xlsm) and CSV, in Arabic or English',
    'landing.fileTypes': 'Spreadsheets',
    'landing.dropHint': 'Drop the file to build a dashboard',
    'landing.fact1': 'Ask in plain words: “top 5 products”, “why did sales drop”',
    'landing.fact2': 'See what stands out, what changed, and what is likely next',
    'landing.fact3': 'Next month, press Update data: same dashboard, new numbers',
    'landing.samples': 'Try it with sample data',
    'landing.samplesHint': 'Four ready workbooks. Open one and look around.',
    'landing.recent': 'Recent dashboards',
    'landing.recentLoading': 'Looking for saved dashboards…',
    'landing.recentEmpty': 'Dashboards you build are kept here, on this device, so you can pick up where you left off.',
    'landing.recentBlocked': 'This browser is not letting Lawha save on this device, so dashboards are not kept between visits. Export your work before closing.',
    'landing.sessionGone': 'That dashboard is no longer saved on this device.',
    'landing.forget': 'Remove {name} from this list',
    'landing.rowsOnly_one': '{rows} row', 'landing.rowsOnly_other': '{rows} rows',
    'landing.langAr': 'Arabic', 'landing.langEn': 'English',

    // counted nouns: XD.i18n.count('rows', n)
    'count.rows_one': '{n} row', 'count.rows_other': '{n} rows',
    'count.cols_one': '{n} column', 'count.cols_other': '{n} columns',
    'count.values_one': '{n} value', 'count.values_other': '{n} values',

    'sample.retailAr': 'مبيعات التجزئة {y}', 'sample.retailArDesc': 'Sales by branch, category and rep, in Arabic',
    'sample.workforce': 'بيانات الموظفين', 'sample.workforceDesc': 'Headcount, salaries and reviews, in Arabic',
    'sample.retailEn': 'Retail sales 2025', 'sample.retailEnDesc': 'Sales by branch, category and rep',
    'sample.tickets': 'Support tickets 2025', 'sample.ticketsDesc': 'Volumes, reply times and satisfaction',

    'progress.opening': 'Opening {name}', 'progress.updating': 'Updating from {name}', 'progress.sample': 'Preparing the sample',
    'progress.reading': 'Reading the file…', 'progress.parsing': 'Reading the sheets…', 'progress.columns': 'Working out the columns…',
    'progress.building': 'Building the dashboard…', 'progress.reparse': 'Reading the data again…',

    'error.openTitle': 'This file could not be opened',
    'error.openText': 'Lawha could not read “{name}”. If it is open in Excel, save and close it, then try again. Password-protected files need the password removed first.',
    'error.fileType': '“{name}” is not a spreadsheet Lawha can read. Use an Excel file (.xlsx, .xls, .xlsm) or a CSV file.',
    'error.fileContent': '“{name}” is named like a spreadsheet, but what is inside is something else (a PDF, a picture or another kind of file saved under this name). Open the original in Excel and save it again as .xlsx or .csv.',
    'error.notTable': '“{name}” holds plain text, not a table. Lawha needs rows and columns: an Excel sheet, or a CSV file with one record per line.',
    'error.emptyFile': '“{name}” is empty.',
    'error.noSheets': '“{name}” has no sheets with data.',
    'error.noData': 'No table was found in this sheet. A table needs a header row with at least one row of data under it.',
    'error.modules': 'This copy of Lawha is incomplete: the data or chart components are missing. Download the app again.',
    'error.reparse': 'That change could not be applied, so the data was left as it was.',

    'top.home': 'Back to start', 'top.titleLabel': 'Dashboard title', 'top.updated': 'Updated {time}', 'top.sharedCopy': 'Shared copy',
    'top.refresh': 'Update data', 'top.refreshSame': 'Read “{name}” again', 'top.refreshPick': 'Pick the new version of the file',
    'top.data': 'Data', 'top.edit': 'Edit', 'top.done': 'Done', 'top.undo': 'Undo', 'top.redo': 'Redo',
    'top.editCopy': 'Edit a copy', 'top.editCopyHint': 'Open the editing tools. Changes stay in this browser tab until you export again.',
    'top.language': 'Switch language', 'top.light': 'Light theme', 'top.dark': 'Dark theme', 'top.appearance': 'Colours and numerals', 'top.export': 'Export',

    'look.palette': 'Chart colours', 'look.numerals': 'Numerals', 'look.western': 'Western', 'look.arabicIndic': 'Arabic-Indic',
    'palette.default': 'Lawha', 'palette.oasis': 'Oasis', 'palette.sunset': 'Sunset', 'palette.jewel': 'Jewel', 'palette.slate': 'Slate', 'palette.vivid': 'Vivid',

    'export.html': 'Interactive dashboard', 'export.htmlHint': 'One HTML file with the data inside. Opens anywhere, offline.',
    'export.png': 'Image of this page', 'export.pngHint': 'PNG, ready for a slide or a message',
    'export.print': 'Print or save as PDF', 'export.printHint': 'Clean pages without the toolbars',
    'export.spec': 'Save the design', 'export.specHint': 'Layout and settings as a JSON file, without the data',
    'export.importSpec': 'Load a design…',
    'export.working': 'Exporting', 'export.failed': 'The export did not work. Nothing was saved.',
    'export.savedTo': 'Saved “{name}” in {folder}.',
    'export.htmlDone': 'Dashboard saved as an HTML file ({size} MB) with {rows} and {cols} of data inside. Anyone who has the file can open it by double-click.',
    'export.dlgTitle': 'What goes into the file',
    'export.dlgText': 'The exported file carries the data itself, so anyone you send it to can read every row of it. The sheet has {rows} and {cols}.',
    'export.onlyUsed': 'Only the columns this dashboard uses', 'export.allCols': 'Every column of the sheet',
    'export.included': 'Included ({n}): {names}', 'export.left': 'Left out ({n}): {names}',
    'export.go': 'Export', 'export.namesMore': '{names} and {n} more',
    'export.specApplied': 'Design loaded.', 'export.specBad': 'That file is not a Lawha design.',
    'export.moreRows_one': '+{n} more row', 'export.moreRows_other': '+{n} more rows', 'export.moreCols_one': '+{n} more column', 'export.moreCols_other': '+{n} more columns',

    'page.tabs': 'Pages', 'page.defaultName': 'Page {n}', 'page.add': 'Add a page', 'page.options': 'Page options', 'page.rename': 'Rename',
    'page.duplicate': 'Duplicate', 'page.moveBack': 'Move earlier', 'page.moveForward': 'Move later', 'page.delete': 'Delete page',

    'slicer.add': 'Add filter', 'slicer.none': 'No filters yet. Add one so readers can narrow the data.',
    'slicer.all': 'All', 'slicer.nSelected': '{n} selected', 'slicer.search': 'Search values', 'slicer.selectShown': 'Select all shown', 'slicer.clear': 'Clear',
    'slicer.noMatch': 'Nothing matches “{q}”.', 'slicer.noValues': 'This column has no values.',
    'slicer.tooMany': 'Showing the first {shown} of {total}. Search to find the rest.',
    'slicer.from': 'From', 'slicer.to': 'To', 'slicer.min': 'At least', 'slicer.max': 'At most',
    'slicer.allDates': 'All dates', 'slicer.lastN_one': 'Last day of data', 'slicer.lastN_other': 'Last {n} days of data', 'slicer.thisMonth': '{m}', 'slicer.year': '{y}',
    'slicer.options': 'Options for the {name} filter', 'slicer.style': 'Show as', 'slicer.kind.list': 'Buttons', 'slicer.kind.dropdown': 'Dropdown list',
    'slicer.kind.dateRange': 'Date range', 'slicer.kind.numberRange': 'Number range',
    'slicer.remove': 'Remove the {name} filter', 'slicer.removeShort': 'Remove filter', 'slicer.missing': 'The column “{name}” is not in the current data',
    'slicer.pickField': 'Filter by', 'slicer.allUsed': 'Every column already has a filter.',

    'filter.rows_one': '{n} row', 'filter.rows_other': '{n} rows',
    'filter.rowsOf_one': 'of {total} row', 'filter.rowsOf_other': 'of {total} rows',
    'filter.clearAll': 'Clear filters', 'filter.remove': 'Remove the {name} selection',

    'card.menu': 'Visual options', 'card.edit': 'Edit', 'card.duplicate': 'Duplicate', 'card.delete': 'Delete', 'card.exportPng': 'Save as image',
    'card.asTable': 'Show as a table', 'card.asChart': 'Show as a chart',
    'card.focus': 'Enlarge', 'card.unfocus': 'Back to the page', 'card.titleBy': '{m} by {d}', 'card.titleBy2': '{m} by {d} and {s}',

    'edit.addVisual': 'Add visual', 'edit.pickHint': 'Pick a visual to add it to the page, or select a card to change it.',
    'edit.tipsTitle': 'Arranging the page',
    'edit.tipSelect': 'Click a card to edit its fields.', 'edit.tipMove': 'Drag a card by its title bar to move it.',
    'edit.tipResize': 'Drag the corner handle to resize.', 'edit.tipKeys': 'With the keyboard: arrows move the selected card, Shift + arrows resize it.',

    'props.title': 'Visual', 'props.type': 'Type', 'props.titleField': 'Title', 'props.titleHint': 'Leave empty to name it from its fields.',
    'props.fields': 'Fields', 'props.dimension': 'Group by', 'props.points': 'One point per', 'props.dateGrain': 'Date detail',
    'props.series': 'Split by', 'props.seriesHint': 'Optional. One colour per value.', 'props.none': 'None',
    'props.measures': 'Values', 'props.columns': 'Value columns', 'props.addMeasure': 'Add a value', 'props.removeMeasure': 'Remove this value',
    'props.measureField': 'Value {n}: column', 'props.measureAgg': 'Value {n}: calculation',
    'props.sortLimit': 'Order and limit', 'props.sort': 'Order', 'props.sortBy': 'Order by', 'props.sortDir': 'Direction',
    'props.topN': 'Show only the top', 'props.topAll': 'All', 'props.topNHint': 'Leave empty to show every group.', 'props.others': 'Collect the rest under “Other”',
    'props.display': 'Display', 'props.stacked': 'Stack the series', 'props.showLabels': 'Show values on the chart',
    'props.missingNote': 'Not in the current data: {fields}. Choose replacements below.', 'props.missingOption': '{name} (not found)',

    'agg.sum': 'Sum', 'agg.avg': 'Average', 'agg.count': 'Count', 'agg.distinct': 'Distinct count', 'agg.min': 'Minimum', 'agg.max': 'Maximum', 'agg.median': 'Median',
    'agg.rowCount': 'Number of rows', 'agg.of': '{agg} of {field}',
    'grain.auto': 'Automatic', 'grain.year': 'Year', 'grain.quarter': 'Quarter', 'grain.month': 'Month', 'grain.week': 'Week', 'grain.day': 'Day',
    'sort.value': 'Value', 'sort.label': 'Name', 'sort.desc': 'Largest first', 'sort.asc': 'Smallest first',
    'sort.az': 'A to Z', 'sort.za': 'Z to A', 'sort.oldest': 'Oldest first', 'sort.newest': 'Newest first',

    'viz.kpi': 'Number card', 'viz.bar': 'Bar chart', 'viz.column': 'Column chart', 'viz.line': 'Line chart', 'viz.area': 'Area chart',
    'viz.pie': 'Pie chart', 'viz.donut': 'Donut chart', 'viz.scatter': 'Scatter plot', 'viz.treemap': 'Treemap', 'viz.table': 'Table',
    'viz.matrix': 'Matrix', 'viz.combo': 'Columns and line', 'viz.gauge': 'Gauge',
    'viz.other': 'Other', 'viz.noData': 'No data for these filters', 'viz.total': 'Total', 'viz.blank': '(Blank)',

    'data.title': 'Data', 'data.source': 'Source',
    'data.sheet': 'Sheet', 'data.sheetOption': '{name} ({rows})', 'data.oneSheet': 'This file has one sheet.',
    'data.headerRow': 'Header row', 'data.headerAuto': 'Detect', 'data.headerHintAuto': 'Found automatically. Change it if the column names look wrong.',
    'data.headerHintManual': 'Set by you. Press Detect to let Lawha find it again.',
    'data.lockedNote': 'This shared copy carries its data inside. Press Update data to load a file and change the sheet or header row.',
    'data.notes': 'Reading notes', 'data.notesHint': 'What Lawha adjusted while reading the sheet.',
    'data.columns': 'Columns', 'data.columnsHint': 'Correct a column here if Lawha read it the wrong way.',
    'data.colMeta_one': '{n} distinct value', 'data.colMeta_other': '{n} distinct values', 'data.colBlank': '{n} blank', 'data.reset': 'Reset',
    'data.typeOf': 'Type of {name}', 'data.roleOf': 'Use of {name}',
    'data.preview': 'Preview', 'data.previewHint_one': 'The first row as Lawha reads it.', 'data.previewHint_other': 'The first {n} rows as Lawha reads them.',
    'data.manySheets': 'This file has {n} sheets. Showing “{sheet}”.', 'data.changeSheet': 'Change sheet',
    'data.sheetBuilt': 'A new dashboard was built for the sheet “{sheet}”.', 'data.headerBuilt': 'The columns changed, so the dashboard was built again.',
    'data.sheetBack': 'Showing “{sheet}” with the dashboard you had for it.', 'data.headerBack': 'Showing the dashboard you had for these columns.',
    'data.design': 'Design', 'data.rebuild': 'Rebuild the dashboard automatically',
    'data.rebuildHint': 'Throws away the current layout and builds a fresh one from the columns. Undo brings the old one back.',
    'data.rebuilt': 'A fresh dashboard was built from the data.',
    'data.match': 'Match missing columns…',

    'type.number': 'Number', 'type.date': 'Date', 'type.category': 'Category', 'type.text': 'Text',
    'role.measure': 'Value to add up', 'role.dimension': 'Group', 'role.time': 'Time', 'role.id': 'Identifier', 'role.text': 'Free text',

    'update.dropHint': 'Drop the file to update this dashboard or start a new one',
    'update.askTitle': 'What should this file do?',
    'update.askText': 'You dropped “{name}”. Use it as the new data for “{title}”, or build a separate dashboard from it?',
    'update.askOpenText': 'Lawha was asked to open “{name}”. Use it as the new data for “{title}”, or build a separate dashboard from it?',
    'update.askUpdate': 'Update this dashboard', 'update.askNew': 'Start a new dashboard',
    'update.done': 'Data updated: {rows} ({delta}).',
    'update.deltaSame': 'same count as before', 'update.deltaMore': '{n} more than before', 'update.deltaFewer': '{n} fewer than before',
    'update.missing_one': 'One column used by this dashboard is not in the new data:', 'update.missing_other': '{n} columns used by this dashboard are not in the new data:',
    'update.missingMore_one': 'and {n} more.', 'update.missingMore_other': 'and {n} more.',
    'update.typeChanged_one': 'This column no longer holds numbers, so its totals cannot be calculated:', 'update.typeChanged_other': 'These columns no longer hold numbers, so their totals cannot be calculated:',
    'update.confirmTitle': 'This does not look like the same data',
    'update.confirmSome': '“{name}” has only {found} of the {total} columns this dashboard uses. If you use it, most cards will ask for a replacement column.',
    'update.confirmNone': '“{name}” has none of the {total} columns this dashboard uses. It is probably a different file.',
    'update.confirmUse': 'Use it anyway', 'update.confirmKeep': 'Keep the current data',
    'update.kept': 'Nothing was changed. The dashboard still shows the previous data.',
    'store.reused': 'This file has the same columns as “{name}”, so its dashboard design was reused.', 'store.startFresh': 'Start fresh',
    'map.action': 'Match columns', 'map.title': 'Match the missing columns',
    'map.text': 'The dashboard uses columns that are not in the current data. Choose which column takes the place of each one. Every card and filter that used it follows, and calculations stay as they were.',
    'map.none': 'Leave as it is', 'map.apply': 'Apply', 'map.noChoice': 'Nothing was matched.',
    'map.done_one': 'One column matched. The cards that used it are drawn again.', 'map.done_other': '{n} columns matched. The cards that used them are drawn again.',
    'update.sheetChanged': 'The original sheet is not in this file, so “{sheet}” was used.',
    'update.noAccess': 'The browser did not allow reading the original file again. Pick it yourself.',
    'update.fileGone': '“{name}” was moved or renamed. Pick its new version.',

    'state.typeTitle': 'This column is not a number now', 'state.typeText': '{fields} holds text in the current data, so it cannot be added up or averaged.', 'state.treatNumber': 'Read it as numbers',
    'state.noRows': 'No rows match the current filters.',
    'state.missingTitle': 'A column is missing', 'state.missingText': 'Not in the current data: {fields}.', 'state.pickReplacement': 'Pick a replacement',
    'state.errorTitle': 'This visual could not be drawn', 'state.errorQuery': 'Its fields do not work together. Open it and check the values.',
    'state.errorRender': 'Something went wrong while drawing it.',
    'state.emptyPageTitle': 'This page is empty', 'state.emptyPageText': 'Add a chart, a number card or a table to get started.',

    'toast.visualDeleted': '“{name}” deleted.', 'toast.pageDeleted': 'Page “{name}” deleted.',
    'toast.embedded': 'This is a shared copy with its data inside. Changes here are not saved; export again to keep them.',
    'toast.saveFailed': 'Lawha could not save on this device (storage is full or blocked). Export your work before you close the page.',
    'toast.error': 'Something went wrong. If the page stops reacting, reload it: your last saved design is kept.',

    'a11y.dashboard': 'Dashboard', 'a11y.cardEdit': 'Arrows move this card, Shift and arrows resize it, Delete removes it.',

    'warn.totalsExcluded_one': 'One total row was left out so sums are not counted twice.', 'warn.totalsExcluded_other': '{n} total rows were left out so sums are not counted twice.',
    'warn.titleRows_one': 'One title row above the header was skipped.', 'warn.titleRows_other': '{n} title rows above the header were skipped.',
    'warn.multiHeader': 'The header spans {n} rows; they were joined into one name per column.',
    'warn.headerOverride': 'Row {n} is used as the header, as you chose.',
    'warn.noHeader': 'No header row was found, so the columns were given generic names.',
    'warn.blankRows_one': 'One blank row was removed.', 'warn.blankRows_other': '{n} blank rows were removed.',
    'warn.repeatedHeader_one': 'One repeated header row inside the data was removed.', 'warn.repeatedHeader_other': '{n} repeated header rows inside the data were removed.',
    'warn.footerRows_one': 'One note row under the table was left out.', 'warn.footerRows_other': '{n} note rows under the table were left out.',
    'warn.duplicateColumns': 'These column names appear more than once, so a number was added to tell them apart: {cols}.',
    'warn.unnamedColumns_one': 'One column had no name and was given one.', 'warn.unnamedColumns_other': '{n} columns had no name and were given one.',
    'warn.ambiguousDates': 'Dates in “{col}” could be read day-first or month-first; day-first was assumed.',
    'warn.invalidValues_one': 'One value in “{col}” could not be read and was left blank.', 'warn.invalidValues_other': '{n} values in “{col}” could not be read and were left blank.',
    'warn.derivedPeriod': '“{col}” was recognised as a time period.',
    'warn.empty': 'This sheet has no data.',
    'warn.mergedSpellings_one': 'One other spelling in “{col}” (letter case, spacing or letter forms) was merged with the matching value.', 'warn.mergedSpellings_other': '{n} other spellings in “{col}” (letter case, spacing or letter forms) were merged with the matching values.',
    'warn.filledDown_one': 'One blank cell in “{col}” (a merged cell) was filled with the label above it.', 'warn.filledDown_other': '{n} blank cells in “{col}” (merged cells) were filled with the label above them.',
    'warn.otherTable_one': 'Another table starts at row {row} and was left out (one row). To use it instead, set the header row to {row}.', 'warn.otherTable_other': 'Another table starts at row {row} and was left out ({n} rows). To use it instead, set the header row to {row}.',
    'warn.groupRows_one': 'One group title row was moved into a new column, “{col}”.', 'warn.groupRows_other': '{n} group title rows were moved into a new column, “{col}”.',
    'warn.keptAsText_one': 'Most values in “{col}” are numbers or dates, but one is not, so the column was kept as text. You can change its type here.', 'warn.keptAsText_other': 'Most values in “{col}” are numbers or dates, but {n} are not, so the column was kept as text. You can change its type here.',
    'warn.numericDate': 'The numbers in “{col}” were read as dates.',
    'warn.mixedDateOrder_one': 'Dates in “{col}” mix day/month and month/day; one was read in the less common order. Please check it.', 'warn.mixedDateOrder_other': 'Dates in “{col}” mix day/month and month/day; {n} were read in the less common order. Please check them.',
    'warn.mixedCurrency': '“{col}” mixes several currencies ({symbols}), so its values are added up as plain numbers.',
    'warn.unitStripped': 'The unit “{unit}” was taken out of “{col}” so its values can be added up.',
    'warn.decimalComma': 'Numbers in “{col}” were read with the comma as the decimal mark.',
    'warn.ambiguousNumbers': 'Numbers in “{col}” use the comma and the dot inconsistently, so some values may have the wrong size. Please check them.',

    'viz.rowCount_one': '{n} row', 'viz.rowCount_other': '{n} rows', 'viz.noShare': 'Negative values cannot be shown as shares of a whole', 'viz.periods': 'Showing {n} of {total} periods',
    'empty.noData': 'No data for these filters', 'viz.share': 'Share', 'viz.more': '+{n} more', 'viz.error': 'This visual could not be drawn',
    'viz.target': 'Target', 'viz.ofTarget': 'of target', 'viz.rows': 'rows', 'viz.showingFirst': 'Showing the first {n} of {total}', 'viz.sortBy': 'Sort by',
    'kpi.vsPrevious': 'vs previous',
    'viz.heatmap': 'Heatmap',
    'viz.radar': 'Radar',
    'viz.funnel': 'Funnel',
    'viz.waterfall': 'Waterfall',
    'viz.sunburst': 'Sunburst',
    'viz.sankey': 'Flow',
    'viz.race': 'Bar race',
    'viz.forecast': 'Expected',
    'viz.likely': 'Likely range',
    'viz.play': 'Play',
    'viz.pause': 'Pause',
    'viz.timeline': 'Period',
    'viz.ofFirst': 'Of the first stage',
    'viz.weeks': 'The latest {n} of {total} weeks',
    'viz.radarFew': 'A radar needs at least three groups',
    'viz.needSplit': 'Choose a second column under “Split by”',
    'viz.needRace': 'A race needs a date to group by and a column to split by',
    'palette.muscat': 'Muscat',
    'props.forecast': 'Periods to look ahead',
    'props.forecastHint': 'Leave empty for no forecast. Needs one value over a date.',
    'props.highlight': 'Highlight this card',
    'props.cumulative': 'Running total',
    'props.cardFilters': 'Only in this card',
    'props.removeFilter': 'Remove this filter',
    'ask.open': 'Ask your data',
    'ask.placeholder': 'For example: top 5 products by sales',
    'ask.try': 'Questions this sheet can answer',
    'ask.go': 'Ask',
    'ask.clear': 'Clear the question',
    'ask.read': 'Read as',
    'ask.unused': 'Not used: {words}',
    'ask.add': 'Add to the dashboard',
    'ask.filter': 'Filter the dashboard by this',
    'ask.added': 'Added to “{page}”.',
    'ask.unknownTitle': 'That did not match this sheet',
    'ask.unknownText': 'Use the name of a column or a value in the data. The columns are: {cols}.',
    'ask.filtersOn': 'Counted with the filters that are on now.',
    'ask.local': 'Answered on this device. Nothing is sent anywhere.',
    'insights.title': 'What stands out',
    'insights.hide': 'Hide what stands out',
    'insights.show': 'Show what stands out',
    'insights.none': 'Nothing stands out in the rows shown.',
    'insights.open': 'Show the chart',
    'insights.explain': 'Explain the change',
    'insights.explainTitle': '{m}: what changed',
    'insights.explainText': '{a} in {t0}, then {b} in {t1}: a change of {d}.',
    'insights.by': 'Split by',
    'insights.noChange': 'There is no change to explain.',
    'insights.noExplain': 'A change can be explained when the sheet has a date column and a value that adds up.',
    'present.start': 'Present',
    'present.next': 'Next',
    'present.prev': 'Previous',
    'present.exit': 'Exit the presentation',
    'present.play': 'Play by itself',
    'present.pause': 'Pause',
    'present.of': '{n} of {total}',
    'nav.main': 'Main',
    'nav.dash': 'Dashboard',
    'nav.ask': 'Ask',
    'nav.insights': 'Insights',
    'nav.filters': 'Filters',
    'nav.more': 'More',
    'nav.done': 'Show the dashboard',
    'nav.share': 'Share',
    'app.install': 'Install Lawha on this phone',
    'app.installDesk': 'Install Lawha',
    'app.installText': 'It opens like any other app and works without internet.',
    'app.installIos': 'In Safari, tap the Share button, then “Add to Home Screen”.',
    'app.installed': 'Lawha is installed.',
    'app.updateReady': 'A new version of Lawha is ready.',
    'app.updateNow': 'Use it now',
    'props.missingKeep': 'Keep it as it is'
  };

  var ar = {
    'app.name': 'لوحة',
    'app.tagline': 'من Excel إلى لوحة معلومات',
    'app.untitled': 'لوحة بلا عنوان',
    'app.windowTitle': 'لوحة — AI Vision',

    'brand.company': 'AI Vision',
    'brand.by': 'لوحة من AI Vision',
    'brand.author': 'إعداد: أحمد العريمي — خبير الذكاء الاصطناعي والأمن السيبراني',
    'brand.authorName': 'أحمد العريمي', 'brand.authorRole': 'خبير الذكاء الاصطناعي والأمن السيبراني',
    'brand.offlineTitle': 'يعمل دون اتصال بالإنترنت بالكامل',
    'brand.offlineText': 'بياناتك لا تغادر جهازك أبداً.',
    'brand.offline': 'يعمل دون اتصال بالإنترنت بالكامل. بياناتك لا تغادر جهازك أبداً.',
    'brand.onlineTitle': 'بياناتك لا تغادر جهازك أبداً',
    'brand.onlineText': 'الوضع المتصل: يتصل بـ GitHub فقط لجلب التطبيق وتحديثاته.',
    'brand.online': 'بياناتك لا تغادر جهازك أبداً. الوضع المتصل يتصل بـ GitHub فقط لجلب التطبيق وتحديثاته.',
    'brand.madeWith': 'أُنشئت باستخدام «لوحة» من AI Vision',
    'brand.version': 'الإصدار {v}',
    'status.offline': 'دون اتصال', 'status.online': 'متصل',
    'status.offlineTip': 'دون اتصال: لا تحتاج «لوحة» إلى الإنترنت. تُقرأ ملفاتك وتُرسم على هذا الجهاز، ولا يُرسل أي شيء إلى الخارج.',
    'status.onlineTip': 'متصل: تبحث «لوحة» عن التحديثات وتفتح أحدث إصدار منها. تبقى قراءة ملفاتك على هذا الجهاز، ولا تُرفع إلى أي مكان.',
    'about.open': 'حول «لوحة»', 'about.title': 'حول «لوحة»',
    'about.version': 'الإصدار', 'about.company': 'الشركة', 'about.preparedBy': 'إعداد', 'about.mode': 'وضع التشغيل',
    'about.modeOffline': 'دون اتصال: النسخة المضمّنة، مع حظر أي اتصال بالشبكة',
    'about.modeOnline': 'متصل: أحدث إصدار، مع التحديث التلقائي',
    'about.changeMode': 'تغيير وضع التشغيل', 'about.checkUpdates': 'البحث عن تحديثات',
    'update.checking': 'جارٍ البحث عن تحديثات…',
    'update.latest': 'لديك أحدث إصدار ({v}).',
    'update.available': 'الإصدار {v} متاح، ويجري تنزيله الآن.',
    'update.ready': 'الإصدار {v} جاهز، وسيُثبَّت عند تشغيل «لوحة» في المرة القادمة.',
    'update.error': 'تعذّر البحث عن تحديثات. تحقّق من الاتصال بالإنترنت ثم أعد المحاولة.',
    'mode.error': 'تعذّر تغيير وضع التشغيل.',

    'common.ok': 'حسناً', 'common.cancel': 'إلغاء', 'common.close': 'إغلاق', 'common.dismiss': 'إخفاء', 'common.retry': 'إعادة المحاولة',
    'common.blank': '(فارغ)', 'common.and': ' و', 'common.listSep': '، ', 'common.copyOf': '{name} (نسخة)',

    'landing.title': 'جدولك، بصورة واضحة',
    'landing.lead': 'أعطِ «لوحة» ملف Excel أو CSV، فترسم لك لوحة المعلومات، وتخبرك بأبرز ما فيها، وتجيب عن أسئلتك بالعربية أو الإنجليزية.',
    'landing.dropTitle': 'أفلِت الملف هنا',
    'landing.dropSub': 'أو اختره من هذا الجهاز',
    'landing.choose': 'اختيار ملف',
    'landing.formats': 'ملفات Excel ‏(‎.xlsx، ‎.xls، ‎.xlsm) وملفات CSV، بالعربية أو الإنجليزية',
    'landing.fileTypes': 'جداول البيانات',
    'landing.dropHint': 'أفلِت الملف لبناء لوحة المعلومات',
    'landing.fact1': 'اسأل بكلمات عادية: «أعلى 5 منتجات»، «لماذا انخفضت المبيعات»',
    'landing.fact2': 'اعرف أبرز ما في البيانات، وما الذي تغيّر، وما المتوقع لاحقاً',
    'landing.fact3': 'في الشهر القادم اضغط «تحديث البيانات»: اللوحة نفسها بأرقام جديدة',
    'landing.samples': 'جرّبها ببيانات نموذجية',
    'landing.samplesHint': 'أربعة ملفات جاهزة. افتح أحدها وتصفّح.',
    'landing.recent': 'اللوحات الأخيرة',
    'landing.recentLoading': 'جارٍ البحث عن اللوحات المحفوظة…',
    'landing.recentEmpty': 'اللوحات التي تبنيها تُحفظ هنا على هذا الجهاز لتكمل من حيث توقفت.',
    'landing.recentBlocked': 'هذا المتصفح لا يسمح بالحفظ على الجهاز، لذا لن تبقى اللوحات بعد الإغلاق. صدّر عملك قبل أن تغلق الصفحة.',
    'landing.sessionGone': 'هذه اللوحة لم تعد محفوظة على هذا الجهاز.',
    'landing.forget': 'إزالة «{name}» من القائمة',
    'landing.rowsOnly_one': 'صف واحد', 'landing.rowsOnly_two': 'صفّان', 'landing.rowsOnly_few': '{rows} صفوف', 'landing.rowsOnly_many': '{rows} صفاً', 'landing.rowsOnly_other': '{rows} صف',
    'landing.langAr': 'عربي', 'landing.langEn': 'إنجليزي',

    'count.rows_one': 'صف واحد', 'count.rows_two': 'صفّان', 'count.rows_few': '{n} صفوف', 'count.rows_many': '{n} صفاً', 'count.rows_other': '{n} صف',
    'count.cols_one': 'عمود واحد', 'count.cols_two': 'عمودان', 'count.cols_few': '{n} أعمدة', 'count.cols_many': '{n} عموداً', 'count.cols_other': '{n} عمود',
    'count.values_one': 'قيمة واحدة', 'count.values_two': 'قيمتان', 'count.values_few': '{n} قيم', 'count.values_many': '{n} قيمة', 'count.values_other': '{n} قيمة',

    'sample.retailAr': 'مبيعات التجزئة {y}', 'sample.retailArDesc': 'المبيعات حسب الفرع والفئة والمندوب',
    'sample.workforce': 'بيانات الموظفين', 'sample.workforceDesc': 'أعداد الموظفين والرواتب والتقييمات',
    'sample.retailEn': 'Retail sales 2025', 'sample.retailEnDesc': 'المبيعات حسب الفرع والفئة والمندوب، بالإنجليزية',
    'sample.tickets': 'Support tickets 2025', 'sample.ticketsDesc': 'أعداد التذاكر وزمن الرد ورضا العملاء، بالإنجليزية',

    'progress.opening': 'جارٍ فتح {name}', 'progress.updating': 'جارٍ التحديث من {name}', 'progress.sample': 'جارٍ تجهيز البيانات النموذجية',
    'progress.reading': 'قراءة الملف…', 'progress.parsing': 'قراءة أوراق العمل…', 'progress.columns': 'التعرّف على الأعمدة…',
    'progress.building': 'بناء لوحة المعلومات…', 'progress.reparse': 'إعادة قراءة البيانات…',

    'error.openTitle': 'تعذّر فتح هذا الملف',
    'error.openText': 'لم تتمكن «لوحة» من قراءة «{name}». إن كان مفتوحاً في Excel فاحفظه وأغلقه ثم حاول مجدداً. والملفات المحمية بكلمة مرور تحتاج إلى إزالة الحماية أولاً.',
    'error.fileType': '«{name}» ليس جدول بيانات يمكن قراءته. استخدم ملف Excel (‎.xlsx أو ‎.xls أو ‎.xlsm) أو ملف CSV.',
    'error.fileContent': 'للملف «{name}» اسم جدول بيانات، لكن محتواه شيء آخر (ملف PDF أو صورة أو نوع آخر حُفظ بهذا الاسم). افتح الملف الأصلي في Excel واحفظه من جديد بصيغة ‎.xlsx أو ‎.csv.',
    'error.notTable': 'الملف «{name}» يحتوي نصاً عادياً لا جدولاً. تحتاج «لوحة» إلى صفوف وأعمدة: ورقة Excel أو ملف CSV فيه سجل في كل سطر.',
    'error.emptyFile': 'الملف «{name}» فارغ.',
    'error.noSheets': 'لا توجد في «{name}» أوراق تحتوي على بيانات.',
    'error.noData': 'لم يُعثر على جدول في هذه الورقة. يحتاج الجدول إلى صف عناوين وتحته صف واحد من البيانات على الأقل.',
    'error.modules': 'هذه النسخة من «لوحة» غير مكتملة: مكوّنات البيانات أو الرسوم مفقودة. نزّل التطبيق من جديد.',
    'error.reparse': 'تعذّر تطبيق هذا التغيير، فبقيت البيانات كما كانت.',

    'top.home': 'العودة إلى البداية', 'top.titleLabel': 'عنوان اللوحة', 'top.updated': 'حُدّثت {time}', 'top.sharedCopy': 'نسخة مشارَكة',
    'top.refresh': 'تحديث البيانات', 'top.refreshSame': 'إعادة قراءة «{name}»', 'top.refreshPick': 'اختر النسخة الجديدة من الملف',
    'top.data': 'البيانات', 'top.edit': 'تعديل', 'top.done': 'تم', 'top.undo': 'تراجع', 'top.redo': 'إعادة',
    'top.editCopy': 'تعديل نسخة', 'top.editCopyHint': 'إظهار أدوات التعديل. تبقى التغييرات في هذه الصفحة إلى أن تصدّرها من جديد.',
    'top.language': 'تغيير اللغة', 'top.light': 'المظهر الفاتح', 'top.dark': 'المظهر الداكن', 'top.appearance': 'الألوان والأرقام', 'top.export': 'تصدير',

    'look.palette': 'ألوان الرسوم', 'look.numerals': 'الأرقام', 'look.western': 'غربية', 'look.arabicIndic': 'مشرقية',
    'palette.default': 'لوحة', 'palette.oasis': 'الواحة', 'palette.sunset': 'الغروب', 'palette.jewel': 'الجواهر', 'palette.slate': 'أردوازي', 'palette.vivid': 'زاهٍ',

    'export.html': 'لوحة تفاعلية', 'export.htmlHint': 'ملف HTML واحد يحمل البيانات بداخله ويُفتح على أي جهاز دون اتصال.',
    'export.png': 'صورة لهذه الصفحة', 'export.pngHint': 'صورة PNG جاهزة لعرض تقديمي أو رسالة',
    'export.print': 'طباعة أو حفظ PDF', 'export.printHint': 'صفحات نظيفة دون أشرطة الأدوات',
    'export.spec': 'حفظ التصميم', 'export.specHint': 'التخطيط والإعدادات في ملف JSON، دون البيانات',
    'export.importSpec': 'تحميل تصميم…',
    'export.working': 'جارٍ التصدير', 'export.failed': 'لم ينجح التصدير، ولم يُحفظ أي ملف.',
    'export.savedTo': 'حُفظ الملف «{name}» في {folder}.',
    'export.htmlDone': 'حُفظت اللوحة في ملف HTML ({size} ميغابايت) وبداخله {rows} و{cols} من البيانات. كل من يصله الملف يفتحه بالنقر عليه مرتين.',
    'export.dlgTitle': 'ما الذي يدخل في الملف',
    'export.dlgText': 'الملف المصدَّر يحمل البيانات نفسها، فكل من ترسله إليه يستطيع قراءة صفوفها كلها. في الورقة {rows} و{cols}.',
    'export.onlyUsed': 'الأعمدة التي تستخدمها اللوحة فقط', 'export.allCols': 'كل أعمدة الورقة',
    'export.included': 'ضمن الملف ({n}): {names}', 'export.left': 'خارج الملف ({n}): {names}',
    'export.go': 'تصدير', 'export.namesMore': '{names} و{n} أخرى',
    'export.specApplied': 'تم تحميل التصميم.', 'export.specBad': 'هذا الملف ليس تصميماً من «لوحة».',
    'export.moreRows_one': '+ صف واحد آخر', 'export.moreRows_two': '+ صفّان آخران', 'export.moreRows_few': '+{n} صفوف أخرى', 'export.moreRows_many': '+{n} صفاً آخر', 'export.moreRows_other': '+{n} صف آخر',
    'export.moreCols_one': '+ عمود واحد آخر', 'export.moreCols_two': '+ عمودان آخران', 'export.moreCols_few': '+{n} أعمدة أخرى', 'export.moreCols_many': '+{n} عموداً آخر', 'export.moreCols_other': '+{n} عمود آخر',

    'page.tabs': 'الصفحات', 'page.defaultName': 'صفحة {n}', 'page.add': 'إضافة صفحة', 'page.options': 'خيارات الصفحة', 'page.rename': 'إعادة تسمية',
    'page.duplicate': 'تكرار', 'page.moveBack': 'تقديم الصفحة', 'page.moveForward': 'تأخير الصفحة', 'page.delete': 'حذف الصفحة',

    'slicer.add': 'إضافة عامل تصفية', 'slicer.none': 'لا توجد عوامل تصفية بعد. أضف واحداً ليتمكن القارئ من تضييق البيانات.',
    'slicer.all': 'الكل', 'slicer.nSelected': '{n} محدّدة', 'slicer.search': 'ابحث في القيم', 'slicer.selectShown': 'تحديد كل المعروض', 'slicer.clear': 'مسح',
    'slicer.noMatch': 'لا شيء يطابق «{q}».', 'slicer.noValues': 'هذا العمود بلا قيم.',
    'slicer.tooMany': 'يُعرض أول {shown} من {total}. استخدم البحث للوصول إلى البقية.',
    'slicer.from': 'من', 'slicer.to': 'إلى', 'slicer.min': 'لا يقل عن', 'slicer.max': 'لا يزيد على',
    'slicer.allDates': 'كل التواريخ', 'slicer.lastN_one': 'آخر يوم في البيانات', 'slicer.lastN_two': 'آخر يومين في البيانات', 'slicer.lastN_few': 'آخر {n} أيام في البيانات', 'slicer.lastN_many': 'آخر {n} يوماً في البيانات', 'slicer.lastN_other': 'آخر {n} يوم في البيانات', 'slicer.thisMonth': '{m}', 'slicer.year': '{y}',
    'slicer.options': 'خيارات عامل التصفية «{name}»', 'slicer.style': 'طريقة العرض', 'slicer.kind.list': 'أزرار', 'slicer.kind.dropdown': 'قائمة منسدلة',
    'slicer.kind.dateRange': 'نطاق تواريخ', 'slicer.kind.numberRange': 'نطاق أرقام',
    'slicer.remove': 'إزالة عامل التصفية «{name}»', 'slicer.removeShort': 'إزالة عامل التصفية', 'slicer.missing': 'العمود «{name}» غير موجود في البيانات الحالية',
    'slicer.pickField': 'التصفية حسب', 'slicer.allUsed': 'لكل الأعمدة عوامل تصفية بالفعل.',

    'filter.rows_one': 'صف واحد', 'filter.rows_two': 'صفّان', 'filter.rows_few': '{n} صفوف', 'filter.rows_many': '{n} صفاً', 'filter.rows_other': '{n} صف',
    'filter.rowsOf_one': 'من صف واحد', 'filter.rowsOf_two': 'من صفّين', 'filter.rowsOf_few': 'من {total} صفوف', 'filter.rowsOf_many': 'من {total} صفاً', 'filter.rowsOf_other': 'من {total} صف',
    'filter.clearAll': 'مسح التصفية', 'filter.remove': 'إزالة تحديد «{name}»',

    'card.menu': 'خيارات العنصر', 'card.edit': 'تعديل', 'card.duplicate': 'تكرار', 'card.delete': 'حذف', 'card.exportPng': 'حفظ كصورة',
    'card.asTable': 'عرض كجدول', 'card.asChart': 'عرض كرسم',
    'card.focus': 'تكبير', 'card.unfocus': 'العودة إلى الصفحة', 'card.titleBy': '{m} حسب {d}', 'card.titleBy2': '{m} حسب {d} و{s}',

    'edit.addVisual': 'إضافة عنصر', 'edit.pickHint': 'اختر عنصراً لإضافته إلى الصفحة، أو حدّد بطاقة لتعديلها.',
    'edit.tipsTitle': 'ترتيب الصفحة',
    'edit.tipSelect': 'انقر على بطاقة لتعديل حقولها.', 'edit.tipMove': 'اسحب البطاقة من شريط عنوانها لنقلها.',
    'edit.tipResize': 'اسحب مقبض الزاوية لتغيير الحجم.', 'edit.tipKeys': 'بلوحة المفاتيح: الأسهم تنقل البطاقة المحدّدة، و Shift مع الأسهم يغيّر حجمها.',

    'props.title': 'العنصر', 'props.type': 'النوع', 'props.titleField': 'العنوان', 'props.titleHint': 'اتركه فارغاً ليُسمّى من حقوله.',
    'props.fields': 'الحقول', 'props.dimension': 'التجميع حسب', 'props.points': 'نقطة لكل', 'props.dateGrain': 'تفصيل التاريخ',
    'props.series': 'التقسيم حسب', 'props.seriesHint': 'اختياري. لون لكل قيمة.', 'props.none': 'بدون',
    'props.measures': 'القيم', 'props.columns': 'أعمدة القيم', 'props.addMeasure': 'إضافة قيمة', 'props.removeMeasure': 'إزالة هذه القيمة',
    'props.measureField': 'القيمة {n}: العمود', 'props.measureAgg': 'القيمة {n}: طريقة الحساب',
    'props.sortLimit': 'الترتيب والحد', 'props.sort': 'الترتيب', 'props.sortBy': 'الترتيب حسب', 'props.sortDir': 'الاتجاه',
    'props.topN': 'عرض الأعلى فقط', 'props.topAll': 'الكل', 'props.topNHint': 'اتركه فارغاً لعرض كل المجموعات.', 'props.others': 'جمع البقية تحت «أخرى»',
    'props.display': 'العرض', 'props.stacked': 'تكديس السلاسل', 'props.showLabels': 'إظهار القيم على الرسم',
    'props.missingNote': 'غير موجود في البيانات الحالية: {fields}. اختر بدائل من الحقول أدناه.', 'props.missingOption': '{name} (غير موجود)',

    'agg.sum': 'المجموع', 'agg.avg': 'المتوسط', 'agg.count': 'العدد', 'agg.distinct': 'عدد القيم الفريدة', 'agg.min': 'الأدنى', 'agg.max': 'الأعلى', 'agg.median': 'الوسيط',
    'agg.rowCount': 'عدد الصفوف', 'agg.of': '{agg} {field}',
    'grain.auto': 'تلقائي', 'grain.year': 'سنة', 'grain.quarter': 'ربع سنة', 'grain.month': 'شهر', 'grain.week': 'أسبوع', 'grain.day': 'يوم',
    'sort.value': 'القيمة', 'sort.label': 'الاسم', 'sort.desc': 'الأكبر أولاً', 'sort.asc': 'الأصغر أولاً',
    'sort.az': 'أ ← ي', 'sort.za': 'ي ← أ', 'sort.oldest': 'الأقدم أولاً', 'sort.newest': 'الأحدث أولاً',

    'viz.kpi': 'بطاقة رقم', 'viz.bar': 'أشرطة أفقية', 'viz.column': 'أعمدة', 'viz.line': 'خطّي', 'viz.area': 'مساحي',
    'viz.pie': 'دائري', 'viz.donut': 'حلقي', 'viz.scatter': 'مبعثر', 'viz.treemap': 'خريطة شجرية', 'viz.table': 'جدول',
    'viz.matrix': 'مصفوفة', 'viz.combo': 'أعمدة وخط', 'viz.gauge': 'مقياس',
    'viz.other': 'أخرى', 'viz.noData': 'لا بيانات ضمن هذه التصفية', 'viz.total': 'الإجمالي', 'viz.blank': '(فارغ)',

    'data.title': 'البيانات', 'data.source': 'المصدر',
    'data.sheet': 'ورقة العمل', 'data.sheetOption': '{name} ({rows})', 'data.oneSheet': 'في هذا الملف ورقة واحدة.',
    'data.headerRow': 'صف العناوين', 'data.headerAuto': 'اكتشاف', 'data.headerHintAuto': 'حُدّد تلقائياً. غيّره إن بدت أسماء الأعمدة خاطئة.',
    'data.headerHintManual': 'حدّدته أنت. اضغط «اكتشاف» لتبحث «لوحة» عنه من جديد.',
    'data.lockedNote': 'هذه النسخة المشارَكة تحمل بياناتها بداخلها. اضغط «تحديث البيانات» لتحميل ملف وتغيير الورقة أو صف العناوين.',
    'data.notes': 'ملاحظات القراءة', 'data.notesHint': 'ما عدّلته «لوحة» أثناء قراءة الورقة.',
    'data.columns': 'الأعمدة', 'data.columnsHint': 'صحّح العمود هنا إن قُرئ على غير حقيقته.',
    'data.colMeta_one': 'قيمة فريدة واحدة', 'data.colMeta_two': 'قيمتان فريدتان', 'data.colMeta_few': '{n} قيم فريدة', 'data.colMeta_many': '{n} قيمة فريدة', 'data.colMeta_other': '{n} قيمة فريدة',
    'data.colBlank_one': 'واحدة فارغة', 'data.colBlank_two': 'اثنتان فارغتان', 'data.colBlank_other': '{n} فارغة', 'data.reset': 'استعادة',
    'data.typeOf': 'نوع العمود {name}', 'data.roleOf': 'استخدام العمود {name}',
    'data.preview': 'معاينة', 'data.previewHint_one': 'الصف الأول كما تقرؤه «لوحة».', 'data.previewHint_two': 'أول صفّين كما تقرؤهما «لوحة».', 'data.previewHint_few': 'أول {n} صفوف كما تقرؤها «لوحة».', 'data.previewHint_other': 'أول {n} صفاً كما تقرؤها «لوحة».',
    'data.manySheets_two': 'في هذا الملف ورقتان، والمعروض الآن «{sheet}».', 'data.manySheets_few': 'في هذا الملف {n} أوراق، والمعروض الآن «{sheet}».', 'data.manySheets_other': 'في هذا الملف {n} ورقة، والمعروض الآن «{sheet}».', 'data.changeSheet': 'تغيير الورقة',
    'data.sheetBuilt': 'بُنيت لوحة جديدة للورقة «{sheet}».', 'data.headerBuilt': 'تغيّرت الأعمدة، فأُعيد بناء اللوحة.',
    'data.sheetBack': 'تُعرض الورقة «{sheet}» باللوحة التي كانت لها.', 'data.headerBack': 'تُعرض اللوحة التي كانت لهذه الأعمدة.',
    'data.design': 'التصميم', 'data.rebuild': 'إعادة بناء اللوحة تلقائياً',
    'data.rebuildHint': 'يُستبدل التخطيط الحالي بتخطيط جديد يُبنى من الأعمدة. «تراجع» يعيد التخطيط السابق.',
    'data.rebuilt': 'بُنيت لوحة جديدة من البيانات.',
    'data.match': 'مطابقة الأعمدة المفقودة…',

    'type.number': 'رقم', 'type.date': 'تاريخ', 'type.category': 'فئة', 'type.text': 'نص',
    'role.measure': 'قيمة تُجمع', 'role.dimension': 'مجموعة', 'role.time': 'زمن', 'role.id': 'معرّف', 'role.text': 'نص حر',

    'update.dropHint': 'أفلِت الملف لتحديث هذه اللوحة أو بدء لوحة جديدة',
    'update.askTitle': 'ماذا تريد أن تفعل بهذا الملف؟',
    'update.askText': 'أفلتَّ الملف «{name}». هل تستخدمه بياناتٍ جديدة للوحة «{title}»، أم تبني منه لوحة مستقلة؟',
    'update.askOpenText': 'طُلب من «لوحة» فتح «{name}». هل تستخدمه بياناتٍ جديدة للوحة «{title}»، أم تبني منه لوحة مستقلة؟',
    'update.askUpdate': 'تحديث هذه اللوحة', 'update.askNew': 'بدء لوحة جديدة',
    'update.done': 'حُدّثت البيانات: {rows} ({delta}).',
    'update.deltaSame': 'العدد نفسه', 'update.deltaMore': 'بزيادة {n} عن السابق', 'update.deltaFewer': 'بنقص {n} عن السابق',
    'update.missing_one': 'عمود تستخدمه اللوحة غير موجود في البيانات الجديدة:', 'update.missing_two': 'عمودان تستخدمهما اللوحة غير موجودين في البيانات الجديدة:',
    'update.missing_few': '{n} أعمدة تستخدمها اللوحة غير موجودة في البيانات الجديدة:', 'update.missing_many': '{n} عموداً تستخدمها اللوحة غير موجودة في البيانات الجديدة:',
    'update.missing_other': '{n} عمود تستخدمها اللوحة غير موجودة في البيانات الجديدة:',
    'update.missingMore_one': 'وعمود آخر.', 'update.missingMore_two': 'وعمودان آخران.', 'update.missingMore_few': 'و{n} أعمدة أخرى.', 'update.missingMore_other': 'و{n} عموداً آخر.',
    'update.typeChanged_one': 'هذا العمود لم يعد يحتوي أرقاماً، فتعذّر حساب مجاميعه:', 'update.typeChanged_other': 'هذه الأعمدة لم تعد تحتوي أرقاماً، فتعذّر حساب مجاميعها:',
    'update.confirmTitle': 'لا يبدو أن هذه هي البيانات نفسها',
    'update.confirmSome': 'في «{name}» {found} فقط من أصل {total} من الأعمدة التي تستخدمها اللوحة. إن استخدمته فستطلب أغلب البطاقات عموداً بديلاً.',
    'update.confirmNone': 'ليس في «{name}» أي عمود من الأعمدة التي تستخدمها اللوحة وعددها {total}. الأرجح أنه ملف آخر.',
    'update.confirmUse': 'استخدامه على أي حال', 'update.confirmKeep': 'إبقاء البيانات الحالية',
    'update.kept': 'لم يتغيّر شيء. ما زالت اللوحة تعرض البيانات السابقة.',
    'store.reused': 'أعمدة هذا الملف هي أعمدة «{name}» نفسها، فاستُخدم تصميم لوحته.', 'store.startFresh': 'بدء تصميم جديد',
    'map.action': 'مطابقة الأعمدة', 'map.title': 'مطابقة الأعمدة المفقودة',
    'map.text': 'تستخدم اللوحة أعمدة غير موجودة في البيانات الحالية. اختر العمود الذي يحلّ محل كل منها، فتتبعه كل البطاقات وعوامل التصفية التي كانت تستخدمه، وتبقى طرق الحساب كما هي.',
    'map.none': 'تركه كما هو', 'map.apply': 'تطبيق', 'map.noChoice': 'لم يُطابَق أي عمود.',
    'map.done_one': 'طوبق عمود واحد، وأُعيد رسم البطاقات التي تستخدمه.', 'map.done_two': 'طوبق عمودان، وأُعيد رسم البطاقات التي تستخدمهما.',
    'map.done_few': 'طوبقت {n} أعمدة، وأُعيد رسم البطاقات التي تستخدمها.', 'map.done_other': 'طوبق {n} عموداً، وأُعيد رسم البطاقات التي تستخدمها.',
    'update.sheetChanged': 'الورقة الأصلية غير موجودة في هذا الملف، فاستُخدمت «{sheet}».',
    'update.noAccess': 'لم يسمح المتصفح بقراءة الملف الأصلي مرة أخرى. اختره بنفسك.',
    'update.fileGone': 'الملف «{name}» نُقل أو تغيّر اسمه. اختر نسخته الجديدة.',

    'state.typeTitle': 'هذا العمود لم يعد رقماً', 'state.typeText': '{fields} يحتوي نصاً في البيانات الحالية، فلا يمكن جمعه أو حساب متوسطه.', 'state.treatNumber': 'قراءته كأرقام',
    'state.noRows': 'لا توجد صفوف تطابق التصفية الحالية.',
    'state.missingTitle': 'عمود غير موجود', 'state.missingText': 'غير موجود في البيانات الحالية: {fields}.', 'state.pickReplacement': 'اختيار بديل',
    'state.errorTitle': 'تعذّر رسم هذا العنصر', 'state.errorQuery': 'حقوله لا تعمل معاً. افتحه وراجع القيم.',
    'state.errorRender': 'حدث خطأ أثناء رسمه.',
    'state.emptyPageTitle': 'هذه الصفحة فارغة', 'state.emptyPageText': 'أضف رسماً أو بطاقة رقم أو جدولاً لتبدأ.',

    'toast.visualDeleted': 'حُذف «{name}».', 'toast.pageDeleted': 'حُذفت الصفحة «{name}».',
    'toast.embedded': 'هذه نسخة مشارَكة تحمل بياناتها بداخلها. التغييرات هنا لا تُحفظ؛ صدّرها من جديد للاحتفاظ بها.',
    'toast.saveFailed': 'تعذّر الحفظ على هذا الجهاز (مساحة التخزين ممتلئة أو محجوبة). صدّر عملك قبل إغلاق الصفحة.',
    'toast.error': 'حدث خطأ. إن توقفت الصفحة عن الاستجابة فأعد تحميلها: آخر تصميم محفوظ باقٍ.',

    'a11y.dashboard': 'لوحة المعلومات', 'a11y.cardEdit': 'الأسهم تنقل هذه البطاقة، و Shift مع الأسهم يغيّر حجمها، و Delete يحذفها.',

    'warn.totalsExcluded_one': 'استُبعد صف إجمالي واحد حتى لا تُحسب المجاميع مرتين.', 'warn.totalsExcluded_two': 'استُبعد صفّا إجمالي حتى لا تُحسب المجاميع مرتين.',
    'warn.totalsExcluded_few': 'استُبعدت {n} صفوف إجمالي حتى لا تُحسب المجاميع مرتين.', 'warn.totalsExcluded_other': 'استُبعد {n} صف إجمالي حتى لا تُحسب المجاميع مرتين.',
    'warn.titleRows_one': 'تُجوهل صف عنوان واحد يسبق صف العناوين.', 'warn.titleRows_two': 'تُجوهل صفّا عنوان يسبقان صف العناوين.',
    'warn.titleRows_few': 'تُجوهلت {n} صفوف عنوان تسبق صف العناوين.', 'warn.titleRows_other': 'تُجوهل {n} صف عنوان يسبق صف العناوين.',
    'warn.multiHeader_two': 'العناوين موزّعة على صفّين، فدُمجا في اسم واحد لكل عمود.', 'warn.multiHeader_few': 'العناوين موزّعة على {n} صفوف، فدُمجت في اسم واحد لكل عمود.', 'warn.multiHeader_other': 'العناوين موزّعة على {n} صفاً، فدُمجت في اسم واحد لكل عمود.',
    'warn.headerOverride': 'الصف {n} مستخدَم صفاً للعناوين كما اخترت.',
    'warn.noHeader': 'لم يُعثر على صف عناوين، فأُعطيت الأعمدة أسماء عامة.',
    'warn.blankRows_one': 'حُذف صف فارغ واحد.', 'warn.blankRows_two': 'حُذف صفّان فارغان.', 'warn.blankRows_few': 'حُذفت {n} صفوف فارغة.', 'warn.blankRows_other': 'حُذف {n} صف فارغ.',
    'warn.repeatedHeader_one': 'حُذف صف عناوين مكرّر داخل البيانات.', 'warn.repeatedHeader_two': 'حُذف صفّا عناوين مكرّران داخل البيانات.',
    'warn.repeatedHeader_few': 'حُذفت {n} صفوف عناوين مكرّرة داخل البيانات.', 'warn.repeatedHeader_other': 'حُذف {n} صف عناوين مكرّر داخل البيانات.',
    'warn.footerRows_one': 'استُبعد صف ملاحظات واحد أسفل الجدول.', 'warn.footerRows_two': 'استُبعد صفّا ملاحظات أسفل الجدول.',
    'warn.footerRows_few': 'استُبعدت {n} صفوف ملاحظات أسفل الجدول.', 'warn.footerRows_other': 'استُبعد {n} صف ملاحظات أسفل الجدول.',
    'warn.duplicateColumns': 'تكرّرت هذه الأسماء في أكثر من عمود، فأُضيف رقم للتمييز بينها: {cols}.',
    'warn.unnamedColumns_one': 'عمود واحد بلا اسم، فأُعطي اسماً.', 'warn.unnamedColumns_two': 'عمودان بلا اسم، فأُعطيا اسمين.',
    'warn.unnamedColumns_few': '{n} أعمدة بلا اسم، فأُعطيت أسماء.', 'warn.unnamedColumns_other': '{n} عموداً بلا اسم، فأُعطيت أسماء.',
    'warn.ambiguousDates': 'تواريخ العمود «{col}» تحتمل تقديم اليوم أو الشهر، فاعتُمد تقديم اليوم.',
    'warn.invalidValues_one': 'قيمة واحدة في «{col}» تعذّرت قراءتها فتُركت فارغة.', 'warn.invalidValues_two': 'قيمتان في «{col}» تعذّرت قراءتهما فتُركتا فارغتين.',
    'warn.invalidValues_few': '{n} قيم في «{col}» تعذّرت قراءتها فتُركت فارغة.', 'warn.invalidValues_other': '{n} قيمة في «{col}» تعذّرت قراءتها فتُركت فارغة.',
    'warn.derivedPeriod': 'عُدّ العمود «{col}» فترة زمنية.',
    'warn.empty': 'هذه الورقة لا تحتوي على بيانات.',
    'warn.mergedSpellings_one': 'دُمجت صورة كتابة أخرى في «{col}» (حالة الأحرف أو المسافات أو أشكال الحروف) مع القيمة المطابقة لها.', 'warn.mergedSpellings_two': 'دُمجت صورتا كتابة أخريان في «{col}» (حالة الأحرف أو المسافات أو أشكال الحروف) مع القيم المطابقة لهما.',
    'warn.mergedSpellings_few': 'دُمجت {n} صور كتابة أخرى في «{col}» (حالة الأحرف أو المسافات أو أشكال الحروف) مع القيم المطابقة لها.', 'warn.mergedSpellings_other': 'دُمجت {n} صورة كتابة أخرى في «{col}» (حالة الأحرف أو المسافات أو أشكال الحروف) مع القيم المطابقة لها.',
    'warn.filledDown_one': 'مُلئت خلية فارغة واحدة في «{col}» (خلية مدمجة) بالتسمية التي فوقها.', 'warn.filledDown_two': 'مُلئت خليتان فارغتان في «{col}» (خلايا مدمجة) بالتسمية التي فوقهما.',
    'warn.filledDown_few': 'مُلئت {n} خلايا فارغة في «{col}» (خلايا مدمجة) بالتسمية التي فوقها.', 'warn.filledDown_other': 'مُلئت {n} خلية فارغة في «{col}» (خلايا مدمجة) بالتسمية التي فوقها.',
    'warn.otherTable_one': 'يبدأ جدول آخر من الصف {row} ولم يُدرج (صف واحد). لاستخدامه بدلاً من هذا الجدول اجعل صف العناوين {row}.', 'warn.otherTable_two': 'يبدأ جدول آخر من الصف {row} ولم يُدرج (صفّان). لاستخدامه بدلاً من هذا الجدول اجعل صف العناوين {row}.',
    'warn.otherTable_few': 'يبدأ جدول آخر من الصف {row} ولم يُدرج ({n} صفوف). لاستخدامه بدلاً من هذا الجدول اجعل صف العناوين {row}.', 'warn.otherTable_other': 'يبدأ جدول آخر من الصف {row} ولم يُدرج ({n} صفاً). لاستخدامه بدلاً من هذا الجدول اجعل صف العناوين {row}.',
    'warn.groupRows_one': 'نُقل صف عنوان مجموعة واحد إلى عمود جديد باسم «{col}».', 'warn.groupRows_two': 'نُقل صفّا عنوان مجموعة إلى عمود جديد باسم «{col}».',
    'warn.groupRows_few': 'نُقلت {n} صفوف عناوين مجموعات إلى عمود جديد باسم «{col}».', 'warn.groupRows_other': 'نُقل {n} صف عنوان مجموعة إلى عمود جديد باسم «{col}».',
    'warn.keptAsText_one': 'معظم قيم «{col}» أرقام أو تواريخ، لكن قيمة واحدة ليست كذلك، فبقي العمود نصاً. يمكنك تغيير نوعه من هنا.', 'warn.keptAsText_two': 'معظم قيم «{col}» أرقام أو تواريخ، لكن قيمتين ليستا كذلك، فبقي العمود نصاً. يمكنك تغيير نوعه من هنا.',
    'warn.keptAsText_few': 'معظم قيم «{col}» أرقام أو تواريخ، لكن {n} قيم ليست كذلك، فبقي العمود نصاً. يمكنك تغيير نوعه من هنا.', 'warn.keptAsText_other': 'معظم قيم «{col}» أرقام أو تواريخ، لكن {n} قيمة ليست كذلك، فبقي العمود نصاً. يمكنك تغيير نوعه من هنا.',
    'warn.numericDate': 'قُرئت الأرقام في «{col}» على أنها تواريخ.',
    'warn.mixedDateOrder_one': 'التواريخ في «{col}» تخلط بين يوم/شهر وشهر/يوم؛ قُرئ تاريخ واحد بالترتيب الأقل شيوعاً، يُرجى مراجعته.', 'warn.mixedDateOrder_two': 'التواريخ في «{col}» تخلط بين يوم/شهر وشهر/يوم؛ قُرئ تاريخان بالترتيب الأقل شيوعاً، يُرجى مراجعتهما.',
    'warn.mixedDateOrder_few': 'التواريخ في «{col}» تخلط بين يوم/شهر وشهر/يوم؛ قُرئت {n} تواريخ بالترتيب الأقل شيوعاً، يُرجى مراجعتها.', 'warn.mixedDateOrder_other': 'التواريخ في «{col}» تخلط بين يوم/شهر وشهر/يوم؛ قُرئ {n} تاريخاً بالترتيب الأقل شيوعاً، يُرجى مراجعتها.',
    'warn.mixedCurrency': 'العمود «{col}» يجمع أكثر من عملة ({symbols})، لذلك تُجمع قيمه أرقاماً مجرّدة.',
    'warn.unitStripped': 'أُزيلت الوحدة «{unit}» من «{col}» حتى يمكن جمع قيمه.',
    'warn.decimalComma': 'قُرئت الأرقام في «{col}» باعتبار الفاصلة علامة عشرية.',
    'warn.ambiguousNumbers': 'الأرقام في «{col}» تستخدم الفاصلة والنقطة بشكل غير متّسق، وقد تُقرأ بعض القيم بحجم خاطئ؛ يُرجى مراجعتها.',

    'viz.rowCount_one': 'صف واحد', 'viz.rowCount_two': 'صفّان', 'viz.rowCount_few': '{n} صفوف', 'viz.rowCount_many': '{n} صفاً', 'viz.rowCount_other': '{n} صف',
    'viz.noShare': 'لا يمكن عرض القيم السالبة كحصص من الكل', 'viz.periods': 'يُعرض {n} من {total} فترة',
    'empty.noData': 'لا بيانات ضمن هذه التصفية', 'viz.share': 'النسبة', 'viz.more': '+{n} أخرى', 'viz.error': 'تعذّر رسم هذا العنصر',
    'viz.target': 'الهدف', 'viz.ofTarget': 'من الهدف', 'viz.rows': 'صف', 'viz.showingFirst': 'عرض أول {n} من {total}', 'viz.sortBy': 'ترتيب حسب',
    'kpi.vsPrevious': 'عن الفترة السابقة',
    'viz.heatmap': 'خريطة حرارية',
    'viz.radar': 'راداري',
    'viz.funnel': 'قمع',
    'viz.waterfall': 'شلال',
    'viz.sunburst': 'شمسي',
    'viz.sankey': 'تدفق',
    'viz.race': 'سباق الأشرطة',
    'viz.forecast': 'المتوقع',
    'viz.likely': 'النطاق المرجّح',
    'viz.play': 'تشغيل',
    'viz.pause': 'إيقاف مؤقت',
    'viz.timeline': 'الفترة',
    'viz.ofFirst': 'من المرحلة الأولى',
    'viz.weeks': 'أحدث {n} من {total} أسبوعاً',
    'viz.radarFew': 'يحتاج المخطط الراداري إلى ثلاث مجموعات على الأقل',
    'viz.needSplit': 'اختر عموداً ثانياً في «التقسيم حسب»',
    'viz.needRace': 'يحتاج السباق إلى تاريخ للتجميع وعمود للتقسيم',
    'palette.muscat': 'مسقط',
    'props.forecast': 'عدد الفترات المتوقعة',
    'props.forecastHint': 'اتركه فارغاً لإلغاء التوقع. يتطلب قيمة واحدة على محور زمني.',
    'props.highlight': 'إبراز هذه البطاقة',
    'props.cumulative': 'مجموع تراكمي',
    'props.cardFilters': 'في هذه البطاقة فقط',
    'props.removeFilter': 'إزالة هذا المرشّح',
    'ask.open': 'اسأل بياناتك',
    'ask.placeholder': 'مثال: أعلى 5 منتجات حسب المبيعات',
    'ask.try': 'أسئلة يمكن لهذا الجدول الإجابة عنها',
    'ask.go': 'اسأل',
    'ask.clear': 'مسح السؤال',
    'ask.read': 'فُهم على أنه',
    'ask.unused': 'كلمات لم تُستخدم: {words}',
    'ask.add': 'إضافة إلى اللوحة',
    'ask.filter': 'تصفية اللوحة بهذا',
    'ask.added': 'أُضيفت إلى «{page}».',
    'ask.unknownTitle': 'لم أجد ما يطابق السؤال في هذا الجدول',
    'ask.unknownText': 'استخدم اسم عمود أو قيمة من البيانات. الأعمدة هي: {cols}.',
    'ask.filtersOn': 'محسوب وفق عوامل التصفية المفعّلة الآن.',
    'ask.local': 'الإجابة من هذا الجهاز، ولا يُرسل أي شيء.',
    'insights.title': 'أبرز ما في البيانات',
    'insights.hide': 'إخفاء أبرز ما في البيانات',
    'insights.show': 'إظهار أبرز ما في البيانات',
    'insights.none': 'لا يوجد ما يلفت النظر في الصفوف المعروضة.',
    'insights.open': 'عرض الرسم',
    'insights.explain': 'تفسير التغيّر',
    'insights.explainTitle': '{m}: ما الذي تغيّر',
    'insights.explainText': '{a} في {t0} ثم {b} في {t1}، أي تغيّر بمقدار {d}.',
    'insights.by': 'التقسيم حسب',
    'insights.noChange': 'لا يوجد تغيّر لتفسيره.',
    'insights.noExplain': 'يمكن تفسير التغيّر عندما يحتوي الجدول على عمود تاريخ وقيمة قابلة للجمع.',
    'present.start': 'عرض تقديمي',
    'present.next': 'التالي',
    'present.prev': 'السابق',
    'present.exit': 'إنهاء العرض',
    'present.play': 'تشغيل تلقائي',
    'present.pause': 'إيقاف مؤقت',
    'present.of': '{n} من {total}',
    'nav.main': 'الرئيسية',
    'nav.dash': 'اللوحة',
    'nav.ask': 'اسأل',
    'nav.insights': 'الأبرز',
    'nav.filters': 'التصفية',
    'nav.more': 'المزيد',
    'nav.done': 'عرض اللوحة',
    'nav.share': 'مشاركة',
    'app.install': 'تثبيت «لوحة» على هذا الهاتف',
    'app.installDesk': 'تثبيت «لوحة»',
    'app.installText': 'يفتح مثل أي تطبيق ويعمل دون إنترنت.',
    'app.installIos': 'في Safari اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».',
    'app.installed': 'تم تثبيت «لوحة».',
    'app.updateReady': 'يتوفر إصدار جديد من «لوحة».',
    'app.updateNow': 'استخدمه الآن',
    'props.missingKeep': 'إبقاؤه كما هو'
  };

  I.strings = { en: en, ar: ar };
  I.lang = 'ar';
  I.dir = 'rtl';
  I.digits = 'latn';
  var cache = {};

  // Other modules (core, visuals) may register their own strings: XD.i18n.extend('ar', { 'viz.x': '…' }).
  I.extend = function (lang, table) {
    var target = I.strings[lang];
    if (!target || !table) return;
    for (var k in table) if (!Object.prototype.hasOwnProperty.call(target, k)) target[k] = table[k];
  };
  I.setLang = function (lang) {
    I.lang = lang === 'en' ? 'en' : 'ar';
    I.dir = I.lang === 'ar' ? 'rtl' : 'ltr';
    cache = {};
  };
  I.setDigits = function (digits) { I.digits = digits === 'arab' ? 'arab' : 'latn'; cache = {}; };
  I.locale = function () { return (I.lang === 'ar' ? 'ar' : 'en') + '-u-ca-gregory-nu-' + I.digits; };

  function plural(n) {
    try {
      var key = 'pr:' + I.lang;
      var pr = cache[key] || (cache[key] = new Intl.PluralRules(I.lang));
      return pr.select(n);
    } catch (_) { return n === 1 ? 'one' : 'other'; }
  }
  function lookup(key, vars) {
    var table = I.strings[I.lang] || en;
    if (vars && typeof vars.count === 'number') {
      var form = key + '_' + plural(vars.count);
      if (form in table) return table[form];
      if ((key + '_other') in table) return table[key + '_other'];
      if (form in en) return en[form];
      if ((key + '_other') in en) return en[key + '_other'];
    }
    if (key in table) return table[key];
    if (key in en) return en[key];
    if ((key + '_other') in table) return table[key + '_other'];
    return null;
  }
  I.has = function (key) { return typeof key === 'string' && lookup(key, null) != null; };
  // A counted noun in the right plural form: count('rows', 286) -> "286 rows" / "٢٨٦ صفاً".
  I.count = function (kind, n) { n = Number(n) || 0; return I.t('count.' + kind, { n: n, count: n }); };
  I.t = function (key, vars) {
    if (vars && typeof vars.n === 'number' && vars.count == null) vars = Object.assign({ count: vars.n }, vars);
    var s = lookup(key, vars);
    if (s == null) return String(key);
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, function (m, name) {
      var v = vars[name];
      if (v == null) return m;
      return typeof v === 'number' ? I.num(v) : String(v);
    });
  };

  function nf(opts, tag) {
    var key = 'nf:' + tag;
    if (!cache[key]) {
      try { cache[key] = new Intl.NumberFormat(I.locale(), opts); }
      catch (_) { cache[key] = { format: function (v) { return String(v); } }; }
    }
    return cache[key];
  }
  // Grouped number, at most two decimals, in the chosen numeral system.
  I.num = function (v) {
    if (v == null || (typeof v === 'number' && !isFinite(v))) return '—';
    return nf({ maximumFractionDigits: 2 }, 'n').format(v);
  };
  // No grouping (years, ids).
  I.plain = function (v) { return nf({ useGrouping: false, maximumFractionDigits: 0 }, 'p').format(v); };
  function df(opts, tag) {
    var key = 'df:' + tag;
    if (!cache[key]) {
      try { cache[key] = new Intl.DateTimeFormat(I.locale(), opts); }
      catch (_) { cache[key] = { format: function (d) { return new Date(d).toISOString().slice(0, 10); } }; }
    }
    return cache[key];
  }
  // Data dates are UTC midnights.
  I.date = function (ms) { return df({ year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }, 'd').format(new Date(ms)); };
  I.monthYear = function (ms) { return df({ year: 'numeric', month: 'long', timeZone: 'UTC' }, 'my').format(new Date(ms)); };
  // Wall-clock moments (file refreshed, session saved) are local.
  I.dateTime = function (ms) { return df({ year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, 'dt').format(new Date(ms)); };
  I.when = function (ms) {
    var d = new Date(ms), now = new Date();
    var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    if (sameDay) return df({ hour: 'numeric', minute: '2-digit' }, 'tm').format(d);
    if (d.getFullYear() === now.getFullYear()) return df({ month: 'short', day: 'numeric' }, 'md').format(d);
    return df({ year: 'numeric', month: 'short', day: 'numeric' }, 'ymd').format(d);
  };
})(globalThis.XD = globalThis.XD || {});
