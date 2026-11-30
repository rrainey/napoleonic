#!/usr/bin/env python3
"""
Austerlitz at 07:00 (400 m isotropic hex, 31x34 playable clip).

Generates:
  1. docs/scenarios/austerlitz/setup.svg   (visual 07:00 setup sheet)
  2. docs/scenarios/austerlitz/setup.txt   (human-readable hex table)
  3. packages/engine/src/scenarios/austerlitz/data.json (canonical engine pack)

All geometry is imported directly from scripts/generate-austerlitz-map.py so the
printed SVG sheet and TypeScript rules engine share a single source of truth.
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import math
import sys
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAP_SCRIPT = ROOT / "scripts" / "generate-austerlitz-map.py"
SCENARIO_DIR = ROOT / "docs" / "scenarios" / "austerlitz"
CACHE = SCENARIO_DIR / "dem-hexes-400m.json"
OUT_SVG = SCENARIO_DIR / "setup.svg"
OUT_TXT = SCENARIO_DIR / "setup.txt"
OUT_ENGINE_JSON = ROOT / "packages" / "engine" / "src" / "scenarios" / "austerlitz" / "data.json"

DRAW_SIZE = 54
PAD_X = 128
PAD_TOP = 78

# nation: (background, foreground)
COLORS = {
    "fr": ("#FFFFFF", "#1B4F9C"),
    "at": ("#F2C200", "#1A1A1A"),
    "ru": ("#16613C", "#FFFFFF"),
}

# Parent formations (16 total: 8 French, 8 Allied; St-Hilaire and Vandamme split)
# id -> (name, short_label, side, tier)
# tier determines VP bonus on demoralization: minor=4, major=6, guard=10
PARENTS: dict[str, tuple[str, str, str, str]] = {
    # French (8 parents)
    "fr_lannes": ("V Corps (Lannes)", "LANNES", "french", "major"),
    "fr_murat": ("Cavalry Reserve (Murat)", "MURAT", "french", "major"),
    "fr_reserve": ("Imperial Guard & Oudinot", "RESERVE", "french", "guard"),
    "fr_st_hilaire": ("Saint-Hilaire (IV Corps)", "ST-HIL", "french", "major"),
    "fr_vandamme": ("Vandamme (IV Corps)", "VANDAM", "french", "minor"),
    "fr_hold": ("Goldbach Wing (Legrand)", "HOLD", "french", "minor"),
    "fr_friant": ("III Corps Relief (Friant)", "FRIANT", "french", "minor"),
    "fr_bernadotte": ("I Corps (Bernadotte)", "BERNAD", "french", "major"),
    # Allied (8 parents)
    "al_kienmayer": ("Advance Guard (Kienmayer)", "KIEN", "allied", "minor"),
    "al_col1": ("1st Column (Dokhturov)", "1 COL", "allied", "major"),
    "al_col2": ("2nd Column (Langeron)", "2 COL", "allied", "major"),
    "al_col3": ("3rd Column (Przybyszewski)", "3 COL", "allied", "minor"),
    "al_col4": ("4th Column (Kolowrat/Miloradovich)", "4 COL", "allied", "major"),
    "al_col5": ("5th Column (Liechtenstein)", "5 COL", "allied", "minor"),
    "al_bagration": ("Advance Guard (Bagration)", "BAGR", "allied", "major"),
    "al_ru_guard": ("Russian Imperial Guard", "RU GD", "allied", "guard"),
}

TIER_DEMORALIZE_VP = {"minor": 4, "major": 6, "guard": 10}
SHATTER_BONUS_VP = 4

# (id, face, nation, kind, echelon, cs, ma, col, row, parent_id, entry_turn, entry_hex, note)
PIECES: list[tuple] = [
    # --- French on-map at 07:00 (21 counters, 78 CS) ---
    ("au-fr-suchet", "Suchet", "fr", "inf", "XX", 5, 4, 15, 3, "fr_lannes", None, None,
     "On the Santon. V Corps."),
    ("au-fr-caffarelli", "Caffarelli", "fr", "inf", "XX", 5, 4, 14, 5, "fr_lannes", None, None,
     "South of the Santon, linking toward the valley."),
    ("au-fr-trelliard", "Trelliard", "fr", "cav", "X", 2, 5, 17, 4, "fr_lannes", None, None,
     "Screen east of the Santon."),
    ("au-fr-arty-v", "V Arty", "fr", "arty", "", 3, 3, 13, 4, "fr_lannes", None, None,
     "With Lannes."),
    ("au-fr-kellermann", "Kellermann", "fr", "cav", "XX", 2, 5, 16, 6, "fr_murat", None, None,
     "Light cavalry, forward of Murat."),
    ("au-fr-milhaud", "Milhaud", "fr", "cav", "X", 1, 5, 14, 7, "fr_murat", None, None,
     "With Murat."),
    ("au-fr-walther", "Walther", "fr", "cav", "XX", 2, 5, 12, 6, "fr_murat", None, None,
     "Dragoons."),
    ("au-fr-beaumont", "Beaumont", "fr", "cav", "XX", 2, 5, 13, 6, "fr_murat", None, None,
     "Dragoons."),
    ("au-fr-nansouty", "Nansouty", "fr", "cav", "XX", 2, 5, 12, 5, "fr_murat", None, None,
     "Cuirassiers, between Zuran and the Santon."),
    ("au-fr-hautpoul", "d'Hautpoul", "fr", "cav", "XX", 2, 5, 13, 5, "fr_murat", None, None,
     "Cuirassiers."),
    ("au-fr-arty-cav", "Cav Res", "fr", "arty", "", 3, 3, 11, 5, "fr_murat", None, None,
     "Murat's horse guns."),
    ("au-fr-oudinot", "Oudinot", "fr", "inf", "XX", 6, 4, 9, 5, "fr_reserve", None, None,
     "Reserve, west of the Zuran."),
    ("au-fr-gd-inf", "Gd Inf", "fr", "inf", "XX", 7, 4, 9, 6, "fr_reserve", None, None,
     "Foot guard, including Italian grenadiers."),
    ("au-fr-gd-lt", "Gd Lt", "fr", "cav", "X", 2, 6, 8, 6, "fr_reserve", None, None,
     "Chasseurs à cheval and Mamelukes."),
    ("au-fr-gd-hvy", "Gd Hvy", "fr", "cav", "X", 2, 5, 10, 6, "fr_reserve", None, None,
     "Horse grenadiers and gendarmerie."),
    ("au-fr-gd-arty", "Guard", "fr", "arty", "", 5, 3, 9, 7, "fr_reserve", None, None,
     "Guard artillery park."),
    ("au-fr-vandamme", "Vandamme", "fr", "inf", "XX", 8, 4, 11, 9, "fr_vandamme", None, None,
     "In the hollow west of Girzikowitz."),
    ("au-fr-arty-iv", "IV Arty", "fr", "arty", "", 4, 3, 9, 12, "fr_st_hilaire", None, None,
     "Soult's 12-pdr corps reserve supporting Saint-Hilaire."),
    ("au-fr-sthilaire", "St-Hilaire", "fr", "inf", "XX", 6, 4, 10, 13, "fr_st_hilaire", None, None,
     "In the hollow west of Puntowitz."),
    ("au-fr-legrand", "Legrand", "fr", "inf", "XX", 4, 4, 7, 24, "fr_hold", None, None,
     "Merle/Legrand on Sokolnitz (west bank); ZOC covers Sokolnitz castle (0723)."),
    ("au-fr-legrand-telnitz", "3e/Tir.", "fr", "inf", "X", 3, 4, 6, 27, "fr_hold", None, None,
     "3rd Line & Corsican/Po Tirailleurs garrisoning east-bank Telnitz (0627) at 07:00."),
    ("au-fr-margaron", "Margaron", "fr", "cav", "X", 2, 5, 5, 24, "fr_hold", None, None,
     "West bank, behind Legrand."),
    # --- French reinforcements (6 counters, 20 CS) ---
    ("au-fr-friant", "Friant", "fr", "inf", "XX", 3, 4, None, None, "fr_friant", 2, 127,
     "08:00, Raygern-Telnitz road (hex 0127)."),
    ("au-fr-bourcier", "Bourcier", "fr", "cav", "XX", 1, 5, None, None, "fr_friant", 2, 127,
     "08:00, Raygern-Telnitz road (hex 0127)."),
    ("au-fr-arty-iii", "III Arty", "fr", "arty", "", 2, 3, None, None, "fr_friant", 2, 127,
     "08:00, Raygern-Telnitz road (hex 0127)."),
    ("au-fr-rivaud", "Rivaud", "fr", "inf", "XX", 6, 4, None, None, "fr_bernadotte", 3, 108,
     "09:00, Brünn-Schlapanitz road (hex 0108)."),
    ("au-fr-drouet", "Drouet", "fr", "inf", "XX", 5, 4, None, None, "fr_bernadotte", 3, 108,
     "09:00, Brünn-Schlapanitz road (hex 0108)."),
    ("au-fr-arty-i", "I Arty", "fr", "arty", "", 3, 3, None, None, "fr_bernadotte", 3, 108,
     "09:00, Brünn-Schlapanitz road (hex 0108)."),
    # --- Allied on-map at 07:00 (35 counters, 110 CS) ---
    # Kienmayer (approaching east-bank Telnitz 0627 along the Augezd road, 2 hexes east at 07:00)
    ("au-at-carneville", "Carneville", "at", "inf", "X", 3, 4, 8, 27, "al_kienmayer", None, None,
     "Advance guard, approaching east-bank Telnitz (0627) from the east."),
    ("au-at-stutterheim", "Stutterheim", "at", "cav", "X", 1, 5, 9, 27, "al_kienmayer", None, None,
     "With Kienmayer."),
    ("au-at-nostitz", "Nostitz", "at", "cav", "X", 1, 5, 9, 26, "al_kienmayer", None, None,
     "With Kienmayer."),
    ("au-at-mliechtenstein", "M. Liecht.", "at", "cav", "X", 2, 5, 9, 25, "al_kienmayer", None, None,
     "Szekler Hussars and Cossacks."),
    ("au-at-arty-kien", "Kienmayer", "at", "arty", "", 2, 3, 8, 26, "al_kienmayer", None, None,
     "Horse batteries."),
    # 1st Column — Dokhturov
    ("au-ru-lowis", "Löwis", "ru", "inf", "X", 4, 4, 10, 25, "al_col1", None, None,
     "Dokhturov, behind Kienmayer."),
    ("au-ru-urusov", "Urusov", "ru", "inf", "X", 5, 4, 11, 26, "al_col1", None, None,
     "Same brigade as Urusov 2."),
    ("au-ru-urusov-2", "Urusov 2", "ru", "inf", "X", 4, 4, 10, 26, "al_col1", None, None,
     "Moscow and Kiev Grenadiers."),
    ("au-ru-arty-1", "1st Col", "ru", "arty", "", 3, 3, 12, 26, "al_col1", None, None,
     "Two 12-pounder batteries."),
    # 2nd Column — Langeron
    ("au-ru-olsufiev", "Olsufiev", "ru", "inf", "X", 6, 4, 10, 22, "al_col2", None, None,
     "Langeron, east of Sokolnitz."),
    ("au-ru-kamensky-s", "Kamensky", "ru", "inf", "X", 5, 4, 12, 23, "al_col2", None, None,
     "Sergei Kamensky."),
    ("au-ru-arty-2", "2nd Col", "ru", "arty", "", 2, 3, 11, 23, "al_col2", None, None,
     "Battalion weight."),
    # 3rd Column — Przybyszewski
    ("au-ru-muller", "Muller", "ru", "inf", "X", 4, 4, 12, 19, "al_col3", None, None,
     "Przybyszewski, on the southwest slope."),
    ("au-ru-selekhov", "Selekhov", "ru", "inf", "X", 4, 4, 13, 20, "al_col3", None, None,
     "Narva is in this counter only."),
    ("au-ru-arty-3", "3rd Col", "ru", "arty", "", 2, 3, 12, 20, "al_col3", None, None,
     "Battalion weight."),
    # 4th Column — Miloradovich & Kolowrat (on the Pratzen)
    ("au-ru-vodniansky", "Vodniansky", "ru", "inf", "X", 5, 4, 16, 17, "al_col4", None, None,
     "On Pratzen village. Miloradovich."),
    ("au-at-rottermund", "Rottermund", "at", "inf", "X", 5, 4, 16, 19, "al_col4", None, None,
     "On the Pratzen crest."),
    ("au-at-jurczik", "Jurczik", "at", "inf", "X", 4, 4, 15, 19, "al_col4", None, None,
     "On the Pratzen crest."),
    ("au-ru-arty-4", "4th Col", "ru", "arty", "", 4, 3, 15, 20, "al_col4", None, None,
     "On Pratzen summit."),
    # 5th Column — Liechtenstein cavalry
    ("au-at-hohenlohe", "Hohenlohe", "at", "cav", "X", 2, 5, 19, 12, "al_col5", None, None,
     "Austrian cuirassiers."),
    ("au-ru-uvarov", "Uvarov", "ru", "cav", "X", 2, 5, 20, 13, "al_col5", None, None,
     "North of the Pratzen."),
    ("au-ru-gladkov", "Gladkov", "ru", "cav", "X", 2, 5, 18, 11, "al_col5", None, None,
     "Uhlans and Cossacks."),
    ("au-ru-arty-5", "5th Col", "ru", "arty", "", 3, 3, 20, 11, "al_col5", None, None,
     "Horse guns."),
    # Bagration — northern shoulder
    ("au-ru-dolgorukov", "Dolgorukov", "ru", "inf", "X", 3, 4, 18, 8, "al_bagration", None, None,
     "Jäger, forward of Blasowitz."),
    ("au-ru-kamensky-n", "Kamensky II", "ru", "inf", "X", 2, 4, 21, 8, "al_bagration", None, None,
     "Nikolay Kamensky."),
    ("au-ru-engelhardt", "Engelhardt", "ru", "inf", "X", 4, 4, 20, 9, "al_bagration", None, None,
     "On Blasowitz."),
    ("au-ru-wittgenstein", "Wittgenstein", "ru", "cav", "X", 2, 5, 19, 6, "al_bagration", None, None,
     "Hussars, north flank."),
    ("au-ru-voropaitzky", "Voropaitzky", "ru", "cav", "X", 2, 5, 21, 6, "al_bagration", None, None,
     "Cuirassiers and dragoons."),
    ("au-ru-chaplits", "Chaplits", "ru", "cav", "X", 1, 5, 24, 6, "al_bagration", None, None,
     "Cossacks, toward Holubitz."),
    ("au-ru-arty-bag", "Bagration", "ru", "arty", "", 3, 3, 22, 8, "al_bagration", None, None,
     "Horse batteries."),
    # Russian Guard — reserve behind Pratzen
    ("au-ru-gd-inf", "Gd Inf", "ru", "inf", "XX", 6, 4, 22, 16, "al_ru_guard", None, None,
     "Reserve, east of the Pratzen."),
    ("au-ru-gd-gren", "Gd Gren", "ru", "inf", "III", 3, 4, 23, 16, "al_ru_guard", None, None,
     "Leib-Grenadiers."),
    ("au-ru-gd-hvy", "Gd Hvy", "ru", "cav", "X", 3, 5, 22, 17, "al_ru_guard", None, None,
     "Chevalier Gardes and Horse Guards."),
    ("au-ru-gd-lt", "Gd Lt", "ru", "cav", "X", 2, 5, 23, 17, "al_ru_guard", None, None,
     "Guard hussars and Cossacks."),
    ("au-ru-gd-arty", "Guard", "ru", "arty", "", 4, 3, 24, 15, "al_ru_guard", None, None,
     "Toward Krzenowitz."),
]


def load_map():
    spec = importlib.util.spec_from_file_location("austerlitz_map", MAP_SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    model = module.build_model()
    raw = json.loads(CACHE.read_text(encoding="utf-8"))
    meta = module._cache_meta(model)
    if any(raw.get(key) != value for key, value in meta.items()):
        sys.exit("elevation cache does not match this grid; run generate-austerlitz-map.py first")
    elev = {int(key): float(value) for key, value in raw["elev"].items()}
    crest, slope = module.classify_relief(model, elev)
    module.wind_roads(model, elev)
    for name, (col, row) in model["places"].items():
        module.PLACES_KIND_AT[module.hex_id(col, row)] = module.PLACES[name][3]
    return module, model, elev, crest, slope


def compute_west_bank_of_goldbach(module, model) -> set[tuple[int, int]]:
    """All land hexes west of the Goldbach valley (south of Schlapanitz row 8),
    used for the Allied Brünn-Vienna line VC and bank-side setup checks."""
    # Find the rightmost Goldbach edge column per row, plus west of Menitz/Telnitz causeway
    gold_cols: dict[int, list[int]] = {}
    for col, row, direction in model["brook_chain"]:
        dc, dr = module.EVEN_Q_NEIGHBORS[col & 1][direction]
        nc, nr = col + dc, row + dr
        # The smaller-col side of a N-S Goldbach edge sits on the west bank
        west_col = min(col, nc)
        gold_cols.setdefault(row, []).append(west_col)
        gold_cols.setdefault(nr, []).append(west_col)

    ponds = set(model["pond"])
    cols, rows = model["cols"], model["rows"]
    # Flood-fill from Schlapanitz (0808) blocking ALL Goldbach edges (ignoring bridges)
    # and preventing wrapping above row 9 east of col 11.
    blocked = set()
    for col, row, direction in model["brook_chain"]:
        dc, dr = module.EVEN_Q_NEIGHBORS[col & 1][direction]
        blocked.add(frozenset(((col, row), (col + dc, row + dr))))
    # Cap northern wrap at row 8/9 east of Schlapanitz-Girzikowitz divide
    start = model["places"]["Schlapanitz"]
    seen: set[tuple[int, int]] = set()
    q = deque([start])
    while q:
        c, r = q.popleft()
        if (c, r) in seen:
            continue
        if not (1 <= c <= cols and 1 <= r <= rows):
            continue
        if (c, r) in ponds:
            continue
        # Do not wrap north of the Goldbach tip (row <= 9 and col >= 13)
        if r <= 9 and c >= 13:
            continue
        # Do not wrap around the south of Satschan pond (row >= 28 and col >= 5)
        if r >= 28 and c >= 5:
            continue
        seen.add((c, r))
        for nc, nr, _d in module.neighbors(c, r):
            if frozenset(((c, r), (nc, nr))) in blocked:
                continue
            q.append((nc, nr))
    return seen


def check(module, model, pieces, west_bank: set[tuple[int, int]]) -> None:
    errors = []
    on_map = [p for p in pieces if p[7] is not None]
    hexes = [(p[7], p[8]) for p in on_map]
    if len(hexes) != len(set(hexes)):
        errors.append("two counters share a hex")
    if sum(1 for p in on_map if p[2] == "fr") != 22:
        errors.append("French on-map count is not 22")
    if sum(1 for p in on_map if p[2] != "fr") != 35:
        errors.append("Allied on-map count is not 35")

    ponds = set(model["pond"])
    woods = set(model["woods"])
    cols, rows = model["cols"], model["rows"]

    # Verify critical village bank topology!
    for vname in ("Sokolnitz", "Sokolnitz castle", "Kobelnitz", "Puntowitz", "Schlapanitz"):
        if model["places"][vname] not in west_bank:
            errors.append(f"Village {vname} {model['places'][vname]} is NOT on west bank of Goldbach!")
    for vname in ("Telnitz", "Pheasantry", "Girzikowitz", "Pratzen", "Augezd", "Blasowitz"):
        if model["places"][vname] in west_bank:
            errors.append(f"Village {vname} {model['places'][vname]} should be on EAST bank of Goldbach!")

    for p in on_map:
        ident, _face, nation, _kind, _ech, _cs, _ma, col, row, parent_id, _et, _eh, _note = p
        if not (1 <= col <= cols and 1 <= row <= rows):
            errors.append(f"{ident} out of bounds at {col:02d}{row:02d}")
        if (col, row) in ponds or (col, row) in woods:
            errors.append(f"{ident} sits on a pond or wood hex ({col:02d}{row:02d})")
        if parent_id not in PARENTS:
            errors.append(f"{ident} has unknown parent {parent_id}")
        if ident == "au-fr-legrand-telnitz":
            if (col, row) != model["places"]["Telnitz"]:
                errors.append(f"{ident} must start in east-bank Telnitz {model['places']['Telnitz']}")
        elif parent_id in ("fr_hold", "fr_st_hilaire", "fr_vandamme") and (col, row) not in west_bank:
            errors.append(f"{ident} at {col:02d}{row:02d} must start on west bank of Goldbach")
        if parent_id in ("al_kienmayer", "al_col1", "al_col2", "al_col3", "al_col4") and (col, row) in west_bank:
            errors.append(f"{ident} at {col:02d}{row:02d} must start on east bank of Goldbach")

    if errors:
        sys.exit("setup check failed:\n" + "\n".join(errors))


def export_engine_json(module, model, elev: dict[int, float], crest: set[int], slope: set[int], west_bank: set[tuple[int, int]]) -> None:
    cols, rows = model["cols"], model["rows"]
    ponds = set(model["pond"])
    woods = set(model["woods"])
    places = model["places"]

    # Build road adjacency map from model["roads"]
    road_neighbors: dict[int, set[int]] = {}
    for _rname, ids in model["roads"].items():
        prev = None
        for hid in ids:
            if hid is None:
                prev = None
                continue
            if prev is not None and prev != hid:
                road_neighbors.setdefault(prev, set()).add(hid)
                road_neighbors.setdefault(hid, set()).add(prev)
            prev = hid

    # Place lookup by hex id
    place_by_hid: dict[int, tuple[str, str, str]] = {}
    for name, (c, r) in places.items():
        _lat, _lon, label, kind = module.PLACES[name]
        place_by_hid[module.hex_id(c, r)] = (name, label or name, kind)

    # Objective hex tags
    pratzen_village_hid = module.hex_id(*places["Pratzen"])
    pratzen_summit_hid = module.hex_id(*places["Pratzen summit"])
    santon_hid = module.hex_id(*places["Santon"])
    schlapanitz_hid = module.hex_id(*places["Schlapanitz"])
    zuran_hid = module.hex_id(*places["Zuran"])
    blasowitz_hid = module.hex_id(*places["Blasowitz"])
    holubitz_hid = module.hex_id(*places["Holubitz"])
    schlap_row = places["Schlapanitz"][1]

    objective_tags = {
        pratzen_village_hid: "pratzen",
        pratzen_summit_hid: "pratzen",
        santon_hid: "allied_obj",
        schlapanitz_hid: "allied_obj",
        zuran_hid: "allied_obj",
        blasowitz_hid: "french_obj",
        holubitz_hid: "french_obj",
    }

    # Identify hexes directly bordering the Goldbach stream (bridgehead bank hexes).
    # In v1.2, Allied infantry must break onto the DEEP west bank (columns 1-4, south of
    # Schlapanitz, excluding stream-bank hexes like Telnitz 0427) AND retain LoC back east
    # to score Brünn–Vienna line VPs (capped at +10 VP).
    goldbach_bank_cells: set[tuple[int, int]] = set()
    for bc, br, bd in model["brook_chain"]:
        dc, dr = module.EVEN_Q_NEIGHBORS[bc & 1][bd]
        goldbach_bank_cells.add((bc, br))
        goldbach_bank_cells.add((bc + dc, br + dr))

    hexes = []
    west_bank_south_ids = []
    for col in range(1, cols + 1):
        for row in range(1, rows + 1):
            hid = module.hex_id(col, row)
            r_nbs = sorted(road_neighbors.get(hid, set()))
            is_west_bank_south = (
                (col, row) in west_bank
                and (col, row) not in goldbach_bank_cells
                and col <= 4
                and row > schlap_row
                and (col, row) not in ponds
                and (col, row) not in woods
            )
            if is_west_bank_south:
                west_bank_south_ids.append(hid)

            pinfo = place_by_hid.get(hid)
            label = pinfo[1] if pinfo else None
            kind = pinfo[2] if pinfo else ""

            if (col, row) in ponds:
                terrain = "pond"
            elif (col, row) in woods:
                terrain = "woods-road" if r_nbs else "woods"
            elif kind == "park":
                terrain = "walled"
            elif kind == "hill" and pinfo and pinfo[0] == "Santon":
                terrain = "fortified"
            elif kind in ("village", "castle"):
                terrain = "building"
            elif r_nbs:
                terrain = "road"
            else:
                terrain = "clear"

            if hid in crest or kind in ("hill", "mound", "summit"):
                elevation = "crest"
            elif hid in slope:
                elevation = "shoulder"
            else:
                elevation = "low"

            entry = {
                "id": hid,
                "col": col,
                "row": row,
                "terrain": terrain,
                "elevation": elevation,
                "elevationMeters": round(elev.get(hid, 200.0), 1),
            }
            if label:
                entry["label"] = label
            if r_nbs:
                entry["roadNeighbors"] = r_nbs
            if is_west_bank_south:
                entry["westBankGoldbach"] = True
            if hid in objective_tags:
                entry["objectiveTag"] = objective_tags[hid]
            hexes.append(entry)

    # Stream edges (canonicalized, with crossing kind: bridge or ford)
    crossing_by_pair: dict[frozenset[int], tuple[str, str]] = {}
    for c, r, d, bname, bkind in model["bridges"]:
        dc, dr = module.EVEN_Q_NEIGHBORS[c & 1][d]
        pair = frozenset((module.hex_id(c, r), module.hex_id(c + dc, r + dr)))
        crossing_by_pair[pair] = (bname, bkind)

    gold_set = set(model["brook_chain"])
    stream_edges = []
    seen_pairs: set[frozenset[int]] = set()
    for c, r, d in sorted(model["brook"]):
        dc, dr = module.EVEN_Q_NEIGHBORS[c & 1][d]
        nc, nr = c + dc, r + dr
        if not (1 <= nc <= cols and 1 <= nr <= rows):
            continue
        h0 = module.hex_id(c, r)
        h1 = module.hex_id(nc, nr)
        pair = frozenset((h0, h1))
        if pair in seen_pairs:
            continue
        seen_pairs.add(pair)
        cinfo = crossing_by_pair.get(pair)
        rec = {
            "from": min(h0, h1),
            "to": max(h0, h1),
            "stream": "goldbach" if (c, r, d) in gold_set else "litava",
            "crossing": cinfo[1] if cinfo else "none",
        }
        if cinfo:
            rec["crossingName"] = cinfo[0]
        stream_edges.append(rec)

    # Parents with starting CS & cohesion thresholds
    parent_cs: dict[str, int] = {pid: 0 for pid in PARENTS}
    for p in PIECES:
        parent_cs[p[9]] += p[5]

    parents_out = []
    for pid, (pname, short_label, side, tier) in PARENTS.items():
        scs = parent_cs[pid]
        # v1.2 Grande Armée cohesion resilience: French parents resist demoralization up to
        # ceil(0.60 * startingCs) (Boulogne-camp corps/division drill); Coalition parents use ceil(0.50 * startingCs).
        threshold = math.ceil(scs * 0.6) if side == "french" else math.ceil(scs * 0.5)
        parents_out.append({
            "id": pid,
            "name": pname,
            "shortLabel": short_label,
            "side": side,
            "tier": tier,
            "startingCs": scs,
            "cohesionThreshold": threshold,
            "demoralizeVp": TIER_DEMORALIZE_VP[tier],
            "shatterVp": SHATTER_BONUS_VP,
        })

    nat_map = {"fr": "french", "at": "austrian", "ru": "russian"}
    type_map = {"inf": "infantry", "cav": "cavalry", "arty": "artillery"}
    units_out = []
    for p in PIECES:
        ident, face, nation, kind, echelon, cs, ma, col, row, parent_id, entry_turn, entry_hex, note = p
        units_out.append({
            "id": ident,
            "designation": face,
            "nationality": nat_map[nation],
            "side": "french" if nation == "fr" else "allied",
            "type": type_map[kind],
            "echelon": echelon or None,
            "parentId": parent_id,
            "combatStrength": cs,
            "movementAllowance": ma,
            "setupHex": module.hex_id(col, row) if col is not None else None,
            "entryTurn": entry_turn,
            "entryHex": entry_hex,
        })

    payload = {
        "scenarioId": "austerlitz",
        "title": "The Battle of Austerlitz (2 December 1805)",
        "rulesPackVersion": "austerlitz-v1.3",
        "hexScaleMeters": int(module.HEX_M),
        "cols": cols,
        "rows": rows,
        "turns": 10,
        "turnHours": [f"{7 + i:02d}:00" for i in range(10)],
        "objectives": {
            "pratzenVillageHex": pratzen_village_hid,
            "pratzenSummitHex": pratzen_summit_hid,
            "santonHex": santon_hid,
            "schlapanitzHex": schlapanitz_hid,
            "zuranHex": zuran_hid,
            "blasowitzHex": blasowitz_hid,
            "holubitzHex": holubitz_hid,
            "goldbachWestBankHexes": sorted(west_bank_south_ids),
            "frenchLocEdge": "west",
            "alliedLocEdges": ["north", "east"],
        },
        "victoryConfig": {
            "pratzenBothFrenchVp": 16,
            "pratzenOneFrenchVp": 6,
            "pratzenBothAlliedVp": 4,
            "westBankInfCsCapVp": 10,
            "pocketCsMultiplier": 1.5,
            "alliedIsolationParentVp": 2,
            "alliedIsolationCapVp": 12,
            "schlapanitzOrZuranAlliedVp": 8,
            "santonAlliedVp": 6,
            "blasowitzAndHolubitzFrenchVp": 6,
            "frenchDecisiveNetVp": 20,
            "frenchTacticalNetVp": 10,
            "drawMinNetVp": 1,
        },
        "parents": parents_out,
        "units": units_out,
        "hexes": hexes,
        "streamEdges": stream_edges,
    }

    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    payload["rulesHash"] = hashlib.sha256(canonical).hexdigest()

    OUT_ENGINE_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_ENGINE_JSON.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT_ENGINE_JSON} (rulesHash={payload['rulesHash'][:12]}...)")


def xml(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def counter_svg(x: float, y: float, side: float, piece: tuple) -> list[str]:
    _ident, face, nation, kind, echelon, cs, ma, _col, _row, parent_id, _et, _eh, _note = piece
    background, foreground = COLORS[nation]
    parent_short = PARENTS[parent_id][1]
    border = foreground if nation == "fr" else "#161616"
    border_w = "2.2" if nation == "fr" else "1.35"
    parts = [
        f'<rect x="{x:.1f}" y="{y:.1f}" width="{side:.1f}" height="{side:.1f}" '
        f'fill="{background}" stroke="{border}" stroke-width="{border_w}"/>'
    ]
    if echelon:
        parts.append(
            f'<text x="{x + side / 2:.1f}" y="{y + side * 0.15:.1f}" '
            f'text-anchor="middle" font-size="{side * 0.15:.1f}" font-weight="700" '
            f'fill="{foreground}" letter-spacing="0.5">{xml(echelon)}</text>'
        )
    frame_w, frame_h = side * 0.48, side * 0.27
    frame_x = x + (side - frame_w) / 2
    frame_y = y + side * 0.20
    parts.append(
        f'<rect x="{frame_x:.1f}" y="{frame_y:.1f}" width="{frame_w:.1f}" '
        f'height="{frame_h:.1f}" fill="none" stroke="{foreground}" stroke-width="1.6"/>'
    )
    if kind == "inf":
        parts.append(
            f'<line x1="{frame_x:.1f}" y1="{frame_y:.1f}" '
            f'x2="{frame_x + frame_w:.1f}" y2="{frame_y + frame_h:.1f}" '
            f'stroke="{foreground}" stroke-width="1.5"/>'
        )
        parts.append(
            f'<line x1="{frame_x:.1f}" y1="{frame_y + frame_h:.1f}" '
            f'x2="{frame_x + frame_w:.1f}" y2="{frame_y:.1f}" '
            f'stroke="{foreground}" stroke-width="1.5"/>'
        )
    elif kind == "cav":
        parts.append(
            f'<line x1="{frame_x:.1f}" y1="{frame_y + frame_h:.1f}" '
            f'x2="{frame_x + frame_w:.1f}" y2="{frame_y:.1f}" '
            f'stroke="{foreground}" stroke-width="1.6"/>'
        )
    else:
        radius = frame_h * 0.26
        parts.append(
            f'<circle cx="{frame_x + frame_w / 2:.1f}" cy="{frame_y + frame_h / 2:.1f}" '
            f'r="{radius:.1f}" fill="{foreground}"/>'
        )
    name_size = max(7.0, min(side * 0.145, (side * 0.90) / (max(len(face), 1) * 0.56)))
    parts.append(
        f'<text x="{x + side / 2:.1f}" y="{y + side * 0.62:.1f}" text-anchor="middle" '
        f'font-size="{name_size:.1f}" font-weight="700" fill="{foreground}">{xml(face)}</text>'
    )
    parts.append(
        f'<text x="{x + side / 2:.1f}" y="{y + side * 0.76:.1f}" text-anchor="middle" '
        f'font-size="{side * 0.11:.1f}" font-weight="600" fill="{foreground}" opacity="0.85">{xml(parent_short)}</text>'
    )
    factor = side * 0.19
    parts.append(
        f'<text x="{x + side * 0.08:.1f}" y="{y + side * 0.93:.1f}" text-anchor="start" '
        f'font-size="{factor:.1f}" font-weight="700" fill="{foreground}">{cs}</text>'
    )
    parts.append(
        f'<text x="{x + side * 0.92:.1f}" y="{y + side * 0.93:.1f}" text-anchor="end" '
        f'font-size="{factor:.1f}" font-weight="700" fill="{foreground}">{ma}</text>'
    )
    return parts


def render(module, model, crest: set[int], slope: set[int]) -> str:
    module.HEX_SIZE = DRAW_SIZE
    module.PAD_X = PAD_X
    module.PAD_TOP = PAD_TOP
    cols, rows = model["cols"], model["rows"]
    map_right = PAD_X + DRAW_SIZE * 1.5 * (cols - 1) + DRAW_SIZE * 2
    map_bottom = PAD_TOP + DRAW_SIZE * math.sqrt(3) * (rows + 0.5) + DRAW_SIZE
    width = int(map_right + 36)
    height = int(map_bottom + 240)
    side = DRAW_SIZE * 1.08

    pond = set(model["pond"])
    woods = set(model["woods"])
    occupied = {(p[7], p[8]) for p in PIECES if p[7] is not None}

    parts: list[str] = []
    parts.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}" '
        f'font-family="DejaVu Sans, Liberation Sans, sans-serif">'
    )
    parts.append(f'<rect width="{width}" height="{height}" fill="#f7f1e6"/>')
    parts.append(
        '<text x="16" y="28" font-size="22" font-weight="700" fill="#2a241c">'
        "Austerlitz — 07:00, 2 December 1805 (400 m/hex, v1.1)</text>"
    )
    parts.append(
        '<text x="16" y="48" font-size="13" fill="#3a342c">'
        "31×34 playable grid. One counter per hex. Strength lower-left, movement lower-right. "
        "Parent formation below unit name. North at top.</text>"
    )
    parts.append(
        '<text x="16" y="66" font-size="12" fill="#5c564c">'
        "Reinforcements enter at 0127 (Friant, 08:00) and 0108 (Bernadotte, 09:00). "
        "French white on blue; Austrian black on yellow; Russian white on green.</text>"
    )

    parts.append('<g id="hexes">')
    for col in range(1, cols + 1):
        for row in range(1, rows + 1):
            cx, cy = module.hex_center(col, row)
            hid = module.hex_id(col, row)
            kind = module.PLACES_KIND_AT.get(hid, "")
            if (col, row) in pond:
                fill = "#9ebfd4"
            elif kind == "park":
                fill = "#c5d2a4"
            elif (col, row) in woods:
                fill = "#7eae72"
            elif hid in crest or kind in ("hill", "mound", "summit"):
                fill = "#e4d7a8"
            elif hid in slope:
                fill = "#efe4c4"
            else:
                fill = "#f7f1e6"
            parts.append(
                f'<path d="{module.path_hex(cx, cy)}" fill="{fill}" '
                f'stroke="#9a907f" stroke-width="0.8"/>'
            )
    parts.append("</g>")

    parts.append(
        '<g id="roads" fill="none" stroke="#8a5a2b" stroke-width="4.0" '
        'stroke-linecap="round" stroke-linejoin="round" opacity="0.9">'
    )
    pinned = module._pinned_hexes(model)
    for name, ids in model["roads"].items():
        run: list[int] = []
        def flush(road_name: str = name) -> None:
            if len(run) >= 2:
                phase = (sum(ord(ch) for ch in road_name) % 9) * 0.55
                path, _bad = module._road_curve(run, pinned, phase)
                if path:
                    parts.append(f'<path d="{path}"/>')
            run.clear()
        for hid in ids:
            if hid is None:
                flush()
                continue
            run.append(hid)
        flush()
    parts.append("</g>")

    parts.append('<g id="brook" stroke="#2a6fbf" stroke-width="5.2" stroke-linecap="round" fill="none">')
    for col, row, direction in model["brook"]:
        cx, cy = module.hex_center(col, row)
        (x1, y1), (x2, y2) = module.edge_endpoints(cx, cy, direction)
        parts.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}"/>')
    parts.append("</g>")

    parts.append('<g id="bridges">')
    for col, row, direction, _name, kind in model["bridges"]:
        cx, cy = module.hex_center(col, row)
        mx, my = module.edge_midpoint(cx, cy, direction)
        if kind == "ford":
            parts.append(
                f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="9.0" fill="#fde68a" '
                f'stroke="#92400e" stroke-width="1.8"/>'
            )
            parts.append(
                f'<text x="{mx:.1f}" y="{my + 3.8:.1f}" text-anchor="middle" '
                f'font-size="11" font-weight="800" fill="#78350f">F</text>'
            )
        else:
            parts.append(
                f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="7.5" fill="#ffffff" '
                f'stroke="#1a1a1a" stroke-width="1.6"/>'
            )
    parts.append("</g>")

    parts.append('<g id="places">')
    for name, (col, row) in model["places"].items():
        label = module.PLACES[name][2]
        if not label:
            continue
        cx, cy = module.hex_center(col, row)
        if (col, row) in occupied:
            parts.append(
                f'<text x="{cx:.1f}" y="{cy - side / 2 - 3:.1f}" text-anchor="middle" '
                f'font-size="11" font-weight="700" fill="#2a241c" '
                f'stroke="#f7f1e6" stroke-width="2.5" paint-order="stroke">{xml(label)}</text>'
            )
        else:
            parts.append(
                f'<text x="{cx:.1f}" y="{cy + 6:.1f}" text-anchor="middle" '
                f'font-size="13" font-weight="700" fill="#2a241c">{xml(label)}</text>'
            )
    parts.append("</g>")

    parts.append('<g id="counters">')
    for piece in PIECES:
        col, row = piece[7], piece[8]
        if col is None:
            continue
        cx, cy = module.hex_center(col, row)
        parts.extend(counter_svg(cx - side / 2, cy - side / 2, side, piece))
    parts.append("</g>")

    for row, hour, caption in ((8, "09:00", "Bernadotte (0108)"), (27, "08:00", "Friant (0127)")):
        _cx, cy = module.hex_center(1, row)
        parts.append(
            f'<text x="10" y="{cy - 4:.1f}" font-size="12" font-weight="700" fill="#1B4F9C">{hour}</text>'
        )
        parts.append(
            f'<text x="10" y="{cy + 12:.1f}" font-size="10" fill="#1B4F9C">{caption}</text>'
        )

    tray_y = map_bottom + 14
    parts.append(
        f'<rect x="12" y="{tray_y:.1f}" width="{width - 24}" height="200" '
        f'fill="#fffaf2" stroke="#6a645c"/>'
    )
    parts.append(
        f'<text x="24" y="{tray_y + 20:.1f}" font-size="14" font-weight="700" fill="#2a241c">'
        "Reinforcements (enter on named hex)</text>"
    )
    groups = (
        ("Turn 2 (08:00), hex 0127 — Raygern-Telnitz road", ["au-fr-friant", "au-fr-bourcier", "au-fr-arty-iii"]),
        ("Turn 3 (09:00), hex 0108 — Brünn-Schlapanitz road", ["au-fr-rivaud", "au-fr-drouet", "au-fr-arty-i"]),
    )
    by_id = {p[0]: p for p in PIECES}
    cursor = 24
    for caption, idents in groups:
        parts.append(
            f'<text x="{cursor}" y="{tray_y + 40:.1f}" font-size="11" fill="#3a342c">{xml(caption)}</text>'
        )
        for index, ident in enumerate(idents):
            parts.extend(counter_svg(cursor + index * (side + 10), tray_y + 48, side, by_id[ident]))
        cursor += 3 * (side + 10) + 40
    parts.append("</svg>")
    return "\n".join(parts)


def write_table(path: Path) -> None:
    lines = [
        "# generated setup — do not edit",
        "07:00. 400 m isotropic hex (31x34). Regenerated by scripts/generate-austerlitz-setup.py.",
        "",
        "## On the sheet",
    ]
    for p in PIECES:
        ident, face, nation, kind, echelon, cs, ma, col, row, parent_id, _et, _eh, note = p
        if col is None:
            continue
        lines.append(
            f"- {ident} {col:02d}{row:02d} {face} ({PARENTS[parent_id][1]}) {nation} {kind} "
            f"{echelon or '-'} CS {cs} MA {ma}. {note}"
        )
    lines.append("")
    lines.append("## Enter later")
    for p in PIECES:
        ident, face, _nation, _kind, _ech, cs, ma, col, _row, parent_id, et, eh, note = p
        if col is not None:
            continue
        lines.append(
            f"- {ident} {face} ({PARENTS[parent_id][1]}) Turn {et} @ {eh:04d} CS {cs} MA {ma}. {note}"
        )
    lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    module, model, elev, crest, slope = load_map()
    west_bank = compute_west_bank_of_goldbach(module, model)
    check(module, model, PIECES, west_bank)
    OUT_SVG.write_text(render(module, model, crest, slope), encoding="utf-8")
    write_table(OUT_TXT)
    export_engine_json(module, model, elev, crest, slope, west_bank)
    on_map = sum(1 for p in PIECES if p[7] is not None)
    print(f"wrote {OUT_SVG} ({on_map} on the sheet)")
    print(f"wrote {OUT_TXT}")


if __name__ == "__main__":
    main()
