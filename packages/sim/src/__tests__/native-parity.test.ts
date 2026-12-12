import { describe, expect, it } from "vitest";
import { getAusterlitzIndex, getLignyIndex } from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  DEFAULT_SEARCH_ALLIED_WEIGHTS,
  DEFAULT_SEARCH_FRENCH_WEIGHTS,
  createExpectimaxPolicy,
  createGreedyEvPolicy,
  createRandomLegalPolicy,
  createTacticalPolicy,
  playGame,
  type MatchResult,
} from "../index";
import {
  NativeSimPool,
  isNativeCpuAvailable,
  isNativeCudaAvailable,
  runCudaBatchJobs,
  type ParallelGameJob,
} from "../parallel/pool";
import promoted from "../policies/promoted-champions.json";
import promotedLigny from "../policies/promoted-ligny-champions.json";

function assertMatchExact(actual: MatchResult, expected: MatchResult, label: string): void {
  expect(actual.seed, `${label} seed`).toBe(expected.seed);
  expect(actual.winner, `${label} winner`).toBe(expected.winner);
  expect(actual.outcome, `${label} outcome`).toBe(expected.outcome);
  expect(actual.frenchVp, `${label} frenchVp`).toBe(expected.frenchVp);
  expect(actual.alliedVp, `${label} alliedVp`).toBe(expected.alliedVp);
  expect(actual.netVp, `${label} netVp`).toBe(expected.netVp);
  expect(actual.actionsTaken, `${label} actionsTaken`).toBe(expected.actionsTaken);
  expect(actual.turnsPlayed, `${label} turnsPlayed`).toBe(expected.turnsPlayed);
  expect(actual.frenchParentsDemoralized, `${label} frDemor`).toBe(
    expected.frenchParentsDemoralized
  );
  expect(actual.alliedParentsDemoralized, `${label} alDemor`).toBe(
    expected.alliedParentsDemoralized
  );
  expect(actual.frenchIsolatedEvents, `${label} frIso`).toBe(expected.frenchIsolatedEvents);
  expect(actual.alliedIsolatedEvents, `${label} alIso`).toBe(expected.alliedIsolatedEvents);
  expect(actual.breakdown.pocketedAlliedCs, `${label} pocketedCs`).toBe(
    expected.breakdown.pocketedAlliedCs
  );
  expect(actual.breakdown.westBankAlliedInfCs, `${label} westBankCs`).toBe(
    expected.breakdown.westBankAlliedInfCs
  );
  expect(actual.breakdown.frenchReserveShattered, `${label} frResShat`).toBe(
    expected.breakdown.frenchReserveShattered
  );
  expect(actual.breakdown.brunnRoadCut, `${label} brunnRoadCut`).toBe(
    expected.breakdown.brunnRoadCut
  );
}

