/* The Terrigal Residence: measurement (Google Ads conversions and optional Google Analytics 4).
 *
 * IDs come from site-config.js. While they're empty, nothing from Google loads and
 * contact actions are only recorded locally in dataLayer.
 *
 * Privacy controls:
 *  - A visitor can switch measurement off on the privacy page. That choice is kept in
 *    this browser and stops Google's tag loading at all.
 *  - Visitors in the EEA, UK and Switzerland default to "denied" (Google Consent Mode),
 *    so no advertising or analytics cookies are set for them.
 *
 * Actions:
 *  - enquiry: fired by thank-you/ only when it carries a one-time token that the form sets
 *    after the provider confirms delivery. Reloading or visiting the page directly counts
 *    nothing, and the token doubles as the conversion's transaction_id so Google can
 *    discard any duplicate.
 *  - phone / email: any click on a tel: or mailto: link. These are interactions, not proof
 *    that a call or email took place.
 *  - listing: any click on a link marked data-listing (the agency listing).
 *  - registration: GA4 event meet_developer_registration, sent by main.js only after the
 *    12 December registration form is confirmed delivered (with guests and a transaction_id).
 *    The same registration also sends generate_lead (lead_type: meet_developer_registration).
 *
 * Event map (GA4). Completed leads, only after the form provider confirms delivery:
 *    generate_lead               every lead; lead_type = enquiry | meet_developer_registration
 *    meet_developer_registration 12 December registrations only (guests)
 * Interest signals, each at most once per page view per key (main.js trackOnce):
 *    downsizing_section_view, lift_details_view, personalisation_view (section), floorplan_view (plan_level),
 *    gallery_engagement (action: open + photo_number, or browse after 3 photos),
 *    meet_developer_register_click (placement), phone_click, email_click, listing_click.
 * No event carries a name, email address or phone number. dataLayer pushes are kept for a future
 * Tag Manager container; there is none today, so nothing is sent twice. If one is added, don't
 * also create GA4 tags for these events in it.
 */
(function () {
  'use strict';

  var cfg = window.SITE_CONFIG || {};
  var ads = cfg.googleAds || {};
  var labels = ads.labels || {};
  var ga = (cfg.googleAnalytics || {}).measurementId || '';
  var OPT_OUT = 'tr-measurement-off';

  function optedOut() { try { return localStorage.getItem(OPT_OUT) === '1'; } catch (e) { return false; } }

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }

  var tagIds = [ads.conversionId, ga].filter(Boolean);
  var live = tagIds.length > 0 && !optedOut();

  if (live) {
    // Consent Mode defaults: denied where opt-in consent is the norm, granted elsewhere.
    gtag('consent', 'default', {
      ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied',
      region: ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IS', 'IE', 'IT', 'LV',
               'LI', 'LT', 'LU', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'GB', 'CH']
    });
    gtag('consent', 'default', {
      ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted'
    });
    var loadTag = function () {
      if (document.querySelector('script[src*="googletagmanager.com/gtag/js"]')) return; // never install the tag twice
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(tagIds[0]);
      document.head.appendChild(s);
    };
    // Everything below is queued in dataLayer straight away and sent once the tag arrives. On the
    // thank-you page the tag loads immediately so the conversion goes out without delay. Elsewhere
    // it waits until the page has loaded, so it doesn't hold up the first photograph on phones.
    if (/\/thank-you\/?$/.test(location.pathname) || document.readyState === 'complete') loadTag();
    else window.addEventListener('load', function () { setTimeout(loadTag, 0); });
    gtag('js', new Date());
    tagIds.forEach(function (id) { gtag('config', id); });
  }

  /* Record an action. eventName goes to dataLayer and Google Analytics. The matching Google Ads
     label (if set) is sent as a conversion. opts.transactionId removes duplicates in Google Ads. */
  function track(action, eventName, opts) {
    opts = opts || {};
    var params = Object.assign({}, opts.params || {});
    if (opts.transactionId) params.transaction_id = opts.transactionId;
    window.dataLayer.push(Object.assign({ event: eventName }, params));
    if (!live) return;
    if (ga) gtag('event', eventName, params);
    if (ads.conversionId && labels[action]) {
      var p = { send_to: ads.conversionId + '/' + labels[action] };
      if (opts.transactionId) p.transaction_id = opts.transactionId;
      gtag('event', 'conversion', p);
    }
  }

  // Phone, email and agency-listing clicks, on any page that loads this file
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="tel:"], a[href^="mailto:"], a[data-listing]');
    if (!a) return;
    if (a.hasAttribute('data-listing')) track('listing', 'listing_click');
    else if (a.getAttribute('href').indexOf('tel:') === 0) track('phone', 'phone_click');
    else track('email', 'email_click');
  });

  /* Ad-click details for the enquiry email. When a visitor lands from an ad, the click ID (gclid,
     gbraid or wbraid) and any utm_ campaign tags are kept for this browser session, so the enquiry
     can say it came from Google Ads. Google's own conversion cookie (_gcl_aw, set by the tag
     above) still carries the click for attribution, whatever page the visitor lands on. */
  var LANDING = 'tr-landing';
  try {
    var q = new URLSearchParams(location.search), found = {};
    ['gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(function (k) {
      var v = q.get(k);
      if (v) found[k] = v.slice(0, 200);
    });
    if (Object.keys(found).length) sessionStorage.setItem(LANDING, JSON.stringify(found));
  } catch (e) { /* storage blocked */ }

  function adSource() {
    var d = {};
    try { d = JSON.parse(sessionStorage.getItem(LANDING) || '{}'); } catch (e) { /* storage blocked */ }
    if (!d.gclid) { // returning visitor: fall back to Google's conversion cookie (GCL.<time>.<gclid>)
      var m = document.cookie.match(/(?:^|;\s*)_gcl_aw=GCL\.\d+\.([^;]+)/);
      if (m) d.gclid = decodeURIComponent(m[1]);
    }
    var click = d.gclid || d.gbraid || d.wbraid;
    var parts = [];
    if (click) parts.push('Google Ads click');
    if (d.utm_source || d.utm_medium) parts.push([d.utm_source, d.utm_medium].filter(Boolean).join(' / '));
    if (d.utm_campaign) parts.push('campaign: ' + d.utm_campaign);
    if (d.utm_term) parts.push('keyword: ' + d.utm_term);
    if (click) parts.push((d.gclid ? 'gclid' : d.gbraid ? 'gbraid' : 'wbraid') + ': ' + click);
    return parts.join(' · ');
  }

  window.TR_TRACKING = {
    adSource: adSource,
    track: track,
    live: function () { return live; },
    optedOut: optedOut,
    setOptOut: function (off) {
      try { if (off) localStorage.setItem(OPT_OUT, '1'); else localStorage.removeItem(OPT_OUT); } catch (e) { /* storage blocked */ }
    }
  };
})();
