# Architecture Overview

## Single-Referee Design

A core lesson from *Napoleon at Waterloo* (`naw`) is that maintaining a second movement or combat enumerator inside an AI harness creates subtle rules drift and forfeit hazards. In `napoleonic`, **`@napoleonic/engine` is the sole rules authority**:

```text
  scripts/generate-austerlitz-*.py
                │  (emits print SVGs + canonical JSON)
                ▼
  packages/engine/src/scenarios/austerlitz/data.json
                │
                ▼
       ┌─────────────────┐
       │ @napoleonic/    │  Pure TypeScript, deterministic RNG,
       │ engine          │  clone/apply, legal actions, preview,
       └────────┬────────┘  LoC, cohesion, live VictoryBreakdown
                │
       ┌────────┴───────────────────┬─────────────────────┐
       ▼                            ▼                     ▼
  ┌──────────────┐          ┌───────────────┐      ┌────────────┐
  │ @napoleonic/ │          │ @napoleonic/  │      │ web/       │
  │ sim          │◄─────────│ rsi           │      │ Next.js UI │
  │ (headless    │  locked  │ (parallel F/A │      │ + SQLite   │
  │  evaluator)  │  scorer  │  evolver)     │      │ + WS hub   │
  └──────────────┘          └───────────────┘      └────────────┘
```

## Scenario Pack Contract

All battlefield geometry, elevation bands, hex-side streams, crossings, roads, units, parent formations, entry hexes, and victory objectives live inside a typed `ScenarioPack` object carrying:
- `scenarioId` (e.g. `"austerlitz"`)
- `rulesPackVersion` (e.g. `"austerlitz-v1.0"`)
- `rulesHash` (SHA-256 over the canonical scenario JSON and rules constants)

Future scenarios (Salamanca, Vitoria, Wagram, Raab) plug into the same referee without touching core combat, retreat, LoC, or cohesion code.

## Containment Boundary for RSI

- **Writable surface:** Candidate policy parameters, tactical evaluators, and search modules inside `packages/rsi/candidates/`.
- **Frozen surface:** `packages/engine/` and `packages/sim/src/eval/` are read-only with respect to the evolution loop. Every promotion gate checks `rulesPackVersion` and `rulesHash` against the pinned manifest before accepting a candidate.
