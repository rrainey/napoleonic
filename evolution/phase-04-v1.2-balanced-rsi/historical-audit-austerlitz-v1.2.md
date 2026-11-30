# Aggregate Historical Progression Audit — phase-04-v1.2-balanced-rsi (austerlitz-v1.2)

**Rules Pack:** `austerlitz-v1.2` (hash `c10a132926a524f1…`) · `morningFogHold = true`  
**Matchup:** `fr-p4-gen0-expectimax-v4` vs. `al-p4-g1-c12` (`n = 100` unseen paired seeds `70000..74059`)  
**Outcomes:** French 41 (41.0%) · Draw 6 (6.0%) · Allied 53 (53.0%)  
**Reference Timeline:** [`docs/scenarios/austerlitz/notional-timeline.md`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (100 games) | Diagnostic Meaning |
|---|---|---|---|
| **PASS** | Turn 1 Goldbach Holding (Legrand survives 07:00) | 78.0% | Legrand should usually survive Turn 1 until Friant arrives at 08:00. |
| **PASS** | Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00) | 100.0% | Soult's assault historically reached Pratzen between 09:00 and 10:00. |
| **PASS** | Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor) | Vill 52.0%, Summ 24.0%, 4thCol demor 55.0% | Pratzen heights should be actively contested by midday (12:00). |
| **PASS** | Three-Sector Activity (North / Center / South combat shares) | N 26.9% / C 45.6% / S 27.5% (64.5 combats/game) | All three Austerlitz sectors should see active fighting (>=10% each). |
| **PASS** | Bagration Rearguard vs South Wing Attrition (Turn 10) | Bagration intact 23.0% vs mean 0.84/3 south cols demor | Tracks whether Bagration stays steadier than the committed south columns. |
| **PASS** | LoC Isolation & Southern Pocket Activity | Isolation in 35.0% of games (42 events); Pocketed@16:00 in 0.0% of games; FR near Augezd@16:00 49.0% | Tracks operational encirclement pressure against the Allied south wing. |

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 (07:00) | 0.0% | 0.0% / 0.0% | 0.0 | 0.0% | 7.3 / 5.7 | 0.0 / 0.1 | 0.00 | -5.2 |
| T2 (08:00) | 0.0% | 0.0% / 0.0% | 6.0 | 0.0% | 11.9 / 11.2 | 0.7 / 1.2 | 0.00 | -9.6 |
| T3 (09:00) | 91.0% | 3.0% / 0.0% | 14.4 | 0.0% | 19.2 / 16.0 | 1.8 / 1.6 | 0.04 | -19.2 |
| T4 (10:00) | 100.0% | 51.0% / 6.0% | 17.3 | 7.0% | 28.7 / 23.3 | 2.8 / 2.2 | 0.00 | -18.4 |
| T5 (11:00) | 100.0% | 54.0% / 11.0% | 20.0 | 27.0% | 35.8 / 29.6 | 3.7 / 2.9 | 0.10 | -19.5 |
| T6 (12:00) | 100.0% | 52.0% / 24.0% | 21.5 | 55.0% | 41.4 / 34.9 | 4.4 / 3.6 | 0.11 | -20.0 |
| T7 (13:00) | 99.0% | 71.0% / 42.0% | 21.8 | 70.0% | 46.1 / 40.6 | 4.8 / 4.1 | 0.04 | -15.1 |
| T8 (14:00) | 100.0% | 77.0% / 55.0% | 21.4 | 81.0% | 49.7 / 44.4 | 5.0 / 4.5 | 0.05 | -12.5 |
| T9 (15:00) | 95.0% | 79.0% / 61.0% | 21.2 | 86.0% | 51.9 / 47.2 | 5.2 / 4.7 | 0.00 | -10.9 |
| T10 (16:00) | 92.0% | 78.0% / 64.0% | 20.8 | 90.0% | 53.5 / 49.1 | 5.3 / 4.8 | 0.00 | -10.5 |

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** 26.9% (1735 combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** 45.6% (2938 combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** 27.5% (1775 combats)
