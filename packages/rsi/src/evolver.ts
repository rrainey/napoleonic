/**
 * Parallel French & Allied RSI Evolution Harness (locked-evaluator contract).
 *
 * Evolves Chance-Node Expectimax (`SearchEvalWeights`) players for both sides
 * concurrently against a FROZEN OPPONENT ARCHIVE (Phase 00 baselines + promoted
 * historical checkpoints), gated on held-out paired seeds with zero-slack
 * promotion criteria and McNemar significance reporting.
 */

import { nextFloat } from "@napoleonic/engine";
import type { ScenarioIndex, Side } from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  DEFAULT_SEARCH_ALLIED_WEIGHTS,
  DEFAULT_SEARCH_FRENCH_WEIGHTS,
  PHASE02_ALLIED_WEIGHTS,
  PHASE02_FRENCH_WEIGHTS,
  PHASE03_ALLIED_WEIGHTS,
  PHASE03_FRENCH_WEIGHTS,
  PHASE04_ALLIED_WEIGHTS,
  PHASE04_FRENCH_WEIGHTS,
  PHASE05B_ALLIED_WEIGHTS,
  PHASE05B_FRENCH_WEIGHTS,
  PHASE06_ALLIED_WEIGHTS,
  PHASE06_FRENCH_WEIGHTS,
  PHASE07_ALLIED_WEIGHTS,
  PHASE07_FRENCH_WEIGHTS,
  PHASE08_ALLIED_WEIGHTS,
  PHASE08_FRENCH_WEIGHTS,
  createExpectimaxPolicy,
  createGreedyEvPolicy,
  createTacticalPolicy,
  mcnemarPaired,
  playGame,
  type MatchResult,
  type SearchEvalWeights,
  type SimPolicy,
} from "@napoleonic/sim";
import {
  SimWorkerPool,
  type ParallelGameJob,
  type PolicySpec,
  type SimRunnerPool,
} from "@napoleonic/sim/parallel";

export interface LineageArtifact {
  id: string;
  side: Side;
  generation: number;
  parentId: string | null;
  rulesPackVersion: string;
  rulesHash: string;
  weights: SearchEvalWeights;
  archiveScore: number;
  meanNetVp: number;
  winRate: number;
}

export interface EvolutionRoundReport {
  generation: number;
  side: Side;
  incumbentId: string;
  bestCandidateId: string;
  promoted: boolean;
  holdoutGames: number;
  incumbentWinRate: number;
  candidateWinRate: number;
  incumbentMeanNetVp: number;
  candidateMeanNetVp: number;
  mcnemarB: number;
  mcnemarC: number;
  mcnemarP: number;
}

const MUTABLE_KEYS: ReadonlyArray<keyof SearchEvalWeights> = [
  "vpWeight",
  "csBalanceWeight",
  "strainWeight",
  "objectiveWeight",
  "concentrationWeight",
  "elevationWeight",
  "terrainWeight",
  "operationalThrustWeight",
  "badOddsPenalty",
  "optionalCombatThreshold",
  "cordonWeight",
  "bridgeDefenseWeight",
  "cohesionProtectWeight",
  "threatAvoidWeight",
  "retreatCutWeight",
  "flankGuardWeight",
  "combinedArmsGateWeight",
  "moveEvalWeight",
  "jointPlanWeight",
  "combatOrderWeight",
  "objGuardWeight",
  "counterReplyWeight",
  "voluntaryOddsWeight",
  "endgameTempoWeight",
  "valueNetWeight",
  "valueNetV8Weight",
  "unitRefineWeight",
  "valueNetV9Weight",
  "oppReplyWeight",
];

