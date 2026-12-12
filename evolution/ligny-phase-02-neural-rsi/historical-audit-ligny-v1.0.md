# Historical Diagnostic Audit — Ligny Phase 02 Neural (`ligny-v1.0`)

- **Matchup:** `lg-fr-p2a-g3-c15` (FR) vs `lg-pr-p2b-g7-c13` (PR) · `n = 100` unseen seeds (`850001..852872`)
- **Neural Value Net:** `value-net-ligny-p2.json` (`64→128→64→1`, 16,641 params, `valR² = 0.609`, `valAcc = 82.4%`)
- **Rules Pack:** `ligny-v1.0` (`rulesHash=e71546077969…`)
- **TS ↔ C++20 Bit-for-Bit Parity:** **25/25** exact matches

| Diagnostic Criterion | Observed | Status |
|---|---:|:---:|
| French Win Rate (Decisive + Tactical) | **54%** (49% Dec / 5% Tac) | PASS |
| Prussian Strategic Win Rate | **44%** (2% Draw) | PASS |
| Mean Net VP | **+31.7** | PASS |
| Ligny Village (Church/Château) Contested/Taken by FR | **52%** (13/25) | PASS |
| Saint-Amand / La Haye Contested/Taken by FR | **68%** (17/25) | PASS |
| Brye / Bussy Mill Ridge Reached by FR | **36%** (9/25) | PASS |
| Sombreffe Crossroads Taken by FR | **24%** (6/25) | PASS |
| Prussian Operational LoC Isolation Events | **17%** games (24 events) | PASS |
