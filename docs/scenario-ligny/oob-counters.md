# Ligny — Cardboard Order of Battle (NaW-scale counters)

**Status:** First-pass counter mix for review.
**Related:** [`map-design.md`](map-design.md) · [`../oob-ligny.md`](../oob-ligny.md) (historical OOB)

## 1. Design premises

1. **NaW counter granularity.** French infantry = division-level counters; Prussian infantry = brigade-level counters; cavalry = corps/division; artillery = corps pool. Combat Strength (CS) roughly ≈ manpower ÷ 1,000 for infantry, ÷ 1,500 for elite Guard; MA follows NaW conventions (Infantry 4, Cavalry 5, Guard Light Cav 6, Artillery 3).
2. **Reuse existing NaW counters where possible.** Many Ligny formations *are* the same units used in NaW's Waterloo game or its Grouchy variant pool — same regiments, same commanders, same CS values. Where a NaW counter can be reused verbatim, this doc lists it. Where a new counter is needed, `NEW` is flagged.
3. **Historical accuracy is authoritative.** The historical order of battle in [`../oob-ligny.md`](../oob-ligny.md) is the source; NaW counter labels (some of which are internally inconsistent, e.g. `fr-19-iv` labelled "19/IV" but historically 19th Div was VI Corps) are used only when they clearly correspond to the same real formation.

## 2. Shared-formation cross-reference (Ligny ↔ Waterloo)

Both battles are two days apart, same *Armée du Nord* on the French side and same *Armee des Niederrheins* on the Prussian side. Formations at both:

| Formation | At Ligny | At Waterloo | NaW counter(s) |
|---|---|---|---|
| French Imperial Guard | ✓ (breakthrough force, late) | ✓ (reserve) | `fr-gren-gd`, `fr-chas-gd`, `fr-yng-gd`, `fr-gd-hvy`, `fr-gd-lt`, `fr-guard-arty` |
| French III Corps (Vandamme) | ✓ (heavy — Saint-Amand) | ✗ (detached with Grouchy → Wavre) | Grouchy-variant `fr-8-iii-v`, `fr-10-iii-v`, `fr-11-iii-v`, `fr-arty-iii-v` |
| French IV Corps (Gérard) | ✓ (heavy — Ligny village) | ✗ (detached with Grouchy → Wavre) | Grouchy-variant `fr-12-iii-v`†, `fr-13-iv-v`, `fr-14-iv-v`, `fr-arty-iv-v` |
| French VI Corps (Lobau) | ✓ (in reserve, uncommitted) | ✓ (Plancenoit) | `fr-19-iv`†, `fr-20-iv`†, `fr-arty-vi`† |
| French I Cav Corps (Pajol) | ✓ (right flank screen) | ✗ (with Grouchy) | Grouchy-variant `fr-4c-ic-v`; `fr-5c-ic` |
| French II Cav Corps (Exelmans) | ✓ (right flank screen) | ✗ (with Grouchy) | Grouchy-variant `fr-9c-iic-v`, `fr-10c-iic-v` |
| French IV Cav Corps (Milhaud) | ✓ (partial — Guard-supporting cuirassiers) | ✓ (in full) | `fr-13c-iv`, `fr-14c-iv` |
| Prussian I Corps (Zieten) | ✓ (main defensive line) | ✓ (arrived late Waterloo afternoon) | Grouchy-variant `pr-1-i-v`, `pr-1-i-b-v`†; std `pr-cav-i-v`, `pr-arty-i-v` (partial) |
| Prussian II Corps (Pirch I) | ✓ (support line) | ✓ (partial — arrived late Waterloo) | Grouchy-variant `pr-5-ii`, `pr-6-ii-v`, `pr-7-ii-v` |
| Prussian III Corps (Thielemann) | ✓ (left flank) | ✗ (stayed at Wavre vs. Grouchy) | Grouchy-variant `pr-cav-iii-v` (partial); rest `NEW` |
| Prussian IV Corps (Bülow) | ✗ (did not arrive) | ✓ (main arriving force @ Plancenoit) | `pr-13-iv`, `pr-14-iv`, `pr-15-iv`, `pr-16-iv`, `pr-cav-iv`, `pr-arty-iv` |

† NaW label likely uses a nominal designation that doesn't quite match the historical corps number; verify CS/MA values are useful even where the label is only nominal.

**Bottom line:** ~60% of the counters Ligny needs already exist in the NaW counter set (mostly in the Grouchy-variant pool). ~40% are new.

## 3. French counter list (~63,000 men, 210 guns)

