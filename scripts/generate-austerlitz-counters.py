#!/usr/bin/env python3
"""
Austerlitz Print-and-Play (PnP) counter sheet — U.S. Letter (8.5" x 11").

Each counter is an exact 12.5 mm square, laid out side-by-side (0 mm gutter)
in contiguous rectangular cutting blocks with exterior crop/cut tick marks so
the sheet can be mounted to cardboard/chipboard with adhesive and sliced with
straight ruler passes.

Unit type and echelon follow MIL-STD-2525: a rectangular frame, the infantry
saltire, the cavalry slash, or the field-artillery disc, and the echelon
amplifier above the frame. Strength sits in the lower left and movement in the
lower right. The line under the name is the demoralization parent in rules.md.

All text is converted to vector SVG paths for 100% font-independent print
fidelity, and exported directly to a U.S. Letter vector PDF via headless Chrome.
"""

from __future__ import annotations

import importlib.util
import shutil
import subprocess
import tempfile
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
SETUP = ROOT / "scripts" / "generate-austerlitz-setup.py"
OUT_SVG = ROOT / "docs" / "scenarios" / "austerlitz" / "counters.svg"
OUT_PDF = ROOT / "docs" / "scenarios" / "austerlitz" / "counters-letter.pdf"

# U.S. Letter portrait (8.5 in x 11.0 in) in millimeters
PAGE_W = 215.9
PAGE_H = 279.4

SIDE = 12.5
SAFE = 0.25
# Ink stays this far inside the cut. The 0.25 mm line is the limit.
INK = 0.36

# Grid alignment: 14 columns = 175.0 mm, centered horizontally on U.S. Letter
# (20.45 mm left/right margin — well inside printer margins and roomy for crop marks).
MAX_COLS = 14
GRID_X = (PAGE_W - MAX_COLS * SIDE) / 2.0  # 20.45 mm
CROP_GAP = 1.2
CROP_LEN = 4.2

# Field, ink. French is blue on white for clear low-light contrast against
# Austrian Habsburg yellow and Russian dark green.
COLORS = {
    "fr": ("#FFFFFF", "#1B4F9C"),
    "at": ("#F2C200", "#1A1A1A"),
    "ru": ("#16613C", "#FFFFFF"),
}
# Thinner, lighter French border hugging the edge with clean breathing room around digits/echelons.
FRENCH_BORDER = "#7CA7D9"
FRENCH_BORDER_STROKE = 0.16
FRENCH_BORDER_INSET = 0.14

# Short mark printed on the counter. It is the parent a loss tallies against.
PARENT = {
    "au-fr-suchet": "LANNES",
    "au-fr-caffarelli": "LANNES",
    "au-fr-trelliard": "LANNES",
    "au-fr-arty-v": "LANNES",
    "au-fr-kellermann": "MURAT",
    "au-fr-milhaud": "MURAT",
    "au-fr-walther": "MURAT",
    "au-fr-beaumont": "MURAT",
    "au-fr-nansouty": "MURAT",
    "au-fr-hautpoul": "MURAT",
    "au-fr-arty-cav": "MURAT",
    "au-fr-sthilaire": "ST-HIL",
    "au-fr-vandamme": "VANDAM",
    "au-fr-arty-iv": "ST-HIL",
    "au-fr-legrand": "HOLD",
    "au-fr-legrand-telnitz": "HOLD",
    "au-fr-margaron": "HOLD",
    "au-fr-oudinot": "RESERVE",
    "au-fr-gd-inf": "RESERVE",
    "au-fr-gd-lt": "RESERVE",
    "au-fr-gd-hvy": "RESERVE",
    "au-fr-gd-arty": "RESERVE",
    "au-fr-rivaud": "BERNAD",
    "au-fr-drouet": "BERNAD",
    "au-fr-arty-i": "BERNAD",
    "au-fr-friant": "FRIANT",
    "au-fr-bourcier": "FRIANT",
    "au-fr-arty-iii": "FRIANT",
    "au-at-carneville": "KIEN",
    "au-at-stutterheim": "KIEN",
    "au-at-nostitz": "KIEN",
    "au-at-mliechtenstein": "KIEN",
    "au-at-arty-kien": "KIEN",
    "au-ru-lowis": "1 COL",
    "au-ru-urusov": "1 COL",
    "au-ru-urusov-2": "1 COL",
    "au-ru-arty-1": "1 COL",
    "au-ru-olsufiev": "2 COL",
    "au-ru-kamensky-s": "2 COL",
    "au-ru-arty-2": "2 COL",
    "au-ru-muller": "3 COL",
    "au-ru-selekhov": "3 COL",
    "au-ru-arty-3": "3 COL",
    "au-ru-vodniansky": "4 COL",
    "au-at-rottermund": "4 COL",
    "au-at-jurczik": "4 COL",
    "au-ru-arty-4": "4 COL",
    "au-at-hohenlohe": "5 COL",
    "au-ru-uvarov": "5 COL",
    "au-ru-gladkov": "5 COL",
    "au-ru-arty-5": "5 COL",
    "au-ru-dolgorukov": "BAGR",
    "au-ru-kamensky-n": "BAGR",
    "au-ru-engelhardt": "BAGR",
    "au-ru-wittgenstein": "BAGR",
    "au-ru-voropaitzky": "BAGR",
    "au-ru-chaplits": "BAGR",
    "au-ru-arty-bag": "BAGR",
    "au-ru-gd-inf": "RU GD",
    "au-ru-gd-gren": "RU GD",
    "au-ru-gd-hvy": "RU GD",
    "au-ru-gd-lt": "RU GD",
    "au-ru-gd-arty": "RU GD",
}

