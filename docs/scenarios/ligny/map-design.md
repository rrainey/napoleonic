# Ligny — Map Design (first pass, for review)

**Status:** First-pass design for review. Hex-ID placements are approximate to ±1–2 hexes; expect refinement once the SVG is compared against a georeferenced Ferraris or IGN sheet.
**Companion files:** [`map.svg`](map.svg) (rendered for review), [`oob-counters.md`](oob-counters.md), [`../oob-ligny.md`](../oob-ligny.md) (historical OOB).

## 1. Scale and geometry

- **Hex scale:** 260 m/hex — matches NaW (23 cols × 17 rows ≈ 6.0 × 4.4 km of Waterloo battlefield).
- **Hex geometry:** flat-top, even-q offset — identical to NaW so the engine, hex utilities, and unit-counter layer transfer without change.
- **Direction indices:** `0 N · 1 NE · 2 SE · 3 S · 4 SW · 5 NW` (same as NaW).

## 2. Historical battlespace

| Bound | Feature | Approx. distance from Fleurus |
|---|---|---|
| N (Prussian rear) | Point du Jour crossroads, Brye plateau | 3.5 km N |
| S (French rear) | Fleurus town + windmill | 0 km (French base) |
| W (Prussian right) | Wagnelée village + Bois de Wagnelée | 3.5 km NW |
| E (Prussian left) | Balâtre, Boignée, Tongrenelle | 6.5 km NE |
| Late-arrival W | d'Erlon's I Corps march via Frasnes | off-map, 6 km further W |
| Late-arrival NE | Bülow's IV Corps march via Gembloux | off-map, 12 km further NE |

**Core battlefield extent:** ~8 km west–east × 5 km north–south.

## 3. Recommended physical map / playable clip

- **Physical map extents:** **34 cols × 24 rows** (~8.8 × 6.3 km).
- **Playable clip:** **cols 3–32, rows 3–22** = 30 × 20 hexes (~7.8 × 5.2 km). Off-clip hexes carry map margin, entry arrows, and terrain trailing off; they are not stackable but are used to compute entry hex-side ports.
- **Bigger than NaW's 23×17** but same aspect ratio; the extra ~1.5 km on the east side accommodates Thielemann's III Corps line east of Sombreffe.

## 4. Feature placement

Hex IDs use NaW convention `col*100 + row`. All placements below are *first-pass* — expect ±1–2 hex refinement.

### 4.1 Villages (terrain = `building`, defender-doubled)

| Hex | Name | Notes |
|---|---|---|
| 0612 | Wagnelée | Extreme Prussian right; Steinmetz (1st Bde/I) anchor |
| 0812 | Saint-Amand-la-Haye | Vandamme's first-blood objective |
| 1013 | Saint-Amand | Six-hour village fight; changed hands ~4× |
| 1213 | La Haye (Ligny) | *Not* the Waterloo La Haye. Prussian anchor between St-Amand and Ligny |
| 1514 | Ligny (church half) | Main village; Gérard's IV Corps sector |
| 1614 | Ligny (château half) | Second village hex, stone-walled château + old wall |
| 1814 | Mont-Potriaux | Small hamlet east of Ligny; a ford crossing |
| 2114 | Tongrinne | Thielemann's front |
| 2313 | Sombreffe | Namur-road hub, road crossing over Orneau brook |
| 2516 | Boignée | Thielemann's left |
| 2716 | Balâtre | Extreme Prussian left; Thielemann anchor |
| 1211 | Brye | Prussian second-line village on the north plateau |
| 1311 | Bussy windmill | High-ground observation, Blücher's HQ |
| 2411 | Point du Jour | Prussian NE rear crossroads (retreat pivot) |
| 1418 | Fleurus (village) | French base; Napoleon's staff |
| 1518 | Fleurus château | Adjacent building hex |
| 1617 | Fleurus windmill | Napoleon's forward observation post |

### 4.2 Woods (terrain = `woods` / `woods-road`)

| Hex | Name |
|---|---|
| 0511 | Bois de Wagnelée |
| 0611 | (edge extension) |
| 1114 | Bois de la Haye (copse SE of Saint-Amand) |
| 1520 | Bois du Loup fringe (south edge, French rear) |
| 1620 | (Bois du Loup fringe) |

### 4.3 Elevated terrain (Prussian plateau)

