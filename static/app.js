/* Form orchestration only. Calculation, acceptance and ranking belong to the API. */
const API = '';
const STANDARDVERDI_GRUPPER = [
  { tittel: 'Kravgrenser', felt: [
    { navn: 'maks_totalt_tap_m', tittel: 'Maks. totalt tap', enhet: 'm', positiv: true },
    { navn: 'min_hastighet_m_s', tittel: 'Min. vannhastighet', enhet: 'm/s' },
    { navn: 'min_skjaerspenning_pa', tittel: 'Min. skjærspenning', enhet: 'Pa' },
  ] },
  { tittel: 'Hydraulikk og materiale', felt: [
    { navn: 'ruhet_mm', tittel: 'Absolutt ruhet', enhet: 'mm' },
    { navn: 'kinematisk_viskositet_m2_s', tittel: 'Kinematisk viskositet', enhet: 'm²/s', positiv: true },
    { navn: 'sum_singulaertapskoeffisienter', tittel: 'Sum singulærtapskoeffisienter', enhet: 'Tk' },
    { navn: 'dimensjonerende_ringspenning_mpa', tittel: 'Materialspenning σ (trykklasse)', enhet: 'MPa', positiv: true },
  ] },
  { tittel: 'Kostnader og landlengde', hjelp: 'Hele ledningslengden regnes som sjølagt. Landlengde gir en egen rørkostnad.', felt: [
    { navn: 'pris_ror_kr_per_kg', tittel: 'Rørpris', enhet: 'kr/kg' },
    { navn: 'pris_lodd_kr_per_kg', tittel: 'Loddpris', enhet: 'kr/kg' },
    { navn: 'pris_legging_sjo_kr_per_kg', tittel: 'Leggekostnad sjø', enhet: 'kr/kg' },
    { navn: 'lengde_land_m', tittel: 'Lengde på land', enhet: 'm' },
  ] },
];
const STANDARDVERDI_FELT = STANDARDVERDI_GRUPPER.flatMap(gruppe => gruppe.felt);
const STRATEGI_HJELP = {
  billigste_godkjent: 'Anbefaler røret med lavest kostnad blant de godkjente.',
  best_hydraulisk: 'Anbefaler etter din prioritering av hydrauliske marginer.',
  balansert: 'Vekter pris 50 %, hastighet 25 % og skjærspenning 25 % blant de godkjente.',
  egendefinert_vekting: 'Vekt pris, hastighet og skjærspenning etter prosjektets prioriteringer.',
};
let standardverdier = {};
let grunnlagKlart = false;
let beregner = false;
let eksportererRapport = false;
let sistBeregnetPayload = null;

async function lesApiSvar(response) {
  let data;
  try { data = await response.json(); }
  catch { throw new Error('Serveren ga et uventet svar. Prøv igjen.'); }
  if (!response.ok) {
    if (typeof data.detail === 'string') throw new Error(data.detail);
    if (Array.isArray(data.detail)) {
      const felt = data.detail.map(feil => {
        const navn = feil.loc?.at(-1);
        return STANDARDVERDI_FELT.find(f => f.navn === navn)?.tittel || {
          qdim_l_s: 'Dimensjonerende vannmengde', lengde_m: 'Ledningslengde', tillatte_sdr: 'SDR-klasser',
          hydraulisk_prioritet: 'Hydraulisk prioritet', vekter: 'Vekter',
        }[navn] || 'Rangeringsvalg';
      });
      throw new Error(`Kontroller ${[...new Set(felt)].join(', ').toLocaleLowerCase('nb-NO')}. Bruk gyldige verdier og prøv igjen.`);
    }
    throw new Error('Forespørselen kunne ikke fullføres. Prøv igjen.');
  }
  return data;
}