# Contiguous side-by-side cutting rows, keeping every parent formation intact
# on its own row with zero split formations:
# - French (28 units): 14 x 2 exact (0 empty cells)
#   Row 1 (14): Lannes (4) + Murat (7) + Bernadotte (3)
#   Row 2 (14): Reserve (5) + Saint-Hilaire (2) + Vandamme (1) + Goldbach (3) + Friant (3)
# - Allied (35 units): 12 x 3 (35 units + 1 trim filler cell in slot 36)
#   Row 1 (12): Kienmayer (5) + 1st Col (4) + 2nd Col (3)
#   Row 2 (12): 3rd Col (3) + 4th Col (4) + Russian Guard (5)
#   Row 3 (11+1): 5th Col (4) + Bagration (7) + trim filler
FRENCH_ROWS: list[list[str]] = [
    [
        "au-fr-suchet", "au-fr-caffarelli", "au-fr-trelliard", "au-fr-arty-v",
        "au-fr-kellermann", "au-fr-milhaud", "au-fr-walther", "au-fr-beaumont",
        "au-fr-nansouty", "au-fr-hautpoul", "au-fr-arty-cav",
        "au-fr-rivaud", "au-fr-drouet", "au-fr-arty-i",
    ],
    [
        "au-fr-gd-inf", "au-fr-gd-hvy", "au-fr-gd-lt", "au-fr-gd-arty", "au-fr-oudinot",
        "au-fr-sthilaire", "au-fr-arty-iv",
        "au-fr-vandamme",
        "au-fr-legrand", "au-fr-legrand-telnitz", "au-fr-margaron",
        "au-fr-friant", "au-fr-bourcier", "au-fr-arty-iii",
    ],
]

ALLIED_ROWS: list[list[str | None]] = [
    [
        "au-at-carneville", "au-at-stutterheim", "au-at-nostitz",
        "au-at-mliechtenstein", "au-at-arty-kien",
        "au-ru-lowis", "au-ru-urusov", "au-ru-urusov-2", "au-ru-arty-1",
        "au-ru-olsufiev", "au-ru-kamensky-s", "au-ru-arty-2",
    ],
    [
        "au-ru-muller", "au-ru-selekhov", "au-ru-arty-3",
        "au-ru-vodniansky", "au-at-rottermund", "au-at-jurczik", "au-ru-arty-4",
        "au-ru-gd-inf", "au-ru-gd-gren", "au-ru-gd-hvy", "au-ru-gd-lt", "au-ru-gd-arty",
    ],
    [
        "au-at-hohenlohe", "au-ru-uvarov", "au-ru-gladkov", "au-ru-arty-5",
        "au-ru-dolgorukov", "au-ru-kamensky-n", "au-ru-engelhardt",
        "au-ru-wittgenstein", "au-ru-voropaitzky", "au-ru-chaplits", "au-ru-arty-bag",
        None,  # Trim filler cell to complete the 12x3 rectangle
    ],
]

