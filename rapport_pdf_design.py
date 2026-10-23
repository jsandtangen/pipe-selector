"""Små vektorbyggesteiner for en lesbar beslutningsoversikt."""

from pathlib import Path

import matplotlib
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Flowable

from rapport_felles import _tall

BLEKK = colors.HexColor("#203f39")
DEMPET = colors.HexColor("#65796d")
GRONN = colors.HexColor("#24715f")
LINJE = colors.HexColor("#dce6dd")


def registrer_fonter():
    # Fontene følger en eksisterende avhengighet og støtter norske tegn og τ.
    folder = Path(matplotlib.get_data_path()) / "fonts" / "ttf"
    for name, filename in [("PipeSans", "DejaVuSans.ttf"), ("PipeSansBold", "DejaVuSans-Bold.ttf")]:
        if name not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont(name, str(folder / filename)))
    pdfmetrics.registerFontFamily("PipeSans", normal="PipeSans", bold="PipeSansBold", italic="PipeSans", boldItalic="PipeSansBold")


class RorOversikt(Flowable):
    """Visuelt sammendrag; alle tekniske tall hentes uendret fra rapporten."""

    def __init__(self, rapport, bredde, *, mobil=False):
        super().__init__()
        self.rapport = rapport
        self.width = bredde
        self.height = 272
        self.mobil = mobil

    def draw(self):
        c, w, h = self.canv, self.width, self.height
        a, p = self.rapport.anbefalt, self.rapport.input

        def text(x, y, value, size=10, color=BLEKK, bold=False):
            c.setFillColor(color); c.setFont("PipeSansBold" if bold else "PipeSans", size)
            c.drawString(x, y, str(value))

        text(0, h - 13, "ANBEFALT RØR" if a else "KRAVKONTROLL", 9, DEMPET)
        if not a:
            text(0, h - 58, "Ingen anbefaling", 25, bold=True)
            text(0, h - 86, "Ingen rør oppfyller alle kravene.", 12, DEMPET)
            text(0, h - 113, "Kontroller prosjektgrunnlaget og avviksårsakene.", 10, DEMPET)
            return

        text(0, h - 60, f"DN {_tall(a.dn_od_mm, 0)}", 39 if self.mobil else 44, bold=True)
        text(1, h - 86, f"SDR {a.sdr:g}".replace(".", ","), 15, DEMPET)
        # Et enkelt rørsnitt gir identitet, uten å antyde en ny beregnet geometri.
        x, y, radius = w - 42, h - 58, 34
        c.setFillColor(colors.HexColor("#eff5f0")); c.setStrokeColor(LINJE)
        c.circle(x, y, radius, stroke=1, fill=1)
        c.setStrokeColor(colors.HexColor("#80a895")); c.setLineWidth(1.4)
        c.circle(x, y, radius - 10, stroke=1, fill=0)
        c.setStrokeColor(LINJE); c.setLineWidth(.6)
        c.line(x - 42, y, x - 20, y); c.line(x + 20, y, x + 42, y)
        c.line(x, y - 42, x, y - 20); c.line(x, y + 20, x, y + 42)

        status = "Godkjent i kravkontrollen" if a.godkjent else "Se avvik i kravkontrollen"
        text(0, h - 111, status, 10, GRONN if a.godkjent else colors.HexColor("#926529"))
        text(0, h - 149, "Beregnet kostnad", 10, DEMPET)
        value = _tall(a.pris_mnok)
        text(0, h - 181, value, 29, bold=True)
        unit_x = pdfmetrics.stringWidth(value, "PipeSansBold", 29) + 9
        text(unit_x, h - 179, "MNOK", 11, DEMPET)

        metric_y = 44
        c.setStrokeColor(LINJE); c.setLineWidth(.6); c.line(0, metric_y + 29, w, metric_y + 29)
        values = [
            ("Hastighet", a.vannhastighet_m_s, "m/s", p.min_hastighet_m_s, "Min.", 3),
            ("Skjærspenning", a.skjaerspenning_pa, "Pa", p.min_skjaerspenning_pa, "Min.", 3),
            ("Totalt tap", a.totalt_tap_m, "m", p.maks_totalt_tap_m, "Maks.", 2),
        ]
        for i, (label, value, unit, limit, direction, decimals) in enumerate(values):
            left = i * w / 3
            text(left, metric_y + 11, label, 9, DEMPET)
            number = _tall(value, decimals)
            text(left, metric_y - 13, number, 20 if self.mobil else 23, bold=True)
            text(left, metric_y - 29, f"{unit}  /  {direction.lower()} {_tall(limit, 1)}", 8.5, DEMPET)