async function lastInnGrunnlag() {
  const retry = document.getElementById('grunnlag-proev');
  retry.disabled = true;
  document.getElementById('skjema').setAttribute('aria-busy', 'true');
  skjulFeil();
  try {
    const [defaults, katalog] = await Promise.all([
      fetch(`${API}/api/defaults`).then(lesApiSvar),
      fetch(`${API}/api/pipe-catalog/options`).then(lesApiSvar),
    ]);
    if (!defaults.standardverdier || !STANDARDVERDI_FELT.every(f => Number.isFinite(defaults.standardverdier[f.navn])) ||
        !Array.isArray(katalog.tilgjengelige_sdr) || !katalog.tilgjengelige_sdr.length ||
        !katalog.tilgjengelige_sdr.every(sdr => Number.isFinite(sdr) && sdr > 0)) {
      throw new Error('Beregningsgrunnlaget er ufullstendig.');
    }
    standardverdier = defaults.standardverdier;
    tegnStandardverdiFelt();
    tegnSdrListe(katalog.tilgjengelige_sdr);
    grunnlagKlart = true;
    document.getElementById('beregn-knapp').disabled = false;
    document.getElementById('standard-tilbakestill').disabled = false;
    document.getElementById('beregn-status').textContent = 'Klar til å vurdere prosjektets røralternativer.';
    document.getElementById('katalog-status').textContent = `${katalog.tilgjengelige_sdr.length} SDR-klasser tilgjengelig i katalogen`;
    document.getElementById('katalog-status').dataset.status = 'klar';
    retry.hidden = true;
  } catch (feil) {
    visFeil(`Beregningsgrunnlaget kunne ikke lastes. ${feil.message}`);
    document.getElementById('beregn-status').textContent = 'Last grunnlaget på nytt for å beregne.';
    document.getElementById('katalog-status').textContent = 'Rørkatalogen er ikke tilgjengelig';
    document.getElementById('katalog-status').dataset.status = 'feil';
    retry.hidden = false;
  } finally {
    retry.disabled = false;
    document.getElementById('skjema').setAttribute('aria-busy', 'false');
  }
}

function tegnStandardverdiFelt() {
  const container = document.getElementById('standardverdi-felt');
  container.replaceChildren();
  for (const gruppe of STANDARDVERDI_GRUPPER) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = gruppe.tittel;
    fieldset.appendChild(legend);
    if (gruppe.hjelp) {
      const help = document.createElement('p'); help.className = 'felthjelp'; help.textContent = gruppe.hjelp;
      fieldset.appendChild(help);
    }
    for (const {navn, tittel, enhet, positiv} of gruppe.felt) {
      const div = document.createElement('div'); div.className = 'felt';
      const label = document.createElement('label'); label.htmlFor = `std-${navn}`; label.textContent = tittel;
      const unit = document.createElement('div'); unit.className = 'input-enhet';
      const input = document.createElement('input');
      input.type = 'number'; input.step = 'any'; input.min = '0'; input.required = true;
      input.id = `std-${navn}`; input.dataset.felt = navn; input.dataset.positiv = String(!!positiv);
      input.value = standardverdier[navn]; input.setAttribute('aria-describedby', `${input.id}-enhet`);
      const span = document.createElement('span'); span.id = `${input.id}-enhet`; span.textContent = enhet;
      unit.append(input, span); div.append(label, unit); fieldset.appendChild(div);
    }
    container.appendChild(fieldset);
  }
}

function tegnSdrListe(sdrKlasser) {
  const container = document.getElementById('sdr-liste'); container.replaceChildren();
  const forhaandsvalgt = new Set([13.6, 17]); // Existing UI convenience, never an API default.
  for (const sdr of [...sdrKlasser].sort((a, b) => a - b)) {
    const option = document.createElement('span'); option.className = 'sdr-valg';
    const input = document.createElement('input'); input.type = 'checkbox'; input.className = 'sdr-checkbox';
    input.id = `sdr-${sdr}`; input.value = sdr; input.checked = forhaandsvalgt.has(sdr);
    const label = document.createElement('label'); label.htmlFor = input.id; label.textContent = `SDR ${formatTall(sdr, Number.isInteger(sdr) ? 0 : 1)}`;
    option.append(input, label); container.appendChild(option);
  }
}

function oppdaterStrategi() {
  const strategi = document.getElementById('strategi').value;
  const hydraulic = document.getElementById('best-hydraulisk-felt');
  const custom = document.getElementById('egendefinert-vekting-felt');
  hydraulic.classList.toggle('skjult', strategi !== 'best_hydraulisk');
  custom.classList.toggle('skjult', strategi !== 'egendefinert_vekting');
  custom.querySelectorAll('input').forEach(el => { el.disabled = strategi !== 'egendefinert_vekting'; });
  hydraulic.querySelectorAll('.prioritet-rad').forEach(row => {
    const priority = row.querySelector('.hydraulisk-prioritet');
    priority.disabled = strategi !== 'best_hydraulisk' || !row.querySelector('.hydraulisk-valg').checked;
    priority.required = !priority.disabled;
  });
  document.getElementById('strategi-hjelp').textContent = STRATEGI_HJELP[strategi];
}