### 3.1 Imperial Guard (reserve, committed ~19:30)

| Counter ID | Designation | Type | CS | MA | NaW reuse | Setup hex |
|---|---|---|---:|---:|---|---|
| `lg-fr-gren-gd` | Gren Gd | Inf | 7 | 4 | `fr-gren-gd` | 1519 (Fleurus area) |
| `lg-fr-chas-gd` | Chas Gd | Inf | 7 | 4 | `fr-chas-gd` | 1519 |
| `lg-fr-mid-gd` | Mid Gd | Inf | 6 | 4 | NEW | 1519 |
| `lg-fr-yng-gd` | Yng Gd | Inf | 5 | 4 | `fr-yng-gd` | 1519 |
| `lg-fr-gd-hvy` | Gd Hvy | Cav | 4 | 5 | `fr-gd-hvy` | 1519 |
| `lg-fr-gd-lt` | Gd Lt | Cav | 3 | 6 | `fr-gd-lt` | 1519 |
| `lg-fr-guard-arty` | Guard | Arty | 5 | 3 | `fr-guard-arty` | 1519 |

### 3.2 III Corps — Vandamme (facing Saint-Amand)

| Counter ID | Designation | Type | CS | MA | NaW reuse | Setup hex |
|---|---|---|---:|---:|---|---|
| `lg-fr-8-iii` | 8/III (Lefol) | Inf | 5 | 4 | `fr-8-iii-v` | 0813 |
| `lg-fr-10-iii` | 10/III (Habert) | Inf | 6 | 4 | `fr-10-iii-v` | 1014 |
| `lg-fr-11-iii` | 11/III (Berthezène) | Inf | 5 | 4 | `fr-11-iii-v` | 0914 |
| `lg-fr-3c-iii` | 3C/III (Domon lt cav) | Cav | 1 | 5 | NEW (or `fr-12c-iii` value) | 0715 |
| `lg-fr-arty-iii` | III | Arty | 3 | 3 | `fr-arty-iii-v` | 0914 |

### 3.3 IV Corps — Gérard (facing Ligny)

| Counter ID | Designation | Type | CS | MA | NaW reuse | Setup hex |
|---|---|---|---:|---:|---|---|
| `lg-fr-12-iv` | 12/IV (Pêcheux) | Inf | 5 | 4 | `fr-12-iii-v` (value only) | 1515 |
| `lg-fr-13-iv` | 13/IV (Vichery) | Inf | 4 | 4 | `fr-13-iv-v` | 1615 |
| `lg-fr-14-iv` | 14/IV (Hulot) | Inf | 4 | 4 | `fr-14-iv-v` | 1715 |
| `lg-fr-iv-cav` | IV lt cav (Maurin) | Cav | 1 | 5 | NEW (small det) | 1616 |
| `lg-fr-arty-iv` | IV | Arty | 3 | 3 | `fr-arty-iv-v` | 1615 |

### 3.4 VI Corps — Lobau (reserve behind Fleurus, uncommitted historically)

Uncommitted at Ligny; on-map but with a **release restriction** — see §5.3.

| Counter ID | Designation | Type | CS | MA | NaW reuse | Setup hex |
|---|---|---|---:|---:|---|---|
| `lg-fr-19-vi` | 19/VI (Simmer) | Inf | 4 | 4 | `fr-19-iv` (value only) | 1519 |
| `lg-fr-20-vi` | 20/VI (Jeanin) | Inf | 4 | 4 | `fr-20-iv` (value only) | 1519 |
| `lg-fr-arty-vi` | VI | Arty | 2 | 3 | `fr-arty-vi` | 1519 |

### 3.5 Reserve Cavalry (right of the field)

| Counter ID | Designation | Type | CS | MA | NaW reuse | Setup hex |
|---|---|---|---:|---:|---|---|
| `lg-fr-4c-ic` | 4C/IC (Soult, Pajol) | Cav | 1 | 5 | `fr-4c-ic-v` | 2015 |
| `lg-fr-5c-ic` | 5C/IC (Subervie, Pajol) | Cav | 1 | 5 | `fr-5c-ic` | 2115 |
| `lg-fr-9c-iic` | 9C/IIC (Strolz, Exelmans) | Cav | 2 | 5 | `fr-9c-iic-v` | 2016 |
| `lg-fr-10c-iic` | 10C/IIC (Chastel, Exelmans) | Cav | 2 | 5 | `fr-10c-iic-v` | 2116 |
| `lg-fr-13c-ivc` | 13C/IVC (Wathier, Milhaud) | Cav | 1 | 5 | `fr-13c-iv` | 1518 |
| `lg-fr-14c-ivc` | 14C/IVC (Delort, Milhaud) | Cav | 1 | 5 | `fr-14c-iv` | 1517 |