function isRetiredKeyForBase(key: keyof SearchEvalWeights, base: SearchEvalWeights): boolean {
  if (
    key === "valueNetWeight" &&
    (base.valueNetWeight ?? 0) === 0 &&
    ((base.valueNetV8Weight ?? 0) > 0 || (base.valueNetV9Weight ?? 0) > 0)
  ) {
    return true;
  }
  if (
    key === "valueNetV8Weight" &&
    (base.valueNetV8Weight ?? 0) === 0 &&
    (base.valueNetV9Weight ?? 0) > 0
  ) {
    return true;
  }
  if (key === "unitRefineWeight" && (base.unitRefineWeight ?? 0) === 0) {
    return true;
  }
  if (key === "oppReplyWeight" && (base.oppReplyWeight ?? 0) === 0 && (base.valueNetV9Weight ?? 0) === 0) {
    return true;
  }
  return false;
}

/** Blend crossover between two elite SearchEvalWeights vectors. */
export function crossoverSearchWeights(
  a: SearchEvalWeights,
  b: SearchEvalWeights,
  seed: number
): SearchEvalWeights {
  let rng = seed >>> 0 || 1;
  const out: SearchEvalWeights = { ...a };
  for (const key of MUTABLE_KEYS) {
    if (isRetiredKeyForBase(key, a)) {
      out[key] = 0;
      continue;
    }
    const r = nextFloat(rng);
    rng = r.nextState;
    const va = a[key] ?? 1.0;
    const vb = b[key] ?? 1.0;
    // Uniform arithmetic blend weighted toward fitter parent `a`
    const alpha = 0.25 + r.value * 0.5;
    out[key] = Number(Math.max(0.05, Math.min(5.0, va * alpha + vb * (1 - alpha))).toFixed(4));
  }
  return out;
}

export function mutateSearchWeights(
  base: SearchEvalWeights,
  seed: number,
  scale = 0.28
): SearchEvalWeights {
  let rng = seed >>> 0 || 1;
  const out: SearchEvalWeights = { ...base };
  let mutated = 0;
  for (const key of MUTABLE_KEYS) {
    if (isRetiredKeyForBase(key, base)) {
      out[key] = 0;
      continue;
    }
    const r1 = nextFloat(rng);
    rng = r1.nextState;
    if (r1.value > 0.38) continue;
    const r2 = nextFloat(rng);
    rng = r2.nextState;
    const factor = 1 + (r2.value * 2 - 1) * scale;
    const rawVal = out[key];
    const curVal = rawVal === undefined || rawVal === 0 ? 0.75 : rawVal;
    const nextVal = Number((curVal * factor).toFixed(4));
    out[key] = Math.max(0.05, Math.min(5.0, nextVal));
    mutated++;
  }
  if (mutated === 0) {
    const r = nextFloat(rng);
    const key = MUTABLE_KEYS[Math.floor(r.value * MUTABLE_KEYS.length) % MUTABLE_KEYS.length]!;
    const curVal = out[key] ?? 1.0;
    out[key] = Number(Math.max(0.05, Math.min(5.0, curVal * (1 + scale * 0.5))).toFixed(4));
  }
  return out;
}

export function evaluateCandidateAgainstArchive(
  side: Side,
  candidateId: string,
  weights: SearchEvalWeights,
  opponentFactories: ReadonlyArray<() => SimPolicy>,
  seeds: readonly number[],
  index: ScenarioIndex
): {
  winRate: number;
  score: number;
  meanSignedVp: number;
  perSeedWins: boolean[];
} {
  let wins = 0;
  let scoreSum = 0;
  let signedVpSum = 0;
  const perSeedWins: boolean[] = [];

  for (let i = 0; i < seeds.length; i++) {
    const seed = seeds[i]!;
    const opp = opponentFactories[i % opponentFactories.length]!();
    const cand = createExpectimaxPolicy(candidateId, candidateId, weights);
    const res =
      side === "french"
        ? playGame(cand, opp, seed, index)
        : playGame(opp, cand, seed, index);

    const won = res.winner === side;
    const drew = res.winner === "draw";
    const signedVp = side === "french" ? res.netVp : -res.netVp;
    if (won) wins++;
    scoreSum += (won ? 1.0 : drew ? 0.5 : 0.0) + Math.tanh(signedVp / 35) * 0.25;
    signedVpSum += signedVp;
    perSeedWins.push(won);
  }

  const n = Math.max(1, seeds.length);
  return {
    winRate: wins / n,
    score: scoreSum / n,
    meanSignedVp: signedVpSum / n,
    perSeedWins,
  };
}

