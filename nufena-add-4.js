/* Added capability for the live Nufena page. It does not restyle anything: every control below is
   built from the page's own classes and its own CSS variables, and the only new rules are scoped to
   #panelBody. The session it writes is the page's own session (localStorage['nufena.token']), so
   signing in here also signs the page in. */
(function () {
  'use strict';

  var API = (typeof API_BASE === 'string' && API_BASE) || 'https://nufena-agent.kodeai.workers.dev';
  var TOKEN_KEY = 'nufena.token';
  // A key this browser used to keep. It is removed on load and never read back: a browser that
  // holds one is told so, because losing it without a sentence costs the person the key.
  var legacyKeyDropped = false;
  function hadLegacyAppKey() {
    try {
      for (var i = 0; i < localStorage.length; i++) if (localStorage.key(i) === 'nufena.apikey') return true;
    } catch (e) {}
    return false;
  }
  function discardLegacyAppKey() {
    var had = hadLegacyAppKey();
    try { localStorage.removeItem('nufena.apikey'); } catch (e) {}
    return had;
  }
  var keyRevealEpoch = 0;
  window.addEventListener('pagehide', function () {
    keyRevealEpoch++;
    var reveal = document.querySelector('[data-nf-key-reveal]');
    if (reveal) reveal.textContent = '';
  });


  function tok() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  // A notice about a session that has ended must not stand in front of the next one. The delete
  // notice is a panel that waits for Close, and it was still covering the sign-in form of the next
  // session with a name already typed behind it (measured 17 Dec). It is closed whenever the session
  // changes or the gate opens, not only when Close is pressed.
  function closeDeleteNotice() {
    var box = document.getElementById('nfDeleteDone');
    if (!box) return;
    var pnl = document.getElementById('panel');
    if (pnl) pnl.hidden = true;
  }
  function setTok(v) {
    try { if (v) localStorage.setItem(TOKEN_KEY, v); else localStorage.removeItem(TOKEN_KEY); } catch (e) {}
    // Whoever this session belongs to, the cached identity belongs to the last one. Dropping it here is
    // the difference between asking for the right name and asking for the previous account's
    // (measured 18 Dec on the app: the panel asked for the old account's address and the current
    // account's own username could never enable the button).
    identCache = { at: 0, value: '' };
    closeDeleteNotice();
  }
  function mail() { try { return localStorage.getItem('nufena.email') || ''; } catch (e) { return ''; } }
  // Shown on screen, so only enough to recognise the account: first character, three dots, domain.
  function maskMail(v) {
    var t = String(v || '');
    var at = t.indexOf('@');
    if (at < 1) return t;
    return t.charAt(0) + '\u2022\u2022\u2022' + t.slice(at);
  }
  // The page keeps the conversation it has open in nufena.conversation, and it belongs to whichever
  // account was signed in when it was made. Signing out leaves it behind otherwise, and the next
  // message asks the server to continue a conversation that is not this account's.
  function dropConversation() { try { localStorage.removeItem('nufena.conversation'); } catch (e) {} }
  function setMail(v) { try { if (v) localStorage.setItem('nufena.email', v); else localStorage.removeItem('nufena.email'); } catch (e) {} }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  // One place that talks to the server, with the page's session.
  function call(path, opts) {
    var o = opts || {};
    var headers = o.body ? { 'content-type': 'application/json' } : {};
    if (tok()) headers.authorization = 'Bearer ' + tok();
    return fetch(API + path, { method: o.method || 'GET', headers: headers, body: o.body ? JSON.stringify(o.body) : undefined })
      .then(function (res) {
        return res.text().then(function (txt) {
          var data = null;
          try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = { error: txt }; }
          if (!res.ok) {
            var err = new Error((data && (data.error || data.message)) || ('HTTP ' + res.status));
            err.status = res.status;
            err.data = data || {};
            throw err;
          }
          return data;
        });
      });
  }

  function body() { return document.getElementById('panelBody'); }
  function open(title) {
    var p = document.getElementById('panel');
    document.getElementById('panelTitle').textContent = title;
    var b = document.getElementById('panelBody');
    b.innerHTML = '';
    if (p) p.hidden = false;
    return b;
  }
  // The page's own script is wrapped in an IIFE, so none of its helpers are reachable from here.
  // Everything below goes through the DOM it already rendered.
  function shutDrawer() {
    var d = document.getElementById('drawerWrap');
    if (d) d.hidden = true;
  }
  // The same two things the page's own account control shows: the first letter of the address, and
  // its local part. Written from the session this module just stored, in the page's own elements.
  function repaint() {
    var address = mail();
    var signed = signedIn();
    var mark = address ? address.charAt(0).toUpperCase() : (signed ? '\u2713' : '?');
    var word = signed ? (address ? maskMail(address) : 'Signed in') : 'Sign in';
    var who = document.getElementById('tbWho');
    var lbl = document.getElementById('tbWhoLabel');
    if (who) who.textContent = mark;
    if (lbl) lbl.textContent = word;
    var dwho = document.getElementById('drawerWho');
    var dname = document.getElementById('drawerName');
    if (dwho) dwho.textContent = mark;
    // Masked here for the same reason the panel masks it: the drawer is the screen a demo shows.
    if (dname) dname.textContent = signed ? (address ? maskMail(address) : 'Signed in') : 'Sign in';
    // The tooltips are another place the address is rendered, and they were still saying "Sign in"
    // to a signed-in person after this file painted the row. Masked, and kept in step.
    var tip = signed ? ('Signed in as ' + (address ? maskMail(address) : 'this account')) : 'Sign in';
    var t1 = document.getElementById('drawerAcct'); if (t1) t1.title = tip;
    var t2 = document.getElementById('who'); if (t2) t2.title = tip;
  }
  function signedIn() { return !!tok(); }

  function primary(label) { var b = el('button', 'primary', label); b.type = 'button'; return b; }
  function field(labelText, type, placeholder) {
    var wrap = el('div');
    wrap.style.margin = '10px 0';
    wrap.appendChild(el('div', 'lbl', labelText));
    var i = document.createElement('input');
    i.type = type;
    i.placeholder = placeholder || '';
    i.autocomplete = type === 'password' ? 'current-password' : 'email';
    i.style.width = '100%';
    i.style.marginTop = '5px';
    wrap.appendChild(i);
    return { wrap: wrap, input: i };
  }

  // ---------------------------------------------------------------- the account, and leaving it
  // Until tonight nobody could create an account from this page. Now they can, in about twenty
  // seconds, which means there are real accounts here and each one needs a way out. The delete is
  // here, in the panel that only exists while signed in, and it says what goes before it goes.
  // The page builds its own account panel, and it holds things this file knows nothing about (the
  // owner's machine screen, among others). So the delete is added INTO that panel rather than
  // replacing it: the block below is appended whenever the panel titled Account appears.
  // Which identity a completed delete belongs to. The panel used to keep the success text from the
  // previous account in the same session, so a person could open the panel for one account and
  // read "Account deleted" left over from another (measured 17 Dec, the second of three
  // throwaways). A confirmation belongs to the record it was made for, so it is keyed here.
  var deleteDoneFor = '';
  function deleteBlock() {
    var d = el('div');
    d.id = 'nfDeleteBlock';
    d.style.borderTop = '1px solid var(--line)';
    d.style.marginTop = '6px';
    d.style.paddingTop = '12px';
    d.appendChild(el('h3', null, 'Delete this account'));
    d.querySelector('h3').style.cssText = 'margin:0 0 6px;font-size:13.5px;font-weight:600;color:var(--ink)';
    d.appendChild(el('p', 'muted', 'Deleting removes your account and password, the name you sign in with, every conversation Nufena kept for you, the files it kept for you, your saved memory rules and your API keys. Any session that is open now stops working, including on other devices.'));
    var kept = el('p', 'muted', 'What stays: files a run wrote sit in a store that keeps them for a day and then drops them on its own; the links to them are deleted with everything else. The per-day usage counters, which are not about you as a person, are left alone. It cannot be undone: signing in with this address afterwards creates a new, empty account.');
    kept.style.marginTop = '6px';
    d.appendChild(kept);

    // The account is confirmed by typing what identifies it: its address when it has one, its username
    // when it does not. The old line compared against the address in this browser's storage, so a
    // username account could never enable the button and its owner could not delete it.
    var ident = String(mail() || '');
    if (window.__nfIdent) ident = String(window.__nfIdent() || ident);
    d.setAttribute('data-for', ident);
    var conf = field('Type ' + (ident || 'your username or address') + ' to confirm', 'text', ident);
    d.appendChild(conf.wrap);
    var go = primary('Delete my account');
    go.disabled = true;
    var msg = el('p', 'muted', '');
    msg.hidden = true;
    conf.input.addEventListener('input', function () {
      // With a known identity the button opens only on an exact match. Without one it opens on any
      // text and the worker's answer is the authority - better than a button that never opens.
      var typed = conf.input.value.trim();
      go.disabled = !typed || (!!ident && typed.toLowerCase() !== ident.toLowerCase());
    });
    go.onclick = function () {
      go.disabled = true;
      go.textContent = 'Deleting...';
      fetch(API + '/auth/account/delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok() },
        body: JSON.stringify({ confirm: conf.input.value.trim() }),
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (!res.ok) {
            msg.hidden = false;
            msg.textContent = res.j.error || 'The account was not deleted.';
            go.disabled = false;
            go.textContent = 'Delete my account';
            return;
          }
          setTok(''); setMail(''); dropConversation();
          discardLegacyAppKey();
          repaint();
          // Keyed to the identity this delete was for, so the view cannot be inherited by the next
          // account opened in the same session.
          deleteDoneFor = ident;
          var done = open('Account deleted');
          // The marker goes on a box inside the panel body, never on the body itself: the body is the
          // page's element and removing it would take the panel's own contents with it.
          var doneBox = el('div');
          doneBox.id = 'nfDeleteDone';
          doneBox.setAttribute('data-for', deleteDoneFor);
          done.appendChild(doneBox);
          doneBox.appendChild(el('p', null, 'Your account is deleted, and the session that was open is closed. Signing in with this name now creates a new account with nothing in it.'));
          var again = primary('Create a new account');
          again.onclick = function () { showSignIn('up'); };
          doneBox.appendChild(again);
        })
        .catch(function () {
          msg.hidden = false;
          msg.textContent = 'The page could not reach the server, so nothing was deleted.';
          go.disabled = false;
          go.textContent = 'Delete my account';
        });
    };
    d.appendChild(go);
    d.appendChild(msg);
    return d;
  }

  // The account panel is opened by the page itself, so its contents arrive after the click. Watching
  // the panel body means the delete sits inside the real account panel, under whatever the page put
  // there, and nothing the page shows is lost.
  function watchAccountPanel() {
    var panel = document.getElementById('panel');
    var bodyEl = document.getElementById('panelBody');
    var titleEl = document.getElementById('panelTitle');
    if (!panel || !bodyEl || !titleEl || !window.MutationObserver) return;
    var add = function (retries) {
      if (!signedIn()) return;
      if (String(titleEl.textContent || '').trim() !== 'Account') return;
      // Read the identity again rather than trusting what was cached at page load. The panel is the
      // one place a person proves who they are before closing an account, so it asks every time it
      // opens; when the answer differs from what is drawn, what is drawn is replaced.
      if (window.__nfIdent) {
        loadIdent(true).then(function (fresh) {
          var drawn = document.getElementById('nfDeleteBlock');
          if (drawn && String(drawn.getAttribute('data-for') || '') !== String(fresh || '')) {
            if (drawn.parentNode) drawn.parentNode.removeChild(drawn);
            add(false);
          }
        }).catch(function () {});
      }
      // The panel starts from this account's state. Anything left over from a different identity -
      // a success view, a block whose confirm box was keyed to another name - is removed before
      // anything is drawn, so what a person reads here was produced for the account they are on.
      var nowIdent = String(window.__nfIdent ? window.__nfIdent() : '') || String(mail() || '');
      var staleDone = document.getElementById('nfDeleteDone');
      if (staleDone && String(staleDone.getAttribute('data-for') || '') !== nowIdent) {
        if (staleDone.parentNode) staleDone.parentNode.removeChild(staleDone);
      }
      var staleBlock = document.getElementById('nfDeleteBlock');
      if (staleBlock && String(staleBlock.getAttribute('data-for') || '') !== nowIdent) {
        if (staleBlock.parentNode) staleBlock.parentNode.removeChild(staleBlock);
      }
      if (document.getElementById('nfDeleteBlock')) return;
      // The panel is filled in after its title changes, so an early look finds an empty body. Rather
      // than guess the timing, look again a couple of times: a missing delete button is the one
      // failure that leaves a person with no way out.
      if (!bodyEl.textContent || !bodyEl.children.length) {
        if (retries !== false) {
          setTimeout(function () { add(false); }, 250);
          setTimeout(function () { add(false); }, 800);
        }
        return;
      }
      bodyEl.appendChild(deleteBlock());
    };
    new MutationObserver(function () { add(); }).observe(panel, { childList: true, subtree: true, characterData: true });
    new MutationObserver(function () { add(); }).observe(titleEl, { childList: true, characterData: true, subtree: true });
  }

  // ---------------------------------------------------------------- sign in / create account
  function showSignIn(mode) {
    // The gate is the start of a session, so anything a previous session left on screen goes first.
    closeDeleteNotice();
    // The page has one sign-in form and this file does not build a second one any more. The two doors
    // disagreed: the page's asked for a username and handed back a recovery code, this one asked for
    // an address that nothing is sent to and said an account could not be recovered. Anything here
    // that wants a sign-in now opens the page's own gate.
    if (typeof window.nfShowGate === 'function') {
      var pnl0 = document.getElementById('panel');
      if (pnl0) pnl0.hidden = true;
      shutDrawer();
      window.nfShowGate(mode);
      return;
    }
    // Fallback that needs nothing from the page's own script: open its gate and let its own toggle
    // choose the mode. The gate is the one sign-in form; this file only ever asks for it.
    var gateEl = document.getElementById('gate');
    var gateGo = document.getElementById('pwGo');
    if (gateEl && gateGo) {
      var wantUp = mode === 'up';
      var isUp = /Create account/i.test(gateGo.textContent || '');
      if (wantUp !== isUp) {
        var swEl = document.getElementById('pwSwitch');
        if (swEl) swEl.click();
      }
      var pnl1 = document.getElementById('panel');
      if (pnl1) pnl1.hidden = true;
      shutDrawer();
      gateEl.hidden = false;
      return;
    }

    var b = open(mode === 'up' ? 'Create an account' : 'Sign in');
    var seg = el('div', 'seg');
    var si = el('button', null, 'Sign in');
    var su = el('button', null, 'Create account');
    si.type = su.type = 'button';
    si.setAttribute('aria-selected', String(mode !== 'up'));
    su.setAttribute('aria-selected', String(mode === 'up'));
    si.onclick = function () { showSignIn('in'); };
    su.onclick = function () { showSignIn('up'); };
    seg.appendChild(si); seg.appendChild(su);
    b.appendChild(seg);

    if (signedIn()) {
      b.appendChild(el('p', 'muted', 'Signed in as ' + (mail() ? maskMail(mail()) : 'this browser') + '.'));
      var out = el('button', null, 'Sign out');
      out.onclick = function () {
        setTok(''); setMail(''); dropConversation();
        repaint();
        showSignIn('in');
      };
      b.appendChild(out);
      return;
    }

    var em = field('Email', 'email', 'you@example.com');
    var pw = field('Password', 'password', mode === 'up' ? 'At least 10 characters' : '');
    b.appendChild(em.wrap);
    b.appendChild(pw.wrap);
    if (mode === 'up') {
      var note = el('div', 'note');
      note.appendChild(el('b', null, 'Two things to know before you sign up.'));
      note.appendChild(document.createTextNode(' The address is not verified: this deployment has no mail sender, so nothing is sent to you, and nothing important should sit behind this account.'));
      note.appendChild(document.createTextNode(' There is no password reset: if you forget the password, the account cannot be recovered.'));
      b.appendChild(note);
    }
    var go = primary(mode === 'up' ? 'Create account' : 'Sign in');
    go.style.marginTop = '14px';
    var msg = el('div', 'gate-err');
    msg.hidden = true;
    b.appendChild(go);
    b.appendChild(msg);

    function fail(text) { msg.hidden = false; msg.textContent = text; go.disabled = false; go.textContent = mode === 'up' ? 'Create account' : 'Sign in'; }
    function submit() {
      var address = String(em.input.value || '').trim();
      var pass = String(pw.input.value || '');
      if (!address || address.indexOf('@') < 0) { fail('Type your email address.'); return; }
      if (pass.length < 10) { fail('The password needs at least 10 characters.'); return; }
      go.disabled = true;
      go.textContent = 'One moment…';
      call(mode === 'up' ? '/auth/signup' : '/auth/login', { method: 'POST', body: { email: address, password: pass } })
        .then(function (r) {
          setTok(r.token);
          setMail(r.email || address);
          // The page's sign-in card is painted over the app and does not watch this token, so it is
          // taken down here. Without it a person who signs in through this panel sits behind it.
          var g = document.getElementById('gate');
          if (g) g.hidden = true;
          repaint();
          showKeys();
        })
        .catch(function (e) { fail(e.status === 0 ? 'Could not reach the server.' : (e.message || 'That did not work.')); });
    }
    go.onclick = submit;
    pw.input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    em.input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  }

  // ---------------------------------------------------------------- API keys
  function showKeys() {
    var b = open('API keys');
    if (legacyKeyDropped) {
      legacyKeyDropped = false;
      var dropped = el('div', 'once');
      dropped.appendChild(el('b', null, 'The key this browser kept is no longer kept here.'));
      dropped.appendChild(document.createTextNode(' It has been removed from this browser, and this panel does not save a new one. If you still need that key, copy a new one from this page: it is shown once, when you create it.'));
      b.appendChild(dropped);
    }
    if (!signedIn()) {
      b.appendChild(el('p', 'muted', 'Sign in first. Keys belong to an account, and nothing is stored until you have one.'));
      var inb = primary('Sign in');
      inb.onclick = function () { showSignIn('in'); };
      b.appendChild(inb);
      return;
    }

    b.appendChild(el('p', 'muted', 'A key lets a program use Nufena through the API. It is shown once, when it is created, and the server keeps no copy of it.'));

    // The page has no way out of a session once you are in one, and a person testing their own
    // password needs one. It is here, in the panel that only exists while signed in.
    var who = el('div', 'row');
    who.style.margin = '0 0 10px';
    var wm = el('div', 'nm', mail() ? maskMail(mail()) : 'Signed in');
    wm.style.fontFamily = 'var(--sans)';
    var so = el('button', null, 'Sign out');
    so.onclick = function () {
      setTok(''); setMail(''); dropConversation();
      discardLegacyAppKey();
      repaint();
      showSignIn('in');
    };
    who.appendChild(wm); who.appendChild(so);
    b.appendChild(who);

    b.appendChild(el('div', 'note', 'Usage is counted per API key, from the same records the API reports. Each key below says what it has used. The full key is never stored, so it cannot be shown here again - only its last four characters are kept.'));

    // create
    var nameRow = field('Key name', 'text', 'e.g. laptop');
    nameRow.input.autocomplete = 'off';
    b.appendChild(nameRow.wrap);
    var make = primary('Create a key');
    b.appendChild(make);
    var out = el('div');
    out.setAttribute('data-nf-key-reveal', '1');
    b.appendChild(out);
    make.onclick = function () {
      var revealEpoch = keyRevealEpoch;
      out.textContent = 'Keep this panel open to copy the key once it appears.';
      make.disabled = true;
      make.textContent = 'One moment…';
      call('/keys', { method: 'POST', body: { label: String(nameRow.input.value || '').trim() || 'key' } })
        .then(function (r) {
          if (!out.isConnected || revealEpoch !== keyRevealEpoch) return;
          if (!r || typeof r.key !== 'string' || !r.key) throw new Error('No key returned');
          out.innerHTML = '';
          var warn = el('div', 'once');
          warn.appendChild(el('b', null, 'This key will never be shown again.'));
          warn.appendChild(document.createTextNode(' Copy it before closing this panel. Nufena does not save the full key in this browser or on the server.'));
          out.appendChild(warn);
          var code = el('div', 'keycode', r.key);
          out.appendChild(code);
          var cp = el('button', null, 'Copy');
          cp.style.marginTop = '8px';
          var copyState = el('div', 'note', '');
          copyState.setAttribute('role', 'status');
          cp.onclick = async function () {
            try {
              if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('No clipboard');
              await navigator.clipboard.writeText(code.textContent);
              copyState.textContent = 'Copied.';
            } catch (e) {
              copyState.textContent = 'Could not copy automatically. Select the key and copy it before closing this panel.';
            }
          };
          out.appendChild(cp);
          out.appendChild(copyState);
          listKeys(list);
        })
        .catch(function () {
          if (!out.isConnected || revealEpoch !== keyRevealEpoch) return;
          out.textContent = '';
          out.appendChild(el('div', 'gate-err', 'Could not get a key back. Check the key list before trying again.'));
          listKeys(list);
        })
        .then(function () { make.disabled = false; make.textContent = 'Create a key'; });
    };

    // list
    // A revoke that the browser or the server refused used to hand the button back in silence.
    // The line above the list says what happened, so a key that is still there is not a mystery.
    var said = el('div', 'note', '');
    b.appendChild(said);
    var list = el('div');
    list.style.marginTop = '14px';
    b.appendChild(list);
    listKeys(list);

    // A list that says "Loading…" forever is the page claiming to be doing something it is not. The
    // request gets a deadline and the surface gets an end state: the keys, or a sentence that it could
    // not read them and a button that tries again. Nothing sits on a spinner with no way out.
    function listKeys(host) {
      host.innerHTML = '';
      var wait = el('div', 'note', 'Loading…');
      host.appendChild(wait);
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        host.innerHTML = '';
        host.appendChild(el('div', 'note', 'The keys did not come back in time. Nothing was changed.'));
        var again = el('button', null, 'Try again');
        again.onclick = function () { listKeys(host); };
        host.appendChild(again);
      }, 12000);
      call('/keys').then(function (r) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        host.innerHTML = '';
        var keys = (r && r.keys) || [];
        if (!keys.length) { host.appendChild(el('div', 'note', 'No keys yet.')); return; }
        keys.forEach(function (k) {
          var row = el('div', 'row');
          row.style.borderTop = '1px solid var(--line)';
          row.style.padding = '9px 0';
          var nm = el('div', 'nm');
          nm.appendChild(document.createTextNode((k.label || 'key') + ' ···· ' + (k.last4 || '')));
          var when = el('span', 'sz', (k.last_used ? 'used ' + String(k.last_used).slice(0, 10) : 'never used'));
          // What the key has actually spent, from the counters the API reports for it. A key with no
          // record says so instead of showing zeros, because zeros read as a claim about usage.
          var u = k.usage || {};
          var callsToday = Number(u.calls_today || 0);
          var callsTotal = Number(u.calls_total || 0);
          var toks = Number(u.total_tokens || 0);
          var useTxt = (callsTotal || callsToday)
            ? (callsToday + (callsToday === 1 ? ' call today · ' : ' calls today · ') + callsTotal + ' total'
              + (toks ? ' · ' + toks + (toks === 1 ? ' token' : ' tokens') + (u.tokens_estimated ? ' (estimated)' : '') : ''))
            : 'no calls recorded';
          var use = el('span', 'sz', useTxt);
          var del = el('button', null, 'Revoke');
          var why = el('span', 'sz bad', '');
          del.onclick = function () {
            del.disabled = true;
            why.textContent = '';
            call('/keys?id=' + encodeURIComponent(k.id), { method: 'DELETE' })
              .then(function () {
                out.textContent = '';
                said.textContent = 'Revoked that key.';
                listKeys(host);
              })
              .catch(function (e) {
                del.disabled = false;
                why.textContent = 'That was not revoked' + (e && e.message ? ': ' + e.message : '.') + ' Nothing changed. Try again.';
              });
          };
          row.appendChild(nm); row.appendChild(when); row.appendChild(use); row.appendChild(del); row.appendChild(why);
          host.appendChild(row);
        });
      }).catch(function (e) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        host.innerHTML = '';
        host.appendChild(el('div', 'gate-err', e.message || 'Could not read the keys.'));
        var retry = el('button', null, 'Try again');
        retry.onclick = function () { listKeys(host); };
        host.appendChild(retry);
      });
    }
  }

  // ---------------------------------------------------------------- Unlimited Use
  // The server has the run. The page's job is to start it, show what it is doing, and never claim a
  // step that the server has not reported.
  // The executor names its own steps, and it has renamed them twice today. Name the step, never a
  // total: a "3 of 4" that disagrees with /health is a small lie of its own.
  var STEP_NAME = {
    signin: 'signing in to Google',
    open_console: 'opening the AI console',
    gemini_key: 'the console is open - make the key there and paste it below',
    groq_key: 'the Groq page is open (this step is optional)',
    create_key: 'creating your key',
    verify: 'waiting for a check only you can pass',
    done: 'done'
  };

  function showUnlimited() {
    var b = open('Unlimited Use');
    b.appendChild(el('p', 'muted', 'Unlimited means your own key. Without one, free daily use on ours.'));

    var shared = el('span', 'tag', '—');
    b.appendChild(shared);

    function step(n, title, why, done) {
      var s = el('div', 'step' + (done ? ' done' : ''));
      var num = el('div', 'n', done ? '\u2713' : String(n));
      var bd = el('div', 'body');
      bd.appendChild(el('h3', null, title));
      bd.appendChild(el('p', null, why));
      s.appendChild(num); s.appendChild(bd);
      b.appendChild(s);
      return bd;
    }

    var s1 = step(1, 'Sign in', 'Your account is what the setup is stored on.', signedIn());
    if (signedIn()) s1.querySelector('p').textContent = (mail() ? maskMail(mail()) : 'Signed in') + '.';
    else { var sb = el('button', null, 'Sign in'); sb.onclick = function () { showSignIn('in'); }; s1.appendChild(sb); }

    var s2 = step(2, 'Add your own free key (optional)', 'A free key from Google AI Studio or Groq. It stays on your account, and with it there is no daily limit.', false);
    // A person who already has a key gets that answer here, directly under the heading it answers,
    // not at the bottom of the sheet. The instructions below exist to make a key this person already
    // holds, so they are hidden with it rather than left as a recipe for something already done.
    var s2slot = el('div');
    var s2how = el('div');
    s2.appendChild(s2slot);
    s2.appendChild(s2how);
    // The line under the heading is captured here, so the state branch below can put the asking version
    // back exactly as built instead of holding a second copy of the sentence that can drift from it.
    var s2why = s2.querySelector('p');
    var s2whyAdd = s2why ? s2why.textContent : '';
    // The five steps sit beside the field because the setup no longer presses anything on that page:
    // nobody has seen it signed in, and a wrong click on a real account is worse than an honest wait.
    // Written from Google's own page (ai.google.dev/gemini-api/docs/api-key, read 14 Dec 2026): a new
    // account gets a project and a key after the terms, and an account that already has Google Cloud
    // projects sees an empty page until it imports one.
    var howto = el('ol', 'note');
    howto.style.cssText = 'margin:8px 0 0;padding-left:18px;line-height:1.55';
    [
      'The window below is AI Studio\'s API keys page (aistudio.google.com/apikey). If it asks you to sign in, sign in there.',
      'New to AI Studio? Accept the terms. It makes a Google Cloud project and a key for you, and the key appears on that page.',
      'Already have Google Cloud projects? The page stays empty until you import one: Dashboard, then Projects, then "Import projects".',
      'Press "Create API key" at the top of the page. If it asks which project, pick the one it offers.',
      'Copy the key and paste it in the field below. It starts with AIza or AQ.'
    ].forEach(function (t) { howto.appendChild(el('li', null, t)); });
    s2how.appendChild(howto);
    var row = el('div', 'gate-row');
    row.style.marginTop = '8px';
    var kin = document.createElement('input');
    kin.type = 'password';
    kin.placeholder = 'AIza… / AQ.… / gsk_…';
    kin.autocomplete = 'off';
    var kbtn = el('button', null, 'Save');
    row.appendChild(kin); row.appendChild(kbtn);
    var kmsg = el('div', 'note', '');
    s2how.appendChild(row); s2how.appendChild(kmsg);
    kbtn.onclick = function () {
      if (!signedIn()) { kmsg.textContent = 'Sign in first. Nothing is stored until you do.'; return; }
      kbtn.disabled = true;
      kmsg.textContent = 'Checking the key…';
      call('/provision/key', { method: 'POST', body: { key: String(kin.value || '').trim() } })
        .then(function () {
          kin.value = '';
          kmsg.textContent = 'Saved. Your key is used first from now on.';
          call('/provision/state').then(applyState).catch(function () {});
        })
        .catch(function (e) { kmsg.textContent = e.status === 401 ? 'Sign in first.' : (e.message || 'That key did not work.'); })
        .then(function () { kbtn.disabled = false; });
    };

    // No GitHub step: /provision/github answers configured:false on this deployment, and a numbered
    // step that cannot be taken is the thing this panel is being fixed for. It comes back the day
    // the server says configured:true.
    var s4 = el('div', 'runblock');
    s4.appendChild(el('h3', null, 'Start the automatic setup'));
    s4.appendChild(el('p', null, 'This opens a browser window on our server. You will see it here, and so can we. Press "Open the window" and sign in there yourself - only Google receives what you type. The console gets thirty minutes once you are signed in, and the clock starts then, not at the press. Stop closes it now.'));
    b.appendChild(s4);
    var runRow = el('div', 'gate-row');
    var startBtn = el('button', null, 'Start');
    startBtn.disabled = true;
    // The control exists before the route does, so nobody has to guess whether closing the page
    // ends the window. It says what it cannot do rather than doing nothing quietly.
    var stopBtn = el('button', null, 'Stop');
    stopBtn.title = 'Close the window on the server now.';
    stopBtn.onclick = function () {
      stopBtn.disabled = true;
      status.textContent = 'Closing the window…';
      call('/provision/stop', { method: 'POST', body: {} })
        .then(function (r) { status.textContent = (r && (r.why || r.message || r.copy)) || 'The window is closed.'; stopPolling(); })
        .catch(function (e) { status.textContent = 'Could not close it: ' + ((e && e.message) || 'no reply'); })
        .then(function () { stopBtn.disabled = false; });
    };
    runRow.appendChild(startBtn);
    runRow.appendChild(stopBtn);
    var stopNote = el('div', 'note', 'The window also closes by itself thirty minutes after you sign in.');
    var status = el('div', 'note', 'Checking whether the setup can start…');
    var frameBox = el('div');
    frameBox.style.marginTop = '10px';
    // The picture below is a screenshot of the browser. This is the browser: the only surface a person
    // can type into. Without it there is nothing to sign in to, so it sits directly under Start.
    var liveRow = el('div', 'gate-row');
    var liveLink = document.createElement('a');
    liveLink.textContent = 'Open the window';
    liveLink.target = '_blank';
    liveLink.rel = 'noopener';
    liveLink.style.cssText = 'font-weight:600;text-decoration:underline;text-underline-offset:2px';
    liveRow.appendChild(liveLink);
    liveRow.style.display = 'none';
    var liveTried = false;
    function paintLive() {
      if (liveTried || liveLink.href) return Promise.resolve();
      liveTried = true;
      return fetch(API + '/provision/live', { headers: tok() ? { authorization: 'Bearer ' + tok() } : {} })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.url) { liveLink.href = j.url; liveRow.style.display = ''; } })
        .catch(function () { liveTried = false; });
    }

    var clockLine = el('div', 'note', '');
    s4.appendChild(runRow);
    // Under the button that opens it, where someone looks for it, rather than above the row.
    s4.appendChild(liveRow);
    s4.appendChild(stopNote);
    s4.appendChild(clockLine);
    s4.appendChild(status);
    s4.appendChild(frameBox);

    // A run exists to make a key. For someone who already has one it has nothing to do, so the block
    // above is hidden and this one takes its place: no browser, no window, and the two actions that
    // matter. It is decided here rather than at build time because the panel is built before
    // /provision/state answers, and a Start button that opens a browser for a finished job is the
    // surprise this replaces.
    var s5 = el('div', 'runblock');
    s5.style.display = 'none';
    s5.appendChild(el('h3', null, 'Your own key is already set up'));
    var s5who = el('p', null, '');
    s5.appendChild(s5who);
    s5.appendChild(el('p', 'note', 'A setup would only make another one, so there is no Start button here.'));
    var s5row = el('div', 'gate-row');
    var replaceBtn = el('button', null, 'Replace my key');
    s5row.appendChild(replaceBtn);
    // Remove deletes a key that cannot be got back, so it is not the twin of Replace: outlined and
    // quieter, on its own line under it, rather than two identical buttons a thumb can confuse.
    var s5row2 = el('div', 'gate-row');
    s5row2.style.marginTop = '8px';
    var removeBtn = el('button', 'key-remove', 'Remove my key');
    s5row2.appendChild(removeBtn);
    s5.appendChild(s5row);
    s5.appendChild(s5row2);
    var s5msg = el('div', 'note', '');
    s5.appendChild(s5msg);
    s2slot.appendChild(s5);
    var ownNow = null;
    replaceBtn.onclick = function () {
      kin.focus();
      if (kin.scrollIntoView) kin.scrollIntoView({ block: 'center' });
      s5msg.textContent = 'Paste the new key in the field above and press Save. It replaces the old one.';
    };
    removeBtn.onclick = function () {
      removeBtn.disabled = true;
      s5msg.textContent = 'Removing…';
      call('/provision/key', { method: 'POST', body: { remove: true } })
        .then(function () {
          s5msg.textContent = 'Removed. There is no own key on this account now.';
          return call('/provision/state').then(applyState).catch(function () {});
        })
        .catch(function (e) { s5msg.textContent = 'Could not remove it: ' + ((e && e.message) || 'no reply'); })
        .then(function () { removeBtn.disabled = false; });
    };

    var polling = null;
    function stopPolling() { if (polling) { clearInterval(polling); polling = null; } }

    // No window of ours is not a dead end. The console is a public page, so the same work can be done
    // in the person's own browser and the key still lands in the same vault through the same field.
    // This is also the only part of this panel that depends on no browser of ours existing at all.
    function consoleLink(why) {
      if (frameBox.querySelector('a')) return;
      frameBox.innerHTML = '';
      var p = el('p', 'note', why || 'No window is open on our side.');
      p.style.marginTop = '8px';
      var a = document.createElement('a');
      a.href = 'https://aistudio.google.com/apikey';
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = 'Open AI Studio in your own browser';
      a.style.cssText = 'display:inline-block;margin-top:4px;font-weight:600';
      p.appendChild(document.createTextNode(' '));
      p.appendChild(a);
      p.appendChild(document.createTextNode(' - make the key there and paste it in the field above. Nothing here needs a window of ours.'));
      frameBox.appendChild(p);
    }

    // The picture is the only proof that a browser is really there. If it does not come back, the
    // panel says so instead of naming a step that nothing is running.
    var frameState = { ok: false, code: 0 };
    function paintFrame() {
      // A screenshot is a computer-controls request, and that is one of the things that keeps the
      // browser awake and on the meter. A hidden tab is not someone watching, so it asks for nothing.
      if (document.hidden) return Promise.resolve(null);
      return fetch(API + '/provision/frame?t=' + Date.now(), { headers: tok() ? { authorization: 'Bearer ' + tok() } : {} })
        .then(function (r) {
          frameState.code = r.status;
          if (!r.ok) { frameState.ok = false; return null; }
          frameState.ok = true;
          return r.blob();
        })
        .then(function (blob) {
          if (!blob) return;
          if (frameBox.querySelector('a')) frameBox.innerHTML = '';
          var img = frameBox.querySelector('img');
          var url = URL.createObjectURL(blob);
          if (!img) {
            img = document.createElement('img');
            img.style.cssText = 'display:block;width:100%;border:1px solid var(--line);border-radius:12px;margin-top:4px';
            img.alt = 'The browser the setup is running in';
            frameBox.appendChild(img);
          }
          var old = img.src;
          img.src = url;
          if (old && old.indexOf('blob:') === 0) URL.revokeObjectURL(old);
        })
        .catch(function () { frameState.ok = false; });
    }

    function poll() {
      call('/provision/run').then(function (r) {
        var run = (r && r.run) || null;
        if (!run) return;
        var name = STEP_NAME[run.state] || run.state;
        paintFrame().then(function () {
          if (run.state === 'done') {
            status.textContent = 'Done. Your key is saved on your account and used first from now on.';
            stopPolling();
            return;
          }
          if (frameState.ok) {
            status.textContent = 'Step ' + (Number(run.step || 0) + 1) + ': ' + name + (run.why ? ' (' + run.why + ')' : '') + '. The window below is yours.';
          } else {
            // The server says a run exists, but no picture comes back, so nothing is visible to sign in
            // to. Name that, never claim a step nobody can see, and give the person the way to do it
            // themselves - which is the same work, in their own browser, with the same field below.
            status.textContent = 'Step ' + (Number(run.step || 0) + 1) + ': ' + name + (run.why ? ' (' + run.why + ')' : '') + '.';
            consoleLink('There is no window of ours to show right now'
              + (frameState.code ? ' (the frame service answered ' + frameState.code + ')' : '')
              + '.');
          }
        });
        paintLive();
      }).catch(function () {});
    }

    // A reply the page cannot read is not a refusal. On 14 Dec this branch said "Nothing is running,
    // and nothing was used up" while a real browser was open on the server and the shared counter was
    // dropping: the server had started the run and answered with a word the page did not know. A page
    // that cannot tell must not assert, so it says what it does not know and points at the picture,
    // which is the only proof either way. The polling below corrects the line the moment a run reports.
    startBtn.onclick = function () {
      if (ownNow) {
        status.textContent = 'You already have a key on file, so there is nothing to set up.';
        return;
      }
      startBtn.disabled = true;
      status.textContent = 'Starting…';
      stopPolling();
      function look() { polling = setInterval(poll, 2500); poll(); }
      call('/provision/run', { method: 'POST', body: {} })
        .then(function (r) {
          // A refusal the server named is not an unknown answer. It carries its own sentence, and that
          // sentence is what the person reads - the vendor's error string never reaches this line.
          if (r && r.state === 'refused') {
            status.textContent = r.copy || 'The setup did not start, and nothing is waiting on you.';
            startBtn.disabled = false;
            look();
            return;
          }
          // A reply that carries a state is an answer this page understands, whatever `dispatched` says.
          // Before this, a successful start printed 'does not recognise ("provision")', because the
          // success word is 'provision' and the test below only accepted a leading "ok".
          if (r && r.ok && r.state) {
            status.textContent = 'Started. Waiting for the browser picture...';
            look();
            return;
          }
          var d = r && r.dispatched;
          var unknown = typeof d === 'string' && d && !/^ok/i.test(d);
          if (unknown) {
            status.textContent = 'The server answered in a form this page does not recognise ("' + String(d) + '"), so this page cannot tell you whether the setup started. The window below is the proof: if a picture appears, it is running and this line will name the step. If no picture appears within a minute, close this panel and open it again to ask the server again.';
            look();
            return;
          }
          if (!r || !r.ok) {
            var why = (r && (r.copy || r.error || r.why)) || 'no reason given';
            status.textContent = 'The server refused the setup: "' + String(why) + '". If a picture appears below anyway, then a window is open despite the refusal, and the picture is the truth.';
            look();
            return;
          }
          status.textContent = 'Started. Waiting for the browser picture…';
          look();
        })
        .catch(function (e) {
          var why = e && e.status === 401 ? 'you are not signed in on the server' : ((e && e.message) || 'the request did not arrive');
          status.textContent = 'The request to start got no reply: ' + why + '. This page cannot tell whether a setup started, so look at the window below, or close this panel and open it again to ask the server.';
          look();
        });
    };

    var recheck = null;
    function applyState(st) {
      if (!st) return;
      // The deadline comes from the state read, which is what opening the panel does. Minutes, not
      // seconds: the clock is wall clock and the browser sleeps between actions, so this is a deadline,
      // not a stopwatch.
      if (st.run_ends_at) {
        var left = Math.max(0, Math.round((Number(st.run_ends_at) - Date.now()) / 60000));
        clockLine.textContent = left > 0
          ? left + ' minutes left in the window. It sleeps while you think, so reading costs nothing.'
          : 'The window is at its limit; the next press starts a fresh one.';
      } else {
        clockLine.textContent = '';
      }
      // The run block and the saved block never both show. A live run keeps the run block, because Stop
      // has to stay reachable while a window is open; a finished one with a key on file gets the saved
      // block and no Start button at all.
      var liveRun = !!(st.state && st.state !== 'idle' && st.state !== 'signed_out'
        && st.state !== 'done' && st.state !== 'failed' && st.state !== 'stopped');
      ownNow = st.own_key || null;
      var showSaved = !!ownNow && !liveRun;
      s4.style.display = showSaved ? 'none' : '';
      s5.style.display = showSaved ? '' : 'none';
      s2how.style.display = showSaved ? 'none' : '';
      // The heading says what is true in this state. "Add ... (optional)" above a sentence saying the
      // key is already set up is two answers to the same question in one block.
      var s2h = s2.querySelector('h3');
      if (s2h) s2h.textContent = showSaved ? 'Your own free key' : 'Add your own free key (optional)';
      // The line under it offers a key where a key is being asked for. With one on file it states what
      // is true instead of offering the thing the person already has.
      if (s2why) s2why.textContent = showSaved
        ? 'It stays on your account, and while it is there nothing is capped.'
        : s2whyAdd;
      if (showSaved) {
        s5who.textContent = 'Your own key is on file: '
          + ((ownNow && ownNow.label) || (ownNow && ownNow.provider) || 'your key')
          + '.';
      }
      if (st.shared) shared.textContent = st.shared.left + ' of ' + st.shared.per_day + ' messages left today';
      if (st.own_key) kmsg.textContent = 'Using ' + ((st.own_key && st.own_key.label) || st.own_key);
      // A live run means a window exists, and the link that gives it a keyboard is painted from the
      // poll. A reload is exactly when someone needs that link, so the state read starts the poll
      // itself instead of waiting for a Start press that a live run will not accept.
      if (liveRun) {
        paintLive();
        if (!polling) { poll(); polling = setInterval(poll, 2500); }
      }
      // The server decides when the window may open. It says so in `wait` today and said it in
      // can_start/why_not an hour ago; follow whichever is present rather than assume one.
      var wait = st.wait || null;
      if (wait && typeof wait.can_press === 'boolean') {
        startBtn.disabled = !wait.can_press;
        // can_press is about pressing Start again, not about whether a window exists. While a run is
        // live the panel says the window is open and offers it, and says nothing about pressing.
        if (liveRun) {
          status.textContent = 'The window is open.';
        } else {
          status.textContent = wait.line || (wait.can_press ? 'Ready to start.' : (wait.why || 'The window is not ready yet.'));
          if (!wait.can_press) consoleLink('No window can be opened right now.');
        }
        if (!wait.can_press && wait.wait_s > 0 && wait.wait_s <= 90) {
          if (recheck) clearTimeout(recheck);
          recheck = setTimeout(function () { call('/provision/state').then(applyState).catch(function () {}); }, (wait.wait_s + 1) * 1000);
        }
      } else if (typeof st.can_start === 'boolean') {
        startBtn.disabled = !st.can_start;
        if (liveRun) {
          status.textContent = 'The window is open.';
        } else {
          status.textContent = st.can_start ? (st.capacity_line || 'Ready to start.') : (st.why_not || st.capacity_line || 'The setup cannot start right now.');
          if (!st.can_start) consoleLink('No window can be opened right now.');
        }
      } else if (liveRun) {
        startBtn.disabled = true;
        status.textContent = 'The window is open.';
      } else {
        startBtn.disabled = true;
        status.textContent = 'The server did not say whether the setup can start, so the button stays off.';
      }
    }
    call('/provision/state').then(applyState).catch(function () {
      status.textContent = 'Could not ask the server whether the setup can start.';
    });

    // Leaving the panel stops the polling but not the run: the server owns it.
    var observer = new MutationObserver(function () {
      if (document.getElementById('panel').hidden) { stopPolling(); observer.disconnect(); }
    });
    observer.observe(document.getElementById('panel'), { attributes: true, attributeFilter: ['hidden'] });

    // The tab going away is the same as the panel closing: nobody is watching, so nothing is asked for.
    // The last frame stays on screen rather than going blank, and coming back repaints within a poll.
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { stopPolling(); return; }
      var panel = document.getElementById('panel');
      if (!panel || panel.hidden) return;
      stopPolling();
      poll();
      polling = setInterval(poll, 2500);
    });
  }

  // ---------------------------------------------------------------- wiring
  function addNav() {
    // the drawer: after Settings, before the footer
    var drawer = document.getElementById('drawer');
    var foot = drawer ? drawer.querySelector('.drawer-foot') : null;
    if (drawer && !document.getElementById('dKeys')) {
      var sep = el('div', 'drawer-sep');
      drawer.insertBefore(sep, foot);
      var keys = el('button', null, '');
      keys.type = 'button'; keys.id = 'dKeys';
      keys.innerHTML = '<svg class="icon" viewBox="0 0 24 24"><circle cx="8" cy="12" r="4.2"/><path d="M12.2 12H21m-3 0v3.4M15.6 12v2.4"/></svg>API keys';
      keys.addEventListener('click', function () { shutDrawer(); showKeys(); });
      drawer.insertBefore(keys, foot);
      var unl = el('button', null, '');
      unl.type = 'button'; unl.id = 'dUnl';
      unl.innerHTML = '<svg class="icon" viewBox="0 0 24 24"><path d="M8.4 15.6C6 15.6 4 12 4 12s2-3.6 4.4-3.6c3.4 0 6.8 7.2 10.2 7.2C20 15.6 22 14 22 12s-2-3.6-3.4-3.6c-3.4 0-6.8 7.2-10.2 7.2z"/></svg>Unlimited Use';
      unl.addEventListener('click', function () { shutDrawer(); showUnlimited(); });
      drawer.insertBefore(unl, foot);
    }

    // the desktop rail: the same two, above the grow spacer
    var rail = document.getElementById('rail');
    var grow = rail ? rail.querySelector('.grow') : null;
    if (rail && !document.getElementById('rKeys')) {
      var rk = el('button', null, '');
      rk.type = 'button'; rk.id = 'rKeys'; rk.title = 'API keys';
      rk.innerHTML = '<svg class="icon" viewBox="0 0 24 24"><circle cx="8" cy="12" r="4.2"/><path d="M12.2 12H21m-3 0v3.4M15.6 12v2.4"/></svg><span class="label">API keys</span>';
      rk.addEventListener('click', function () { showKeys(); });
      rail.insertBefore(rk, grow);
      var ru = el('button', null, '');
      ru.type = 'button'; ru.id = 'rUnl'; ru.title = 'Unlimited Use';
      ru.innerHTML = '<svg class="icon" viewBox="0 0 24 24"><path d="M8.4 15.6C6 15.6 4 12 4 12s2-3.6 4.4-3.6c3.4 0 6.8 7.2 10.2 7.2C20 15.6 22 14 22 12s-2-3.6-3.4-3.6c-3.4 0-6.8 7.2-10.2 7.2z"/></svg><span class="label">Unlimited Use</span>';
      ru.addEventListener('click', function () { showUnlimited(); });
      rail.insertBefore(ru, grow);
    }

    // The page's own sign-in affordance: the account row at the top of the drawer. Today it opens a
    // dialog whose only content is "New sign-in is paused", because the email-code path needs a mail
    // sender. It now opens the email and password form instead, in the same panel the page already
    // uses for Settings and Files.
    var acctRow = document.getElementById('drawerAcct');
    if (acctRow && !acctRow.dataset.nfBound) {
      acctRow.dataset.nfBound = '1';
      acctRow.addEventListener('click', function (e) {
        if (signedIn()) return;                    // signed in: the page's own account panel is right
        e.preventDefault();
        e.stopImmediatePropagation();
        shutDrawer();
        showSignIn('in');
      }, true);
    }
  }

  // Who this session belongs to, as the worker knows it. A username account has no address, so the
  // browser's stored address is not the answer, and confirming a delete with it never matched.
  var identCache = { at: 0, value: '' };
  window.__nfIdent = function () { return identCache.value; };
  function loadIdent(force) {
    if (!signedIn()) { identCache = { at: 0, value: '' }; return Promise.resolve(''); }
    if (!force && identCache.value && Date.now() - identCache.at < 60000) return Promise.resolve(identCache.value);
    return fetch(API + '/auth/me', { headers: { authorization: 'Bearer ' + tok() } })
      .then(function (r) { return r.json(); })
      .then(function (j) { identCache = { at: Date.now(), value: String((j && (j.username || j.email)) || '') }; return identCache.value; })
      .catch(function () { return ''; });
  }
  function startAccountWatch() { watchAccountPanel(); loadIdent(); checkThreadStillExists(); }

  // A thread that is gone says so when the person arrives, not after they have written a paragraph and
  // pressed send. The page only learns its conversation id from the answer stream, so the notice used
  // to arrive after the first message of the new thread had already been sent. This asks the same
  // question on load, for a signed-in visitor who has an id, and shows the notice before anything is
  // typed. A miss clears the id; any other failure leaves the thread alone, because a transient error
  // must not throw away a conversation that still exists.
  function checkThreadStillExists() {
    var KEY = 'nufena.conversation';
    var id = '';
    try { id = localStorage.getItem(KEY) || ''; } catch (e) { return; }
    if (!id || !signedIn()) return;
    fetch(API + '/conversation?id=' + encodeURIComponent(id), { headers: { authorization: 'Bearer ' + tok() } })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j || {} }; }); })
      .then(function (g) {
        if (g.ok && g.j && g.j.conversation) return;
        var now = '';
        try { now = localStorage.getItem(KEY) || ''; } catch (e) {}
        if (now !== id) return;                       // the person moved on while this was in flight
        try { localStorage.removeItem(KEY); } catch (e) {}
        var thread = document.getElementById('thread');
        if (!thread) return;
        var notice = document.createElement('div');
        notice.className = 'notice';
        // Say what is known and stop. The answer said this conversation is not there for this account;
        // it did not say why, and "expired, or another account's" told people the product had forgotten
        // them. A reason is added only when the answer actually names one.
        var why = String((g.j && (g.j.why || g.j.reason || g.j.error)) || '');
        var extra = /expired/i.test(why) ? ' It had expired.'
                  : /another account|different account/i.test(why) ? ' It belongs to a different account.'
                  : '';
        notice.textContent = 'This conversation could not be opened, so this is a new one. Nothing from it is here.' + extra;
        thread.insertBefore(notice, thread.firstChild);
        var hero = document.getElementById('hero');
        if (hero) hero.classList.add('gone');
      })
      .catch(function () {});
  }

  function injectStyle() {
    if (document.getElementById('nfAddStyle')) return;
    var s = document.createElement('style');
    s.id = 'nfAddStyle';
    // Every rule is scoped to the panel body and uses the page's own tokens, so the page's design
    // cannot drift: these are the same colours, radii and sizes the page already uses.
    s.textContent = [
      '#panelBody .seg{display:flex;gap:4px;background:var(--pill);border-radius:999px;padding:4px;margin:0 0 12px}',
      '#panelBody .seg button{flex:1;border:0;background:transparent;color:var(--ink-2);font:inherit;font-size:13px;padding:7px;border-radius:999px;cursor:pointer}',
      '#panelBody .seg button[aria-selected="true"]{background:var(--bg);color:var(--ink);font-weight:560}',
      '#panelBody .primary{width:100%;border:0;border-radius:12px;background:var(--accent);color:#fff;font:inherit;font-size:13.5px;font-weight:560;padding:10px 16px;cursor:pointer;margin-top:10px}',
      '#panelBody .primary:disabled{opacity:.5;cursor:default}',
      '#panelBody .keycode{background:var(--pill);border:1px solid var(--line);border-radius:10px;padding:10px 12px;font-family:var(--mono);font-size:12px;line-height:19px;word-break:break-all;color:var(--ink)}',
      '#panelBody .once{background:var(--accent-soft);color:var(--accent);border-radius:10px;padding:10px 12px;font-size:12.5px;line-height:1.55;margin:10px 0}',
      '#panelBody .once b{display:block;font-weight:600;margin-bottom:2px}',
      '#panelBody .stats{display:flex;gap:8px;margin:10px 0}',
      '#panelBody .stat{flex:1;background:var(--pill);border-radius:10px;padding:10px 12px}',
      '#panelBody .stat b{display:block;font-size:18px;line-height:1.25;color:var(--ink)}',
      '#panelBody .stat span{font-size:11.5px;color:var(--ink-3)}',
      '#panelBody .step{display:flex;gap:10px;padding:12px 0;border-top:1px solid var(--line)}',
      '#panelBody .step .n{width:22px;height:22px;flex:0 0 22px;border-radius:50%;border:1px solid var(--line);display:grid;place-items:center;font-size:11.5px;color:var(--ink-3)}',
      '#panelBody .step.done .n{background:var(--accent-soft);border-color:transparent;color:var(--accent)}',
      '#panelBody .step .body{flex:1;min-width:0}',
      '#panelBody .step h3{margin:0 0 3px;font-size:13.5px;font-weight:600;color:var(--ink)}',
      '#panelBody .step p{margin:0;font-size:12.5px;line-height:1.55;color:var(--ink-3)}',
      '#panelBody .step .note{margin-top:8px}',
      '#panelBody .gate-err{margin-top:10px;font-size:12.5px;color:var(--fail)}',
      '#panelBody .gate-err[hidden]{display:none}',
      '#panelBody .row .sz{margin-left:8px}',
      '#panelBody .runblock{margin-top:6px;padding-top:14px;border-top:1px solid var(--line)}',
      '#panelBody .runblock h3{margin:0 0 3px;font-size:13.5px;font-weight:600;color:var(--ink)}',
      '#panelBody .runblock p{margin:0 0 10px;font-size:12.5px;line-height:1.55;color:var(--ink-3)}',
      '#panelBody .lbl{font-size:12.5px;color:var(--ink-3);margin:0 0 5px}',
      '#panelBody input{width:100%;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);font:inherit;font-size:13px;padding:9px 11px}',
      '#panelBody input:focus{outline:none;border-color:var(--accent)}',
      '#panelBody .gate-row input{flex:1;width:auto}',
      '#panelBody .key-remove{background:transparent;border:1px solid var(--line);color:var(--ink-2);font-weight:500}',
      '#panelBody .key-remove:hover{background:var(--pill);color:var(--ink)}'
    ].join('\n');
    document.head.appendChild(s);
  }

  // The page's sign-in card offers Google only, and it is painted over everything, so a person who
  // signs out has no way back to the one sign-in that works without a mail sender. This puts the
  // panel's own sign-in inside that card, under the page's own link, and leaves the card's design
  // alone otherwise.
  function offerPanelInGate() {
    var gate = document.getElementById('gate');
    if (!gate) return;
    var card = gate.querySelector('.gate-in');
    if (!card) return;
    var b = card.querySelector('[data-nf-panel]');
    if (!b) {
      b = el('button', null, 'Sign in with email and password');
      b.type = 'button';
      b.className = 'primary';
      b.setAttribute('data-nf-panel', '1');
      b.style.width = '100%';
      b.style.marginTop = '10px';
      b.onclick = function () { showSignIn('in'); };
      card.appendChild(b);
    }
    // The page's own sign-in form is the door now: it shows whenever a door exists, so this button
    // said the same thing directly under the form it was offering. It stays only for a deployment
    // where that form cannot appear, which is when /auth/methods reports no door at all. Decided on
    // every call, not at creation, because the gate is hidden when this first runs and a form inside
    // a hidden card has no layout to measure.
    var pageForm = document.getElementById('emailSignIn');
    var pageGo = document.getElementById('pwGo');
    var covered = !!(pageForm && !pageForm.hidden && pageGo && pageGo.offsetParent);
    b.hidden = covered;
    b.style.display = covered ? 'none' : '';
  }

  function start() {
    legacyKeyDropped = discardLegacyAppKey();
    injectStyle(); addNav(); offerPanelInGate(); startAccountWatch();
    var gate = document.getElementById('gate');
    if (gate && typeof MutationObserver === 'function') {
      new MutationObserver(offerPanelInGate).observe(gate, { attributes: true, attributeFilter: ['hidden'] });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
