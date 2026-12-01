#!/usr/bin/env python3
"""
Generate a high-fidelity printable player map PDF for The Battle of Austerlitz (austerlitz-v1.1).

Physical Geometry (Exact):
  - Hex flat-to-flat height ("top edge to bottom edge"): 14.000 mm
  - Circumradius R = 14 / sqrt(3) = 8.082904 mm
  - 31 cols x 34 rows (flat-top even-q) = 379.896 mm x 483.000 mm (14.96" x 19.02")
  - Selected standard sheet: ARCH C portrait = 18" x 24" (457.20 mm x 609.60 mm)
    (Provides clean 38.65 mm side margins for LoC & reinforcement arrows and a
     101 mm header band above the map for the Terrain Legend Table & 1979 CRT,
     without the excessive dead margins of Arch D 24" x 36".)

Outputs:
  - docs/scenarios/austerlitz/map-print-arch-c.svg
  - docs/scenarios/austerlitz/map-print-arch-c.pdf  (vector PDF at exact 18" x 24")
"""

from __future__ import annotations

import importlib.util
import json
import math
import random
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAP_SCRIPT = ROOT / "scripts" / "generate-austerlitz-map.py"
SCENARIO_DIR = ROOT / "docs" / "scenarios" / "austerlitz"
CACHE = SCENARIO_DIR / "dem-hexes-400m.json"
ENGINE_JSON = ROOT / "packages" / "engine" / "src" / "scenarios" / "austerlitz" / "data.json"
OUT_SVG = SCENARIO_DIR / "map-print-arch-c.svg"
OUT_PDF = SCENARIO_DIR / "map-print-arch-c.pdf"

# Arch C Portrait: 18 in x 24 in
PAGE_W_IN = 18.0
PAGE_H_IN = 24.0
PAGE_W = PAGE_W_IN * 25.4  # 457.20 mm
PAGE_H = PAGE_H_IN * 25.4  # 609.60 mm

# Exact 14.000 mm flat-to-flat hex geometry
HEX_FLAT_MM = 14.0
NATIVE_HEX_R = 22.0
SCALE = HEX_FLAT_MM / (NATIVE_HEX_R * math.sqrt(3))  # 0.36740471667...
HEX_R_MM = NATIVE_HEX_R * SCALE  # 8.08290377 mm

COLS = 31
ROWS = 34
GRID_W = (COLS - 1) * 1.5 * HEX_R_MM + 2.0 * HEX_R_MM  # 379.8965 mm
GRID_H = (ROWS + 0.5) * HEX_FLAT_MM  # 483.0000 mm

GRID_LEFT = (PAGE_W - GRID_W) / 2.0  # 38.6518 mm
GRID_BOTTOM = PAGE_H - 11.6  # 598.0000 mm
GRID_TOP = GRID_BOTTOM - GRID_H  # 115.0000 mm

# Native coordinate origins (with PAD_X = 0, PAD_TOP = 0 in generate-austerlitz-map.py)
NATIVE_MIN_X = NATIVE_HEX_R * 1.5 * 1 - NATIVE_HEX_R  # 11.0
NATIVE_MIN_Y = NATIVE_HEX_R * math.sqrt(3) * 0.5  # 19.052559
MAP_TX = GRID_LEFT - NATIVE_MIN_X * SCALE
MAP_TY = GRID_TOP - NATIVE_MIN_Y * SCALE

CRT_COLUMNS = ["1-5", "1-4", "1-3", "1-2", "1-1", "2-1", "3-1", "4-1", "5-1", "6-1"]
CRT_ROWS = [
    ("1", ["Ae", "Ar", "Dr", "Dr", "De", "De", "De", "De", "De", "De"]),
    ("2", ["Ae", "Ae", "Ar", "Dr", "Dr", "Dr", "De", "De", "De", "De"]),
    ("3", ["Ae", "Ae", "Ae", "Ar", "Dr", "Dr", "Dr", "De", "De", "De"]),
    ("4", ["Ae", "Ae", "Ae", "Ar", "Dr", "Dr", "Dr", "De", "De", "De"]),
    ("5", ["Ae", "Ae", "Ae", "Ae", "Ar", "Ar", "Ee", "Ee", "Ee", "De"]),
    ("6", ["Ae", "Ae", "Ae", "Ae", "Ar", "Ar", "Ee", "Ee", "Ee", "De"]),
]

CRT_CELL_BG = {
    "Ae": "#fecaca",
    "Ar": "#fed7aa",
    "Ee": "#fef08a",
    "Dr": "#dbeafe",
    "De": "#bbf7d0",
}
CRT_CELL_FG = {
    "Ae": "#991b1b",
    "Ar": "#9a3412",
    "Ee": "#854d0e",
    "Dr": "#1e40af",
    "De": "#166534",
}


