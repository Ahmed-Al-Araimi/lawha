// XD.store: persistence. Specs and settings in localStorage, datasets and file handles in IndexedDB.
// Every access is guarded: with storage blocked (some browsers on file://) the app keeps working in memory.
(function (XD) {
  'use strict';
  var S = (XD.store = XD.store || {});
  var NS = 'lawha:';
  var DB_NAME = 'lawha';
  var DB_VERSION = 1;
  var MAX_SESSIONS = 6;
  var memory = {}; // fallback when localStorage is unavailable
  var dbPromise = null;
  var health = { local: null, idb: null }; // result of the last real write / open: null = not tried yet

  function ls() {
    try { return globalThis.localStorage || null; } catch (_) { return null; }
  }
  function lsGet(key) {
    try { var s = ls(); var v = s ? s.getItem(NS + key) : null; if (v != null) return JSON.parse(v); } catch (_) { /* blocked or corrupt */ }
    return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
  }
  function lsSet(key, value) {
    memory[key] = value;
    try { var s = ls(); if (s) { s.setItem(NS + key, JSON.stringify(value)); health.local = true; return true; } } catch (_) { /* quota or blocked */ }
    health.local = false;
    return false;
  }
  function lsDel(key) {
    delete memory[key];
    try { var s = ls(); if (s) s.removeItem(NS + key); } catch (_) { /* blocked */ }
  }

  // FNV-1a over UTF-16 code units; short, stable keys for long header signatures.
  S.hash = function (str) {
    var h = 0x811c9dc5;
    str = String(str);
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(36);
  };
  S.headerSignature = function (table) {
    var cols = (table && table.columns) || [];
    return cols.map(function (c) { return String(c.name).trim().toLowerCase(); }).join('\u001f');
  };

  /* ---------- settings ---------- */
  S.getSettings = function () { return lsGet('settings') || {}; };
  S.setSettings = function (patch) {
    var cur = S.getSettings();
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) cur[k] = patch[k];
    lsSet('settings', cur);
    return cur;
  };

  /* ---------- dashboard specs ---------- */
  // meta: { fileName, sheet, signature }
  S.specKey = function (meta) {
    return 'spec:' + S.hash([meta.fileName || '', meta.sheet || '', meta.signature || ''].join('\u001e'));
  };
  S.saveSpec = function (meta, spec) {
    var key = S.specKey(meta);
    var ok = lsSet(key, { fileName: meta.fileName, sheet: meta.sheet, savedAt: Date.now(), spec: spec });
    // Second index by headers alone: next month's file under a new name finds the same dashboard.
    lsSet('sig:' + S.hash(meta.signature || ''), key);
    return ok;
  };
  // -> { spec, exact, fileName } | null. exact: saved for this very file + sheet + headers; otherwise the
  // design of another file with the same headers (fileName says which).
  S.loadSpecInfo = function (meta) {
    var rec = lsGet(S.specKey(meta)), exact = true;
    if (!rec) {
      exact = false;
      var alias = lsGet('sig:' + S.hash(meta.signature || ''));
      if (typeof alias === 'string') rec = lsGet(alias);
    }
    if (!rec || !rec.spec || !Array.isArray(rec.spec.pages)) return null;
    return { spec: rec.spec, exact: exact, fileName: rec.fileName || '' };
  };
  S.loadSpec = function (meta) {
    var info = S.loadSpecInfo(meta);
    return info ? info.spec : null;
  };
  S.deleteSpec = function (meta) { lsDel(S.specKey(meta)); };

  /* ---------- IndexedDB: sessions (small metadata) + blobs (file bytes, file handle) ---------- */
  function db() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      try {
        var idb = globalThis.indexedDB;
        if (!idb) { health.idb = false; return resolve(null); }
        var req = idb.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function () {
          var d = req.result;
          if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs', { keyPath: 'id' });
        };
        req.onsuccess = function () {
          var d = req.result;
          d.onversionchange = function () { try { d.close(); } catch (_) { /* closing */ } dbPromise = null; };
          health.idb = true;
          resolve(d);
        };
        req.onerror = function () { health.idb = false; dbPromise = null; resolve(null); };
        req.onblocked = function () { health.idb = false; dbPromise = null; resolve(null); };
      } catch (_) { health.idb = false; resolve(null); }
    });
    return dbPromise;
  }
  function tx(storeNames, mode, work) {
    return db().then(function (d) {
      if (!d) return null;
      return new Promise(function (resolve) {
        try {
          var t = d.transaction(storeNames, mode);
          var out = work(t);
          t.oncomplete = function () { resolve(out && out.value !== undefined ? out.value : true); };
          t.onerror = function () { resolve(null); };
          t.onabort = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
    }).catch(function () { return null; });
  }
  function reqValue(request, box) {
    request.onsuccess = function () { box.value = request.result === undefined ? null : request.result; };
    return box;
  }

  // session: { id, fileName, sheet, signature, title, lang, rowCount, colCount, savedAt, refreshedAt, headerRow, overrides, sample }
  // blob (optional): { buffer: ArrayBuffer, handle: FileSystemFileHandle|null }; omit to keep the stored bytes.
  S.saveSession = function (session, blob) {
    var meta = Object.assign({}, session, { savedAt: Date.now() });
    return tx(blob ? ['sessions', 'blobs'] : ['sessions'], 'readwrite', function (t) {
      t.objectStore('sessions').put(meta);
      if (blob) t.objectStore('blobs').put({ id: meta.id, buffer: blob.buffer || null, handle: blob.handle || null });
    }).then(function (ok) {
      if (ok || !blob || !blob.handle) return ok;
      // Some browsers cannot clone file handles into IndexedDB: keep the bytes, drop the handle.
      return tx(['sessions', 'blobs'], 'readwrite', function (t) {
        t.objectStore('sessions').put(meta);
        t.objectStore('blobs').put({ id: meta.id, buffer: blob.buffer || null, handle: null });
      });
    }).then(function (ok) {
      if (ok) prune(); else health.idb = false;
      return !!ok;
    });
  };
  function prune() {
    S.listSessions().then(function (list) {
      list.slice(MAX_SESSIONS).forEach(function (s) { S.deleteSession(s.id); });
    });
  }
  S.listSessions = function () {
    return tx(['sessions'], 'readonly', function (t) {
      return reqValue(t.objectStore('sessions').getAll(), {});
    }).then(function (rows) {
      if (!Array.isArray(rows)) return [];
      return rows.sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
    });
  };
  S.getSession = function (id) {
    var out = { session: null, blob: null };
    return tx(['sessions', 'blobs'], 'readonly', function (t) {
      t.objectStore('sessions').get(id).onsuccess = function (e) { out.session = e.target.result || null; };
      t.objectStore('blobs').get(id).onsuccess = function (e) { out.blob = e.target.result || null; };
      return { value: out };
    }).then(function (res) {
      return res && res.session ? res : null;
    });
  };
  S.deleteSession = function (id) {
    return tx(['sessions', 'blobs'], 'readwrite', function (t) {
      t.objectStore('sessions').delete(id);
      t.objectStore('blobs').delete(id);
    });
  };

  // Re-asks for read access to a stored file handle. Must be called from a user gesture.
  S.ensureReadable = function (handle) {
    if (!handle || typeof handle.getFile !== 'function') return Promise.resolve(false);
    var opts = { mode: 'read' };
    return Promise.resolve()
      .then(function () { return handle.queryPermission ? handle.queryPermission(opts) : 'granted'; })
      .then(function (state) {
        if (state === 'granted') return true;
        if (!handle.requestPermission) return false;
        return handle.requestPermission(opts).then(function (s) { return s === 'granted'; });
      })
      .catch(function () { return false; });
  };

  S.status = function () {
    var local = false;
    try { var s = ls(); if (s) { s.setItem(NS + 'probe', '1'); s.removeItem(NS + 'probe'); local = true; } } catch (_) { local = false; }
    // Real usability, not mere presence: a store that exists but refused the last write counts as unusable.
    var hasIdb = (function () { try { return !!globalThis.indexedDB; } catch (_) { return false; } })();
    return { local: local && health.local !== false, idb: hasIdb && health.idb !== false };
  };
})(globalThis.XD = globalThis.XD || {});
