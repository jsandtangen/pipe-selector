"""Felles presentasjonsdata for PDF og redigerbar Word-rapport. Ingen nye beregninger."""

from modeller import RapportData, RorResultat

def _tall(verdi: float, desimaler: int = 2) -> str:
    if verdi != 0 and round(verdi, desimaler) == 0:
        return f"{verdi:.6g}".replace(".", ",")
    return f"{verdi:,.{desimaler}f}".replace(",", " ").replace(".", ",")


def _tall_referansevannforing(q: float, punkttype: str) -> str:
    if punkttype == "Referanse" and q != round(q, 1):
        return str(q).replace(".", ",")
    return _tall(q, 1)


def _rornavn(ror: RorResultat) -> str:
    return f"DN/OD {_tall(ror.dn_od_mm, 0)} SDR {ror.sdr:g}".replace(".", ",")


def _prosjektgrunnlag(rapport: RapportData) -> list[list[str]]:
    p = rapport.input
    rader = [["Prosjektgrunnlag", "Verdi"],
        ["Dimensjonerende vannmengde", f"{_tall(p.qdim_l_s)} l/s"],
        ["Total ledningslengde", f"{_tall(p.lengde_m)} m"],
        ["Lengde i sjø", f"{_tall(p.hent_lengde_sjo_m())} m"],
        ["Lengde på land", f"{_tall(p.lengde_land_m)} m"],
        ["Tillatte SDR-klasser", "; ".join(f"{s:g}".replace(".", ",") for s in p.tillatte_sdr)],
    ]
    strategier = {
        "billigste_godkjent": "Billigste godkjente",
        "best_hydraulisk": "Best hydraulisk",
        "balansert": "Balansert (50 % pris, 25 % hastighet, 25 % skjærspenning)",
        "egendefinert_vekting": "Egendefinert vekting",
    }
    rader.append(["Rangeringsstrategi", strategier[rapport.rangering.strategi]])
    if rapport.rangering.strategi == "best_hydraulisk":
        navn = {"margin_totalt_tap": "Margin til maksimalt totalt tap",
                "margin_skjaerspenning": "Margin over minimum skjærspenning",
                "margin_hastighet": "Margin over minimum vannhastighet"}
        rader.append(["Hydraulisk prioritet", "; ".join(
            f"{i}. {navn[mal]}" for i, mal in enumerate(rapport.rangering.hydraulisk_prioritet, 1)
        )])
    if rapport.rangering.strategi == "egendefinert_vekting":
        navn = {"pris": "Pris", "hastighet": "Hastighet", "skjaerspenning": "Skjærspenning"}
        rader.append(["Oppgitte rangeringsvekter", "; ".join(
            f"{navn[k]}: {_tall(v)}" for k, v in rapport.rangering.vekter.items()
        )])
    return rader


def _beregningsparametere(rapport: RapportData) -> list[list[str]]:
    p = rapport.input
    return [["Beregningsparameter", "Verdi"],
        ["Ruhet", f"{_tall(p.ruhet_mm, 3)} mm"],
        ["Kinematisk viskositet", f"{_tall(p.kinematisk_viskositet_m2_s, 9)} m²/s"],
        ["Sum singulærtapskoeffisienter", _tall(p.sum_singulaertapskoeffisienter)],
        ["Minimum vannhastighet", f"{_tall(p.min_hastighet_m_s)} m/s"],
        ["Minimum skjærspenning", f"{_tall(p.min_skjaerspenning_pa)} Pa"],
        ["Maksimalt totalt tap", f"{_tall(p.maks_totalt_tap_m)} m"],
        ["Dimensjonerende ringspenning", f"{_tall(p.dimensjonerende_ringspenning_mpa)} MPa"],
        ["Rørpris", f"{_tall(p.pris_ror_kr_per_kg)} kr/kg"],
        ["Loddpris", f"{_tall(p.pris_lodd_kr_per_kg)} kr/kg"],
        ["Leggekostnad sjø", f"{_tall(p.pris_legging_sjo_kr_per_kg)} kr/kg"],
        ["Luftfylling, andel", _tall(p.luftfylling_andel)],
        ["Tetthet avløp / PE", f"{_tall(p.rho_avlop_kg_m3)} / {_tall(p.rho_pe_kg_m3)} kg/m³"],
        ["Tetthet saltvann / lodd", f"{_tall(p.rho_saltvann_kg_m3)} / {_tall(p.rho_lodd_kg_m3)} kg/m³"],
        ["Tyngdeakselerasjon", f"{_tall(p.gravitasjon_m_s2)} m/s²"],
        ["Spesifikk vekt vann", f"{_tall(p.spesifikk_vekt_vann_n_m3)} N/m³"],
    ]


