# Aggregate Historical Progression Audit — Phase 01 Champions (austerlitz-v1.1)

**Rules Pack:** `austerlitz-v1.1` (hash `4111eb03a4fb0c89…`) · `morningFogHold = true`  
**Matchup:** Phase 01 French Champion vs. Phase 01 Allied Champion (`n = 20` paired seeds)  
**Outcomes:** French 7 (35%) · Draw 1 (5%) · Allied 12 (60%)  
**Reference Timeline:** [`docs/scenarios/austerlitz/notional-timeline.md`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (20 games) | Diagnostic Meaning |
|---|---|---|---|
| **PASS** | Turn 1 Goldbach Holding (Legrand survives 07:00) | 100% | Legrand should usually survive Turn 1 until Friant arrives at 08:00. |
| **PASS** | Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00) | 100% | Soult's assault historically reached Pratzen between 09:00 and 10:00. |
| **PASS** | Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor) | Vill 65%, Summ 25%, 4thCol demor 55% | Pratzen heights should be actively contested by midday (12:00). |
| **PASS** | Three-Sector Activity (North / Center / South combat shares) | N 30% / C 43% / S 27% (58.0 combats/game) | All three Austerlitz sectors should see active fighting (>=10% each). |
| **PASS** | Bagration Rearguard vs South Wing Attrition (Turn 10) | Bagration intact 0% vs mean 0.65/3 south cols demor | Tracks whether Bagration stays steadier than the committed south columns. |
| **PASS** | LoC Isolation & Southern Pocket Activity | Isolation in 30% of games (7 events); Pocketed@16:00 in 0% of games; FR near Augezd@16:00 35% | If 0%, either AI hasn't learned the Augezd encirclement yet or east-bank Litava LoC stays too wide open. |

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 (07:00) | 0% | 0% / 0% | 6.0 | 0% | 1.8 / 5.3 | 0.3 / 0.1 | 0.0 | -7.7 |
| T2 (08:00) | 0% | 0% / 0% | 16.5 | 0% | 6.4 / 13.8 | 0.5 / 1.3 | 0.0 | -10.6 |
| T3 (09:00) | 70% | 15% / 0% | 23.6 | 0% | 15.2 / 20.6 | 1.6 / 1.8 | 0.0 | -14.8 |
| T4 (10:00) | 100% | 60% / 0% | 22.1 | 10% | 26.5 / 29.6 | 3.5 / 2.8 | 0.0 | -15.7 |
| T5 (11:00) | 100% | 65% / 15% | 21.9 | 50% | 33.1 / 36.4 | 4.1 / 3.5 | 0.0 | -15.7 |
| T6 (12:00) | 100% | 65% / 25% | 21.6 | 55% | 37.0 / 40.0 | 4.8 / 4.0 | 0.0 | -17.5 |
| T7 (13:00) | 95% | 65% / 35% | 21.9 | 75% | 39.9 / 43.5 | 4.8 / 4.4 | 0.0 | -14.4 |
| T8 (14:00) | 85% | 60% / 40% | 21.4 | 80% | 40.8 / 45.1 | 5.0 / 4.5 | 0.3 | -12.9 |
| T9 (15:00) | 75% | 70% / 40% | 21.6 | 90% | 42.3 / 46.3 | 5.0 / 4.5 | 0.0 | -12.3 |
| T10 (16:00) | 65% | 80% / 35% | 21.3 | 90% | 42.3 / 47.3 | 5.1 / 4.7 | 0.0 | -9.4 |

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** 30% (353 combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** 43% (495 combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** 27% (311 combats)
