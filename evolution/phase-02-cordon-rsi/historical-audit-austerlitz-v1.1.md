# Aggregate Historical Progression Audit — phase-02-cordon-rsi (austerlitz-v1.1)

**Rules Pack:** `austerlitz-v1.1` (hash `4111eb03a4fb0c89…`) · `morningFogHold = true`  
**Matchup:** `fr-gen0-expectimax-v2` vs. `al-gen1-c1` (`n = 20` paired seeds)  
**Outcomes:** French 5 (25%) · Draw 0 (0%) · Allied 15 (75%)  
**Reference Timeline:** [`docs/scenarios/austerlitz/notional-timeline.md`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (20 games) | Diagnostic Meaning |
|---|---|---|---|
| **PASS** | Turn 1 Goldbach Holding (Legrand survives 07:00) | 70% | Legrand should usually survive Turn 1 until Friant arrives at 08:00. |
| **PASS** | Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00) | 100% | Soult's assault historically reached Pratzen between 09:00 and 10:00. |
| **PASS** | Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor) | Vill 50%, Summ 20%, 4thCol demor 35% | Pratzen heights should be actively contested by midday (12:00). |
| **PASS** | Three-Sector Activity (North / Center / South combat shares) | N 30% / C 47% / S 23% (61.5 combats/game) | All three Austerlitz sectors should see active fighting (>=10% each). |
| **PASS** | Bagration Rearguard vs South Wing Attrition (Turn 10) | Bagration intact 10% vs mean 0.85/3 south cols demor | Tracks whether Bagration stays steadier than the committed south columns. |
| **PASS** | LoC Isolation & Southern Pocket Activity | Isolation in 5% of games (1 events); Pocketed@16:00 in 5% of games; FR near Augezd@16:00 35% | If 0%, either AI hasn't learned the Augezd encirclement yet or east-bank Litava LoC stays too wide open. |

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 (07:00) | 0% | 0% / 0% | 1.5 | 0% | 4.8 / 5.0 | 0.2 / 0.0 | 0.3 | -6.3 |
| T2 (08:00) | 0% | 0% / 0% | 12.0 | 0% | 12.3 / 10.8 | 1.3 / 0.8 | 0.0 | -24.7 |
| T3 (09:00) | 70% | 25% / 0% | 16.4 | 0% | 21.4 / 14.9 | 2.9 / 1.4 | 0.3 | -34.1 |
| T4 (10:00) | 100% | 45% / 0% | 20.6 | 20% | 28.6 / 21.9 | 3.6 / 2.0 | 0.0 | -37.3 |
| T5 (11:00) | 100% | 50% / 20% | 23.1 | 30% | 35.4 / 27.3 | 4.8 / 2.6 | 0.0 | -39.5 |
| T6 (12:00) | 100% | 50% / 20% | 23.4 | 35% | 40.6 / 31.6 | 5.2 / 3.0 | 0.3 | -41.0 |
| T7 (13:00) | 100% | 50% / 20% | 22.6 | 50% | 44.1 / 35.0 | 5.5 / 3.5 | 0.3 | -40.0 |
| T8 (14:00) | 100% | 55% / 30% | 23.6 | 60% | 47.1 / 39.4 | 5.7 / 3.9 | 0.1 | -35.8 |
| T9 (15:00) | 100% | 55% / 40% | 23.1 | 60% | 49.0 / 41.0 | 6.0 / 4.1 | 0.0 | -35.9 |
| T10 (16:00) | 100% | 60% / 45% | 23.1 | 75% | 50.3 / 43.2 | 6.1 / 4.3 | 0.3 | -32.5 |

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** 30% (375 combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** 47% (574 combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** 23% (282 combats)
