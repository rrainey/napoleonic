import { describe, expect, it } from "vitest";
import {
  AUSTERLITZ_PACK,
  applyAction,
  applyActionMutating,
  areInContact,
  canArtilleryBombardHex,
  cloneState,
  computeReachableHexes,
  computeSuppliedHexes,
  computeVictoryBreakdown,
  createInitialState,
  getAusterlitzIndex,
  hexDistance,
  isUnitInSupply,
  listLegalActions,
  previewAttack,
  recordUnitElimination,
  recordUnitRetreatStrain,
  stepMpCost,
} from "../index";

describe("Austerlitz v1.0 Engine", () => {
  const index = getAusterlitzIndex();

  it("loads canonical Austerlitz scenario pack with verified totals and split IV Corps", () => {
    expect(AUSTERLITZ_PACK.rulesPackVersion).toBe("austerlitz-v1.0");
    expect(AUSTERLITZ_PACK.hexScaleMeters).toBe(400);
    expect(AUSTERLITZ_PACK.cols).toBe(31);
    expect(AUSTERLITZ_PACK.rows).toBe(34);
    expect(AUSTERLITZ_PACK.units.length).toBe(62);
    expect(AUSTERLITZ_PACK.parents.length).toBe(16);

    const frenchCs = AUSTERLITZ_PACK.units
      .filter((u) => u.side === "french")
      .reduce((s, u) => s + u.combatStrength, 0);
    const alliedCs = AUSTERLITZ_PACK.units
      .filter((u) => u.side === "allied")
      .reduce((s, u) => s + u.combatStrength, 0);
    expect(frenchCs).toBe(98);
    expect(alliedCs).toBe(110);

    // St-Hilaire and Vandamme are separate parents
    expect(index.parentDefById.get("fr_st_hilaire")).toBeDefined();
    expect(index.parentDefById.get("fr_vandamme")).toBeDefined();
    expect(index.unitDefById.get("au-fr-sthilaire")!.parentId).toBe("fr_st_hilaire");
    expect(index.unitDefById.get("au-fr-vandamme")!.parentId).toBe("fr_vandamme");

    // Five Goldbach bridges
    const bridges = AUSTERLITZ_PACK.streamEdges.filter((e) => e.crossing === "bridge");
    expect(bridges.length).toBe(5);
  });

  it("enforces impassable streams, bridges, uphill +1 MP, and road uphill negation", () => {
    // Sokolnitz (0724) and its east neighbor (0824) are separated by an impassable Goldbach edge
    expect(index.isImpassableStreamEdge(724, 824)).toBe(true);
    expect(stepMpCost(724, 824, index)).toBeNull();
    expect(areInContact(724, 824, index)).toBe(false);

    // Sokolnitz castle (0723) SE bridge -> (0823) is crossable at 1 MP and transmits contact
    expect(index.isImpassableStreamEdge(723, 823)).toBe(false);
    expect(stepMpCost(723, 823, index)).toBe(1);
    expect(areInContact(723, 823, index)).toBe(true);

    // Uphill Low -> Shoulder off-road costs 2 MP; on-road costs 1 MP
    const pratzen = index.pack.objectives.pratzenVillageHex; // 1617 (shoulder)
    const pratzenDef = index.hexById.get(pratzen)!;
    expect(pratzenDef.elevation).toBe("shoulder");
    const nbs = index.neighborsById.get(pratzen)!;
    const lowRoadNb = nbs.find(
      (h) => index.hexById.get(h)!.elevation === "low" && index.isRoadConnected(h, pratzen)
    );
    const lowOffRoadNb = nbs.find(
      (h) => index.hexById.get(h)!.elevation === "low" && !index.isRoadConnected(h, pratzen)
    );
    if (lowRoadNb !== undefined) {
      expect(stepMpCost(lowRoadNb, pratzen, index)).toBe(1);
    }
    if (lowOffRoadNb !== undefined) {
      expect(stepMpCost(lowOffRoadNb, pratzen, index)).toBe(2);
    }
    // Downhill always costs 1 MP
    if (lowOffRoadNb !== undefined) {
      expect(stepMpCost(pratzen, lowOffRoadNb, index)).toBe(1);
    }
  });

  it("allows Friant to enter at 0127 on Turn 2 and reach Telnitz (0427) in the same turn", () => {
    let state = createInitialState(index, { seed: 42 });
    // Advance to Turn 2 French Movement
    state = applyAction(state, { type: "END_MOVEMENT" }, index);
    state = applyAction(state, { type: "END_COMBAT" }, index);
    state = applyAction(state, { type: "END_MOVEMENT" }, index);
    state = applyAction(state, { type: "END_COMBAT" }, index);
    expect(state.turn).toBe(2);
    expect(state.phase).toBe("french_movement");

    state = applyAction(state, { type: "ENTER_REINFORCEMENT", unitId: "au-fr-friant" }, index);
    const friant = state.units.find((u) => u.id === "au-fr-friant")!;
    expect(friant.hex).toBe(127);
    expect(friant.mpSpent).toBe(1);

    const { costs } = computeReachableHexes(state, friant, index);
    expect(costs.get(427)).toBe(3); // 0127 -> 0227 -> 0327 -> 0427 = 3 MP remaining -> total 4 MP!
  });

  it("applies uphill -1 shift without 4x super-stacking in Pratzen village and grants Crest range-3 bombardment", () => {
    const state = createInitialState(index, { seed: 7 });
    state.phase = "french_combat";
    // Place Vandamme (8 CS) on Low ground north of Pratzen (1616 -> check low) adjacent to Vodniansky (5 CS) on Pratzen (1617, shoulder, building)
    const vandamme = state.units.find((u) => u.id === "au-fr-vandamme")!;
    const pratzen = index.pack.objectives.pratzenVillageHex; // 1617
    const lowNb = index.neighborsById
      .get(pratzen)!
      .find((h) => index.hexById.get(h)!.elevation === "low")!;
    vandamme.hex = lowNb;

    // 8 CS vs 5*2 (building) = 10 -> base 1-2; uphill shift -1 -> 1-3 (NOT 8 vs 20!)
    const prev = previewAttack(state, ["au-fr-vandamme"], [], ["au-ru-vodniansky"], 0, index);
    expect(prev.legal).toBe(true);
    expect(prev.defenseStrength).toBe(10); // building x2 ONLY, no height x2 stacking!
    expect(prev.uphillShift).toBe(-1);
    expect(prev.baseColumn).toBe("1-2");
    expect(prev.finalColumn).toBe("1-3");

    // Crest artillery range 3: 4th Col Arty sits on Pratzen summit (1520, crest)
    const summit = index.pack.objectives.pratzenSummitHex;
    expect(index.hexById.get(summit)!.elevation).toBe("crest");
    const range3Hex = AUSTERLITZ_PACK.hexes.find(
      (h) =>
        hexDistance(summit, h.id) === 3 &&
        h.terrain !== "pond" &&
        h.terrain !== "woods"
    )!.id;
    expect(canArtilleryBombardHex(summit, range3Hex, new Set(), index)).toBe(true);

    // Low ground artillery cannot fire at distance 3
    const lowGunHex = 912; // IV Arty starts on low ground
    expect(index.hexById.get(lowGunHex)!.elevation).toBe("low");
    const lowRange3 = AUSTERLITZ_PACK.hexes.find((h) => hexDistance(lowGunHex, h.id) === 3)!.id;
    expect(canArtilleryBombardHex(lowGunHex, lowRange3, new Set(), index)).toBe(false);
  });

  it("tracks Formation Cohesion (retreat wear, artillery guard, isolation strain) independently per parent", () => {
    const state = createInitialState(index, { seed: 9 });

    // Artillery elimination alone cannot demoralize Saint-Hilaire (threshold 5, IV Arty is 4, even if pushed higher)
    recordUnitElimination(state, "au-fr-arty-iv", index);
    expect(state.parents["fr_st_hilaire"]!.demoralized).toBe(false);

    // Vandamme (8 CS, threshold 4): two retreats (+2 each) demoralize Vandamme without killing it or affecting St-Hilaire!
    recordUnitRetreatStrain(state, "au-fr-vandamme", index);
    expect(state.parents["fr_vandamme"]!.strain).toBe(2);
    expect(state.parents["fr_vandamme"]!.demoralized).toBe(false);
    recordUnitRetreatStrain(state, "au-fr-vandamme", index);
    expect(state.parents["fr_vandamme"]!.strain).toBe(4);
    expect(state.parents["fr_vandamme"]!.demoralized).toBe(true);
    expect(state.parents["fr_st_hilaire"]!.demoralized).toBe(false);

    // Line of Communication sanity at 07:00: all French and Allied units are initially supplied
    const frSupplied = computeSuppliedHexes(state, index, "french");
    const alSupplied = computeSuppliedHexes(state, index, "allied");
    expect(isUnitInSupply(724, frSupplied, index)).toBe(true); // Legrand on Sokolnitz
    expect(isUnitInSupply(528, alSupplied, index)).toBe(true); // Carneville across Telnitz
  });

  it("computes live VictoryBreakdown and completes a full deterministic 10-turn rollout cleanly", () => {
    const state = createInitialState(index, { seed: 12345, recordEvents: false });
    const startVc = computeVictoryBreakdown(state, index);
    // At 07:00, Allies hold Pratzen (+4 VP), no casualties, no west-bank Allies -> Net VP = -4
    expect(startVc.alliedVp).toBe(4);
    expect(startVc.frenchVp).toBe(0);
    expect(startVc.netVp).toBe(-4);

    // Run a complete 10-turn deterministic legal-action rollout
    let s = cloneState(state, false);
    let rng = 98765;
    let steps = 0;
    while (s.phase !== "game_over" && steps < 4000) {
      const legal = listLegalActions(s, index);
      expect(legal.length).toBeGreaterThan(0);
      // Mix movement & end-movement so phases finish briskly
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      const moveActions = legal.filter((a) => a.type !== "END_MOVEMENT");
      const pick =
        (s.phase === "french_movement" || s.phase === "allied_movement") &&
        (moveActions.length === 0 || (rng % 10) < 3)
          ? legal.find((a) => a.type === "END_MOVEMENT")!
          : legal[rng % legal.length]!;
      applyActionMutating(s, pick, index);
      steps++;
    }
    expect(s.phase).toBe("game_over");
    expect(s.turn).toBe(10);
    expect(s.outcome).not.toBeNull();
    expect(s.winner).not.toBeNull();
  });
});
