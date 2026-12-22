// XD.viz colour utilities and the product palettes.
// Every palette below was ordered and stepped with the dataviz six-check validator
// (lightness band, chroma floor, adjacent-pair CVD separation, normal-vision floor,
// contrast) against the light surface #ffffff and the dark surface #171a21 (muscat: #10232a).
(function (XD) {
  'use strict';
  var viz = (XD.viz = XD.viz || {});

  // ---------------------------------------------------------------- parsing
  var parseCache = Object.create(null);
  var probeCtx = null;

  function parseRaw(c) {
    var m;
    c = String(c).trim().toLowerCase();
    if (c === 'transparent') return [0, 0, 0, 0];
    if ((m = /^#([0-9a-f]{3,8})$/.exec(c))) {
      var h = m[1];
      if (h.length === 3 || h.length === 4) {
        return [
          parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16),
          h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1
        ];
      }
      if (h.length === 6 || h.length === 8) {
        return [
          parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16),
          h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
        ];
      }
      return null;
    }
    if ((m = /^rgba?\(([^)]+)\)$/.exec(c))) {
      var parts = m[1].split(/[\s,\/]+/).filter(Boolean);
      if (parts.length < 3) return null;
      var ch = function (p) { return /%$/.test(p) ? parseFloat(p) * 2.55 : parseFloat(p); };
      var a = parts.length > 3 ? (/%$/.test(parts[3]) ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])) : 1;
      var out = [ch(parts[0]), ch(parts[1]), ch(parts[2]), a];
      return out.some(function (v) { return !isFinite(v); }) ? null : out;
    }
    return null;
  }

  /** Any CSS colour -> [r, g, b, a] (0-255, alpha 0-1) or null. */
  function parse(c) {
    if (c == null) return null;
    if (Array.isArray(c)) return c;
    var key = String(c);
    if (key in parseCache) return parseCache[key];
    var out = parseRaw(key);
    if (!out && typeof document !== 'undefined') {
      // Named colours, hsl(), etc.: let the browser normalise them.
      try {
        probeCtx = probeCtx || document.createElement('canvas').getContext('2d');
        probeCtx.fillStyle = '#010203';
        probeCtx.fillStyle = key;
        var norm = String(probeCtx.fillStyle);
        if (norm !== '#010203') out = parseRaw(norm);
      } catch (e) { out = null; }
    }
    parseCache[key] = out;
    return out;
  }

  function hex2(n) {
    var s = Math.round(Math.min(255, Math.max(0, n))).toString(16);
    return s.length < 2 ? '0' + s : s;
  }
  function toHex(rgb) { return '#' + hex2(rgb[0]) + hex2(rgb[1]) + hex2(rgb[2]); }

  // ---------------------------------------------------------------- OKLab
  function s2l(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function l2s(c) {
    c = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.min(1, Math.max(0, c)) * 255;
  }
  function toLab(rgb) {
    var r = s2l(rgb[0]), g = s2l(rgb[1]), b = s2l(rgb[2]);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    ];
  }
  function fromLab(lab) {
    var l = Math.pow(lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2], 3);
    var m = Math.pow(lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2], 3);
    var s = Math.pow(lab[0] - 0.0894841775 * lab[1] - 1.291485548 * lab[2], 3);
    return [
      l2s(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      l2s(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      l2s(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
    ];
  }

  /** Perceptual (OKLab) mix of two colours; t = 0 -> a, t = 1 -> b. Returns #rrggbb. */
  function mix(a, b, t) {
    var pa = parse(a) || [128, 128, 128, 1], pb = parse(b) || [128, 128, 128, 1];
    t = t < 0 ? 0 : t > 1 ? 1 : (isFinite(t) ? t : 0);
    var la = toLab(pa), lb = toLab(pb);
    return toHex(fromLab([
      la[0] + (lb[0] - la[0]) * t, la[1] + (lb[1] - la[1]) * t, la[2] + (lb[2] - la[2]) * t
    ]));
  }

  function alpha(c, a) {
    var p = parse(c) || [128, 128, 128, 1];
    return 'rgba(' + Math.round(p[0]) + ',' + Math.round(p[1]) + ',' + Math.round(p[2]) + ',' + a + ')';
  }

  function luminance(c) {
    var p = parse(c) || [128, 128, 128, 1];
    return 0.2126 * s2l(p[0]) + 0.7152 * s2l(p[1]) + 0.0722 * s2l(p[2]);
  }
  function contrast(a, b) {
    var la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  /** Readable ink (white or near-black) for text set inside a fill. */
  function inkOn(bg) {
    return contrast(bg, '#ffffff') >= contrast(bg, '#10131a') ? '#ffffff' : '#10131a';
  }

  /**
   * Sequential one-hue ramp for heat shading: `steps` colours running from a
   * faint tint of `color` on `surface` up to a deepened `color`.
   * Works for light and dark surfaces (the ramp always starts near the surface).
   */
  function ramp(color, steps, surface) {
    steps = Math.max(2, steps | 0 || 7);
    var out = [];
    for (var i = 0; i < steps; i++) out.push(heat(color, i / (steps - 1), surface));
    return out;
  }
  /** One point of the sequential ramp, t in 0..1. */
  function heat(color, t, surface) {
    surface = surface || '#ffffff';
    t = t < 0 ? 0 : t > 1 ? 1 : (isFinite(t) ? t : 0);
    var dark = luminance(surface) < 0.2;
    // The far end is the hue pushed a little beyond the categorical step so the
    // top of the scale stays distinct from a plain series colour.
    var deep = mix(color, dark ? '#ffffff' : '#0b1020', dark ? 0.12 : 0.22);
    return mix(surface, deep, 0.1 + 0.9 * t);
  }

  // ---------------------------------------------------------------- palettes
  // Slot order is the colour-blind-safety mechanism: assign in order, never shuffle.
  // Every light colour keeps at least 3:1 against the white card (WCAG 1.4.11), the ambers included.
  var palettes = {
    // Muscat: lagoon teal, dhow orange. The palette of every new dashboard since 2.0.
    muscat: {
      light: ['#008c9e', '#dd6b20', '#4c5fd5', '#b38200', '#b04a9c', '#3f9447', '#2f86d6', '#d2435f'],
      dark: ['#1fa3b3', '#e0732b', '#6a7cec', '#bd8a0a', '#c062ad', '#50a558', '#3f93e0', '#e2566f']
    },
    // Lawha blue-led default
    default: {
      light: ['#2f6fde', '#e8672c', '#12a594', '#b98500', '#d6619b', '#3d9a35', '#7b5cd6', '#d9434e'],
      dark: ['#4182f3', '#e8672c', '#1eaa99', '#c0880a', '#da659f', '#50ac47', '#8c6feb', '#ef575f']
    },
    // Teal-led, fresh
    oasis: {
      light: ['#0f9b8e', '#b68400', '#4f63d2', '#e2603f', '#a44fb5', '#5a9e2f', '#2e9bd6', '#d64a6f'],
      dark: ['#2ba99b', '#bf8802', '#5f76e7', '#e86644', '#b762c9', '#64a93b', '#329ed9', '#e95c7f']
    },
    // Coral-led, warm
    sunset: {
      light: ['#e5553f', '#4a5fd0', '#159a8c', '#bb8208', '#c64f9e', '#7d9a1f', '#3893d8', '#a8663a'],
      dark: ['#ef5e47', '#5c74e7', '#2fa99a', '#c48500', '#d961b0', '#84a129', '#409be0', '#bb784c']
    },
    // Violet-led, rich
    jewel: {
      light: ['#6d4fd8', '#0f9d6c', '#b88300', '#d43d5e', '#2b78d4', '#e3702d', '#b85bc9', '#5d8f1e'],
      dark: ['#7e63ee', '#2dac7a', '#c38601', '#e9526f', '#3f8be8', '#e16e2b', '#c567d6', '#6ea235']
    },
    // Muted, boardroom
    slate: {
      light: ['#3d6cb0', '#c8623e', '#2f9a74', '#b38410', '#ab5c94', '#6a9030', '#7263c4', '#bd4548'],
      dark: ['#5181c6', '#da724e', '#42a983', '#ba8b15', '#bf6ea7', '#7ca344', '#8375d8', '#d25859']
    },
    // Saturated, high-energy
    vivid: {
      light: ['#1f77f0', '#f5621a', '#00a884', '#bd8600', '#ec4f96', '#2aa52a', '#8a55f0', '#ec3b3b'],
      dark: ['#3d8bfe', '#f15e13', '#12ac88', '#c28700', '#ed5097', '#38af36', '#9a6dfe', '#fc4b48']
    }
  };

  /** Palette array for a name + theme, always a non-empty array. */
  function paletteFor(name, theme) {
    var p = palettes[name] || palettes.default;
    return (theme === 'dark' ? p.dark : p.light).slice();
  }

  /**
   * Colour for series slot i. Past the end of the palette the hues repeat as a
   * lighter, then a deeper, variant so neighbours never share an exact colour.
   */
  function seriesColor(palette, i, surface) {
    var n = palette.length || 1;
    var base = palette[((i % n) + n) % n];
    var round = Math.floor(i / n);
    if (!round) return base;
    var dark = luminance(surface || '#ffffff') < 0.2;
    if (round % 2 === 1) return mix(base, surface || '#ffffff', 0.42);
    return mix(base, dark ? '#ffffff' : '#0b1020', 0.3);
  }

  viz.color = {
    parse: parse, toHex: toHex, mix: mix, alpha: alpha, luminance: luminance,
    contrast: contrast, inkOn: inkOn, ramp: ramp, heat: heat, seriesColor: seriesColor
  };
  viz.palettes = palettes;
  viz.paletteNames = Object.keys(palettes);
  viz.paletteFor = paletteFor;
  viz.ramp = ramp;
  viz.heat = heat;
})(globalThis.XD = globalThis.XD || {});
