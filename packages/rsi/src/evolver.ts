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
  createExpectimaxPolicy,
  createGreedyEvPolicy,
  createTacticalPolicy,
  mcnemarPaired,
  playGame,
  type SearchEvalWeights,
  type SimPolicy,
} from "@napoleonic/sim";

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
];

export function mutateSearchWeights(
  base: SearchEvalWeights,
  seed: number,
  scale = 0.28
): SearchEvalWeights {
  let rng = seed >>> 0 || 1;
  const out: SearchEvalWeights = { ...base };
  let mutated = 0;
  for (const key of MUTABLE_KEYS) {
    const r1 = nextFloat(rng);
    rng = r1.nextState;
    if (r1.value > 0.38) continue;
    const r2 = nextFloat(rng);
    rng = r2.nextState;
    const factor = 1 + (r2.value * 2 - 1) * scale;
    const curVal = out[key] ?? 1.0;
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