The ground north of the brook rises 20–40 m in a broad ridge from Brye to Point du Jour. Not modelled as a separate terrain type in NaW's system, but flagged here for scenario special rules — consider a "high ground" attribute on the following hexes granting +1 defender combat strength or artillery observation range:

- 1010, 1110, 1210, 1211, 1311, 1411, 1511, 1611, 1711, 1811, 1911, 2011, 2111, 2211, 2311, 2411

### 4.4 Ligny brook (hex-side feature, impassable except at bridges)

The brook runs west→east along the S edges of the "brook row" and bends south slightly at Ligny before continuing east-northeast to join the Orneau north of Boignée. **Every brook segment sits on a hex-side, never inside a hex.**

Schematic trace (S = "south edge of", SE = "southeast edge of"):

| Segment | Hex-side |
|---|---|
| Wagnelée reach | S of 0612 · S of 0712 |
| Saint-Amand-la-Haye reach | S of 0812 · SE of 0812 (into 0913) · S of 0913 |
| Saint-Amand reach | S of 1013 · S of 1113 |
| La Haye reach | S of 1213 · SE of 1213 (into 1314) · S of 1314 |
| Ligny reach | S of 1414 · S of 1514 · S of 1614 · SE of 1614 (into 1715) |
| Mont-Potriaux reach | S of 1814 · SE of 1814 (into 1915) · S of 1915 |
| Tongrinne reach | S of 2014 · S of 2114 · S of 2214 |
| Sombreffe (Orneau join) | S of 2313 · SE of 2313 · S of 2414 |
| Boignée reach | S of 2515 · S of 2616 |

Trace departs the E edge north of Balâtre.

### 4.5 Bridges (hex-side crossings, single-file, defensible)

Bridge markers on the brook (each is one hex-side, crossable at 1 MP; treat as *road crossing* for line-of-communication):

| # | Location | Hex-side | Character |
|---|---|---|---|
| 1 | Wagnelée bridge | S of 0612 | Village stone bridge |
| 2 | Saint-Amand-la-Haye bridge | S of 0812 | Village stone bridge |
| 3 | Saint-Amand bridge | S of 1013 | Village stone bridge |
| 4 | La Haye bridge | S of 1213 | Village stone bridge |
| 5 | Ligny church bridge | S of 1514 | Village stone bridge (main axis of attack) |
| 6 | Ligny château bridge | S of 1614 | Second Ligny bridge |
| 7 | Mont-Potriaux ford | S of 1814 | **Ford only** — 2 MP to cross, no arty |
| 8 | Tongrinne bridge | S of 2114 | Village stone bridge |
| 9 | Sombreffe bridge | SE of 2313 | Namur-road wagon crossing (heavy-arty capable) |
| 10 | Boignée bridge | S of 2515 | Village stone bridge |

### 4.6 Roads (edge-port corridors, following NaW `roads.ts` convention)

| # | Road | Corridor (schematic) | Purpose |
|---|---|---|---|
| 1 | **Namur trunk** (E–W) | Enters W edge row 12; runs east through 0612, 0812, 1013, 1213, 1514, 1614, 1814, 2114, 2313 (Sombreffe hub); exits E edge row 13 | Prussian E-W lateral; Namur road; French must sever this |
| 2 | **Fleurus – Ligny – Brye** (S–N) | Enters S edge col 14; through 1418 (Fleurus), north via 1517, 1516, 1515, crosses brook at Ligny church bridge (S of 1514), continues via 1413, 1312, 1211 (Brye), 1210, exits N edge col 12 toward Wavre | Napoleon's main axis of attack; Prussian retreat route toward Wavre |
| 3 | **Charleroi road** (S) | S edge col 14 exit toward Charleroi | French line of supply |
| 4 | **Sombreffe – Gembloux** (NE) | From Sombreffe (2313) NE through 2412, 2511 to NE corner exit | **Bülow's approach** (Prussian variant reinforcement) |
| 5 | **Wagnelée – Frasnes** (W) | From Wagnelée (0612) W to W edge exit | **D'Erlon's approach** (French variant reinforcement) |
| 6 | **Balâtre – Namur** (SE) | From Balâtre (2716) SE to SE corner exit | Prussian III Corps retreat option toward Namur (historically not taken) |
| 7 | **Brye – Wavre** (N) | From Brye (1211) NW–N via 1110, 1010 to N-edge exit | **Prussian primary retreat exit** — the Gneisenau decision |

### 4.7 Entry hexes and off-map exits

