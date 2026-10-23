# Rapporter og redigerbart Word-grunnlag

Eksportene deler beregningsgrunnlag, eksplisitt rørutvalg og validering.
Ingen av rapportbyggerne påvirker hydraulikk, kravkontroll, kostnader eller
rangering. Beregningen kjøres på nytt mot gjeldende katalog på serveren.

## Tre formater

1. **Mobilrapport som PDF** bruker en smal side på 390 × 700 punkter.
   Første side viser anbefalt rør, godkjenningsstatus, kostnad, hastighet,
   skjærspenning, totalt tap og prosjektets vannmengde/lengde. Kriterier og
   alternativer presenteres uten brede tabeller. Figurer får et smalt oppsett.
2. **Full PDF** bruker A4 med samme visuelle språk. Den beholder de eksakte
   innsendte grafbildene, inkludert brukerens zoom, kurvesynlighet og festede
   bokser. Ubesøkte enkeltrør inngår fortsatt i eksporten.
3. **Word** er en native `.docx` bygget med `python-docx`. Overskrifter,
   tekst, tabeller, parametere og tall er vanlige redigerbare Word-elementer.
   Det finnes felt for prosjektinformasjon og arbeidsavsnitt for ingeniørens
   vurderinger. Ingen beregningsresultater er hardkodet.

De samme begrensningene dokumenteres i alle formater, blant annet at statisk
løftehøyde og øvrige prosjektkostnader ikke inngår i beregningene.

## Implementering

- `rapport.py` kopierer resultatet og validerer valgte godkjente rør.
- `rapport_felles.py` formaterer eksisterende prosjekt-/parameterverdier,
  kravstatus og tekniske resultater. Små tall vises uten å avrundes til null.
- `rapport_pdf.py` bygger mobil- og A4-rapporten i minnet.
- `rapport_pdf_design.py` tegner sammendraget som skalerbar vektorgrafikk.
- `rapport_grafer.py` presenterer eksisterende resultatverdier og kurvearrayer.
- `rapport_docx.py` bygger Word-filen direkte fra `RapportData`.
- `api._lag_validert_rapport` deler validering mellom alle endepunktene.

UI-et sender eksportbilder til full PDF og Word. Mobil-PDF tegner et
mobiltilpasset standardutsnitt fra de samme eksisterende kurvedataene.
Dette gjør tekst og akser lesbare uten å skalere ned et bredt skjermbilde.

## Word-redigering

Word-filen bruker `Title`, `Heading 1`, `Heading 2`, `Caption` og vanlige
tabeller med gjentatte tabellhoder. Radhøyder er ikke låst. Bilder har
alternativ tekst og kan byttes ut med egne figurer.

Numeriske tabeller inneholder alle verdier for anbefalt og valgte rør,
samtlige opprinnelige grafreferanser og grensepunkter, samt et uttrykkelig
merket utvalg av kurvepunkter ved 1 og deretter hver 25 l/s til 450 l/s.
Utvalget er ikke en fullstendig kopi av alle samplede grafkoordinater.
Qdim-verdiene kommer fra beregningsresultatet; kurvepunktene kommer fra
det eksisterende kurvegrunnlaget.

Avsnittene i hakeparenteser er felt for ingeniørens egne opplysninger,
supplerende beregninger og vurderinger. De er ikke maskinelt fastsatte
prosjektkonklusjoner. Drift, vedlikehold, oppholdstid, svevepartier og
installasjon er eksempler på temaer som må vurderes separat.

## Verifikasjon

```powershell
.\.venv\Scripts\python.exe -m pytest
node --test tests/test_app.cjs tests/test_graphs.cjs
```

Testene verifiserer native OOXML, riktige resultatverdier, redigering og
gjenåpning, alle referansepunkter, grafbilder, validering av utvalg,
feilhåndtering, tre eksportvalg og uendret beregningsgrunnlag.
Word er en eksportavhengighet; Microsoft Word eller LibreOffice trengs
ikke på serveren for å generere filene.
