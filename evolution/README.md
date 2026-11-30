# AI Player Evolution Ledger

This directory records the complete, reproducible history of AI player development for **napoleonic** — starting from non-RSI hand-crafted baselines (`phase-00-baseline`) and progressing through parallel French and Allied RSI experiments.

## Ground Rules & Evaluation Discipline

1. **Pinned rules packs:** Every phase cites an exact `rulesPackVersion` and checksum (starting with `austerlitz-v1.0`). Results across different rules versions are never pooled.
2. **Locked evaluator:** Candidates are scored by `packages/sim/src/eval/` using the unmodified `@napoleonic/engine` referee. The evolver never edits engine rules or scoring code.
3. **Paired seeds & CRT variance control:** Every matchup plays paired RNG seeds so both sides experience matched die distributions where applicable, reporting exact sample sizes (`n`), win/draw/loss rates, Wilson 95% confidence intervals, mean `Net VP`, and McNemar tests against the previous sitting champion.
4. **Parallel lineages & frozen archive:** French and Allied policies evolve concurrently against a **frozen opponent archive** (Phase 00 baselines + promoted historical checkpoints) plus held-out validation seeds, preventing both strategy forgetting and asymmetric self-play collapse.

## Phase Index

| Phase | Folder | Rules Pack | Summary |
|---|---|---|---|
| **00** | [`phase-00-baseline/`](phase-00-baseline/README.md) | `austerlitz-v1.0` | Initial baseline agents (`random-legal`, `greedy-ev`, `tactical-v0`), paired-seed cross-play matrix, and rules/VP balance verification. |
| **01** | [`phase-01-expectimax-rsi/`](phase-01-expectimax-rsi/README.md) | `austerlitz-v1.0` | Chance-node CRT expectimax (`expectimax-v1`) + parallel French/Allied archive RSI. French champion (`fr-gen1-c1`) jumps from 15% to 55% win rate (+35 Net VP) vs Pratzen-camping `greedy-ev`; Allied expectimax improves to 60% vs Phase 00 French; Champion vs Champion balances at 40% / 5% / 55% (`-0.5` Net VP). |
| **02** | [`phase-02-cordon-rsi/`](phase-02-cordon-rsi/README.md) | `austerlitz-v1.1` | Re-baselined on `austerlitz-v1.1` (Kobelnitz ford, split Legrand garrisons, bridgehead-free west bank, Turn 1 Morning Fog Hold) with `expectimax-v2` (Pratzen–Augezd LoC cordon pressure, Goldbach bridgehead defense, parent cohesion brinkmanship). Turn 1 west-bank Allied inf dropped `11.1 → 1.5 CS`, French vs `greedy-ev` rose to **60% (`+28.1` Net VP)**, first non-zero end-of-game Southern Pocket (**5%**), and promoted Allied champion `al-gen1-c1` surged to **100%** vs `greedy-ev` and **75%** vs `fr-gen0-expectimax-v2` by punishing exposed Turn 1–2 French units in the north (identifying **2-ply opponent-reply threat awareness during Movement** as the key Phase 03 target). |
| **03** | [`phase-03-threat-search-rsi/`](phase-03-threat-search-rsi/README.md) | `austerlitz-v1.1` | Added 16-worker deterministic `SimWorkerPool` (~15 games/sec), `expectimax-v3` (comparative 2-ply opponent counterattack threat map, retreat-exit trapping, combined-attack follow-up & mandatory-combat suicide gate `combinedArmsGateWeight`), and elite-pool crossover RSI over 28 generations (`64–80` paired holdout seeds). On **200 unseen held-out seeds**, French champion `fr-p3c-g7-c7` jumped from **18.5% (`−42.6` Net VP) → 34.0% (`−14.5` Net VP)** vs frozen Phase 02 Allied (**McNemar `p = 0.00053`**); Allied champion `al-p3c-g8-c9` rose to **82.5% (`−47.1` Net VP)** vs frozen Phase 02 French and **100%** vs `greedy-ev`; 100-game diagnostic audit passed 6/6 checks with **43% LoC isolation** and **60% Pratzen summit capture**. |
| **04** | [`phase-04-v1.2-balanced-rsi/`](phase-04-v1.2-balanced-rsi/README.md) | `austerlitz-v1.2` | Rebalanced rules to `austerlitz-v1.2` (deep west bank cols 1–4 with LoC & `+10` cap, Pratzen `+16/+6`, `1.5×` pocket + `+2/parent` isolation VP, French Grande Armée `0.60×` cohesion) and upgraded search to `expectimax-v4` (`moveEvalWeight` Top-5 post-move exact board-state verification). On **200 unseen seeds**, promoted Allied champion `al-p4-g1-c12` beat both frozen Phase 02 (`53% → 66%`, **`p = 0.0099`**) and frozen Phase 03 Allied (`44% → 54%`, **`p = 0.0315`**), while Champion vs Champion (`fr-p4-gen0-expectimax-v4` vs `al-p4-g1-c12`) balanced at a razor-thin **`47.0% FR / 5.5% Draw / 47.5% AL` (`−4.7` Net VP)** with a 6/6 passing 100-game historical audit (`0.0` T1 deep west bank, `78%/64%` Pratzen, `49%` FR near Augezd, `N 27% / C 46% / S 27%`). |

## Standard Phase Folder Layout

Each evolution phase adds a subfolder `phase-XX-<slug>/` containing:
- `README.md` — Hypothesis, experimental changes applied to French and/or Allied players, quantitative outcome tables, and qualitative tactical observations.
- `results.json` — Raw machine-generated matchup results, seeds, VP distributions, and gate verdicts.
- `replays/` (optional) — Selected JSON game journals illustrating key tactical shifts (loadable directly in the web UI replay viewer).
