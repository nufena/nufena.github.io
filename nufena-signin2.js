// The sign-in dialog, on a phone. It is the first screen a person sees and the screen the Android app
// hands off to, so it is the one place where a wrapped button costs trust rather than space. Measured
// on the live page at 360 px wide: "Sign in" broke across two lines inside its own button, the two
// secondary links wrapped and carried the same weight as the primary action, and "Show" sat beside the
// password field at a different size from everything else. This makes the phone layout the desktop
// layout: fields full width, Show inside the field, the primary action full width below, and the two
// links on one line underneath in smaller type.
(function () {
  if (window.__nfSigninLayout) return;
  window.__nfSigninLayout = true;

  var css = document.createElement('style');
  css.id = 'nf-signin-layout';
  css.textContent = [
    /* the password field owns its control, so "Show" cannot compete with the primary action */
    '.pw-wrap{position:relative;display:flex;align-items:center}',
    '.pw-wrap input{padding-right:66px}',
    '.pw-wrap .pw-eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);',
    '  background:none;border:0;border-radius:8px;color:var(--accent);font:inherit;font-size:12px;',
    '  padding:6px 8px;cursor:pointer;line-height:1}',
    /* the primary action: full width, one line, its own row */
    '#pwGo.gate-primary{width:100%;display:block;white-space:nowrap;padding:12px 16px;font-size:14px}',
    /* the two secondary actions: one line, smaller, centred, not buttons */
    '.gate-links{display:flex;gap:16px;align-items:center;justify-content:center;margin-top:12px;flex-wrap:wrap}',
    '.gate-links .gsi-link{background:none;border:0;color:var(--accent);text-decoration:underline;',
    '  font:inherit;font-size:12.5px;padding:2px 0;cursor:pointer;white-space:nowrap}',
    '.gate-links .sep{color:var(--ink-3);font-size:12px}'
  ].join('\n');
  document.head.appendChild(css);

  function fix() {
    var pw = document.getElementById('pwIn');
    var show = document.getElementById('pwShow');
    var go = document.getElementById('pwGo');
    var sw = document.getElementById('pwSwitch');
    var forgot = document.getElementById('pwForgot');
    if (!pw || !go) return;
    // "Show" lives inside the password field rather than beside it.
    if (show && pw.parentNode && !pw.parentNode.classList.contains('pw-wrap')) {
      var wrap = document.createElement('div');
      wrap.className = 'gate-row pw-wrap';
      wrap.style.marginTop = pw.parentNode.style.marginTop || '';
      pw.parentNode.parentNode.insertBefore(wrap, pw.parentNode);
      wrap.appendChild(pw);
      show.className = 'pw-eye';
      show.textContent = 'Show';
      wrap.appendChild(show);
      if (pw.parentNode && pw.parentNode !== wrap && !pw.parentNode.children.length) pw.parentNode.remove();
    }
    // The primary action gets its own full-width row, and the two links get one line under it.
    if (go && sw && forgot && go.parentNode === sw.parentNode) {
      var oldRow = go.parentNode;
      var primaryRow = document.createElement('div');
      primaryRow.className = 'gate-row';
      primaryRow.style.marginTop = '10px';
      primaryRow.appendChild(go);
      go.classList.add('gate-primary');
      var links = document.createElement('div');
      links.className = 'gate-links';
      links.appendChild(sw);
      var sep = document.createElement('span');
      sep.className = 'sep';
      sep.textContent = '·';
      links.appendChild(sep);
      links.appendChild(forgot);
      oldRow.parentNode.insertBefore(primaryRow, oldRow);
      oldRow.parentNode.insertBefore(links, oldRow);
      if (!oldRow.children.length) oldRow.remove();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fix);
  else fix();
  // The dialog is re-rendered when the mode changes, so put it back the way it should look each time.
  var gate = document.getElementById('gate');
  if (gate && window.MutationObserver) new MutationObserver(function () { fix(); }).observe(gate, { childList: true, subtree: true });
})();

// ---- the signed-in handshake ----------------------------------------------------------------
// The Android app hands sign-in to this page and then has to decide whether to close the sheet. The
// app lane measured a sheet that closes with no session behind it, which leaves a person on a chat
// screen that looks signed out with no explanation. The page cannot close a native sheet, but it can
// make the one fact that matters observable: whether a session actually arrived.
//
// It says so three ways, and only ever as a yes/no - the token itself is never handed to a frame or a
// bridge. A native shell should close its sheet on `nufena: signed-in` and on nothing else.
(function () {
  if (window.__nfSignedInWatch) return;
  window.__nfSignedInWatch = true;
  var KEY = 'nufena.token';
  var announced = false;
  function announce() {
    var tok = '';
    try { tok = localStorage.getItem(KEY) || ''; } catch (e) { return; }
    if (!tok) { announced = false; window.__nfSignedIn = false; return; }
    if (announced) return; if ((function(){var g=document.getElementById("gate"); return !!(g && !g.hidden);})()) return;
    announced = true;
    window.__nfSignedIn = true;
    var msg = { nufena: 'signed-in' };
    try { if (window.AndroidBridge && typeof window.AndroidBridge.signedIn === 'function') window.AndroidBridge.signedIn('1'); } catch (e) {}
    try { if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) window.ReactNativeWebView.postMessage(JSON.stringify(msg)); } catch (e) {}
    try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*'); } catch (e) {}
  }
  announce();
  setInterval(announce, 400);
  window.addEventListener('storage', announce);
})();
