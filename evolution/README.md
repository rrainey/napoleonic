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

## Standard Phase Folder Layout

Each evolution phase adds a subfolder `phase-XX-<slug>/` containing:
- `README.md` — Hypothesis, experimental changes applied to French and/or Allied players, quantitative outcome tables, and qualitative tactical observations.
- `results.json` — Raw machine-generated matchup results, seeds, VP distributions, and gate verdicts.
- `replays/` (optional) — Selected JSON game journals illustrating key tactical shifts (loadable directly in the web UI replay viewer).
