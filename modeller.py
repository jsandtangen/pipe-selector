"""Validerte inndata, rangeringsvalg og resultater for PipeSelector."""

from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

Referansevannforing = Annotated[float, Field(gt=0, allow_inf_nan=False)]


class BeregningsInput(BaseModel):
    qdim_l_s: float = Field(
        ...,
        gt=0,
        description="Dimensjonerende vannmengde [l/s]. Må oppgis av bruker.",
    )
    qdim_kilde: str = Field(
        default="manual",
        description="Kilde til Qdim. Kun manuell inntasting er implementert.",
    )
    lengde_m: float = Field(
        ..., gt=0, description="Total ledningslengde [m]. Må oppgis av bruker."
    )
    tillatte_sdr: list[float] = Field(
        ...,
        min_length=1,
        description=(
            "SDR-klasser som er tillatt å vurdere for dette prosjektet. "
            "Har bevisst ingen standardverdi - hvilke SDR-/trykklasser som "
            "er egnet varierer fra prosjekt til prosjekt og må velges "
            "eksplisitt hver gang."
        ),
    )

    lengde_sjo_m: Optional[float] = Field(
        default=None,
        ge=0,
        description=(
            "Lengde lagt i sjø [m]. Standard: hele ledningslengden dersom "
            "ikke oppgitt (bruk hent_lengde_sjo_m())."
        ),
    )
    lengde_land_m: float = Field(default=0.0, ge=0, description="Lengde lagt på land [m]")

    ruhet_mm: float = Field(default=0.5, ge=0, description="Absolutt ruhet [mm]")
    kinematisk_viskositet_m2_s: float = Field(default=0.000001309, gt=0)
    sum_singulaertapskoeffisienter: float = Field(
        default=5.0, ge=0, description="Sum singulærtapskoeffisienter, Tk"
    )
    maks_totalt_tap_m: float = Field(default=70.0, gt=0)
    min_hastighet_m_s: float = Field(default=1.0, ge=0)
    min_skjaerspenning_pa: float = Field(default=2.0, ge=0)

    pris_ror_kr_per_kg: float = Field(default=60.0, ge=0)
    pris_lodd_kr_per_kg: float = Field(default=8.0, ge=0)
    pris_legging_sjo_kr_per_kg: float = Field(default=0.0, ge=0)

    dimensjonerende_ringspenning_mpa: float = Field(
        default=8.0,
        gt=0,
        description=(
            "Dimensjonerende ringspenning/materialspenning σ [MPa], brukt til "
            "å beregne tillatt innvendig trykk per SDR-klasse: p = 2σ/(SDR-1). "
            "Standard 8,0 MPa tilsvarer PE100 med sikkerhetsfaktor C=1,25 "
            "(EN 12201). Bør overstyres dersom prosjektet bruker et annet "
            "materiale eller en annen sikkerhetsfaktor."
        ),
    )

    gravitasjon_m_s2: float = Field(default=9.81, gt=0)
    spesifikk_vekt_vann_n_m3: float = Field(default=9806.65, gt=0)
    rho_avlop_kg_m3: float = Field(default=1000.0, gt=0)
    rho_pe_kg_m3: float = Field(default=980.0, gt=0)
    rho_saltvann_kg_m3: float = Field(default=1030.0, gt=0)
    rho_lodd_kg_m3: float = Field(default=2360.0, gt=0)
    luftfylling_andel: float = Field(default=0.60, ge=0, le=1)
    referansevannforinger_l_s: tuple[Referansevannforing, Referansevannforing] = Field(
        default=(150.0, 300.0), description="To referansevannføringer for ledningskarakteristikk [l/s].",
    )

    @field_validator("tillatte_sdr")
    @classmethod
    def _sjekk_positive_sdr(cls, verdi):
        if any(sdr <= 0 for sdr in verdi):
            raise ValueError("Alle SDR-verdier i tillatte_sdr må være positive.")
        return verdi

    def hent_lengde_sjo_m(self) -> float:
        """Returnerer lengde_sjo_m, eller lengde_m dersom ikke eksplisitt satt."""
        return self.lengde_sjo_m if self.lengde_sjo_m is not None else self.lengde_m