export interface ParallelEvolutionConfig {
  generations: number;
  candidatesPerGen: number;
  trainSeeds: readonly number[];
  holdoutSeeds: readonly number[];
  mutationScale: number;
  rngSeed: number;
  onRoundComplete?: (report: EvolutionRoundReport) => void;
}

export function runParallelEvolution(
  index: ScenarioIndex,
  config: ParallelEvolutionConfig
): {
  frenchChampion: LineageArtifact;
  alliedChampion: LineageArtifact;
  frenchArchive: LineageArtifact[];
  alliedArchive: LineageArtifact[];
  rounds: EvolutionRoundReport[];
} {
  const frenchArchive: LineageArtifact[] = [
    {
      id: "fr-gen0-expectimax-v2",
      side: "french",
      generation: 0,
      parentId: null,
      rulesPackVersion: index.pack.rulesPackVersion,
      rulesHash: index.pack.rulesHash,
      weights: { ...DEFAULT_SEARCH_FRENCH_WEIGHTS },
      archiveScore: 0,
      meanNetVp: 0,
      winRate: 0,
    },
  ];
  const alliedArchive: LineageArtifact[] = [
    {
      id: "al-gen0-expectimax-v2",
      side: "allied",
      generation: 0,
      parentId: null,
      rulesPackVersion: index.pack.rulesPackVersion,
      rulesHash: index.pack.rulesHash,
      weights: { ...DEFAULT_SEARCH_ALLIED_WEIGHTS },
      archiveScore: 0,
      meanNetVp: 0,
      winRate: 0,
    },
  ];

  let frenchChamp = frenchArchive[0]!;
  let alliedChamp = alliedArchive[0]!;
  const rounds: EvolutionRoundReport[] = [];

  for (let gen = 1; gen <= config.generations; gen++) {
    for (const side of ["french", "allied"] as const) {
      const incumbent = side === "french" ? frenchChamp : alliedChamp;
      const oppArchive = side === "french" ? alliedArchive : frenchArchive;

      // Frozen opponent archive: Phase 00 Greedy EV + Phase 00 Tactical v0 + all promoted expectimax checkpoints
      const oppFactories: Array<() => SimPolicy> = [
        () => createGreedyEvPolicy(),
        () =>
          createTacticalPolicy(
            side === "french" ? "tactical-v0-al" : "tactical-v0-fr",
            "Tactical v0",
            side === "french" ? DEFAULT_ALLIED_WEIGHTS : DEFAULT_FRENCH_WEIGHTS
          ),
        ...oppArchive.map(
          (a) => () => createExpectimaxPolicy(a.id, a.id, a.weights)
        ),
      ];

      // Propose candidates on train seeds
      let bestCandWeights = incumbent.weights;
      let bestCandId = incumbent.id;
      let bestTrainScore = -Infinity;

      for (let c = 0; c < config.candidatesPerGen; c++) {
        const cid = `${side === "french" ? "fr" : "al"}-gen${gen}-c${c + 1}`;
        const mutSeed =
          config.rngSeed + gen * 997 + (side === "french" ? 13 : 29) * 101 + c * 37;
        const w = mutateSearchWeights(incumbent.weights, mutSeed, config.mutationScale);
        const ev = evaluateCandidateAgainstArchive(
          side,
          cid,
          w,
          oppFactories,
          config.trainSeeds,
          index
        );
        if (ev.score > bestTrainScore) {
          bestTrainScore = ev.score;
          bestCandWeights = w;
          bestCandId = cid;
        }
      }

      // Paired-seed holdout promotion gate
      const incHold = evaluateCandidateAgainstArchive(
        side,
        incumbent.id,
        incumbent.weights,
        oppFactories,
        config.holdoutSeeds,
        index
      );
      const candHold = evaluateCandidateAgainstArchive(
        side,
        bestCandId,
        bestCandWeights,
        oppFactories,
        config.holdoutSeeds,
        index
      );

      let b = 0;
      let cCount = 0;
      for (let i = 0; i < config.holdoutSeeds.length; i++) {
        if (candHold.perSeedWins[i] && !incHold.perSeedWins[i]) b++;
        if (!candHold.perSeedWins[i] && incHold.perSeedWins[i]) cCount++;
      }
      const mc = mcnemarPaired(b, cCount);

      // Zero-slack win-rate & signed-VP promotion gate
      const promoted =
        candHold.winRate >= incHold.winRate &&
        candHold.meanSignedVp > incHold.meanSignedVp &&
        (candHold.winRate > incHold.winRate ||
          candHold.meanSignedVp >= incHold.meanSignedVp + 1.0);

      const roundReport: EvolutionRoundReport = {
        generation: gen,
        side,
        incumbentId: incumbent.id,
        bestCandidateId: bestCandId,
        promoted,
        holdoutGames: config.holdoutSeeds.length,
        incumbentWinRate: incHold.winRate,
        candidateWinRate: candHold.winRate,
        incumbentMeanNetVp: side === "french" ? incHold.meanSignedVp : -incHold.meanSignedVp,
        candidateMeanNetVp: side === "french" ? candHold.meanSignedVp : -candHold.meanSignedVp,
        mcnemarB: b,
        mcnemarC: cCount,
        mcnemarP: mc.pApproxTwoSided,
      };
      rounds.push(roundReport);
      config.onRoundComplete?.(roundReport);

      if (promoted) {
        const artifact: LineageArtifact = {
          id: bestCandId,
          side,
          generation: gen,
          parentId: incumbent.id,
          rulesPackVersion: index.pack.rulesPackVersion,
          rulesHash: index.pack.rulesHash,
          weights: bestCandWeights,
          archiveScore: candHold.score,
          meanNetVp: side === "french" ? candHold.meanSignedVp : -candHold.meanSignedVp,
          winRate: candHold.winRate,
        };
        if (side === "french") {
          frenchChamp = artifact;
          frenchArchive.push(artifact);
        } else {
          alliedChamp = artifact;
          alliedArchive.push(artifact);
        }
      }
    }
  }

  return {
    frenchChampion: frenchChamp,
    alliedChampion: alliedChamp,
    frenchArchive,
    alliedArchive,
    rounds,
  };
}

