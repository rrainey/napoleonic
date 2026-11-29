/**
 * Parallel French & Allied RSI Evolution Harness (locked-evaluator contract).
 *
 * Key architectural safeguards (from docs/research/reports/Austerlitz RSI architecture options.md):
 * 1. Rules pack & evaluator are frozen in `@napoleonic/engine` and `@napoleonic/sim`.
 * 2. Both French and Allied lineages evolve in parallel against a FROZEN OPPONENT ARCHIVE
 *    (Phase 00 baselines + promoted historical checkpoints), never solely against the latest copy.
 * 3. Candidates are promoted only if they clear a held-out paired-seed gate with positive
 *    Net VP / win-rate improvement and zero rules errors.
 */

import { nextFloat } from "@napoleonic/engine";
import type { ScenarioIndex, Side } from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  createGreedyEvPolicy,
  createTacticalPolicy,
  mcnemarPaired,
  playGame,
  wilson95,
  type SimPolicy,
  type TacticalWeights,
} from "@napoleonic/sim";

export interface LineageArtifact {
  id: string;
  side: Side;
  generation: number;
  parentId: string | null;
  rulesPackVersion: string;
  rulesHash: string;
  weights: TacticalWeights;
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

const WEIGHT_KEYS: ReadonlyArray<keyof TacticalWeights> = [
  "pratzenWeight",
  "westBankWeight",
  "northAnchorWeight",
  "elevationWeight",
  "defenseTerrainWeight",
  "contactAggression",
  "artyCrestBonus",
  "demorCautionWeight",
  "combatAttackerLossRisk",
  "combatMinOptionalEv",
  "combatDemorTipBonus",
  "advanceAggression",
];

export function mutateWeights(
  base: TacticalWeights,
  seed: number,
  scale = 0.25
): TacticalWeights {
  let rng = seed >>> 0 || 1;
  const out: TacticalWeights = { ...base };
  // Perturb 3-4 randomly selected coordinates cleanly inside sane positive bounds
  for (const key of WEIGHT_KEYS) {
    const r1 = nextFloat(rng);
    rng = r1.nextState;
    if (r1.value > 0.35) continue;
    const r2 = nextFloat(rng);
    rng = r2.nextState;
    const factor = 1 + (r2.value * 2 - 1) * scale;
    const nextVal = Number((out[key] * factor).toFixed(4));
    out[key] = Math.max(0.05, Math.min(6.0, nextVal));
  }
  return out;
}

export function evaluateCandidateAgainstArchive(
  side: Side,
  candidateId: string,
  weights: TacticalWeights,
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
    const cand = createTacticalPolicy(candidateId, candidateId, weights);
    const res =
      side === "french"
        ? playGame(cand, opp, seed, index)
        : playGame(opp, cand, seed, index);

    const won = res.winner === side;
    const drew = res.winner === "draw";
    const signedVp = side === "french" ? res.netVp : -res.netVp;
    if (won) wins++;
    scoreSum += (won ? 1.0 : drew ? 0.5 : 0.0) + Math.tanh(signedVp / 30) * 0.25;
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
      id: "fr-gen0-tactical-v0",
      side: "french",
      generation: 0,
      parentId: null,
      rulesPackVersion: index.pack.rulesPackVersion,
      rulesHash: index.pack.rulesHash,
      weights: { ...DEFAULT_FRENCH_WEIGHTS },
      archiveScore: 0,
      meanNetVp: 0,
      winRate: 0,
    },
  ];
  const alliedArchive: LineageArtifact[] = [
    {
      id: "al-gen0-tactical-v0",
      side: "allied",
      generation: 0,
      parentId: null,
      rulesPackVersion: index.pack.rulesPackVersion,
      rulesHash: index.pack.rulesHash,
      weights: { ...DEFAULT_ALLIED_WEIGHTS },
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

      // Frozen opponent mix: Greedy EV + all promoted historical checkpoints (incl. latest opposite champion)
      const oppFactories: Array<() => SimPolicy> = [
        () => createGreedyEvPolicy(),
        ...oppArchive.map(
          (a) => () => createTacticalPolicy(a.id, a.id, a.weights)
        ),
      ];

      // Propose candidates on train seeds
      let bestCandWeights = incumbent.weights;
      let bestCandId = incumbent.id;
      let bestTrainScore = -Infinity;

      for (let c = 0; c < config.candidatesPerGen; c++) {
        const cid = `${side === "french" ? "fr" : "al"}-gen${gen}-c${c + 1}`;
        const mutSeed = config.rngSeed + gen * 997 + (side === "french" ? 13 : 29) * 101 + c * 37;
        const w = mutateWeights(incumbent.weights, mutSeed, config.mutationScale);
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

      // Paired-seed holdout promotion gate (candidate vs incumbent on held-out seeds)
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

      // Promote only with zero-slack win-rate & signed-VP gain on held-out seeds
      const promoted =
        candHold.winRate >= incHold.winRate &&
        candHold.meanSignedVp > incHold.meanSignedVp &&
        (candHold.winRate > incHold.winRate || candHold.meanSignedVp >= incHold.meanSignedVp + 1.0);

      rounds.push({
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
      });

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

  // Silence unused import if wilson95 used by callers
  void wilson95;
  return {
    frenchChampion: frenchChamp,
    alliedChampion: alliedChamp,
    frenchArchive,
    alliedArchive,
    rounds,
  };
}
