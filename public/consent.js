// Cookie and tracking consent. Nothing optional loads until the visitor says yes.
// Optional: Google Analytics (/assets/analytics.js) and first-party visit tracking (/assets/growth.js).
// The choice itself is stored in localStorage as "mw_consent" (strictly necessary, no cookie).
(() => {
  const KEY = 'mw_consent';
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const save = (v) => { try { localStorage.setItem(KEY, v); localStorage.setItem(KEY + '_at', new Date().toISOString()); } catch {} };

  function loadOptional() {
    if (window.__mwOptionalLoaded) return;
    window.__mwOptionalLoaded = true;
    const a = document.createElement('script');
    a.src = '/assets/analytics.js';
    a.onload = () => {
      if (document.querySelector('[data-growth-page]')) {
        const g = document.createElement('script'); g.src = '/assets/growth.js'; document.body.append(g);
      }
    };
    document.head.append(a);
  }

  function clearOptional() {
    // Remove Google Analytics cookies and the first-party attribution data.
    document.cookie.split(';').map((c) => c.split('=')[0].trim()).filter((n) => /^_ga/.test(n)).forEach((n) => {
      const host = location.hostname.replace(/^www\./, '');
      ['', '; domain=.' + host, '; domain=' + location.hostname].forEach((d) => { document.cookie = `${n}=; Max-Age=0; path=/${d}`; });
    });
    try { localStorage.removeItem('mw_attribution'); sessionStorage.removeItem('mw_session_id'); } catch {}
  }

  const banner = document.getElementById('consent');
  function show(focus) {
    if (!banner) return;
    banner.hidden = false;
    // Only move focus when the visitor opened the settings themselves; never steal it on page load.
    if (focus === true) banner.querySelector('button')?.focus({ preventScroll: true });
  }
  function choose(v) {
    const before = read();
    save(v);
    if (banner) banner.hidden = true;
    if (v === 'granted') loadOptional();
    else { clearOptional(); if (before === 'granted') location.reload(); }
  }

  banner?.querySelector('[data-consent="accept"]')?.addEventListener('click', () => choose('granted'));
  banner?.querySelector('[data-consent="reject"]')?.addEventListener('click', () => choose('denied'));
  document.querySelectorAll('[data-consent-open]').forEach((b) => b.addEventListener('click', () => show(true)));

  const state = read();
  if (state === 'granted') loadOptional();
  else if (state !== 'denied') show();

  // Close open menus with Escape (keyboard users).
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('details[open].menu, details[open].join').forEach((d) => { d.open = false; d.querySelector('summary')?.focus(); });
  });
})();
