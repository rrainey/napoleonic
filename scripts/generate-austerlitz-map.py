#!/usr/bin/env python3
"""
Austerlitz ground sheet at the NaW hex scale.

Index step is 260 m in both column and row, the same convention as
scripts/generate-ligny-map.py and NaW. Flat-top, even-q: even columns
are shifted down by half a hex.

Placement is derived from coordinates, not from a redrawn book map.
See docs/scenario-austerlitz/map-design.md for which source owns
each feature class. Beauvoisin's 1:11,300 sheet is not yet registered
onto this grid.
"""

from __future__ import annotations

import heapq
import json
import math
import os
import random
import time
import urllib.error
import urllib.request

HEX_M = 400.0  # center-to-center distance between adjacent hexes (flat-to-flat width), meters
R_M = HEX_M / math.sqrt(3.0)
DX_M = 1.5 * R_M
DY_M = HEX_M
HEX_SIZE = 18  # SVG center-to-vertex, pixels
LAT0 = 49.14
M_LAT = 111_132.0
M_LON = 111_320.0 * math.cos(math.radians(LAT0))

# Origin for the meter projection. Shift is (0, 0) (even column shift preserves even-q parity).
ORIGIN = (49.200, 16.690)  # lat, lon  (north of Bosenitz, west of the valley)

DEM_URL = "https://api.open-meteo.com/v1/elevation"


def meters(lat: float, lon: float) -> tuple[float, float]:
    """East meters, south meters, from ORIGIN."""
    east = (lon - ORIGIN[1]) * M_LON
    south = (ORIGIN[0] - lat) * M_LAT
    return east, south


def latlon(east: float, south: float) -> tuple[float, float]:
    lon = ORIGIN[1] + east / M_LON
    lat = ORIGIN[0] - south / M_LAT
    return lat, lon


def hex_of(lat: float, lon: float) -> tuple[int, int]:
    """Isotropic flat-top even-q nearest hex."""
    east, south = meters(lat, lon)
    c0 = int(round(east / DX_M))
    best: tuple[float, int, int] | None = None
    for c in range(c0 - 1, c0 + 2):
        cx = DX_M * c
        r0 = int(round(south / DY_M - 0.5 * (1 - (c & 1))))
        for r in range(r0 - 1, r0 + 2):
            cy = DY_M * (r + 0.5 * (1 - (c & 1)))
            d2 = (east - cx) ** 2 + (south - cy) ** 2
            if best is None or d2 < best[0]:
                best = (d2, c, r)
    assert best is not None
    return best[1], best[2]


def hex_id(col: int, row: int) -> int:
    return col * 100 + row


# --- Control points --------------------------------------------------
# Modern surveyed positions of places that stand on the 1805/06 plans.
# Village coordinates are the settlement, not a modern bypass.

PLACES = {
    # 1805 name: (lat, lon, label on the sheet, kind)
    # kind: village, castle, park, mound, hill
    "Santon": (49.1885429, 16.7638795, "Santon", "hill"),
    "Bosenitz": (49.19177, 16.77146, "Bosenitz", "village"),
    "Blasowitz": (49.1657060, 16.7858382, "Blasowitz", "village"),
    "Holubitz": (49.17749, 16.81214, "Holubitz", "village"),
    "Schlapanitz": (49.1688974, 16.7272687, "Schlapanitz", "village"),
    "Bellowitz": (49.18041, 16.72065, "Bellowitz", "village"),
    "Girzikowitz": (49.1671269, 16.7584954, "Girzikowitz", "village"),
    "Puntowitz": (49.1521571, 16.7422852, "Puntowitz", "village"),
    "Kobelnitz": (49.1380337, 16.7318245, "Kobelnitz", "village"),
    "Zuran": (49.1797553, 16.7384239, "Zuran", "mound"),
    "Sokolnitz castle": (49.1178666, 16.7248485, "Sok. castle", "castle"),
    "Sokolnitz": (49.1136525, 16.7210969, "Sokolnitz", "village"),
    "Pheasantry": (49.1230, 16.7275, "Pheasantry", "park"),
    # Historic 1805 Telnitz core (Church of St. John the Baptist / Masarykovo namesti),
    # on the LEFT (EAST) bank of the Goldbach / Ricka immediately north of Satschan pond.
    "Telnitz": (49.1021, 16.7183, "Telnitz", "village"),
    "Pratzen": (49.1377727, 16.7643378, "Pratzen", "village"),
    "Pratzen summit": (49.12795, 16.76352, "", "summit"),
    "Krzenowitz": (49.1421614, 16.8293197, "Krzenowitz", "village"),
    "Augezd": (49.1043477, 16.7573682, "Augezd", "village"),
    "Satschan": (49.0878859, 16.7337431, "Satschan", "village"),
    "Menitz": (49.0823951, 16.6942374, "Menitz", "village"),
    "Hostieradek": (49.11765, 16.78430, "Hostieradek", "village"),
    # Southeast villages on the 1806 plans, inside the footprint
    # Krzenowitz and Menitz already fix. They do not move the margin.
    "Birnbaum": (49.12920, 16.83348, "Birnbaum", "village"),
    "Sbischow": (49.13250, 16.80389, "Sbischow", "village"),
    "Scharatitz": (49.116431, 16.802056, "Scharatitz", "village"),
}

# Counted out of the margin. See build_model.
_INTERIOR = {"Birnbaum", "Sbischow", "Scharatitz"}

# Goldbach / Říčka, generalized to the valley line. Runs cleanly
# EAST of Sokolnitz (0724), Sokolnitz castle (0723), Kobelnitz (0917),
# and Puntowitz (1113), while keeping Telnitz (0627), the Pheasantry (0821),
# and Girzikowitz (1409) on the EAST (Allied) bank.
STREAM = [
    (49.173, 16.742),  # north of Girzikowitz bridge
    (49.167, 16.752),  # west of Girzikowitz
    (49.158, 16.747),
    (49.151, 16.746),  # east side of Puntowitz (1113)
    (49.144, 16.742),
    (49.137, 16.736),  # east side of Kobelnitz (0917)
    (49.130, 16.732),
    (49.123, 16.725),  # west side of Pheasantry (0821)
    (49.118, 16.727),  # east side of Sokolnitz castle (0723)
    (49.113, 16.726),  # east side of Sokolnitz (0724)
    (49.106, 16.718),
    (49.100, 16.712),  # west side of Telnitz (0627), past Rozkydaluv mlyn (0527)
    (49.096, 16.710),  # into Satschan pond north shore
]

# Crossings attested by the orders or by the fighting in the villages.
# (lat, lon, kind): "bridge" (all arms, 1 MP) or "ford" (narrow causeway/ford: 2 MP, no artillery).
CROSSINGS = {
    "Girzikowitz": (49.167, 16.752, "bridge"),
    "Puntowitz": (49.1525, 16.7455, "bridge"),
    "Kobelnitz": (49.1385, 16.7355, "ford"),
    "Sokolnitz": (49.117, 16.727, "bridge"),
    "Telnitz": (49.1010, 16.7155, "bridge"),  # 0527 <-> 0627 (immediately west of Telnitz)
}

# Pond basins, generalized for the 400 m/hex grid.
# Menitz pond: cols 2-3, rows 29-32. Satschan pond: cols 5-9, rows 28-30.
# Causeway neck stays dry along column 4 (south of Telnitz 0427).
MENITZ_POND = [
    (49.0955, 16.6950),
    (49.0955, 16.7065),
    (49.0790, 16.7065),
    (49.0790, 16.6950),
]
SATSCHAN_POND = [
    (49.0985, 16.7110),
    (49.0985, 16.7365),
    (49.0885, 16.7365),
    (49.0885, 16.7110),
]
CAUSEWAY = [(49.09940, 16.70785), (49.07834, 16.70785)]

# Litava / Littawa, generalized to the valley line. The 1806 plans draw
# it from the east, past Birnbaum, Sbischow, and Scharatitz, south of
# Hostieradek and Augezd, into the Satschan pond. The channel was
# regulated in 1912–1930, so the modern bed is not traced. The last
# point lies in the pond so the chain stops on the shore. No crossing
# has been read off a period plan. The Rychmanov bridge is not a dot.
LITAVA = [
    (49.1260, 16.8380),  # east edge, south of the road to Austerlitz
    (49.1272, 16.8335),  # south side of Birnbaum
    (49.1308, 16.8040),  # Sbischow, in the valley
    (49.1135, 16.8055),  # south/east side of Scharatitz (keeps Scharatitz on north bank)
    (49.1095, 16.7840),  # south of Hostieradek
    (49.1032, 16.7630),  # Rychmanov, south side of Augezd
    (49.0930, 16.7320),  # inside the Satschan pond; the trace stops
]

