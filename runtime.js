// Kleine runtime voor de losse portefeuille-app.
// Laadt de versleutelde data, ontsleutelt die met de sleutel uit je persoonlijke link,
// en voert dezelfde berekeningen en tekeningen uit als de Claude-versie.
(function () {
  const SETS = ['posities', 'transacties', 'inleg', 'standen', 'nieuws', 'momenten', 'lessen', 'kansenpot', 'rabi', 'maandstanden', 'weekstanden', 'markten', 'koersen', 'volglijst', 'peildatum', 'rabi_log'];
  const calcs = {}, draws = {}, raw = {};
  let cache = {}, status = 'loading';
  let params = {};
  try { params = JSON.parse(localStorage.getItem('ap_params') || '{}') || {}; } catch (e) { params = {}; }

  // ---------- opslag handmatige transacties (alleen op dit apparaat) ----------
  const TX_KEY = 'ap_tx';
  const loadTx = () => { try { return JSON.parse(localStorage.getItem(TX_KEY) || '[]') || []; } catch (e) { return []; } };
  const saveTx = (l) => { localStorage.setItem(TX_KEY, JSON.stringify(l)); raw.handmatig = l; recompute(); };
  raw.handmatig = loadTx();

  window.claude = {
    use: async (what) => what === 'user'
      ? { id: async () => 'me' }
      : {
          collection: () => ({ add: async (row) => { const l = loadTx(); l.push({ ...row, id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }); saveTx(l); } }),
          doc: (path) => ({ delete: async () => { const id = String(path).split('/').pop(); saveTx(loadTx().filter((r) => r.id !== id)); } }),
        },
  };

  // ---------- dash-shim ----------
  function get(id) {
    if (Object.prototype.hasOwnProperty.call(cache, id)) return cache[id];
    if (calcs[id]) { const c = calcs[id]; return (cache[id] = c.fn(...(c.inputs || []).map(get))); }
    if (Object.prototype.hasOwnProperty.call(raw, id)) return raw[id];
    throw new Error('onbekende bron: ' + id);
  }
  function runDraw(name) {
    const d = draws[name]; if (!d) return;
    document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => {
      try {
        if (typeof d === 'function') d(el);
        else { if (!el.__apMade) el.__apMade = (d.mount && d.mount(el)) || {}; if (d.update) d.update(el, el.__apMade); }
      } catch (e) { console.error('tekening', name, e); }
    });
  }
  function recompute() { cache = {}; Object.keys(draws).forEach(runDraw); }
  window.dash = {
    calc: (id, o) => { calcs[id] = o; },
    draw: (name, fn) => { if (fn) { draws[name] = fn; if (status !== 'loading') runDraw(name); } else runDraw(name); },
    data: (id) => {
      if (status !== 'ok') return { status };
      try { return { status: 'ok', data: get(id) }; } catch (e) { console.error(id, e); return { status: 'error' }; }
    },
    params: () => ({ ...params }),
    setParams: (p) => {
      Object.entries(p || {}).forEach(([k, v]) => { if (v === null || v === undefined) delete params[k]; else params[k] = v; });
      try { localStorage.setItem('ap_params', JSON.stringify(params)); } catch (e) {}
      recompute();
    },
    resetParams: () => { params = {}; recompute(); },
    setLink: () => {}, refresh: () => {}, colors: ['#C8F26B', '#4C9CD7', '#F2C14E', '#93A69E'],
  };

  // ---------- CSV ----------
  function parseCSV(text) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    const [head, ...body] = rows.filter((r) => r.length > 1 || (r[0] || '') !== '');
    return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] === undefined ? '' : r[i]])));
  }

  // ---------- ontsleutelen ----------
  const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
  function readKey() {
    const m = /[#&]k=([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(location.hash);
    if (m) { try { localStorage.setItem('ap_key', m[1]); } catch (e) {} return m[1]; }
    try { return localStorage.getItem('ap_key'); } catch (e) { return null; }
  }
  async function importPriv(k) {
    const [d, x, y] = k.split('.');
    return crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d, x, y, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  }
  async function decrypt(priv, box) {
    const epk = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: box.epk.x, y: box.epk.y, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: epk }, priv, 256);
    const hk = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    const aes = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode('portefeuille-app') }, hk, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, aes, unb64(box.ct));
    return new TextDecoder().decode(plain);
  }

  async function laad() {
    if (window.apPinGate && !(await window.apPinGate())) return;
    const k = readKey();
    const lock = document.getElementById('ap-lock');
    if (!k) { status = 'error'; if (lock) lock.hidden = false; recompute(); return; }
    try {
      const priv = await importPriv(k);
      const t = Date.now();
      await Promise.all(SETS.map(async (s) => {
        const r = await fetch('data/' + s + '.enc?t=' + t, { cache: 'no-store' });
        if (!r.ok) { raw[s] = []; return; }
        raw[s] = parseCSV(await decrypt(priv, await r.json()));
      }));
      pasLiveToe();
      status = 'ok';
      if (lock) lock.hidden = true;
    } catch (e) {
      console.error(e); status = 'error';
      if (lock) lock.hidden = false;
    }
    recompute();
  }
  // Actuele koersen (elk kwartier opgehaald) over de posities heen leggen
  function pasLiveToe() {
    const k = raw.koersen || [];
    const tijdEl = document.querySelectorAll('.ap-live-tijd');
    if (!k.length) { tijdEl.forEach((e) => { e.textContent = ''; }); return; }
    const map = Object.fromEntries(k.map((q) => [q.ticker, q]));
    const fx = map.EURUSD ? +map.EURUSD.koers : 0;
    let laatste = '';
    raw.posities = (raw.posities || []).map((p) => {
      const q = map[p.ticker];
      if (!q || p.ticker === 'CASH') return p;
      const koers = +q.koers, oud = +p.koers, aantal = +p.aantal, kp = +p.kostprijs_eur;
      if (!koers || !aantal) return p;
      if (oud && (koers / oud > 2 || koers / oud < 0.5)) return p;          // onlogische koers: niet gebruiken
      if (q.munt && p.munt && q.munt.toUpperCase() !== p.munt.toUpperCase()) return p;
      const datum = String(q.tijd || '').slice(0, 10);
      if (datum && p.datum && datum < p.datum) return p;                   // ouder dan wat we al hebben
      const f = p.munt === 'USD' ? fx : 1; if (!f) return p;
      const w = (aantal * koers) / f;
      if (String(q.tijd) > laatste) laatste = String(q.tijd);
      return { ...p, koers: String(koers), waarde_eur: String(w), winst_eur: String(w - kp), winst_pct: String(kp ? ((w - kp) / kp) * 100 : 0), datum: datum || p.datum };
    });
    const [d, t] = laatste.split('T');
    tijdEl.forEach((e) => { e.textContent = laatste ? 'Koersen van ' + (d === new Date().toISOString().slice(0, 10) ? 'vandaag' : d.split('-').reverse().slice(0, 2).join('-')) + ' ' + (t || '') : ''; });
  }
  window.apHerlaad = laad;
  window.apZetSleutel = (tekst) => {
    const m = /([A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{40,})/.exec(tekst || '');
    if (!m) return false;
    try { localStorage.setItem('ap_key', m[1]); } catch (e) {}
    laad(); return true;
  };
  document.addEventListener('DOMContentLoaded', laad);
  // bij terugkeren naar de app: verse data
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && status === 'ok') laad(); });
})();
