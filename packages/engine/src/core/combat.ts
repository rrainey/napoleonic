/** Combat validation, preview, CRT resolution, retreat/displacement, and advance. */

import {
  isForceDemoralized,
  isUnitParentDemoralized,
  recordUnitElimination,
  recordUnitRetreatStrain,
} from "./cohesion";
import {
  computeBaseOddsColumn,
  crtExpectedLosses,
  resolveCrt,
  shiftOddsColumn,
} from "./crt";
import { areAdjacent, hexDistance, intermediateHexes } from "./hex";
import { areInContact, buildOccupancy, computeZocSet, otherSide } from "./loc";
import { rollD6 } from "./rng";
import { ELEVATION_RANK, type ScenarioIndex } from "./scenario";
import type {
  AttackPreview,
  CombatMandatory,
  CombatResultCode,
  GameState,
  HexId,
  Side,
  UnitState,
} from "./types";

export function activeSideFromPhase(phase: GameState["phase"]): Side | null {
  if (phase === "french_movement" || phase === "french_combat") return "french";
  if (phase === "allied_movement" || phase === "allied_combat") return "allied";
  return null;
}

export function isDefenseDoubledTerrain(terrain: string): boolean {
  return (
    terrain === "building" ||
    terrain === "woods-road" ||
    terrain === "walled" ||
    terrain === "fortified"
  );
}

/**
 * Computes mandatory combat obligations at the start of `side`'s Combat Phase.
 * Remember: impassable stream edges block ZOC and contact.
 */
export function computeCombatMandatory(
  state: GameState,
  side: Side,
  index: ScenarioIndex
): CombatMandatory {
  const enemy = otherSide(side);
  const mustAttack = new Set<string>();
  const mustDefend = new Set<string>();

  const phasingUnits = state.units.filter(
    (u) => !u.eliminated && !u.offMap && u.hex !== null && index.unitDefById.get(u.id)!.side === side
  );
  const enemyUnits = state.units.filter(
    (u) => !u.eliminated && !u.offMap && u.hex !== null && index.unitDefById.get(u.id)!.side === enemy
  );

  for (const pu of phasingUnits) {
    const puType = index.unitDefById.get(pu.id)!.type;
    for (const eu of enemyUnits) {
      if (!areInContact(pu.hex!, eu.hex!, index)) continue;
      const euType = index.unitDefById.get(eu.id)!.type;
      if (index.projectsZocAcrossEdge(eu.hex!, pu.hex!, euType)) {
        mustAttack.add(pu.id);
      }
      if (index.projectsZocAcrossEdge(pu.hex!, eu.hex!, puType)) {
        mustDefend.add(eu.id);
      }
    }
  }

  return {
    mustAttackIds: [...mustAttack],
    mustDefendIds: [...mustDefend],
  };
}

/**
 * Checks whether an artillery unit at `gunHex` can legally bombard `targetHex`.
 * - Artillery must not be in an enemy ZOC.
 * - Range: 2 from low/shoulder; 2 or 3 from crest; OR range 1 specifically across an
 *   impassable stream hexside (no melee contact, clear point-blank fire across the stream).
 * - LOS: for range >= 2, no intermediate shortest-path hex may be woods, woods-road, or pond.
 */
export function canArtilleryBombardHex(
  gunHex: HexId,
  targetHex: HexId,
  enemyZoc: Set<HexId>,
  index: ScenarioIndex
): boolean {
  if (enemyZoc.has(gunHex)) return false;
  const dist = hexDistance(gunHex, targetHex);
  const gunHexDef = index.hexById.get(gunHex);
  if (!gunHexDef) return false;
  if (dist === 1) {
    const cr = index.getStreamCrossing(gunHex, targetHex);
    return cr === "none" || cr === "ford";
  }
  const maxRange = gunHexDef.elevation === "crest" ? 3 : 2;
  if (dist < 2 || dist > maxRange) return false;

  const mids = intermediateHexes(gunHex, targetHex, index.pack.cols, index.pack.rows);
  for (const mh of mids) {
    const mDef = index.hexById.get(mh);
    if (!mDef) continue;
    if (mDef.terrain === "woods" || mDef.terrain === "woods-road" || mDef.terrain === "pond") {
      return false;
    }
  }
  return true;
}

