# Phase 00 — Baseline Players & Balance Verification

**Rules Pack:** `austerlitz-v1.0` (hash `3dc33a2edec7448c…`)  
**Sample Size:** 20 paired seeds per matchup (180 total games)

## Purpose

Establish three transparent, non-RSI baseline agents backed strictly by `@napoleonic/engine` and verify that the Austerlitz v1.0 mechanics (400 m/hex scale, uphill movement/combat shifts, Crest range-3 artillery, Formation Cohesion, LoC isolation, and Campaign Victory Points) produce genuine two-sided strategic play before starting parallel RSI evolution.

## Baseline Roster

1. **`random-legal`** — Deterministic random legal actions (always enters reinforcements on time). Sanity floor.
2. **`greedy-ev`** — 1-ply CRT expected-loss combat picker + simple nearest-objective movement.
3. **`tactical-v0`** — Hand-authored sector-aware heuristic (`tactical-v0-fr` / `tactical-v0-al`) using Pratzen, Goldbach west-bank, Santon/Blasowitz objectives, crest artillery positioning, and parent cohesion awareness. Serves as the initial incumbent for Phase 01 parallel RSI.

## Paired-Seed Cross-Play Matrix

| French Policy | Allied Policy | F / D / A | French Win (95% Wilson) | Mean Net VP | Demor Parents (F / A) | Pocketed CS / W-Bank Inf CS |
|---|---|---:|---:|---:|---:|---:|
| `random-legal` | `random-legal` | 0/0/20 | 0.0% [0.0%, 16.1%] | -3.4 ± 1.1 | 0.0 / 0.0 | 0.0 / 0.0 |
| `random-legal` | `greedy-ev` | 15/2/3 | 75.0% [53.1%, 88.8%] | +14.1 ± 9.2 | 0.2 / 1.0 | 0.0 / 0.0 |
| `random-legal` | `tactical-v0-al` | 0/0/20 | 0.0% [0.0%, 16.1%] | -33.9 ± 20.0 | 3.3 / 2.3 | 0.0 / 28.9 |
| `greedy-ev` | `random-legal` | 13/2/5 | 65.0% [43.3%, 81.9%] | +21.1 ± 31.1 | 3.3 / 3.9 | 0.0 / 0.5 |
| `greedy-ev` | `greedy-ev` | 1/0/19 | 5.0% [0.9%, 23.6%] | -47.5 ± 25.2 | 4.8 / 2.5 | 0.0 / 0.0 |
| `greedy-ev` | `tactical-v0-al` | 0/0/20 | 0.0% [0.0%, 16.1%] | -54.0 ± 19.3 | 4.5 / 3.1 | 0.0 / 25.4 |
| `tactical-v0-fr` | `random-legal` | 19/0/1 | 95.0% [76.4%, 99.1%] | +65.0 ± 26.0 | 3.1 / 4.9 | 0.0 / 2.0 |
| `tactical-v0-fr` | `greedy-ev` | 3/0/17 | 15.0% [5.2%, 36.0%] | -19.9 ± 27.6 | 4.5 / 4.6 | 0.0 / 0.0 |
| `tactical-v0-fr` | `tactical-v0-al` | 8/4/8 | 40.0% [21.9%, 61.3%] | -6.0 ± 51.5 | 5.8 / 5.3 | 0.0 / 20.1 |

## Next Step (Phase 01)

Seed the frozen opponent archive with `random-legal`, `greedy-ev`, and `tactical-v0`, then evolve parallel French and Allied tactical/search policies via `npm run rsi:run` against paired holdout seeds.
