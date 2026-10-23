"""Native Word-innhold, validerte eksportvalg og uendrede beregningsresultater."""

import base64
from datetime import datetime, timezone
from io import BytesIO
from zipfile import ZipFile

from docx import Document
from fastapi.testclient import TestClient
from PIL import Image
import pytest

import api
import rapport_docx
from config import CSV_FIL
from data_io import les_ror_csv
from grafeksport import GrafEksport
from modeller import BeregningsInput, RangeringsValg, RorValg
from rapport import lag_rapportdata
from rapport_felles import _tall
from tjenester import beregn_pumpeledning
from visualisering import lag_referansepunkter_for_rapport


@pytest.fixture
def resultat():
    return beregn_pumpeledning(
        BeregningsInput(qdim_l_s=245, lengde_m=7250, tillatte_sdr=[13.6, 17],
                       ruhet_mm=.4, pris_ror_kr_per_kg=58),
        les_ror_csv(CSV_FIL), RangeringsValg(strategi="balansert"),
    )


def innhold(doc):
    return "\n".join(doc.element.itertext())


def png():
    buffer = BytesIO(); Image.new("RGB", (900, 550), "white").save(buffer, "PNG")
    return buffer.getvalue()


def test_native_word_inneholder_faktiske_resultater_og_redigerbare_tabeller(resultat):
    for_resultat = resultat.model_dump()
    rapport = lag_rapportdata(resultat)
    for_rapport = rapport.model_dump()
    data = rapport_docx.lag_rapport_docx(rapport, datetime(2026, 10, 23, tzinfo=timezone.utc))
    doc = Document(BytesIO(data)); text = innhold(doc)
    assert data.startswith(b"PK")
    assert doc.paragraphs[1].style.name == "Title"
    assert any(p.style.name == "Heading 1" and p.text == "Kravkontroll" for p in doc.paragraphs)
    assert len(doc.sections) == 2
    assert "[Fyll inn]" in text and "Ingeniørfaglig vurdering" in text
    assert "Konklusjon og videre arbeid" in text
    assert "Drift og vedlikehold" in text and "Installasjon og ballast" in text
    assert f"{_tall(resultat.input.qdim_l_s)} l/s" in text
    assert f"{_tall(resultat.input.lengde_m)} m" in text
    assert f"{_tall(resultat.anbefalt.pris_mnok)} MNOK" in text
    assert f"{_tall(resultat.anbefalt.vekt_lodd_kg_m)} kg/m" in text
    assert "Statisk løftehøyde er ikke modellert" in text
    assert "0,000001309" in text
    requirements = next(t for t in doc.tables if t.cell(0, 0).text == "Kriterium")
    assert len(requirements.rows) == 7
    assert all(row.cells[-1].text == "Oppfylt" for row in requirements.rows[1:])
    assert rapport.model_dump() == for_rapport
    assert resultat.model_dump() == for_resultat
    with ZipFile(BytesIO(data)) as package:
        assert "word/document.xml" in package.namelist()
        assert b"documentProtection" not in package.read("word/settings.xml")
        assert b"w:tblHeader" in package.read("word/document.xml")
    assert not doc.styles["Title"]._element.xpath(".//w:pBdr")

    # Tekst og tabellverdier kan endres og åpnes igjen som vanlig OOXML.
    doc.add_paragraph("Prosjektspesifikk vurdering")
    requirements.cell(1, 1).text = "Supplerende kontroll"
    edited = BytesIO(); doc.save(edited)
    reread = Document(BytesIO(edited.getvalue()))
    assert "Prosjektspesifikk vurdering" in innhold(reread)
    assert "Supplerende kontroll" in innhold(reread)


