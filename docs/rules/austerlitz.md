# The Battle of Austerlitz — Canonical Rules (`austerlitz-v1.4`)

**Rules Pack:** `austerlitz-v1.4`
**Battle:** 2 December 1805 · 10 hourly turns (07:00–16:00)
**Map:** 31 × 34 flat-top even-q hex grid · **400 m/hex isotropic scale** · one unit per hex (no stacking)
**Companion files:** [`../scenarios/austerlitz/map.svg`](../scenarios/austerlitz/map.svg) · [`../scenarios/austerlitz/setup.svg`](../scenarios/austerlitz/setup.svg) · [`../scenarios/austerlitz/oob-counters.md`](../scenarios/austerlitz/oob-counters.md) · [`../../packages/engine/src/scenarios/austerlitz/data.json`](../../packages/engine/src/scenarios/austerlitz/data.json)

---

## 1. Scale Basis & Design Rationale

*Napoleon at Waterloo* (SPI, 1979) used a 23 × 17 grid at an estimated 260 m/hex for Waterloo's unusually compact 6.0 × 4.4 km battlefield (~40,000 combatants/km). Austerlitz spanned ~11.2 × 13.5 km (~13,000 combatants/km). Rescaling Austerlitz to an **isotropic 400 m/hex** (31 × 34 playable clip, 1,054 hexes) while retaining **one unit per hex (no stacking)** and NaW's movement allowances (`Inf 4`, `Cav 5`, `Gd Lt 6`, `Arty 3`) rests on four historical and technical foundations:

1. **Historical formation frontages (no stacking required):** A deployed French infantry division (6,000–8,000 men, 8–10 battalions in two lines with skirmishers and intervals) occupied ~800–1,200 m of front; a Russo-Austrian brigade (4,000–5,500 men) occupied ~500–800 m. At 400 m/hex, one hex is still narrower than a deployed division and matches a two-line brigade cleanly — closer to physical formation footprints than 260 m/hex, and matching SPI's original 1973 *Austerlitz* (~400–450 m/hex, no stacking). Corps artillery parks support from 1–2 hexes behind via bombardment rather than stacking with infantry.
2. **1-hour tactical march rates:** At 400 m/hex, `MA = 4` represents **~1.6 km/hour** for formed infantry maneuvering off-road across frozen/muddy December fields (matching historical tactical movement rates), while roads negate uphill penalties so Soult's divisions can climb from Puntowitz (`1113`) to Pratzen (`1617`, 7 hexes) in ~2 turns (~1.5–2 hours), and Napoleon's Guard (`0906`) can reach the Pratzen in ~3–4 turns. At 260 m/hex with `MA = 4`, infantry crawled at ~1.0 km/hour and could not execute historical mid-battle transfers within 10 turns.
3. **Artillery ranges:** Range 2 at 400 m/hex equals **~800 m**, matching historical Gribeauval 8-pdr and 12-pdr effective roundshot range; Crest range 3 equals **~1,200 m**, matching commanding elevated battery fire from the Santon and Pratzen heights.
4. **Isotropic geometry & RSI tractability:** Using true flat-top hex spacing (`DX = 400·√3/2 ≈ 346.4 m`, `DY = 400.0 m`) removes the ~15% diagonal aspect distortion of naive equal-step gridding, while shrinking the playable grid from 2,332 to 1,054 hexes (~55% reduction) keeps legal-move enumeration and spatial encoding tight for both human play and RSI search.

---

## 2. Sequence of Play & Turn Clock

The battle lasts **10 Game Turns** (Turn 1 = `07:00` through Turn 10 = `16:00`). Each turn has four phases in order:

1. **French Start-of-Turn Cohesion Check** (automatic): Check Line of Communication (LoC) for each French parent formation on the map; apply isolation strain if cut off.
2. **French Movement Phase**: Move French units and bring in eligible French reinforcements.
3. **French Combat Phase**: Resolve mandatory and optional French attacks and bombardments.
4. **Allied Start-of-Turn Cohesion Check** (automatic): Check LoC for each Allied parent formation; apply isolation strain if cut off.
5. **Allied Movement Phase**: Move Allied units.
6. **Allied Combat Phase**: Resolve mandatory and optional Allied attacks and bombardments.

