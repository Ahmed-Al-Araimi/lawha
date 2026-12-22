# Third-party notices

Lawha (`dist/Lawha.html`, `docs/index.html`, the released `Lawha.html` and the Windows exe) is © 2026 Ahmed Al Araimi
and released under the [MIT License](LICENSE). It includes the following third-party software, each under its own
license. Their copyright notices are kept in the embedded copies.

| Component | Version | Used for | License |
|---|---|---|---|
| [SheetJS Community Edition](https://sheetjs.com) (`xlsx`) | 0.20.3 | Reading `.xlsx`, `.xls`, `.xlsm`, `.csv` and `.tsv` files | Apache License 2.0 |
| [Apache ECharts](https://echarts.apache.org) | 5.5.1 | Drawing the charts | Apache License 2.0 |
| [IBM Plex Sans Arabic](https://github.com/IBM/plex) (via `@fontsource/ibm-plex-sans-arabic`) | 5.3.0 | The app font, Latin and Arabic, weights 400 to 700 | SIL Open Font License 1.1 |
| [Reem Kufi](https://github.com/aliftype/reem-kufi) (via `@fontsource/reem-kufi`) | 5.3.1 | Product name and large titles, weight 600 | SIL Open Font License 1.1 |
| [Electron](https://www.electronjs.org) (Windows app only) | 45.3.2 | The desktop window around the same page | MIT License |
| [Chromium](https://www.chromium.org) (inside Electron) | as shipped with Electron | The rendering engine of the Windows app | BSD-style and others; the full list is `LICENSES.chromium.html` inside the exe |

Build and test tools that are not shipped (`electron-builder`, `puppeteer-core`) are listed in `package.json`.

## SheetJS Community Edition

Copyright (C) 2013-present SheetJS LLC.
Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with
the License. You may obtain a copy of the License at <http://www.apache.org/licenses/LICENSE-2.0>. Unless required by
applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language
governing permissions and limitations under the License.

Embedded unchanged (`xlsx.full.min.js`).

## Apache ECharts

Apache ECharts
Copyright 2017-2024 The Apache Software Foundation

This product includes software developed at The Apache Software Foundation (https://www.apache.org/).

Licensed under the Apache License, Version 2.0 (<http://www.apache.org/licenses/LICENSE-2.0>), distributed on an
"AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND.

**Modification:** `scripts/build.mjs` changes one detail of the embedded `echarts.min.js`: the index of its internal
text-measuring LRU cache is created with `Object.create(null)` instead of `{}` (two places), so that a chart label such
as `__proto__` or `constructor` cannot corrupt the cache.

## IBM Plex Sans Arabic

Copyright 2019 IBM Corp. All rights reserved.

This Font Software is licensed under the SIL Open Font License, Version 1.1, available with a FAQ at
<https://openfontlicense.org>. The font files are embedded unchanged (WOFF2, as packaged by Fontsource) in the page and,
for the start-mode window of the Windows app, in `desktop/fonts/`.

## Reem Kufi

Copyright 2015-2022 The Reem Kufi Project Authors (https://github.com/aliftype/reem-kufi).

This Font Software is licensed under the SIL Open Font License, Version 1.1, available with a FAQ at
<https://openfontlicense.org>. The font files are embedded unchanged (WOFF2, as packaged by Fontsource) in the page.

## Electron

Copyright (c) Electron contributors. Copyright (c) 2013-2020 GitHub Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and
this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED. The exe also carries Electron's
`LICENSE.electron.txt` and Chromium's `LICENSES.chromium.html`.
