/* Nonprofit & Residential Care landing: hero load + scroll reveals, plus the quote dialog.
   Scoped, idempotent, no globals. Motion is skipped for reduced-motion. */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Mirrors --qf-out and --qf-fade in sk-landing.css. Keep them in step.
  var OUT = 'cubic-bezier(.23,1,.32,1)', FADE = 120, CARD = 150, GROW = 220, MOVE = 240, LATE = 260;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var phone = window.matchMedia && window.matchMedia('(max-width: 35.99rem)');

  // No delay argument, so a stagger cannot come back. Under reduce, only feedback stays, as a short fade.
  function play(el, frames, ms, o) {
    o = o || {};
    if (!el || !el.animate) return null;
    if (still && still.matches) { if (!o.feedback) return null; frames = { opacity: [o.from || 0, 1] }; ms = FADE; }
    if (el._qf) el._qf.cancel();
    try { return (el._qf = el.animate(frames, { duration: ms, easing: OUT, fill: 'backwards' })); } catch (e) { return null; }
  }

  function initRoot(root) {
    if (root.dataset.sklpInit) return;
    root.dataset.sklpInit = '1';

    // Signature moment: run the hero load sequence on the next frame.
    requestAnimationFrame(function () { root.setAttribute('data-ready', ''); });

    var reveals = root.querySelectorAll('.sklp-reveal');
    if (reduce || !('IntersectionObserver' in window)) {
      for (var i = 0; i < reveals.length; i++) { reveals[i].classList.add('is-in'); }
    } else {
      var io = new IntersectionObserver(function (entries) {
        for (var j = 0; j < entries.length; j++) {
          if (entries[j].isIntersecting) {
            entries[j].target.classList.add('is-in');
            io.unobserve(entries[j].target);
          }
        }
      }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
      for (var k = 0; k < reveals.length; k++) { io.observe(reveals[k]); }
    }

    initQuote(root);
  }

  // Quote dialog. Without showModal support the buttons keep their contact page link.
  var SAVE = 'sklp-qf-draft';
  // English on every page: it is a note to Skyward in the store email.
  var FILE_DUE = 'Buyer will email this file';

  function initQuote(root) {
    var dlg = root.querySelector('[data-sklp-qd]');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    var html = document.documentElement;
    var section = root.closest('.shopify-section');
    // Lift it to <body> so no section stacks over it while it runs non-modal; it keeps the .sklp tokens.
    var stale = document.querySelectorAll('body > [data-sklp-qd]' + (section ? '[data-section="' + section.id + '"]' : ''));
    for (var s = 0; s < stale.length; s++) drop(stale[s]);
    var ac = window.AbortController ? new AbortController() : null;
    var on = ac ? { signal: ac.signal } : false;
    dlg._sklpAbort = ac;
    dlg.classList.add('sklp');
    // iOS Safari shows :active on a tap only when a touch listener exists.
    dlg.addEventListener('touchstart', function () {}, { passive: true });
    if (section) dlg.setAttribute('data-section', section.id);
    document.body.appendChild(dlg);
    var form = dlg.querySelector('form');
    var sent = !!dlg.querySelector('[data-sklp-qf-state="sent"]');
    var errored = !!dlg.querySelector('[data-sklp-qf-state="error"]');
    var title = dlg.querySelector('#sklp-qd-title');
    var adviceNote = dlg.querySelector('[data-sklp-qf-advice]');
    var typeField = dlg.querySelector('[data-sklp-qf-type]');
    var fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    var downOnBackdrop = false;
    var leaving = false;
    var mode = 'quote';
    var btn = form && form.querySelector('[type="submit"]');
    var label = btn && btn.querySelector('[data-quote]');
    var timer;
    var sentAt = 0;
    var seen = false;

    // The specialist card serves visitors who do not know the product yet, so a name is not required there.
    function setMode(m) {
      mode = m === 'advice' ? 'advice' : 'quote';
      dlg.setAttribute('data-mode', mode);
      if (adviceNote) adviceNote.hidden = mode !== 'advice';
      if (typeField) typeField.value = mode === 'advice' ? 'Specialist advice' : 'Quote';
      applyMode(dlg, mode);
      // Clears a required error left over from the other mode.
      var names = dlg.querySelectorAll('input[data-f="name"], [aria-invalid="true"]');
      for (var n = 0; n < names.length; n++) names[n].dispatchEvent(new Event('change', { bubbles: true }));
    }

    var opener = null;
    function open(m, back) {
      if (m) setMode(m);
      if (dlg.open) return;
      opener = document.activeElement;
      // A reduced-motion phone gets the opaque sheet at once: a fade of a full-screen sheet is a double exposure.
      var bare = still && still.matches && phone && phone.matches;
      dlg.classList.toggle('is-back', !!back && !(phone && phone.matches));
      dlg.classList.toggle('is-in', !back && !bare);
      dlg.showModal();
      html.classList.add('sklp-qd-lock');
      // On touch, focusing a field would throw the keyboard over the form before it is read.
      var first = dlg.querySelector('[data-sklp-qf-state="sent"] h2, [data-sklp-qf-state="error"]') ||
        (fine ? dlg.querySelector('.sklp-qd__body input:not([type="hidden"])') : title);
      if (first) first.focus();
    }
    // Child and ::backdrop animations also end here, so only the dialog's own open animation clears the flag.
    function settled(e) {
      if (e.target === dlg && !e.pseudoElement && /^sklp-qd-(in|up|back)$/.test(e.animationName)) dlg.classList.remove('is-in', 'is-back');
    }
    dlg.addEventListener('animationend', settled);
    dlg.addEventListener('animationcancel', settled);

    dlg.addEventListener('close', function () {
      // close fires after a task, so a modal/non-modal swap has already reopened it.
      if (dlg.open) return;
      if (form) {
        clearTimeout(form._sklpWait);
        var waiting = form.querySelector('[type="submit"][aria-busy]:not([disabled])');
        if (waiting) unwait(waiting);
      }
      html.classList.remove('sklp-qd-lock');
      if (!leaving) enable();
      // After a challenge, the browser's own focus return lands on <body> or the challenge frame.
      setTimeout(function () {
        var a = document.activeElement;
        if (opener && opener.isConnected && !dlg.open && (!a || a === document.body || a.tagName === 'IFRAME' || dlg.contains(a))) opener.focus();
      }, 0);
      dlg.classList.remove('is-sending');
      // A refresh after sending should not reopen the thank-you view.
      if (/[?&]contact_posted=/.test(location.search) && window.history.replaceState) {
        window.history.replaceState(null, '', location.pathname);
      }
    });
    // Close only when the press both starts and ends on the backdrop, not on a drag out of a field.
    dlg.addEventListener('pointerdown', function (e) { downOnBackdrop = e.target === dlg; });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg && downOnBackdrop && !dlg.classList.contains('is-sending')) dlg.close();
      else if (e.target.closest('[data-sklp-qd-close]')) dlg.close();
      downOnBackdrop = false;
    });
    // A non-modal dialog ignores Esc on its own, and focus may have left it for the challenge.
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !e.defaultPrevented && dlg.open && dlg.classList.contains('is-sending')) dlg.close();
    }, on);

    var openers = root.querySelectorAll('[data-sklp-quote]');
    for (var i = 0; i < openers.length; i++) {
      openers[i].addEventListener('click', function (e) {
        e.preventDefault();
        var m = this.getAttribute('data-sklp-quote') === 'advice' ? 'advice' : 'quote';
        // The thank-you view replaced the form, so reload to get a fresh one.
        if (sent && !dlg.open) {
          if (window.history.replaceState) window.history.replaceState(null, '', location.pathname + (m === 'advice' ? '#quote-advice' : '#quote'));
          location.reload();
          return;
        }
        open(m);
      });
    }

    var rows = initRows(dlg);
    var draft = readSaved();
    if (errored && rows) restore(form, rows, draft);
    setMode(errored && draft ? draft._mode : (location.hash === '#quote-advice' ? 'advice' : 'quote'));
    if (sent) { recap(dlg, draft); clearSaved(); }

    if (form) {
      initValidation(form, dlg);
      // Runs before validation: drop empty extra rows, and an advice request needs a name or a description.
      form.addEventListener('click', function (e) {
        var go = e.target.closest('[type="submit"]');
        if (!go) return;
        // A send while options load would skip their required checks, so it waits for them.
        if (form.querySelector('[data-sklp-qf-opts][aria-busy]')) {
          e.preventDefault();
          var liveMsg = dlg.querySelector('[data-sklp-qf-live]');
          if (!go.hasAttribute('aria-busy')) {
            if (liveMsg) liveMsg.textContent = dlg.getAttribute('data-loading') || '';
            if (label) label.textContent = dlg.getAttribute('data-loading') || label.textContent;
          }
          go.setAttribute('aria-busy', 'true');
          clearTimeout(form._sklpWait);
          form._sklpWait = setTimeout(function () { if (dlg.open) go.click(); else go.removeAttribute('aria-busy'); }, 200);
          return;
        }
        if (go.hasAttribute('aria-busy')) unwait(go);
        if (rows) rows.prune();
        var groups = form.querySelectorAll('[data-sklp-qf-o]');
        for (var g = 0; g < groups.length; g++) checkGroup(groups[g]);
        var nm = form.querySelector('input[data-f="name"]');
        var spec = form.querySelector('textarea[data-f="specs"]');
        if (!nm || !spec) return;
        var empty = mode === 'advice' && !nm.value.trim() && !spec.value.trim();
        spec.setCustomValidity(empty ? (dlg.getAttribute('data-err-advice') || ' ') : '');
        spec.dispatchEvent(new Event('change', { bubbles: true }));
      });
      form.addEventListener('submit', function () {
        save(form, mode);
        // An optional option left on "Please choose" stays out of the store email.
        var blank = form.querySelectorAll('select[data-os], textarea[data-f="specs"]:not([required])');
        for (var b = 0; b < blank.length; b++) if (!blank[b].value) { blank[b].disabled = true; blank[b].setAttribute('data-off', ''); }
        // hCaptcha draws its challenge on <body>, which a modal dialog makes inert, so drop to non-modal while it runs.
        // The swap hides and shows the dialog, so an armed open animation would play again.
        dlg.classList.remove('is-in', 'is-back');
        if (dlg.matches(':modal')) { dlg.classList.add('is-sending'); dlg.close(); dlg.show(); }
        if (!btn) return;
        setTimeout(function () {
          btn.disabled = true;
          btn.setAttribute('aria-busy', 'true');
          if (label && dlg.getAttribute('data-sending')) label.textContent = dlg.getAttribute('data-sending');
        }, 0);
        sentAt = Date.now();
        seen = false;
        clearTimeout(timer);
        timer = setTimeout(watch, 1000);
      });
      // The post is on its way, so a slow network must not re-enable the button and send it twice.
      window.addEventListener('beforeunload', function () { leaving = true; }, on);
      window.addEventListener('pageshow', function (e) { if (e.persisted) { leaving = false; release(); } }, on);
    }

    function challengeOpen() {
      var frames = document.querySelectorAll('iframe[src*="hcaptcha"]');
      for (var c = 0; c < frames.length; c++) {
        var r = frames[c].getBoundingClientRect();
        if (r.width > 100 && r.height > 100 && r.bottom > 0 && r.top < innerHeight &&
          getComputedStyle(frames[c]).visibility !== 'hidden') return true;
      }
      return false;
    }

    // Come back as soon as a challenge is closed unsolved, or after 10s if none ever showed.
    function watch() {
      if (leaving || !dlg.open) return;
      if (challengeOpen()) seen = true;
      else if (seen || Date.now() - sentAt > 9500) return release();
      timer = setTimeout(watch, 1000);
    }

    // The wait for options is over: the button and the live region say what they said before.
    function unwait(go) {
      go.removeAttribute('aria-busy');
      if (label) label.textContent = label.getAttribute('data-' + mode);
      var liveMsg = dlg.querySelector('[data-sklp-qf-live]');
      if (liveMsg && liveMsg.textContent === dlg.getAttribute('data-loading')) liveMsg.textContent = '';
    }

    function enable() {
      clearTimeout(timer);
      var off = form ? form.querySelectorAll('[data-off]') : [];
      for (var o = 0; o < off.length; o++) { off[o].disabled = false; off[o].removeAttribute('data-off'); }
      if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
      if (label) label.textContent = label.getAttribute('data-' + mode);
    }

    // The post did not leave (challenge closed, network error): let them try again.
    function release() {
      if (leaving) return;
      enable();
      if (dlg.classList.contains('is-sending') && dlg.open) {
        dlg.close();
        dlg.classList.remove('is-sending');
        dlg.showModal();
        if (btn) btn.focus();
      }
    }

    var h = location.hash;
    if (sent || errored || h === '#quote' || h === '#quote-advice') open(null, sent || errored);
    if ((h === '#quote' || h === '#quote-advice') && window.history.replaceState) window.history.replaceState(null, '', location.pathname + location.search);
  }

  // Keep what the visitor typed, so a server-side error does not wipe a long request.
  function save(form, mode) {
    try {
      var data = { _mode: mode };
      var els = form.querySelectorAll('input[name^="contact["]:not([type="hidden"]), textarea[name^="contact["]:not([disabled]), input[data-f="link"]:not([disabled]), select[name^="contact["], input[data-og]:not([disabled]), input[data-ofile][name]:not([disabled])');
      for (var i = 0; i < els.length; i++) {
        data[els[i].name] = els[i].value;
        if (els[i].getAttribute('data-chart')) data['_c' + els[i].name] = els[i].getAttribute('data-chart');
      }
      var all = form.querySelectorAll('[data-sklp-qf-row]');
      for (var r = 0; r < all.length; r++) if (all[r].getAttribute('data-handle')) data['_h' + (r + 1)] = all[r].getAttribute('data-handle');
      sessionStorage.setItem(SAVE, JSON.stringify(data));
    } catch (e) { /* storage blocked: nothing to restore later */ }
  }

  function readSaved() {
    try { return JSON.parse(sessionStorage.getItem(SAVE) || 'null'); } catch (e) { return null; }
  }

  function clearSaved() { try { sessionStorage.removeItem(SAVE); } catch (e) {} }

  function restore(form, rows, data) {
    if (!data || !form) return;
    var max = 1;
    for (var k in data) {
      var m = /^contact\[Product (\d+)\]$/.exec(k);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
    rows.ensure(max);
    var els = form.querySelectorAll('input[name^="contact["], textarea[name^="contact["]');
    for (var i = 0; i < els.length; i++) {
      var link = els[i].getAttribute('data-f') === 'link';
      if ((els[i].type !== 'hidden' || link) && Object.prototype.hasOwnProperty.call(data, els[i].name)) {
        els[i].value = data[els[i].name];
        if (link) els[i].disabled = !els[i].value;
      }
    }
    // Options come from the store again, then the saved picks go back in.
    var all = rows.list();
    for (var r = 0; r < all.length; r++) {
      var h = data['_h' + (r + 1)];
      if (!h) continue;
      all[r]._pick = { handle: h, title: String(data['contact[Product ' + (r + 1) + ']'] || '').trim(), link: data['contact[Product ' + (r + 1) + ' link]'] || '', data: null };
      rows.load(all[r], h).then(pickBack.bind(null, all[r], data));
    }
  }

  function pickBack(row, data, ok) {
    if (!ok) return;
    var fs = row.querySelectorAll('[data-sklp-qf-o]');
    for (var i = 0; i < fs.length; i++) {
      var sel = fs[i].querySelector('select');
      var hid = fs[i].querySelector('[data-og]');
      var name = (sel || hid).name;
      if (!Object.prototype.hasOwnProperty.call(data, name)) continue;
      if (sel) { sel.value = data[name]; full(sel); continue; }
      var picked = String(data[name]).split('; ');
      var boxes = fs[i].querySelectorAll('input[data-oc]');
      for (var b = 0; b < boxes.length; b++) boxes[b].checked = picked.indexOf(boxes[b].value) > -1;
      foldList(fs[i], fs[i].getAttribute('data-open') === 'true');
      checkGroup(fs[i]);
    }
  }

  // A folded list still shows every ticked box, so a pick is never out of sight.
  function foldList(f, open) {
    var more = f.querySelectorAll('[data-more]');
    for (var i = 0; i < more.length; i++) more[i].hidden = !open && !more[i].querySelector('input').checked;
    var btn = f.querySelector('[data-sklp-qf-all]');
    if (!btn) return;
    f.setAttribute('data-open', String(open));
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = btn.getAttribute(open ? 'data-less' : 'data-more-text');
  }

  // A closed select cuts long values, so the full pick shows under it.
  var ruler = null;
  function full(sel) {
    sel.classList.toggle('is-empty', !sel.value);
    var line = sel.parentNode.querySelector('.sklp-qf__ofull');
    if (!line) return;
    line.textContent = sel.value;
    var cs = getComputedStyle(sel);
    var room = sel.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    if (!sel.value || room <= 0) { line.hidden = !sel.value || sel.value.length <= 32; return; }
    ruler = ruler || document.createElement('canvas').getContext('2d');
    ruler.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    line.hidden = ruler.measureText(sel.value).width <= room;
  }

  // The buyer emails a file the form cannot carry. The mailto subject names the product.
  // kind: '' in the form, 'due' on the thank-you view, 'advice' when nothing is asked for.
  function fileNote(dlg, label, product, chart, kind) {
    var p = document.createElement('p');
    var email = dlg.getAttribute('data-email') || '';
    var needLang = !/^en/i.test(document.documentElement.lang || 'en');
    var bits = (dlg.getAttribute(kind ? 'data-file-' + kind : 'data-file-note') || '__L__').split(/(__L__|__E__)/);
    for (var i = 0; i < bits.length; i++) {
      var el;
      if (bits[i] === '__L__') {
        el = document.createElement(chart ? 'a' : 'span');
        el.textContent = label;
        if (chart) {
          el.href = chart; el.target = '_blank'; el.rel = 'noopener';
          var tab = document.createElement('span');
          tab.className = 'sklp-visually-hidden';
          tab.textContent = ' ' + (dlg.getAttribute('data-new-tab') || '');
          el.appendChild(tab);
        }
        if (needLang) el.lang = 'en';
      } else if (bits[i] === '__E__') {
        el = document.createElement('a');
        var subject = label + (product ? ': ' + product : '');
        el.href = 'mailto:' + email + '?subject=' + encodeURIComponent(subject);
        // The organization is often typed after the note shows, so the subject reads it at click time.
        el.addEventListener('click', function (e) {
          var org = document.getElementById('sklp-qf-org');
          var who = org && org.value.trim();
          if (who) e.currentTarget.href = 'mailto:' + email + '?subject=' + encodeURIComponent(subject + ' (' + who + ')');
        });
        el.textContent = email;
      } else {
        el = document.createTextNode(bits[i]);
      }
      p.appendChild(el);
    }
    return p;
  }

  // Show the products back on the thank-you view, so the visitor can see what was sent.
  function recap(dlg, data) {
    var box = dlg.querySelector('[data-sklp-qf-recap]');
    var list = dlg.querySelector('[data-sklp-qf-recap-list]');
    if (!data) return;
    var lead = dlg.querySelector('[data-sklp-qf-thanks-p]');
    if (lead && data._mode === 'advice') lead.textContent = lead.getAttribute('data-advice');
    if (!box || !list) return;
    for (var n = 1; n <= 10; n++) {
      var name = data['contact[Product ' + n + ']'];
      if (name === undefined) break;
      name = String(name).trim();
      var li = document.createElement('li');
      if (name) {
        var qty = document.createElement('span');
        qty.className = 'sklp-qf__recap-qty';
        qty.textContent = (data['contact[Product ' + n + ' quantity]'] || '1') + ' ×';
        li.appendChild(qty);
        li.appendChild(document.createTextNode(' ' + name));
        // Label and pick, so the buyer can check the setup. Declined extras add nothing here.
        var pre = 'contact[Product ' + n + ': ';
        for (var k in data) {
          var val = String(data[k]).trim();
          if (k.indexOf(pre) !== 0 || !val || /^no thank/i.test(val)) continue;
          var sub = document.createElement('span');
          sub.className = 'sklp-qf__recap-opts';
          if (val === FILE_DUE) {
            sub.className += ' sklp-qf__recap-file';
            sub.appendChild(fileNote(dlg, k.slice(pre.length, -1), name, data['_c' + k] || '', 'due'));
          } else {
            sub.textContent = k.slice(pre.length, -1) + ': ' + val.replace(/; /g, ', ');
            // Option text is English on every page.
            if (!/^en/i.test(document.documentElement.lang || 'en')) sub.lang = 'en';
          }
          li.appendChild(sub);
        }
      } else {
        // An advice request often has no product, so echo the description instead.
        var spec = String(data['contact[Product ' + n + ' specifications]'] || '').trim();
        if (!spec) continue;
        li.textContent = spec.length > 140 ? spec.slice(0, 140) + '…' : spec;
      }
      list.appendChild(li);
    }
    if (list.children.length) box.hidden = false;
  }

  // Our own messages under each field, in the page language, instead of the browser bubble.
  function initValidation(form, dlg) {
    var text = {
      required: dlg.getAttribute('data-err-required'),
      email: dlg.getAttribute('data-err-email'),
      qty: dlg.getAttribute('data-err-qty'),
      choose: dlg.getAttribute('data-err-choose')
    };
    var first = null;

    function message(el) {
      if (el.validity.customError) return el.validationMessage;
      if (el.type === 'email' && el.validity.typeMismatch) return text.email || el.validationMessage;
      if (el.type === 'number' && !el.validity.valueMissing) return text.qty || el.validationMessage;
      if (el.tagName === 'SELECT' && el.validity.valueMissing) return text.choose || el.validationMessage;
      if (el.validity.valueMissing) return text.required || el.validationMessage;
      return el.validationMessage;
    }

    function show(el) {
      var field = el.closest('.sklp-qf__field');
      if (!field) return;
      var p = field.querySelector('.sklp-qf__msg');
      var head = field.querySelector('.sklp-qf__olabel');
      if (!p) {
        p = document.createElement('p');
        p.className = 'sklp-qf__msg';
        // A check box list gets its message under the question, before a long list.
        if (head) head.insertAdjacentElement('afterend', p); else field.appendChild(p);
        play(p, { opacity: [0, 1] }, FADE, { feedback: true });
      }
      p.id = el.id + '-err';
      p.textContent = message(el);
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-describedby', p.id);
      if (head) field.setAttribute('aria-describedby', p.id);
    }

    function clear(el) {
      var field = el.closest('.sklp-qf__field');
      var p = field && field.querySelector('.sklp-qf__msg');
      if (p) p.remove();
      el.setAttribute('aria-invalid', 'false');
      el.removeAttribute('aria-describedby');
      if (field && field.querySelector('.sklp-qf__olabel')) field.removeAttribute('aria-describedby');
    }

    untouched(form);

    form.addEventListener('invalid', function (e) {
      e.preventDefault();
      show(e.target);
      if (!first) {
        first = e.target;
        // Centre it, so the sticky footer on a phone does not cover the message.
        setTimeout(function () {
          if (first) {
            first.focus({ preventScroll: true });
            (first.closest('.sklp-qf__field') || first).scrollIntoView({ block: 'center' });
          }
          first = null;
        }, 0);
      }
    }, true);

    function recheck(e) {
      var el = e.target;
      if (e.type === 'input' && el.validity.customError) el.setCustomValidity('');
      if (el.getAttribute('aria-invalid') !== 'true') return;
      if (el.validity.valid) clear(el); else show(el);
    }
    form.addEventListener('input', recheck);
    form.addEventListener('change', recheck);
  }

  // Screen readers call an untouched required field invalid unless it says otherwise.
  function untouched(scope) {
    var req = scope.querySelectorAll('[required]');
    for (var q = 0; q < req.length; q++) if (!req[q].hasAttribute('aria-invalid')) req[q].setAttribute('aria-invalid', 'false');
  }

  function initRows(dlg) {
    var list = dlg.querySelector('[data-sklp-qf-rows]');
    var tpl = dlg.querySelector('[data-sklp-qf-tpl]');
    var add = dlg.querySelector('[data-sklp-qf-add]');
    var maxNote = dlg.querySelector('[data-sklp-qf-max]');
    var live = dlg.querySelector('[data-sklp-qf-live]');
    if (!list || !tpl || !add || !('content' in tpl)) return null;

    var max = parseInt(list.getAttribute('data-max'), 10) || 10;
    var label = list.getAttribute('data-label') || 'Product __N__';
    var added = dlg.getAttribute('data-added') || '__T__';
    var removed = dlg.getAttribute('data-removed') || '';
    var found = dlg.getAttribute('data-found') || '';
    var names = {
      name: 'contact[Product __N__]',
      qty: 'contact[Product __N__ quantity]',
      specs: 'contact[Product __N__ specifications]',
      link: 'contact[Product __N__ link]'
    };

    function rows() { return list.querySelectorAll('[data-sklp-qf-row]'); }

    // YMQ options of a picked product, so Skyward gets the configuration in the first request.
    var txt = {
      choose: dlg.getAttribute('data-choose') || '',
      optional: dlg.getAttribute('data-optional') || '',
      loading: dlg.getAttribute('data-loading') || '',
      shown: dlg.getAttribute('data-shown') || '',
      failed: dlg.getAttribute('data-opts-failed') || '',
      cleared: dlg.getAttribute('data-opts-cleared') || '',
      optsFor: dlg.getAttribute('data-opts-for') || '',
      allOpt: dlg.getAttribute('data-opts-all') || '',
      // Option text stays English on the Spanish page, so a screen reader must read it as English.
      lang: /^en/i.test(document.documentElement.lang || 'en') ? '' : 'en'
    };
    var deco = document.createElement('textarea');
    function clean(s) { deco.innerHTML = String(s == null ? '' : s); return deco.value.replace(/\s+/g, ' ').trim(); }

    function clearOpts(row) {
      row._oseq = (row._oseq || 0) + 1;
      row.removeAttribute('data-handle');
      var box = row.querySelector('[data-sklp-qf-opts]');
      if (box) {
        if (box._grow) { var g = box._grow; box._grow = null; g.cancel(); }
        box.classList.remove('is-grow');
        box.textContent = ''; box.hidden = true; box.removeAttribute('aria-busy');
      }
      syncRow(row, dlg.getAttribute('data-mode') === 'advice');
    }

    // One child for the grid row track, so the options block can grow from 0fr to 1fr.
    function optsIn(box) {
      var inner = box.firstElementChild;
      if (inner && inner.classList.contains('sklp-qf__opts-in')) return inner;
      inner = document.createElement('div');
      inner.className = 'sklp-qf__opts-in';
      box.appendChild(inner);
      return inner;
    }
    // The options open down from the busy line, and the content below moves with the edge.
    function grow(box, h0) {
      var inner = optsIn(box);
      if (still && still.matches) { play(inner, { opacity: [.4, 1] }, FADE, { feedback: true, from: .4 }); return; }
      if (!box.animate || inner.offsetHeight - h0 < 8) return;
      // A set taller than the view would fill it in one frame, so it settles with the short fade instead.
      var body = box.closest('.sklp-qd__body');
      if (body && inner.offsetHeight > body.getBoundingClientRect().bottom - inner.getBoundingClientRect().top + 40) {
        play(inner, { opacity: [.4, 1] }, FADE, { feedback: true, from: .4 });
        return;
      }
      box.classList.add('is-grow');
      inner.style.minHeight = h0 + 'px';
      var a;
      try { a = box._grow = box.animate({ gridTemplateRows: ['0fr', '1fr'] }, { duration: GROW, easing: OUT }); }
      catch (e) { box._grow = null; box.classList.remove('is-grow'); inner.style.minHeight = ''; return; }
      a.onfinish = a.oncancel = function () {
        if (box._grow !== a) return;
        box._grow = null;
        box.classList.remove('is-grow');
        inner.style.minHeight = '';
      };
    }

    function loadOpts(row, handle, at) {
      clearOpts(row);
      var box = row.querySelector('[data-sklp-qf-opts]');
      if (!box || !handle || !window.fetch) return Promise.resolve(false);
      var mine = row._oseq;
      row.setAttribute('data-handle', handle);
      box.hidden = false;
      box.setAttribute('aria-busy', 'true');
      syncRow(row, dlg.getAttribute('data-mode') === 'advice');
      var loadMsg = document.createElement('p');
      loadMsg.className = 'sklp-qf__oload';
      loadMsg.textContent = txt.loading;
      optsIn(box).appendChild(loadMsg);
      function done(opts, failed) {
        if (mine !== row._oseq) return false;
        var inner = optsIn(box), h0 = inner.offsetHeight;
        box.removeAttribute('aria-busy');
        inner.textContent = '';
        var made = opts.length ? drawOpts(row, inner, opts) : 0;
        // A long list on a phone scrolls the product name away, so the options say whose they are.
        if (made && txt.optsFor) {
          var head = document.createElement('p');
          head.className = 'sklp-qf__ohead';
          var nm = row.querySelector('input[data-f="name"]');
          var tb = txt.optsFor.split('__T__');
          head.appendChild(document.createTextNode(tb[0]));
          var who = document.createElement('strong');
          who.textContent = nm ? nm.value.trim() : '';
          if (txt.lang) who.lang = txt.lang;
          head.appendChild(who);
          head.appendChild(document.createTextNode(tb[1] || ''));
          var all = document.createElement('span');
          all.className = 'sklp-qf__ohead-all';
          all.setAttribute('data-sklp-qf-allopt', '');
          all.textContent = ' ' + txt.allOpt;
          all.hidden = true;
          head.appendChild(all);
          inner.insertBefore(head, inner.firstChild);
        }
        if (failed && txt.failed) {
          var miss = document.createElement('p');
          miss.className = 'sklp-qf__oload';
          miss.textContent = txt.failed;
          inner.appendChild(miss);
          sayOpt(txt.failed);
        }
        box.hidden = !inner.children.length;
        syncRow(row, dlg.getAttribute('data-mode') === 'advice');
        // Only a fast answer may move the layout. A late one jumps once and settles with a short fade.
        if (at && !box.hidden) {
          if (performance.now() - at <= LATE) grow(box, h0);
          else play(inner, { opacity: [.4, 1] }, FADE, { feedback: true, from: .4 });
        }
        return made > 0;
      }
      function get(tries) {
        var ctl = window.AbortController ? new AbortController() : null;
        var stop = ctl && setTimeout(function () { ctl.abort(); }, 8000);
        return fetch(base + 'products/' + encodeURIComponent(handle) + '?section_id=sklp-qf-options', { headers: { Accept: 'text/html' }, signal: ctl ? ctl.signal : undefined })
          .then(function (r) {
            clearTimeout(stop);
            // A missing product will not come back on a second try. A rate limit (429) will.
            if (r.status === 404 || r.status === 410) tries = 0;
            if (!r.ok) throw new Error(r.status);
            return r.text();
          })
          .then(function (html) {
            var m = /<script[^>]*data-sklp-qf-opts[^>]*>([\s\S]*?)<\/script>/.exec(html);
            var opts = m ? JSON.parse(m[1]) : null;
            if (!Array.isArray(opts)) throw new Error('shape');
            return done(opts);
          })
          .catch(function () {
            clearTimeout(stop);
            if (mine !== row._oseq) return false;
            if (tries) return new Promise(function (ok) { setTimeout(ok, 800); }).then(function () { return get(tries - 1); });
            // Nothing read: the specifications box stays and is required, and the buyer is told why.
            return done([], true);
          });
      }
      return get(1).then(function (ok) {
        var keep = row._pick;
        if (ok && keep && keep.handle === handle && keep.data) pickBack(row, unstash(row, keep.data), true);
        return ok;
      });
    }

    // Picks by option name, so they survive a renumber while the name is edited.
    function stash(row) {
      var out = {};
      var fs = row.querySelectorAll('[data-sklp-qf-o]');
      for (var i = 0; i < fs.length; i++) {
        var el = fs[i].querySelector('select') || fs[i].querySelector('[data-og]');
        if (el && el.value) out[fs[i].getAttribute('data-sklp-qf-o')] = el.value;
      }
      return out;
    }
    function unstash(row, by) {
      var n = Array.prototype.indexOf.call(rows(), row) + 1;
      var out = {};
      for (var k in by) out['contact[Product ' + n + ': ' + k + ']'] = by[k];
      return out;
    }

    function drawOpts(row, box, opts) {
      var used = {};
      var made = 0;
      for (var i = 0; i < opts.length; i++) {
        var o = opts[i] || {};
        var name = clean(o.l).replace(/[\[\]]/g, '');
        var type = String(o.t);
        var req = String(o.r) === '1';
        if (!name) continue;
        // The form cannot carry files, so the buyer emails this one.
        if (type === '12') {
          var doc = name.replace(/^please\s+(upload|attach|send)\s+(the\s+|your\s+)?/i, '');
          doc = doc.charAt(0).toUpperCase() + doc.slice(1);
          var note = document.createElement('div');
          note.className = 'sklp-qf__onote';
          note.setAttribute('data-sklp-qf-file', doc);
          var title = row.querySelector('input[data-f="name"]');
          var chart = /^https:\/\/cdn\.shopify\.com\//.test(o.a || '') ? o.a : '';
          note.setAttribute('data-product', title ? title.value.trim() : '');
          note.setAttribute('data-chart', chart);
          note.appendChild(fileNote(dlg, doc, note.getAttribute('data-product'), chart, dlg.getAttribute('data-mode') === 'advice' ? 'advice' : ''));
          // Tells Skyward in the email that a file is still to come.
          var due = document.createElement('input');
          due.type = 'hidden';
          due.value = FILE_DUE;
          due.setAttribute('data-ofile', '');
          if (chart) due.setAttribute('data-chart', chart);
          note.appendChild(due);
          box.appendChild(note);
          continue;
        }
        var vals = [];
        for (var v = 0; v < (o.v || []).length; v++) { var val = clean(o.v[v]); if (val) vals.push(val); }
        if (!vals.length) continue;
        var key = name;
        for (var d = 2; used[key.toLowerCase()]; d++) key = name + ' (' + d + ')';
        used[key.toLowerCase()] = true;

        var f = document.createElement('div');
        f.className = 'sklp-qf__field sklp-qf__field--full';
        f.setAttribute('data-sklp-qf-o', key);
        f.setAttribute('data-oi', String(i));
        if (req) f.setAttribute('data-req', '');
        var words = document.createElement('span');
        words.textContent = name;
        if (txt.lang) words.lang = txt.lang;
        var opt = document.createElement('span');
        opt.className = 'sklp-qf__opt';
        opt.setAttribute('data-sklp-qf-oopt', '');
        opt.textContent = txt.optional;

        // Type 6 is a check box list. Optional type 8 swatches are too, unless they allow one pick only.
        var multi = type === '6' || (type === '8' && !req && String(o.max) !== '1');
        if (multi || (!req && vals.length === 1)) {
          // Check boxes post nothing themselves: one hidden field carries the picks to the email.
          var maxPick = parseInt(o.max, 10) || 0;
          var min = parseInt(o.min, 10) || 0;
          if (maxPick) f.setAttribute('data-max', String(maxPick));
          if (min) f.setAttribute('data-min', String(min));
          f.setAttribute('role', 'group');
          var head = document.createElement('span');
          head.className = 'sklp-qf__olabel';
          head.appendChild(words);
          head.appendChild(document.createTextNode(' '));
          head.appendChild(opt);
          f.appendChild(head);
          var checks = document.createElement('div');
          checks.className = 'sklp-qf__checks';
          for (var c = 0; c < vals.length; c++) {
            var lab = document.createElement('label');
            lab.className = 'sklp-qf__check';
            var box1 = document.createElement('input');
            box1.type = 'checkbox';
            box1.value = vals[c];
            box1.setAttribute('data-oc', String(c));
            if (c === 0) box1.setAttribute('aria-invalid', 'false');
            var span = document.createElement('span');
            span.textContent = vals[c];
            if (txt.lang) span.lang = txt.lang;
            lab.appendChild(box1);
            lab.appendChild(span);
            // Long accessory lists fold after 8, so the next product row stays in reach.
            if (c >= 8 && vals.length > 10) { lab.hidden = true; lab.setAttribute('data-more', ''); }
            checks.appendChild(lab);
          }
          f.appendChild(checks);
          if (vals.length > 10) {
            var all = document.createElement('button');
            all.type = 'button';
            all.className = 'sklp-qf__all';
            all.setAttribute('data-sklp-qf-all', '');
            all.setAttribute('aria-expanded', 'false');
            all.setAttribute('data-more-text', (dlg.getAttribute('data-show-all') || '__N__').replace('__N__', vals.length));
            all.setAttribute('data-less', dlg.getAttribute('data-show-less') || '');
            all.textContent = all.getAttribute('data-more-text');
            f.setAttribute('data-open', 'false');
            f.appendChild(all);
          }
          var hid = document.createElement('input');
          hid.type = 'hidden';
          hid.disabled = true;
          hid.setAttribute('data-og', '');
          f.appendChild(hid);
        } else {
          var optLabel = document.createElement('label');
          optLabel.appendChild(words);
          optLabel.appendChild(document.createTextNode(' '));
          optLabel.appendChild(opt);
          var sel = document.createElement('select');
          sel.setAttribute('data-os', '');
          sel.setAttribute('aria-invalid', 'false');
          var none = document.createElement('option');
          none.value = '';
          none.textContent = txt.choose;
          sel.appendChild(none);
          for (var s = 0; s < vals.length; s++) {
            var op = document.createElement('option');
            op.value = op.textContent = vals[s];
            if (txt.lang) op.lang = txt.lang;
            sel.appendChild(op);
          }
          // A single required value is the only choice, unless out-of-stock ones were dropped.
          if (req && vals.length === 1 && !(parseInt(o.x, 10) > 0)) sel.value = vals[0];
          var line = document.createElement('p');
          line.className = 'sklp-qf__ofull';
          line.setAttribute('aria-hidden', 'true');
          if (txt.lang) line.lang = txt.lang;
          line.hidden = true;
          f.appendChild(optLabel);
          f.appendChild(sel);
          f.appendChild(line);
        }
        box.appendChild(f);
        // Measured once it is in the card, where it has a width.
        var placed = f.querySelector('select[data-os]');
        if (placed) full(placed);
        made++;
      }
      nameOpts(row, Array.prototype.indexOf.call(rows(), row) + 1);
      return made;
    }

    // Field names carry the row number, so they follow every renumber.
    function nameOpts(row, n) {
      var fs = row.querySelectorAll('[data-sklp-qf-o]');
      for (var i = 0; i < fs.length; i++) {
        var f = fs[i];
        var id = 'sklp-qf-p' + n + '-o' + f.getAttribute('data-oi');
        var field = 'contact[Product ' + n + ': ' + f.getAttribute('data-sklp-qf-o') + ']';
        var sel = f.querySelector('select');
        if (sel) {
          sel.id = id;
          sel.name = field;
          f.querySelector('label').htmlFor = id;
        } else {
          var head = f.querySelector('.sklp-qf__olabel');
          head.id = id + '-l';
          f.setAttribute('aria-labelledby', head.id);
          f.querySelector('[data-og]').name = field;
          var boxes = f.querySelectorAll('input[data-oc]');
          for (var b = 0; b < boxes.length; b++) boxes[b].id = id + '-c' + b;
        }
        var bad = f.querySelector('[aria-invalid="true"]');
        var msg = f.querySelector('.sklp-qf__msg');
        if (bad && msg) {
          msg.id = bad.id + '-err';
          bad.setAttribute('aria-describedby', msg.id);
          if (!sel) f.setAttribute('aria-describedby', msg.id);
        }
      }
      var files = row.querySelectorAll('[data-sklp-qf-file]');
      for (var k = 0; k < files.length; k++) {
        files[k].querySelector('[data-ofile]').name = 'contact[Product ' + n + ': ' + files[k].getAttribute('data-sklp-qf-file') + ']';
      }
    }

    list.addEventListener('click', function (e) {
      var all = e.target.closest('[data-sklp-qf-all]');
      if (!all) return;
      var f = all.closest('[data-sklp-qf-o]');
      var open = f.getAttribute('data-open') !== 'true';
      var first = f.querySelector('[data-more][hidden] input');
      foldList(f, open);
      if (open && first) first.focus();
      else all.scrollIntoView({ block: 'nearest' });
    });

    var reflow;
    window.addEventListener('resize', function () {
      clearTimeout(reflow);
      reflow = setTimeout(function () {
        var sels = list.querySelectorAll('select[data-os]');
        for (var i = 0; i < sels.length; i++) full(sels[i]);
      }, 150);
    }, dlg._sklpAbort ? { signal: dlg._sklpAbort.signal } : false);

    list.addEventListener('change', function (e) {
      if (e.target.hasAttribute('data-os')) full(e.target);
      var f = e.target.hasAttribute('data-oc') && e.target.closest('[data-sklp-qf-o]');
      if (!f) return;
      checkGroup(f);
      // The error sits on the first box, so recheck it when another box changes.
      var lead = f.querySelector('input[data-oc]');
      var most = parseInt(f.getAttribute('data-max'), 10) || 0;
      // Too many picks is a mistake now, not at send, so it shows at once.
      if (most && f.querySelectorAll('input[data-oc]:checked').length > most) lead.checkValidity();
      if (lead !== e.target && lead.getAttribute('aria-invalid') === 'true') lead.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // Renumber every row so the store email always reads Product 1, 2, 3 with no gaps.
    function renumber() {
      hide();
      var all = rows();
      for (var i = 0; i < all.length; i++) {
        var n = String(i + 1);
        var row = all[i];
        var titles = row.querySelectorAll('[data-sklp-qf-title]');
        for (var t = 0; t < titles.length; t++) titles[t].textContent = label.replace('__N__', n);
        titles[0].id = 'sklp-qf-p' + n + '-title';
        row.querySelector('[data-sklp-qf-group]').setAttribute('aria-labelledby', titles[0].id);
        var fields = row.querySelectorAll('input[data-f], textarea[data-f]');
        for (var f = 0; f < fields.length; f++) {
          var kind = fields[f].getAttribute('data-f');
          fields[f].name = names[kind].replace('__N__', n);
          if (kind === 'link') continue;
          fields[f].id = 'sklp-qf-p' + n + '-' + kind;
          var msg = fields[f].closest('.sklp-qf__field').querySelector('.sklp-qf__msg');
          if (msg) { msg.id = fields[f].id + '-err'; fields[f].setAttribute('aria-describedby', msg.id); }
        }
        var box = row.querySelector('[data-sklp-qf-list]');
        if (box) {
          box.id = 'sklp-qf-p' + n + '-list';
          row.querySelector('input[data-f="name"]').setAttribute('aria-controls', box.id);
        }
        var labels = row.querySelectorAll('label[data-f]');
        for (var l = 0; l < labels.length; l++) labels[l].htmlFor = 'sklp-qf-p' + n + '-' + labels[l].getAttribute('data-f');
        row.querySelector('[data-sklp-qf-rm]').hidden = all.length === 1;
        nameOpts(row, i + 1);
      }
      add.hidden = all.length >= max;
      if (maxNote) maxNote.hidden = all.length < max;
    }

    function say(msg) { if (live) { live.textContent = ''; setTimeout(function () { live.textContent = msg; }, 50); } }
    // An options message must be heard, so the search count does not replace it right away.
    var optSaid = 0;
    function sayOpt(msg) { optSaid = Date.now(); say(msg); }

    // Add and Remove measure the layout, so any grow or slide still running ends first.
    function settle() {
      var gs = list.querySelectorAll('.is-grow');
      for (var i = 0; i < gs.length; i++) if (gs[i]._grow) gs[i]._grow.finish();
      var rs = rows();
      for (var j = 0; j < rs.length; j++) if (rs[j]._qf) rs[j]._qf.finish();
    }

    function append() {
      var frag = tpl.content.cloneNode(true);
      var row = frag.querySelector('[data-sklp-qf-row]');
      applyMode(row, dlg.getAttribute('data-mode') === 'advice' ? 'advice' : 'quote');
      list.appendChild(frag);
      untouched(row);
      renumber();
      return row;
    }

    add.addEventListener('click', function () {
      if (rows().length >= max) return;
      settle();
      var body = dlg.querySelector('.sklp-qd__body');
      var more = add.parentNode, priv = dlg.querySelector('.sklp-qf__privacy');
      var y0 = add.getBoundingClientRect().top;
      if (more._qf) more._qf.cancel();
      if (priv && priv._qf) priv._qf.cancel();
      var row = append();
      var name = row.querySelector('input[data-f="name"]');
      say(added.replace('__T__', row.querySelector('[data-sklp-qf-title]').textContent));
      if (add.hidden || !body) name.focus();
      else {
        // The button stays under the finger, so the new card takes the place the buyer pressed.
        body.scrollTop += add.getBoundingClientRect().top - y0;
        var room = row.getBoundingClientRect().top - body.getBoundingClientRect().top;
        if (room < 40) body.scrollTop += room - 40;
        var dy = y0 - add.getBoundingClientRect().top;
        if (Math.abs(dy) >= 1) {
          play(more, { transform: ['translateY(' + dy + 'px)', 'none'] }, MOVE);
          play(priv, { transform: ['translateY(' + dy + 'px)', 'none'] }, MOVE);
        }
        name.focus({ preventScroll: true });
      }
      play(row, { opacity: [0, 1] }, CARD, { feedback: true });
    });

    list.addEventListener('click', function (e) {
      var rm = e.target.closest('[data-sklp-qf-rm]');
      if (!rm) return;
      var row = rm.closest('[data-sklp-qf-row]');
      var gs = list.querySelectorAll('.is-grow');
      for (var gi = 0; gi < gs.length; gi++) if (gs[gi]._grow) gs[gi]._grow.finish();
      var next = row.nextElementSibling;
      var body = dlg.querySelector('.sklp-qd__body');
      // FLIP: the gap closes as one slide, so the card that takes the place is the one under the finger.
      var moved = [], was = [], kids = rows();
      for (var m = 0; m < kids.length; m++) if (kids[m] !== row) moved.push(kids[m]);
      moved.push(add.parentNode, dlg.querySelector('.sklp-qf__privacy'));
      for (var w = 0; w < moved.length; w++) was.push(moved[w] ? moved[w].getBoundingClientRect() : null);
      // Read the visual place first, then drop any running slide, so the new rect is the plain layout.
      for (var c = 0; c < moved.length; c++) if (moved[c] && moved[c]._qf) moved[c]._qf.cancel();
      row.remove();
      renumber();
      say(removed);
      var target = (next && next.querySelector('input[data-f="name"]')) || add;
      target.focus({ preventScroll: true });
      var view = body && body.getBoundingClientRect();
      if (view) { var over = target.getBoundingClientRect().bottom - view.bottom; if (over > 0) body.scrollTop += over + 16; }
      // A tall card would send the next one in from far below, so the group starts just under the view.
      var cap = null;
      for (var s = 0; s < moved.length; s++) {
        if (!moved[s] || !was[s]) continue;
        var r = moved[s].getBoundingClientRect(), dy = was[s].top - r.top;
        if (Math.abs(dy) < 1) continue;
        if (view && (was[s].bottom < view.top || was[s].top > view.bottom) && (r.bottom < view.top || r.top > view.bottom)) continue;
        if (view && cap == null && was[s].top > view.bottom && r.top <= view.bottom) cap = view.bottom - r.top + 24;
        if (cap != null && dy > cap) dy = cap;
        play(moved[s], { transform: ['translateY(' + dy + 'px)', 'none'] }, MOVE);
      }
    });

    // Product name suggestions from the store's own search, so the request names real products.
    var base = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';
    var cur = null;
    var act = -1;
    var seq = 0;
    var wait;
    var inflight = null;

    function fold(t) { return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
    // Shopify's fuzzy match returns random products for words the store does not carry; keep only real matches.
    function related(q, title) {
      var t = fold(title);
      var words = fold(q).split(/\s+/);
      for (var i = 0; i < words.length; i++) if (words[i].length >= 2 && t.indexOf(words[i].slice(0, 3)) > -1) return true;
      return false;
    }

    function parts(inp) {
      var row = inp.closest('[data-sklp-qf-row]');
      return { box: row.querySelector('[data-sklp-qf-list]'), link: row.querySelector('input[data-f="link"]') };
    }

    function hide() {
      if (!cur) return;
      var box = parts(cur).box;
      box.hidden = true;
      box.textContent = '';
      cur.setAttribute('aria-expanded', 'false');
      cur.removeAttribute('aria-activedescendant');
      cur = null;
      act = -1;
    }

    function mark(i) {
      var opts = parts(cur).box.children;
      for (var o = 0; o < opts.length; o++) opts[o].setAttribute('aria-selected', o === i ? 'true' : 'false');
      act = i;
      if (opts[i]) {
        cur.setAttribute('aria-activedescendant', opts[i].id);
        opts[i].scrollIntoView({ block: 'nearest' });
      }
    }

    function pick(i) {
      var inp = cur;
      var opt = parts(inp).box.children[i];
      if (!opt) return;
      hide();
      choose(inp, opt.getAttribute('data-title'), opt.getAttribute('data-handle'));
      var qty = inp.closest('[data-sklp-qf-row]').querySelector('input[data-f="qty"]');
      if (qty) { qty.focus(); qty.select(); }
    }

    function choose(inp, title, handle) {
      var link = parts(inp).link;
      var row = inp.closest('[data-sklp-qf-row]');
      inp.value = title;
      if (link) { link.value = location.origin + '/products/' + handle; link.disabled = false; }
      var again = row._pick && row._pick.handle === handle;
      row._pick = { handle: handle, title: title, link: link ? link.value : '', data: again ? row._pick.data : null };
      // This change event comes from the pick itself, so the typed-title check skips it.
      row._choosing = true;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      row._choosing = false;
      loadOpts(row, handle, performance.now()).then(function (ok) { if (ok && txt.shown) sayOpt(txt.shown); });
    }

    // A buyer who types the full title and moves on gets the same product as a pick.
    function exact(inp) {
      var row = inp.closest('[data-sklp-qf-row]');
      var v = inp.value.trim().toLowerCase();
      if (!inp._sug || !v || row._choosing || row.hasAttribute('data-handle')) return;
      for (var i = 0; i < inp._sug.length; i++) {
        if (inp._sug[i].title.toLowerCase() === v) { choose(inp, inp._sug[i].title, inp._sug[i].handle); return; }
      }
    }
    list.addEventListener('change', function (e) {
      if (e.target.getAttribute('data-f') === 'name' && document.activeElement !== e.target) exact(e.target);
    });

    function draw(inp, items) {
      if (cur && cur !== inp) hide();
      var box = parts(inp).box;
      box.textContent = '';
      act = -1;
      inp._sug = items;
      if (!items.length || document.activeElement !== inp) {
        box.hidden = true;
        inp.setAttribute('aria-expanded', 'false');
        if (cur === inp) cur = null;
        // A pasted full title and a fast Tab leave before the results come back.
        exact(inp);
        return;
      }
      cur = inp;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var li = document.createElement('li');
        li.id = inp.id + '-o' + i;
        li.className = 'sklp-qf__sug';
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        li.setAttribute('data-title', it.title);
        li.setAttribute('data-link', location.origin + '/products/' + it.handle);
        li.setAttribute('data-handle', it.handle);
        if (it.image) {
          var img = document.createElement('img');
          img.src = it.image + (it.image.indexOf('?') > -1 ? '&' : '?') + 'width=88';
          img.alt = '';
          img.width = 44;
          img.height = 44;
          img.decoding = 'async';
          li.appendChild(img);
        }
        var span = document.createElement('span');
        span.textContent = it.title;
        li.appendChild(span);
        box.appendChild(li);
      }
      // The row is the positioned parent, so the list spans the row but starts under this input.
      box.style.top = (inp.offsetTop + inp.offsetHeight + 4) + 'px';
      box.hidden = false;
      inp.setAttribute('aria-expanded', 'true');
      box.scrollIntoView({ block: 'nearest' });
      if (found && Date.now() - optSaid > 1500) say(found.replace('__N__', items.length));
    }

    list.addEventListener('input', function (e) {
      var inp = e.target;
      if (inp.getAttribute('data-f') !== 'name') return;
      var link = parts(inp).link;
      var own = inp.closest('[data-sklp-qf-row]');
      var held = own._pick;
      if (held && inp.value.trim() === held.title) {
        // Back to the picked name: the product and its picks come back.
        if (link) { link.value = held.link; link.disabled = !held.link; }
        if (!own.hasAttribute('data-handle')) loadOpts(own, held.handle).then(function (ok) { if (ok && txt.shown) sayOpt(txt.shown); });
        // The picked product is back, so a list of suggestions would only cover its options.
        clearTimeout(wait);
        ++seq;
        if (cur === inp) hide();
        return;
      } else {
        if (link) { link.value = ''; link.disabled = true; }
        // A different name is not the picked product: its options go, and the picks wait in case it comes back.
        if (own.hasAttribute('data-handle')) {
          // A row still loading has no picks yet, so the saved ones stay.
          var box = own.querySelector('[data-sklp-qf-opts]');
          if (held && !box.hasAttribute('aria-busy') && own.querySelector('[data-sklp-qf-o]')) held.data = stash(own);
          clearOpts(own);
          if (txt.cleared) sayOpt(txt.cleared);
        }
      }
      clearTimeout(wait);
      var q = inp.value.trim();
      var mine = ++seq;
      if (q.length < 2 || !window.fetch) { if (cur === inp) hide(); return; }
      wait = setTimeout(function () {
        if (inflight) inflight.abort();
        inflight = window.AbortController ? new AbortController() : null;
        fetch(base + 'search/suggest.json?q=' + encodeURIComponent(q) +
          '&resources[type]=product&resources[limit]=6&resources[options][unavailable_products]=last',
          { headers: { Accept: 'application/json' }, signal: inflight ? inflight.signal : undefined })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) {
            if (mine !== seq) return;
            var items = (d && d.resources && d.resources.results && d.resources.results.products) || [];
            draw(inp, items.filter(function (it) { return related(q, it.title); }));
          })
          .catch(function () { /* search down or superseded: the field still takes free text */ });
      }, 250);
    });

    list.addEventListener('keydown', function (e) {
      var inp = e.target;
      if (inp.getAttribute('data-f') !== 'name') return;
      var openList = cur === inp;
      // Enter in a combobox picks a product; it must never send a half-filled request.
      if (e.key === 'Enter') {
        e.preventDefault();
        if (openList) pick(act > -1 ? act : 0);
        else { var qty = inp.closest('[data-sklp-qf-row]').querySelector('input[data-f="qty"]'); if (qty) qty.focus(); }
        return;
      }
      if (!openList) return;
      var n = parts(inp).box.children.length;
      if (e.key === 'ArrowDown') { e.preventDefault(); mark((act + 1) % n); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark(act <= 0 ? n - 1 : act - 1); }
      else if (e.key === 'Escape') { e.preventDefault(); hide(); }
    });

    // Keep focus in the field while an option is pressed, so blur does not close the list first.
    list.addEventListener('mousedown', function (e) { if (e.target.closest('[role="option"]')) e.preventDefault(); });
    list.addEventListener('click', function (e) {
      var opt = e.target.closest('[role="option"]');
      if (!opt || !cur) return;
      pick(Array.prototype.indexOf.call(opt.parentNode.children, opt));
    });
    list.addEventListener('focusout', function (e) {
      if (e.target !== cur) return;
      setTimeout(function () { if (cur && document.activeElement !== cur) hide(); }, 0);
    });

    renumber();
    return {
      ensure: function (n) { while (rows().length < Math.min(n, max)) append(); },
      list: rows,
      load: loadOpts,
      prune: function () {
        var all = rows();
        var gone = false;
        for (var i = all.length - 1; i > 0; i--) {
          if (!all[i].querySelector('input[data-f="name"]').value.trim() && !all[i].querySelector('textarea[data-f="specs"]').value.trim()) {
            all[i].remove();
            gone = true;
          }
        }
        if (gone) renumber();
      }
    };
  }

  // Swap quote/advice wording, placeholders, optional markers and required flags inside scope.
  function applyMode(scope, mode) {
    var advice = mode === 'advice';
    var swaps = scope.querySelectorAll('[data-quote][data-advice]');
    for (var w = 0; w < swaps.length; w++) swaps[w].textContent = swaps[w].getAttribute('data-' + mode);
    var ph = scope.querySelectorAll('[data-ph-quote]');
    for (var p = 0; p < ph.length; p++) ph[p].placeholder = ph[p].getAttribute('data-ph-' + mode);
    var optName = scope.querySelectorAll('[data-sklp-qf-optname]');
    for (var o = 0; o < optName.length; o++) optName[o].hidden = !advice;
    var names = scope.querySelectorAll('input[data-f="name"]');
    for (var n = 0; n < names.length; n++) names[n].required = !advice;
    var rs = scope.matches && scope.matches('[data-sklp-qf-row]') ? [scope] : scope.querySelectorAll('[data-sklp-qf-row]');
    for (var r = 0; r < rs.length; r++) syncRow(rs[r], advice);
  }

  // Quote: every required option, or the specifications when there is nothing to pick.
  // Advice keeps it all optional, because the buyer may not know yet.
  function syncRow(row, advice) {
    var fs = row.querySelectorAll('[data-sklp-qf-o]');
    var specs = row.querySelector('textarea[data-f="specs"]');
    var busy = row.querySelector('[data-sklp-qf-opts][aria-busy]');
    var notes = !advice && (fs.length > 0 || !!busy);
    if (specs) {
      var field = specs.closest('.sklp-qf__field');
      var title = field.querySelector('[data-notes]');
      var mark = field.querySelector('[data-sklp-qf-optspec]');
      if (title) title.textContent = title.getAttribute(notes ? 'data-notes' : 'data-' + (advice ? 'advice' : 'quote'));
      if (mark) mark.hidden = !notes;
      specs.placeholder = specs.getAttribute(notes ? 'data-ph-notes' : 'data-ph-' + (advice ? 'advice' : 'quote'));
      specs.required = !advice && !fs.length && !busy;
      // Advice asks nothing of the buyer, so no file is promised in the email.
      var due = row.querySelectorAll('input[data-ofile]');
      for (var d = 0; d < due.length; d++) due[d].disabled = advice;
      var all = row.querySelector('[data-sklp-qf-allopt]');
      if (all) all.hidden = !advice;
      var dlg = row.closest('[data-sklp-qd]');
      var notesF = row.querySelectorAll('[data-sklp-qf-file]');
      for (var nf = 0; nf < notesF.length && dlg; nf++) {
        var old = notesF[nf].querySelector('p');
        var fresh = fileNote(dlg, notesF[nf].getAttribute('data-sklp-qf-file'), notesF[nf].getAttribute('data-product'), notesF[nf].getAttribute('data-chart'), advice ? 'advice' : '');
        if (old) notesF[nf].replaceChild(fresh, old);
      }
      // An error shown for the old rule must follow the new one.
      if (specs.getAttribute('aria-invalid') === 'true') specs.dispatchEvent(new Event('change', { bubbles: true }));
    }
    for (var i = 0; i < fs.length; i++) {
      var req = !advice && fs[i].hasAttribute('data-req');
      // Many YMQ labels already start with "Optional".
      // Advice says it once over the options, not on every field.
      fs[i].querySelector('[data-sklp-qf-oopt]').hidden = advice || req || /^optional\b/i.test(fs[i].getAttribute('data-sklp-qf-o'));
      var sel = fs[i].querySelector('select');
      if (sel) sel.required = req;
      else checkGroup(fs[i]);
    }
  }

  function checkGroup(f) {
    var boxes = f.querySelectorAll('input[data-oc]');
    var hid = f.querySelector('[data-og]');
    if (!boxes.length || !hid) return;
    var picked = [];
    for (var i = 0; i < boxes.length; i++) if (boxes[i].checked) picked.push(boxes[i].value);
    hid.value = picked.join('; ');
    hid.disabled = !picked.length;
    var dlg = f.closest('[data-sklp-qd]');
    var advice = dlg && dlg.getAttribute('data-mode') === 'advice';
    var min = !advice && f.hasAttribute('data-req') ? Math.max(1, parseInt(f.getAttribute('data-min'), 10) || 1) : 0;
    var max = parseInt(f.getAttribute('data-max'), 10) || 0;
    var msg = '';
    if (picked.length < min) msg = (dlg && dlg.getAttribute('data-err-pick')) || ' ';
    else if (max && picked.length > max) msg = ((dlg && dlg.getAttribute('data-err-pick-max')) || ' ').replace('__N__', max);
    boxes[0].setCustomValidity(msg);
  }

  function drop(dlg) {
    if (dlg._sklpAbort) dlg._sklpAbort.abort();
    dlg.remove();
  }

  // Every landing section on the page, not just the first.
  function init(scope) {
    var roots = (scope || document).querySelectorAll('.sklp');
    for (var r = 0; r < roots.length; r++) { initRoot(roots[r]); }
  }

  init(document);
  // Re-init when re-rendered in the theme editor.
  document.addEventListener('shopify:section:load', function (e) { init(e.target); });
  // The dialog lives on <body>, so remove it with its section and never leave the page locked.
  document.addEventListener('shopify:section:unload', function (e) {
    var id = e.target && e.target.id;
    var gone = id ? document.querySelectorAll('body > [data-sklp-qd][data-section="' + id + '"]') : [];
    for (var g = 0; g < gone.length; g++) drop(gone[g]);
    setTimeout(function () {
      if (!document.querySelector('[data-sklp-qd][open]')) document.documentElement.classList.remove('sklp-qd-lock');
    }, 0);
  });
})();
