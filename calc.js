const DOEL = 1000000;
const INLEG = 750;
const RENDEMENT = 0.10;
const MIJLPALEN = [
  { doel: 25000, naam: 'Startschot', vier: 'De eerste stap is gezet. Leg een mooie steak op de kamado, je hebt hem verdiend.' },
  { doel: 50000, naam: 'Halve ton', vier: 'Neem je vriendin mee uit eten op een plek waar je normaal niet zo snel heen gaat.' },
  { doel: 75000, naam: 'Momentum', vier: 'Huur een dag een boot bij Alfaz en geniet van de zee.' },
  { doel: 100000, naam: 'Six figures', vier: 'De eerste ton is de zwaarste. Plan een weekend weg, alles geregeld.' },
  { doel: 150000, naam: 'Rente-op-rente', vier: 'Bij 10% verdient je portefeuille nu meer per maand dan je zelf inlegt. Vier het met een uitgebreid diner.' },
  { doel: 250000, naam: 'Kwart miljoen', vier: 'Kies een stad die je altijd al wilde zien en ga een paar dagen weg.' },
  { doel: 500000, naam: 'Halve miljoen', vier: 'Iets blijvends: een mooi horloge of een andere herinnering voor het leven.' },
  { doel: 750000, naam: 'Eindsprint', vier: 'Een week vakantie met je gezin, zonder op de kosten te letten.' },
  { doel: 1000000, naam: 'Miljoen', vier: 'Je doel is bereikt. Tijd voor de droomreis.' },
];
// Mijlpalen die echt gehaald zijn (volgens DEGIRO), blijven afgevinkt ook als de koers later daalt
const GEHAALD = { 50000: '2026-12-17' };
const n = (v) => (v === null || v === undefined || v === '' ? 0 : +v);
const r2 = (v) => Math.round(v * 100) / 100;
const VOLGORDE = ['Aandelen', 'S&P 500 ETF', 'Crypto', 'Cash'];
const MR = Math.pow(1 + RENDEMENT, 1 / 12) - 1;

window.pfSim = (start, inleg, rend) => {
  const r = Math.pow(1 + rend, 1 / 12) - 1;
  let s = start, k = 0, ingelegd = start;
  const pad = [{ m: 0, waarde: start, inleg: start }];
  while (s < DOEL && k < 1200) { s = s * (1 + r) + inleg; ingelegd += inleg; k++; if (k % 12 === 0) pad.push({ m: k, waarde: s, inleg: ingelegd }); }
  if (k % 12 !== 0) pad.push({ m: k, waarde: s, inleg: ingelegd });
  return { maanden: k, ingelegd, eind: s, pad };
};
window.pfMaanden = (start, doel) => { let s = start, k = 0; while (s < doel && k < 1200) { s = s * (1 + MR) + INLEG; k++; } return k; };
window.pfMaand = (startIso, plus) => {
  const d0 = new Date(startIso);
  const d = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + plus, 1));
  return new Intl.DateTimeFormat('nl-NL', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
};
window.pfMIJL = MIJLPALEN;

dash.calc('totaal', {
  title: 'Totalen',
  description: 'Totale waarde, winst/verlies en voortgang naar € 1 miljoen, opgeteld uit je posities.',
  inputs: ['posities'],
  fn: (posities) => {
    const waarde = posities.reduce((s, p) => s + n(p.waarde_eur), 0);
    const winst = posities.reduce((s, p) => s + n(p.winst_eur), 0);
    const betaald = posities.filter((p) => p.categorie !== 'Cash').reduce((s, p) => s + n(p.kostprijs_eur), 0);
    return [{ waarde: r2(waarde), winst: r2(winst), winst_pct: r2(betaald ? (winst / betaald) * 100 : 0), doel_pct: r2((waarde / DOEL) * 100), nog_te_gaan: r2(DOEL - waarde), datum: posities.length ? posities[0].datum : null }];
  },
});

