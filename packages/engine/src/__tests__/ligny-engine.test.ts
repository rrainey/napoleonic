import { describe, expect, it } from "vitest";
import {
  LIGNY_PACK,
  applyActionMutating,
  canArtilleryBombardHex,
  canEnterReinforcement,
  computeVictoryBreakdown,
  createInitialState,
  findIsolatedUnitIds,
  getLignyIndex,
  getScenarioIndex,
  listLegalActions,
  stepMpCost,
} from "../index";

describe("Ligny v1.0 Engine", () => {
  it("loads canonical ligny-v1.0 pack with 34x24 DEM grid, 48 units, 13 parents, and 0 initial LoC isolation", () => {
    const index = getLignyIndex();
    expect(getScenarioIndex("ligny")).toBe(index);
    expect(LIGNY_PACK.scenarioId).toBe("ligny");
    expect(LIGNY_PACK.rulesPackVersion).toBe("ligny-v1.0");
    expect(LIGNY_PACK.cols).toBe(34);
    expect(LIGNY_PACK.rows).toBe(24);
    expect(LIGNY_PACK.hexes.length).toBe(816);
    expect(LIGNY_PACK.units.length).toBe(48);
    expect(LIGNY_PACK.parents.length).toBe(13);
    expect(LIGNY_PACK.streamEdges.length).toBe(56);

    const frCs = LIGNY_PACK.units
      .filter((u) => u.side === "french")
      .reduce((s, u) => s + u.combatStrength, 0);
    const prCs = LIGNY_PACK.units
      .filter((u) => u.side === "allied")
      .reduce((s, u) => s + u.combatStrength, 0);
    expect(frCs).toBe(94);
    expect(prCs).toBe(86);

    const state = createInitialState(index, { seed: 1815, recordEvents: false });
    expect(findIsolatedUnitIds(state, index, "french")).toEqual([]);
    expect(findIsolatedUnitIds(state, index, "allied")).toEqual([]);
  });

  it("enforces Ligne Brook crossings: bridges (1 MP all arms), Mont-Potriaux ford (2 MP, no artillery), and impassable reaches", () => {
    const index = getLignyIndex();
    // Ligny Church Bridge (1709-1710): crossable by all arms at 1 MP
    expect(index.getStreamCrossing(1709, 1710)).toBe("bridge");
    expect(stepMpCost(1710, 1709, index, "infantry")).toBe(1);
    expect(stepMpCost(1710, 1709, index, "artillery")).toBe(1);

    // Mont-Potriaux Ford (2110-2111): 2 MP for inf/cav, impassable to artillery, artillery ZOC blocked, bombard allowed
    expect(index.getStreamCrossing(2110, 2111)).toBe("ford");
    expect(stepMpCost(2111, 2110, index, "infantry")).toBe(2);
    expect(stepMpCost(2111, 2110, index, "artillery")).toBeNull();
    expect(index.projectsZocAcrossEdge(2111, 2110, "infantry")).toBe(true);
    expect(index.projectsZocAcrossEdge(2111, 2110, "artillery")).toBe(false);
    expect(canArtilleryBombardHex(2111, 2110, new Set(), index)).toBe(true);

    // Impassable Ligne reach (1609-1610): blocks movement & ZOC
    expect(index.isImpassableStreamEdge(1609, 1610)).toBe(true);
    expect(stepMpCost(1610, 1609, index, "infantry")).toBeNull();
    expect(index.projectsZocAcrossEdge(1610, 1609, "infantry")).toBe(false);
  });

  it("holds Lobau VI Corps off-map until Turn 4 arrival on Charleroi road (0924)", () => {
    const index = getLignyIndex();
    const state = createInitialState(index, { seed: 1815, recordEvents: false });
    const simmer = state.units.find((u) => u.id === "lg-fr-simmer")!;
    expect(simmer.offMap).toBe(true);
    expect(canEnterReinforcement(state, simmer, index).legal).toBe(false);

    state.turn = 4;
    const res = canEnterReinforcement(state, simmer, index);
    expect(res.legal).toBe(true);
    expect(res.entryHex).toBe(924);
  });

  it("evaluates data-driven Ligny objective rules, breakthrough zone, and completes a deterministic 10-turn rollout", () => {
    const index = getLignyIndex();
    const state = createInitialState(index, { seed: 1815, recordEvents: false });
    const vb0 = computeVictoryBreakdown(state, index);
    // Initial Prussian control of Ligny (+4) + Saint-Amand/La Haye (+3) = 7 PR VP
    expect(vb0.frenchVp).toBe(0);
    expect(vb0.alliedVp).toBe(7);
    expect(vb0.netVp).toBe(-7);

    // Simulate French taking Ligny Church & Chateau + Brye + Bussy Mill
    state.objectiveControl[1709] = "french";
    state.objectiveControl[1809] = "french";
    state.objectiveControl[1106] = "french";
    state.objectiveControl[1206] = "french";
    const vb1 = computeVictoryBreakdown(state, index);
    // +12 (Ligny both) +14 (Brye & Bussy) = 26 FR VP vs +3 PR (St-Amand held) -> +23 Net VP (Decisive!)
    expect(vb1.frenchVp).toBe(26);
    expect(vb1.alliedVp).toBe(3);
    expect(vb1.projectedOutcome).toBe("french_decisive");

    // Full deterministic rollout
    const st2 = createInitialState(index, { seed: 1815, recordEvents: false });
    let steps = 0;
    while (st2.phase !== "game_over" && steps < 5000) {
      const legal = listLegalActions(st2, index);
      applyActionMutating(st2, legal[steps % legal.length]!, index);
      steps++;
    }
    expect(st2.phase).toBe("game_over");
    expect(st2.turn).toBe(10);
    expect(st2.outcome).not.toBeNull();
  });
});