def xml(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def load_map_module():
    spec = importlib.util.spec_from_file_location("austerlitz_map", MAP_SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    model = module.build_model()
    raw = json.loads(CACHE.read_text(encoding="utf-8"))
    meta = module._cache_meta(model)
    if any(raw.get(k) != v for k, v in meta.items()):
        raise SystemExit("DEM cache out of date; run scripts/generate-austerlitz-map.py first")
    elev = {int(k): float(v) for k, v in raw["elev"].items()}
    crest, slope = module.classify_relief(model, elev)
    module.wind_roads(model, elev)
    return module, model, crest, slope


def mini_hex_points(cx: float, cy: float, r: float) -> str:
    pts = [
        f"{cx + r * math.cos(math.radians(60 * i)):.2f},{cy + r * math.sin(math.radians(60 * i)):.2f}"
        for i in range(6)
    ]
    return " ".join(pts)


def render_legend_panel(x: float, y: float, w: float, h: float) -> list[str]:
    p: list[str] = []
    # Panel frame
    p.append(
        f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}" rx="1.2" '
        f'fill="#fffdf8" stroke="#475569" stroke-width="0.35"/>'
    )
    # Header bar
    hdr_h = 5.6
    p.append(
        f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{hdr_h:.2f}" rx="1.0" fill="#1e293b"/>'
    )
    p.append(
        f'<rect x="{x:.2f}" y="{y + hdr_h - 1.2:.2f}" width="{w:.2f}" height="1.2" fill="#1e293b"/>'
    )
    p.append(
        f'<text x="{x + 3.0:.2f}" y="{y + 3.9:.2f}" font-size="2.9" font-weight="700" '
        f'letter-spacing="0.3" fill="#ffffff">TERRAIN, STREAM &amp; FEATURE LEGEND</text>'
    )
    p.append(
        f'<text x="{x + w - 3.0:.2f}" y="{y + 3.9:.2f}" text-anchor="end" font-size="2.2" '
        f'fill="#cbd5e1">400 m/hex · 14.0 mm flat-to-flat · No Stacking</text>'
    )

    # Column widths (sum = w = 248.0 mm)
    col_w = [53.0, 41.0, 62.0, w - 156.0]
    col_x = [x, x + col_w[0], x + col_w[0] + col_w[1], x + col_w[0] + col_w[1] + col_w[2]]

    # Column header row
    th_y = y + hdr_h
    th_h = 4.6
    p.append(f'<rect x="{x:.2f}" y="{th_y:.2f}" width="{w:.2f}" height="{th_h:.2f}" fill="#ebe4d5"/>')
    headers = ["Feature / Swatch", "Movement Effect", "Combat &amp; Range Modifiers", "Notes &amp; ZOC Effects"]
    for i, title in enumerate(headers):
        p.append(
            f'<text x="{col_x[i] + 2.0:.2f}" y="{th_y + 3.2:.2f}" font-size="2.3" '
            f'font-weight="700" fill="#1e293b">{title}</text>'
        )
    p.append(
        f'<line x1="{x:.2f}" y1="{th_y + th_h:.2f}" x2="{x + w:.2f}" y2="{th_y + th_h:.2f}" '
        f'stroke="#94a3b8" stroke-width="0.25"/>'
    )

    rows = [
        ("clear", "Clear (Low Ground)", "1 MP", "×1 Def · Arty rng 2", "Open ground; units exert ZOC into all adjacent hexes."),
        ("shoulder", "Shoulder Slope", "+1 MP uphill*", "−1 col if all att downhill · Rng 2", "*Road negates +1 MP uphill; level/downhill = 1 MP."),
        ("crest", "Crest / Heights", "+1 MP uphill*", "−1 col uphill · Arty rng 3", "Pratzen, Santon, Zuran; commanding fire at range 2–3."),
        ("building", "Building / Village", "1 MP", "×2 Defense", "Height does not stack with ×2 (uses −1 uphill shift)."),
        ("walled", "Walled (Pheasantry)", "1 MP", "×2 Defense", "East bank strongpoint (0821) facing Sokolnitz castle."),
        ("fortified", "Fortified (Santon)", "1 MP", "×2 Def · Crest Arty rng 3", "Scarped redoubt (1503); Allied VC anchor (+6 VP)."),
        ("road", "Road / Woods-Road", "1 MP (no uphill)", "Woods-rd: ×2 Def, blocks LOS", "Enter/exit woods-rd via road only; friendly unit on road keeps LoC."),
        ("impassable", "Woods / Pond", "Impassable", "Blocks Artillery LOS", "Never entered, retreated, or advanced into."),
        ("stream", "Stream (Goldbach/Litava)", "Impassable", "No melee · Arty bombards (rng 1+)", "Blocks ZOC &amp; contact. Litava has zero crossings."),
        ("bridge", "Bridge (White Dot)", "1 MP (all arms)", "Melee &amp; ZOC cross normally", "4 Goldbach bridges: Telnitz, Sok. Castle, Puntowitz, Girzikowitz."),
        ("ford", "Ford / Causeway (F)", "2 MP Inf/Cav · No Arty", "Inf/Cav ZOC &amp; melee (no Arty ZOC)", "Kobelnitz (0917–1017); impassable to artillery (no ZOC/move/retreat)."),
    ]

    row_h = 6.25
    cur_y = th_y + th_h
    for idx, (kind, name, mv, cbt, note) in enumerate(rows):
        if idx % 2 == 1:
            p.append(
                f'<rect x="{x + 0.2:.2f}" y="{cur_y:.2f}" width="{w - 0.4:.2f}" '
                f'height="{row_h:.2f}" fill="#f8f4eb"/>'
            )
        cy = cur_y + row_h / 2.0
        sx = col_x[0] + 5.2
        r = 2.45
        if kind == "clear":
            p.append(f'<polygon points="{mini_hex_points(sx, cy, r)}" fill="#f7f1e6" stroke="#7a7163" stroke-width="0.22"/>')
        elif kind == "shoulder":
            p.append(f'<polygon points="{mini_hex_points(sx, cy, r)}" fill="#efe4c4" stroke="#7a7163" stroke-width="0.22"/>')
        elif kind == "crest":
            p.append(f'<polygon points="{mini_hex_points(sx, cy, r)}" fill="#e4d7a8" stroke="#7a7163" stroke-width="0.22"/>')
        elif kind == "building":
            p.append(f'<polygon points="{mini_hex_points(sx, cy, r)}" fill="#f7f1e6" stroke="#7a7163" stroke-width="0.22"/>')
            p.append(f'<rect x="{sx - 1.3:.2f}" y="{cy - 0.9:.2f}" width="1.1" height="0.8" fill="#1b3a5c"/>')
            p.append(f'<rect x="{sx + 0.1:.2f}" y="{cy - 0.5:.2f}" width="1.2" height="0.9" fill="#1b3a5c"/>')
            p.append(f'<rect x="{sx - 0.8:.2f}" y="{cy + 0.2:.2f}" width="1.0" height="0.7" fill="#1b3a5c"/>')
        elif kind == "walled":
            p.append(f'<polygon points="{mini_hex_points(sx, cy, r)}" fill="#c5d2a4" stroke="#7a7163" stroke-width="0.22"/>')
            p.append(f'<rect x="{sx - 1.3:.2f}" y="{cy - 1.0:.2f}" width="2.6" height="2.0" fill="none" stroke="#1b3a5c" stroke-width="0.35"/>')
        elif kind == "fortified":
            p.append(f'<polygon points="{mini_hex_points(sx, cy, r)}" fill="#e4d7a8" stroke="#7a7163" stroke-width="0.22"/>')
            p.append(f'<polygon points="{sx:.2f},{cy - 1.2:.2f} {sx + 1.3:.2f},{cy + 0.9:.2f} {sx - 1.3:.2f},{cy + 0.9:.2f}" fill="#1b3a5c"/>')
        elif kind == "road":
            p.append(f'<polygon points="{mini_hex_points(sx, cy, r)}" fill="#7eae72" stroke="#7a7163" stroke-width="0.22"/>')
            p.append(f'<line x1="{sx - 2.2:.2f}" y1="{cy + 0.9:.2f}" x2="{sx + 2.2:.2f}" y2="{cy - 0.9:.2f}" stroke="#8a5a2b" stroke-width="0.85" stroke-linecap="round"/>')
        elif kind == "impassable":
            p.append(f'<polygon points="{mini_hex_points(sx - 1.3, cy, 1.8)}" fill="#7eae72" stroke="#5b6d55" stroke-width="0.2"/>')
            p.append(f'<polygon points="{mini_hex_points(sx + 1.6, cy, 1.8)}" fill="#9ebfd4" stroke="#5b7a8c" stroke-width="0.2"/>')
        elif kind == "stream":
            p.append(f'<line x1="{sx - 2.6:.2f}" y1="{cy + 1.2:.2f}" x2="{sx + 2.6:.2f}" y2="{cy - 1.2:.2f}" stroke="#2a6fbf" stroke-width="1.05" stroke-linecap="round"/>')
        elif kind == "bridge":
            p.append(f'<line x1="{sx - 2.6:.2f}" y1="{cy + 1.2:.2f}" x2="{sx + 2.6:.2f}" y2="{cy - 1.2:.2f}" stroke="#2a6fbf" stroke-width="1.05" stroke-linecap="round"/>')
            p.append(f'<circle cx="{sx:.2f}" cy="{cy:.2f}" r="1.25" fill="#ffffff" stroke="#1a1a1a" stroke-width="0.4"/>')
        elif kind == "ford":
            p.append(f'<line x1="{sx - 2.6:.2f}" y1="{cy + 1.2:.2f}" x2="{sx + 2.6:.2f}" y2="{cy - 1.2:.2f}" stroke="#2a6fbf" stroke-width="1.05" stroke-linecap="round"/>')
            p.append(f'<circle cx="{sx:.2f}" cy="{cy:.2f}" r="1.55" fill="#fde68a" stroke="#92400e" stroke-width="0.4"/>')
            p.append(f'<text x="{sx:.2f}" y="{cy + 0.72:.2f}" text-anchor="middle" font-size="2.0" font-weight="800" fill="#78350f">F</text>')

        ty = cur_y + 4.05
        p.append(f'<text x="{col_x[0] + 10.2:.2f}" y="{ty:.2f}" font-size="2.25" font-weight="700" fill="#1e293b">{name}</text>')
        p.append(f'<text x="{col_x[1] + 2.0:.2f}" y="{ty:.2f}" font-size="2.18" font-weight="600" fill="#334155">{mv}</text>')
        p.append(f'<text x="{col_x[2] + 2.0:.2f}" y="{ty:.2f}" font-size="2.15" fill="#1e293b">{cbt}</text>')
        p.append(f'<text x="{col_x[3] + 2.0:.2f}" y="{ty:.2f}" font-size="2.1" fill="#475569">{note}</text>')
        p.append(
            f'<line x1="{x + 0.3:.2f}" y1="{cur_y + row_h:.2f}" x2="{x + w - 0.3:.2f}" y2="{cur_y + row_h:.2f}" '
            f'stroke="#e2dacb" stroke-width="0.18"/>'
        )
        cur_y += row_h

    # Vertical dividers inside table
    for cx in col_x[1:]:
        p.append(
            f'<line x1="{cx:.2f}" y1="{th_y:.2f}" x2="{cx:.2f}" y2="{cur_y:.2f}" '
            f'stroke="#d6cebe" stroke-width="0.2"/>'
        )

    # Bottom ZOC + Objective summary bar
    foot_y = cur_y + 0.5
    foot_h = y + h - foot_y - 0.4
    p.append(
        f'<rect x="{x + 0.8:.2f}" y="{foot_y:.2f}" width="{w - 1.6:.2f}" height="{foot_h:.2f}" '
        f'rx="0.6" fill="#f3ede0" stroke="#d4c9b4" stroke-width="0.2"/>'
    )
    p.append(
        f'<text x="{x + 2.5:.2f}" y="{foot_y + 3.4:.2f}" font-size="2.08" fill="#1e293b">'
        f'<tspan font-weight="700">ZOC &amp; Mandatory Combat:</tspan> Entering enemy ZOC halts movement; '
        f'starting in EZOC freezes movement. Every phasing unit in EZOC must attack &amp; every contacted enemy must be attacked.</text>'
    )
    p.append(
        f'<text x="{x + 2.5:.2f}" y="{foot_y + 6.9:.2f}" font-size="2.08" fill="#1e293b">'
        f'<tspan font-weight="700">Objective Rings:</tspan> '
        f'<tspan font-weight="700" fill="#b45309">Gold</tspan> Pratzen (1617 / 1520) · '
        f'<tspan font-weight="700" fill="#1B4F9C">Blue dashed</tspan> FR targets (Blasowitz 2009, Holubitz 2606) · '
        f'<tspan font-weight="700" fill="#b91c1c">Red dashed</tspan> AL targets (Santon 1503, Schlapanitz 0808, Zuran 1005).</text>'
    )
    return p


def render_crt_panel(x: float, y: float, w: float, h: float) -> list[str]:
    p: list[str] = []
    # Panel frame
    p.append(
        f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}" rx="1.2" '
        f'fill="#fffdf8" stroke="#475569" stroke-width="0.35"/>'
    )
    hdr_h = 5.6
    p.append(
        f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{hdr_h:.2f}" rx="1.0" fill="#1e293b"/>'
    )
    p.append(
        f'<rect x="{x:.2f}" y="{y + hdr_h - 1.2:.2f}" width="{w:.2f}" height="1.2" fill="#1e293b"/>'
    )
    p.append(
        f'<text x="{x + 3.0:.2f}" y="{y + 3.9:.2f}" font-size="2.9" font-weight="700" '
        f'letter-spacing="0.3" fill="#ffffff">COMBAT RESULTS TABLE (1979 SPI)</text>'
    )
    p.append(
        f'<text x="{x + w - 3.0:.2f}" y="{y + 3.9:.2f}" text-anchor="end" font-size="2.2" '
        f'fill="#cbd5e1">1d6 · Round Odds Down to Defender</text>'
    )

    # CRT grid
    pad = 2.2
    tx = x + pad
    ty = y + hdr_h + 1.4
    tw = w - 2.0 * pad
    die_w = 13.8
    col_w = (tw - die_w) / len(CRT_COLUMNS)
    th_h = 5.2
    row_h = 5.1

    # Header cells
    p.append(f'<rect x="{tx:.2f}" y="{ty:.2f}" width="{tw:.2f}" height="{th_h:.2f}" fill="#334155"/>')
    p.append(
        f'<text x="{tx + die_w / 2:.2f}" y="{ty + 3.55:.2f}" text-anchor="middle" '
        f'font-size="2.35" font-weight="700" fill="#ffffff">Die</text>'
    )
    for i, col_lbl in enumerate(CRT_COLUMNS):
        cx = tx + die_w + (i + 0.5) * col_w
        p.append(
            f'<text x="{cx:.2f}" y="{ty + 3.55:.2f}" text-anchor="middle" '
            f'font-size="2.55" font-weight="700" fill="#ffffff">{col_lbl}</text>'
        )

    # Data rows
    for r_idx, (die, codes) in enumerate(CRT_ROWS):
        ry = ty + th_h + r_idx * row_h
        p.append(f'<rect x="{tx:.2f}" y="{ry:.2f}" width="{die_w:.2f}" height="{row_h:.2f}" fill="#ebe4d5"/>')
        p.append(
            f'<text x="{tx + die_w / 2:.2f}" y="{ry + 3.55:.2f}" text-anchor="middle" '
            f'font-size="2.6" font-weight="800" fill="#1e293b">{die}</text>'
        )
        for c_idx, code in enumerate(codes):
            cx0 = tx + die_w + c_idx * col_w
            p.append(
                f'<rect x="{cx0:.2f}" y="{ry:.2f}" width="{col_w:.2f}" height="{row_h:.2f}" '
                f'fill="{CRT_CELL_BG[code]}"/>'
            )
            p.append(
                f'<text x="{cx0 + col_w / 2:.2f}" y="{ry + 3.55:.2f}" text-anchor="middle" '
                f'font-size="2.55" font-weight="800" fill="{CRT_CELL_FG[code]}">{code}</text>'
            )

    # CRT grid lines
    table_h = th_h + len(CRT_ROWS) * row_h
    p.append(
        f'<rect x="{tx:.2f}" y="{ty:.2f}" width="{tw:.2f}" height="{table_h:.2f}" '
        f'fill="none" stroke="#475569" stroke-width="0.3"/>'
    )
    for r_idx in range(1, len(CRT_ROWS) + 1):
        ly = ty + th_h + (r_idx - 1) * row_h
        p.append(f'<line x1="{tx:.2f}" y1="{ly:.2f}" x2="{tx + tw:.2f}" y2="{ly:.2f}" stroke="#94a3b8" stroke-width="0.2"/>')
    for c_idx in range(len(CRT_COLUMNS)):
        lx = tx + die_w + c_idx * col_w
        p.append(f'<line x1="{lx:.2f}" y1="{ty:.2f}" x2="{lx:.2f}" y2="{ty + table_h:.2f}" stroke="#94a3b8" stroke-width="0.2"/>')

    # Column shifts summary box
    sh_y = ty + table_h + 1.5
    sh_h = 8.4
    p.append(
        f'<rect x="{tx:.2f}" y="{sh_y:.2f}" width="{tw:.2f}" height="{sh_h:.2f}" rx="0.6" '
        f'fill="#f3ede0" stroke="#d4c9b4" stroke-width="0.22"/>'
    )
    p.append(
        f'<text x="{tx + 2.0:.2f}" y="{sh_y + 3.3:.2f}" font-size="2.18" fill="#1e293b">'
        f'<tspan font-weight="700">Column Shifts (cumulative, clamped 1-5 to 6-1):</tspan> '
        f'All attackers strictly downhill <tspan font-weight="700">−1 col</tspan> · '
        f'Demoralized Att (≥50% CS) <tspan font-weight="700">−1 col</tspan> · '
        f'Demoralized Def (≥50% CS) <tspan font-weight="700">+1 col</tspan>.</text>'
    )
    p.append(
        f'<text x="{tx + 2.0:.2f}" y="{sh_y + 6.7:.2f}" font-size="2.12" fill="#475569">'
        f'Voluntary odds reduction allowed prior to shifts. '
        f'<tspan font-weight="700" fill="#1e293b">Morning Fog Hold (optional, default ON):</tspan> '
        f'St-Hilaire, Vandamme &amp; IV Arty hold Turn 1 (07:00), release Turn 2 (08:00).</text>'
    )

    # Result code explanations
    ex_y = sh_y + sh_h + 1.6
    ex_rows = [
        ("Ae", "Attacker Eliminated:", "All adjacent attackers eliminated. Bombarding artillery is immune &amp; may retreat 1 hex."),
        ("Ar", "Attacker Retreats:", "Adjacent attackers retreat 1 hex away (no EZOC; else eliminated). Formation Strain +1 (+2 if CS ≥ 6)."),
        ("Ee", "Exchange:", "Defenders eliminated; attacker eliminates adjacent unit(s) with printed CS ≥ defender printed CS. Undemoralized survivors may advance."),
        ("Dr", "Defender Retreats:", "Defenders retreat 1 hex (friendly displacement allowed; no safe hex = eliminated). Strain +1 (+2 if CS ≥ 6). Undemoralized attacker may advance."),
        ("De", "Defender Eliminated:", "All defenders eliminated. Undemoralized adjacent attackers may advance 1 hex into vacated hexes."),
    ]
    ex_h = (y + h - ex_y - 1.2) / len(ex_rows)
    for idx, (code, label, desc) in enumerate(ex_rows):
        ry = ex_y + idx * ex_h
        # Pill badge
        p.append(
            f'<rect x="{tx:.2f}" y="{ry + 0.5:.2f}" width="7.2" height="4.2" rx="0.7" '
            f'fill="{CRT_CELL_BG[code]}" stroke="{CRT_CELL_FG[code]}" stroke-width="0.22"/>'
        )
        p.append(
            f'<text x="{tx + 3.6:.2f}" y="{ry + 3.45:.2f}" text-anchor="middle" '
            f'font-size="2.35" font-weight="800" fill="{CRT_CELL_FG[code]}">{code}</text>'
        )
        # Two-line wrap if long so text never overflows right edge
        text_x = tx + 8.8
        if len(label) + len(desc) > 96:
            # Split cleanly near middle sentence break
            split_idx = desc.find(". ")
            if split_idx != -1:
                line1 = desc[: split_idx + 1]
                line2 = desc[split_idx + 2 :]
            else:
                line1, line2 = desc, ""
            p.append(
                f'<text x="{text_x:.2f}" y="{ry + 2.55:.2f}" font-size="2.08" fill="#1e293b">'
                f'<tspan font-weight="700">{label}</tspan> {line1}</text>'
            )
            if line2:
                p.append(
                    f'<text x="{text_x:.2f}" y="{ry + 5.15:.2f}" font-size="2.02" fill="#475569">{line2}</text>'
                )
        else:
            p.append(
                f'<text x="{text_x:.2f}" y="{ry + 3.45:.2f}" font-size="2.08" fill="#1e293b">'
                f'<tspan font-weight="700">{label}</tspan> {desc}</text>'
            )
    return p


