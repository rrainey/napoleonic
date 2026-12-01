# Napoleonic Project Roadmap & Deferred Backlog

## Completed Milestones
- **Phase 06 — Counter-Reply, Voluntary Odds Reduction & Endgame Tempo AI (`expectimax-v6`) + C++20/CUDA Accelerators:** Completed and promoted (`fr-p6-g10-c10` vs `al-p6b-g4-c7`, balanced `49.0% / 5.1% / 45.9%`, `Net VP = +1.7` across 800 unseen seeds; French `+6.9 pp` / `p = 0.0083` and Allied `+4.3 pp` over Phase 05b; 86× faster 20-core C++20 engine + 3,217–5,350 games/s RTX 5090 CUDA accelerator with 100% bit-for-bit parity).
- **Phase 05b — East-Bank Telnitz Cartography (`austerlitz-v1.3`) & Re-Evolution:** Completed and promoted (`fr-p5b-g5-c13` vs `al-p5b-g6-c2`).
- **Phase 05 — Multi-Unit Joint Lookahead AI (`expectimax-v5`):** Completed and promoted (`fr-p5-g8-c13` vs `al-p5-g8-c11`, balanced `46.0% / 5.5% / 48.5%`, `Net VP = -0.3` on 200 unseen seeds; 6/6 PASS 100-game diagnostic audit).
- **Web UI Replay & Game-Inspector Polish:** Completed — one-click curated Phase 05 & Phase 04 replay library (`/api/replays`), instant checkpoint-backed Turn/Phase/Play-Pause scrubber, interactive Turn 1–10 Net VP progression chart (Replay + Live Play), and engine-derived ZOC & LoC/Supply map overlays.

## Queued Next
1. **Printable Rules & Setup Booklet PDF:**
   - Formatted printable rules + setup PDF compiled from `docs/rules/austerlitz.md` and `docs/scenarios/austerlitz/setup.svg` to pair with `map-print-arch-c.pdf` and `counters-letter.pdf`.
3. **Second Scenario on `@napoleonic/engine` (Ligny 1815):**
   - Package Ligny (`scripts/generate-ligny-map.py`) as a data-only scenario pack (`ligny-v1.0`) to validate multi-battle generality.
