// XD.viz ECharts option builders (canvas visuals):
// bar, column, line, area, combo, pie, donut, scatter, treemap, gauge.
// Each builder takes env = { type, visual, N, ctx, T, F, P, size:{w,h}, sel, reduced }
// and returns { option, keys, indexMap?, pick } where pick is how a click maps
// to a category: 'mark' | 'nearest' | 'column' | 'none'.
(function (XD) {
  'use strict';
  var viz = (XD.viz = XD.viz || {});
  var charts = (viz._charts = viz._charts || {});

  var DIM = 0.26; // opacity of marks outside the current selection
  var MAX_SERIES = 30;

  function U() { return viz._u; }
  function C() { return viz.color; }

  function colorAt(env, i) { return C().seriesColor(env.P, i, env.T.surface); }

  // The shell keeps one colour slot per member of a field (from the unfiltered data), so a region keeps
  // its colour under any filter and across charts. -> slot per key, or null when any member has no slot.
  function slotsFor(env, field, keys) {
    var f = env.ctx && env.ctx.colorSlot;
    if (typeof f !== 'function' || field == null || !keys || !keys.length) return null;
    var out = [], seen = Object.create(null);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], slot = -1;
      if (k && typeof k === 'object' && k.other) { out.push(-2); continue; } // the folded "Other" bucket is always grey
      try { slot = f(field, k); } catch (e) { slot = -1; }
      if (typeof slot !== 'number' || !(slot >= 0) || seen[slot]) return null;
      seen[slot] = true;
      out.push(slot);
    }
    return out;
  }
  function otherColor(env) { return C().mix(env.T.muted, env.T.surface, 0.35); }

  function niceStep(x) {
    if (!(x > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(x))), m = x / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }

  // Rows a horizontal legend needs inside maxW (same arithmetic as the chart library's own layout).
  function legendRows(env, names, maxW, gap) {
    var u = U(), font = '12px ' + env.T.fontFamily, rows = 1, x = 0;
    for (var i = 0; i < names.length; i++) {
      var nm = names[i] && names[i].name != null ? names[i].name : names[i];
      var wd = u.textWidth(u.truncate(String(nm), 28), font) + 10 + 5;
      if (x > 0 && x + wd > maxW) { rows++; x = 0; }
      x += wd + gap;
    }
    return rows;
  }
  function legendHeight(rows, gap) { return 16 + rows * 14 + (rows - 1) * gap; }

  function isOther(env, name) {
    var o = U().t(env.ctx, 'viz.other');
    return name === o || name === 'Other' || name === 'أخرى' || name === 'Others';
  }

  // ---------------------------------------------------------------- shared option parts
  function base(env) {
    var T = env.T;
    return {
      backgroundColor: 'transparent',
      textStyle: { fontFamily: T.fontFamily, color: T.text },
      animation: !env.reduced && env.N.n <= 800,
      // The first drawing builds up mark by mark (under a second in all); a filter answers at once.
      animationDuration: 620,
      animationDelay: function (i) { return Math.min(240, (i || 0) * 14); },
      animationDurationUpdate: 320,
      animationDelayUpdate: 0,
      animationEasing: 'cubicOut',
      animationEasingUpdate: 'cubicInOut',
      tooltip: U().tooltipBase(env.ctx, T)
    };
  }

  function legend(env, names, extra) {
    var T = env.T, F = env.F, rtl = F.dir === 'rtl', u = U();
    var o = {
      show: true,
      type: 'scroll',
      top: 0,
      orient: 'horizontal',
      align: rtl ? 'right' : 'left',
      icon: 'roundRect',
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 14,
      padding: [4, 4, 4, 4],
      textStyle: { color: T.text2, fontSize: 12, fontFamily: T.fontFamily, lineHeight: 14 },
      inactiveColor: C().mix(T.muted, T.surface, 0.55),
      pageIconColor: T.muted,
      pageIconInactiveColor: T.grid,
      pageIconSize: 9,
      pageButtonItemGap: 4,
      pageTextStyle: { color: T.muted, fontSize: 11, fontFamily: T.fontFamily },
      formatter: function (name) { return F.cLabel(u.truncate(name, 28)); },
      data: names
    };
    if (extra && extra.type === 'plain') { o.type = 'plain'; o.width = Math.max(40, env.size.w - 8); }
    o[rtl ? 'right' : 'left'] = 0;
    if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    // ECharts lays legend items out left to right; in RTL the first series belongs on the right.
    // Only when everything fits on one row: a paged legend must still start with the first series.
    if (rtl && o.orient === 'horizontal' && names.length > 1) {
      var need = 12, font = '12px ' + T.fontFamily;
      for (var i = 0; i < names.length; i++) need += u.textWidth(u.truncate(String(names[i] && names[i].name != null ? names[i].name : names[i]), 28), font) + 10 + 5 + o.itemGap;
      if (need <= env.size.w) o.data = names.slice().reverse();
    }
    return o;
  }

  function valueAxis(env, si, extra, maxAbs) {
    var T = env.T, F = env.F;
    var scaled = maxAbs > 0 ? F.axisScale(maxAbs, si) : null;
    var o = {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: T.muted, fontSize: 11, fontFamily: T.fontFamily, margin: 10, hideOverlap: true,
        formatter: function (v) { return scaled ? U().numLabel(scaled(v), F.dir) : F.cCompact(v, si); }
      },
      splitLine: { show: true, lineStyle: { color: T.grid, width: 1, type: 'solid' } },
      axisPointer: { show: false }
    };
    if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }

  function sliderZoom(env, extra) {
    var T = env.T, c = C();
    var o = {
      type: 'slider',
      show: true,
      brushSelect: false,
      showDetail: false,
      showDataShadow: false,
      zoomLock: false,
      borderColor: 'transparent',
      borderRadius: 6,
      backgroundColor: c.alpha(T.text, 0.05),
      fillerColor: c.alpha(T.text, 0.16),
      handleIcon: 'circle',
      handleSize: '100%',
      handleStyle: { color: T.muted, borderColor: T.surface, borderWidth: 1 },
      moveHandleSize: 0,
      emphasis: { handleStyle: { color: T.text, borderColor: T.surface }, moveHandleStyle: { color: 'transparent' } },
      dataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } },
      selectedDataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } },
      textStyle: { color: T.muted, fontFamily: T.fontFamily, fontSize: 10 }
    };
    Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }

  function maxWordWidth(list, font) {
    var u = U(), longest = '', n = list.length, step = Math.max(1, Math.ceil(n / 300));
    var max = 0;
    for (var i = 0; i < n; i += step) {
      var words = String(list[i]).split(/\s+/);
      for (var k = 0; k < words.length; k++) {
        if (words[k].length > longest.length) longest = words[k];
        if (n <= 60) max = Math.max(max, u.textWidth(words[k], font));
      }
    }
    return Math.max(max, u.textWidth(longest, font));
  }

  /** Greedy wrap onto at most two lines at word boundaries; the second line is ellipsised if needed. */
  function wrapTwo(str, maxW, font) {
    var u = U(), words = String(str).split(/\s+/).filter(Boolean);
    if (words.length < 2 || u.textWidth(str, font) <= maxW) return [String(str)];
    var line1 = words[0], i = 1;
    while (i < words.length && u.textWidth(line1 + ' ' + words[i], font) <= maxW) line1 += ' ' + words[i++];
    if (i >= words.length) return [line1];
    var line2 = words.slice(i).join(' ');
    if (u.textWidth(line2, font) > maxW) {
      while (line2.length > 1 && u.textWidth(line2 + '\u2026', font) > maxW) line2 = line2.slice(0, -1);
      line2 = line2.trimEnd() + '\u2026';
    }
    return [line1, line2];
  }

  function tipRowsLimit(rows, env) {
    var max = 12;
    if (rows.length <= max) return { rows: rows, more: null };
    return { rows: rows.slice(0, max), more: U().t(env.ctx, 'viz.more', { n: env.F.int(rows.length - max) }) };
  }

  // ---------------------------------------------------------------- forecast (line and area)
  var DAY_MS = 86400000;
  // The newest period is still filling up when the data stops before the period does: it is not learned from.
  function partialLast(env) {
    var u = U(), N = env.N, k = N.keys && N.keys[N.n - 1], meta = u.columnMeta(env.ctx, env.visual.dimension);
    if (!k || !u.isNum(k.max) || k.max - k.min <= 7 * DAY_MS || !meta || !u.isNum(meta.max) || !(meta.distinct > N.n * 2)) return false;
    return meta.max < k.max - DAY_MS;
  }
  // visual.forecast = number of periods to look ahead. -> { N (axis extended), lo, mid, hi, from } or null
  function forecastOf(env) {
    var v = env.visual, N = env.N, want = Math.min(60, Math.floor(+v.forecast || 0)), F = env.F;
    if (!(want > 0) || !/^(line|area)$/.test(env.type) || !XD.forecast || N.series.length !== 1 || !N.keys || N.n < 6) return null;
    if (v.sort && v.sort.by === 'label' && v.sort.dir === 'desc') return null;
    var keys = N.keys, real = keys.filter(function (k) { return k && typeof k === 'object' && U().isNum(k.min); }).length;
    if (real < N.n) return null; // a blank bucket sits on the axis: there is no single next period
    var grain = (env.result && env.result.grain) || 'month', cut = partialLast(env) ? 1 : 0, known = N.n - cut;
    var add = U().additive(N.series[0].agg);
    var run = XD.forecast.run(N.series[0].data.slice(0, known).map(function (x) { return x == null && add ? 0 : x; }), { horizon: want + cut, season: XD.forecast.season(grain) });
    if (!run) return null;
    var next = XD.forecast.nextBuckets(keys[N.n - 1], grain, want), total = N.n + want, blank = function () { return new Array(total).fill(null); };
    var out = { lo: blank(), mid: blank(), hi: blank(), from: known, run: run };
    var last = N.series[0].data[known - 1];
    out.lo[known - 1] = out.mid[known - 1] = out.hi[known - 1] = last == null ? 0 : last;
    run.values.forEach(function (x, i) { out.mid[known + i] = x; out.lo[known + i] = run.lo[i]; out.hi[known + i] = run.hi[i]; });
    var s0 = N.series[0];
    out.N = Object.assign({}, N, {
      n: total, cats: N.cats.concat(next.map(function (k) { return F.date(k.min, grain); })),
      keys: keys.concat(next.map(function () { return undefined; })),
      series: [Object.assign({}, s0, { data: s0.data.concat(new Array(want).fill(null)) })]
    });
    return out;
  }

  // ---------------------------------------------------------------- bar / column / line / area / combo
  function axisChart(env) {
    var u = U(), c = C();
    var type = env.type, N = env.N, T = env.T, F = env.F, visual = env.visual, ctx = env.ctx;
    var rtl = F.dir === 'rtl', horizontal = type === 'bar';
    var ahead = forecastOf(env), realKeys = N.keys;
    if (ahead) N = env.N = ahead.N;
    var w = env.size.w, h = env.size.h, n = N.n, sel = env.sel;
    var series = N.series.slice(0, MAX_SERIES), S = series.length;
    var multi = S > 1;
    var showLabels = !!visual.showLabels && h >= 140 && w >= 170;
    var isLineType = type === 'line' || type === 'area';
    var comboLine = type === 'combo' && S >= 2 ? S - 1 : -1;
    var barCount = isLineType ? 0 : comboLine >= 0 ? S - 1 : S;
    var stacked = !!visual.stacked && (type === 'area' ? S > 1 : barCount > 1) && type !== 'line';
    var font12 = '12px ' + T.fontFamily;
    var showLegend = multi && h >= 140;
    var legendNames = series.map(function (s) { return s.name; });
    var lgRows = showLegend ? legendRows(env, legendNames, w - 16, 14) : 0;
    // A few series wrap onto a second (or third) row; only a long list pages.
    var lgPlain = showLegend && lgRows <= (h >= 280 ? 3 : 2);
    if (lgPlain && lgRows > 1) lgRows = legendRows(env, legendNames, w - 16, 10);
    var legendH = showLegend ? (lgPlain ? legendHeight(lgRows, 10) : 30) : 0;
    var catNames = N.cats;
    var rotatePad = 0;
    var rd = env.result && env.result.dimension;
    env.timeAxis = !!(rd && typeof rd === 'object' && (rd.type === 'date' || rd.grain)) || (N.keys.length > 0 && N.keys[0] !== null && typeof N.keys[0] === 'object' && 'min' in N.keys[0]);

    // Stack extents (for label-fit estimates and stacked rounding).
    var maxTotal = 0, topIdx = null, stackTotals = null;
    if (stacked) {
      topIdx = new Array(n);
      stackTotals = new Array(n);
      for (var ci = 0; ci < n; ci++) {
        var sum = 0, top = -1;
        for (var sj = 0; sj < S; sj++) {
          if (sj === comboLine) continue;
          var sv = series[sj].data[ci];
          if (sv != null && sv > 0) { sum += sv; top = sj; }
        }
        topIdx[ci] = top;
        stackTotals[ci] = sum;
        if (sum > maxTotal) maxTotal = sum;
      }
    }

    // ---- category axis planning
    var maxLab = u.maxTextWidth(catNames, font12);
    var zoom = false, win = n, winStart = 0, catAxisLabel, plotW, plotH, dataZoom = [];
    var labelBase = {
      color: T.text2, fontSize: 12, fontFamily: T.fontFamily, margin: 10, overflow: 'truncate', ellipsis: '\u2026',
      formatter: function (v) { return F.cLabel(v); }
    };

    if (horizontal) {
      var labW = Math.round(u.clamp(maxLab + 2, 28, Math.max(60, Math.min(w * 0.36, 200))));
      plotH = Math.max(40, h - legendH - 34);
      var rowMin = multi && !stacked ? Math.max(18, S * 8 + 8) : 15;
      zoom = n * rowMin > plotH;
      win = zoom ? Math.max(3, Math.floor(plotH / Math.max(26, rowMin * 1.25))) : n;
      plotW = Math.max(60, w - labW - 40);
      catAxisLabel = Object.assign({}, labelBase, { width: labW, interval: 0 });
      if (zoom) {
        var vz = { yAxisIndex: 0, width: u.coarse() ? 14 : 8, top: legendH + 10, bottom: 30, startValue: 0, endValue: win - 1, orient: 'vertical' };
        vz[rtl ? 'left' : 'right'] = 3;
        dataZoom = [
          sliderZoom(env, vz),
          // The wheel always scrolls the page; the inner list moves by dragging it or its slider.
          { type: 'inside', disabled: u.coarse(), yAxisIndex: 0, zoomOnMouseWheel: false, moveOnMouseWheel: false, moveOnMouseMove: true, startValue: 0, endValue: win - 1 }
        ];
      }
    } else {
      plotW = Math.max(60, w - 62 - (comboLine >= 0 ? 46 : 0));
      plotH = Math.max(40, h - legendH - 44);
      var groupBars = stacked ? 1 : Math.max(1, barCount);
      // Periods stay readable as thin bars, so a time axis shows every bucket whenever it can.
      var minSlot = isLineType ? 2.5 : env.timeAxis ? Math.max(6, groupBars * 4 + 2) : Math.max(12, groupBars * 6 + 6);
      zoom = n * minSlot > plotW;
      win = zoom ? Math.max(4, Math.floor(plotW / (isLineType ? 7 : env.timeAxis ? Math.max(10, minSlot * 1.25) : Math.max(24, minSlot * 1.5)))) : n;
      if (win > n) win = n;
      // When a window is unavoidable it opens on the latest periods, not the oldest.
      winStart = zoom && env.timeAxis ? n - win : 0;
      var slot = plotW / Math.max(1, win);
      if (isLineType) {
        catAxisLabel = Object.assign({}, labelBase, { width: Math.min(Math.ceil(maxLab) + 2, 130), hideOverlap: true });
      } else if (maxLab + 10 <= slot) {
        catAxisLabel = Object.assign({}, labelBase, { interval: 0, overflow: 'none' });
      } else if (slot >= 40 && maxWordWidth(catNames, font12) <= slot - 8 && maxLab <= (slot - 8) * 1.9) {
        // Two short lines read better than a tilt, in Arabic especially.
        var wrapped = Object.create(null);
        catNames.forEach(function (name) {
          if (!(name in wrapped)) wrapped[name] = wrapTwo(name, slot - 8, font12).map(function (l) { return F.cLabel(l); }).join('\n');
        });
        catAxisLabel = Object.assign({}, labelBase, {
          interval: 0, overflow: 'none', lineHeight: 15,
          formatter: function (v) { return wrapped[v] != null ? wrapped[v] : F.cLabel(v); }
        });
      } else if (slot >= 84) {
        catAxisLabel = Object.assign({}, labelBase, { interval: 0, width: Math.floor(slot - 10) });
      } else if (env.timeAxis) {
        // Periods read fine with some labels left out; tilting two dozen month names does not.
        catAxisLabel = Object.assign({}, labelBase, { width: Math.min(Math.ceil(maxLab) + 2, 130), hideOverlap: true, overflow: 'none' });
      } else if (h < 190) {
        // Too short to afford tilted labels: keep them flat and let some drop out.
        catAxisLabel = Object.assign({}, labelBase, {
          width: Math.round(Math.min(maxLab + 2, Math.max(48, slot * 1.7))), hideOverlap: true
        });
      } else {
        var rotW = Math.round(Math.min(maxLab + 2, u.clamp(h * 0.42, 56, 132)));
        catAxisLabel = Object.assign({}, labelBase, {
          rotate: 38, width: rotW, interval: slot >= 16 ? 0 : 'auto', hideOverlap: true, margin: 8
        });
        // A tilted label hangs towards the left of its tick; keep the outermost one inside the card.
        rotatePad = Math.max(0, Math.round(rotW * 0.79 - slot / 2 - (rtl ? 4 : 46)));
      }
      if (zoom) {
        dataZoom = [
          sliderZoom(env, { xAxisIndex: 0, height: 8, bottom: 4, left: 16, right: 16, startValue: winStart, endValue: winStart + win - 1 }),
          { type: 'inside', xAxisIndex: 0, zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: 'shift', moveOnMouseMove: true, startValue: winStart, endValue: winStart + win - 1 }
        ];
      }
    }

    var catAxis = {
      type: 'category',
      data: catNames,
      inverse: horizontal ? true : rtl,
      boundaryGap: !(isLineType && n > 1),
      axisLine: { show: true, lineStyle: { color: T.border } },
      axisTick: { show: false },
      axisLabel: catAxisLabel,
      splitLine: { show: false },
      axisPointer: { label: { show: false } }
    };
    if (isLineType && n > 1) catAxis.boundaryGap = false;
    if (horizontal) catAxis.position = rtl ? 'right' : 'left';

    var valSplit = plotH < 190 ? 3 : 5;
    var vmax = 0, lineMax = 0, dmin = Infinity, dmax = -Infinity, anyPos = false, anyNeg = false;
    series.forEach(function (s, si) {
      s.data.forEach(function (x) {
        if (x == null) return;
        if (si === comboLine) { if (Math.abs(x) > lineMax) lineMax = Math.abs(x); return; }
        if (Math.abs(x) > vmax) vmax = Math.abs(x);
        if (x < dmin) dmin = x;
        if (x > dmax) dmax = x;
        if (x > 0) anyPos = true; else if (x < 0) anyNeg = true;
      });
    });
    if (stacked) vmax = Math.max(vmax, maxTotal);
    if (ahead) ahead.hi.forEach(function (x) { if (x != null && Math.abs(x) > vmax) vmax = Math.abs(x); });
    if (horizontal) {
      var tickW = u.textWidth(F.axisScale(vmax, 0)(vmax), '11px ' + T.fontFamily) + 22;
      valSplit = Math.round(u.clamp(plotW / (tickW * 1.9), 2, 5));
    }
    var valPrimary = valueAxis(env, 0, { splitNumber: valSplit, scale: false }, vmax);
    if (type === 'line' && !ahead && dmin <= dmax && dmin > 0 && (dmax - dmin) / dmax < 0.3) {
      // A narrow band far from zero: start the axis just under the data. The floor comes from the data
      // alone, so the card and its enlarged view share one baseline.
      var bandStep = niceStep((dmax - dmin) / 4 || dmax / 10);
      valPrimary.scale = true;
      valPrimary.min = Math.max(0, +(Math.floor((dmin - (dmax - dmin) * 0.15) / bandStep) * bandStep).toPrecision(12));
    }
    // Only negative bars: zero stays on the label side, so the bars still grow out of their labels.
    var allNeg = horizontal && anyNeg && !anyPos;
    if (showLabels && !isLineType) {
      var hasNeg = series.some(function (s, si) { return si !== comboLine && s.data.some(function (x) { return x != null && x < 0; }); });
      if (hasNeg) valPrimary.boundaryGap = [horizontal ? '20%' : '12%', 0];
    }
    if (horizontal) valPrimary.inverse = allNeg ? !rtl : rtl;
    else valPrimary.position = rtl ? 'right' : 'left';

    var valAxes = [valPrimary];
    var top = legendH + (showLabels && !horizontal ? 22 : 12);
    if (plotH < 110) valPrimary.splitNumber = 2;
    if (comboLine >= 0 && h < 190) {
      valAxes.push(valueAxis(env, comboLine, { position: rtl ? 'left' : 'right', splitLine: { show: false }, alignTicks: true, splitNumber: valPrimary.splitNumber }, lineMax));
    } else if (comboLine >= 0) {
      var nameStyle = { color: T.muted, fontSize: 11, fontFamily: T.fontFamily, padding: [0, 0, 2, 0] };
      valPrimary.name = F.cLabel(u.truncate(series.length === 2 ? series[0].name : '', 22));
      valPrimary.nameGap = 10;
      valPrimary.nameTextStyle = Object.assign({ align: rtl ? 'right' : 'left' }, nameStyle);
      valAxes.push(valueAxis(env, comboLine, {
        position: rtl ? 'left' : 'right',
        splitLine: { show: false },
        alignTicks: true,
        scale: false,
        name: F.cLabel(u.truncate(series[comboLine].name, 22)),
        nameGap: 10,
        nameTextStyle: Object.assign({ align: rtl ? 'left' : 'right' }, nameStyle)
      }, lineMax));
      top += 16;
    }

    // ---- series
    var endRadius = horizontal ? (rtl ? [5, 0, 0, 5] : [0, 5, 5, 0]) : [5, 5, 0, 0];
    var negRadius = allNeg ? endRadius : horizontal ? (rtl ? [0, 5, 5, 0] : [5, 0, 0, 5]) : [0, 0, 5, 5];
    var barThickness = horizontal
      ? Math.min(22, Math.max(4, (plotH / Math.max(1, win)) * 0.62 / (stacked ? 1 : Math.max(1, barCount))))
      : Math.min(30, Math.max(3, (plotW / Math.max(1, win)) * 0.66 / (stacked ? 1 : Math.max(1, barCount))));
    // One dot, on the latest value; the rest appear under the pointer.
    var endAt = series.map(function (s) { for (var q = s.data.length - 1; q >= 0; q--) if (s.data[q] != null) return q; return -1; });

    // With a "split by" field every series is a member of that field: colour it by identity.
    var slots = visual.series ? slotsFor(env, visual.series, series.map(function (s) { return s.key !== undefined ? s.key : s.name; })) : null;
    var colors = series.map(function (s, si) {
      if (slots) return slots[si] === -2 ? otherColor(env) : colorAt(env, slots[si]);
      return colorAt(env, si);
    });

    var optSeries = series.map(function (s, si) {
      var color = colors[si];
      var asLine = isLineType || si === comboLine;
      var data = new Array(n), i, v;

      if (asLine) {
        for (i = 0; i < n; i++) data[i] = s.data[i];
        var area = type === 'area';
        var ls = {
          id: 's' + si,
          name: s.name,
          type: 'line',
          data: data,
          yAxisIndex: si === comboLine ? 1 : 0,
          z: si === comboLine ? 4 : 3,
          smooth: n > 2 ? 0.42 : false,
          smoothMonotone: 'x',
          connectNulls: false,
          sampling: n > 1500 ? 'lttb' : undefined,
          symbol: 'circle',
          showSymbol: !(area && stacked) || !!sel || n === 1,
          showAllSymbol: true,
          symbolSize: function (val, p) {
            if (sel) return sel.has(p.dataIndex) ? 11 : 0;
            return n === 1 ? 10 : p.dataIndex === endAt[si] ? 9 : 0;
          },
          lineStyle: { width: area && stacked ? 1.5 : 2.5, color: color, cap: 'round', join: 'round', opacity: sel ? 0.55 : 1 },
          itemStyle: { color: color, borderColor: T.surface, borderWidth: 2 },
          emphasis: { focus: multi ? 'series' : 'none', scale: 1.5, lineStyle: { width: area && stacked ? 1.5 : 2.5 } },
          blur: { lineStyle: { opacity: 0.25 }, itemStyle: { opacity: 0.25 }, areaStyle: { opacity: 0.06 } },
          label: {
            show: showLabels, position: 'top', distance: 6, color: T.text2, fontSize: 11, fontFamily: T.fontFamily,
            formatter: function (p) { return p.value == null ? '' : F.cCompact(+p.value, si); }
          },
          labelLayout: { hideOverlap: true }
        };
        if (!area && type === 'line' && !multi) {
          ls.areaStyle = { opacity: 1, color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: c.alpha(color, 0.16) }, { offset: 1, color: c.alpha(color, 0) }] } };
        }
        if (area) {
          if (stacked) {
            ls.stack = 'total';
            ls.areaStyle = { color: color, opacity: sel ? 0.3 : 0.5 };
          } else {
            ls.areaStyle = {
              opacity: sel ? 0.6 : 1,
              color: {
                type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                colorStops: [{ offset: 0, color: c.alpha(color, multi ? 0.22 : 0.34) }, { offset: 1, color: c.alpha(color, 0.01) }]
              }
            };
          }
        }
        if (sel && si === 0 && sel.size) {
          var marks = [];
          sel.forEach(function (ix) { marks.push({ xAxis: ix }); });
          ls.markLine = {
            silent: true, symbol: 'none', animation: false, label: { show: false },
            lineStyle: { color: T.muted, width: 1, type: 'solid', opacity: 0.6 },
            data: marks
          };
        }
        return ls;
      }

      // bars: the fill lightens a touch towards the value end, which gives a bar a direction
      function sheen(col) {
        var tip = c.mix(col, T.theme === 'dark' ? '#ffffff' : T.surface, T.theme === 'dark' ? 0.1 : 0.14);
        var stops = [{ offset: 0, color: col }, { offset: 1, color: tip }];
        return horizontal
          ? { type: 'linear', x: rtl ? 1 : 0, y: 0, x2: rtl ? 0 : 1, y2: 0, colorStops: stops }
          : { type: 'linear', x: 0, y: 1, x2: 0, y2: 0, colorStops: stops };
      }
      for (i = 0; i < n; i++) {
        v = s.data[i];
        var st = null, lab = null;
        if (sel && !sel.has(i)) st = { opacity: DIM };
        if (v != null && v < 0 && !stacked) { st = st || {}; st.borderRadius = negRadius; }
        if (stacked && topIdx[i] === si) { st = st || {}; st.borderRadius = endRadius; }
        if (showLabels && stacked && topIdx[i] === si) lab = { show: true };
        if (st || lab) {
          var item = { value: v };
          if (st) item.itemStyle = st;
          if (lab) item.label = lab;
          data[i] = item;
        } else data[i] = v;
      }
      var bs = {
        id: 's' + si,
        name: s.name,
        type: 'bar',
        data: data,
        z: 2,
        barMaxWidth: horizontal ? 22 : 30,
        barMinHeight: 0,
        barGap: '14%',
        barCategoryGap: horizontal ? '34%' : '30%',
        itemStyle: stacked
          ? { color: color, borderRadius: 0, borderColor: T.surface, borderWidth: 1 }
          : { color: sheen(color), borderRadius: endRadius },
        emphasis: { focus: 'none', itemStyle: { color: c.mix(color, T.theme === 'dark' ? '#ffffff' : '#0b1020', 0.14) } },
        label: {
          // Stacked: a single total at the end of each stack (set per item above).
          show: showLabels && !stacked,
          position: 'outside',
          distance: 5,
          color: T.text2,
          fontSize: 11,
          fontFamily: T.fontFamily,
          formatter: function (p) {
            if (stacked) return F.cCompact(stackTotals[p.dataIndex], si);
            return p.value == null ? '' : F.cCompact(+p.value, si);
          }
        },
        labelLayout: { hideOverlap: true }
      };
      if (stacked) bs.stack = 'total';
      return bs;
    });
    if (ahead) {
      // The range the next values should fall in (8 times out of 10), and the expected path through it.
      var fcColor = colors[0], ghost = { type: 'line', symbol: 'none', silent: true, smooth: 0.42, smoothMonotone: 'x', stack: 'fc', stackStrategy: 'all', lineStyle: { opacity: 0 }, itemStyle: { opacity: 0 }, emphasis: { disabled: true }, tooltip: { show: false }, z: 2 };
      optSeries.push(
        Object.assign({ id: 'fc-lo', name: '\u200Blo', data: ahead.lo }, ghost),
        Object.assign({ id: 'fc-hi', name: '\u200Bhi', data: ahead.hi.map(function (x, q) { return x == null ? null : x - ahead.lo[q]; }), areaStyle: { color: c.alpha(fcColor, T.theme === 'dark' ? 0.24 : 0.16) } }, ghost),
        { id: 'fc', name: '\u200Bfc', type: 'line', data: ahead.mid, symbol: 'circle', showSymbol: false, silent: true, smooth: 0.42, smoothMonotone: 'x', z: 4, lineStyle: { width: 2.5, type: [5, 5], color: fcColor, cap: 'round' }, itemStyle: { color: fcColor, borderColor: T.surface, borderWidth: 2 }, emphasis: { disabled: true } }
      );
    }

    // ---- tooltip
    var tooltip = Object.assign(u.tooltipBase(ctx, T), {
      trigger: 'axis',
      axisPointer: isLineType
        ? { type: 'line', lineStyle: { color: T.muted, width: 1, type: 'solid', opacity: 0.7 }, z: 1 }
        : { type: 'shadow', shadowStyle: { color: c.alpha(T.text, T.theme === 'dark' ? 0.07 : 0.045) }, z: 0 },
      formatter: function (params) {
        var arr = Array.isArray(params) ? params : [params];
        if (!arr.length) return '';
        var i = arr[0].dataIndex, rows = [], total = 0, cnt = 0;
        arr.forEach(function (p) {
          var si = p.seriesIndex, s = series[si];
          if (!s) return;
          var v = s.data[i];
          if (v == null) return;
          rows.push({ color: colors[si], name: s.name, value: F.full(v, si), raw: v });
          if (si !== comboLine) { total += v; cnt++; }
        });
        if (ahead && ahead.mid[i] != null && i >= ahead.from) {
          rows.push({ color: colors[0], name: u.t(ctx, 'viz.forecast'), value: F.compact(ahead.mid[i], 0, true), raw: ahead.mid[i] });
          rows.push({ name: u.t(ctx, 'viz.likely'), value: F.compact(ahead.lo[i], 0, true) + ' \u2013 ' + F.compact(ahead.hi[i], 0, true), raw: 0 });
        }
        var spec = { title: catNames[i] };
        if (rows.length > 12) rows.sort(function (a, b) { return b.raw - a.raw; });
        var lim = tipRowsLimit(rows, env);
        spec.rows = lim.rows;
        spec.more = lim.more;
        if (stacked && cnt > 1) spec.foot = [{ name: u.t(ctx, 'viz.total'), value: F.full(total, 0) }];
        return u.tip(ctx, T, spec);
      }
    });

    var option = base(env);
    option.tooltip = tooltip;
    option.legend = showLegend
      ? legend(env, series.map(function (s, si) {
        return { name: s.name, icon: isLineType || si === comboLine ? 'circle' : 'roundRect' };
      }), lgPlain ? { type: 'plain', itemGap: lgRows > 1 ? 10 : 14 } : null)
      : { show: false };
    var grid = { left: 6, right: 12, top: top, bottom: 4, containLabel: true };
    if (horizontal) {
      grid.top = legendH + 8;
      var endPad = showLabels ? 46 : 16;
      grid[rtl ? 'left' : 'right'] = endPad + (zoom ? 12 : 0);
      grid[rtl ? 'right' : 'left'] = 6;
      option.xAxis = valAxes;
      option.yAxis = [catAxis];
    } else {
      if (zoom) grid.bottom = 20;
      if (rotatePad) grid.left += rotatePad;
      if (isLineType) {
        // Points sit on the plot edge (no boundary gap): leave room for the marker and its label.
        // ...and for half of the last (centred) axis label.
        grid[rtl ? 'left' : 'right'] = Math.round(Math.max(showLabels ? 30 : 18, Math.min(maxLab, 130) / 2 + 4));
        grid[rtl ? 'right' : 'left'] = 8;
      }
      option.xAxis = [catAxis];
      option.yAxis = valAxes;
    }
    option.grid = [grid];
    option.dataZoom = dataZoom;
    option.series = optSeries;
    // A windowed time axis says so: the reader should know there is more than the slider suggests.
    var winOn = zoom && env.timeAxis && !horizontal;
    var winNote = {
      id: 'win', type: 'text', silent: true, z: 10, top: Math.max(0, top - 13), invisible: !winOn,
      style: { text: winOn ? u.numLabel(u.t(ctx, 'viz.periods', { n: F.int(win), total: F.int(n) }), F.dir) : '', fill: T.muted, font: '10.5px ' + T.fontFamily }
    };
    winNote[rtl ? 'left' : 'right'] = 14;
    option.graphic = [winNote];

    return {
      option: option,
      keys: ahead ? realKeys : N.keys,
      pick: type === 'line' ? 'nearest' : type === 'area' ? 'column' : 'mark',
      horizontal: horizontal,
      stackedPick: stacked,
      zoomN: zoom ? n : 0,
      series: series
    };
  }

  charts.bar = axisChart;
  charts.column = axisChart;
  charts.line = axisChart;
  charts.area = axisChart;
  charts.combo = axisChart;

  // ---------------------------------------------------------------- slices (pie / donut / treemap input)
  /**
   * Parts of a whole from a Result: one slice per category of the first series,
   * or - with no dimension - one slice per measure. Non-positive values cannot
   * be drawn as area and are dropped.
   */
  function slices(env, maxSlices) {
    var u = U(), N = env.N, out = [], i;
    var s0 = N.series[0];
    var byMeasure = (N.n <= 1 && N.series.length > 1);
    if (byMeasure) {
      N.series.forEach(function (s, si) {
        var v = s.data.length ? s.data[0] : N.total[si];
        if (v == null) v = N.total[si];
        if (u.isNum(v) && v > 0) out.push({ name: s.name, value: v, idx: -1, si: si });
      });
    } else if (s0) {
      // With a series dimension the slice is the category total across series.
      var additive = N.series.length > 1 && N.series.every(function (s) { return u.additive(s.agg); });
      for (i = 0; i < N.n; i++) {
        var v = s0.data[i];
        if (additive) {
          v = null;
          for (var k = 0; k < N.series.length; k++) {
            var x = N.series[k].data[i];
            if (x != null) v = (v || 0) + x;
          }
        }
        if (u.isNum(v) && v > 0) out.push({ name: N.cats[i], value: v, idx: i, si: 0 });
      }
    }
    if (maxSlices && out.length > maxSlices) {
      var sorted = out.slice().sort(function (a, b) { return b.value - a.value; });
      var keep = new Set(sorted.slice(0, maxSlices - 1));
      var rest = 0, kept = [];
      out.forEach(function (o) { if (keep.has(o)) kept.push(o); else rest += o.value; });
      kept.push({ name: u.t(env.ctx, 'viz.other'), value: rest, idx: -1, si: 0, other: true });
      out = kept;
    }
    var named = out.filter(function (o) { return !(o.other || isOther(env, o.name)); });
    var slots = !byMeasure && env.visual.dimension && N.keys
      ? slotsFor(env, env.visual.dimension, named.map(function (o) { return N.keys[o.idx]; })) : null;
    if (slots && slots.indexOf(-2) >= 0) slots = null;
    var colorIdx = 0;
    out.forEach(function (o) {
      if (o.other || isOther(env, o.name)) { o.color = otherColor(env); o.other = true; }
      else { o.color = colorAt(env, slots ? slots[colorIdx] : colorIdx); colorIdx++; }
    });
    return out;
  }

  // Nothing positive to slice: say why when the values are negative instead of blaming the filters.
  function noShare(env) {
    var neg = env.N.series.some(function (s) { return s.data.some(function (x) { return x != null && x < 0; }); }) ||
      env.N.total.some(function (x) { return x != null && x < 0; });
    return neg ? { empty: 'viz.noShare' } : null;
  }

  function pieChart(env) {
    var u = U(), c = C();
    var T = env.T, F = env.F, ctx = env.ctx, visual = env.visual, N = env.N;
    var rtl = F.dir === 'rtl', donut = env.type === 'donut';
    var w = env.size.w, h = env.size.h, sel = env.sel;
    var parts = slices(env, 12);
    if (!parts.length) return noShare(env);
    var sum = parts.reduce(function (a, p) { return a + p.value; }, 0);
    var showLabels = !!visual.showLabels && Math.min(w, h) >= 150;
    var lgGap = 10, lgRows = 1;
    var font12 = '12px ' + T.fontFamily;

    // Layout: legend at the side when the card is wide, below when it is tall.
    var names = parts.map(function (p) { return u.truncate(p.name, 24); });
    var nameW = u.maxTextWidth(names, font12);
    var legendMode = 'none', legendW = 0, legendH = 0;
    if (w >= 380 && w / h >= 1.25 && h >= 130) {
      legendMode = 'side';
      legendW = Math.round(u.clamp(nameW + 84, 120, w * 0.46));
    } else if (h >= 190 && w >= 170) {
      lgRows = legendRows(env, names, w - 16, lgGap);
      if (lgRows <= (h >= 220 ? 3 : 2)) {
        legendMode = 'bottom';
        legendH = legendHeight(lgRows, lgGap) - 4;
      } else if (Math.min(w, h) >= 150) {
        // Too many names for the space under the chart: each slice carries its own name and share.
        showLabels = true;
      } else {
        legendMode = 'bottom';
        legendH = 30;
        lgRows = 0; // pages
      }
    }
    var availW = w - legendW, availH = h - legendH;
    var pad = showLabels ? 26 : 8;
    var R = Math.max(18, Math.min(availW / 2 - (showLabels ? 44 : 8), availH / 2 - pad));
    var cx = legendMode === 'side' ? (rtl ? legendW + availW / 2 : availW / 2) : w / 2;
    var cy = availH / 2;
    var inner = donut ? R * 0.66 : 0;

    var share = Object.create(null);
    parts.forEach(function (p) { share[p.name] = sum > 0 ? p.value / sum : 0; });

    var indexMap = parts.map(function (p) { return p.idx; });
    var data = parts.map(function (p) {
      var dim = sel && !(p.idx >= 0 && sel.has(p.idx));
      return { name: p.name, value: p.value, itemStyle: { color: p.color, opacity: dim ? DIM : 1 } };
    });

    var option = base(env);
    option.tooltip = Object.assign(u.tooltipBase(ctx, T), {
      trigger: 'item',
      formatter: function (p) {
        var part = parts[p.dataIndex];
        if (!part) return '';
        return u.tip(ctx, T, {
          title: part.name,
          rows: [
            { color: part.color, name: (N.series[part.si] || {}).name || '', value: F.full(part.value, part.si) },
            { name: u.t(ctx, 'viz.share'), value: F.pct(sum > 0 ? part.value / sum : 0, 1) }
          ]
        });
      }
    });

    var legendNames = parts.map(function (p) { return p.name; });
    if (legendMode === 'side') {
      var lg = legend(env, legendNames, {
        orient: 'vertical', top: 'middle', icon: 'circle', itemGap: 9, selectedMode: false,
        formatter: function (name) {
          var nm = '{n|' + F.cLabel(u.truncate(name, 24)) + '}', pc = '{p|' + F.cPct(share[name] || 0) + '}';
          return rtl ? pc + nm : nm + pc; // the name sits next to its marker, the share at the far edge
        },
        textStyle: {
          color: T.text2, fontFamily: T.fontFamily, fontSize: 12,
          rich: {
            n: { color: T.text2, fontSize: 12, fontFamily: T.fontFamily, width: Math.max(40, legendW - 78), overflow: 'truncate', align: rtl ? 'right' : 'left' },
            p: { color: T.muted, fontSize: 11.5, fontFamily: T.fontFamily, width: 44, align: rtl ? 'left' : 'right' }
          }
        }
      });
      delete lg.left; delete lg.right;
      lg[rtl ? 'left' : 'right'] = 4;
      option.legend = lg;
    } else if (legendMode === 'bottom') {
      var lb = legend(env, legendNames, lgRows > 0
        ? { icon: 'circle', selectedMode: false, top: undefined, bottom: 0, type: 'plain', itemGap: lgGap }
        : { icon: 'circle', selectedMode: false, top: undefined, bottom: 0 });
      delete lb.left; delete lb.right; delete lb.top;
      lb.left = 'center';
      option.legend = lb;
    } else {
      option.legend = { show: false };
    }

    option.series = [{
      id: 's0',
      name: (N.series[0] || {}).name || '',
      type: 'pie',
      center: [cx, cy],
      radius: [inner, R],
      startAngle: 90,
      clockwise: !rtl,
      minAngle: 2,
      avoidLabelOverlap: true,
      percentPrecision: 1,
      selectedMode: false,
      itemStyle: { borderColor: T.surface, borderWidth: parts.length > 1 ? 3 : 0, borderRadius: donut ? 7 : 4 },
      emphasis: { scale: true, scaleSize: 6, focus: 'none' },
      label: showLabels
        ? {
          show: true, position: 'outside', color: T.text2, fontSize: 11.5, fontFamily: T.fontFamily,
          overflow: legendMode === 'none' ? 'truncate' : 'none',
          formatter: function (p) {
            var pc = F.cPct((p.percent || 0) / 100);
            return legendMode === 'none' ? F.cLabel(u.truncate(p.name, 14)) + '  ' + pc : pc;
          }
        }
        : { show: false },
      labelLine: { show: showLabels, length: 7, length2: 7, lineStyle: { color: T.border } },
      labelLayout: { hideOverlap: true },
      data: data
    }];

    // Donut centre: the total, in text ink.
    option.graphic = [];
    if (donut) {
      var showCtr = inner >= 30;
      var totalVal = sum;
      var totalStr = F.compact(totalVal, 0);
      var fs = Math.round(u.clamp(inner * 0.4, 13, 30));
      var maxW = inner * 1.7;
      var tw = u.textWidth(totalStr, '600 ' + fs + 'px ' + T.fontFamily);
      if (tw > maxW) fs = Math.max(11, Math.floor(fs * maxW / tw));
      var showSub = showCtr && inner >= 44;
      option.graphic.push({
        id: 'ctr-v', type: 'text', silent: true, z: 10, invisible: !showCtr,
        x: cx, y: cy - (showSub ? 7 : 0),
        style: {
          text: u.numLabel(totalStr, F.dir), fill: T.text, font: '600 ' + fs + 'px ' + T.fontFamily,
          align: 'center', verticalAlign: 'middle', textAlign: 'center', textVerticalAlign: 'middle'
        }
      });
      {
        option.graphic.push({
          id: 'ctr-l', type: 'text', silent: true, z: 10, invisible: !showSub,
          x: cx, y: cy + fs * 0.5 + 5,
          style: {
            text: u.t(ctx, 'viz.total'), fill: T.muted, font: '11.5px ' + T.fontFamily,
            align: 'center', verticalAlign: 'middle', textAlign: 'center', textVerticalAlign: 'middle'
          }
        });
      }
    }
    return { option: option, keys: N.keys, indexMap: indexMap, pick: 'mark' };
  }

  charts.pie = pieChart;
  charts.donut = pieChart;

  // ---------------------------------------------------------------- treemap
  charts.treemap = function (env) {
    var u = U(), c = C();
    var T = env.T, F = env.F, ctx = env.ctx, N = env.N, sel = env.sel;
    var rtl = F.dir === 'rtl';
    var parts = slices(env, 0);
    if (!parts.length) return noShare(env);
    // Keep the map legible: beyond 60 tiles the tail is folded into "Other".
    if (parts.length > 60) parts = slices(env, 60);
    var sum = parts.reduce(function (a, p) { return a + p.value; }, 0);
    // Colour carries no category here (the label does), so one hue fades with rank instead of
    // fifteen unrelated colours competing with the identity colours used by the other charts.
    var ranked = parts.filter(function (p) { return !p.other; }).sort(function (a, b) { return b.value - a.value; });
    var hue = env.P[0] || T.accent, dark = T.theme === 'dark';
    ranked.forEach(function (p, ri) {
      var tt = ranked.length > 1 ? ri / (ranked.length - 1) : 0;
      p.color = c.mix(hue, T.surface, (dark ? 0.5 : 0.58) * Math.pow(tt, 0.85));
    });
    var indexMap = parts.map(function (p) { return p.idx; });
    // A tile too small for a few letters and its figure stays unlabelled (the tooltip names it) rather
    // than showing a two-letter stub. The area is estimated from the tile's share of the plot.
    var plotArea = Math.max(0, (env.size.w - 4) * (env.size.h - 4)), font12b = '600 12px ' + T.fontFamily;
    var data = parts.map(function (p, pi) {
      var dim = sel && !(p.idx >= 0 && sel.has(p.idx));
      var fill = dim ? c.mix(p.color, T.surface, 0.72) : p.color;
      var area = sum > 0 ? plotArea * p.value / sum : 0;
      var side = Math.sqrt(area);
      var need = Math.min(u.textWidth(String(p.name).slice(0, 4), font12b) + 16, 64);
      var fits = area >= 1800 && side * 0.75 >= need;
      return {
        name: p.name, value: p.value, _i: p.idx, _p: pi,
        itemStyle: { color: fill, borderColor: T.surface },
        label: { show: fits, color: dim ? T.muted : c.inkOn(fill) }
      };
    });
    var option = base(env);
    option.legend = { show: false };
    option.tooltip = Object.assign(u.tooltipBase(ctx, T), {
      trigger: 'item',
      formatter: function (p) {
        // Treemap dataIndex counts the virtual root, so resolve through the data item.
        var part = p.data && typeof p.data._p === 'number' ? parts[p.data._p] : null;
        if (!part) return '';
        return u.tip(ctx, T, {
          title: part.name,
          rows: [
            { color: part.color, name: (N.series[part.si] || {}).name || '', value: F.full(part.value, part.si) },
            { name: u.t(ctx, 'viz.share'), value: F.pct(sum > 0 ? part.value / sum : 0, 1) }
          ]
        });
      }
    });
    option.series = [{
      id: 's0',
      type: 'treemap',
      left: 2, right: 2, top: 2, bottom: 2,
      roam: false,
      nodeClick: false,
      breadcrumb: { show: false },
      squareRatio: 1.35,
      sort: 'desc',
      animationDurationUpdate: 300,
      itemStyle: { borderColor: T.surface, borderWidth: 0, gapWidth: 2, borderRadius: 4 },
      levels: [{ itemStyle: { borderColor: T.surface, borderWidth: 0, gapWidth: 2 } }],
      emphasis: { itemStyle: { borderColor: T.surface }, label: { show: true } },
      label: {
        show: true,
        position: rtl ? 'insideTopRight' : 'insideTopLeft',
        padding: [6, 8, 0, 8],
        fontFamily: T.fontFamily,
        fontSize: 12,
        lineHeight: 17,
        overflow: 'truncate',
        ellipsis: '\u2026',
        align: rtl ? 'right' : 'left',
        formatter: function (p) {
          return '{n|' + F.cLabel(p.name) + '}\n{v|' + F.cCompact(+p.value, 0) + '}';
        },
        rich: {
          n: { fontSize: 12, fontWeight: 600, fontFamily: T.fontFamily, lineHeight: 17, align: rtl ? 'right' : 'left' },
          v: { fontSize: 11.5, fontFamily: T.fontFamily, lineHeight: 16, opacity: 0.85, align: rtl ? 'right' : 'left' }
        }
      },
      upperLabel: { show: false },
      data: data
    }];
    return { option: option, keys: N.keys, indexMap: indexMap, pick: 'mark', treemap: true, parts: parts };
  };

  // ---------------------------------------------------------------- scatter
  charts.scatter = function (env) {
    var u = U(), c = C();
    var T = env.T, F = env.F, ctx = env.ctx, N = env.N, sel = env.sel, visual = env.visual;
    var rtl = F.dir === 'rtl', n = N.n;
    var sx = N.series[0], sy = N.series[1], sz = N.series[2];
    if (!sx) return null;
    var indexed = !sy; // one measure only: plot it against category order
    if (indexed) { sy = sx; sx = null; }
    var pts = [], indexMap = [], zmin = Infinity, zmax = -Infinity, i;
    for (i = 0; i < n; i++) {
      var x = indexed ? i : sx.data[i], y = sy.data[i];
      if (x == null || y == null) continue;
      var z = sz ? sz.data[i] : null;
      if (z != null) { if (z < zmin) zmin = z; if (z > zmax) zmax = z; }
      pts.push([x, y, z, i]);
      indexMap.push(i);
    }
    if (!pts.length) return null;
    var dense = pts.length > 400;
    var color = colorAt(env, 0);
    var k = u.clamp(Math.min(env.size.w, env.size.h) / 300, 0.45, 1);
    var tall = env.size.h >= 170;
    var baseSize = Math.max(4, (dense ? 6 : pts.length > 120 ? 8 : 11) * k);
    var hasZ = !!sz && zmax > zmin;
    var data = pts.map(function (p) {
      var dim = sel && !sel.has(p[3]);
      var o = { value: [p[0], p[1], p[2]], name: N.cats[p[3]] };
      if (dim) o.itemStyle = { opacity: 0.14 };
      else if (sel) o.itemStyle = { opacity: 1 };
      return o;
    });
    var option = base(env);
    option.legend = { show: false };
    var axisName = { color: T.muted, fontSize: 11, fontFamily: T.fontFamily };
    var xAxis = indexed
      ? {
        type: 'category', data: N.cats, inverse: rtl, axisTick: { show: false },
        axisLine: { show: true, lineStyle: { color: T.border } },
        axisLabel: {
          color: T.text2, fontSize: 12, fontFamily: T.fontFamily, hideOverlap: true, width: 100, overflow: 'truncate',
          formatter: function (v) { return F.cLabel(v); }
        }
      }
      : valueAxis(env, 0, {
        scale: true, inverse: rtl,
        splitNumber: Math.round(u.clamp((env.size.w - 70) / ((u.textWidth(F.compact(Math.max.apply(null, pts.map(function (p) { return Math.abs(p[0]); })), 0), '11px ' + T.fontFamily) + 22) * 1.9), 2, 5)),
        name: tall ? F.cLabel(u.truncate(sx.name, 34)) : '', nameLocation: 'middle', nameGap: 26, nameTextStyle: axisName,
        axisLine: { show: true, lineStyle: { color: T.border } }
      });
    option.xAxis = [xAxis];
    option.yAxis = [valueAxis(env, indexed ? 0 : 1, {
      scale: true, position: rtl ? 'right' : 'left', splitNumber: env.size.h < 220 ? 3 : 5,
      name: tall ? F.cLabel(u.truncate(sy.name, 30)) : '', nameGap: 10,
      nameTextStyle: Object.assign({ align: rtl ? 'right' : 'left' }, axisName)
    })];
    option.grid = [{ left: rtl ? 26 : 8, right: rtl ? 8 : 26, top: tall ? 30 : 12, bottom: indexed || !tall ? 4 : 22, containLabel: true }];
    option.dataZoom = [];
    option.tooltip = Object.assign(u.tooltipBase(ctx, T), {
      trigger: 'item',
      formatter: function (p) {
        var pt = pts[p.dataIndex];
        if (!pt) return '';
        var rows = [];
        if (!indexed) rows.push({ name: sx.name, value: F.full(pt[0], 0) });
        rows.push({ name: sy.name, value: F.full(pt[1], indexed ? 0 : 1) });
        if (sz && pt[2] != null) rows.push({ name: sz.name, value: F.full(pt[2], 2) });
        rows[0].color = color;
        return u.tip(ctx, T, { title: N.noCats ? '' : N.cats[pt[3]], rows: rows });
      }
    });
    option.series = [{
      id: 's0',
      type: 'scatter',
      name: sy.name,
      data: data,
      symbol: 'circle',
      symbolSize: function (val) {
        if (!hasZ || val[2] == null) return baseSize;
        var zt = Math.sqrt(Math.max(0, (val[2] - zmin) / (zmax - zmin)));
        return (dense ? 3 + 9 * zt : pts.length > 120 ? 5 + 14 * zt : 7 + 21 * zt) * k;
      },
      itemStyle: {
        color: color, opacity: dense ? 0.5 : hasZ ? 0.7 : 0.88,
        borderColor: T.surface, borderWidth: dense ? 0.5 : 1.5
      },
      emphasis: { scale: 1.25, itemStyle: { opacity: 1, borderColor: T.text, borderWidth: 1 } },
      label: {
        show: !!visual.showLabels && !N.noCats && pts.length <= 40, position: 'top', distance: 5,
        color: T.text2, fontSize: 11, fontFamily: T.fontFamily,
        formatter: function (p) { return F.cLabel(u.truncate(p.name, 16)); }
      },
      labelLayout: { hideOverlap: true },
      progressive: 2000,
      z: 3
    }];
    return { option: option, keys: N.keys, indexMap: indexMap, pick: 'mark' };
  };

  // Shared with 25-more.js.
  viz._chartParts = { base: base, legend: legend, valueAxis: valueAxis, colorAt: colorAt, slotsFor: slotsFor, otherColor: otherColor, isOther: isOther, tipRowsLimit: tipRowsLimit, wrapTwo: wrapTwo, slices: slices, noShare: noShare, DIM: DIM };

  // ---------------------------------------------------------------- gauge
  function niceCeil(v) {
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v)));
    var m = v / p;
    var steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    for (var i = 0; i < steps.length; i++) if (m <= steps[i] + 1e-9) return steps[i] * p;
    return 10 * p;
  }

  /** Gauge scale from the visual options and result (exposed for the shell's editor). */
  function gaugeScale(visual, N, F) {
    var u = U();
    var g = (visual.gauge && typeof visual.gauge === 'object' && visual.gauge) || {};
    var value = N.total.length && N.total[0] != null ? N.total[0] : null;
    if (value == null && N.series[0]) {
      // No total supplied: fall back to the single aggregated value.
      var d = N.series[0].data.filter(function (x) { return x != null; });
      if (d.length === 1) value = d[0];
      else if (d.length && u.additive(N.series[0].agg)) value = d.reduce(function (a, b) { return a + b; }, 0);
    }
    var target = u.num(g.target != null ? g.target : visual.target);
    if (target == null && N.total.length > 1 && N.total[1] != null) target = N.total[1];
    var min = u.num(g.min != null ? g.min : visual.min);
    var max = u.num(g.max != null ? g.max : visual.max);
    var f = F.formatOf(0);
    if (min == null) min = value != null && value < 0 ? -niceCeil(-value) : 0;
    if (max == null) {
      if (f && f.kind === 'percent' && value != null && value >= 0 && value <= 1 && (target == null || target <= 1)) max = 1;
      else if (target != null && target > min) max = niceCeil(Math.max(target, value || 0) * (value != null && value > target ? 1.02 : 1.15));
      else max = niceCeil((value != null && value > 0 ? value : 1) * 1.25);
    }
    if (!(max > min)) max = min + 1;
    return { value: value, min: min, max: max, target: target };
  }
  viz.gaugeScale = function (visual, result, ctx) {
    var u = U();
    ctx = ctx || {};
    return gaugeScale(visual || {}, u.normalize(result, visual, ctx), u.formatter(ctx, visual, result));
  };

  charts.gauge = function (env) {
    var u = U(), c = C();
    var T = env.T, F = env.F, ctx = env.ctx, N = env.N, visual = env.visual;
    var w = env.size.w, h = env.size.h;
    var sc = gaugeScale(visual, N, F);
    if (sc.value == null) return null;

    // 230 degree arc: the part below the centre is R * sin(25 deg).
    var A0 = 205, A1 = -25;
    var endsH = h >= 96 ? 17 : 0; // min / max labels under the arc ends
    var R = Math.max(18, Math.min((w - 28) / 2, (h - 8 - endsH) / 1.43));
    var band = u.clamp(R * 0.17, 6, 20);
    var cx = w / 2;
    var cy = (h - (R * 1.43 + endsH)) / 2 + R + 1;
    function polar(deg, r) { var a = deg * Math.PI / 180; return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; }
    var color = colorAt(env, 0);
    var track = c.mix(T.grid, T.muted, T.theme === 'dark' ? 0.1 : 0.06);
    var clamped = u.clamp(sc.value, sc.min, sc.max);
    var valStr = F.full(sc.value, 0);
    var fs = Math.round(u.clamp(R * 0.3, 14, 40));
    var maxW = R * 1.3;
    var tw = u.textWidth(valStr, '600 ' + fs + 'px ' + T.fontFamily);
    if (tw > maxW) { valStr = F.compact(sc.value, 0, true); tw = u.textWidth(valStr, '600 ' + fs + 'px ' + T.fontFamily); }
    if (tw > maxW) fs = Math.max(12, Math.floor(fs * maxW / tw));
    var sub = '';
    if (sc.target != null && sc.target !== 0) {
      sub = F.pct(sc.value / sc.target) + ' ' + u.t(ctx, 'viz.ofTarget');
    }
    var showSub = !!sub && R >= 56;

    var option = base(env);
    option.legend = { show: false };
    option.tooltip = Object.assign(u.tooltipBase(ctx, T), {
      trigger: 'item',
      formatter: function () {
        var rows = [{ color: color, name: (N.series[0] || {}).name || visual.title || '', value: F.full(sc.value, 0) }];
        if (sc.target != null) rows.push({ name: u.t(ctx, 'viz.target'), value: F.full(sc.target, N.total.length > 1 ? 1 : 0) });
        return u.tip(ctx, T, { rows: rows });
      }
    });
    var common = {
      type: 'gauge', startAngle: A0, endAngle: A1, min: sc.min, max: sc.max,
      center: [cx, cy], radius: R,
      axisTick: { show: false }, splitLine: { show: false }, anchor: { show: false }
    };
    var seriesList = [Object.assign({}, common, {
      id: 's0',
      z: 2,
      progress: { show: true, width: band, roundCap: true, itemStyle: { color: color } },
      axisLine: { roundCap: true, lineStyle: { width: band, color: [[1, track]] } },
      pointer: { show: false },
      splitNumber: 1,
      axisLabel: { show: false },
      title: {
        show: showSub, offsetCenter: [0, fs * 0.5 + 8], color: T.muted, fontSize: 11.5, fontFamily: T.fontFamily
      },
      detail: {
        show: true, valueAnimation: false, offsetCenter: [0, showSub ? -fs * 0.28 : 0],
        color: T.text, fontSize: fs, fontWeight: 600, fontFamily: T.fontFamily,
        formatter: function () { return u.numLabel(valStr, F.dir); }
      },
      emphasis: { disabled: true },
      data: [{ value: clamped, name: showSub ? u.numLabel(sub, F.dir) : '' }]
    })];
    option.series = seriesList;

    // End labels and target tick are plain graphics so they never clip or drift.
    var endY = polar(A0, R - band / 2)[1] + band / 2 + 11;
    var textStyle = function (text, align) {
      return {
        text: u.numLabel(text, F.dir), fill: T.muted, font: '11px ' + T.fontFamily,
        align: align, textAlign: align, verticalAlign: 'middle', textVerticalAlign: 'middle'
      };
    };
    var showEnds = endsH > 0;
    var hasTarget = sc.target != null && sc.target >= sc.min && sc.target <= sc.max;
    var tA = A0 - ((hasTarget ? sc.target : sc.min) - sc.min) / (sc.max - sc.min) * (A0 - A1);
    var t1 = polar(tA, R - band - 3), t2 = polar(tA, R + 3);
    option.graphic = [
      { id: 'g-min', type: 'text', silent: true, z: 10, invisible: !showEnds, x: polar(A0, R - band / 2)[0], y: endY, style: textStyle(F.compact(sc.min, 0), 'center') },
      { id: 'g-max', type: 'text', silent: true, z: 10, invisible: !showEnds, x: polar(A1, R - band / 2)[0], y: endY, style: textStyle(F.compact(sc.max, 0), 'center') },
      {
        id: 'g-target-halo', type: 'line', silent: true, z: 10, invisible: !hasTarget,
        shape: { x1: t1[0], y1: t1[1], x2: t2[0], y2: t2[1] }, style: { stroke: T.surface, lineWidth: 6, lineCap: 'round' }
      },
      {
        id: 'g-target', type: 'line', silent: true, z: 11, invisible: !hasTarget,
        shape: { x1: t1[0], y1: t1[1], x2: t2[0], y2: t2[1] }, style: { stroke: T.text, lineWidth: 2.5, lineCap: 'round' }
      }
    ];
    return { option: option, keys: null, pick: 'none' };
  };
})(globalThis.XD = globalThis.XD || {});
