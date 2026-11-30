# Phase 01 — Chance-Node Expectimax + Parallel Archive RSI

**Rules Pack:** `austerlitz-v1.0` (hash `3dc33a2edec7448c…`)  
**Experiment:** Replaced 1-ply combat EV heuristics with exact CRT chance-node expectimax (`expectimax-v1`: expands unique CRT faces on cloned referee states, resolves optimal post-combat exchanges/advances, and evaluates live Net VP, cohesion strain, local force concentration, and Augezd/Goldbach thrusts), then evolved French and Allied `SearchEvalWeights` in parallel against the frozen Phase 00 + historical champion archive.

## Parallel Evolution Ledger (3 generations · 6 train / 12 paired holdout seeds)

| Gen | Side | Best Candidate | Holdout Win Rate | Holdout Mean Net VP | Paired McNemar | Verdict |
|---:|---|---|---:|---:|---|---|
| 1 | french | `fr-gen1-c1` | 8.3% → 50.0% | -27.4 → -20.2 | b=5, c=0 (p=0.074) | **PROMOTED** |
| 1 | allied | `al-gen1-c2` | 83.3% → 83.3% | -40.4 → -40.4 | b=0, c=0 (p=1.000) | rejected |
| 2 | french | `fr-gen2-c3` | 50.0% → 33.3% | -20.2 → -17.7 | b=0, c=2 (p=0.480) | rejected |
| 2 | allied | `al-gen2-c2` | 83.3% → 75.0% | -40.4 → -34.3 | b=0, c=1 (p=1.000) | rejected |
| 3 | french | `fr-gen3-c2` | 50.0% → 33.3% | -20.2 → -17.2 | b=0, c=2 (p=0.480) | rejected |
| 3 | allied | `al-gen3-c2` | 83.3% → 75.0% | -40.4 → -43.9 | b=1, c=2 (p=1.000) | rejected |

## Apples-to-Apples Benchmark on Phase 00 Paired Seeds (n = 20)

| French Policy | Allied Policy | F / D / A | French Win (95% Wilson) | Mean Net VP | Pocketed CS / W-Bank Inf CS |
|---|---|---:|---:|---:|---:|
| `fr-gen1-c1` | `greedy-ev` | 11/2/7 | 55.0% [34.2%, 74.2%] | +15.1 ± 47.4 | 0.0 / 0.0 |
| `fr-gen1-c1` | `tactical-v0-al` | 4/1/15 | 20.0% [8.1%, 41.6%] | -37.3 ± 45.8 | 0.0 / 23.0 |
| `greedy-ev` | `al-gen0-expectimax-v1` | 0/0/20 | 0.0% [0.0%, 16.1%] | -64.4 ± 19.3 | 0.0 / 30.6 |
| `tactical-v0-fr` | `al-gen0-expectimax-v1` | 7/1/12 | 35.0% [18.1%, 56.7%] | -11.0 ± 50.6 | 0.0 / 21.1 |
| `fr-gen1-c1` | `al-gen0-expectimax-v1` | 8/1/11 | 40.0% [21.9%, 61.3%] | -0.5 ± 42.1 | 0.0 / 18.6 |

## Promoted Champions

- **French Champion:** `fr-gen1-c1` (gen 1, archive size 2)
- **Allied Champion:** `al-gen0-expectimax-v1` (gen 0, archive size 1)
- **Saved Replay:** [`replays/champions-seed-1805.json`](replays/champions-seed-1805.json) (seed 1805, outcome `allied_strategic`, 493 actions — loadable directly in the Web UI!)
