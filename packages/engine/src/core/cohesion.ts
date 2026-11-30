/** Engine-tracked Formation Cohesion (echelon-level demoralization & shatter). */

import { computeSuppliedHexes, isUnitInSupply } from "./loc";
import type { ScenarioIndex } from "./scenario";
import type { GameState, ParentState, Side } from "./types";

export const RETREAT_STRAIN_SMALL = 1; // printed CS 1-5
export const RETREAT_STRAIN_LARGE = 2; // printed CS >= 6
export const ISOLATION_STRAIN_PER_TURN = 2;

export function createInitialParentStates(
  index: ScenarioIndex
): Record<string, ParentState> {
  const parents: Record<string, ParentState> = {};
  for (const p of index.pack.parents) {
    parents[p.id] = {
      id: p.id,
      strain: 0,
      eliminatedCs: 0,
      maneuverTouched: false,
      isolated: false,
      demoralized: false,
      shattered: false,
    };
  }
  return parents;
}

function recomputeParentFlags(
  state: GameState,
  parentId: string,
  index: ScenarioIndex
): { newlyDemoralized: boolean; newlyShattered: boolean } {
  const pDef = index.parentDefById.get(parentId);
  const pState = state.parents[parentId];
  if (!pDef || !pState) return { newlyDemoralized: false, newlyShattered: false };

  const wasDemoralized = pState.demoralized;
  const wasShattered = pState.shattered;

  // Artillery loss alone cannot demoralize a parent whose infantry/cavalry are untouched.
  if (!pState.demoralized && pState.maneuverTouched && pState.strain >= pDef.cohesionThreshold) {
    pState.demoralized = true;
  }

  // Shattered: >= 75% starting CS eliminated, OR all non-artillery units eliminated.
  const unitIds = index.unitIdsByParent.get(parentId) ?? [];
  let hasManeuverUnit = false;
  let survivingManeuver = 0;
  for (const uid of unitIds) {
    const uDef = index.unitDefById.get(uid)!;
    if (uDef.type === "artillery") continue;
    hasManeuverUnit = true;
    const uState = state.units.find((u) => u.id === uid);
    if (uState && !uState.eliminated) survivingManeuver++;
  }

  const shatterThreshold = Math.ceil(pDef.startingCs * 0.75);
  if (
    !pState.shattered &&
    (pState.eliminatedCs >= shatterThreshold || (hasManeuverUnit && survivingManeuver === 0))
  ) {
    pState.shattered = true;
    pState.demoralized = true;
  }

  return {
    newlyDemoralized: !wasDemoralized && pState.demoralized,
    newlyShattered: !wasShattered && pState.shattered,
  };
}

export function recordUnitElimination(
  state: GameState,
  unitId: string,
  index: ScenarioIndex
): { newlyDemoralized: boolean; newlyShattered: boolean } {
  const uDef = index.unitDefById.get(unitId);
  if (!uDef) return { newlyDemoralized: false, newlyShattered: false };
  const pState = state.parents[uDef.parentId];
  if (!pState) return { newlyDemoralized: false, newlyShattered: false };

  pState.eliminatedCs += uDef.combatStrength;
  pState.strain += uDef.combatStrength;
  if (uDef.type !== "artillery") {
    pState.maneuverTouched = true;
  }
  return recomputeParentFlags(state, uDef.parentId, index);
}

export function recordUnitRetreatStrain(
  state: GameState,
  unitId: string,
  index: ScenarioIndex
): { newlyDemoralized: boolean; newlyShattered: boolean } {
  const uDef = index.unitDefById.get(unitId);
  if (!uDef) return { newlyDemoralized: false, newlyShattered: false };
  const pState = state.parents[uDef.parentId];
  if (!pState) return { newlyDemoralized: false, newlyShattered: false };

  const delta =
    uDef.combatStrength >= 6 ? RETREAT_STRAIN_LARGE : RETREAT_STRAIN_SMALL;
  pState.strain += delta;
  if (uDef.type !== "artillery") {
    pState.maneuverTouched = true;
  }
  return recomputeParentFlags(state, uDef.parentId, index);
}

/**
 * Run at the start of `side`'s Movement Phase: checks Line of Communication for
 * each parent of `side` that has at least one surviving on-map unit. If NO unit
 * of the parent can trace LoC to a friendly edge, marks the parent isolated and
 * applies +2 isolation strain.
 */
export function applyStartOfTurnIsolation(
  state: GameState,
  side: Side,
  index: ScenarioIndex
): string[] {
  const supplied = computeSuppliedHexes(state, index, side);
  const newlyIsolatedParents: string[] = [];

  for (const pDef of index.pack.parents) {
    if (pDef.side !== side) continue;
    const pState = state.parents[pDef.id]!;
    const memberIds = index.unitIdsByParent.get(pDef.id) ?? [];

    let onMapCount = 0;
    let anyInSupply = false;
    let hasManeuverOnMap = false;

    for (const uid of memberIds) {
      const uState = state.units.find((u) => u.id === uid);
      if (!uState || uState.eliminated || uState.offMap || uState.hex === null) {
        continue;
      }
      onMapCount++;
      if (index.unitDefById.get(uid)!.type !== "artillery") {
        hasManeuverOnMap = true;
      }
      if (isUnitInSupply(uState.hex, supplied, index)) {
        anyInSupply = true;
      }
    }

    if (onMapCount > 0 && !anyInSupply) {
      pState.isolated = true;
      pState.strain += ISOLATION_STRAIN_PER_TURN;
      if (side === "allied") {
        state.alliedParentIsolations += 1;
      }
      if (hasManeuverOnMap) {
        pState.maneuverTouched = true;
      }
      recomputeParentFlags(state, pDef.id, index);
      newlyIsolatedParents.push(pDef.id);
    } else {
      pState.isolated = false;
    }
  }

  return newlyIsolatedParents;
}

export function isUnitParentDemoralized(
  state: GameState,
  unitId: string,
  index: ScenarioIndex
): boolean {
  const uDef = index.unitDefById.get(unitId);
  if (!uDef) return false;
  return state.parents[uDef.parentId]?.demoralized ?? false;
}

/**
 * Returns true if >= 50% of the printed CS of `unitIds` belongs to demoralized
 * parent formations.
 */
export function isForceDemoralized(
  state: GameState,
  unitIds: readonly string[],
  index: ScenarioIndex
): boolean {
  let totalCs = 0;
  let demorCs = 0;
  for (const uid of unitIds) {
    const uDef = index.unitDefById.get(uid);
    if (!uDef) continue;
    totalCs += uDef.combatStrength;
    if (state.parents[uDef.parentId]?.demoralized) {
      demorCs += uDef.combatStrength;
    }
  }
  return totalCs > 0 && demorCs * 2 >= totalCs;
}
