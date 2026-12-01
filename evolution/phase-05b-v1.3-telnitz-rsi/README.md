# Phase 05b — `austerlitz-v1.3` East-Bank Telnitz & Reinforcement-March RSI

**Rules Pack:** `austerlitz-v1.3` (hash `8e2dc95016f6…`) · `morningFogHold = true`  
**Experiment:** Following the historical cartography correction moving **Telnitz** to its true 1805 **east-bank** position (`0627`, Church of St. John the Baptist / Masarykovo náměstí, bridge `0527–0627`, Kienmayer starting 2 hexes east at `0827–0927`) and fixing the `expectimax-v5` freshly-entered reinforcement march bug (`hasMoved && hex === phaseStartHex && mpSpent === 1` so Friant/Bourcier/III Arty march off `0127` on Turn 2 and Bernadotte's I Corps marches off `0108` on Turn 3), we ran **6 alternating generations** of 16-worker Parallel Archive RSI (`16` candidates/gen, `24` train / `72` paired holdout seeds, warm-started from Phase 05 champions `fr-p5-g8-c13` & `al-p5-g8-c11`) against the full frozen Phase 00–04 + Phase 05 archive.

**Promoted Champions (`austerlitz-v1.3`):**
- **French Champion:** `fr-p5b-g5-c13`
- **Allied Champion:** `al-p5b-g6-c2`

---

## 1. Locked 200-Seed Unseen Validation (`70000..78159`, `austerlitz-v1.3`)

| French Policy | Allied Policy | F / D / A | French Win (95% Wilson) | Allied Win (95% Wilson) | Mean Net VP | Pocket CS / W-Bank Inf CS |
|---|---|---:|---:|---:|---:|---:|
| **`fr-p5b-g5-c13`** | `greedy-ev` | 144 / 16 / 40 | **72.0%** [65.4%, 77.8%] | 20.0% [15.0%, 26.1%] | **+35.0 ± 39.6** | 0.04 / 0.0 |
| **`fr-p5b-g5-c13`** | `tactical-v0-al` | 161 / 6 / 33 | **80.5%** [74.5%, 85.4%] | 16.5% [12.0%, 22.3%] | **+41.8 ± 39.3** | 0.00 / 21.4 |
| **`fr-p5b-g5-c13`** | `al-p2-al-gen1-c1` *(Frozen P2)* | 126 / 4 / 70 | **63.0%** [56.1%, 69.4%] | 35.0% [28.7%, 41.8%] | **+14.8 ± 50.6** | 0.04 / 19.8 |
| **`fr-p5b-g5-c13`** | `al-p4-g1-c12` *(Frozen P4)* | 119 / 10 / 71 | **59.5%** [52.6%, 66.1%] | 35.5% [29.2%, 42.3%] | **+13.8 ± 53.9** | 0.03 / 18.6 |
| **`fr-p5b-g5-c13`** | `al-p5-g8-c11` *(Phase 05 `v1.2`)* | 118 / 12 / 70 | **59.0%** [52.1%, 65.6%] | 35.0% [28.7%, 41.8%] | **+10.7 ± 52.5** | 0.03 / 18.9 |
| `fr-p5-g8-c13` *(P5 `v1.2`)* | `al-p5-g8-c11` *(P5 `v1.2`)* | 64 / 14 / 122 | 32.0% [25.9%, 38.8%] | 61.0% [54.1%, 67.5%] | −20.3 ± 52.3 | 0.01 / 19.5 |
| `greedy-ev` | **`al-p5b-g6-c2`** | 0 / 0 / 200 | 0.0% [0.0%, 1.9%] | **100.0%** [98.1%, 100.0%] | **−52.2 ± 18.5** | 0.00 / 27.5 |
| `tactical-v0-fr` | **`al-p5b-g6-c2`** | 32 / 7 / 161 | 16.0% [11.6%, 21.7%] | **80.5%** [74.5%, 85.4%] | **−55.1 ± 54.5** | 0.00 / 23.6 |
| `fr-p2-expectimax-v2` *(Frozen P2)* | **`al-p5b-g6-c2`** | 60 / 9 / 131 | 30.0% [24.1%, 36.7%] | **65.5%** [58.7%, 71.7%] | **−29.5 ± 55.3** | 0.02 / 21.3 |
| `fr-p4-gen0-expectimax-v4` *(Frozen P4)* | **`al-p5b-g6-c2`** | 87 / 9 / 104 | 43.5% [36.8%, 50.4%] | **52.0%** [45.1%, 58.8%] | **−12.0 ± 54.3** | 0.03 / 22.1 |
| **`fr-p5b-g5-c13`** | **`al-p5b-g6-c2`** | 104 / 10 / 86 | **52.0%** [45.1%, 58.8%] | **43.0%** [36.3%, 49.9%] | **+3.5 ± 51.4** | 0.00 / 21.0 |

### Key Statistical Takeaways
- **French adaptation to `austerlitz-v1.3` (`fr-p5b-g5-c13` vs. `fr-p5-g8-c13` against `al-p5-g8-c11`):** Win rate surged **`32.0% → 59.0%`** (**`+27.0 pp`**, Net VP `−20.3 → +10.7`), **Paired McNemar `b = 78, c = 24, p < 0.000001`**!
- **Allied counter-adaptation (`al-p5b-g6-c2` vs. `al-p5-g8-c11` against `fr-p5b-g5-c13`):** Improved Allied win rate **`35.0% → 43.0%`** (`+8.0 pp`, Net VP `+10.7 → +3.5`) while achieving **`200–0` (100.0%)** vs `greedy-ev` and **`80.5%`** vs `tactical-v0`.
- **Canonical 100-seed ladder vs. Frozen Phase 02 Mirror:** Both sides gained **`+20.0 pp`** (`FR 49% → 69%`, `p = 0.0072`; `AL 47% → 67%`, `p = 0.0061`).
- **Balanced `v1.3` Mirror:** **`52.0% FR / 5.0% Draw / 43.0% AL`** (`Mean Net VP = +3.5 ± 51.4`) on 200 unseen seeds (`48.0% / 3.0% / 49.0%`, `−1.1 VP` on 100 canonical seeds).

---

## 2. Diagnostic 100-Game Historical Progression Audit (`austerlitz-v1.3`)

Full report: [`historical-audit-austerlitz-v1.3.md`](historical-audit-austerlitz-v1.3.md) *(diagnostic only — never in RSI fitness)*.
- **6/6 Structural Checks PASS.**
- **Goldbach & East-Bank Telnitz:** Turn 1 Legrand survival **`94%`**; Turn 4 Pratzen reachability **`98%`**; Turn 6 Pratzen Village **`55%`** / Summit **`24%`** / 4th Col demoralized **`51%`**.
- **Sector Balance & Encirclement:** **North `37%` / Center `41%` / South `22%`** (`67.3` combats/game), **`35%`** LoC isolation (`46` events), **`45%`** FR near Augezd by 16:00.

---

## 3. Curated UI-Loadable `austerlitz-v1.3` Replays (`replays/`)
- **[`replays/best-french-decisive.json`](replays/best-french-decisive.json)** — Seed `74592` · `french_decisive` · **`Net VP = +98`** (463 actions)
- **[`replays/best-allied-strategic.json`](replays/best-allied-strategic.json)** — Seed `76601` · `allied_strategic` · **`Net VP = −107`** (518 actions)
- **[`replays/strongest-southern-pocket.json`](replays/strongest-southern-pocket.json)** — Seed `73362` · `french_decisive` · **`Net VP = +60`**, **`2` isolation events** (536 actions)
- **[`replays/closest-tactical-duel.json`](replays/closest-tactical-duel.json)** — Seed `70779` · `draw` · **`Net VP = +5`** (508 actions)
- **[`replays/champions-seed-1805.json`](replays/champions-seed-1805.json)** — Canonical seed `1805` duel