def build_print_svg() -> str:
    module, model, crest, slope = load_map_module()
    engine_data = json.loads(ENGINE_JSON.read_text(encoding="utf-8"))
    obj_tags = {h["id"]: h["objectiveTag"] for h in engine_data["hexes"] if h.get("objectiveTag")}
    rules_ver = engine_data.get("rulesPackVersion", "austerlitz-v1.1")

    # Configure native coordinates with zero padding so our exact mm transform maps cleanly
    module.HEX_SIZE = NATIVE_HEX_R
    module.PAD_X = 0.0
    module.PAD_TOP = 0.0

    cols, rows = model["cols"], model["rows"]
    village_ids = {}
    module.PLACES_KIND_AT.clear()
    for name, (col, row) in model["places"].items():
        _lat, _lon, label, kind = module.PLACES[name]
        hid = module.hex_id(col, row)
        module.PLACES_KIND_AT[hid] = kind
        if name == "Pratzen summit":
            village_ids[hid] = "Summit"
        elif label:
            village_ids[hid] = label

    pond_ids = {module.hex_id(c, r) for c, r in model["pond"]}
    woods_ids = {module.hex_id(c, r) for c, r in model["woods"]}

    parts: list[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{PAGE_W:.2f}mm" height="{PAGE_H:.2f}mm" '
        f'viewBox="0 0 {PAGE_W:.2f} {PAGE_H:.2f}" '
        f'font-family="Liberation Sans, DejaVu Sans, Helvetica, Arial, sans-serif">',
        f'<rect x="0" y="0" width="{PAGE_W:.2f}" height="{PAGE_H:.2f}" fill="#f9f5ec"/>',
    ]

    # --- 1. Top Title Banner (y = 8.0 to 18.2 mm) ---
    margin_x = 11.0
    band_w = PAGE_W - 2.0 * margin_x  # 435.2 mm
    parts.append(
        f'<rect x="{margin_x:.2f}" y="8.0" width="{band_w:.2f}" height="10.4" rx="1.2" fill="#162338"/>'
    )
    parts.append(
        f'<rect x="{margin_x:.2f}" y="17.6" width="{band_w:.2f}" height="0.8" fill="#d4a72c"/>'
    )
    parts.append(
        f'<text x="{margin_x + 4.0:.2f}" y="14.7" font-size="5.2" font-weight="800" '
        f'letter-spacing="0.6" fill="#ffffff">THE BATTLE OF AUSTERLITZ · 2 DECEMBER 1805</text>'
    )
    parts.append(
        f'<text x="{margin_x + band_w - 4.0:.2f}" y="12.8" text-anchor="end" font-size="2.6" '
        f'font-weight="700" fill="#f8fafc">Rules Pack {xml(rules_ver)} · 10 Hourly Turns (07:00–16:00) · 400 m/hex</text>'
    )
    parts.append(
        f'<text x="{margin_x + band_w - 4.0:.2f}" y="16.2" text-anchor="end" font-size="2.25" '
        f'fill="#cbd5e1">Arch C Printable Sheet (18&quot; × 24&quot;) · Exact 14.0 mm Hexes · Print at 100% (Actual Size)</text>'
    )

    # --- 2. Legend Table (left) & 1979 CRT + Result Codes (right) ---
    panel_y = 20.2
    panel_h = 89.2
    gap_x = 3.2
    legend_w = 248.0
    crt_w = band_w - legend_w - gap_x  # 184.0 mm
    parts.extend(render_legend_panel(margin_x, panel_y, legend_w, panel_h))
    parts.extend(render_crt_panel(margin_x + legend_w + gap_x, panel_y, crt_w, panel_h))

    # --- 3. Map Backing Frame ---
    frame_pad_x = 2.5
    frame_pad_y = 2.2
    parts.append(
        f'<rect x="{GRID_LEFT - frame_pad_x:.2f}" y="{GRID_TOP - frame_pad_y:.2f}" '
        f'width="{GRID_W + 2 * frame_pad_x:.2f}" height="{GRID_H + 2 * frame_pad_y:.2f}" '
        f'rx="1.0" fill="#f4eee1" stroke="#475569" stroke-width="0.45"/>'
    )

    # --- 4. Exact 14.000 mm Flat-to-Flat Playable Hex Map ---
    parts.append(f'<g id="map-board" transform="translate({MAP_TX:.4f},{MAP_TY:.4f}) scale({SCALE:.8f})">')

    # Hex fills & outlines
    parts.append('<g id="hexes">')
    for col in range(1, cols + 1):
        for row in range(1, rows + 1):
            hid = module.hex_id(col, row)
            cx, cy = module.hex_center(col, row)
            kind = module.PLACES_KIND_AT.get(hid, "")
            if hid in pond_ids:
                fill = "#9ebfd4"
            elif kind == "park":
                fill = "#c5d2a4"
            elif hid in woods_ids:
                fill = "#7eae72"
            elif hid in crest or kind in ("hill", "mound", "summit"):
                fill = "#e4d7a8"
            elif hid in slope:
                fill = "#efe4c4"
            else:
                fill = "#f7f1e6"
            parts.append(
                f'<path d="{module.path_hex(cx, cy)}" fill="{fill}" stroke="#8d8372" stroke-width="0.55"/>'
            )
            parts.append(
                f'<text x="{cx:.1f}" y="{cy - NATIVE_HEX_R * 0.60:.1f}" text-anchor="middle" '
                f'font-size="4.8" fill="#7c7364">{hid:04d}</text>'
            )
    parts.append("</g>")

    # Objective hex rings (subtle, clear on printed sheet)
    parts.append('<g id="objective-rings" fill="none">')
    for hid, tag in obj_tags.items():
        col, row = hid // 100, hid % 100
        cx, cy = module.hex_center(col, row)
        if tag == "pratzen":
            stroke, dash, sw = "#d97706", "", "2.0"
        elif tag == "french_obj":
            stroke, dash, sw = "#1B4F9C", ' stroke-dasharray="4.2 2.4"', "1.8"
        else:
            stroke, dash, sw = "#b91c1c", ' stroke-dasharray="4.2 2.4"', "1.8"
        # Inset slightly so ring stays cleanly inside hex border
        pts = [
            f"{cx + (NATIVE_HEX_R - 1.3) * math.cos(math.radians(60 * i)):.1f},"
            f"{cy + (NATIVE_HEX_R - 1.3) * math.sin(math.radians(60 * i)):.1f}"
            for i in range(6)
        ]
        parts.append(
            f'<polygon points="{" ".join(pts)}" stroke="{stroke}" stroke-width="{sw}"{dash}/>'
        )
    parts.append("</g>")

    # Built-up marks (villages, castle, Santon work, Pheasantry wall)
    axes = module._road_axis(model)
    mark_bottom: dict[int, float] = {}
    parts.append('<g id="built" stroke-linejoin="miter">')
    for name, (col, row) in model["places"].items():
        form = module._BUILT_FORM.get(name, "street")
        if form == "none":
            continue
        hid = module.hex_id(col, row)
        cx, cy = module.hex_center(col, row)
        axis = axes.get(hid, 0.0)
        rng = random.Random(hid)
        marks, bottom = module._built_marks(cx, cy, form, axis, rng)
        parts.extend(marks)
        mark_bottom[hid] = bottom
    parts.append("</g>")

    # Roads (smooth Bezier curves)
    parts.append(
        '<g id="roads" fill="none" stroke="#8a5a2b" stroke-width="2.0" '
        'stroke-linecap="round" stroke-linejoin="round" opacity="0.88">'
    )
    pinned = module._pinned_hexes(model)
    for name, ids in model["roads"].items():
        run: list[int] = []

        def flush(road_name: str = name) -> None:
            if len(run) >= 2:
                phase = (sum(ord(ch) for ch in road_name) % 9) * 0.55
                d, _bad = module._road_curve(run, pinned, phase)
                if d:
                    parts.append(f'<path d="{d}"/>')
            run.clear()

        for hid in ids:
            if hid is None:
                flush()
                continue
            run.append(hid)
        flush()
    parts.append("</g>")

    # Goldbach & Litava streams
    parts.append(
        '<g id="brook" stroke="#2a6fbf" stroke-width="2.8" stroke-linecap="round" fill="none">'
    )
    for col, row, direction in sorted(model["brook"]):
        cx, cy = module.hex_center(col, row)
        (x1, y1), (x2, y2) = module.edge_endpoints(cx, cy, direction)
        parts.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}"/>')
    parts.append("</g>")

    # Bridges & Kobelnitz Ford
    parts.append('<g id="bridges">')
    for col, row, direction, _name, kind in model["bridges"]:
        cx, cy = module.hex_center(col, row)
        mx, my = module.edge_midpoint(cx, cy, direction)
        if kind == "ford":
            parts.append(
                f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="4.5" fill="#fde68a" '
                f'stroke="#92400e" stroke-width="1.2"/>'
            )
            parts.append(
                f'<text x="{mx:.1f}" y="{my + 2.0:.1f}" text-anchor="middle" '
                f'font-size="5.8" font-weight="800" fill="#78350f">F</text>'
            )
        else:
            parts.append(
                f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="3.6" fill="#ffffff" '
                f'stroke="#1a1a1a" stroke-width="1.2"/>'
            )
    parts.append("</g>")

    # Place labels & Pond names
    parts.append('<g id="labels">')
    label_ascent = 6.8 * 0.74
    for hid, label in village_ids.items():
        col, row = hid // 100, hid % 100
        cx, cy = module.hex_center(col, row)
        bottom = mark_bottom.get(hid, cy + 1.0)
        baseline = max(bottom + 1.8 + label_ascent, cy + 6.4)
        baseline = min(baseline, cy + 16.2)
        parts.append(
            f'<text x="{cx:.1f}" y="{baseline:.1f}" text-anchor="middle" '
            f'font-size="6.8" font-weight="700" fill="#1f1a14" '
            f'stroke="#f7f1e6" stroke-width="1.6" paint-order="stroke">{xml(label)}</text>'
        )
    parts.append(module._pond_label(model, "Satschan pond", module.SATSCHAN_POND))
    parts.append(module._pond_label(model, "Menitz pond", module.MENITZ_POND))
    parts.append("</g>")
    parts.append("</g>")  # end #map-board

    # --- 5. Side Margin Annotations: Reinforcement Entry Arrows, LoC Edges, Compass, Scale ---
    def hex_mm_center(col: int, row: int) -> tuple[float, float]:
        nx, ny = module.hex_center(col, row)
        return MAP_TX + nx * SCALE, MAP_TY + ny * SCALE

    # French reinforcement entry arrows on West margin
    for row, turn_lbl, title_lbl, hex_lbl in (
        (8, "TURN 3 (09:00)", "Bernadotte (I Corps)", "Entry Hex 0108"),
        (27, "TURN 2 (08:00)", "Friant (III Corps)", "Entry Hex 0127"),
    ):
        hx, hy = hex_mm_center(1, row)
        tip_x = GRID_LEFT - 1.2
        box_x = 11.0
        box_w = tip_x - box_x - 3.2
        parts.append(
            f'<rect x="{box_x:.2f}" y="{hy - 6.2:.2f}" width="{box_w:.2f}" height="12.4" rx="1.0" '
            f'fill="#ffffff" stroke="#1B4F9C" stroke-width="0.45"/>'
        )
        parts.append(
            f'<text x="{box_x + box_w / 2:.2f}" y="{hy - 2.3:.2f}" text-anchor="middle" '
            f'font-size="2.3" font-weight="800" fill="#1B4F9C">{turn_lbl}</text>'
        )
        parts.append(
            f'<text x="{box_x + box_w / 2:.2f}" y="{hy + 1.1:.2f}" text-anchor="middle" '
            f'font-size="2.2" font-weight="700" fill="#1e293b">{title_lbl}</text>'
        )
        parts.append(
            f'<text x="{box_x + box_w / 2:.2f}" y="{hy + 4.3:.2f}" text-anchor="middle" '
            f'font-size="1.95" fill="#475569">{hex_lbl}</text>'
        )
        # Arrow triangle
        parts.append(
            f'<polygon points="{tip_x:.2f},{hy:.2f} {tip_x - 3.0:.2f},{hy - 2.2:.2f} '
            f'{tip_x - 3.0:.2f},{hy + 2.2:.2f}" fill="#1B4F9C"/>'
        )

    # Vertical LoC edge callouts in left & right margins
    mid_y = GRID_TOP + GRID_H / 2.0
    parts.append(
        f'<text x="23.0" y="{mid_y:.2f}" text-anchor="middle" font-size="2.8" font-weight="700" '
        f'letter-spacing="0.9" fill="#1B4F9C" transform="rotate(-90 23.0 {mid_y:.2f})">'
        f'◀  FRENCH LINE OF COMMUNICATION EDGE (WEST · COL 01)  ◀</text>'
    )
    east_x = GRID_LEFT + GRID_W + 16.0
    parts.append(
        f'<text x="{east_x:.2f}" y="{mid_y:.2f}" text-anchor="middle" font-size="2.8" font-weight="700" '
        f'letter-spacing="0.9" fill="#991b1b" transform="rotate(90 {east_x:.2f} {mid_y:.2f})">'
        f'▶  ALLIED LINE OF COMMUNICATION EDGE (EAST · COL 31)  ▶</text>'
    )
    # North Allied LoC note subtly centered on top edge of map frame
    parts.append(
        f'<rect x="{GRID_LEFT + GRID_W / 2 - 44:.2f}" y="{GRID_TOP - 4.1:.2f}" width="88" height="3.6" '
        f'rx="0.6" fill="#fffdf8" stroke="#b91c1c" stroke-width="0.25"/>'
    )
    parts.append(
        f'<text x="{GRID_LEFT + GRID_W / 2:.2f}" y="{GRID_TOP - 1.65:.2f}" text-anchor="middle" '
        f'font-size="2.15" font-weight="700" fill="#991b1b">▲ ALLIED LINE OF COMMUNICATION EDGE (NORTH · ROW 01) ▲</text>'
    )

    # Compass Rose in upper-right margin beside map
    comp_x = GRID_LEFT + GRID_W + 19.5
    comp_y = GRID_TOP + 22.0
    parts.append(
        f'<circle cx="{comp_x:.2f}" cy="{comp_y:.2f}" r="9.5" fill="#fffdf8" stroke="#64748b" stroke-width="0.35"/>'
    )
    parts.append(
        f'<polygon points="{comp_x:.2f},{comp_y - 7.4:.2f} {comp_x + 2.3:.2f},{comp_y:.2f} '
        f'{comp_x:.2f},{comp_y - 1.5:.2f}" fill="#1e293b"/>'
    )
    parts.append(
        f'<polygon points="{comp_x:.2f},{comp_y - 7.4:.2f} {comp_x - 2.3:.2f},{comp_y:.2f} '
        f'{comp_x:.2f},{comp_y - 1.5:.2f}" fill="#94a3b8"/>'
    )
    parts.append(
        f'<polygon points="{comp_x:.2f},{comp_y + 7.4:.2f} {comp_x + 1.8:.2f},{comp_y:.2f} '
        f'{comp_x - 1.8:.2f},{comp_y:.2f}" fill="none" stroke="#64748b" stroke-width="0.3"/>'
    )
    parts.append(
        f'<text x="{comp_x:.2f}" y="{comp_y - 10.6:.2f}" text-anchor="middle" '
        f'font-size="3.2" font-weight="800" fill="#1e293b">N</text>'
    )

    # Exact 14 mm print verification bar in lower-right margin
    bar_x = GRID_LEFT + GRID_W + 8.0
    bar_y = GRID_BOTTOM - 26.0
    parts.append(
        f'<rect x="{bar_x:.2f}" y="{bar_y:.2f}" width="23.5" height="24.0" rx="1.0" '
        f'fill="#fffdf8" stroke="#64748b" stroke-width="0.3"/>'
    )
    parts.append(
        f'<text x="{bar_x + 11.75:.2f}" y="{bar_y + 3.8:.2f}" text-anchor="middle" '
        f'font-size="2.0" font-weight="700" fill="#1e293b">PRINT SCALE CHECK</text>'
    )
    # 14.000 mm vertical gauge
    gx = bar_x + 6.0
    gy0 = bar_y + 6.2
    gy1 = gy0 + 14.0
    parts.append(f'<line x1="{gx:.2f}" y1="{gy0:.2f}" x2="{gx:.2f}" y2="{gy1:.2f}" stroke="#1e293b" stroke-width="0.45"/>')
    parts.append(f'<line x1="{gx - 2.0:.2f}" y1="{gy0:.2f}" x2="{gx + 2.0:.2f}" y2="{gy0:.2f}" stroke="#1e293b" stroke-width="0.45"/>')
    parts.append(f'<line x1="{gx - 2.0:.2f}" y1="{gy1:.2f}" x2="{gx + 2.0:.2f}" y2="{gy1:.2f}" stroke="#1e293b" stroke-width="0.45"/>')
    parts.append(
        f'<text x="{gx + 3.4:.2f}" y="{gy0 + 5.8:.2f}" font-size="2.35" font-weight="800" fill="#1e293b">14.0 mm</text>'
    )
    parts.append(
        f'<text x="{gx + 3.4:.2f}" y="{gy0 + 9.0:.2f}" font-size="1.95" fill="#475569">1 hex = 400 m</text>'
    )
    parts.append(
        f'<text x="{gx + 3.4:.2f}" y="{gy0 + 12.0:.2f}" font-size="1.85" fill="#475569">Arch C 18&quot;×24&quot;</text>'
    )

    # Bottom footer strip
    foot_y = PAGE_H - 4.2
    parts.append(
        f'<text x="{GRID_LEFT:.2f}" y="{foot_y:.2f}" font-size="2.1" fill="#475569">'
        f'Scale: 14.0 mm flat-to-flat = 400 m/hex (2.5 hexes = 1 km) · 12.5 mm counters recommended · '
        f'MIT Open Source — Napoleonic Wargame &amp; RSI Platform</text>'
    )
    parts.append(
        f'<text x="{GRID_LEFT + GRID_W:.2f}" y="{foot_y:.2f}" text-anchor="end" font-size="2.1" fill="#475569">'
        f'Sources: Weimar (1805), Materialien (1806), 1st Military Survey, Copernicus GLO-90 DEM</text>'
    )

    parts.append("</svg>\n")
    return "\n".join(parts)


