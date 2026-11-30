# Phase 05 — Multi-Unit Joint Movement-to-Combat Lookahead (`expectimax-v5`)

**Rules Pack:** `austerlitz-v1.2` (hash `c10a132926a524f1…`) · `morningFogHold = true`  
**Experiment:** Replaced Phase 04's single-unit greedy movement loop with **`expectimax-v5`**, introducing three general search/evaluation upgrades (all gated behind new optional weights so frozen Phase 02, Phase 03, and Phase 04 archive opponents remain 100% behaviorally identical):
1. **Joint Movement-to-Combat Beam Planning (`jointPlanWeight`):** At the start of each Movement Phase, generates 4 role-ordered coordinated phase plans (`balanced`, `assault`, `caution`, `cordon` — staging artillery, objective/bridgehead anchors, assault clusters with active follow-up targeting, cavalry flankers, and Guard/Reserve last), evaluates every complete plan via a fast deterministic **2-ply Movement → Expected Combat** rollout (`evaluatePostMovementWithCombat`, using `@napoleonic/engine`'s exact `getRemainingObligations`, `previewAttack`, and 1/6–6/6 `CRT_1979` expectations), and runs a **1-pass coordinate refinement** pulling up to 4 units out of bad mandatory combats or lethal Guard exposure.
2. **Enriched Combat-Phase Pre-Ranking & Multi-Attack Ordering (`combatOrderWeight`):** Expands Top-K expectimax (`topK = 8`) with objective-capture, retreat-trapped (`Dr → De`), and parent-breaking priority in pre-ranking, plus a multi-attack ordering synergy bonus that resolves parent-demoralizing blows first to unlock the `+1` column shift for subsequent attacks against that parent in the same phase.
3. **General Unscreened Objective Guard & Guard Shatter Avoidance (`objGuardWeight`):** Penalizes leaving friendly-controlled VP objectives (Santon, Schlapanitz, Zuran, Pratzen, Blasowitz, Holubitz) unoccupied and unscreened when enemy maneuver units are within reach, protects Guard/Reserve formations from shattering, and strengthens late-game Southern Pocket closing once Pratzen is taken.

We ran **8 alternating generations** of 16-worker Parallel Archive RSI (`18` candidates/gen, `24` train / `72` paired holdout seeds, `19.8 min` wall time) against the full frozen archive (Phase 00 baselines + Frozen Phase 02 + Frozen Phase 03 + Frozen Phase 04 + promoted Phase 05 checkpoints), achieving **14/16 promotions**.

**Promoted Champions (`austerlitz-v1.2`):**
- **French Champion:** `fr-p5-g8-c13`
- **Allied Champion:** `al-p5-g8-c11`

---

## 1. Locked 200-Seed Unseen Validation (`70000..78159`, `austerlitz-v1.2`)

| French Policy | Allied Policy | F / D / A | French Win (95% Wilson) | Allied Win (95% Wilson) | Mean Net VP | Pocket CS / W-Bank Inf CS |
|---|---|---:|---:|---:|---:|---:|
| **`fr-p5-g8-c13`** | `greedy-ev` | 148 / 12 / 40 | **74.0%** [67.5%, 79.6%] | 20.0% [15.0%, 26.1%] | **+33.2 ± 35.7** | 0.04 / 0.0 |
| **`fr-p5-g8-c13`** | `tactical-v0-al` | 147 / 14 / 39 | **73.5%** [67.0%, 79.1%] | 19.5% [14.6%, 25.5%] | **+32.9 ± 44.0** | 0.04 / 22.9 |
| **`fr-p5-g8-c13`** | `al-p2-al-gen1-c1` *(Frozen P2)* | 116 / 14 / 70 | **58.0%** [51.1%, 64.6%] | 35.0% [28.7%, 41.8%] | **+18.1 ± 50.4** | 0.00 / 18.8 |
| **`fr-p5-g8-c13`** | `al-p3-al-p3c-g8-c9` *(Frozen P3)* | 111 / 7 / 82 | **55.5%** [48.6%, 62.2%] | 41.0% [34.4%, 47.9%] | **+10.7 ± 50.8** | 0.02 / 19.5 |
| **`fr-p5-g8-c13`** | `al-p4-g1-c12` *(Frozen P4)* | 97 / 9 / 94 | **48.5%** [41.7%, 55.4%] | 47.0% [40.2%, 53.9%] | **+1.6 ± 52.5** | 0.06 / 20.1 |
| `fr-p4-gen0-expectimax-v4` *(P4)* | `al-p4-g1-c12` *(P4 baseline)* | 80 / 16 / 104 | 40.0% [33.5%, 46.9%] | 52.0% [45.1%, 58.8%] | −9.9 ± 53.8 | 0.00 / 20.5 |
| `greedy-ev` | **`al-p5-g8-c11`** | 0 / 2 / 198 | 0.0% [0.0%, 1.9%] | **99.0%** [96.4%, 99.7%] | **−52.2 ± 18.7** | 0.00 / 25.8 |
| `tactical-v0-fr` | **`al-p5-g8-c11`** | 41 / 6 / 153 | 20.5% [15.5%, 26.6%] | **76.5%** [70.2%, 81.8%] | **−49.0 ± 57.7** | 0.00 / 22.3 |
| `fr-p2-expectimax-v2` *(Frozen P2)* | **`al-p5-g8-c11`** | 63 / 13 / 124 | 31.5% [25.5%, 38.2%] | **62.0%** [55.1%, 68.4%] | **−20.6 ± 56.1** | 0.00 / 20.0 |
| `fr-p3-fr-p3c-g7-c7` *(Frozen P3)* | **`al-p5-g8-c11`** | 74 / 15 / 111 | 37.0% [30.6%, 43.9%] | **55.5%** [48.6%, 62.2%] | **−16.8 ± 51.5** | 0.03 / 18.6 |
| `fr-p4-gen0-expectimax-v4` *(Frozen P4)* | **`al-p5-g8-c11`** | 69 / 14 / 117 | 34.5% [28.3%, 41.3%] | **58.5%** [51.6%, 65.1%] | **−18.4 ± 48.9** | 0.05 / 20.9 |
| **`fr-p5-g8-c13`** | **`al-p5-g8-c11`** | 92 / 11 / 97 | **46.0%** [39.2%, 52.9%] | **48.5%** [41.7%, 55.4%] | **−0.3 ± 51.0** | 0.03 / 21.2 |

### Head-to-Head Gains vs. Phase 04 (200 Unseen Seeds)
- **French `fr-p5-g8-c13` vs. Phase 04 French:**
  - Against `greedy-ev`: **`47.0% → 74.0%`** (**`+27.0 pp`**, Net VP `+8.1 → +33.2`)
  - Against `tactical-v0`: **`65.0% → 73.5%`** (**`+8.5 pp`**, Net VP `+23.0 → +32.9`)
  - Against Frozen Phase 02 Allied: **`39.5% → 58.0%`** (**`+18.5 pp`**, Net VP `−7.2 → +18.1`)
  - Against Frozen Phase 04 Allied: **`40.0% → 48.5%`** (**`+8.5 pp`**, Net VP `−9.9 → +1.6`, McNemar `b = 55, c = 38, p = 0.097`)
- **Allied `al-p5-g8-c11` vs. Phase 04 Allied:**
  - Against `tactical-v0`: **`70.0% → 76.5%`** (**`+6.5 pp`**, Net VP `−32.3 → −49.0`)
  - Against Frozen Phase 04 French: **`52.0% → 58.5%`** (**`+6.5 pp`**, Net VP `−9.9 → −18.4`, McNemar `b = 57, c = 44, p = 0.232`)
- **Champion vs. Champion Balance:** **`46.0% FR / 5.5% Draw / 48.5% AL`** with **`Mean Net VP = −0.3 ± 51.0`** — essentially dead-even across 200 unseen seeds.

---

## 2. Diagnostic 100-Game Historical Progression Audit (`austerlitz-v1.2`)

Full report: [`historical-audit-austerlitz-v1.2.md`](historical-audit-austerlitz-v1.2.md) *(diagnostic only — never in RSI fitness)*.
- **6/6 Structural Checks PASS.**
- **Early-Game Discipline:** Turn 1 Legrand survival jumped to **`87%`** (up from `78%` in Phase 04); Turn 2 deep west-bank Allied infantry held to **`3.2` CS** (down from `6.0` CS); Turn 1–2 French eliminated CS (`5.8 / 9.4`) beat Allied casualties (`5.5 / 12.4`), eliminating the northern cavalry overextension spike.
- **Pratzen Curve:** `0%` T1–T2 (Morning Fog Hold) → `90%` within 2 hexes at 09:00 → `99%` within 2 hexes & `35%` village at 10:00 → **`69%` village / `59%` summit / `80%` 4th Col demoralized** by 16:00.
- **Three-Sector Engagement:** **North `39%` / Center `40%` / South `21%`** (`66.1` combats/game), with **`18%`** LoC isolation (`21` events) and **`32%`** FR near Augezd by 16:00.

---

## 3. Curated UI-Loadable `austerlitz-v1.2` Replays (`replays/`)
- **[`replays/best-french-decisive.json`](replays/best-french-decisive.json)** — Seed `70574` · `french_decisive` · **`Net VP = +92`** (508 actions)
- **[`replays/best-allied-strategic.json`](replays/best-allied-strategic.json)** — Seed `74592` · `allied_strategic` · **`Net VP = −114`** (489 actions)
- **[`replays/strongest-southern-pocket.json`](replays/strongest-southern-pocket.json)** — Seed `73690` · `french_decisive` · **`Net VP = +62`**, **`6 CS` Pocketed at 16:00** (522 actions)
- **[`replays/closest-tactical-duel.json`](replays/closest-tactical-duel.json)** — Seed `70287` · `draw` · **`Net VP = +6`** (490 actions)
- **[`replays/champions-seed-1805.json`](replays/champions-seed-1805.json)** — Canonical seed `1805` duel
