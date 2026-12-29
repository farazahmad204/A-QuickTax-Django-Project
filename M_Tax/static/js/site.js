/* A-QuickTax: scroll animations, navbar, back-to-top and the IRS deadline countdown.
   No libraries. Everything degrades gracefully: without JavaScript the content is simply static. */
(function () {
  'use strict';
  window.aqMotion = true; // tells the safety timer in base.html that this file loaded

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- Reveal sections as they scroll into view ---- */
  var revealItems = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealItems.forEach(function (el) { observer.observe(el); });
  } else {
    revealItems.forEach(function (el) { el.classList.add('is-visible'); });
  }

  /* ---- Compact navbar and back-to-top button ---- */
  var navbar = document.querySelector('.navbar.fixed-top');
  var toTop = document.querySelector('.to-top');
  function onScroll() {
    var y = window.scrollY || window.pageYOffset;
    if (navbar) navbar.classList.toggle('is-scrolled', y > 30);
    if (toTop) toTop.classList.toggle('show', y > 600);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  if (toTop) {
    toTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  }

  /* ---- Next IRS deadline countdown ----
     Calendar-year filers, end of day U.S. Eastern time. Dates already account for weekends
     (31 Jan 2027 is a Sunday, so W-2/1099-NEC moves to 1 Feb). Add next year's dates each autumn. */
  var DEADLINES = [
    ['2027-01-15T23:59:59-05:00', 'Q4 2026 estimated tax payment', 'Form 1040-ES'],
    ['2027-02-01T23:59:59-05:00', 'W-2 and 1099-NEC filing deadline', 'For employers and businesses'],
    ['2027-03-15T23:59:59-04:00', 'S corporation and partnership returns', 'Forms 1120-S and 1065'],
    ['2027-04-15T23:59:59-04:00', 'Individual and C corporation tax returns', 'Forms 1040 and 1120, plus Q1 2027 estimated tax'],
    ['2027-06-15T23:59:59-04:00', 'Q2 2027 estimated tax payment', 'Form 1040-ES'],
    ['2027-09-15T23:59:59-04:00', 'Q3 estimated tax and extended business returns', 'Forms 1040-ES, 1120-S and 1065 on extension'],
    ['2027-10-15T23:59:59-04:00', 'Extended individual tax returns', 'Form 1040 on extension']
  ];
  window.AQ_DEADLINES = DEADLINES; // the FAQ chat (chat.js) answers deadline questions from this list

  var box = document.getElementById('tax-deadline');
  if (!box) return;

  var titleEl = box.querySelector('[data-deadline-title]');
  var dateEl = box.querySelector('[data-deadline-date]');
  var formsEl = box.querySelector('[data-deadline-forms]');
  var units = {};
  box.querySelectorAll('[data-unit]').forEach(function (el) { units[el.getAttribute('data-unit')] = el; });
  var current = null;
  var timer = null;

  function nextDeadline(now) {
    for (var i = 0; i < DEADLINES.length; i++) {
      var when = new Date(DEADLINES[i][0]);
      if (when > now) return { when: when, title: DEADLINES[i][1], forms: DEADLINES[i][2] };
    }
    return null;
  }

  function setUnit(name, value) {
    var el = units[name];
    var text = name === 'd' ? String(value) : String(value).padStart(2, '0');
    if (!el || el.textContent === text) return;
    el.textContent = text;
    if (!reduceMotion) {
      el.classList.remove('tick');
      void el.offsetWidth; // restart the animation
      el.classList.add('tick');
    }
  }

  function render() {
    var now = new Date();
    if (!current || current.when <= now) {
      current = nextDeadline(now);
      if (!current) { box.hidden = true; clearInterval(timer); return; }
      titleEl.textContent = current.title;
      formsEl.textContent = current.forms;
      dateEl.textContent = current.when.toLocaleDateString('en-US', {
        weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York'
      });
      dateEl.setAttribute('datetime', current.when.toISOString());
    }
    var seconds = Math.max(0, Math.floor((current.when - now) / 1000));
    setUnit('d', Math.floor(seconds / 86400));
    setUnit('h', Math.floor(seconds % 86400 / 3600));
    setUnit('m', Math.floor(seconds % 3600 / 60));
    setUnit('s', seconds % 60);
  }

  render();
  if (current) {
    box.hidden = false;
    timer = setInterval(render, 1000);
  }
})();