ROADS = {
    "Olmütz road": [
        (49.184, 16.690),
        (49.184, 16.730),
        (49.186, 16.755),
        (49.188, 16.764),
        (49.192, 16.772),
        (49.200, 16.791),
    ],
    # Brünn–Schlapanitz approach (Bernadotte Turn 3 entry road from west edge 0108)
    "Brünn–Schlapanitz": [
        (49.1689, 16.6950),
        (49.1688974, 16.7272687),
    ],
    # Raygern–Telnitz approach (Friant/Davout Turn 2 entry road from west edge 0127,
    # crossing the Goldbach bridge 0527 <-> 0627 into east-bank Telnitz 0627)
    "Raygern–Telnitz": [
        (49.1018, 16.6950),
        (49.1022, 16.7125),
        (49.1021, 16.7183),
    ],
    # West bank. The earlier line ran through Puntowitz and the
    # pheasantry and so walked down the brook. Crossings are the
    # bridge edges, used by the roads that actually change banks.
    "Valley road": [
        (49.1688974, 16.7272687),
        (49.1380337, 16.7318245),
        (49.130, 16.720),
        (49.1178666, 16.7248485),
        (49.1136525, 16.7210969),
        (49.1004, 16.7120),
        (49.1004230, 16.7070670),
    ],
    "Girzikowitz road": [
        (49.169, 16.727),
        (49.167, 16.758),
        (49.152, 16.742),
    ],
    "Onto the Pratzen": [
        (49.152, 16.742),
        (49.145, 16.752),
        (49.138, 16.764),
        (49.128, 16.764),
    ],
    "Pratzen–Austerlitz": [
        (49.138, 16.764),
        (49.142, 16.800),
        (49.142, 16.829),
        (49.145, 16.860),
    ],
    "South shore": [
        (49.1021, 16.7183),
        (49.102, 16.735),
        (49.104, 16.757),
    ],
    "Causeway road": [
        # Down the one-hex dike, then around the south shore to Menitz.
        # A straight line from Telnitz to Menitz crosses the west pond.
        (49.09940, 16.70785),
        (49.07834, 16.70785),
        (49.07834, 16.69357),
        (49.08302, 16.69357),
    ],
    "Bagration rear": [
        (49.166, 16.786),
        (49.177, 16.812),
        (49.180, 16.835),
    ],
}


def point_in_poly(lat: float, lon: float, poly: list[tuple[float, float]]) -> bool:
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        yi, xi = poly[i]
        yj, xj = poly[j]
        if ((xi > lon) != (xj > lon)) and (
            lat < (yj - yi) * (lon - xi) / (xj - xi + 1e-15) + yi
        ):
            inside = not inside
        j = i
    return inside


def dist_m(lat: float, lon: float, lat2: float, lon2: float) -> float:
    east = (lon - lon2) * M_LON
    south = (lat2 - lat) * M_LAT
    return math.hypot(east, south)


def dist_to_segment(lat: float, lon: float, a: tuple[float, float], b: tuple[float, float]) -> float:
    ax, ay = meters(a[0], a[1])
    bx, by = meters(b[0], b[1])
    px, py = meters(lat, lon)
    dx, dy = bx - ax, by - ay
    length2 = dx * dx + dy * dy
    if length2 == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length2))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


# --- Hex geometry (matches generate-ligny-map.py) --------------------

OPPOSITE_EDGE = {"N": "S", "S": "N", "NE": "SW", "SW": "NE", "SE": "NW", "NW": "SE"}

EVEN_Q_NEIGHBORS = {
    # col even
    0: {"N": (0, -1), "NE": (1, 0), "SE": (1, 1), "S": (0, 1), "SW": (-1, 1), "NW": (-1, 0)},
    # col odd
    1: {"N": (0, -1), "NE": (1, -1), "SE": (1, 0), "S": (0, 1), "SW": (-1, 0), "NW": (-1, -1)},
}


def neighbors(col: int, row: int) -> list[tuple[int, int, str]]:
    out = []
    for name, (dc, dr) in EVEN_Q_NEIGHBORS[col & 1].items():
        out.append((col + dc, row + dr, name))
    return out


PAD_X = 28
PAD_TOP = 68


def hex_center(col: int, row: int) -> tuple[float, float]:
    x = HEX_SIZE * 1.5 * col
    y = HEX_SIZE * math.sqrt(3) * (row + 0.5 * (1 - (col & 1)))
    return x + PAD_X, y + PAD_TOP


def hex_vertices(cx: float, cy: float) -> list[tuple[float, float]]:
    return [
        (cx + HEX_SIZE * math.cos(math.radians(60 * i)),
         cy + HEX_SIZE * math.sin(math.radians(60 * i)))
        for i in range(6)
    ]


def edge_endpoints(cx: float, cy: float, direction: str) -> tuple[tuple[float, float], tuple[float, float]]:
    v = hex_vertices(cx, cy)
    edges = {"SE": (0, 1), "S": (1, 2), "SW": (2, 3), "NW": (3, 4), "N": (4, 5), "NE": (5, 0)}
    a, b = edges[direction]
    return v[a], v[b]


def edge_midpoint(cx: float, cy: float, direction: str) -> tuple[float, float]:
    (x1, y1), (x2, y2) = edge_endpoints(cx, cy, direction)
    return (x1 + x2) / 2, (y1 + y2) / 2


def nearest_hex(lat: float, lon: float, cols: int, rows: int) -> tuple[int, int]:
    col, row = hex_of(lat, lon)
    return max(1, min(cols, col)), max(1, min(rows, row))


def hex_latlon(col: int, row: int) -> tuple[float, float]:
    east = DX_M * col
    south = DY_M * (row + 0.5 * (1 - (col & 1)))
    return latlon(east, south)


# Vertex indices around a flat-top hex, matching edge_endpoints.
_EDGE_VERTS = {"SE": (0, 1), "S": (1, 2), "SW": (2, 3), "NW": (3, 4), "N": (4, 5), "NE": (5, 0)}


def _vertex_xy(col: int, row: int, index: int) -> tuple[float, float]:
    """Hex vertex in the same pixel plane as hex_center, without the page pad."""
    cx = HEX_SIZE * 1.5 * col
    cy = HEX_SIZE * math.sqrt(3) * (row + 0.5 * (1 - (col & 1)))
    ang = math.radians(60 * index)
    return cx + HEX_SIZE * math.cos(ang), cy + HEX_SIZE * math.sin(ang)


def _vkey(x: float, y: float) -> tuple[int, int]:
    return (round(x * 10), round(y * 10))


def _undirected_delta(a: float, b: float) -> float:
    """Smallest angle between two undirected lines, in radians, 0 to pi/2."""
    d = abs(a - b) % math.pi
    return min(d, math.pi - d)