# Tabletop play markers (12 x 2 = 24 markers), aligned to columns 0..12
# Each tuple: (id, top_line, bottom_line, bg, fg, border_color)
MARKER_ROWS: list[list[tuple[str, str, str, str, str, str | None]]] = [
    [
        ("mk-fr-ctrl-1", "FRENCH", "CONTROL", "#FFFFFF", "#1B4F9C", FRENCH_BORDER),
        ("mk-fr-ctrl-2", "FRENCH", "CONTROL", "#FFFFFF", "#1B4F9C", FRENCH_BORDER),
        ("mk-fr-ctrl-3", "FRENCH", "CONTROL", "#FFFFFF", "#1B4F9C", FRENCH_BORDER),
        ("mk-fr-ctrl-4", "FRENCH", "CONTROL", "#FFFFFF", "#1B4F9C", FRENCH_BORDER),
        ("mk-fr-ctrl-5", "FRENCH", "CONTROL", "#FFFFFF", "#1B4F9C", FRENCH_BORDER),
        ("mk-fr-ctrl-6", "FRENCH", "CONTROL", "#FFFFFF", "#1B4F9C", FRENCH_BORDER),
        ("mk-al-ctrl-1", "ALLIED", "CONTROL", "#16613C", "#FFFFFF", None),
        ("mk-al-ctrl-2", "ALLIED", "CONTROL", "#16613C", "#FFFFFF", None),
        ("mk-al-ctrl-3", "ALLIED", "CONTROL", "#16613C", "#FFFFFF", None),
        ("mk-al-ctrl-4", "ALLIED", "CONTROL", "#16613C", "#FFFFFF", None),
        ("mk-turn", "GAME", "TURN", "#1E293B", "#F8FAFC", None),
        ("mk-fog", "MORNING", "FOG HOLD", "#E2E8F0", "#1E293B", "#94A3B8"),
    ],
    [
        ("mk-demor-1", "DEMOR.", "-1 SHIFT", "#DC2626", "#FFFFFF", None),
        ("mk-demor-2", "DEMOR.", "-1 SHIFT", "#DC2626", "#FFFFFF", None),
        ("mk-demor-3", "DEMOR.", "-1 SHIFT", "#DC2626", "#FFFFFF", None),
        ("mk-demor-4", "DEMOR.", "-1 SHIFT", "#DC2626", "#FFFFFF", None),
        ("mk-demor-5", "DEMOR.", "-1 SHIFT", "#DC2626", "#FFFFFF", None),
        ("mk-demor-6", "DEMOR.", "-1 SHIFT", "#DC2626", "#FFFFFF", None),
        ("mk-shat-1", "SHATTERED", "NO RALLY", "#1F2937", "#FDE047", None),
        ("mk-shat-2", "SHATTERED", "NO RALLY", "#1F2937", "#FDE047", None),
        ("mk-iso-1", "ISOLATED", "NO LoC", "#EA580C", "#FFFFFF", None),
        ("mk-iso-2", "ISOLATED", "NO LoC", "#EA580C", "#FFFFFF", None),
        ("mk-iso-3", "ISOLATED", "NO LoC", "#EA580C", "#FFFFFF", None),
        ("mk-iso-4", "ISOLATED", "NO LoC", "#EA580C", "#FFFFFF", None),
    ],
]

# Friendly ground frame is 3:2 in MIL-STD-2525 (150 by 100).
FRAME_H = 5.05
FRAME_W = FRAME_H * 1.5
FRAME_STROKE = 0.22 * 1.2
ICON_STROKE = 0.32 * 1.2
ECHELON_SIZE = 1.45 * 1.5
ECHELON_JOIN = 0.12
NAME_SIZE = 1.45 * 1.1 * 1.05
NAME_FLOOR = 1.05 * 1.1 * 1.05
PARENT_SIZE = 1.15 * 1.1 * 1.05
PARENT_FLOOR = 0.90 * 1.1 * 1.05
NAME_DROP = 0.2
FACTOR_SIZE = 2.05 * 1.25 * 1.6
FACTOR_EDGE = 0.4
ARTILLERY_R = 0.92

FONT_DIR = Path("/usr/share/fonts/truetype/liberation")
NARROW_BOLD = FONT_DIR / "LiberationSansNarrow-Bold.ttf"
SANS_BOLD = FONT_DIR / "LiberationSans-Bold.ttf"


class Face:
    def __init__(self, path: Path) -> None:
        self.font = TTFont(path)
        self.glyphs = self.font.getGlyphSet()
        self.cmap = self.font.getBestCmap()
        self.upem = self.font["head"].unitsPerEm
        self.hmtx = self.font["hmtx"]

    def width(self, text: str, size: float) -> float:
        scale = size / self.upem
        return sum(self.hmtx[self._name(ch)][0] for ch in text) * scale

    def ink(self, text: str, size: float) -> tuple[float, float, float, float]:
        """Above the baseline, below it, and the ink's left and right
        edges measured from the pen start."""
        scale = size / self.upem
        cursor = 0.0
        above = below = 0.0
        left = None
        right = None
        for ch in text:
            name = self._name(ch)
            pen = BoundsPen(self.glyphs)
            self.glyphs[name].draw(pen)
            advance = self.hmtx[name][0]
            if pen.bounds is not None:
                xmin, ymin, xmax, ymax = pen.bounds
                above = max(above, ymax * scale)
                below = max(below, -ymin * scale)
                edge_l = (cursor + xmin) * scale
                edge_r = (cursor + xmax) * scale
                left = edge_l if left is None else min(left, edge_l)
                right = edge_r if right is None else max(right, edge_r)
            cursor += advance
        if left is None:
            left = right = 0.0
        return above, below, left, right

    def path(self, text: str, size: float, x: float, y: float) -> str:
        scale = size / self.upem
        cursor = 0.0
        parts: list[str] = []
        for ch in text:
            name = self._name(ch)
            pen = SVGPathPen(self.glyphs)
            self.glyphs[name].draw(
                TransformPen(pen, (scale, 0, 0, -scale, x + cursor * scale, y))
            )
            command = pen.getCommands()
            if command:
                parts.append(command)
            cursor += self.hmtx[name][0]
        return " ".join(parts)

    def _name(self, ch: str) -> str:
        try:
            return self.cmap[ord(ch)]
        except KeyError as exc:
            raise SystemExit(f"font has no {ch!r}") from exc


