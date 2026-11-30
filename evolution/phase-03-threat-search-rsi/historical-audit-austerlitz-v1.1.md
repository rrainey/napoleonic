# Aggregate Historical Progression Audit — phase-03-threat-search-rsi (austerlitz-v1.1)

**Rules Pack:** `austerlitz-v1.1` (hash `4111eb03a4fb0c89…`) · `morningFogHold = true`  
**Matchup:** `fr-p3c-g7-c7` vs. `al-p3c-g8-c9` (`n = 100` unseen paired seeds `70000..74059`)  
**Outcomes:** French 22 (22.0%) · Draw 11 (11.0%) · Allied 67 (67.0%)  
**Reference Timeline:** [`docs/scenarios/austerlitz/notional-timeline.md`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (100 games) | Diagnostic Meaning |
|---|---|---|---|
| **PASS** | Turn 1 Goldbach Holding (Legrand survives 07:00) | 85.0% | Legrand should usually survive Turn 1 until Friant arrives at 08:00. |
| **PASS** | Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00) | 100.0% | Soult's assault historically reached Pratzen between 09:00 and 10:00. |
| **PASS** | Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor) | Vill 47.0%, Summ 25.0%, 4thCol demor 57.0% | Pratzen heights should be actively contested by midday (12:00). |
| **PASS** | Three-Sector Activity (North / Center / South combat shares) | N 27.6% / C 48.6% / S 23.8% (59.5 combats/game) | All three Austerlitz sectors should see active fighting (>=10% each). |
| **PASS** | Bagration Rearguard vs South Wing Attrition (Turn 10) | Bagration intact 16.0% vs mean 0.79/3 south cols demor | Tracks whether Bagration stays steadier than the committed south columns. |
| **PASS** | LoC Isolation & Southern Pocket Activity | Isolation in 43.0% of games (55 events); Pocketed@16:00 in 0.0% of games; FR near Augezd@16:00 42.0% | Tracks operational encirclement pressure against the Allied south wing. |

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 (07:00) | 0.0% | 0.0% / 0.0% | 1.5 | 0.0% | 6.2 / 6.2 | 0.2 / 0.0 | 0.10 | -6.6 |
| T2 (08:00) | 0.0% | 0.0% / 0.0% | 11.5 | 0.0% | 12.1 / 13.3 | 1.3 / 1.3 | 0.02 | -12.4 |
| T3 (09:00) | 74.0% | 0.0% / 0.0% | 16.3 | 0.0% | 21.9 / 18.4 | 2.6 / 1.6 | 0.05 | -30.7 |
| T4 (10:00) | 100.0% | 48.0% / 3.0% | 20.3 | 6.0% | 30.7 / 25.6 | 3.7 / 2.2 | 0.13 | -32.6 |
| T5 (11:00) | 100.0% | 55.0% / 18.0% | 23.8 | 36.0% | 38.3 / 31.4 | 4.7 / 2.9 | 0.11 | -36.0 |
| T6 (12:00) | 99.0% | 47.0% / 25.0% | 24.6 | 57.0% | 44.0 / 35.8 | 5.2 / 3.5 | 0.09 | -37.1 |
| T7 (13:00) | 98.0% | 66.0% / 34.0% | 23.7 | 63.0% | 48.1 / 40.9 | 5.5 / 4.0 | 0.04 | -32.7 |
| T8 (14:00) | 95.0% | 75.0% / 53.0% | 23.7 | 74.0% | 51.1 / 44.5 | 5.7 / 4.3 | 0.06 | -29.7 |
| T9 (15:00) | 98.0% | 73.0% / 60.0% | 24.1 | 82.0% | 52.6 / 46.7 | 5.9 / 4.5 | 0.00 | -27.9 |
| T10 (16:00) | 91.0% | 72.0% / 60.0% | 24.0 | 85.0% | 54.0 / 47.8 | 5.9 / 4.6 | 0.00 | -28.1 |

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** 27.6% (1640 combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** 48.6% (2895 combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** 23.8% (1416 combats)
