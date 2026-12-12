#!/usr/bin/env python3
"""
Generate canonical Ligny (16 June 1815) scenario pack (`ligny-v1.0`):
  - packages/engine/src/scenarios/ligny/data.json
  - docs/scenarios/ligny/map.svg

Uses real Copernicus GLO-90 DEM elevations from docs/scenarios/ligny/dem-hexes-300m.json
on a 34 cols x 24 rows isotropic 300 m/hex flat-top even-q grid.
"""

from __future__ import annotations

import hashlib
import heapq
import json
import math
import os
from pathlib import Path
from typing import Dict, List, Set, Tuple

ROOT = Path(__file__).resolve().parent.parent
DEM_PATH = ROOT / "docs/scenarios/ligny/dem-hexes-300m.json"
OUT_JSON = ROOT / "packages/engine/src/scenarios/ligny/data.json"
OUT_SVG = ROOT / "docs/scenarios/ligny/map.svg"

COLS = 34
ROWS = 24
SCALE_METERS = 300

EVEN_DIRS = [(0, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0)]
ODD_DIRS = [(0, -1), (1, -1), (1, 0), (0, 1), (-1, 0), (-1, -1)]


def hex_id(c: int, r: int) -> int:
    return c * 100 + r


def hex_cr(hid: int) -> Tuple[int, int]:
    return hid // 100, hid % 100


def get_neighbors(hid: int) -> List[int]:
    c, r = hex_cr(hid)
    dirs = EVEN_DIRS if (c % 2 == 0) else ODD_DIRS
    out: List[int] = []
    for dc, dr in dirs:
        nc, nr = c + dc, r + dr
        if 1 <= nc <= COLS and 1 <= nr <= ROWS:
            out.append(hex_id(nc, nr))
    return out


def hex_center(c: int, r: int, size: float = 1.0) -> Tuple[float, float]:
    x = 1.5 * size * (c - 1)
    y = math.sqrt(3) * size * ((r - 1) + (0.5 if (c % 2 == 0) else 0.0))
    return x, y


def hex_verts(c: int, r: int, size: float = 1.0) -> List[Tuple[float, float]]:
    cx, cy = hex_center(c, r, size)
    return [
        (round(cx + size * math.cos(math.radians(60 * i)), 4),
         round(cy + size * math.sin(math.radians(60 * i)), 4))
        for i in range(6)
    ]


def edge_verts(h1: int, h2: int, size: float = 1.0) -> Tuple[Tuple[float, float], Tuple[float, float]]:
    v1 = set(hex_verts(*hex_cr(h1), size))
    v2 = set(hex_verts(*hex_cr(h2), size))
    shared = sorted(v1 & v2)
    assert len(shared) == 2, f"Hexes {h1:04d} and {h2:04d} are not adjacent!"
    return shared[0], shared[1]


def ekey(a: int, b: int) -> Tuple[int, int]:
    return (a, b) if a < b else (b, a)


# --- Named Places (georeferenced on 300 m/hex Copernicus GLO-90 grid) ---
PLACES: Dict[int, Tuple[str, str, str | None]] = {
    # hex_id: (label, terrain, objectiveTag)
    406:  ("Wagnelée", "building", None),
    610:  ("Hameau", "building", None),
    811:  ("St-Amand-la-Haye", "walled", "primary_obj"),
    913:  ("Saint-Amand", "walled", "primary_obj"),
    1106: ("Brye", "building", "primary_obj"),
    1206: ("Bussy Mill", "clear", "primary_obj"),
    1709: ("Ligny (Church)", "walled", "primary_obj"),
    1809: ("Ligny (Château)", "fortified", "primary_obj"),
    2003: ("Sombreffe", "building", "french_obj"),
    2110: ("Mont-Potriaux", "building", None),
    2610: ("Tongrenelle", "walled", None),
    2704: ("Point du Jour", "building", None),
    2909: ("Tongrinne", "building", None),
    2515: ("Boignée", "building", None),
    3315: ("Balâtre", "building", None),
    921:  ("Fleurus", "building", "allied_obj"),
    1120: ("Moulin Naveau", "clear", "allied_obj"),
}

# Historical woods patches (non-blocking to main roads)
WOODS_HEXES: Set[int] = {
    205, 305, 405, 304,          # Bois de Wagnelée (NW)
    712,                         # Copse SW of St-Amand-la-Haye
    622, 723, 823, 722,          # Bois du Loup fringe (SW of Fleurus)
    3007, 3107, 3108,            # Bois de Tongrinne (E)
}

# Forced historical observation crests (on top of DEM >= 155m)
FORCED_CRESTS: Set[int] = {1206, 2704, 1120}

# Ligne Brook chain (56 vertex-connected edges, 0 breaks, verified against DEM valley trough)
LIGNE_EDGES: List[Tuple[int, int]] = [
    (813, 914), (913, 914), (913, 1013), (1012, 1013), (1012, 1113),
    (1112, 1113), (1112, 1212), (1211, 1212), (1211, 1312), (1311, 1312),
    (1311, 1411), (1410, 1411), (1410, 1511), (1510, 1511), (1510, 1610),
    (1609, 1610), (1609, 1710), (1709, 1710), (1710, 1809), (1809, 1810),
    (1809, 1910), (1909, 1910), (1910, 2009), (2009, 2010), (2010, 2110),
    (2110, 2111), (2110, 2210), (2209, 2210), (2209, 2310), (2309, 2310),
    (2310, 2409), (2409, 2410), (2410, 2510), (2510, 2511), (2511, 2610),
    (2610, 2611), (2611, 2711), (2611, 2712), (2612, 2712), (2612, 2713),
    (2613, 2713), (2713, 2714), (2713, 2813), (2812, 2813), (2813, 2913),
    (2913, 2914), (2914, 3013), (3013, 3014), (3014, 3114), (3114, 3115),
    (3115, 3214), (3214, 3215), (3215, 3315), (3315, 3316), (3315, 3415),
    (3414, 3415),
]

