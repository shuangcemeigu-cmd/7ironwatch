(function () {
  'use strict';
  var d = document;
  var each = function (sel, fn) { Array.prototype.forEach.call(d.querySelectorAll(sel), fn); };

  // Top bar gets a hairline once the page scrolls.
  var top = d.querySelector('.top');
  if (top) {
    var onScroll = function () { top.classList.toggle('scrolled', window.scrollY > (top.classList.contains('on-dark') ? window.innerHeight * 0.75 : 8)); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // Hero photos crossfade.
  var heroImgs = d.querySelectorAll('.hero-ph img');
  if (heroImgs.length > 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var h = 0;
    setInterval(function () {
      heroImgs[h].classList.remove('on');
      h = (h + 1) % heroImgs.length;
      heroImgs[h].classList.add('on');
    }, 4200);
  }

  // Reveal cards and blocks the first time they scroll into view.
  var targets = d.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    Array.prototype.forEach.call(targets, function (t) { io.observe(t); });
  } else {
    Array.prototype.forEach.call(targets, function (t) { t.classList.add('in'); });
  }

  // Brand filter.
  each('.filters button', function (b) {
    b.addEventListener('click', function () {
      var f = b.getAttribute('data-filter');
      each('.filters button', function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      each('.watch', function (w) {
        var show = f === 'all' || w.getAttribute('data-brand') === f || (f === 'new' && w.getAttribute('data-new') === '1');
        w.hidden = !show;
        if (show) w.classList.add('in');
      });
    });
  });

  // Photo viewer.
  var dlg = d.getElementById('viewer');
  if (!dlg || typeof dlg.showModal !== 'function') return;
  var img = dlg.querySelector('img');
  var title = dlg.querySelector('.v-title');
  var count = dlg.querySelector('.v-count');
  var shots = [], idx = 0;
  var show = function (i) {
    idx = (i + shots.length) % shots.length;
    img.src = shots[idx];
    img.alt = title.textContent + ', photo ' + (idx + 1);
    count.textContent = (idx + 1) + ' / ' + shots.length;
  };
  each('.ph[data-shots]', function (btn) {
    btn.addEventListener('click', function () {
      shots = btn.getAttribute('data-shots').split(' ');
      title.textContent = btn.getAttribute('data-title');
      show(0);
      dlg.showModal();
    });
  });
  dlg.querySelector('.v-prev').addEventListener('click', function () { show(idx - 1); });
  dlg.querySelector('.v-next').addEventListener('click', function () { show(idx + 1); });
  dlg.querySelector('.v-close').addEventListener('click', function () { dlg.close(); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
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
