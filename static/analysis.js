/* One analysis workspace. Specifications remain available for lazy rendering/export. */
async function lagAnalyseOmraade(payload, resultat) {
  const root = grafElement('section', 'analyse');
  root.setAttribute('aria-labelledby', 'analyse-tittel');
  const intro = grafElement('div', 'analyse-introduksjon');
  const heading = grafElement('div');
  heading.append(grafElement('p', 'overlinje', 'Analyse'), grafElement('h3', '', 'Utforsk alternativene'));
  heading.lastElementChild.id = 'analyse-tittel';
  intro.append(heading, grafElement('p', 'info', 'Sammenlign kostnad og hydraulikk. Inspiser rørene og utforsk referansepunktene.'));
  root.appendChild(intro);
  const resultArea=document.getElementById('resultat');
  resultArea.insertBefore(root,resultArea.querySelector('.kort, .underkjente'));

  const selection = grafElement('details', 'analyse-utvalg');
  const selectionSummary = grafElement('summary', '', 'Velg rør til sammenligning');
  selection.open = true;
  const form = grafElement('form', 'grafvalg');
  const fieldset = document.createElement('fieldset');
  fieldset.appendChild(grafElement('legend', '', 'Godkjente rør'));
  const selectionHelp = grafElement('p', 'info', resultat.anbefalt
    ? 'Anbefalt rør er forhåndsvalgt. Velg flere alternativer og plott utvalget for å sammenligne.'
    : 'Velg ett eller flere godkjente rør og plott utvalget for å sammenligne.');
  selectionHelp.id = 'analyse-utvalg-hjelp';
  fieldset.setAttribute('aria-describedby', selectionHelp.id);
  fieldset.appendChild(selectionHelp);
  const options = grafElement('div', 'analyse-utvalgsliste');
  const checkboxes = resultat.godkjente.map((pipe, index) => {
    const label = grafElement('label');
    const input = document.createElement('input'); input.type = 'checkbox'; input.value = String(index);
    const recommended = resultat.anbefalt && pipe.dn_od_mm === resultat.anbefalt.dn_od_mm && pipe.sdr === resultat.anbefalt.sdr;
    input.checked = Boolean(recommended);
    label.append(input, document.createTextNode(rorNavn(pipe) + (recommended ? ' · Anbefalt' : ''))); options.appendChild(label);
    return input;
  });
  fieldset.appendChild(options);
  const references = grafElement('div', 'analyse-referansevalg');
  references.setAttribute('role', 'group');
  references.setAttribute('aria-label', 'Referansevannføringer');
  const referenceInputs = resultat.input.referansevannforinger_l_s.map((value, index) => {
    const label = grafElement('label', '', `Referanse ${index + 1} (l/s)`);
    const input = document.createElement('input');
    input.type = 'number'; input.step = 'any'; input.min = '0'; input.required = true;
    input.value = String(value);
    label.appendChild(input); references.appendChild(label);
    return input;
  });
  fieldset.appendChild(references);
  const selectionActions = grafElement('div', 'grafvalg-handlinger');
  const plot = grafElement('button', '', 'Plott valgte rør'); plot.type = 'submit'; plot.disabled = true;
  const count = grafElement('span', 'info'); count.setAttribute('role', 'status');
  selectionActions.append(plot, count); form.append(fieldset, selectionActions);
  selection.append(selectionSummary, form);
  if (checkboxes.length) root.appendChild(selection);
  else root.appendChild(grafElement('p', 'info analyse-tom', 'Ingen rør oppfyller alle kravene. Prisgrafen viser alle beregnede alternativer; se avviksårsakene for å vurdere prosjektgrunnlaget.'));

  const report = grafElement('section', 'rapport-panel analyse-rapport'); report.hidden = true;
  report.id = 'rapport-eksport';
  report.setAttribute('aria-label', 'Last ned sammenligningen');
  const reportText = grafElement('div');
  reportText.append(grafElement('p', 'overlinje', 'Dokumentasjon'), grafElement('h3', '', 'Ta resultatet videre'),
    grafElement('p', '', 'Samme beregningsgrunnlag. Velg formatet du trenger.'));
  const reportOptions = grafElement('div', 'rapport-formater');
  const exportButtons = new Map();
  for (const [key, title, description, format] of [
    ['mobile', 'Mobilrapport', 'Tilpasset telefonen', 'PDF'],
    ['pdf', 'Full rapport', 'Alle data og grafvisninger', 'PDF'],
    ['docx', 'Redigerbar Word-rapport', 'For videre prosjektering', 'DOCX'],
  ]) {
    const b = grafElement('button', 'rapport-format'); b.type = 'button'; b.dataset.format = key;
    b.setAttribute('aria-label', key === 'docx' ? 'Last ned redigerbar Word-rapport (.docx)' : `Last ned ${title.toLocaleLowerCase('nb-NO')} (.pdf)`);
    const content = grafElement('span', 'rapport-format-tekst');
    content.append(grafElement('strong', '', title), grafElement('span', '', description));
    b.append(grafElement('span', 'formatmerke', format), content, grafElement('span', 'eksportpil', '↓'));
    reportOptions.appendChild(b); exportButtons.set(key, b);
  }
  const reportStatus = grafElement('span', 'rapport-status'); reportStatus.setAttribute('role', 'status');
  report.append(reportText, reportOptions, reportStatus); resultArea.appendChild(report);

  const workspace = grafElement('div', 'analyse-arbeidsflate');
  const nav = grafElement('div', 'analyse-navigasjon');
  const tabs = grafElement('div', 'analyse-faner'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Analysevisning');
  const view = grafElement('div', 'analyse-viewport'); view.id = 'analyse-visning'; view.setAttribute('role', 'tabpanel'); view.tabIndex = 0;
  const single = grafElement('div', 'analyse-enkelvalg'); single.hidden = true;
  const singleLabel = grafElement('label', '', 'Vis rør'); singleLabel.htmlFor = 'analyse-enkeltror';
  const singleSelect = document.createElement('select'); singleSelect.id = 'analyse-enkeltror'; single.append(singleLabel, singleSelect);
  const error = grafElement('p', 'feilmelding'); error.hidden = true; error.setAttribute('role', 'alert');
  const loading = grafElement('p', 'analyse-lastestatus info'); loading.hidden = true; loading.setAttribute('role', 'status');
  const retry = grafElement('button', 'grafknapp analyse-proev-igjen', 'Prøv igjen'); retry.type = 'button'; retry.hidden = true;
  nav.append(tabs, single); workspace.append(nav, loading, view, error, retry); root.appendChild(workspace);
  const reportLink = grafElement('a', 'analyse-rapportlenke', 'Utvalget er klart · Last ned rapport ↓');
  reportLink.href = '#rapport-eksport'; reportLink.hidden = true; root.appendChild(reportLink);
  const tabNames = [['pris','Pris'],['samlet','Sammenligning'],['enkel','Enkeltrør']];
  const tabButtons = new Map();
  const entries = new Map();
  let priceSpec = null;
  let curveSpecs = [];
  let active = 'pris';
  let requestVersion = 0;
  let plottedSelection = [];
  let plottedInput = resultat.input;
  let priceReady = false;
  let comparisonReady = false;
  let plotting = false;
  let retryAction = null;

  function selectedPipes() {
    return checkboxes.filter(cb => cb.checked).map(cb => {
      const r = resultat.godkjente[Number(cb.value)];
      return {dn_od_mm:r.dn_od_mm, sdr:r.sdr};
    });
  }
  async function fetchSpecs(body) {
    const response = await fetch(`${API}/api/calculations/interactive-plots`, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
    });
    let data;
    try { data = await response.json(); }
    catch (_) { throw new Error('Serveren returnerte ikke gyldige grafdata. Prøv igjen.'); }
    if (!response.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : 'Grafdata kunne ikke lastes.');
    if (!Array.isArray(data?.grafer) || !data.grafer.length || data.grafer.some(spec => !spec?.id || !spec.layout || !Array.isArray(spec.data))) {
      throw new Error('Grafdataene er ufullstendige. Prøv igjen.');
    }
    return data.grafer;
  }
  function showError(message, action) {
    error.textContent = message; error.hidden = false;
    retryAction = action || null; retry.hidden = !retryAction;
  }
  function clearError() {
    error.hidden = true; retry.hidden = true; retryAction = null;
  }
  function updateSelection() {
    const selected = selectedPipes();
    plot.disabled = plotting || !selected.length || !priceReady;
    count.textContent = selected.length ? `${selected.length} rør valgt` : 'Velg minst ett rør for å sammenligne.';
  }
  function updateReport() { report.hidden = !(priceReady && comparisonReady); reportLink.hidden = report.hidden; }
  function setLoading(message) {
    loading.textContent = message || ''; loading.hidden = !message;
    view.setAttribute('aria-busy', String(Boolean(message)));
  }
  function register() {
    if (!root.isConnected) return;
    registrerAnalyseGrafer([...(priceSpec ? [priceSpec] : []),...curveSpecs], {...payload,input:plottedInput,valgte_ror:plottedSelection});
    tabButtons.get('samlet').disabled = !curveSpecs.length;
    tabButtons.get('enkel').disabled = !curveSpecs.length;
  }
  function addEntry(spec, body) {
    const host = grafElement('div', 'analyse-grafpanel'); host.hidden = true;
    view.appendChild(host); entries.set(spec.id,{spec,body,host,graph:null,pending:null});
  }
  async function show(category) {
    const version = ++requestVersion;
    active = category;
    const id = category === 'enkel' ? singleSelect.value : category;
    const entry = entries.get(id);
    if (!entry) return;
    clearError();
    single.hidden = category !== 'enkel';
    tabButtons.forEach((b,key) => {b.setAttribute('aria-selected',String(key===category)); b.tabIndex = key===category ? 0 : -1;});
    view.setAttribute('aria-labelledby', 'analyse-fane-'+category);
    entries.forEach(e => {e.host.hidden = e!==entry;});
    setLoading(category === 'pris' ? 'Viser prisgraf …' : 'Viser ledningskarakteristikk …');
    try {
      if (!entry.pending) {
        rensGrafer(entry.host); entry.host.replaceChildren();
        entry.pending = tegnInteraktivGraf(entry.spec,entry.host,entry.body).then(graph => {entry.graph=graph;return graph;}).catch(e => {entry.pending=null;throw e;});
      }
      await entry.pending;
      if (!root.isConnected) { rensGrafer(entry.host); return false; }
      if (version !== requestVersion) return;
      await entry.graph._pipeResize();
      if (version !== requestVersion || !root.isConnected || entries.get(id) !== entry) return false;
      if (category === 'pris') priceReady = true;
      if (category === 'samlet') {
        comparisonReady = true; selection.open = false;
        selectionSummary.textContent = `${plottedSelection.length} rør i sammenligningen · Endre utvalg`;
        document.getElementById('steg-analyse')?.classList.add('aktiv');
      }
      updateSelection(); updateReport();
      return true;
    } catch (e) {
      if(version===requestVersion) {
        if (category === 'pris') priceReady = false;
        if (category === 'samlet') comparisonReady = false;
        updateSelection(); updateReport();
        showError('Grafen kunne ikke vises: '+e.message, () => show(category));
      }
      return false;
    }
    finally {if(version===requestVersion)setLoading('');}
  }
  tabNames.forEach(([key,label]) => {
    const b = grafElement('button', '', label); b.type='button'; b.id='analyse-fane-'+key;
    b.setAttribute('role','tab'); b.setAttribute('aria-controls',view.id); b.setAttribute('aria-selected',String(key==='pris')); b.tabIndex=key==='pris'?0:-1;
    b.disabled=key!=='pris'; b.addEventListener('click',()=>show(key));
    b.addEventListener('keydown',event => {
      if (!['ArrowRight','ArrowLeft','Home','End'].includes(event.key)) return;
      event.preventDefault(); const enabled=[...tabButtons.values()].filter(t=>!t.disabled); const i=enabled.indexOf(b);
      const next=event.key==='Home'?enabled[0]:event.key==='End'?enabled.at(-1):enabled[(i+(event.key==='ArrowRight'?1:-1)+enabled.length)%enabled.length];
      next.focus(); const target=[...tabButtons].find(([,value])=>value===next)[0]; show(target);
    }); tabs.appendChild(b); tabButtons.set(key,b);
  });
  singleSelect.addEventListener('change',()=>show('enkel'));
  function clearCurves() {
    [...entries].filter(([id])=>id!=='pris').forEach(([id,e])=>{rensGrafer(e.host); e.host.remove();entries.delete(id);});
    curveSpecs=[];plottedSelection=[];comparisonReady=false;singleSelect.replaceChildren();register();updateReport();
    document.getElementById('steg-analyse')?.classList.remove('aktiv');
  }
  form.addEventListener('change',event=>{
    if (plotting || referenceInputs.includes(event?.target)) return;
    const selected=selectedPipes();
    selectionSummary.textContent = selected.length ? `Velg rør til sammenligning · ${selected.length} valgt` : 'Velg rør til sammenligning';
    selection.open = true; reportStatus.textContent='';
    if (priceReady) clearError();
    clearCurves(); if (active!=='pris') show('pris');
    updateSelection();
  });
  async function plotSelection(event) {
    event?.preventDefault(); const selected=selectedPipes();if(plotting || !selected.length || !priceReady)return;
    const values = referenceInputs.map(input => Number(input.value));
    const invalid = values.findIndex(value => !Number.isFinite(value) || value <= 0);
    if (invalid !== -1) {
      showError('Oppgi to positive referansevannføringer i l/s.');
      referenceInputs[invalid].focus();
      return;
    }
    plotting=true;plot.disabled=true;fieldset.disabled=true;plot.textContent='Plotter …';report.hidden=true;clearError();
    try {
      clearCurves();
      if (active !== 'pris') await show('pris');
      setLoading('Laster grafdata for valgte rør …');
      const input = {...resultat.input, referansevannforinger_l_s:values};
      const body={...payload,input,valgte_ror:selected,vis_prisgraf:false};
      const specs=await fetchSpecs(body);
      if (!root.isConnected) return;
      if (!specs.some(spec => spec.id === 'samlet')) throw new Error('Sammenligningsgrafen mangler. Prøv igjen.');
      curveSpecs=specs;plottedSelection=selected;plottedInput=input;
      curveSpecs.forEach(spec=>{
        addEntry(spec,body);
        if(spec.id!=='samlet') {const option=grafElement('option','',spec.pipes?.[0]?.label||spec.tittel);option.value=spec.id;singleSelect.appendChild(option);}
      });
      singleSelect.value=curveSpecs.find(spec=>spec.id!=='samlet')?.id || '';
      register(); const rendered=await show('samlet');
      updateReport(); selection.open=!rendered;
      selectionSummary.textContent=rendered ? `${selected.length} rør i sammenligningen · Endre utvalg` : `Velg rør til sammenligning · ${selected.length} valgt`;
      if (rendered) tabButtons.get('samlet').focus();
    } catch(e) {
      selection.open=true;showError('Sammenligningen kunne ikke lastes: '+e.message, plotSelection);
    }
    finally {plotting=false;fieldset.disabled=false;plot.textContent='Plott valgte rør';setLoading('');updateSelection();}
  }
  form.addEventListener('submit',plotSelection);
  exportButtons.forEach((b, format) => b.addEventListener('click', async () => {
    if (b.disabled) return;
    exportButtons.forEach(button => {button.disabled = true;});
    fieldset.disabled = true; workspace.inert = true; plot.disabled = true;
    report.setAttribute('aria-busy', 'true');
    try {
      await lastNedRapport({input:plottedInput,rangering:resultat.rangering,valgte_ror:plottedSelection},b,reportStatus,format);
    } finally {
      exportButtons.forEach(button => {button.disabled = false;});
      fieldset.disabled = false; workspace.inert = false;
      report.setAttribute('aria-busy', 'false'); updateSelection();
    }
  }));
  retry.addEventListener('click', async () => {
    if (!retryAction || retry.disabled) return;
    const action=retryAction;retry.disabled=true;
    try { await action(); }
    finally { retry.disabled=false; if (retry.hidden) tabButtons.get(active)?.focus(); }
  });
  async function loadPrice() {
    priceReady=false;updateSelection();clearError();setLoading('Laster prisgraf …');
    try {
      const body = {...payload, input:resultat.input, valgte_ror:[]};
      const specs=await fetchSpecs(body);
      if (!root.isConnected) return;
      priceSpec=specs.find(spec => spec.id === 'pris');
      if (!priceSpec) throw new Error('Prisgrafen mangler. Prøv igjen.');
      const previous=entries.get('pris');
      if (previous) {rensGrafer(previous.host);previous.host.remove();entries.delete('pris');}
      addEntry(priceSpec,body);register();await show('pris');
    } catch(e) {showError('Prisgrafen kunne ikke lastes: '+e.message, loadPrice);}
    finally {setLoading('');updateSelection();}
  }
  updateSelection();
  await loadPrice();
}
