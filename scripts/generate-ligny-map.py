#!/usr/bin/env python3
"""
Generate docs/scenario-ligny/map.svg from the design in map-design.md.

Flat-top even-q hex grid, 34 cols x 24 rows, matching NaW's geometry
(engine/hex.ts: hexToPixel(col, row) uses x = size*1.5*col, y = size*sqrt(3)*(row + 0.5*(1 - col&1))).

Even columns are pushed down by half a hex (odd columns sit half a hex
above the even neighbor at the same row number).
"""

from __future__ import annotations
import math
import os

# --- Grid ------------------------------------------------------------

COLS = 34
ROWS = 24
HEX_SIZE = 30  # center-to-vertex, in SVG pixels

WIDTH = int(HEX_SIZE * 1.5 * (COLS - 1) + HEX_SIZE * 2)
HEIGHT = int(HEX_SIZE * math.sqrt(3) * (ROWS + 0.5) + HEX_SIZE)

# Playable clip (inclusive)
CLIP_COL_MIN, CLIP_COL_MAX = 3, 32
CLIP_ROW_MIN, CLIP_ROW_MAX = 3, 22


def hex_id(col: int, row: int) -> int:
    return col * 100 + row


def hex_center(col: int, row: int) -> tuple[float, float]:
    x = HEX_SIZE * 1.5 * col
    y = HEX_SIZE * math.sqrt(3) * (row + 0.5 * (1 - (col & 1)))
    # Add margin so col=1,row=1 is visible
    return x + HEX_SIZE, y + HEX_SIZE


def hex_vertices(cx: float, cy: float) -> list[tuple[float, float]]:
    """Flat-top hex, angles 0, 60, 120, ... deg (matches NaW hexVertices)."""
    pts = []
    for i in range(6):
        angle = math.radians(60 * i)
        pts.append((cx + HEX_SIZE * math.cos(angle), cy + HEX_SIZE * math.sin(angle)))
    return pts


