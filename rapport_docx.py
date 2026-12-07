"""Et redigerbart rapportgrunnlag i Word, bygget direkte fra RapportData."""

from datetime import datetime
from io import BytesIO

from docx import Document
from docx.enum.section import WD_SECTION_START
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

from grafeksport import GrafEksport
from modeller import RapportData
from plotting import beregn_ledningskarakteristikk_data
from rapport_felles import (
    FORBEHOLD, _tall, _rornavn, _prosjektgrunnlag, _beregningsparametere,
    _kriteriestatus, _tall_referansevannforing, tekniske_rader,
)
from rapport_grafer import lag_ledningsgrafer_for_rapport, lag_sammenligningsgraf_for_rapport
from visualisering import lag_referansepunkter_for_rapport

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _tabell(doc, rader, bredder=None):
    table = doc.add_table(rows=0, cols=len(rader[0]))
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    if bredder:
        for column, width in zip(table.columns, bredder):
            column.width = Inches(width)
    for index, rad in enumerate(rader):
        row = table.add_row()
        # Ingen faste radhøyder eller tekstbokser: vanlig Word-redigering flyter fritt.
        for col, (cell, text) in enumerate(zip(row.cells, rad)):
            if bredder:
                cell.width = Inches(bredder[col])
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.space_before = Pt(2)
            p.paragraph_format.line_spacing = 1.15
            run = p.add_run(str(text))
            run.font.size = Pt(10)
            if index == 0:
                run.bold = True
            if col > 0 and len(rad) > 2:
                p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
            props = cell._tc.get_or_add_tcPr()
            margins = OxmlElement("w:tcMar")
            for side in ["top", "left", "bottom", "right"]:
                margin = OxmlElement(f"w:{side}")
                margin.set(qn("w:w"), "65" if side in ["top", "bottom"] else "110")
                margin.set(qn("w:type"), "dxa")
                margins.append(margin)
            props.append(margins)
            if index == 0:
                fill = OxmlElement("w:shd"); fill.set(qn("w:fill"), "EDF3EF"); props.append(fill)
            borders = OxmlElement("w:tcBorders")
            bottom = OxmlElement("w:bottom")
            bottom.set(qn("w:val"), "single"); bottom.set(qn("w:sz"), "4"); bottom.set(qn("w:color"), "E1E8E2")
            borders.append(bottom); props.append(borders)
        no_split = OxmlElement("w:cantSplit"); row._tr.get_or_add_trPr().append(no_split)
        if index == 0:
            repeat = OxmlElement("w:tblHeader"); row._tr.get_or_add_trPr().append(repeat)
    doc.add_paragraph().paragraph_format.space_after = Pt(3)
    return table


def _arbeidstekst(doc, tekst):
    p = doc.add_paragraph(tekst, style="Arbeidstekst")
    return p


def _figur(doc, tittel, bilde):
    p = doc.add_paragraph(tittel, style="Caption")
    p.paragraph_format.keep_with_next = True
    paragraph = doc.add_paragraph()
    run = paragraph.add_run()
    picture = run.add_picture(BytesIO(bilde), width=Inches(6.7))
    # Begrens høyden uten å forvrenge figuren; bildet er en vanlig, utskiftbar Word-figur.
    max_height = Inches(5.3)
    if picture.height > max_height:
        picture.width = int(picture.width * max_height / picture.height)
        picture.height = max_height
    for prop in picture._inline.xpath(".//wp:docPr"):
        prop.set("descr", tittel)


