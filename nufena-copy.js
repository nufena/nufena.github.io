// The recovery code is shown once and cannot be recovered, so it gets a Copy control that never
// lies. This lives in an external file on purpose: index.html carries a meta CSP with script-src
// 'self' plus two hashes, so an inline script is blocked silently and a handler that does not exist
// looks exactly like a button that does nothing. External files under 'self' are allowed.
//
// The promise decides the label. "Copied" only when the write actually resolved. If it refuses, or
// never answers (a permission prompt can sit forever), the code is selected in place and the button
// says so - so a person always gets either the copy or a way to take it.
(function () {
  function wire() {
    var b = document.getElementById('codeCopy');
    var v = document.getElementById('codeValue');
    if (!b || !v || b.__wired) return;
    b.__wired = true;
    var busy = false;
    function selectIt() {
      try {
        var r = document.createRange();
        r.selectNodeContents(v);
        var s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
        return String(s.toString() || '') === String(v.textContent || '');
      } catch (e) { return false; }
    }
    function say(text, ms) {
      b.textContent = text;
      setTimeout(function () { b.textContent = 'Copy'; busy = false; }, ms);
    }
    b.addEventListener('click', function () {
      var t = String(v.textContent || '');
      if (!t || busy) return;
      busy = true;
      var fellBack = false;
      var timer = null;
      var fallback = function () {
        if (fellBack) return;
        fellBack = true;
        var sel = selectIt();
        say(sel ? 'Selected - press copy' : 'Copy it by hand', 3200);
      };
      // 900ms, then stop waiting for a promise that may never settle.
      timer = setTimeout(fallback, 900);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () {
          clearTimeout(timer);
          if (!fellBack) say('Copied', 2200);
        }, function () {
          clearTimeout(timer);
          fallback();
        });
        return;
      }
      clearTimeout(timer);
      try {
        if (selectIt() && document.execCommand('copy')) { say('Copied', 2200); return; }
      } catch (e) {}
      fallback();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