### 3.6 French totals

| Type | Counters | Sum CS | Approx. men |
|---|---:|---:|---:|
| Infantry | 13 | 66 | ~45,000 |
| Cavalry | 8 | 13 | ~9,500 |
| Artillery | 5 | 16 | ~6,000 (crew + guns) |
| **Total** | **26** | **95** | **~60,000** |

Historical ~63,000 — a small under-count from folding VI Corps' third division (Teste) into the reserve pool. Acceptable for first pass.

## 4. Prussian counter list (~84,000 men, 224 guns)

### 4.1 I Corps — Zieten (front line, Saint-Amand through Ligny)

| Counter ID | Designation | Type | CS | MA | NaW reuse | Setup hex |
|---|---|---|---:|---:|---|---|
| `lg-pr-1-i` | 1/I (Steinmetz) | Inf | 6 | 4 | `pr-1-i-v` | 0812 |
| `lg-pr-2-i` | 2/I (Pirch II) | Inf | 6 | 4 | `pr-1-i-b-v` (value only; relabel) | 1012 |
| `lg-pr-3-i` | 3/I (Jagow) | Inf | 6 | 4 | NEW | 1213 |
| `lg-pr-4-i` | 4/I (Henckel) | Inf | 5 | 4 | NEW | 1414 |
| `lg-pr-cav-i` | I res cav (Röder) | Cav | 3 | 5 | `pr-cav-i-v` | 1211 |
| `lg-pr-arty-i` | I | Arty | 4 | 3 | `pr-arty-i-v` | 1311 |

### 4.2 II Corps — Pirch I (second line, east of Brye)

| Counter ID | Designation | Type | CS | MA | NaW reuse | Setup hex |
|---|---|---|---:|---:|---|---|
| `lg-pr-5-ii` | 5/II (Tippelskirch) | Inf | 5 | 4 | `pr-5-ii` | 1611 |
| `lg-pr-6-ii` | 6/II (Krafft) | Inf | 5 | 4 | `pr-6-ii-v` | 1512 |
| `lg-pr-7-ii` | 7/II (Brause) | Inf | 5 | 4 | `pr-7-ii-v` | 1711 |
| `lg-pr-8-ii` | 8/II (Langen) | Inf | 5 | 4 | NEW | 1811 |
| `lg-pr-cav-ii` | II res cav (Jürgass) | Cav | 3 | 5 | `pr-cav-ii` | 1611 |
| `lg-pr-arty-ii` | II | Arty | 4 | 3 | `pr-arty-gt3` (value only) | 1611 |

### 4.3 III Corps — Thielemann (left flank, Sombreffe to Balâtre)

| Counter ID | Designation | Type | CS | MA | NaW reuse | Setup hex |
|---|---|---|---:|---:|---|---|
| `lg-pr-9-iii` | 9/III (Borcke) | Inf | 4 | 4 | NEW | 2114 |
| `lg-pr-10-iii` | 10/III (Kämpfen) | Inf | 4 | 4 | NEW | 2213 |
| `lg-pr-11-iii` | 11/III (Luck) | Inf | 4 | 4 | NEW | 2515 |
| `lg-pr-12-iii` | 12/III (Stülpnagel) | Inf | 4 | 4 | NEW | 2716 |
| `lg-pr-cav-iii` | III res cav (Hobe) | Cav | 3 | 5 | `pr-cav-iii-v` | 2412 |
| `lg-pr-arty-iii` | III | Arty | 3 | 3 | NEW | 2313 |

### 4.4 Prussian totals

| Type | Counters | Sum CS | Approx. men |
|---|---:|---:|---:|
| Infantry | 12 | 59 | ~74,000 |
| Cavalry | 3 | 9 | ~5,000 |
| Artillery | 3 | 11 | ~4,500 (crew + guns) |
| **Total** | **18** | **79** | **~83,500** |

## 5. Late-entering units (standard and variant)

The scenario supports late-entry mechanics on both sides, following the NaW pattern of variant reinforcement pools.

### 5.1 Standard scenario — no external reinforcements

Base scenario runs with the on-map deployment above and no external arrivals. Historical replay.

### 5.2 Variant A — d'Erlon marches to Ligny (French)

Historical what-if: d'Erlon's I Corps arrives on the western map edge instead of countermarching between the two battles.