def lag_rapport_docx(rapport: RapportData, generert_tid: datetime | None = None,
                     *, grafer: list[GrafEksport] | None = None) -> bytes:
    """Returnerer native DOCX; ingen PDF-konvertering og ingen filsystembivirkninger."""
    tidspunkt = generert_tid or datetime.now().astimezone()
    doc = Document()
    section = doc.sections[0]
    section.page_width = Inches(8.5); section.page_height = Inches(11)
    section.top_margin = Inches(.7); section.bottom_margin = Inches(.7)
    section.left_margin = Inches(.9); section.right_margin = Inches(.9)
    section.header_distance = Inches(.3); section.footer_distance = Inches(.3)

    styles = doc.styles
    for name in ["Normal", "Title", "Subtitle", "Heading 1", "Heading 2", "Heading 3", "Caption", "List Bullet"]:
        styles[name].font.name = "Arial"
        styles[name].font.color.rgb = RGBColor.from_string("000000")
        # python-docx-malen har en blå kant under Title; den hører ikke til designet.
        for border in list(styles[name]._element.iter(qn("w:pBdr"))):
            border.getparent().remove(border)
    styles["Normal"].font.size = Pt(11)
    styles["Normal"].paragraph_format.line_spacing = 1.2
    styles["Normal"].paragraph_format.space_after = Pt(8)
    styles["Title"].font.size = Pt(29); styles["Title"].font.bold = False
    styles["Title"].paragraph_format.space_after = Pt(10)
    styles["Subtitle"].font.size = Pt(11)
    styles["Subtitle"].font.italic = False
    for name, size in [("Heading 1", 19), ("Heading 2", 13), ("Heading 3", 11)]:
        styles[name].font.size = Pt(size)
        styles[name].paragraph_format.space_before = Pt(22)
        styles[name].paragraph_format.space_after = Pt(9)
        styles[name].paragraph_format.keep_with_next = True
    styles["Caption"].font.size = Pt(10); styles["Caption"].font.italic = False
    styles["Caption"].paragraph_format.space_before = Pt(15)
    edit_style = styles.add_style("Arbeidstekst", 1)
    edit_style.base_style = styles["Normal"]
    edit_style.font.color.rgb = RGBColor.from_string("697B71")
    edit_style.font.italic = True
    edit_style.paragraph_format.space_after = Pt(16)
    # Norsk språkkode gir riktig korrektur og tilgjengelig dokumentstruktur.
    language = OxmlElement("w:lang"); language.set(qn("w:val"), "nb-NO")
    styles["Normal"]._element.get_or_add_rPr().append(language)
    for setting in doc.settings.element.iter(qn("w:compatSetting")):
        if setting.get(qn("w:name")) == "compatibilityMode":
            setting.set(qn("w:val"), "15")
    doc.core_properties.title = "Dimensjonering av pumpeledning"
    doc.core_properties.author = "PipeSelector"
    doc.core_properties.subject = "Redigerbart beregningsgrunnlag for hydraulikk, ballast og rørvalg"

    brand = doc.add_paragraph("PIPESELECTOR", style="Subtitle")
    brand.runs[0].font.color.rgb = RGBColor.from_string("24715F")
    doc.add_paragraph("Dimensjonering av pumpeledning", style="Title")
    doc.add_paragraph(f"Beregningsgrunnlag og rørvalg  /  {tidspunkt.strftime('%d.%m.%Y')}", style="Subtitle")

    a = rapport.anbefalt
    doc.add_heading("Anbefaling", level=1)
    if a:
        p = doc.add_paragraph()
        run = p.add_run(_rornavn(a)); run.bold = True; run.font.size = Pt(24)
        doc.add_paragraph("Godkjent i beregningens kravkontroll." if a.godkjent else "Se avvik i kravkontrollen.")
        _tabell(doc, [
            ["Vannhastighet", "Skjærspenning", "Totalt tap"],
            [f"{_tall(a.vannhastighet_m_s, 3)} m/s", f"{_tall(a.skjaerspenning_pa, 3)} Pa", f"{_tall(a.totalt_tap_m)} m"],
            [f"Min. {_tall(rapport.input.min_hastighet_m_s)} m/s", f"Min. {_tall(rapport.input.min_skjaerspenning_pa)} Pa", f"Maks. {_tall(rapport.input.maks_totalt_tap_m)} m"],
        ], [2.24, 2.23, 2.23])
        p = doc.add_paragraph(); p.add_run("Beregnet kostnad  ").bold = True
        p.add_run(f"{_tall(a.pris_mnok)} MNOK")
    else:
        doc.add_paragraph("Ingen anbefalt løsning. Ingen alternativer oppfyller alle prosjektkravene.")
    if rapport.anbefalingsbegrunnelse:
        doc.add_paragraph(rapport.anbefalingsbegrunnelse)
    doc.add_paragraph(f"{rapport.antall_godkjent} godkjente av {rapport.antall_beregnet} beregnede alternativer. "
                      f"{rapport.antall_underkjent} underkjente.")

    doc.add_heading("Prosjektinformasjon", level=1)
    _tabell(doc, [["Felt", "Prosjektets opplysninger"],
                  ["Prosjekt og oppdragsnummer", "[Fyll inn]"], ["Oppdragsgiver", "[Fyll inn]"],
                  ["Utarbeidet og kontrollert av", "[Fyll inn]"], ["Dato og revisjon", "[Fyll inn]"]], [2.2, 4.5])

    doc.add_page_break()
    doc.add_heading("Prosjektgrunnlag", level=1)
    _arbeidstekst(doc, "[Beskriv prosjektet, ledningstraseen, dimensjoneringsgrunnlaget og eventuelle lokale krav. Sett inn kart, bilder og henvisninger ved behov.]")
    _tabell(doc, _prosjektgrunnlag(rapport), [3.35, 3.35])
    doc.add_paragraph("Totalt tap omfatter friksjons- og singulærtap. Statisk løftehøyde er ikke modellert.")

    doc.add_heading("Kravkontroll", level=1)
    _tabell(doc, _kriteriestatus(rapport), [1.7, 1.55, 2.15, 1.3])
    if a:
        for avvik in a.avviksarsaker:
            doc.add_paragraph(avvik, style="List Bullet")
    _arbeidstekst(doc, "[Dokumenter prosjektspesifikke krav og supplerende kontroller. Vurder blant annet statisk løftehøyde, trykkstøt, installasjon og driftsforhold der dette er relevant.]")

    doc.add_page_break()
    doc.add_heading("Beregnede verdier for anbefalt rør", level=1)
    if a:
        _tabell(doc, tekniske_rader(a), [3.7, 3.0])
    else:
        doc.add_paragraph("Ingen anbefalt løsning foreligger.")

    valgte = rapport.sammenlignede_alternativer
    doc.add_page_break()
    doc.add_heading("Sammenligning av valgte alternativer", level=1)
    if not valgte:
        doc.add_paragraph("Ingen alternativer er valgt til sammenligning.")
    for start in range(0, len(valgte), 3):
        utvalg = valgte[start:start + 3]
        rader = [["Beregnet verdi", *[_rornavn(r) for r in utvalg]]]
        verdier = [tekniske_rader(r)[1:] for r in utvalg]
        rader.append(["Vurdering", *["Anbefalt" if a and (r.dn_od_mm, r.sdr) == (a.dn_od_mm, a.sdr) else "Godkjent" for r in utvalg]])
        for index, (navn, _) in enumerate(verdier[0]):
            rader.append([navn, *[data[index][1] for data in verdier]])
        _tabell(doc, rader, [2.5, *[4.2 / len(utvalg)] * len(utvalg)])
    _arbeidstekst(doc, "[Sammenlign gjennomførbarhet, hydrauliske marginer, ballast og kostnader. Begrunn prosjektets endelige rørvalg.]")

    doc.add_page_break()
    doc.add_heading("Grafer", level=1)
    doc.add_paragraph("Figurene er vanlige bilder som kan byttes ut i Word. Beregnede verdier, referansepunkter og utvalgte kurvepunkter finnes i de redigerbare tabellene nedenfor.")
    if valgte:
        for start in range(0, len(valgte), 10):
            for pair, title in [("hydraulikk", "Vannhastighet og skjærspenning"), ("tap_og_pris", "Totalt tap og kostnad")]:
                _figur(doc, title, lag_sammenligningsgraf_for_rapport(valgte[start:start + 10], a, grafpar=pair))
    bilder = [(g.tittel, g.png_bytes()) for g in grafer] if grafer is not None else lag_ledningsgrafer_for_rapport(valgte, rapport.input)
    for title, png in bilder:
        _figur(doc, title, png)
    if not bilder:
        doc.add_paragraph("Ingen ledningsgrafer er valgt.")

    doc.add_page_break()
    doc.add_heading("Ingeniørfaglig vurdering", level=1)
    _arbeidstekst(doc, "[Tilføy egen faglig vurdering, supplerende beregninger og dokumentasjon. Beskriv usikkerheter og forhold som må avklares før prosjektering.]")
    doc.add_heading("Drift og vedlikehold", level=2)
    _arbeidstekst(doc, "[Vurder selvrensing ved varierende vannføring, behov for pluggkjøring og oppholdstid. Disse prosjektspesifikke vurderingene er ikke beregnet i denne rapporten.]")
    doc.add_heading("Installasjon og ballast", level=2)
    _arbeidstekst(doc, "[Vurder trasé, støtteforhold, svevepartier, ballastplassering og installasjonsmetode. Tilføy supplerende beregninger og tegninger.]")
    if rapport.faglig_vurdering:
        doc.add_heading("Automatisk formulert vurdering", level=2)
        doc.add_paragraph("Teksten er formulert automatisk fra beregningsdata og er ikke en uavhengig fagkontroll.")
        for paragraph in rapport.faglig_vurdering.split("\n\n"):
            if paragraph.strip():
                doc.add_paragraph(paragraph)
    doc.add_heading("Konklusjon og videre arbeid", level=1)
    _arbeidstekst(doc, "[Bekreft eller revider rørvalget. Oppgi nødvendige kontroller, anbefalte tiltak, ansvar og neste steg.]")

    doc.add_heading("Forutsetninger og begrensninger", level=1)
    for text in FORBEHOLD:
        doc.add_paragraph(text, style="List Bullet")
    _arbeidstekst(doc, "[Tilføy prosjektets egne forutsetninger, avgrensninger og kildehenvisninger.]")

    doc.add_section(WD_SECTION_START.NEW_PAGE)
    doc.add_heading("Vedlegg Beregningsparametere", level=1)
    _tabell(doc, _beregningsparametere(rapport), [3.7, 3.0])
    doc.add_heading("Beregningsmetode", level=2)
    doc.add_paragraph("Hydraulikken bygger på Darcy–Weisbach med Colebrook–White for turbulent strømning og 64/Re for laminær strømning. Oppdrift og ballast bygger på fortrengt volum, rørvekt, fylling og tetthetene i parameterlisten. Kostnaden bruker katalogens rørvekt og prosjektets enhetspriser.")
    if valgte:
        doc.add_heading("Referansepunkter for valgte rør", level=1)
        refs = [["Rør og referanse", "Q l/s", "Tap m", "v m/s", "τ Pa"]]
        for navn, punkt, q, h, v, tau in lag_referansepunkter_for_rapport(valgte, rapport.input):
            refs.append([f"{navn}\n{punkt}", _tall_referansevannforing(q, punkt), _tall(h), _tall(v, 3), _tall(tau, 3)])
        _tabell(doc, refs, [2.7, 1, 1, 1, 1])
        doc.add_page_break()
        doc.add_heading("Utvalgte beregnede kurvepunkter", level=1)
        doc.add_paragraph("Et utvalg av de opprinnelige kurvepunktene ved 1 l/s, deretter hver 25 l/s til 450 l/s. Verdiene er kurvedata, mens verdiene ved Qdim i hovedtabellene er beregningsresultatet. Alle opprinnelige referanse- og grensepunkter er med i tabellen over.")
        for index, r in enumerate(valgte):
            if index:
                doc.add_page_break()
            doc.add_heading(_rornavn(r), level=2)
            q, v, h, tau = beregn_ledningskarakteristikk_data(DN=r.dn_od_mm, SDR=r.sdr, parametere=rapport.input, q_min=1, q_maks=450, antall=450)
            rader = [["Q l/s", "Totalt tap m", "Hastighet m/s", "Skjærspenning Pa"]]
            for i in [0, *range(24, len(q), 25)]:
                rader.append([_tall(q[i], 1), _tall(h[i]), _tall(v[i], 3), _tall(tau[i], 3)])
            _tabell(doc, rader, [1.2, 1.8, 1.8, 1.9])

    footer = doc.sections[0].footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = footer.add_run("PipeSelector  /  "); run.font.size = Pt(8); run.font.color.rgb = RGBColor.from_string("697B71")
    field = OxmlElement("w:fldSimple"); field.set(qn("w:instr"), "PAGE"); footer._p.append(field)
    buffer = BytesIO(); doc.save(buffer)
    return buffer.getvalue()
