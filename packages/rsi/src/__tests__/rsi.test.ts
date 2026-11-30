import { describe, expect, it } from "vitest";
import { getAusterlitzIndex } from "@napoleonic/engine";
import { runParallelEvolution } from "../index";

describe("@napoleonic/rsi", () => {
  it("runs a smoke parallel French & Allied archive evolution generation cleanly", () => {
    const index = getAusterlitzIndex();
    const out = runParallelEvolution(index, {
      generations: 1,
      candidatesPerGen: 1,
      trainSeeds: [101],
      holdoutSeeds: [201],
      mutationScale: 0.25,
      rngSeed: 42,
    });
    expect(out.rounds.length).toBe(2);
    expect(out.frenchChampion.rulesPackVersion).toBe(index.pack.rulesPackVersion);
    expect(out.alliedChampion.rulesPackVersion).toBe(index.pack.rulesPackVersion);
  }, 30_000);
});