def render_pdf_via_chrome(svg_path: Path, pdf_path: Path) -> None:
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")
    if not chrome:
        raise SystemExit("google-chrome/chromium not found on PATH; cannot render PDF")

    svg_text = svg_path.read_text(encoding="utf-8")
    html = f"""<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>The Battle of Austerlitz (2 December 1805) — Printable Player Map (Arch C, 14 mm Hex)</title>
<style>
  @page {{
    size: {PAGE_W_IN}in {PAGE_H_IN}in;
    margin: 0;
  }}
  html, body {{
    margin: 0;
    padding: 0;
    width: {PAGE_W_IN}in;
    height: {PAGE_H_IN}in;
    overflow: hidden;
    background: #f9f5ec;
  }}
  svg {{
    display: block;
    width: {PAGE_W_IN}in;
    height: {PAGE_H_IN}in;
  }}
</style>
</head>
<body>
{svg_text}
</body>
</html>
"""
    with tempfile.TemporaryDirectory() as tmp:
        html_path = Path(tmp) / "map-print.html"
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
    svg_text = build_print_svg()
    OUT_SVG.write_text(svg_text, encoding="utf-8")
    print(f"wrote {OUT_SVG} ({PAGE_W:.2f} mm x {PAGE_H:.2f} mm, hex flat-to-flat = {HEX_FLAT_MM:.3f} mm)")
    render_pdf_via_chrome(OUT_SVG, OUT_PDF)
    print(f"wrote {OUT_PDF} ({OUT_PDF.stat().st_size / 1024:.1f} KiB)")


if __name__ == "__main__":
    main()
