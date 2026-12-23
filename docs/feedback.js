/* Feedback button and small form, shared by every page.
   Entries go to Formspree, which emails them to the site owner.
   Any link or button with data-feedback also opens the form. */
(function () {
  var ENDPOINT = 'https://formspree.io/f/mwlbnlze';
  var css =
    '.fb-btn{position:fixed;left:16px;bottom:16px;z-index:60;font:inherit;font-size:16px;font-weight:600;min-height:44px;padding:0 18px;background:#fff;color:#1D4ED8;border:2px solid #1D4ED8;border-radius:22px;box-shadow:0 6px 18px rgba(17,24,39,.18);cursor:pointer}' +
    '.fb-btn:hover{background:#EFF6FF}.fb-btn:focus-visible,.fb-panel :focus-visible{outline:3px solid #F59E0B;outline-offset:2px}' +
    '.fb-panel{position:fixed;left:16px;bottom:72px;z-index:70;width:min(400px,calc(100vw - 32px));background:#fff;color:#1A1D21;border:1px solid #E5E7EB;border-top:4px solid #1D4ED8;border-radius:8px;box-shadow:0 12px 32px rgba(17,24,39,.25);padding:16px 18px;font-size:16px;line-height:1.45}' +
    '.fb-panel[hidden],.fb-btn[hidden]{display:none}' +
    '.fb-panel h2{margin:0 0 4px;font-size:20px}.fb-panel p{margin:0 0 10px}' +
    '.fb-panel label{display:block;font-weight:600;margin:10px 0 4px}.fb-panel .fb-opt{font-weight:400;color:#4B5563}' +
    '.fb-panel textarea,.fb-panel input[type=email]{width:100%;box-sizing:border-box;font:inherit;padding:8px 10px;border:1px solid #9CA3AF;border-radius:12px;background:#fff}' +
    '.fb-panel textarea{min-height:110px;resize:vertical}' +
    '.fb-row{display:flex;gap:10px;justify-content:flex-end;margin-top:12px}' +
    '.fb-row button{font:inherit;font-weight:600;min-height:40px;padding:0 16px;border-radius:12px;cursor:pointer}' +
    '.fb-send{background:#1D4ED8;color:#fff;border:0}.fb-send:disabled{opacity:.6;cursor:wait}' +
    '.fb-cancel{background:#fff;color:#1D4ED8;border:1px solid #1D4ED8}' +
    '.fb-about{font-size:14px;color:#4B5563;background:#FAFAF8;border-radius:12px;padding:6px 8px}' +
    '.fb-msg{margin-top:10px;font-weight:600}.fb-msg.ok{color:#047857}.fb-msg.err{color:#B45309}' +
    '.fb-hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;overflow:hidden}' +
    '@media print{.fb-btn,.fb-panel{display:none!important}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'fb-btn'; btn.textContent = 'Feedback';
  btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-controls', 'fb-panel');

  var panel = document.createElement('div');
  panel.className = 'fb-panel'; panel.id = 'fb-panel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-labelledby', 'fb-title');
  panel.innerHTML =
    '<form id="fb-form" novalidate>' +
    '<h2 id="fb-title">Send feedback</h2>' +
    '<p>Found a mistake, have an idea, or know something about a record? Tell us. This goes privately to the site owner, not to the public discussion.</p>' +
    '<p class="fb-about" id="fb-about" hidden></p>' +
    '<label for="fb-message">Your message</label>' +
    '<textarea id="fb-message" name="message" required maxlength="5000"></textarea>' +
    '<label for="fb-email">Your email <span class="fb-opt">(optional, only if you want a reply)</span></label>' +
    '<input type="email" id="fb-email" name="email" autocomplete="email">' +
    '<div class="fb-hp" aria-hidden="true"><label for="fb-gotcha">Leave this empty</label><input type="text" id="fb-gotcha" name="_gotcha" tabindex="-1" autocomplete="off"></div>' +
    '<div class="fb-msg" id="fb-msg" role="status" aria-live="polite"></div>' +
    '<div class="fb-row"><button type="button" class="fb-cancel" id="fb-cancel">Close</button><button type="submit" class="fb-send" id="fb-send">Send</button></div>' +
    '</form>';

  function ready(f) { if (document.readyState !== 'loading') f(); else document.addEventListener('DOMContentLoaded', f); }
  ready(function () { document.body.appendChild(panel); document.body.appendChild(btn); });

  var $ = function (id) { return document.getElementById(id); };
  var about = '';

  function currentRecord() {  // the record the reader has selected, if any
    var s = document.getElementById('tT');  // the bar above the sheet (sheets.js)
    if (s && s.querySelector('small')) return s.textContent.replace(/\s+/g, ' ').trim().slice(0, 300);
    var a = document.querySelector('#cards article.sel') ||
            (function () { var ev = document.querySelector('#cards .ev'); return ev && ev.closest('article'); })();
    if (!a) return '';
    var h = a.querySelector('h3'), k = a.querySelector('.tag');
    var t = (k ? k.textContent.trim() + ' — ' : '') + (h ? h.textContent.trim() : '');
    return t.replace(/\s+/g, ' ').slice(0, 300);
  }
  function open() {
    about = currentRecord();
    $('fb-about').hidden = !about;
    $('fb-about').textContent = about ? 'This note will mention the record you have open: ' + about : '';
    $('fb-msg').textContent = ''; $('fb-msg').className = 'fb-msg';
    panel.hidden = false; btn.setAttribute('aria-expanded', 'true');
    $('fb-message').focus();
  }
  function close() { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); }

  btn.addEventListener('click', function () { panel.hidden ? open() : close(); });
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-feedback]');
    if (t) { e.preventDefault(); open(); }
    if (e.target.id === 'fb-cancel') close();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });

  document.addEventListener('submit', function (e) {
    if (e.target.id !== 'fb-form') return;
    e.preventDefault();
    var msg = $('fb-msg'), send = $('fb-send'), text = $('fb-message').value.trim(), email = $('fb-email').value.trim();
    if (!text) { msg.className = 'fb-msg err'; msg.textContent = 'Please write a message first.'; $('fb-message').focus(); return; }
    if (email && !$('fb-email').checkValidity()) { msg.className = 'fb-msg err'; msg.textContent = 'That email address doesn’t look right. Fix it or leave it empty.'; $('fb-email').focus(); return; }
    var data = new FormData(e.target);
    data.append('_subject', 'Watch WA Spend feedback');
    data.append('page', document.title + ' — ' + location.href);
    if (about) data.append('record', about);
    send.disabled = true; msg.className = 'fb-msg'; msg.textContent = 'Sending…';
    fetch(ENDPOINT, { method: 'POST', body: data, headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (res.ok) {
          msg.className = 'fb-msg ok'; msg.textContent = 'Thanks! Your feedback was sent.';
          $('fb-message').value = ''; $('fb-email').value = '';
        } else {
          var m = res.j && res.j.errors && res.j.errors.map(function (x) { return x.message; }).join(' ');
          msg.className = 'fb-msg err'; msg.textContent = 'Sorry, it didn’t send' + (m ? ': ' + m.replace(/[.\s]*$/, '.') : '.') + ' Please try again later.';
        }
      })
      .catch(function () { msg.className = 'fb-msg err'; msg.textContent = 'Sorry, it didn’t send. Check your internet connection and try again.'; })
      .then(function () { send.disabled = false; });
  });
})();
