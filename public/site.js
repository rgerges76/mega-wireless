// Shared behaviour for every page. It keeps the live site's wiring:
// Netlify Forms (repair-request, mega-rewards, cracked-screen-contest) posted to "/",
// prices from /repairs.json, inventory from /phones.json, gtag events through /assets/analytics.js.
(() => {
  const gtag = (...a) => { if (typeof window.gtag === 'function') window.gtag(...a); };
  const lang = 'en';

  // ---------- forms ----------
  const MESSAGES = {
    'repair-request': { sending: 'Sending…', ok: 'Got it. We will text or call you soon to confirm the price.', err: 'That did not send. Call (615) 678-5849 or try again.' },
    'mega-rewards': { sending: 'Creating…', ok: 'You are in. Your 100 points are waiting at the counter.', err: 'That did not send. Call (615) 678-5849 or try again.' },
    'cracked-screen-contest': { sending: 'Uploading…', ok: 'Entry received. Good luck. Winner announced Dec 2.', err: 'Upload failed. Check the photo is under 8 MB and try again.' },
    'data-request': { sending: 'Sending…', ok: 'Request received. We will contact you to confirm it is you, then act on it.', err: 'That did not send. Call (615) 678-5849 or email megawireless4717@gmail.com.' },
    'unsubscribe': { sending: 'Sending…', ok: 'Done. We will stop the messages you chose.', err: 'That did not send. Reply STOP to any text, or call (615) 678-5849.' },
  };
  const EVENTS = {
    'repair-request': ['repair_request_started', 'repair_request_completed'],
    'mega-rewards': ['rewards_signup_started', 'rewards_signup_completed'],
    'cracked-screen-contest': ['contest_submit_started', 'contest_submit_completed'],
  };

  document.querySelectorAll('form[data-netlify]').forEach((form) => {
    const name = form.getAttribute('name');
    const btn = form.querySelector('[type="submit"]');
    const msg = form.querySelector('[role="status"]');
    const label = btn ? btn.textContent : '';
    const t = MESSAGES[name] || MESSAGES['repair-request'];
    const say = (text, kind) => { if (msg) { msg.textContent = text; msg.dataset.kind = kind || ''; } };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      if (name === 'unsubscribe' && !form.email.value && !form.phone.value) { say('Enter the email or phone number to unsubscribe.', 'err'); form.email.focus(); return; }
      if (name === 'unsubscribe' && !form.querySelector('fieldset input:checked')) { say('Choose what to stop.', 'err'); return; }
      const file = form.querySelector('input[type="file"]')?.files?.[0];
      if (file && file.size > 8e6) { say(t.err, 'err'); return; }

      const q = new URLSearchParams(location.search);
      const utm = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
      const multipart = form.enctype === 'multipart/form-data';
      let body, headers;
      if (multipart) {
        body = new FormData(form);
        body.set('form-name', name); body.set('language', lang);
        if (q.get('utm_source')) body.set('source', q.get('utm_source'));
      } else {
        body = new URLSearchParams(new FormData(form));
        body.set('form-name', name); body.set('page_url', location.href); body.set('language', lang);
        utm.forEach((k) => { if (q.get(k)) body.set(k, q.get(k)); });
        headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
        body = body.toString();
      }

      const [started, done] = EVENTS[name] || [];
      if (started) gtag('event', started, { page: location.pathname });
      if (btn) { btn.disabled = true; btn.textContent = t.sending; }
      say('');
      try {
        const r = await fetch('/', { method: 'POST', headers, body });
        if (!r.ok) throw new Error(r.status);
        if (done) gtag('event', done, { page: location.pathname, repair: form.problem?.value || '' });
        form.reset();
        say(t.ok, 'ok');
        form.dispatchEvent(new CustomEvent('sent'));
      } catch {
        say(t.err, 'err');
      }
      if (btn) { btn.disabled = false; btn.textContent = label; }
    });
  });

  // ---------- quote ticket (same rules as the live site's growth.js, but needs no tracking) ----------
  const qb = document.getElementById('q-brand'), qm = document.getElementById('q-model'), qp = document.getElementById('q-problem'), qr = document.getElementById('q-result');
  const steps = [...document.querySelectorAll('.quote-progress span')];
  const repairs = () => window.REPAIRS || { screens: [], services: [] };
  function progress() { [qb, qm, qp].forEach((s, i) => steps[i]?.classList.toggle('on', !!s?.value)); }
  function models() {
    if (!qb || !qm) return;
    const list = qb.value === 'Apple' ? (repairs().screens || []).filter((s) => s.active !== false).map((s) => s.model) : [];
    const keep = qm.value;
    qm.replaceChildren(new Option('Choose model', ''), ...list.map((m) => new Option(m, m)), new Option('Other model', 'Other model'));
    qm.disabled = !qb.value;
    if ([...qm.options].some((o) => o.value === keep)) qm.value = keep;
    progress();
  }
  function service(re) { return (repairs().services || []).find((s) => s.active !== false && re.test(s.service || '')); }
  function quote() {
    progress();
    if (!qr) return;
    if (!qb.value || !qm.value || !qp.value) { qr.classList.remove('show'); qr.replaceChildren(); return; }
    let price = '', label = 'Contact Mega Wireless for an exact quote.';
    const apple = qb.value === 'Apple';
    if (qp.value === 'Cracked Screen' && apple) {
      const s = (repairs().screens || []).find((x) => x.model === qm.value && x.active !== false);
      if (s) { price = money(s.price); label = 'Starting screen price'; }
    } else if (qp.value === 'Battery' && apple) { const s = service(/iphone battery/i); if (s) { price = money(s.price); label = 'Starting battery price'; } }
    else if (qp.value === 'Charging') { const s = service(/charging port/i); if (s) { price = money(s.price); label = 'Starting charging-port price'; } }
    else if (qp.value === 'Water Damage') { const s = service(/water damage/i); if (s) { price = money(s.price); label = 'Diagnostic price'; } }
    const repair = `${qb.value} ${qm.value} ${qp.value}`;
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const actions = el('div', 'quote-result-actions');
    const a = (cls, text, href) => { const n = el('a', cls, text); n.href = href; n.dataset.growth = 'quote'; return n; };
    actions.append(
      a('action action-green', 'text us this quote', 'sms:+16156785849?body=' + encodeURIComponent(`Hi Mega Wireless, I need a quote for ${repair}.`)),
      a('action', 'call now', 'tel:+16156785849'),
      a('action', 'directions', 'https://www.google.com/maps/search/?api=1&query=4717+Nolensville+Pike+Nashville+TN+37211'),
    );
    qr.replaceChildren(el('h3', '', repair), el('div', '', label), el('div', 'quote-price', price || 'Exact quote in store'),
      el('p', '', 'Your exact total and repair time are confirmed before any work. Nothing is fixed without your approval.'), actions);
    qr.classList.add('show');
    gtag('event', 'repair_quote_viewed', { repair, price_available: price ? 'yes' : 'no' });
  }
  qb?.addEventListener('change', () => { models(); quote(); });
  qm?.addEventListener('change', quote);
  qp?.addEventListener('change', quote);
  const wanted = new URLSearchParams(location.search).get('problem');
  if (qp && wanted && [...qp.options].some((o) => o.value === wanted)) qp.value = wanted;

  // ---------- prices from /repairs.json ----------
  const money = (v) => { const n = parseFloat(String(v).replace(/[^0-9.]/g, '')); return isFinite(n) && n > 0 ? '$' + n.toFixed(2) : String(v).toLowerCase(); };
  fetch('/repairs.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d) return;
    window.REPAIRS = d;
    models();
    (d.screens || []).forEach((s) => {
      document.querySelectorAll(`[data-screen="${CSS.escape(s.model)}"]`).forEach((cell) => {
        if (s.active === false) cell.closest('tr')?.remove(); else cell.textContent = money(s.price);
      });
    });
    (d.services || []).forEach((s) => {
      document.querySelectorAll(`[data-service="${CSS.escape(s.service.toLowerCase())}"]`).forEach((cell) => {
        if (s.active === false) cell.closest('tr')?.remove(); else cell.textContent = money(s.price);
      });
    });
  }).catch(() => {});

  // ---------- inventory from /phones.json ----------
  const lists = document.querySelectorAll('[data-phones]');
  if (lists.length) {
    fetch('/phones.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      const phones = (d?.phones || []).filter((p) => p.active !== false);
      if (!phones.length) return;
      const isSold = (p) => /sold/i.test(p.availability || '');
      const isLive = (p) => /stock|available/i.test(p.availability || '') && !isSold(p);
      lists.forEach((el) => {
        const [mode, max] = el.dataset.phones.split(':');
        let rows = mode === 'instock' ? phones.filter(isLive) : [...phones.filter((p) => !isSold(p)), ...phones.filter(isSold)];
        if (max) rows = rows.slice(0, +max);
        if (el.tagName === 'TBODY') {
          el.replaceChildren(...rows.map((p) => {
            const tr = document.createElement('tr');
            const status = (p.availability || '').replace(/\s*·\s*/g, ', ').toLowerCase();
            tr.innerHTML = '<td></td><td class="readout"></td><td class="num"></td>';
            tr.cells[0].textContent = [p.name, p.specs].filter(Boolean).join(', ');
            tr.cells[1].textContent = status; tr.cells[1].classList.toggle('live', isLive(p));
            tr.cells[2].textContent = money(p.price);
            return tr;
          }));
        } else {
          const tpl = document.getElementById('phone-card');
          el.replaceChildren(...rows.map((p) => {
            const card = tpl.content.firstElementChild.cloneNode(true);
            if (p.image) {
              const img = new Image(); img.loading = 'lazy'; img.alt = p.name; img.src = p.image;
              img.addEventListener('error', () => img.remove(), { once: true });
              card.querySelector('.phone__img').append(img);
            }
            card.querySelector('[data-f="name"]').textContent = p.name;
            card.querySelector('[data-f="specs"]').textContent = p.specs || '';
            card.querySelector('[data-f="price"]').textContent = money(p.price);
            const st = card.querySelector('[data-f="status"]');
            st.textContent = (p.availability || '').replace(/\s*·\s*/g, ', ').toLowerCase();
            st.classList.toggle('live', isLive(p));
            if (isSold(p)) { card.classList.add('is-sold'); card.querySelector('a')?.remove(); }
            if (p.bundle && !isSold(p)) card.querySelector('[data-f="bundle"]').hidden = false;
            return card;
          }));
        }
      });
    }).catch(() => {});
  }
})();
