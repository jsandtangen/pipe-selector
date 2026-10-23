// Orchestration tests run the real frontend modules against the actual HTML form.
// This small DOM fixture does not render layout or replace browser validation.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const defaults = {
  ruhet_mm: 0.5, kinematisk_viskositet_m2_s: 0.000001309,
  sum_singulaertapskoeffisienter: 5, maks_totalt_tap_m: 70,
  min_hastighet_m_s: 1, min_skjaerspenning_pa: 2,
  pris_ror_kr_per_kg: 60, pris_lodd_kr_per_kg: 8,
  pris_legging_sjo_kr_per_kg: 0, lengde_land_m: 0,
  dimensjonerende_ringspenning_mpa: 8,
};
const plain = value => JSON.parse(JSON.stringify(value));
const settle = () => new Promise(resolve => setImmediate(resolve));
const response = (data, ok = true) => ({ok, json: async () => data});

function dom() {
  let document;
  const matchesSimple = (node, selector) => {
    if (node.tag === '#text') return false;
    const checked = selector.endsWith(':checked');
    if (checked && !node.checked) return false;
    selector = selector.replace(/:checked$/, '');
    const tag = selector.match(/^[\w-]+/);
    if (tag && node.tag !== tag[0]) return false;
    const id = selector.match(/#([\w-]+)/);
    if (id && node.id !== id[1]) return false;
    for (const [, name] of selector.matchAll(/\.([\w-]+)/g)) if (!node.classList.contains(name)) return false;
    for (const [, name, value] of selector.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) {
      const actual = name.startsWith('data-') ? node.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] : node.getAttribute(name);
      if (actual == null || (value !== undefined && actual !== value)) return false;
    }
    return true;
  };
  function matches(node, selector) {
    const parts = selector.trim().split(/\s+/);
    if (!matchesSimple(node, parts.pop())) return false;
    for (let index = parts.length - 1; index >= 0; index--) {
      node = node.parent;
      while (node && !matchesSimple(node, parts[index])) node = node.parent;
      if (!node) return false;
    }
    return true;
  }
  class Element {
    constructor(tag) {
      this.tag = tag; this.children = []; this.parent = null; this.attrs = {}; this.dataset = {};
      this.events = {}; this.className = ''; this.hidden = false; this.disabled = false; this.checked = false;
      this.required = false; this._text = ''; this._value = undefined;
      this.classList = {
        contains: name => this.className.split(/\s+/).includes(name),
        toggle: (name, force) => {
          const names = new Set(this.className.split(/\s+/).filter(Boolean));
          const on = force === undefined ? !names.has(name) : force;
          if (on) names.add(name); else names.delete(name);
          this.className = [...names].join(' '); return on;
        },
        add: name => this.classList.toggle(name, true), remove: name => this.classList.toggle(name, false),
      };
    }
    get value() { return this._value ?? (this.tag === 'select' ? this.querySelector('option')?.value || '' : ''); }
    set value(value) { this._value = String(value); }
    get textContent() { return this._text + this.children.map(node => node.textContent).join(''); }
    set textContent(value) { this.replaceChildren(); this._text = String(value ?? ''); }
    set innerHTML(value) { this.textContent = value.replace(/<[^>]*>/g, ''); }
    get innerHTML() { return this.textContent; }
    append(...nodes) {
      for (let node of nodes) {
        if (typeof node === 'string') { const text = new Element('#text'); text.textContent = node; node = text; }
        node.remove(); node.parent = this; this.children.push(node);
      }
    }
    appendChild(node) { this.append(node); return node; }
    replaceChildren(...nodes) {
      this.children.forEach(node => { node.parent = null; }); this.children = []; this._text = ''; this.append(...nodes);
    }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(node => node !== this); this.parent = null; }
    setAttribute(name, value) {
      this.attrs[name] = String(value);
      if (name === 'class') this.className = String(value);
      else if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(value);
      else if (['hidden', 'disabled', 'checked', 'required'].includes(name)) this[name] = true;
      else if (['id', 'value', 'type', 'min', 'step'].includes(name)) this[name] = String(value);
    }
    getAttribute(name) { return this.attrs[name] ?? null; }
    querySelectorAll(selector) {
      const found = [];
      const visit = node => {
        for (const child of node.children) {
          if (selector.split(',').some(choice => matches(child, choice))) found.push(child);
          visit(child);
        }
      };
      visit(this); return found;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { let current = this; while (current && !matches(current, selector)) current = current.parent; return current; }
    addEventListener(type, listener) { (this.events[type] ??= []).push(listener); }
    async fire(type, event = {}) {
      for (const listener of this.events[type] || []) await listener({target: this, preventDefault() {}, ...event});
    }
    focus() { document.activeElement = this; }
    scrollIntoView() {}
    click() { this.clicked = true; }
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  const body = new Element('body');
  document = {
    body, activeElement: null, createElement: tag => new Element(tag),
    createTextNode: text => { const node = new Element('#text'); node.textContent = text; return node; },
    getElementById: id => body.querySelector('#' + id), querySelector: selector => body.querySelector(selector),
    querySelectorAll: selector => body.querySelectorAll(selector),
  };
  // Parse the actual form so removed controls, IDs and HTML constraints break tests.
  const html = fs.readFileSync('static/index.html', 'utf8').split('<body>')[1].split('</body>')[0];
  const stack = [body];
  const voidTags = new Set(['input', 'br', 'hr', 'img', 'meta', 'link', 'path', 'circle', 'rect', 'ellipse', 'stop']);
  for (const token of html.match(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g)) {
    if (token.startsWith('<!--')) continue;
    if (token.startsWith('</')) { if (stack.length > 1) stack.pop(); continue; }
    if (token.startsWith('<')) {
      const [, tag, attributes] = token.match(/^<([\w-]+)([\s\S]*?)\/?>(?:$)/) || [];
      if (!tag) continue;
      const node = new Element(tag);
      for (const [, name, double, single, unquoted] of attributes.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        node.setAttribute(name, double ?? single ?? unquoted ?? '');
      }
      stack.at(-1).appendChild(node);
      if (!voidTags.has(tag) && !token.endsWith('/>')) stack.push(node);
    } else if (token.trim()) stack.at(-1).appendChild(document.createTextNode(token));
  }
  return {document, Element};
}

function calculation(payload) {
  const pipes = [
    {dn_od_mm: 560, sdr: 17, sdr_navn: 'SDR 17', pris_mnok: 50, vannhastighet_m_s: 2, skjaerspenning_pa: 4, totalt_tap_m: 60},
    {dn_od_mm: 630, sdr: 13.6, sdr_navn: 'SDR 13,6', pris_mnok: 40, vannhastighet_m_s: 1.5, skjaerspenning_pa: 3, totalt_tap_m: 40},
    {dn_od_mm: 710, sdr: 17, sdr_navn: 'SDR 17', pris_mnok: 45, vannhastighet_m_s: 1, skjaerspenning_pa: 2, totalt_tap_m: 30},
  ].map(pipe => ({
    ...pipe, indre_diameter_mm: 500, trykk_fra_totalt_tap_bar: 5, tillatt_trykk_bar: 10,
    maks_utvendig_diameter_mm: 1000, friksjonstap_m: 39, singulaertap_m: 1,
    reynolds: 800000, friksjonsfaktor: 0.02, vekt_lodd_kg_m: 50,
    oppdrift_kg_m: 200, netto_oppdrift_kg_m: 25, vekt_pe_teoretisk_kg_m: 60, vekt_avlop_kg_m: 80,
  }));
  return {
    sammendrag: {antall_beregnet: 4, antall_godkjent: 3, antall_underkjent: 1},
    resultat: {input: {...defaults, ...payload.input}, rangering: payload.rangering, godkjente: pipes,
      anbefalt: pipes[1], anbefalingsbegrunnelse: 'Laveste kostnad blant godkjente alternativer.',
      underkjente: [{dn_od_mm: 450, sdr: 17, sdr_navn: 'SDR 17', avviksarsaker: ['Totalt tap overstiger grensen.', 'Trykket er for høyt.']}]},
  };
}

function runtime(options = {}) {
  const {document, Element} = dom();
  const calls = [], analyses = [], downloads = [], revoked = [];
  const images = options.images || [{id: 'pris', bilde: 'data:image/png;base64,cHJpcw=='}, {id: 'samlet', bilde: 'data:image/png;base64,c2FtbGV0'}, {id: 'ror-560-17', bilde: 'data:image/png;base64,cg=='}];
  let purges = 0;
  const context = vm.createContext({
    document, console, URL: {createObjectURL: blob => { downloads.push(blob); return 'blob:report'; }, revokeObjectURL: url => revoked.push(url)},
    setTimeout: callback => { callback(); }, rensGrafer: () => { purges++; },
    lagAnalyseOmraade: async (payload, result) => { analyses.push({payload, result}); }, eksporterGrafer: async () => images,
    fetch: async (url, config) => {
      calls.push({url, config});
      const custom = options.fetch && await options.fetch(url, config);
      if (custom) return custom;
      if (url === '/api/defaults') return response({standardverdier: defaults});
      if (url === '/api/pipe-catalog/options') return response({tilgjengelige_sdr: [11, 13.6, 17, 21]});
      if (url === '/api/calculations') return response(calculation(JSON.parse(config.body)));
      if (url.startsWith('/api/calculations/report')) return {ok: true, blob: async () => 'Report bytes'};
      throw new Error('Unexpected URL: ' + url);
    },
  });
  for (const file of ['results.js', 'app.js']) vm.runInContext(fs.readFileSync('static/' + file, 'utf8'), context);
  return {context, document, Element, calls, analyses, downloads, revoked, images, purges: () => purges,
    get: id => document.getElementById(id), ready: settle,
    submit: () => document.getElementById('skjema').fire('submit'),
    calculations: () => calls.filter(call => call.url === '/api/calculations')};
}

test('Defaults HTTP failure leaves calculation disabled and retry recovers catalog and assumptions',async()=>{
  let fail = true;
  const r = runtime({fetch: url => url === '/api/defaults' && fail ? response({detail: 'Midlertidig utilgjengelig.'}, false) : null});
  await r.ready();
  assert.equal(r.get('beregn-knapp').disabled, true);assert.equal(r.get('grunnlag-proev').hidden, false);
  assert.match(r.get('feil-boks').textContent,/Midlertidig utilgjengelig/);
  assert.equal(r.get('skjema').getAttribute('aria-busy'),'false');
  fail = false;await r.get('grunnlag-proev').fire('click');
  assert.equal(r.get('beregn-knapp').disabled,false);assert.equal(r.get('grunnlag-proev').hidden,true);
  assert.equal(r.get('standard-tilbakestill').disabled,false);
  assert.equal(r.document.querySelectorAll('#standardverdi-felt input[data-felt]').length,11);
  assert.deepEqual(plain(r.context.hentValgteSdr()),[13.6,17]);
});

test('Calculation payload retains every advanced field and all four ranking modes',async()=>{
  const r=runtime();await r.ready();
  const expected={...defaults, ruhet_mm:0.7, lengde_land_m:125, pris_legging_sjo_kr_per_kg:3};
  for(const [field,value] of Object.entries(expected))r.get('std-'+field).value=value;
  r.get('qdim').value=275;r.get('lengde').value=8250;
  for(const strategy of ['billigste_godkjent','best_hydraulisk','balansert','egendefinert_vekting']){
    r.get('strategi').value=strategy;
    r.get('hydraulisk-tap').checked=true;r.get('hydraulisk-skjaer').checked=true;
    r.get('hydraulisk-tap').closest('.prioritet-rad').querySelector('.hydraulisk-prioritet').value=2;
    r.get('hydraulisk-skjaer').closest('.prioritet-rad').querySelector('.hydraulisk-prioritet').value=1;
    r.get('vekt-pris').value=3;r.get('vekt-hastighet').value=2;r.get('vekt-skjaer').value=1;
    await r.get('skjema').fire('change');await r.submit();
    const payload=JSON.parse(r.calculations().at(-1).config.body);
    assert.deepEqual(payload.input,{qdim_l_s:275,lengde_m:8250,tillatte_sdr:[13.6,17],...expected});
    assert.equal(payload.rangering.strategi,strategy);
    if(strategy==='best_hydraulisk')assert.deepEqual(payload.rangering.hydraulisk_prioritet,['margin_skjaerspenning','margin_totalt_tap']);
    else assert.equal('hydraulisk_prioritet' in payload.rangering,false);
    if(strategy==='egendefinert_vekting')assert.deepEqual(payload.rangering.vekter,{pris:3,hastighet:2,skjaerspenning:1});
    else assert.equal('vekter' in payload.rangering,false);
  }
  assert.equal(r.calculations().length,4);assert.equal(r.analyses.length,4);
});

test('Project validation explains missing SDR, missing hydraulic objectives and zero positive assumptions',async()=>{
  const r=runtime();await r.ready();
  r.document.querySelectorAll('.sdr-checkbox').forEach(input=>{input.checked=false;});await r.submit();
  assert.equal(r.calculations().length,0);assert.match(r.get('feil-boks').textContent,/minst én SDR/);
  assert.equal(r.document.activeElement.classList.contains('sdr-checkbox'),true);
  r.get('sdr-17').checked=true;r.get('strategi').value='best_hydraulisk';await r.submit();
  assert.equal(r.calculations().length,0);assert.match(r.get('feil-boks').textContent,/minst ett hydraulisk mål/);
  r.get('hydraulisk-tap').checked=true;r.get('std-maks_totalt_tap_m').value=0;await r.submit();
  assert.equal(r.calculations().length,0);assert.match(r.get('feil-boks').textContent,/større enn null/);
  assert.equal(r.get('avansert').open,true);assert.equal(r.document.activeElement.id,'std-maks_totalt_tap_m');
  r.get('std-maks_totalt_tap_m').value=70;r.get('strategi').value='egendefinert_vekting';
  for(const value of [0,-1,'']){
    r.get('vekt-pris').value=value;await r.submit();
    assert.equal(r.calculations().length,0);assert.match(r.get('feil-boks').textContent,/Alle vekter må være større enn null/);
    assert.equal(r.document.activeElement.id,'vekt-pris');
  }
  for(const id of ['qdim','lengde']){
    assert.ok(Number(r.get(id).min)>0,`${id} must reject nonpositive values through native form validation`);
    assert.equal(r.get(id).required,true);
  }
});

test('Edited inputs mark prior results stale and restoring them removes the stale state',async()=>{
  const r=runtime();await r.ready();await r.submit();
  const original=r.get('qdim').value;
  r.get('qdim').value=350;await r.get('skjema').fire('input');
  assert.equal(r.get('utdatert').hidden,false);assert.equal(r.get('resultat').classList.contains('foreldet'),true);
  r.get('qdim').value=original;await r.get('skjema').fire('input');
  assert.equal(r.get('utdatert').hidden,true);assert.equal(r.get('resultat').classList.contains('foreldet'),false);
  r.get('std-ruhet_mm').value=0.8;await r.get('skjema').fire('input');
  assert.equal(r.get('endret-antall').textContent,'1 endret');assert.equal(r.get('utdatert').hidden,false);
  await r.get('standard-tilbakestill').fire('click');
  assert.equal(r.get('endret-antall').hidden,true);assert.equal(r.get('utdatert').hidden,true);
});

test('Failed recalculation retains prior result and chart state and offers recovery',async()=>{
  let fail=false;
  const r=runtime({fetch:url=>url==='/api/calculations'&&fail?response({detail:'Katalogen kunne ikke leses.'},false):null});
  await r.ready();await r.submit();
  const prior=r.get('resultat').querySelector('.anbefaling-kort');
  assert.ok(prior);fail=true;r.get('qdim').value=350;await r.get('skjema').fire('input');await r.submit();
  assert.equal(r.get('resultat').querySelector('.anbefaling-kort'),prior);
  assert.equal(r.purges(),1);assert.equal(r.analyses.length,1);
  assert.equal(r.get('utdatert').hidden,false);assert.match(r.get('feil-boks').textContent,/Katalogen kunne ikke leses/);
  assert.equal(r.get('beregn-knapp').disabled,false);assert.equal(r.get('beregning-laster').hidden,true);
  assert.equal(r.get('resultat').getAttribute('aria-busy'),'false');
});

test('Report request forwards every exported image and the calculated project snapshot',async()=>{
  const r=runtime();await r.ready();await r.submit();
  const payload=JSON.parse(r.calculations()[0].config.body);
  const button=new r.Element('button'),status=new r.Element('span');
  const reportPayload={...payload,valgte_ror:[{dn_od_mm:560,sdr:17}]};
  await r.context.lastNedRapport(reportPayload,button,status);
  const request=r.calls.find(call=>call.url==='/api/calculations/report');
  assert.deepEqual(JSON.parse(request.config.body),{...reportPayload,grafer:r.images});
  assert.equal(r.downloads.length,1);assert.deepEqual(r.revoked,['blob:report']);
  assert.equal(button.disabled,false);assert.match(status.textContent,/lastet ned/);
});

test('Mobile and Word downloads use their own endpoints and retain the calculated selection',async()=>{
  for(const format of ['mobile','docx']) {
    const r=runtime();await r.ready();await r.submit();
    const payload={...JSON.parse(r.calculations()[0].config.body),valgte_ror:[{dn_od_mm:630,sdr:13.6}]};
    const b=new r.Element('button'),status=new r.Element('span');
    const label=r.document.createElement('strong');label.textContent='Valgt format';b.appendChild(label);
    await r.context.lastNedRapport(payload,b,status,format);
    const request=r.calls.find(call=>call.url==='/api/calculations/report/'+format);
    assert.ok(request);assert.deepEqual(JSON.parse(request.config.body),format==='mobile'?payload:{...payload,grafer:r.images});
    assert.equal(b.children[0],label);assert.equal(b.disabled,false);
    assert.equal(r.get('beregn-knapp').disabled,false);
    assert.match(status.textContent,format==='docx'?/Word-rapporten/:/Mobilrapporten/);
  }
});

test('A failed Word download retains its controls and permits a retry',async()=>{
  let failed=true;
  const r=runtime({fetch:url=>url.endsWith('/report/docx')&&failed?response({detail:'Kunne ikke lage Word-rapporten.'},false):null});
  await r.ready();const b=new r.Element('button'),status=new r.Element('span');b.textContent='Word';
  await r.context.lastNedRapport({input:{},rangering:{},valgte_ror:[]},b,status,'docx');
  assert.match(status.textContent,/Kunne ikke lage Word/);assert.equal(b.textContent,'Word');assert.equal(b.disabled,false);
  failed=false;await r.context.lastNedRapport({input:{},rangering:{},valgte_ror:[]},b,status,'docx');
  assert.equal(r.downloads.length,1);assert.match(status.textContent,/lastet ned/);
});

test('Mobile overview leads with the recommendation and retains all numbers in alternative cards',async()=>{
  const r=runtime();await r.ready();await r.submit();
  const result=r.get('resultat');
  assert.equal(result.children[1].className,'anbefaling-kort');
  assert.match(result.children[1].textContent,/DN 630/);
  assert.equal(result.querySelectorAll('.alternativ-kort').length,3);
  assert.equal(result.querySelector('.noekkeltall').children.length,3);
  assert.match(result.querySelector('.alternativ-kortliste').textContent,/Trykk \/ tillatt/);
  assert.match(result.querySelector('.alternativ-kortliste').textContent,/Betongballast/);
});

test('Repeated submit while calculating creates one request and preserves busy state',async()=>{
  let complete;
  const r=runtime({fetch:(url,config)=>url==='/api/calculations'?new Promise(resolve=>{complete=()=>resolve(response(calculation(JSON.parse(config.body))));}):null});
  await r.ready();const pending=r.submit();await settle();
  assert.equal(r.get('beregn-knapp').disabled,true);assert.equal(r.get('beregning-laster').hidden,false);
  await r.submit();assert.equal(r.calculations().length,1);assert.equal(r.get('beregn-knapp').disabled,true);
  complete();await pending;
  assert.equal(r.calculations().length,1);assert.equal(r.get('beregn-knapp').disabled,false);
});

test('Results search and sorting expose all alternatives without changing source order',async()=>{
  const r=runtime();await r.ready();await r.submit();
  const body=r.get('resultat').querySelector('tbody');
  const names=()=>body.querySelectorAll('tr').map(row=>row.querySelector('th')?.textContent);
  assert.match(names()[0],/DN630/);assert.equal(body.querySelectorAll('.anbefalt-rad').length,1);
  r.get('godkjente-sortering').value='vannhastighet_m_s';await r.get('godkjente-sortering').fire('change');
  assert.match(names()[0],/DN560/);
  r.get('godkjente-sok').value='sdr 13.6';await r.get('godkjente-sok').fire('input');
  assert.equal(names().length,1);assert.match(names()[0],/DN630/);
  assert.match(r.get('resultat').querySelector('.tabell-antall').textContent,/Viser 1 av 3/);
  r.get('godkjente-sok').value='9999';await r.get('godkjente-sok').fire('input');
  assert.ok(body.querySelector('.tabell-tom'));
  r.get('godkjente-sok').value='';await r.get('godkjente-sok').fire('input');assert.equal(names().length,3);
  assert.deepEqual(plain(r.analyses[0].result.godkjente.map(pipe=>pipe.dn_od_mm)),[560,630,710]);
  const rejected=r.get('resultat').querySelector('.avvik-liste');
  assert.match(rejected.textContent,/DN450/);assert.match(rejected.textContent,/Totalt tap overstiger grensen/);assert.match(rejected.textContent,/Trykket er for høyt/);
});
