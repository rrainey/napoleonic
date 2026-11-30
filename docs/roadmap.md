# Napoleonic Project Roadmap & Deferred Backlog

## Completed Milestones
- **Phase 05 — Multi-Unit Joint Lookahead AI (`expectimax-v5`):** Completed and promoted (`fr-p5-g8-c13` vs `al-p5-g8-c11`, balanced `46.0% / 5.5% / 48.5%`, `Net VP = -0.3` on 200 unseen seeds; 6/6 PASS 100-game diagnostic audit).
- **Web UI Replay & Game-Inspector Polish:** Completed — one-click curated Phase 05 & Phase 04 replay library (`/api/replays`), instant checkpoint-backed Turn/Phase/Play-Pause scrubber, interactive Turn 1–10 Net VP progression chart (Replay + Live Play), and engine-derived ZOC & LoC/Supply map overlays.

## Queued Next
1. **Printable Rules & Setup Booklet PDF:**
   - Formatted printable rules + setup PDF compiled from `docs/rules/austerlitz.md` and `docs/scenarios/austerlitz/setup.svg` to pair with `map-print-arch-c.pdf` and `counters-letter.pdf`.
3. **Second Scenario on `@napoleonic/engine` (Ligny 1815):**
   - Package Ligny (`scripts/generate-ligny-map.py`) as a data-only scenario pack (`ligny-v1.0`) to validate multi-battle generality.
