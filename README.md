# napoleonic

An MIT-licensed historical Napoleonic hex-and-counter wargame engine, human-playable web UI, and recursive self-improvement (RSI) player evolution platform — featuring **The Battle of Austerlitz (2 December 1805)** and **The Battle of Ligny (16 June 1815)**.

This project extends the ruleset and RSI research methodology developed in earlier, unpublished works onto a larger, multi-sector operational-tactical battlefield featuring terrain elevation, impassable hex-side streams with bridges, engine-tracked echelon demoralization (Formation Cohesion), lines of communication, and campaign-level victory conditions.

## Playable Scenarios

- **The Battle of Austerlitz (`austerlitz-v1.4`, 2 December 1805):** `31 × 34` grid (`400 m/hex`), `63` units (`98` French CS vs. `110` Allied CS) across `16` Parent Formations, `10` hourly turns (`07:00–16:00`), Goldbach/Litava streams, Pratzen Heights elevation, full Print-and-Play kit, and Phase 09 neural + opponent-reply RSI champions.
- **The Battle of Ligny (`ligny-v1.0`, 16 June 1815):** `34 × 24` grid (`300 m/hex`, Copernicus GLO-90 DEM relief), `48` units (`94` French CS vs. `86` Prussian CS, including Turn-4 Lobau VI Corps reinforcements) across `13` Parent Formations, `10` turns (`14:30–21:15`), Ligne Brook (`6` stone bridges & `2` fords), fortified brook villages, asymmetric Namur–Nivelles Plateau / Wavre LoC victory conditions, and Ligny Phase 03 Gen-2 neural + opponent-reply RSI champions with curated replays.

## Quickstart

```bash
npm install
npm test                # Run engine, sim, parity, and RSI test suites
npm run dev             # Launch the human-playable web UI (http://localhost:3000)
npm run sim:baseline    # Run Phase 00 baseline balance & matchup evaluation
```

Regenerate scenario maps, setups, counters, and engine scenario JSON from the cartographic source scripts:

```bash
npm run map:austerlitz  # Austerlitz map, setup, counters, print PDF & engine JSON
npm run map:ligny       # Ligny DEM map SVG & engine scenario JSON
```

## Architecture

| Workspace | Role |
|---|---|
| [`packages/engine`](packages/engine) | Single pure TypeScript rules referee (zero Node/DB/UI dependencies). Owns hex geometry, elevation, streams/bridges/fords, LoC, Formation Cohesion, CRT, legal actions, multi-scenario registry (`austerlitz`, `ligny`), and live Victory Point scoring. |
| [`packages/sim`](packages/sim) | Headless rollout runner, paired-seed statistical evaluator (Wilson CIs, McNemar), frozen opponent archive, Expectimax + neural value policies, and persistent C++20/CUDA runner bridge. |
| [`packages/native-sim`](packages/native-sim) | Bit-for-bit parity C++20 multi-core & NVIDIA CUDA simulation accelerators + GPU neural value-network trainers. |
| [`packages/rsi`](packages/rsi) | Parallel French & Coalition/Prussian player-evolution harness against locked, versioned rules packs (`austerlitz-v1.4`, `ligny-v1.0`) and held-out seed/opponent gates. |
| [`web`](web) | Next.js + Mantine human-playable interface with multi-scenario launcher, SVG hex board, ZOC & LoC overlays, clickable echelon highlights, live Victory Conditions & Cohesion panel, CRT odds breakdown, and turn-by-turn replay inspector. |

## Documentation

- **Rules:** [`docs/rules/austerlitz.md`](docs/rules/austerlitz.md) — Canonical ruleset (scale basis, terrain height, streams/fords, Formation Cohesion, and campaign victory conditions).
- **Architecture:** [`docs/architecture/overview.md`](docs/architecture/overview.md) — Engine referee boundary, scenario-pack schema, and RSI containment model.
- **Scenarios:**
  - [`docs/scenarios/austerlitz/`](docs/scenarios/austerlitz/README.md) — Austerlitz (`v1.4`) map design, cardboard OOB, 07:00 setup, Print-and-Play PDFs, and cartographic provenance.
  - [`docs/scenarios/ligny/`](docs/scenarios/ligny/README.md) — Ligny (`v1.0`) Copernicus DEM relief, map design, OOB, and asymmetric victory specification.
  - [`docs/scenarios/map-principles.md`](docs/scenarios/map-principles.md) — Historical source hierarchy for all maps.
  - [`docs/scenarios/candidates/`](docs/scenarios/candidates/) — Future candidate OOBs (Salamanca, Vitoria).
- **Research:** [`docs/research/reports/`](docs/research/reports/) — Combined arms evidence, RSI architecture tradeoffs, and phased scope / league play analysis.
- **AI Evolution Ledger:** [`evolution/README.md`](evolution/README.md) — Phase-by-phase documentation of Austerlitz & Ligny RSI experiments, matchup matrices, curated replays, and promoted champions.

## License

MIT — see [`LICENSE`](LICENSE).