def _kriteriestatus(rapport: RapportData) -> list[list[str]]:
    a = rapport.anbefalt
    p = rapport.input
    # Godkjent betyr at samtlige eksisterende kriterier er bestått.
    # Ved manglende/underkjent anbefaling har vi ingen individuell kravstatus.
    status = "Ikke vurdert" if a is None else "Oppfylt" if a.godkjent else "Se avvik"

    def verdi(felt, enhet, desimaler=2):
        return "-" if a is None else f"{_tall(getattr(a, felt), desimaler)} {enhet}".strip()

    return [["Kriterium", "Resultat", "Krav", "Status"],
        ["Vannhastighet", verdi("vannhastighet_m_s", "m/s", 3), f"Min. {_tall(p.min_hastighet_m_s)} m/s", status],
        ["Skjærspenning", verdi("skjaerspenning_pa", "Pa", 3), f"Min. {_tall(p.min_skjaerspenning_pa)} Pa", status],
        ["Totalt tap", verdi("totalt_tap_m", "m"), f"Maks. {_tall(p.maks_totalt_tap_m)} m", status],
        ["SDR-trykk", verdi("trykk_fra_totalt_tap_bar", "bar"), f"Maks. {verdi('tillatt_trykk_bar', 'bar')}" if a else "-", status],
        ["Utvendig diameter", verdi("dn_od_mm", "mm", 0), f"Maks. {verdi('maks_utvendig_diameter_mm', 'mm', 1)}" if a else "-", status],
        ["SDR-klasse", verdi("sdr", "", 1), "Valgt klasse og SDR ≤ 19", status],
    ]


FORBEHOLD = [
    "Beslutningsstøtte. Resultatene må vurderes mot prosjektspesifikke forhold og erstatter ikke detaljprosjektering eller prosjekteringsansvar.",
    "Totalt tap omfatter friksjons- og singulærtap. Statisk løftehøyde er ikke modellert.",
    "Kostnaden omfatter rør, ballast og oppgitt sjøleggekostnad. Øvrige prosjektkostnader inngår ikke.",
    "Sjølengde settes lik total ledningslengde når den ikke er oppgitt. Landlengde gir en egen rørkostnad og trekkes ikke automatisk fra sjølengden.",
    "Tillatt SDR-trykk bruker oppgitt materialspenning. Diameterkontrollen bruker den separate, faste konstanten 6,3 MPa. SDR må være høyst 19.",
]


def tekniske_rader(ror: RorResultat) -> list[list[str]]:
    """Alle beregnede resultater for ett rør, med enheter og presisjon."""
    felt = [
        ("Utvendig diameter DN/OD", "dn_od_mm", "mm", 0),
        ("SDR-klasse", "sdr", "", 1),
        ("Innvendig diameter", "indre_diameter_mm", "mm", 1),
        ("Vannhastighet", "vannhastighet_m_s", "m/s", 3),
        ("Skjærspenning", "skjaerspenning_pa", "Pa", 3),
        ("Friksjonstap", "friksjonstap_m", "m", 2),
        ("Singulærtap", "singulaertap_m", "m", 2),
        ("Totalt tap", "totalt_tap_m", "m", 2),
        ("Reynolds-tall", "reynolds", "", 0),
        ("Darcy friksjonsfaktor", "friksjonsfaktor", "", 6),
        ("Trykk fra totalt tap", "trykk_fra_totalt_tap_bar", "bar", 2),
        ("Tillatt SDR-trykk", "tillatt_trykk_bar", "bar", 2),
        ("Maks. utvendig diameter ved trykket", "maks_utvendig_diameter_mm", "mm", 1),
        ("Vekt PE, teoretisk", "vekt_pe_teoretisk_kg_m", "kg/m", 2),
        ("Vekt avløp ved valgt fylling", "vekt_avlop_kg_m", "kg/m", 2),
        ("Oppdrift", "oppdrift_kg_m", "kg/m", 2),
        ("Netto oppdrift", "netto_oppdrift_kg_m", "kg/m", 2),
        ("Betongballast", "vekt_lodd_kg_m", "kg/m", 2),
        ("Beregnet kostnad", "pris_kr", "kr", 2),
    ]
    return [["Beregnet verdi", "Resultat"], *[
        [tittel, f"{_tall(getattr(ror, navn), desimaler)} {enhet}".strip()]
        for tittel, navn, enhet, desimaler in felt
    ]]


