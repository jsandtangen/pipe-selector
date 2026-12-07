"""Visuelle PDF-rapporter for mobil og A4 fra samme beregningsgrunnlag."""

from datetime import datetime
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from grafeksport import GrafEksport
from modeller import RapportData
from rapport_felles import (
    FORBEHOLD, _tall, _rornavn, _prosjektgrunnlag, _beregningsparametere,
    _kriteriestatus, _tall_referansevannforing, tekniske_rader,
)
from rapport_pdf_design import BLEKK, DEMPET, GRONN, LINJE, RorOversikt, registrer_fonter
from rapport_grafer import lag_ledningsgrafer_for_rapport, lag_sammenligningsgraf_for_rapport
from visualisering import lag_referansepunkter_for_rapport


def lag_rapport_pdf(rapport: RapportData, generert_tid: datetime | None = None,
                    *, grafer: list[GrafEksport] | None = None, mobil: bool = False) -> bytes:
    """Returnerer PDF i minnet. Mobil endrer kun presentasjon, aldri beregninger."""
    registrer_fonter()
    generert_tid = generert_tid or datetime.now().astimezone()
    pagesize = (390, 700) if mobil else A4
    margin = 25 if mobil else 22 * mm
    bredde = pagesize[0] - 2 * margin
    stiler = getSampleStyleSheet()
    for name in ["BodyText", "Heading2", "Heading3"]:
        stiler[name].fontName = "PipeSans" if name == "BodyText" else "PipeSansBold"
        stiler[name].textColor = BLEKK
    stiler["BodyText"].fontSize = 11 if mobil else 10
    stiler["BodyText"].leading = 17 if mobil else 15
    stiler["BodyText"].spaceAfter = 10
    stiler["Heading2"].fontSize = 21 if mobil else 20
    stiler["Heading2"].leading = 27
    stiler["Heading2"].spaceBefore = 23
    stiler["Heading2"].spaceAfter = 14
    stiler["Heading2"].keepWithNext = True
    stiler["Heading3"].fontSize = 12
    stiler["Heading3"].leading = 17
    stiler["Heading3"].spaceBefore = 13
    stiler["Heading3"].spaceAfter = 8
    stiler["Heading3"].keepWithNext = True
    stiler.add(ParagraphStyle("Rapporttittel", fontName="PipeSans", fontSize=29 if mobil else 33, leading=38, spaceAfter=10, textColor=BLEKK))
    stiler.add(ParagraphStyle("Liten", parent=stiler["BodyText"], fontSize=9.5 if mobil else 9, leading=14, textColor=DEMPET))
    stiler.add(ParagraphStyle("Overlinje", parent=stiler["Liten"], fontSize=8.5, leading=13, spaceAfter=18, textColor=GRONN))
    stiler.add(ParagraphStyle("Tabell", parent=stiler["BodyText"], fontSize=10.5 if mobil else 8.5, leading=16 if mobil else 12.5, spaceAfter=0))

    def tekst(verdi, stil="BodyText"):
        return Paragraph(escape(str(verdi)), stiler[stil])

    def tabell(rader, bredder):
        if mobil and len(rader[0]) > 2:
            # Brede tekniske tabeller blir skannbare feltpar på mobil.
            felt = rader[0]
            mobile_rader = []
            gruppehoder = []
            for rad in rader[1:]:
                gruppehoder.append(len(mobile_rader))
                mobile_rader.append([str(rad[0]), ""])
                mobile_rader.extend([[felt[i], rad[i]] for i in range(1, len(felt))])
            rader = mobile_rader or [[felt[0], "Ingen data"]]
            bredder = [bredde * .47, bredde * .53]
            repeats = 0
        else:
            gruppehoder = [0]
            repeats = 1
        t = Table([[Paragraph(escape(str(celle)), stiler["Tabell"]) for celle in rad] for rad in rader],
                  colWidths=bredder, repeatRows=repeats, hAlign="LEFT")
        ops = [
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LINEBELOW", (0, 0), (-1, -1), .35, LINJE),
            ("TOPPADDING", (0, 0), (-1, -1), 5 if mobil else 7),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5 if mobil else 7),
            ("LEFTPADDING", (0, 0), (-1, -1), 9),
            ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ]
        for row in gruppehoder:
            ops.append(("BACKGROUND", (0, row), (-1, row), colors.HexColor("#eff4ef")))
            if mobil and repeats == 0:
                ops.append(("SPAN", (0, row), (-1, row)))
                ops.append(("TOPPADDING", (0, row), (-1, row), 12))
                # Unngå at et korts tittel blir stående alene nederst på siden.
                ops.append(("NOSPLIT", (0, row), (-1, min(row + 1, len(rader) - 1))))
        t.setStyle(TableStyle(ops))
        return t

    def sidefot(canvas, dokument):
        canvas.saveState()
        canvas.setFont("PipeSans", 8)
        canvas.setFillColor(DEMPET)
        canvas.drawString(margin, 18 if mobil else 13 * mm, "PipeSelector  /  Mobilrapport" if mobil else "PipeSelector  /  Rørvalg")
        canvas.drawRightString(pagesize[0] - margin, 18 if mobil else 13 * mm, f"{dokument.page:02d}")
        canvas.restoreState()

    def figur(tittel, bilde):
        image = Image(BytesIO(bilde))
        max_h = 360 if mobil else 190 * mm
        scale = min(bredde / image.drawWidth, max_h / image.drawHeight)
        image.drawWidth *= scale; image.drawHeight *= scale
        return [Paragraph(escape(tittel), stiler["Heading3"]), Spacer(1, 8), image]

    def mobilkrav():
        rader = []
        for name, value, limit, status in _kriteriestatus(rapport)[1:]:
            statuscolor = "#24715f" if status == "Oppfylt" else "#65796d" if status == "Ikke vurdert" else "#926529"
            rader.append([
                Paragraph(f"<b>{escape(name)}</b><br/><font color='#65796d'>{escape(limit)}</font>", stiler["Tabell"]),
                Paragraph(f"<b>{escape(value)}</b><br/><font color='{statuscolor}'>{escape(status)}</font>", stiler["Tabell"]),
            ])
        table = Table(rader, colWidths=[bredde * .56, bredde * .44], hAlign="LEFT")
        table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                                   ("LINEBELOW", (0, 0), (-1, -1), .4, LINJE),
                                   ("TOPPADDING", (0, 0), (-1, -1), 10),
                                   ("BOTTOMPADDING", (0, 0), (-1, -1), 10)]))
        return table

    def mobilalternativer(valgte):
        kort = []
        for r in valgte:
            recommended = a and (r.dn_od_mm, r.sdr) == (a.dn_od_mm, a.sdr)
            values = [
                ("Hastighet", f"{_tall(r.vannhastighet_m_s, 3)} m/s"),
                ("Skjærspenning", f"{_tall(r.skjaerspenning_pa, 3)} Pa"),
                ("Totalt tap", f"{_tall(r.totalt_tap_m)} m"),
                ("Betongballast", f"{_tall(r.vekt_lodd_kg_m)} kg/m"),
                ("Beregnet kostnad", f"{_tall(r.pris_mnok)} MNOK"),
                ("Vurdering", "Anbefalt" if recommended else "Godkjent"),
            ]
            cells = [Paragraph(f"<font color='#65796d'>{name}</font><br/><b>{value}</b>", stiler["Tabell"]) for name, value in values]
            rows = [[tekst(_rornavn(r)), ""], cells[:2], cells[2:4], cells[4:6]]
            table = Table(rows, colWidths=[bredde / 2] * 2, hAlign="LEFT")
            table.setStyle(TableStyle([("SPAN", (0, 0), (-1, 0)), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                                      ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#edf5ee" if recommended else "#f3f5f1")),
                                      ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                                      ("LINEBELOW", (0, -1), (-1, -1), .5, LINJE)]))
            kort.append(KeepTogether([table, Spacer(1, 15)]))
        return kort

    a = rapport.anbefalt
    innhold = [tekst("PIPESELECTOR   /   BESLUTNINGSGRUNNLAG", "Overlinje"),
               Paragraph("Rørvalg", stiler["Rapporttittel"]),
               tekst(f"{generert_tid.strftime('%d.%m.%Y')}  ·  Hydraulikk, ballast og kostnad", "Liten"),
               Spacer(1, 15), RorOversikt(rapport, bredde, mobil=mobil), Spacer(1, 13)]
    innhold.append(tekst(f"{rapport.antall_godkjent} godkjente  /  {rapport.antall_beregnet} beregnede  /  {rapport.antall_underkjent} underkjente", "Liten"))
    strategitekst = {
        "billigste_godkjent": "Laveste kostnad blant godkjente rør.",
        "best_hydraulisk": "Valgt etter prioriterte hydrauliske marginer.",
        "balansert": "Balansert mellom pris, hastighet og skjærspenning.",
        "egendefinert_vekting": "Valgt etter prosjektets rangeringsvekter.",
    }
    if a:
        innhold.append(tekst(strategitekst[rapport.rangering.strategi], "Liten"))
    innhold += [Spacer(1, 8), tabell([
        ["Beregningsgrunnlag", ""],
        ["Vannmengde Qdim", f"{_tall(rapport.input.qdim_l_s)} l/s"],
        ["Ledningslengde", f"{_tall(rapport.input.lengde_m)} m"],
    ], [bredde * .53, bredde * .47]),
        Spacer(1, 10), tekst("Beregnet tap uten statisk løftehøyde. Kostnad for rør, ballast og oppgitt sjølegging.", "Liten"), PageBreak()]

    innhold += [Paragraph("Kravkontroll", stiler["Heading2"]),
                tekst("Alle beregnede krav er oppfylt." if a and a.godkjent else "Ingen godkjent anbefaling. Kravene er vist uten å bekrefte et rørvalg.", "Liten"),
                mobilkrav() if mobil else tabell(_kriteriestatus(rapport), [bredde * andel for andel in [.28, .23, .29, .20]])]
    if a:
        innhold.extend(tekst(avvik) for avvik in a.avviksarsaker)

    innhold += [Paragraph("Prosjektgrunnlag", stiler["Heading2"]),
                tabell(_prosjektgrunnlag(rapport), [bredde * .5] * 2)]
    if rapport.anbefalingsbegrunnelse:
        innhold += [Spacer(1, 10), tekst(rapport.anbefalingsbegrunnelse, "Liten")]
    if a:
        innhold += [PageBreak(), Paragraph("Anbefalt rør i detalj", stiler["Heading2"]),
                    tekst(_rornavn(a), "Liten"),
                    tabell(tekniske_rader(a), [bredde * .61, bredde * .39])]
    else:
        innhold.append(tekst("Ingen anbefaling foreligger for denne beregningen."))

    valgte = rapport.sammenlignede_alternativer
    innhold += [PageBreak(), Paragraph("Valgte alternativer", stiler["Heading2"])]
    if not valgte:
        innhold.append(tekst("Ingen alternativer er valgt til sammenligning."))
    else:
        innhold.append(tekst("Samme vannmengde. Samme krav. Anbefalt rør er merket når det inngår i utvalget.", "Liten"))
        rader = [["Rør", "Vurdering", "Hastighet [m/s]", "Skjærspenning [Pa]", "Totalt tap [m]", "Lodd [kg/m]", "Pris [MNOK]"]]
        for r in valgte:
            recommended = a is not None and (r.dn_od_mm, r.sdr) == (a.dn_od_mm, a.sdr)
            rader.append([_rornavn(r), "Anbefalt" if recommended else "Godkjent",
                          _tall(r.vannhastighet_m_s, 3), _tall(r.skjaerspenning_pa, 3),
                          _tall(r.totalt_tap_m), _tall(r.vekt_lodd_kg_m), _tall(r.pris_mnok)])
        if mobil:
            innhold.extend(mobilalternativer(valgte))
        else:
            comparison = tabell(rader, [bredde * andel for andel in [.22, .13, .12, .16, .12, .12, .13]])
            for i, r in enumerate(valgte, 1):
                if a and (r.dn_od_mm, r.sdr) == (a.dn_od_mm, a.sdr):
                    comparison.setStyle(TableStyle([("BACKGROUND", (0, i), (-1, i), colors.HexColor("#edf5ee"))]))
            innhold.append(comparison)

    if rapport.faglig_vurdering:
        innhold += [Paragraph("Faglig vurdering", stiler["Heading2"]),
                    tekst("Automatisk formulert fra beregningsdata. Ikke en uavhengig fagkontroll.", "Liten")]
        innhold.extend(tekst(p) for p in rapport.faglig_vurdering.split("\n\n") if p.strip())

    if valgte:
        for start in range(0, len(valgte), 6 if mobil else 10):
            utvalg = valgte[start:start + (6 if mobil else 10)]
            for pair, title in [("hydraulikk", "Hastighet og skjærspenning"), ("tap_og_pris", "Tap og kostnad")]:
                kwargs = {"grafpar": pair, **({"mobil": True} if mobil else {})}
                image = lag_sammenligningsgraf_for_rapport(utvalg, a, **kwargs)
                innhold += [PageBreak(), Paragraph(title, stiler["Heading2"]),
                            tekst("Verdier ved Qdim. Mørk grønn stolpe markerer anbefalt rør når det er valgt.", "Liten"),
                            *figur("Valgte alternativer", image)]

    # Full PDF beholder brukerens eksakte eksportbilder. Mobil får lesbare,
    # smale figurer fra de samme eksisterende kurvedataene.
    eksporterte = ([(g.tittel, g.png_bytes()) for g in grafer] if grafer is not None and not mobil
                   else lag_ledningsgrafer_for_rapport(valgte, rapport.input, **({"mobil": True} if mobil else {})))
    for title, image in eksporterte:
        innhold += [PageBreak(), Paragraph("Grafanalyse", stiler["Heading2"]), *figur(title, image)]
        if mobil:
            innhold.append(tekst("Fylt prikk viser Qdim. Åpne sirkler viser referansevannføringer. Den tykke delen av kurven viser hvor kravene til skjærspenning og totalt tap er oppfylt.", "Liten"))

    if valgte:
        refs = [["Rør", "Referanse", "Q [l/s]", "Tap [m]", "v [m/s]", "τ [Pa]"]]
        for name, point, q, h, v, tau in lag_referansepunkter_for_rapport(valgte, rapport.input):
            refs.append([name, point, _tall_referansevannforing(q, point), _tall(h), _tall(v, 3), _tall(tau, 3)])
        innhold += [PageBreak(), Paragraph("Referansepunkter", stiler["Heading2"]),
                    tekst("Alle opprinnelige referanse- og grensepunkter. Også punkter som er skjult i grafvisningen.", "Liten")]
        if mobil:
            for r in valgte:
                name = f"DN{r.dn_od_mm:g} {r.sdr_navn}"
                rows = [["Referanse", "Q l/s", "Tap m", "v m/s", "τ Pa"]]
                rows.extend(row[1:] for row in refs[1:] if row[0] == name)
                # Kompakt, ekte tabell: fire tall kan leses på én linje på mobil.
                table = Table([[Paragraph(escape(str(cell)), stiler["Tabell"]) for cell in row] for row in rows],
                              colWidths=[bredde * .30, *[bredde * .175] * 4], repeatRows=1, hAlign="LEFT")
                table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                                           ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eff4ef")),
                                           ("LINEBELOW", (0, 0), (-1, -1), .35, LINJE),
                                           ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                                           ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
                innhold.append(KeepTogether([Paragraph(escape(name), stiler["Heading3"]), table, Spacer(1, 14)]))
        else:
            innhold.append(tabell(refs, [bredde * andel for andel in [.23, .23, .14, .14, .13, .13]]))

    innhold += [PageBreak(), Paragraph("Forutsetninger", stiler["Heading2"]),
                tabell(_beregningsparametere(rapport), [bredde * .56, bredde * .44])]
    if mobil:
        innhold.append(PageBreak())
    innhold.append(Paragraph("Forbehold", stiler["Heading2"]))
    innhold.extend(tekst(text, "Liten") for text in FORBEHOLD)
    with BytesIO() as buffer:
        dokument = SimpleDocTemplate(buffer, pagesize=pagesize, rightMargin=margin,
                                    leftMargin=margin, topMargin=26 if mobil else 19 * mm,
                                    bottomMargin=39 if mobil else 23 * mm,
                                    title="PipeSelector - Rørvalg", author="PipeSelector", invariant=1)
        dokument.build(innhold, onFirstPage=sidefot, onLaterPages=sidefot)
        return buffer.getvalue()