export interface ParallelArchiveAsyncConfig {
  generations: number;
  candidatesPerGen: number;
  trainSeeds: readonly number[];
  holdoutSeeds: readonly number[];
  mutationScale: number;
  rngSeed: number;
  workers?: number;
  /** Number of top training finalists sent to the paired holdout gate (default 2) */
  holdoutFinalists?: number;
  /** Halve mutationScale once after this many consecutive flat generations (default 4) */
  annealAfterFlatGens?: number;
  /** Stop early after this many additional flat generations post-annealing (default 2) */
  stopAfterAnnealFlatGens?: number;
  /** Checkpoint callback fired every N generations */
  checkpointEvery?: number;
  /** Optional wall-clock deadline (epoch ms) to exit cleanly before next round */
  deadlineMs?: number;
  /** Optional warm-start champions (e.g. for Stage 4 polish) */
  initialFrenchChampion?: LineageArtifact;
  initialAlliedChampion?: LineageArtifact;
  /** Optional additional frozen archive specs (e.g. Stage 3 champions during Stage 4) */
  extraFrozenFrench?: readonly PolicySpec[];
  extraFrozenAllied?: readonly PolicySpec[];
  /** Prefix for generated candidate IDs (default "p3") */
  idPrefix?: string;
  onRoundComplete?: (report: EvolutionRoundReport) => void;
  onCheckpoint?: (snapshot: {
    generation: number;
    mutationScale: number;
    annealed: boolean;
    frenchChampion: LineageArtifact;
    alliedChampion: LineageArtifact;
    frenchArchive: LineageArtifact[];
    alliedArchive: LineageArtifact[];
    rounds: EvolutionRoundReport[];
  }) => void;
}

