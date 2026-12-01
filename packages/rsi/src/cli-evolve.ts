import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  activeSideFromPhase,
  applyActionMutating,
  createInitialState,
  getAusterlitzIndex,
  listLegalActions,
} from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  PHASE02_ALLIED_WEIGHTS,
  PHASE02_FRENCH_WEIGHTS,
  createExpectimaxPolicy,
  mcnemarPaired,
  type BatchSummary,
  type SimPolicy,
} from "@napoleonic/sim";
import { createBestSimPool, type PolicySpec } from "@napoleonic/sim/parallel";
import {
  runParallelArchiveEvolutionAsync,
  type LineageArtifact,
} from "./evolver";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

function parseNumArg(flag: string, fallback: number): number {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    const val = Number(process.argv[idx + 1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return fallback;
}

function parseStrArg(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    return process.argv[idx + 1]!;
  }
  return fallback;
}

function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

function recordFullReplay(french: SimPolicy, allied: SimPolicy, seed: number) {
  const index = getAusterlitzIndex();
  const state = createInitialState(index, { seed, recordEvents: true });
  const actions: unknown[] = [];
  let steps = 0;
  while (state.phase !== "game_over" && steps < 5000) {
    const active = activeSideFromPhase(state.phase)!;
    const deciding =
      state.pendingCombat?.kind === "retreat" && state.pendingCombat.retreat
        ? state.pendingCombat.retreat.side
        : state.pendingCombat?.kind === "advance" && state.pendingCombat.advance
          ? state.pendingCombat.advance.side
          : state.pendingCombat?.kind === "bombard_retreat" && state.pendingCombat.bombardRetreat
            ? state.pendingCombat.bombardRetreat.side
            : active;
    const legal = listLegalActions(state, index);
    const act = (deciding === "french" ? french : allied).chooseAction(state, legal, index, deciding);
    actions.push(act);
    applyActionMutating(state, act, index);
    steps++;
  }
  return {
    scenarioId: state.scenarioId,
    rulesPackVersion: state.rulesPackVersion,
    rulesHash: state.rulesHash,
    seed,
    frenchPolicyId: french.id,
    alliedPolicyId: allied.id,
    winner: state.winner,
    outcome: state.outcome,
    actions,
    finalState: state,
  };
}

async function main(): Promise<void> {
  const startMs = Date.now();
  const generations = Math.floor(parseNumArg("--generations", 16));
  const candidatesPerGen = Math.floor(parseNumArg("--candidates", 16));
  const trainN = Math.floor(parseNumArg("--train", 24));
  const holdoutN = Math.floor(parseNumArg("--holdout", 64));
  const evalN = Math.floor(parseNumArg("--eval", 100));
  const workers = Math.floor(parseNumArg("--workers", 16));
  const mutationScale = parseNumArg("--mutation", 0.26);
  const checkpointEvery = Math.floor(parseNumArg("--checkpoint-every", 5));
  const maxMinutes = parseNumArg("--max-minutes", 120);
  const rngSeed = Math.floor(parseNumArg("--rng-seed", 20261203));
  const phaseLabel = parseStrArg("--phase", "phase-03-threat-search-rsi");
  const idPrefix = parseStrArg("--prefix", "p3");
  const warmStartPath = parseStrArg("--warm-start", "");
  const outSubfile = parseStrArg("--results-file", "results.json");
  const engineArg = parseStrArg("--engine", "auto") as "auto" | "native" | "js";
  const initV6 = process.argv.includes("--init-v6");
  const skipPromote = process.argv.includes("--no-promote");

  const index = getAusterlitzIndex();
  const outDir = path.join(REPO_ROOT, "evolution", phaseLabel);
  const replayDir = path.join(outDir, "replays");
  mkdirSync(replayDir, { recursive: true });

  // Disjoint seed blocks:
  // Train:    20000 + i*31
  // Holdout:  40000 + i*37
  // Eval:     1000  + i*17 (canonical benchmark seeds) or unseen 70000 + i*41 when eval >= 100
  const trainSeeds = Array.from({ length: trainN }, (_, i) => 20000 + i * 31);
  const holdoutSeeds = Array.from({ length: holdoutN }, (_, i) => 40000 + i * 37);
  const evalSeedBase = Math.floor(parseNumArg("--eval-seed-base", 1000));
  const benchmarkSeeds = Array.from({ length: evalN }, (_, i) => evalSeedBase + i * 17);

  let initialFrenchChampion: LineageArtifact | undefined;
  let initialAlliedChampion: LineageArtifact | undefined;
  const extraFrozenFrench: PolicySpec[] = [];
  const extraFrozenAllied: PolicySpec[] = [];

  if (warmStartPath) {
    const resolvedWarm = path.isAbsolute(warmStartPath)
      ? warmStartPath
      : path.resolve(REPO_ROOT, warmStartPath);
    const prev = JSON.parse(readFileSync(resolvedWarm, "utf-8")) as {
      frenchChampion: LineageArtifact;
      alliedChampion: LineageArtifact;
    };
    const frGate = prev.frenchChampion.weights.combinedArmsGateWeight ?? 0;
    const alGate = prev.alliedChampion.weights.combinedArmsGateWeight ?? 0;
    const v6Init = initV6
      ? { counterReplyWeight: 0.9, voluntaryOddsWeight: 0.5, endgameTempoWeight: 0.8 }
      : {};
    initialFrenchChampion = {
      ...prev.frenchChampion,
      weights: { ...prev.frenchChampion.weights, combinedArmsGateWeight: frGate, ...v6Init },
    };
    initialAlliedChampion = {
      ...prev.alliedChampion,
      weights: { ...prev.alliedChampion.weights, combinedArmsGateWeight: alGate, ...v6Init },
    };
    extraFrozenFrench.push({
      kind: "expectimax",
      id: `${prev.frenchChampion.id}-frozen`,
      name: `Frozen ${prev.frenchChampion.id}`,
      weights: { ...prev.frenchChampion.weights, combinedArmsGateWeight: frGate },
    });
    extraFrozenAllied.push({
      kind: "expectimax",
      id: `${prev.alliedChampion.id}-frozen`,
      name: `Frozen ${prev.alliedChampion.id}`,
      weights: { ...prev.alliedChampion.weights, combinedArmsGateWeight: alGate },
    });
  }

  const pool = createBestSimPool(workers, engineArg);
  const deadlineMs = startMs + maxMinutes * 60_000;
  console.log(
    `Starting ${phaseLabel} on ${index.pack.rulesPackVersion} (${index.pack.rulesHash.slice(0, 12)}) | ` +
      `backend=${pool.backend} workers=${pool.size} gens=${generations} cands=${candidatesPerGen} train=${trainN} holdout=${holdoutN} ` +
      `eval=${evalN} mut=${mutationScale} budget=${maxMinutes}m`
  );

  try {
    const out = await runParallelArchiveEvolutionAsync(
      index,
      {
        generations,
        candidatesPerGen,
        trainSeeds,
        holdoutSeeds,
        mutationScale,
        rngSeed,
        workers,
        holdoutFinalists: 2,
        annealAfterFlatGens: 4,
        stopAfterAnnealFlatGens: 2,
        checkpointEvery,
        deadlineMs,
        initialFrenchChampion,
        initialAlliedChampion,
        extraFrozenFrench,
        extraFrozenAllied,
        idPrefix,
        onRoundComplete: (r) => {
          const elapsedMin = ((Date.now() - startMs) / 60_000).toFixed(1);
          console.log(
            `  [${elapsedMin}m] Gen ${String(r.generation).padStart(2)} [${r.side.padEnd(6)}] ` +
              `${r.bestCandidateId.padEnd(18)} vs ${r.incumbentId.padEnd(24)} | ` +
              `win ${pct(r.candidateWinRate)} vs ${pct(r.incumbentWinRate)} | ` +
              `NetVP ${r.candidateMeanNetVp.toFixed(1)} vs ${r.incumbentMeanNetVp.toFixed(1)} | ` +
              `McNemar b=${r.mcnemarB} c=${r.mcnemarC} p=${r.mcnemarP.toFixed(3)} -> ${r.promoted ? "PROMOTED" : "rejected"}`
          );
        },
        onCheckpoint: (snap) => {
          const ckptPath = path.join(outDir, `checkpoint-gen${snap.generation}.json`);
          writeFileSync(
            ckptPath,
            JSON.stringify(
              {
                phase: phaseLabel,
                rulesPackVersion: index.pack.rulesPackVersion,
                rulesHash: index.pack.rulesHash,
                elapsedMinutes: Number(((Date.now() - startMs) / 60_000).toFixed(2)),
                ...snap,
              },
              null,
              2
            ) + "\n",
            "utf-8"
          );
          console.log(
            `  [CHECKPOINT gen ${snap.generation}] saved ${ckptPath} | mutScale=${snap.mutationScale} ` +
              `FR=${snap.frenchChampion.id} AL=${snap.alliedChampion.id}`
          );
        },
      },
      pool
    );

    console.log(
      `\nEvolution finished (${out.stoppedReason}) in ${((Date.now() - startMs) / 60_000).toFixed(1)}m | ` +
        `FR=${out.frenchChampion.id} (archive ${out.frenchArchive.length}) · ` +
        `AL=${out.alliedChampion.id} (archive ${out.alliedArchive.length})`
    );

    // Parallel benchmark ladder against Phase 00 + Frozen Phase 02 Champions + Self
    const frChampSpec: PolicySpec = {
      kind: "expectimax",
      id: out.frenchChampion.id,
      name: `${phaseLabel} FR Champion`,
      weights: out.frenchChampion.weights,
    };
    const alChampSpec: PolicySpec = {
      kind: "expectimax",
      id: out.alliedChampion.id,
      name: `${phaseLabel} AL Champion`,
      weights: out.alliedChampion.weights,
    };
    const greedySpec: PolicySpec = { kind: "greedy-ev" };
    const tactFrSpec: PolicySpec = {
      kind: "tactical-v0",
      id: "tactical-v0-fr",
      name: "Tactical v0 FR",
      weights: DEFAULT_FRENCH_WEIGHTS,
    };
    const tactAlSpec: PolicySpec = {
      kind: "tactical-v0",
      id: "tactical-v0-al",
      name: "Tactical v0 AL",
      weights: DEFAULT_ALLIED_WEIGHTS,
    };
    const p2FrSpec: PolicySpec = {
      kind: "expectimax",
      id: "fr-p2-expectimax-v2",
      name: "Phase 02 FR Champion",
      weights: PHASE02_FRENCH_WEIGHTS,
    };
    const p2AlSpec: PolicySpec = {
      kind: "expectimax",
      id: "al-p2-al-gen1-c1",
      name: "Phase 02 AL Champion",
      weights: PHASE02_ALLIED_WEIGHTS,
    };

    console.log(`\nRunning parallel benchmark ladder (n=${evalN} paired seeds, base=${evalSeedBase}):`);
    const matchups: Array<[PolicySpec, PolicySpec]> = [
      [frChampSpec, greedySpec],
      [frChampSpec, tactAlSpec],
      [frChampSpec, p2AlSpec],
      [greedySpec, alChampSpec],
      [tactFrSpec, alChampSpec],
      [p2FrSpec, alChampSpec],
      [frChampSpec, alChampSpec],
    ];
    const benchmarks: BatchSummary[] = [];
    for (const [fSpec, aSpec] of matchups) {
      const b = await pool.runBatch(fSpec, aSpec, benchmarkSeeds, index);
      benchmarks.push(b);
      console.log(
        `  ${b.frenchPolicyId.padEnd(24)} vs ${b.alliedPolicyId.padEnd(24)} | ` +
          `FR ${pct(b.frenchWinRate.rate)} / D ${pct(b.draws / b.games)} / AL ${pct(b.alliedWinRate.rate)} | ` +
          `NetVP ${b.meanNetVp >= 0 ? "+" : ""}${b.meanNetVp.toFixed(1)}±${b.stdNetVp.toFixed(1)} | ` +
          `Pocket=${b.meanPocketedAlliedCs.toFixed(1)} WBank=${b.meanWestBankAlliedInfCs.toFixed(1)}`
      );
    }

    // Paired McNemar comparison vs Phase 02 baseline on the same seeds
    const p2Mirror = await pool.runBatch(p2FrSpec, p2AlSpec, benchmarkSeeds, index);
    const frVsP2Al = benchmarks[2]!;
    const p2FrVsAl = benchmarks[5]!;
    let frB = 0;
    let frC = 0;
    let alB = 0;
    let alC = 0;
    for (let i = 0; i < benchmarkSeeds.length; i++) {
      const baseFrWon = p2Mirror.results[i]!.winner === "french";
      const newFrWon = frVsP2Al.results[i]!.winner === "french";
      if (newFrWon && !baseFrWon) frB++;
      if (!newFrWon && baseFrWon) frC++;

      const baseAlWon = p2Mirror.results[i]!.winner === "allied";
      const newAlWon = p2FrVsAl.results[i]!.winner === "allied";
      if (newAlWon && !baseAlWon) alB++;
      if (!newAlWon && baseAlWon) alC++;
    }
    const frMc = mcnemarPaired(frB, frC);
    const alMc = mcnemarPaired(alB, alC);
    console.log(
      `\nPaired McNemar vs Frozen Phase 02 Mirror (n=${evalN}):\n` +
        `  French gain vs P2 AL: b=${frB} c=${frC} p=${frMc.pApproxTwoSided.toFixed(4)} | ` +
        `win ${pct(p2Mirror.frenchWinRate.rate)} -> ${pct(frVsP2Al.frenchWinRate.rate)} | ` +
        `NetVP ${p2Mirror.meanNetVp.toFixed(1)} -> ${frVsP2Al.meanNetVp.toFixed(1)}\n` +
        `  Allied gain vs P2 FR: b=${alB} c=${alC} p=${alMc.pApproxTwoSided.toFixed(4)} | ` +
        `win ${pct(p2Mirror.alliedWinRate.rate)} -> ${pct(p2FrVsAl.alliedWinRate.rate)} | ` +
        `NetVP ${p2Mirror.meanNetVp.toFixed(1)} -> ${p2FrVsAl.meanNetVp.toFixed(1)}`
    );

    if (!skipPromote) {
      const championsPath = path.join(
        REPO_ROOT,
        "packages",
        "sim",
        "src",
        "policies",
        "promoted-champions.json"
      );
      writeFileSync(
        championsPath,
        JSON.stringify(
          {
            phase: phaseLabel,
            rulesPackVersion: index.pack.rulesPackVersion,
            rulesHash: index.pack.rulesHash,
            updatedAt: new Date().toISOString(),
            french: out.frenchChampion,
            allied: out.alliedChampion,
          },
          null,
          2
        ) + "\n",
        "utf-8"
      );
    }

    const frChampPol = createExpectimaxPolicy(
      out.frenchChampion.id,
      `${phaseLabel} FR Champion`,
      out.frenchChampion.weights
    );
    const alChampPol = createExpectimaxPolicy(
      out.alliedChampion.id,
      `${phaseLabel} AL Champion`,
      out.alliedChampion.weights
    );
    const sampleReplay = recordFullReplay(frChampPol, alChampPol, 1805);
    writeFileSync(
      path.join(replayDir, "champions-seed-1805.json"),
      JSON.stringify(sampleReplay, null, 2) + "\n",
      "utf-8"
    );

    writeFileSync(
      path.join(outDir, outSubfile),
      JSON.stringify(
        {
          phase: phaseLabel,
          rulesPackVersion: index.pack.rulesPackVersion,
          rulesHash: index.pack.rulesHash,
          elapsedMinutes: Number(((Date.now() - startMs) / 60_000).toFixed(2)),
          stoppedReason: out.stoppedReason,
          config: {
            generations,
            candidatesPerGen,
            trainN,
            holdoutN,
            evalN,
            evalSeedBase,
            workers,
            mutationScale,
            rngSeed,
          },
          rounds: out.rounds,
          frenchChampion: out.frenchChampion,
          alliedChampion: out.alliedChampion,
          mcnemarVsPhase02: {
            french: { b: frB, c: frC, p: frMc.pApproxTwoSided },
            allied: { b: alB, c: alC, p: alMc.pApproxTwoSided },
          },
          phase02Mirror: (({ results: _r, ...rest }) => rest)(p2Mirror),
          benchmarks: benchmarks.map(({ results: _r, ...rest }) => rest),
        },
        null,
        2
      ) + "\n",
      "utf-8"
    );

    console.log(`\nWrote ${path.join(outDir, outSubfile)} and replay!`);
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
