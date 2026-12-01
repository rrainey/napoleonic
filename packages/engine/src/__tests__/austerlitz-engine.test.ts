import { describe, expect, it } from "vitest";
import {
  AUSTERLITZ_PACK,
  applyAction,
  applyActionMutating,
  areInContact,
  canArtilleryBombardHex,
  cloneState,
  computeCombatMandatory,
  computeReachableHexes,
  computeSuppliedHexes,
  computeVictoryBreakdown,
  computeZocSet,
  createInitialState,
  getAusterlitzIndex,
  hexDistance,
  isUnitHeldByMorningFog,
  isUnitInSupply,
  listLegalActions,
  previewAttack,
  recordUnitElimination,
  recordUnitRetreatStrain,
  stepMpCost,
} from "../index";

describe("Austerlitz v1.4 Engine", () => {
  const index = getAusterlitzIndex();

  it("loads canonical Austerlitz v1.4 pack with east-bank Telnitz (0627), sealed Litava endpoints, deep west bank (cols 1-4), Grande Armée cohesion thresholds, and updated VPs", () => {
    expect(AUSTERLITZ_PACK.rulesPackVersion).toBe("austerlitz-v1.4");
    expect(AUSTERLITZ_PACK.hexScaleMeters).toBe(400);
    expect(AUSTERLITZ_PACK.cols).toBe(31);
    expect(AUSTERLITZ_PACK.rows).toBe(34);
    expect(AUSTERLITZ_PACK.units.length).toBe(63);
    expect(AUSTERLITZ_PACK.parents.length).toBe(16);

    const frenchCs = AUSTERLITZ_PACK.units
      .filter((u) => u.side === "french")
      .reduce((s, u) => s + u.combatStrength, 0);
    const alliedCs = AUSTERLITZ_PACK.units
      .filter((u) => u.side === "allied")
      .reduce((s, u) => s + u.combatStrength, 0);
    expect(frenchCs).toBe(98);
    expect(alliedCs).toBe(110);

    // Split Legrand (Sokolnitz 0724, west bank, 4 CS) and 3e/Tirailleurs detachment (Telnitz 0627, east bank, 3 CS)
    const legrand = index.unitDefById.get("au-fr-legrand")!;
    const telnitzDet = index.unitDefById.get("au-fr-legrand-telnitz")!;
    expect(legrand.combatStrength).toBe(4);
    expect(legrand.setupHex).toBe(724);
    expect(legrand.parentId).toBe("fr_hold");
    expect(telnitzDet.combatStrength).toBe(3);
    expect(telnitzDet.setupHex).toBe(627);
    expect(telnitzDet.parentId).toBe("fr_hold");
    expect(index.hexById.get(627)!.label).toBe("Telnitz");
    expect(index.hexById.get(627)!.terrain).toBe("building");
    expect(index.getStreamCrossing(527, 627)).toBe("bridge");

    // St-Hilaire and Vandamme are separate parents with v1.2 Grande Armée ceil(0.60*CS) resilience
    expect(index.parentDefById.get("fr_st_hilaire")!.cohesionThreshold).toBe(6);
    expect(index.parentDefById.get("fr_vandamme")!.cohesionThreshold).toBe(5);
    expect(index.parentDefById.get("fr_reserve")!.cohesionThreshold).toBe(14);
    expect(index.parentDefById.get("al_col4")!.cohesionThreshold).toBe(9); // Allied stays ceil(0.50*CS)
    expect(index.unitDefById.get("au-fr-sthilaire")!.parentId).toBe("fr_st_hilaire");
    expect(index.unitDefById.get("au-fr-vandamme")!.parentId).toBe("fr_vandamme");

    // v1.2 VC config
    expect(AUSTERLITZ_PACK.victoryConfig.pratzenBothFrenchVp).toBe(16);
    expect(AUSTERLITZ_PACK.victoryConfig.pratzenOneFrenchVp).toBe(6);
    expect(AUSTERLITZ_PACK.victoryConfig.westBankInfCsCapVp).toBe(10);
    expect(AUSTERLITZ_PACK.victoryConfig.pocketCsMultiplier).toBe(1.5);
    expect(AUSTERLITZ_PACK.victoryConfig.alliedIsolationParentVp).toBe(2);
    expect(AUSTERLITZ_PACK.victoryConfig.alliedIsolationCapVp).toBe(12);

    // Four full Goldbach bridges + one Kobelnitz ford/causeway
    const bridges = AUSTERLITZ_PACK.streamEdges.filter((e) => e.crossing === "bridge");
    const fords = AUSTERLITZ_PACK.streamEdges.filter((e) => e.crossing === "ford");
    expect(bridges.length).toBe(4);
    expect(fords.length).toBe(1);
    expect(fords[0]!.crossingName).toBe("Kobelnitz");

    // Deep west-bank zone (cols 1-4, south of Schlapanitz, excluding Goldbach bank hexes)
    expect(index.westBankGoldbachSet.has(427)).toBe(false); // Telnitz bridgehead
    expect(index.westBankGoldbachSet.has(723)).toBe(false); // Sokolnitz castle
    expect(index.westBankGoldbachSet.has(724)).toBe(false); // Sokolnitz village
    expect(index.westBankGoldbachSet.has(917)).toBe(false); // Kobelnitz ford west bank
    expect(index.westBankGoldbachSet.has(624)).toBe(false); // Borders Goldbach (624:725)
    expect(index.westBankGoldbachSet.has(524)).toBe(false); // Shallow col 5 excluded in v1.2
    expect(index.westBankGoldbachSet.has(424)).toBe(true); // Deep col 4 west bank
    expect(index.westBankGoldbachSet.has(327)).toBe(true); // West past Telnitz
  });

  it("enforces impassable streams, bridges (1 MP), Kobelnitz ford (2 MP, no artillery), uphill +1 MP, and road uphill negation", () => {
    // Sokolnitz (0724) and its east neighbor (0824) are separated by an impassable Goldbach edge
    expect(index.isImpassableStreamEdge(724, 824)).toBe(true);
    expect(stepMpCost(724, 824, index, "infantry")).toBeNull();
    expect(areInContact(724, 824, index)).toBe(false);

    // Sokolnitz castle (0723) SE bridge -> (0823) is crossable at 1 MP by all arms including artillery
    expect(index.isImpassableStreamEdge(723, 823)).toBe(false);
    expect(stepMpCost(723, 823, index, "infantry")).toBe(1);
    expect(stepMpCost(723, 823, index, "artillery")).toBe(1);
    expect(areInContact(723, 823, index)).toBe(true);

    // Kobelnitz ford/causeway (0917 <-> 1017): 2 MP for infantry/cavalry, impassable to artillery
    expect(index.getStreamCrossing(917, 1017)).toBe("ford");
    expect(index.isImpassableStreamEdge(917, 1017)).toBe(false);
    expect(areInContact(917, 1017, index)).toBe(true);
    expect(stepMpCost(917, 1017, index, "infantry")).toBe(2);
    expect(stepMpCost(1017, 917, index, "cavalry")).toBe(2);
    expect(index.canCrossEdge(917, 1017, "artillery")).toBe(false);
    expect(stepMpCost(917, 1017, index, "artillery")).toBeNull();

    // v1.4: Sealed Litava river endpoints (west mouth 1029-1030 into Satschan Pond; east border 3019-3120 & 3119-3120)
    expect(index.isImpassableStreamEdge(1029, 1030)).toBe(true);
    expect(index.isImpassableStreamEdge(3019, 3120)).toBe(true);
    expect(index.isImpassableStreamEdge(3119, 3120)).toBe(true);
    expect(stepMpCost(1029, 1030, index, "infantry")).toBeNull();
    expect(stepMpCost(3119, 3120, index, "cavalry")).toBeNull();

    // v1.4: Arm-accurate ZOC across ford & impassable terrain (ponds/woods receive no ZOC)
    expect(index.projectsZocAcrossEdge(917, 1017, "infantry")).toBe(true);
    expect(index.projectsZocAcrossEdge(917, 1017, "cavalry")).toBe(true);
    expect(index.projectsZocAcrossEdge(917, 1017, "artillery")).toBe(false);
    expect(index.projectsZocAcrossEdge(627, 628, "infantry")).toBe(false); // Satschan pond

    const fordState = createInitialState(index, { seed: 42, recordEvents: false });
    for (const u of fordState.units) {
      u.offMap = true;
      u.hex = null;
    }
    const frArty = fordState.units.find((u) => u.id === "au-fr-arty-iv")!;
    const alArty = fordState.units.find((u) => u.id === "au-ru-arty-2")!;
    const alInf = fordState.units.find((u) => u.id === "au-ru-olsufiev")!;
    frArty.offMap = false;
    frArty.hex = 917;
    alArty.offMap = false;
    alArty.hex = 1017;

    // Artillery vs artillery across Kobelnitz ford: neither projects ZOC, no mandatory melee, range-1 bombardment allowed
    const frZoc1 = computeZocSet(fordState, index, "french");
    const alZoc1 = computeZocSet(fordState, index, "allied");
    expect(frZoc1.has(1017)).toBe(false);
    expect(alZoc1.has(917)).toBe(false);
    expect(canArtilleryBombardHex(917, 1017, alZoc1, index)).toBe(true);
    const mandArtyVsArty = computeCombatMandatory(fordState, "french", index);
    expect(mandArtyVsArty.mustAttackIds).toEqual([]);
    expect(mandArtyVsArty.mustDefendIds).toEqual([]);

    // Allied infantry at 1017 DOES project ZOC onto French artillery at 0917 (pins artillery, blocks bombardment)
    alArty.offMap = true;
    alArty.hex = null;
    alInf.offMap = false;
    alInf.hex = 1017;
    const alZoc2 = computeZocSet(fordState, index, "allied");
    expect(alZoc2.has(917)).toBe(true);
    expect(canArtilleryBombardHex(917, 1017, alZoc2, index)).toBe(false);
    const mandArtyVsInf = computeCombatMandatory(fordState, "french", index);
    expect(mandArtyVsInf.mustAttackIds).toContain("au-fr-arty-iv");
    expect(mandArtyVsInf.mustDefendIds).not.toContain("au-ru-olsufiev");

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
      expect(stepMpCost(lowRoadNb, pratzen, index, "infantry")).toBe(1);
    }
    if (lowOffRoadNb !== undefined) {
      expect(stepMpCost(lowOffRoadNb, pratzen, index, "infantry")).toBe(2);
    }
    // Downhill always costs 1 MP
    if (lowOffRoadNb !== undefined) {
      expect(stepMpCost(pratzen, lowOffRoadNb, index, "infantry")).toBe(1);
    }
  });

  it("enforces optional Turn 1 Morning Fog Hold for IV Corps assault echelon (default ON, toggleable OFF)", () => {
    const fogOn = createInitialState(index, { seed: 11 });
    expect(fogOn.options.morningFogHold).toBe(true);
    for (const id of ["au-fr-sthilaire", "au-fr-vandamme", "au-fr-arty-iv"]) {
      const u = fogOn.units.find((x) => x.id === id)!;
      expect(isUnitHeldByMorningFog(fogOn, id)).toBe(true);
      expect(computeReachableHexes(fogOn, u, index).costs.size).toBe(0);
    }
    // Non-assault units move freely on Turn 1
    const legrand = fogOn.units.find((x) => x.id === "au-fr-legrand")!;
    expect(isUnitHeldByMorningFog(fogOn, legrand.id)).toBe(false);
    expect(computeReachableHexes(fogOn, legrand, index).costs.size).toBeGreaterThan(0);

    // Advances cleanly on Turn 2 (08:00)
    let t2 = applyAction(fogOn, { type: "END_MOVEMENT" }, index);
    t2 = applyAction(t2, { type: "END_COMBAT" }, index);
    t2 = applyAction(t2, { type: "END_MOVEMENT" }, index);
    t2 = applyAction(t2, { type: "END_COMBAT" }, index);
    expect(t2.turn).toBe(2);
    for (const id of ["au-fr-sthilaire", "au-fr-vandamme", "au-fr-arty-iv"]) {
      const u = t2.units.find((x) => x.id === id)!;
      expect(isUnitHeldByMorningFog(t2, id)).toBe(false);
      expect(computeReachableHexes(t2, u, index).costs.size).toBeGreaterThan(0);
    }

    // Optional rule disabled: Soult can move on Turn 1
    const fogOff = createInitialState(index, { seed: 11, morningFogHold: false });
    expect(fogOff.options.morningFogHold).toBe(false);
    const stHilaire = fogOff.units.find((x) => x.id === "au-fr-sthilaire")!;
    expect(isUnitHeldByMorningFog(fogOff, stHilaire.id)).toBe(false);
    expect(computeReachableHexes(fogOff, stHilaire, index).costs.size).toBeGreaterThan(0);
  });

  it("allows Friant & Bourcier to enter at 0127 on Turn 2 and reinforce the Telnitz west-bank approach (0427/0527)", () => {
    let state = createInitialState(index, { seed: 42 });
    // Withdraw 3e/Tir. across the Telnitz bridge (0627 -> 0527 -> 0426) before ending Turn 1 cleanly
    state = applyAction(state, { type: "MOVE_UNIT", unitId: "au-fr-legrand-telnitz", toHex: 527 }, index);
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
    expect(costs.get(427)).toBe(3); // 0127 -> 0227 -> 0327 -> 0427 (1 hex behind Telnitz bridgehead 0527)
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

    // Range-1 bombardment is permitted specifically across an impassable stream hexside (0724 <-> 0824),
    // but NOT across a bridge (0723 <-> 0823, melee contact) or normal land edge (0724 <-> 0723).
    expect(canArtilleryBombardHex(724, 824, new Set(), index)).toBe(true);
    expect(canArtilleryBombardHex(723, 823, new Set(), index)).toBe(false);
    expect(canArtilleryBombardHex(724, 723, new Set(), index)).toBe(false);

    const streamState = createInitialState(index, { seed: 13 });
    streamState.phase = "french_combat";
    // Clear Sokolnitz 0724 and place IV Arty there, with Olsufiev directly across the Goldbach at 0824
    streamState.units.find((u) => u.id === "au-fr-legrand")!.hex = 624;
    streamState.units.find((u) => u.id === "au-fr-arty-iv")!.hex = 724;
    streamState.units.find((u) => u.id === "au-ru-olsufiev")!.hex = 824;
    const crossStreamBomb = previewAttack(
      streamState,
      [],
      ["au-fr-arty-iv"],
      ["au-ru-olsufiev"],
      0,
      index
    );
    expect(crossStreamBomb.legal).toBe(true);
    expect(crossStreamBomb.attackStrength).toBe(4);
  });

  it("tracks Formation Cohesion (retreat wear, artillery guard, isolation strain) independently per parent", () => {
    const state = createInitialState(index, { seed: 9 });

    // Artillery elimination alone cannot demoralize Saint-Hilaire (threshold 5, IV Arty is 4, even if pushed higher)
    recordUnitElimination(state, "au-fr-arty-iv", index);
    expect(state.parents["fr_st_hilaire"]!.demoralized).toBe(false);

    // Vandamme (8 CS, v1.2 threshold 5): survives two retreats (+2 each = 4 < 5), demoralizes on 3rd (+2 = 6 >= 5) without affecting St-Hilaire!
    recordUnitRetreatStrain(state, "au-fr-vandamme", index);
    expect(state.parents["fr_vandamme"]!.strain).toBe(2);
    expect(state.parents["fr_vandamme"]!.demoralized).toBe(false);
    recordUnitRetreatStrain(state, "au-fr-vandamme", index);
    expect(state.parents["fr_vandamme"]!.strain).toBe(4);
    expect(state.parents["fr_vandamme"]!.demoralized).toBe(false);
    recordUnitRetreatStrain(state, "au-fr-vandamme", index);
    expect(state.parents["fr_vandamme"]!.strain).toBe(6);
    expect(state.parents["fr_vandamme"]!.demoralized).toBe(true);
    expect(state.parents["fr_st_hilaire"]!.demoralized).toBe(false);

    // v1.2 Allied operational isolation bonus (+2 VP per parent-turn, capped at +12)
    state.alliedParentIsolations = 3;
    const isoVc = computeVictoryBreakdown(state, index, { includePocketCheck: false });
    expect(isoVc.frenchItems.some((it) => it.label === "Allied operational isolation" && it.vp === 6)).toBe(true);
    state.alliedParentIsolations = 9;
    const isoCapVc = computeVictoryBreakdown(state, index, { includePocketCheck: false });
    expect(isoCapVc.frenchItems.some((it) => it.label === "Allied operational isolation" && it.vp === 12)).toBe(true);

    // Line of Communication sanity at 07:00: all French and Allied units are initially supplied
    const frSupplied = computeSuppliedHexes(state, index, "french");
    const alSupplied = computeSuppliedHexes(state, index, "allied");
    expect(isUnitInSupply(724, frSupplied, index)).toBe(true); // Legrand on Sokolnitz
    expect(isUnitInSupply(627, frSupplied, index)).toBe(true); // 3e/Tir. in east-bank Telnitz via Telnitz bridge (0527-0627)
    expect(isUnitInSupply(827, alSupplied, index)).toBe(true); // Carneville approaching Telnitz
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
