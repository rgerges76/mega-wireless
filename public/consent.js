// Mega Wireless cookie consent. Nothing optional loads until the visitor accepts.
// Optional: Google Analytics (/assets/analytics.js) and first-party visit tracking (/assets/growth.js,
// on pages whose consent.js tag has data-growth). The choice is stored in localStorage "mw_consent".
// Also: click-to-load Google Map (iframe[data-src]) and "Cookie settings" buttons ([data-consent-open]).
(() => {
  const KEY = 'mw_consent';
  const me = document.currentScript;
  const wantsGrowth = me && me.hasAttribute('data-growth');
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const save = (v) => { try { localStorage.setItem(KEY, v); localStorage.setItem(KEY + '_at', new Date().toISOString()); } catch {} };

  const T = {
    en: { text: 'We use optional analytics (Google Analytics and our own visit tracking) to improve this site. They only run if you accept.', policy: 'Cookie policy', accept: 'Accept', reject: 'Reject', map: 'Show map', mapNote: 'Loads Google Maps' },
    es: { text: 'Usamos analítica opcional (Google Analytics y nuestro propio seguimiento de visitas) para mejorar este sitio. Solo se activa si usted acepta.', policy: 'Política de cookies', accept: 'Aceptar', reject: 'Rechazar', map: 'Ver mapa', mapNote: 'Carga Google Maps' },
    ar: { text: 'بنستخدم أدوات تحليل اختيارية (Google Analytics وتتبع الزيارات الخاص بينا) عشان نحسّن الموقع. مش بتشتغل غير لو وافقت.', policy: 'سياسة الكوكيز', accept: 'موافق', reject: 'رفض', map: 'اعرض الخريطة', mapNote: 'بيحمّل خرائط جوجل' },
  };
  const lang = () => { const l = (document.documentElement.lang || 'en').slice(0, 2); return T[l] ? l : 'en'; };

  // Styles: the site's own blue and ink, white card, 44px controls, visible focus.
  const css = document.createElement('style');
  css.textContent = `
.mw-consent{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483000;max-width:620px;margin:0 auto;background:#fff;color:#111729;border:1px solid #e8edf8;border-radius:16px;box-shadow:0 18px 50px rgba(17,23,41,.22);padding:18px 20px;display:grid;grid-template-columns:1fr auto;gap:12px 18px;align-items:center;font:15px/1.5 "DM Sans","Hanken Grotesk",system-ui,sans-serif}
.mw-consent[hidden]{display:none}
.mw-consent p{margin:0}
.mw-consent a{color:#075bfa}
.mw-consent__btns{display:flex;gap:10px}
.mw-consent button{min-height:44px;min-width:96px;padding:10px 18px;border-radius:999px;border:2px solid #075bfa;background:#fff;color:#075bfa;font:600 15px/1 inherit;cursor:pointer}
.mw-consent button:hover{background:#075bfa;color:#fff}
.mw-consent button:focus-visible,.mw-legal button:focus-visible,.map-load:focus-visible{outline:3px solid #111729;outline-offset:2px}
@media (max-width:560px){.mw-consent{grid-template-columns:1fr}.mw-consent__btns button{flex:1}}
.mw-legal{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:14px;margin-top:18px;padding-top:14px;border-top:1px solid rgba(255,255,255,.18)}
.mw-legal a{color:inherit}
.mw-legal button{background:none;border:0;padding:0;color:inherit;font:inherit;text-decoration:underline;cursor:pointer}
.map-load{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;width:100%;min-height:320px;border:0;background:#f4f7fd;color:#111729;font:600 16px/1.4 inherit;cursor:pointer}
.map-load small{font-weight:400;color:#505a71}
`;
  document.head.append(css);

  function loadOptional() {
    if (window.__mwOptionalLoaded) return;
    window.__mwOptionalLoaded = true;
    const a = document.createElement('script');
    a.src = '/assets/analytics.js';
    a.onload = () => { if (wantsGrowth) { const g = document.createElement('script'); g.src = '/assets/growth.js'; document.body.append(g); } };
    document.head.append(a);
  }
  function clearOptional() {
    const host = location.hostname.replace(/^www\./, '');
    document.cookie.split(';').map((c) => c.split('=')[0].trim()).filter((n) => /^_ga/.test(n)).forEach((n) => {
      ['', '; domain=.' + host, '; domain=' + location.hostname].forEach((d) => { document.cookie = `${n}=; Max-Age=0; path=/${d}`; });
    });
    try { localStorage.removeItem('mw_attribution'); sessionStorage.removeItem('mw_session_id'); } catch {}
  }

  // Banner
  const bar = document.createElement('section');
  bar.className = 'mw-consent';
  bar.setAttribute('aria-label', 'Cookie choices');
  bar.hidden = true;
  function render() {
    const t = T[lang()];
    bar.dir = lang() === 'ar' ? 'rtl' : 'ltr';
    bar.innerHTML = `<p>${t.text} <a href="/cookies.html">${t.policy}</a></p><div class="mw-consent__btns"><button type="button" data-v="denied">${t.reject}</button><button type="button" data-v="granted">${t.accept}</button></div>`;
    bar.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => choose(b.dataset.v)));
    document.querySelectorAll('.map-load').forEach((b) => { b.innerHTML = `${T[lang()].map}<small>${T[lang()].mapNote}</small>`; });
  }
  function choose(v) {
    const before = read();
    save(v);
    bar.hidden = true;
    if (v === 'granted') loadOptional();
    else { clearOptional(); if (before === 'granted') location.reload(); }
  }
  function show(focus) { bar.hidden = false; if (focus) bar.querySelector('button')?.focus(); }

  // Click-to-load map: Google Maps only loads when the visitor asks for it.
  document.querySelectorAll('iframe[data-src]').forEach((f) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'map-load';
    b.addEventListener('click', () => { f.src = f.dataset.src; f.hidden = false; b.remove(); });
    f.hidden = true; f.before(b);
  });

  render();
  document.body.append(bar);
  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  document.querySelectorAll('[data-consent-open]').forEach((b) => b.addEventListener('click', () => show(true)));

  const state = read();
  if (state === 'granted') loadOptional();
  else if (state !== 'denied') show(false);
})();
