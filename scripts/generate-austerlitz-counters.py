#!/usr/bin/env python3
"""
Austerlitz counters, one 12.5 mm square each.

Unit type and echelon follow MIL-STD-2525: a rectangular frame, the
infantry saltire, the cavalry slash, or the field-artillery disc, and
the echelon amplifier above the frame. Strength sits in the lower left
and movement in the lower right, as on a Napoleon at Waterloo counter.
The line under the name is the demoralization parent in rules.md.

Every mark stays 0.25 mm inside the square. Text is drawn as paths so
a print shop does not need the font. Print the SVG at actual size.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
SETUP = ROOT / "scripts" / "generate-austerlitz-setup.py"
OUT = ROOT / "docs" / "scenarios" / "austerlitz" / "counters.svg"

SIDE = 12.5
SAFE = 0.25
# Ink stays this far inside the cut. The 0.25 mm line is the limit.
INK = 0.36
GUTTER = 1.8
GROUP_GAP = 3.4
LABEL_GAP = 3.8
ROW_GAP = 3.2
PAGE_MARGIN = 8.0

# Field, ink. French is blue on white for clear low-light contrast against
# Austrian Habsburg yellow and Russian dark green.
COLORS = {
    "fr": ("#FFFFFF", "#1B4F9C"),
    "at": ("#F2C200", "#1A1A1A"),
    "ru": ("#16613C", "#FFFFFF"),
}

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

# Sheet order. The heading is the parent; the mark on the piece is PARENT.
SECTIONS = [
    (
        "French",
        "Blue on white.",
        [
            [
                ("Lannes", ["au-fr-suchet", "au-fr-caffarelli", "au-fr-trelliard", "au-fr-arty-v"]),
                ("Reserve", ["au-fr-gd-inf", "au-fr-gd-hvy", "au-fr-gd-lt", "au-fr-gd-arty", "au-fr-oudinot"]),
            ],
            [
                ("Murat", [
                    "au-fr-kellermann", "au-fr-milhaud", "au-fr-walther", "au-fr-beaumont",
                    "au-fr-nansouty", "au-fr-hautpoul", "au-fr-arty-cav",
                ]),
            ],
            [
                ("Saint-Hilaire", ["au-fr-sthilaire", "au-fr-arty-iv"]),
                ("Vandamme", ["au-fr-vandamme"]),
                ("Goldbach", ["au-fr-legrand", "au-fr-legrand-telnitz", "au-fr-margaron"]),
                ("Friant", ["au-fr-friant", "au-fr-bourcier", "au-fr-arty-iii"]),
            ],
            [
                ("Bernadotte", ["au-fr-rivaud", "au-fr-drouet", "au-fr-arty-i"]),
            ],
        ],
    ),
    (
        "Allied",
        "Austrian, black on yellow. Russian, white on green.",
        [
            [
                ("Kienmayer", [
                    "au-at-carneville", "au-at-stutterheim", "au-at-nostitz",
                    "au-at-mliechtenstein", "au-at-arty-kien",
                ]),
                ("1st column", ["au-ru-lowis", "au-ru-urusov", "au-ru-urusov-2", "au-ru-arty-1"]),
            ],
            [
                ("2nd column", ["au-ru-olsufiev", "au-ru-kamensky-s", "au-ru-arty-2"]),
                ("3rd column", ["au-ru-muller", "au-ru-selekhov", "au-ru-arty-3"]),
                ("4th column", ["au-ru-vodniansky", "au-at-rottermund", "au-at-jurczik", "au-ru-arty-4"]),
            ],
            [
                ("5th column", ["au-at-hohenlohe", "au-ru-uvarov", "au-ru-gladkov", "au-ru-arty-5"]),
                ("Bagration", [
                    "au-ru-dolgorukov", "au-ru-kamensky-n", "au-ru-engelhardt",
                    "au-ru-wittgenstein", "au-ru-voropaitzky", "au-ru-chaplits", "au-ru-arty-bag",
                ]),
            ],
            [
                ("Russian Guard", [
                    "au-ru-gd-inf", "au-ru-gd-gren", "au-ru-gd-hvy", "au-ru-gd-lt", "au-ru-gd-arty",
                ]),
            ],
        ],
    ),
]

# Friendly ground frame is 3:2 in MIL-STD-2525 (150 by 100). Height stays
# 5.05 mm; the old frame was 10.10 mm wide. Strokes are 20% heavier than
# the first sheet. The echelon mark is 1.5 times the first size and sits
# on the top stroke. Names and the parent line are 10% larger than the
# first sheet, then another 5%. Both baselines sit 0.2 mm lower than the
# band split, which opens a gap under the frame. Strength
# and movement are Liberation Sans Bold at 160% of the previous size.
# Their ink sits 0.4 mm inside the side and the bottom. Other marks use INK.
FRAME_H = 5.05
FRAME_W = FRAME_H * 1.5
FRAME_STROKE = 0.22 * 1.2
ICON_STROKE = 0.32 * 1.2
ECHELON_SIZE = 1.45 * 1.5
# How far the echelon baseline overlaps the top stroke, so the mark reads
# as attached to the frame rather than floating above it.
ECHELON_JOIN = 0.12
NAME_SIZE = 1.45 * 1.1 * 1.05
NAME_FLOOR = 1.05 * 1.1 * 1.05
PARENT_SIZE = 1.15 * 1.1 * 1.05
PARENT_FLOOR = 0.90 * 1.1 * 1.05
# Extra drop under the frame, applied to the unit name and the parent line.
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

    # Shared baseline. The lowest digit ink is FACTOR_EDGE above the cut,
    # so a "3" and an "8" line up and both clear the bottom.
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
    if field.upper() == "#FFFFFF":
        add(
            f'<rect x="0.18" y="0.18" width="{num(SIDE - 0.36)}" height="{num(SIDE - 0.36)}" '
            f'fill="none" stroke="{ink}" stroke-width="0.36"/>'
        )

    # Frame. The 3:2 friendly ground rectangle. Diagonals use its corners.
    frame_x = layout["frame_x"]
    frame_y = layout["frame_y"]
    x1 = frame_x + FRAME_W
    y1 = frame_y + FRAME_H
    add(
        f'<rect x="{num(frame_x)}" y="{num(frame_y)}" width="{num(FRAME_W)}" height="{num(FRAME_H)}" '
        f'fill="none" stroke="{ink}" stroke-width="{num(FRAME_STROKE)}"/>'
    )

    if kind == "inf":
        # Saltire, corner to corner. Top-left to bottom-right, then
        # bottom-left to top-right.
        add(
            f'<path fill="none" stroke="{ink}" stroke-width="{num(ICON_STROKE)}" '
            f'stroke-linecap="butt" '
            f'd="M {num(frame_x)} {num(frame_y)} L {num(x1)} {num(y1)} '
            f'M {num(frame_x)} {num(y1)} L {num(x1)} {num(frame_y)}"/>'
        )
    elif kind == "cav":
        # Single diagonal, lower left to upper right.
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

    # Echelon amplifier, centered, baseline overlapping the top stroke.
    # Artillery parks have none: a corps park is not a division, brigade,
    # or regiment. Drawn after the frame so the mark sits on the stroke.
    if echelon:
        width = face_factor.width(echelon, ECHELON_SIZE)
        add(
            f'<path fill="{ink}" d="{face_factor.path(echelon, ECHELON_SIZE, (SIDE - width) / 2, layout["echelon_baseline"])}"/>'
        )

    name_size = fit(face_name, name, 11.0, NAME_SIZE, NAME_FLOOR)
    name_w = face_name.width(name, name_size)
    add(
        f'<path fill="{ink}" d="{face_name.path(name, name_size, (SIDE - name_w) / 2, layout["name_baseline"])}"/>'
    )

    parent_size = fit(face_name, parent, 11.0, PARENT_SIZE, PARENT_FLOOR)
    parent_w = face_name.width(parent, parent_size)
    add(
        f'<path fill="{ink}" d="{face_name.path(parent, parent_size, (SIDE - parent_w) / 2, layout["parent_baseline"])}"/>'
    )

    # Bold. The ink, not the side bearing, is what has to clear the margin.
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


def row_width(groups: list[tuple[str, list[str]]]) -> float:
    counters = sum(len(ids) for _title, ids in groups)
    gaps = max(0, counters - len(groups))
    return counters * SIDE + gaps * GUTTER + max(0, len(groups) - 1) * GROUP_GAP


def main() -> None:
    spec = importlib.util.spec_from_file_location("austerlitz_setup", SETUP)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    by_id = {piece[0]: piece for piece in module.PIECES}
    listed = [ident for _s, _b, rows in SECTIONS for row in rows for _t, ids in row for ident in ids]
    if sorted(listed) != sorted(by_id):
        missing = sorted(set(by_id) - set(listed))
        extra = sorted(set(listed) - set(by_id))
        raise SystemExit(f"counter list does not match the order of battle: missing {missing} extra {extra}")
    if set(PARENT) != set(by_id):
        raise SystemExit("parent marks do not match the order of battle")

    narrow = Face(NARROW_BOLD)
    sans = Face(SANS_BOLD)
    layout = symbol_layout(narrow, sans, [piece[1] for piece in module.PIECES])

    content_w = max(row_width(row) for _title, _blurb, rows in SECTIONS for row in rows)
    # Title block, then each section heading and its rows.
    block_h = 22.0
    for _title, _blurb, rows in SECTIONS:
        block_h += 8.0
        block_h += len(rows) * (LABEL_GAP + SIDE + ROW_GAP)
    width = PAGE_MARGIN * 2 + content_w
    height = PAGE_MARGIN + block_h + 6.0

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{num(width)}mm" height="{num(height)}mm" '
        f'viewBox="0 0 {num(width)} {num(height)}">',
        f'<rect width="{num(width)}" height="{num(height)}" fill="#ffffff"/>',
    ]

    def heading(text: str, x: float, y: float, size: float) -> None:
        face = sans if size >= 3.2 else narrow
        parts.append(f'<path fill="#1a1a1a" d="{face.path(text, size, x, y)}"/>')

    heading("Austerlitz counters", PAGE_MARGIN, PAGE_MARGIN + 4.2, 3.6)
    note = (
        "Print at actual size. Each square is 12.5 mm. "
        "Marks stay 0.25 mm inside the cut."
    )
    heading(note, PAGE_MARGIN, PAGE_MARGIN + 8.4, 2.2)
    key = (
        "Frame, saltire, slash, and disc are MIL-STD-2525 infantry, cavalry, and field artillery. "
        "XX division, X brigade, III regiment, above the frame. Parks have no echelon. "
        "Strength lower left, movement lower right. The line under the name is the demoralization parent."
    )
    # Wrap the key by hand so a shop sheet stays one column of readable lines.
    key_lines = [
        "Frame and icon are MIL-STD-2525. Saltire, infantry. Slash, cavalry. Disc, field artillery.",
        "Echelon sits above the frame: XX division, X brigade, III regiment. Artillery parks have none.",
        "Strength is the lower left. Movement is the lower right. Under the name: demoralization parent.",
        "French blue on white. Austrian black on yellow. Russian white on green. No other nation is a counter.",
    ]
    y = PAGE_MARGIN + 12.0
    for line in key_lines:
        heading(line, PAGE_MARGIN, y, 2.05)
        y += 3.3

    cursor_y = y + 2.0
    origin_x = PAGE_MARGIN
    for title, blurb, rows in SECTIONS:
        heading(title, origin_x, cursor_y + 3.4, 3.3)
        heading(blurb, origin_x + sans.width(title, 3.3) + 2.4, cursor_y + 3.2, 2.2)
        cursor_y += 5.2
        for groups in rows:
            cursor_y += LABEL_GAP
            x = origin_x
            for index, (group_title, ids) in enumerate(groups):
                heading(group_title, x, cursor_y - 1.15, 2.3)
                for ident in ids:
                    body = counter_paths(narrow, sans, by_id[ident], layout)
                    parts.append(f'<g id="{ident}" transform="translate({num(x)} {num(cursor_y)})">')
                    parts.extend(body)
                    parts.append("</g>")
                    x += SIDE + GUTTER
                x += GROUP_GAP - GUTTER
            cursor_y += SIDE + ROW_GAP
        cursor_y += 1.5

    parts.append("</svg>")
    OUT.write_text("\n".join(parts) + "\n", encoding="utf-8")
    french = sum(piece[5] for piece in module.PIECES if piece[2] == "fr")
    allied = sum(piece[5] for piece in module.PIECES if piece[2] != "fr")
    print(f"wrote {OUT}")
    print(f"{len(module.PIECES)} counters, French CS {french}, Allied CS {allied}")
    print(f"sheet {width:.1f} x {height:.1f} mm")
    print(
        "frame "
        f"{FRAME_W:.2f}x{FRAME_H:.2f} at y {layout['frame_y']:.2f}, "
        f"echelon {layout['echelon_baseline']:.2f}, "
        f"name {layout['name_baseline']:.2f}, "
        f"parent {layout['parent_baseline']:.2f}, "
        f"factors {layout['factor_baseline']:.2f}, "
        f"gap {layout['gap']:.2f}"
    )


if __name__ == "__main__":
    main()
