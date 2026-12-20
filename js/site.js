/* Site settings. Change the business name or the contact link here, nowhere else. */
var SITE = {
  name: '7Iron',
  contactUrl: 'mailto:7ironwatch@gmail.com'
};

(function () {
  'use strict';
  var d = document;
  var each = function (sel, fn) { Array.prototype.forEach.call(d.querySelectorAll(sel), fn); };
  var handle = SITE.contactUrl.indexOf('mailto:') === 0
    ? SITE.contactUrl.slice(7)
    : '@' + SITE.contactUrl.replace(/[/?#]+$/, '').split('/').pop();

  // Name and contact link, applied everywhere they appear.
  var fallbackName = (d.querySelector('[data-site-name]') || {}).textContent || SITE.name;
  each('[data-site-name]', function (el) { el.textContent = SITE.name; });
  each('[data-contact]', function (el) { el.href = SITE.contactUrl; });
  each('[data-contact-handle]', function (el) { el.textContent = handle; });
  each('[data-site-logo]', function (el) { el.alt = SITE.name + ' logo'; });
  if (fallbackName !== SITE.name) d.title = d.title.split(fallbackName).join(SITE.name);

  // Strap photos: a missing file removes its tile; with no tiles the heading stands alone.
  var block = d.getElementById('straps');
  var grid = block && block.querySelector('.strap-grid');
  if (grid) {
    var sync = function () {
      if (!grid.querySelector('figure')) block.classList.add('no-photos');
    };
    each('.strap-grid img', function (img) {
      var drop = function () {
        var fig = img.closest('figure');
        if (fig && fig.parentNode) fig.parentNode.removeChild(fig);
        sync();
      };
      if (img.complete && img.naturalWidth === 0 && img.getAttribute('loading') !== 'lazy') drop();
      else img.addEventListener('error', drop);
    });
    sync();

    // One reveal, the first time the photos scroll into view.
    var show = function () { grid.classList.add('in'); };
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) { show(); io.disconnect(); }
      }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
      io.observe(grid);
    } else {
      show();
    }
  }
})();
