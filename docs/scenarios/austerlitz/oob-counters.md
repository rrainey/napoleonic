# Austerlitz — Cardboard Order of Battle (`austerlitz-v1.3`)

**Status:** Canonical `austerlitz-v1.3` counter mix (63 units: 28 French = 98 CS, 35 Allied = 110 CS; 16 Parent Formations). Rendered on [`counters.svg`](counters.svg) / [`counters-letter.pdf`](counters-letter.pdf) and deployed at 07:00 on [`setup.svg`](setup.svg) / [`setup.txt`](setup.txt). Exported into [`../../../packages/engine/src/scenarios/austerlitz/data.json`](../../../packages/engine/src/scenarios/austerlitz/data.json).

**Related:** [`../../rules/austerlitz.md`](../../rules/austerlitz.md) · [`map-design.md`](map-design.md) · [`../candidates/oob-austerlitz.md`](../candidates/oob-austerlitz.md) (earlier raw notes)

## 1. Counter Pricing & Echelon Parents

- **Movement allowances:** Infantry `4`, Cavalry `5` (French Guard Light Cav `6`), Artillery `3`.
- **Combat strengths:** Infantry ≈ men ÷ 1,000 (rounded; French & Russian Guard priced for quality); Cavalry ≈ sabres ÷ 900 (min `1`); Artillery ≈ 1 per 10 guns (corps/column parks; battalion guns folded into infantry).
- **Parent Formations (16 total):** Each counter carries its Formation Cohesion parent mark (`ST-HIL`, `VANDAM`, `4 COL`, etc.). **Saint-Hilaire (+ IV Arty)** and **Vandamme** are split into separate parents so Saint-Hilaire's historical crisis on the Pratzeberg does not demoralize Vandamme.

## 2. French Counters (28 units, 98 CS)

### 2.1 On the sheet at 07:00 (22 units, 78 CS)

| ID | Piece | Parent | Type | CS | MA | Setup Hex | Historical Notes |
|---|---|---|---|---:|---:|---|---|
| `au-fr-suchet` | Suchet | `LANNES` | Inf | 5 | 4 | `1503` | On the Santon. 17th Light, 34th, 40th, 64th, 88th Line. |
| `au-fr-caffarelli` | Caffarelli | `LANNES` | Inf | 5 | 4 | `1405` | Attached from III Corps. 13th Light, 17th, 30th, 51st, 61st Line. |
| `au-fr-trelliard` | Trelliard | `LANNES` | Cav | 2 | 5 | `1704` | V Corps light cav (9th/10th Hussars, 13th/21st Chasseurs). |
| `au-fr-arty-v` | V Arty | `LANNES` | Arty | 3 | 3 | `1304` | V Corps park (20 guns). |
| `au-fr-kellermann` | Kellermann | `MURAT` | Cav | 2 | 5 | `1606` | 2nd, 4th, 5th Hussars, 5th Chasseurs (with Murat, not double-counted in I Corps). |
| `au-fr-milhaud` | Milhaud | `MURAT` | Cav | 1 | 5 | `1407` | 16th & 22nd Chasseurs. |
| `au-fr-walther` | Walther | `MURAT` | Cav | 2 | 5 | `1206` | 2nd Dragoon Division. |
| `au-fr-beaumont` | Beaumont | `MURAT` | Cav | 2 | 5 | `1306` | 3rd Dragoon Division. |
| `au-fr-nansouty` | Nansouty | `MURAT` | Cav | 2 | 5 | `1205` | 1st Heavy Cavalry (Carabiniers, 2nd, 3rd, 9th, 12th Cuirassiers). |
| `au-fr-hautpoul` | d'Hautpoul | `MURAT` | Cav | 2 | 5 | `1305` | 2nd Heavy Cavalry (1st, 5th, 10th, 11th Cuirassiers). |
| `au-fr-arty-cav` | Cav Res | `MURAT` | Arty | 3 | 3 | `1105` | Reserve horse artillery (36 guns). |
| `au-fr-oudinot` | Oudinot | `RESERVE` | Inf | 6 | 4 | `0905` | Converged grenadiers (~5,700; Duroc in command). |
| `au-fr-gd-inf` | Gd Inf | `RESERVE` | Inf | 7 | 4 | `0906` | Foot Guard + Italian Guard grenadiers (~4,000, quality-priced). |
| `au-fr-gd-lt` | Gd Lt | `RESERVE` | Cav | 2 | 6 | `0806` | Chasseurs à cheval & Mamelukes. |
| `au-fr-gd-hvy` | Gd Hvy | `RESERVE` | Cav | 2 | 5 | `1006` | Horse Grenadiers & Gendarmerie d'élite. |
| `au-fr-gd-arty` | Guard | `RESERVE` | Arty | 5 | 3 | `0907` | Guard artillery park (24 guns). |
| `au-fr-vandamme` | Vandamme | `VANDAM` | Inf | 8 | 4 | `1109` | West of Girzikowitz; includes Varé's brigade for the day. |
| `au-fr-sthilaire` | St-Hilaire | `ST-HIL` | Inf | 6 | 4 | `1013` | West of Puntowitz; includes Morand's 10th Light. |
| `au-fr-arty-iv` | IV Arty | `ST-HIL` | Arty | 4 | 3 | `0912` | Soult's 35 guns (6 × 12-pdr reserve fought directly with St-Hilaire). |
| `au-fr-legrand` | Legrand | `HOLD` | Inf | 4 | 4 | `0724` | On Sokolnitz (west bank; ZOC covers Sokolnitz castle `0723`). Merle's brigade (26th Light, 18th/75th Line). |
| `au-fr-legrand-telnitz` | 3e/Tir. | `HOLD` | Inf | 3 | 4 | `0627` | Garrisoning east-bank Telnitz (`0627`) at 07:00 across the Telnitz bridge (`0527–0627`). 3rd Line, Tirailleurs du Pô & Corsican Tirailleurs. |
| `au-fr-margaron` | Margaron | `HOLD` | Cav | 2 | 5 | `0524` | IV Corps light cav behind Legrand. |

