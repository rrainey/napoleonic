# Aggregate Historical Progression Audit — phase-05b-v1.3-telnitz-rsi (austerlitz-v1.3)

**Rules Pack:** `austerlitz-v1.3` (hash `8e2dc95016f6586b…`) · `morningFogHold = true`  
**Matchup:** `fr-p5b-g5-c13` vs. `al-p5b-g6-c2` (`n = 100` paired seeds)  
**Outcomes:** French 48 (48%) · Draw 3 (3%) · Allied 49 (49%)  
**Reference Timeline:** [`docs/scenarios/austerlitz/notional-timeline.md`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (100 games) | Diagnostic Meaning |
|---|---|---|---|
| **PASS** | Turn 1 Goldbach Holding (Legrand survives 07:00) | 94% | Legrand should usually survive Turn 1 until Friant arrives at 08:00. |
| **PASS** | Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00) | 98% | Soult's assault historically reached Pratzen between 09:00 and 10:00. |
| **PASS** | Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor) | Vill 55%, Summ 24%, 4thCol demor 51% | Pratzen heights should be actively contested by midday (12:00). |
| **PASS** | Three-Sector Activity (North / Center / South combat shares) | N 37% / C 41% / S 22% (67.3 combats/game) | All three Austerlitz sectors should see active fighting (>=10% each). |
| **PASS** | Bagration Rearguard vs South Wing Attrition (Turn 10) | Bagration intact 2% vs mean 0.80/3 south cols demor | Tracks whether Bagration stays steadier than the committed south columns. |
| **PASS** | LoC Isolation & Southern Pocket Activity | Isolation in 35% of games (46 events); Pocketed@16:00 in 0% of games; FR near Augezd@16:00 45% | If 0%, either AI hasn't learned the Augezd encirclement yet or east-bank Litava LoC stays too wide open. |

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 (07:00) | 0% | 0% / 0% | 3.0 | 0% | 6.7 / 5.7 | 0.2 / 0.0 | 0.0 | -8.9 |
| T2 (08:00) | 0% | 0% / 0% | 6.1 | 0% | 11.6 / 13.7 | 0.7 / 1.3 | 0.4 | -3.8 |
| T3 (09:00) | 79% | 8% / 0% | 14.9 | 0% | 21.1 / 21.1 | 2.3 / 2.2 | 0.0 | -15.2 |
| T4 (10:00) | 98% | 35% / 5% | 20.0 | 11% | 31.0 / 27.4 | 3.2 / 2.6 | 0.0 | -20.8 |
| T5 (11:00) | 100% | 51% / 17% | 21.8 | 37% | 38.0 / 33.6 | 3.8 / 3.3 | 0.0 | -16.4 |
| T6 (12:00) | 96% | 55% / 24% | 22.0 | 51% | 43.0 / 38.2 | 4.3 / 3.8 | 0.0 | -16.1 |
| T7 (13:00) | 100% | 67% / 41% | 21.9 | 71% | 46.7 / 44.0 | 4.5 / 4.5 | 0.0 | -6.9 |
| T8 (14:00) | 99% | 69% / 59% | 21.3 | 80% | 49.9 / 48.5 | 4.8 / 4.7 | 0.1 | -3.1 |
| T9 (15:00) | 93% | 70% / 64% | 21.3 | 86% | 52.1 / 51.3 | 5.0 / 4.9 | 0.0 | -1.7 |
| T10 (16:00) | 88% | 72% / 65% | 20.3 | 86% | 53.8 / 53.7 | 5.2 / 5.0 | 0.0 | -1.1 |

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** 37% (2467 combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** 41% (2756 combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** 22% (1502 combats)
