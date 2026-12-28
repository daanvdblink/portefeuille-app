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