dash.calc('mijlpalen', {
  title: 'Mijlpalen',
  description: 'Welke mijlpalen je hebt gehaald, wanneer, en wanneer de volgende verwacht wordt bij € 750 per maand en 10% per jaar.',
  inputs: ['totaal', 'maandstanden'],
  fn: (totaal, maandstanden) => {
    if (!totaal.length) return [];
    const waarde = n(totaal[0].waarde);
    const nu = totaal[0].datum || (maandstanden.length ? maandstanden[maandstanden.length - 1].datum : null);
    let volgendeGezet = false;
    return MIJLPALEN.map((m) => {
      const eerste = maandstanden.find((s) => n(s.waarde_eur) >= m.doel);
      const vast = GEHAALD[m.doel];
      let status, wanneer;
      if (vast || eerste || waarde >= m.doel) { status = 'gehaald'; wanneer = window.pfMaand(vast || (eerste ? eerste.datum : nu), 0); }
      else if (!volgendeGezet) { status = 'volgende'; volgendeGezet = true; wanneer = window.pfMaand(nu, window.pfMaanden(waarde, m.doel)); }
      else { status = 'later'; wanneer = window.pfMaand(nu, window.pfMaanden(waarde, m.doel)); }
      return { doel: m.doel, naam: m.naam, status, wanneer, voortgang: r2(Math.min(100, (waarde / m.doel) * 100)), nog: r2(Math.max(0, m.doel - waarde)) };
    });
  },
});

dash.calc('schema', {
  title: 'Voor of achter op schema',
  description: 'Je werkelijke waarde tegenover het schema vanaf je eerste stand, met € 750 per maand en 10% per jaar.',
  inputs: ['totaal', 'maandstanden', 'inleg'],
  fn: (totaal, maandstanden, inleg) => {
    if (!totaal.length || !maandstanden.length) return [];
    const start = maandstanden[0];
    const d0 = new Date(start.datum), d1 = new Date(totaal[0].datum || start.datum);
    const k = Math.max(0, Math.round((d1 - d0) / (30.44 * 86400000)));
    let gepland = n(start.waarde_eur);
    for (let i = 0; i < k; i++) gepland = gepland * (1 + MR) + INLEG;
    const startMaand = start.datum.slice(0, 7);
    const later = inleg.filter((m) => m.maand > startMaand).reduce((s, m) => s + n(m.bedrag), 0);
    const extra = later - INLEG * k;
    const werkelijk = n(totaal[0].waarde);
    const verschil = werkelijk - gepland;
    return [{ maanden: k, startdatum: start.datum, startwaarde: n(start.waarde_eur), gepland: r2(gepland), werkelijk: r2(werkelijk), verschil: r2(verschil), extra_inleg: r2(extra), markt: r2(verschil - extra) }];
  },
});

dash.calc('sp_vergelijk', {
  title: 'Vergelijking met de S&P 500',
  description: 'Wat je ingelegde geld waard zou zijn als je alles in de S&P 500-ETF (VUAA) had gestoken, tegen de koers van die maand.',
  inputs: ['inleg', 'posities', 'totaal'],
  fn: (inleg, posities, totaal) => {
    const v = posities.find((p) => p.ticker === 'VUAA');
    if (!v || !totaal.length) return [];
    const stuks = inleg.filter((m) => n(m.sp_koers) > 0).reduce((s, m) => s + n(m.bedrag) / n(m.sp_koers), 0);
    const sp = stuks * n(v.koers);
    const werkelijk = n(totaal[0].waarde);
    return [{ sp_waarde: r2(sp), werkelijk: r2(werkelijk), verschil: r2(werkelijk - sp) }];
  },
});

dash.calc('inleg_totaal', {
  title: 'Totaal ingelegd',
  description: 'Alles wat je tot nu toe hebt ingelegd, het aantal maanden en het gemiddelde per maand.',
  inputs: ['inleg'],
  fn: (inleg) => {
    const tot = inleg.reduce((s, m) => s + n(m.bedrag), 0);
    return [{ totaal: r2(tot), maanden: inleg.length, gemiddeld: r2(inleg.length ? tot / inleg.length : 0) }];
  },
});

dash.calc('kansen_tabel', {
  title: 'Gepakte kansen',
  description: 'Elke extra dipaankoop met wat hij nu waard is, gerekend met de koers uit je posities.',
  inputs: ['kansen', 'posities'],
  fn: (kansen, posities) => kansen.map((k) => {
    const p = posities.find((x) => x.ticker === k.ticker);
    let nu = null;
    if (p && n(p.aantal) > 0 && n(p.koers) > 0) nu = n(k.aantal) * n(p.koers) * (n(p.waarde_eur) / (n(p.aantal) * n(p.koers)));
    const res = nu === null ? null : nu - n(k.bedrag_eur);
    return { id: k.datum + '-' + k.ticker, datum: k.datum, naam: k.naam, ticker: k.ticker, aantal: n(k.aantal), koers: n(k.koers), munt: k.munt, bedrag_eur: n(k.bedrag_eur), reden: k.reden || '', nu_eur: nu === null ? null : r2(nu), resultaat_eur: res === null ? null : r2(res), resultaat_pct: res === null ? null : r2((res / n(k.bedrag_eur)) * 100) };
  }),
});