function hentValgteSdr() {
  return Array.from(document.querySelectorAll('.sdr-checkbox:checked'), el => Number(el.value));
}
function hentHydrauliskPrioritet() {
  return Array.from(document.querySelectorAll('.hydraulisk-valg:checked'), el => ({
    mal: el.value, prioritet: Number(el.closest('.prioritet-rad').querySelector('.hydraulisk-prioritet').value),
  })).sort((a, b) => a.prioritet - b.prioritet).map(item => item.mal);
}
function byggInput() {
  const input = {
    qdim_l_s: parseFloat(document.getElementById('qdim').value),
    lengde_m: parseFloat(document.getElementById('lengde').value),
    tillatte_sdr: hentValgteSdr(),
  };
  document.querySelectorAll('#standardverdi-felt input[data-felt]').forEach(el => { input[el.dataset.felt] = parseFloat(el.value); });
  return input;
}
function byggRangering() {
  const strategi = document.getElementById('strategi').value;
  const rangering = {strategi};
  if (strategi === 'best_hydraulisk') rangering.hydraulisk_prioritet = hentHydrauliskPrioritet();
  if (strategi === 'egendefinert_vekting') rangering.vekter = {
    pris: parseFloat(document.getElementById('vekt-pris').value),
    hastighet: parseFloat(document.getElementById('vekt-hastighet').value),
    skjaerspenning: parseFloat(document.getElementById('vekt-skjaer').value),
  };
  return rangering;
}

function visFeil(melding, focus) {
  const boks = document.getElementById('feil-boks');
  boks.textContent = melding; boks.classList.remove('skjult');
  if (focus) {
    const details = focus.closest('details'); if (details) details.open = true;
    focus.focus(); focus.scrollIntoView({block: 'nearest'});
  } else { boks.focus({preventScroll: true}); boks.scrollIntoView({block: 'nearest'}); }
}
function skjulFeil() { document.getElementById('feil-boks').classList.add('skjult'); }

function oppdaterEndringer() {
  let antall = 0;
  document.querySelectorAll('#standardverdi-felt input[data-felt]').forEach(el => {
    const changed = parseFloat(el.value) !== standardverdier[el.dataset.felt];
    el.closest('.felt').classList.toggle('endret', changed); if (changed) antall++;
  });
  const badge = document.getElementById('endret-antall');
  badge.hidden = !antall; badge.textContent = `${antall} endret`;
  const stale = !!sistBeregnetPayload && JSON.stringify({input: byggInput(), rangering: byggRangering()}) !== JSON.stringify(sistBeregnetPayload);
  document.getElementById('utdatert').hidden = !stale;
  document.getElementById('resultat').classList.toggle('foreldet', stale);
  const button = document.getElementById('beregn-knapp');
  if (!beregner) button.innerHTML = `<span>${sistBeregnetPayload ? 'Oppdater beregning' : 'Beregn alternativer'}</span><span aria-hidden="true">${sistBeregnetPayload ? '↻' : '→'}</span>`;
}

function validerProsjekt() {
  if (!hentValgteSdr().length) { visFeil('Velg minst én SDR-klasse som skal vurderes.', document.querySelector('.sdr-checkbox')); return false; }
  if (document.getElementById('strategi').value === 'best_hydraulisk' && !hentHydrauliskPrioritet().length) {
    visFeil('Velg minst ett hydraulisk mål og angi prioriteten.', document.getElementById('hydraulisk-tap')); return false;
  }
  if (document.getElementById('strategi').value === 'egendefinert_vekting') {
    const ugyldig = Array.from(document.querySelectorAll('#egendefinert-vekting-felt input')).find(el => !(parseFloat(el.value) > 0));
    if (ugyldig) { visFeil('Alle vekter må være større enn null.', ugyldig); return false; }
  }
  for (const el of document.querySelectorAll('#standardverdi-felt input[data-felt]')) {
    if (el.dataset.positiv === 'true' && !(parseFloat(el.value) > 0)) {
      const label = STANDARDVERDI_FELT.find(f => f.navn === el.dataset.felt).tittel;
      visFeil(`${label} må være større enn null.`, el); return false;
    }
  }
  return true;
}

