# Phase 03 — 2-Ply Opponent-Threat Movement, Combined-Arms Polish & Parallel Archive RSI (`austerlitz-v1.1`)

**Rules Pack:** `austerlitz-v1.1` (hash `4111eb03a4fb0c89…`) · `morningFogHold = true`  
**Total Compute:** 16-worker Node `worker_threads` pool (`SimWorkerPool`, verified bit-for-bit deterministic vs. single-threaded `runBatch`) · **~25,000+ full 10-turn Austerlitz games** across Stages 1–5 (~2 hours wall-clock).  
**Final Promoted Champions:**
- **French Champion:** `fr-p3c-g7-c7` (9 total promotions across Stage 3 + Stage 4 + Stage 4b)
- **Allied Champion:** `al-p3c-g8-c9` (14 total promotions across Stage 3 + Stage 4 + Stage 4b)

---

## 1. Five-Stage Experimental Trajectory

### Stage 1 — Parallel Pool & `expectimax-v3` Architecture
- Built [`SimWorkerPool`](../../packages/sim/src/parallel/pool.ts) (16 workers, ~15 full 10-turn games/sec on 20-thread CPU, verified bit-for-bit identical across 5 seeds in [`sim.test.ts`](../../packages/sim/src/__tests__/sim.test.ts)).
- Upgraded [`expectimax-search.ts`](../../packages/sim/src/policies/expectimax-search.ts) to **`expectimax-v3`** using `@napoleonic/engine` queries exclusively:
  - **2-Ply Opponent Counterattack Threat Map (`threatAvoidWeight`):** Calls `computeReachableHexes` + `canArtilleryBombardHex` once per Movement Phase (cached by turn/phase/seed/rngState) to estimate next-turn enemy counterattack exposure against each unit's defensive terrain, elevation, open flanks, and parent tier (`Guard`/`Reserve` = `1.67×`).
  - **Retreat-Exit Trapping (`retreatCutWeight`) & Flank Guard (`flankGuardWeight`):** Rewards moves that cut enemy safe retreat exits (converting `Dr` into instant retreat-elimination) and maintain adjacent friendly flank coverage.
- Upgraded [`evolver.ts`](../../packages/rsi/src/evolver.ts) to a **top-4 elite pool with arithmetic crossover, top-2 finalist paired holdout gating, automatic mutation annealing, and periodic checkpoints** against the frozen opponent archive (Phase 00 baselines + frozen Phase 02 Champions `fr-p2-expectimax-v2` / `al-p2-al-gen1-c1` + promoted Phase 03 checkpoints).

### Stage 2 — 100-Seed Diagnostic Baseline & Structural Fix
- Initial `expectimax-v3` cut Turn 1–3 French casualties nearly in half (`21.4 → 12.1` CS) and lifted Pratzen village capture at 10:00 (`45% → 87.5%`), **but** penalizing absolute `dstHex` threat (without subtracting `curHex` risk) and counting distant 3–5 MP enemy units made both sides overly timid (`49.4` vs `61.5` combats/game).
- Fixing threat scoring to **comparative risk delta (`curRisk − dstRisk`) over true 1–2 MP immediate threats** plus **unmoved friendly follow-up support (`potentialFollowupCs`)** to break combined-attack deadlocks immediately lifted un-evolved `FR v3` vs Frozen Phase 02 Allied from **`23.0% → 40.0%`** (`-27.4 → -9.1` Net VP, paired McNemar **`b=29, c=12, p=0.0125`**) before Stage 3 even began.

### Stage 3 — Deep Parallel Archive RSI (`stage3-results.json`)
- Ran 12 alternating generations (`18` candidates/gen, `24` train / `72` paired holdout seeds, auto-annealed `0.25 → 0.125` after Gen 10, checkpoints at Gen 5 & Gen 10) in `22.1 min`.
- Promoted `fr-p3-g4-c13` and `al-p3-g6-c4`, balancing Champion-vs-Champion on 100 seeds from `23% / 4% / 73%` (`-27.4`) in Phase 02 to `40% / 7% / 53%` (`-13.9`).

### Stage 4 & 4b — Failure-Mode Analysis & Combined-Arms Polish (`stage4-polish-results.json`, `stage4b-polish-results.json`)
- Forensic inspection of the 3 worst French losses vs `al-p3-g6-c4` (and losses vs `greedy-ev`) revealed one shared failure mode across all 6 games: `ST-HIL`, `VANDAM`, and `RESERVE` all shattered on mandatory **`1-3` / `1-2` uphill suicide attacks** from Low ground (`1517`/`1616`) into Pratzen village (`1617`, `shoulder + building = 10 def CS`).
- Added a single principled evolvable parameter **`combinedArmsGateWeight`** (default `0` on legacy Phase 02 / Stage 3 weights so frozen archive opponents remain 100% behaviorally unchanged): checks exact net mandatory-combat column (including artillery bombardment & uphill shift), rewards flanking onto same-elevation Shoulder/Crest hexes (`1518`/`1717`), prioritizes artillery bombardment positions on doubled-defense strongpoints, and penalizes mandatory `1-3` / `1-2` suicide contacts.
- Ran 16 generations of warm-started polish (`Stage 4`: 8 gens × `64` holdout seeds; `Stage 4b`: 8 gens × `80` holdout seeds, `mutation = 0.18`) freezing prior champions inside the archive, yielding **`fr-p3c-g7-c7`** and **`al-p3c-g8-c9`**.