| Purpose | Edge hexes | Notes |
|---|---|---|
| French entry (main body) | Setup deployment south of brook; no external entry required for main body | — |
| French entry (variant: d'Erlon) | 0112 (W edge) via Wagnelée road | Variable arrival turn |
| Prussian entry (main body) | Setup deployment north of brook | — |
| Prussian entry (variant: Bülow IV Corps) | 3401, 3402, 3403 (NE corner) via Gembloux road | Variable arrival turn |
| Prussian retreat exit | N-edge cols 8–16 (retreat to Wavre) | Off-map exit hex for victory-condition preservation |
| Prussian alt retreat exit | E-edge rows 14–20 (retreat to Namur) | **Alternate exit**, disfavoured by scoring |

## 5. Terrain rules deltas from NaW

The engine's terrain vocabulary needs one addition and one clarification. The rest of NaW's terrain (clear, road, woods, woods-road, building) transfers unchanged.

### 5.1 New: hex-side brook (impassable except at bridges/fords)

- Add `brook` as a hex-side attribute alongside road-port data. Movement, retreat, and advance-after-combat may not cross a brook hex-side except at a `bridge` or `ford` port.
- Bridge port: crossable at normal MP cost.
- Ford port: 2 MP to cross; artillery may not cross.
- Combat across a brook (attacker in one hex, defender across the brook) is legal only if attacker adjacent via a bridge/ford hex-side. Otherwise, cannot attack across the brook.

### 5.2 Clarify: building hexes on the brook

Village building hexes (e.g. Saint-Amand at 1013) sit on the north bank. The bridge hex-side is the S edge of the village hex. Defender-doubling in the building applies as in NaW. When the attacker crosses the bridge to enter the village hex, treat as normal combat with terrain effects.

### 5.3 Optional: Bussy ridge / Prussian plateau

If we want to model the tactical advantage of the Prussian second position, add a `high-ground` flag on the plateau hexes (§4.3) granting one of:

- (a) +1 defender CS (mild version), or
- (b) doubles artillery bombardment range from those hexes (thematic version).

Recommend deferring this to a variant rule; leave the base scenario without a plateau modifier for cleaner rules load.

## 6. Design rationale

1. **34 × 24 map, 30 × 20 clip.** Larger than NaW because Ligny's frontage is ~35% wider (7.8 km vs. 6.0 km) and the Prussian defence-in-depth needs vertical room for I Corps (front line) and II/III Corps (support). Same hex scale keeps the counter mix visually consistent with NaW and lets us reuse the Grouchy-variant counter set (see [`oob-counters.md`](oob-counters.md)).
2. **Brook on hex-sides, not in hexes.** Preserves the "one hex = one company/battalion frontage" abstraction NaW uses. The alternative (brook as a full hex of impassable marsh) would fatten the villages and warp scale.
3. **Villages on the north bank only.** Historically each village straddled the brook, but game-scale abstraction favours one hex per named locale. The bridge is the crossable hex-side S of the village hex.
4. **Ligny is two hexes.** The village was long (~700 m along the brook) with the château at the east end and the church at the west. Two adjacent building hexes captures the two distinct strongpoints and the two historical bridges.
5. **Mont-Potriaux is a ford, not a bridge.** The historical crossing here was a rough farm track through the brook, not a stone bridge; degraded crossing cost captures the delay this imposed on French units trying to flank Ligny from the east.
6. **Bülow enters NE, d'Erlon enters W.** Historical march directions. Both are optional variants; base scenario runs without either.
7. **Retreat exits are asymmetric.** Prussian primary exit is N (toward Wavre — Gneisenau's decision); Prussian alt exit is E (toward Namur — the wrong choice, disfavoured by victory scoring). This encodes the campaign-level decision that made Waterloo possible.

## 7. Open questions for review

1. Confirm 260 m/hex vs. 280 m/hex — I've picked 260 m for NaW parity. If 280 m preferred, drop map to 32 × 22.
2. Confirm Ligny as **two hexes** vs. one large hex; historical size argues for two, playability might prefer one.
3. Confirm plateau/high-ground treatment (§5.3) — base scenario without, or variant only?
4. Confirm whether we want a **hex-inside** marsh-hex representation (row of impassable clear-with-marsh) around Mont-Potriaux/Tongrenelle rather than pure hex-side brook.
5. Confirm entry-hex edges — is a **single** NE approach for Bülow enough, or do we want a 3-hex-wide entry band to allow Bülow to deploy on entry?