/**
 * Returns remaining unsatisfied mandatory phasing attackers and defenders.
 */
export function getRemainingObligations(
  state: GameState,
  index: ScenarioIndex
): { mustAttackIds: string[]; mustDefendIds: string[] } {
  if (!state.combatMandatory) return { mustAttackIds: [], mustDefendIds: [] };
  const side = activeSideFromPhase(state.phase);
  if (!side) return { mustAttackIds: [], mustDefendIds: [] };
  const enemyZoc = computeZocSet(state, index, otherSide(side));
  const attackedSet = new Set(state.attackedDefenderIds);
  const unitById = new Map(state.units.map((u) => [u.id, u]));

  const mustAttackIds: string[] = [];
  for (const uid of state.combatMandatory.mustAttackIds) {
    const u = unitById.get(uid);
    if (!u || u.eliminated || u.offMap || u.hex === null || u.hasAttacked) continue;
    // Per NaW / Austerlitz rules: if no longer in an enemy ZOC, no longer required to attack
    if (!enemyZoc.has(u.hex)) continue;
    // Must have at least one unattacked enemy in contact
    const hasTarget = state.units.some(
      (e) =>
        !e.eliminated &&
        !e.offMap &&
        e.hex !== null &&
        index.unitDefById.get(e.id)!.side !== side &&
        !attackedSet.has(e.id) &&
        areInContact(u.hex!, e.hex, index)
    );
    if (hasTarget) mustAttackIds.push(uid);
  }

  const mustDefendIds: string[] = [];
  for (const eid of state.combatMandatory.mustDefendIds) {
    const e = unitById.get(eid);
    if (!e || e.eliminated || e.offMap || e.hex === null || attackedSet.has(eid)) continue;
    // Must still have at least one unattacked phasing unit in contact OR eligible bombarding arty
    const hasContactAttacker = state.units.some(
      (p) =>
        !p.eliminated &&
        !p.offMap &&
        p.hex !== null &&
        !p.hasAttacked &&
        index.unitDefById.get(p.id)!.side === side &&
        areInContact(p.hex, e.hex!, index)
    );
    const hasBombard = state.units.some(
      (p) =>
        !p.eliminated &&
        !p.offMap &&
        p.hex !== null &&
        !p.hasAttacked &&
        index.unitDefById.get(p.id)!.side === side &&
        index.unitDefById.get(p.id)!.type === "artillery" &&
        canArtilleryBombardHex(p.hex, e.hex!, enemyZoc, index)
    );
    if (hasContactAttacker || hasBombard) mustDefendIds.push(eid);
  }

  return { mustAttackIds, mustDefendIds };
}

/**
 * Validates and previews a proposed attack package (adjacent attackers + bombarding artillery vs defenders).
 */