dash.calc('kansen_totaal', {
  title: 'Resultaat gepakte kansen',
  description: 'Opgeteld resultaat van al je gelogde dipaankopen.',
  inputs: ['kansen_tabel'],
  fn: (rijen) => {
    const ok = rijen.filter((r) => r.resultaat_eur !== null);
    return [{ aantal: rijen.length, resultaat: r2(ok.reduce((s, r) => s + r.resultaat_eur, 0)), ingelegd: r2(ok.reduce((s, r) => s + r.bedrag_eur, 0)) }];
  },
});

dash.calc('prognose', {
  title: 'Prognose € 1 miljoen',
  description: 'Rekenvoorbeeld vanaf je huidige stand met € 750 per maand en 10% rendement per jaar.',
  inputs: ['totaal'],
  fn: (totaal) => {
    if (!totaal.length) return [];
    const sim = window.pfSim(n(totaal[0].waarde), INLEG, RENDEMENT);
    return [{ maanden: sim.maanden, jaren: Math.round((sim.maanden / 12) * 10) / 10, doel_maand: window.pfMaand(totaal[0].datum, sim.maanden), eigen_geld: r2(sim.ingelegd), rendement: r2(sim.eind - sim.ingelegd) }];
  },
});

dash.calc('prognose_pad', {
  title: 'Prognose per jaar',
  description: 'Verwachte waarde en eigen inleg per jaar bij € 750 per maand en 10% per jaar.',
  inputs: ['totaal'],
  fn: (totaal) => {
    if (!totaal.length) return [];
    const sim = window.pfSim(n(totaal[0].waarde), INLEG, RENDEMENT);
    const d0 = new Date(totaal[0].datum);
    return sim.pad.map((p) => ({ jaar: r2(d0.getUTCFullYear() + (d0.getUTCMonth() + p.m) / 12), waarde: r2(p.waarde), inleg: r2(p.inleg) }));
  },
});

dash.calc('verdeling', {
  title: 'Verdeling per soort',
  description: 'Waarde en aandeel van losse aandelen, S&P 500-ETF, crypto en cash.',
  inputs: ['posities'],
  fn: (posities) => {
    const totaal = posities.reduce((s, p) => s + n(p.waarde_eur), 0);
    return VOLGORDE.map((c) => {
      const rij = posities.filter((p) => p.categorie === c);
      const w = rij.reduce((s, p) => s + n(p.waarde_eur), 0);
      return { categorie: c, waarde: r2(w), aandeel: r2(totaal ? (w / totaal) * 100 : 0), winst: r2(rij.reduce((s, p) => s + n(p.winst_eur), 0)) };
    }).filter((r) => r.waarde > 0);
  },
});

dash.calc('posities_tabel', {
  title: 'Posities met weging',
  description: 'Elke positie met haar gewicht binnen haar eigen groep (losse aandelen, ETF of crypto telt elk op tot 100%), en de weging bij De Belegger als hij die ook heeft.',
  inputs: ['posities', 'rabi'],
  fn: (posities, rabi) => {
    const groepTot = {};
    posities.forEach((p) => { groepTot[p.categorie] = (groepTot[p.categorie] || 0) + n(p.waarde_eur); });
    return posities.filter((p) => p.categorie !== 'Cash')
      .map((p) => {
        const r = rabi.find((x) => x.ticker === p.ticker);
        return { ticker: p.ticker, naam: p.naam, categorie: p.categorie, aantal: n(p.aantal), koers: n(p.koers), gak: n(p.gak), munt: p.munt, koers_vs_gak: n(p.gak) ? r2((n(p.koers) / n(p.gak) - 1) * 100) : null, kostprijs_eur: n(p.kostprijs_eur), waarde_eur: n(p.waarde_eur), weging: r2(groepTot[p.categorie] ? (n(p.waarde_eur) / groepTot[p.categorie]) * 100 : 0), winst_eur: n(p.winst_eur), winst_pct: n(p.winst_pct), rabi_weging: r ? n(r.weging) : null, rabi_gak: r ? n(r.gak) : null, rabi_munt: r ? r.munt : null };
      })
      .sort((a, b) => b.waarde_eur - a.waarde_eur);
  },
});

