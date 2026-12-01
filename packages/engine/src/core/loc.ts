/** Zone of Control and Line of Communication (LoC) graph queries. */

import type { ScenarioIndex } from "./scenario";
import type { GameState, HexId, Side, UnitState } from "./types";

export function otherSide(side: Side): Side {
  return side === "french" ? "allied" : "french";
}

export function buildOccupancy(
  state: GameState,
  index: ScenarioIndex
): {
  byHex: Map<HexId, UnitState>;
  frenchHexes: Set<HexId>;
  alliedHexes: Set<HexId>;
} {
  const byHex = new Map<HexId, UnitState>();
  const frenchHexes = new Set<HexId>();
  const alliedHexes = new Set<HexId>();
  for (const u of state.units) {
    if (u.eliminated || u.offMap || u.hex === null) continue;
    byHex.set(u.hex, u);
    const def = index.unitDefById.get(u.id)!;
    if (def.side === "french") frenchHexes.add(u.hex);
    else alliedHexes.add(u.hex);
  }
  return { byHex, frenchHexes, alliedHexes };
}

/**
 * Computes every hex in the Zone of Control of `side`.
 * Impassable streams block ZOC for all arms; fords transmit ZOC for infantry/cavalry
 * only (blocked for artillery); bridges transmit ZOC for all arms; ponds/woods receive no ZOC.
 */
export function computeZocSet(
  state: GameState,
  index: ScenarioIndex,
  side: Side
): Set<HexId> {
  const zoc = new Set<HexId>();
  for (const u of state.units) {
    if (u.eliminated || u.offMap || u.hex === null) continue;
    const def = index.unitDefById.get(u.id)!;
    if (def.side !== side) continue;
    const nbs = index.neighborsById.get(u.hex);
    if (!nbs) continue;
    for (const nb of nbs) {
      if (index.projectsZocAcrossEdge(u.hex, nb, def.type)) {
        zoc.add(nb);
      }
    }
  }
  return zoc;
}

export function areInContact(
  a: HexId,
  b: HexId,
  index: ScenarioIndex
): boolean {
  const nbs = index.neighborsById.get(a);
  if (!nbs || !nbs.includes(b)) return false;
  return !index.isImpassableStreamEdge(a, b);
}

/**
 * Computes the set of all hexes that can trace a valid Line of Communication
 * (LoC) back to a friendly map edge for `side`.
 *
 * Rules:
 * - Starts from every passable hex on `side`'s LoC edge(s) that is not enemy-occupied
 *   and not in an unoccupied enemy ZOC (a friendly-occupied road hex negates enemy ZOC).
 * - Traverses passable edges (`canCrossEdge`, respecting bridges, ponds, woods-road).
 * - Cannot enter enemy-occupied hexes.
 * - Cannot traverse an enemy ZOC hex UNLESS that hex is occupied by a friendly unit
 *   on a road hex (roads serve as guarded communication arteries).
 * - A friendly unit's own hex is considered in supply if it is adjacent (across a
 *   crossable edge) to any supplied hex OR itself lies in the supplied BFS set.
 */
export function computeSuppliedHexes(
  state: GameState,
  index: ScenarioIndex,
  side: Side
): Set<HexId> {
  const enemy = otherSide(side);
  const { byHex } = buildOccupancy(state, index);
  const enemyZoc = computeZocSet(state, index, enemy);

  const isFriendlyRoadOccupied = (hex: HexId): boolean => {
    const u = byHex.get(hex);
    if (!u) return false;
    const uDef = index.unitDefById.get(u.id)!;
    if (uDef.side !== side) return false;
    const hDef = index.hexById.get(hex);
    return hDef !== undefined && (hDef.roadNeighbors?.length ?? 0) > 0;
  };

  const canTransit = (hex: HexId): boolean => {
    const hDef = index.hexById.get(hex);
    if (!hDef || hDef.terrain === "pond" || hDef.terrain === "woods") return false;
    const occ = byHex.get(hex);
    if (occ && index.unitDefById.get(occ.id)!.side === enemy) return false;
    if (enemyZoc.has(hex) && !isFriendlyRoadOccupied(hex)) return false;
    return true;
  };

  const supplied = new Set<HexId>();
  const queue: HexId[] = [];

  for (const h of index.pack.hexes) {
    if (!index.isFriendlyLocEdge(h.id, side)) continue;
    if (!canTransit(h.id)) continue;
    supplied.add(h.id);
    queue.push(h.id);
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    const nbs = index.neighborsById.get(cur);
    if (!nbs) continue;
    for (const nb of nbs) {
      if (supplied.has(nb)) continue;
      if (!index.canCrossEdge(cur, nb)) continue;
      if (!canTransit(nb)) continue;
      supplied.add(nb);
      queue.push(nb);
    }
  }

  return supplied;
}

/**
 * Returns true if the unit at `hex` has an unobstructed LoC to a friendly edge:
 * either its own hex is supplied, OR it can step across a crossable edge into a
 * supplied hex (so a front-line unit in an enemy ZOC with an open rear stays supplied).
 */
export function isUnitInSupply(
  hex: HexId,
  supplied: Set<HexId>,
  index: ScenarioIndex
): boolean {
  if (supplied.has(hex)) return true;
  const nbs = index.neighborsById.get(hex);
  if (!nbs) return false;
  for (const nb of nbs) {
    if (supplied.has(nb) && index.canCrossEdge(hex, nb)) {
      return true;
    }
  }
  return false;
}

/** Returns IDs of all surviving on-map units of `side` that currently lack LoC. */
export function findIsolatedUnitIds(
  state: GameState,
  index: ScenarioIndex,
  side: Side
): string[] {
  const supplied = computeSuppliedHexes(state, index, side);
  const isolated: string[] = [];
  for (const u of state.units) {
    if (u.eliminated || u.offMap || u.hex === null) continue;
    const def = index.unitDefById.get(u.id)!;
    if (def.side !== side) continue;
    if (!isUnitInSupply(u.hex, supplied, index)) {
      isolated.push(u.id);
    }
  }
  return isolated;
}
