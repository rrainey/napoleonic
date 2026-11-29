/** Movement cost calculation, Dijkstra reachability, and reinforcement entry. */

import { buildOccupancy, computeZocSet, otherSide } from "./loc";
import { ELEVATION_RANK, type ScenarioIndex } from "./scenario";
import type { GameState, HexId, UnitState } from "./types";

/**
 * Returns the MP cost to step from `fromHex` to adjacent `toHex`, or null if illegal.
 *
 * Rules:
 * - Impassable terrain (`pond`, `woods`) and impassable stream edges return null.
 * - `woods-road` hexes may be entered and exited only across connected road hexsides.
 * - Base step cost = 1 MP.
 * - Uphill step (`low -> shoulder` or `shoulder -> crest`, or `low -> crest`): +1 MP (2 MP total),
 *   NEGATED if `fromHex` and `toHex` are connected by a road hexside (costs 1 MP).
 */
export function stepMpCost(
  fromHex: HexId,
  toHex: HexId,
  index: ScenarioIndex
): number | null {
  if (!index.canCrossEdge(fromHex, toHex)) return null;
  const fromDef = index.hexById.get(fromHex)!;
  const toDef = index.hexById.get(toHex)!;
  const uphill = ELEVATION_RANK[toDef.elevation] > ELEVATION_RANK[fromDef.elevation];
  if (uphill && !index.isRoadConnected(fromHex, toHex)) {
    return 2;
  }
  return 1;
}

export interface ReachableResult {
  /** Minimum MP required from the unit's current hex to end in each reachable hex. */
  costs: Map<HexId, number>;
  /** Parent pointer for reconstructing shortest paths (useful for UI path preview). */
  prev: Map<HexId, HexId>;
}

/**
 * Computes all legal destination hexes a unit may move to during its Movement Phase.
 *
 * Enforces:
 * - ZOC freeze: if the unit starts in an enemy ZOC, it cannot move.
 * - Entering an enemy ZOC immediately stops movement (cannot expand further from it).
 * - Cannot enter enemy-occupied hexes.
 * - May pass through friendly-occupied hexes, but cannot END on an occupied hex.
 */
export function computeReachableHexes(
  state: GameState,
  unit: UnitState,
  index: ScenarioIndex
): ReachableResult {
  const costs = new Map<HexId, number>();
  const prev = new Map<HexId, HexId>();
  if (unit.eliminated || unit.offMap || unit.hex === null) {
    return { costs, prev };
  }

  const uDef = index.unitDefById.get(unit.id);
  if (!uDef) return { costs, prev };

  const remainingMp = uDef.movementAllowance - unit.mpSpent;
  if (remainingMp <= 0) return { costs, prev };

  const enemy = otherSide(uDef.side);
  const { byHex } = buildOccupancy(state, index);
  const enemyZoc = computeZocSet(state, index, enemy);

  // ZOC freeze: cannot move if currently in enemy ZOC
  if (enemyZoc.has(unit.hex)) {
    return { costs, prev };
  }

  // Dijkstra over reachable hexes
  const bestDist = new Map<HexId, number>([[unit.hex, 0]]);
  const queue: Array<{ hex: HexId; dist: number }> = [{ hex: unit.hex, dist: 0 }];

  while (queue.length > 0) {
    // Pick smallest dist (small search radius <= 6 MP, linear min-pop is very fast)
    let minIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i]!.dist < queue[minIdx]!.dist) minIdx = i;
    }
    const current = queue.splice(minIdx, 1)[0]!;
    if (current.dist > (bestDist.get(current.hex) ?? Infinity)) continue;

    // Entering an enemy ZOC halts further movement from that hex
    if (current.hex !== unit.hex && enemyZoc.has(current.hex)) {
      continue;
    }

    const nbs = index.neighborsById.get(current.hex);
    if (!nbs) continue;

    for (const nb of nbs) {
      const occ = byHex.get(nb);
      if (occ && index.unitDefById.get(occ.id)!.side === enemy) {
        continue;
      }
      const step = stepMpCost(current.hex, nb, index);
      if (step === null) continue;
      const nd = current.dist + step;
      if (nd > remainingMp) continue;
      if (nd < (bestDist.get(nb) ?? Infinity)) {
        bestDist.set(nb, nd);
        prev.set(nb, current.hex);
        queue.push({ hex: nb, dist: nd });
      }
    }
  }

  // Filter out start hex and any friendly-occupied hex (cannot end stacked)
  for (const [hex, dist] of bestDist.entries()) {
    if (hex === unit.hex) continue;
    if (byHex.has(hex)) continue;
    costs.set(hex, dist);
  }

  return { costs, prev };
}

/**
 * Checks whether an off-map reinforcement can enter on its designated entry hex
 * in the current Movement Phase.
 */
export function canEnterReinforcement(
  state: GameState,
  unit: UnitState,
  index: ScenarioIndex
): { legal: boolean; entryHex: HexId | null; reason?: string } {
  const uDef = index.unitDefById.get(unit.id);
  if (!uDef) return { legal: false, entryHex: null, reason: "Unknown unit" };
  if (!unit.offMap || unit.eliminated) {
    return { legal: false, entryHex: null, reason: "Unit is not off-map" };
  }
  if (uDef.entryTurn === null || uDef.entryHex === null) {
    return { legal: false, entryHex: null, reason: "Unit is not a reinforcement" };
  }
  if (state.turn < uDef.entryTurn) {
    return {
      legal: false,
      entryHex: uDef.entryHex,
      reason: `Arrives on Turn ${uDef.entryTurn}`,
    };
  }
  const entryHex = uDef.entryHex;
  const hDef = index.hexById.get(entryHex);
  if (!hDef || hDef.terrain === "pond" || hDef.terrain === "woods") {
    return { legal: false, entryHex, reason: "Entry hex is impassable" };
  }

  const { byHex } = buildOccupancy(state, index);
  const occ = byHex.get(entryHex);
  if (occ) {
    return { legal: false, entryHex, reason: "Entry hex is occupied" };
  }

  const enemy = otherSide(uDef.side);
  const enemyZoc = computeZocSet(state, index, enemy);
  if (enemyZoc.has(entryHex)) {
    return { legal: false, entryHex, reason: "Entry hex is in enemy ZOC" };
  }

  return { legal: true, entryHex };
}
