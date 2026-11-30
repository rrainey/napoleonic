# Napoleonic Project Roadmap & Deferred Backlog

## Completed Milestones
- **Phase 05 — Multi-Unit Joint Lookahead AI (`expectimax-v5`):** Completed and promoted (`fr-p5-g8-c13` vs `al-p5-g8-c11`, balanced `46.0% / 5.5% / 48.5%`, `Net VP = -0.3` on 200 unseen seeds; 6/6 PASS 100-game diagnostic audit).

## Queued Next (Deferred Explicitly by User)
1. **Web UI Replay & Game-Inspector Polish** *(next up)*:
   - One-click loader in `/play` for curated historical/evolution replays (`evolution/phase-04-v1.2-balanced-rsi/replays/`, `evolution/phase-05-joint-planning-rsi/replays/`).
   - Turn-by-turn VP progression chart (Turns 1–10) and optional LoC / ZOC map overlay toggles.
2. **Printable Rules & Setup Booklet PDF:**
   - Formatted printable rules + setup PDF compiled from `docs/rules/austerlitz.md` and `docs/scenarios/austerlitz/setup.svg` to pair with `map-print-arch-c.pdf` and `counters-letter.pdf`.
3. **Second Scenario on `@napoleonic/engine` (Ligny 1815):**
   - Package Ligny (`scripts/generate-ligny-map.py`) as a data-only scenario pack (`ligny-v1.0`) to validate multi-battle generality.