CROSSINGS: Dict[Tuple[int, int], Tuple[str, str]] = {
    ekey(913, 914):   ("bridge", "Saint-Amand Bridge"),
    ekey(1211, 1312): ("ford", "La Haye–Ligny Ford"),
    ekey(1709, 1710): ("bridge", "Ligny Church Bridge"),
    ekey(1809, 1810): ("bridge", "Ligny Château Bridge"),
    ekey(2110, 2111): ("ford", "Mont-Potriaux Ford"),
    ekey(2610, 2611): ("bridge", "Tongrenelle Bridge"),
    ekey(2613, 2713): ("bridge", "Boignée Bridge"),
    ekey(3315, 3316): ("bridge", "Balâtre Bridge"),
}


def find_hex_path(start: int, goal: int, blocked_edges: Set[Tuple[int, int]], blocked_hexes: Set[int]) -> List[int]:
    """Shortest legal hex path avoiding blocked stream edges & woods."""
    pq = [(0.0, start)]
    dist = {start: 0.0}
    prev: Dict[int, int] = {}
    gc, gr = hex_cr(goal)
    gx, gy = hex_center(gc, gr)
    while pq:
        d, u = heapq.heappop(pq)
        if u == goal:
            break
        if d > dist[u]:
            continue
        for nb in get_neighbors(u):
            if nb in blocked_hexes:
                continue
            if ekey(u, nb) in blocked_edges:
                continue
            nx, ny = hex_center(*hex_cr(nb))
            # Mild tie-break toward straight line
            step = 1.0 + 0.001 * math.hypot(nx - gx, ny - gy)
            nd = d + step
            if nd < dist.get(nb, 1e9):
                dist[nb] = nd
                prev[nb] = u
                heapq.heappush(pq, (nd, nb))
    assert goal in prev or goal == start, f"No legal road path from {start:04d} to {goal:04d}"
    path = [goal]
    cur = goal
    while cur != start:
        cur = prev[cur]
        path.append(cur)
    path.reverse()
    return path


