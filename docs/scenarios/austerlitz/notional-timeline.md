# Austerlitz — Notional Historical Timeline for Aggregate Audits

**Purpose:** Diagnostic reference for auditing aggregate game progression (`npm run sim:audit`) against the historical battle of 2 December 1805. This is **never** used as an RSI training reward (AI players must play to win under the rules, not re-enact a script). Instead, it surfaces **gross structural disconnects** in the map, movement clock, terrain modifiers, cohesion rules, or victory incentives.

Because our perfect-information board reveals Soult's divisions at 07:00, rational Allied play can legitimately diverge from Weyrother's historical blunder. What this timeline audits is **whether historical maneuvers are physically achievable and strategically active** across the first hours and full day.

## Four Operational Windows

| Window | Turns / Hours | Historical Progression | Structural Sanity Checks (Aggregate) |
|---|---|---|---|
| **I. Dawn Goldbach Clash** | Turns 1–2 (`07:00–08:00`) | Kienmayer & Dokhturov engage Telnitz; Langeron presses Sokolnitz; Legrand holds the west bank; Friant arrives at 08:00 to stabilize Telnitz; Soult stages behind Puntowitz/Girzikowitz. | South-sector combat begins by Turn 2; Legrand survives Turn 1 in most games; Friant enters Turn 2 and reaches the Goldbach fight; no turn-1 French collapse on the Goldbach. |
| **II. Soult Ascends & Northern Clash** | Turns 3–4 (`09:00–10:00`) | Saint-Hilaire & Vandamme cross the Goldbach and strike Pratzen village (`1617`) / crest against 4th Column; Bernadotte arrives at 09:00; Lannes & Murat clash with Bagration & Liechtenstein near Blasowitz (`2009`). | French infantry reach contact with Pratzen (`1617`/`1520`) by Turn 3–4; Allies contest the Goldbach west bank; all three sectors (North, Center, South) see active combat rather than dead zones. |
| **III. Crisis on the Heights** | Turns 5–6 (`11:00–12:00`) | 4th Column breaks on the Pratzen; Russian Imperial Guard counterattacks from the east shoulder; Napoleon commits Reserve/Bernadotte to secure the plateau; heavy fighting continues at Sokolnitz. | Pratzen changes hands or is fiercely contested by Turn 6; 4th Column demoralizes in a meaningful fraction of games; both Guard/Reserve formations enter combat; midday losses remain progressive rather than instant wipeouts. |
| **IV. Exploitation, Pocket, or Breakout** | Turns 7–10 (`13:00–16:00`) | French secure Pratzen summit and swing south toward Augezd (`1426`) to pocket Allied south columns against Satschan pond and the Litava; Bagration fights a cohesive northern rearguard; alternatively, an Allied breakout across the Goldbach or defense of Pratzen wins the campaign. | Both sides achieve wins across seeds; French reach Augezd / threaten Southern Pocket in some games; Bagration survives intact more often than the exposed south wing; LoC isolation & Formation Cohesion materially influence late-game outcomes. |

## What Counts as a "Gross Disconnect"

- **Zero-contact sector:** Any of the three sectors (North, Center/Pratzen, South/Goldbach) accounts for `< 10%` of total combats across the audit sample.
- **Unreachable Pratzen:** French infantry fail to reach Pratzen village/summit contact by Turn 4 in `> 80%` of games (signals scale/uphill movement is too slow).
- **Instant Goldbach collapse:** Legrand is eliminated on Turn 1 in `> 50%` of games, or Allies reach Schlapanitz (`0808`) before Turn 5 in `> 50%` of games.
- **Zero-trigger rules:** Uphill combat shifts, Formation Cohesion demoralization, or LoC Isolation/Southern Pocket never trigger (`0%`) across an entire audit batch — indicating either a dead rule or a missing tactical capability in the AI.
