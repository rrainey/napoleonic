# napoleonic

Research and design notes for Napoleonic-era board-game scenarios, complementing the Waterloo-scale game in [`naw`](https://github.com/rrainey/naw).

## Selection criteria

Candidate battles were screened against four conditions:

1. Well-understood order of battle for all sides from historical records.
2. Core outcome settled in a single day's fighting.
3. Combined strength within ±30% of Waterloo's ~190,000 combatants (~133k – 247k).
4. Preference for battles where significant maneuver was required for victory by one or both sides.

## Scenario shortlist

| # | Battle | Date | Combined strength | Movement character |
|---|---|---|---:|---|
| 1 | **Austerlitz** | 2 Dec 1805 | ~153,000 | Allied wheel off the Pratzen, Soult's counter-thrust up the plateau, Davout's forced march. |
| 2 | **Jena** | 14 Oct 1806 | ~149,000 | French deployment out of the Landgrafenberg defile, Prussian lateral shifts. |
| 3 | **Friedland** | 14 Jun 1807 | ~140,000 | Ney's grand wheel pinning Bennigsen against the Alle bend. |
| 4 | **Borodino** | 7 Sep 1812 | ~250,000 | At the upper edge of the band; mostly frontal attritional grind. |
| 5 | **Lützen (Gross-Görschen)** | 2 May 1813 | ~151,000 | Meeting engagement; French pivot from marching column. |
| 6 | **Katzbach** | 26 Aug 1813 | ~160,000 | Blücher's crossing of the Neisse and envelopment of Macdonald in a rainstorm. |
| 7 | **Dennewitz** | 6 Sep 1813 | ~138,000 | Ney's uncoordinated attack columns vs. Bülow/Tauentzien converging from the north. |
| 8 | **Vitoria** | 21 Jun 1813 | ~144,000 | Wellington's four converging columns across a wide front. |
| 9 | **La Rothière** | 1 Feb 1814 | ~155,000 | Allied concentric attack in snow; Napoleon's fighting withdrawal through Brienne. |
| 10 | **Ligny** | 16 Jun 1815 | ~147,000 | Napoleon's fix-and-punch against Blücher; the d'Erlon phantom march. |

### Borderline / notable exclusions

- **Salamanca (22 Jul 1812)** — ~99,000 combined, ~48% below the Waterloo baseline, so it fails the size test, but arguably the era's best pure-maneuver battle (Wellington's oblique pounce on Marmont's overextended left). Included as a variety scenario despite failing criterion 3.
- **Wagram, Eylau, Aspern-Essling, Bautzen, Dresden, Hanau, Laon** — meet scale and OOB criteria but were fought over two days.
- **Marengo, Eckmühl, Quatre Bras, Craonne** — single-day and well-documented but below the 133k floor.

## Prototype targets

Three battles have OOB reference docs drafted in [`docs/`](docs/):

- [Austerlitz](docs/oob-austerlitz.md) — canonical maneuver, near-perfect OOB.
- [Vitoria](docs/oob-vitoria.md) — converging columns force real movement decisions.
- [Ligny](docs/oob-ligny.md) — natural companion to the Waterloo scenario in `naw`; shared campaign, shared unit graphics.
- [Salamanca](docs/oob-salamanca.md) — variety scenario; smaller counter-count, punish-the-mistake structure.

## Source reconciliation

Unit strengths and brigade compositions in the OOB docs are drawn from standard secondary sources (Bowden, Oman, Fortescue, Hofschröer, Muir, Nafziger, Smith, Chandler, Duffy). Inter-source variance at brigade level is 5–10%. Before any doc is used to build a published scenario, reconcile against a **single chosen authority**; each doc names the sources it drew from.
