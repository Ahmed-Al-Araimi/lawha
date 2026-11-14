// Start-mode window: language order, keyboard handling, and handing the choice to the main process.
(function () {
  'use strict';
  var q = new URLSearchParams(location.search);
  var lang = q.get('lang') === 'ar' ? 'ar' : 'en';
  var root = document.documentElement;
  root.lang = lang;
  root.dir = lang === 'ar' ? 'rtl' : 'ltr';
  root.setAttribute('data-first', lang);
  var version = q.get('version') || '';
  var ver = document.getElementById('ver');
  if (version) ver.textContent = 'v' + version; else ver.remove();
  if (q.get('remember')) document.getElementById('remember').checked = true;

  var offline = document.getElementById('offline');
  var online = document.getElementById('online');
  var choices = [offline, online];
  var start = q.get('current') === 'online' ? online : offline;
  var sent = false;

  function choose(mode) {
    if (sent) return;
    sent = true;
    choices.forEach(function (b) { b.disabled = true; });
    var remember = document.getElementById('remember').checked;
    Promise.resolve(window.lawhaMode && window.lawhaMode.choose(mode, remember)).then(function (ok) {
      if (ok === false) { sent = false; choices.forEach(function (b) { b.disabled = false; }); }
    }, function () { sent = false; choices.forEach(function (b) { b.disabled = false; }); });
  }
  choices.forEach(function (b) {
    b.addEventListener('click', function () { choose(b.getAttribute('data-mode')); });
  });

  // Arrow keys move between the two choices, in reading order.
  document.addEventListener('keydown', function (e) {
    var i = choices.indexOf(document.activeElement);
    if (i < 0) return;
    var rtl = root.dir === 'rtl';
    var next = null;
    if (e.key === 'ArrowRight') next = rtl ? i - 1 : i + 1;
    else if (e.key === 'ArrowLeft') next = rtl ? i + 1 : i - 1;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') next = 1 - i;
    if (next === null || next < 0 || next >= choices.length) return;
    e.preventDefault();
    choices[next].focus();
  });

  // Default focus (Offline unless Online is the current mode): Enter starts it.
  start.focus();
})();
