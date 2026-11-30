import { describe, expect, it } from "vitest";
import { getAusterlitzIndex } from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  DEFAULT_SEARCH_ALLIED_WEIGHTS,
  DEFAULT_SEARCH_FRENCH_WEIGHTS,
  createExpectimaxPolicy,
  createGreedyEvPolicy,
  createRandomLegalPolicy,
  createTacticalPolicy,
  mcnemarPaired,
  playGame,
  runBatch,
  wilson95,
} from "../index";
import { runBatchParallel } from "../parallel/pool";

describe("@napoleonic/sim", () => {
  const index = getAusterlitzIndex();

  it("runs a full deterministic game between Tactical v0 French and Allied", () => {
    const fr = createTacticalPolicy("tactical-v0-fr", "Tactical v0 FR", DEFAULT_FRENCH_WEIGHTS);
    const al = createTacticalPolicy("tactical-v0-al", "Tactical v0 AL", DEFAULT_ALLIED_WEIGHTS);
    const r1 = playGame(fr, al, 1001, index);
    const r2 = playGame(fr, al, 1001, index);
    expect(r1.turnsPlayed).toBe(10);
    expect(r1.netVp).toBe(r2.netVp);
    expect(r1.outcome).toBe(r2.outcome);
  });

  it("runs greedy-ev vs random-legal cleanly and computes statistical intervals", () => {
    const res = playGame(createGreedyEvPolicy(), createRandomLegalPolicy(55), 2002, index);
    expect(res.turnsPlayed).toBe(10);
    const w = wilson95(25, 40);
    expect(w.rate).toBeCloseTo(0.625, 5);
    expect(w.low).toBeLessThan(w.rate);
    expect(w.high).toBeGreaterThan(w.rate);
    const mc = mcnemarPaired(12, 2);
    expect(mc.pApproxTwoSided).toBeLessThan(0.05);
  });

  it("matches single-threaded runBatch bit-for-bit across 5 seeds using SimWorkerPool", async () => {
    const seeds = [1001, 1018, 1035, 1052, 1069];
    const syncRes = runBatch(
      () => createExpectimaxPolicy("fr-v3", "fr-v3", DEFAULT_SEARCH_FRENCH_WEIGHTS),
      () => createExpectimaxPolicy("al-v3", "al-v3", DEFAULT_SEARCH_ALLIED_WEIGHTS),
      seeds,
      index
    );
    const parRes = await runBatchParallel(
      { kind: "expectimax", id: "fr-v3", name: "fr-v3", weights: DEFAULT_SEARCH_FRENCH_WEIGHTS },
      { kind: "expectimax", id: "al-v3", name: "al-v3", weights: DEFAULT_SEARCH_ALLIED_WEIGHTS },
      seeds,
      index,
      4
    );
    expect(parRes.games).toBe(5);
    expect(parRes.meanNetVp).toBe(syncRes.meanNetVp);
    for (let i = 0; i < seeds.length; i++) {
      expect(parRes.results[i]!.netVp).toBe(syncRes.results[i]!.netVp);
      expect(parRes.results[i]!.winner).toBe(syncRes.results[i]!.winner);
      expect(parRes.results[i]!.outcome).toBe(syncRes.results[i]!.outcome);
      expect(parRes.results[i]!.actionsTaken).toBe(syncRes.results[i]!.actionsTaken);
    }
  }, 30_000);
});