const KENMERK = {
  ANT: ['Technologie', 'VS'], NVDA: ['Technologie', 'VS'], IREN: ['Technologie', 'Australië'], MU: ['Technologie', 'VS'],
  NBIS: ['Technologie', 'Nederland'], AVGO: ['Technologie', 'VS'], META: ['Communicatie', 'VS'], MSFT: ['Technologie', 'VS'],
  MA: ['Financiën', 'VS'], PLTR: ['Technologie', 'VS'], SHOP: ['Technologie', 'Canada'], ASML: ['Technologie', 'Nederland'],
  GOOGL: ['Communicatie', 'VS'], AMD: ['Technologie', 'VS'], MRVL: ['Technologie', 'VS'],
  VUAA: ['Spreiding (S&P 500)', 'VS'], BTC: ['Crypto', 'Geen land'], ETH: ['Crypto', 'Geen land'], XRP: ['Crypto', 'Geen land'], CASH: ['Cash', 'Nederland'],
};

dash.calc('verdeling_detail', {
  title: 'Verdeling per soort, sector, valuta en land',
  description: 'Waarde en aandeel per groep. Sector en land per aandeel zijn vaste labels; onbekende tickers vallen onder Overig.',
  inputs: ['posities'],
  fn: (posities) => {
    const totaal = posities.reduce((s, p) => s + n(p.waarde_eur), 0);
    const groep = (dim, key) => {
      const m = new Map();
      for (const p of posities) {
        const g = key(p) || 'Overig';
        const cur = m.get(g) || { waarde: 0, winst: 0 };
        cur.waarde += n(p.waarde_eur); cur.winst += n(p.winst_eur);
        m.set(g, cur);
      }
      return [...m.entries()].map(([g, v]) => ({ id: dim + '-' + g, dimensie: dim, groep: g, waarde: r2(v.waarde), aandeel: r2(totaal ? (v.waarde / totaal) * 100 : 0), winst: r2(v.winst) }))
        .filter((r) => r.waarde > 0).sort((a, b) => b.waarde - a.waarde);
    };
    return [
      ...groep('Soort', (p) => p.categorie),
      ...groep('Sector', (p) => (KENMERK[p.ticker] || [])[0]),
      ...groep('Valuta', (p) => p.munt),
      ...groep('Land', (p) => (KENMERK[p.ticker] || [])[1]),
    ];
  },
});

dash.calc('rendement', {
  title: 'Rendement per periode',
  description: 'Jouw rendement per periode (gecorrigeerd voor wat je in die periode inlegde) naast de S&P 500 en de Nasdaq, uit de weekstanden. Sinds start: jouw winst op wat je betaalde, en wat de S&P 500 had gedaan met je inleg op dezelfde aankoopdagen.',
  inputs: ['weekstanden', 'totaal', 'sp_vergelijk', 'inleg_totaal'],
  fn: (weekstanden, totaal, sp, inleg) => {
    const rijen = [];
    const L = weekstanden.length ? weekstanden[weekstanden.length - 1] : null;
    const dag = 86400000;
    const perioden = [['1 week', 7], ['1 maand', 30], ['3 maanden', 91], ['Dit jaar', 'ytd'], ['1 jaar', 365]];
    for (const [naam, d] of perioden) {
      let jij = null, s = null, q = null;
      if (L) {
        const doel = d === 'ytd' ? L.datum.slice(0, 4) + '-01-01' : new Date(new Date(L.datum).getTime() - d * dag).toISOString().slice(0, 10);
        const kand = weekstanden.filter((w) => w.datum <= doel && w.datum < L.datum);
        const B = kand.length ? kand[kand.length - 1] : null;
        if (B) {
          const flow = n(L.kostprijs_eur) - n(B.kostprijs_eur);
          const basis = n(B.waarde_eur) + 0.5 * flow;
          jij = basis ? r2(((n(L.waarde_eur) - n(B.waarde_eur) - flow) / basis) * 100) : null;
          s = n(B.sp500) ? r2((n(L.sp500) / n(B.sp500) - 1) * 100) : null;
          q = n(B.nasdaq) ? r2((n(L.nasdaq) / n(B.nasdaq) - 1) * 100) : null;
        }
      }
      rijen.push({ periode: naam, jij, sp500: s, nasdaq: q });
    }
    const T = inleg.length ? n(inleg[0].totaal) : 0;
    rijen.push({
      periode: 'Sinds start',
      jij: totaal.length ? n(totaal[0].winst_pct) : null,
      sp500: sp.length && T ? r2(((n(sp[0].sp_waarde) - T) / T) * 100) : null,
      nasdaq: null,
    });
    rijen.forEach((r) => { r.verschil_sp = r.jij !== null && r.sp500 !== null ? r2(r.jij - r.sp500) : null; });
    return rijen;
  },
});

