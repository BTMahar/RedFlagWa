/* "Investigate with AI": shared by the vendor payments and climate awards pages.
   - Adds a "Your AI" picker to the top bar. The choice is saved in this browser
     and can be changed at any time; "Ask each time" shows a small menu instead.
   - AIAsk.ask(button, question) copies the question, then opens the chosen AI
     in a new tab with the question filled in where that AI allows it. */
(function () {
  var AIS = [
    { id: 'claude', name: 'Claude', url: function (q) { return 'https://claude.ai/new?q=' + encodeURIComponent(q); } },
    { id: 'chatgpt', name: 'ChatGPT', url: function (q) { return 'https://chatgpt.com/?q=' + encodeURIComponent(q); } },
    { id: 'gemini', name: 'Gemini', fill: false, url: function () { return 'https://gemini.google.com/app'; } },
    { id: 'grok', name: 'Grok', url: function (q) { return 'https://grok.com/?q=' + encodeURIComponent(q); } }
  ];
  var KEY = 'ai-pick';
  function get() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function set(v) { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) {} syncPickers(); }
  function byId(id) { return AIS.filter(function (a) { return a.id === id; })[0]; }

  var css =
    '.ai-pick{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:600;color:inherit}' +
    '.ai-pick select{font:inherit;font-weight:400;font-size:16px;min-height:38px;padding:4px 8px;border:1px solid #9CA3AF;border-radius:12px;background:#fff;color:#1A1D21}' +
    '.ai-menu{position:absolute;z-index:80;background:#fff;color:#1A1D21;border:1px solid #E5E7EB;border-top:4px solid #1D4ED8;border-radius:6px;box-shadow:0 10px 28px rgba(17,24,39,.22);padding:12px 14px;width:min(340px,calc(100vw - 24px));font-size:16px;line-height:1.4}' +
    '.ai-menu p{margin:0 0 8px}.ai-menu .ai-row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}' +
    '.ai-menu button{font:inherit;font-weight:600;min-height:38px;padding:0 14px;border:1px solid #1D4ED8;border-radius:12px;background:#fff;color:#1D4ED8;cursor:pointer}' +
    '.ai-menu button:hover{background:#EFF6FF}.ai-menu label{display:flex;gap:8px;align-items:center;font-size:15px;color:#4B5563}' +
    '.ai-menu button:focus-visible,.ai-pick select:focus-visible{outline:3px solid #F59E0B;outline-offset:2px}' +
    '.ai-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:90;max-width:min(560px,calc(100vw - 32px));background:#1A1D21;color:#fff;padding:12px 16px;border-radius:6px;box-shadow:0 6px 20px rgba(0,0,0,.25);font-size:16px;line-height:1.4}' +
    '.ai-toast[hidden]{display:none}' +
    '.ai-btn-sm{font:inherit;font-size:14px;font-weight:600;min-height:30px;padding:2px 10px;border:1px solid #1D4ED8;border-radius:14px;background:#fff;color:#1D4ED8;cursor:pointer;white-space:nowrap}' +
    '.ai-btn-sm:hover{background:#EFF6FF}.ai-btn-sm:focus-visible{outline:3px solid #F59E0B;outline-offset:2px}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function pickerHTML() {
    return '<label class="ai-pick">Your AI <select data-ai-pick aria-describedby="ai-pick-help"><option value="">Ask me each time</option>' +
      AIS.map(function (a) { return '<option value="' + a.id + '">' + a.name + '</option>'; }).join('') +
      '</select></label><span id="ai-pick-help" hidden>Used by every “Investigate with AI” button. Saved in this browser; change it any time.</span>';
  }
  function syncPickers() {
    var v = get();
    Array.prototype.forEach.call(document.querySelectorAll('select[data-ai-pick]'), function (s) { s.value = byId(v) ? v : ''; });
  }
  function ready(f) { if (document.readyState !== 'loading') f(); else document.addEventListener('DOMContentLoaded', f); }
  ready(function () {
    var slot = document.getElementById('ai-pick-slot') || document.querySelector('header.top .wrap');
    if (slot) { var w = document.createElement('div'); w.innerHTML = pickerHTML(); while (w.firstChild) slot.appendChild(w.firstChild); }
    syncPickers();
  });
  document.addEventListener('change', function (e) { if (e.target.matches && e.target.matches('select[data-ai-pick]')) set(e.target.value); });

  var toast, tt;
  function say(t) {
    if (!toast) { toast = document.createElement('div'); toast.className = 'ai-toast'; toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite'); document.body.appendChild(toast); }
    toast.textContent = t; toast.hidden = false; clearTimeout(tt); tt = setTimeout(function () { toast.hidden = true; }, 7000);
  }
  function go(a, q) {
    var msg = a.fill === false
      ? 'Question copied. ' + a.name + ' opens empty, so paste it with Ctrl+V (Cmd+V on a Mac).'
      : 'Question copied too. If ' + a.name + ' opens empty, paste it with Ctrl+V (Cmd+V on a Mac).';
    try { navigator.clipboard.writeText(q).then(function () { say(msg); }, function () { say('Opening ' + a.name + '. The question couldn’t be copied automatically.'); }); }
    catch (e) { say('Opening ' + a.name + '. The question couldn’t be copied automatically.'); }
    window.open(a.url(q), '_blank', 'noopener');
  }

  var menu = null, menuFor = null;
  function closeMenu(back) { if (menu) { menu.remove(); menu = null; if (back && menuFor) menuFor.focus(); menuFor = null; } }
  function openMenu(btn, q) {
    closeMenu();
    menu = document.createElement('div'); menu.className = 'ai-menu'; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Pick an AI');
    menu.innerHTML = '<p>Pick an AI. It opens in a new tab with your own account, and the question is copied for you.</p><div class="ai-row">' +
      AIS.map(function (a) { return '<button type="button" data-ai-go="' + a.id + '">' + a.name + '</button>'; }).join('') +
      '</div><label><input type="checkbox" data-ai-remember> Remember my choice (change it any time at the top of the page)</label>';
    document.body.appendChild(menu); menuFor = btn;
    var r = btn.getBoundingClientRect(), w = menu.offsetWidth;
    menu.style.left = Math.max(12, Math.min(r.left + window.scrollX, window.scrollX + document.documentElement.clientWidth - w - 12)) + 'px';
    menu.style.top = (r.bottom + window.scrollY + 6) + 'px';
    menu._q = q;
    menu.querySelector('button').focus();
  }
  document.addEventListener('click', function (e) {
    var g = e.target.closest && e.target.closest('[data-ai-go]');
    if (g && menu) {
      var a = byId(g.dataset.aiGo), q = menu._q;
      if (menu.querySelector('[data-ai-remember]').checked) set(a.id);
      closeMenu(false); go(a, q); return;
    }
    if (menu && !menu.contains(e.target) && e.target !== menuFor) closeMenu(false);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu) closeMenu(true); });

  window.AIAsk = {
    list: AIS,
    ask: function (btn, q) {
      if (menu && menuFor === btn) { closeMenu(true); return; }
      var a = byId(get());
      if (a) go(a, q); else openMenu(btn, q);
    }
  };
})();
