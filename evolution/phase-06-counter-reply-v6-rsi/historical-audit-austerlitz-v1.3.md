# Aggregate Historical Progression Audit — phase-06-counter-reply-v6-rsi (austerlitz-v1.3)

**Rules Pack:** `austerlitz-v1.3` (hash `8e2dc95016f6586b…`) · `morningFogHold = true`  
**Matchup:** `fr-p6-g10-c10` vs. `al-p6b-g4-c7` (`n = 100` paired seeds)  
**Outcomes:** French 61 (61%) · Draw 5 (5%) · Allied 34 (34%)  
**Reference Timeline:** [`docs/scenarios/austerlitz/notional-timeline.md`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (100 games) | Diagnostic Meaning |
|---|---|---|---|
| **PASS** | Turn 1 Goldbach Holding (Legrand survives 07:00) | 100% | Legrand should usually survive Turn 1 until Friant arrives at 08:00. |
| **PASS** | Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00) | 97% | Soult's assault historically reached Pratzen between 09:00 and 10:00. |
| **PASS** | Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor) | Vill 56%, Summ 15%, 4thCol demor 59% | Pratzen heights should be actively contested by midday (12:00). |
| **PASS** | Three-Sector Activity (North / Center / South combat shares) | N 38% / C 40% / S 22% (66.1 combats/game) | All three Austerlitz sectors should see active fighting (>=10% each). |
| **PASS** | Bagration Rearguard vs South Wing Attrition (Turn 10) | Bagration intact 0% vs mean 0.85/3 south cols demor | Tracks whether Bagration stays steadier than the committed south columns. |
| **PASS** | LoC Isolation & Southern Pocket Activity | Isolation in 36% of games (41 events); Pocketed@16:00 in 0% of games; FR near Augezd@16:00 45% | If 0%, either AI hasn't learned the Augezd encirclement yet or east-bank Litava LoC stays too wide open. |

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 (07:00) | 0% | 0% / 0% | 0.9 | 0% | 6.3 / 5.3 | 0.0 / 0.0 | 1.1 | -3.3 |
| T2 (08:00) | 0% | 0% / 0% | 0.9 | 0% | 10.4 / 12.4 | 0.5 / 0.9 | 0.2 | +0.2 |
| T3 (09:00) | 67% | 12% / 0% | 6.0 | 4% | 19.8 / 21.5 | 2.1 / 2.0 | 0.2 | -6.5 |
| T4 (10:00) | 97% | 32% / 0% | 15.3 | 9% | 30.1 / 29.7 | 3.3 / 2.5 | 0.1 | -15.3 |
| T5 (11:00) | 97% | 45% / 3% | 20.9 | 35% | 36.2 / 35.9 | 3.8 / 3.2 | 0.0 | -11.5 |
| T6 (12:00) | 97% | 56% / 15% | 22.0 | 59% | 41.1 / 42.1 | 4.3 / 3.8 | 0.1 | -6.8 |
| T7 (13:00) | 99% | 70% / 38% | 22.3 | 74% | 45.2 / 47.7 | 4.6 / 4.4 | 0.3 | +1.4 |
| T8 (14:00) | 94% | 76% / 54% | 21.5 | 84% | 47.9 / 52.7 | 4.8 / 4.7 | 0.1 | +6.6 |
| T9 (15:00) | 88% | 79% / 61% | 21.2 | 86% | 49.5 / 55.5 | 4.9 / 4.9 | 0.0 | +9.2 |
| T10 (16:00) | 85% | 77% / 70% | 20.7 | 86% | 50.7 / 57.7 | 5.0 / 4.9 | 0.0 | +11.0 |

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** 38% (2496 combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** 40% (2666 combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** 22% (1449 combats)
