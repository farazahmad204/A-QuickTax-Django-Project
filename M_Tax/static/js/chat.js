/* A-QuickTax chat assistant widget. Talks to /api/chat (Claude API on the server).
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
  var sendBtn = form.querySelector('button');

  var STORE = 'aqChat.v1';
  var GREETING = "Hi! I'm the A-QuickTax assistant. I can explain our services, upcoming tax deadlines " +
    "and how to get started, or pass your details to our team. How can I help?";
  var SUGGESTIONS = ['What services do you offer?', 'When is the next tax deadline?',
    'I need help with my business taxes', 'Can someone call me back?'];
  var FAILED = "Sorry, I couldn't reply just now. Please call +1 (623) 526-6769 or use the contact form.";

  var state = load();
  var busy = false;

  function load() {
    try {
      var saved = JSON.parse(sessionStorage.getItem(STORE));
      if (saved && Array.isArray(saved.messages)) return saved;
    } catch (e) { /* ignore */ }
    return { open: false, messages: [] };
  }
  function save() {
    try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  /* Escape everything, then allow **bold**, line breaks and links. */
  function format(text) {
    var html = text.replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(https?:\/\/[^\s<)]+[^\s<).,!?])/g, function (url) {
      var external = url.indexOf('aquicktax.com') === -1;
      return '<a href="' + url + '"' + (external ? ' target="_blank" rel="noopener"' : '') + '>' + url + '</a>';
    });
    html = html.replace(/\+1 \((\d{3})\) (\d{3})-(\d{4})/g, '<a href="tel:+1$1$2$3">$&</a>');
    html = html.replace(/\b(admin@aquicktax\.com)\b/gi, '<a href="mailto:$1">$1</a>');
    return html.replace(/\n/g, '<br>');
  }

  function bubble(role, text, extraClass) {
    var el = document.createElement('div');
    el.className = 'aq-msg aq-msg-' + role + (extraClass ? ' ' + extraClass : '');
    el.innerHTML = role === 'user' ? format(text).replace(/<a [^>]*>|<\/a>/g, '') : format(text);
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function renderAll() {
    log.innerHTML = '';
    bubble('assistant', GREETING);
    state.messages.forEach(function (m) { bubble(m.role, m.content); });
    renderChips();
  }

  function renderChips() {
    chips.innerHTML = '';
    if (state.messages.length) return; // only before the first question
    SUGGESTIONS.forEach(function (text) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.addEventListener('click', function () { send(text); });
      chips.appendChild(b);
    });
  }

  function setOpen(open, focus) {
    state.open = open;
    save();
    panel.hidden = !open;
    root.classList.toggle('is-open', open);
    launcher.setAttribute('aria-expanded', String(open));
    if (open) {
      log.scrollTop = log.scrollHeight;
      if (focus) setTimeout(function () { input.focus(); }, 60);
    } else if (focus) {
      launcher.focus();
    }
  }

  function typing(on) {
    var el = log.querySelector('.aq-typing');
    if (on && !el) {
      el = bubble('assistant', '', 'aq-typing');
      el.innerHTML = '<span></span><span></span><span></span>';
      el.setAttribute('aria-label', 'Assistant is typing');
    } else if (!on && el) {
      el.remove();
    }
  }

  function send(text) {
    text = (text || '').trim();
    if (!text || busy) return;
    busy = true;
    sendBtn.disabled = true;
    state.messages.push({ role: 'user', content: text.slice(0, 1500) });
    save();
    bubble('user', text);
    chips.innerHTML = '';
    input.value = '';
    autosize();
    typing(true);

    fetch(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
      body: JSON.stringify({ messages: state.messages.slice(-16) })
    })
      .then(function (res) { return res.json().catch(function () { return {}; }); })
      .then(function (data) {
        var reply = (data && data.reply) || FAILED;
        state.messages.push({ role: 'assistant', content: reply });
        save();
        typing(false);
        bubble('assistant', reply, data && data.lead_sent ? 'aq-msg-success' : '');
      })
      .catch(function () {
        typing(false);
        bubble('assistant', FAILED, 'aq-msg-error');
        state.messages.pop(); // let them retry the same question
        save();
      })
      .then(function () {
        busy = false;
        sendBtn.disabled = false;
        input.focus();
      });
  }

  function autosize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  }

  launcher.addEventListener('click', function () { setOpen(!state.open, true); });
  closeBtn.addEventListener('click', function () { setOpen(false, true); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.open) setOpen(false, true); });
  form.addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); }
  });

  renderAll();
  setOpen(state.open, false);
  setTimeout(function () { root.classList.add('is-ready'); }, 600); // launcher pops in after load
})();
