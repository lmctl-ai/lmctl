/* lmsite site.js: ONE file that every page of every lmctlhq site loads (<script src="/site.js" defer></script>). Source of truth: github.com/lmctlhq/lmsite.
   Each site serves its own copy from its own origin (so a strict CSP with script-src 'self' keeps working); scripts/sync.sh copies it into the site repos.
   To add a feature: add a module below and call it from run(). Nothing site-specific lives in the pages.

   Analytics (Google Analytics 4): the measurement id is public, not a secret. It is picked by host name. Page views only. The page is reported by origin and
   path (never the query, and the hash only for hash-routed apps), no referrer, no ad signals. Skipped when the browser sends Do Not Track or Global Privacy Control. */
(function () {
  'use strict';
  var VERSION = '2';
  // host (without "www.") -> settings. hashRoutes: the site is a hash-routed app, so each route change is reported as a page view.
  var SITES = {
    'lmscript.io': { ga: 'G-EREGNMSD78' },
    'lmnature.com': { ga: 'G-FZYLYSZN9B' },
    'lmmol.com': { ga: 'G-3TEXB6WYLW', hashRoutes: true },
    'neochart.com': { ga: 'G-T60X88JHVP' },
    'egtry.com': { ga: 'G-BV14XEL71J' },
    'lmctl.com': { ga: 'G-N75P1M445L' }
  };
  var host = location.hostname.replace(/^www\./, '');
  var site = SITES[host];
  window.lmsite = { version: VERSION, host: host, site: site || null };

  // Moved page: the old page says where it went with <meta name="lmsite-redirect" content="/new/path">. Only a plain path on
  // this site is accepted (never another host). The query and hash are kept, and the old page is not counted or kept in history.
  var moved = document.querySelector && document.querySelector('meta[name="lmsite-redirect"]');
  var to = moved && moved.getAttribute('content');
  if (to && /^\/[A-Za-z0-9_~-][A-Za-z0-9._~\/-]*$/.test(to) && to !== location.pathname) {
    location.replace(to + location.search + location.hash);
    return;
  }

  if (!site) return;                                                 // unknown host (localhost, a preview URL): do nothing

  function analytics() {
    if (!site.ga) return;
    if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true) return;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = window.gtag || gtag;
    var where = function () { return location.origin + location.pathname + (site.hashRoutes ? location.hash : ''); };
    window.gtag('js', new Date());
    window.gtag('config', site.ga, { page_location: where(), page_referrer: '', allow_google_signals: false, allow_ad_personalization_signals: false, send_page_view: true });
    if (site.hashRoutes) window.addEventListener('hashchange', function () {
      window.gtag('event', 'page_view', { page_location: where(), page_path: location.pathname + location.hash, page_title: document.title });
    });
    var s = document.createElement('script');
    s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(site.ga);
    document.head.appendChild(s);
  }

  function run() { analytics(); }
  run();
})();