def fit(face: Face, text: str, max_width: float, size: float, floor: float) -> float:
    while size > floor and face.width(text, size) > max_width:
        size -= 0.05
    return size


def num(value: float) -> str:
    return f"{value:.3f}".rstrip("0").rstrip(".")


def symbol_layout(narrow: Face, sans: Face, names: list[str]) -> dict:
    """One set of baselines for the whole sheet, so a row of counters lines up."""
    above = max(sans.ink(mark, ECHELON_SIZE)[0] for mark in ("X", "XX", "III"))
    echelon_baseline = INK + above
    frame_y = echelon_baseline - ECHELON_JOIN + FRAME_STROKE / 2
    frame_x = (SIDE - FRAME_W) / 2
    frame_bottom = frame_y + FRAME_H + FRAME_STROKE / 2

    factor_above = 0.0
    factor_below = 0.0
    for digit in "12345678":
        rise, drop, _, _ = sans.ink(digit, FACTOR_SIZE)
        factor_above = max(factor_above, rise)
        factor_below = max(factor_below, drop)
    factor_baseline = SIDE - FACTOR_EDGE - factor_below
    factor_top = factor_baseline - factor_above

    name_above = 0.0
    name_below = 0.0
    for name in names:
        size = fit(narrow, name, 11.0, NAME_SIZE, NAME_FLOOR)
        rise, drop, _, _ = narrow.ink(name, size)
        name_above = max(name_above, rise)
        name_below = max(name_below, drop)
    parent_above, parent_below, _, _ = narrow.ink("RESERVE", PARENT_SIZE)

    band = factor_top - frame_bottom
    content = name_above + name_below + parent_above + parent_below
    gap = (band - content) / 3
    name_baseline = frame_bottom + gap + name_above + NAME_DROP
    parent_baseline = name_baseline + name_below + gap + parent_above
    return {
        "frame_x": frame_x,
        "frame_y": frame_y,
        "echelon_baseline": echelon_baseline,
        "name_baseline": name_baseline,
        "parent_baseline": parent_baseline,
        "factor_baseline": factor_baseline,
        "gap": gap,
    }


