# Aggregate Historical Progression Audit — Phase 01 Champions

**Rules Pack:** `austerlitz-v1.0` (hash `3dc33a2edec7448c…`)  
**Matchup:** Phase 01 French Champion vs. Phase 01 Allied Champion (`n = 20` paired seeds)  
**Outcomes:** French 5 (25%) · Draw 3 (15%) · Allied 12 (60%)  
**Reference Timeline:** [`docs/scenarios/austerlitz/notional-timeline.md`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (20 games) | Diagnostic Meaning |
|---|---|---|---|
| **PASS** | Turn 1 Goldbach Holding (Legrand survives 07:00) | 100% | Legrand should usually survive Turn 1 until Friant arrives at 08:00. |
| **PASS** | Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00) | 100% | Soult's assault historically reached Pratzen between 09:00 and 10:00. |
| **PASS** | Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor) | Vill 60%, Summ 25%, 4thCol demor 35% | Pratzen heights should be actively contested by midday (12:00). |
| **PASS** | Three-Sector Activity (North / Center / South combat shares) | N 32% / C 44% / S 24% (58.3 combats/game) | All three Austerlitz sectors should see active fighting (>=10% each). |
| **PASS** | Bagration Rearguard vs South Wing Attrition (Turn 10) | Bagration intact 5% vs mean 1.10/3 south cols demor | Tracks whether Bagration stays steadier than the committed south columns. |
| **PASS** | LoC Isolation & Southern Pocket Activity | Isolation in 25% of games (6 events); Pocketed@16:00 in 0% of games; FR near Augezd@16:00 30% | If 0%, either AI hasn't learned the Augezd encirclement yet or east-bank Litava LoC stays too wide open. |

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 (07:00) | 0% | 0% / 0% | 11.1 | 0% | 3.1 / 6.5 | 0.3 / 0.1 | 0.0 | -13.2 |
| T2 (08:00) | 100% | 100% / 0% | 20.5 | 0% | 8.6 / 17.4 | 0.7 / 1.5 | 0.0 | -1.1 |
| T3 (09:00) | 95% | 65% / 0% | 19.6 | 0% | 17.0 / 26.8 | 1.9 / 2.6 | 0.0 | -0.8 |
| T4 (10:00) | 100% | 55% / 15% | 20.6 | 10% | 28.6 / 35.2 | 3.6 / 3.7 | 0.1 | -8.9 |
| T5 (11:00) | 95% | 60% / 15% | 21.2 | 35% | 33.8 / 39.0 | 4.3 / 4.5 | 0.1 | -9.2 |
| T6 (12:00) | 90% | 60% / 25% | 20.9 | 35% | 36.5 / 42.0 | 4.5 / 5.0 | 0.0 | -8.4 |
| T7 (13:00) | 95% | 65% / 35% | 21.1 | 50% | 40.1 / 43.5 | 4.9 / 5.2 | 0.0 | -11.2 |
| T8 (14:00) | 75% | 80% / 35% | 20.9 | 65% | 41.3 / 44.9 | 4.9 / 5.4 | 0.0 | -8.1 |
| T9 (15:00) | 55% | 75% / 35% | 20.8 | 65% | 42.4 / 45.3 | 5.0 / 5.4 | 0.1 | -9.4 |
| T10 (16:00) | 60% | 75% / 35% | 20.8 | 65% | 43.2 / 45.6 | 5.0 / 5.4 | 0.0 | -10.8 |

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** 32% (372 combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** 44% (517 combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** 24% (276 combats)