---

## 2. Locked Final Validation on 200 Completely Unseen Seeds (`70000..78159`)

All 200 seeds (`70000 + 41*i`) were disjoint from training (`20000+`), holdout (`40000+`), and development benchmark (`1000+`) blocks.

| French Policy | Allied Policy | F / D / A | French Win (95% Wilson) | Mean Net VP | Pocket CS / W-Bank Inf CS |
|---|---|---:|---:|---:|---:|
| **`fr-p3c-g7-c7`** | `greedy-ev` | 76 / 20 / 104 | 38.0% [31.6%, 44.9%] | **+2.3 ± 33.1** | 0.00 / 0.0 |
| **`fr-p3c-g7-c7`** | `tactical-v0-al` | 87 / 17 / 96 | 43.5% [36.8%, 50.4%] | −1.7 ± 46.1 | 0.04 / 22.6 |
| **`fr-p3c-g7-c7`** | `al-p2-al-gen1-c1` *(Frozen P2)* | 68 / 14 / 118 | **34.0%** [27.8%, 40.8%] | **−14.5 ± 49.0** | 0.00 / 23.3 |
| `greedy-ev` | **`al-p3c-g8-c9`** | 0 / 0 / 200 | 0.0% (**100.0% AL**) | **−68.5 ± 20.1** | 0.00 / 27.5 |
| `tactical-v0-fr` | **`al-p3c-g8-c9`** | 46 / 7 / 147 | 23.0% (**73.5% AL**) | −44.7 ± 56.3 | 0.00 / 21.5 |
| `fr-p2-expectimax-v2` *(Frozen P2)* | **`al-p3c-g8-c9`** | 21 / 14 / 165 | 10.5% (**82.5% AL**) | **−47.1 ± 50.7** | 0.00 / 24.0 |
| `fr-p2-expectimax-v2` *(Frozen P2)* | `al-p2-al-gen1-c1` *(Frozen P2)* | 37 / 7 / 156 | 18.5% [13.7%, 24.5%] | −42.6 ± 52.5 | 0.03 / 23.6 |
| **`fr-p3c-g7-c7`** | **`al-p3c-g8-c9`** | 35 / 19 / 146 | 17.5% / 9.5% D / 73.0% AL | −33.4 ± 46.1 | 0.02 / 24.3 |

### Paired McNemar Tests vs. Frozen Phase 02 Mirror (`n = 200` Unseen Seeds)
- **French gain (`fr-p3c-g7-c7` vs. Frozen P2 AL):** win rate **`18.5% → 34.0%`** (**`+15.5 pp`**), Mean Net VP **`−42.6 → −14.5`** (**`+28.1 Net VP`**), paired McNemar **`b = 53, c = 22, p = 0.00053`** *(highly statistically significant, `p < 0.001`)*.
- **Allied gain (`al-p3c-g8-c9` vs. Frozen P2 FR):** Allied win rate **`78.0% → 82.5%`** (**`+4.5 pp`**), Mean Net VP **`−42.6 → −47.1`** (**`+4.5` Allied Net VP**), paired McNemar `b = 34, c = 25, p = 0.298`.

---

## 3. Diagnostic Historical Progression Audit (`n = 100` Unseen Games)

Full report: [`historical-audit-austerlitz-v1.1.md`](historical-audit-austerlitz-v1.1.md) *(strictly diagnostic — never used in RSI fitness)*.
- **6/6 Structural Checks PASS.**
- **Turn 1 Goldbach Holding:** Legrand survives 07:00 in **`85.0%`** of games; Turn 1 west-bank Allied infantry held to **`1.5` CS** (Turn 2 **`11.5` CS**).
- **Pratzen Assault Curve:** `0%` at 07:00–08:00 (Morning Fog Hold) → `74%` within 2 hexes at 09:00 → `100%` within 2 hexes & `48%` village at 10:00 → **`72%` village / `60%` summit** & **`85%` 4th Column demoralized** by 16:00.
- **Operational Encirclement:** LoC isolation jumped from `5%` (Phase 02) to **`43.0%` of games (`55` events)**, with French reaching within 2 hexes of Augezd by 16:00 in **`42.0%`** of games.
- **Sector Balance:** North `27.6%` / Center `48.6%` / South `23.8%` (`59.5` combats/game).

---

## 4. Curated UI-Loadable Replays (`replays/`)

Load any file directly via the **Load Replay JSON** control in `/play`:
- **[`replays/best-french-decisive.json`](replays/best-french-decisive.json)** — Seed `72255` · `french_decisive` · **`Net VP = +74`** (504 actions)
- **[`replays/best-allied-strategic.json`](replays/best-allied-strategic.json)** — Seed `77995` · `allied_strategic` · **`Net VP = −142`** (587 actions)
- **[`replays/strongest-southern-pocket.json`](replays/strongest-southern-pocket.json)** — Seed `74469` · `draw` · **`Net VP = +2`**, **`4 CS` Pocketed at 16:00** (476 actions)
- **[`replays/closest-tactical-duel.json`](replays/closest-tactical-duel.json)** — Seed `70164` · `draw` · **`Net VP = +5`** (513 actions)
- **[`replays/champions-seed-1805.json`](replays/champions-seed-1805.json)** — Canonical seed `1805` duel