def counter_paths(face_name: Face, face_factor: Face, piece: tuple, layout: dict) -> list[str]:
    ident, name, nation, kind, echelon, cs, ma = piece[:7]
    field, ink = COLORS[nation]
    parent = PARENT[ident]
    parts: list[str] = []

    def add(element: str) -> None:
        parts.append(element)

    add(f'<rect x="0" y="0" width="{SIDE}" height="{SIDE}" fill="{field}"/>')
    if nation == "fr":
        # Lighter, 50% thinner blue border inset inside the 0.25 mm cut safe zone.
        add(
            f'<rect x="{num(FRENCH_BORDER_INSET)}" y="{num(FRENCH_BORDER_INSET)}" '
            f'width="{num(SIDE - 2 * FRENCH_BORDER_INSET)}" height="{num(SIDE - 2 * FRENCH_BORDER_INSET)}" '
            f'fill="none" stroke="{FRENCH_BORDER}" stroke-width="{num(FRENCH_BORDER_STROKE)}"/>'
        )

    frame_x = layout["frame_x"]
    frame_y = layout["frame_y"]
    x1 = frame_x + FRAME_W
    y1 = frame_y + FRAME_H
    add(
        f'<rect x="{num(frame_x)}" y="{num(frame_y)}" width="{num(FRAME_W)}" height="{num(FRAME_H)}" '
        f'fill="none" stroke="{ink}" stroke-width="{num(FRAME_STROKE)}"/>'
    )

    if kind == "inf":
        add(
            f'<path fill="none" stroke="{ink}" stroke-width="{num(ICON_STROKE)}" '
            f'stroke-linecap="butt" '
            f'd="M {num(frame_x)} {num(frame_y)} L {num(x1)} {num(y1)} '
            f'M {num(frame_x)} {num(y1)} L {num(x1)} {num(frame_y)}"/>'
        )
    elif kind == "cav":
        add(
            f'<path fill="none" stroke="{ink}" stroke-width="{num(ICON_STROKE)}" '
            f'stroke-linecap="butt" '
            f'd="M {num(frame_x)} {num(y1)} L {num(x1)} {num(frame_y)}"/>'
        )
    elif kind == "arty":
        add(
            f'<circle cx="{num(frame_x + FRAME_W / 2)}" cy="{num(frame_y + FRAME_H / 2)}" '
            f'r="{num(ARTILLERY_R)}" fill="{ink}"/>'
        )
    else:
        raise SystemExit(f"unknown kind {kind}")

    if echelon:
        width = face_factor.width(echelon, ECHELON_SIZE)
        add(
            f'<path fill="{ink}" d="{face_factor.path(echelon, ECHELON_SIZE, (SIDE - width) / 2, layout["echelon_baseline"])}"/>'
        )

    name_size = fit(face_name, name, 10.8, NAME_SIZE, NAME_FLOOR)
    name_w = face_name.width(name, name_size)
    add(
        f'<path fill="{ink}" d="{face_name.path(name, name_size, (SIDE - name_w) / 2, layout["name_baseline"])}"/>'
    )

    parent_size = fit(face_name, parent, 10.8, PARENT_SIZE, PARENT_FLOOR)
    parent_w = face_name.width(parent, parent_size)
    add(
        f'<path fill="{ink}" d="{face_name.path(parent, parent_size, (SIDE - parent_w) / 2, layout["parent_baseline"])}"/>'
    )

    factor_baseline = layout["factor_baseline"]
    cs_text = str(cs)
    ma_text = str(ma)
    _, _, cs_left, _ = face_factor.ink(cs_text, FACTOR_SIZE)
    _, _, _, ma_right = face_factor.ink(ma_text, FACTOR_SIZE)
    add(
        f'<path fill="{ink}" d="{face_factor.path(cs_text, FACTOR_SIZE, FACTOR_EDGE - cs_left, factor_baseline)}"/>'
    )
    add(
        f'<path fill="{ink}" d="{face_factor.path(ma_text, FACTOR_SIZE, SIDE - FACTOR_EDGE - ma_right, factor_baseline)}"/>'
    )
    return parts


def marker_paths(
    face_name: Face,
    face_factor: Face,
    top_line: str,
    bottom_line: str,
    bg: str,
    fg: str,
    border: str | None,
) -> list[str]:
    parts: list[str] = [f'<rect x="0" y="0" width="{SIDE}" height="{SIDE}" fill="{bg}"/>']
    if border:
        parts.append(
            f'<rect x="{num(FRENCH_BORDER_INSET)}" y="{num(FRENCH_BORDER_INSET)}" '
            f'width="{num(SIDE - 2 * FRENCH_BORDER_INSET)}" height="{num(SIDE - 2 * FRENCH_BORDER_INSET)}" '
            f'fill="none" stroke="{border}" stroke-width="{num(FRENCH_BORDER_STROKE)}"/>'
        )
    s1 = fit(face_factor, top_line, 10.6, 2.35, 1.45)
    w1 = face_factor.width(top_line, s1)
    parts.append(
        f'<path fill="{fg}" d="{face_factor.path(top_line, s1, (SIDE - w1) / 2, 5.55)}"/>'
    )
    s2 = fit(face_name, bottom_line, 10.6, 2.05, 1.35)
    w2 = face_name.width(bottom_line, s2)
    parts.append(
        f'<path fill="{fg}" d="{face_name.path(bottom_line, s2, (SIDE - w2) / 2, 8.95)}"/>'
    )
    return parts


def filler_paths(face_name: Face) -> list[str]:
    """Non-unit filler cell completing a crisp rectangular cutting block."""
    parts = [
        f'<rect x="0" y="0" width="{SIDE}" height="{SIDE}" fill="#F3F4F6"/>',
        f'<line x1="2.2" y1="2.2" x2="{num(SIDE - 2.2)}" y2="{num(SIDE - 2.2)}" stroke="#D1D5DB" stroke-width="0.18"/>',
        f'<line x1="{num(SIDE - 2.2)}" y1="2.2" x2="2.2" y2="{num(SIDE - 2.2)}" stroke="#D1D5DB" stroke-width="0.18"/>',
    ]
    lbl = "SPARE"
    sz = 1.85
    w = face_name.width(lbl, sz)
    parts.append(
        f'<path fill="#9CA3AF" d="{face_name.path(lbl, sz, (SIDE - w) / 2, 6.9)}"/>'
    )
    return parts


