"""Rolige rapportfigurer fra eksisterende resultater og kurvedata."""

from io import BytesIO

import numpy as np
from matplotlib.figure import Figure
from matplotlib.backends.backend_agg import FigureCanvasAgg

from plotting import beregn_ledningskarakteristikk_data

FARGER = ["#24715f", "#65819b", "#b17d55", "#847797", "#849051", "#4b8f92"]
BLEKK = "#203f39"
DEMPET = "#687b72"


def _png(fig):
    buffer = BytesIO()
    FigureCanvasAgg(fig)
    fig.savefig(buffer, format="png", dpi=220, facecolor="white", bbox_inches="tight")
    return buffer.getvalue()


def _akser(ax):
    ax.set_facecolor("white")
    ax.spines[["top", "right"]].set_visible(False)
    for spine in ["left", "bottom"]:
        ax.spines[spine].set_color("#dbe4dd")
    ax.tick_params(colors=DEMPET, labelsize=9, length=0, pad=7)
    ax.grid(axis="y", color="#edf1ed", linewidth=.7)
    ax.set_axisbelow(True)
    ax.xaxis.label.set_color(DEMPET)
    ax.yaxis.label.set_color(DEMPET)


def lag_sammenligningsgraf_for_rapport(ror, anbefalt, *, grafpar="hydraulikk", mobil=False):
    """Sammenligner API-verdier direkte; endrer verken utvalg eller rangering."""
    felt = (
        [("vannhastighet_m_s", "Vannhastighet", "m/s", 3), ("skjaerspenning_pa", "Skjærspenning", "Pa", 3)]
        if grafpar == "hydraulikk" else
        [("totalt_tap_m", "Totalt tap", "m", 2), ("pris_mnok", "Beregnet kostnad", "MNOK", 2)]
    )
    fig = Figure(figsize=(4.4 if mobil else 7.8, max(4.4, len(ror) * .88 + 1.9)), layout="constrained")
    for i, (navn, tittel, enhet, desimaler) in enumerate(felt, 1):
        ax = fig.add_subplot(2, 1, i)
        values = [getattr(r, navn) for r in ror]
        labels = [f"DN{r.dn_od_mm:g} · SDR {r.sdr:g}".replace(".", ",") for r in ror]
        colors = [FARGER[0] if anbefalt and (r.dn_od_mm, r.sdr) == (anbefalt.dn_od_mm, anbefalt.sdr) else "#b6c9bf" for r in ror]
        y = np.arange(len(ror))
        ax.barh(y, values, color=colors, height=.42, zorder=3)
        ax.set_yticks(y, labels, fontsize=9)
        # Keep a single alternative as a slim bar, with the same calm spacing.
        ax.set_ylim(-.7, len(ror) - .3)
        ax.invert_yaxis()
        ax.set_title(f"{tittel}  /  {enhet}", loc="left", fontsize=11, color=BLEKK, pad=16, weight="normal")
        high = max(values, default=0) or 1
        ax.set_xlim(0, high * 1.28)
        for row, value in enumerate(values):
            ax.text(value + high * .025, row, f"{value:.{desimaler}f}".replace(".", ","), va="center", fontsize=9, color=BLEKK)
        _akser(ax)
        ax.spines[["left", "bottom"]].set_visible(False)
        ax.tick_params(axis="x", bottom=False, labelbottom=False)
        ax.grid(False)
    return _png(fig)


def _kurve(ror, parametere, *, samlet, mobil):
    maximum = 450 if samlet else 400
    referanser = () if samlet else tuple(dict.fromkeys(parametere.referansevannforinger_l_s))
    referansetap = []
    fig = Figure(figsize=(4.4 if mobil else 7.8, 4.1 if mobil else 4.4), layout="constrained")
    ax = fig.add_subplot()
    for i, r in enumerate(ror):
        q, _, tap, shear = beregn_ledningskarakteristikk_data(
            DN=r.dn_od_mm, SDR=r.sdr, parametere=parametere,
            q_min=1, q_maks=maximum, antall=maximum, q_referanser=referanser,
        )
        q, tap, shear = np.asarray(q), np.asarray(tap), np.asarray(shear)
        color = FARGER[i % len(FARGER)]
        label = f"DN{r.dn_od_mm:g} · SDR {r.sdr:g}".replace(".", ",")
        ax.plot(q, tap, color=color, lw=1, alpha=.3)
        valid = (shear >= parametere.min_skjaerspenning_pa) & (tap <= parametere.maks_totalt_tap_m)
        ax.plot(q, np.where(valid, tap, np.nan), color=color, lw=2.2, label=label)
        # Qdim-verdier tas direkte fra resultatet, ikke fra en ny interpolasjon.
        ax.scatter([parametere.qdim_l_s], [r.totalt_tap_m], color=color, s=25, zorder=5)
        if referanser:
            h = tap[np.searchsorted(q, referanser)]
            referansetap.extend(h)
            vannforinger = ' og '.join(f'{x:g}'.replace('.', ',') for x in referanser)
            ax.scatter(referanser, h, facecolors='white', edgecolors=color, s=25, zorder=4,
                       label=f"Referanse: {vannforinger} l/s")
    ax.axhline(parametere.maks_totalt_tap_m, color="#a1afa4", lw=1, linestyle=(0, (4, 4)))
    ax.axvline(parametere.qdim_l_s, color="#c1cdc3", lw=1, linestyle=(0, (2, 4)))
    ax.set_xlim(0, max(maximum, parametere.qdim_l_s * 1.05, max(referanser, default=0) * 1.05))
    upper = max(parametere.maks_totalt_tap_m * 1.2, max(referansetap, default=0) * 1.15,
                *(r.totalt_tap_m * 1.15 for r in ror))
    ax.set_ylim(0, upper)
    ax.set_xlabel("Vannmengde  /  l/s", fontsize=10, labelpad=10)
    ax.set_ylabel("Totalt tap  /  m", fontsize=10, labelpad=10)
    _akser(ax)
    limit = f"{parametere.maks_totalt_tap_m:g}".replace(".", ",")
    ax.text(.99, .98, f"Maks. tap {limit} m",
            transform=ax.transAxes, ha="right", va="top", fontsize=8, color=DEMPET)
    ax.legend(loc="upper left", frameon=False, fontsize=8, labelcolor=BLEKK)
    return _png(fig)


def lag_ledningsgrafer_for_rapport(ror, parametere, *, mobil=False):
    if not ror:
        return []
    return [
        ("Samlet ledningskarakteristikk", _kurve(ror, parametere, samlet=True, mobil=mobil)),
        *[(f"Ledningskarakteristikk DN{r.dn_od_mm:g} {r.sdr_navn}",
           _kurve([r], parametere, samlet=False, mobil=mobil)) for r in ror],
    ]