def test_word_beholder_valgte_grafer_og_redigerbare_referanseverdier(resultat, monkeypatch):
    selected = resultat.godkjente[:2]
    rapport = lag_rapportdata(resultat, [RorValg(dn_od_mm=r.dn_od_mm, sdr=r.sdr) for r in selected])
    image = png()
    monkeypatch.setattr(rapport_docx, "lag_sammenligningsgraf_for_rapport", lambda *args, **kwargs: image)
    graph = GrafEksport(id="samlet", tittel="Eksakt valgt grafvisning", bilde="data:image/png;base64," + base64.b64encode(image).decode())
    data = rapport_docx.lag_rapport_docx(rapport, grafer=[graph])
    doc = Document(BytesIO(data)); text = innhold(doc)
    assert "Eksakt valgt grafvisning" in text
    for r in selected:
        assert f"{_tall(r.pris_kr)} kr" in text
    for _, label, q, h, v, tau in lag_referansepunkter_for_rapport(selected, resultat.input):
        assert label in text
        assert _tall(q, 1) in text and _tall(h) in text
        assert _tall(v, 3) in text and _tall(tau, 3) in text
    assert "Utvalgte beregnede kurvepunkter" in text
    with ZipFile(BytesIO(data)) as package:
        assert image in [package.read(name) for name in package.namelist() if name.startswith("word/media/")]


def test_word_uten_godkjente_pastar_ikke_at_krav_er_oppfylt(resultat):
    resultat.anbefalt = None; resultat.godkjente = []
    rapport = lag_rapportdata(resultat)
    doc = Document(BytesIO(rapport_docx.lag_rapport_docx(rapport)))
    assert "Ingen anbefalt løsning" in innhold(doc)
    table = next(t for t in doc.tables if t.cell(0, 0).text == "Kriterium")
    assert all(row.cells[-1].text == "Ikke vurdert" for row in table.rows[1:])


@pytest.mark.parametrize("suffix,mime,filename", [
    ("docx", rapport_docx.DOCX_MIME, "pipeselector-rapport.docx"),
    ("mobile", "application/pdf", "pipeselector-mobilrapport.pdf"),
])
def test_eksport_endepunkter_returnerer_riktig_fil(resultat, suffix, mime, filename, monkeypatch):
    monkeypatch.setattr(api, "_utfor_beregning", lambda _: resultat)
    if suffix == "mobile":
        calls = []
        monkeypatch.setattr(api, "lag_rapport_pdf", lambda report, **kwargs: calls.append(kwargs) or b"%PDF-mobile")
    body = {"input": resultat.input.model_dump(), "rangering": resultat.rangering.model_dump()}
    with TestClient(api.app) as client:
        response = client.post(f"/api/calculations/report/{suffix}", json=body)
    assert response.status_code == 200
    assert response.headers["content-type"] == mime
    assert filename in response.headers["content-disposition"]
    if suffix == "docx":
        assert Document(BytesIO(response.content)).core_properties.author == "PipeSelector"
    else:
        assert calls == [{"mobil": True}]


@pytest.mark.parametrize("suffix", ["docx", "mobile"])
def test_nye_eksporter_validerer_rorutvalg_og_komplett_grafsett(resultat, suffix, monkeypatch):
    monkeypatch.setattr(api, "_utfor_beregning", lambda _: resultat)
    body = {"input": resultat.input.model_dump(), "rangering": resultat.rangering.model_dump(),
            "valgte_ror": [{"dn_od_mm": 99999, "sdr": 17}]}
    with TestClient(api.app) as client:
        assert client.post(f"/api/calculations/report/{suffix}", json=body).status_code == 400
        pipe = resultat.godkjente[0]
        body["valgte_ror"] = [{"dn_od_mm": pipe.dn_od_mm, "sdr": pipe.sdr}]
        body["grafer"] = []
        response = client.post(f"/api/calculations/report/{suffix}", json=body)
        assert response.status_code == 400
        assert "alle grafene" in response.json()["detail"]


def test_word_genereringsfeil_gir_kontrollert_norsk_feil(resultat, monkeypatch):
    monkeypatch.setattr(api, "_utfor_beregning", lambda _: resultat)
    def fail(*args, **kwargs):
        raise RuntimeError("Testfeil")
    monkeypatch.setattr(api, "lag_rapport_docx", fail)
    body = {"input": resultat.input.model_dump(), "rangering": resultat.rangering.model_dump()}
    with TestClient(api.app) as client:
        response = client.post("/api/calculations/report/docx", json=body)
    assert response.status_code == 500
    assert response.json()["detail"] == "Kunne ikke lage Word-rapporten for beregningen."