class RorResultat(BaseModel):
    """Beregningsresultat for én DN/SDR-kombinasjon."""

    dn_od_mm: float
    sdr: float
    sdr_navn: str
    indre_diameter_mm: float

    vannhastighet_m_s: float
    reynolds: float
    friksjonsfaktor: float
    friksjonstap_m: float
    singulaertap_m: float
    totalt_tap_m: float
    skjaerspenning_pa: float

    trykk_fra_totalt_tap_bar: float
    tillatt_trykk_bar: float
    maks_utvendig_diameter_mm: float

    vekt_pe_teoretisk_kg_m: float
    vekt_avlop_kg_m: float
    oppdrift_kg_m: float
    netto_oppdrift_kg_m: float
    vekt_lodd_kg_m: float

    pris_kr: float
    pris_mnok: float

    godkjent: bool
    avviksarsaker: list[str] = Field(default_factory=list)


HydrauliskMargin = Literal["margin_totalt_tap", "margin_skjaerspenning", "margin_hastighet"]
VektNavn = Literal["pris", "hastighet", "skjaerspenning"]


class RangeringsValg(BaseModel):
    """
    Velger strategi blant godkjente alternativer.

    Balansert vekter pris/hastighet/skjærspenning med 50/25/25 prosent.
    Egne vekter normaliseres automatisk. Totalt tap er bare et absolutt krav.
    """

    strategi: Literal[
        "billigste_godkjent",
        "best_hydraulisk",
        "balansert",
        "egendefinert_vekting",
    ]

    hydraulisk_prioritet: Optional[list[HydrauliskMargin]] = Field(
        default=None,
        description=(
            "Prioritert rekkefølge av hydrauliske marginer, brukt kun når "
            "strategi='best_hydraulisk'. Første element avgjør rangeringen, "
            "uavgjort brytes av neste element osv."
        ),
    )

    vekter: Optional[dict[VektNavn, float]] = Field(
        default=None,
        description=(
            "Vekter for pris/hastighet/skjærspenning, brukt kun når "
            "strategi='egendefinert_vekting'. Trenger ikke summere til 1,0 "
            "eller 100% - normaliseres automatisk."
        ),
    )

    @model_validator(mode="after")
    def _sjekk_felt_for_strategi(self):
        if self.strategi == "best_hydraulisk":
            if not self.hydraulisk_prioritet:
                raise ValueError(
                    "hydraulisk_prioritet må oppgis (minst ett mål) når "
                    "strategi='best_hydraulisk'."
                )
            if len(set(self.hydraulisk_prioritet)) != len(self.hydraulisk_prioritet):
                raise ValueError("hydraulisk_prioritet kan ikke inneholde duplikater.")

        if self.strategi == "egendefinert_vekting":
            if not self.vekter:
                raise ValueError(
                    "vekter må oppgis når strategi='egendefinert_vekting'."
                )
            if any(v <= 0 for v in self.vekter.values()):
                raise ValueError("Alle vekter må være positive.")

        return self


class RorValg(BaseModel):
    """DN/OD og SDR identifiserer ett rør valgt av brukeren."""

    dn_od_mm: float = Field(gt=0)
    sdr: float = Field(gt=2)


class RorGrafValg(RorValg):
    """DN/OD og SDR identifiserer ett rør til grafvisning."""


class BeregningsResultat(BaseModel):
    """Samlet resultat av én pumpeledningsberegning."""

    input: BeregningsInput
    rangering: RangeringsValg
    alle_resultater: list[RorResultat]
    godkjente: list[RorResultat]
    underkjente: list[RorResultat]
    anbefalt: Optional[RorResultat] = None
    anbefalingsbegrunnelse: Optional[str] = None


MAKS_VURDERING_TEGN = 3000


class RapportData(BaseModel):
    """Strukturert datagrunnlag for en teknisk rapport."""

    input: BeregningsInput
    rangering: RangeringsValg
    antall_beregnet: int = Field(ge=0)
    antall_godkjent: int = Field(ge=0)
    antall_underkjent: int = Field(ge=0)
    anbefalt: Optional[RorResultat] = None
    anbefalingsbegrunnelse: Optional[str] = None
    sammenlignede_alternativer: list[RorResultat] = Field(default_factory=list)
    faglig_vurdering: Optional[str] = Field(default=None, max_length=MAKS_VURDERING_TEGN)