def trace_brook(
    polyline: list[tuple[float, float]],
    shift: tuple[int, int],
    cols: int,
    rows: int,
    pond: set[tuple[int, int]],
) -> tuple[list[tuple[int, int, str]], dict]:
    """Snap a bed to one vertex-connected chain of hex sides.

    A side that runs with the local tangent is preferred. On a north-south
    bed that is the diagonal family. A horizontal side is taken where the
    bed itself turns toward east-west, or where the bed has stepped across
    into the next column and the diagonal side has left it. The chain stops
    at a pond or on the land neck between two ponds. A bridge is a passable
    side of this chain, not a gap in it.
    """
    shift_c, shift_r = shift

    def on_dike(col: int, row: int) -> bool:
        """Land with a pond within three columns on both flanks."""
        if not (1 <= col <= cols and 1 <= row <= rows) or (col, row) in pond:
            return False
        west = any((c, row) in pond for c in range(max(1, col - 3), col))
        east = any((c, row) in pond for c in range(col + 1, min(cols, col + 3) + 1))
        return west and east

    def bed_xy(lat: float, lon: float) -> tuple[float, float]:
        east, south = meters(lat, lon)
        # Convert isotropic meters directly into the HEX_SIZE SVG plane (without page pad):
        # 1.5*HEX_SIZE corresponds to DX_M; sqrt(3)*HEX_SIZE corresponds to DY_M.
        x = (east / DX_M + shift_c) * (HEX_SIZE * 1.5)
        y = (south / DY_M + shift_r) * (HEX_SIZE * math.sqrt(3))
        return x, y

    samples: list[tuple[float, float]] = []
    for i in range(len(polyline) - 1):
        a, b = polyline[i], polyline[i + 1]
        steps = max(2, int(dist_m(a[0], a[1], b[0], b[1]) / 40))
        for s in range(steps + 1):
            t = s / steps
            lat = a[0] + (b[0] - a[0]) * t
            lon = a[1] + (b[1] - a[1]) * t
            # Stop where the bed enters a pond or the dike between ponds.
            # A bridge stays in the chain. The causeway is the gap.
            raw_c, raw_r = hex_of(lat, lon)
            col = raw_c + shift_c
            row = raw_r + shift_r
            if samples and ((col, row) in pond or on_dike(col, row)):
                break
            samples.append(bed_xy(lat, lon))
        else:
            continue
        break
    if len(samples) < 2:
        return [], {"edges": 0, "breaks": 0, "mean_deg": 0.0, "max_deg": 0.0, "cover": 0.0}

    arc: list[float] = [0.0]
    for (x0, y0), (x1, y1) in zip(samples, samples[1:]):
        arc.append(arc[-1] + math.hypot(x1 - x0, y1 - y0))
    total = arc[-1]

    def project(x: float, y: float) -> tuple[float, float, float]:
        """Return (distance, arc length, tangent radians) of the nearest bed point."""
        best = None
        for i in range(len(samples) - 1):
            x0, y0 = samples[i]
            x1, y1 = samples[i + 1]
            dx, dy = x1 - x0, y1 - y0
            length2 = dx * dx + dy * dy
            if length2 == 0:
                t = 0.0
            else:
                t = max(0.0, min(1.0, ((x - x0) * dx + (y - y0) * dy) / length2))
            px, py = x0 + t * dx, y0 + t * dy
            dist = math.hypot(x - px, y - py)
            if best is None or dist < best[0]:
                best = (dist, arc[i] + t * math.hypot(dx, dy), math.atan2(dy, dx))
        return best

    edges: list[dict] = []
    by_vertex: dict[tuple[int, int], list[int]] = {}
    for row in range(1, rows + 1):
        for col in range(1, cols + 1):
            for direction, (ia, ib) in _EDGE_VERTS.items():
                nc = nr = None
                for nx, ny, name in neighbors(col, row):
                    if name == direction:
                        nc, nr = nx, ny
                        break
                # One record per side. Keep the copy whose hex is the
                # lesser of the two, so the chain and the bridge dot agree.
                if nc is not None and (nc, nr) < (col, row):
                    continue
                ax, ay = _vertex_xy(col, row, ia)
                bx, by = _vertex_xy(col, row, ib)
                rec = {
                    "col": col,
                    "row": row,
                    "dir": direction,
                    "ax": ax,
                    "ay": ay,
                    "bx": bx,
                    "by": by,
                    "mx": (ax + bx) / 2,
                    "my": (ay + by) / 2,
                    "orient": math.atan2(by - ay, bx - ax),
                    "hexes": ((col, row), (nc, nr)),
                }
                if any(h in pond for h in rec["hexes"] if h[0] is not None):
                    continue
                # Sides far from the bed are not candidates. Two hex radii
                # is enough to reach the parallel side of the hex the bed
                # is crossing, and not enough to wander onto another stream.
                if project(rec["mx"], rec["my"])[0] > HEX_SIZE * 2.0:
                    continue
                idx = len(edges)
                edges.append(rec)
                for key in (_vkey(ax, ay), _vkey(bx, by)):
                    by_vertex.setdefault(key, []).append(idx)

    adj: list[list[int]] = [[] for _ in edges]
    for rec_i, rec in enumerate(edges):
        seen = set()
        for key in (_vkey(rec["ax"], rec["ay"]), _vkey(rec["bx"], rec["by"])):
            for other in by_vertex[key]:
                if other != rec_i and other not in seen:
                    seen.add(other)
                    adj[rec_i].append(other)

    def step_cost(rec: dict) -> tuple[float, float, float, float]:
        d_mid, along, tang = project(rec["mx"], rec["my"])
        d_a, _, _ = project(rec["ax"], rec["ay"])
        d_b, _, _ = project(rec["bx"], rec["by"])
        ang = _undirected_delta(rec["orient"], tang)
        # Endpoints punish a side that only crosses the bed. The angle
        # term prefers the side that runs with it. A connected chain has
        # to change direction at every vertex, so this picks the nearer
        # of the two diagonal families and leaves a cross-wise side for
        # a real bend or a column step.
        dist = 0.40 * d_mid + 0.60 * (d_a + d_b) / 2
        cost = dist + 1.8 * HEX_SIZE * (ang / (math.pi / 2)) ** 2
        return cost, along, ang, dist

    start_budget = HEX_SIZE * 2.2
    heap: list[tuple[float, int]] = []
    best: dict[int, tuple[float, float, int | None]] = {}
    for idx, rec in enumerate(edges):
        d_mid, along, tang = project(rec["mx"], rec["my"])
        if along > start_budget or d_mid > HEX_SIZE * 1.3:
            continue
        if _undirected_delta(rec["orient"], tang) > math.radians(80):
            continue
        cost, _, _, _ = step_cost(rec)
        best[idx] = (cost, along, None)
        heapq.heappush(heap, (cost, idx))

    settled: set[int] = set()
    while heap:
        cost, idx = heapq.heappop(heap)
        if idx in settled or cost > best[idx][0] + 1e-6:
            continue
        settled.add(idx)
        parent_arc = best[idx][1]
        legal: list[tuple[int, float, float, float, float]] = []
        for nb in adj[idx]:
            if nb in settled:
                continue
            nb_cost, nb_arc, ang, dist = step_cost(edges[nb])
            if ang > math.radians(80):
                continue
            # Midpoints are not monotone on a bend: the next side can
            # share a vertex and still project a little upstream. A real
            # reversal is a side that falls well behind.
            if nb_arc < parent_arc - HEX_SIZE * 0.45:
                continue
            legal.append((nb, nb_cost, nb_arc, ang, dist))
        if not legal:
            continue
        # On a north-south bed the diagonal continuation is within about
        # 50° of the tangent and a horizontal side is past 60°. Keep the
        # horizontal side only when the bed has moved over to it: it is
        # then the column step, which is the exception. Where the bed
        # itself runs east-west the horizontal side is the aligned one
        # and this test does not touch it.
        best_ang = min(item[3] for item in legal)
        aligned = [item for item in legal if item[3] <= math.radians(50)]
        aligned_dist = min(item[4] for item in aligned) if aligned else None
        for nb, nb_cost, nb_arc, ang, dist in legal:
            crosswise = ang > math.radians(58) and best_ang <= math.radians(50)
            if crosswise and aligned_dist is not None:
                if dist + 0.65 * HEX_SIZE >= aligned_dist:
                    continue
            total_cost = cost + nb_cost
            prev = best.get(nb)
            if prev is None or total_cost < prev[0]:
                best[nb] = (total_cost, nb_arc, idx)
                heapq.heappush(heap, (total_cost, nb))

    finishers = [
        (best[idx][0], -best[idx][1], idx)
        for idx in settled
        if best[idx][1] >= total - HEX_SIZE * 1.6
    ]
    if not finishers:
        finishers = [(-best[idx][1], best[idx][0], idx) for idx in settled]
        finishers.sort()
        # Reorder to (score, -arc, idx) shape is unnecessary; take the
        # furthest arc, then the cheaper path, via the sort above.
        if not finishers:
            return [], {"edges": 0, "breaks": 0, "mean_deg": 0.0, "max_deg": 0.0, "cover": 0.0}
        end_idx = finishers[0][2]
    else:
        finishers.sort()
        end_idx = finishers[0][2]

    chain_idx: list[int] = []
    cursor: int | None = end_idx
    while cursor is not None:
        chain_idx.append(cursor)
        cursor = best[cursor][2]
    chain_idx.reverse()

    chain = [(edges[i]["col"], edges[i]["row"], edges[i]["dir"]) for i in chain_idx]
    breaks = 0
    for left, right in zip(chain_idx, chain_idx[1:]):
        keys_l = {_vkey(edges[left]["ax"], edges[left]["ay"]), _vkey(edges[left]["bx"], edges[left]["by"])}
        keys_r = {_vkey(edges[right]["ax"], edges[right]["ay"]), _vkey(edges[right]["bx"], edges[right]["by"])}
        if not (keys_l & keys_r):
            breaks += 1
    angles = []
    for i in chain_idx:
        rec = edges[i]
        _d, _a, tang = project(rec["mx"], rec["my"])
        angles.append(math.degrees(_undirected_delta(rec["orient"], tang)))
    cover = best[chain_idx[-1]][1] / total if chain_idx and total else 0.0
    horiz = sum(1 for _c, _r, direction in chain if direction in ("N", "S"))
    stats = {
        "edges": len(chain),
        "breaks": breaks,
        "mean_deg": sum(angles) / len(angles) if angles else 0.0,
        "max_deg": max(angles) if angles else 0.0,
        "cover": cover,
        "horiz": horiz,
    }
    return chain, stats


# --- Classification --------------------------------------------------