def grid_cut_guides(x0: float, y0: float, cols: int, rows: int) -> list[str]:
    """Subtle internal hairlines + crisp exterior crop ticks for straightedge cutting."""
    out: list[str] = []
    bw = cols * SIDE
    bh = rows * SIDE

    # Faint internal & boundary hairlines (blade rides directly on the line)
    out.append('<g stroke="#444444" stroke-opacity="0.32" stroke-width="0.10" fill="none">')
    for c in range(cols + 1):
        cx = x0 + c * SIDE
        out.append(f'<line x1="{num(cx)}" y1="{num(y0)}" x2="{num(cx)}" y2="{num(y0 + bh)}"/>')
    for r in range(rows + 1):
        ry = y0 + r * SIDE
        out.append(f'<line x1="{num(x0)}" y1="{num(ry)}" x2="{num(x0 + bw)}" y2="{num(ry)}"/>')
    out.append("</g>")

    # Exterior crop ticks on all four sides (aligned for straightedge placement)
    out.append('<g stroke="#222222" stroke-width="0.22" stroke-linecap="butt">')
    for c in range(cols + 1):
        cx = x0 + c * SIDE
        out.append(
            f'<line x1="{num(cx)}" y1="{num(y0 - CROP_GAP - CROP_LEN)}" '
            f'x2="{num(cx)}" y2="{num(y0 - CROP_GAP)}"/>'
        )
        out.append(
            f'<line x1="{num(cx)}" y1="{num(y0 + bh + CROP_GAP)}" '
            f'x2="{num(cx)}" y2="{num(y0 + bh + CROP_GAP + CROP_LEN)}"/>'
        )
    for r in range(rows + 1):
        ry = y0 + r * SIDE
        out.append(
            f'<line x1="{num(x0 - CROP_GAP - CROP_LEN)}" y1="{num(ry)}" '
            f'x2="{num(x0 - CROP_GAP)}" y2="{num(ry)}"/>'
        )
        out.append(
            f'<line x1="{num(x0 + bw + CROP_GAP)}" y1="{num(ry)}" '
            f'x2="{num(x0 + bw + CROP_GAP + CROP_LEN)}" y2="{num(ry)}"/>'
        )
    out.append("</g>")
    return out


def calibration_ruler(x0: float, y0: float, narrow: Face) -> list[str]:
    """100 mm & 4 in scale verification bar at the bottom of the Letter sheet."""
    out: list[str] = []
    title = "PRINT SCALE CHECK (verify before mounting to cardboard — print at 100% / Actual Size):"
    out.append(f'<path fill="#333333" d="{narrow.path(title, 2.15, x0, y0)}"/>')

    # Metric 100.0 mm bar
    my = y0 + 4.8
    out.append('<g stroke="#1A1A1A" stroke-width="0.24" fill="none">')
    out.append(f'<line x1="{num(x0)}" y1="{num(my)}" x2="{num(x0 + 100.0)}" y2="{num(my)}"/>')
    for mm in range(0, 101, 10):
        tx = x0 + mm
        th = 2.6 if mm % 50 == 0 else 1.5
        out.append(f'<line x1="{num(tx)}" y1="{num(my - th)}" x2="{num(tx)}" y2="{num(my + 0.8)}"/>')
    out.append("</g>")
    for mm in (0, 50, 100):
        lbl = f"{mm} mm" if mm == 100 else str(mm)
        out.append(f'<path fill="#1A1A1A" d="{narrow.path(lbl, 1.9, x0 + mm - 0.8, my + 3.1)}"/>')

    # Imperial 4.00 in bar (101.6 mm), placed alongside or directly below
    iy = my + 8.6
    out.append('<g stroke="#1A1A1A" stroke-width="0.24" fill="none">')
    out.append(f'<line x1="{num(x0)}" y1="{num(iy)}" x2="{num(x0 + 101.6)}" y2="{num(iy)}"/>')
    for inch in range(5):
        tx = x0 + inch * 25.4
        th = 2.6 if inch % 2 == 0 else 1.7
        out.append(f'<line x1="{num(tx)}" y1="{num(iy - th)}" x2="{num(tx)}" y2="{num(iy + 0.8)}"/>')
    out.append("</g>")
    for inch in range(5):
        lbl = f"{inch} in" if inch == 4 else str(inch)
        out.append(f'<path fill="#1A1A1A" d="{narrow.path(lbl, 1.9, x0 + inch * 25.4 - 0.8, iy + 3.1)}"/>')

    # Reference note to the right of the scale bars
    rx = x0 + 114.0
    notes = [
        "Page size: U.S. Letter (8.5 x 11 in / 215.9 x 279.4 mm)",
        "Counter size: 12.5 x 12.5 mm (fits 14.0 mm Arch C hexes)",
        "Cutting: Apply adhesive to back, mount on 1-2 mm",
        "chipboard, align steel ruler on exterior crop ticks.",
    ]
    for i, line in enumerate(notes):
        out.append(f'<path fill="#444444" d="{narrow.path(line, 1.95, rx, my - 0.8 + i * 3.5)}"/>')
    return out


