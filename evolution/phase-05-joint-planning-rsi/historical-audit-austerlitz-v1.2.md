# Aggregate Historical Progression Audit — phase-05-joint-planning-rsi (austerlitz-v1.2)

**Rules Pack:** `austerlitz-v1.2` (hash `c10a132926a524f1…`) · `morningFogHold = true`  
**Matchup:** `fr-p5-g8-c13` vs. `al-p5-g8-c11` (`n = 100` paired seeds)  
**Outcomes:** French 40 (40%) · Draw 10 (10%) · Allied 50 (50%)  
**Reference Timeline:** [`docs/scenarios/austerlitz/notional-timeline.md`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (100 games) | Diagnostic Meaning |
|---|---|---|---|
| **PASS** | Turn 1 Goldbach Holding (Legrand survives 07:00) | 87% | Legrand should usually survive Turn 1 until Friant arrives at 08:00. |
| **PASS** | Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00) | 99% | Soult's assault historically reached Pratzen between 09:00 and 10:00. |
| **PASS** | Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor) | Vill 49%, Summ 30%, 4thCol demor 56% | Pratzen heights should be actively contested by midday (12:00). |
| **PASS** | Three-Sector Activity (North / Center / South combat shares) | N 39% / C 40% / S 21% (66.1 combats/game) | All three Austerlitz sectors should see active fighting (>=10% each). |
| **PASS** | Bagration Rearguard vs South Wing Attrition (Turn 10) | Bagration intact 4% vs mean 0.76/3 south cols demor | Tracks whether Bagration stays steadier than the committed south columns. |
| **PASS** | LoC Isolation & Southern Pocket Activity | Isolation in 18% of games (21 events); Pocketed@16:00 in 0% of games; FR near Augezd@16:00 32% | If 0%, either AI hasn't learned the Augezd encirclement yet or east-bank Litava LoC stays too wide open. |

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 (07:00) | 0% | 0% / 0% | 0.0 | 0% | 5.8 / 5.5 | 0.1 / 0.0 | 0.2 | -4.4 |
| T2 (08:00) | 0% | 0% / 0% | 3.2 | 0% | 9.4 / 12.4 | 0.7 / 1.3 | 0.2 | +0.8 |
| T3 (09:00) | 90% | 11% / 0% | 10.6 | 0% | 16.7 / 19.0 | 1.5 / 2.0 | 0.1 | -4.4 |
| T4 (10:00) | 99% | 35% / 0% | 16.7 | 4% | 26.6 / 25.7 | 2.9 / 2.2 | 0.2 | -14.4 |
| T5 (11:00) | 95% | 60% / 10% | 20.4 | 32% | 34.9 / 32.3 | 3.7 / 2.9 | 0.1 | -13.6 |
| T6 (12:00) | 91% | 49% / 30% | 22.0 | 56% | 41.4 / 37.6 | 4.3 / 3.5 | 0.0 | -15.1 |
| T7 (13:00) | 93% | 54% / 34% | 22.4 | 64% | 45.7 / 41.5 | 4.6 / 3.9 | 0.1 | -14.6 |
| T8 (14:00) | 99% | 60% / 44% | 21.5 | 71% | 48.6 / 46.0 | 4.8 / 4.3 | 0.0 | -9.3 |
| T9 (15:00) | 94% | 64% / 52% | 21.1 | 77% | 51.8 / 49.5 | 5.0 / 4.5 | 0.0 | -7.4 |
| T10 (16:00) | 99% | 69% / 59% | 21.2 | 80% | 53.0 / 51.3 | 5.1 / 4.6 | 0.0 | -5.8 |

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** 39% (2585 combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** 40% (2658 combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** 21% (1365 combats)
