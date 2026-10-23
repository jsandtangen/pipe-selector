# Frontend og brukerflyt

Grensesnittet er en norsk arbeidsflate for dimensjonering av PE-pumpeledninger.
Det bruker vanlig HTML, CSS og JavaScript, lokale Plotly-ressurser og FastAPI.
Ingen byggesteg, eksterne fonter eller nye avhengigheter er nødvendige.

## Struktur

- `static/index.html`: appskall, prosjektfelt, tomtilstand og metodedialog.
- `static/app.js`: innlasting av katalog og standardverdier, skjematilstand,
  validering, beregningsforespørsler og PDF-nedlasting.
- `static/results.js`: anbefaling, prosjektøyeblikk, kravgrenser, tekniske
  detaljer, søk og sortering av godkjente rør, og alle avviksårsaker.
- `static/analysis.js`: rørutvalg, faner, behovsstyrt grafoppretting og retry.
- `static/graphs.js`: grafpresentasjon, inspeksjon, zoom, tekstbokser og eksport.
- `static/styles.css`: designvariabler, appoppsett, skjema og resultater.
- `static/charts.css`: analyseområdet, grafverktøy, inspektør og utvidet visning.

Rekkefølgen på `defer`-skriptene i appskallet er bevisst. Felles
presentasjonsfunksjoner deles gjennom eksplisitte toppnivåfunksjoner;
beregninger og rangering ligger fortsatt på serveren.

## Arbeidsflyt og tilstand

1. Brukeren angir Qdim, ledningslengde og SDR-utvalg. Kravgrenser,
   hydraulikk/materiale og kostnader er gruppert under forutsetninger.
   Endrede standardverdier markeres og kan gjenopprettes samlet.
2. En eksplisitt beregning gir anbefaling, kravgrenser og en oversikt over
   grunnlaget resultatet gjelder. Inputendringer merker tidligere resultater
   som utdaterte. En mislykket ny beregning beholder tidligere resultater.
3. Anbefalt rør er forhåndsvalgt i analyseutvalget. Brukeren velger eventuelle
   flere rør og trykker «Plott valgte rør». Dette åpner sammenligningsgrafen
   og gjør PDF-rapporten tilgjengelig.
4. Endret utvalg fjerner den tidligere sammenligningen og låser rapporten
   frem til utvalget er plottet på nytt. Alle valgte enkeltrør inngår i
   eksporten, også grafer som ikke har vært åpnet.

Resultater og rapportforespørsler bygger på det beregnede prosjektøyeblikket,
ikke skjemaets eventuelle senere endringer. Med null godkjente rør beholdes
prisgrafen for alle beregnede alternativer, sammen med avviksårsakene.

Prosjektpanelet og resultatene vises ved siden av hverandre på store skjermer.
På nettbrett og mobil kommer prosjektoppsettet før resultatene. Grafområdet
bruker container queries for å flytte inspektøren under grafen når selve
arbeidsflaten er smal. Tabellrulling skjer i tabellens egen region.

## Verifikasjon

```powershell
.\.venv\Scripts\python.exe -m pytest
node --test tests/test_app.cjs tests/test_graphs.cjs
```

JavaScript-testene bruker et lite DOM-testmiljø og en Plotly-testdobbel.
De dekker nettverksfeil/retry, alle rangeringsvalg og eksisterende avanserte
felt, validering, utdaterte resultater, tabellsøk/sortering, grafinteraksjoner
og fullstendig eksport. De erstatter ikke visuell nettleserkontroll.

Ved siste implementeringsøkt kunne Windows Computer Use ikke verifisere
Chromes URL og stoppet nettleserinteraksjon. HTTP-ressurser, API-referanse,
statiske HTML/ARIA-referanser og automatiserte tester ble kontrollert.
Skjermbilder, virkelig tastatur-/touchbruk, 200 % zoom og visuell kontroll
ved 320, 600, 1024 og 1440 piksler gjenstår i en tilgjengelig nettleser.