dash.calc('kern_satelliet', {
  title: 'S&P 500 tegenover losse aandelen (doel 50/50)',
  description: 'Verhouding tussen je S&P 500-ETF en je losse aandelen, zonder crypto en cash. Doel: 50/50. Bijleggen = wat er nog in VUAA moet om 50/50 te halen zonder iets te verkopen.',
  inputs: ['posities'],
  fn: (posities) => {
    const sp = posities.filter((p) => p.categorie === 'S&P 500 ETF').reduce((s, p) => s + n(p.waarde_eur), 0);
    const ls = posities.filter((p) => p.categorie === 'Aandelen').reduce((s, p) => s + n(p.waarde_eur), 0);
    const tot = sp + ls;
    if (!tot) return [];
    return [{ sp500_eur: r2(sp), aandelen_eur: r2(ls), sp500_pct: r2((sp / tot) * 100), aandelen_pct: r2((ls / tot) * 100), bijleggen_vuaa: r2(Math.max(0, ls - sp)) }];
  },
});

dash.calc('transactie_teller', {
  title: 'Teller transacties',
  description: 'Aantal aankopen en verkopen per periode, uit je transacties. Kosten zijn een schatting van ca. € 2 per order.',
  inputs: ['transacties'],
  fn: (tx) => {
    const nu = new Date();
    const ym = nu.toISOString().slice(0, 7);
    const vm = new Date(Date.UTC(nu.getUTCFullYear(), nu.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
    const jaar = String(nu.getUTCFullYear());
    const tel = (lijst, naam) => ({ periode: naam, aankopen: lijst.filter((t) => t.soort === 'koop').length, verkopen: lijst.filter((t) => t.soort === 'verkoop').length, totaal: lijst.length, kosten: r2(lijst.length * 2) });
    return [
      tel(tx.filter((t) => t.datum.slice(0, 7) === ym), 'Deze maand'),
      tel(tx.filter((t) => t.datum.slice(0, 7) === vm), 'Vorige maand'),
      tel(tx.filter((t) => t.datum.slice(0, 4) === jaar), 'Dit jaar'),
      tel(tx, 'Sinds start'),
    ];
  },
});

dash.calc('rabi_extra', {
  title: 'Bij De Belegger, niet bij jou',
  description: 'Posities van De Belegger die jij niet hebt, met zijn weging.',
  inputs: ['rabi', 'posities'],
  fn: (rabi, posities) => rabi.filter((r) => !posities.some((p) => p.ticker === r.ticker))
    .map((r) => ({ ticker: r.ticker, naam: r.naam, weging: n(r.weging), datum: r.datum }))
    .sort((a, b) => b.weging - a.weging),
});

dash.calc('week', {
  title: 'Verschil deze week',
  description: 'Je totale waarde nu tegenover de vorige weekstand.',
  inputs: ['totaal', 'weekstanden'],
  fn: (totaal, weekstanden) => {
    if (!totaal.length) return [];
    const nu = totaal[0].datum || '';
    const eerder = weekstanden.filter((w) => w.datum < nu);
    if (!eerder.length) return [{ verschil: 0, pct: 0, heeft_vorige: false, vorige_datum: null }];
    const v = eerder[eerder.length - 1];
    const vw = n(v.waarde_eur), w = n(totaal[0].waarde);
    return [{ verschil: r2(w - vw), pct: r2(vw ? ((w - vw) / vw) * 100 : 0), heeft_vorige: true, vorige_datum: v.datum }];
  },
});

dash.calc('momenten_tabel', {
  title: 'Komende momenten',
  description: 'Belangrijke data, met of jij of De Belegger het aandeel bezit.',
  inputs: ['momenten', 'posities', 'rabi'],
  fn: (momenten, posities, rabi) => momenten.map((m) => ({
    id: m.datum + '-' + (m.ticker || m.soort) + '-' + (m.tijd || ''),
    datum: m.datum, tijd: m.tijd || '', wat: m.wat, soort: m.soort, ticker: m.ticker || '',
    bevestigd: m.bevestigd !== 'nee',
    jij: !!m.ticker && posities.some((p) => p.ticker === m.ticker),
    rabi: !!m.ticker && rabi.some((r) => r.ticker === m.ticker),
  })).sort((a, b) => (a.datum + a.tijd).localeCompare(b.datum + b.tijd)),
});