def build_model() -> dict:
    raw = {name: hex_of(lat, lon) for name, (lat, lon, _label, _kind) in PLACES.items()}
    # Even shift (0, 0) preserves exact even-q parity and clips to a tight 31x34 playable grid
    # (1,054 hexes vs 2,332 at 260 m), putting Friant 3 hexes west of Telnitz (0427) and
    # keeping Krzenowitz (2916), Birnbaum (3019), Bosenitz (1702), and Menitz (0133) inside bounds.
    shift_c = 0
    shift_r = 0
    places = {name: (c + shift_c, r + shift_r) for name, (c, r) in raw.items()}
    cols = 31
    rows = 34

    def shifted_hex(lat: float, lon: float) -> tuple[int, int]:
        c, r = hex_of(lat, lon)
        return c + shift_c, r + shift_r

    def on_sheet(col: int, row: int) -> bool:
        return 1 <= col <= cols and 1 <= row <= rows

    for name, (c, r) in places.items():
        if not on_sheet(c, r):
            raise SystemExit(f"{name} at {c},{r} falls outside the {cols}x{rows} sheet")

    pond = set()
    for row in range(1, rows + 1):
        for col in range(1, cols + 1):
            lat, lon = hex_latlon(col - shift_c, row - shift_r)
            in_pond = point_in_poly(lat, lon, SATSCHAN_POND) or point_in_poly(lat, lon, MENITZ_POND)
            if not in_pond:
                continue
            # Villages stay on the shore. The polygons already leave the
            # Telnitz column dry; this only catches a control point that
            # lands inside a basin.
            if any(math.hypot(col - pc, row - pr) < 0.6 for pc, pr in places.values()):
                continue
            pond.add((col, row))

    woods = set()
    for row in range(1, rows + 1):
        for col in range(1, cols + 1):
            if (col, row) in pond or (col, row) in places.values():
                continue
            lat, lon = hex_latlon(col - shift_c, row - shift_r)
            # Stippled mass south and southwest of Menitz on the 1806
            # plans and the First Survey basic view. The pheasantry is
            # not this, and the east shore of the Satschan pond is not.
            if lat < 49.084 and lon < 16.696:
                woods.add((col, row))
            elif lat < 49.079 and lon < 16.710:
                woods.add((col, row))

    brook_chain, brook_stats = trace_brook(STREAM, (shift_c, shift_r), cols, rows, pond)
    litava_chain, litava_stats = trace_brook(LITAVA, (shift_c, shift_r), cols, rows, pond)
    # Seal both Litava river endpoints cleanly (austerlitz-v1.4):
    # - East edge: extend from 3019-3020 across 3019-3120 & 3119-3120 to the east border (col 31)
    # - West mouth: extend from 1029-1130 across 1029-1030 flush into Satschan Pond (0930)
    if litava_chain and litava_chain[0] == (30, 19, "S"):
        litava_chain = [(31, 19, "S"), (30, 19, "SE")] + litava_chain
    if litava_chain and litava_chain[-1] == (10, 29, "SE"):
        litava_chain = litava_chain + [(10, 29, "S")]
    # Crossings are searched on the Goldbach only. The Litava has none.
    brook = set(brook_chain) | set(litava_chain)

    def edge_mid_latlon(col: int, row: int, edge: str) -> tuple[float, float] | None:
        for nc, nr, name in neighbors(col, row):
            if name != edge:
                continue
            lat1, lon1 = hex_latlon(col - shift_c, row - shift_r)
            lat2, lon2 = hex_latlon(nc - shift_c, nr - shift_r)
            return (lat1 + lat2) / 2, (lon1 + lon2) / 2
        return None

    bridges: list[tuple[int, int, str, str, str]] = []
    used_edges: set[tuple[int, int, str]] = set()
    for name, (lat, lon, kind) in CROSSINGS.items():
        ranked = []
        for bc, br, edge in brook_chain:
            mid = edge_mid_latlon(bc, br, edge)
            if mid is None:
                continue
            ranked.append((dist_m(lat, lon, mid[0], mid[1]), bc, br, edge))
        ranked.sort()
        for dist, bc, br, edge in ranked:
            if dist > 500 or (bc, br, edge) in used_edges:
                continue
            bridges.append((bc, br, edge, name, kind))
            used_edges.add((bc, br, edge))
            break

    bridge_keys = {(c, r, e) for c, r, e, _n, _k in bridges}

    def clamped(lat: float, lon: float) -> tuple[int, int]:
        col, row = shifted_hex(lat, lon)
        return max(1, min(cols, col)), max(1, min(rows, row))

    def walk_hexes(start: int, goal: int) -> list[int] | None:
        """Neighbor steps from start to goal, off ponds and off the brook.

        A bridge edge is the only brook edge a road may cross. Breadth
        first, because a greedy step wedges against the brook.
        """
        if start == goal:
            return [start]

        def opens(h0: int, h1: int) -> bool:
            c0, r0 = h0 // 100, h0 % 100
            c1, r1 = h1 // 100, h1 % 100
            for nc, nr, edge in neighbors(c0, r0):
                if (nc, nr) != (c1, r1):
                    continue
                keys = bridge_keys
                if (c0, r0, edge) in brook and (c0, r0, edge) not in keys:
                    return False
                far = (c1, r1, OPPOSITE_EDGE[edge])
                if far in brook and far not in keys:
                    return False
                return True
            return False

        queue = [start]
        prev = {start: None}
        found = False
        while queue:
            cur = queue.pop(0)
            if cur == goal:
                found = True
                break
            c0, r0 = cur // 100, cur % 100
            for nc, nr, _edge in neighbors(c0, r0):
                if not on_sheet(nc, nr) or (nc, nr) in pond:
                    continue
                hid = hex_id(nc, nr)
                if hid in prev or not opens(cur, hid):
                    continue
                prev[hid] = cur
                queue.append(hid)
        if not found:
            return None
        path = [goal]
        while path[-1] != start:
            path.append(prev[path[-1]])
        path.reverse()
        return path

    roads: dict[str, list] = {}
    road_via: dict[str, list] = {}
    for name, pts in ROADS.items():
        ids = []
        for lat, lon in pts:
            col, row = clamped(lat, lon)
            if (col, row) in pond:
                continue
            hid = hex_id(col, row)
            if not ids or ids[-1] != hid:
                ids.append(hid)
        if name == "Girzikowitz road":
            for c, r, edge, bname, _kind in bridges:
                if bname != "Girzikowitz":
                    continue
                far = None
                for nc, nr, ename in neighbors(c, r):
                    if ename == edge:
                        far = (nc, nr)
                if far is None:
                    break
                pair = sorted(((c, r), far), key=lambda p: (p[0], p[1]))
                west, east = hex_id(*pair[0]), hex_id(*pair[1])
                ids = [ids[0], west, east, *ids[1:]]
                break
        filled: list = []
        for hid in ids:
            if not filled:
                filled.append(hid)
                continue
            if filled[-1] is None:
                filled.append(hid)
                continue
            walked = walk_hexes(filled[-1], hid)
            if walked is None:
                filled.append(None)
                filled.append(hid)
                continue
            filled.extend(walked[1:])
        roads[name] = filled
        road_via[name] = ids

    return {
        "cols": cols,
        "rows": rows,
        "shift": (shift_c, shift_r),
        "places": places,
        "pond": pond,
        "woods": woods,
        "brook": brook,
        "brook_chain": brook_chain,
        "brook_stats": brook_stats,
        "litava_chain": litava_chain,
        "litava_stats": litava_stats,
        "bridges": bridges,
        "bridge_keys": bridge_keys,
        "roads": roads,
        "road_via": road_via,
    }


def _cache_meta(model: dict) -> dict:
    return {
        "hex_m": HEX_M,
        "origin": [ORIGIN[0], ORIGIN[1]],
        "shift": [model["shift"][0], model["shift"][1]],
        "cols": model["cols"],
        "rows": model["rows"],
    }


def _interpolate_from_legacy_dem(legacy_path: str, lat: float, lon: float, legacy: dict) -> float:
    orig_lat, orig_lon = legacy["origin"]
    old_shift_c, old_shift_r = legacy["shift"]
    old_cols, old_rows = legacy["cols"], legacy["rows"]
    old_elev = legacy["elev_int"]
    east = (lon - orig_lon) * M_LON
    south = (orig_lat - lat) * M_LAT
    fc = east / 260.0 + old_shift_c
    fr = south / 260.0 + old_shift_r
    c0 = max(1, min(old_cols - 1, int(math.floor(fc))))
    r0 = max(1, min(old_rows - 1, int(math.floor(fr))))
    tc = max(0.0, min(1.0, fc - c0))
    tr = max(0.0, min(1.0, fr - r0))
    def g(c: int, r: int) -> float:
        return old_elev.get(c * 100 + r, 210.0)
    top = g(c0, r0) * (1.0 - tc) + g(c0 + 1, r0) * tc
    bot = g(c0, r0 + 1) * (1.0 - tc) + g(c0 + 1, r0 + 1) * tc
    return round(top * (1.0 - tr) + bot * tr, 1)


def fetch_elevations(model: dict, cache_path: str) -> dict[int, float]:
    found: dict[int, float] = {}
    if os.path.exists(cache_path):
        with open(cache_path, encoding="utf-8") as f:
            raw = json.load(f)
        if isinstance(raw, dict) and "elev" in raw:
            meta = _cache_meta(model)
            if all(raw.get(k) == v for k, v in meta.items()):
                found = {int(k): float(v) for k, v in raw["elev"].items()}
            else:
                print("elevation cache does not match this grid; rebuilding")

    shift_c, shift_r = model["shift"]
    cols, rows = model["cols"], model["rows"]
    cells = [(c, r) for r in range(1, rows + 1) for c in range(1, cols + 1)]
    missing = [cell for cell in cells if hex_id(*cell) not in found]
    os.makedirs(os.path.dirname(cache_path) or ".", exist_ok=True)

    def save() -> None:
        payload = _cache_meta(model)
        payload["elev"] = {str(k): v for k, v in sorted(found.items())}
        with open(cache_path, "w", encoding="utf-8") as f:
            json.dump(payload, f)

    if not missing:
        save()
        return found

    # Prefer offline bilinear resampling from the existing 260m Copernicus GLO-90 cache
    legacy_path = os.path.join(os.path.dirname(cache_path), "dem-hexes.json")
    if os.path.exists(legacy_path):
        with open(legacy_path, encoding="utf-8") as f:
            legacy = json.load(f)
        if isinstance(legacy, dict) and "elev" in legacy:
            legacy["elev_int"] = {int(k): float(v) for k, v in legacy["elev"].items()}
            for c, r in missing:
                lat, lon = hex_latlon(c - shift_c, r - shift_r)
                found[hex_id(c, r)] = _interpolate_from_legacy_dem(legacy_path, lat, lon, legacy)
            save()
            print(f"resampled {len(missing)} elevations offline from {os.path.basename(legacy_path)}")
            return found

    opener = urllib.request.build_opener()
    opener.addheaders = [("User-Agent", "napoleonic-map-research/1.0")]

    for i in range(0, len(missing), 80):
        chunk = missing[i:i + 80]
        lats, lons = [], []
        for c, r in chunk:
            lat, lon = hex_latlon(c - shift_c, r - shift_r)
            lats.append(f"{lat:.5f}")
            lons.append(f"{lon:.5f}")
        url = DEM_URL + "?latitude=" + ",".join(lats) + "&longitude=" + ",".join(lons)
        payload = None
        for attempt in range(6):
            try:
                with opener.open(url, timeout=60) as resp:
                    payload = json.loads(resp.read().decode())
                break
            except urllib.error.HTTPError as exc:
                if exc.code != 429:
                    raise
                wait = 20 * (attempt + 1)
                print(f"elevation 429, sleeping {wait}s")
                time.sleep(wait)
        if payload is None:
            save()
            raise SystemExit("elevation fetch failed after retries")
        for (c, r), elev in zip(chunk, payload["elevation"]):
            found[hex_id(c, r)] = float(elev)
        save()
        done = len(cells) - len(missing) + min(i + 80, len(missing))
        print(f"elevation {done}/{len(cells)}")
        time.sleep(2.5)
    return found


