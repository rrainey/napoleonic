# napoleonic

An MIT-licensed historical Napoleonic hex-and-counter wargame engine, human-playable web UI, and recursive self-improvement (RSI) player evolution platform — beginning with **The Battle of Austerlitz (2 December 1805)**.

This project extends the ruleset and RSI research methodology developed in [`naw`](https://github.com/rrainey/naw) (*Napoleon at Waterloo*) onto a larger, multi-sector operational-tactical battlefield featuring terrain elevation, impassable hex-side streams with bridges, engine-tracked echelon demoralization (Formation Cohesion), lines of communication, and campaign-level victory conditions.

## Quickstart

```bash
npm install
npm test                # Run engine, sim, and RSI test suites
npm run dev             # Launch the human-playable web UI (http://localhost:3000)
npm run sim:baseline    # Run Phase 00 baseline balance & matchup evaluation
```

Regenerate the Austerlitz map, 07:00 setup, counters, and engine scenario JSON from the cartographic source scripts:

```bash
npm run map:austerlitz
```

## Architecture

| Workspace | Role |
|---|---|
| [`packages/engine`](packages/engine) | Single pure TypeScript rules referee (zero Node/DB/UI dependencies). Owns hex geometry, elevation, streams/bridges, LoC, Formation Cohesion, CRT, legal actions, and live Victory Point scoring. |
| [`packages/sim`](packages/sim) | Synchronous headless rollout runner, paired-seed statistical evaluator (Wilson CIs, McNemar), frozen opponent archive, and baseline AI policies. Imports `@napoleonic/engine` directly with no duplicate rules code. |
| [`packages/rsi`](packages/rsi) | Parallel French & Allied player-evolution harness against locked, versioned rules packs (`austerlitz-v1.0`) and held-out seed/opponent gates. |
| [`web`](web) | Next.js + Mantine human-playable interface with SVG hex board, objective hex markers, live Victory Conditions & Cohesion panel, CRT odds breakdown, SQLite game journal, and replay scrubbing. |

## Documentation

- **Rules:** [`docs/rules/austerlitz.md`](docs/rules/austerlitz.md) — Canonical Austerlitz `v1.0` rules (including scale basis, terrain height, Formation Cohesion, and campaign victory conditions).
- **Architecture:** [`docs/architecture/overview.md`](docs/architecture/overview.md) — Engine referee boundary, scenario-pack schema, and RSI containment model.
- **Scenarios:**
  - [`docs/scenarios/austerlitz/`](docs/scenarios/austerlitz/README.md) — Map design, cardboard OOB, 07:00 setup, print SVGs, and cartographic provenance.
  - [`docs/scenarios/map-principles.md`](docs/scenarios/map-principles.md) — Historical source hierarchy for all maps.
  - [`docs/scenarios/candidates/`](docs/scenarios/candidates/) — Future candidate OOBs (Salamanca, Vitoria, Wagram, Raab) and retained Ligny reference (`docs/scenarios/ligny/`).
- **Research:** [`docs/research/reports/`](docs/research/reports/) — Combined arms evidence, RSI architecture tradeoffs, and phased scope / league play analysis.
- **AI Evolution Ledger:** [`evolution/README.md`](evolution/README.md) — Phase-by-phase documentation of baseline players, parallel French/Allied RSI experiments, matchup matrices, and promoted artifacts.

## License

MIT — see [`LICENSE`](LICENSE).