### 2.2 Morning Reinforcements (6 units, 20 CS)

| ID | Piece | Parent | Type | CS | MA | Entry | Historical Notes |
|---|---|---|---|---:|---:|---|---|
| `au-fr-friant` | Friant | `FRIANT` | Inf | 3 | 4 | Turn 2 (`08:00`) @ `0127` | III Corps forced march (~3,200 foot + 1st Dragoon det.); reaches Telnitz on Turn 2. |
| `au-fr-bourcier` | Bourcier | `FRIANT` | Cav | 1 | 5 | Turn 2 (`08:00`) @ `0127` | 4th Dragoon Division (~830 sabres). |
| `au-fr-arty-iii` | III Arty | `FRIANT` | Arty | 2 | 3 | Turn 2 (`08:00`) @ `0127` | 12 guns. |
| `au-fr-rivaud` | Rivaud | `BERNAD` | Inf | 6 | 4 | Turn 3 (`09:00`) @ `0108` | I Corps 1st Division (8th, 45th, 54th Line). |
| `au-fr-drouet` | Drouet | `BERNAD` | Inf | 5 | 4 | Turn 3 (`09:00`) @ `0108` | I Corps 2nd Division (27th Light, 94th, 95th Line). |
| `au-fr-arty-i` | I Arty | `BERNAD` | Arty | 3 | 3 | Turn 3 (`09:00`) @ `0108` | I Corps park (24 guns). |

*(Gudin's division and the rest of III Corps did not reach the field and are omitted.)*

## 3. Allied Counters (35 units, 110 CS — all on-map at 07:00)

| Parent | Units (CS-MA @ Setup Hex) | Total CS |
|---|---|---:|
| **Kienmayer** (`KIEN`, Austrian) | Carneville Inf `3-4 @0627`, Stutterheim Cav `1-5 @0727`, Nostitz Cav `1-5 @0827`, M. Liecht. Cav `2-5 @0826`, Kienmayer Arty `2-3 @0726` | **9** |
| **1st Col — Dokhturov** (`1 COL`) | Löwis Inf `4-4 @1025`, Urusov Inf `5-4 @1126`, Urusov 2 Inf `4-4 @1026`, 1st Col Arty `3-3 @1226` | **16** |
| **2nd Col — Langeron** (`2 COL`) | Olsufiev Inf `6-4 @1022`, Kamensky Inf `5-4 @1223`, 2nd Col Arty `2-3 @1123` | **13** |
| **3rd Col — Przybyszewski** (`3 COL`) | Muller Inf `4-4 @1219`, Selekhov Inf `4-4 @1320`, 3rd Col Arty `2-3 @1220` | **10** |
| **4th Col — Kolowrat/Miloradovich** (`4 COL`) | Vodniansky Inf `5-4 @1617`, Rottermund (AT) Inf `5-4 @1619`, Jurczik (AT) Inf `4-4 @1519`, 4th Col Arty `4-3 @1520` | **18** |
| **5th Col — Liechtenstein** (`5 COL`) | Hohenlohe (AT) Cav `2-5 @1912`, Uvarov Cav `2-5 @2013`, Gladkov Cav `2-5 @1811`, 5th Col Arty `3-3 @2011` | **9** |
| **Bagration** (`BAGR`) | Dolgorukov Inf `3-4 @1808`, Kamensky II Inf `2-4 @2108`, Engelhardt Inf `4-4 @2009`, Wittgenstein Cav `2-5 @1906`, Voropaitzky Cav `2-5 @2106`, Chaplits Cav `1-5 @2406`, Bagration Arty `3-3 @2208` | **17** |
| **Russian Guard** (`RU GD`) | Gd Inf `6-4 @2216`, Gd Gren `3-4 @2316`, Gd Hvy `3-5 @2217`, Gd Lt `2-5 @2317`, Guard Arty `4-3 @2415` | **18** |
