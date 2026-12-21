(function () {
  'use strict';
  var d = document;
  var all = function (sel) { return Array.prototype.slice.call(d.querySelectorAll(sel)); };

  // Filter: All / Tudor / Omega / Brand new.
  var buttons = all('.filters button');
  var count = d.querySelector('.sec-head .n');
  buttons.forEach(function (b) {
    b.addEventListener('click', function () {
      var f = b.getAttribute('data-filter');
      var shown = 0;
      buttons.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      all('.watch').forEach(function (w) {
        var show = f === 'all' || w.getAttribute('data-brand') === f ||
          (f === 'new' && w.getAttribute('data-new') === '1');
        w.hidden = !show;
        if (show) shown++;
      });
      if (count) count.textContent = shown + (shown === 1 ? ' watch' : ' watches');
    });
  });

  // Photo viewer. Without it, each photo is a plain link to the image.
  var dlg = d.getElementById('viewer');
  if (!dlg || typeof dlg.showModal !== 'function') return;
  var img = dlg.querySelector('img');
  var title = dlg.querySelector('.v-title');
  var pos = dlg.querySelector('.v-count');
  var shots = [], idx = 0;

  var show = function (i) {
    idx = (i + shots.length) % shots.length;
    img.src = shots[idx];
    img.alt = title.textContent + ', photo ' + (idx + 1) + ' of ' + shots.length;
    pos.textContent = (idx + 1) + ' / ' + shots.length;
    new Image().src = shots[(idx + 1) % shots.length];
  };

  all('.ph[data-shots]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      shots = a.getAttribute('data-shots').split(' ');
      title.textContent = a.getAttribute('data-title');
      dlg.classList.toggle('single', shots.length < 2);
      show(0);
      dlg.showModal();
    });
  });

  dlg.querySelector('.v-prev').addEventListener('click', function () { show(idx - 1); });
  dlg.querySelector('.v-next').addEventListener('click', function () { show(idx + 1); });
  dlg.querySelector('.v-close').addEventListener('click', function () { dlg.close(); });
  dlg.querySelector('.v-stage').addEventListener('click', function (e) {
    if (e.target !== img) dlg.close();
  });
  dlg.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') show(idx - 1);
    if (e.key === 'ArrowRight') show(idx + 1);
  });

  var x0 = null;
  img.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  img.addEventListener('touchend', function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) show(idx + (dx < 0 ? 1 : -1));
    x0 = null;
  });
})();
