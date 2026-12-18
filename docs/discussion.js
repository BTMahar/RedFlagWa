/* Floating discussion box shared by the Red flags and Climate awards pages.
   Comments live in Supabase (table "messages"). Who can read, post, edit and delete is enforced
   there by row level security (supabase/comments_setup.sql), not by this file.
   A page calls Disc.select(key, label) when a record is picked, Disc.count(key) for counts,
   and Disc.init({ onCounts }) once. Keys: vendor:<agency>|<name>, contract:<agency>|<no>,
   agency:<agency>, award:<id>. */
(function () {
  var SB_URL = 'https://dldrffpupapasladvdmp.supabase.co', SB_KEY = 'sb_publishable_6hapj7SIbwgobJ8H6OWCmg_TxiUH6Ov';
  var sb = null, me = null, counts = {}, latest = {}, threads = {}, cur = null, replyTo = null, delId = null, msg = '', onCounts = null, recovering = false;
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
      applyGeo(curGeo());
      maxBtn.textContent = big ? 'Smaller' : 'Bigger';
      maxBtn.setAttribute('aria-label', big ? 'Make the discussion box smaller' : 'Make the discussion box bigger');
    });
    panel.insertAdjacentHTML('beforeend', '<div class="dp-grip" title="Drag to resize" aria-hidden="true"></div>');
    panel.addEventListener('click', onClick);
    setupMoveResize();
    if (store.get('dp-open') === '1') show(); else updateToggle();
  }

  // ---- moving (drag the dark title bar) and resizing (drag the corner grip). Position and size are remembered.
  var GEO_KEY = 'dp-geo', MINW = 300, MINH = 220;
  function small() { return window.matchMedia && window.matchMedia('(max-width: 640px)').matches; }
  function clampGeo(g) {
    var vw = document.documentElement.clientWidth, vh = window.innerHeight;
    g.w = Math.max(MINW, Math.min(g.w, vw - 16)); g.h = Math.max(MINH, Math.min(g.h, vh - 16));
    g.x = Math.max(8, Math.min(g.x, vw - g.w - 8)); g.y = Math.max(8, Math.min(g.y, vh - g.h - 8));
    return g;
  }
  function applyGeo(g) {
    if (small() || panel.classList.contains('max')) { panel.style.left = panel.style.top = panel.style.width = panel.style.height = panel.style.right = panel.style.bottom = ''; return; }
    g = clampGeo(g);
    panel.style.left = g.x + 'px'; panel.style.top = g.y + 'px'; panel.style.width = g.w + 'px'; panel.style.height = g.h + 'px';
    panel.style.right = 'auto'; panel.style.bottom = 'auto';
  }
  function curGeo() {
    var saved = null; try { saved = JSON.parse(store.get(GEO_KEY) || 'null'); } catch (e) {}
    if (saved && saved.w) return saved;
    var vw = document.documentElement.clientWidth, vh = window.innerHeight;
    return { w: 420, h: 460, x: vw - 420 - 16, y: vh - 460 - 16 };
  }
  function setupMoveResize() {
    var head = panel.querySelector('.dp-head'), grip = panel.querySelector('.dp-grip'), drag = null;
    function start(e, mode) {
      if (small() || panel.classList.contains('max') || e.button > 0) return;
      if (mode === 'move' && e.target.closest('button')) return;
      var r = panel.getBoundingClientRect();
      drag = { mode: mode, sx: e.clientX, sy: e.clientY, g: { x: r.left, y: r.top, w: r.width, h: r.height } };
      (mode === 'move' ? head : grip).setPointerCapture(e.pointerId);
      document.body.classList.add('dp-dragging');
      e.preventDefault();
    }
    function moveTo(e) {
      if (!drag) return;
      var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy, g = { x: drag.g.x, y: drag.g.y, w: drag.g.w, h: drag.g.h };
      if (drag.mode === 'move') { g.x += dx; g.y += dy; } else { g.w += dx; g.h += dy; }
      applyGeo(g);
    }
    function end() {
      if (!drag) return;
      drag = null; document.body.classList.remove('dp-dragging');
      var r = panel.getBoundingClientRect();
      store.set(GEO_KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }));
    }
    head.addEventListener('pointerdown', function (e) { start(e, 'move'); });
    grip.addEventListener('pointerdown', function (e) { start(e, 'resize'); });
    [head, grip].forEach(function (el) { el.addEventListener('pointermove', moveTo); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); });
    head.addEventListener('dblclick', function (e) { if (!e.target.closest('button')) { store.set(GEO_KEY, ''); applyGeo(curGeo()); } });
    window.addEventListener('resize', function () { if (!panel.hidden) applyGeo(curGeo()); });
    head.title = 'Drag to move. Double-click to put it back in the corner.';
  }
  function updateToggle() {
    var n = cur ? (counts[cur.key] || 0) : 0;
    toggle.textContent = 'Show discussion' + (n ? ' (' + n + ')' : '');
    toggle.hidden = !panel.hidden;
  }
  function show() { panel.hidden = false; store.set('dp-open', '1'); applyGeo(curGeo()); updateToggle(); draw(); }
  function hide() { panel.hidden = true; store.set('dp-open', '0'); updateToggle(); toggle.focus(); }

  function loadCounts() {
    if (!sb) return;
    var rows = [], from = 0, step = 1000;
    (function page() {
      sb.from('messages').select('target_key,title,content,author_name,created_at').not('target_key', 'is', null).eq('is_private', false).order('created_at', { ascending: false }).range(from, from + step - 1).then(function (r) {
        if (r.error) return;
        rows = rows.concat(r.data || []);
        if ((r.data || []).length === step && from < 50000) { from += step; page(); return; }
        counts = {}; latest = {};
        rows.forEach(function (m) {
          counts[m.target_key] = (counts[m.target_key] || 0) + 1;
          var l = latest[m.target_key];
          if (!l || String(m.created_at) > String(l.created_at)) latest[m.target_key] = m;
        });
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
    if (recovering) {
      body.innerHTML = '<div class="dsign"><p class="dnote"><strong>Choose a new password.</strong> You opened a password reset link, so you can set a new one now.</p>' +
        '<label>New password<input type="password" id="d-newpass" autocomplete="new-password"></label>' +
        '<label>New password again<input type="password" id="d-newpass2" autocomplete="new-password"></label>' +
        '<div class="dbtns"><button type="button" class="ev-btn" data-c="setpass">Save new password</button><button type="button" class="cbtn" data-c="cancelreset">Not now</button></div>' +
        '<p class="dmsg" id="d-msg" aria-live="polite">' + esc(msg) + '</p></div>';
      return;
    }
    if (!cur) { body.innerHTML = '<p class="dnote">Open a record’s detail, or click a “Comment” link, and its discussion shows here.</p>'; return; }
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
        '<div class="dbtns"><button type="button" class="ev-btn" data-c="signin">Sign in</button><button type="button" class="ev-btn" data-c="signup">Create account</button></div>' +
        '<p class="dnote"><button type="button" class="cbtn" data-c="forgot">Forgot your password?</button></p></div>';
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
    else if (c === 'forgot') {
      var fe = val('d-email');
      if (!fe) { say('Type your email above, then click “Forgot your password?” again.'); var f = document.getElementById('d-email'); if (f) f.focus(); return; }
      say('Sending…');
      sb.auth.resetPasswordForEmail(fe, { redirectTo: location.origin + location.pathname }).then(function (r) {
        say(r.error ? 'Couldn’t send the reset email: ' + r.error.message : 'If an account uses that email, a reset link is on its way. Open the link to choose a new password.');
      });
    }
    else if (c === 'cancelreset') { recovering = false; msg = ''; draw(); }
    else if (c === 'setpass') {
      var p1 = val('d-newpass'), p2 = val('d-newpass2');
      if (p1.length < 6) { say('Use at least 6 characters.'); return; }
      if (p1 !== p2) { say('The two passwords don’t match.'); return; }
      say('Saving…');
      sb.auth.updateUser({ password: p1 }).then(function (r) {
        if (r.error) { say('Couldn’t save it: ' + r.error.message); return; }
        recovering = false; msg = 'Your new password is saved, and you’re signed in.'; draw();
      });
    }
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
        if (!priv) { counts[key] = (counts[key] || 0) + 1; latest[key] = { target_key: key, title: replyTo ? null : (ttl || null), content: text, author_name: (me && me.user_metadata && me.user_metadata.display_name) || 'Member', created_at: new Date().toISOString() }; if (onCounts) onCounts(); }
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
        sb.auth.onAuthStateChange(function (ev, s) { if (ev === 'PASSWORD_RECOVERY') { recovering = true; msg = ''; me = s ? s.user : me; show(); return; } var was = me && me.id; me = s ? s.user : null; if ((me && me.id) !== was) { threads = {}; draw(); } });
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
    // The newest public post among these record keys, or null: { title, content, author_name, created_at }
    latest: function (keys) {
      var best = null;
      (keys || []).forEach(function (k) { var m = latest[k]; if (m && (!best || String(m.created_at) > String(best.created_at))) best = m; });
      return best;
    },
    // A small clickable preview of the newest post, for a record's card. data-cview is the page's own id.
    preview: function (keys, cview) {
      var n = 0; (keys || []).forEach(function (k) { n += counts[k] || 0; });
      var m = this.latest(keys); if (!m) return '';
      var t = m.title ? String(m.title).trim() : '', text = String(t ? t + (/[.?!:]$/.test(t) ? ' ' : ': ') + m.content : m.content).replace(/\s+/g, ' ');
      if (text.length > 140) text = text.slice(0, 137).replace(/\s+\S*$/, '') + '…';
      return '<button type="button" class="dprev" data-cview="' + esc(cview) + '"><span class="dprev-h">' + n + ' comment' + (n > 1 ? 's' : '') +
        ' · latest by ' + esc(m.author_name || 'Member') + ', ' + when(m.created_at) + '</span><span class="dprev-t">' + esc(text) + '</span></button>';
    },
    current: function () { return cur && cur.key; }
  };
})();
