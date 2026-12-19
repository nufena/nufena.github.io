
(function(){
  var input = document.getElementById('input');
  var sendBtn = document.getElementById('send');
  var thread = document.getElementById('thread');
  var hero = document.getElementById('hero');
  var scrollBox = document.getElementById('scroll');
  var tag = document.getElementById('tag');
  var gate = document.getElementById('gate');
  var emailIn = document.getElementById('emailIn');
  var codeIn = document.getElementById('codeIn');
  var codeRow = document.getElementById('codeRow');
  var sendCodeBtn = document.getElementById('sendCode');
  var signInBtn = document.getElementById('signIn');
  var gateErr = document.getElementById('gateErr');
  var rail = document.getElementById('rail');
  var busy = false;
  // Google sign-in is built (full-page redirect) but cannot complete without a client secret on the
  // worker. A door that cannot open is worse than no door: on 14 Dec the button was drawn from this
  // constant while /auth/methods said google:false, a stranger pressed it, and the page answered
  // with "exchange-400". It starts closed and only /auth/methods opens it.
  var GOOGLE_READY = false;
  // EMAIL_READY means "the six-digit code route is open", and /auth/methods sets it below. It is not
  // what decides whether the form is on screen. The email-and-password door is on the worker and needs
  // no mail sender, so hiding the form behind this flag hid the one door that works: the flag was
  // never assigned, so the password form, the code button and this gate's error line could not appear
  // on any deployment. The form shows; the code route inside it is what the flag gates.
  var EMAIL_READY = false;
  var emailSignIn = document.getElementById('emailSignIn');
  if (emailSignIn) emailSignIn.hidden = false;
  // The password door exists whether or not a mail sender or a Google client does, so the "sign-in
  // is not open" note starts hidden and is shown only if /auth/methods reports no door at all.
  document.getElementById('signinUnavailable').hidden = true;
  var gateInvite = document.getElementById('gateInvite');
  var openGateBtn = document.getElementById('openGate');
  if (openGateBtn) openGateBtn.addEventListener('click', function(){ showGate(''); });
  // One door. Anything else on the page that wants to show a sign-in form asks for this one instead
  // of building its own: two scripts drawing the same panel is how the page came to offer an email
  // form beside a username form, each saying the other was wrong.
  window.nfShowGate = function(mode){ pwMode = mode === 'up' ? 'up' : 'in'; pwPaint(); showGate(''); };

  // Where the agent lives. Empty means the page and the agent share this host and the /api/*
  // function hands the call over; a full URL means the page is static somewhere else (GitHub
  // Pages) and calls the Worker directly. build-gh.mjs fills this in.
  var API_BASE = 'https://nufena-agent.kodeai.workers.dev';
  // nufena-add.js is a separate file and reads API_BASE out of the global scope, where a var inside
  // this function never appears: its typeof check quietly fell back to its own copy of the URL, so the
  // two could drift apart with no symptom at all. Published for it to read, with the same value.
  window.API_BASE = API_BASE;
  // A founder number, if this account has one. Filled by /whoami, which the page already asks.
  var founderN = 0, founderShown = false, founderLimit = 25;
  var RUN_URL = API_BASE ? API_BASE + '/run' : '/api/run';
  // A run that never answers must not lock the composer. The answer itself streams for a long time,
  // so this clock only covers the wait for the response headers and stops the moment they arrive.
  var RUN_TIMEOUT = 90000;
  // A stream that goes quiet after the headers is the same lock as one that never answers, and it
  // looks worse: there is a half answer on screen, so the page seems to be working. A step that runs
  // code can be honestly silent for tens of seconds, so this clock is not shorter than the other one.
  var STREAM_IDLE = 90000;
  var SESSION_URL = API_BASE ? API_BASE + '/session' : '/api/session';
  var WHO_URL = API_BASE ? API_BASE + '/whoami' : '/api/whoami';
  var RELAY_URL = API_BASE ? API_BASE + '/relay' : '/api/relay';
  // The owner's way in that does not depend on a third party's button: a private link carrying a
  // key. The key is checked by the worker and never appears in this page.
  (function ownerLink(){
    var m = location.search.match(/[?&]k=([^&]+)/);
    if (!m) return;
    fetch(API_BASE + '/owner', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: decodeURIComponent(m[1]) }) })
      .then(function(r){ return r.json(); })
      .then(function(j){
        if (!j || !j.token) return;
        try { localStorage.setItem('nufena.token', j.token); } catch (e) {}
        var clean = location.href.replace(/([?&])k=[^&]+&?/, '$1').replace(/[?&]$/, '');
        location.replace(clean);
      })
      .catch(function(){});
  })();

  var TOKEN_KEY = 'nufena.token';
  function token(){ try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function setToken(v){ try { localStorage.setItem(TOKEN_KEY, v); } catch (e) {} }
  // Dropping the session drops the conversation it was pointing at: after signing out the id is
  // either another account's or nothing the next session can continue, and leaving it behind is
  // what left a person stuck on a conversation the server no longer had.
  function dropToken(){
    try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(CONV_KEY); } catch (e) {}
  }
  // The address a person signed in with, so the account control can say who they are. It is a
  // label, not a credential: the token is the credential.
  function email(){ try { return localStorage.getItem('nufena.email') || ''; } catch (e) { return ''; } }
  // The address is on screen in a room that may be recorded, so only enough of it to recognise the
  // account is shown: the first character, three dots, the domain. "d•••@nufena.dev" tells its
  // owner which account this is and tells a viewer nothing they can use.
  function maskMail(v){
    var s = String(v || '');
    var at = s.indexOf('@');
    if (at < 1) return s;
    return s.charAt(0) + '\u2022\u2022\u2022' + s.slice(at);
  }
  function personName(){ try { return localStorage.getItem('nufena.name') || ''; } catch (e) { return ''; } }
  function setPerson(name, mail){
    try {
      if (name) localStorage.setItem('nufena.name', name); else localStorage.removeItem('nufena.name');
      if (mail) localStorage.setItem('nufena.email', mail); else localStorage.removeItem('nufena.email');
    } catch (e) {}
  }
  function setEmail(v){ try { if (v) localStorage.setItem('nufena.email', v); else localStorage.removeItem('nufena.email'); } catch (e) {} }

  function el(tagName, cls, text){
    var n = document.createElement(tagName);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function autosize(){ input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 200) + 'px'; }
  function scrollDown(){ scrollBox.scrollTop = scrollBox.scrollHeight; }

  // The page only ever talks to the server after a person has actually touched it. A script that
  // drives the page without a gesture has nothing to send; a person's first tap sets this.
  var touched = false;
  ['pointerdown', 'touchstart', 'keydown', 'mousedown'].forEach(function(t){
    window.addEventListener(t, function(e){ if (e && e.isTrusted) touched = true; }, { passive: true });
  });

  input.addEventListener('input', autosize);
  input.addEventListener('keydown', function(e){
    if (e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); go(); }
  });
  sendBtn.addEventListener('click', go);
  document.getElementById('newChat').addEventListener('click', function(){
    setConv('');
    thread.textContent = ''; hero.classList.remove('gone'); input.value = ''; autosize(); input.focus();
  });
  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function(b){
    b.addEventListener('click', function(){ input.value = (b.dataset.prompt || b.textContent).trim(); autosize(); go(); });
  });

  var armed = false;
  ['pointerdown','keydown','click'].forEach(function(t){
    document.addEventListener(t, function(){ armed = true; }, { capture: true, once: true });
  });
  function showGate(message){
    if (!message && !armed) return;
    gate.hidden = false;
    gateErr.hidden = !message;
    gateErr.textContent = message || '';
    if (EMAIL_READY){
      codeIn.value = '';
      (codeRow.hidden ? emailIn : codeIn).focus();
    }
  }
  function hideGate(){ gate.hidden = true; }
  // A modal with no way out is a trap: once this opened, the only exit was leaving the site.
  (function(){ var gc = document.getElementById('gateClose'); if (gc) gc.addEventListener('click', hideGate); })();
  // Sign-in is an offer, not a gate. It is shown after a person has used the page once, where it has
  // something to be useful for - keeping the chat and the files, and going past the free message.
  var usedOnce = false;
  function paintInvite(){ if (gateInvite) gateInvite.hidden = !!token() || !usedOnce; }
  function offerSignIn(){
    if (token() || usedOnce) return;
    usedOnce = true;
    paintInvite();
    if (!gateInvite) return;
    // The invite moves from the hero to under the work that just happened, where it means something.
    var after = document.getElementById('thread');
    if (after && gateInvite.parentNode) after.appendChild(gateInvite);
  }

  // The door is an email and a code now. The code signs you in and creates the account in one step.
  function sendCode(){
    var address = String(emailIn.value || '').trim();
    if (!address){ showGate('Type your username.'); return; }
    sendCodeBtn.disabled = true;
    fetch(API_BASE + '/email/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: address })
    }).then(function(res){
      return res.json().then(function(d){ return { ok: res.ok, d: d || {} }; });
    }).then(function(r){
      sendCodeBtn.disabled = false;
      if (!r.ok){ showGate(r.d.error || 'The code was not sent'); return; }
      codeRow.hidden = false;
      showGate('The code is on its way to ' + address + '. It works once, for ten minutes.');
      codeIn.focus();
    }).catch(function(e){
      sendCodeBtn.disabled = false;
      showGate(String((e && e.message) || e));
    });
  }

  /* ---------------- the door that needs nothing ----------------
   * Email and password, both routes already on the worker. Sign-up creates the account and lands the
   * person signed in; there is no sender on this deployment, so the copy says the account works now
   * and that no message is coming, rather than implying one is on its way.
   */
  var pwMode = 'in';
  function pwPaint(){
    var go = document.getElementById('pwGo');
    var sw = document.getElementById('pwSwitch');
    var hint = document.getElementById('pwHint');
    var pw = document.getElementById('pwIn');
    if (!go || !sw) return;
    if (pwMode === 'done') { go.textContent = 'Done'; return; }
    go.textContent = pwMode === 'in' ? 'Sign in' : 'Create account';
    sw.textContent = pwMode === 'in' ? 'Create an account' : 'I already have one';
    if (hint) hint.hidden = pwMode === 'in';
    if (pw) pw.setAttribute('autocomplete', pwMode === 'in' ? 'current-password' : 'new-password');
  }
  function pwSay(text){
    var err = document.getElementById('gateErr');
    if (!err) return;
    err.textContent = text || '';
    err.hidden = !text;
  }
  function pwSubmit(){
    if (pwMode === 'done') {
      var box0 = document.getElementById('codeShown');
      if (box0) box0.hidden = true;
      pwMode = 'in';
      pwPaint();
      hideGate();
      return;
    }
    var em = document.getElementById('emailIn');
    var pw = document.getElementById('pwIn');
    var go = document.getElementById('pwGo');
    // A username, not an address: nothing is sent to an address, so nothing asks for one. An account
    // made before this change types its address in the same field and still gets in.
    var email = (em && em.value || '').trim();
    var pass = (pw && pw.value) || '';
    if (!email) { pwSay('Type your username.'); return; }
    if (pwMode === 'up' && !/^[A-Za-z0-9][A-Za-z0-9._-]{2,31}$/.test(email)) { pwSay('A username is 3 to 32 characters: letters, digits, dot, dash or underscore, starting with a letter or a digit.'); return; }
    if (pwMode === 'up' && pass.length < 10) { pwSay('The password needs at least 10 characters.'); return; }
    if (!pass) { pwSay('Type your password.'); return; }
    if (go) go.disabled = true;
    fetch((API_BASE || '') + (pwMode === 'in' ? '/auth/login' : '/auth/signup'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: email, password: pass })
    }).then(function(r){
      return r.json().then(function(j){ return { ok: r.ok, status: r.status, j: j || {} }; });
    }).then(function(g){
      if (go) go.disabled = false;
      if (!g.ok || !g.j.token) {
        var msg = g.j.error || 'That did not work. Try again.';
        if (g.status === 409) msg = 'That username is taken. Pick another.';
        pwSay(msg);
        return;
      }
      setToken(g.j.token);
      setPerson('', email);
      pwSay('');
      paintAccount();
      paintGreeting();
      // The recovery code is the one thing on this form a person must not miss: shown here, once,
      // with the sentence that says what it is for. The gate stays open until they press Done, so it
      // cannot be dismissed by the panel closing under them.
      if (g.j.recovery_code) {
        var box = document.getElementById('codeShown');
        var val = document.getElementById('codeValue');
        if (val) val.textContent = g.j.recovery_code;
        if (box) box.hidden = false;
        var done = document.getElementById('pwGo');
        if (done) { done.textContent = 'Done'; done.disabled = false; }
        pwMode = 'done';
        return;
      }
      hideGate();
    }).catch(function(){ if (go) go.disabled = false; pwSay('The connection dropped before the answer came back.'); });
  }

  function signIn(){
    var address = String(emailIn.value || '').trim();
    var code = String(codeIn.value || '').replace(/\D/g, '');
    if (code.length < 6){ showGate('Type the six digits from the email.'); return; }
    signInBtn.disabled = true;
    fetch(API_BASE + '/email/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: address, code: code })
    }).then(function(res){
      return res.json().then(function(d){ return { ok: res.ok, d: d || {} }; });
    }).then(function(r){
      signInBtn.disabled = false;
      if (!r.ok || !r.d.token){ showGate(r.d.error || 'That code did not work'); return; }
      setToken(r.d.token);
      setPerson(r.d.name || '', r.d.email || '');
      paintAccount(); paintGreeting(); paintInvite();
      hideGate();
      input.focus();
    }).catch(function(e){
      signInBtn.disabled = false;
      showGate(String((e && e.message) || e));
    });
  }
  // The code route's controls only exist while a sender does. A page that assumes them throws here
  // and takes every listener wired after it with it, which is how the password form went dead.
  if (sendCodeBtn) sendCodeBtn.addEventListener('click', sendCode);
  if (signInBtn) signInBtn.addEventListener('click', signIn);
  if (emailIn) emailIn.addEventListener('keydown', function(e){ if (e.key === 'Enter'){ e.preventDefault(); var goBtn = document.getElementById('pwGo'); if (goBtn) goBtn.click(); } });
  if (codeIn) codeIn.addEventListener('keydown', function(e){ if (e.key === 'Enter'){ e.preventDefault(); if (signInBtn) signIn(); } });

  // Which saved conversation this page has open. The run is told, so the messages and the files it
  // leaves behind belong to that conversation and come back when it is opened again.
  var CONV_KEY = 'nufena.conversation';
  // The server's own words when it cannot find the conversation this page is continuing. It comes
  // back as an ordinary answer with no conversation event, so the id has to be dropped here: keep
  // it and every later message asks for the same missing conversation and gets the same sentence.
  // Only this exact refusal clears the id. Any other failure leaves the thread alone, because a
  // transient error must not lose a conversation that still exists on the server.
  var LOST_CONVERSATION = /could not find the conversation you are continuing/i;
  var currentConv = '';
  try { currentConv = localStorage.getItem(CONV_KEY) || ''; } catch (e) {}
  // The conversation the running message was sent to, and whether the server answered in a
  // different one. Module scope because the request and the stream that reads its answer are not
  // in the same closure.
  var convSent = '', convChanged = false;
  function setConv(id){
    currentConv = id || '';
    try { if (currentConv) localStorage.setItem(CONV_KEY, currentConv); else localStorage.removeItem(CONV_KEY); } catch (e) {}
  }

  function newTurn(text){
    hero.classList.add('gone');
    var turn = el('div', 'turn');
    var ask = el('div', 'ask');
    var bubble = el('div', 'bubble', text);
    bubble.setAttribute('dir', 'auto');
    ask.appendChild(bubble);
    var goal = el('div', 'goal');
    goal.hidden = true;
    var steps = el('ol', 'steps');
    var answer = el('div', 'answer');
    answer.setAttribute('dir', 'auto');
    var meta = el('div', 'meta');
    meta.hidden = true;   // counters show only when the ? control asks for them
    var blocks = el('div', 'run-blocks');
    blocks.hidden = true;
    turn.question = String(text || '');
    turn.appendChild(ask); turn.appendChild(goal); turn.appendChild(steps);
    turn.appendChild(answer); turn.appendChild(blocks); turn.appendChild(meta);
    turn.blocks = blocks;
    thread.appendChild(turn);
    scrollDown();
    return { root: turn, goal: goal, steps: steps, answer: answer, blocks: blocks, meta: meta, items: [] };
  }

  function setPlan(t, d){
    if (d.goal){
      t.goal.hidden = false;
      t.goal.appendChild(el('b', null, 'Plan'));
      t.goal.appendChild(el('span', null, ' \u00b7 ' + d.goal));
    }
    t.steps.textContent = '';
    t.items = [];
    (d.steps || []).forEach(function(s){
      var li = el('li', 'queued');
      li.setAttribute('data-kind', s.kind);
      var row = el('div', 'row');
      row.appendChild(el('span', 'dot'));
      row.appendChild(el('span', 'title', s.title));
      // The chip names the step's kind in the reader's language. An unknown kind keeps the server's own word rather
      // than a guess, which is the same rule the refusals follow.
      row.appendChild(el('span', 'kind', ({ code: 'code', answer: 'answer', plan: 'plan', search: 'search', read: 'read' })[s.kind] || s.kind || ''));
      row.appendChild(el('span', 'state', 'Queued'));
      li.appendChild(row);
      li.appendChild(el('div', 'detail', s.detail));
      li.appendChild(el('div', 'out'));
      t.steps.appendChild(li);
      t.items.push(li);
    });
    scrollDown();
  }

  function addCode(li, lang, code){
    var box = li.querySelector('.out');
    if (!box || box.querySelector('details')) return;
    var det = el('details');
    // Open, not folded. He asked for the code to be there by itself without being asked for it, and
    // a collapsed summary line is the same as not showing it.
    det.open = true;
    det.appendChild(el('summary', null, 'code (' + (lang || 'code') + ')'));
    var pre = el('pre', null, code);
    // Code is always left-to-right, even inside an Arabic step, or the lines come back reversed.
    pre.setAttribute('dir', 'ltr');
    pre.style.unicodeBidi = 'isolate';
    pre.style.textAlign = 'left';
    det.appendChild(pre);
    box.appendChild(det);
  }

  function setStep(t, i, status, extra){
    var li = t.items[i];
    try {
      var listEl = li && li.parentNode;
      if (listEl && listEl.tagName === 'OL'){
        var n = listEl.children.length;
        if (n > 8) listEl.setAttribute('data-long', '1'); else listEl.removeAttribute('data-long');
      }
    } catch (e) {}
    if (!li) return;
    li.className = status;
    var st = li.querySelector('.state');
    if (st) st.textContent = ({ queued: 'Queued', running: 'Running', done: 'Done', thin: 'Partial', failed: 'Failed' })[status] || status;
    if (extra && extra.reduced){
      li.appendChild(el('div', 'thin-note',
        'Rewritten to fit the sandbox 12-second limit, so it may have done less than the step asked for'));
    }
    if (extra && extra.check && extra.check.ok === false){
      li.appendChild(el('div', 'thin-note', 'Did not do what it promised: ' + (extra.check.note || 'no result')));
    }
    if (extra && extra.code) addCode(li, extra.lang, extra.code);
    if (extra && extra.error) li.appendChild(el('div', 'err', extra.error));
    // The machine's own words: the traceback, not a restatement of the answer. textContent, so a
    // traceback's <module> and & stay the characters Python printed.
    if (li.closest) dedupeRed(li.closest('.turn') || li.parentNode);
    // Only a failed step prints its raw output here. A step that succeeded already shows its output
    // in the Output box, and this put the same lines on the card a second time under "Files:".
    if (extra && extra.output && (status === 'failed' || extra.error)) {
      var outBox = el('pre', 'err-out', extra.output);
      outBox.style.whiteSpace = 'pre-wrap';
      outBox.style.wordBreak = 'break-word';
      outBox.style.margin = '6px 0 0 16px';
      outBox.style.fontFamily = 'var(--mono)';
      outBox.style.fontSize = '12px';
      li.appendChild(outBox);
    }
    scrollDown();
  }

  function setOutput(t, i, d){
    var li = t.items[i];
    if (!li) return;
    if (li.getAttribute('data-kind') === 'answer'){ scrollDown(); return; }
    if (d.code) addCode(li, d.lang, d.code);
    var box = li.querySelector('.out');
    if (!box) return;
    var out = el('details');
    out.open = true;
    out.appendChild(el('summary', null, 'Output' + (d.exit !== null && d.exit !== undefined ? ' \u00b7 exit ' + d.exit : '')));
    out.appendChild(el('pre', null, d.output || '(nothing)'));
    box.appendChild(out);
    if (d.files && d.files.length) box.appendChild(el('div', 'detail', 'Files: ' + d.files.join(', ')));
    scrollDown();
  }

  // The conversation reads like a chat: the question, a plain working line, then the answer. Steps are
  // shown while the run is live, because a long run that says nothing but "Working" is the stretch where
  // a person wonders whether it is working at all. They are not bookkeeping to keep forever: the first
  // answer folds them away, so the finished thread reads as a question and an answer, which is the
  // shape he asked for. Do not delete that fold and do not bring back a permanent step log.
  // One prose answer, and the tool output still shows. A sandbox run, its exit status and its
  // printed output are not a second answer, so they render as their own blocks under the answer.
  // One red sentence per turn. Called from the answer and from the step, because the two arrive in
  // either order and a copy rendered after the first check was never seen by it.
  var dedupeBusy = false;
  function dedupeRed(turn){
    if (!turn || !turn.querySelectorAll || dedupeBusy) return;
    dedupeBusy = true;
    var seen = {};
    // The machine's words too: a step's stderr and the answer's receipt block carry the same
    // traceback, and reading it twice is reading two failures where there was one.
    var ansText = String((turn.querySelector('.answer') || {}).innerText || '').replace(/\s+/g, ' ').trim();
    var outs = turn.querySelectorAll('.err-out');
    for (var oi = 0; oi < outs.length; oi++){
      var ot = String(outs[oi].innerText || '').replace(/\s+/g, ' ').trim();
      if (ot.length > 30 && ansText && ansText.indexOf(ot) >= 0) outs[oi].style.display = 'none';
    }
    var reds = turn.querySelectorAll('.err');
    for (var i = 0; i < reds.length; i++){
      var t = String(reds[i].innerText || '').replace(/\s+/g, ' ').trim();
      if (t.length < 20) continue;
      if (seen[t]) reds[i].style.display = 'none';
      else seen[t] = true;
    }
    dedupeBusy = false;
  }
  // The two red blocks arrive in either order - the step's with the step, the answer's with the
  // failed event - so a check that runs only when one of them renders can never see both. Watching
  // the transcript catches whichever arrives second.
  try {
    var redWatch = new MutationObserver(function(){
      if (dedupeBusy) return;
      var turns = document.querySelectorAll('[data-answer]');
      for (var i = 0; i < turns.length; i++) dedupeRed(turns[i]);
    });
    redWatch.observe(scrollBox, { childList: true, subtree: true, characterData: true });
  } catch (e) {}

  // What counts as Arabic here, and what counts as one Latin run: letters, digits, and the
  // punctuation that lives inside a path or a version, joined by spaces or commas so a sentence
  // inside brackets stays together.
  var ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
  var LATIN_RUN = /(&(?:amp|lt|gt);)|([A-Za-z0-9][A-Za-z0-9._\/:@#%+\-]*(?:[ \t,]+[A-Za-z0-9][A-Za-z0-9._\/:@#%+\-]*)*)/g;

  function renderAnswer(node, text){
    var src = String(text || '');
    // Kept, so a later event can take one line out of this answer and render the rest again, without
    // this page having to guess at the markup it already turned into elements.
    node.__raw = src;
    // An answer event with nothing in it must not clear what is already on the page: writing an empty
    // string here would wipe the answer slot and everything a person was reading in it.
    if (!src.trim()) return;
    var esc = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    var parts = esc.split(/```/);
    var html = '';
    for (var i = 0; i < parts.length; i++){
      if (i % 2 === 1){
        html += '<pre class="fence">' + parts[i].replace(/^[a-zA-Z0-9]+\n/, '') + '</pre>';
        continue;
      }
      var lines = parts[i].split('\n');
      for (var j = 0; j < lines.length; j++){
        var line = lines[j].replace(/^\s*[*\u2022-]\s+/, '\u2022 ');
        // numbers, versions, paths and Latin fragments keep their own direction inside right-to-left text
        // The text was escaped above, so "<module>" is now "&lt;module&gt;". The pattern must step over
        // those entities: matching the "lt" inside "&lt;" wrapped it in a tag and the person read
        // "&lt;module&gt;" in their own traceback.
        // A Latin run stays one unit, not one word per unit. Isolating every word made an Arabic line
        // read backwards - the words kept their own direction and the right-to-left line put them in
        // its own order: "product this repository nufena/nufena.github.io the from published". A line
        // with no Arabic in it is a single unit as well, so its words keep their order inside an
        // answer that is otherwise right-to-left.
        if (ARABIC.test(line)){
          line = line.replace(LATIN_RUN, function(m, ent, frag){
            return ent ? ent : '<bdi dir="ltr">' + frag + '</bdi>';
          });
        } else if (line.trim()){
          line = '<bdi dir="ltr">' + line + '</bdi>';
        }
        line = line.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        line = line.replace(/`([^`]+)`/g, '<code>$1</code>');
        html += line + (j === lines.length - 1 ? '' : '\n');
      }
    }
    node.innerHTML = html;
    revealText(node, Math.min(6000, Math.max(1200, src.length * 14)));
    // The answer is what he came for, so it wins the space: the first real answer folds the step list
    // and the goal line away. They stay in the DOM one line above, out of the reading path. This runs
    // after the text is on the page, because the tag reads the page: fold first and the tag sees an
    // empty answer slot and says Ready while the answer is right there.
    var turn = node && node.parentNode;
    if (turn){
      turn.setAttribute('data-answer', '1');
      // The steps stay. They used to be folded the moment the answer arrived, and he asked for the
      // other shape: the steps visible one after another, each with its state, the way Gemini shows
      // them, at twenty steps if the run needs twenty. The list scrolls inside its own box so a long
      // run cannot push the answer off the screen - the detail collapses, the steps never do.
      var goal = turn.querySelector('.goal'); if (goal) goal.hidden = true;
      // One sentence, one place. The failed step and the answer were both printing the same sentence,
      // so a reader saw the failure twice and read it as two failures. The answer owns it; the step
      // keeps the badge, its title and the machine's own output.
      // One sentence, one place. The same failure sentence was printed in the failed step AND in the
      // answer's receipt block, so a reader saw two red boxes and read two failures. Every red block
      // in this turn is compared by its text; the first one keeps it, the copies go.
      dedupeRed(turn);
      paintTag();
    }
  }

  // The reply arrives whole from the server, so it is drawn progressively here: the person
  // watches it arrive instead of it appearing in one frame. The characters in the DOM are the
  // real answer at every step, and when the reveal finishes the page says exactly what it
  // would have said without it. Reduced-motion users get the answer at once.
  function revealText(node, ms){
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
    var parts = [], n;
    while ((n = walker.nextNode())) if (n.nodeValue) parts.push({ node: n, full: n.nodeValue });
    var total = 0;
    parts.forEach(function(p){ total += p.full.length; });
    if (!total) return;
    parts.forEach(function(p){ p.node.nodeValue = ''; });
    var perTick = Math.max(1, Math.ceil(total / Math.max(1, ms / 16)));
    var pi = 0, ci = 0;
    var id = setInterval(function(){
      var budget = perTick;
      while (budget > 0 && pi < parts.length){
        var p = parts[pi];
        if (ci >= p.full.length){ pi++; ci = 0; continue; }
        var take = Math.min(budget, p.full.length - ci);
        ci += take; budget -= take;
        p.node.nodeValue = p.full.slice(0, ci);
      }
      if (pi < parts.length) scrollBox.scrollTop = node.getBoundingClientRect().top - scrollBox.getBoundingClientRect().top + scrollBox.scrollTop; else scrollDown();
      if (pi >= parts.length) clearInterval(id);
    }, 16);
  }

  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }

  // A data URI in an answer is a wall of base64 to the person reading it. Whatever the model does,
  // it never reaches the screen as text: it is cut out and shown as a picture, or cut out with one
  // line saying it arrived incomplete.
  function extractDataImages(text){
    var out = { clean: String(text || ''), images: [] };
    var re = /data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);base64,([A-Za-z0-9+/=]{40,})/gi;
    out.clean = out.clean.replace(re, function(all, kind, body){
      var b64 = body.replace(/\s+/g, '');
      var complete = b64.length >= 48 && b64.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(b64);
      out.images.push({ uri: 'data:image/' + kind + ';base64,' + b64, ok: complete });
      return '';
    });
    out.clean = out.clean.replace(/data:image\/[a-zA-Z0-9.+-]+(;[a-zA-Z0-9=.-]+)*,?[^\s]*/g, '');
    return out;
  }

  function collapseBlobs(text){
    return String(text || '').replace(/(data:image\/[a-zA-Z0-9.+-]+;base64,)[A-Za-z0-9+/=]{200,}/g, function(all, head){
      return head + '(image data, ' + (all.length - head.length) + ' characters)';
    });
  }

  function showInlineImages(t, images){
    if (!images || !images.length || !t.blocks) return;
    images.forEach(function(im){
      if (im.ok){
        var img = el('img', 'shot');
        img.setAttribute('src', im.uri);
        img.setAttribute('alt', 'Image from this answer');
        t.blocks.insertBefore(img, t.blocks.firstChild);
      } else {
        var note = el('div', 'notice', 'The image arrived incomplete, so it will not be shown. Ask for it again and I will send it as a file.');
        t.blocks.insertBefore(note, t.blocks.firstChild);
      }
    });
    t.blocks.hidden = false;
    scrollDown();
  }

  // A request asks for code when it names code. Everything else wants the result.
  // The non-Latin alternatives are the same words written as escapes: the file stays free of script
  // characters, and the routing recognises a code request in any of these languages exactly as before.
  var CODE_ASK = /(\bwrite\b|\bcode\b|\bscript\b|\bprogram\b|\bfunction\b|\bimplement\b|\bsnippet\b|\u0627\u0643\u062a\u0628|\u0643\u0648\u062f|\u0633\u0643\u0631\u064a\u0628\u062a|\u0628\u0631\u0646\u0627\u0645\u062c|\u062f\u0627\u0644\u0629|\u062f\u0627\u0644\u0647)/i;
  function askedForCode(q){ return CODE_ASK.test(String(q || '')); }

  function showRunBlocks(t, run){
    if (!t.blocks || !run) return;
    t.blocks.textContent = '';
    // One run is one object on the page. When the step list is showing, it owns the run: the code,
    // the output and the exit are in the step, and this row was a third copy of the same facts.
    var stepsShown = t.root && t.root.querySelector('ol.steps li');
    if (stepsShown){ t.blocks.hidden = true; return; }
    var hasOut = run.output !== undefined && run.output !== null && String(run.output).trim();
    var asked = askedForCode(t.question);
    // The proof that the run really happened stays, at the weight of a footnote: one quiet line under
    // the answer. The box it used to draw was heavier than the answer it sat under, so the eye went to
    // an empty box instead of to the price. Code and printed output live behind the tap.
    if (asked && run.code){
      t.blocks.appendChild(el('div', 'block-label', 'Script'));
      t.blocks.appendChild(el('pre', 'block-code', collapseBlobs(run.code)));
    }
    var exit = (run.exit === null || run.exit === undefined) ? '' : ' \u00b7 exit ' + run.exit;
    var line = document.createElement('details');
    line.className = 'run-line';
    var sum = document.createElement('summary');
    sum.textContent = 'Run the code' + exit;
    line.appendChild(sum);
    if (run.code && !asked){
      line.appendChild(el('div', 'block-label', 'Code'));
      line.appendChild(el('pre', 'block-code', collapseBlobs(run.code)));
    }
    if (hasOut){
      line.appendChild(el('div', 'block-label', 'What it printed'));
      line.appendChild(el('pre', 'block-out', collapseBlobs(String(run.output))));
    }
    t.blocks.appendChild(line);
    t.blocks.hidden = false;
    scrollDown();
  }

  // A secure box under the message. What is typed here goes from this browser straight to the safe:
  // it is never put in the conversation, never sent with a later message, and never shown again.
  // A reply that needs a credential does not render a field. It renders one button that opens the
  // safe page in its own tab, with a signed ticket naming the site the reply asked about. Nothing
  // secret is ever typed in a message, and there is no sentence beside a field reassuring anyone
  // about the field: the button says what it does and where the value goes, once.
  function vaultBox(t, d){
    var wrap = el('div', 'vault');
    var vtitle = el('div', 'vault-title');
    vtitle.appendChild(document.createTextNode('Sign in to '));
    var vname = document.createElement('bdi');
    vname.setAttribute('dir', 'ltr');
    vname.textContent = d.label || 'the site';
    vtitle.appendChild(vname);
    wrap.appendChild(vtitle);
    var open = el('button', 'vault-save', 'Open the vault page');
    var msg = el('div', 'vault-msg', '');
    wrap.appendChild(open);
    wrap.appendChild(msg);
    t.root.appendChild(wrap);
    scrollDown();
    // The tab is opened inside the click. Opening it after the ticket arrives is a popup by then,
    // and the browser blocks it, so the click would end in silence. If it is blocked anyway, the
    // message carries a link the person can press: there is always a way to the page.
    var link = el('a', 'vault-link', 'Open the vault page');
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener');
    link.hidden = true;
    wrap.appendChild(link);
    // The reply carries the ticket with the card, so the button needs nothing but a click: a browser
    // whose session lapsed since the reply can still open the link it was handed. The ask is kept for
    // a card that arrives without one, which is what an older reply looks like.
    var ready = String(d.ticket || '');
    open.addEventListener('click', function(){
      open.disabled = true;
      msg.textContent = 'Opening the vault page\u2026';
      link.hidden = true;
      var tab = window.open('', '_blank');
      function openWith(ticket, minutes){
        var url = location.origin + '/safe.html?t=' + encodeURIComponent(ticket);
        var opened = false;
        if (tab && !tab.closed){ try { tab.location.href = url; opened = true; } catch (e) { opened = false; } }
        if (!opened){
          link.href = url;
          link.hidden = false;
          msg.textContent = 'The vault page is ready. Your browser blocked the new tab, so open it here:';
        } else {
          msg.textContent = 'The vault page takes this sign-in for ' + (d.label || d.site) + ' in its own tab. The link stops working in ' + (minutes || 10) + ' minutes.';
        }
        open.disabled = false;
      }
      if (ready){ openWith(ready, d.minutes); return; }
      api('/safe-ticket', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ site: d.site, label: d.label || d.site, scope: d.scope || '' }) })
        .then(function(r){ return r.json(); })
        .then(function(r){
          if (!r || !r.ticket) throw new Error((r && r.error) || 'No ticket for the vault page.');
          openWith(r.ticket, r.minutes);
        })
        .catch(function(e){
          if (tab && !tab.closed){ try { tab.close(); } catch (err) {} }
          open.disabled = false;
          msg.textContent = 'I could not open the safe page just now, and nothing was saved. Press the button again.';
        });
    });
  }

  // The reset box. Two phases: a confirm that changes nothing until it is pressed, and a code box
  // when the site has sent one. Both live under the message, neither puts a secret in the chat, and
  // every answer says plainly whether anything changed.
  function resetBox(t, d){
    var wrap = el('div', 'vault');
    wrap.appendChild(el('div', 'vault-title', (d.label || 'Password') + ' reset'));
    var why = el('div', 'vault-why', d.phase === 'confirm'
      ? 'This changes the password and saves the new one in the vault; you will not see it. Once you agree, I ask you for the code the site sends.'
      : (d.why || ''));
    why.style.whiteSpace = 'pre-wrap';
    wrap.appendChild(why);
    var msg = el('div', 'vault-msg', '');
    var asked = false;
    // Whether the site has said anything about this reset. The note poll and the press both set it, so
    // the press deadline can tell "no answer yet" from "answered while the press was still waiting".
    var answered = false;
    // The answer to the code comes back on the safe page. This asks the worker whether it has said
    // anything yet, so the card repeats the same sentence instead of sitting there after the person
    // has done exactly what was asked. The ticket travels with the poll, so a card opened in a browser
    // with no session still hears the answer - and the poll only reads, it never spends the link.
    var noteTimer = null;
    function stopNote(){ if (noteTimer){ clearInterval(noteTimer); noteTimer = null; } }
    function watchNote(){
      if (!d.ticket || noteTimer) return;
      var tries = 0;
      function look(){
        tries += 1;
        if (tries > 150){                      // 150 x 4s: the life of the ticket
          stopNote();
          msg.textContent = 'The link expired and nothing was changed. Ask me again and I will start a fresh code.';
          scrollDown();
          return;
        }
        api('/reset-note?site=' + encodeURIComponent(d.site || '') + '&t=' + encodeURIComponent(d.ticket))
          .then(function(r){ return r.json(); })
          .then(function(o){
            if (!o || !o.note) return;
            stopNote();
            answered = true;
            msg.textContent = o.note;
            scrollDown();
          })
          .catch(function(){});
      }
      look();
      noteTimer = setInterval(look, 4000);
    }
    if (d.ticket) watchNote();
    function showShot(b64){
      var clean = String(b64 || '').replace(/^data:image\/[a-z]+;base64,/, '');
      if (!clean) return;
      var img = el('img', 'shot');
      img.setAttribute('src', 'data:image/png;base64,' + clean);
      img.setAttribute('alt', 'What the site shows');
      t.root.appendChild(img);
      scrollDown();
    }
    function askCode(prompt, shot){
      if (asked) return;
      asked = true;
      // The confirm copy under the title says "Once you agree, I ask you for the code", which is the
      // wrong sentence once the card is already asking for it and reads as a second agreement. The
      // server's own prompt wins when it sends one.
      why.textContent = prompt || 'The site sent a code to the phone. Type it on the safe page and I will finish the change.';
      // The code goes on the safe page, not in the conversation. A code that authorises a password
      // change is the same lesson as a password, one step earlier.
      var open = el('button', 'vault-save', 'Open the safe page for the code');
      wrap.appendChild(open); wrap.appendChild(msg);
      t.root.appendChild(wrap); scrollDown();
      if (open.focus) open.focus();
      showShot(shot);
      var link = el('a', 'vault-link', 'Open the safe page for the code');
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener');
      link.hidden = true;
      wrap.appendChild(link);
      open.addEventListener('click', function(){
        open.disabled = true;
        msg.textContent = 'Opening the safe page\u2026';
        link.hidden = true;
        var tab = window.open('', '_blank');
        api('/safe-ticket', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ site: d.site, label: d.label || d.site, mode: 'code', lang: d.lang || '' }) })
          .then(function(r){ return r.json(); })
          .then(function(r){
            if (!r || !r.ticket) throw new Error((r && r.error) || 'No ticket for the vault page.');
            var url = location.origin + '/safe.html?t=' + encodeURIComponent(r.ticket);
            var opened = false;
            if (tab && !tab.closed){ try { tab.location.href = url; opened = true; } catch (e) { opened = false; } }
            if (!opened){
              link.href = url;
              link.hidden = false;
              msg.textContent = 'The page is ready. Your browser blocked the new tab, so open it here:';
            } else {
              msg.textContent = 'The page takes the code on its own, and the link stops working in ' + (r.minutes || 10) + ' minutes.';
            }
            open.disabled = false;
          })
          .catch(function(e){
            if (tab && !tab.closed){ try { tab.close(); } catch (err) {} }
            open.disabled = false;
            msg.textContent = 'I could not open the safe page just now, and nothing has changed. Press the button again.';
          });
      });
    }
    if (d.phase === 'code' && d.site){
      wrap.appendChild(msg);
      t.root.appendChild(wrap); scrollDown();
      askCode('', d.shot);
      return;
    }
    if (d.phase === 'confirm' && d.site){
      var go = el('button', 'vault-save', 'Yes, change it');
      wrap.appendChild(go); wrap.appendChild(msg);
      t.root.appendChild(wrap); scrollDown();
      // The press does not sit waiting for the worker. That call stays open until the site answers -
      // measured at 47 seconds, longer than this browser waits - and a fetch rejected at that edge was
      // printed as "nothing has changed" while the worker was still waiting. So the card says it is
      // starting, the note poll above carries the answer, and only the deadline may say no answer came.
      var deadline = null;
      function stopDeadline(){ if (deadline){ clearTimeout(deadline); deadline = null; } }
      go.addEventListener('click', function(){
        go.disabled = true;
        msg.textContent = 'Starting. Nothing has changed yet; the answer comes here as soon as the site gives one.';
        scrollDown();
        stopDeadline();
        // The worker's own deadline is 45 seconds. This is that plus a margin, counted from the press,
        // and it speaks only if nothing has answered by then.
        deadline = setTimeout(function(){
          if (answered) return;
          // Sixty seconds with no answer does not prove nothing changed: the job may have reached the
          // machine and be mid-submit. So this says only what is true - it cannot be confirmed - and
          // tells the person not to lean on the old password until this page answers.
          msg.textContent = 'No answer has come back, so I cannot confirm whether the change went through. Do not rely on the old password until this page gives an answer.';
          go.disabled = false;
          scrollDown();
        }, 60000);
        api('/reset-start', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ site: d.site, label: d.label || d.site, lang: d.lang || '' }) })
          .then(function(r){ return r.json(); })
          .then(function(out){
            var o = out || {};
            if (o.status === 'needs_code'){
              answered = true; stopDeadline();
              if (go.parentNode) go.parentNode.removeChild(go);
              // needs_code is the one state this card can name itself: the site took the identifier and
              // is waiting for the code. The server's note wins when it sends one.
              msg.textContent = o.note || 'The site has taken the identifier and is waiting for the code it sent. Open the safe page for the code and type it there; the code never goes into this conversation.';
              askCode(o.prompt || '', o.shot);
              return;
            }
            answered = true; stopDeadline();
            go.disabled = false;
            // A 200 that carries no note is still not this page's place to say what happened on the site.
            msg.textContent = o.note || 'That answer carried no note, so I cannot tell you whether anything changed. Press the button again and I will ask the site once more.';
            showShot(o.shot);
            scrollDown();
          })
          // A rejected fetch is not an answer from the site, so it gets no sentence. The poll keeps
          // asking and the deadline above is the only thing allowed to say the answer never came.
          .catch(function(){});
      });
      return;
    }
    wrap.appendChild(msg);
    t.root.appendChild(wrap); scrollDown();
  }

  // ---- the machine's screen, live ----
  // The delivered frame is not the viewport: it was 1533x750 for a 1592x779 viewport. So a tap is
  // mapped through meta.deviceWidth/deviceHeight read off the frame in hand, never a hardcoded
  // ratio, because a click that lands thirty pixels from where he aimed is worse than no click.
  function liveTapPoint(tapX, tapY, shownW, shownH, meta){
    var m = meta || {};
    var dw = Number(m.deviceWidth) || 0, dh = Number(m.deviceHeight) || 0;
    if (!dw || !dh || !shownW || !shownH) return null;
    return { x: Math.round((tapX / shownW) * dw), y: Math.round((tapY / shownH) * dh) };
  }
  // Three states, and none of them may look like the others.
  //   current  - a frame arrived and streaming is true: the picture is live.
  //   asleep   - the machine answered and said streaming is false, or no machine is running at
  //              all. The panel says the machine is not available and clears the last picture; it
  //              does not keep showing an old frame as if it were the screen.
  //   dropped  - no answer at all: the worker or the connection is broken, which is not the same
  //              problem and does not get the same sentence.
  // An unchanged seq with streaming true is still 'current': nothing changed, and the picture is
  // current rather than stale. A frozen frame shown as live is the one thing that would make a
  // person stop trusting the screen.
  // The server names the state now. Frame age alone could not tell a machine that went to sleep
  // from a browser that stopped asking, so a crashed browser was reported as a sleeping machine and
  // sent the person looking in the wrong place. A machine that is up with a stale picture is a
  // dropped picture; no machine at all is asleep. It is the same server function the panel reads,
  // so the two screens cannot disagree about one machine. The old test stays as a fallback for an
  // older server.
  function liveState(frame, ok){
    if (!ok || !frame) return 'dropped';
    if (frame.state === 'current' || frame.state === 'asleep' || frame.state === 'dropped') return frame.state;
    if (frame.streaming === false) return 'asleep';
    return 'current';
  }
  function liveBox(t, data){
    var src = data || {};
    if (!src.url) return;
    var wrap = el('div', 'live');
    var head = el('div', 'live-head');
    head.appendChild(el('span', 'dot'));
    head.appendChild(el('span', null, 'Machine screen'));
    var shot = el('div', 'live-shot');
    var img = el('img');
    img.setAttribute('alt', 'Machine screen');
    shot.appendChild(img);
    var state = el('div', 'live-state', 'Connecting to the computer\u2026');
    var take = el('div', 'live-take');
    take.hidden = true;
    take.appendChild(el('span', null, 'You have control. The assistant has stopped and will do nothing until you hand it back.'));
    var back = el('button', null, 'Hand it back');
    take.appendChild(back);
    var typing = el('div', 'live-in');
    var field = el('input');
    field.setAttribute('type', 'text');
    field.setAttribute('placeholder', 'Type here, then press Enter');
    field.setAttribute('autocomplete', 'off');
    var sendBtn = el('button', null, 'Send');
    typing.appendChild(field); typing.appendChild(sendBtn);
    wrap.appendChild(head); wrap.appendChild(shot); wrap.appendChild(state); wrap.appendChild(take); wrap.appendChild(typing);
    t.root.appendChild(wrap);
    var lastSeq = -1, timer = null, dead = false;
    function say(kind, text){
      head.classList.toggle('stale', kind === 'stale');
      state.innerHTML = '';
      state.appendChild(el('span', null, text));
    }
    function post(extra){
      var body = JSON.stringify(extra);
      return fetch(src.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body })
        .then(function(r){ return r.ok ? r.json() : null; }).catch(function(){ return null; });
    }
    function paint(j, ok){
      var st = liveState(j, ok);
      if (st === 'asleep'){
        // No machine behind the panel. The last frame is removed, not left standing under the
        // sentence: a still picture above words saying it is not live is exactly what made a
        // working machine look broken. An empty screen that says why is the honest one.
        say('stale', 'The machine is not available right now, so there is no picture to show. Nothing you press here reaches it.');
        img.removeAttribute('src');
        take.hidden = true;
        return;
      }
      if (st === 'dropped'){
        say('stale', 'The live picture has dropped: nothing is arriving from the machine. That is a connection problem, not a sleeping machine, and the last picture is not live.');
        img.removeAttribute('src');
        take.hidden = true;
        return;
      }
      if (j && j.jpeg && j.seq !== lastSeq){
        img.setAttribute('src', 'data:image/jpeg;base64,' + String(j.jpeg).replace(/^data:image\/[a-z]+;base64,/, ''));
        lastSeq = j.seq;
      }
      // A poll that came back with nothing says nothing about who holds control, so it must not hide
      // a bar that is on the page. Only a real answer moves it.
      if (j && (j.control === 'person' || j.control === 'agent')) take.hidden = j.control !== 'person';
      say('current', j && j.seq === lastSeq && j.fresh === false
        ? 'Live, and nothing has changed on the page.'
        : 'Live. Tap the screen to click where you point.');
    }
    function poll(){
      if (dead) return;
      fetch(src.url, { headers: { accept: 'application/json' } })
        .then(function(r){ return r.ok ? r.json() : null; })
        .then(function(j){ paint(j, !!j); })
        .catch(function(){ paint(null, false); })
        .then(function(){ timer = setTimeout(poll, 400); });
    }
    shot.addEventListener('click', function(e){
      var r = img.getBoundingClientRect();
      var pt = liveTapPoint(e.clientX - r.left, e.clientY - r.top, r.width, r.height, lastMeta);
      if (!pt) return;
      post({ type: 'click', x: pt.x, y: pt.y });
    });
    var lastMeta = null;
    var origPaint = paint;
    paint = function(j, ok){ lastMeta = (j && j.meta) || lastMeta; origPaint(j, ok); };
    function sendText(){
      var v = String(field.value || '');
      if (!v) return;
      post({ type: 'text', text: v }).then(function(){
        return post({ type: 'key', key: 'Enter', code: 'Enter', vk: 13 });
      }).then(function(){ field.value = ''; });
    }
    sendBtn.addEventListener('click', sendText);
    field.addEventListener('keydown', function(e){ if (e.key === 'Enter'){ e.preventDefault(); sendText(); } });
    back.addEventListener('click', function(){
      post({ release: true });
      take.hidden = true;
    });
    wrap.addEventListener('click', function(e){
      if (e.target.closest('.live-shot') && lastMeta && !take.hidden) return;
    });
    // Taking control is his decision, and it is visible: the moment he taps the picture he is in
    // control, the assistant says so, and it stops until he hands it back.
    img.addEventListener('pointerdown', function(){
      if (!take.hidden) return;
      post({ takeover: true });
    });
    poll();
  }

  // The worker's honesty guard, said when a page answer came back as raw markup rather than as its
  // content. It is true and it stays for every ordinary answer. Next to a card that is about to ask for
  // a password it reads as the product breaking, so a turn that carries a reset card drops that one
  // line and nothing else. The guard itself is not weakened: no other answer loses it.
  var GUARD_LINE = /^I opened the page, but what came back was its own code/i;
  function dropGuardLine(t){
    // The condition lives here as well as at the call, so no caller can drop this line on a turn that
    // has no reset card in it.
    if (!t || !t.__reset) return;
    var node = t.answer;
    var raw = node && node.__raw;
    if (!raw) return;
    var lines = String(raw).split('\n');
    var kept = lines.filter(function(line){ return !GUARD_LINE.test(String(line).trim()); });
    if (kept.length === lines.length) return;
    renderAnswer(node, kept.join('\n'));
  }

  // The live line: what the turn is doing right now, replaced by the answer. The worker sends
  // "thinking" while it works (item 3, 19 Dec); before this the page had no handler, so the person
  // watched a still screen for the whole build.
  function showThinking(t, text){
    if (!t.__think){
      t.__think = document.createElement('div');
      t.__think.className = 'think-line';
      t.__think.style.cssText = 'margin:10px 0;padding:8px 12px;border-radius:10px;background:#f4f1ea;color:#5a5348;font-size:13px;line-height:1.5;';
      t.root.appendChild(t.__think);
    }
    t.__think.textContent = text || '';
    scrollDown();
  }
  function clearThinking(t){
    if (t.__think && t.__think.parentNode){ t.__think.parentNode.removeChild(t.__think); }
    t.__think = null;
  }

  function handle(t, ev, data){
    if (ev === 'status'){ paintTag(); }
    else if (ev === 'thinking'){ showThinking(t, data && data.text); }
    else if (ev === 'plan'){ setPlan(t, data); paintTag(); }
    else if (ev === 'code' || ev === 'step' || ev === 'retry' || ev === 'timing'){ return; }
    else if (ev === 'answer'){
      clearThinking(t);
      var ex = extractDataImages(data.text);
      renderAnswer(t.answer, ex.clean);
      if (t.__reset) dropGuardLine(t);
      showInlineImages(t, ex.images);
      showRunBlocks(t, t.ran);
      scrollDown();
      if (LOST_CONVERSATION.test(ex.clean)){
        // The server refused the old conversation. Its own sentence is on screen, so nothing is
        // added here; the id is dropped so the next message starts clean.
        setConv('');
        convChanged = false;
      } else if (convChanged){
        // The server answered in a conversation that is not the one this message was sent to: it
        // could not continue the old one and started a new one. Said once, above the answer, in the
        // notice style rather than as an error, because nothing failed.
        convChanged = false;
        var lost = el('div', 'notice', 'The earlier conversation could not be continued, so this is a new one. Nothing from it is here, and it may have expired or belonged to a different account.');
        if (t.answer.parentNode) t.answer.parentNode.insertBefore(lost, t.answer);
        else t.root.appendChild(lost);
      }
    }
    else if (ev === 'vault'){ vaultBox(t, data); }
    else if (ev === 'live'){ liveBox(t, data); }
    else if (ev === 'reset'){ t.__reset = true; dropGuardLine(t); resetBox(t, data); }
    else if (ev === 'failed'){
      // The failure goes under the answer, never over it. A half answer that a person is reading stays
      // where it is and the failure says what happened below it.
      var why = el('div', 'err', data.reason || 'That did not finish. Try again.');
      if (t.blocks && t.blocks.parentNode === t.root) t.root.insertBefore(why, t.blocks);
      else t.root.appendChild(why);
      scrollDown();
    }
    else if (ev === 'files'){
      var box = el('div', 'files');
      (data.files || []).forEach(function(f){
        if (f.image){
          // A picture the run made is shown, not described, and it stands in place of its own chip:
          // the store hands back the same bytes an image decoder would fetch, so this img and a
          // decoder see one file. A row reading "triangle.png 423 bytes" under the picture is noise.
          var img = el('img', 'shot');
          img.setAttribute('src', f.url);
          img.setAttribute('alt', f.name);
          img.setAttribute('loading', 'lazy');
          box.appendChild(img);
          return;
        }
        var a = el('a', null, f.name);
        a.setAttribute('href', f.url);
        a.setAttribute('download', f.name);
        box.appendChild(a);
        box.appendChild(el('span', 'size', f.bytes + ' bytes, kept for a day'));
      });
      t.root.appendChild(box);
      scrollDown();
    }
    else if (ev === 'memory'){
      // What the store kept, in his own words - and only when it kept something. Every turn carries
      // the decision, so the guard is on the field itself: a turn that stored nothing leaves the page
      // exactly as it is. The line repeats what was kept in the person's own words.
      var d = data || {};
      var kept = (d.store === true) || (d.stored === true);
      if (kept){
        var what = String((d.rule && d.rule.text) || (d.exp && d.exp.text) || d.text || d.kept_because || d.reason || '').trim().slice(0, 200);
        if (what){
          var mem = el('p', 'muted', 'Kept for next time: ' + what);
          mem.setAttribute('dir', 'auto');
          t.root.appendChild(mem);
          scrollDown();
        }
      }
    }
    else if (ev === 'notice'){
      // Said plainly, once, under the answer: this exchange was the free one, and an account is
      // what keeps it.
      var note = el('p', 'muted', data.text || '');
      note.setAttribute('dir', 'auto');
      t.root.appendChild(note);
      scrollDown();
    }
    else if (ev === 'metrics'){
      // Facts about the run only. No step count and no list of what the steps were: the shape of the
      // work stays off the screen.
      t.meta.textContent = plural(data.llmCalls, 'model call', 'model calls') + ' \u00b7 ' +
        plural(data.sandboxRuns, 'run', 'runs') + ' \u00b7 ' + data.seconds + ' s';
      t.meta.hidden = !document.body.classList.contains('show-cost');
    }
  }

  // The ? control: the only place the per-answer counters and the build id are shown.
  (function(){
    var why = document.getElementById('why');
    var build = document.getElementById('build');
    if (!why) return;
    var aboutLink = document.getElementById('aboutLink');
    why.addEventListener('click', function(){
      var on = document.body.classList.toggle('show-cost');
      if (build) build.hidden = !on;
      if (aboutLink) aboutLink.hidden = !on;
      [].forEach.call(document.querySelectorAll('.meta'), function(m){ m.hidden = !on; });
      why.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  })();

  // The drawer tag describes the thread, not the traffic. It may only claim work when something on the
  // page is visibly working, so an event that renders nothing cannot move it.
  function paintTag(){
    if (!busy){ tag.textContent = 'Ready'; return; }
    // The newest turn is the one that is running. Reading the first answer in the thread meant that
    // once any turn had an answer, every later run claimed work it did not have.
    var turns = thread.querySelectorAll('.turn');
    var last = turns.length ? turns[turns.length - 1] : null;
    // A folded step list is not on the page, so it cannot be what the tag is describing: the tag
    // follows what is visible, never a step the person cannot see.
    var list = last ? last.querySelector('ol.steps:not([hidden])') : null;
    var running = list ? list.querySelector('li.running') : null;
    if (running){
      var rows = running.parentNode.children;
      tag.textContent = 'Step ' + (Array.prototype.indexOf.call(rows, running) + 1);
      return;
    }
    if (last && last.querySelector('.working:not(.stopped)')){ tag.textContent = 'Working'; return; }
    // A list of steps on the page is work the person can see, even before one of them is running.
    if (list && list.querySelector('li')){ tag.textContent = 'Working'; return; }
    // An answer on the page is visible work even when no step is running. The text arrives a character
    // at a time, so the mark the answer leaves on the turn is the proof it is there, not its text.
    var ans = last ? last.querySelector('.answer') : null;
    if (ans && (ans.textContent.trim() || last.hasAttribute('data-answer'))){ tag.textContent = 'Working'; return; }
    // Nothing on the page is working, so the tag says what the page shows rather than inventing work.
    tag.textContent = 'Ready';
  }


  function go(){
    if (busy) return;
    var text = input.value.trim();
    if (!text) return;
    input.value = ''; autosize();
    run(newTurn(text), text);
  }

  // One run. The retry button calls run() again with the same turn and the same text, so a second
  // attempt travels the identical path instead of a special one.
  function run(t, text){
    busy = true; sendBtn.disabled = true;

    // What the user is told while the request is in flight. It claims only what is true: the request
    // went out and no answer has come back yet. Nothing here pretends to know what the server is doing.
    var work = el('div', 'working');
    work.setAttribute('role', 'status');
    work.setAttribute('aria-live', 'polite');
    var dot = el('span', 'dot');
    // "Working" on its own reads as the app being busy with something, not as this request having
    // gone out. This says both things and claims nothing beyond them.
    var label = el('span', 'label', 'Sent, waiting for the reply');
    work.appendChild(dot); work.appendChild(label);
    t.answer.appendChild(work);
    paintTag();
    scrollDown();

    // Past ten seconds the same word stops being information. It changes once, and stays changed.
    // A drawing is slower than a question: the run has to make the picture before it can answer. The
    // line used to call the reply late after ten seconds, which was the page inventing a failure the
    // server had not reported. It now waits longer than the worker does, and longer still for a
    // drawing, and it says only that the work is still going.
    var drawingAsk = /draw|drawing|picture|image|photo|sketch|paint|\u0627\u0631\u0633\u0645|\u0635\u0648\u0631\u0629|\u0635\u0648\u0631|\u0631\u0633\u0645/i.test(text);
    var slow = setTimeout(function(){
      label.textContent = drawingAsk
        ? 'Still working. A drawing takes longer than a question.'
        : 'Still working.';
    }, drawingAsk ? 60000 : 30000);

    // The stopped line is the last thing the turn says, so finish() must not sweep it away with the
    // working line. Only the working state is disposable.
    var stopped = false;
    function clearWork(){
      clearTimeout(slow);
      if (stopped) return;
      if (work && work.parentNode) work.parentNode.removeChild(work);
      paintTag();
    }

    // The browser's own failure sentences arrive in English and are never pasted through as they
    // are: each one is mapped to a sentence that says what happened and what to do about it.
    // A dropped connection and a run that stopped are different things. When the page cannot tell
    // them apart it says that instead of picking one.
    function errText(e){
      var m = String((e && e.message) || e || '');
      if (/failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(m))
        return 'The connection dropped before the answer finished. It is not clear whether the work completed, so send it again if you need the result.';
      if (/abort/i.test(m))
        return 'The request took longer than this page waits, so the page stopped listening. Send it again.';
      return 'Something went wrong, and the page cannot tell whether the connection dropped or the work stopped. The details are in the title on the message.';
    }

    // The server's refusals are English. The ones this app actually produces get a plain sentence;
    // anything unrecognised keeps the server's own words rather than a made-up translation.
    function refusalText(status, m){
      if (status === 429) return 'Busy right now, try again in a moment.';
      if (status === 400) return 'The request was not understood.';
      // The server sends the sentence that says WHICH limit was hit and what to do about it
      // ('You have used the one free message. Sign in with Google and you can keep going.').
      // Replacing it with 'The request was refused.' is how a stranger's first impression became
      // a wall with no door: measured 18 Dec, a guest's second message read exactly that.
      if (status === 403) return (m && String(m).trim().length > 12) ? m : 'The request was refused. Sign in and you can keep going.';
      if (status >= 500) return 'The server went down while running the request.';
      return m;
    }

    var headers = { 'content-type': 'application/json' };
    if (token()) headers.authorization = 'Bearer ' + token();
    var vid = visitorId();
    if (vid) headers['x-nufena-visitor'] = vid;
    if (touched) headers['x-nf-gesture'] = '1';

    // The conversation this message is sent to. If the server answers with a different one it could
    // not continue this thread and started a new one, and the person is told once, here, because
    // otherwise the thread simply stops growing and reads as lost work.
    convSent = currentConv || '';
    convChanged = false;

    var idle = null, midStopped = false;
    // What the worker has said about the computer, for this turn only. Two events carry it, neither
    // with a queue identifier: "machine" with a pending count, and "run-end" with whether sending the
    // same request again is safe. They decide one thing - whether the page may offer Try again when
    // its own clock runs out before the run ended. Silence is not evidence that nothing was sent: the
    // stream can die before the first event, so without an explicit safe run-end there is no button.
    var machineView = { pending: 0, terminal: null };
    function machineEvent(ev, data){
      var v = { pending: Number(machineView.pending || 0), terminal: machineView.terminal || null };
      if (ev === 'machine'){
        var n = Number((data && data.pending) || 0);
        if (isFinite(n) && n >= 0) v.pending = n;
      }
      if (ev === 'run-end'){
        v.terminal = {
          machine: (data && data.machine) === 'open' ? 'open' : 'idle',
          replay: (data && data.replay) === 'safe' ? 'safe' : 'unsafe'
        };
      }
      machineView = v;
    }
    // Only a verified failure before any effectful dispatch earns a button: run-end with replay
    // safe. Anything else keeps the partial or completed answer and offers nothing.
    function stoppedByClock(reason){
      var term = machineView.terminal;
      var pending = Number(machineView.pending || 0);
      if (term && term.replay === 'safe' && term.machine === 'idle' && pending === 0){
        return {
          retry: true,
          label: reason === 'idle'
            ? 'The answer started and then went quiet, so the page stopped waiting. What arrived is above, unchanged.'
            : 'The answer stopped halfway and never finished. What arrived is above; send it again if you need the rest.'
        };
      }
      if (term && term.machine === 'open' || pending > 0){
        return { retry: false, label: 'The answer stopped before it finished, and this one may still be running on the computer: I cannot tell from here whether it did. I am not offering to send it again, because two copies could run at once.' };
      }
      if (term && term.replay === 'unsafe'){
        return { retry: false, label: 'The answer stopped before it finished, and work from this request has already happened, so I am not offering to run it again. What arrived is above, unchanged.' };
      }
      return { retry: false, label: 'The connection stopped before this run ended, so I cannot tell whether it finished or whether anything was sent on. I am not offering to send it again automatically; what arrived is above, unchanged.' };
    }
    var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
    var watchdog = ctl ? setTimeout(function(){ ctl.stalled = true; ctl.abort(); }, RUN_TIMEOUT) : null;
    function stopWatchdog(){ if (watchdog){ clearTimeout(watchdog); watchdog = null; } }

    fetch(RUN_URL, {
      method: 'POST',
      headers: headers,
      signal: ctl ? ctl.signal : undefined,
      // The file travels with the question. Without this id the upload succeeded and the answer
      // never saw it, which is the defect the old ?attach=1 gate was hiding.
      body: JSON.stringify({ request: text, conversation: currentConv || '', attach: attached ? attached.id : '' })
    }).then(function(res){
      stopWatchdog();
      // The file went with the question, so the chip has done its job. Clearing it here means the
      // next message is not sent with a file the person already used.
      if (attached){ attached = null; paintAttach(); }
      if (res.status === 401){
        clearWork();
        dropToken();
        showGate('Sign in again to keep your chats and files.');
        input.value = text; autosize();
        t.root.appendChild(el('div', 'notice', 'You need to sign in to run this request.'));
        finish();
        return;
      }
      if (!res.ok || !res.body){
        return res.text().then(function(txt){
          clearWork();
          var m = txt.slice(0, 300), j = null;
          try { j = JSON.parse(txt); if (j && j.error) m = j.error; } catch (e) {}
          // A refusal is never an answer. It says so in its own shape, in the notice style, and the
          // answer slot stays empty.
          // The reason goes in the text a person can read. A tooltip is not a reason: on a phone
          // there is no hover, so the sentence explaining a refusal existed only for a mouse and
          // every visitor on the device most of them use got a wall with no door (measured 18 Dec).
          var whyShown = refusalText(res.status, m);
          var whyMore = (m && String(m).trim() && String(m).trim() !== whyShown) ? ' - ' + String(m).trim() : '';
          var note = el('div', 'notice', 'Not run: ' + whyShown + whyMore);
          note.title = String(m || whyShown);
          t.root.appendChild(note);
          if (j && j.need === 'account') showGate('Create an account to run anything: pick a username and a password.');
          if (j && j.blocked === 'automated') showGate('This page is for people. If you are a program, make an API key in Settings.');
          finish();
        });
      }
      var reader = res.body.getReader();
      var dec = new TextDecoder();
      var buf = '', first = true;
      // The events that actually render. Anything else leaves the working line where it is.
      var RENDERS = { answer: 1, vault: 1, live: 1, reset: 1, failed: 1, files: 1, notice: 1 };

      // The answer has started, so the working line is gone. From here the only honest thing to say
      // about silence is that nothing has moved, and only after it has actually stopped moving.
      function bumpIdle(){
        clearTimeout(idle);
        if (midStopped) return;
        idle = setTimeout(function(){
          midStopped = true;
          try { reader.cancel(); } catch (e) {}
          stallOut();
        }, STREAM_IDLE);
      }

      function stallOut(){
        var box = el('div', 'working stopped');
        box.setAttribute('role', 'status');
        var verdict = stoppedByClock('idle');
        box.appendChild(el('span', 'label', verdict.label));
        if (verdict.retry){
          var again = el('button', 'retry', 'Try again');
          again.type = 'button';
          // The half answer stays where it is and is marked as stopped. The second attempt is a new
          // turn, because a new attempt must not write itself into the answer that already failed.
          again.addEventListener('click', function(){
            if (box.parentNode) box.parentNode.removeChild(box);
            run(newTurn(text), text);
          });
          box.appendChild(again);
        }
        t.answer.appendChild(box);
        paintTag();
        scrollDown();
        finish();
      }

      function pump(){
        return reader.read().then(function(r){
          if (r.done) return finish();
          if (!midStopped) bumpIdle();
          buf += dec.decode(r.value, { stream: true });
          var cut;
          while ((cut = buf.indexOf('\n\n')) >= 0){
            var chunk = buf.slice(0, cut);
            buf = buf.slice(cut + 2);
            var ev = 'message', data = null;
            chunk.split('\n').forEach(function(line){
              if (line.indexOf('event:') === 0) ev = line.slice(6).trim();
              else if (line.indexOf('data:') === 0){
                try { data = JSON.parse(line.slice(5).trim()); } catch (e) { data = null; }
              }
            });
            // The line goes only when something is actually on screen to replace it. A conversation
            // event renders nothing, so clearing on it would hand the user a blank screen again.
            if (ev === 'conversation' && data && data.id){
              if (convSent && data.id !== convSent) convChanged = true;
              setConv(data.id);
            } else if (ev === 'step' && data && (data.status === 'done' || data.status === 'thin')){
              if (first){ first = false; clearWork(); }
              // Only the step that actually carried a script is the run whose code and output belong
              // under the answer. The answer step reports prose in the same field and would overwrite it.
              if (data.code) t.ran = { code: data.code, lang: data.lang || '', output: data.output, exit: data.exit };
              setOutput(t, data.index, data);
              setStep(t, data.index, data.status, data);
            } else if (ev === 'step' && data){
              if (first){ first = false; clearWork(); }
              setStep(t, data.index, data.status, data);
              paintTag();
            } else if (ev === 'plan' && data){
              // The plan lands before any step does. It renders where it lands and the working line
              // stays until a real step takes over, because an empty list and a cleared line would
              // be a blank screen at the moment the run started.
              setPlan(t, data);
              paintTag();
            } else if (ev === 'machine' && data){
              machineEvent('machine', data);
            } else if (ev === 'run-end' && data){
              machineEvent('run-end', data);
            } else if (ev === 'model' && data){
              relayModel(data);
            } else if (data){
              // Only an event that puts something on the page may take the working line away. A status
              // or timing event renders nothing, so clearing on it left a blank screen with the line
              // gone and nothing in its place, at the exact moment the person was waiting for a sign.
              if (first && RENDERS[ev]){ first = false; clearWork(); }
              handle(t, ev, data);
            }
          }
          return pump();
        });
      }
      // The clock starts with the first read, not with the first chunk: a body that never delivers
      // anything is the same silence as one that stops delivering.
      bumpIdle();
      return pump();
    }).catch(function(e){
      stopWatchdog();
      if (ctl && ctl.stalled){
        // Nothing came back in time. The line stops claiming that work is happening, says plainly
        // that nothing arrived, and offers the run again. The composer is already usable again by
        // the time this is on screen.
        stopped = true;
        clearTimeout(slow);
        if (dot.parentNode) dot.parentNode.removeChild(dot);
        work.className = 'working stopped';
        var verdict = stoppedByClock('watchdog');
        label.textContent = verdict.label;
        if (verdict.retry){
          var again = el('button', 'retry', 'Try again');
          again.type = 'button';
          again.addEventListener('click', function(){
            if (work.parentNode) work.parentNode.removeChild(work);
            run(t, text);
          });
          work.appendChild(again);
        }
        scrollDown();
      } else {
        clearWork();
        var whyBox = el('div', 'err', errText(e));
        if (e && e.message) whyBox.title = String(e.message);
        t.root.appendChild(whyBox);
      }
      finish();
    });

    // A lane that has to be counted against this visitor's own address is called from here, not
    // from the server: the prompt goes browser -> lane, and the answer comes back on a second
    // request that the waiting run picks up.
    function relayModel(m){
      if (!m || !m.rid || !m.url) return;
      fetch(m.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: m.body })
        .then(function(r){ return r.text().then(function(txt){ relayAnswer(m.rid, r.status, txt); }); })
        .catch(function(e){ relayAnswer(m.rid, 0, String((e && e.message) || e)); });
    }

    function relayAnswer(rid, status, text){
      var h = { 'content-type': 'application/json' };
      if (token()) h.authorization = 'Bearer ' + token();
      if (touched) h['x-nf-gesture'] = '1';
      fetch(RELAY_URL, { method: 'POST', headers: h, body: JSON.stringify({ rid: rid, status: status, text: String(text || '').slice(0, 200000) }) }).catch(function(){});
    }

    function finish(){
      clearTimeout(idle);
      clearWork();
      busy = false; sendBtn.disabled = false;
      paintTag();
      input.focus();
      // A guest who just ran something is the person the offer is for, not someone who arrived.
      offerSignIn();
    }
  }

  // ---- Files and Settings -------------------------------------------------
  var panel = document.getElementById('panel');
  var panelTitle = document.getElementById('panelTitle');
  var panelBody = document.getElementById('panelBody');
  document.getElementById('panelClose').addEventListener('click', function(){ panel.hidden = true; panelBody.innerHTML = ''; });
  panel.addEventListener('click', function(e){ if (e.target === panel){ panel.hidden = true; panelBody.innerHTML = ''; } });

  /* ---------------- sending a file ----------------
   * Off unless the link says ?attach=1, because the turn that answers does not read an attachment
   * yet: the upload works, and offering a control whose file is then ignored is the exact defect this
   * product spent the day removing. It goes on for everyone in the same commit that makes the answer
   * read what arrived.
   */
  // On for everyone. It was behind ?attach=1 because the answer did not read an attachment, and a
  // control whose file is ignored is a lie. Two things changed together: the worker reads the file
  // (attachmentTurn, keyed by the id this page now sends with the request), and the chip shows the
  // file before it goes. A paperclip that does nothing when pressed is the same lie in a quieter
  // form - he pressed it and nothing happened at all.
  var ATTACH_ON = true;
  var attached = null;
  function bytesLabel(n){
    var b = Number(n || 0);
    if (b >= 1048576) return (Math.round(b / 104857.6) / 10) + ' MB';
    if (b >= 1024) return Math.round(b / 1024) + ' KB';
    return b + ' B';
  }
  function paintAttach(){
    var row = document.getElementById('attachRow');
    if (!row) return;
    row.innerHTML = '';
    row.hidden = !attached;
    if (!attached) return;
    var chip = document.createElement('span');
    chip.className = 'attach-chip';
    var nm = document.createElement('b'); nm.textContent = attached.name;
    chip.appendChild(nm);
    chip.appendChild(document.createTextNode(bytesLabel(attached.bytes) + (attached.kind === 'image' ? ' · picture' : (attached.kind === 'binary' ? ' · binary, sent as text' : ' · text'))));
    var x = document.createElement('button');
    x.type = 'button'; x.textContent = '\u00d7'; x.setAttribute('aria-label', 'Remove the file');
    x.onclick = function(){ attached = null; paintAttach(); };
    chip.appendChild(x);
    row.appendChild(chip);
  }
  function attachError(text){
    var row = document.getElementById('attachRow');
    if (!row) return;
    row.hidden = false;
    row.innerHTML = '';
    var p = document.createElement('span');
    p.className = 'attach-err';
    p.textContent = text;
    row.appendChild(p);
  }
  function wireAttach(){
    var btn = document.getElementById('attachBtn');
    var inp = document.getElementById('attachInput');
    if (!btn || !inp || !ATTACH_ON) return;
    btn.hidden = false;
    btn.onclick = function(){ inp.click(); };
    inp.onchange = function(){
      var f = inp.files && inp.files[0];
      inp.value = '';
      if (!f) return;
      if (!token()) { attachError('Sign in first, then the file has somewhere to go.'); return; }
      var fr = new FileReader();
      fr.onload = function(){
        var b64 = String(fr.result || '').split(',')[1] || '';
        api('/attach', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: f.name, mime: f.type || '', b64: b64 })
        }).then(function(r){
          return r.json().then(function(j){ return { ok: r.ok, j: j }; });
        }).then(function(g){
          if (!g.ok || !g.j || !g.j.ok) {
            attachError((g.j && g.j.error) ? g.j.error : 'The file could not be sent.');
            return;
          }
          attached = g.j;
          paintAttach();
        }).catch(function(){
          attachError('The connection dropped before the file arrived.');
        });
      };
      fr.readAsDataURL(f);
    };
  }

  // A visitor who has not signed in still gets one message, and the worker can only give it to a
  // visitor it can recognise. This is a random string made once and kept in local storage: no
  // fingerprinting, no device hints, nothing about the person in it. Clearing storage makes a new
  // id, which is why the worker also counts the free message against the network the request came
  // from, so a new id from the same place does not refill it.
  function visitorId(){
    try {
      var k = 'nufena.vid';
      var v = localStorage.getItem(k);
      if (!v) {
        var bytes = new Uint8Array(16);
        if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes); else for (var i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
        v = Array.prototype.map.call(bytes, function(b){ return ('0' + b.toString(16)).slice(-2); }).join('');
        localStorage.setItem(k, v);
      }
      return v;
    } catch (e) { return ''; }
  }
  function api(path, opts){
    var o = opts || {};
    o.headers = o.headers || {};
    if (token()) o.headers.authorization = 'Bearer ' + token();
    var vid = visitorId();
    if (vid) o.headers['x-nufena-visitor'] = vid;
    return fetch((API_BASE || '') + path, o);
  }
  // A request can fail in two ways that look the same to the person: the browser can refuse it
  // before it is sent (a blocked preflight rejects with no status and no bytes, so the server never
  // sees it), or the server can answer and say no. Both have to reach the screen in words.
  function whyNot(r){
    return r.text().then(function(txt){
      var m = '';
      try { var j = JSON.parse(txt); if (j && j.error) m = j.error; } catch (e) {}
      return m || ('The server answered ' + r.status + '.');
    });
  }
  function notDone(e){
    var m = (e && e.message) ? String(e.message) : '';
    return 'That was not deleted' + (m ? ': ' + m : '.') + ' Nothing changed. Try again.';
  }
  function nfmt(n){
    return String(n == null ? 0 : n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  // The cap cuts a long file when it is saved, and the listing says which ones were cut. A row that
  // printed only the stored size made a cut picture and a whole one look identical.
  function sizeLine(f){
    if (!f) return '';
    var stored = (typeof f.chars === 'number') ? f.chars : f.bytes;
    if (f.truncated){
      var had = (typeof f.of === 'number') ? f.of : null;
      return (had ? (nfmt(stored) + ' of ' + nfmt(had)) : nfmt(f.bytes) + ' bytes') + ', cut when it was saved';
    }
    return nfmt(f.bytes) + ' bytes';
  }
  // The worker answers a delete with what actually left, by name. Passing that on is the difference
  // between a row blinking out and a person knowing it worked.
  function saidDeleted(j, asked){
    var names = (j && j.names) || [];
    var n = (j && typeof j.deleted === 'number') ? j.deleted : (names.length || 0);
    if (n > 0 && names.length === 1) return 'Deleted ' + names[0] + '.';
    if (n > 0 && names.length > 1) return 'Deleted ' + n + ' files: ' + names.slice(0, 4).join(', ') + (names.length > 4 ? ', and more' : '') + '.';
    if (n > 0) return 'Deleted ' + n + ' files.';
    if (asked) return 'Nothing was deleted: the server did not have ' + asked + '.';
    return 'Nothing was deleted: the server had no files to remove.';
  }

  // ---- a frame set in the workspace becomes a real mp4, in this page ----
  // A run can leave one picture per frame, named in order. The page fetches those pictures by name
  // from the same store the Files panel lists, draws them onto a canvas and records it. Chrome
  // records mp4 itself, so there is no library and no server step. The numbers printed afterwards
  // are read back from the file that was produced, not from what the recorder was asked for.
  function frameSet(files){
    var groups = {};
    files.forEach(function(f){
      var m = String(f.name).match(/^(.*?)(\d+)\.(png|jpe?g|webp)$/i);
      if (!m) return;
      var key = m[1] + '|' + m[3].toLowerCase();
      (groups[key] = groups[key] || []).push({ n: Number(m[2]), name: f.name });
    });
    var best = null;
    Object.keys(groups).forEach(function(k){
      var g = groups[k];
      if (g.length >= 2 && (!best || g.length > best.length)) best = g;
    });
    if (!best) return null;
    best.sort(function(a, b){ return a.n - b.n; });
    // A run can write more frames than the store keeps, and what it loses is not the tail: measured
    // on 260 written against a 200 ceiling, 60 were dropped from the middle and the answer still
    // said it wrote 260. Count the holes so the clip is never silently shorter than the run claims.
    var missing = 0;
    for (var i = 1; i < best.length; i++) missing += Math.max(0, best[i].n - best[i - 1].n - 1);
    return { names: best.map(function(x){ return x.name; }), missing: missing, first: best[0].n };
  }

  function mp4Here(){
    return typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42001f');
  }

  function decodeFrameBytes(buf, type){
    if (typeof ImageDecoder !== 'undefined'){
      var dec = new ImageDecoder({ data: buf, type: type });
      return dec.tracks.ready.then(function(){ return dec.decode({ frameIndex: 0 }); }).then(function(d){ return d.image; });
    }
    return createImageBitmap(new Blob([buf], { type: type }));
  }

  // The clip runs at the rate the frames are drawn at. If the browser cannot keep that rate, the
  // file comes out slower and the caller prints the rate measured from the file, never the wish.
  function makeVideo(names, fps, progress){
    var W = 480, H = 270;
    return new Promise(function(resolve, reject){
      var frames = [], i = 0;
      function pull(){
        if (i >= names.length) return record();
        progress('Fetching frame ' + (i + 1) + ' of ' + names.length + '\u2026');
        api('/files?name=' + encodeURIComponent(names[i])).then(function(r){
          if (!r.ok) throw new Error('frame ' + names[i] + ': the server answered ' + r.status);
          var type = (r.headers.get('content-type') || 'image/png').split(';')[0];
          return r.arrayBuffer().then(function(buf){ return decodeFrameBytes(buf, type); });
        }).then(function(img){ frames.push(img); i++; pull(); }).catch(reject);
      }
      function record(){
        if (!mp4Here()) return reject(new Error('this browser cannot record mp4'));
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var ctx = cv.getContext('2d');
        var rec = new MediaRecorder(cv.captureStream(fps), { mimeType: 'video/mp4;codecs=avc1.42001f', videoBitsPerSecond: 800000 });
        var chunks = [];
        rec.ondataavailable = function(e){ if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function(){
          var blob = new Blob(chunks, { type: 'video/mp4' });
          var url = URL.createObjectURL(blob);
          var v = document.createElement('video');
          v.src = url; v.muted = true; v.playsInline = true;
          v.onerror = function(){ URL.revokeObjectURL(url); reject(new Error('the mp4 did not load back')); };
          v.onloadedmetadata = function(){
            var played = 0;
            if (v.requestVideoFrameCallback){
              var cb = function(){ played++; v.requestVideoFrameCallback(cb); };
              v.requestVideoFrameCallback(cb);
            }
            v.onended = function(){
              URL.revokeObjectURL(url);
              resolve({ blob: blob, bytes: blob.size, duration: v.duration, width: v.videoWidth,
                height: v.videoHeight, frames: played || frames.length, drawn: frames.length, fps: fps });
            };
            v.play().catch(function(){});
            setTimeout(function(){ if (v.onended) v.onended(); }, 20000);
          };
        };
        rec.start();
        var k = 0;
        (function draw(){
          if (k >= frames.length){ rec.stop(); return; }
          ctx.drawImage(frames[k], 0, 0, W, H);
          k++;
          progress('Recording frame ' + k + ' of ' + frames.length + '\u2026');
          setTimeout(draw, 1000 / fps);
        })();
      }
      pull();
    });
  }

  function openPanel(title){
    panelTitle.textContent = title;
    panelBody.innerHTML = '';
    panel.hidden = false;
    return panelBody;
  }

  // One list, one place. It opens from the account button on a phone and closes the moment a choice
  // is made, so the panel or the conversation behind it is what the person sees next.
  var drawerWrap = document.getElementById('drawerWrap');
  function closeDrawer(){ if (drawerWrap) drawerWrap.hidden = true; }
  document.getElementById('acctBtn').addEventListener('click', function(e){
    e.stopPropagation(); if (drawerWrap) drawerWrap.hidden = false;
  });
  document.getElementById('drawerScrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape') closeDrawer(); });
  document.getElementById('drawer').addEventListener('click', function(e){
    if (e.target.closest('button,a')) setTimeout(closeDrawer, 0);
  });
  document.getElementById('chatsBtn').addEventListener('click', function(){ showChats(); });
  document.getElementById('who').addEventListener('click', function(){ showAccount(); });
  document.getElementById('topNew').addEventListener('click', function(){ document.getElementById('newChat').click(); });
  document.getElementById('safeBtn').addEventListener('click', function(){ showSafe(); });
  // The drawer's own items. They carry their own ids because the rail already owns the names, and a
  // duplicated id would leave the phone's copy with no listener at all: it would close and do nothing.
  document.getElementById('drawerAcct').addEventListener('click', function(){ showAccount(); });
  // The panel tab cannot mint its own renewal - it is a different origin, so it has no session and
  // never will. It asks this tab, and this tab answers, because this tab is the one that is signed
  // in. A message rather than a timer on both sides: the panel is in front and this tab is in the
  // background most of the time, and a backgrounded tab's timers are throttled to nothing while its
  // message handler still runs. A link that arrived some other way has no opener, asks nobody, and
  // dies at ten minutes, which is the point of a ten-minute link.
  window.addEventListener('message', function(e){
    if (e.origin !== 'https://nufena-agent.kodeai.workers.dev') return;
    if (!e.data || e.data.nufena !== 'want-link') return;
    if (!token()) return;
    api('/api/machine/viewlink', { method: 'POST' })
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(d){
        if (!d || !d.t) return;
        try { e.source.postMessage({ nufena: 'link', t: d.t, exp: d.exp }, 'https://nufena-agent.kodeai.workers.dev'); } catch (err) {}
      })
      .catch(function(){});
  });
  document.getElementById('dNew').addEventListener('click', function(){ document.getElementById('newChat').click(); });
  document.getElementById('dChats').addEventListener('click', function(){ showChats(); });
  document.getElementById('dFiles').addEventListener('click', function(){ showFiles(); });
  document.getElementById('dSafe').addEventListener('click', function(){ showSafe(); });
  document.getElementById('dSettings').addEventListener('click', function(){ showSettings(); });
  paintAccount(); paintGreeting(); paintInvite();
  // Which door this session came through, asked once, so the control can say it rather than guess.
  if (token()) api('/whoami').then(function(r){ return r.ok ? r.json() : null; }).then(function(j){
    if (j && j.header_used){ sessionVia = j.header_used === 'google' ? 'google' : ''; }
    // The account knows its own name, so a browser that never stored it still greets correctly.
    if (j && j.account && (j.account.name || j.account.email)){
      if (!personName() && !email()) setPerson(j.account.name || '', j.account.email || '');
    }
    if (j && typeof j.founder === 'number'){
      founderN = j.founder;
      founderShown = !!j.founder_shown;
      if (j.founder_limit) founderLimit = Number(j.founder_limit) || founderLimit;
    }
    paintAccount(); paintGreeting();
  }).catch(function(){});
  document.getElementById('filesBtn').addEventListener('click', function(){ showFiles(); });
  document.getElementById('settingsBtn').addEventListener('click', function(){ showSettings(); });

  function showFiles(said, tries){
    var b = openPanel('Files');
    b.appendChild(el('p', 'muted', 'Your files stay here for next time. The machine does not: every run gets a new machine, so what a run writes stays.'));
    if (said) b.appendChild(el('p', 'muted', said));
    // The route that works, said where a person looks for what a run left behind: the drawing tool
    // answers a frame request with one picture or a slideshow, while a program that saves the frames
    // gives a set this panel can record. Measured: 24 frames in 4.7 s, 260 in 11 s.
    b.appendChild(el('p', 'muted', 'Making a video? Ask for a program that draws and saves the frames: one picture per frame, with the number in the name. The drawing tool on its own gives you one picture or a slideshow.'));
    // One store. The panel lists what GET /files?name=X serves, so a row that disappears here is a
    // name the fetch route no longer has. Listing the conversation's copy instead left a person
    // looking at a file they could not delete: it left the panel and stayed in the workspace.
    var listUrl = '/files';
    // Deleting has to reach both places a file can sit in: the workspace the next run restores, and
    // the saved conversation it was written in. Asking only one of them left the row on screen.
    // A refusal is not a delete. The old chain went straight on to redraw the list, so a request
    // the browser blocked looked like it worked, and a request the server refused looked the same.
    var delOne = function(name){
      var ws = '/files' + (name ? '?name=' + encodeURIComponent(name) : '');
      var conv = currentConv
        ? '/conversation-files?id=' + encodeURIComponent(currentConv) + (name ? '&name=' + encodeURIComponent(name) : '')
        : '';
      return api(ws, { method: 'DELETE' }).then(function(r){
        if (!r.ok) return whyNot(r).then(function(m){ throw new Error(m); });
        return r.json().catch(function(){ return null; }).then(function(j){
          return conv ? api(conv, { method: 'DELETE' }).then(function(r2){
            if (!r2.ok) return whyNot(r2).then(function(m){
              throw new Error('the file left the workspace, but its copy in this chat did not: ' + m);
            });
            return j;
          }) : j;
        });
      });
    };
    api(listUrl).then(function(r){
      if (r.status === 401) return { locked: true };
      return r.json();
    }).then(function(j){
      if (j && j.locked){
        b.appendChild(el('p', 'muted', 'Sign in first, and then your files show up here.'));
        return;
      }
      var files = (j && j.files) || [];
      if (!files.length){
        // The workspace arrives after the answer is sent, so a list read straight after a reply can
        // be empty while the files are still on their way. Ask again before telling anyone there is
        // nothing, and stop the moment the panel is closed or replaced.
        var waited = tries || 0;
        if (waited < 12){
          b.appendChild(el('p', 'muted', 'Waiting for the files from the last answer\u2026'));
          setTimeout(function(){
            if (panelTitle.textContent === 'Files' && !panel.hidden) showFiles(said, waited + 1);
          }, 5000);
          return;
        }
        b.appendChild(el('p', 'muted', 'Nothing saved yet. Any file a run writes is saved here for your next message.'));
        return;
      }
      files.forEach(function(f){
        var row = el('div', 'row');
        row.appendChild(el('span', 'nm', f.name));
        var sz = el('span', 'sz', sizeLine(f));
        row.appendChild(sz);
        // A picture is kept as base64, four characters for every three bytes, so the store's number
        // is not the size the fetch route serves. The served size is the honest one, and a picture
        // is small enough to ask for it.
        if (/^img:/.test(f.name) && !f.truncated){
          api('/files?name=' + encodeURIComponent(f.name)).then(function(r){
            var n = r.ok ? r.headers.get('content-length') : '';
            if (n) sz.textContent = nfmt(Number(n)) + ' bytes';
          }).catch(function(){});
        }
        var del = el('button', null, 'Delete');
        var rowMsg = el('span', 'sz bad', '');
        del.addEventListener('click', function(){
          del.disabled = true;
          rowMsg.textContent = '';
          delOne(f.name).then(function(j){ showFiles(saidDeleted(j, f.name)); }).catch(function(e){
            del.disabled = false;
            rowMsg.textContent = notDone(e);
          });
        });
        row.appendChild(del);
        row.appendChild(rowMsg);
        b.appendChild(row);
      });
      var allNote = el('div', 'note', '');
      var all = el('button', null, 'Delete all my files');
      all.addEventListener('click', function(){
        all.disabled = true;
        allNote.textContent = '';
        delOne('').then(function(j){ showFiles(saidDeleted(j, '')); }).catch(function(e){
          all.disabled = false;
          allNote.textContent = notDone(e);
        });
      });
      b.appendChild(allNote);
      b.appendChild(all);
      var set = frameSet(files);
      if (set){
        var vNote = el('div', 'note', set.missing
          ? 'These frames have ' + set.missing + ' numbers missing, so the clip will be shorter than the run said it wrote.'
          : '');
        var vGo = el('button', null, 'Make a video from ' + set.names.length + ' frames');
        var vOut = el('div', '');
        vGo.addEventListener('click', function(){
          vGo.disabled = true;
          vNote.textContent = 'Fetching ' + set.names.length + ' frames\u2026';
          var fps = Math.min(24, Math.max(1, Math.round(set.names.length / 6)));
          makeVideo(set.names, fps, function(line){ vNote.textContent = line; }).then(function(res){
            vGo.disabled = false;
            vGo.textContent = 'Make the video again';
            var rate = res.duration > 0 ? (res.frames / res.duration) : 0;
            vNote.textContent = res.frames + ' frames, ' + res.duration.toFixed(2) + ' s, ' +
              res.width + 'x' + res.height + ', ' + (rate ? rate.toFixed(1) : '?') + ' fps as the file plays, ' +
              nfmt(res.bytes) + ' bytes.' +
              (set.missing ? ' The run left ' + set.missing + ' frame numbers missing.' : '');
            vOut.innerHTML = '';
            var url = URL.createObjectURL(res.blob);
            var vid = document.createElement('video');
            vid.controls = true; vid.src = url; vid.playsInline = true;
            vid.style.width = '100%'; vid.style.marginTop = '8px';
            vOut.appendChild(vid);
            var dl = el('a', 'vault-link', 'Download the mp4');
            dl.href = url;
            dl.download = 'nufena.mp4';
            vOut.appendChild(dl);
          }).catch(function(e){
            vGo.disabled = false;
            vNote.textContent = 'The video did not come out: ' + ((e && e.message) || e) + ' Nothing was recorded.';
          });
        });
        b.appendChild(vNote);
        b.appendChild(vGo);
        b.appendChild(vOut);
      }
      // The workspace lands after the answer, so a list drawn while a reply is still settling is
      // missing the files that reply is about to leave behind. Watch the listing quietly for half a
      // minute and redraw once, only when the set of names actually changes.
      (function watch(left, names){
        if (left < 1) return;
        setTimeout(function(){
          if (panelTitle.textContent !== 'Files' || panel.hidden) return;
          api('/files').then(function(r){ return r.ok ? r.json() : null; }).then(function(j){
            var later = ((j && j.files) || []).map(function(f){ return f.name; }).join('|');
            if (later !== names){ showFiles(said, 0); return; }
            watch(left - 1, names);
          }).catch(function(){ watch(left - 1, names); });
        }, 5000);
      })(6, files.map(function(f){ return f.name; }).join('|'));
    }).catch(function(){
      b.appendChild(el('p', 'muted', 'Your files did not load just now.'));
    });
  }

  // ---- saved conversations -------------------------------------------------
  function whenText(iso){
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    // English month and day, in the reader's own clock: "Dec 12, 14:05".
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' \u00b7 ' +
      d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }

  function showChats(said){
    var b = openPanel('Chats');
    b.appendChild(el('p', 'muted', 'Every chat keeps its messages and the files its runs left behind, and it belongs to this account, not to the browser.'));
    if (said) b.appendChild(el('p', 'muted', said));
    api('/conversations').then(function(r){
      if (r.status === 401) return { locked: true };
      return r.json();
    }).then(function(j){
      if (j && j.locked){
        b.appendChild(el('p', 'muted', 'Sign in first, and then your chats show up here.'));
        return;
      }
      var rows = (j && j.conversations) || [];
      // The chat a person is looking at is the one row they expect to find here. The server saves a
      // conversation on its first message, so a chat that is open and not yet saved was missing from
      // its own list. It is added at the top, marked as the one on screen.
      if (currentConv && !rows.some(function(c){ return c && c.id === currentConv; })){
        rows = [{ id: currentConv, title: (input && input.value ? String(input.value).slice(0, 60) : 'This chat'), updated: new Date().toISOString(), here: true }].concat(rows);
      }
      if (!rows.length){
        b.appendChild(el('p', 'muted', 'Nothing saved yet. The first thing you send is saved here as your first chat.'));
        return;
      }
      rows.forEach(function(c){
        var row = el('div', 'row');
        var nm = el('button', 'nm', c.title || 'Untitled');
        nm.style.textAlign = 'left';
        nm.style.background = 'transparent';
        nm.style.border = '0';
        nm.style.color = 'inherit';
        nm.style.font = 'inherit';
        nm.style.cursor = 'pointer';
        nm.addEventListener('click', function(){ openConversation(c.id); });
        row.appendChild(nm);
        row.appendChild(el('span', 'sz', c.here ? 'open now' : whenText(c.updated)));
        var del = el('button', null, 'Delete');
        var rowMsg = el('span', 'sz bad', '');
        del.addEventListener('click', function(){
          del.disabled = true;
          rowMsg.textContent = '';
          api('/conversation?id=' + encodeURIComponent(c.id), { method: 'DELETE' }).then(function(r){
            if (!r.ok) return whyNot(r).then(function(m){ throw new Error(m); });
            if (c.id === currentConv) setConv('');
            showChats('Deleted the chat.');
          }).catch(function(e){
            del.disabled = false;
            rowMsg.textContent = notDone(e);
          });
        });
        row.appendChild(del);
        row.appendChild(rowMsg);
        b.appendChild(row);
      });
    }).catch(function(){
      b.appendChild(el('p', 'muted', 'Your chats did not load just now.'));
    });
  }

  function openConversation(id){
    api('/conversation?id=' + encodeURIComponent(id)).then(function(r){ return r.json(); }).then(function(j){
      var doc = j && j.conversation;
      if (!doc) return;
      setConv(doc.id);
      thread.textContent = '';
      hero.classList.add('gone');
      // One turn per question, drawn the way the live page drew it: the question, the answer, and a
      // sandbox run as the script and what it printed. No step chip, no title, no "done" label, and
      // no empty bubble between two copies of the same answer (older saves wrote the answer twice).
      var turns = [];
      (doc.msgs || []).forEach(function(m){
        if (m.role === 'user'){ turns.push({ asked: m.text || '', said: [] }); return; }
        if (!turns.length) return;
        turns[turns.length - 1].said.push(m);
      });
      turns.forEach(function(tn){
        var m = tn.said[tn.said.length - 1];
        if (!m) return;
        var ran = (m.steps || []).filter(function(st){ return st && st.code; }).pop();
        if (!m.text && !ran) return;
        var t = newTurn(tn.asked);
        t.answer.textContent = m.text || '';
        if (ran) showRunBlocks(t, { code: ran.code, lang: ran.lang, output: ran.output, exit: ran.exit });
      });
      panel.hidden = true; panelBody.innerHTML = '';
      scrollDown();
    }).catch(function(){});
  }

  // ---- the account control -------------------------------------------------
  // On a phone the rail is gone, so who you are and how to sign in or out lives here, beside the
  // chats. Nothing that matters is left in an overflow menu.
  var sessionVia = '';

  // The greeting is the account's, or nobody's. A signed-out visitor gets a plain hello, and a
  // signed-in one gets their own name; no name is written into this page anywhere.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireAttach); else wireAttach();
  (function wirePw(){
    var go = document.getElementById('pwGo');
    var sw = document.getElementById('pwSwitch');
    var show = document.getElementById('pwShow');
    var pw = document.getElementById('pwIn');
    if (go) go.addEventListener('click', pwSubmit);
    if (sw) sw.addEventListener('click', function(){ pwMode = pwMode === 'in' ? 'up' : 'in'; pwSay(''); pwPaint(); });
    if (show && pw) show.addEventListener('click', function(){
      var hidden = pw.type === 'password';
      pw.type = hidden ? 'text' : 'password';
      show.textContent = hidden ? 'Hide' : 'Show';
    });
    if (pw) pw.addEventListener('keydown', function(e){ if (e.key === 'Enter') { e.preventDefault(); pwSubmit(); } });
    // Recovery: the way back in that needs nothing from us and nothing from an email address.
    var forgot = document.getElementById('pwForgot');
    var block = document.getElementById('recoverBlock');
    var recGo = document.getElementById('recGo');
    var recCancel = document.getElementById('recCancel');
    var recErr = document.getElementById('recErr');
    function recSay(t){ if (recErr) { recErr.textContent = t || ''; recErr.hidden = !t; } }
    if (forgot && block) forgot.addEventListener('click', function(){
      block.hidden = !block.hidden;
      recSay('');
      var u = document.getElementById('recUser');
      var e0 = document.getElementById('emailIn');
      if (u && e0) u.value = e0.value || '';
    });
    if (recCancel && block) recCancel.addEventListener('click', function(){ block.hidden = true; recSay(''); });
    if (recGo) recGo.addEventListener('click', function(){
      var u = (document.getElementById('recUser') || {}).value || '';
      var c = (document.getElementById('recCode') || {}).value || '';
      var np = (document.getElementById('recPw') || {}).value || '';
      u = String(u).trim(); c = String(c).trim();
      if (!u) { recSay('Type your username.'); return; }
      if (!c) { recSay('Type the recovery code you wrote down.'); return; }
      if (String(np).length < 10) { recSay('The new password needs at least 10 characters.'); return; }
      recGo.disabled = true;
      fetch((API_BASE || '') + '/auth/recover', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: u, recovery_code: c, password: np })
      }).then(function(r){ return r.json().then(function(j){ return { ok: r.ok, status: r.status, j: j || {} }; }); })
        .then(function(g){
          recGo.disabled = false;
          if (!g.ok || !g.j.token) { recSay(g.j.error || 'That did not work. Check the code and try again.'); return; }
          setToken(g.j.token);
          setPerson('', g.j.username || u);
          recSay('');
          if (block) block.hidden = true;
          var box = document.getElementById('codeShown');
          var val = document.getElementById('codeValue');
          if (g.j.recovery_code && box && val) {
            val.textContent = g.j.recovery_code;
            box.hidden = false;
            pwMode = 'done';
            pwPaint();
            return;
          }
          hideGate();
          paintAccount();
          paintGreeting();
        }).catch(function(){ recGo.disabled = false; recSay('The connection dropped before the answer came back.'); });
    });
    pwPaint();
  })();

  function paintGreeting(){
    var h = document.getElementById('greet');
    if (!h) return;
    var mine = personName();
    // The greeting is the first thing a visitor reads.
    h.textContent = (token() && mine) ? ('Hello ' + mine) : 'Hello';
  }

  function paintAccount(){
    var who = document.getElementById('tbWho');
    var lbl = document.getElementById('tbWhoLabel');
    if (!who || !lbl) return;
    var e = email();
    var signed = !!token();
    var mark = e ? e.charAt(0).toUpperCase() : (signed ? '\u2713' : '?');
    var word = signed ? (e ? maskMail(e) : 'Signed in') : 'Sign in';
    who.textContent = mark;
    // A founder number rides beside the name, small enough to ignore: it is a thank-you, not a rank.
    lbl.textContent = word;
    if (founderN){
      // the founder number is Latin digits: isolate it so RTL does not reorder the hash
      // The separator stays in the surrounding flow; only the number is isolated. Put the dot inside the
      // LTR span and it lands on the wrong side of the hash, which reads as a clipped word.
      lbl.appendChild(document.createTextNode(' \u00b7 '));
      var fnum = document.createElement('span');
      fnum.setAttribute('dir', 'ltr');
      fnum.textContent = '#' + founderN;
      lbl.appendChild(fnum);
    }
    // The desktop rail shows the same thing, so the session is never invisible on either layout.
    var railWho = document.querySelector('#who .who');
    var railLbl = document.querySelector('#who .label');
    if (railWho) railWho.textContent = mark;
    if (railLbl) railLbl.textContent = word;
    var rw = document.getElementById('who');
    if (rw) rw.title = e ? ('Signed in as ' + maskMail(e)) : (signed ? 'Signed in' : 'Sign in');
    // The drawer's account row is a second face of the same session, and it has its own ids because
    // the rail already owns 'who'. Painting only one of them left the drawer saying "Sign in" to a
    // person who was signed in.
    var dw = document.querySelector('#drawer .acct .who');
    var dl = document.querySelector('#drawer .acct .label');
    if (dw) dw.textContent = mark;
    if (dl) dl.innerHTML = (lbl && lbl.innerHTML) || word;   // the same words, badge included
    var dacct = document.getElementById('drawerAcct');
    if (dacct) dacct.title = e ? ('Signed in as ' + maskMail(e)) : (signed ? 'Signed in' : 'Sign in');
  }

  function showAccount(){
    if (!token()) { showGate(''); return; }
    var b = openPanel('Account');
    if (token()){
      b.appendChild(el('p', 'muted', email()
        ? 'Signed in as ' + maskMail(email()) + '. Your chats, files and quota follow this account.'
        : (sessionVia === 'google'
          ? 'Signed in with Google on this browser. Your chats, files and quota follow this account.'
          : 'Signed in on this browser.')));
      // Owner only, and absent for everyone else: the button's presence is the claim, so it is
      // rendered from the server's answer and not from anything this page decides. A person who is
      // not the owner never sees a disabled button or a greyed row - they see nothing, because
      // there is nothing they could do with it.
      api('/whoami').then(function(r){ return r.ok ? r.json() : null; }).then(function(j){
        if (!j || j.owner !== true) return;
        var watch = el('button', null, 'Open the machine screen');
        var wmsg = null;
        watch.addEventListener('click', function(){
          // The link is made here, per press, and it lives ten minutes: this browser is the owner's
          // and that is the only reason it may ask. The panel tab renews it while it stays open.
          api('/api/machine/viewlink', { method: 'POST' })
            .then(function(r){ return r.ok ? r.json() : null; })
            .then(function(d){
              if (!d || !d.url){
                // A control that vanishes without a word reads as a bug, even when hiding would be
                // the honest thing to do. Say what happened, and leave the button where it is.
                if (!wmsg){ wmsg = el('p', 'muted', ''); b.insertBefore(wmsg, watch); }
                wmsg.textContent = 'The link was refused, so nothing opened. This browser is signed in, but not with the account that owns the machine.';
                return;
              }
              if (wmsg) wmsg.textContent = '';
              // No noopener, and that is load-bearing. The panel tab is on another origin and cannot
              // see this page's session, so the only way it can renew its ten-minute link is to ask
              // the tab that opened it - by postMessage, since cross-origin opener access is limited
              // to that. Add noopener or noreferrer here and the panel still opens, still looks
              // right, and silently stops renewing: a person watching their machine loses the
              // picture ten minutes in. The listener below is the other half of the same deal, and
              // the origin checks on both sides are what keep a stranger's page out of it.
              window.open(API_BASE + d.url, '_blank');
            })
            .catch(function(){
              if (!wmsg){ wmsg = el('p', 'muted', ''); b.insertBefore(wmsg, watch); }
              wmsg.textContent = 'That did not work. Nothing opened, and nothing changed.';
            });
        });
        b.appendChild(watch);
        b.appendChild(el('p', 'muted', 'The screen opens in its own tab and closes itself when nobody is watching. Its link lives ten minutes and renews while it is open.'));
      }).catch(function(){});
      var out = el('button', null, 'Sign out');
      out.addEventListener('click', function(){
        dropToken(); setPerson('', ''); paintAccount(); paintGreeting();
        panel.hidden = true; panelBody.innerHTML = '';
        showGate('Sign in again to keep your chats and files.');
      });
      b.appendChild(out);
      if (founderN){
        b.appendChild(el('p', 'muted', 'Founder number ' + founderN + ' of ' + founderLimit + ': you are one of the first accounts here.'));
        var fwrap = el('label', 'muted');
        var fbox = document.createElement('input');
        fbox.type = 'checkbox';
        fbox.checked = founderShown;
        fwrap.appendChild(fbox);
        fwrap.appendChild(document.createTextNode(' Show my number on the founders page'));
        b.appendChild(fwrap);
        var fmsg = el('p', 'muted', founderShown ? 'Your number is shown.' : 'Your number is not shown.');
        b.appendChild(fmsg);
        fbox.addEventListener('change', function(){
          fmsg.textContent = 'Saving\u2026';
          api('/api/founders/optin', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ show: fbox.checked }) })
            .then(function(r){ return r.json(); })
            .then(function(o){
              founderShown = !!(o && o.founder_shown);
              fbox.checked = founderShown;
              fmsg.textContent = founderShown ? 'Your number is shown on the founders page.' : 'Your number is not shown.';
            })
            .catch(function(e){ fbox.checked = !fbox.checked; fmsg.textContent = String((e && e.message) || e); });
        });
        b.appendChild(el('p', 'muted', 'Your founder number is stored with your account. It stays private unless you switch it on here, and the page shows numbers only.'));
        var fl = el('a', null, 'Founders page');
        fl.href = 'founders.html';
        b.appendChild(fl);
      }

    }
  }

  // ---- The safe: keys kept here, used only for what was allowed, never shown back ----
  var SAFE_WORDS = {
    'gmail:send': 'send mail from Gmail',
    'gmail:read': 'read mail in Gmail',
    'github:read': 'read your repositories',
    'github:write': 'write to your repositories',
    'api:call': 'call a service you chose'
  };
  function safeWords(scope){
    var s = String(scope || '');
    if (SAFE_WORDS[s]) return SAFE_WORDS[s];
    var bits = s.split(':');
    if (bits.length > 1) return bits[1].replace(/[_-]/g, ' ') + ' on ' + bits[0];
    return s;
  }
  // The name a key is stored under is never shown: it comes from the account name when that is
  // plain text, and from a short stable number when it is not, so the same account saves over itself.
  function safeSlug(label){
    var s = String(label || '');
    var a = s.toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (a) return a.slice(0, 40);
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100000;
    return 'key-' + h;
  }
  function showSafe(){
    var b = openPanel('Vault');
    b.appendChild(el('p', 'muted', 'Anything you add here is stored on the server, is never shown to you again, is used only for what you allowed, and Delete removes it.'));
    var add = el('div', 'row safe-add');
    var nmIn = document.createElement('input');
    nmIn.type = 'text'; nmIn.placeholder = 'The account, e.g. Gmail'; nmIn.autocomplete = 'off'; nmIn.spellcheck = false;
    var valIn = document.createElement('input');
    valIn.type = 'password'; valIn.placeholder = 'The key or password'; valIn.autocomplete = 'new-password';
    var sel = document.createElement('select');
    [['', 'Not yet'], ['gmail:send', 'send mail from Gmail'], ['gmail:read', 'read mail in Gmail'],
     ['github:read', 'read your repositories'], ['github:write', 'write to your repositories'],
     ['api:call', 'call a service you chose']].forEach(function(o){
      var op = document.createElement('option');
      op.value = o[0]; op.textContent = o[1];
      sel.appendChild(op);
    });
    var saveBtn = el('button', null, 'Save it');
    add.appendChild(nmIn); add.appendChild(valIn); add.appendChild(sel); add.appendChild(saveBtn);
    b.appendChild(add);
    var state = el('div', 'note', '');
    b.appendChild(state);
    var list = el('div', null, '');
    b.appendChild(list);
    var logBox = el('div', null, '');
    b.appendChild(logBox);

    function paint(j){
      list.innerHTML = '';
      var secrets = (j && j.secrets) || [];
      if (!secrets.length) list.appendChild(el('div', 'note', 'Nothing saved yet.'));
      secrets.forEach(function(s){
        var row = el('div', 'row');
        row.appendChild(el('span', 'nm acct', s.label || 'Saved key'));
        var scopes = (s.scopes || []);
        var can = scopes.length ? scopes.map(safeWords).join(', ') : 'Allowed nothing yet';
        if (s.lastUsed) can = can + ' \u00b7 ' + (s.uses || 0) + ' uses';
        row.appendChild(el('span', 'sz', can));
        var del = el('button', null, 'Delete');
        del.addEventListener('click', function(){
          if (!window.confirm('Remove ' + (s.label || 'this key') + ' from the vault?')) return;
          del.disabled = true;
          api('/safe?name=' + encodeURIComponent(s.name), { method: 'DELETE' })
            .then(function(){ load(); })
            .catch(function(){ del.disabled = false; state.textContent = 'That was not deleted.'; });
        });
        row.appendChild(del);
        list.appendChild(row);
      });
      logBox.innerHTML = '';
      logBox.appendChild(el('div', 'note', 'Every use'));
      var rows = (j && j.log) || [];
      if (!rows.length) logBox.appendChild(el('div', 'note', 'Nothing has used a saved key yet.'));
      rows.forEach(function(r){
        var line = el('div', 'row');
        line.appendChild(el('span', 'nm', safeWords(String(r.what || '').split(' ')[0])));
        var t = '';
        try { t = new Date(r.at).toLocaleString(); } catch (e) {}
        line.appendChild(el('span', 'sz', t));
        line.appendChild(el('span', 'sz ' + (r.ok ? 'ok' : 'bad'), r.ok ? 'Worked' : 'Failed'));
        logBox.appendChild(line);
      });
    }
    function load(){
      api('/safe').then(function(r){ return r.json(); }).then(paint).catch(function(){ state.textContent = 'That did not load.'; });
    }
    saveBtn.addEventListener('click', function(){
      var label = String(nmIn.value || '').trim();
      var value = String(valIn.value || '');
      var scope = String(sel.value || '');
      if (!label){ state.textContent = 'Give the account a name, e.g. Gmail.'; nmIn.focus(); return; }
      if (!value){ state.textContent = 'Paste the key or password first.'; valIn.focus(); return; }
      state.textContent = '';
      saveBtn.disabled = true;
      api('/safe', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: safeSlug(label), label: label, value: value }) })
        .then(function(r){ return r.json(); })
        .then(function(j){
          var saved = (j && j.secret) || {};
          if (scope && saved.name){
            return api('/safe-approve', { method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ name: saved.name, scope: scope }) });
          }
          return null;
        })
        .then(function(){
          saveBtn.disabled = false;
          valIn.value = ''; nmIn.value = ''; sel.value = '';
          state.textContent = 'Saved.';
          load();
        })
        .catch(function(){ saveBtn.disabled = false; state.textContent = 'That was not saved.'; });
    });
    load();
  }

  function showSettings(said){
    var b = openPanel('Settings');
    b.appendChild(el('p', 'muted', 'Your own key is used first, and the quota it spends is yours. It is stored on the server, is never shown to you again, a new save replaces it, and Delete removes it. With no key, answers come from the free service and count against the Nufena address, not yours.'));
    if (said) b.appendChild(el('p', 'muted', said));
    var row = el('div', 'row');
    var inp = document.createElement('input');
    inp.type = 'password';
    inp.placeholder = 'Your API key';
    inp.autocomplete = 'off';
    row.appendChild(inp);
    var save = el('button', null, 'Save');
    var del = el('button', null, 'Delete');
    var state = el('div', 'note', '');
    del.addEventListener('click', function(){
      del.disabled = true;
      api('/key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ remove: true }) })
        .then(function(r){ return r.json(); })
        .then(function(){ inp.value = ''; del.disabled = false; state.textContent = 'Deleted. Answers now come from the free service.'; })
        .catch(function(e){ del.disabled = false; state.textContent = String((e && e.message) || e); });
    });
    save.addEventListener('click', function(){
      var v = (inp.value || '').trim();
      if (!v){ state.textContent = 'Paste a key first.'; return; }
      save.disabled = true;
      api('/key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: v }) })
        .then(function(r){ return r.json(); })
        .then(function(j){
          save.disabled = false;
          if (j && j.ok){ inp.value = ''; state.textContent = 'Saved. Your key is used first from now on, and is not shown to anyone else.'; }
          else state.textContent = (j && j.error) || 'That was not saved.';
        })
        .catch(function(){ save.disabled = false; state.textContent = 'That was not saved.'; });
    });
    // The two buttons travel together, so a narrow phone wraps them as a pair instead of dropping
    // one under the other.
    var btns = el('div', 'row-btns');
    btns.appendChild(save);
    btns.appendChild(del);
    row.appendChild(btns);
    b.appendChild(row);
    b.appendChild(state);

    // ---- API keys: the sanctioned way for a program to use this account ----
    b.appendChild(el('div', 'note', ''));
    b.appendChild(el('p', 'muted', 'A key lets your program or your agent use this account: the same quota and the same files. A request that carries a key does not count as a bot, and the key is shown once, when it is made.'));
    var keyRow = el('div', 'row');
    var make = el('button', null, 'Make an API key');
    var keyOut = el('div', 'note', '');
    make.addEventListener('click', function(){
      make.disabled = true;
      api('/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label: 'default' }) })
        .then(function(r){ return r.json(); })
        .then(function(j){
          make.disabled = false;
          if (j && j.key){
            keyOut.textContent = 'This key is shown once. Copy it now: ' + j.key;
          } else {
            keyOut.textContent = (j && j.error) || 'That did not work.';
          }
        })
        .catch(function(){ make.disabled = false; keyOut.textContent = 'That did not work.'; });
    });
    keyRow.appendChild(make);
    b.appendChild(keyRow);
    b.appendChild(keyOut);
    var keyList = el('div', null, '');
    b.appendChild(keyList);
    api('/keys').then(function(r){ return r.json(); }).then(function(j){
      (j && j.keys || []).forEach(function(k){
        var row = el('div', 'row');
        row.appendChild(el('span', 'nm', (k.label || 'Key') + ' \u2026' + (k.last4 || '')));
        var del = el('button', null, 'Revoke');
        var rowMsg = el('span', 'sz bad', '');
        del.addEventListener('click', function(){
          del.disabled = true;
          rowMsg.textContent = '';
          api('/keys?id=' + encodeURIComponent(k.id), { method: 'DELETE' }).then(function(r){
            if (!r.ok) return whyNot(r).then(function(m){ throw new Error(m); });
            showSettings('Revoked that key.');
          }).catch(function(e){
            del.disabled = false;
            rowMsg.textContent = notDone(e);
          });
        });
        row.appendChild(del);
        row.appendChild(rowMsg);
        keyList.appendChild(row);
      });
    }).catch(function(){});

    api('/key').then(function(r){ return r.json(); }).then(function(j){
      var has = j && j.providers && j.providers.keyed;
      var st = el('div', 'note', has ? 'There is a key saved in this browser workspace. You can replace it above or remove it below.' : 'No key: answers come from the free service.');
      b.appendChild(st);
      if (has){
        var rm = el('button', null, 'Delete my key');
        rm.addEventListener('click', function(){
          api('/key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ remove: true }) })
            .then(function(){ showSettings(); });
        });
        b.appendChild(rm);
      }
    }).catch(function(){});
  }

  // ---- the second door: Google ----
  var GOOGLE_CLIENT_ID = '270043434972-jegvqv64ikf49eljolb54dcu431q0d84.apps.googleusercontent.com';
  var googleErr = document.getElementById('googleErr');

  function googleMessage(text){
    if (!googleErr) return;
    googleErr.textContent = text;
    googleErr.hidden = !text;
  }

  // Google sign-in is a full-page redirect with PKCE. There is no iframe, no popup and no
  // third-party cookie in the path, because the GSI endpoint renders blank when it is loaded as a
  // page or when cookies are blocked, and that is what a person on a phone hits.
  // What sign-in can actually do here, asked of the worker rather than assumed by the page. A door
  // that cannot open is worse than no door: it takes the person's address and answers with a
  // sentence about a missing sender.
  (function askMethods(){
    var emailRow = document.getElementById('emailIn');
    var sendRow = document.getElementById('sendCode');
    var show = function (m) {
      var google = !!(m && m.google);
      var email = !!(m && m.email);
      // The password door is a door too, and it is the one that works here. Without this the page
      // told people sign-in was closed while the form beside it signed them in.
      var pw = !!(m && m.password);
      var gB = document.getElementById('googleBlock');
      if (gB) gB.hidden = !google;
      // The address field belongs to both doors: the code route sends to it, and the password route
      // signs in with it. Hiding it whenever the mail sender is off left the password form with a
      // button that could only answer "Type your email address." and no field to type it in.
      if (emailRow) emailRow.hidden = !(email || pw);
      if (sendRow) sendRow.hidden = !email;
      // The one place the code route is switched on, and the sentence that offers it goes with it.
      EMAIL_READY = email;
      var blurb = document.getElementById('codeBlurb');
      if (blurb) blurb.hidden = !email;
      var un = document.getElementById('signinUnavailable');
      if (un) un.hidden = !(!email && !google && !pw);
      if (!email && !google && !pw) {
        var err = document.getElementById('gateErr');
        if (err) { err.textContent = 'Sign-in is not open on this deployment yet, so there is no way in from this page at the moment. Everything else here works without it.'; err.hidden = false; }
      }
    };
    fetch((API_BASE || '') + '/auth/methods', { headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (m) { if (m) show(m); })
      .catch(function () {});
  })();

  var gBlock = document.getElementById('googleBlock');
  if (gBlock) gBlock.hidden = !GOOGLE_READY;
  var gsiLink = document.getElementById('gsi');
  if (gsiLink){
    gsiLink.setAttribute('href', API_BASE + '/auth/google/start');
    gsiLink.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.4 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-2.8-.4-4.1H24v8.1h12.5c-.3 2.1-1.6 5.2-4.6 7.3l7.6 5.9c4.4-4.1 6.6-10.1 6.6-17.2z"/><path fill="#FBBC05" d="M10.4 28.7A14.6 14.6 0 0 1 9.6 24c0-1.6.3-3.2.8-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 12-2.1 16-5.8l-7.6-5.9c-2 1.4-4.7 2.4-8.4 2.4-6.4 0-11.7-3.9-13.6-9.4l-7.8 6.1C6.5 42.6 14.6 48 24 48z"/></svg><span>Continue with Google</span>';
  }

  // Coming back from Google: the token arrives in the fragment, so it never reaches a server or a
  // log. It is stored, checked, and then stripped from the address bar.
  (function returnFromGoogle(){
    var m = location.hash.match(/[#&]t=([^&]+)/);
    var bad = (location.search.match(/[?&]signin=([^&]+)/) || [])[1];
    if (bad){
      // The email-code route needs a mail sender this deployment does not have, so the old sentence
      // offered a second door that could not open either. It points at the one that works.
      googleMessage('Google sign-in is not available on this deployment. Sign in with your email and password.');
      history.replaceState(null, '', location.pathname);
    }
    if (!m) return;
    var tok = decodeURIComponent(m[1]);
    history.replaceState(null, '', location.pathname);
    setToken(tok);
    fetch(WHO_URL, { headers: { authorization: 'Bearer ' + tok } }).then(function(r){
      if (!r.ok){ try { localStorage.removeItem('nufena.token'); } catch (e) {}
        googleMessage('That sign-in was not accepted. Try again, or use your email and the code.'); return; }
      return r.json().then(function(j){
        setPerson((j.account && j.account.name) || '', (j.account && j.account.email) || '');
        // The number has to be here on the FIRST render after signing in. The page-load fetch reads
        // it, but on a Google return the token arrives in the fragment, so that fetch ran without a
        // token and skipped it: the account panel showed no founder line until the next reload, at
        // exactly the moment a person opens it to see whether they got one.
        if (j && typeof j.founder === 'number'){
          founderN = j.founder;
          founderShown = !!j.founder_shown;
          if (j.founder_limit) founderLimit = Number(j.founder_limit) || founderLimit;
        }
        paintAccount(); paintGreeting(); hideGate();
      });
    }).catch(function(){ googleMessage('That sign-in did not work.'); });
  })();

  // Ask the server whether this deployment is gated at all. A 401 on the diagnostics route means
  // the code is needed; a 200 means the gate is not switched on yet, so the page opens normally.
  if (token()) hideGate();
  else fetch(WHO_URL, { method: 'GET' }).then(function(res){
    if (res.status === 401) showGate('');
    else hideGate();
  }).catch(function(){ hideGate(); });
})();