function scoreArchiveResults(
  side: Side,
  results: readonly MatchResult[]
): {
  winRate: number;
  score: number;
  meanSignedVp: number;
  perSeedWins: boolean[];
} {
  let wins = 0;
  let scoreSum = 0;
  let signedVpSum = 0;
  const perSeedWins: boolean[] = [];

  for (const res of results) {
    const won = res.winner === side;
    const drew = res.winner === "draw";
    const signedVp = side === "french" ? res.netVp : -res.netVp;
    if (won) wins++;
    scoreSum += (won ? 1.0 : drew ? 0.5 : 0.0) + Math.tanh(signedVp / 35) * 0.25;
    signedVpSum += signedVp;
    perSeedWins.push(won);
  }

  const n = Math.max(1, results.length);
  return {
    winRate: wins / n,
    score: scoreSum / n,
    meanSignedVp: signedVpSum / n,
    perSeedWins,
  };
}

/**
 * High-throughput multi-worker Parallel Archive RSI (Phase 03).
 *
 * Uses `SimWorkerPool` to saturate CPU cores across candidate × seed batches,
 * maintains a top-3 elite pool with crossover + annealed mutation, freezes
 * Phase 00 + Phase 02 + historical checkpoints in the opponent archive, and
 * gates promotions with zero-slack paired holdout tests & McNemar stats.
 */
