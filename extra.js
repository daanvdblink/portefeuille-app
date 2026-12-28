// Alleen in de losse app: openen met je link, en handmatige transacties doorgeven.
(function () {
  const btn = document.getElementById('ap-lock-btn');
  if (btn) btn.addEventListener('click', () => {
    const ok = window.apZetSleutel(document.getElementById('ap-lock-in').value);
    document.getElementById('ap-lock-fout').hidden = ok;
  });
  const exp = document.getElementById('ap-export');
  if (exp) exp.addEventListener('click', async () => {
    let l = [];
    try { l = JSON.parse(localStorage.getItem('ap_tx') || '[]') || []; } catch (e) {}
    const regels = l.length
      ? l.map((t) => `${t.datum} ${t.soort} ${t.aantal} ${t.ticker} à ${t.valuta === 'USD' ? '$' : '€'} ${t.prijs}` + (t.valuta === 'USD' ? ` (EUR/USD ${t.fx})` : '') + `, kosten € ${t.kosten || 0}`)
      : ['Geen handmatige transacties.'];
    const tekst = 'Handmatige transacties uit mijn portefeuille-app:\n' + regels.join('\n');
    let gelukt = false;
    try { await navigator.clipboard.writeText(tekst); gelukt = true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = tekst; document.body.appendChild(ta); ta.select();
      try { gelukt = document.execCommand('copy'); } catch (e2) {} ta.remove();
    }
    const ok = document.getElementById('ap-export-ok');
    ok.textContent = gelukt ? 'Gekopieerd. Plak het in je chat met Claude.' : 'Kopiëren lukte niet. Maak een screenshot van je geschiedenis.';
    ok.hidden = false;
  });
})();

// ===== Toegangscode (5 cijfers) =====
(function () {
  const KEY = 'ap_pin';
  const enc = new TextEncoder();
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  async function hash(pin, salt) {
    const k = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 150000 }, k, 256));
  }
  const lees = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const ontgrendeld = () => { try { return sessionStorage.getItem('ap_ok') === '1'; } catch (e) { return false; } };
  const zetOk = (v) => { try { v ? sessionStorage.setItem('ap_ok', '1') : sessionStorage.removeItem('ap_ok'); } catch (e) {} };
  const scherm = document.getElementById('ap-pin');
  const puntjes = document.getElementById('ap-pin-dots');
  const titel = document.getElementById('ap-pin-titel');
  const fout = document.getElementById('ap-pin-fout');
  let invoer = '', klaar = null, modus = 'open', eerste = '';

  function toonPuntjes() { puntjes.replaceChildren(...[0, 1, 2, 3, 4].map((i) => { const s = document.createElement('span'); if (i < invoer.length) s.className = 'vol'; return s; })); }
  function open(m, t) { modus = m; invoer = ''; eerste = ''; titel.textContent = t; fout.hidden = true; toonPuntjes(); scherm.hidden = false; }
  async function compleet() {
    const p = invoer; invoer = ''; toonPuntjes();
    if (modus === 'open' || modus === 'uit') {
      const c = lees(); if (!c) { scherm.hidden = true; return klaar && klaar(true); }
      if ((await hash(p, c.salt)) === c.hash) {
        if (modus === 'uit') { localStorage.removeItem(KEY); scherm.hidden = true; renderBeheer(); return; }
        zetOk(true); scherm.hidden = true; if (klaar) { const k = klaar; klaar = null; k(true); }
      } else { fout.textContent = 'Onjuiste code'; fout.hidden = false; }
    } else if (modus === 'nieuw') {
      eerste = p; modus = 'herhaal'; titel.textContent = 'Herhaal je nieuwe code';
    } else if (modus === 'herhaal') {
      if (p !== eerste) { modus = 'nieuw'; titel.textContent = 'Kies een code van 5 cijfers'; fout.textContent = 'De codes waren niet gelijk'; fout.hidden = false; return; }
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      localStorage.setItem(KEY, JSON.stringify({ salt, hash: await hash(p, salt) })); zetOk(true); scherm.hidden = true; renderBeheer();
    }
  }
  document.querySelectorAll('#ap-pin [data-k]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k;
    if (k === 'x') { invoer = invoer.slice(0, -1); toonPuntjes(); return; }
    if (k === 'annuleer') { if (modus !== 'open') scherm.hidden = true; return; }
    if (invoer.length < 5) { invoer += k; toonPuntjes(); fout.hidden = true; if (invoer.length === 5) setTimeout(compleet, 60); }
  }));
  // poort vóór het laden van je gegevens
  window.apPinGate = () => new Promise((res) => {
    if (!lees() || ontgrendeld()) return res(true);
    klaar = res; open('open', 'Voer je toegangscode in');
  });
  // opnieuw vergrendelen na 2 minuten weg
  let weg = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') weg = Date.now();
    else if (lees() && weg && Date.now() - weg > 120000) { zetOk(false); open('open', 'Voer je toegangscode in'); klaar = () => {}; }
  });
  // beheer op de pagina Beveiliging
  function renderBeheer() {
    const box = document.getElementById('ap-sec'); if (!box) return;
    const heeft = !!lees();
    box.replaceChildren();
    const st = document.createElement('p'); st.className = 'ap-sub'; st.style.marginTop = '0';
    st.textContent = heeft ? 'Toegangscode staat aan. Na 2 minuten buiten de app vraagt hij hem opnieuw.' : 'Er staat nog geen toegangscode op dit toestel.';
    const b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'ap-btn'; b1.style.width = '100%'; b1.style.justifyContent = 'center';
    b1.textContent = heeft ? 'Code wijzigen' : 'Toegangscode instellen';
    b1.addEventListener('click', () => open('nieuw', 'Kies een code van 5 cijfers'));
    box.append(st, b1);
    if (heeft) {
      const b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'ap-btn ap-btn-ghost'; b2.style.cssText = 'width:100%;justify-content:center;margin-top:10px';
      b2.textContent = 'Code uitzetten'; b2.addEventListener('click', () => open('uit', 'Voer je huidige code in')); box.append(b2);
    }
    const b3 = document.createElement('button'); b3.type = 'button'; b3.className = 'ap-btn ap-btn-ghost'; b3.style.cssText = 'width:100%;justify-content:center;margin-top:10px;color:#FF8A8A';
    b3.textContent = 'Vergrendel en wis sleutel van dit toestel';
    let zeker = false;
    b3.addEventListener('click', () => {
      if (!zeker) { zeker = true; b3.textContent = 'Tik nogmaals: je hebt daarna je persoonlijke link nodig'; return; }
      ['ap_key', KEY, 'ap_tx_backup'].forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
      zetOk(false); history.replaceState(null, '', location.pathname); location.reload();
    });
    const note = document.createElement('p'); note.className = 'ap-note'; note.style.marginTop = '12px';
    note.textContent = 'De code beschermt tegen meekijken op je telefoon. Wie je persoonlijke link heeft, kan er nog steeds in: deel die link met niemand.';
    box.append(b3, note);
  }
  renderBeheer();
})();

// ===== Offline openen =====
if ('serviceWorker' in navigator) { window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); }); }