export function previewAttack(
  state: GameState,
  attackerIds: readonly string[],
  bombardIds: readonly string[],
  defenderIds: readonly string[],
  reduceOddsSteps: number,
  index: ScenarioIndex
): AttackPreview {
  const invalid = (reason: string): AttackPreview => ({
    legal: false,
    reason,
    attackStrength: 0,
    defenseStrength: 0,
    baseColumn: "1-5",
    finalColumn: "1-5",
    uphillShift: 0,
    attackerDemoralizedShift: 0,
    defenderDemoralizedShift: 0,
    voluntaryReduction: 0,
    doubledDefenderIds: [],
    expectedAttackerLoss: 0,
    expectedDefenderLoss: 0,
  });

  if (state.pendingCombat) return invalid("Resolve pending combat step first");
  const side = activeSideFromPhase(state.phase);
  if (!side || (state.phase !== "french_combat" && state.phase !== "allied_combat")) {
    return invalid("Not in a combat phase");
  }
  if (defenderIds.length === 0) return invalid("Select at least one defender");
  if (attackerIds.length === 0 && bombardIds.length === 0) {
    return invalid("Select at least one attacker or bombarding artillery");
  }
  if (reduceOddsSteps < 0 || !Number.isInteger(reduceOddsSteps)) {
    return invalid("Invalid odds reduction");
  }

  const uniqueAtt = new Set(attackerIds);
  const uniqueBomb = new Set(bombardIds);
  const uniqueDef = new Set(defenderIds);
  if (
    uniqueAtt.size !== attackerIds.length ||
    uniqueBomb.size !== bombardIds.length ||
    uniqueDef.size !== defenderIds.length
  ) {
    return invalid("Duplicate unit in attack");
  }
  for (const id of uniqueAtt) {
    if (uniqueBomb.has(id)) return invalid("Unit cannot both melee and bombard");
  }

  const unitById = new Map(state.units.map((u) => [u.id, u]));
  const attackedSet = new Set(state.attackedDefenderIds);
  const enemy = otherSide(side);
  const enemyZoc = computeZocSet(state, index, enemy);

  const defenders: UnitState[] = [];
  for (const did of defenderIds) {
    const u = unitById.get(did);
    if (!u || u.eliminated || u.offMap || u.hex === null) {
      return invalid(`Defender ${did} not on map`);
    }
    if (index.unitDefById.get(did)!.side !== enemy) {
      return invalid(`Defender ${did} is not an enemy unit`);
    }
    if (attackedSet.has(did)) {
      return invalid(`Defender ${did} was already attacked this phase`);
    }
    defenders.push(u);
  }

  const attackers: UnitState[] = [];
  for (const aid of attackerIds) {
    const u = unitById.get(aid);
    if (!u || u.eliminated || u.offMap || u.hex === null) {
      return invalid(`Attacker ${aid} not on map`);
    }
    if (index.unitDefById.get(aid)!.side !== side) {
      return invalid(`Attacker ${aid} is not a friendly unit`);
    }
    if (u.hasAttacked) return invalid(`Attacker ${aid} already attacked this phase`);
    // Every adjacent attacker must be IN CONTACT with EVERY defender (no melee across impassable streams!)
    for (const d of defenders) {
      if (!areInContact(u.hex, d.hex!, index)) {
        return invalid(`Attacker ${aid} is not in contact with defender ${d.id}`);
      }
    }
    attackers.push(u);
  }

  const bombarders: UnitState[] = [];
  if (attackers.length === 0 && defenders.length > 1) {
    return invalid("Pure bombardment can target only one defender hex");
  }
  for (const bid of bombardIds) {
    const u = unitById.get(bid);
    if (!u || u.eliminated || u.offMap || u.hex === null) {
      return invalid(`Artillery ${bid} not on map`);
    }
    const def = index.unitDefById.get(bid)!;
    if (def.side !== side || def.type !== "artillery") {
      return invalid(`Unit ${bid} is not friendly artillery`);
    }
    if (u.hasAttacked) return invalid(`Artillery ${bid} already attacked this phase`);
    const inRangeOfAny = defenders.some((d) =>
      canArtilleryBombardHex(u.hex!, d.hex!, enemyZoc, index)
    );
    if (!inRangeOfAny) {
      return invalid(`Artillery ${bid} cannot bombard target (ZOC, range, or LOS blocked)`);
    }
    bombarders.push(u);
  }

  // Coverage & sole-unit checks against remaining mandatory obligations
  const mandatoryDefSet = new Set(state.combatMandatory?.mustDefendIds ?? []);
  const unattackedFriendly = state.units.filter(
    (u) =>
      !u.eliminated &&
      !u.offMap &&
      u.hex !== null &&
      !u.hasAttacked &&
      index.unitDefById.get(u.id)!.side === side &&
      !uniqueAtt.has(u.id) &&
      !uniqueBomb.has(u.id)
  );

  // Rule: Every adjacent attacker cannot leave a recorded enemy unit in contact with it uncovered
  for (const a of attackers) {
    for (const eid of mandatoryDefSet) {
      if (uniqueDef.has(eid) || attackedSet.has(eid)) continue;
      const e = unitById.get(eid);
      if (!e || e.eliminated || e.offMap || e.hex === null) continue;
      if (!areInContact(a.hex!, e.hex, index)) continue;
      const coveredByOther = unattackedFriendly.some(
        (other) =>
          areInContact(other.hex!, e.hex!, index) ||
          (index.unitDefById.get(other.id)!.type === "artillery" &&
            canArtilleryBombardHex(other.hex!, e.hex!, enemyZoc, index))
      );
      if (!coveredByOther) {
        return invalid(
          `Attacker ${a.id} is the last unit covering mandatory defender ${eid}`
        );
      }
    }
  }

  // Rule (Sole unit): A phasing unit in contact ONLY with defender(s) in this attack must join it
  for (const other of unattackedFriendly) {
    if (!enemyZoc.has(other.hex!)) continue;
    const contactWithDef = defenders.some((d) => areInContact(other.hex!, d.hex!, index));
    if (!contactWithDef) continue;
    const hasOtherUnattackedEnemy = state.units.some(
      (e) =>
        !e.eliminated &&
        !e.offMap &&
        e.hex !== null &&
        index.unitDefById.get(e.id)!.side === enemy &&
        !attackedSet.has(e.id) &&
        !uniqueDef.has(e.id) &&
        areInContact(other.hex!, e.hex, index)
    );
    if (!hasOtherUnattackedEnemy) {
      // Only enforce if `other` is legally able to join this multi-defender attack (in contact with ALL defenders)
      const canJoinAll = defenders.every((d) => areInContact(other.hex!, d.hex!, index));
      if (canJoinAll) {
        return invalid(
          `Unit ${other.id} has no other enemy target and must join this attack`
        );
      }
    }
  }

  // Strengths
  let adjacentAttackCs = 0;
  let bombardAttackCs = 0;
  for (const a of attackers) adjacentAttackCs += index.unitDefById.get(a.id)!.combatStrength;
  for (const b of bombarders) bombardAttackCs += index.unitDefById.get(b.id)!.combatStrength;
  const attackStrength = adjacentAttackCs + bombardAttackCs;

  let defenseStrength = 0;
  let defenderPrintedCs = 0;
  const doubledDefenderIds: string[] = [];
  for (const d of defenders) {
    const cs = index.unitDefById.get(d.id)!.combatStrength;
    defenderPrintedCs += cs;
    const hDef = index.hexById.get(d.hex!)!;
    if (isDefenseDoubledTerrain(hDef.terrain)) {
      defenseStrength += cs * 2;
      doubledDefenderIds.push(d.id);
    } else {
      defenseStrength += cs;
    }
  }

  const baseColumn = computeBaseOddsColumn(attackStrength, defenseStrength);

  // Uphill shift (-1): every adjacent attacker strictly lower than every defender
  let uphillShift = 0;
  if (attackers.length > 0) {
    const maxAttElev = Math.max(
      ...attackers.map((a) => ELEVATION_RANK[index.hexById.get(a.hex!)!.elevation])
    );
    const minDefElev = Math.min(
      ...defenders.map((d) => ELEVATION_RANK[index.hexById.get(d.hex!)!.elevation])
    );
    if (maxAttElev < minDefElev) {
      uphillShift = -1;
    }
  }

  const allAttackerIds = [...attackerIds, ...bombardIds];
  const attackerDemoralizedShift = isForceDemoralized(state, allAttackerIds, index) ? -1 : 0;
  const defenderDemoralizedShift = isForceDemoralized(state, defenderIds, index) ? 1 : 0;

  const afterVoluntary = shiftOddsColumn(baseColumn, -reduceOddsSteps);
  const finalColumn = shiftOddsColumn(
    afterVoluntary,
    uphillShift + attackerDemoralizedShift + defenderDemoralizedShift
  );

  const { expectedAttackerLoss, expectedDefenderLoss } = crtExpectedLosses(
    finalColumn,
    adjacentAttackCs,
    defenderPrintedCs
  );

  return {
    legal: true,
    attackStrength,
    defenseStrength,
    baseColumn,
    finalColumn,
    uphillShift,
    attackerDemoralizedShift,
    defenderDemoralizedShift,
    voluntaryReduction: reduceOddsSteps,
    doubledDefenderIds,
    expectedAttackerLoss,
    expectedDefenderLoss,
  };
}