| Counter ID | Designation | Type | CS | MA | NaW reuse | Entry |
|---|---|---|---:|---:|---|---|
| `lg-fr-1-i` | 1/I (Quiot) | Inf | 5 | 4 | `fr-1-i-a` | Turn X, hex 0112 W-edge |
| `lg-fr-2-i` | 2/I (Donzelot) | Inf | 5 | 4 | `fr-2-i` | Turn X, hex 0112 |
| `lg-fr-3-i` | 3/I (Marcognet) | Inf | 4 | 4 | `fr-3-i` | Turn X, hex 0112 |
| `lg-fr-4-i` | 4/I (Durutte) | Inf | 4 | 4 | `fr-4-i` | Turn X, hex 0112 |
| `lg-fr-1c-i` | 1C/I (Jaquinot) | Cav | 2 | 5 | `fr-1c-i` | Turn X, hex 0112 |
| `lg-fr-arty-i` | I | Arty | 3 | 3 | `fr-arty-i` | Turn X, hex 0113 |

**Entry mechanic (proposal):** French player rolls 1d6 at start of each turn from turn 4; d'Erlon arrives on turn = roll + 4 (min turn 5, max turn 10). Alternate: guaranteed turn 6 if French player commits to Variant A at scenario start.

### 5.3 Variant B — Bülow reaches Ligny (Prussian)

Historical what-if: IV Corps arrives from Gembloux in the late afternoon.

| Counter ID | Designation | Type | CS | MA | NaW reuse | Entry |
|---|---|---|---:|---:|---|---|
| `lg-pr-13-iv` | 13/IV (Hake) | Inf | 4 | 4 | `pr-13-iv` | Turn Y, NE-edge |
| `lg-pr-14-iv` | 14/IV (Ryssel) | Inf | 4 | 4 | `pr-14-iv` | Turn Y, NE-edge |
| `lg-pr-15-iv` | 15/IV (Losthin) | Inf | 4 | 4 | `pr-15-iv` | Turn Y, NE-edge |
| `lg-pr-16-iv` | 16/IV (Hiller) | Inf | 4 | 4 | `pr-16-iv` | Turn Y, NE-edge |
| `lg-pr-cav-iv` | IV res cav (Prince William) | Cav | 3 | 5 | `pr-cav-iv` | Turn Y+1, NE-edge |
| `lg-pr-arty-iv` | IV | Arty | 3 | 3 | `pr-arty-iv` | Turn Y+1, NE-edge |

**Entry mechanic (proposal):** Prussian player rolls 1d6 at start of each turn from turn 8; Bülow arrives on turn = roll + 8 (min turn 9, max turn 14). Alternate: fixed turn 12 if Prussian player commits to Variant B at scenario start.

### 5.4 Variant C — Lobau released (French)

VI Corps entered a state of "held in reserve, uncommitted" — Napoleon kept it in case Wellington appeared from the west. In game terms, VI Corps counters (3.4) are on-map but cannot be moved or committed to combat until:

- (a) the French player elects to release VI Corps at start of any turn from turn 6 onward, **or**
- (b) any Prussian unit crosses the brook going south (i.e., counterattack), **or**
- (c) d'Erlon arrives (Variant A) — released automatically.

Rationale: encodes the Lobau release decision Napoleon never had to make.

### 5.5 Combined variants

Variants A/B/C are independent; any combination is allowed. Historically only C's release conditions were latent (no crossing, no d'Erlon, so Lobau stayed in reserve).

## 6. Counter mix summary

| Side | On-map | Late-entry (variants) | Total counters |
|---|---:|---:|---:|
| French | 26 | 6 (d'Erlon) | 32 |
| Prussian | 18 | 6 (Bülow) | 24 |
| **Total** | **44** | **12** | **56** |

Reusable from NaW set: **~35** (60%). New counters required: **~21** (40%).

## 7. Open questions for review

1. Ligny as one hex or two — cascading impact on counter setup for IV Corps.
2. Should Middle Guard get its own counter (Morand's division, distinct from Old/Young Guard), or fold into Old Guard Grenadiers/Chasseurs? Historical strength ~4,000, distinct from Old Guard.
3. VI Corps release mechanic (§5.4): worth the rules complexity, or drop and let VI Corps be freely committed?
4. Domon's III Cav Corps division at Ligny: separate counter or roll into III Corps light cav?
5. Should the Prussian III Corps' four brigade counters carry a "must-hold-Sombreffe-hub" special rule to force Thielemann into his historical anchor role?
6. Late-entry mechanic — d6 roll vs. fixed-turn: which better fits the RSI/AI harness's decision surface in the naw engine?
