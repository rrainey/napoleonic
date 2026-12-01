# Aggregate Historical Progression Audit — phase-07-neural-value-v7-rsi (austerlitz-v1.3)

**Rules Pack:** `austerlitz-v1.3` (hash `8e2dc95016f6586b…`) · `morningFogHold = true`  
**Matchup:** `fr-p7-g12-c5` vs. `al-p7b-g7-c23` (`n = 100` paired seeds)  
**Outcomes:** French 61 (61%) · Draw 4 (4%) · Allied 35 (35%)  
**Reference Timeline:** [`docs/scenarios/austerlitz/notional-timeline.md`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (100 games) | Diagnostic Meaning |
|---|---|---|---|
| **PASS** | Turn 1 Goldbach Holding (Legrand survives 07:00) | 100% | Legrand should usually survive Turn 1 until Friant arrives at 08:00. |
| **PASS** | Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00) | 90% | Soult's assault historically reached Pratzen between 09:00 and 10:00. |
| **PASS** | Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor) | Vill 53%, Summ 16%, 4thCol demor 48% | Pratzen heights should be actively contested by midday (12:00). |
| **PASS** | Three-Sector Activity (North / Center / South combat shares) | N 36% / C 41% / S 23% (67.3 combats/game) | All three Austerlitz sectors should see active fighting (>=10% each). |
| **PASS** | Bagration Rearguard vs South Wing Attrition (Turn 10) | Bagration intact 1% vs mean 0.91/3 south cols demor | Tracks whether Bagration stays steadier than the committed south columns. |
| **PASS** | LoC Isolation & Southern Pocket Activity | Isolation in 32% of games (40 events); Pocketed@16:00 in 1% of games; FR near Augezd@16:00 35% | If 0%, either AI hasn't learned the Augezd encirclement yet or east-bank Litava LoC stays too wide open. |

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 (07:00) | 0% | 0% / 0% | 0.9 | 0% | 5.8 / 4.5 | 0.0 / 0.0 | 0.8 | -5.0 |
| T2 (08:00) | 0% | 0% / 0% | 1.2 | 0% | 9.9 / 15.3 | 0.6 / 1.5 | 0.5 | +8.6 |
| T3 (09:00) | 80% | 14% / 0% | 4.3 | 0% | 18.3 / 22.9 | 2.1 / 2.2 | 0.2 | -0.7 |
| T4 (10:00) | 90% | 23% / 0% | 13.1 | 5% | 26.8 / 29.3 | 3.1 / 2.6 | 0.3 | -9.7 |
| T5 (11:00) | 98% | 35% / 2% | 19.1 | 24% | 34.3 / 35.5 | 3.7 / 3.0 | 0.0 | -12.0 |
| T6 (12:00) | 98% | 53% / 16% | 21.8 | 48% | 39.5 / 42.1 | 4.1 / 3.7 | 0.1 | -5.3 |
| T7 (13:00) | 94% | 63% / 32% | 21.2 | 62% | 43.2 / 47.9 | 4.4 / 4.3 | 0.1 | +2.0 |
| T8 (14:00) | 95% | 68% / 51% | 21.7 | 76% | 46.7 / 53.7 | 4.8 / 4.7 | 0.1 | +7.8 |
| T9 (15:00) | 92% | 69% / 67% | 21.4 | 83% | 48.7 / 57.3 | 4.9 / 4.9 | 0.0 | +11.4 |
| T10 (16:00) | 86% | 69% / 69% | 20.8 | 88% | 50.2 / 59.6 | 5.0 / 5.0 | 0.1 | +13.2 |

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** 36% (2433 combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** 41% (2725 combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** 23% (1567 combats)