def build_pack():
    with open(DEM_PATH) as f:
        dem = json.load(f)
    elevs: Dict[str, float] = dem["hexes"]

    # Validate Ligne brook chain (0 breaks)
    chain_verts = [edge_verts(a, b) for a, b in LIGNE_EDGES]
    for i in range(len(chain_verts) - 1):
        assert set(chain_verts[i]) & set(chain_verts[i + 1]), (
            f"Brook break between {LIGNE_EDGES[i]} and {LIGNE_EDGES[i + 1]}"
        )

    impassable_stream: Set[Tuple[int, int]] = set()
    stream_edges_json = []
    for a, b in LIGNE_EDGES:
        k = ekey(a, b)
        cr, cname = CROSSINGS.get(k, ("none", None))
        if cr == "none":
            impassable_stream.add(k)
        entry = {"from": a, "to": b, "stream": "ligne", "crossing": cr}
        if cname:
            entry["crossingName"] = cname
        stream_edges_json.append(entry)

    # Build historic road network (using legal paths through crossings!)
    road_waypoints = [
        # 1. Namur-Nivelles Chaussee (Roman Road): W edge -> Wagnelee -> Brye -> Sombreffe -> Point du Jour -> E edge
        [106, 406, 1106, 2003, 2704, 3404],
        # 2. Brye -> Wavre North Retreat Road
        [1106, 1101],
        # 3. Sombreffe -> Gembloux NE Road (Bulow approach / LoC)
        [2003, 2301],
        # 4. Charleroi -> Fleurus -> Moulin Naveau -> Ligny Church (across bridge) -> Bussy Mill -> Brye
        [924, 921, 1120, 1710, 1709, 1206, 1106],
        # 5. Ligny Church -> Sombreffe direct road
        [1709, 2003],
        # 6. Fleurus -> St-Amand (across bridge) -> St-Amand-la-Haye -> Hameau -> Wagnelee
        [921, 914, 913, 811, 610, 406],
        # 7. St-Amand-la-Haye -> Brye lateral
        [811, 1106],
        # 8. Ligny Chateau -> Mont-Potriaux -> Tongrenelle -> Tongrinne -> Point du Jour
        [1709, 1809, 2110, 2610, 2909, 2704],
        # 9. Fleurus -> Boignee -> across Boignee bridge -> Tongrinne
        [1120, 2515, 2613, 2713, 2909],
        # 10. Boignee -> Balatre (across Balatre bridge) -> East edge
        [2515, 3316, 3315, 3413],
    ]

    road_adj: Dict[int, Set[int]] = {}
    road_polylines: List[List[int]] = []
    for wps in road_waypoints:
        full_line: List[int] = [wps[0]]
        for i in range(len(wps) - 1):
            seg = find_hex_path(wps[i], wps[i + 1], impassable_stream, WOODS_HEXES)
            for j in range(len(seg) - 1):
                u, v = seg[j], seg[j + 1]
                road_adj.setdefault(u, set()).add(v)
                road_adj.setdefault(v, set()).add(u)
            full_line.extend(seg[1:])
        road_polylines.append(full_line)

    # Elevation classification from real Copernicus GLO-90 DEM (118m..180m):
    #   crest: >= 155m (or forced observation crests: Bussy Mill, Point du Jour, Moulin Naveau)
    #   shoulder: 147..154.9m
    #   low: < 147m (Ligne brook valley & villages)
    hexes_json = []
    elev_class: Dict[int, str] = {}
    for col in range(1, COLS + 1):
        for row in range(1, ROWS + 1):
            hid = hex_id(col, row)
            em = float(elevs[str(hid)])
            if hid in FORCED_CRESTS or em >= 155.0:
                ec = "crest"
            elif em >= 147.0:
                ec = "shoulder"
            else:
                ec = "low"
            elev_class[hid] = ec

            label = None
            obj_tag = None
            if hid in PLACES:
                label, terrain, obj_tag = PLACES[hid]
            elif hid in WOODS_HEXES:
                terrain = "woods-road" if hid in road_adj else "woods"
            elif hid in road_adj:
                terrain = "road"
            else:
                terrain = "clear"

            h_obj = {
                "id": hid,
                "col": col,
                "row": row,
                "terrain": terrain,
                "elevation": ec,
                "elevationMeters": round(em, 1),
            }
            if label:
                h_obj["label"] = label
            if hid in road_adj:
                h_obj["roadNeighbors"] = sorted(road_adj[hid])
            if obj_tag:
                h_obj["objectiveTag"] = obj_tag
            hexes_json.append(h_obj)

    # North-of-Brook Plateau Penetration Zone (rows 1..7, cols 6..28, excluding woods)
    # Represents French operational breakthrough onto the Namur-Nivelles highway / Brye-Sombreffe ridge
    plateau_zone_hexes = [
        hex_id(c, r)
        for c in range(6, 29)
        for r in range(1, 8)
        if hex_id(c, r) not in WOODS_HEXES
    ]

    # --- Parents (13 formations: 7 French, 6 Prussian) ---
    parents = [
        # French (7 parents)
        {
            "id": "lg_fr_iii",
            "name": "III Corps (Vandamme & Girard)",
            "shortLabel": "III CORPS",
            "side": "french",
            "tier": "major",
            "startingCs": 24,
            "cohesionThreshold": 10,
            "demoralizeVp": 6,
            "shatterVp": 12,
        },
        {
            "id": "lg_fr_iv",
            "name": "IV Corps (Gérard)",
            "shortLabel": "IV CORPS",
            "side": "french",
            "tier": "major",
            "startingCs": 17,
            "cohesionThreshold": 7,
            "demoralizeVp": 6,
            "shatterVp": 12,
        },
        {
            "id": "lg_fr_guard",
            "name": "Imperial Guard (Drouot / Friant)",
            "shortLabel": "IMP GUARD",
            "side": "french",
            "tier": "guard",
            "startingCs": 26,
            "cohesionThreshold": 11,
            "demoralizeVp": 10,
            "shatterVp": 18,
        },
        {
            "id": "lg_fr_vi",
            "name": "VI Corps (Lobau)",
            "shortLabel": "VI CORPS",
            "side": "french",
            "tier": "minor",
            "startingCs": 10,
            "cohesionThreshold": 5,
            "demoralizeVp": 4,
            "shatterVp": 8,
        },
        {
            "id": "lg_fr_pajol",
            "name": "I Cavalry Corps (Pajol)",
            "shortLabel": "I CAV",
            "side": "french",
            "tier": "minor",
            "startingCs": 5,
            "cohesionThreshold": 3,
            "demoralizeVp": 4,
            "shatterVp": 8,
        },
        {
            "id": "lg_fr_exelmans",
            "name": "II Cavalry Corps (Exelmans)",
            "shortLabel": "II CAV",
            "side": "french",
            "tier": "minor",
            "startingCs": 6,
            "cohesionThreshold": 3,
            "demoralizeVp": 4,
            "shatterVp": 8,
        },
        {
            "id": "lg_fr_milhaud",
            "name": "IV Cavalry Corps (Milhaud)",
            "shortLabel": "IV CAV",
            "side": "french",
            "tier": "minor",
            "startingCs": 6,
            "cohesionThreshold": 3,
            "demoralizeVp": 4,
            "shatterVp": 8,
        },
        # Prussian (6 parents)
        {
            "id": "lg_pr_i",
            "name": "Prussian I Corps (Zieten)",
            "shortLabel": "I CORPS",
            "side": "allied",
            "tier": "major",
            "startingCs": 25,
            "cohesionThreshold": 10,
            "demoralizeVp": 6,
            "shatterVp": 12,
        },
        {
            "id": "lg_pr_roder",
            "name": "I Corps Reserve Cavalry (Röder)",
            "shortLabel": "RÖDER CAV",
            "side": "allied",
            "tier": "minor",
            "startingCs": 5,
            "cohesionThreshold": 3,
            "demoralizeVp": 4,
            "shatterVp": 8,
        },
        {
            "id": "lg_pr_ii",
            "name": "Prussian II Corps (Pirch I)",
            "shortLabel": "II CORPS",
            "side": "allied",
            "tier": "major",
            "startingCs": 24,
            "cohesionThreshold": 10,
            "demoralizeVp": 6,
            "shatterVp": 12,
        },
        {
            "id": "lg_pr_jurgass",
            "name": "II Corps Reserve Cavalry (Jürgass)",
            "shortLabel": "JÜRGASS",
            "side": "allied",
            "tier": "minor",
            "startingCs": 5,
            "cohesionThreshold": 3,
            "demoralizeVp": 4,
            "shatterVp": 8,
        },
        {
            "id": "lg_pr_iii",
            "name": "Prussian III Corps (Thielemann)",
            "shortLabel": "III CORPS",
            "side": "allied",
            "tier": "major",
            "startingCs": 22,
            "cohesionThreshold": 9,
            "demoralizeVp": 6,
            "shatterVp": 12,
        },
        {
            "id": "lg_pr_hobe",
            "name": "III Corps Reserve Cavalry (Hobe)",
            "shortLabel": "HOBE CAV",
            "side": "allied",
            "tier": "minor",
            "startingCs": 5,
            "cohesionThreshold": 3,
            "demoralizeVp": 4,
            "shatterVp": 8,
        },
    ]

    # --- Units (50 units: 27 French = 94 CS, 23 Prussian = 86 CS) ---
    units = [
        # French III Corps (Vandamme + Girard 7/II) — 6 units, 24 CS
        {"id": "lg-fr-lefol", "designation": "Lefol 8/III", "nationality": "french", "side": "french", "type": "infantry", "echelon": "III", "parentId": "lg_fr_iii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 915, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-habert", "designation": "Habert 10/III", "nationality": "french", "side": "french", "type": "infantry", "echelon": "III", "parentId": "lg_fr_iii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 1015, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-berthezene", "designation": "Berthezène", "nationality": "french", "side": "french", "type": "infantry", "echelon": "III", "parentId": "lg_fr_iii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 815, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-girard", "designation": "Girard 7/II", "nationality": "french", "side": "french", "type": "infantry", "echelon": "III", "parentId": "lg_fr_iii", "combatStrength": 4, "movementAllowance": 4, "setupHex": 613, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-domon", "designation": "Domon Cav", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "III", "parentId": "lg_fr_iii", "combatStrength": 2, "movementAllowance": 5, "setupHex": 513, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-arty-iii", "designation": "III Arty", "nationality": "french", "side": "french", "type": "artillery", "echelon": "III", "parentId": "lg_fr_iii", "combatStrength": 3, "movementAllowance": 3, "setupHex": 916, "entryTurn": None, "entryHex": None},

        # French IV Corps (Gérard) — 5 units, 17 CS
        {"id": "lg-fr-pecheux", "designation": "Pêcheux 12", "nationality": "french", "side": "french", "type": "infantry", "echelon": "IV", "parentId": "lg_fr_iv", "combatStrength": 5, "movementAllowance": 4, "setupHex": 1612, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-vichery", "designation": "Vichery 13", "nationality": "french", "side": "french", "type": "infantry", "echelon": "IV", "parentId": "lg_fr_iv", "combatStrength": 4, "movementAllowance": 4, "setupHex": 1712, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-hulot", "designation": "Hulot 14", "nationality": "french", "side": "french", "type": "infantry", "echelon": "IV", "parentId": "lg_fr_iv", "combatStrength": 4, "movementAllowance": 4, "setupHex": 1912, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-maurin", "designation": "Maurin Cav", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "IV", "parentId": "lg_fr_iv", "combatStrength": 1, "movementAllowance": 5, "setupHex": 2012, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-arty-iv", "designation": "IV Arty", "nationality": "french", "side": "french", "type": "artillery", "echelon": "IV", "parentId": "lg_fr_iv", "combatStrength": 3, "movementAllowance": 3, "setupHex": 1713, "entryTurn": None, "entryHex": None},

        # Imperial Guard — 6 units, 26 CS (behind Fleurus / Moulin Naveau)
        {"id": "lg-fr-gd-gren", "designation": "Old Gd Gren", "nationality": "french", "side": "french", "type": "infantry", "echelon": "GD", "parentId": "lg_fr_guard", "combatStrength": 6, "movementAllowance": 4, "setupHex": 1218, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-gd-chas", "designation": "Old Gd Chas", "nationality": "french", "side": "french", "type": "infantry", "echelon": "GD", "parentId": "lg_fr_guard", "combatStrength": 6, "movementAllowance": 4, "setupHex": 1318, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-gd-yng", "designation": "Young Guard", "nationality": "french", "side": "french", "type": "infantry", "echelon": "GD", "parentId": "lg_fr_guard", "combatStrength": 5, "movementAllowance": 4, "setupHex": 1118, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-gd-hvy", "designation": "Gd Hvy Cav", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "GD", "parentId": "lg_fr_guard", "combatStrength": 3, "movementAllowance": 5, "setupHex": 1219, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-gd-lt", "designation": "Gd Lt Cav", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "GD", "parentId": "lg_fr_guard", "combatStrength": 2, "movementAllowance": 6, "setupHex": 1319, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-gd-arty", "designation": "Guard Arty", "nationality": "french", "side": "french", "type": "artillery", "echelon": "GD", "parentId": "lg_fr_guard", "combatStrength": 4, "movementAllowance": 3, "setupHex": 1417, "entryTurn": None, "entryHex": None},

        # VI Corps (Lobau) — Turn 4 reinforcements arriving up the Charleroi road (0924) — 3 units, 10 CS
        {"id": "lg-fr-simmer", "designation": "Simmer 19", "nationality": "french", "side": "french", "type": "infantry", "echelon": "VI", "parentId": "lg_fr_vi", "combatStrength": 4, "movementAllowance": 4, "setupHex": None, "entryTurn": 4, "entryHex": 924},
        {"id": "lg-fr-jeanin", "designation": "Jeanin 20", "nationality": "french", "side": "french", "type": "infantry", "echelon": "VI", "parentId": "lg_fr_vi", "combatStrength": 4, "movementAllowance": 4, "setupHex": None, "entryTurn": 4, "entryHex": 924},
        {"id": "lg-fr-arty-vi", "designation": "VI Arty", "nationality": "french", "side": "french", "type": "artillery", "echelon": "VI", "parentId": "lg_fr_vi", "combatStrength": 2, "movementAllowance": 3, "setupHex": None, "entryTurn": 4, "entryHex": 924},

        # I Cavalry Corps (Pajol, Grouchy's right flank) — 3 units, 5 CS
        {"id": "lg-fr-soult-c", "designation": "Soult 4C", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "IC", "parentId": "lg_fr_pajol", "combatStrength": 2, "movementAllowance": 5, "setupHex": 2517, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-subervie", "designation": "Subervie 5C", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "IC", "parentId": "lg_fr_pajol", "combatStrength": 2, "movementAllowance": 5, "setupHex": 2717, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-arty-ic", "designation": "Pajol H.Art", "nationality": "french", "side": "french", "type": "artillery", "echelon": "IC", "parentId": "lg_fr_pajol", "combatStrength": 1, "movementAllowance": 3, "setupHex": 2617, "entryTurn": None, "entryHex": None},

        # II Cavalry Corps (Exelmans, Grouchy's right flank) — 2 units, 6 CS
        {"id": "lg-fr-strolz", "designation": "Strolz 9C", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "IIC", "parentId": "lg_fr_exelmans", "combatStrength": 3, "movementAllowance": 5, "setupHex": 2215, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-chastel", "designation": "Chastel 10C", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "IIC", "parentId": "lg_fr_exelmans", "combatStrength": 3, "movementAllowance": 5, "setupHex": 2315, "entryTurn": None, "entryHex": None},

        # IV Cavalry Corps (Milhaud, center cuirassiers) — 2 units, 6 CS
        {"id": "lg-fr-wathier", "designation": "Wathier 13C", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "IVC", "parentId": "lg_fr_milhaud", "combatStrength": 3, "movementAllowance": 5, "setupHex": 1515, "entryTurn": None, "entryHex": None},
        {"id": "lg-fr-delort", "designation": "Delort 14C", "nationality": "french", "side": "french", "type": "cavalry", "echelon": "IVC", "parentId": "lg_fr_milhaud", "combatStrength": 3, "movementAllowance": 5, "setupHex": 1615, "entryTurn": None, "entryHex": None},

        # --- Prussian Army of the Lower Rhine (23 units, 86 CS) ---
        # I Corps (Zieten) — holding St-Amand, La Haye, Ligny — 5 units, 25 CS
        {"id": "lg-pr-steinmetz", "designation": "1/I Steinm.", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "I", "parentId": "lg_pr_i", "combatStrength": 5, "movementAllowance": 4, "setupHex": 811, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-pirch2", "designation": "2/I Pirch II", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "I", "parentId": "lg_pr_i", "combatStrength": 5, "movementAllowance": 4, "setupHex": 913, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-jagow", "designation": "3/I Jagow", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "I", "parentId": "lg_pr_i", "combatStrength": 6, "movementAllowance": 4, "setupHex": 1709, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-henckel", "designation": "4/I Henckel", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "I", "parentId": "lg_pr_i", "combatStrength": 5, "movementAllowance": 4, "setupHex": 1809, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-arty-i", "designation": "I Arty", "nationality": "prussian", "side": "allied", "type": "artillery", "echelon": "I", "parentId": "lg_pr_i", "combatStrength": 4, "movementAllowance": 3, "setupHex": 1307, "entryTurn": None, "entryHex": None},

        # I Corps Reserve Cav (Röder) — 2 units, 5 CS
        {"id": "lg-pr-roder-1", "designation": "Röder Drag", "nationality": "prussian", "side": "allied", "type": "cavalry", "echelon": "I", "parentId": "lg_pr_roder", "combatStrength": 3, "movementAllowance": 5, "setupHex": 1408, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-roder-2", "designation": "Röder Uhl", "nationality": "prussian", "side": "allied", "type": "cavalry", "echelon": "I", "parentId": "lg_pr_roder", "combatStrength": 2, "movementAllowance": 5, "setupHex": 1508, "entryTurn": None, "entryHex": None},

        # II Corps (Pirch I) — Brye / Bussy Mill second line — 5 units, 24 CS
        {"id": "lg-pr-tippel", "designation": "5/II Tippel.", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "II", "parentId": "lg_pr_ii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 1106, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-krafft", "designation": "6/II Krafft", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "II", "parentId": "lg_pr_ii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 1206, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-brause", "designation": "7/II Brause", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "II", "parentId": "lg_pr_ii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 1506, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-langen", "designation": "8/II Langen", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "II", "parentId": "lg_pr_ii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 1706, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-arty-ii", "designation": "II Arty", "nationality": "prussian", "side": "allied", "type": "artillery", "echelon": "II", "parentId": "lg_pr_ii", "combatStrength": 4, "movementAllowance": 3, "setupHex": 1606, "entryTurn": None, "entryHex": None},

        # II Corps Reserve Cav (Jürgass, right flank / Wagnelée) — 2 units, 5 CS
        {"id": "lg-pr-jurgass-1", "designation": "Jürgass Cav", "nationality": "prussian", "side": "allied", "type": "cavalry", "echelon": "II", "parentId": "lg_pr_jurgass", "combatStrength": 3, "movementAllowance": 5, "setupHex": 608, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-jurgass-2", "designation": "Jürgass Ldw", "nationality": "prussian", "side": "allied", "type": "cavalry", "echelon": "II", "parentId": "lg_pr_jurgass", "combatStrength": 2, "movementAllowance": 5, "setupHex": 807, "entryTurn": None, "entryHex": None},

        # III Corps (Thielemann, Sombreffe to Tongrenelle/Boignée) — 5 units, 22 CS
        {"id": "lg-pr-borcke", "designation": "9/III Borcke", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "III", "parentId": "lg_pr_iii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 2110, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-kampfen", "designation": "10/III Kämpf", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "III", "parentId": "lg_pr_iii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 2610, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-luck", "designation": "11/III Luck", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "III", "parentId": "lg_pr_iii", "combatStrength": 4, "movementAllowance": 4, "setupHex": 2003, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-stulp", "designation": "12/III Stülp", "nationality": "prussian", "side": "allied", "type": "infantry", "echelon": "III", "parentId": "lg_pr_iii", "combatStrength": 5, "movementAllowance": 4, "setupHex": 2909, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-arty-iii", "designation": "III Arty", "nationality": "prussian", "side": "allied", "type": "artillery", "echelon": "III", "parentId": "lg_pr_iii", "combatStrength": 3, "movementAllowance": 3, "setupHex": 2708, "entryTurn": None, "entryHex": None},

        # III Corps Reserve Cav (Hobe, eastern screen) — 2 units, 5 CS
        {"id": "lg-pr-hobe-1", "designation": "Hobe Uhlans", "nationality": "prussian", "side": "allied", "type": "cavalry", "echelon": "III", "parentId": "lg_pr_hobe", "combatStrength": 3, "movementAllowance": 5, "setupHex": 2811, "entryTurn": None, "entryHex": None},
        {"id": "lg-pr-hobe-2", "designation": "Hobe Ldw", "nationality": "prussian", "side": "allied", "type": "cavalry", "echelon": "III", "parentId": "lg_pr_hobe", "combatStrength": 2, "movementAllowance": 5, "setupHex": 3112, "entryTurn": None, "entryHex": None},
    ]

    # --- Strict Data Validation Assertions ---
    hex_map = {h["id"]: h for h in hexes_json}
    seen_setup: Set[int] = set()
    parent_cs: Dict[str, int] = {}
    for u in units:
        parent_cs[u["parentId"]] = parent_cs.get(u["parentId"], 0) + u["combatStrength"]
        sh = u["setupHex"]
        if sh is not None:
            assert sh in hex_map, f"Unit {u['id']} setupHex {sh} not on map!"
            assert sh not in seen_setup, f"Duplicate setupHex {sh} for {u['id']}!"
            assert hex_map[sh]["terrain"] not in ("woods", "pond"), f"Unit {u['id']} on impassable {sh}!"
            seen_setup.add(sh)
        else:
            eh = u["entryHex"]
            assert eh in hex_map, f"Unit {u['id']} entryHex {eh} not on map!"
    for p in parents:
        actual = parent_cs.get(p["id"], 0)
        assert actual == p["startingCs"], f"Parent {p['id']} startingCs={p['startingCs']} != actual {actual}"

    # Verify road edges are valid & reciprocal
    for h in hexes_json:
        for nb in h.get("roadNeighbors", []):
            assert nb in get_neighbors(h["id"]), f"Non-adjacent road {h['id']} -> {nb}"
            assert ekey(h["id"], nb) not in impassable_stream, f"Road crosses impassable stream {h['id']}-{nb}"

    pack_no_hash = {
        "scenarioId": "ligny",
        "title": "Battle of Ligny (16 June 1815)",
        "rulesPackVersion": "ligny-v1.0",
        "hexScaleMeters": SCALE_METERS,
        "cols": COLS,
        "rows": ROWS,
        "turns": 10,
        "turnHours": [
            "14:30", "15:15", "16:00", "16:45", "17:30",
            "18:15", "19:00", "19:45", "20:30", "21:15",
        ],
        "frenchLabel": "French",
        "alliedLabel": "Prussian",
        # Legacy objectives struct populated with primary Ligny equivalents so generic readers stay safe
        "objectives": {
            "pratzenVillageHex": 1709,
            "pratzenSummitHex": 1809,
            "santonHex": 1120,
            "schlapanitzHex": 921,
            "zuranHex": 1120,
            "blasowitzHex": 1106,
            "holubitzHex": 2003,
            "goldbachWestBankHexes": plateau_zone_hexes,
            "frenchLocEdge": "south",
            "alliedLocEdges": ["north", "east"],
        },
        "victoryConfig": {
            "pratzenBothFrenchVp": 12,
            "pratzenOneFrenchVp": 5,
            "pratzenBothAlliedVp": 4,
            "westBankInfCsCapVp": 10,
            "pocketCsMultiplier": 1.5,
            "alliedIsolationParentVp": 3,
            "alliedIsolationCapVp": 12,
            "schlapanitzOrZuranAlliedVp": 10,
            "santonAlliedVp": 6,
            "blasowitzAndHolubitzFrenchVp": 10,
            "frenchDecisiveNetVp": 22,
            "frenchTacticalNetVp": 8,
            "drawMinNetVp": -2,
        },
        "scoring": {
            "objectiveHexes": [
                {"hex": 1709, "label": "Ligny (Church)", "initialOwner": "allied", "tag": "primary_obj"},
                {"hex": 1809, "label": "Ligny (Château)", "initialOwner": "allied", "tag": "primary_obj"},
                {"hex": 913,  "label": "Saint-Amand", "initialOwner": "allied", "tag": "primary_obj"},
                {"hex": 811,  "label": "St-Amand-la-Haye", "initialOwner": "allied", "tag": "primary_obj"},
                {"hex": 1106, "label": "Brye", "initialOwner": "allied", "tag": "primary_obj"},
                {"hex": 1206, "label": "Bussy Mill", "initialOwner": "allied", "tag": "primary_obj"},
                {"hex": 2003, "label": "Sombreffe", "initialOwner": "allied", "tag": "french_obj"},
                {"hex": 921,  "label": "Fleurus", "initialOwner": "french", "tag": "allied_obj"},
                {"hex": 1120, "label": "Moulin Naveau", "initialOwner": "french", "tag": "allied_obj"},
            ],
            "objectiveRules": [
                {
                    "id": "ligny_both_fr",
                    "label": "Ligny Village (Church & Château)",
                    "hexes": [1709, 1809],
                    "mode": "all",
                    "side": "french",
                    "vp": 12,
                },
                {
                    "id": "ligny_one_fr",
                    "label": "Ligny Village (one strongpoint)",
                    "hexes": [1709, 1809],
                    "mode": "partial",
                    "side": "french",
                    "vp": 5,
                },
                {
                    "id": "ligny_held_pr",
                    "label": "Ligny Village held intact",
                    "hexes": [1709, 1809],
                    "mode": "all",
                    "side": "allied",
                    "vp": 4,
                },
                {
                    "id": "stamand_both_fr",
                    "label": "Saint-Amand & La Haye captured",
                    "hexes": [913, 811],
                    "mode": "all",
                    "side": "french",
                    "vp": 10,
                },
                {
                    "id": "stamand_one_fr",
                    "label": "Saint-Amand sector (one village)",
                    "hexes": [913, 811],
                    "mode": "partial",
                    "side": "french",
                    "vp": 4,
                },
                {
                    "id": "stamand_held_pr",
                    "label": "Saint-Amand & La Haye held",
                    "hexes": [913, 811],
                    "mode": "all",
                    "side": "allied",
                    "vp": 3,
                },
                {
                    "id": "brye_bussy_both_fr",
                    "label": "Brye & Bussy Mill (Wavre road cut)",
                    "hexes": [1106, 1206],
                    "mode": "all",
                    "side": "french",
                    "vp": 14,
                },
                {
                    "id": "brye_bussy_one_fr",
                    "label": "Brye / Bussy Ridge reached",
                    "hexes": [1106, 1206],
                    "mode": "partial",
                    "side": "french",
                    "vp": 7,
                },
                {
                    "id": "sombreffe_fr",
                    "label": "Sombreffe Crossroads captured",
                    "hexes": [2003],
                    "mode": "all",
                    "side": "french",
                    "vp": 8,
                },
                {
                    "id": "fleurus_cut_pr",
                    "label": "Fleurus / Moulin Naveau seized",
                    "hexes": [921, 1120],
                    "mode": "any",
                    "side": "allied",
                    "vp": 10,
                    "requireLiveUndemoralizedOccupant": True,
                },
            ],
            "penetrationZone": {
                "label": "Namur–Nivelles Plateau Breakthrough",
                "side": "french",
                "unitTypes": ["infantry", "cavalry"],
                "hexes": plateau_zone_hexes,
                "capVp": 10,
            },
            "decisiveGuardParentId": "lg_fr_guard",
            "decisiveBlockerRuleId": "fleurus_cut_pr",
        },
        "parents": parents,
        "units": units,
        "hexes": hexes_json,
        "streamEdges": stream_edges_json,
    }

    canonical = json.dumps(pack_no_hash, sort_keys=True, separators=(",", ":")).encode("utf-8")
    rules_hash = hashlib.sha256(canonical).hexdigest()
    pack = {
        "scenarioId": pack_no_hash["scenarioId"],
        "title": pack_no_hash["title"],
        "rulesPackVersion": pack_no_hash["rulesPackVersion"],
        "rulesHash": rules_hash,
        **{k: v for k, v in pack_no_hash.items() if k not in ("scenarioId", "title", "rulesPackVersion")},
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_JSON, "w") as f:
        json.dump(pack, f, indent=2)
        f.write("\n")

    render_svg(pack, road_polylines)

    fr_cs = sum(u["combatStrength"] for u in units if u["side"] == "french")
    pr_cs = sum(u["combatStrength"] for u in units if u["side"] == "allied")
    crest_cnt = sum(1 for h in hexes_json if h["elevation"] == "crest")
    shld_cnt = sum(1 for h in hexes_json if h["elevation"] == "shoulder")
    print(f"Wrote {OUT_JSON}")
    print(f"  rulesHash={rules_hash[:16]}…  hexes={len(hexes_json)} ({COLS}x{ROWS})  crest={crest_cnt} shoulder={shld_cnt}")
    print(f"  units={len(units)} (FR {sum(u['side']=='french' for u in units)}/{fr_cs} CS vs PR {sum(u['side']=='allied' for u in units)}/{pr_cs} CS)  parents={len(parents)}")
    print(f"  streamEdges={len(stream_edges_json)} (bridges={sum(e['crossing']=='bridge' for e in stream_edges_json)}, fords={sum(e['crossing']=='ford' for e in stream_edges_json)})")
    print(f"Wrote {OUT_SVG}")


def render_svg(pack: dict, road_polylines: List[List[int]]) -> None:
    s = 24.0
    pad_x, pad_y = 48.0, 56.0
    width = int(1.5 * s * (COLS - 1) + 2 * s + 2 * pad_x)
    height = int(math.sqrt(3) * s * (ROWS + 0.5) + 2 * pad_y + 24)

    def px(c: int, r: int) -> Tuple[float, float]:
        x, y = hex_center(c, r, s)
        return x + pad_x, y + pad_y

    def pverts(c: int, r: int) -> List[Tuple[float, float]]:
        cx, cy = px(c, r)
        return [(cx + s * math.cos(math.radians(60 * i)), cy + s * math.sin(math.radians(60 * i))) for i in range(6)]

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" font-family="Georgia,serif">',
        f'<rect width="{width}" height="{height}" fill="#f5efe2"/>',
        f'<text x="24" y="28" font-size="18" font-weight="bold" fill="#231f20">Battle of Ligny — 16 June 1815 (ligny-v1.0)</text>',
        f'<text x="24" y="44" font-size="10" fill="#5a5248">34×24 · 300 m/hex isotropic · Copernicus GLO-90 DEM relief · Ligne Brook (6 bridges, 2 fords) · 10 turns (14:30–21:15)</text>',
    ]

    # Hex fills
    for h in pack["hexes"]:
        c, r = h["col"], h["row"]
        ter, el = h["terrain"], h["elevation"]
        if ter in ("woods", "woods-road"):
            fill = "#9cb887"
        elif el == "crest":
            fill = "#dfd0ad"
        elif el == "shoulder":
            fill = "#ece2ca"
        else:
            fill = "#f7f2e5"
        pts = " ".join(f"{x:.1f},{y:.1f}" for x, y in pverts(c, r))
        parts.append(f'<polygon points="{pts}" fill="{fill}" stroke="#b8ae99" stroke-width="0.65"/>')

        cx, cy = px(c, r)
        if ter in ("building", "walled", "fortified"):
            bcol = "#9e4d3a" if ter == "fortified" else ("#b66b47" if ter == "walled" else "#c98b5b")
            parts.append(f'<rect x="{cx-7:.1f}" y="{cy-5:.1f}" width="14" height="10" rx="1.5" fill="{bcol}" stroke="#4a2618" stroke-width="0.8"/>')
        if h.get("objectiveTag"):
            ocol = "#d97706" if h["objectiveTag"] == "primary_obj" else ("#1d4ed8" if h["objectiveTag"] == "french_obj" else "#1f2937")
            parts.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{s*0.56:.1f}" fill="none" stroke="{ocol}" stroke-width="1.6" stroke-dasharray="3,2"/>')

    # Roads
    for line in road_polylines:
        pts = " ".join(f"{px(*hex_cr(hid))[0]:.1f},{px(*hex_cr(hid))[1]:.1f}" for hid in line)
        parts.append(f'<polyline points="{pts}" fill="none" stroke="#8b633c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>')

    # Ligne brook & crossings
    for se in pack["streamEdges"]:
        v1, v2 = edge_verts(se["from"], se["to"], s)
        x1, y1 = v1[0] + pad_x, v1[1] + pad_y
        x2, y2 = v2[0] + pad_x, v2[1] + pad_y
        parts.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="#2f74b5" stroke-width="3.6" stroke-linecap="round"/>')
        if se["crossing"] in ("bridge", "ford"):
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            if se["crossing"] == "bridge":
                parts.append(f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="4.5" fill="#fff" stroke="#7c2d12" stroke-width="1.4"/>')
            else:
                parts.append(f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="4.2" fill="#fef3c7" stroke="#92400e" stroke-width="1.2" stroke-dasharray="2,1"/>')

    # Labels
    for h in pack["hexes"]:
        if h.get("label"):
            cx, cy = px(h["col"], h["row"])
            parts.append(
                f'<text x="{cx:.1f}" y="{cy + s*0.82:.1f}" text-anchor="middle" font-size="8.5" font-weight="bold" '
                f'fill="#1f1b16" stroke="#f7f2e5" stroke-width="2.2" paint-order="stroke">{h["label"]}</text>'
            )

    parts.append("</svg>")
    OUT_SVG.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_SVG, "w") as f:
        f.write("\n".join(parts))


if __name__ == "__main__":
    build_pack()