async function beregnProsjekt(event) {
  event.preventDefault();
  if (!grunnlagKlart || beregner || eksportererRapport) return;
  skjulFeil();
  if (!validerProsjekt()) return;
  const payload = {input: byggInput(), rangering: byggRangering()};
  const knapp = document.getElementById('beregn-knapp');
  beregner = true; knapp.disabled = true; knapp.innerHTML = '<span class="spinner" aria-hidden="true"></span> Beregner …';
  document.getElementById('beregn-status').textContent = 'Vurderer røralternativer mot prosjektets krav …';
  document.getElementById('beregning-laster').hidden = false;
  document.getElementById('resultat').setAttribute('aria-busy', 'true');
  document.getElementById('resultat').inert = true;
  document.querySelector('#utdatert button').disabled = true;
  try {
    const data = await fetch(`${API}/api/calculations`, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload),
    }).then(lesApiSvar);
    rensGrafer(document.getElementById('resultat'));
    document.getElementById('resultat').inert = false;
    visResultat(data);
    sistBeregnetPayload = payload;
    document.getElementById('tomtilstand').hidden = true;
    document.getElementById('steg-resultat').classList.add('aktiv');
    document.getElementById('steg-analyse').classList.remove('aktiv');
    oppdaterEndringer();
    const heading = document.getElementById('resultat-tittel');
    heading.focus({preventScroll: true}); heading.scrollIntoView({block: 'start'});
    await lagAnalyseOmraade(payload, data.resultat);
    document.getElementById('beregn-status').textContent = `${data.sammendrag.antall_beregnet} alternativer beregnet · ${data.sammendrag.antall_godkjent} godkjent.`;
  } catch (feil) {
    visFeil(`Beregningen kunne ikke fullføres. ${feil.message}`);
    document.getElementById('beregn-status').textContent = 'Kontroller grunnlaget og prøv igjen.';
  } finally {
    beregner = false; knapp.disabled = false;
    document.getElementById('beregning-laster').hidden = true;
    document.getElementById('resultat').setAttribute('aria-busy', 'false');
    document.getElementById('resultat').inert = false;
    document.querySelector('#utdatert button').disabled = false;
    oppdaterEndringer();
  }
}

async function lastNedRapport(payload, knapp, status, format = 'pdf') {
  if (eksportererRapport) return;
  if (beregner) { status.textContent = 'Vent til beregningen er ferdig før du laster ned rapporten.'; return; }
  const formater = {
    pdf: {endpoint: '/api/calculations/report', navn: 'pipeselector-rapport.pdf', melding: 'PDF-rapporten er lastet ned.'},
    mobile: {endpoint: '/api/calculations/report/mobile', navn: 'pipeselector-mobilrapport.pdf', melding: 'Mobilrapporten er lastet ned.'},
    docx: {endpoint: '/api/calculations/report/docx', navn: 'pipeselector-rapport.docx', melding: 'Den redigerbare Word-rapporten er lastet ned.'},
  };
  const valg = formater[format] || formater.pdf;
  const innhold = Array.from(knapp.childNodes || knapp.children || []);
  const opprinneligTekst = knapp.textContent || 'Last ned rapport';
  eksportererRapport = true;
  const beregnKnapp = document.getElementById('beregn-knapp');
  beregnKnapp.disabled = true;
  document.querySelector('#utdatert button').disabled = true;
  knapp.disabled = true; knapp.textContent = 'Lager rapport …';
  status.className = 'rapport-status info'; status.textContent = 'Klargjør grafer og beregningsgrunnlag …';
  try {
    // Mobilrapporten tegner smale figurer fra serverens samme kurvedata.
    const body = format === 'mobile' ? payload : {...payload, grafer: await eksporterGrafer()};
    const resp = await fetch(`${API}${valg.endpoint}`, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
    });
    if (!resp.ok) await lesApiSvar(resp);
    const url = URL.createObjectURL(await resp.blob());
    const link = document.createElement('a'); link.href = url; link.download = valg.navn;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = valg.melding;
  } catch (feil) { status.className = 'rapport-status feilmelding'; status.textContent = `Rapporten kunne ikke lastes ned. ${feil.message} Prøv igjen.`; }
  finally {
    eksportererRapport = false; knapp.disabled = false;
    if (innhold.length) knapp.replaceChildren(...innhold); else knapp.textContent = opprinneligTekst;
    beregnKnapp.disabled = !grunnlagKlart || beregner;
    document.querySelector('#utdatert button').disabled = beregner;
  }
}

document.getElementById('skjema').addEventListener('submit', beregnProsjekt);
document.getElementById('skjema').addEventListener('input', oppdaterEndringer);
document.getElementById('skjema').addEventListener('change', () => { oppdaterStrategi(); oppdaterEndringer(); });
// Open collapsed assumptions before native validation tries to focus an invalid input.
document.getElementById('skjema').addEventListener('invalid', event => {
  const details = event.target.closest('details'); if (details) details.open = true;
}, true);
document.getElementById('standard-tilbakestill').addEventListener('click', () => {
  document.querySelectorAll('#standardverdi-felt input[data-felt]').forEach(el => { el.value = standardverdier[el.dataset.felt]; });
  oppdaterEndringer();
});
document.getElementById('grunnlag-proev').addEventListener('click', lastInnGrunnlag);
const grunnlagDialog = document.getElementById('grunnlag-dialog');
document.getElementById('grunnlag-aapne').addEventListener('click', () => grunnlagDialog.showModal());
document.getElementById('grunnlag-lukk').addEventListener('click', () => grunnlagDialog.close());
grunnlagDialog.addEventListener('click', event => { if (event.target === grunnlagDialog) grunnlagDialog.close(); });
lastInnGrunnlag();
