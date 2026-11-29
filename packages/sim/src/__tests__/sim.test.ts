import { describe, expect, it } from "vitest";
import { getAusterlitzIndex } from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  createGreedyEvPolicy,
  createRandomLegalPolicy,
  createTacticalPolicy,
  mcnemarPaired,
  playGame,
  wilson95,
} from "../index";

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
});