/**
 * Finds legal 1-hex retreat candidates for `unit` away from `awayHexes`,
 * respecting ponds, woods, woods-road sides, impassable streams, enemy units,
 * and enemy ZOCs.
 */
export function findRetreatCandidates(
  state: GameState,
  unit: UnitState,
  awayHexes: readonly HexId[],
  index: ScenarioIndex,
  blockedHexes: Set<HexId>
): { empty: HexId[]; occupiedFriendly: HexId[] } {
  if (unit.hex === null) return { empty: [], occupiedFriendly: [] };
  const uDef = index.unitDefById.get(unit.id)!;
  const enemy = otherSide(uDef.side);
  const { byHex } = buildOccupancy(state, index);
  const enemyZoc = computeZocSet(state, index, enemy);

  const raw: HexId[] = [];
  const nbs = index.neighborsById.get(unit.hex) ?? [];
  for (const nb of nbs) {
    if (blockedHexes.has(nb)) continue;
    if (!index.canCrossEdge(unit.hex, nb, uDef.type)) continue;
    if (enemyZoc.has(nb)) continue;
    const occ = byHex.get(nb);
    if (occ && index.unitDefById.get(occ.id)!.side === enemy) continue;
    raw.push(nb);
  }

  if (raw.length === 0) return { empty: [], occupiedFriendly: [] };

  // Prefer hexes not adjacent to any away hex
  const notAdjAway = raw.filter((h) => !awayHexes.some((aw) => areAdjacent(h, aw)));
  const filtered = notAdjAway.length > 0 ? notAdjAway : raw;

  const empty: HexId[] = [];
  const occupiedFriendly: HexId[] = [];
  for (const h of filtered) {
    if (byHex.has(h)) occupiedFriendly.push(h);
    else empty.push(h);
  }
  return { empty, occupiedFriendly };
}