export async function runParallelArchiveEvolutionAsync(
  index: ScenarioIndex,
  config: ParallelArchiveAsyncConfig,
  existingPool?: SimRunnerPool
): Promise<{
  frenchChampion: LineageArtifact;
  alliedChampion: LineageArtifact;
  frenchArchive: LineageArtifact[];
  alliedArchive: LineageArtifact[];
  rounds: EvolutionRoundReport[];
  stoppedReason: string;
}> {
  const prefix = config.idPrefix ?? "p3";
  const pool = existingPool ?? new SimWorkerPool(config.workers);
  const ownsPool = !existingPool;

  const initFr: LineageArtifact = config.initialFrenchChampion ?? {
    id: `fr-${prefix}-gen0-expectimax-v5`,
    side: "french",
    generation: 0,
    parentId: null,
    rulesPackVersion: index.pack.rulesPackVersion,
    rulesHash: index.pack.rulesHash,
    weights: { ...DEFAULT_SEARCH_FRENCH_WEIGHTS },
    archiveScore: 0,
    meanNetVp: 0,
    winRate: 0,
  };
  const initAl: LineageArtifact = config.initialAlliedChampion ?? {
    id: `al-${prefix}-gen0-expectimax-v5`,
    side: "allied",
    generation: 0,
    parentId: null,
    rulesPackVersion: index.pack.rulesPackVersion,
    rulesHash: index.pack.rulesHash,
    weights: { ...DEFAULT_SEARCH_ALLIED_WEIGHTS },
    archiveScore: 0,
    meanNetVp: 0,
    winRate: 0,
  };

  const frenchArchive: LineageArtifact[] = [initFr];
  const alliedArchive: LineageArtifact[] = [initAl];
  const frenchElites: Array<{ id: string; weights: SearchEvalWeights; score: number }> = [
    { id: initFr.id, weights: initFr.weights, score: 0 },
  ];
  const alliedElites: Array<{ id: string; weights: SearchEvalWeights; score: number }> = [
    { id: initAl.id, weights: initAl.weights, score: 0 },
  ];

  let frenchChamp = initFr;
  let alliedChamp = initAl;
  const rounds: EvolutionRoundReport[] = [];

  let curMutationScale = config.mutationScale;
  let annealed = false;
  let consecutiveFlatGens = 0;
  let stoppedReason = "completed_all_generations";
  const annealAfter = config.annealAfterFlatGens ?? 4;
  const stopAfterAnneal = config.stopAfterAnnealFlatGens ?? 2;
  const holdoutFinalists = Math.max(1, config.holdoutFinalists ?? 2);

  try {
    for (let gen = 1; gen <= config.generations; gen++) {
      if (config.deadlineMs && Date.now() >= config.deadlineMs) {
        stoppedReason = `wall_clock_deadline_at_gen_${gen}`;
        break;
      }

      let promotedThisGen = false;

      for (const side of ["french", "allied"] as const) {
        if (config.deadlineMs && Date.now() >= config.deadlineMs) {
          stoppedReason = `wall_clock_deadline_at_gen_${gen}_${side}`;
          break;
        }

        const incumbent = side === "french" ? frenchChamp : alliedChamp;
        const elites = side === "french" ? frenchElites : alliedElites;
        const oppArchive = side === "french" ? alliedArchive : frenchArchive;
        const extraOpp =
          side === "french" ? config.extraFrozenAllied ?? [] : config.extraFrozenFrench ?? [];

        // Frozen opponent archive: Phase 00 baselines + Frozen Phase 02 Champion + extra + promoted checkpoints
        const oppSpecs: PolicySpec[] = [
          { kind: "greedy-ev" },
          {
            kind: "tactical-v0",
            id: side === "french" ? "tactical-v0-al" : "tactical-v0-fr",
            name: "Tactical v0",
            weights: side === "french" ? DEFAULT_ALLIED_WEIGHTS : DEFAULT_FRENCH_WEIGHTS,
          },
          {
            kind: "expectimax",
            id: side === "french" ? "al-p2-al-gen1-c1" : "fr-p2-expectimax-v2",
            name: side === "french" ? "Phase 02 AL Champion" : "Phase 02 FR Champion",
            weights: side === "french" ? PHASE02_ALLIED_WEIGHTS : PHASE02_FRENCH_WEIGHTS,
          },
          {
            kind: "expectimax",
            id: side === "french" ? "al-p3-al-p3c-g8-c9" : "fr-p3-fr-p3c-g7-c7",
            name: side === "french" ? "Phase 03 AL Champion" : "Phase 03 FR Champion",
            weights: side === "french" ? PHASE03_ALLIED_WEIGHTS : PHASE03_FRENCH_WEIGHTS,
          },
          {
            kind: "expectimax",
            id: side === "french" ? "al-p4-g1-c12" : "fr-p4-gen0-expectimax-v4",
            name: side === "french" ? "Phase 04 AL Champion" : "Phase 04 FR Champion",
            weights: side === "french" ? PHASE04_ALLIED_WEIGHTS : PHASE04_FRENCH_WEIGHTS,
          },
          {
            kind: "expectimax",
            id: side === "french" ? "al-p5b-g6-c2" : "fr-p5b-g5-c13",
            name: side === "french" ? "Phase 05b AL Champion" : "Phase 05b FR Champion",
            weights: side === "french" ? PHASE05B_ALLIED_WEIGHTS : PHASE05B_FRENCH_WEIGHTS,
          },
          {
            kind: "expectimax",
            id: side === "french" ? "al-p6b-g4-c7" : "fr-p6-g10-c10",
            name: side === "french" ? "Phase 06 AL Champion" : "Phase 06 FR Champion",
            weights: side === "french" ? PHASE06_ALLIED_WEIGHTS : PHASE06_FRENCH_WEIGHTS,
          },
          {
            kind: "expectimax",
            id: side === "french" ? "al-p7b-g7-c23" : "fr-p7-g12-c5",
            name: side === "french" ? "Phase 07 AL Champion" : "Phase 07 FR Champion",
            weights: side === "french" ? PHASE07_ALLIED_WEIGHTS : PHASE07_FRENCH_WEIGHTS,
          },
          {
            kind: "expectimax",
            id: side === "french" ? "al-p8b-g8-c15" : "fr-p8c-g5-c23",
            name: side === "french" ? "Phase 08 AL Champion" : "Phase 08 FR Champion",
            weights: side === "french" ? PHASE08_ALLIED_WEIGHTS : PHASE08_FRENCH_WEIGHTS,
          },
          ...extraOpp,
          ...oppArchive.map(
            (a): PolicySpec => ({
              kind: "expectimax",
              id: a.id,
              name: a.id,
              weights: a.weights,
            })
          ),
        ];

        // Propose candidates via elite crossover + multi-scale mutation
        const candidates: Array<{ id: string; weights: SearchEvalWeights }> = [];
        for (let c = 0; c < config.candidatesPerGen; c++) {
          const cid = `${side === "french" ? "fr" : "al"}-${prefix}-g${gen}-c${c + 1}`;
          const mutSeed =
            config.rngSeed + gen * 1009 + (side === "french" ? 13 : 29) * 103 + c * 41;
          let baseW = incumbent.weights;
          // Use elite crossover on half of candidates when >= 2 elites exist
          if (elites.length >= 2 && c % 2 === 1) {
            const partner = elites[1 + (c % (elites.length - 1))]!;
            baseW = crossoverSearchWeights(incumbent.weights, partner.weights, mutSeed ^ 0x5a5a);
          }
          const localScale = c % 4 === 0 ? curMutationScale * 0.65 : curMutationScale;
          const w = mutateSearchWeights(baseW, mutSeed, localScale);
          candidates.push({ id: cid, weights: w });
        }

        // Submit ALL training games in a single parallel worker batch!
        const trainJobs: ParallelGameJob[] = [];
        for (const cand of candidates) {
          const candSpec: PolicySpec = {
            kind: "expectimax",
            id: cand.id,
            name: cand.id,
            weights: cand.weights,
          };
          for (let sIdx = 0; sIdx < config.trainSeeds.length; sIdx++) {
            const seed = config.trainSeeds[sIdx]!;
            const oppSpec = oppSpecs[sIdx % oppSpecs.length]!;
            trainJobs.push(
              side === "french"
                ? { seed, french: candSpec, allied: oppSpec }
                : { seed, french: oppSpec, allied: candSpec }
            );
          }
        }
        const trainAll = await pool.runJobs(trainJobs);

        const rankedTrain: Array<{
          id: string;
          weights: SearchEvalWeights;
          trainScore: number;
          trainWinRate: number;
        }> = [];
        const tLen = config.trainSeeds.length;
        for (let i = 0; i < candidates.length; i++) {
          const slice = trainAll.slice(i * tLen, (i + 1) * tLen);
          const ev = scoreArchiveResults(side, slice);
          rankedTrain.push({
            id: candidates[i]!.id,
            weights: candidates[i]!.weights,
            trainScore: ev.score,
            trainWinRate: ev.winRate,
          });
        }
        rankedTrain.sort((a, b) => b.trainScore - a.trainScore);

        // Update elite pool (keep top 3 diverse weights by training score)
        for (const top of rankedTrain.slice(0, 2)) {
          elites.push({ id: top.id, weights: top.weights, score: top.trainScore });
        }
        elites.sort((a, b) => b.score - a.score);
        if (elites.length > 4) elites.length = 4;

        // Evaluate Incumbent + Top-K training finalists on paired holdout seeds in ONE parallel batch!
        const finalists = rankedTrain.slice(0, Math.min(holdoutFinalists, rankedTrain.length));
        const holdEntities: Array<{ id: string; weights: SearchEvalWeights }> = [
          { id: incumbent.id, weights: incumbent.weights },
          ...finalists.map((f) => ({ id: f.id, weights: f.weights })),
        ];

        const holdJobs: ParallelGameJob[] = [];
        for (const ent of holdEntities) {
          const entSpec: PolicySpec = {
            kind: "expectimax",
            id: ent.id,
            name: ent.id,
            weights: ent.weights,
          };
          for (let sIdx = 0; sIdx < config.holdoutSeeds.length; sIdx++) {
            const seed = config.holdoutSeeds[sIdx]!;
            const oppSpec = oppSpecs[sIdx % oppSpecs.length]!;
            holdJobs.push(
              side === "french"
                ? { seed, french: entSpec, allied: oppSpec }
                : { seed, french: oppSpec, allied: entSpec }
            );
          }
        }
        const holdAll = await pool.runJobs(holdJobs);

        const hLen = config.holdoutSeeds.length;
        const incHold = scoreArchiveResults(side, holdAll.slice(0, hLen));

        // Pick best finalist on holdout
        let bestIdx = 0;
        let bestHold = scoreArchiveResults(side, holdAll.slice(hLen, 2 * hLen));
        for (let fIdx = 1; fIdx < finalists.length; fIdx++) {
          const ev = scoreArchiveResults(side, holdAll.slice((fIdx + 1) * hLen, (fIdx + 2) * hLen));
          if (
            ev.winRate > bestHold.winRate ||
            (ev.winRate === bestHold.winRate && ev.meanSignedVp > bestHold.meanSignedVp)
          ) {
            bestIdx = fIdx;
            bestHold = ev;
          }
        }
        const bestCand = finalists[bestIdx]!;

        let b = 0;
        let cCount = 0;
        for (let i = 0; i < hLen; i++) {
          if (bestHold.perSeedWins[i] && !incHold.perSeedWins[i]) b++;
          if (!bestHold.perSeedWins[i] && incHold.perSeedWins[i]) cCount++;
        }
        const mc = mcnemarPaired(b, cCount);

        // Zero-slack paired holdout promotion gate
        const promoted =
          bestHold.winRate >= incHold.winRate &&
          bestHold.meanSignedVp > incHold.meanSignedVp &&
          (bestHold.winRate > incHold.winRate ||
            bestHold.meanSignedVp >= incHold.meanSignedVp + 1.0);

        const roundReport: EvolutionRoundReport = {
          generation: gen,
          side,
          incumbentId: incumbent.id,
          bestCandidateId: bestCand.id,
          promoted,
          holdoutGames: hLen,
          incumbentWinRate: incHold.winRate,
          candidateWinRate: bestHold.winRate,
          incumbentMeanNetVp: side === "french" ? incHold.meanSignedVp : -incHold.meanSignedVp,
          candidateMeanNetVp: side === "french" ? bestHold.meanSignedVp : -bestHold.meanSignedVp,
          mcnemarB: b,
          mcnemarC: cCount,
          mcnemarP: mc.pApproxTwoSided,
        };
        rounds.push(roundReport);
        config.onRoundComplete?.(roundReport);

        if (promoted) {
          promotedThisGen = true;
          const artifact: LineageArtifact = {
            id: bestCand.id,
            side,
            generation: gen,
            parentId: incumbent.id,
            rulesPackVersion: index.pack.rulesPackVersion,
            rulesHash: index.pack.rulesHash,
            weights: bestCand.weights,
            archiveScore: bestHold.score,
            meanNetVp: side === "french" ? bestHold.meanSignedVp : -bestHold.meanSignedVp,
            winRate: bestHold.winRate,
          };
          if (side === "french") {
            frenchChamp = artifact;
            frenchArchive.push(artifact);
          } else {
            alliedChamp = artifact;
            alliedArchive.push(artifact);
          }
          // Pin promoted champion at top of elite pool
          elites.unshift({ id: artifact.id, weights: artifact.weights, score: 100 + gen });
          if (elites.length > 4) elites.length = 4;
        }
      }

      if (config.checkpointEvery && gen % config.checkpointEvery === 0) {
        config.onCheckpoint?.({
          generation: gen,
          mutationScale: curMutationScale,
          annealed,
          frenchChampion: frenchChamp,
          alliedChampion: alliedChamp,
          frenchArchive: [...frenchArchive],
          alliedArchive: [...alliedArchive],
          rounds: [...rounds],
        });
      }

      if (promotedThisGen) {
        consecutiveFlatGens = 0;
      } else {
        consecutiveFlatGens++;
        if (!annealed && consecutiveFlatGens >= annealAfter) {
          curMutationScale = Number((curMutationScale * 0.5).toFixed(4));
          annealed = true;
          consecutiveFlatGens = 0;
        } else if (annealed && consecutiveFlatGens >= stopAfterAnneal) {
          stoppedReason = `early_stop_flat_after_anneal_gen_${gen}`;
          break;
        }
      }
    }
  } finally {
    if (ownsPool) {
      await pool.close();
    }
  }

  return {
    frenchChampion: frenchChamp,
    alliedChampion: alliedChamp,
    frenchArchive,
    alliedArchive,
    rounds,
    stoppedReason,
  };
}
