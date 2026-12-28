// ===== Portefeuille-app: helpers =====
const num = (v) => (v === null || v === undefined || v === '' ? 0 : +v);
const rnd = (v) => Math.round(v * 100) / 100;
const eur0 = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nr = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 4 });
// Een spatie tussen het euroteken en het bedrag, zoals in de rest van je materiaal
const sp = (s) => s.replace(/€\s?/, '€ ').replace(/^-€ /, '- € ');
const fmt0 = (v) => sp(eur0.format(v));
const fmt2 = (v) => sp(eur2.format(v));
const sgn = (v, f = fmt2) => (v > 0 ? '+ ' : v < 0 ? '− ' : '') + f(Math.abs(v));
const ok = (id) => dash.data(id).status === 'ok';
const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const datumNL = (iso) => { if (!iso) return '—'; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${+d} ${MAANDEN[+m - 1]} ${y}`; };
const datumKort = (iso) => { if (!iso) return '—'; const [, m, d] = String(iso).slice(0, 10).split('-'); return `${+d} ${MAANDEN[+m - 1]}`; };
const KLEUR = { 'Aandelen': '#C8F26B', 'S&P 500 ETF': '#4C9CD7', 'Crypto': '#F2C14E', 'Cash': '#93A69E' };

// ===== Berekeningen =====
// Posities uit je overzicht, plus de transacties die je zelf in de app toevoegt
dash.calc('live', {
  title: 'Posities inclusief handmatige transacties',
  description: 'Je posities uit DEGIRO, aangevuld met de aan- en verkopen die je in de app hebt toegevoegd. Nieuwe aandelen krijgen de aankoopprijs als koers tot de volgende update.',
  inputs: ['posities', 'handmatig'],
  fn: (posities, handmatig) => {
    const rows = posities.filter((p) => p.ticker !== 'CASH').map((p) => {
      const aantal = num(p.aantal), waarde = num(p.waarde_eur), koers = num(p.koers);
      const fx = p.munt === 'USD' && waarde ? (aantal * koers) / waarde : 1;
      return { naam: p.naam, ticker: p.ticker, categorie: p.categorie, munt: p.munt, aantal, koers, fx, kostprijs: num(p.kostprijs_eur), datum: p.datum };
    });
    let cash = num((posities.find((p) => p.ticker === 'CASH') || {}).waarde_eur);
    const txs = [...handmatig].sort((a, b) => String(a.datum).localeCompare(String(b.datum)));
    for (const t of txs) {
      const tk = String(t.ticker || '').toUpperCase().trim();
      const a = num(t.aantal), prijs = num(t.prijs), fxT = t.valuta === 'USD' ? num(t.fx) || 1 : 1, kosten = num(t.kosten);
      if (!tk || !a || !prijs) continue;
      const bruto = (a * prijs) / fxT;
      let p = rows.find((r) => r.ticker === tk);
      if (t.soort === 'verkoop') {
        if (!p || !p.aantal) continue;
        const deel = Math.min(1, a / p.aantal);
        p.kostprijs = p.kostprijs * (1 - deel);
        p.aantal = Math.max(0, p.aantal - a);
        cash += bruto - kosten;
      } else {
        if (!p) { p = { naam: t.naam || tk, ticker: tk, categorie: 'Aandelen', munt: t.valuta, aantal: 0, koers: prijs, fx: fxT, kostprijs: 0, datum: null }; rows.push(p); }
        p.aantal += a; p.kostprijs += bruto + kosten;
        cash -= bruto + kosten;
      }
    }
    const lijst = rows.filter((r) => r.aantal > 0).map((r) => {
      const waarde = (r.aantal * r.koers) / (r.fx || 1);
      return { naam: r.naam, ticker: r.ticker, categorie: r.categorie, munt: r.munt, aantal: rnd(r.aantal * 10000) / 10000, koers: r.koers,
        waarde: rnd(waarde), kostprijs: rnd(r.kostprijs), winst: rnd(waarde - r.kostprijs), winst_pct: rnd(r.kostprijs ? ((waarde - r.kostprijs) / r.kostprijs) * 100 : 0), datum: r.datum };
    });
    const tot = lijst.reduce((s, r) => s + r.waarde, 0) + cash;
    lijst.forEach((r) => { r.weging = rnd(tot ? (r.waarde / tot) * 100 : 0); });
    lijst.push({ naam: 'Cash', ticker: 'CASH', categorie: 'Cash', munt: 'EUR', aantal: null, koers: null, waarde: rnd(cash), kostprijs: rnd(cash), winst: 0, winst_pct: 0, weging: rnd(tot ? (cash / tot) * 100 : 0), datum: null });
    return lijst.sort((a, b) => b.waarde - a.waarde);
  },
});

dash.calc('live_totaal', {
  title: 'Totalen in de app',
  description: 'Totale waarde, belegd vermogen, cash en winst ten opzichte van je inleg, plus het verschil met de vorige meting.',
  inputs: ['live', 'inleg', 'standen'],
  fn: (live, inleg, standen) => {
    const cash = num((live.find((r) => r.ticker === 'CASH') || {}).waarde);
    const belegd = live.filter((r) => r.ticker !== 'CASH').reduce((s, r) => s + r.waarde, 0);
    const waarde = belegd + cash;
    const ingelegd = inleg.reduce((s, r) => s + num(r.bedrag), 0);
    const datum = live.filter((r) => r.datum).map((r) => String(r.datum)).sort().pop() || null;
    const eerder = standen.filter((s) => datum && s.datum < datum).sort((a, b) => a.datum.localeCompare(b.datum)).pop();
    const dag = eerder ? waarde - num(eerder.waarde_eur) : 0;
    return [{ waarde: rnd(waarde), belegd: rnd(belegd), cash: rnd(cash), inleg: rnd(ingelegd), winst: rnd(waarde - ingelegd),
      winst_pct: rnd(ingelegd ? ((waarde - ingelegd) / ingelegd) * 100 : 0), dag: rnd(dag),
      dag_pct: rnd(eerder && num(eerder.waarde_eur) ? (dag / num(eerder.waarde_eur)) * 100 : 0), vorige: eerder ? eerder.datum : null, datum }];
  },
});

// Waarde door de tijd: je meetmomenten, met de stand van nu als laatste punt
window.apReeks = (standen, tot) => {
  const pts = standen.map((s) => ({ datum: s.datum, waarde: num(s.waarde_eur), inleg: num(s.inleg_eur) })).sort((a, b) => a.datum.localeCompare(b.datum));
  if (tot && tot.datum) {
    const nu = { datum: tot.datum, waarde: tot.waarde, inleg: tot.inleg };
    if (pts.length && pts[pts.length - 1].datum === nu.datum) pts[pts.length - 1] = nu; else pts.push(nu);
  }
  return pts;
};
window.apVanaf = (periode, pts) => {
  const laatste = pts.length ? pts[pts.length - 1].datum : null;
  if (!laatste || periode === 'alles') return '0000-00-00';
  if (periode === 'dag') return pts.length > 1 ? pts[pts.length - 2].datum : laatste;
  const d = new Date(laatste + 'T00:00:00Z');
  if (periode === 'week') d.setUTCDate(d.getUTCDate() - 7);
  else d.setUTCMonth(d.getUTCMonth() - ({ '1m': 1, '3m': 3, '1j': 12 }[periode] || 0));
  return d.toISOString().slice(0, 10);
};
const PERIODE_NAAM = { dag: 'Sinds vorige meting', week: 'Afgelopen week', '1m': 'Afgelopen maand', '3m': 'Afgelopen 3 maanden', '1j': 'Afgelopen jaar', alles: 'Sinds de start' };

dash.calc('periode', {
  title: 'Resultaat in de gekozen periode',
  description: 'Verandering van je waarde in de gekozen periode, min wat je in die periode hebt ingelegd.',
  inputs: ['standen', 'live_totaal'],
  fn: (standen, live_totaal) => {
    const pts = window.apReeks(standen, live_totaal[0]);
    const p = (dash.params().periode) || 'alles';
    if (pts.length < 2) return [{ periode: p, resultaat: 0, pct: 0, vanaf: null, tot: null }];
    const laatste = pts[pts.length - 1];
    const vanaf = window.apVanaf(p, pts);
    // het meetpunt op of vlak vóór het begin van de periode
    const start = [...pts].reverse().find((x) => x.datum <= vanaf) || pts[0];
    const res = (laatste.waarde - start.waarde) - (laatste.inleg - start.inleg);
    return [{ periode: p, resultaat: rnd(res), pct: rnd(start.waarde ? (res / start.waarde) * 100 : 0), vanaf: start.datum, tot: laatste.datum }];
  },
});

dash.calc('tx_alle', {
  title: 'Alle transacties',
  description: 'Je aan- en verkopen uit DEGIRO en de transacties die je zelf in de app hebt toegevoegd, nieuwste eerst.',
  inputs: ['transacties', 'handmatig'],
  fn: (transacties, handmatig) => {
    const { txsoort = 'alle', txmeer = false } = dash.params();
    const rijen = [
    ...transacties.map((t, i) => ({ id: 'f' + i, datum: t.datum, soort: t.soort, ticker: t.ticker, naam: t.naam, aantal: num(t.aantal), prijs: num(t.koers), valuta: t.munt, bedrag: num(t.bedrag_eur), handmatig: false })),
    ...handmatig.map((t) => {
      const fx = t.valuta === 'USD' ? num(t.fx) || 1 : 1, bruto = (num(t.aantal) * num(t.prijs)) / fx;
      return { id: t.id, datum: t.datum, soort: t.soort, ticker: String(t.ticker || '').toUpperCase(), naam: t.naam || String(t.ticker || '').toUpperCase(), aantal: num(t.aantal), prijs: num(t.prijs), valuta: t.valuta,
        bedrag: rnd(t.soort === 'verkoop' ? bruto - num(t.kosten) : bruto + num(t.kosten)), handmatig: true };
    }),
  ].sort((a, b) => String(b.datum).localeCompare(String(a.datum)) || (b.handmatig - a.handmatig));
    const gefilterd = txsoort === 'alle' ? rijen : rijen.filter((t) => t.soort === txsoort);
    return txmeer ? gefilterd : gefilterd.map((t, i) => ({ ...t, verborgen: i >= 25 }));
  },
});

// ===== Navigatie =====
const TABS = ['overzicht', 'posities', 'transacties', 'nieuws', 'instellingen', 'toekomst', 'vergelijk', 'doelen', 'logboek', 'over', 'detail', 'beveiliging'];
const OUDER = { beveiliging: 'instellingen', detail: 'posities', toekomst: 'instellingen', vergelijk: 'instellingen', doelen: 'instellingen', logboek: 'instellingen', over: 'instellingen' };
function toonTab(tab) {
  if (!TABS.includes(tab)) tab = 'overzicht';
  document.querySelectorAll('.ap-page').forEach((s) => { s.hidden = !(s.id === tab || s.id.startsWith(tab + '-')); });
  const navTab = OUDER[tab] || tab;
  document.querySelectorAll('.ap-tab').forEach((b) => { if (b.dataset.tab === navTab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  try { dash.setLink(tab); } catch (e) {}
  const top = document.querySelector('.ap'); if (top && top.scrollIntoView) top.scrollIntoView({ block: 'start' });
}
document.querySelectorAll('.ap-tab, .ap-goto').forEach((b) => b.addEventListener('click', () => toonTab(b.dataset.tab)));
document.querySelectorAll('.ap-open-tx').forEach((b) => b.addEventListener('click', () => toonTab('transacties')));

// Periode-knoppen
const zetPeriode = (p) => {
  document.querySelectorAll('.ap-chip').forEach((c) => c.setAttribute('aria-pressed', c.dataset.periode === p ? 'true' : 'false'));
  dash.setParams({ periode: p });
};
document.querySelectorAll('.ap-chip').forEach((c) => c.addEventListener('click', () => zetPeriode(c.dataset.periode)));
(() => { const p = dash.params().periode || 'alles'; document.querySelectorAll('.ap-chip').forEach((c) => c.setAttribute('aria-pressed', c.dataset.periode === p ? 'true' : 'false')); })();

// ===== Overzicht =====
const tot = () => (ok('live_totaal') && dash.data('live_totaal').data.length ? dash.data('live_totaal').data[0] : null);

dash.draw('h-waarde', (el) => { const t = tot(); el.textContent = t ? fmt2(t.waarde) : '—'; });
dash.draw('h-datum', (el) => { const t = tot(); el.textContent = t ? datumNL(t.datum) : '—'; });
dash.draw('h-dag-datum', (el) => { const t = tot(); el.textContent = t && t.vorige ? '(' + datumKort(t.vorige) + ')' : ''; });
dash.draw('h-dag', (el) => {
  const t = tot();
  el.replaceChildren();
  if (!t) { el.textContent = '—'; return; }
  const p = mk('span', 'ap-pill' + (t.dag < 0 ? ' neg' : ''), (t.dag < 0 ? '↘ ' : '↗ ') + sgn(t.dag) + '  (' + (t.dag_pct > 0 ? '+' : '') + pct.format(t.dag_pct) + '%)');
  el.appendChild(p);
});
dash.draw('h-periode', (el) => {
  const d = dash.data('periode');
  if (d.status !== 'ok' || !d.data.length) { el.textContent = '—'; return; }
  const r = d.data[0];
  el.textContent = sgn(r.resultaat, fmt0) + ' (' + (r.pct > 0 ? '+' : '') + pct.format(r.pct) + '%)';
  el.className = r.resultaat < 0 ? 'neg' : 'pos';
});
dash.draw('h-periode-naam', (el) => {
  const d = dash.data('periode'); const r = d.status === 'ok' && d.data.length ? d.data[0] : null;
  el.textContent = r ? (PERIODE_NAAM[r.periode] || 'Resultaat') + (r.vanaf && r.periode !== 'alles' ? ' (vanaf ' + datumKort(r.vanaf) + ')' : '') : 'Resultaat';
});

dash.draw('h-grafiek', (el) => {
  const s = dash.data('standen'), t = tot();
  el.replaceChildren();
  if (s.status !== 'ok' || !t) { el.textContent = '—'; return; }
  let pts = window.apReeks(s.data, t);
  const per = dash.data('periode');
  const vanaf = per.status === 'ok' && per.data.length && per.data[0].vanaf ? per.data[0].vanaf : '0000-00-00';
  const sel = pts.filter((x) => x.datum >= vanaf);
  pts = sel.length >= 2 ? sel : pts.slice(-2);
  const W = Math.max(260, el.clientWidth), H = 170, m = { t: 12, r: 6, b: 22, l: 6 };
  const parse = (d) => new Date(d + 'T00:00:00Z');
  const x = d3.scaleTime().domain(d3.extent(pts, (d) => parse(d.datum))).range([m.l, W - m.r]);
  const lo = d3.min(pts, (d) => Math.min(d.waarde, d.inleg)), hi = d3.max(pts, (d) => Math.max(d.waarde, d.inleg));
  const y = d3.scaleLinear().domain([lo * 0.97, hi * 1.02]).range([H - m.b, m.t]);
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Waarde van je portefeuille door de tijd');
  const defs = svg.append('defs'); const g = defs.append('linearGradient').attr('id', 'apGrad').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
  g.append('stop').attr('offset', '0%').attr('stop-color', '#C8F26B').attr('stop-opacity', 0.35);
  g.append('stop').attr('offset', '100%').attr('stop-color', '#C8F26B').attr('stop-opacity', 0);
  svg.append('path').datum(pts).attr('fill', 'url(#apGrad)').attr('d', d3.area().x((d) => x(parse(d.datum))).y0(H - m.b).y1((d) => y(d.waarde)).curve(d3.curveMonotoneX));
  svg.append('path').datum(pts).attr('fill', 'none').attr('stroke', 'rgba(242,247,244,.45)').attr('stroke-dasharray', '4 4').attr('stroke-width', 1.4)
    .attr('d', d3.line().x((d) => x(parse(d.datum))).y((d) => y(d.inleg)).curve(d3.curveStepAfter));
  svg.append('path').datum(pts).attr('fill', 'none').attr('stroke', '#C8F26B').attr('stroke-width', 2.4).attr('d', d3.line().x((d) => x(parse(d.datum))).y((d) => y(d.waarde)).curve(d3.curveMonotoneX));
  const last = pts[pts.length - 1];
  svg.append('circle').attr('cx', x(parse(last.datum))).attr('cy', y(last.waarde)).attr('r', 5).attr('fill', '#C8F26B');
  const ticks = x.ticks(Math.min(4, pts.length));
  svg.append('g').selectAll('text').data(ticks).join('text').attr('x', (d) => x(d)).attr('y', H - 4).attr('text-anchor', 'middle').attr('fill', 'rgba(242,247,244,.55)').attr('font-size', 11)
    .text((d) => d.getUTCDate() + ' ' + MAANDEN[d.getUTCMonth()]);
  const tip = mk('div', 'ap-tip'); tip.hidden = true; el.appendChild(tip);
  const dot = svg.append('circle').attr('r', 4).attr('fill', '#fff').attr('opacity', 0);
  svg.append('rect').attr('width', W).attr('height', H).attr('fill', 'transparent')
    .on('pointermove', (ev) => {
      const [mx] = d3.pointer(ev); const dt = x.invert(mx);
      const i = d3.leastIndex(pts, (d) => Math.abs(parse(d.datum) - dt)); const d = pts[i];
      dot.attr('cx', x(parse(d.datum))).attr('cy', y(d.waarde)).attr('opacity', 1);
      tip.hidden = false; tip.style.left = Math.min(Math.max(x(parse(d.datum)), 70), W - 70) + 'px'; tip.style.top = y(d.waarde) + 'px';
      tip.textContent = datumKort(d.datum) + ' · ' + fmt0(d.waarde) + ' · inleg ' + fmt0(d.inleg);
    })
    .on('pointerleave', () => { tip.hidden = true; dot.attr('opacity', 0); });
});

const tegel = (name, field, f = fmt0, kleur = false) => dash.draw(name, (el) => {
  const t = tot(); if (!t) { el.textContent = '—'; return; }
  el.textContent = f(t[field]);
  if (kleur) el.className = 'ap-tile-v ' + (t[field] < 0 ? 'neg' : 'pos');
});
tegel('t-belegd', 'belegd');
tegel('t-cash', 'cash');
tegel('pos-cash', 'cash', fmt2);
tegel('t-inleg', 'inleg');
dash.draw('t-winst', (el) => { const t = tot(); if (!t) { el.textContent = '—'; return; } el.textContent = sgn(t.winst, fmt0); el.className = 'ap-tile-v ' + (t.winst < 0 ? 'neg' : 'pos'); });

const verdeling = () => {
  const d = dash.data('live'); if (d.status !== 'ok') return null;
  const tot = d.data.reduce((s, r) => s + r.waarde, 0) || 1;
  const cats = ['S&P 500 ETF', 'Aandelen', 'Crypto', 'Cash'];
  return cats.map((c) => ({ cat: c, pct: (d.data.filter((r) => r.categorie === c).reduce((s, r) => s + r.waarde, 0) / tot) * 100 })).filter((c) => c.pct > 0);
};
const posVerdeling = () => {
  const d = dash.data('live'); if (d.status !== 'ok') return null;
  const rows = d.data.filter((r) => r.ticker !== 'CASH' && r.waarde > 0);
  const tot = rows.reduce((s, r) => s + r.waarde, 0) || 1;
  return { tot, rows: rows.map((r) => ({ ticker: r.ticker, naam: r.naam, waarde: r.waarde, pct: (r.waarde / tot) * 100, kleur: kleurVan(r.ticker) })) };
};
dash.draw('v-donut', (el) => {
  el.replaceChildren(); const v = posVerdeling(); if (!v) { el.textContent = '—'; return; }
  const S = 132, R = S / 2, w = 16;
  const svg = d3.select(el).append('svg').attr('width', S).attr('height', S).attr('role', 'img').attr('aria-label', 'Verdeling per positie');
  const g = svg.append('g').attr('transform', `translate(${R},${R})`);
  const arcs = d3.pie().sort(null).value((x) => x.waarde).padAngle(0.012)(v.rows);
  const tip = mk('div', 'ap-donut-c');
  const big = mk('b', '', v.tot >= 1000 ? sp('€ ' + (v.tot / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 }) + 'k') : fmt0(v.tot));
  const sub = mk('span', '', 'belegd');
  tip.append(mk('span', '', 'Belegd'), big, sub); sub.textContent = 'EUR';
  g.selectAll('path').data(arcs).join('path').attr('d', d3.arc().innerRadius(R - w).outerRadius(R).cornerRadius(3)).attr('fill', (x) => x.data.kleur)
    .on('pointerenter', (ev, x) => { tip.firstChild.textContent = x.data.ticker; big.textContent = pct.format(x.data.pct) + '%'; sub.textContent = fmt0(x.data.waarde); })
    .on('pointerleave', () => { tip.firstChild.textContent = 'Belegd'; big.textContent = v.tot >= 1000 ? sp('€ ' + (v.tot / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 }) + 'k') : fmt0(v.tot); sub.textContent = 'EUR'; });
  el.appendChild(tip);
});
dash.draw('v-lijst', (el) => {
  el.replaceChildren(); const v = posVerdeling(); if (!v) { el.textContent = '—'; return; }
  v.rows.forEach((r) => {
    const row = mk('div', 'ap-drow'); row.dataset.where = 'ticker=' + r.ticker;
    const dot = mk('span', 'ap-dot'); dot.style.background = r.kleur; dot.style.marginRight = '0';
    const p = mk('b', '', pct.format(r.pct) + '%');
    row.append(dot, mk('span', '', r.ticker), p); el.appendChild(row);
  });
});
dash.draw('v-balk', (el) => {
  el.replaceChildren(); const v = verdeling(); if (!v) return;
  v.forEach((c) => { const s = mk('span'); s.style.width = c.pct + '%'; s.style.background = KLEUR[c.cat]; s.title = c.cat; el.appendChild(s); });
});
dash.draw('v-legenda', (el) => {
  el.replaceChildren(); const v = verdeling(); if (!v) { el.textContent = '—'; return; }
  const naam = { 'S&P 500 ETF': 'S&P 500', 'Aandelen': 'Losse aandelen', 'Crypto': 'Crypto', 'Cash': 'Cash' };
  v.forEach((c) => { const s = mk('span'); const dot = mk('span', 'ap-dot'); dot.style.background = KLEUR[c.cat]; s.append(dot, naam[c.cat] + ' ' + pct.format(c.pct) + '%'); el.appendChild(s); });
});

const PALET = ['#C8F26B', '#7FA8FF', '#5BC0A8', '#F2C14E', '#FF8A8A', '#B49CFF', '#F59E5B', '#6CD4E8', '#F07FB8', '#93A69E'];
// vaste kleur per ticker (op volgorde van grootte), zodat lijst en donut dezelfde kleuren gebruiken
const kleurVan = (ticker) => {
  const d = dash.data('live'); if (d.status !== 'ok') return PALET[0];
  const i = d.data.filter((r) => r.ticker !== 'CASH').findIndex((r) => r.ticker === ticker);
  return PALET[(i < 0 ? 9 : i) % PALET.length];
};
function posRij(r, i) {
  const row = mk('div', 'ap-row'); row.dataset.where = 'ticker=' + r.ticker;
  const main = mk('div', 'ap-rowmain');
  const av = mk('div', 'ap-av', (r.naam || r.ticker).charAt(0).toUpperCase());
  const kl = kleurVan(r.ticker); av.style.background = kl + '26'; av.style.color = kl;
  const l = mk('div', 'ap-row-l');
  l.append(mk('div', 'ap-row-t', r.naam), mk('div', 'ap-row-s', r.ticker + ' · ' + nr.format(r.aantal) + '\u00a0st. · ' + (r.munt === 'USD' ? '$\u00a0' : '€\u00a0') + pct.format(r.koers)));
  const rr = mk('div', 'ap-row-r');
  const v = mk('div', 'ap-row-v', fmt2(r.waarde)); v.dataset.source = 'live'; v.dataset.field = 'waarde'; v.dataset.where = 'ticker=' + r.ticker;
  const tt = tot();
  if (r.datum && tt && tt.datum && r.datum < tt.datum) l.lastChild.textContent += ' · koers ' + datumKort(r.datum);
  const w = mk('div', 'ap-row-s ' + (r.winst < 0 ? 'neg' : 'pos'), sgn(r.winst, fmt0) + ' · ' + (r.winst_pct > 0 ? '+' : '') + pct.format(r.winst_pct) + '%');
  w.dataset.source = 'live'; w.dataset.field = 'winst'; w.dataset.where = 'ticker=' + r.ticker;
  const g = mk('div', 'ap-row-s', pct.format(r.weging) + '% van totaal');
  rr.append(v, w, g); main.append(av, l); row.append(main, rr);
  row.classList.add('ap-klik'); row.setAttribute('role', 'button'); row.tabIndex = 0;
  const open = () => { dash.setParams({ detail: r.ticker }); toonTab('detail'); };
  row.addEventListener('click', open); row.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
  return row;
}
dash.draw('top-posities', (el) => {
  el.replaceChildren(); const d = dash.data('live'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  d.data.filter((r) => r.ticker !== 'CASH').slice(0, 4).forEach((r, i) => el.appendChild(posRij(r, i)));
});
dash.draw('pos-lijst', (el) => {
  el.replaceChildren(); const d = dash.data('live'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  d.data.filter((r) => r.ticker !== 'CASH').forEach((r, i) => el.appendChild(posRij(r, i)));
});

// ===== Transacties =====
dash.draw('tx-tickers', (el) => {
  const d = dash.data('live');
  el.replaceChildren(...(d.status === 'ok' ? d.data.filter((r) => r.ticker !== 'CASH') : []).map((r) => { const o = document.createElement('option'); o.value = r.ticker; o.label = r.naam; return o; }));
});

// actuele EUR/USD uit de markten (valt terug op de koers die in je posities zit)
window.apFx = () => {
  const m = dash.data('markten');
  const r = m.status === 'ok' ? m.data.find((x) => /EUR\/USD/.test(x.naam || '')) : null;
  if (r && num(r.waarde) > 0.5) return num(r.waarde);
  const p = dash.data('posities');
  const u = p.status === 'ok' ? p.data.find((x) => x.munt === 'USD' && num(x.waarde_eur)) : null;
  return u ? (num(u.aantal) * num(u.koers)) / num(u.waarde_eur) : 0;
};
const leesForm = (f) => {
  const fd = new FormData(f);
  return { soort: fd.get('soort') || 'koop', ticker: String(fd.get('ticker') || '').toUpperCase().trim(), aantal: +fd.get('aantal') || 0, prijs: +fd.get('prijs') || 0,
    valuta: fd.get('valuta') || 'USD', fx: +fd.get('fx') || window.apFx() || 1, fxAuto: !(+fd.get('fx')), kosten: +fd.get('kosten') || 0, datum: String(fd.get('datum') || '') };
};
dash.draw('tx-preview', {
  mount: (el) => {
    const f = el.closest('form');
    const upd = () => {
      if (!f) return;
      const t = leesForm(f);
      if (!t.aantal || !t.prijs) { el.textContent = 'Vul aantal en prijs in om het bedrag in euro te zien.'; return; }
      const bruto = (t.aantal * t.prijs) / (t.valuta === 'USD' ? t.fx : 1);
      const totaal = t.soort === 'verkoop' ? bruto - t.kosten : bruto + t.kosten;
      el.replaceChildren(t.soort === 'verkoop' ? 'Je ontvangt ongeveer ' : 'Je betaalt ongeveer ', mk('b', '', fmt2(totaal)),
        ' (' + nr.format(t.aantal) + ' × ' + (t.valuta === 'USD' ? '$ ' : '€ ') + pct.format(t.prijs) + (t.valuta === 'USD' ? ' ÷ ' + nr.format(t.fx) + (t.fxAuto ? ' actuele koers' : '') : '') + (t.kosten ? (t.soort === 'verkoop' ? ' − ' : ' + ') + fmt2(t.kosten) + ' kosten' : '') + ')');
    };
    if (f) { f.addEventListener('input', upd); f.addEventListener('change', upd); }
    upd();
    return { upd };
  },
  update: (el, made) => { if (made && made.upd) made.upd(); },
});

document.querySelectorAll('#tx-form').forEach((f) => {
  const datum = f.querySelector('[name=datum]');
  if (datum && !datum.value) datum.value = new Date().toISOString().slice(0, 10);
  const valuta = f.querySelector('[name=valuta]'), fx = f.querySelector('[name=fx]');
  const syncFx = () => { if (fx && valuta) fx.disabled = valuta.value !== 'USD'; };
  if (valuta) valuta.addEventListener('change', syncFx); syncFx();
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const t = leesForm(f);
    const goed = t.ticker && t.aantal > 0 && t.prijs > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.datum) && (t.valuta !== 'USD' || t.fx > 0);
    let saved = false;
    if (goed) {
      try {
        const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
        const live = dash.data('live'); const bekend = live.status === 'ok' ? live.data.find((r) => r.ticker === t.ticker) : null;
        delete t.fxAuto;
        await db.collection(`data/users/${await user.id()}/portfolio/tx`).add({ ...t, naam: bekend ? bekend.naam : t.ticker, fx: t.valuta === 'USD' ? t.fx : 1, gemaakt: new Date().toISOString() });
        saved = true;
      } catch (e) { saved = false; }
    }
    document.querySelectorAll('#tx-ok').forEach((p) => { p.hidden = !saved; });
    document.querySelectorAll('#tx-fout').forEach((p) => { p.hidden = saved; });
    if (saved) { ['ticker', 'aantal', 'prijs'].forEach((n) => { const i = f.querySelector(`[name=${n}]`); if (i) i.value = ''; }); }
  });
});

dash.draw('tx-aantal', (el) => {
  const d = dash.data('tx_alle'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  const s = dash.params().txsoort || 'alle';
  el.textContent = d.data.length + (s === 'koop' ? ' aankopen' : s === 'verkoop' ? ' verkopen' : ' transacties');
});
const zetTxSoort = (s) => {
  document.querySelectorAll('.ap-segbtn').forEach((b) => b.setAttribute('aria-pressed', b.dataset.txsoort === s ? 'true' : 'false'));
  dash.setParams({ txsoort: s, txmeer: false });
};
document.querySelectorAll('.ap-segbtn').forEach((b) => b.addEventListener('click', () => zetTxSoort(b.dataset.txsoort)));
(() => { const s = dash.params().txsoort || 'alle'; document.querySelectorAll('.ap-segbtn').forEach((b) => b.setAttribute('aria-pressed', b.dataset.txsoort === s ? 'true' : 'false')); })();
dash.draw('tx-lijst', (el) => {
  el.replaceChildren(); const d = dash.data('tx_alle'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  if (!d.data.length) { el.append(mk('p', 'ap-note', 'Geen transacties van dit soort.')); return; }
  const toon = d.data.filter((t) => !t.verborgen);
  toon.forEach((t) => {
    const row = mk('div', 'ap-row'); row.dataset.where = 'id=' + t.id;
    const l = mk('div', 'ap-row-l');
    const kop = mk('div', 'ap-row-t', t.naam); kop.append(mk('span', 'ap-tag ' + (t.soort === 'verkoop' ? 'verkoop' : 'koop'), t.soort === 'verkoop' ? 'Verkoop' : 'Koop'));
    if (t.handmatig) kop.append(mk('span', 'ap-tag hand', 'handmatig'));
    l.append(kop, mk('div', 'ap-row-s', datumNL(t.datum) + ' · ' + nr.format(t.aantal) + ' × ' + (t.valuta === 'USD' ? '$ ' : '€ ') + pct.format(t.prijs)));
    const r = mk('div', 'ap-row-r');
    const b = mk('div', 'ap-row-v ' + (t.soort === 'verkoop' ? 'pos' : ''), (t.soort === 'verkoop' ? '+ ' : '− ') + fmt2(t.bedrag)); b.dataset.source = 'tx_alle'; b.dataset.field = 'bedrag'; b.dataset.where = 'id=' + t.id;
    r.append(b);
    if (t.handmatig) {
      const del = mk('button', 'ap-del', 'Verwijderen'); del.type = 'button';
      del.addEventListener('click', async () => {
        del.disabled = true;
        try { const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); await db.doc(`data/users/${await user.id()}/portfolio/tx/${t.id}`).delete(); }
        catch (e) { del.disabled = false; del.textContent = 'Niet gelukt'; }
      });
      r.append(del);
    }
    row.append(l, r); el.appendChild(row);
  });
  if (d.data.length > 25) {
    const meer = !!dash.params().txmeer;
    const m = mk('button', 'ap-link', meer ? 'Toon minder' : 'Toon alle ' + d.data.length); m.type = 'button'; m.style.marginTop = '10px';
    m.addEventListener('click', () => dash.setParams({ txmeer: !meer })); el.appendChild(m);
  }
});

// ===== Agenda =====
dash.draw('ag-lijst', (el) => {
  el.replaceChildren(); const d = dash.data('momenten_tabel'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  const vandaag = new Date().toISOString().slice(0, 10);
  const komend = d.data.filter((m) => m.datum >= vandaag);
  if (!komend.length) { el.append(mk('p', 'ap-note', 'Geen geplande momenten. Vraag Claude om de agenda bij te werken.')); return; }
  komend.forEach((m) => {
    const row = mk('div', 'ap-row'); row.dataset.where = 'id=' + m.id;
    const l = mk('div', 'ap-row-l');
    const t = mk('div', 'ap-row-t', m.wat); if (m.jij) t.append(mk('span', 'ap-tag koop', 'jouw aandeel'));
    l.append(t, mk('div', 'ap-row-s', m.soort ? String(m.soort).charAt(0).toUpperCase() + String(m.soort).slice(1) : ''));
    const r = mk('div', 'ap-row-r'); r.append(mk('div', 'ap-row-v', datumKort(m.datum)), mk('div', 'ap-row-s', m.tijd || ''));
    row.append(l, r); el.appendChild(row);
  });
});

// ===== Meer =====
dash.draw('mp-lijst', (el) => {
  el.replaceChildren(); const d = dash.data('mijlpalen'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  d.data.forEach((m, i) => {
    const row = mk('div', 'ap-mp');
    row.append(mk('div', 'ap-mp-ic ' + m.status, m.status === 'gehaald' ? '✓' : String(i + 1)));
    const l = mk('div', 'ap-row-l'); l.style.flex = '1';
    l.append(mk('div', 'ap-row-t', fmt0(m.doel) + ' · ' + m.naam),
      mk('div', 'ap-row-s', m.status === 'gehaald' ? 'Gehaald in ' + m.wanneer : m.status === 'volgende' ? 'Nog ' + fmt0(m.nog) + ' · verwacht ' + m.wanneer : 'Verwacht ' + m.wanneer));
    row.append(l); el.appendChild(row);
  });
});
dash.draw('spaar', (el) => { const d = dash.data('kansenpot'); el.textContent = d.status === 'ok' && d.data.length ? fmt0(num(d.data[d.data.length - 1].bedrag)) : '—'; });
dash.draw('les-lijst', (el) => {
  el.replaceChildren(); const d = dash.data('lessen'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  [...d.data].sort((a, b) => String(b.datum).localeCompare(String(a.datum))).forEach((l) => {
    const row = mk('div', 'ap-les');
    const t = mk('div', 'ap-row-t', datumNL(l.datum)); t.append(mk('span', 'ap-tag ' + (l.soort === 'goed' ? 'koop' : 'verkoop'), l.soort === 'goed' ? 'Goed gedaan' : 'Leerpunt'));
    row.append(t, mk('div', 'ap-row-s', l.wat_gebeurde), mk('div', 'ap-les-l', l.les)); el.appendChild(row);
  });
});

// ===== Nieuws =====
function nieuwsItem(n) {
  const url = String(n.url || '');
  const item = mk(/^https:\/\//.test(url) ? 'a' : 'div', 'ap-news');
  if (item.tagName === 'A') { item.href = url; item.target = '_blank'; item.rel = 'noopener noreferrer'; }
  item.dataset.where = 'url=' + url;
  item.append(mk('div', 'ap-news-t', n.titel || ''));
  if (n.samenvatting) item.append(mk('div', 'ap-news-s', n.samenvatting));
  item.append(mk('div', 'ap-news-m', [n.ticker, datumNL(n.datum), n.bron].filter(Boolean).join(' · ')));
  return item;
}
const nieuwsRijen = () => { const d = dash.data('nieuws'); return d.status === 'ok' ? [...d.data].sort((x, y) => String(y.datum).localeCompare(String(x.datum))) : null; };
dash.draw('nieuws-top', (el) => {
  el.replaceChildren(); const r = nieuwsRijen(); if (!r) { el.textContent = '—'; return; }
  if (!r.length) { el.append(mk('p', 'ap-note', 'Nog geen nieuws opgehaald.')); return; }
  r.slice(0, 3).forEach((n) => el.appendChild(nieuwsItem(n)));
});
// Nieuws met filter per aandeel en zoekveld: de knoppen en het zoekveld horen bij deze tekening
dash.draw('nieuws-alle', {
  mount: (el) => {
    const st = { t: 'ALLE', q: '' };
    const chips = mk('div', 'ap-nchips');
    const zoek = mk('input', 'ap-in'); zoek.placeholder = 'Zoek in nieuws of bron'; zoek.style.marginBottom = '12px';
    const lijst = mk('div');
    el.replaceChildren(chips, zoek, lijst);
    const render = () => {
      const r = nieuwsRijen();
      if (!r) { lijst.textContent = '—'; return; }
      const tickers = [...new Set(r.map((n) => n.ticker).filter(Boolean))];
      chips.replaceChildren(...['ALLE', ...tickers].map((t) => {
        const b = mk('button', 'ap-nchip', t === 'ALLE' ? 'Alles' : t); b.type = 'button';
        b.setAttribute('aria-pressed', st.t === t ? 'true' : 'false');
        b.addEventListener('click', () => { st.t = t; render(); }); return b;
      }));
      const q = st.q.toLowerCase();
      const sel = r.filter((n) => (st.t === 'ALLE' || n.ticker === st.t) && (!q || [n.titel, n.samenvatting, n.bron].join(' ').toLowerCase().includes(q)));
      lijst.replaceChildren(...(sel.length ? sel.slice(0, 40).map(nieuwsItem) : [mk('p', 'ap-note', r.length ? 'Geen nieuws gevonden.' : 'Nog geen nieuws opgehaald.')]));
    };
    zoek.addEventListener('input', () => { st.q = zoek.value; render(); });
    render();
    return { render };
  },
  update: (el, made) => { if (made && made.render) made.render(); },
});

// ===== Markten =====
dash.draw('markten', (el) => {
  el.replaceChildren(); const d = dash.data('markten'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  if (!d.data.length) { el.append(mk('p', 'ap-note', 'Nog geen marktstanden opgehaald.')); return; }
  d.data.forEach((m) => {
    const row = mk('div', 'ap-mkt'); row.dataset.where = 'naam=' + m.naam;
    const l = mk('div', 'ap-row-l'); l.append(mk('div', 'ap-row-t', m.naam), mk('div', 'ap-row-s', [m.regio, datumKort(m.datum)].filter(Boolean).join(' · ')));
    const r = mk('div', 'ap-row-r');
    const w = num(m.waarde), p = num(m.verandering_pct);
    const dec = w < 10 ? 4 : 2;
    r.append(mk('div', 'ap-row-v', w.toLocaleString('nl-NL', { minimumFractionDigits: dec, maximumFractionDigits: dec })));
    if (m.verandering_pct !== '' && m.verandering_pct !== undefined && m.verandering_pct !== null) r.append(mk('div', 'ap-row-s ' + (p < 0 ? 'neg' : 'pos'), (p > 0 ? '+' : '') + pct.format(p) + '%'));
    row.append(l, r); el.appendChild(row);
  });
});

// ===== Vernieuwen =====
document.querySelectorAll('.ap-refresh').forEach((b) => b.addEventListener('click', () => {
  if (window.apHerlaad) window.apHerlaad();
  else ['posities', 'standen', 'nieuws', 'momenten', 'markten', 'inleg'].forEach((id) => { try { dash.refresh(id); } catch (e) {} });
  b.disabled = true; setTimeout(() => { b.disabled = false; }, 1500);
}));

// ===== Toekomst: rekenvoorbeeld met schuifjes =====
// Startwaarde komt uit je portefeuille; de rest zijn jouw eigen keuzes (geen data).
const DOEL_TK = 1000000;
window.apSim = (start, inleg, jaren, rend, infl) => {
  const rm = Math.pow(1 + rend / 100, 1 / 12) - 1;
  let v = start, ing = start; const pad = [{ j: 0, v, ing }]; let mil = start >= DOEL_TK ? 0 : null;
  for (let m = 1; m <= Math.max(jaren, 50) * 12; m++) {
    v = v * (1 + rm) + inleg; ing += inleg;
    if (mil === null && v >= DOEL_TK) mil = m / 12;
    if (m <= jaren * 12 && m % 12 === 0) pad.push({ j: m / 12, v, ing });
    if (m >= jaren * 12 && mil !== null) break;
  }
  const eind = pad[pad.length - 1];
  return { pad, eind: eind.v, inleg: eind.ing, koop: eind.v / Math.pow(1 + infl / 100, jaren), mil };
};
const tkWaarden = () => {
  const v = (n) => { const i = document.querySelector('[name=' + n + ']'); return i ? +i.value : 0; };
  const c = document.querySelector('[name=tk-cash]');
  return { inleg: v('tk-inleg'), jaren: v('tk-jaren'), rend: v('tk-rend'), infl: v('tk-infl'), cash: c ? c.checked : true };
};
const tkLabels = () => {
  const w = tkWaarden(); const zet = (k, t) => document.querySelectorAll('[data-for=' + k + ']').forEach((o) => { o.value = t; });
  zet('tk-inleg', fmt0(w.inleg)); zet('tk-jaren', w.jaren + ' jaar');
  zet('tk-rend', String(w.rend).replace('.', ',') + '%'); zet('tk-infl', String(w.infl).replace('.', ',') + '%');
};
document.querySelectorAll('.ap-tk input').forEach((i) => i.addEventListener('input', tkLabels));
tkLabels();
const tkLuister = (render) => document.querySelectorAll('.ap-tk input').forEach((i) => i.addEventListener('input', render));
dash.draw('tk-start', {
  mount: (el) => {
    const render = () => {
      const t = tot(); el.replaceChildren(mk('span', 'ap-tile-l', 'Startvermogen'));
      if (!t) { el.append(mk('b', '', '—')); return; }
      const w = tkWaarden(); el.append(mk('b', '', fmt0(w.cash ? t.waarde : t.belegd)), mk('span', 'ap-note', w.cash ? 'je huidige portefeuille, met cash' : 'je huidige portefeuille, zonder cash'));
    };
    tkLuister(render); render(); return { render };
  },
  update: (el, made) => { if (made && made.render) made.render(); },
});
dash.draw('tk-uit', {
  mount: (el) => {
    const render = () => {
      const t = tot(); el.replaceChildren();
      if (!t) { el.textContent = '—'; return; }
      const w = tkWaarden(); const start = w.cash ? t.waarde : t.belegd;
      const s = window.apSim(start, w.inleg, w.jaren, w.rend, w.infl);
      const jaar = new Date().getFullYear() + w.jaren;
      el.append(mk('div', 'ap-label', 'Indicatieve waarde over ' + w.jaren + ' jaar (' + jaar + ')'), mk('div', 'ap-big', fmt0(s.eind)),
        mk('div', 'ap-pillnote', s.mil === null ? '€ 1 miljoen haal je met deze keuzes niet binnen 50 jaar' : s.mil === 0 ? '€ 1 miljoen is al gehaald' : '€ 1 miljoen na ongeveer ' + (Math.round(s.mil * 10) / 10).toLocaleString('nl-NL') + ' jaar (' + (new Date().getFullYear() + Math.ceil(s.mil)) + ')'));
      const drie = mk('div', 'ap-tk-drie');
      const blok = (l, v, c) => { const d = mk('div'); d.append(mk('span', '', l), mk('b', c || '', v)); return d; };
      drie.append(blok('Start + inleg', fmt0(s.inleg)), blok('Rendement', sgn(s.eind - s.inleg, fmt0), s.eind - s.inleg < 0 ? 'neg' : 'pos'), blok('Koopkracht van nu', fmt0(s.koop)));
      const box = mk('div', 'ap-chart ap-tk-chart');
      el.append(drie, box);
      const f = mk('div', 'ap-foot'); f.append(mk('span', '', 'Waarde, inleg gestippeld'), mk('span', '', 'Rekenvoorbeeld, geen voorspelling')); el.append(f);
      const jaren = w.jaren;
      const W = Math.max(240, box.clientWidth || el.clientWidth - 36), H = 150, m = { t: 10, r: 8, b: 20, l: 8 };
      const x = d3.scaleLinear().domain([0, jaren]).range([m.l, W - m.r]);
      const y = d3.scaleLinear().domain([0, d3.max(s.pad, (p) => Math.max(p.v, p.ing)) * 1.05]).range([H - m.b, m.t]);
      const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Verwachte groei van je vermogen');
      const g = svg.append('defs').append('linearGradient').attr('id', 'apGradTk').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
      g.append('stop').attr('offset', '0%').attr('stop-color', '#C8F26B').attr('stop-opacity', 0.35);
      g.append('stop').attr('offset', '100%').attr('stop-color', '#C8F26B').attr('stop-opacity', 0);
      svg.append('path').datum(s.pad).attr('fill', 'url(#apGradTk)').attr('d', d3.area().x((p) => x(p.j)).y0(H - m.b).y1((p) => y(p.v)).curve(d3.curveMonotoneX));
      svg.append('path').datum(s.pad).attr('fill', 'none').attr('stroke', 'rgba(242,247,244,.45)').attr('stroke-dasharray', '4 4').attr('stroke-width', 1.4).attr('d', d3.line().x((p) => x(p.j)).y((p) => y(p.ing)));
      svg.append('path').datum(s.pad).attr('fill', 'none').attr('stroke', '#C8F26B').attr('stroke-width', 2.4).attr('d', d3.line().x((p) => x(p.j)).y((p) => y(p.v)).curve(d3.curveMonotoneX));
      if (y.domain()[1] > DOEL_TK) svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(DOEL_TK)).attr('y2', y(DOEL_TK)).attr('stroke', 'rgba(200,242,107,.5)').attr('stroke-dasharray', '2 3');
      const ticks = [...new Set([0, Math.round(jaren / 2), jaren])];
      svg.append('g').selectAll('text').data(ticks).join('text').attr('x', (d) => x(d)).attr('y', H - 4).attr('text-anchor', (d, i) => (i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle')).attr('fill', 'rgba(242,247,244,.55)').attr('font-size', 11).text((d) => (d === 0 ? 'nu' : d + ' jr'));
      const tip = mk('div', 'ap-tip'); tip.hidden = true; box.appendChild(tip);
      svg.append('rect').attr('width', W).attr('height', H).attr('fill', 'transparent')
        .on('pointermove', (ev) => {
          const [mx] = d3.pointer(ev); const j = Math.max(0, Math.min(jaren, Math.round(x.invert(mx))));
          const p = s.pad.find((q) => q.j === j) || s.pad[s.pad.length - 1];
          tip.hidden = false; tip.style.left = Math.min(Math.max(x(p.j), 80), W - 80) + 'px'; tip.style.top = y(p.v) + 'px';
          tip.textContent = (p.j === 0 ? 'Nu' : 'Jaar ' + p.j) + ' · ' + fmt0(p.v) + ' · inleg ' + fmt0(p.ing);
        })
        .on('pointerleave', () => { tip.hidden = true; });
    };
    tkLuister(render); render(); return { render };
  },
  update: (el, made) => { if (made && made.render) made.render(); },
});
dash.draw('nieuws-datum', (el) => { const r = nieuwsRijen(); el.textContent = r && r.length ? 'bijgewerkt ' + datumKort(r[0].datum) : '—'; });

// ===== Jij vs de S&P 500 =====
dash.draw('vg-hero', (el) => {
  el.replaceChildren(); const d = dash.data('sp_vergelijk');
  if (d.status !== 'ok' || !d.data.length) { el.textContent = '—'; return; }
  const r = d.data[0]; const v = num(r.verschil);
  el.append(mk('div', 'ap-label', 'Jij tegenover alles in de S&P 500'),
    mk('div', 'ap-big ' + (v < 0 ? 'neg' : 'pos'), sgn(v, fmt0)),
    mk('div', 'ap-pillnote', v >= 0 ? 'Je doet het tot nu toe beter dan de S&P 500.' : 'De S&P 500 had tot nu toe meer opgeleverd.'));
  const g = mk('div', 'ap-vg');
  const b = (l, w) => { const x = mk('div'); x.append(mk('span', '', l), mk('b', '', fmt0(num(w)))); return x; };
  g.append(b('Jouw portefeuille', r.werkelijk), b('Als alles in de S&P 500', r.sp_waarde));
  el.append(g);
});
dash.draw('vg-perioden', (el) => {
  el.replaceChildren(); const d = dash.data('rendement'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  // 'Sinds start' gelijk trekken met de berekening hierboven: winst op je inleg, jij en de S&P 500 op dezelfde basis
  const sv = dash.data('sp_vergelijk'), it = dash.data('inleg_totaal');
  const T = it.status === 'ok' && it.data.length ? num(it.data[0].totaal) : 0;
  const S = sv.status === 'ok' && sv.data.length ? sv.data[0] : null;
  // jouw rendement per periode uit je meetpunten (waarde en inleg), zodat herbeleggen niet als nieuwe inleg telt
  const st = dash.data('standen'); const pts = st.status === 'ok' ? window.apReeks(st.data, tot()) : [];
  const DAGEN = { '1 week': 7, '1 maand': 30, '3 maanden': 91, '1 jaar': 365 };
  const uitStanden = (naam) => {
    if (pts.length < 2) return null;
    const eind = pts[pts.length - 1];
    let grens;
    if (naam === 'Dit jaar') grens = eind.datum.slice(0, 4) + '-01-01';
    else if (DAGEN[naam]) { const dd = new Date(eind.datum + 'T00:00:00Z'); dd.setUTCDate(dd.getUTCDate() - DAGEN[naam]); grens = dd.toISOString().slice(0, 10); }
    else return undefined;
    const start = [...pts].reverse().find((p) => p.datum <= grens);
    if (!start) return null;
    const flow = eind.inleg - start.inleg, basis = start.waarde + 0.5 * flow;
    return basis ? rnd(((eind.waarde - start.waarde - flow) / basis) * 100) : null;
  };
  const rows = d.data.map((r) => {
    if (r.periode !== 'Sinds start') {
      const j = uitStanden(r.periode);
      if (j === undefined) return r;
      return { ...r, jij: j, verschil_sp: j !== null && r.sp500 !== null ? rnd(j - r.sp500) : null };
    }
    if (!S || !T) return r;
    const jij = rnd(((num(S.werkelijk) - T) / T) * 100), sp = rnd(((num(S.sp_waarde) - T) / T) * 100);
    return { ...r, jij, sp500: sp, verschil_sp: rnd(jij - sp) };
  }).filter((r) => r.jij !== null || r.sp500 !== null);
  if (!rows.length) { el.append(mk('p', 'ap-note', 'Nog te weinig weekstanden.')); return; }
  const max = Math.max(1, ...rows.flatMap((r) => [Math.abs(num(r.jij)), Math.abs(num(r.sp500))]));
  const fp = (v) => (v === null || v === undefined ? '—' : (v > 0 ? '+' : '') + pct.format(v) + '%');
  rows.forEach((r) => {
    const row = mk('div', 'ap-vrow'); row.dataset.where = 'periode=' + r.periode;
    const kop = mk('div', 'ap-vrow-h'); kop.append(mk('b', '', r.periode));
    if (r.verschil_sp !== null) kop.append(mk('span', r.verschil_sp < 0 ? 'neg' : 'pos', (r.verschil_sp >= 0 ? 'beter: ' : 'minder: ') + fp(r.verschil_sp)));
    row.append(kop);
    [['Jij', r.jij, '#C8F26B'], ['S&P 500', r.sp500, '#7FA8FF']].forEach(([n, v, c]) => {
      const bar = mk('div', 'ap-vbar'); const i = mk('i'); const e = mk('em');
      const w = v === null ? 0 : (Math.abs(num(v)) / max) * 50;
      e.style.background = num(v) < 0 ? '#FF8A8A' : c; e.style.width = w + '%'; e.style.left = num(v) < 0 ? (50 - w) + '%' : '50%';
      i.append(e); bar.append(mk('span', '', n), i, mk('b', '', fp(v))); row.append(bar);
    });
    el.appendChild(row);
  });
});

// ===== Jij vs Rabi =====
dash.calc('rabi_vergelijk', {
  title: 'Jij vs Rabi',
  description: 'Weging per aandeel binnen je losse aandelen naast de weging van Rabi, met beider gemiddelde aankoopkoers.',
  inputs: ['live', 'rabi', 'posities'],
  fn: (live, rabi, posities) => {
    const eigen = live.filter((r) => r.categorie === 'Aandelen');
    const totEigen = eigen.reduce((s, r) => s + r.waarde, 0) || 1;
    const totRabi = rabi.reduce((s, r) => s + num(r.weging), 0) || 1;
    const tickers = [...new Set([...rabi.map((r) => r.ticker), ...eigen.map((r) => r.ticker)])];
    return tickers.map((t) => {
      const j = eigen.find((r) => r.ticker === t), rb = rabi.find((r) => r.ticker === t), p = posities.find((r) => r.ticker === t);
      const jp = j ? (j.waarde / totEigen) * 100 : 0, rp = rb ? (num(rb.weging) / totRabi) * 100 : 0;
      return { ticker: t, naam: (j && j.naam) || (rb && rb.naam) || t, jij_pct: rnd(jp), rabi_pct: rnd(rp), verschil_pct: rnd(jp - rp),
        verschil_eur: rnd(((rp - jp) / 100) * totEigen), gak_jij: p ? num(p.gak) : null, gak_rabi: rb ? num(rb.gak) : null, munt: (rb && rb.munt) || (p && p.munt) || '' };
    }).sort((x, y) => y.rabi_pct - x.rabi_pct || y.jij_pct - x.jij_pct);
  },
});
dash.draw('rabi-datum', (el) => { const d = dash.data('rabi'); const r = d.status === 'ok' && d.data.length ? d.data[0] : null; el.textContent = r && r.datum ? 'Rabi: stand ' + datumKort(r.datum) : '—'; });
dash.draw('rabi-lijst', (el) => {
  el.replaceChildren(); const d = dash.data('rabi_vergelijk'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  if (!d.data.length) { el.append(mk('p', 'ap-note', 'Nog geen gegevens van Rabi.')); return; }
  const max = Math.max(1, ...d.data.flatMap((r) => [r.jij_pct, r.rabi_pct]));
  const munt = (m) => (m === 'USD' ? '$\u00a0' : '€\u00a0');
  d.data.forEach((r) => {
    const row = mk('div', 'ap-rabi'); row.dataset.where = 'ticker=' + r.ticker;
    row.append(mk('b', '', r.naam));
    const v = r.verschil_pct;
    row.append(mk('span', Math.abs(v) < 2 ? 'ap-note' : v > 0 ? 'pos' : 'neg', Math.abs(v) < 2 ? 'gelijk' : (v > 0 ? 'meer dan Rabi' : 'minder dan Rabi')));
    const bars = mk('div', 'ap-rabi-bars');
    [['Jij', r.jij_pct, '#C8F26B'], ['Rabi', r.rabi_pct, '#7FA8FF']].forEach(([n, p, c]) => {
      const i = mk('i'); const e = mk('em'); e.style.width = (p / max) * 100 + '%'; e.style.background = c; i.append(e);
      bars.append(mk('span', '', n), i, mk('b', '', pct.format(p) + '%'));
    });
    row.append(bars);
    const info = [];
    if (r.gak_jij) info.push('jouw GAK ' + munt(r.munt) + pct.format(r.gak_jij));
    if (r.gak_rabi) info.push('Rabi ' + munt(r.munt) + pct.format(r.gak_rabi));
    if (Math.abs(r.verschil_eur) >= 50 && Math.abs(v) >= 2) info.push(r.verschil_eur > 0 ? fmt0(r.verschil_eur) + ' onder Rabi\'s weging' : fmt0(-r.verschil_eur) + ' boven Rabi\'s weging');
    if (info.length) { const s = mk('div', 'ap-note', info.join(' · ')); s.style.gridColumn = '1 / -1'; row.append(s); }
    el.appendChild(row);
  });
});

// ===== Kansen bij Rabi's GAK =====
dash.calc('kansen_gak', {
  title: "Afstand tot Rabi's aankoopprijs",
  description: "Per aandeel van Rabi de huidige koers tegenover zijn gemiddelde aankoopkoers (GAK).",
  inputs: ['live', 'rabi', 'volglijst'],
  fn: (live, rabi, volglijst) => rabi.map((r) => {
    const j = live.find((x) => x.ticker === r.ticker), v = volglijst.find((x) => x.ticker === r.ticker);
    const koers = j ? j.koers : v ? num(v.koers) : null, gak = num(r.gak);
    return { ticker: r.ticker, naam: r.naam, koers, gak, munt: r.munt, afstand_pct: koers && gak ? rnd((koers / gak - 1) * 100) : null, bezit: !!j };
  }).sort((x, y) => (x.afstand_pct === null) - (y.afstand_pct === null) || x.afstand_pct - y.afstand_pct),
});
dash.draw('kansen-gak', (el) => {
  el.replaceChildren(); const d = dash.data('kansen_gak'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  const munt = (m) => (m === 'USD' ? '$\u00a0' : '€\u00a0');
  d.data.forEach((r) => {
    const row = mk('div', 'ap-row'); row.dataset.where = 'ticker=' + r.ticker;
    const l = mk('div', 'ap-row-l'); l.append(mk('div', 'ap-row-t', r.naam + (r.bezit ? '' : ' (heb je niet)')), mk('div', 'ap-row-s', 'Rabi GAK ' + munt(r.munt) + pct.format(r.gak) + (r.koers ? ' · koers ' + munt(r.munt) + pct.format(r.koers) : '')));
    const rr = mk('div', 'ap-row-r');
    if (r.afstand_pct === null) rr.append(mk('div', 'ap-row-s', 'koers volgt'));
    else if (r.afstand_pct <= 0) rr.append(mk('div', 'ap-row-v pos', 'op of onder GAK'));
    else rr.append(mk('div', 'ap-row-v', '+' + pct.format(r.afstand_pct) + '%'), mk('div', 'ap-row-s', 'boven zijn GAK'));
    row.append(l, rr); el.appendChild(row);
  });
});

// ===== Signalen: crashmeter en crypto tot break-even =====
dash.calc('crash', {
  title: 'S&P 500 vanaf de top',
  description: 'Hoeveel de S&P 500 onder zijn hoogste stand staat, voor je crashplan (seintje bij −10%, −20% en −30%).',
  inputs: ['markten', 'weekstanden'],
  fn: (markten, weekstanden) => {
    const sp = markten.find((m) => m.naam === 'S&P 500'), rec = markten.find((m) => /record/i.test(m.naam || ''));
    const nu = sp ? num(sp.waarde) : weekstanden.length ? num(weekstanden[weekstanden.length - 1].sp500) : 0;
    const top = Math.max(nu, rec ? num(rec.waarde) : 0, ...weekstanden.map((w) => num(w.sp500)));
    return [{ nu, top, van_top_pct: top ? rnd((nu / top - 1) * 100) : 0, record: !!rec, datum: sp ? sp.datum : null }];
  },
});
dash.calc('crypto_be', {
  title: 'Crypto tot break-even',
  description: 'Per munt hoeveel de koers nog moet stijgen tot je gemiddelde aankoopprijs (inclusief kosten).',
  inputs: ['live'],
  fn: (live) => live.filter((r) => r.categorie === 'Crypto' && r.aantal).map((r) => {
    const be = r.kostprijs / r.aantal;
    return { ticker: r.ticker, naam: r.naam, koers: r.koers, be: rnd(be), nodig_pct: rnd((be / r.koers - 1) * 100), winst: r.winst };
  }),
});
dash.draw('sig-crash', (el) => {
  el.replaceChildren(); const d = dash.data('crash'); if (d.status !== 'ok' || !d.data.length || !d.data[0].nu) { el.textContent = '—'; return; }
  const r = d.data[0]; const box = mk('div', 'ap-sig');
  const h = mk('div', 'ap-sig-h'); h.append(mk('span', '', 'S&P 500 vanaf de top'), mk('b', r.van_top_pct < -0.05 ? 'neg' : 'pos', r.van_top_pct < -0.05 ? pct.format(r.van_top_pct) + '%' : 'op de top'));
  const m = mk('div', 'ap-meter'); const i = mk('i'); i.style.width = Math.min(100, (Math.abs(Math.min(0, r.van_top_pct)) / 35) * 100) + '%'; i.style.right = 'auto'; i.style.left = '0'; m.append(i);
  [-10, -20, -30].forEach((s) => { const t = mk('s'); t.style.left = (Math.abs(s) / 35) * 100 + '%'; t.append(mk('span', '', s + '%')); m.append(t); });
  const stap = r.van_top_pct <= -30 ? '−30%' : r.van_top_pct <= -20 ? '−20%' : r.van_top_pct <= -10 ? '−10%' : null;
  box.append(h, m, mk('div', 'ap-note', (stap ? 'Crashplan-stap ' + stap + ' bereikt: tijd om je kansenpot te bekijken. ' : 'Nog geen crashplan-stap. ') + 'Top ' + r.top.toLocaleString('nl-NL', { maximumFractionDigits: 0 }) + (r.record ? ' (record)' : ' (hoogste stand sinds je start)') + '.'));
  el.appendChild(box);
});
dash.draw('sig-crypto', (el) => {
  el.replaceChildren(); const d = dash.data('crypto_be'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  d.data.forEach((r) => {
    const box = mk('div', 'ap-sig'); box.dataset.where = 'ticker=' + r.ticker;
    const h = mk('div', 'ap-sig-h'); h.append(mk('span', '', r.naam + ' tot break-even'), mk('b', r.nodig_pct > 0 ? '' : 'pos', r.nodig_pct > 0 ? '+' + pct.format(r.nodig_pct) + '% nodig' : 'break-even bereikt'));
    box.append(h, mk('div', 'ap-note', 'Koers ' + fmt2(r.koers) + ' · break-even ' + fmt2(r.be) + (r.nodig_pct <= 0 ? ' · jouw plan: verkopen en naar de S&P 500' : ' · jouw plan: verkopen rond break-even')));
    el.appendChild(box);
  });
});

// ===== Over de app: wat is wanneer bijgewerkt =====
dash.draw('over-status', (el) => {
  el.replaceChildren();
  const max = (id, f) => { const d = dash.data(id); return d.status === 'ok' && d.data.length ? d.data.map((r) => String(r[f] || '')).filter(Boolean).sort().pop() : null; };
  const min = (id, f) => { const d = dash.data(id); return d.status === 'ok' && d.data.length ? d.data.filter((r) => r.ticker !== 'CASH').map((r) => String(r[f] || '')).filter(Boolean).sort()[0] : null; };
  [['Koersen', max('posities', 'datum'), min('posities', 'datum')], ['Meetpunten (grafiek)', max('standen', 'datum')], ['Markten', max('markten', 'datum')], ['Nieuws', max('nieuws', 'datum')]].forEach(([n, d, oud]) => {
    const row = mk('div', 'ap-row'); const l = mk('div', 'ap-row-l'); l.append(mk('div', 'ap-row-t', n));
    if (oud && oud !== d) l.append(mk('div', 'ap-row-s', 'oudste koers: ' + datumKort(oud)));
    row.append(l, mk('div', 'ap-row-v', d ? datumNL(d) : '—')); el.appendChild(row);
  });
});

// ===== Maandinleg-teller =====
const VASTE_INLEG = 750;
dash.calc('inleg_maand', {
  title: 'Maandinleg in de S&P 500',
  description: 'Wat je deze maand in je S&P 500-ETF (VUAA) hebt gekocht, tegenover je vaste maandinleg van € 750.',
  inputs: ['tx_alle'],
  fn: (tx_alle) => {
    const maand = new Date().toISOString().slice(0, 7);
    const vuaa = tx_alle.filter((t) => String(t.datum).slice(0, 7) === maand && t.ticker === 'VUAA');
    const som = vuaa.reduce((s, t) => s + (t.soort === 'verkoop' ? -num(t.bedrag) : num(t.bedrag)), 0);
    return [{ maand, vuaa: rnd(som), doel: VASTE_INLEG, aankopen: vuaa.filter((t) => t.soort !== 'verkoop').length }];
  },
});
dash.draw('sig-inleg', (el) => {
  el.replaceChildren(); const d = dash.data('inleg_maand'); if (d.status !== 'ok' || !d.data.length) { el.textContent = '—'; return; }
  const r = d.data[0]; const box = mk('div', 'ap-sig');
  const MND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const klaar = r.vuaa >= r.doel;
  const h = mk('div', 'ap-sig-h'); h.append(mk('span', '', 'S&P 500-inleg ' + MND[+r.maand.slice(5) - 1]), mk('b', klaar ? 'pos' : '', fmt0(Math.max(0, r.vuaa)) + ' van ' + fmt0(r.doel) + (klaar ? ' ✓' : '')));
  const bar = mk('div', 'ap-bar'); bar.style.margin = '10px 0 6px'; const s = mk('span'); s.style.width = Math.min(100, (Math.max(0, r.vuaa) / r.doel) * 100) + '%'; s.style.background = klaar ? '#C8F26B' : '#F2C14E'; bar.append(s);
  const dagen = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate();
  box.append(h, bar, mk('div', 'ap-note', klaar ? 'Je vaste maandinleg zit erin.' : 'Nog ' + fmt0(r.doel - Math.max(0, r.vuaa)) + ' in VUAA om je vaste inleg te halen · nog ' + dagen + ' dagen deze maand.'));
  el.appendChild(box);
});

// ===== Box 3: wat je gaat betalen (rekenvoorbeeld) =====
// Regels (bron: Belastingdienst/Rijksoverheid, stand december 2026). Vaste referenties, geen data.
const B3 = { hvv2027: 60098, beleg2027: 0.0637, spaar2027: 0.0127, tarief: 0.36, hvr2028: 1800, spaarrente: 0.015, inlegJaar: 9000 };
const ZT = { vermogen2027: 119122, inkomen2027: 43017, maxTot2027: 30500 };
window.apBox3 = (beleg, spaar, r) => {
  // 2027: forfaitair stelsel over de stand op 1 januari 2027
  const grond = beleg + spaar, fr = beleg * B3.beleg2027 + spaar * B3.spaar2027;
  const perc = grond ? fr / grond : 0, belastbaar = Math.max(0, grond - B3.hvv2027) * perc;
  const jaren = [{ jaar: 2027, stelsel: 'forfaitair (stand 1 jan 2027)', grondslag: grond, belasting: belastbaar * B3.tarief }];
  // 2028 en 2029: werkelijk rendement (incl. niet-verkochte koerswinst), € 1.800 vrijgesteld
  let b = beleg * (1 + r) + B3.inlegJaar * (1 + r / 2); // stand begin 2028 na een jaar groei en inleg
  for (const jaar of [2028, 2029]) {
    const rend = b * r + B3.inlegJaar * (r / 2) + spaar * B3.spaarrente;
    jaren.push({ jaar, stelsel: 'werkelijk rendement', grondslag: b + spaar, rendement: rend, belasting: Math.max(0, rend - B3.hvr2028) * B3.tarief });
    b = b * (1 + r) + B3.inlegJaar * (1 + r / 2);
  }
  return jaren;
};
dash.draw('box3', {
  mount: (el) => {
    const st = { r: 0.07 };
    const render = () => {
      el.replaceChildren(); const t = tot(); const kp = dash.data('kansenpot'); const pd = dash.data('peildatum');
      if (!t) { el.textContent = '—'; return; }
      const spaar = kp.status === 'ok' && kp.data.length ? num(kp.data[kp.data.length - 1].bedrag) : 0;
      const beleg = t.waarde; // alles bij DEGIRO (incl. de kleine cashpositie)
      const nu = new Date(); const volgend = new Date(nu.getFullYear() + 1, 0, 1); const dagen = Math.ceil((volgend - nu) / 86400000);
      const kop = mk('div', 'ap-row'); const l = mk('div', 'ap-row-l');
      l.append(mk('div', 'ap-row-t', 'Vermogen voor box 3'), mk('div', 'ap-row-s', 'DEGIRO ' + fmt0(beleg) + ' + spaargeld ' + fmt0(spaar) + ' · peildatum over ' + dagen + (dagen === 1 ? ' dag' : ' dagen')));
      kop.append(l, mk('div', 'ap-row-v', fmt0(beleg + spaar))); el.appendChild(kop);
      // scenario-knoppen
      const chips = mk('div', 'ap-nchips'); chips.style.margin = '12px 0 4px';
      [[0, '0% rendement'], [0.07, '7% (midden)'], [0.1, '10% (wind mee)']].forEach(([r, n]) => {
        const b = mk('button', 'ap-nchip', n); b.type = 'button'; b.setAttribute('aria-pressed', st.r === r ? 'true' : 'false');
        b.addEventListener('click', () => { st.r = r; render(); }); chips.append(b);
      });
      el.append(mk('div', 'ap-note', 'Rendement per jaar voor 2028 en later:'), chips);
      window.apBox3(beleg, spaar, st.r).forEach((j) => {
        const row = mk('div', 'ap-row'); const ll = mk('div', 'ap-row-l');
        ll.append(mk('div', 'ap-row-t', 'Over ' + j.jaar), mk('div', 'ap-row-s', j.stelsel + (j.rendement !== undefined ? ' · rendement ' + fmt0(j.rendement) : ' · vrijstelling ' + fmt0(B3.hvv2027))));
        row.append(ll, mk('div', 'ap-row-v', '± ' + fmt0(j.belasting))); el.appendChild(row);
      });
      // vastgelegde peildata
      if (pd.status === 'ok') [...pd.data].sort((x, y) => String(y.jaar).localeCompare(String(x.jaar))).forEach((r) => {
        const row = mk('div', 'ap-row'); const ll = mk('div', 'ap-row-l'); ll.append(mk('div', 'ap-row-t', 'Vastgelegd 1 januari ' + r.jaar), mk('div', 'ap-row-s', 'aandelen ' + fmt0(num(r.aandelen_eur)) + ' · ETF ' + fmt0(num(r.etf_eur)) + ' · crypto ' + fmt0(num(r.crypto_eur))));
        row.append(ll, mk('div', 'ap-row-v', fmt0(num(r.waarde_eur)))); el.appendChild(row);
      });
      // toeslagen
      const vm = beleg + spaar, ruimte = ZT.vermogen2027 - vm;
      const tz = mk('div', 'ap-regel');
      tz.append(mk('b', '', 'Zorgtoeslag 2027: '), (ruimte > 0 ? 'je vermogen zit ' + fmt0(ruimte) + ' onder de grens van ' + fmt0(ZT.vermogen2027) + ' (stand 1 jan). ' : 'je vermogen zit boven de grens van ' + fmt0(ZT.vermogen2027) + ': dan geen zorgtoeslag. ') + 'Inkomensgrens ' + fmt0(ZT.inkomen2027) + ' (maximaal bedrag tot ' + fmt0(ZT.maxTot2027) + '). Het kabinet wil de vermogensgrens vanaf 2028 verlagen naar het niveau van het heffingsvrije vermogen (± € 60.000).');
      el.append(tz, mk('p', 'ap-note', 'Rekenvoorbeeld voor jou alleen (geen fiscale partner), op basis van de regels van december 2026. Bij 2028 en later: rendement inclusief niet-verkochte koerswinst, € 750 per maand inleg, 1,5% spaarrente. Een verliesjaar levert € 0 op en is verrekenbaar met latere jaren. Geen belasting- of financieel advies.'));
    };
    render(); return { render };
  },
  update: (el, made) => { if (made && made.render) made.render(); },
});

// ===== Positie-detail =====
dash.calc('detail_sel', {
  title: 'Gekozen positie', description: 'De positie die je hebt aangetikt.', inputs: ['live'],
  fn: (live) => [{ ticker: dash.params().detail || '', bestaat: live.some((r) => r.ticker === dash.params().detail) }],
});
const detailTicker = () => { const d = dash.data('detail_sel'); return d.status === 'ok' && d.data.length ? d.data[0].ticker : ''; };
const detailRij = () => { const t = detailTicker(); const d = dash.data('live'); return d.status === 'ok' ? d.data.find((r) => r.ticker === t) : null; };
const mntS = (m) => (m === 'USD' ? '$\u00a0' : '€\u00a0');
dash.draw('detail-kop', (el) => {
  el.replaceChildren(); const r = detailRij(); if (!r) { el.append(mk('p', 'ap-sub', 'Kies een positie in de lijst.')); return; }
  el.append(mk('p', 'ap-kicker', r.ticker + ' · ' + r.categorie), mk('h1', '', r.naam));
  const w = mk('div', 'ap-big', fmt2(r.waarde)); w.style.marginBottom = '4px';
  const p = mk('span', 'ap-pill' + (r.winst < 0 ? ' neg' : ''), sgn(r.winst, fmt0) + ' (' + (r.winst_pct > 0 ? '+' : '') + pct.format(r.winst_pct) + '%)');
  el.append(w, p);
});
dash.draw('detail-cijfers', (el) => {
  el.replaceChildren(); const r = detailRij(); if (!r) { el.textContent = '—'; return; }
  const g = mk('div', 'ap-dgrid');
  const c = (l, v) => { const x = mk('div'); x.append(mk('span', '', l), mk('b', '', v)); return x; };
  const gak = r.aantal ? r.kostprijs / r.aantal : 0;
  g.append(c('Aantal', nr.format(r.aantal)), c('Koers', mntS(r.munt) + pct.format(r.koers)), c('Jouw GAK (in €, incl. kosten)', fmt2(gak)), c('Betaald', fmt0(r.kostprijs)), c('Weging in portefeuille', pct.format(r.weging) + '%'), c('Koers van', datumNL(r.datum)));
  const rv = dash.data('rabi_vergelijk'), kg = dash.data('kansen_gak');
  const rb = rv.status === 'ok' ? rv.data.find((x) => x.ticker === r.ticker) : null, k = kg.status === 'ok' ? kg.data.find((x) => x.ticker === r.ticker) : null;
  if (rb && rb.rabi_pct) g.append(c('Weging bij Rabi', pct.format(rb.rabi_pct) + '% (jij ' + pct.format(rb.jij_pct) + '%)'));
  if (k && k.gak) g.append(c("Rabi's GAK", mntS(k.munt) + pct.format(k.gak) + (k.afstand_pct !== null ? ' (' + (k.afstand_pct > 0 ? '+' : '') + pct.format(k.afstand_pct) + '%)' : '')));
  el.append(g);
  const regel = mk('div', 'ap-regel');
  if (r.categorie === 'Crypto') regel.append(mk('b', '', 'Jouw regel: '), 'geen crypto meer bijkopen, verkopen rond break-even (' + fmt2(gak) + ') en de opbrengst naar de S&P 500.');
  else if (r.categorie === 'S&P 500 ETF') regel.append(mk('b', '', 'Jouw regel: '), 'elke maand vast € 750 erin; bij een crash van 10, 20 of 30% bekijk je je kansenpot.');
  else regel.append(mk('b', '', 'Jouw regel: '), 'verkopen als het verhaal kapot is, niet als de koers daalt. Verkoopt Rabi, dan ga je mee en zoek je uit waarom.');
  el.append(regel);
});
dash.draw('detail-tx', (el) => {
  el.replaceChildren(); const t = detailTicker(); const d = dash.data('tx_alle'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  const l = d.data.filter((x) => x.ticker === t);
  if (!l.length) { el.append(mk('p', 'ap-note', 'Geen transacties gevonden' + (dash.params().txsoort && dash.params().txsoort !== 'alle' ? ' (let op: het filter bij Transacties staat aan)' : '') + '.')); return; }
  l.forEach((x) => {
    const row = mk('div', 'ap-row'); const ll = mk('div', 'ap-row-l');
    const kop = mk('div', 'ap-row-t', datumNL(x.datum)); kop.append(mk('span', 'ap-tag ' + (x.soort === 'verkoop' ? 'verkoop' : 'koop'), x.soort === 'verkoop' ? 'Verkoop' : 'Koop'));
    ll.append(kop, mk('div', 'ap-row-s', nr.format(x.aantal) + ' × ' + mntS(x.valuta) + pct.format(x.prijs)));
    row.append(ll, mk('div', 'ap-row-v ' + (x.soort === 'verkoop' ? 'pos' : ''), (x.soort === 'verkoop' ? '+ ' : '− ') + fmt2(x.bedrag))); el.appendChild(row);
  });
});
dash.draw('detail-nieuws', (el) => {
  el.replaceChildren(); const t = detailTicker(); const r = nieuwsRijen(); if (!r) { el.textContent = '—'; return; }
  const l = r.filter((n) => n.ticker === t);
  if (!l.length) { el.append(mk('p', 'ap-note', 'Nog geen nieuws over dit aandeel.')); return; }
  l.slice(0, 10).forEach((n) => el.appendChild(nieuwsItem(n)));
});

// ===== Instagram-story: dagresultaat zonder aandeelnamen =====
dash.draw('story', {
  mount: (el) => {
    const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1920; cv.className = 'ap-story-prev';
    const knop = mk('button', 'ap-btn', 'Deel of bewaar story'); knop.type = 'button'; knop.style.width = '100%'; knop.style.justifyContent = 'center';
    const msg = mk('p', 'ap-note', ''); msg.style.marginTop = '8px';
    el.replaceChildren(cv, knop, msg);
    const teken = () => {
      const t = tot(); const s = dash.data('standen'); const g = cv.getContext('2d'); const W = 1080, H = 1920;
      const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0B2447'); bg.addColorStop(1, '#0F3B73'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
      if (!t) return;
      const F = (w, px) => w + ' ' + px + 'px -apple-system, "SF Pro Display", "Segoe UI", Roboto, Arial, sans-serif';
      const pos = t.dag >= 0, kl = pos ? '#3DDC97' : '#FF6B6B';
      g.fillStyle = 'rgba(255,255,255,.7)'; g.font = F(600, 44); g.fillText('MIJN PORTEFEUILLE', 90, 400);
      g.fillStyle = '#fff'; g.font = F(700, 64); g.fillText('Dagresultaat', 90, 490);
      g.fillStyle = kl; g.font = F(800, 150); g.fillText((pos ? '+ ' : '− ') + fmt2(Math.abs(t.dag)), 90, 670);
      g.font = F(700, 70); g.fillText((pos ? '▲ +' : '▼ ') + pct.format(t.dag_pct) + '%', 90, 770);
      g.fillStyle = 'rgba(255,255,255,.7)'; g.font = F(500, 46); g.fillText('Totale waarde', 90, 900);
      g.fillStyle = '#fff'; g.font = F(700, 96); g.fillText(fmt0(t.waarde), 90, 1000);
      // grafiek
      const pts = s.status === 'ok' ? window.apReeks(s.data, t) : [];
      if (pts.length > 1) {
        const x0 = 90, x1 = W - 90, y0 = 1120, y1 = 1500;
        const lo = Math.min(...pts.map((p) => p.waarde)) * 0.97, hi = Math.max(...pts.map((p) => p.waarde)) * 1.02;
        const X = (i) => x0 + ((x1 - x0) * i) / (pts.length - 1), Y = (v) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
        const fill = g.createLinearGradient(0, y0, 0, y1); fill.addColorStop(0, 'rgba(0,166,224,.45)'); fill.addColorStop(1, 'rgba(0,166,224,0)');
        g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(i), Y(p.waarde)) : g.moveTo(X(i), Y(p.waarde)))); g.lineTo(x1, y1); g.lineTo(x0, y1); g.closePath(); g.fillStyle = fill; g.fill();
        g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(i), Y(p.waarde)) : g.moveTo(X(i), Y(p.waarde)))); g.strokeStyle = '#00A6E0'; g.lineWidth = 8; g.lineJoin = 'round'; g.stroke();
        g.beginPath(); g.arc(x1, Y(pts[pts.length - 1].waarde), 14, 0, 7); g.fillStyle = '#fff'; g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,.85)'; g.font = F(600, 40); g.textAlign = 'center';
      g.fillText('Volg voor meer beleggingstips @daanvdblink', W / 2, H - 290); g.textAlign = 'left';
    };
    knop.addEventListener('click', () => {
      teken();
      cv.toBlob(async (blob) => {
        if (!blob) { msg.textContent = 'Maken lukte niet.'; return; }
        const file = new File([blob], 'dagresultaat.png', { type: 'image/png' });
        try {
          if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); msg.textContent = ''; return; }
        } catch (e) { if (e && e.name === 'AbortError') return; }
        const url = URL.createObjectURL(blob); const lnk = document.createElement('a'); lnk.href = url; lnk.download = 'dagresultaat.png'; document.body.appendChild(lnk); lnk.click(); lnk.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000); msg.textContent = 'Opgeslagen als afbeelding. Houd hem op je telefoon ingedrukt om te bewaren als dat niet vanzelf gaat.';
      }, 'image/png');
    });
    teken(); return { teken };
  },
  update: (el, made) => { if (made && made.teken) made.teken(); },
});

// ===== Groei van € 100: jij tegenover de S&P 500 =====
dash.draw('vg-index', (el) => {
  el.replaceChildren(); const w = dash.data('weekstanden'), s = dash.data('standen');
  if (w.status !== 'ok' || s.status !== 'ok' || w.data.length < 2) { el.textContent = '—'; return; }
  const st = window.apReeks(s.data, tot());
  const opDatum = (d) => [...st].reverse().find((p) => p.datum <= d) || st[0];
  let jij = 100; const rows = [];
  w.data.forEach((r, i) => {
    if (i > 0) {
      const a = opDatum(w.data[i - 1].datum), b = opDatum(r.datum);
      const flow = b.inleg - a.inleg, basis = a.waarde + 0.5 * flow;
      if (basis) jij *= 1 + (b.waarde - a.waarde - flow) / basis;
    }
    rows.push({ datum: r.datum, jij, sp: (num(r.sp500) / num(w.data[0].sp500)) * 100 });
  });
  const W = Math.max(240, el.clientWidth), H = 170, m = { t: 12, r: 44, b: 22, l: 6 };
  const parse = (d) => new Date(d + 'T00:00:00Z');
  const x = d3.scaleTime().domain(d3.extent(rows, (d) => parse(d.datum))).range([m.l, W - m.r]);
  const lo = d3.min(rows, (d) => Math.min(d.jij, d.sp)), hi = d3.max(rows, (d) => Math.max(d.jij, d.sp));
  const y = d3.scaleLinear().domain([Math.min(98, lo - 1), hi + 1]).range([H - m.b, m.t]);
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Groei van 100 euro, jij tegenover de S&P 500');
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(100)).attr('y2', y(100)).attr('stroke', 'rgba(242,247,244,.2)').attr('stroke-dasharray', '3 4');
  [['sp', '#7FA8FF', 'S&P'], ['jij', '#C8F26B', 'Jij']].forEach(([k, c, n]) => {
    svg.append('path').datum(rows).attr('fill', 'none').attr('stroke', c).attr('stroke-width', 2.4).attr('d', d3.line().x((d) => x(parse(d.datum))).y((d) => y(d[k])).curve(d3.curveMonotoneX));
    const L = rows[rows.length - 1];
    svg.append('text').attr('x', W - m.r + 6).attr('y', y(L[k]) + 4).attr('fill', c).attr('font-size', 12).attr('font-weight', 700).text(Math.round(L[k]));
  });
  svg.append('g').selectAll('text').data(rows).join('text').attr('x', (d) => x(parse(d.datum))).attr('y', H - 4).attr('text-anchor', 'middle').attr('fill', 'rgba(242,247,244,.55)').attr('font-size', 11).text((d) => datumKort(d.datum));
  const tip = mk('div', 'ap-tip'); tip.hidden = true; el.appendChild(tip);
  svg.append('rect').attr('width', W).attr('height', H).attr('fill', 'transparent')
    .on('pointermove', (ev) => { const [mx] = d3.pointer(ev); const i = d3.leastIndex(rows, (d) => Math.abs(x(parse(d.datum)) - mx)); const d = rows[i];
      tip.hidden = false; tip.style.left = Math.min(Math.max(x(parse(d.datum)), 70), W - 70) + 'px'; tip.style.top = y(Math.max(d.jij, d.sp)) + 'px';
      tip.textContent = datumKort(d.datum) + ' · jij ' + pct.format(d.jij) + ' · S&P ' + pct.format(d.sp); })
    .on('pointerleave', () => { tip.hidden = true; });
});

// ===== Transacties van Rabi =====
dash.draw('rabi-log', (el) => {
  el.replaceChildren(); const d = dash.data('rabi_log'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  if (!d.data.length) { el.append(mk('p', 'ap-note', 'Nog geen transacties van Rabi vastgelegd. Stuur een screenshot van zijn melding in je chat met Claude, dan komt hij hier te staan en worden zijn wegingen bijgewerkt.')); return; }
  [...d.data].sort((x, y) => String(y.datum).localeCompare(String(x.datum))).slice(0, 20).forEach((t) => {
    const row = mk('div', 'ap-row'); const l = mk('div', 'ap-row-l');
    const kop = mk('div', 'ap-row-t', t.naam || t.ticker); kop.append(mk('span', 'ap-tag ' + (t.soort === 'verkoop' ? 'verkoop' : 'koop'), t.soort === 'verkoop' ? 'Verkoop' : 'Koop'));
    l.append(kop, mk('div', 'ap-row-s', [datumNL(t.datum), t.toelichting].filter(Boolean).join(' · ')));
    row.append(l, mk('div', 'ap-row-s', [t.aantal ? nr.format(num(t.aantal)) + ' st.' : '', t.koers ? (t.munt === 'USD' ? '$\u00a0' : '€\u00a0') + pct.format(num(t.koers)) : ''].filter(Boolean).join(' · ')));
    el.appendChild(row);
  });
});

// ===== Zorgtoeslag 2027 (benadering) =====
const ztInkomen = () => { const i = document.getElementById('zt-inkomen'); return i && i.value !== '' ? +i.value : null; };
(() => {
  const i = document.getElementById('zt-inkomen'); if (!i) return;
  try { const v = localStorage.getItem('ap_zt_inkomen'); if (v) i.value = v; } catch (e) {}
  i.addEventListener('input', () => { try { localStorage.setItem('ap_zt_inkomen', i.value); } catch (e) {} });
})();
dash.draw('zt', {
  mount: (el) => {
    const render = () => {
      el.replaceChildren(); const t = tot(); const kp = dash.data('kansenpot');
      const spaar = kp.status === 'ok' && kp.data.length ? num(kp.data[kp.data.length - 1].bedrag) : 0;
      const vm = t ? t.waarde + spaar : null; const ink = ztInkomen();
      if (ink === null) { el.append(mk('p', 'ap-note', 'Vul je verwachte inkomen in: je winst uit de eenmanszaak plus je salaris, plus ongeveer € 700 inkomen uit box 3.')); return; }
      const MAX = 140, ONDER = ZT.maxTot2027, BOVEN = ZT.inkomen2027;
      let bedrag = ink <= ONDER ? MAX : ink >= BOVEN ? 0 : (MAX * (BOVEN - ink)) / (BOVEN - ONDER);
      const teVeelVermogen = vm !== null && vm > ZT.vermogen2027; if (teVeelVermogen) bedrag = 0;
      const big = mk('div', 'ap-big', bedrag > 0 ? '± ' + fmt0(bedrag) + ' per maand' : 'Geen zorgtoeslag'); big.style.fontSize = '30px'; big.style.margin = '4px 0';
      el.append(big, mk('div', 'ap-note', bedrag > 0 ? '± ' + fmt0(bedrag * 12) + ' per jaar' : ''));
      const uitleg = mk('div', 'ap-regel');
      if (teVeelVermogen) uitleg.append('Je vermogen (' + fmt0(vm) + ') zit boven de grens van ' + fmt0(ZT.vermogen2027) + '.');
      else if (ink >= BOVEN) uitleg.append('Je inkomen zit boven de grens van ' + fmt0(BOVEN) + '. Daaronder krijg je weer toeslag; er is geen harde drempel, het loopt geleidelijk af.');
      else if (ink <= ONDER) uitleg.append('Je krijgt het maximum. Pas boven ' + fmt0(ONDER) + ' wordt het geleidelijk minder.');
      else uitleg.append('Elke € 1.000 meer inkomen kost je ongeveer ' + fmt0((MAX * 12 * 1000) / (BOVEN - ONDER)) + ' per jaar aan toeslag. Bij ' + fmt0(BOVEN) + ' is het € 0.');
      el.append(uitleg, mk('p', 'ap-note', 'Benadering voor een alleenstaande zonder toeslagpartner, met de grenzen van 2027. De Belastingdienst rekent het precies uit. Geen belastingadvies.'));
    };
    const i = document.getElementById('zt-inkomen'); if (i) i.addEventListener('input', render);
    render(); return { render };
  },
  update: (el, made) => { if (made && made.render) made.render(); },
});