/**
 * Executes a required 1-hex retreat (with friendly displacement chain fallback).
 * Returns true if the unit retreated safely, false if eliminated due to no safe hex.
 */
export function executeRetreat(
  state: GameState,
  unitId: string,
  awayHexes: readonly HexId[],
  index: ScenarioIndex,
  recordStrain: boolean,
  visited: Set<HexId> = new Set()
): { survived: boolean; vacatedHex: HexId | null } {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || unit.eliminated || unit.hex === null) {
    return { survived: false, vacatedHex: null };
  }
  const startHex = unit.hex;
  visited.add(startHex);

  const { empty, occupiedFriendly } = findRetreatCandidates(
    state,
    unit,
    awayHexes,
    index,
    visited
  );

  // Prefer empty hex that maximizes distance from awayHexes (deterministic tie-break by hex id)
  if (empty.length > 0) {
    const chosen = [...empty].sort((a, b) => {
      const da = Math.min(...awayHexes.map((aw) => hexDistance(a, aw)));
      const db = Math.min(...awayHexes.map((aw) => hexDistance(b, aw)));
      return db - da || a - b;
    })[0]!;
    unit.hex = chosen;
    if (recordStrain) recordUnitRetreatStrain(state, unitId, index);
    return { survived: true, vacatedHex: startHex };
  }

  // Try displacing a friendly unit (snapshot hexes so failed chain rolls back cleanly)
  for (const cand of occupiedFriendly) {
    const occupant = state.units.find(
      (u) => !u.eliminated && !u.offMap && u.hex === cand
    );
    if (!occupant) continue;
    const savedPositions = state.units.map((u) => ({
      id: u.id,
      hex: u.hex,
      eliminated: u.eliminated,
    }));
    const chain = executeRetreat(
      state,
      occupant.id,
      [startHex],
      index,
      false,
      new Set(visited)
    );
    if (chain.survived) {
      unit.hex = cand;
      if (recordStrain) recordUnitRetreatStrain(state, unitId, index);
      return { survived: true, vacatedHex: startHex };
    }
    // Roll back failed displacement chain
    for (const snap of savedPositions) {
      const u = state.units.find((x) => x.id === snap.id)!;
      u.hex = snap.hex;
      u.eliminated = snap.eliminated;
    }
  }

  // No legal retreat candidate: eliminate unit
  unit.eliminated = true;
  unit.hex = null;
  recordUnitElimination(state, unitId, index);
  return { survived: false, vacatedHex: startHex };
}

