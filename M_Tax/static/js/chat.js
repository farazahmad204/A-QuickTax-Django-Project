/* A-QuickTax FAQ chat. Answers come from the fixed list below (no AI, nothing is sent anywhere),
   except the call-back form, which posts to /api/callback.
   The conversation lives in sessionStorage, so it survives page changes but not closing the tab. */
(function () {
  'use strict';
  var root = document.querySelector('.aq-chat');
  if (!root) return;

  var endpoint = root.getAttribute('data-endpoint');
  var csrf = root.getAttribute('data-csrf');
  var launcher = root.querySelector('.aq-chat-launcher');
  var panel = root.querySelector('.aq-chat-panel');
  var closeBtn = root.querySelector('.aq-chat-close');
  var log = root.querySelector('.aq-chat-log');
  var chips = root.querySelector('.aq-chat-chips');
  var form = root.querySelector('.aq-chat-form');
  var input = form.querySelector('textarea');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var SITE = 'https://www.aquicktax.com/';
  var MAIN = ['services', 'deadlines', 'pricing', 'start', 'callback', 'contact'];

  /* q: what the chip says / what the visitor "asks"; a: the answer (or a function returning it);
     next: chips to offer afterwards; keys: words that match a typed question. */
  var TOPICS = {
    services: {
      q: 'What services do you offer?',
      a: 'We offer:\n- **Bookkeeping**\n- **Business tax** (LLCs, partnerships, C and S corporations, non-profits, trusts)\n' +
         '- **Individual income tax** (Forms 1040 and 1040-NR, U.S. expats)\n- **Sales and use tax**\n' +
         '- **Accounting and tax outsourcing** for CPA and tax firms\nWhich one would you like to know more about?',
      next: ['bookkeeping', 'business', 'individual', 'salestax', 'outsourcing', 'callback'],
      keys: ['service', 'services', 'offer', 'what do you do', 'help with', 'provide']
    },
    bookkeeping: {
      q: 'Bookkeeping',
      a: '**Bookkeeping:** monthly and quarterly bookkeeping, bank and credit card reconciliation, accounts payable ' +
         'and receivable, financial statements, and QuickBooks and cloud accounting support. We also handle payroll, ' +
         'inventory and fixed-asset registers.\nMore: ' + SITE + 'bookeeping_service',
      next: ['pricing', 'turnaround', 'callback', 'menu'],
      keys: ['bookkeeping', 'bookkeeper', 'books', 'quickbooks', 'xero', 'sage', 'reconcil', 'payroll',
             'financial statement', 'balance sheet', 'profit and loss', 'p&l', 'ledger', 'inventory', 'accounting', 'accounts payable', 'accounts receivable']
    },
    business: {
      q: 'Business tax',
      a: '**Business tax:** federal and state returns for sole proprietors, LLCs, partnerships, S-corps, C-corps, ' +
         'non-profits and trusts, including multi-state and international filings and prior-year amended returns.\n' +
         'More: ' + SITE + 'business_tax_service',
      next: ['deadlines', 'pricing', 'callback', 'menu'],
      keys: ['business tax', 'business', 'llc', 'corporation', 'corp', 's corp', 'c corp', 'partnership', '1120',
             '1065', '1120-s', 'company', 'non-profit', 'nonprofit', 'trust', 'sole proprietor', 'self employed']
    },
    individual: {
      q: 'Individual income tax',
      a: '**Individual income tax:** individual (Form 1040) and family returns, non-resident returns (1040-NR), ' +
         'multi-state and international filings, and prior-year amended returns. We also help U.S. expats and Green ' +
         'Card holders with the Foreign Tax Credit and Foreign Earned Income Exclusion.\nMore: ' + SITE + 'income_tax_service',
      next: ['deadlines', 'pricing', 'callback', 'menu'],
      keys: ['individual', 'personal', 'income tax', '1040', '1040-nr', 'return', 'refund', 'expat', 'abroad',
             'green card', 'non-resident', 'nonresident', 'foreign', '2555', '1116', 'w-2', 'w2', 'file my taxes', 'amend', 'family', 'multi-state']
    },
    salestax: {
      q: 'Sales and use tax',
      a: '**Sales and use tax:** filing and compliance, nexus guidance, use-tax management, taxability analysis, ' +
         'compliance monitoring and audit support.\nMore: ' + SITE + 'sales_and_use_tax_Service',
      next: ['pricing', 'callback', 'menu'],
      keys: ['sales tax', 'use tax', 'sales', 'nexus', 'taxability', 'audit', 'ecommerce', 'e-commerce', 'amazon', 'shopify']
    },
    outsourcing: {
      q: 'Outsourcing for CPA and tax firms',
      a: '**Outsourcing for CPA and tax firms:** back-office individual, business and international tax preparation ' +
         'and bookkeeping at reasonable prices, so your team can take on more clients.\n' +
         'More: ' + SITE + 'accounting_taxation_outsourcing',
      next: ['pricing', 'turnaround', 'callback', 'menu'],
      keys: ['cpa', 'outsourc', 'tax firm', 'accounting firm', 'white label', 'back office', 'back-office', 'partner']
    },
    pricing: {
      q: 'How much does it cost?',
      a: "Our prices are competitive and tailored to each client, so we don't publish a fixed price list. " +
         "Tell us what you need and the team will send you a quote.",
      next: ['callback', 'services', 'menu'],
      keys: ['price', 'pricing', 'cost', 'fee', 'fees', 'charge', 'how much', 'quote', 'rate', 'rates', 'cheap', 'afford']
    },
    turnaround: {
      q: 'How long does it take?',
      a: 'Typical turnaround is **1 to 5 days**, depending on the service and how quickly we receive your information.',
      next: ['start', 'callback', 'menu'],
      keys: ['how long', 'turnaround', 'time', 'fast', 'quick', 'days', 'urgent', 'when will']
    },
    deadlines: {
      q: 'When is the next tax deadline?',
      a: deadlineAnswer,
      next: ['business', 'individual', 'callback', 'menu'],
      keys: ['deadline', 'due', 'due date', 'when', 'extension', 'estimated', 'april', 'march', 'october', 'late', 'file by']
    },
    start: {
      q: 'How do I get started?',
      a: 'Getting started is simple:\n1. Request a call back here, call us or use our contact form.\n' +
         '2. We talk through what you need and send you a quote.\n' +
         '3. Once you go ahead, we tell you which documents we need and how to send them securely.',
      next: ['callback', 'contact', 'menu'],
      keys: ['start', 'get started', 'begin', 'sign up', 'signup', 'onboard', 'hire', 'work with', 'process', 'how does it work']
    },
    security: {
      q: 'How do I send my documents?',
      a: "Please don't share SSNs, bank details or documents in this chat. Once you're working with us, the team " +
         'tells you exactly what we need and how to send it securely.',
      next: ['start', 'callback', 'menu'],
      keys: ['document', 'documents', 'ssn', 'social security', 'secure', 'safe', 'privacy', 'upload', 'send files', 'confidential']
    },
    who: {
      q: 'Who do you work with?',
      a: 'We work with **individuals** (U.S. citizens, Green Card holders, expats, residents and non-residents), ' +
         '**small businesses and companies**, and **CPA and tax firms** that outsource work.',
      next: ['services', 'callback', 'menu'],
      keys: ['who', 'clients', 'customers', 'work with', 'small business', 'startups', 'which states', 'state']
    },
    contact: {
      q: 'How can I contact you?',
      a: 'Phone: +1 (623) 526-6769 or +1 (786) 429-9214\nEmail: admin@aquicktax.com\n' +
         'Office: 7901 4th St N, STE 20090, St. Petersburg, FL 33702\nContact form: ' + SITE + 'email_service/contact_us',
      next: ['callback', 'menu'],
      keys: ['contact', 'phone', 'call', 'number', 'email', 'mail', 'address', 'office', 'location', 'where', 'reach', 'talk', 'speak', 'human', 'agent', 'person']
    },
    about: {
      q: 'About A-QuickTax',
      a: 'A-QuickTax LLC is a registered Florida company providing tax preparation, bookkeeping and accounting ' +
         'services to individuals, businesses and CPA firms across the U.S.\nMore: ' + SITE + 'about_us',
      next: ['services', 'contact', 'menu'],
      keys: ['about', 'who are you', 'company', 'legit', 'registered', 'licensed', 'florida', 'trust you']
    },
    callback: { q: 'Request a call back', form: true, keys: ['call back', 'callback', 'call me', 'contact me', 'reach me', 'consultation', 'appointment', 'book', 'schedule', 'get in touch'] },
    menu: { q: 'Main menu', a: 'Sure, what would you like to know?', next: MAIN, keys: ['menu', 'options', 'help', 'start over'] }
  };
  var GREETING = "Hi! I'm the A-QuickTax help assistant. Pick a topic below or type a question, " +
    'and I can also arrange a call back from our team.';
  var NOT_SURE = "Sorry, I don't have an answer for that. Try one of these topics, or request a call back " +
    'and our team will help you directly.';
  var SMALL_TALK = [
    [/^(hi|hello|hey|salam|assalam|good (morning|afternoon|evening))\b/, 'Hello! How can I help you today?', MAIN],
    [/\b(thanks|thank you|thx|great|perfect|ok thanks)\b/, "You're welcome! Anything else I can help with?", MAIN],
    [/\b(bye|goodbye)\b/, 'Thanks for visiting A-QuickTax. Have a great day!', []]
  ];
  var SERVICES = ['Bookkeeping', 'Business tax', 'Individual income tax', 'Sales and use tax',
    'Outsourcing for CPA / tax firms', 'Something else'];

  var STORE = 'aqChat.v2';
  var state = load();

  function load() {
    try {
      var saved = JSON.parse(sessionStorage.getItem(STORE));
      if (saved && Array.isArray(saved.messages)) return saved;
    } catch (e) { /* ignore */ }
    return { open: false, messages: [], next: MAIN };
  }
  function save() {
    try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  function deadlineAnswer() {
    var list = window.AQ_DEADLINES || [];
    var now = new Date();
    var fmt = function (d) { return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }); };
    var upcoming = list.filter(function (d) { return new Date(d[0]) > now; });
    if (!upcoming.length) return 'Please check IRS.gov for current deadlines, or ask our team.';
    var next = upcoming[0];
    var days = Math.ceil((new Date(next[0]) - now) / 86400000);
    var text = 'The next federal deadline is **' + next[1] + '** (' + next[2] + ') on **' + fmt(new Date(next[0])) +
      '**, ' + (days <= 1 ? 'which is today or tomorrow.' : days + ' days from now.');
    if (upcoming.length > 1) {
      text += '\nAfter that:\n' + upcoming.slice(1, 4).map(function (d) {
        return '- ' + fmt(new Date(d[0])).replace(/^\w+, /, '') + ': ' + d[1];
      }).join('\n');
    }
    return text + '\nDates are for calendar-year filers; the IRS can move them, so check IRS.gov for your case.';
  }

  /* Escape everything, then allow **bold**, line breaks, links, phone numbers and the office email. */
  function format(text) {
    var html = text.replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/https?:\/\/[^\s<]+[^\s<.,!?)]/g, function (url) {
      var label = url.replace(SITE, 'aquicktax.com/');
      return '<a href="' + url + '">' + label + '</a>';
    });
    html = html.replace(/\+1 \((\d{3})\) (\d{3})-(\d{4})/g, '<a href="tel:+1$1$2$3">$&</a>');
    html = html.replace(/\b(admin@aquicktax\.com)\b/gi, '<a href="mailto:$1">$1</a>');
    return html.replace(/\n/g, '<br>');
  }

  function bubble(role, text, cls) {
    var el = document.createElement('div');
    el.className = 'aq-msg aq-msg-' + role + (cls ? ' ' + cls : '');
    if (role === 'user') el.textContent = text; else el.innerHTML = format(text);
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function record(role, text, cls) {
    state.messages.push({ role: role, text: text, cls: cls || '' });
    if (state.messages.length > 60) state.messages.splice(0, state.messages.length - 60);
    save();
    bubble(role, text, cls);
  }

  function renderChips(ids) {
    state.next = ids;
    save();
    chips.innerHTML = '';
    ids.forEach(function (id) {
      var t = TOPICS[id];
      if (!t) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = t.q;
      if (id === 'callback') b.className = 'aq-chip-primary';
      b.addEventListener('click', function () { ask(t.q, id); });
      chips.appendChild(b);
    });
  }

  function renderAll() {
    log.innerHTML = '';
    bubble('assistant', GREETING);
    state.messages.forEach(function (m) { bubble(m.role, m.text, m.cls); });
    renderChips(state.next || MAIN);
  }

  function setOpen(open, focus) {
    state.open = open;
    save();
    panel.hidden = !open;
    root.classList.toggle('is-open', open);
    launcher.setAttribute('aria-expanded', String(open));
    if (open) {
      log.scrollTop = log.scrollHeight;
      if (focus) setTimeout(function () { (chips.querySelector('button') || input).focus(); }, 60);
    } else if (focus) {
      launcher.focus();
    }
  }

  /* A short "typing" pause so answers don't appear jarringly fast. */
  function reply(fn) {
    chips.innerHTML = '';
    if (reduceMotion) { fn(); return; }
    var dots = bubble('assistant', '', 'aq-typing');
    dots.innerHTML = '<span></span><span></span><span></span>';
    dots.setAttribute('aria-label', 'Assistant is typing');
    setTimeout(function () { dots.remove(); fn(); }, 550);
  }

  function answer(id) {
    var t = TOPICS[id];
    if (t.form) { showForm(); return; }
    record('assistant', typeof t.a === 'function' ? t.a() : t.a);
    renderChips(t.next || MAIN);
  }

  function ask(text, id) {
    removeForm();
    record('user', text);
    reply(function () { answer(id); });
  }

  /* Match a typed question to a topic by keywords; longer matches count for more. */
  function match(text) {
    var q = ' ' + text.toLowerCase().replace(/[^a-z0-9&\-\s]/g, ' ').replace(/\s+/g, ' ') + ' ';
    for (var i = 0; i < SMALL_TALK.length; i++) {
      if (SMALL_TALK[i][0].test(q.trim()) && q.trim().split(' ').length <= 4) return { talk: SMALL_TALK[i] };
    }
    var best = null, bestScore = 0;
    Object.keys(TOPICS).forEach(function (id) {
      var score = 0;
      TOPICS[id].keys.forEach(function (k) {
        if (q.indexOf(' ' + k) !== -1) score += k.split(' ').length > 1 ? 3 : (k.length > 4 ? 2 : 1);
      });
      if (score > bestScore) { best = id; bestScore = score; }
    });
    return best ? { id: best } : null;
  }

  function typed(text) {
    text = text.trim().slice(0, 300);
    if (!text) return;
    input.value = '';
    autosize();
    removeForm();
    record('user', text);
    var m = match(text);
    reply(function () {
      if (m && m.id) { answer(m.id); return; }
      if (m && m.talk) { record('assistant', m.talk[1]); renderChips(m.talk[2]); return; }
      record('assistant', NOT_SURE);
      renderChips(MAIN);
    });
  }

  /* ---- Call-back form ---- */
  function removeForm() {
    var old = log.querySelector('.aq-callback');
    if (old) old.remove();
  }

  function showForm() {
    record('assistant', "Happy to arrange that. Leave your details and our team will get back to you. " +
      "Please don't include SSNs or bank details.");
    var f = document.createElement('form');
    f.className = 'aq-msg aq-msg-assistant aq-callback';
    f.noValidate = true;
    f.innerHTML =
      '<label>Name<input name="name" autocomplete="name" maxlength="120" required></label>' +
      '<label>Email<input name="email" type="email" autocomplete="email" maxlength="254"></label>' +
      '<label>Phone<input name="phone" type="tel" autocomplete="tel" maxlength="40"></label>' +
      '<label>Service<select name="service">' + SERVICES.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select></label>' +
      '<label>Anything we should know? <span>(optional)</span><textarea name="note" rows="2" maxlength="1000"></textarea></label>' +
      '<label class="aq-hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>' +
      '<p class="aq-callback-error" role="alert"></p>' +
      '<div class="aq-callback-actions"><button type="submit">Send request</button><button type="button" class="aq-link">Cancel</button></div>';
    log.appendChild(f);
    log.scrollTop = log.scrollHeight;
    var err = f.querySelector('.aq-callback-error');
    var submit = f.querySelector('button[type=submit]');
    f.addEventListener('input', function () { err.textContent = ''; });
    f.querySelector('.aq-link').addEventListener('click', function () {
      removeForm();
      record('assistant', 'No problem. Anything else I can help with?');
      renderChips(MAIN);
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var data = {};
      ['name', 'email', 'phone', 'service', 'note', 'website'].forEach(function (k) { data[k] = f.elements[k].value.trim(); });
      if (!data.name) { err.textContent = 'Please enter your name.'; f.elements.name.focus(); return; }
      if (!data.email && !data.phone) { err.textContent = 'Please enter an email address or a phone number.'; f.elements.email.focus(); return; }
      if (data.email && !f.elements.email.checkValidity()) { err.textContent = "That email address doesn't look right."; f.elements.email.focus(); return; }
      err.textContent = '';
      submit.disabled = true;
      submit.textContent = 'Sending...';
      fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
        body: JSON.stringify(data)
      })
        .then(function (res) { return res.json().catch(function () { return {}; }); })
        .then(function (res) {
          if (res && res.ok) {
            removeForm();
            record('user', 'Call-back request: ' + data.name);
            record('assistant', res.message, 'aq-msg-success');
            renderChips(['services', 'deadlines', 'menu']);
          } else {
            err.textContent = (res && res.message) || 'Sorry, that didn\'t work. Please call +1 (623) 526-6769.';
            submit.disabled = false;
            submit.textContent = 'Send request';
          }
        })
        .catch(function () {
          err.textContent = "Sorry, we couldn't send that. Please call +1 (623) 526-6769 or email admin@aquicktax.com.";
          submit.disabled = false;
          submit.textContent = 'Send request';
        });
    });
    setTimeout(function () { f.elements.name.focus(); }, 60);
  }

  function autosize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  }

  launcher.addEventListener('click', function () { setOpen(!state.open, true); });
  closeBtn.addEventListener('click', function () { setOpen(false, true); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.open) setOpen(false, true); });
  form.addEventListener('submit', function (e) { e.preventDefault(); typed(input.value); });
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); typed(input.value); }
  });

  renderAll();
  setOpen(state.open, false);
  setTimeout(function () { root.classList.add('is-ready'); }, 600); // launcher pops in after load
})();
