/* Floating discussion box shared by the Red flags and Climate awards pages.
   Comments live in Supabase (table "messages"). Who can read, post, edit and delete is enforced
   there by row level security (supabase/comments_setup.sql), not by this file.
   A page calls Disc.select(key, label) when a record is picked, Disc.count(key) for counts,
   and Disc.init({ onCounts }) once. Keys: vendor:<agency>|<name>, contract:<agency>|<no>,
   agency:<agency>, award:<id>. */
(function () {
  var SB_URL = 'https://tnwqzjlaekzhoxgzsgdt.supabase.co', SB_KEY = 'sb_publishable_lViUYHv5fR9Diz6zl9PEJg_sgJthiMr';
  var sb = null, me = null, counts = {}, threads = {}, cur = null, replyTo = null, delId = null, msg = '', onCounts = null;
  try { if (window.supabase) sb = window.supabase.createClient(SB_URL, SB_KEY); } catch (e) { sb = null; }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var store = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  var panel, body, title, toggle, maxBtn;

  function build() {
    panel = document.createElement('section');
    panel.id = 'dpanel'; panel.className = 'dpanel'; panel.setAttribute('aria-label', 'Discussion'); panel.hidden = true;
    panel.innerHTML = '<div class="dp-head"><div class="dp-t"><strong>Discussion</strong><span id="dp-title">Pick a record to see its comments</span></div>' +
      '<button type="button" class="dp-b" id="dp-max" aria-label="Make the discussion box bigger">Bigger</button>' +
      '<button type="button" class="dp-b" id="dp-close" aria-label="Hide the discussion box">Hide</button></div><div class="dp-body" id="dp-body"></div>';
    document.body.appendChild(panel);
    toggle = document.createElement('button');
    toggle.type = 'button'; toggle.id = 'dp-toggle'; toggle.className = 'dp-toggle'; toggle.textContent = 'Show discussion';
    document.body.appendChild(toggle);
    body = panel.querySelector('#dp-body'); title = panel.querySelector('#dp-title'); maxBtn = panel.querySelector('#dp-max');
    toggle.addEventListener('click', function () { show(); });
    panel.querySelector('#dp-close').addEventListener('click', hide);
    maxBtn.addEventListener('click', function () {
      var big = panel.classList.toggle('max');
      maxBtn.textContent = big ? 'Smaller' : 'Bigger';
      maxBtn.setAttribute('aria-label', big ? 'Make the discussion box smaller' : 'Make the discussion box bigger');
    });
    panel.addEventListener('click', onClick);
    if (store.get('dp-open') === '1') show(); else updateToggle();
  }
  function updateToggle() {
    var n = cur ? (counts[cur.key] || 0) : 0;
    toggle.textContent = 'Show discussion' + (n ? ' (' + n + ')' : '');
    toggle.hidden = !panel.hidden;
  }
  function show() { panel.hidden = false; store.set('dp-open', '1'); updateToggle(); draw(); }
  function hide() { panel.hidden = true; store.set('dp-open', '0'); updateToggle(); toggle.focus(); }

  function loadCounts() {
    if (!sb) return;
    var rows = [], from = 0, step = 1000;
    (function page() {
      sb.from('messages').select('target_key').not('target_key', 'is', null).eq('is_private', false).range(from, from + step - 1).then(function (r) {
        if (r.error) return;
        rows = rows.concat(r.data || []);
        if ((r.data || []).length === step && from < 50000) { from += step; page(); return; }
        counts = {};
        rows.forEach(function (m) { counts[m.target_key] = (counts[m.target_key] || 0) + 1; });
        updateToggle(); if (onCounts) onCounts();
      });
    })();
  }
  function fetchThread(key) {
    sb.from('messages').select('id,parent_id,title,content,author_name,created_at,is_private,user_id').eq('target_key', key).order('created_at', { ascending: true }).limit(500).then(function (r) {
      threads[key] = r.error ? { err: r.error.message } : { rows: r.data || [] };
      if (cur && cur.key === key) draw();
    });
  }
  function when(t) { try { return new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); } catch (e) { return ''; } }

  function draw() {
    if (!panel || panel.hidden) return;
    title.textContent = cur ? cur.label : 'Pick a record to see its comments';
    if (!sb) { body.innerHTML = '<p class="dnote">Comments couldn’t load. Check your internet connection and reload the page.</p>'; return; }
    if (!cur) { body.innerHTML = '<p class="dnote">Open a record’s evidence, or click a “Comment” link, and its discussion shows here.</p>'; return; }
    var th = threads[cur.key];
    if (!th) { body.innerHTML = '<p class="dnote">Loading comments…</p>'; fetchThread(cur.key); return; }
    var h = (cur.back ? '<p class="dnote"><button type="button" class="cbtn" data-c="back">Back to ' + esc(cur.back.label) + '</button></p>' : '');
    if (th.err) h += '<p class="dnote">Comments couldn’t load: ' + esc(th.err) + '</p>';
    else {
      var rows = th.rows, ids = {}, kids = {};
      rows.forEach(function (m) { ids[m.id] = 1; });
      rows.forEach(function (m) { var p = m.parent_id && ids[m.parent_id] ? m.parent_id : 0; (kids[p] = kids[p] || []).push(m); });
      var post = function (m, depth) {
        var mine = me && m.user_id === me.id;
        var s = '<div class="dpost" style="margin-left:' + Math.min(depth, 3) * 18 + 'px">' + (m.title ? '<p class="dtitle">' + esc(m.title) + '</p>' : '') +
          '<p class="dmeta"><strong>' + esc(m.author_name || 'Member') + '</strong> · ' + when(m.created_at) + (m.is_private ? ' · <span class="dpriv">Private: only you can see this</span>' : '') + '</p>' +
          '<p class="dtext">' + esc(m.content) + '</p><p class="dact">' +
          (me ? '<button type="button" class="cbtn" data-c="reply" data-id="' + m.id + '">Reply</button>' : '') +
          (mine ? '<button type="button" class="cbtn" data-c="del" data-id="' + m.id + '">' + (delId == m.id ? 'Click again to delete' : 'Delete') + '</button>' : '') + '</p>';
        if (replyTo == m.id) s += composer(true);
        return s + '</div>' + (kids[m.id] || []).map(function (c) { return post(c, depth + 1); }).join('');
      };
      h += rows.length ? (kids[0] || []).map(function (m) { return post(m, 0); }).join('') : '<p class="dnote">No comments yet.</p>';
    }
    if (!me) {
      h += '<div class="dsign"><p class="dnote">Anyone can read comments. Sign in to post.</p>' +
        '<label>Email<input type="email" id="d-email" autocomplete="email"></label><label>Password<input type="password" id="d-pass" autocomplete="current-password"></label>' +
        '<label>Display name <small>(new accounts; shown with your posts, your email never is)</small><input type="text" id="d-name" maxlength="40" autocomplete="nickname"></label>' +
        '<div class="dbtns"><button type="button" class="ev-btn" data-c="signin">Sign in</button><button type="button" class="ev-btn" data-c="signup">Create account</button></div></div>';
    } else {
      h += '<p class="dnote">Signed in as ' + esc((me.user_metadata && me.user_metadata.display_name) || me.email) + ' · <button type="button" class="cbtn" data-c="signout">Sign out</button></p>';
      if (!replyTo) h += composer(false);
    }
    h += '<p class="dmsg" id="d-msg" aria-live="polite">' + esc(msg) + '</p>' +
      '<p class="dsmall">Stick to what the records show: ask questions, don’t accuse. Comments are the posters’ own views. Private posts are hidden from other visitors, but the site owner can see everything.</p>';
    body.innerHTML = h;
  }
  function composer(isReply) {
    return '<div class="dform">' + (isReply ? '' : '<label>Title <small>(optional)</small><input type="text" id="d-title" maxlength="200"></label>') +
      '<label>' + (isReply ? 'Your reply' : 'Add a comment') + '<textarea id="d-text" rows="3" maxlength="5000"></textarea></label>' +
      '<label class="chk"><input type="checkbox" id="d-priv"> Private (only you can see it)</label>' +
      '<div class="dbtns"><button type="button" class="ev-btn" data-c="post">' + (isReply ? 'Post reply' : 'Post') + '</button>' +
      (isReply ? '<button type="button" class="cbtn" data-c="cancel">Cancel</button>' : '') + '</div></div>';
  }
  function say(t) { msg = t; var el = document.getElementById('d-msg'); if (el) el.textContent = t; }
  function val(id) { var el = document.getElementById(id); return el ? (el.type === 'checkbox' ? el.checked : el.value.trim()) : ''; }
  function onClick(e) {
    var b = e.target.closest('[data-c]'); if (!b || !sb) return;
    var c = b.dataset.c; msg = '';
    if (c === 'back') { cur = cur.back; replyTo = null; draw(); }
    else if (c === 'reply') { replyTo = b.dataset.id; draw(); var t = document.getElementById('d-text'); if (t) t.focus(); }
    else if (c === 'cancel') { replyTo = null; draw(); }
    else if (c === 'signout') { sb.auth.signOut(); }
    else if (c === 'signin' || c === 'signup') {
      var em = val('d-email'), pw = val('d-pass'), dn = val('d-name');
      if (!em || !pw) { say('Enter your email and a password.'); return; }
      if (c === 'signin') sb.auth.signInWithPassword({ email: em, password: pw }).then(function (r) { if (r.error) say(r.error.message); });
      else {
        if (!dn) { say('Choose a display name for your posts. Your email is never shown.'); return; }
        sb.auth.signUp({ email: em, password: pw, options: { data: { display_name: dn } } }).then(function (r) { say(r.error ? r.error.message : 'Check your email to confirm your account, then sign in here.'); });
      }
    } else if (c === 'post') {
      var text = val('d-text'), ttl = val('d-title'), priv = val('d-priv'), key = cur.key;
      if (!text) { say('Write something first.'); return; }
      b.disabled = true;
      sb.from('messages').insert({ content: text, title: replyTo ? null : (ttl || null), is_private: !!priv, parent_id: replyTo || null, target_type: key.split(':')[0], target_key: key }).then(function (r) {
        b.disabled = false;
        if (r.error) { say('Couldn’t post: ' + r.error.message); return; }
        if (!priv) { counts[key] = (counts[key] || 0) + 1; if (onCounts) onCounts(); }
        replyTo = null; delete threads[key]; updateToggle(); draw();
      });
    } else if (c === 'del') {
      if (delId != b.dataset.id) { delId = b.dataset.id; draw(); return; }
      delId = null;
      sb.from('messages').delete().eq('id', b.dataset.id).then(function (r) {
        if (r.error) { say('Couldn’t delete: ' + r.error.message); return; }
        delete threads[cur.key]; loadCounts(); draw();
      });
    }
  }

  window.Disc = {
    init: function (opts) {
      onCounts = opts && opts.onCounts;
      build();
      if (sb) {
        sb.auth.getSession().then(function (r) { me = r.data && r.data.session ? r.data.session.user : null; draw(); });
        sb.auth.onAuthStateChange(function (ev, s) { var was = me && me.id; me = s ? s.user : null; if ((me && me.id) !== was) { threads = {}; draw(); } });
        loadCounts();
      }
    },
    // back: optional {key, label} to return to (a contract's thread goes back to its payee)
    select: function (key, label, back, open) {
      if (!cur || cur.key !== key) { replyTo = null; delId = null; msg = ''; }
      cur = { key: key, label: label, back: back || null };
      updateToggle();
      if (open) show(); else draw();
    },
    count: function (key) { return counts[key] || 0; },
    current: function () { return cur && cur.key; }
  };
})();
