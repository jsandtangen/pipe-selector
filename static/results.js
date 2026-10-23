/* Presentation of API results. Engineering values and recommendations stay in the API. */
function formatTall(verdi, desimaler = 2) {
  if (verdi == null || !Number.isFinite(Number(verdi))) return '—';
  return Number(verdi).toLocaleString('nb-NO', {
    minimumFractionDigits: desimaler, maximumFractionDigits: desimaler,
  });
}

function rorNavn(ror) {
  return `DN${formatTall(ror.dn_od_mm, 0)} ${ror.sdr_navn}`;
}

function formatGrunnlag(verdi) {
  return Number(verdi).toLocaleString('nb-NO', {maximumFractionDigits: 10});
}

function resultatElement(tag, klasse, tekst) {
  const element = document.createElement(tag);
  if (klasse) element.className = klasse;
  if (tekst != null) element.textContent = tekst;
  return element;
}

function visResultat(data) {
  const resultat = data.resultat;
  const input = resultat.input;
  const container = document.getElementById('resultat');
  container.classList.remove('skjult');
  container.replaceChildren();

  const header = resultatElement('div', 'resultat-topp');
  const title = resultatElement('div');
  const heading = resultatElement('h2', '', 'Rørvalg');
  heading.id = 'resultat-tittel'; heading.tabIndex = -1;
  title.append(resultatElement('p', 'overlinje', 'Beslutningsoversikt'), heading);
  const links = resultatElement('nav', 'resultat-lenker');
  links.setAttribute('aria-label', 'I beregningsresultatet');
  const analysisLink = resultatElement('a', '', 'Til analyse ↓'); analysisLink.href = '#analyse-tittel';
  links.appendChild(analysisLink);
  if (resultat.godkjente.length) {
    const tableLink = resultatElement('a', '', 'Alle godkjente ↓'); tableLink.href = '#godkjente-tittel';
    links.appendChild(tableLink);
  }
  const context = resultatElement('p', 'resultat-kontekst', `${formatGrunnlag(input.qdim_l_s)} l/s  ·  ${formatGrunnlag(input.lengde_m)} m`);
  title.appendChild(context);
  header.appendChild(title); container.appendChild(header);

  const snapshot = resultatElement('dl', 'resultat-grunnlag');
  for (const [label, value] of [
    ['Vannmengde Qdim', `${formatGrunnlag(input.qdim_l_s)} l/s`],
    ['Ledningslengde', `${formatGrunnlag(input.lengde_m)} m`],
    ['SDR-klasser', input.tillatte_sdr.map(sdr => formatTall(sdr, Number.isInteger(sdr) ? 0 : 1)).join(' · ')],
  ]) {
    const item = resultatElement('div');
    item.append(resultatElement('dt', '', label), resultatElement('dd', '', value)); snapshot.appendChild(item);
  }

  const summary = resultatElement('p', 'resultat-sammendrag');
  for (const [count, label, klasse] of [
    [data.sammendrag.antall_beregnet, 'alternativer beregnet', ''],
    [data.sammendrag.antall_godkjent, 'godkjent', 'antall-godkjent'],
    [data.sammendrag.antall_underkjent, 'underkjent', 'antall-underkjent'],
  ]) {
    const item = resultatElement('span', klasse);
    item.append(resultatElement('strong', '', String(count)), document.createTextNode(` ${label}`)); summary.appendChild(item);
  }

  if (resultat.anbefalt) {
    container.appendChild(lagAnbefaling(resultat.anbefalt, resultat.anbefalingsbegrunnelse, input, resultat.rangering));
  } else {
    const empty = resultatElement('div', 'ingen-godkjente');
    empty.append(
      resultatElement('p', 'overlinje', 'Kravkontroll'),
      resultatElement('h3', '', 'Ingen rør oppfyller alle kravene'),
      resultatElement('p', '', 'Se avviksårsakene for de underkjente alternativene og kontroller prosjektets forutsetninger. Prisgrafen viser fortsatt alle beregnede alternativer.'),
    );
    container.appendChild(empty);
  }

  container.append(summary, links);
  const basis = resultatElement('details', 'rapportgrunnlag');
  basis.append(resultatElement('summary', '', 'Beregningsgrunnlag'), snapshot);
  container.appendChild(basis);

  if (resultat.godkjente.length) container.appendChild(lagGodkjentTabell(resultat));
  if (resultat.underkjente.length) {
    const rejected = resultatElement('div', 'underkjente');
    const details = resultatElement('details');
    details.open = !resultat.godkjente.length;
    const rejectedSummary = resultatElement('summary', '', 'Underkjente alternativer');
    rejectedSummary.appendChild(resultatElement('span', 'avvik-antall', String(resultat.underkjente.length)));
    details.append(rejectedSummary, resultatElement('p', 'info', 'Disse rørene oppfyller ikke alle prosjektkravene. Hvert avvik vises nedenfor.'));
    const list = resultatElement('ul', 'avvik-liste');
    for (const pipe of resultat.underkjente) {
      const item = resultatElement('li');
      item.append(resultatElement('strong', '', rorNavn(pipe)), resultatElement('p', '', pipe.avviksarsaker.join('; ')));
      list.appendChild(item);
    }
    details.appendChild(list); rejected.appendChild(details); container.appendChild(rejected);
  }
}

