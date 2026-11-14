// XD.app.grid: the 12-column dashboard grid. A pure layout engine (collision push-down + upward
// compaction) and the pointer/keyboard controller for moving and resizing cards in edit mode.
(function (XD) {
  'use strict';
  var app = (XD.app = XD.app || {});
  var G = (app.grid = {});
  G.COLS = 12;
  G.MIN_W = 2;
  G.MIN_H = 2;
  G.MAX_H = 24;

  function hit(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
  function byPos(a, b) { return a.y - b.y || a.x - b.x; }

  // Coerces any layout object into a valid cell rectangle.
  G.sane = function (l) {
    l = l || {};
    var w = Math.round(+l.w) || 4, h = Math.round(+l.h) || 4;
    w = Math.max(1, Math.min(G.COLS, w));
    h = Math.max(1, Math.min(G.MAX_H, h));
    var x = Math.max(0, Math.min(G.COLS - w, Math.round(+l.x) || 0));
    var y = Math.max(0, Math.round(+l.y) || 0);
    return { x: x, y: y, w: w, h: h };
  };

  // items: [{ id, x, y, w, h }] (mutated). The active item keeps its place; everything it overlaps is
  // pushed down, then every other item rises as far as it can.
  G.arrange = function (items, activeId) {
    var active = null, rest = [];
    items.forEach(function (it) { if (activeId != null && it.id === activeId) active = it; else rest.push(it); });
    rest.sort(byPos);
    var placed = active ? [active] : [];
    rest.forEach(function (it) {
      var guard = 0;
      for (;;) {
        var blocker = null;
        for (var i = 0; i < placed.length; i++) { if (hit(it, placed[i])) { blocker = placed[i]; break; } }
        if (!blocker || guard++ > 500) break;
        it.y = blocker.y + blocker.h;
      }
      while (it.y > 0) {
        var probe = { x: it.x, y: it.y - 1, w: it.w, h: it.h };
        var free = true;
        for (var j = 0; j < placed.length; j++) { if (hit(probe, placed[j])) { free = false; break; } }
        if (!free) break;
        it.y--;
      }
      placed.push(it);
    });
    return items;
  };
  G.bottom = function (items) {
    var b = 0;
    items.forEach(function (it) { b = Math.max(b, it.y + it.h); });
    return b;
  };
  // First free slot for a new w×h card: scans rows top-down, so gaps are filled before the page grows.
  G.findSlot = function (items, w, h) {
    var limit = G.bottom(items) + 1;
    for (var y = 0; y <= limit; y++) {
      for (var x = 0; x <= G.COLS - w; x++) {
        var probe = { x: x, y: y, w: w, h: h };
        if (!items.some(function (it) { return hit(probe, it); })) return probe;
      }
    }
    return { x: 0, y: limit, w: w, h: h };
  };

  /* ---------- controller ---------- */
  // attach(gridEl, { getItems() -> [{id,x,y,w,h}], preview(items), commit(items), select(id), scroller })
  G.attach = function (gridEl, api) {
    var drag = null;

    function metrics() {
      var cs = getComputedStyle(gridEl);
      var gap = parseFloat(cs.getPropertyValue('--gap')) || 16;
      var rowH = parseFloat(cs.getPropertyValue('--row-h')) || 48;
      var width = gridEl.clientWidth;
      return { gap: gap, rowH: rowH, colStep: (width + gap) / G.COLS, rowStep: rowH + gap };
    }
    function ghost(rect, m) {
      var g = gridEl.querySelector('.grid-ghost');
      if (!rect) { if (g) g.remove(); return; }
      if (!g) { g = document.createElement('div'); g.className = 'grid-ghost'; g.setAttribute('aria-hidden', 'true'); gridEl.appendChild(g); }
      g.style.setProperty('--x', rect.x); g.style.setProperty('--y', rect.y);
      g.style.setProperty('--w', rect.w); g.style.setProperty('--h', rect.h);
      void m;
    }
    function compute(e) {
      var m = drag.m;
      var sign = drag.rtl ? -1 : 1;
      var dx = (e.clientX - drag.sx) * sign;
      var dy = e.clientY - drag.sy + ((drag.scroller ? drag.scroller.scrollTop : 0) - drag.scroll0);
      var items = drag.start.map(function (it) { return { id: it.id, x: it.x, y: it.y, w: it.w, h: it.h }; });
      var me = items.filter(function (it) { return it.id === drag.id; })[0];
      if (drag.mode === 'move') {
        me.x = Math.max(0, Math.min(G.COLS - me.w, drag.orig.x + Math.round(dx / m.colStep)));
        me.y = Math.max(0, drag.orig.y + Math.round(dy / m.rowStep));
        var others = items.filter(function (it) { return it !== me; });
        me.y = Math.min(me.y, G.bottom(others)); // never float far below the page
      } else {
        me.w = Math.max(G.MIN_W, Math.min(G.COLS - me.x, drag.orig.w + Math.round(dx / m.colStep)));
        me.h = Math.max(G.MIN_H, Math.min(G.MAX_H, drag.orig.h + Math.round(dy / m.rowStep)));
      }
      G.arrange(items, drag.id);
      return { items: items, me: me, dx: dx * sign, dy: dy };
    }
    function onMove(e) {
      if (!drag) return;
      if (!drag.moved) {
        if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 4) return;
        drag.moved = true;
        drag.card.classList.add(drag.mode === 'move' ? 'is-dragging' : 'is-resizing');
        gridEl.classList.add('is-arranging');
      }
      e.preventDefault();
      var sc = drag.scroller;
      if (sc) { // edge auto-scroll
        var r = sc.getBoundingClientRect();
        if (e.clientY > r.bottom - 48) sc.scrollTop += 14;
        else if (e.clientY < r.top + 48) sc.scrollTop -= 14;
      }
      var out = compute(e);
      drag.last = out.items;
      ghost(out.me, drag.m);
      api.preview(out.items, drag.mode === 'move' ? drag.id : null);
      if (drag.mode === 'move') drag.card.style.transform = 'translate(' + Math.round(out.dx) + 'px,' + Math.round(out.dy) + 'px)';
    }
    function end(cancel) {
      if (!drag) return;
      var d = drag;
      drag = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onEsc, true);
      d.card.classList.remove('is-dragging', 'is-resizing');
      d.card.style.transform = '';
      gridEl.classList.remove('is-arranging');
      ghost(null);
      if (!d.moved) return;
      if (cancel || !d.last) { api.preview(d.start, null); return; }
      G.arrange(d.last, null); // final compaction, the dropped card included
      api.commit(d.last);
    }
    function onUp() { end(false); }
    function onCancel() { end(true); }
    function onEsc(e) { if (e.key === 'Escape') { e.stopPropagation(); end(true); } }

    gridEl.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || !gridEl.classList.contains('is-editing')) return;
      if (getComputedStyle(gridEl).position === 'static') return; // stacked layout on narrow screens
      var handle = e.target.closest('.card-resize');
      var head = handle ? null : e.target.closest('.card-head');
      if (!handle && !head) return;
      if (!handle && e.target.closest('button, input, a, [contenteditable]')) return;
      var card = e.target.closest('.card');
      if (!card || !gridEl.contains(card)) return;
      var id = card.dataset.id;
      var items = api.getItems();
      var orig = items.filter(function (it) { return it.id === id; })[0];
      if (!orig) return;
      api.select(id);
      drag = {
        id: id, card: card, mode: handle ? 'resize' : 'move', sx: e.clientX, sy: e.clientY,
        start: items, orig: { x: orig.x, y: orig.y, w: orig.w, h: orig.h }, m: metrics(),
        rtl: getComputedStyle(gridEl).direction === 'rtl', moved: false, last: null,
        scroller: api.scroller ? api.scroller() : null, scroll0: 0
      };
      drag.scroll0 = drag.scroller ? drag.scroller.scrollTop : 0;
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onEsc, true);
      if (handle) e.preventDefault();
    });

    // Keyboard: arrows move the focused card, Shift+arrows resize it.
    gridEl.addEventListener('keydown', function (e) {
      if (!gridEl.classList.contains('is-editing')) return;
      var card = e.target;
      if (!card.classList || !card.classList.contains('card')) return;
      var k = e.key;
      if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowDown') return;
      e.preventDefault();
      var rtl = getComputedStyle(gridEl).direction === 'rtl';
      var dx = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0;
      if (rtl) dx = -dx;
      var dy = k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0;
      var items = api.getItems();
      var me = items.filter(function (it) { return it.id === card.dataset.id; })[0];
      if (!me) return;
      if (e.shiftKey) {
        me.w = Math.max(G.MIN_W, Math.min(G.COLS - me.x, me.w + dx));
        me.h = Math.max(G.MIN_H, Math.min(G.MAX_H, me.h + dy));
      } else {
        me.x = Math.max(0, Math.min(G.COLS - me.w, me.x + dx));
        // Vertical moves swap with the neighbour in the same columns (a one-row nudge would just snap back).
        var overlapX = function (it) { return it !== me && it.x < me.x + me.w && it.x + it.w > me.x; };
        var nb = null;
        if (dy > 0) {
          items.forEach(function (it) { if (overlapX(it) && it.y >= me.y + me.h && (!nb || it.y < nb.y)) nb = it; });
          if (nb) me.y = nb.y + nb.h;
        } else if (dy < 0) {
          items.forEach(function (it) { if (overlapX(it) && it.y + it.h <= me.y && (!nb || it.y + it.h > nb.y + nb.h)) nb = it; });
          if (nb) me.y = nb.y;
        }
      }
      G.arrange(items, me.id);
      G.arrange(items, null);
      api.commit(items, card.dataset.id);
    });
  };
})(globalThis.XD = globalThis.XD || {});