def _within_two(col: int, row: int, seeds: set[tuple[int, int]]) -> bool:
    return any(abs(sc - col) <= 2 and abs(sr - row) <= 2 for sc, sr in seeds)


def classify_relief(model: dict, elev: dict[int, float]) -> tuple[set[int], set[int]]:
    """Crest at 280 m, and the 245 m ground within two hexes of it.

    Thresholds come from the sampled Copernicus elevations. The Goldbach
    villages sit near 200–210 m, Prace church near 250 m, and the Pracký
    kopec mass above 290 m. The same sample rises along the north edge
    to about 330 m, and again in the southeast corner to about 294 m.
    Menitz and the ponds are the low ground, near 185–200 m.

    Santon is forced, because the 90 m DEM smooths that knoll (surveyed
    summit 296 m). Zuran is forced for the same reason: it is a barrow,
    not a ridge. Both already read 280 m or more at the hex center, so
    the force only covers a smoother sample. Each is its own hex. The
    higher ground north of them is a separate ridge.

    The east backslope is dropped only beside the Pratzen, the connected
    crest that holds the summit. A hex east of that mass is the
    Krzenowitz side, not the climb from the Goldbach. The north ridge
    and the southeast hills rise on every side, so that drop does not
    apply to them.
    """
    pond = model["pond"]
    crest: set[int] = set()
    for row in range(1, model["rows"] + 1):
        for col in range(1, model["cols"] + 1):
            if (col, row) in pond:
                continue
            hid = hex_id(col, row)
            h = elev.get(hid)
            if h is not None and h >= 280:
                crest.add(hid)

    summit = hex_id(*model["places"]["Pratzen summit"])
    crest.add(summit)
    crest.add(hex_id(*model["places"]["Santon"]))
    crest.add(hex_id(*model["places"]["Zuran"]))

    def cell(hid: int) -> tuple[int, int]:
        return hid // 100, hid % 100

    # Six-connected components. Only the Pratzen component drops its
    # east backslope.
    remaining = {cell(hid) for hid in crest}
    pratzen: set[tuple[int, int]] = set()
    summit_cell = cell(summit)
    while remaining:
        start = min(remaining)
        stack = [start]
        remaining.remove(start)
        comp: set[tuple[int, int]] = set()
        while stack:
            col, row = stack.pop()
            comp.add((col, row))
            for ncol, nrow, _edge in neighbors(col, row):
                if (ncol, nrow) in remaining:
                    remaining.remove((ncol, nrow))
                    stack.append((ncol, nrow))
        if summit_cell in comp:
            pratzen = comp
    other = {cell(hid) for hid in crest} - pratzen

    kept_slope: set[int] = set()
    for row in range(1, model["rows"] + 1):
        for col in range(1, model["cols"] + 1):
            hid = hex_id(col, row)
            if hid in crest or (col, row) in pond:
                continue
            h = elev.get(hid)
            if h is None or h < 245:
                continue
            if not _within_two(col, row, pratzen | other):
                continue
            # Keep the shoulder ring on ALL sides of the Pratzen (including the east
            # backslope toward Krzenowitz) so the gentler east face does not become an
            # artificial Low->Crest cliff for counterattacks.
            kept_slope.add(hid)
    return crest, kept_slope