function lagAnbefaling(pipe, rationale, input, ranking) {
  const card = resultatElement('article', 'anbefaling-kort');
  card.setAttribute('aria-labelledby', 'anbefalt-tittel');
  const top = resultatElement('div', 'anbefaling-topp');
  const identity = resultatElement('div');
  const heading = resultatElement('h3', '', `DN ${formatTall(pipe.dn_od_mm, 0)} `);
  heading.id = 'anbefalt-tittel'; heading.appendChild(resultatElement('span', '', pipe.sdr_navn));
  identity.append(resultatElement('p', 'overlinje', 'Anbefalt rør'), heading,
    resultatElement('span', 'statusmerke', pipe.godkjent === false ? 'Se avvik i kravkontrollen' : '✓ Alle 6 krav oppfylt'));
  const ring = resultatElement('div', 'rortverrsnitt'); ring.setAttribute('aria-hidden', 'true');
  ring.appendChild(resultatElement('span'));
  const cost = resultatElement('div', 'anbefalt-pris');
  const price = resultatElement('div', 'prislinje');
  price.append(resultatElement('span', 'verdi', formatTall(pipe.pris_mnok)), resultatElement('span', 'enhet', 'MNOK'));
  cost.append(resultatElement('span', 'navn', 'Beregnet kostnad'), price);
  top.append(identity, ring); card.append(top, cost);

  const metrics = resultatElement('div', 'noekkeltall');
  for (const [label, value, unit, requirement] of [
    ['Vannhastighet', formatTall(pipe.vannhastighet_m_s, 3), 'm/s', `Min. ${formatGrunnlag(input.min_hastighet_m_s)} m/s`],
    ['Skjærspenning', formatTall(pipe.skjaerspenning_pa, 3), 'Pa', `Min. ${formatGrunnlag(input.min_skjaerspenning_pa)} Pa`],
    ['Totalt tap', formatTall(pipe.totalt_tap_m), 'm', `Maks. ${formatGrunnlag(input.maks_totalt_tap_m)} m`],
  ]) {
    const item = resultatElement('div');
    const number = resultatElement('div', 'verdi', `${value} `); number.appendChild(resultatElement('span', 'enhet', unit));
    item.append(resultatElement('div', 'navn', label), number, resultatElement('div', 'kravtekst', requirement)); metrics.appendChild(item);
  }
  card.appendChild(metrics);

  const reasoning = resultatElement('details', 'anbefaling-begrunnelse');
  const strategyLabels = {
    billigste_godkjent: 'Laveste kostnad blant godkjente rør',
    best_hydraulisk: 'Prioriterte hydrauliske marginer',
    balansert: 'Balansert mellom kostnad og hydraulikk',
    egendefinert_vekting: 'Prosjektets rangeringsvekter',
  };
  reasoning.append(resultatElement('summary', '', strategyLabels[ranking?.strategi] || 'Hvorfor dette røret?'),
    resultatElement('p', 'begrunnelse', rationale));
  card.appendChild(reasoning);

  const details = resultatElement('details', 'anbefaling-detaljer');
  details.appendChild(resultatElement('summary', '', 'Tekniske detaljer og ballast'));
  const groups = [
    ['Diameter og trykk', [
      ['Indre diameter', `${formatTall(pipe.indre_diameter_mm, 1)} mm`],
      ['Trykk fra totalt tap / tillatt (SDR)', `${formatTall(pipe.trykk_fra_totalt_tap_bar)} / ${formatTall(pipe.tillatt_trykk_bar)} bar`],
      ['Maks. utvendig diameter ved trykket', `${formatTall(pipe.maks_utvendig_diameter_mm, 0)} mm`],
    ]],
    ['Hydraulikk', [
      ['Friksjonstap', `${formatTall(pipe.friksjonstap_m)} m`],
      ['Singulærtap', `${formatTall(pipe.singulaertap_m)} m`],
      ['Reynolds-tall', formatTall(pipe.reynolds, 0)],
      ['Darcy friksjonsfaktor', formatTall(pipe.friksjonsfaktor, 5)],
    ]],
    ['Ballast og oppdrift', [
      ['Betongballast', `${formatTall(pipe.vekt_lodd_kg_m)} kg/m`],
      ['Oppdrift', `${formatTall(pipe.oppdrift_kg_m)} kg/m`],
      ['Netto oppdrift', `${formatTall(pipe.netto_oppdrift_kg_m)} kg/m`],
      ['Teoretisk PE-vekt', `${formatTall(pipe.vekt_pe_teoretisk_kg_m)} kg/m`],
      ['Avløpsvekt ved valgt fylling', `${formatTall(pipe.vekt_avlop_kg_m)} kg/m`],
    ]],
  ];
  for (const [title, values] of groups) {
    const group = resultatElement('div', 'detaljgruppe'); group.appendChild(resultatElement('h4', '', title));
    const list = resultatElement('dl', 'tekniske-detaljer');
    for (const [label, value] of values) {
      const item = resultatElement('div');
      item.append(resultatElement('dt', 'navn', label), resultatElement('dd', 'verdi', value)); list.appendChild(item);
    }
    group.appendChild(list); details.appendChild(group);
  }
  details.appendChild(resultatElement('p', 'info kostnadsmerknad', 'Kostnaden omfatter rør, ballast og oppgitt sjøleggekostnad. Statisk løftehøyde inngår ikke i totalt tap.'));
  card.appendChild(details); return card;
}

