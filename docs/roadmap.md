# Napoleonic Project Roadmap & Deferred Backlog

## Completed Milestones
- **Phase 07 — Learned Neural Value Network (`expectimax-v7`, RTX 5090 CUDA Trainer):** Completed and promoted (`fr-p7-g12-c5` vs `al-p7b-g7-c23`). Trained a 48→64→32→1 MLP (5,249 params, `valR² = 0.505`, `valAcc = 77.9%`) on 234,000 game-disjoint self-play/archive positions in 3.3s on the RTX 5090; French jumped `+10.6 pp` (`p < 10⁻⁹` across 1,600 unseen seeds) over Phase 06 while Allied counter-evolved `+11.1 pp` against `fr-p7-g12-c5` for a balanced `51.1% / 5.5% / 43.4%` (`+3.1 Net VP`) mirror, with 100% bit-for-bit TS/C++20 parity.
- **Complete Print-and-Play Kit (`austerlitz-v1.3`):** Arch C print map (`map-print-arch-c.pdf`), side-by-side U.S. Letter counter sheet (`counters-letter.pdf`), and 5-page U.S. Letter Rules & Setup Booklet (`rules-booklet-letter.pdf` via `npm run booklet:austerlitz:pdf`).
- **Phase 06 — Counter-Reply, Voluntary Odds Reduction & Endgame Tempo AI (`expectimax-v6`) + C++20/CUDA Accelerators:** Completed and promoted (`fr-p6-g10-c10` vs `al-p6b-g4-c7`).
- **Phase 05b — East-Bank Telnitz Cartography (`austerlitz-v1.3`) & Re-Evolution:** Completed and promoted (`fr-p5b-g5-c13` vs `al-p5b-g6-c2`).
- **Phase 05 — Multi-Unit Joint Lookahead AI (`expectimax-v5`):** Completed and promoted (`fr-p5-g8-c13` vs `al-p5-g8-c11`).
- **Web UI Replay & Game-Inspector Polish:** Completed — one-click curated replay library (`/api/replays`), instant checkpoint-backed Turn/Phase/Play-Pause scrubber, interactive Turn 1–10 Net VP progression chart (Replay + Live Play), and engine-derived ZOC & LoC/Supply map overlays.

## Queued Next
1. **Second Scenario on `@napoleonic/engine` (Ligny 1815):**
   - Package Ligny (`scripts/generate-ligny-map.py`) as a data-only scenario pack (`ligny-v1.0`) to validate multi-battle generality across the TypeScript engine, C++20/CUDA accelerators, and Web UI.