export function resolveAttackMutating(
  state: GameState,
  attackerIds: readonly string[],
  bombardIds: readonly string[],
  defenderIds: readonly string[],
  reduceOddsSteps: number,
  index: ScenarioIndex
): { die: number; result: CombatResultCode; preview: AttackPreview } {
  const preview = previewAttack(
    state,
    attackerIds,
    bombardIds,
    defenderIds,
    reduceOddsSteps,
    index
  );
  if (!preview.legal) {
    throw new Error(`Illegal attack: ${preview.reason}`);
  }

  const side = activeSideFromPhase(state.phase)!;
  const enemy = otherSide(side);
  const unitById = new Map(state.units.map((u) => [u.id, u]));

  const attHexes = attackerIds.map((id) => unitById.get(id)!.hex!);
  const defHexes = defenderIds.map((id) => unitById.get(id)!.hex!);

  // Mark attackers & defenders used
  for (const id of [...attackerIds, ...bombardIds]) {
    unitById.get(id)!.hasAttacked = true;
  }
  for (const id of defenderIds) {
    state.attackedDefenderIds.push(id);
  }

  const { die, nextState } = rollD6(state.rngState);
  state.rngState = nextState;
  const result = resolveCrt(preview.finalColumn, die);

  const bombardRetreatObj =
    bombardIds.length > 0 && (result === "Ae" || result === "Ar" || result === "Ee")
      ? {
          side,
          eligibleUnitIds: [...bombardIds],
          awayHexes: [...defHexes],
        }
      : undefined;

  if (result === "Ae") {
    const vacated: HexId[] = [];
    for (const id of attackerIds) {
      const u = unitById.get(id)!;
      if (u.hex !== null) vacated.push(u.hex);
      u.eliminated = true;
      u.hex = null;
      recordUnitElimination(state, id, index);
    }
    const eligibleAdv = defenderIds.filter(
      (id) => !isUnitParentDemoralized(state, id, index)
    );
    if (eligibleAdv.length > 0 && vacated.length > 0) {
      state.pendingCombat = {
        kind: "advance",
        advance: { side: enemy, eligibleUnitIds: eligibleAdv, vacatedHexes: vacated },
        nextBombardRetreat: bombardRetreatObj,
      };
    } else if (bombardRetreatObj) {
      state.pendingCombat = {
        kind: "bombard_retreat",
        bombardRetreat: bombardRetreatObj,
      };
    }
  } else if (result === "Ar") {
    const vacated: HexId[] = [];
    const pendingRetreatIds: string[] = [];
    for (const id of attackerIds) {
      const u = unitById.get(id)!;
      const { empty, occupiedFriendly } = findRetreatCandidates(
        state,
        u,
        defHexes,
        index,
        new Set<HexId>()
      );
      if (empty.length > 0) {
        pendingRetreatIds.push(id);
      } else if (occupiedFriendly.length > 0) {
        const r = executeRetreat(state, id, defHexes, index, true);
        if (r.vacatedHex !== null) vacated.push(r.vacatedHex);
      } else {
        // Surrounded: eliminated immediately
        if (u.hex !== null) vacated.push(u.hex);
        u.eliminated = true;
        u.hex = null;
        recordUnitElimination(state, id, index);
      }
    }
    const eligibleAdv = defenderIds.filter(
      (id) => !isUnitParentDemoralized(state, id, index)
    );
    const nextAdv =
      eligibleAdv.length > 0
        ? { side: enemy, eligibleUnitIds: eligibleAdv, vacatedHexes: vacated }
        : undefined;
    if (pendingRetreatIds.length > 0) {
      state.pendingCombat = {
        kind: "retreat",
        retreat: {
          side,
          unitIds: pendingRetreatIds,
          awayHexes: [...defHexes],
          optional: false,
        },
        nextAdvance: nextAdv,
        nextBombardRetreat: bombardRetreatObj,
      };
    } else if (nextAdv && nextAdv.vacatedHexes.length > 0) {
      state.pendingCombat = {
        kind: "advance",
        advance: nextAdv,
        nextBombardRetreat: bombardRetreatObj,
      };
    } else if (bombardRetreatObj) {
      state.pendingCombat = {
        kind: "bombard_retreat",
        bombardRetreat: bombardRetreatObj,
      };
    }
  } else if (result === "De") {
    const vacated: HexId[] = [];
    for (const id of defenderIds) {
      const u = unitById.get(id)!;
      if (u.hex !== null) vacated.push(u.hex);
      u.eliminated = true;
      u.hex = null;
      recordUnitElimination(state, id, index);
    }
    const eligibleAdv = attackerIds.filter(
      (id) => !isUnitParentDemoralized(state, id, index)
    );
    if (eligibleAdv.length > 0 && vacated.length > 0) {
      state.pendingCombat = {
        kind: "advance",
        advance: { side, eligibleUnitIds: eligibleAdv, vacatedHexes: vacated },
      };
    }
  } else if (result === "Dr") {
    const away =
      attHexes.length > 0
        ? attHexes
        : bombardIds.map((b) => unitById.get(b)!.hex!);
    const vacated: HexId[] = [];
    const pendingRetreatIds: string[] = [];
    for (const id of defenderIds) {
      const u = unitById.get(id)!;
      const { empty, occupiedFriendly } = findRetreatCandidates(
        state,
        u,
        away,
        index,
        new Set<HexId>()
      );
      if (empty.length > 0) {
        pendingRetreatIds.push(id);
      } else if (occupiedFriendly.length > 0) {
        const r = executeRetreat(state, id, away, index, true);
        if (r.vacatedHex !== null) vacated.push(r.vacatedHex);
      } else {
        if (u.hex !== null) vacated.push(u.hex);
        u.eliminated = true;
        u.hex = null;
        recordUnitElimination(state, id, index);
      }
    }
    const eligibleAdv = attackerIds.filter(
      (id) => !isUnitParentDemoralized(state, id, index)
    );
    const nextAdv =
      eligibleAdv.length > 0
        ? { side, eligibleUnitIds: eligibleAdv, vacatedHexes: vacated }
        : undefined;
    if (pendingRetreatIds.length > 0) {
      state.pendingCombat = {
        kind: "retreat",
        retreat: {
          side: enemy,
          unitIds: pendingRetreatIds,
          awayHexes: [...away],
          optional: false,
        },
        nextAdvance: nextAdv,
      };
    } else if (nextAdv && nextAdv.vacatedHexes.length > 0) {
      state.pendingCombat = {
        kind: "advance",
        advance: nextAdv,
      };
    }
  } else if (result === "Ee") {
    let requiredCs = 0;
    const vacated: HexId[] = [];
    for (const id of defenderIds) {
      const u = unitById.get(id)!;
      requiredCs += index.unitDefById.get(id)!.combatStrength;
      if (u.hex !== null) vacated.push(u.hex);
      u.eliminated = true;
      u.hex = null;
      recordUnitElimination(state, id, index);
    }
    const adjTotalCs = attackerIds.reduce(
      (sum, id) => sum + index.unitDefById.get(id)!.combatStrength,
      0
    );
    if (attackerIds.length === 0) {
      // Pure bombardment Ee: defender eliminated, bombarders immune
      if (bombardRetreatObj) {
        state.pendingCombat = {
          kind: "bombard_retreat",
          bombardRetreat: bombardRetreatObj,
        };
      }
    } else if (adjTotalCs <= requiredCs || attackerIds.length === 1) {
      // All adjacent attackers must be eliminated (no choice needed)
      for (const id of attackerIds) {
        const u = unitById.get(id)!;
        u.eliminated = true;
        u.hex = null;
        recordUnitElimination(state, id, index);
      }
      if (bombardRetreatObj) {
        state.pendingCombat = {
          kind: "bombard_retreat",
          bombardRetreat: bombardRetreatObj,
        };
      }
    } else {
      // Attacker chooses which adjacent attacking units >= requiredCs to eliminate
      state.pendingCombat = {
        kind: "exchange",
        exchange: {
          attackerSide: side,
          requiredCs,
          adjacentAttackerIds: [...attackerIds],
          vacatedHexes: vacated,
        },
        nextBombardRetreat: bombardRetreatObj,
      };
    }
  }

  return { die, result, preview };
}
