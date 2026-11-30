# Phase 02 — LoC-Cordon & Bridgehead Expectimax v2 on Austerlitz v1.1

**Rules Pack:** `austerlitz-v1.1` (hash `4111eb03a4fb0c89…`) · `morningFogHold = true`  
**Experiment:** Upgraded chance-node expectimax to `expectimax-v2` with three principled operational evaluators — **Pratzen–Augezd LoC cordon pressure** (`cordonWeight`, plus Turn 6+ live pocket checks and 3-anchor cordon spreading across `1520` / `1423` / `1426`), **Goldbach bridgehead defense discipline** (`bridgeDefenseWeight`, anchoring both Telnitz `0427` and Sokolnitz `0724`/`0723`), and **parent cohesion brinkmanship** (`cohesionProtectWeight`) — then evolved French and Allied 13-weight policies in parallel against the frozen archive on `austerlitz-v1.1`.

## Parallel Evolution Ledger (3 generations · 6 train / 12 paired holdout seeds)

| Gen | Side | Best Candidate | Holdout Win Rate | Holdout Mean Net VP | Paired McNemar | Verdict |
|---:|---|---|---:|---:|---|---|
| 1 | french | `fr-gen1-c2` | 41.7% → 50.0% | 3.5 → 2.3 | b=1, c=0 (p=1.000) | rejected |
| 1 | allied | `al-gen1-c1` | 83.3% → 91.7% | -34.8 → -44.4 | b=2, c=1 (p=1.000) | **PROMOTED** |
| 2 | french | `fr-gen2-c1` | 41.7% → 41.7% | -6.5 → -6.5 | b=0, c=0 (p=1.000) | rejected |
| 2 | allied | `al-gen2-c1` | 91.7% → 91.7% | -44.4 → -44.8 | b=0, c=0 (p=1.000) | rejected |
| 3 | french | `fr-gen3-c1` | 41.7% → 41.7% | -6.5 → -12.3 | b=3, c=3 (p=1.000) | rejected |
| 3 | allied | `al-gen3-c3` | 91.7% → 58.3% | -44.4 → -23.3 | b=0, c=4 (p=0.134) | rejected |

## Apples-to-Apples Benchmark on Phase 00 Paired Seeds (n = 20)

| French Policy | Allied Policy | F / D / A | French Win (95% Wilson) | Mean Net VP | Pocketed CS / W-Bank Inf CS |
|---|---|---:|---:|---:|---:|
| `fr-gen0-expectimax-v2` | `greedy-ev` | 12/3/5 | 60.0% [38.7%, 78.1%] | +28.1 ± 35.9 | 0.0 / 0.0 |
| `fr-gen0-expectimax-v2` | `tactical-v0-al` | 9/2/9 | 45.0% [25.8%, 65.8%] | -4.5 ± 49.4 | 0.0 / 21.3 |
| `greedy-ev` | `al-gen1-c1` | 0/0/20 | 0.0% [0.0%, 16.1%] | -64.5 ± 22.2 | 0.0 / 30.3 |
| `tactical-v0-fr` | `al-gen1-c1` | 4/2/14 | 20.0% [8.1%, 41.6%] | -42.5 ± 46.1 | 0.0 / 22.1 |
| `fr-gen0-expectimax-v2` | `al-gen1-c1` | 5/0/15 | 25.0% [11.2%, 46.9%] | -32.5 ± 40.6 | 0.3 / 23.1 |

## Promoted Champions

- **French Champion:** `fr-gen0-expectimax-v2` (gen 0, archive size 1)
- **Allied Champion:** `al-gen1-c1` (gen 1, archive size 2)
- **Saved Replay:** [`replays/champions-seed-1805.json`](replays/champions-seed-1805.json) (seed 1805, outcome `french_tactical`, 529 actions — loadable directly in the Web UI!)
