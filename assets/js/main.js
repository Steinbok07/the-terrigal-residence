/* The Terrigal Residence — site behaviour. Content settings live in site-config.js. */
(function () {
  'use strict';

  var cfg = window.SITE_CONFIG || {};
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    for (var k in attrs || {}) node.setAttribute(k, attrs[k]);
    if (text != null) node.textContent = text;
    return node;
  }

  /* ---------- Engagement measurement (GA4) ----------
     Interest signals: lift_details_view, floorplan_view, personalisation_view, gallery_engagement.
     Each fires at most once per page view for the same key, so scrolling back and forth adds nothing.
     Parameters are labels only (section, plan level, photo number): never names, emails or phone numbers.
     Completed leads (generate_lead, meet_developer_registration) are sent only after confirmed delivery. */
  var sentOnce = {};
  function trackOnce(name, key, params) {
    var k = name + '|' + (key == null ? '' : key);
    if (sentOnce[k] || !window.TR_TRACKING) return;
    sentOnce[k] = true;
    window.TR_TRACKING.track(name, name, { params: params || {} });
  }
  function whenSeen(target, fn, ratio) {
    if (!target || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (en) {
      if (en[0].isIntersecting) { io.disconnect(); fn(); }
    }, { threshold: ratio || 0.5 });
    io.observe(target);
  }
  // Sections marked data-track-view="<event>": one event per page view, whichever marked block is seen first.
  Array.prototype.forEach.call(document.querySelectorAll('[data-track-view]'), function (node) {
    whenSeen(node, function () {
      var name = node.getAttribute('data-track-view');
      trackOnce(name, '', { section: node.getAttribute('data-track-source') || '' });
    }, .5);
  });

  /* ---------- Specifications ---------- */
  var specs = document.getElementById('specs');
  if (specs && cfg.specs) {
    specs.textContent = ''; // replace the written-out copy in index.html
    var notes = [];
    cfg.specs.forEach(function (s) {
      var row = el('div');
      var dt = el('dt', null, s.label);
      var dd = el('dd', null, s.value);
      if (!/^\d+$/.test(s.value)) dd.className = 'is-text';
      if (s.note) {
        notes.push(s.note);
        dd.appendChild(el('sup', { 'aria-hidden': 'true' }, '*'));
      }
      row.appendChild(dt);
      row.appendChild(dd);
      specs.appendChild(row);
    });
    if (notes.length) document.getElementById('specs-note').textContent = '* ' + notes.join(' · ');
  }

  /* ---------- Floor plans ---------- */
  var fpCfg = cfg.floorPlans;
  var fp = document.getElementById('fp');
  if (fp && fpCfg && fpCfg.levels) {
    var list = document.getElementById('fp-list');
    var stage = document.getElementById('fp-stage');
    var canvas = document.getElementById('fp-canvas');
    var hint = document.getElementById('fp-hint');
    var nameEl = document.getElementById('fp-name');
    var rlEl = document.getElementById('fp-rl');
    var roomsEl = document.getElementById('fp-rooms');
    var entries = fpCfg.levels.slice();
    if (fpCfg.section) entries.push(fpCfg.section);
    var svgCache = {};
    var current = null;
    var z = { s: 1, x: 0, y: 0 };
    var MAX = 6;

    entries.forEach(function (lv) {
      var li = el('li', { 'class': lv === fpCfg.section ? 'fp__item fp__item--drawing' : 'fp__item' });
      var b = el('button', { type: 'button', 'data-level': lv.id, 'aria-pressed': 'false' });
      b.appendChild(el('span', { 'class': 'fp__item-name' }, lv.name));
      b.appendChild(el('span', { 'class': 'fp__item-rl' }, lv.rl ? 'RL ' + lv.rl : 'Vertical Arrangement'));
      b.addEventListener('click', function () { show(lv.id); });
      li.appendChild(b);
      list.appendChild(li);
    });

    function apply() {
      canvas.style.transform = 'translate(' + z.x + 'px,' + z.y + 'px) scale(' + z.s + ')';
      stage.classList.toggle('is-zoomed', z.s > 1.001);
    }
    function clamp() {
      var w = stage.clientWidth, h = stage.clientHeight;
      z.x = Math.min(0, Math.max(w - w * z.s, z.x));
      z.y = Math.min(0, Math.max(h - h * z.s, z.y));
    }
    function zoomAt(ns, cx, cy) {
      ns = Math.max(1, Math.min(MAX, ns));
      if (cx == null) { cx = stage.clientWidth / 2; cy = stage.clientHeight / 2; }
      z.x = cx - (cx - z.x) * (ns / z.s);
      z.y = cy - (cy - z.y) * (ns / z.s);
      z.s = ns; clamp(); apply();
      if (hint) hint.hidden = true;
    }
    function reset() { z = { s: 1, x: 0, y: 0 }; apply(); }

    // floorplan_view: once per plan level actually seen (the default plan when the viewer first
    // comes into view, then each other level or the section the visitor chooses).
    var fpSeen = false;
    var fpTrack = function (lv) {
      if (fpSeen) trackOnce('floorplan_view', lv.id, { plan_level: lv === fpCfg.section ? 'Section' : lv.name });
    };
    whenSeen(stage, function () { fpSeen = true; if (current) fpTrack(current); }, .5);

    function show(id) {
      var lv = entries.filter(function (e) { return e.id === id; })[0] || entries[0];
      current = lv;
      fpTrack(lv);
      list.querySelectorAll('button').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-level') === lv.id));
      });
      nameEl.textContent = lv === fpCfg.section ? 'Architectural Section' : lv.name;
      rlEl.textContent = lv.rl ? 'Floor level · RL ' + lv.rl : 'Through the residence · levels in metres';
      roomsEl.textContent = lv.rooms ? lv.rooms.join('  ·  ')
        : 'How the floor levels step up the site, with the heights noted on the architect’s drawing.';
      stage.classList.toggle('is-wide', lv === fpCfg.section);
      reset();
      if (svgCache[lv.id]) { canvas.innerHTML = svgCache[lv.id]; return; }
      canvas.innerHTML = '<p class="fp__loading">Loading plan…</p>';
      function load(tries) {
        return fetch(lv.svg).then(function (r) { if (!r.ok) throw r; return r.text(); }).catch(function (err) {
          if (tries > 1) return new Promise(function (res) { setTimeout(res, 600); }).then(function () { return load(tries - 1); });
          throw err;
        });
      }
      load(3).then(function (t) {
        svgCache[lv.id] = t;
        if (current === lv) canvas.innerHTML = t;
      }).catch(function () {
        if (current !== lv) return;
        canvas.innerHTML = '';
        var p = el('p', { 'class': 'fp__loading' }, 'This plan could not be displayed. Please reload the page.');
        canvas.appendChild(p);
      });
    }

    // toolbar
    fp.addEventListener('click', function (e) {
      var t = e.target.closest('[data-fp]');
      if (!t) return;
      var a = t.getAttribute('data-fp');
      if (a === 'in') zoomAt(z.s * 1.5);
      else if (a === 'out') zoomAt(z.s / 1.5);
      else if (a === 'reset') reset();
      else if (a === 'full') setFull(!fp.classList.contains('is-full'));
    });
    function setFull(on) {
      fp.classList.toggle('is-full', on);
      document.body.style.overflow = on ? 'hidden' : '';
      var ft = fp.querySelector('.fp__tool[data-fp="full"]');
      ft.textContent = on ? 'Exit full screen' : 'Full screen';
      ft.setAttribute('aria-label', on ? 'Exit full screen' : 'View full screen');
      requestAnimationFrame(function () { reset(); stage.focus({ preventScroll: true }); });
    }

    // wheel: zoom in full screen, or with Ctrl / trackpad pinch inline
    stage.addEventListener('wheel', function (e) {
      if (!fp.classList.contains('is-full') && !e.ctrlKey) return;
      e.preventDefault();
      var r = stage.getBoundingClientRect();
      zoomAt(z.s * Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    // drag to pan, two-finger pinch to zoom
    var pts = {}, last = null, pinch = null;
    stage.addEventListener('pointerdown', function (e) {
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pts);
      if (ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: z.s };
        last = null;
      } else if (z.s > 1) {
        last = { x: e.clientX, y: e.clientY };
        try { stage.setPointerCapture(e.pointerId); } catch (err) { /* pointer already released */ }
      }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pts);
      if (pinch && ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]], r = stage.getBoundingClientRect();
        zoomAt(pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      } else if (last) {
        z.x += e.clientX - last.x; z.y += e.clientY - last.y;
        last = { x: e.clientX, y: e.clientY }; clamp(); apply();
      }
    });
    function up(e) {
      delete pts[e.pointerId];
      if (Object.keys(pts).length < 2) pinch = null;
      if (!Object.keys(pts).length) last = null;
    }
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('dblclick', function (e) {
      var r = stage.getBoundingClientRect();
      if (z.s > 1.001) reset(); else zoomAt(2.5, e.clientX - r.left, e.clientY - r.top);
    });

    // keyboard: + / - / 0 and arrow keys on the plan; Escape leaves full screen
    stage.addEventListener('keydown', function (e) {
      var k = e.key, step = 60;
      if (k === '+' || k === '=') zoomAt(z.s * 1.5);
      else if (k === '-' || k === '_') zoomAt(z.s / 1.5);
      else if (k === '0') reset();
      else if (z.s > 1 && /^Arrow/.test(k)) {
        z.x += k === 'ArrowLeft' ? step : k === 'ArrowRight' ? -step : 0;
        z.y += k === 'ArrowUp' ? step : k === 'ArrowDown' ? -step : 0;
        clamp(); apply();
      } else return;
      e.preventDefault();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && fp.classList.contains('is-full')) setFull(false);
    });
    window.addEventListener('resize', function () { clamp(); apply(); });

    show(fpCfg.defaultLevel || entries[0].id);
  }

  /* ---------- Event invitation: hide it, and every registration link, once the event has ended ---------- */
  var invite = document.getElementById('event');
  var eventEnds = Date.parse((cfg.event && cfg.event.ends) || (invite && invite.getAttribute('data-ends')) || '');
  var eventLive = Number.isFinite(eventEnds) && Date.now() < eventEnds;
  if (invite) invite.hidden = !eventLive;
  Array.prototype.forEach.call(document.querySelectorAll('[data-register]'), function (a) { a.hidden = !eventLive; });
  // Old event campaign links should lead to the current private inspection form, not a hidden registration.
  if (!eventLive && ['#event', '#register', '#rsvp'].indexOf(location.hash) !== -1) {
    history.replaceState(null, '', '#enquiry');
    requestAnimationFrame(function () {
      var enquiry = document.getElementById('enquiry');
      if (enquiry) enquiry.scrollIntoView({ block: 'start' });
    });
  }

  /* ---------- Sending forms ----------
     Both forms are sent with fetch to the provider in site-config.js (Formspree or Web3Forms), so they
     arrive in the same enquiry inbox. Resolves only when the provider confirms delivery. */
  var c = cfg.contact || {};
  var fcfg = cfg.enquiryForm || {};
  var provider = fcfg.provider === 'web3forms' ? 'web3forms' : 'formspree';
  var connected = !!fcfg.id;
  var sendForm = function (fields, subject) {
    var url, body;
    subject = subject || fcfg.subject;
    if (provider === 'formspree') {
      url = 'https://formspree.io/f/' + encodeURIComponent(fcfg.id);
      body = Object.assign({ _subject: subject }, fields);
    } else {
      url = 'https://api.web3forms.com/submit';
      body = Object.assign({ access_key: fcfg.id, subject: subject, from_name: 'The Terrigal Residence website',
                             botcheck: !!fields._gotcha }, fields);
      delete body._gotcha;
    }
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        // Formspree answers { ok: true }; Web3Forms answers { success: true }
        var ok = r.ok && (provider === 'formspree' ? j.ok === true : j.success === true);
        if (!ok) {
          var err = new Error('not delivered');
          err.fields = (j.errors || []).map(function (x) { return x.field; });
          throw err;
        }
      });
    });
  };
  var phoneLine = function () {
    return (c.firstName || c.name) + ' on ' + c.phone + (c.email ? ' or email ' + c.email : '');
  };

  /* ---------- Meet the Developer registration (12 December 2026) ----------
     "Register Your Interest" in the invitation opens a short form in place (no pop-up). On confirmed
     delivery the form is replaced by the confirmation message and the GA4 event
     meet_developer_registration is sent (plus a Google Ads conversion if googleAds.labels.registration is set). */
  var reg = document.getElementById('register');
  var regBtn = document.getElementById('register-open');
  if (reg && regBtn && eventLive) {
    var ev = cfg.event || {};
    var regStatus = document.getElementById('register-status');
    var regSubmit = reg.querySelector('[type="submit"]');
    var regSay = function (msg, kind) { regStatus.textContent = msg; regStatus.className = 'register__status' + (kind ? ' is-' + kind : ''); };
    var openReg = function (focus) {
      reg.hidden = false;
      regBtn.setAttribute('aria-expanded', 'true');
      if (focus) setTimeout(function () { reg.elements.name.focus({ preventScroll: true }); reg.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30);
    };
    regBtn.addEventListener('click', function () {
      var opening = reg.hidden;
      if (opening) {
        openReg(true);
        if (window.TR_TRACKING) window.TR_TRACKING.track('registration_open', 'meet_developer_register_click');
      } else {
        reg.hidden = true;
        regBtn.setAttribute('aria-expanded', 'false');
      }
    });
    // The card over the hero photograph: scroll to the invitation and open the form there.
    Array.prototype.forEach.call(document.querySelectorAll('[data-register-open]'), function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        invite.scrollIntoView({ behavior: 'smooth', block: 'start' });
        openReg(true);
        if (window.TR_TRACKING) window.TR_TRACKING.track('registration_open', 'meet_developer_register_click', { params: { placement: 'hero' } });
      });
    });
    // Shareable links (email, social, ads) such as terrigalhousesforsale.com.au/#register open the form straight away.
    if (location.hash === '#register' || location.hash === '#rsvp') {
      setTimeout(function () { invite.scrollIntoView(); openReg(true); }, 0);
    }
    if (!connected) {
      regSubmit.disabled = true;
      regSay('Registrations are not connected yet. Please call ' + phoneLine() + '.', 'error');
    }

    reg.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!connected || regSubmit.disabled) return;
      var req = [
        [reg.elements.name, function (v) { return !!v.trim(); }, 'Please enter your name.'],
        [reg.elements.email, function (v, el) { return !!v.trim() && el.validity.valid; }, 'Please enter a valid email address.'],
        [reg.elements.mobile, function (v) { return v.replace(/[^\d]/g, '').length >= 8; }, 'Please enter your mobile number.']
      ];
      req.forEach(function (r) { r[0].removeAttribute('aria-invalid'); });
      for (var i = 0; i < req.length; i++) {
        if (!req[i][1](req[i][0].value, req[i][0])) { req[i][0].setAttribute('aria-invalid', 'true'); req[i][0].focus(); regSay(req[i][2], 'error'); return; }
      }
      var fields = {
        enquiry_type: ev.label || 'Meet the Developer registration',
        name: reg.elements.name.value.trim(),
        email: reg.elements.email.value.trim(),
        mobile: reg.elements.mobile.value.trim(),
        guests: reg.elements.guests.value,
        _gotcha: reg.elements._gotcha.value
      };
      var source = window.TR_TRACKING && window.TR_TRACKING.adSource();
      if (source) fields.source = source;
      regSubmit.disabled = true;
      regSay('Sending…');
      sendForm(fields, ev.subject).then(function () {
        var token = 'reg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
        // Confirmed delivery only. Both events carry the same one-time transaction_id and no contact details:
        // meet_developer_registration (event-specific) and generate_lead (all completed leads, lead_type tells them apart).
        if (window.TR_TRACKING) {
          window.TR_TRACKING.track('registration', 'meet_developer_registration', { transactionId: token, params: { guests: Number(fields.guests) } });
          window.TR_TRACKING.track('registration_lead', 'generate_lead', { transactionId: token, params: { lead_type: 'meet_developer_registration' } });
        }
        var done = document.getElementById('register-done');
        reg.hidden = true;
        regBtn.hidden = true;
        done.hidden = false;
        done.focus();
      }).catch(function (err) {
        var bad = (err && err.fields) || [];
        if (bad.indexOf('email') > -1) { reg.elements.email.setAttribute('aria-invalid', 'true'); reg.elements.email.focus(); regSay('Please check your email address and try again.', 'error'); }
        else regSay('Sorry, your registration could not be sent. Please try again, or call ' + phoneLine() + '.', 'error');
        regSubmit.disabled = false;
      });
    });
  }

  /* ---------- Inspection enquiry form ----------
     Visitors go to thank-you/ ONLY after the provider confirms delivery. A one-time token travels with them
     (sessionStorage) so the thank-you page can count the conversion once and only once. */
  var form = document.getElementById('enquiry');
  if (form) {
    var status = document.getElementById('enquiry-status');
    var submit = form.querySelector('[type="submit"]');
    var say = function (msg, kind) { status.textContent = msg; status.className = 'enquiry__status' + (kind ? ' is-' + kind : ''); };

    // no inspection dates in the past
    var dateIn = form.elements.preferred_date;
    if (dateIn) {
      var t = new Date();
      dateIn.min = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2);
    }

    if (!connected) {
      submit.disabled = true;
      submit.classList.add('btn--pending');
      say('Placeholder: this form is not yet connected to a delivery service, so it cannot send enquiries yet. Please call ' + (c.firstName || c.name) + ' on ' + c.phone + '.', 'pending');
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!connected || submit.disabled) return;
      var name = form.elements.name, email = form.elements.email;
      [name, email].forEach(function (f) { f.removeAttribute('aria-invalid'); });
      if (!name.value.trim()) { name.setAttribute('aria-invalid', 'true'); name.focus(); say('Please enter your full name.', 'error'); return; }
      if (!email.value.trim() || !email.validity.valid) { email.setAttribute('aria-invalid', 'true'); email.focus(); say('Please enter a valid email address.', 'error'); return; }

      var fields = {
        enquiry_type: 'General enquiry',
        name: name.value.trim(),
        email: email.value.trim(),
        mobile: form.elements.mobile.value.trim() || 'Not given',
        preferred_date: dateIn && dateIn.value
          ? new Date(dateIn.value + 'T00:00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
          : 'Not given',
        message: form.elements.message.value.trim() || '(No message)',
        _gotcha: form.elements._gotcha.value
      };
      // Where the visitor came from, when they arrived from an ad (shown in the enquiry email)
      var source = window.TR_TRACKING && window.TR_TRACKING.adSource();
      if (source) fields.source = source;
      submit.disabled = true;
      say('Sending…');
      sendForm(fields).then(function () {
        // Delivery confirmed: hand a one-time token to the thank-you page, which records the conversion.
        var token = 'enq-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
        var stored = false;
        try { sessionStorage.setItem('tr-enquiry', token); stored = true; } catch (err) { /* storage blocked */ }
        if (!stored && window.TR_TRACKING) window.TR_TRACKING.track('enquiry', 'generate_lead', { transactionId: token, params: { lead_type: 'enquiry' } });
        say('Thank you. Your enquiry has been sent.', 'ok');
        form.reset();
        setTimeout(function () { window.location.href = 'thank-you/'; }, stored ? 0 : 800);
      }).catch(function (err) {
        // Nothing is counted for a failed submission.
        var bad = (err && err.fields) || [];
        if (bad.indexOf('email') > -1) { email.setAttribute('aria-invalid', 'true'); email.focus(); say('Please check your email address and try again.', 'error'); }
        else say('Sorry, your enquiry could not be sent. Please try again, or call ' + phoneLine() + '.', 'error');
        submit.disabled = false;
      });
    });
  }

  /* ---------- Secondary actions ---------- */
  var actions = document.getElementById('actions');
  if (actions) {
    var action = function (label, href, opts) {
      opts = opts || {};
      if (!href) {
        var p = el('span', { 'class': 'btn btn--pending', role: 'note' });
        p.appendChild(el('span', null, label));
        p.appendChild(el('span', { 'class': 'btn__note' }, opts.pending));
        return p;
      }
      var a = el('a', { 'class': 'btn', href: href }, label);
      if (opts.download) a.setAttribute('download', '');
      return a;
    };
    actions.appendChild(action('View Floor Plans', '#plans'));
    // The brochure download button was removed (Nov 2026). To bring it back, set `brochurePdf` in
    // site-config.js and restore:
    //   actions.appendChild(action('Download Property Brochure', cfg.brochurePdf, { download: true, pending: '…' }));
  }

  /* ---------- Call / enquire bar (small screens) ---------- */
  var quick = document.getElementById('quick-contact');
  if (quick) {
    if (c.phone) {
      var qc = el('a', { 'class': 'quick-contact__call', href: 'tel:' + (c.phoneLink || c.phone.replace(/[^\d+]/g, '')) });
      qc.appendChild(el('span', null, 'Call ' + (c.firstName || c.name)));
      qc.appendChild(el('span', { 'class': 'quick-contact__num' }, c.phone));
      quick.appendChild(qc);
    }
    quick.appendChild(el('a', { 'class': 'quick-contact__enquire', href: '#enquiry' }, 'Inspection'));
    quick.hidden = false;
    var pastHero = false, atEnquiry = false;
    var syncQuick = function () { quick.classList.toggle('is-shown', pastHero && !atEnquiry); };
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { pastHero = !en[0].isIntersecting; syncQuick(); })
        .observe(document.querySelector('.arrival'));
      new IntersectionObserver(function (en) { atEnquiry = en[0].isIntersecting; syncQuick(); })
        .observe(document.getElementById('inspections'));
    } else { pastHero = true; syncQuick(); }
  }

  /* ---------- Full-screen viewer ---------- */
  var viewer = (function () {
    var root = document.getElementById('viewer');
    var img = document.getElementById('viewer-img');
    var count = document.getElementById('viewer-count');
    var caption = document.getElementById('viewer-caption');
    var items = [], index = 0, opener = null;
    var viewed = {}, viewedCount = 0;

    function show(i) {
      index = (i + items.length) % items.length;
      var it = items[index];
      // gallery_engagement "browse": once per page view, when a visitor has looked at three or more photographs.
      if (!viewed[index]) { viewed[index] = true; viewedCount++; }
      if (viewedCount === 3) trackOnce('gallery_engagement', 'browse', { action: 'browse', photos_viewed: 3 });
      img.classList.add('is-loading');
      img.onload = function () { img.classList.remove('is-loading'); };
      img.removeAttribute('srcset');
      if (it.srcset) { img.srcset = it.srcset; img.sizes = '100vw'; }
      img.src = it.src;
      img.alt = it.alt || '';
      if (img.complete) img.classList.remove('is-loading');
      caption.textContent = it.caption || '';
      count.textContent = items.length > 1 ? pad(index + 1) + ' / ' + pad(items.length) : '';
      root.querySelectorAll('.viewer__nav').forEach(function (b) { b.hidden = items.length < 2; });
      // warm the neighbours
      [index + 1, index - 1].forEach(function (n) {
        var nb = items[(n + items.length) % items.length];
        if (nb) { var pre = new Image(); if (nb.srcset) { pre.sizes = '100vw'; pre.srcset = nb.srcset; } pre.src = nb.src; }
      });
    }
    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    function open(list, i, from) {
      items = list; opener = from || document.activeElement;
      // gallery_engagement "open": once per photograph per page view (photo_number = Plate number).
      trackOnce('gallery_engagement', 'open-' + i, { action: 'open', photo_number: i + 1 });
      root.hidden = false;
      document.body.style.overflow = 'hidden';
      show(i);
      root.querySelector('.viewer__close').focus();
    }
    function close() {
      root.hidden = true;
      document.body.style.overflow = '';
      img.removeAttribute('src');
      if (opener && opener.focus) opener.focus({ preventScroll: true });
    }

    root.addEventListener('click', function (e) {
      var act = e.target.closest('[data-viewer]');
      if (act) { var a = act.getAttribute('data-viewer'); if (a === 'close') close(); else show(index + (a === 'next' ? 1 : -1)); return; }
      if (e.target === root || e.target.classList.contains('viewer__stage')) close();
    });
    document.addEventListener('keydown', function (e) {
      if (root.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
      else if (e.key === 'Tab') {
        var f = Array.prototype.filter.call(root.querySelectorAll('button'), function (b) { return !b.hidden; });
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    // swipe
    var x0 = null;
    img.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
    img.addEventListener('pointerup', function (e) {
      if (x0 === null) return;
      var dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) show(index + (dx < 0 ? 1 : -1));
    });

    return { open: open };
  })();

  // Photographs: every [data-plate] button, in page order
  var plateBtns = Array.prototype.slice.call(document.querySelectorAll('[data-plate]'));
  var photoItems = plateBtns.map(function (b) {
    var im = b.querySelector('img');
    var fc = b.closest('figure').querySelector('figcaption');
    var no = fc && fc.querySelector('.plate__no');
    var text = fc ? fc.textContent.replace(no ? no.textContent : '', '').trim() : '';
    var srcs = im.getAttribute('srcset').split(',');
    return {
      src: srcs[srcs.length - 1].trim().split(' ')[0],
      srcset: im.getAttribute('srcset'),
      alt: im.alt,
      caption: text
    };
  });
  plateBtns.forEach(function (b, i) {
    b.setAttribute('aria-label', 'Enlarge photograph ' + (i + 1) + ' of ' + plateBtns.length + ': ' + photoItems[i].caption);
    b.addEventListener('click', function () { viewer.open(photoItems, i, b); });
  });
  document.querySelectorAll('[data-goto]').forEach(function (b) {
    b.addEventListener('click', function () {
      var i = parseInt(b.getAttribute('data-goto'), 10) - 1;
      viewer.open(photoItems, i, b);
    });
  });

  /* ---------- Mobile menu ---------- */
  var toggle = document.querySelector('.menu-toggle');
  var menu = document.getElementById('menu');
  function setMenu(open) {
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close' : 'Menu';
    document.body.style.overflow = open ? 'hidden' : '';
  }
  toggle.addEventListener('click', function () { setMenu(menu.hidden); });
  menu.addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    setMenu(false);
    var target = document.querySelector(a.getAttribute('href'));
    requestAnimationFrame(function () {
      if (target) target.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      history.replaceState(null, '', a.getAttribute('href'));
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !menu.hidden) { setMenu(false); toggle.focus(); }
  });

  /* ---------- Header state & active section ---------- */
  var header = document.querySelector('.site-header');
  function onScroll() { header.classList.toggle('is-scrolled', window.scrollY > 8); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if ('IntersectionObserver' in window) {
    var links = {};
    document.querySelectorAll('.nav__list a').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var a = links[en.target.id];
        if (a && en.isIntersecting) {
          Object.keys(links).forEach(function (k) { links[k].classList.remove('is-active'); });
          a.classList.add('is-active');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(links).forEach(function (id) { var s = document.getElementById(id); if (s) spy.observe(s); });

    /* Reveal on scroll */
    var reveals = document.querySelectorAll('.reveal');
    if (reduceMotion.matches) {
      reveals.forEach(function (r) { r.classList.add('is-in'); });
    } else {
      var ro = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add('is-in'); ro.unobserve(en.target); }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.01 });
      reveals.forEach(function (r) { ro.observe(r); });
    }
  } else {
    document.querySelectorAll('.reveal').forEach(function (r) { r.classList.add('is-in'); });
  }
})();