def wind_roads(model: dict, elev: dict[int, float]) -> None:
    """Bend each road between the same waypoints so the climb is spread out.

    The hex side out of the road's first hex, and the hex side into its
    last hex, stay as the direct walk left them. A two-hex bridge crossing
    is a waypoint pair, so that side stays too.
    """
    cols, rows = model["cols"], model["rows"]
    pond = model["pond"]
    brook = model["brook"]
    bridge_keys = model["bridge_keys"]

    def on_sheet(col: int, row: int) -> bool:
        return 1 <= col <= cols and 1 <= row <= rows

    def opens(h0: int, h1: int) -> bool:
        c0, r0 = h0 // 100, h0 % 100
        c1, r1 = h1 // 100, h1 % 100
        for nc, nr, edge in neighbors(c0, r0):
            if (nc, nr) != (c1, r1):
                continue
            if (c0, r0, edge) in brook and (c0, r0, edge) not in bridge_keys:
                return False
            far = (c1, r1, OPPOSITE_EDGE[edge])
            if far in brook and far not in bridge_keys:
                return False
            return True
        return False

    def wind_chunk(path: list[int], lock_entry: bool, lock_exit: bool) -> list[int]:
        if len(path) < 3:
            return path
        if lock_entry and lock_exit and len(path) < 4:
            return path
        h0, hn = path[0], path[-1]
        if lock_entry:
            start_hex = path[1]
            approach = (path[1] // 100 - h0 // 100, path[1] % 100 - h0 % 100)
            prefix = [h0]
        else:
            start_hex = h0
            approach = (0, 0)
            prefix = []
        if lock_exit:
            goal = path[-2]
            depart = (hn // 100 - goal // 100, hn % 100 - goal % 100)
            suffix = [hn]
        else:
            goal = hn
            depart = None
            suffix = []
        corridor: set[int] = set()
        anchors = []
        for hid in path:
            c, r = hid // 100, hid % 100
            anchors.append((c, r))
            for dc in range(-3, 4):
                for dr in range(-3, 4):
                    if on_sheet(c + dc, r + dr):
                        corridor.add(hex_id(c + dc, r + dr))
        flex = len(path) - len(prefix) - len(suffix)
        max_edges = max(1, flex - 1) + 3
        banned = set(prefix + suffix)

        def lateral(hid: int) -> int:
            c, r = hid // 100, hid % 100
            return min(max(abs(c - ac), abs(r - ar)) for ac, ar in anchors)

        start = (start_hex, approach[0], approach[1])
        best: dict[tuple[int, int, int], float] = {start: 0.0}
        parent: dict[tuple[int, int, int], tuple[int, int, int] | None] = {start: None}
        heap: list[tuple[float, int, int, int, int]] = [(0.0, 0, start_hex, approach[0], approach[1])]
        found: tuple[int, int, int] | None = None
        while heap:
            cost, steps, hid, idc, idr = heapq.heappop(heap)
            key = (hid, idc, idr)
            if cost > best.get(key, 1e18) + 1e-9:
                continue
            if hid == goal:
                found = key
                break
            if steps >= max_edges:
                continue
            c, r = hid // 100, hid % 100
            for nc, nr, _edge in neighbors(c, r):
                if not on_sheet(nc, nr) or (nc, nr) in pond:
                    continue
                nb = hex_id(nc, nr)
                if nb not in corridor or nb in banned:
                    continue
                if not opens(hid, nb):
                    continue
                odc, odr = nc - c, nr - r
                e0 = elev.get(hid, 0.0)
                e1 = elev.get(nb, e0)
                dh = e1 - e0
                up = max(dh, 0.0) / 10.0
                down = max(-dh, 0.0) / 10.0
                # Climbing a step is costly, so the road angles across the
                # slope instead of taking the fall line. A drop costs less.
                grade = 1.5 * up * up + 0.4 * down * down
                turn = 0.25 if (idc, idr) != (0, 0) and (odc, odr) != (idc, idr) else 0.0
                leave = 0.4 if depart is not None and nb == goal and (odc, odr) != depart else 0.0
                ncost = cost + 1.0 + grade + turn + leave + 0.2 * lateral(nb)
                nkey = (nb, odc, odr)
                if ncost < best.get(nkey, 1e18):
                    best[nkey] = ncost
                    parent[nkey] = key
                    heapq.heappush(heap, (ncost, steps + 1, nb, odc, odr))
        if found is None:
            return path
        mid: list[int] = []
        cursor: tuple[int, int, int] | None = found
        while cursor is not None:
            mid.append(cursor[0])
            cursor = parent[cursor]
        mid.reverse()
        if not mid or mid[0] != start_hex or mid[-1] != goal:
            return path
        return prefix + mid + suffix

    for name, via in model["road_via"].items():
        filled = model["roads"][name]
        out: list = []
        cursor = 0
        pairs = list(zip(via, via[1:]))
        for si, (a, b) in enumerate(pairs):
            if a is None or b is None:
                if out and out[-1] is not None:
                    out.append(None)
                continue
            try:
                i = next(k for k in range(cursor, len(filled)) if filled[k] == a)
                j = next(k for k in range(i + 1, len(filled)) if filled[k] == b)
            except StopIteration:
                continue
            chunk = filled[i:j + 1]
            if None in chunk:
                wound = chunk
            else:
                wound = wind_chunk(chunk, lock_entry=(si == 0), lock_exit=(si == len(pairs) - 1))
            if out and out[-1] == wound[0]:
                out.extend(wound[1:])
            else:
                out.extend(wound)
            cursor = j
        if out:
            model["roads"][name] = out


# --- SVG -------------------------------------------------------------

# Built-up mark inside the hex. The hex itself keeps the terrain color,
# so a village on the shoulder still reads as shoulder.
# street: cottages along the road, the usual Moravian village on these plans.
# cluster: a nucleated village (Pratzen sits around its church).
# town: Schlapanitz, the market town, denser than a village.
# castle: the quadrangle at Sokolnitz.
# work: the Santon battery dug on 1 December.
# wall: the pheasantry enclosure.
_BUILT_FORM = {
    "Schlapanitz": "town",
    "Pratzen": "cluster",
    "Blasowitz": "cluster",
    "Satschan": "cluster",
    "Menitz": "cluster",
    "Bellowitz": "cluster",
    "Hostieradek": "cluster",
    "Sokolnitz castle": "castle",
    "Santon": "work",
    "Pheasantry": "wall",
    "Zuran": "none",
    "Pratzen summit": "none",
}
_BUILT = "#1b3a5c"

def path_hex(cx: float, cy: float) -> str:
    pts = hex_vertices(cx, cy)
    return "M " + " L ".join(f"{x:.1f},{y:.1f}" for x, y in pts) + " Z"


def _rect_path(cx: float, cy: float, w: float, h: float, angle: float) -> str:
    ca, sa = math.cos(angle), math.sin(angle)
    pts = []
    for dx, dy in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
        pts.append((cx + dx * ca - dy * sa, cy + dx * sa + dy * ca))
    return "M " + " L ".join(f"{x:.1f},{y:.1f}" for x, y in pts) + " Z"


def _road_axis(model: dict) -> dict[int, float]:
    """Radian angle of the roads through a hex, in the drawing plane."""
    acc: dict[int, tuple[float, float]] = {}
    for ids in model["roads"].values():
        prev = None
        for hid in ids:
            if hid is None or prev is None:
                prev = hid
                continue
            x0, y0 = hex_center(prev // 100, prev % 100)
            x1, y1 = hex_center(hid // 100, hid % 100)
            dx, dy = x1 - x0, y1 - y0
            for h in (prev, hid):
                sx, sy = acc.get(h, (0.0, 0.0))
                acc[h] = (sx + dx, sy + dy)
            prev = hid
    out = {}
    for hid, (dx, dy) in acc.items():
        if abs(dx) + abs(dy) > 0.1:
            out[hid] = math.atan2(dy, dx)
    return out


def _built_marks(cx: float, cy: float, form: str, axis: float, rng: random.Random) -> tuple[list[str], float]:
    """Rectangles for the built feature, and the lowest y those rectangles reach.

    Sizes vary a little; the form does not. A street village stays on the
    road, one cottage to each side. A nucleated village, the town, and the
    castle sit in the upper half of the hex. The place name is placed under
    the returned y. Marks stay inside the hex and leave the terrain color
    in the corners.
    """
    marks = []
    bottoms: list[float] = []

    def block(
        ox: float, oy: float, w: float, h: float, ang: float, fill: bool,
        sw: float = 0.55, along_road: bool = True,
    ) -> None:
        if along_road:
            rx = cx + ox * math.cos(axis) - oy * math.sin(axis)
            ry = cy + ox * math.sin(axis) + oy * math.cos(axis)
        else:
            # ox east, oy south. A negative oy is the upper half of the hex.
            rx, ry = cx + ox, cy + oy
        ca, sa = math.cos(ang), math.sin(ang)
        for dx, dy in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
            bottoms.append(ry + dx * sa + dy * ca)
        style = f'fill="{_BUILT}"' if fill else 'fill="none"'
        marks.append(
            f'<path d="{_rect_path(rx, ry, w, h, ang)}" {style} '
            f'stroke="{_BUILT}" stroke-width="{sw}"/>'
        )

    if form == "wall":
        # One enclosure, longer north–south with the valley. Open, so the park shows.
        # w runs along the angle. pi/2 is south, so the long side is with the valley.
        block(0, -2.0, 15.6, 11.0, math.pi / 2, False, sw=1.35, along_road=False)
        return marks, max(bottoms)
    if form == "work":
        # Chapel and the 1 December battery, set off the road and above the name.
        block(0, -5.2, 6.6, 6.6, math.pi / 12, True)
        return marks, max(bottoms)
    if form == "castle":
        # Sokolnitz zámek: one quadrangle, larger than a cottage, plus the annex.
        block(-0.8, -5.4, 9.8, 5.8, rng.uniform(-0.06, 0.06), True, along_road=False)
        block(5.8, -6.6, 3.6, 2.8, 0.05, True, along_road=False)
        return marks, max(bottoms)
    if form == "town":
        # Schlapanitz, the market town: more blocks than a village, still one hex.
        block(0, -5.6, 5.0, 3.5, rng.uniform(-0.08, 0.08), True, along_road=False)
        spots = (
            (-5.5, -7.6), (-1.8, -8.0), (2.0, -7.8), (5.5, -7.5),
            (-5.6, -3.8), (-2.0, -3.5), (2.2, -3.6), (5.6, -3.9),
        )
    elif form == "cluster":
        # Nucleated village. The larger block is the church.
        block(0, -5.8, 4.6, 3.3, rng.uniform(-0.12, 0.12), True, along_road=False)
        spots = ((-4.8, -7.4), (4.8, -7.2), (-5.0, -3.8), (5.0, -4.0), (0.2, -8.2))
    else:
        # Street village: cottages both sides of the road, gap left for the stroke.
        for i in range(5):
            t = (i - 2) * 4.2
            side = 3.9 if i % 2 == 0 else -3.9
            block(
                t + rng.uniform(-0.35, 0.35),
                side + rng.uniform(-0.3, 0.3),
                rng.uniform(3.6, 4.8),
                rng.uniform(2.5, 3.3),
                axis + rng.uniform(-0.08, 0.08),
                True,
            )
        return marks, max(bottoms)
    for ox, oy in spots:
        block(
            ox + rng.uniform(-0.28, 0.28),
            oy + rng.uniform(-0.22, 0.22),
            rng.uniform(2.9, 3.8),
            rng.uniform(2.1, 2.8),
            rng.uniform(-0.22, 0.22),
            True,
            along_road=False,
        )
    return marks, max(bottoms)


def _unit(dx: float, dy: float) -> tuple[float, float]:
    length = math.hypot(dx, dy)
    if length < 1e-6:
        return 1.0, 0.0
    return dx / length, dy / length


def _hex_overflow(x: float, y: float, cx: float, cy: float) -> float:
    """Distance outside the hex, in user units. Negative when inside."""
    verts = hex_vertices(cx, cy)
    # Signed distance is positive inside this clockwise ring. The result is
    # positive when the point is outside.
    inside = 1e9
    for i in range(6):
        x1, y1 = verts[i]
        x2, y2 = verts[(i + 1) % 6]
        ex, ey = x2 - x1, y2 - y1
        el = math.hypot(ex, ey) or 1.0
        signed = (ex * (y - y1) - ey * (x - x1)) / el
        if signed < inside:
            inside = signed
    return -inside


def _pinned_hexes(model: dict) -> set[int]:
    """Hexes where the road should pass through the center.

    A village keeps the stroke in the gap between the blocks. A hex used by
    two roads is where those roads meet.
    """
    counts: dict[int, int] = {}
    for ids in model["roads"].values():
        seen: set[int] = set()
        for hid in ids:
            if hid is None or hid in seen:
                continue
            seen.add(hid)
            counts[hid] = counts.get(hid, 0) + 1
    pinned = {hid for hid, n in counts.items() if n >= 2}
    for name, (col, row) in model["places"].items():
        if _BUILT_FORM.get(name, "street") != "none":
            pinned.add(hex_id(col, row))
    return pinned


def _road_curve(ids: list[int], pinned: set[int], phase: float) -> tuple[str, int]:
    """Smooth stroke through one road.

    The curve crosses the shared side of each step at that side's midpoint,
    so the hex sides in use do not change. Between sides it follows the
    local run of the path, bowed a little, instead of ruling a line from
    center to center. In a pinned hex it passes through the center.
    Returns the path data and how many samples fell more than a unit outside
    their hex.
    """
    pts = [hex_center(hid // 100, hid % 100) for hid in ids]
    n = len(pts)
    if n < 2:
        return "", 0
    centers = pts

    def step_dir(i: int) -> tuple[float, float]:
        return _unit(centers[i + 1][0] - centers[i][0], centers[i + 1][1] - centers[i][1])

    def smooth_dir(i: int) -> tuple[float, float]:
        accx = accy = 0.0
        for k in range(max(0, i - 1), min(n - 1, i + 2)):
            weight = 1.0 if k == i else 0.6
            sx, sy = step_dir(k)
            accx += sx * weight
            accy += sy * weight
        return _unit(accx, accy)

    def edge_tangent(i: int) -> tuple[float, float]:
        sx, sy = step_dir(i)
        mx, my = smooth_dir(i)
        return _unit(sx * 0.35 + mx * 0.65, sy * 0.35 + my * 0.65)

    mids = [((centers[i][0] + centers[i + 1][0]) / 2, (centers[i][1] + centers[i + 1][1]) / 2) for i in range(n - 1)]
    tangents = [edge_tangent(i) for i in range(n - 1)]

    def handle_len(i: int) -> float:
        """Longest handle that stays inside both hexes of this step."""
        mx, my = mids[i]
        tx, ty = tangents[i]
        c0, c1 = centers[i], centers[i + 1]
        length = 10.0
        while length > 2.5:
            if (
                _hex_overflow(mx - tx * length, my - ty * length, c0[0], c0[1]) <= 0.4
                and _hex_overflow(mx + tx * length, my + ty * length, c1[0], c1[1]) <= 0.4
            ):
                return length
            length *= 0.72
        return 2.5

    lengths = [handle_len(i) for i in range(n - 1)]

    def bow(i: int) -> float:
        if ids[i] in pinned:
            return 0.0
        turn = 0.0
        if 0 < i < n - 1:
            ax, ay = step_dir(i - 1)
            bx, by = step_dir(i)
            turn = abs(math.atan2(ax * by - ay * bx, ax * bx + ay * by))
        scale = 1.0 if turn < 0.45 else max(0.25, 1.0 - (turn - 0.45) * 0.7)
        return math.sin((i + phase) * 0.42) * 4.2 * scale

    def chord_point(i: int, entry: tuple[float, float], exit_: tuple[float, float]) -> tuple[float, float]:
        cx, cy = centers[i]
        if ids[i] in pinned:
            return cx, cy
        mx = (entry[0] + exit_[0]) / 2
        my = (entry[1] + exit_[1]) / 2
        dx, dy = _unit(exit_[0] - entry[0], exit_[1] - entry[1])
        nx, ny = -dy, dx
        pull = 0.22
        qx = mx + (cx - mx) * pull + nx * bow(i)
        qy = my + (cy - my) * pull + ny * bow(i)
        # A bow that leaves the hex is pulled back toward the center.
        if _hex_overflow(qx, qy, cx, cy) > 0.2:
            qx = mx + (cx - mx) * 0.55
            qy = my + (cy - my) * 0.55
        return qx, qy

    def hermite(p0, p1, d0, d1, mag0, mag1):
        c1 = (p0[0] + d0[0] * mag0 / 3, p0[1] + d0[1] * mag0 / 3)
        c2 = (p1[0] - d1[0] * mag1 / 3, p1[1] - d1[1] * mag1 / 3)
        return c1, c2

    def fit(p0, p1, d0, d1, mag0, mag1, cx, cy):
        """Shorten the handles until both control points lie in the hex."""
        for _ in range(7):
            c1, c2 = hermite(p0, p1, d0, d1, mag0, mag1)
            if (
                _hex_overflow(c1[0], c1[1], cx, cy) <= 0.35
                and _hex_overflow(c2[0], c2[1], cx, cy) <= 0.35
            ):
                return c1, c2
            mag0 *= 0.7
            mag1 *= 0.7
        return hermite(p0, p1, d0, d1, mag0, mag1)

    outside = 0

    def cubic(p0, c1, c2, p1, at):
        nonlocal outside
        cx, cy = at
        for k in range(1, 8):
            t = k / 8
            u = 1 - t
            x = u**3 * p0[0] + 3 * u**2 * t * c1[0] + 3 * u * t**2 * c2[0] + t**3 * p1[0]
            y = u**3 * p0[1] + 3 * u**2 * t * c1[1] + 3 * u * t**2 * c2[1] + t**3 * p1[1]
            if _hex_overflow(x, y, cx, cy) > 1.0:
                outside += 1

    cmds = [f"M {centers[0][0]:.1f},{centers[0][1]:.1f}"]
    for i in range(n):
        if i == 0:
            entry = centers[0]
            d_in = tangents[0]
            cap_in = 1e9
        else:
            entry = mids[i - 1]
            d_in = tangents[i - 1]
            cap_in = lengths[i - 1] * 3
        if i == n - 1:
            exit_ = centers[-1]
            d_out = tangents[-1]
            cap_out = 1e9
        else:
            exit_ = mids[i]
            d_out = tangents[i]
            cap_out = lengths[i] * 3
        q = chord_point(i, entry, exit_)
        d_q = _unit(exit_[0] - entry[0], exit_[1] - entry[1])
        dist_in = math.hypot(q[0] - entry[0], q[1] - entry[1])
        dist_out = math.hypot(exit_[0] - q[0], exit_[1] - q[1])
        # A pinned hex used as the start or the end has its sample on the
        # center, which is also the endpoint. Skip that zero-length cubic.
        if dist_in > 0.6:
            c1, c2 = fit(
                entry, q, d_in, d_q,
                min(dist_in * 0.9, cap_in), dist_in * 0.75,
                centers[i][0], centers[i][1],
            )
            cmds.append(f"C {c1[0]:.1f},{c1[1]:.1f} {c2[0]:.1f},{c2[1]:.1f} {q[0]:.1f},{q[1]:.1f}")
            cubic(entry, c1, c2, q, centers[i])
        if dist_out > 0.6:
            c3, c4 = fit(
                q, exit_, d_q, d_out,
                dist_out * 0.75, min(dist_out * 0.9, cap_out),
                centers[i][0], centers[i][1],
            )
            cmds.append(f"C {c3[0]:.1f},{c3[1]:.1f} {c4[0]:.1f},{c4[1]:.1f} {exit_[0]:.1f},{exit_[1]:.1f}")
            cubic(q, c3, c4, exit_, centers[i])
    return " ".join(cmds), outside


def build_svg(model: dict, crest: set[int], slope: set[int]) -> str:
    cols, rows = model["cols"], model["rows"]
    map_right = PAD_X + HEX_SIZE * 1.5 * (cols - 1) + HEX_SIZE * 2
    map_bottom = PAD_TOP + HEX_SIZE * math.sqrt(3) * (rows + 0.5) + HEX_SIZE
    width = int(map_right + 24)
    height = int(map_bottom + 108)

    village_ids = {}
    park_ids = set()
    mound_ids = set()
    for name, (col, row) in model["places"].items():
        _lat, _lon, label, kind = PLACES[name]
        hid = hex_id(col, row)
        if kind == "park":
            park_ids.add(hid)
        elif kind in ("mound", "hill", "summit"):
            mound_ids.add(hid)
        if label:
            village_ids[hid] = label

    pond_ids = {hex_id(c, r) for c, r in model["pond"]}
    woods_ids = {hex_id(c, r) for c, r in model["woods"]}

    parts: list[str] = []
    parts.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}" '
        f'font-family="Verdana,Helvetica,Arial,sans-serif">'
    )
    parts.append(f'<rect x="0" y="0" width="{width}" height="{height}" fill="#f7f1e6"/>')
    parts.append('<text x="14" y="22" font-size="15" font-weight="bold">Austerlitz — 2 December 1805</text>')
    parts.append(
        f'<text x="14" y="38" font-size="9">Ground only · {int(HEX_M)} m isotropic hex · {cols}×{rows} · '
        f'north at top · water on hex edges</text>'
    )
    parts.append(
        '<text x="14" y="50" font-size="8" fill="#555">'
        'Sources: Weimar plan 1805; Materialien plan 1806; First Military Survey (basic view); '
        'Copernicus elevation via Open-Meteo. Beauvoisin 1:11,300 not yet registered.</text>'
    )

    parts.append('<g id="hexes">')
    for col in range(1, cols + 1):
        for row in range(1, rows + 1):
            hid = hex_id(col, row)
            cx, cy = hex_center(col, row)
            kind = PLACES_KIND_AT.get(hid, "")
            # A village does not repaint the hex. The shoulder under Pratzen
            # stays shoulder; the buildings are drawn on top.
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
                f'<path d="{path_hex(cx, cy)}" fill="{fill}" stroke="#9a907f" stroke-width="0.45"/>'
            )
            parts.append(
                f'<text x="{cx:.1f}" y="{cy - HEX_SIZE * 0.62:.1f}" text-anchor="middle" '
                f'font-size="4.5" fill="#8a8172">{hid:04d}</text>'
            )
    parts.append("</g>")

    axes = _road_axis(model)
    mark_bottom: dict[int, float] = {}
    parts.append('<g id="built" stroke-linejoin="miter">')
    for name, (col, row) in model["places"].items():
        form = _BUILT_FORM.get(name, "street")
        if form == "none":
            continue
        hid = hex_id(col, row)
        cx, cy = hex_center(col, row)
        axis = axes.get(hid, 0.0)
        rng = random.Random(hid)
        marks, bottom = _built_marks(cx, cy, form, axis, rng)
        parts.extend(marks)
        mark_bottom[hid] = bottom
    parts.append("</g>")

    parts.append(
        '<g id="roads" fill="none" stroke="#8a5a2b" stroke-width="1.7" '
        'stroke-linecap="round" stroke-linejoin="round" opacity="0.85">'
    )
    pinned = _pinned_hexes(model)
    outside = 0
    for name, ids in model["roads"].items():
        run: list[int] = []

        def flush(road_name: str = name) -> None:
            nonlocal outside
            if len(run) >= 2:
                phase = (sum(ord(ch) for ch in road_name) % 9) * 0.55
                d, bad = _road_curve(run, pinned, phase)
                outside += bad
                if d:
                    parts.append(f'<path d="{d}"/>')
            run.clear()

        for hid in ids:
            if hid is None:
                flush()
                continue
            run.append(hid)
        flush()
    if outside:
        print(f"road curve samples outside a hex: {outside}")
    parts.append("</g>")

    parts.append(
        '<g id="brook" stroke="#2a6fbf" stroke-width="2.4" stroke-linecap="round" fill="none">'
    )
    for col, row, direction in sorted(model["brook"]):
        cx, cy = hex_center(col, row)
        (x1, y1), (x2, y2) = edge_endpoints(cx, cy, direction)
        parts.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}"/>')
    parts.append("</g>")

    parts.append('<g id="bridges">')
    for col, row, direction, _name, kind in model["bridges"]:
        cx, cy = hex_center(col, row)
        mx, my = edge_midpoint(cx, cy, direction)
        if kind == "ford":
            parts.append(
                f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="4.0" fill="#fde68a" stroke="#92400e" stroke-width="1.1"/>'
            )
            parts.append(
                f'<text x="{mx:.1f}" y="{my + 1.8:.1f}" text-anchor="middle" font-size="5.2" font-weight="bold" fill="#78350f">F</text>'
            )
        else:
            parts.append(
                f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="3.2" fill="#fff" stroke="#1a1a1a" stroke-width="1.1"/>'
            )
    parts.append("</g>")

    parts.append('<g id="labels">')
    # Cap height of the 6.5px bold face. The baseline sits under the blocks.
    label_ascent = 6.5 * 0.74
    for hid, label in village_ids.items():
        col, row = hid // 100, hid % 100
        cx, cy = hex_center(col, row)
        bottom = mark_bottom.get(hid, cy + 1.0)
        baseline = bottom + 1.8 + label_ascent
        # Names that already clear the blocks stay on the lower-middle line.
        # The floor keeps a long name from running into the hex below.
        baseline = max(baseline, cy + 6.2)
        baseline = min(baseline, cy + 16.4)
        parts.append(
            f'<text x="{cx:.1f}" y="{baseline:.1f}" text-anchor="middle" '
            f'font-size="6.5" font-weight="bold" fill="#2a241c">{label}</text>'
        )
    # Pond names, once each, at the centroid of each pond component.
    for title, poly_cells, fallback in (
        ("Satschan pond", None, "Satschan"),
        ("Menitz pond", None, "Menitz"),
    ):
        pass
    parts.append(
        _pond_label(model, "Satschan pond", SATSCHAN_POND)
    )
    parts.append(
        _pond_label(model, "Menitz pond", MENITZ_POND)
    )
    parts.append("</g>")

    lx, ly = 14, int(map_bottom + 16)
    parts.append(f'<g id="legend" transform="translate({lx},{ly})">')
    parts.append(f'<rect x="0" y="0" width="{width - 28}" height="68" fill="#fffaf2" stroke="#666" opacity="0.94"/>')
    items = [
        (_BUILT, "Built-up, on the terrain color"),
        ("#c5d2a4", "Pheasantry (walled park)"),
        ("#7eae72", "Woods, edge generalized"),
        ("#e4d7a8", "Crest, 280 m and above"),
        ("#efe4c4", "Shoulder beside a crest"),
        ("#9ebfd4", "Pond, impassable"),
        ("#2a6fbf", "Stream, hex-side"),
        ("#8a5a2b", "Road, from the 1805/06 plans"),
    ]
    for i, (color, label) in enumerate(items):
        x = 8 + (i % 4) * 250
        y = 16 + (i // 4) * 16
        parts.append(f'<rect x="{x}" y="{y - 8}" width="12" height="9" fill="{color}" stroke="#333" stroke-width="0.4"/>')
        parts.append(f'<text x="{x + 16}" y="{y}" font-size="8">{label}</text>')
    parts.append(
        '<text x="8" y="58" font-size="8">Dark blocks: village, town, castle, or the Santon battery. '
        'Open rectangle: the pheasantry wall. White dot: full Goldbach bridge. '
        'Amber F: Kobelnitz ford/causeway (2 MP, no artillery). The Litava has no crossing.</text>'
    )
    parts.append("</g>")
    parts.append("</svg>")
    return "\n".join(parts)


# Filled while building labels.
PLACES_KIND_AT: dict[int, str] = {}


def _pond_label(model: dict, text: str, poly: list[tuple[float, float]]) -> str:
    shift_c, shift_r = model["shift"]
    cells = []
    for col, row in model["pond"]:
        lat, lon = hex_latlon(col - shift_c, row - shift_r)
        if point_in_poly(lat, lon, poly):
            cells.append((col, row))
    if not cells:
        return ""
    cx = sum(hex_center(c, r)[0] for c, r in cells) / len(cells)
    cy = sum(hex_center(c, r)[1] for c, r in cells) / len(cells)
    return (
        f'<text x="{cx:.1f}" y="{cy:.1f}" text-anchor="middle" font-size="8" '
        f'font-style="italic" fill="#1c3d55">{text}</text>'
    )


def _shared_brook(model: dict, c0: int, r0: int, c1: int, r1: int) -> str | None:
    brook = model["brook"]
    for nc, nr, edge in neighbors(c0, r0):
        if (nc, nr) != (c1, r1):
            continue
        if (c0, r0, edge) in brook:
            return edge
        if (c1, r1, OPPOSITE_EDGE[edge]) in brook:
            return OPPOSITE_EDGE[edge] + " (from the far hex)"
    return None


def write_report(model: dict, crest: set[int], slope: set[int], path: str) -> None:
    lines = ["# generated placement — do not edit\n"]
    lines.append(f"sheet {model['cols']} cols × {model['rows']} rows, shift {model['shift']}\n")
    lines.append("\n## Places\n")
    pond = model["pond"]
    for name, (col, row) in sorted(model["places"].items(), key=lambda kv: (kv[1][1], kv[1][0])):
        label = PLACES[name][2] or name
        wet = " IN POND" if (col, row) in pond else ""
        lines.append(f"- {label}: {hex_id(col, row)} ({col},{row}){wet}\n")
    lines.append("\n## Crossings\n")
    for col, row, edge, name, kind in model["bridges"]:
        lines.append(f"- {name} ({kind}): {hex_id(col, row)} edge {edge}\n")
    lines.append("\n## Road crossings of a stream\n")
    bridge_edges = {(c, r, e): kind for c, r, e, _n, kind in model["bridges"]}
    goldbach = set(model["brook_chain"])
    litava = set(model.get("litava_chain") or [])
    for name, ids in model["roads"].items():
        prev = None
        for hid in ids:
            if hid is None or prev is None:
                prev = hid
                continue
            c0, r0 = prev // 100, prev % 100
            c1, r1 = hid // 100, hid % 100
            edge = _shared_brook(model, c0, r0, c1, r1)
            if edge:
                key = (c0, r0, edge.split()[0])
                far_key = (c1, r1, edge.split()[0])
                which = "Litava" if key in litava or far_key in litava else "Goldbach"
                marked = bridge_edges.get(key) or bridge_edges.get(far_key) or "NO CROSSING"
                lines.append(f"- {name}: {prev} -> {hid} via {edge} ({which}, {marked})\n")
            prev = hid
    stats = model.get("brook_stats") or {}
    lines.append("\n## Goldbach chain\n")
    lines.append(
        f"edges {stats.get('edges', len(goldbach))}, "
        f"breaks {stats.get('breaks', '?')}, "
        f"mean angle {stats.get('mean_deg', 0):.1f}°, "
        f"max angle {stats.get('max_deg', 0):.1f}°, "
        f"cover {stats.get('cover', 0):.2f}, "
        f"horizontal sides {stats.get('horiz', 0)}\n"
    )
    lst = model.get("litava_stats") or {}
    lines.append("\n## Litava chain\n")
    lines.append(
        f"edges {lst.get('edges', len(litava))}, "
        f"breaks {lst.get('breaks', '?')}, "
        f"mean angle {lst.get('mean_deg', 0):.1f}°, "
        f"max angle {lst.get('max_deg', 0):.1f}°, "
        f"cover {lst.get('cover', 0):.2f}, "
        f"horizontal sides {lst.get('horiz', 0)}\n"
    )
    lines.append(f"\npond hexes: {len(model['pond'])}\n")
    lines.append(f"brook edges: {len(model['brook'])}\n")
    lines.append(f"crest hexes: {len(crest)}\n")
    lines.append(f"slope hexes: {len(slope)}\n")
    lines.append(f"woods hexes: {len(model['woods'])}\n")
    with open(path, "w", encoding="utf-8") as f:
        f.writelines(lines)


def main() -> None:
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.normpath(os.path.join(here, "..", "docs", "scenarios", "austerlitz"))
    os.makedirs(root, exist_ok=True)
    model = build_model()
    global PLACES_KIND_AT
    for name, (col, row) in model["places"].items():
        PLACES_KIND_AT[hex_id(col, row)] = PLACES[name][3]
    cache = os.path.join(root, "dem-hexes-400m.json")
    elev = fetch_elevations(model, cache)
    wind_roads(model, elev)
    crest, slope = classify_relief(model, elev)
    svg = build_svg(model, crest, slope)
    out = os.path.join(root, "map.svg")
    with open(out, "w", encoding="utf-8") as f:
        f.write(svg)
    report = os.path.join(root, "placement.txt")
    write_report(model, crest, slope, report)
    print(f"wrote {out}")
    print(f"wrote {report}")
    print(f"sheet {model['cols']}×{model['rows']}")


if __name__ == "__main__":
    main()