def edge_midpoint(cx: float, cy: float, direction: str) -> tuple[float, float]:
    """Direction: N, NE, SE, S, SW, NW (flat-top). Midpoint of that hex-side."""
    # Vertices: 0=E, 1=SE, 2=SW, 3=W, 4=NW, 5=NE (angles 0, 60, 120, 180, 240, 300 deg)
    v = hex_vertices(cx, cy)
    edges = {
        # Each edge is between two adjacent vertex indices
        "SE": (0, 1),   # between vertex 0 (E) and 1 (SE)
        "S":  (1, 2),   # between vertex 1 (SE) and 2 (SW)
        "SW": (2, 3),   # between vertex 2 (SW) and 3 (W)
        "NW": (3, 4),   # between vertex 3 (W) and 4 (NW)
        "N":  (4, 5),   # between vertex 4 (NW) and 5 (NE)
        "NE": (5, 0),   # between vertex 5 (NE) and 0 (E)
    }
    a, b = edges[direction]
    return ((v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2)


def edge_endpoints(cx: float, cy: float, direction: str) -> tuple[tuple[float, float], tuple[float, float]]:
    v = hex_vertices(cx, cy)
    edges = {
        "SE": (0, 1),
        "S":  (1, 2),
        "SW": (2, 3),
        "NW": (3, 4),
        "N":  (4, 5),
        "NE": (5, 0),
    }
    a, b = edges[direction]
    return v[a], v[b]


# --- Feature data ----------------------------------------------------

VILLAGES = [
    (612, "Wagnelée"),
    (812, "St-Amand-la-Haye"),
    (1013, "Saint-Amand"),
    (1213, "La Haye"),
    (1514, "Ligny (church)"),
    (1614, "Ligny (château)"),
    (1814, "Mont-Potriaux"),
    (2114, "Tongrinne"),
    (2313, "Sombreffe"),
    (2516, "Boignée"),
    (2716, "Balâtre"),
    (1211, "Brye"),
    (1311, "Bussy mill"),
    (2411, "Point du Jour"),
    (1418, "Fleurus"),
    (1518, "Fl. château"),
    (1617, "Fl. windmill"),
]

WOODS = [511, 611, 1114, 1520, 1620]

PLATEAU = [1010, 1110, 1210, 1211, 1311, 1411, 1511, 1611, 1711, 1811,
           1911, 2011, 2111, 2211, 2311, 2411]

# Brook segments: (col, row, direction) — the hex-side on which the brook runs
BROOK = [
    (6, 12, "S"),
    (7, 12, "S"),
    (8, 12, "S"),  (8, 12, "SE"),
    (9, 13, "S"),
    (10, 13, "S"),
    (11, 13, "S"),
    (12, 13, "S"),  (12, 13, "SE"),
    (13, 14, "S"),
    (14, 14, "S"),
    (15, 14, "S"),
    (16, 14, "S"),  (16, 14, "SE"),
    (17, 15, "S"),
    (18, 14, "S"),  (18, 14, "SE"),  # ford + bend
    (19, 15, "S"),
    (20, 14, "S"),
    (21, 14, "S"),
    (22, 14, "S"),
    (23, 13, "S"),  (23, 13, "SE"),
    (24, 14, "S"),
    (25, 15, "S"),
    (26, 16, "S"),
    (27, 16, "S"),
]

# Bridges: (col, row, direction, kind)
BRIDGES = [
    (6, 12, "S", "bridge"),
    (8, 12, "S", "bridge"),
    (10, 13, "S", "bridge"),
    (12, 13, "S", "bridge"),
    (15, 14, "S", "bridge"),
    (16, 14, "S", "bridge"),
    (18, 14, "S", "ford"),
    (21, 14, "S", "bridge"),
    (23, 13, "SE", "bridge"),
    (25, 15, "S", "bridge"),
]

# Roads: sequence of hex ids the road threads through (for visual polyline)
ROADS = {
    "Namur trunk": [112, 212, 312, 412, 512, 612, 712, 812, 913, 1013, 1113,
                    1213, 1314, 1414, 1514, 1614, 1715, 1814, 1914, 2014, 2114,
                    2214, 2313, 2413, 2513, 2613, 2713, 2813, 2913, 3013, 3113,
                    3213, 3313, 3413],
    "Fleurus-Ligny-Brye": [1424, 1423, 1422, 1421, 1420, 1419, 1418, 1417,
                           1416, 1415, 1514, 1413, 1312, 1211, 1210, 1109,
                           1008, 907, 806, 705, 604, 503, 402, 301],
    "Sombreffe-Gembloux": [2313, 2412, 2511, 2610, 2709, 2808, 2907, 3006, 3105, 3204, 3303, 3402],
    "Wagnelée-Frasnes":   [612, 512, 412, 312, 212, 112],
    "Balâtre-Namur":      [2716, 2717, 2818, 2919, 3020, 3121, 3222, 3323, 3424],
    "Charleroi (S entry)":[1418, 1419, 1420, 1421, 1422, 1423, 1424],
    "Brye-Wavre":         [1211, 1110, 1009, 908, 807, 706, 605, 504, 403, 302, 201, 101],
}

# Late-arrival entry-hex sets
FRENCH_ENTRY = [112, 113, 111]  # d'Erlon west edge
PRUSSIAN_BULOW_ENTRY = [3401, 3402, 3403]  # NE corner
PRUSSIAN_RETREAT_EXIT = [i * 100 + 1 for i in range(8, 17)]  # N-edge

# On-map setup markers (colour splashes on setup hexes)
FRENCH_SETUP = [1519, 1418, 1518, 1617, 813, 1014, 914, 715, 1515, 1615, 1715, 1616,
                2015, 2115, 2016, 2116, 1517]
PRUSSIAN_SETUP = [812, 1012, 1213, 1414, 1211, 1311, 1611, 1512, 1711, 1811,
                  2114, 2213, 2515, 2716, 2412, 2313]


# --- SVG rendering ---------------------------------------------------

def path_hex(cx: float, cy: float) -> str:
    pts = hex_vertices(cx, cy)
    return "M " + " L ".join(f"{x:.1f},{y:.1f}" for x, y in pts) + " Z"


def build_svg() -> str:
    parts: list[str] = []
    parts.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'viewBox="0 0 {WIDTH} {HEIGHT}" '
        f'width="{WIDTH}" height="{HEIGHT}" '
        f'font-family="Verdana,Helvetica,Arial,sans-serif" font-size="7">'
    )

    # Background
    parts.append(
        f'<rect x="0" y="0" width="{WIDTH}" height="{HEIGHT}" '
        f'fill="#faf6ee" />'
    )

    # Legend / title in top-left corner (off the map)
    parts.append(
        f'<text x="12" y="20" font-size="16" font-weight="bold">Ligny — 16 June 1815</text>'
    )
    parts.append(
        f'<text x="12" y="34" font-size="10">Hex scale 260 m · {COLS}×{ROWS} · playable clip cols {CLIP_COL_MIN}-{CLIP_COL_MAX}, rows {CLIP_ROW_MIN}-{CLIP_ROW_MAX}</text>'
    )

    # Playable-clip rectangle (drawn as an outline behind hexes)
    clip_tl = hex_center(CLIP_COL_MIN, CLIP_ROW_MIN)
    clip_br = hex_center(CLIP_COL_MAX, CLIP_ROW_MAX)
    # inflate a bit for visual
    parts.append(
        f'<rect x="{clip_tl[0] - HEX_SIZE * 1.2:.1f}" '
        f'y="{clip_tl[1] - HEX_SIZE * 1.0:.1f}" '
        f'width="{clip_br[0] - clip_tl[0] + HEX_SIZE * 2.4:.1f}" '
        f'height="{clip_br[1] - clip_tl[1] + HEX_SIZE * 2.0:.1f}" '
        f'fill="none" stroke="#993300" stroke-dasharray="6,4" stroke-width="1.5" opacity="0.7" />'
    )

    # --- Hex layer -----
    # Plateau hexes (light shading)
    plateau_ids = set(PLATEAU)
    village_ids = {v[0] for v in VILLAGES}
    woods_ids = set(WOODS)
    french_setup_ids = set(FRENCH_SETUP)
    prussian_setup_ids = set(PRUSSIAN_SETUP)
    french_entry_ids = set(FRENCH_ENTRY)
    prussian_bulow_ids = set(PRUSSIAN_BULOW_ENTRY)
    prussian_retreat_ids = set(PRUSSIAN_RETREAT_EXIT)

    parts.append('<g id="hexes">')
    for col in range(1, COLS + 1):
        for row in range(1, ROWS + 1):
            hid = hex_id(col, row)
            cx, cy = hex_center(col, row)

            # Fill by terrain
            if hid in village_ids:
                fill = "#c9a978"
            elif hid in woods_ids:
                fill = "#8fbf7a"
            elif hid in plateau_ids:
                fill = "#eee6c8"
            else:
                fill = "#faf6ee"

            in_clip = (CLIP_COL_MIN <= col <= CLIP_COL_MAX) and (CLIP_ROW_MIN <= row <= CLIP_ROW_MAX)
            stroke = "#888" if in_clip else "#ccc"
            opacity = 1.0 if in_clip else 0.4

            parts.append(
                f'<path d="{path_hex(cx, cy)}" fill="{fill}" '
                f'stroke="{stroke}" stroke-width="0.6" opacity="{opacity}" />'
            )

            # Setup markers (small colored dots at center)
            if hid in french_setup_ids:
                parts.append(
                    f'<circle cx="{cx:.1f}" cy="{cy - 8:.1f}" r="3.2" fill="#1a3fa6" stroke="#000" stroke-width="0.4" />'
                )
            if hid in prussian_setup_ids:
                parts.append(
                    f'<circle cx="{cx:.1f}" cy="{cy - 8:.1f}" r="3.2" fill="#7a1010" stroke="#000" stroke-width="0.4" />'
                )
            # Entry-hex arrows
            if hid in french_entry_ids:
                parts.append(
                    f'<text x="{cx:.1f}" y="{cy + 3:.1f}" text-anchor="middle" '
                    f'font-size="14" fill="#1a3fa6" font-weight="bold">→</text>'
                )
            if hid in prussian_bulow_ids:
                parts.append(
                    f'<text x="{cx:.1f}" y="{cy + 3:.1f}" text-anchor="middle" '
                    f'font-size="14" fill="#7a1010" font-weight="bold">↙</text>'
                )
            if hid in prussian_retreat_ids:
                parts.append(
                    f'<text x="{cx:.1f}" y="{cy + 3:.1f}" text-anchor="middle" '
                    f'font-size="12" fill="#7a1010" font-weight="bold">↑</text>'
                )

            # Coord label (small, top of hex)
            if in_clip:
                parts.append(
                    f'<text x="{cx:.1f}" y="{cy - HEX_SIZE * 0.65:.1f}" '
                    f'text-anchor="middle" font-size="5.5" fill="#888">{hid:04d}</text>'
                )
    parts.append('</g>')

    # --- Roads (drawn as brown polylines through hex centers) -----
    parts.append('<g id="roads" fill="none" stroke="#8b5a2b" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" opacity="0.85">')
    for name, ids in ROADS.items():
        pts = []
        for hid in ids:
            col, row = hid // 100, hid % 100
            if col < 1 or col > COLS or row < 1 or row > ROWS:
                continue
            cx, cy = hex_center(col, row)
            pts.append(f"{cx:.1f},{cy:.1f}")
        if len(pts) >= 2:
            parts.append(f'<polyline points="{" ".join(pts)}" />')
    parts.append('</g>')

    # --- Brook (drawn as blue segments along hex-sides) -----
    parts.append('<g id="brook" stroke="#2a6fbf" stroke-width="3.0" stroke-linecap="round" fill="none">')
    for col, row, direction in BROOK:
        cx, cy = hex_center(col, row)
        (x1, y1), (x2, y2) = edge_endpoints(cx, cy, direction)
        parts.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" />')
    parts.append('</g>')

    # --- Bridges (small perpendicular tick + label at midpoint) -----
    parts.append('<g id="bridges">')
    for col, row, direction, kind in BRIDGES:
        cx, cy = hex_center(col, row)
        mx, my = edge_midpoint(cx, cy, direction)
        color = "#000" if kind == "bridge" else "#7a5a10"
        # A short tick perpendicular to the brook (simplified — a solid rectangle centered on midpoint)
        parts.append(
            f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="3.5" fill="#fff" stroke="{color}" stroke-width="1.4" />'
        )
        if kind == "ford":
            parts.append(
                f'<text x="{mx:.1f}" y="{my + 2:.1f}" text-anchor="middle" font-size="6" fill="{color}">f</text>'
            )
    parts.append('</g>')

    # --- Village labels (drawn on top) -----
    parts.append('<g id="labels">')
    for hid, name in VILLAGES:
        col, row = hid // 100, hid % 100
        cx, cy = hex_center(col, row)
        parts.append(
            f'<text x="{cx:.1f}" y="{cy + 3:.1f}" text-anchor="middle" '
            f'font-size="7" font-weight="bold" fill="#333">{name}</text>'
        )
    parts.append('</g>')

    # --- Legend box (bottom-right) -----
    lx = WIDTH - 220
    ly = HEIGHT - 180
    parts.append(f'<g id="legend" transform="translate({lx},{ly})">')
    parts.append('<rect x="0" y="0" width="210" height="170" fill="#fffcf3" stroke="#666" stroke-width="1" opacity="0.95" />')
    parts.append('<text x="8" y="15" font-size="10" font-weight="bold">Legend</text>')
    items = [
        ("#c9a978", "Village (building, def. doubled)"),
        ("#8fbf7a", "Woods"),
        ("#eee6c8", "Plateau (optional +1 def)"),
        ("#2a6fbf", "Ligny brook (impassable)"),
        ("#8b5a2b", "Road"),
    ]
    y = 30
    for color, label in items:
        parts.append(f'<rect x="10" y="{y - 8}" width="14" height="10" fill="{color}" stroke="#333" stroke-width="0.5" />')
        parts.append(f'<text x="30" y="{y}" font-size="8">{label}</text>')
        y += 14
    # Bridge / ford
    parts.append(f'<circle cx="17" cy="{y - 4}" r="4" fill="#fff" stroke="#000" stroke-width="1.2" />')
    parts.append(f'<text x="30" y="{y}" font-size="8">Bridge (crossable)</text>')
    y += 14
    parts.append(f'<circle cx="17" cy="{y - 4}" r="4" fill="#fff" stroke="#7a5a10" stroke-width="1.2" />')
    parts.append(f'<text x="17" y="{y - 2}" text-anchor="middle" font-size="6" fill="#7a5a10">f</text>')
    parts.append(f'<text x="30" y="{y}" font-size="8">Ford (2 MP, no arty)</text>')
    y += 14
    parts.append(f'<circle cx="17" cy="{y - 4}" r="3.2" fill="#1a3fa6" stroke="#000" stroke-width="0.4" />')
    parts.append(f'<text x="30" y="{y}" font-size="8">French setup hex</text>')
    y += 14
    parts.append(f'<circle cx="17" cy="{y - 4}" r="3.2" fill="#7a1010" stroke="#000" stroke-width="0.4" />')
    parts.append(f'<text x="30" y="{y}" font-size="8">Prussian setup hex</text>')
    y += 12
    parts.append(f'<text x="10" y="{y}" font-size="7" fill="#7a1010" font-weight="bold">↙ / ↑</text>')
    parts.append(f'<text x="40" y="{y}" font-size="7">Prussian entry / retreat</text>')
    y += 10
    parts.append(f'<text x="10" y="{y}" font-size="7" fill="#1a3fa6" font-weight="bold">→</text>')
    parts.append(f'<text x="40" y="{y}" font-size="7">French entry (d\'Erlon variant)</text>')
    parts.append('</g>')

    parts.append('</svg>')
    return "\n".join(parts)


def main() -> None:
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.normpath(os.path.join(here, "..", "docs", "scenario-ligny", "map.svg"))
    with open(out, "w", encoding="utf-8") as f:
        f.write(build_svg())
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
