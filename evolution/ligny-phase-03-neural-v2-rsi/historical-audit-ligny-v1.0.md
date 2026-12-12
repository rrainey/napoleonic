# Historical Diagnostic Audit — Ligny Phase 03 Gen-2 Neural (`ligny-v1.0`)

- **Matchup:** `lg-fr-p3b-g4-c6` (FR) vs `lg-pr-p3c-g3-c6` (PR) · `n = 100` unseen seeds (`880001..882872`)
- **Neural Value Net:** `value-net-ligny-p3.json` (`64→128→64→1`, 16,641 params, `valR² = 0.595`, `valAcc = 82.7%`, trained on 624,000 Phase 02 self-play states)
- **Rules Pack:** `ligny-v1.0` (`rulesHash=e71546077969…`)
- **TS ↔ C++20 Bit-for-Bit Parity:** **25/25** exact matches

| Diagnostic Criterion | Observed | Status |
|---|---:|:---:|
| French Win Rate (Decisive + Tactical) | **68%** (60% Dec / 8% Tac) | PASS |
| Prussian Strategic Win Rate | **31%** (1% Draw) | PASS |
| Mean Net VP | **+50.1** | PASS |
| Ligny Village (Church/Château) Contested/Taken by FR | **72%** (18/25) | PASS |
| Saint-Amand / La Haye Contested/Taken by FR | **76%** (19/25) | PASS |
| Brye / Bussy Mill Ridge Reached by FR | **60%** (15/25) | PASS |
| Sombreffe Crossroads Taken by FR | **32%** (8/25) | PASS |
| Prussian Operational LoC Isolation Events | **25%** games (44 events) | PASS |