function lagGodkjentTabell(resultat) {
  const card = resultatElement('section', 'kort');
  card.setAttribute('aria-labelledby', 'godkjente-tittel');
  const header = resultatElement('div', 'kort-hode');
  const title = resultatElement('h3', '', 'Godkjente alternativer'); title.id = 'godkjente-tittel'; title.tabIndex = -1;
  header.append(title, resultatElement('span', 'antallmerke', String(resultat.godkjente.length))); card.appendChild(header);
  const help = resultatElement('p', 'info tabell-hjelp', 'Alle oppfyller kravene. Søk eller sorter for å se forskjellene.');
  help.id = 'tabell-hjelp'; card.appendChild(help);

  const tools = resultatElement('div', 'tabellverktoy');
  const searchField = resultatElement('div', 'tabellsok');
  const searchLabel = resultatElement('label', 'sr-only', 'Søk blant godkjente rør'); searchLabel.htmlFor = 'godkjente-sok';
  const search = resultatElement('input'); search.type = 'search'; search.id = 'godkjente-sok'; search.placeholder = 'Søk DN eller SDR …'; search.autocomplete = 'off';
  searchField.append(searchLabel, search);
  const sortField = resultatElement('div', 'tabellsort');
  const sortLabel = resultatElement('label', '', 'Sorter etter'); sortLabel.htmlFor = 'godkjente-sortering';
  const sort = resultatElement('select'); sort.id = 'godkjente-sortering';
  for (const [value, label] of [
    ['pris_mnok', 'Kostnad, lavest først'], ['dn_od_mm', 'Diameter, minst først'],
    ['vannhastighet_m_s', 'Hastighet, høyest først'], ['totalt_tap_m', 'Totalt tap, lavest først'],
    ['skjaerspenning_pa', 'Skjærspenning, høyest først'],
  ]) {
    const option = resultatElement('option', '', label); option.value = value; sort.appendChild(option);
  }
  sort.value = 'pris_mnok'; sortField.append(sortLabel, sort);
  tools.append(searchField, sortField); card.appendChild(tools);

  const table = resultatElement('table');
  table.appendChild(resultatElement('caption', 'sr-only', 'Godkjente rør med hydrauliske nøkkeltall og beregnet kostnad'));
  const head = resultatElement('thead'); const headers = resultatElement('tr');
  for (const [label, unit] of [
    ['Rør', ''], ['Indre diameter', 'mm'], ['Hastighet', 'm/s'], ['Totalt tap', 'm'],
    ['Skjærspenning', 'Pa'], ['Trykk / tillatt', 'bar'], ['Kostnad', 'MNOK'],
  ]) {
    const cell = resultatElement('th', '', label); cell.scope = 'col';
    if (unit) cell.appendChild(resultatElement('span', 'tabell-enhet', unit)); headers.appendChild(cell);
  }
  head.appendChild(headers); const body = resultatElement('tbody'); table.append(head, body);
  const scroll = resultatElement('div', 'tabell-omraade'); scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region'); scroll.setAttribute('aria-labelledby', title.id); scroll.setAttribute('aria-describedby', help.id);
  scroll.appendChild(table); card.appendChild(scroll);
  const mobileCards = resultatElement('div', 'alternativ-kortliste');
  mobileCards.setAttribute('aria-label', 'Godkjente alternativer som kort'); card.appendChild(mobileCards);
  const count = resultatElement('p', 'info tabell-antall'); count.setAttribute('role', 'status'); card.appendChild(count);

  function render() {
    const query = search.value.trim().toLocaleLowerCase('nb-NO').replace(/\s/g, '').replace(',', '.');
    const filtered = resultat.godkjente.filter(pipe => rorNavn(pipe).toLocaleLowerCase('nb-NO').replace(/\s/g, '').replace(',', '.').includes(query));
    const key = sort.value;
    const descending = key === 'vannhastighet_m_s' || key === 'skjaerspenning_pa';
    filtered.sort((a, b) => descending ? b[key] - a[key] : a[key] - b[key]);
    body.replaceChildren();
    mobileCards.replaceChildren();
    for (const pipe of filtered) {
      const recommended = resultat.anbefalt && pipe.dn_od_mm === resultat.anbefalt.dn_od_mm && pipe.sdr === resultat.anbefalt.sdr;
      const row = resultatElement('tr', recommended ? 'anbefalt-rad' : '');
      const name = resultatElement('th', '', rorNavn(pipe)); name.scope = 'row';
      if (recommended) name.appendChild(resultatElement('span', 'radmerke', 'Anbefalt')); row.appendChild(name);
      for (const value of [
        formatTall(pipe.indre_diameter_mm, 1), formatTall(pipe.vannhastighet_m_s, 3), formatTall(pipe.totalt_tap_m),
        formatTall(pipe.skjaerspenning_pa, 3), `${formatTall(pipe.trykk_fra_totalt_tap_bar)} / ${formatTall(pipe.tillatt_trykk_bar)}`, formatTall(pipe.pris_mnok),
      ]) row.appendChild(resultatElement('td', '', value));
      body.appendChild(row);

      const tile = resultatElement('article', `alternativ-kort${recommended ? ' er-anbefalt' : ''}`);
      const tileHeader = resultatElement('div', 'alternativ-korthode');
      const tileName = resultatElement('h4', '', rorNavn(pipe));
      const tilePrice = resultatElement('p', 'alternativ-pris', formatTall(pipe.pris_mnok));
      tilePrice.appendChild(resultatElement('span', '', ' MNOK'));
      tileHeader.append(tileName, tilePrice); tile.appendChild(tileHeader);
      if (recommended) tile.appendChild(resultatElement('span', 'radmerke', 'Anbefalt'));
      const values = resultatElement('dl', 'alternativ-verdier');
      for (const [label, value, unit] of [
        ['Hastighet', formatTall(pipe.vannhastighet_m_s, 3), 'm/s'],
        ['Skjærspenning', formatTall(pipe.skjaerspenning_pa, 3), 'Pa'],
        ['Totalt tap', formatTall(pipe.totalt_tap_m), 'm'],
      ]) {
        const item = resultatElement('div');
        const number = resultatElement('dd', '', value); number.appendChild(resultatElement('span', '', ` ${unit}`));
        item.append(resultatElement('dt', '', label), number); values.appendChild(item);
      }
      tile.appendChild(values);
      const more = resultatElement('details', 'alternativ-detaljer');
      more.appendChild(resultatElement('summary', '', 'Diameter, trykk og ballast'));
      const specification = resultatElement('dl');
      for (const [name, value] of [
        ['Indre diameter', `${formatTall(pipe.indre_diameter_mm, 1)} mm`],
        ['Trykk / tillatt', `${formatTall(pipe.trykk_fra_totalt_tap_bar)} / ${formatTall(pipe.tillatt_trykk_bar)} bar`],
        ['Betongballast', `${formatTall(pipe.vekt_lodd_kg_m)} kg/m`],
      ]) {
        const pair = resultatElement('div'); pair.append(resultatElement('dt', '', name), resultatElement('dd', '', value)); specification.appendChild(pair);
      }
      more.appendChild(specification); tile.appendChild(more); mobileCards.appendChild(tile);
    }
    if (!filtered.length) {
      const row = resultatElement('tr'); const cell = resultatElement('td', 'tabell-tom', 'Ingen rør samsvarer med søket. Prøv et DN- eller SDR-nummer.');
      cell.colSpan = 7; row.appendChild(cell); body.appendChild(row);
      mobileCards.appendChild(resultatElement('p', 'tabell-tom', 'Ingen rør samsvarer med søket.'));
    }
    count.textContent = `Viser ${filtered.length} av ${resultat.godkjente.length} godkjente rør`;
  }
  search.addEventListener('input', render); sort.addEventListener('change', render); render(); return card;
}