describe("Native C++20 & CUDA Parity vs Canonical TypeScript Engine", () => {
  const index = getAusterlitzIndex();

  it.skipIf(!isNativeCpuAvailable())(
    "matches TypeScript bit-for-bit across random-legal, greedy-ev, and tactical-v0 (20 seeds each)",
    async () => {
      const seeds = Array.from({ length: 20 }, (_, i) => 2000 + i * 29);
      const pool = new NativeSimPool(8);
      try {
        // 1. random-legal
        const randJobs: ParallelGameJob[] = seeds.map((seed) => ({
          seed,
          french: { kind: "random-legal", seed: 101 },
          allied: { kind: "random-legal", seed: 202 },
        }));
        const randNative = await pool.runJobs(randJobs);
        for (let i = 0; i < seeds.length; i++) {
          const ts = playGame(
            createRandomLegalPolicy(101),
            createRandomLegalPolicy(202),
            seeds[i]!,
            index
          );
          assertMatchExact(randNative[i]!, ts, `random-legal seed=${seeds[i]}`);
        }

        // 2. greedy-ev
        const greedyJobs: ParallelGameJob[] = seeds.map((seed) => ({
          seed,
          french: { kind: "greedy-ev" },
          allied: { kind: "greedy-ev" },
        }));
        const greedyNative = await pool.runJobs(greedyJobs);
        for (let i = 0; i < seeds.length; i++) {
          const ts = playGame(createGreedyEvPolicy(), createGreedyEvPolicy(), seeds[i]!, index);
          assertMatchExact(greedyNative[i]!, ts, `greedy-ev seed=${seeds[i]}`);
        }

        // 3. tactical-v0
        const tacJobs: ParallelGameJob[] = seeds.map((seed) => ({
          seed,
          french: {
            kind: "tactical-v0",
            id: "tac-fr",
            name: "Tactical FR",
            weights: DEFAULT_FRENCH_WEIGHTS,
          },
          allied: {
            kind: "tactical-v0",
            id: "tac-al",
            name: "Tactical AL",
            weights: DEFAULT_ALLIED_WEIGHTS,
          },
        }));
        const tacNative = await pool.runJobs(tacJobs);
        for (let i = 0; i < seeds.length; i++) {
          const ts = playGame(
            createTacticalPolicy("tac-fr", "Tactical FR", DEFAULT_FRENCH_WEIGHTS),
            createTacticalPolicy("tac-al", "Tactical AL", DEFAULT_ALLIED_WEIGHTS),
            seeds[i]!,
            index
          );
          assertMatchExact(tacNative[i]!, ts, `tactical-v0 seed=${seeds[i]}`);
        }
      } finally {
        await pool.close();
      }
    },
    60_000
  );

  it.skipIf(!isNativeCpuAvailable())(
    "matches TypeScript bit-for-bit on expectimax-v5 promoted v1.3 champions & defaults",
    async () => {
      const seeds = [1000, 1017, 1034, 1051, 1068, 1085];
      const pool = new NativeSimPool(6);
      try {
        // Default v5 weights
        const defJobs: ParallelGameJob[] = seeds.map((seed) => ({
          seed,
          french: {
            kind: "expectimax",
            id: "exp-def-fr",
            name: "Exp Def FR",
            weights: DEFAULT_SEARCH_FRENCH_WEIGHTS,
          },
          allied: {
            kind: "expectimax",
            id: "exp-def-al",
            name: "Exp Def AL",
            weights: DEFAULT_SEARCH_ALLIED_WEIGHTS,
          },
        }));
        const defNative = await pool.runJobs(defJobs);
        for (let i = 0; i < seeds.length; i++) {
          const ts = playGame(
            createExpectimaxPolicy("exp-def-fr", "Exp Def FR", DEFAULT_SEARCH_FRENCH_WEIGHTS),
            createExpectimaxPolicy("exp-def-al", "Exp Def AL", DEFAULT_SEARCH_ALLIED_WEIGHTS),
            seeds[i]!,
            index
          );
          assertMatchExact(defNative[i]!, ts, `expectimax-v5-default seed=${seeds[i]}`);
        }

        // Promoted Phase 05b v1.3 champions
        const champJobs: ParallelGameJob[] = seeds.slice(0, 4).map((seed) => ({
          seed,
          french: {
            kind: "expectimax",
            id: promoted.french.id,
            name: promoted.french.id,
            weights: promoted.french.weights,
          },
          allied: {
            kind: "expectimax",
            id: promoted.allied.id,
            name: promoted.allied.id,
            weights: promoted.allied.weights,
          },
        }));
        const champNative = await pool.runJobs(champJobs);
        for (let i = 0; i < champJobs.length; i++) {
          const ts = playGame(
            createExpectimaxPolicy(promoted.french.id, promoted.french.id, promoted.french.weights),
            createExpectimaxPolicy(promoted.allied.id, promoted.allied.id, promoted.allied.weights),
            champJobs[i]!.seed,
            index
          );
          assertMatchExact(champNative[i]!, ts, `expectimax-v5-promoted seed=${champJobs[i]!.seed}`);
        }

        // Phase 07 expectimax-v7 (learned 48->64->32->1 neural value net enabled!)
        const v7FrW = {
          ...promoted.french.weights,
          counterReplyWeight: 1.0,
          voluntaryOddsWeight: 0.45,
          endgameTempoWeight: 0.8,
          valueNetWeight: 1.0,
        };
        const v7AlW = {
          ...promoted.allied.weights,
          counterReplyWeight: 0.85,
          voluntaryOddsWeight: 0.45,
          endgameTempoWeight: 0.8,
          valueNetWeight: 1.0,
        };
        const v7Jobs: ParallelGameJob[] = [1000, 1034, 1068, 1102].map((seed) => ({
          seed,
          french: { kind: "expectimax", id: "v7-fr", name: "v7-fr", weights: v7FrW },
          allied: { kind: "expectimax", id: "v7-al", name: "v7-al", weights: v7AlW },
        }));
        const v7Native = await pool.runJobs(v7Jobs);
        for (let i = 0; i < v7Jobs.length; i++) {
          const ts = playGame(
            createExpectimaxPolicy("v7-fr", "v7-fr", v7FrW),
            createExpectimaxPolicy("v7-al", "v7-al", v7AlW),
            v7Jobs[i]!.seed,
            index
          );
          assertMatchExact(v7Native[i]!, ts, `expectimax-v7-nn seed=${v7Jobs[i]!.seed}`);
        }
        // Phase 08 expectimax-v8 (64->128->64->1 tactical neural net v2 + critical-unit coordinate-ascent refinement!)
        const v8FrW = {
          ...promoted.french.weights,
          valueNetWeight: 0,
          valueNetV8Weight: 1.0,
          unitRefineWeight: 1.0,
        };
        const v8AlW = {
          ...promoted.allied.weights,
          valueNetWeight: 0,
          valueNetV8Weight: 1.0,
          unitRefineWeight: 1.0,
        };
        const v8Jobs: ParallelGameJob[] = [1000, 1034, 1068, 1102].map((seed) => ({
          seed,
          french: { kind: "expectimax", id: "v8-fr", name: "v8-fr", weights: v8FrW },
          allied: { kind: "expectimax", id: "v8-al", name: "v8-al", weights: v8AlW },
        }));
        const v8Native = await pool.runJobs(v8Jobs);
        for (let i = 0; i < v8Jobs.length; i++) {
          const ts = playGame(
            createExpectimaxPolicy("v8-fr", "v8-fr", v8FrW),
            createExpectimaxPolicy("v8-al", "v8-al", v8AlW),
            v8Jobs[i]!.seed,
            index
          );
          assertMatchExact(v8Native[i]!, ts, `expectimax-v8-nn seed=${v8Jobs[i]!.seed}`);
        }

        // Phase 09 expectimax-v9 (Generation-3 neural value net v3 + true full-turn opponent-reply lookahead!)
        const v9FrW = {
          ...promoted.french.weights,
          valueNetWeight: 0,
          valueNetV8Weight: 0,
          valueNetV9Weight: 1.4,
          oppReplyWeight: 1.0,
        };
        const v9AlW = {
          ...promoted.allied.weights,
          valueNetWeight: 0,
          valueNetV8Weight: 0,
          valueNetV9Weight: 1.4,
          oppReplyWeight: 1.0,
        };
        const v9Jobs: ParallelGameJob[] = [1000, 1034, 1068].map((seed) => ({
          seed,
          french: { kind: "expectimax", id: "v9-fr", name: "v9-fr", weights: v9FrW },
          allied: { kind: "expectimax", id: "v9-al", name: "v9-al", weights: v9AlW },
        }));
        const v9Native = await pool.runJobs(v9Jobs);
        for (let i = 0; i < v9Jobs.length; i++) {
          const ts = playGame(
            createExpectimaxPolicy("v9-fr", "v9-fr", v9FrW),
            createExpectimaxPolicy("v9-al", "v9-al", v9AlW),
            v9Jobs[i]!.seed,
            index
          );
          assertMatchExact(v9Native[i]!, ts, `expectimax-v9-reply seed=${v9Jobs[i]!.seed}`);
        }
      } finally {
        await pool.close();
      }
    },
    120_000
  );

  it.skipIf(!isNativeCudaAvailable())(
    "matches TypeScript bit-for-bit on NVIDIA CUDA GPU across random-legal, greedy-ev, and tactical-v0",
    async () => {
      const seeds = Array.from({ length: 15 }, (_, i) => 3000 + i * 31);
      const jobs: ParallelGameJob[] = [
        ...seeds.map((seed): ParallelGameJob => ({
          seed,
          french: { kind: "random-legal", seed: 101 },
          allied: { kind: "random-legal", seed: 202 },
        })),
        ...seeds.map((seed): ParallelGameJob => ({
          seed,
          french: { kind: "greedy-ev" },
          allied: { kind: "greedy-ev" },
        })),
        ...seeds.map((seed): ParallelGameJob => ({
          seed,
          french: {
            kind: "tactical-v0",
            id: "tac-fr",
            name: "Tactical FR",
            weights: DEFAULT_FRENCH_WEIGHTS,
          },
          allied: {
            kind: "tactical-v0",
            id: "tac-al",
            name: "Tactical AL",
            weights: DEFAULT_ALLIED_WEIGHTS,
          },
        })),
      ];

      const { results: cudaRes } = await runCudaBatchJobs(jobs);
      expect(cudaRes.length).toBe(jobs.length);

      for (let i = 0; i < seeds.length; i++) {
        const tsRand = playGame(
          createRandomLegalPolicy(101),
          createRandomLegalPolicy(202),
          seeds[i]!,
          index
        );
        assertMatchExact(cudaRes[i]!, tsRand, `CUDA random-legal seed=${seeds[i]}`);

        const tsGreedy = playGame(createGreedyEvPolicy(), createGreedyEvPolicy(), seeds[i]!, index);
        assertMatchExact(cudaRes[seeds.length + i]!, tsGreedy, `CUDA greedy-ev seed=${seeds[i]}`);

        const tsTac = playGame(
          createTacticalPolicy("tac-fr", "Tactical FR", DEFAULT_FRENCH_WEIGHTS),
          createTacticalPolicy("tac-al", "Tactical AL", DEFAULT_ALLIED_WEIGHTS),
          seeds[i]!,
          index
        );
        assertMatchExact(cudaRes[2 * seeds.length + i]!, tsTac, `CUDA tactical-v0 seed=${seeds[i]}`);
      }
    },
    60_000
  );

  it(
    "matches TypeScript bit-for-bit on Ligny v1.0 across random-legal, greedy-ev, tactical-v0, and expectimax-v5",
    async () => {
      if (!isNativeCpuAvailable()) return;
      const lignyIndex = getLignyIndex();
      const pool = new NativeSimPool(8, { scenarioId: "ligny" });
      try {
        const seeds = [1815, 1816, 1817, 1818, 1819];
        const fastJobs: ParallelGameJob[] = [
          ...seeds.map((seed): ParallelGameJob => ({
            seed,
            french: { kind: "random-legal", seed: 701 },
            allied: { kind: "random-legal", seed: 907 },
          })),
          ...seeds.map((seed): ParallelGameJob => ({
            seed,
            french: { kind: "greedy-ev" },
            allied: { kind: "greedy-ev" },
          })),
          ...seeds.map((seed): ParallelGameJob => ({
            seed,
            french: { kind: "tactical-v0", id: "tac-fr", name: "Tactical FR", weights: DEFAULT_FRENCH_WEIGHTS },
            allied: { kind: "tactical-v0", id: "tac-al", name: "Tactical AL", weights: DEFAULT_ALLIED_WEIGHTS },
          })),
          ...seeds.slice(0, 3).map((seed): ParallelGameJob => ({
            seed,
            french: { kind: "expectimax", id: "exp-fr", name: "Exp FR", weights: DEFAULT_SEARCH_FRENCH_WEIGHTS },
            allied: { kind: "expectimax", id: "exp-al", name: "Exp AL", weights: DEFAULT_SEARCH_ALLIED_WEIGHTS },
          })),
          ...seeds.slice(0, 3).map((seed): ParallelGameJob => ({
            seed,
            french: {
              kind: "expectimax",
              id: promotedLigny.french.id,
              name: promotedLigny.french.id,
              weights: promotedLigny.french.weights,
            },
            allied: {
              kind: "expectimax",
              id: promotedLigny.allied.id,
              name: promotedLigny.allied.id,
              weights: promotedLigny.allied.weights,
            },
          })),
        ];

        const nativeRes = await pool.runJobs(fastJobs);
        expect(nativeRes.length).toBe(fastJobs.length);

        for (let i = 0; i < seeds.length; i++) {
          assertMatchExact(
            nativeRes[i]!,
            playGame(createRandomLegalPolicy(701), createRandomLegalPolicy(907), seeds[i]!, lignyIndex),
            `Ligny random-legal seed=${seeds[i]}`
          );
          assertMatchExact(
            nativeRes[seeds.length + i]!,
            playGame(createGreedyEvPolicy(), createGreedyEvPolicy(), seeds[i]!, lignyIndex),
            `Ligny greedy-ev seed=${seeds[i]}`
          );
          assertMatchExact(
            nativeRes[2 * seeds.length + i]!,
            playGame(
              createTacticalPolicy("tac-fr", "Tactical FR", DEFAULT_FRENCH_WEIGHTS),
              createTacticalPolicy("tac-al", "Tactical AL", DEFAULT_ALLIED_WEIGHTS),
              seeds[i]!,
              lignyIndex
            ),
            `Ligny tactical-v0 seed=${seeds[i]}`
          );
        }
        for (let i = 0; i < 3; i++) {
          assertMatchExact(
            nativeRes[3 * seeds.length + i]!,
            playGame(
              createExpectimaxPolicy("exp-fr", "Exp FR", DEFAULT_SEARCH_FRENCH_WEIGHTS),
              createExpectimaxPolicy("exp-al", "Exp AL", DEFAULT_SEARCH_ALLIED_WEIGHTS),
              seeds[i]!,
              lignyIndex
            ),
            `Ligny expectimax-v5 seed=${seeds[i]}`
          );
          assertMatchExact(
            nativeRes[3 * seeds.length + 3 + i]!,
            playGame(
              createExpectimaxPolicy(
                promotedLigny.french.id,
                promotedLigny.french.id,
                promotedLigny.french.weights
              ),
              createExpectimaxPolicy(
                promotedLigny.allied.id,
                promotedLigny.allied.id,
                promotedLigny.allied.weights
              ),
              seeds[i]!,
              lignyIndex
            ),
            `Ligny Phase 02 Neural Champion seed=${seeds[i]}`
          );
        }
      } finally {
        await pool.close();
      }
    },
    90_000
  );
});