The game ends after the Allied Combat Phase of Turn 10 (`16:00`), when final Victory Points and Campaign Outcome are evaluated.

---

## 3. Units, Reinforcements & Stacking

- **63 units total**: 28 French (98 CS: 22 on-map at 07:00 = 78 CS; 6 reinforcements = 20 CS) and 35 Allied (110 CS, all on-map at 07:00). *(Legrand's 7 CS division is split into its two historical 07:00 garrisons: `Legrand` 4-4 at west-bank Sokolnitz `0724` and `3e/Tir.` 3-4 at east-bank Telnitz `0627`, sharing the `fr_hold` parent.)*
- **No stacking**: Friendly units may move *through* friendly-occupied hexes, but each hex must contain **at most one unit** at the end of Movement and after every combat retreat/advance. Units may never enter enemy-occupied hexes.
- **Reinforcements** (French only):
  - **Turn 2 (`08:00`), hex `0127`** (Raygern–Telnitz road): `Friant` (3-4), `Bourcier` (1-5), `III Arty` (2-3).
  - **Turn 3 (`09:00`), hex `0108`** (Brünn–Schlapanitz road): `Rivaud` (6-4), `Drouet` (5-4), `I Arty` (3-3).
  - Entry costs **1 MP** for the entry hex; remaining MP may be spent immediately. Multiple units may enter through the same entry hex one at a time in the same phase. A reinforcement may not enter into an enemy-occupied hex or an enemy ZOC, and may be delayed to a later French Movement Phase.
- **No map exits**: Units may not leave the map; a combat retreat forced off-map eliminates the unit.

---

## 4. Terrain, Streams, Elevation & Movement

### 4.1 Movement Point Costs

| Terrain / Transition | Movement Cost | Special Rules |
|---|---:|---|
| Clear, Road, Building, Walled (Pheasantry), Fortified (Santon) | **1 MP** | Normal entry. |
| **Uphill transition** (`Low → Shoulder` or `Shoulder → Crest`) | **+1 MP** (2 MP total) | **Negated if entering along a connected Road hexside** (costs 1 MP). Level or downhill movement always costs 1 MP. |
| Woods-road (`woods-road`) | **1 MP** | May be entered and exited **only across a connected road hexside** (including retreat & advance). |
| Closed woods (`woods`), Pond (`pond`) | **Impassable** | Never entered. Blocks artillery bombardment LOS if adjacent to both gun and target. |
| Stream hexside (Goldbach / Litava) | **Impassable** | May only be crossed at a marked **Bridge** or **Ford / Causeway**. The Litava has no crossings. |
| **Bridge** (white dot on map) | **1 MP** (all arms) | Full crossing for infantry, cavalry, artillery, retreat, advance, ZOC, and LoC (`1209–1309` Girzikowitz, `1113–1213` Puntowitz, `0723–0823` Sokolnitz castle, `0527–0627` Telnitz). |
| **Ford / Causeway** (amber `F` on map) | **2 MP** (Inf/Cav); **Impassable to Artillery** | Constricted pond-dike crossing (`0917–1017` Kobelnitz). Infantry and cavalry may move (`2 MP`), retreat, advance, exert ZOC, and fight melee across it; artillery cannot move, retreat, advance, or exert ZOC across it (artillery not in enemy ZOC may bombard at range 1 across it). Transmits LoC. |

### 4.2 Zones of Control (ZOC)
- Every unit exerts a ZOC into all adjacent passable hexes (not `pond` or `woods`) **except** across an impassable stream hexside — and **artillery does not exert ZOC across a ford** (bridges transmit ZOC for all arms; fords transmit ZOC for infantry and cavalry only; impassable stream edges block ZOC for all arms).
- Entering an enemy ZOC **immediately ends** the unit's movement for that phase.
- A unit starting its Movement Phase in an enemy ZOC **cannot move** during the Movement Phase (it can only leave via combat retreat or advance).

### 4.3 Morning Fog Hold *(Optional Realism Rule — Enabled by Default for AI Training)*
- At `07:00`, Soult's IV Corps assault echelon lay hidden in the dense Goldbach valley mist awaiting Napoleon's order to launch the Pratzen assault once the Allied left had descended.
- When `morningFogHold` is enabled (the default for AI training and recommended for human play), **`St-Hilaire` (`au-fr-sthilaire`), `Vandamme` (`au-fr-vandamme`), and `IV Arty` (`au-fr-arty-iv`) cannot move during Turn 1 (`07:00`)**. They release automatically at the start of **Turn 2 (`08:00`)**. *(Players may toggle this rule off on the game launcher for open-start play.)*

---

## 5. Combat, Elevation & Bombardment

### 5.1 Mandatory Combat & Attack Formation
- Follows SPI *Napoleon at Waterloo* rules: at the start of the Combat Phase, every phasing unit in an enemy ZOC must attack, and every enemy unit with a phasing unit in its ZOC must be attacked.
- **No melee across impassable streams:** Adjacent units separated by an impassable stream hexside are **not in contact**, exert no ZOC across it, and **may not** conduct melee attacks across it. (Artillery **may** bombard across stream hexsides.)
- Each unit may attack at most once per Combat Phase; each enemy unit may be attacked at most once. Multi-defender attacks require every adjacent attacker to be adjacent to every defender.

### 5.2 Defense Strength & Terrain Multipliers
Compute Base Defense Strength per defending unit:
- **Building** (village/castle), **Woods-road**, **Walled** (Pheasantry `0821`), or **Fortified** (Santon `1503`): **×2** that defending unit's printed CS.
- **Clear / Road / Open Crest / Open Shoulder**: **×1** printed CS.
- *(Height does NOT multiply defense strength — preventing ×4 super-stacking in hillside villages like Pratzen `1617`. Instead, height applies a clean column shift below.)*

### 5.3 Artillery Bombardment
- Artillery **not in an enemy ZOC** may bombard alone (single target hex) or join a combined attack (adjacent attackers + bombarding artillery; in multi-defender combined attacks, artillery need only reach one defending hex).
- **Range:**
  - From **Low** or **Shoulder** ground: **distance 2** (or **distance 1** directly across an impassable stream hexside, or across a ford when not in enemy ZOC).
  - From a **Crest** hex: **distance 2 or 3** (commanding elevated fire; also **distance 1** directly across an impassable stream hexside, or across a ford when not in enemy ZOC).
  - *(Across bridges, open land hexsides, or a ford occupied by enemy infantry/cavalry, adjacent units are in enemy ZOC and fight as melee rather than bombardment.)*
- **Line of Sight:** Blocked if any hex along the shortest path between gun and target (for range 2: any hex adjacent to both; for range 3: any intermediate hex on a shortest path) is a `woods`, `woods-road`, or `pond` hex. Units, buildings, streams, and elevation do not block bombardment.
- Bombarding artillery is immune to `Ae`, `Ar`, and `Ee` losses, may not advance, and may voluntarily retreat 1 hex after `Ae`, `Ar`, or `Ee`.

### 5.4 Odds Calculation & Column Shifts
1. Compute `Attack Strength / Defense Strength`, rounded **down** in favor of the defender to the base CRT column (`1-5` through `6-1`).
2. Attacker may optionally declare a voluntary column reduction prior to shifts/roll.
3. Apply cumulative **Column Shifts** (clamped to `[1-5, 6-1]`):
   - **Defending Uphill (−1 column):** Applied if **every adjacent attacking unit** is at a strictly lower elevation band than **every defending unit** (`low < shoulder < crest`). *(A pure bombardment without adjacent attackers does not trigger the uphill shift.)*
   - **Demoralized Attacker (−1 column):** Applied if **≥50% of the attacking force's printed CS** belongs to demoralized parent formation(s).
   - **Demoralized Defender (+1 column):** Applied if **≥50% of the defending force's printed CS** belongs to demoralized parent formation(s).

### 5.5 Combat Results Table (1979 SPI Table)

| Die \ Odds | 1-5 | 1-4 | 1-3 | 1-2 | 1-1 | 2-1 | 3-1 | 4-1 | 5-1 | 6-1 |
|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| **1** | Ae | Ar | Dr | Dr | De | De | De | De | De | De |
| **2** | Ae | Ae | Ar | Dr | Dr | Dr | De | De | De | De |
| **3** | Ae | Ae | Ae | Ar | Dr | Dr | Dr | De | De | De |
| **4** | Ae | Ae | Ae | Ar | Dr | Dr | Dr | De | De | De |
| **5** | Ae | Ae | Ae | Ae | Ar | Ar | Ee | Ee | Ee | De |
| **6** | Ae | Ae | Ae | Ae | Ar | Ar | Ee | Ee | Ee | De |

Retreat, friendly displacement chains, exchange (`Ee` uses *printed* CS), and optional 1-hex advance after combat follow NaW rules, with one addition: **units belonging to a demoralized parent formation may not advance after combat.**

---

## 6. Echelon-Level Demoralization (Formation Cohesion)

There is **no army-wide demoralization**. Instead, the rules engine tracks **Formation Cohesion** for all **16 Parent Formations** (8 French, 8 Allied):

### 6.1 Parent Formations

| French Parent | CS | Threshold (`0.60×`) | Tier | Allied Parent | CS | Threshold (`0.50×`) | Tier |
|---|---:|---:|---|---|---:|---:|---|
| V Corps (Lannes) | 15 | 9 | Major | Advance Guard (Kienmayer) | 9 | 5 | Minor |
| Cavalry Reserve (Murat) | 14 | 9 | Major | 1st Column (Dokhturov) | 16 | 8 | Major |
| Imperial Guard & Oudinot | 22 | 14 | Guard | 2nd Column (Langeron) | 13 | 7 | Major |
| Saint-Hilaire + IV Arty | 10 | 6 | Major | 3rd Column (Przybyszewski) | 10 | 5 | Minor |
| Vandamme | 8 | 5 | Minor | 4th Column (Kolowrat/Miloradovich) | 18 | 9 | Major |
| Goldbach Wing (Legrand) | 9 | 6 | Minor | 5th Column (Liechtenstein) | 9 | 5 | Minor |
| III Corps Relief (Friant) | 6 | 4 | Minor | Advance Guard (Bagration) | 17 | 9 | Major |
| I Corps (Bernadotte) | 14 | 9 | Major | Russian Imperial Guard | 18 | 9 | Guard |

*(Saint-Hilaire and Vandamme are split into separate parents so Saint-Hilaire's historical crisis on the Pratzeberg does not automatically demoralize Vandamme. In `v1.2`, French **Grande Armée** formations use a `ceil(0.60 × startingCs)` demoralization threshold reflecting their Boulogne-camp tactical drill and permanent corps staffs, while Coalition parents use `ceil(0.50 × startingCs)`.)*

### 6.2 Strain Accumulation & Triggers
Each parent accumulates **Formation Strain** tracked by the engine:
1. **Unit Eliminated:** `+printed CS` of the eliminated unit.
2. **Combat Retreat (`Ar` or `Dr`):** `+1` strain for units of printed CS `1–5`; `+2` strain for large divisions of printed CS `≥ 6`. *(Represents straggling and loss of tactical order even without whole-counter destruction.)*
3. **Isolation (Start of Friendly Turn):** `+2` strain if **no surviving on-map unit** of that parent can trace a **Line of Communication (LoC)** to a friendly map edge (**West edge** col `1` for French; **North edge** row `1` or **East edge** col `31` for Allied).
   - **LoC Tracing Rule:** A valid LoC is a contiguous path of passable hexes (respecting bridges, ponds, and woods-road sides) free of enemy units and free of **unoccupied** enemy ZOCs. A **friendly-occupied road hex** negates enemy ZOC for LoC tracing, giving roads real operational value as supply/communication arteries.

A parent becomes **Demoralized** (permanently for the remainder of the day) once `strain ≥ cohesionThreshold` **AND** at least one non-artillery unit of that parent has either been eliminated or suffered strain (artillery loss alone cannot flip an untouched maneuver body).

A parent becomes **Shattered** when `eliminatedCs ≥ ceil(0.75 × startingCs)` or all of its non-artillery units are eliminated/pocketed.

---

## 7. Campaign Victory Conditions (Evaluated at 16:00)

Victory is measured by `Net VP = French VP − Allied VP` at the end of Turn 10 (`16:00`), reflecting both battlefield destruction and the December 1805 strategic campaign stakes (Archduke Charles marching north, Prussia poised to intervene, Napoleon's fragile Brünn–Vienna supply line):

### 7.1 Victory Point Breakdown

| Category | French VP | Allied VP |
|---|---|---|
| **Eliminated Enemy Strength** | `+1 VP` per eliminated Allied CS | `+1 VP` per eliminated French CS |
| **Enemy Parent Demoralized** | `+4` (Minor) / `+6` (Major) / `+10` (Guard) | `+4` (Minor) / `+6` (Major) / `+10` (Reserve) |
| **Enemy Parent Shattered** | `+4 VP` bonus per shattered parent | `+4 VP` bonus per shattered parent |
| **Pratzen Heights** (`1617` village & `1520` summit)* | **`+16 VP`** (both) or **`+6 VP`** (one) | `+4 VP` (both) |
| **Brünn–Vienna Line** (Supplied, undemoralized Allied inf on **deep west bank cols 1–4**, south of Schlapanitz)* | — | `+1 VP` per CS (**cap `+10 VP`**) |
| **Brünn Road Severed** (undemoralized Allied unit on Schlapanitz `0808` or Zuran `1005`) | — | `+8 VP` |
| **Northern Anchor** (Santon `1503` vs. Blasowitz `2009` + Holubitz `2606`) | `+6 VP` if French control **both** Blasowitz & Holubitz | `+6 VP` if Allies control Santon |
| **Southern Pocket** (Allied units without LoC to North/East edge at 16:00) | **`+1.5 VP`** per pocketed Allied CS (rounded down; *also counted toward end-of-day parent demoralization/shatter!*) | — |
| **Allied Operational Isolation** (Allied parent isolated at start of an Allied turn) | **`+2 VP`** per isolated Allied parent-turn (**cap `+12 VP`**) | — |

*\*Objective hex control belongs to the side currently occupying the hex (or last to occupy it with an undemoralized unit; initial control at 07:00 is Allied for Pratzen, Blasowitz, Holubitz and French for Santon, Schlapanitz, Zuran). For the Brünn–Vienna Line (`v1.2+`), only columns `1–4` south of Schlapanitz (excluding Goldbach stream-bank hexes) score, and the scoring Allied infantry unit must trace a valid Line of Communication back to an Allied map edge.*

### 7.2 Campaign Outcome Tiers (Napoleon's Burden of Proof)
- **French Decisive Victory (Peace of Pressburg):** `Net VP ≥ +20` **and** French Reserve is not Shattered **and** Allies do not hold Schlapanitz/Zuran.
- **French Tactical Victory (Won the field, campaign open):** `Net VP` from `+10` to `+19` (or `≥ +20` with Reserve shattered or Brünn road cut).
- **Draw / Contested Campaign:** `Net VP` from `+1` to `+9`.
- **Allied Strategic Victory:** `Net VP ≤ 0` (Allies hold the field, bleed Napoleon, or sever his Vienna line; Archduke Charles & Prussia decide the campaign).
