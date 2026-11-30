# Phase 04 — Balanced `austerlitz-v1.2` Rules & Top-5 Post-Move Board Verification (`expectimax-v4`)

**Rules Pack:** `austerlitz-v1.2` (hash `c10a132926a524f1…`) · `morningFogHold = true`  
**Experiment:** Following the Phase 03 VP component audit (which surfaced an automatic `+15.8` Allied west-bank gift and French single-counter shatter fragility), we released **`austerlitz-v1.2`** (deep west-bank columns `1–4` with LoC requirement capped at `+10 VP`; Pratzen `+16/+6`, `1.5×` Southern Pocket, `+2 VP` per isolated Allied parent-turn capped at `+12`; French Grande Armée `ceil(0.60 × startingCs)` cohesion resilience). We then upgraded search to **`expectimax-v4`** (`moveEvalWeight`: Top-5 exact post-move `evaluateBoardState` verification + Turn 5+ LoC pocket check) and ran parallel archive RSI on `austerlitz-v1.2` against the frozen Phase 00 + Phase 02 + Phase 03 archive (`16` workers, `18` candidates/gen, `24` train / `72` paired holdout seeds).

**Promoted Champions (`austerlitz-v1.2`):**
- **French Champion:** `fr-p4-gen0-expectimax-v4` (`moveEvalWeight = 0.45`, warm-started from `fr-p3c-g7-c7`; outperformed `fr-p3c-g7-c7` directly against `al-p4-g1-c12` on 200 unseen seeds: `47.0% / 5.5% / 47.5%` vs `40.5% / 5.5% / 54.0%`).
- **Allied Champion:** `al-p4-g1-c12` (promoted on 72-seed holdout; statistically beat both frozen Phase 02 Allied `p = 0.0099` and frozen Phase 03 Allied `p = 0.0315` on 200 unseen seeds).

---

## 1. Locked 200-Seed Unseen Validation (`70000..78159`, `austerlitz-v1.2`)

| French Policy | Allied Policy | F / D / A | French Win (95% Wilson) | Mean Net VP | Pocket CS / W-Bank Inf CS |
|---|---|---:|---:|---:|---:|
| **`fr-p4-gen0-expectimax-v4`** | `greedy-ev` | 94 / 21 / 85 | 47.0% [40.2%, 53.9%] | **+8.1 ± 36.1** | 0.07 / 0.0 |
| **`fr-p4-gen0-expectimax-v4`** | `tactical-v0-al` | 130 / 16 / 54 | **65.0%** [58.2%, 71.3%] | **+23.0 ± 41.8** | 0.02 / 21.3 |
| **`fr-p4-gen0-expectimax-v4`** | `al-p2-al-gen1-c1` *(Frozen P2)* | 79 / 17 / 104 | 39.5% [33.0%, 46.4%] | −7.2 ± 50.0 | 0.00 / 20.1 |
| `greedy-ev` | **`al-p4-g1-c12`** | 1 / 2 / 197 | 0.5% (**98.5% AL**) | **−58.1 ± 21.3** | 0.00 / 24.4 |
| `tactical-v0-fr` | **`al-p4-g1-c12`** | 47 / 13 / 140 | 23.5% (**70.0% AL**) | −32.3 ± 51.5 | 0.00 / 19.9 |
| `fr-p2-expectimax-v2` *(Frozen P2)* | **`al-p4-g1-c12`** | 52 / 16 / 132 | 26.0% (**66.0% AL**) | **−27.6 ± 51.2** | 0.00 / 20.4 |
| `fr-p3c-g7-c7` *(Frozen P3)* | **`al-p4-g1-c12`** | 81 / 11 / 108 | 40.5% (**54.0% AL**) | −8.1 ± 48.2 | — |
| **`fr-p4-gen0-expectimax-v4`** | **`al-p4-g1-c12`** | 94 / 11 / 95 | **47.0% / 5.5% D / 47.5% AL** | **−4.7 ± 53.3** | 0.03 / 20.4 |

### Paired McNemar Tests on 200 Unseen Seeds (`austerlitz-v1.2`)
- **Allied `al-p4-g1-c12` vs. Frozen Phase 02 Allied (against `fr-p2`):** win rate **`53.0% → 66.0%`** (**`+13.0 pp`**), Net VP `−11.3 → −27.6`, **`b = 60, c = 34, p = 0.00992`**.
- **Allied `al-p4-g1-c12` vs. Frozen Phase 03 Allied (against `fr-p3c-g7-c7`):** win rate **`44.0% → 54.0%`** (**`+10.0 pp`**), Net VP `−1.3 → −8.1`, **`b = 49, c = 29, p = 0.0315`**.
- **Champion vs. Champion Balance:** **`47.0% FR / 5.5% Draw / 47.5% AL`** (`Net VP = −4.7`) — a knife-edge balanced battle between our two strongest evolved players.

---

## 2. Diagnostic 100-Game Historical Progression Audit (`austerlitz-v1.2`)

Full report: [`historical-audit-austerlitz-v1.2.md`](historical-audit-austerlitz-v1.2.md) *(diagnostic only — never in RSI fitness)*.
- **6/6 Structural Checks PASS.**
- **Goldbach Defense:** Turn 1 deep west-bank Allied inf **`0.0` CS**, Turn 2 **`6.0` CS**; Legrand Turn 1 survival **`78.0%`**.
- **Pratzen Curve:** `0%` T1–T2 (Morning Fog Hold) → `91%` within 2 hexes at 09:00 → `100%` within 2 hexes & `51%` village at 10:00 → **`78%` village / `64%` summit / `90%` 4th Col demoralized** by 16:00.
- **Encirclement & Balance:** **`35.0%`** LoC isolation (`42` events), **`49.0%`** FR near Augezd by 16:00, **`23.0%`** Bagration intact, evenly balanced sectors **North `26.9%` / Center `45.6%` / South `27.5%`** (`64.5` combats/game).

---

## 3. Curated UI-Loadable `austerlitz-v1.2` Replays (`replays/`)
- **[`replays/best-french-decisive.json`](replays/best-french-decisive.json)** — Seed `76437` · `french_decisive` · **`Net VP = +122`** (558 actions)
- **[`replays/best-allied-strategic.json`](replays/best-allied-strategic.json)** — Seed `73608` · `allied_strategic` · **`Net VP = −130`** (507 actions)
- **[`replays/strongest-southern-pocket.json`](replays/strongest-southern-pocket.json)** — Seed `75330` · `french_tactical` · **`Net VP = +10`**, **`6 CS` Pocketed at 16:00** (559 actions)
- **[`replays/closest-tactical-duel.json`](replays/closest-tactical-duel.json)** — Seed `71148` · `draw` · **`Net VP = +5`** (589 actions)
- **[`replays/champions-seed-1805.json`](replays/champions-seed-1805.json)** — Canonical seed `1805` duel