def render_pdf_via_chrome(svg_path: Path, pdf_path: Path) -> None:
    chrome = (
        shutil.which("google-chrome")
        or shutil.which("chromium")
        or shutil.which("chromium-browser")
    )
    if not chrome:
        raise SystemExit("Chrome/Chromium not found for PDF export.")

    svg_text = svg_path.read_text(encoding="utf-8")
    html = f"""<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page {{
    size: 8.5in 11in;
    margin: 0;
  }}
  html, body {{
    margin: 0;
    padding: 0;
    width: 8.5in;
    height: 11in;
    overflow: hidden;
    background: #ffffff;
  }}
  svg {{
    display: block;
    width: 8.5in;
    height: 11in;
  }}
</style>
</head>
<body>
{svg_text}
</body>
</html>
"""
    with tempfile.TemporaryDirectory() as tmp:
        html_path = Path(tmp) / "counters-letter.html"
        html_path.write_text(html, encoding="utf-8")
        cmd = [
            chrome,
            "--headless=new",
            "--no-sandbox",
            "--disable-gpu",
            "--disable-software-rasterizer",
            "--no-pdf-header-footer",
            f"--print-to-pdf={pdf_path}",
            html_path.as_uri(),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0 or not pdf_path.exists():
            raise SystemExit(f"Chrome PDF generation failed:\n{res.stderr}")


def main() -> None:
    spec = importlib.util.spec_from_file_location("austerlitz_setup", SETUP)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    by_id = {piece[0]: piece for piece in module.PIECES}

    listed = [ident for row in FRENCH_ROWS for ident in row] + [
        ident for row in ALLIED_ROWS for ident in row if ident is not None
    ]
    if sorted(listed) != sorted(by_id):
        missing = sorted(set(by_id) - set(listed))
        extra = sorted(set(listed) - set(by_id))
        raise SystemExit(f"counter list does not match the order of battle: missing {missing} extra {extra}")
    if set(PARENT) != set(by_id):
        raise SystemExit("parent marks do not match the order of battle")

    narrow = Face(NARROW_BOLD)
    sans = Face(SANS_BOLD)
    layout = symbol_layout(narrow, sans, [piece[1] for piece in module.PIECES])

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{num(PAGE_W)}mm" height="{num(PAGE_H)}mm" '
        f'viewBox="0 0 {num(PAGE_W)} {num(PAGE_H)}">',
        f'<rect width="{num(PAGE_W)}" height="{num(PAGE_H)}" fill="#ffffff"/>',
    ]

    def heading(text: str, x: float, y: float, size: float, color: str = "#1a1a1a") -> None:
        face = sans if size >= 3.0 else narrow
        parts.append(f'<path fill="{color}" d="{face.path(text, size, x, y)}"/>')

    # Header block
    top_y = 14.0
    heading("THE BATTLE OF AUSTERLITZ (2 DECEMBER 1805) — COUNTER SHEET", GRID_X, top_y, 3.6)
    heading("austerlitz-v1.2  ·  U.S. Letter (8.5 x 11 in)  ·  12.5 mm side-by-side PnP cutting grid", GRID_X, top_y + 4.4, 2.15, "#475569")

    key_lines = [
        "MIL-STD-2525: Saltire = Infantry · Slash = Cavalry · Disc = Artillery. Echelon above frame: XX Div, X Bde, III Regt.",
        "Lower left = Combat Strength · Lower right = Movement Allowance · Line under name = Formation Cohesion parent.",
        "French: blue on white · Austrian: black on yellow · Russian: white on green. Mount on cardboard and slice along crop ticks.",
    ]
    ky = top_y + 9.2
    for line in key_lines:
        heading(line, GRID_X, ky, 1.95, "#334155")
        ky += 3.1

    # --- Block 1: French Grande Armée (14 x 2 = 28 counters) ---
    b1_label_y = ky + 5.0
    heading("FRENCH GRANDE ARMEE (28 counters · 98 CS · 14 x 2)", GRID_X, b1_label_y, 2.6, "#1B4F9C")
    heading(
        "Row 1: Lannes, Murat, Bernadotte (T3)   |   Row 2: Reserve/Guard, St-Hilaire, Vandamme, Goldbach, Friant (T2)",
        GRID_X,
        b1_label_y + 3.0,
        1.85,
        "#64748B",
    )
    b1_y = b1_label_y + 3.0 + CROP_LEN + CROP_GAP + 1.8
    for r, row in enumerate(FRENCH_ROWS):
        for c, ident in enumerate(row):
            x = GRID_X + c * SIDE
            y = b1_y + r * SIDE
            body = counter_paths(narrow, sans, by_id[ident], layout)
            parts.append(f'<g id="{ident}" transform="translate({num(x)} {num(y)})">')
            parts.extend(body)
            parts.append("</g>")
    parts.extend(grid_cut_guides(GRID_X, b1_y, len(FRENCH_ROWS[0]), len(FRENCH_ROWS)))

    # --- Block 2: Austro-Russian Allied Army (12 x 3 = 35 units + 1 spare) ---
    b2_label_y = b1_y + len(FRENCH_ROWS) * SIDE + CROP_LEN + CROP_GAP + 8.5
    heading("AUSTRO-RUSSIAN ALLIED ARMY (35 counters · 110 CS · 12 x 3)", GRID_X, b2_label_y, 2.6, "#16613C")
    heading(
        "Row 1: Kienmayer, 1st Col, 2nd Col   |   Row 2: 3rd Col, 4th Col, Russian Guard   |   Row 3: 5th Col, Bagration (+1 spare)",
        GRID_X,
        b2_label_y + 3.0,
        1.85,
        "#64748B",
    )
    b2_y = b2_label_y + 3.0 + CROP_LEN + CROP_GAP + 1.8
    for r, row in enumerate(ALLIED_ROWS):
        for c, ident in enumerate(row):
            x = GRID_X + c * SIDE
            y = b2_y + r * SIDE
            if ident is None:
                parts.append(f'<g id="allied-spare" transform="translate({num(x)} {num(y)})">')
                parts.extend(filler_paths(narrow))
                parts.append("</g>")
            else:
                body = counter_paths(narrow, sans, by_id[ident], layout)
                parts.append(f'<g id="{ident}" transform="translate({num(x)} {num(y)})">')
                parts.extend(body)
                parts.append("</g>")
    parts.extend(grid_cut_guides(GRID_X, b2_y, len(ALLIED_ROWS[0]), len(ALLIED_ROWS)))

    # --- Block 3: Tabletop Game Markers (12 x 2 = 24 markers) ---
    b3_label_y = b2_y + len(ALLIED_ROWS) * SIDE + CROP_LEN + CROP_GAP + 8.5
    heading("GAME & COHESION MARKERS (24 markers · 12 x 2)", GRID_X, b3_label_y, 2.6, "#334155")
    heading(
        "Row 1: Objective Control (6 FR, 4 AL), Game Turn, Morning Fog Hold   |   Row 2: Demoralized (6), Shattered (2), Isolated (4)",
        GRID_X,
        b3_label_y + 3.0,
        1.85,
        "#64748B",
    )
    b3_y = b3_label_y + 3.0 + CROP_LEN + CROP_GAP + 1.8
    for r, mrow in enumerate(MARKER_ROWS):
        for c, (mid, top_t, bot_t, bg, fg, border) in enumerate(mrow):
            x = GRID_X + c * SIDE
            y = b3_y + r * SIDE
            parts.append(f'<g id="{mid}" transform="translate({num(x)} {num(y)})">')
            parts.extend(marker_paths(narrow, sans, top_t, bot_t, bg, fg, border))
            parts.append("</g>")
    parts.extend(grid_cut_guides(GRID_X, b3_y, len(MARKER_ROWS[0]), len(MARKER_ROWS)))

    # --- Bottom Scale Calibration Ruler ---
    ruler_y = b3_y + len(MARKER_ROWS) * SIDE + CROP_LEN + CROP_GAP + 11.0
    parts.extend(calibration_ruler(GRID_X, ruler_y, narrow))

    parts.append("</svg>")
    OUT_SVG.write_text("\n".join(parts) + "\n", encoding="utf-8")
    render_pdf_via_chrome(OUT_SVG, OUT_PDF)

    french = sum(piece[5] for piece in module.PIECES if piece[2] == "fr")
    allied = sum(piece[5] for piece in module.PIECES if piece[2] != "fr")
    print(f"wrote {OUT_SVG} ({PAGE_W:.1f} x {PAGE_H:.1f} mm, U.S. Letter)")
    print(f"wrote {OUT_PDF} ({OUT_PDF.stat().st_size / 1024:.1f} KiB)")
    print(f"{len(module.PIECES)} unit counters (French {french} CS, Allied {allied} CS) + 24 game markers")


if __name__ == "__main__":
    main()
