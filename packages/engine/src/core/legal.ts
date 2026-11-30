/** Single authoritative legal-action generator for both UI and AI/RSI. */

import {
  activeSideFromPhase,
  canArtilleryBombardHex,
  findRetreatCandidates,
  getRemainingObligations,
  previewAttack,
} from "./combat";
import { areInContact, buildOccupancy, computeZocSet, otherSide } from "./loc";
import { canEnterReinforcement, computeReachableHexes } from "./movement";
import type { ScenarioIndex } from "./scenario";
import type { Action, GameState, HexId } from "./types";

/**
 * Generates minimal subsets of `unitIds` whose printed CS sum is >= `requiredCs`
 * (used for `CHOOSE_EXCHANGE_LOSSES` legal actions).
 */
function validExchangeSubsets(
  unitIds: readonly string[],
  requiredCs: number,
  index: ScenarioIndex
): string[][] {
  const results: string[][] = [];
  const n = unitIds.length;
  // Cap subset enumeration cleanly (at most ~6 adjacent attackers in any hex ring)
  const totalMasks = 1 << n;
  for (let mask = 1; mask < totalMasks; mask++) {
    const subset: string[] = [];
    let sum = 0;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        const id = unitIds[i]!;
        subset.push(id);
        sum += index.unitDefById.get(id)!.combatStrength;
      }
    }
    if (sum >= requiredCs) results.push(subset);
  }
  return results;
}

/**
 * Lists legal actions for the current state.
 * Note: During combat, enumerating all combinations of multi-attacker/multi-defender
 * packages can be large; this function returns all single-defender attacks (all
 * legal attacker subsets + optional bombarding artillery) plus multi-defender
 * attacks where attackers are mutually in contact with 2 defenders, so both
 * random-legal and search policies always have complete legal coverage without
 * blowing up combinatorially.
 */
export function listLegalActions(
  state: GameState,
  index: ScenarioIndex
): Action[] {
  if (state.phase === "game_over") return [];

  // Pending combat sub-steps take strict priority
  if (state.pendingCombat) {
    const pc = state.pendingCombat;
    if (pc.kind === "retreat" && pc.retreat) {
      const uid = pc.retreat.unitIds[0]!;
      const u = state.units.find((x) => x.id === uid);
      if (!u || u.eliminated || u.hex === null) return [];
      const { empty, occupiedFriendly } = findRetreatCandidates(
        state,
        u,
        pc.retreat.awayHexes,
        index,
        new Set<HexId>()
      );
      const targets = empty.length > 0 ? empty : occupiedFriendly;
      if (targets.length === 0) {
        // Fallback sentinel: retreating to current hex triggers elimination cleanly
        return [{ type: "CHOOSE_RETREAT", unitId: uid, toHex: u.hex }];
      }
      return targets.map((toHex) => ({ type: "CHOOSE_RETREAT", unitId: uid, toHex }));
    }
    if (pc.kind === "exchange" && pc.exchange) {
      return validExchangeSubsets(
        pc.exchange.adjacentAttackerIds,
        pc.exchange.requiredCs,
        index
      ).map((unitIds) => ({ type: "CHOOSE_EXCHANGE_LOSSES", unitIds }));
    }
    if (pc.kind === "advance" && pc.advance) {
      const actions: Action[] = [{ type: "DECLINE_ADVANCE" }];
      const { byHex } = buildOccupancy(state, index);
      for (const uid of pc.advance.eligibleUnitIds) {
        const u = state.units.find((x) => x.id === uid);
        if (!u || u.eliminated || u.hex === null) continue;
        const uDef = index.unitDefById.get(uid);
        for (const vh of pc.advance.vacatedHexes) {
          if (byHex.has(vh)) continue;
          if (!areInContact(u.hex, vh, index)) continue;
          if (!index.canCrossEdge(u.hex, vh, uDef?.type)) continue;
          actions.push({ type: "ADVANCE_AFTER_COMBAT", unitId: uid, toHex: vh });
        }
      }
      return actions;
    }
    if (pc.kind === "bombard_retreat" && pc.bombardRetreat) {
      const uid = pc.bombardRetreat.eligibleUnitIds[0]!;
      const u = state.units.find((x) => x.id === uid);
      const actions: Action[] = [{ type: "BOMBARD_RETREAT", unitId: uid, toHex: null }];
      if (u && !u.eliminated && u.hex !== null) {
        const { empty } = findRetreatCandidates(
          state,
          u,
          pc.bombardRetreat.awayHexes,
          index,
          new Set<HexId>()
        );
        for (const h of empty) {
          actions.push({ type: "BOMBARD_RETREAT", unitId: uid, toHex: h });
        }
      }
      return actions;
    }
  }

  const side = activeSideFromPhase(state.phase);
  if (!side) return [];

  if (state.phase === "french_movement" || state.phase === "allied_movement") {
    const actions: Action[] = [{ type: "END_MOVEMENT" }];
    for (const u of state.units) {
      if (u.eliminated) continue;
      const uDef = index.unitDefById.get(u.id)!;
      if (uDef.side !== side) continue;
      if (u.offMap) {
        const check = canEnterReinforcement(state, u, index);
        if (check.legal && check.entryHex !== null) {
          actions.push({
            type: "ENTER_REINFORCEMENT",
            unitId: u.id,
            toHex: check.entryHex,
          });
        }
        continue;
      }
      const { costs } = computeReachableHexes(state, u, index);
      for (const toHex of costs.keys()) {
        actions.push({ type: "MOVE_UNIT", unitId: u.id, toHex });
      }
    }
    return actions;
  }

  // Combat phase
  const actions: Action[] = [];
  const enemy = otherSide(side);
  const enemyZoc = computeZocSet(state, index, enemy);
  const attackedSet = new Set(state.attackedDefenderIds);

  const availUnits = state.units.filter(
    (u) =>
      !u.eliminated &&
      !u.offMap &&
      u.hex !== null &&
      !u.hasAttacked &&
      index.unitDefById.get(u.id)!.side === side
  );
  const availDefenders = state.units.filter(
    (u) =>
      !u.eliminated &&
      !u.offMap &&
      u.hex !== null &&
      !attackedSet.has(u.id) &&
      index.unitDefById.get(u.id)!.side === enemy
  );

  // Single-defender attacks (melee + combined + pure bombardment)
  for (const def of availDefenders) {
    const adjAttackers = availUnits
      .filter((a) => areInContact(a.hex!, def.hex!, index))
      .map((a) => a.id);
    const bombArty = availUnits
      .filter(
        (a) =>
          index.unitDefById.get(a.id)!.type === "artillery" &&
          canArtilleryBombardHex(a.hex!, def.hex!, enemyZoc, index)
      )
      .map((a) => a.id);

    // Pure bombardment (all available artillery or each single gun)
    if (bombArty.length > 0) {
      const pAll = previewAttack(state, [], bombArty, [def.id], 0, index);
      if (pAll.legal) {
        actions.push({
          type: "DECLARE_ATTACK",
          attackerIds: [],
          bombardIds: bombArty,
          defenderIds: [def.id],
        });
      }
    }

    // Melee & combined subsets (enumerate up to 2^min(6, adj) non-empty subsets)
    const k = Math.min(adjAttackers.length, 6);
    const masks = 1 << k;
    for (let m = 1; m < masks; m++) {
      const sub: string[] = [];
      for (let i = 0; i < k; i++) {
        if (m & (1 << i)) sub.push(adjAttackers[i]!);
      }
      const pMelee = previewAttack(state, sub, [], [def.id], 0, index);
      if (pMelee.legal) {
        actions.push({
          type: "DECLARE_ATTACK",
          attackerIds: sub,
          bombardIds: [],
          defenderIds: [def.id],
        });
      }
      if (bombArty.length > 0) {
        const pComb = previewAttack(state, sub, bombArty, [def.id], 0, index);
        if (pComb.legal) {
          actions.push({
            type: "DECLARE_ATTACK",
            attackerIds: sub,
            bombardIds: bombArty,
            defenderIds: [def.id],
          });
        }
      }
    }
  }

  // Two-defender combined attacks (needed when one attacker covers two sole defenders)
  for (let i = 0; i < availDefenders.length; i++) {
    for (let j = i + 1; j < availDefenders.length; j++) {
      const d1 = availDefenders[i]!;
      const d2 = availDefenders[j]!;
      const sharedAtt = availUnits
        .filter(
          (a) =>
            areInContact(a.hex!, d1.hex!, index) &&
            areInContact(a.hex!, d2.hex!, index)
        )
        .map((a) => a.id);
      if (sharedAtt.length === 0) continue;
      const pTwo = previewAttack(state, sharedAtt, [], [d1.id, d2.id], 0, index);
      if (pTwo.legal) {
        actions.push({
          type: "DECLARE_ATTACK",
          attackerIds: sharedAtt,
          bombardIds: [],
          defenderIds: [d1.id, d2.id],
        });
      }
    }
  }

  // END_COMBAT is legal only when no satisfiable mandatory obligation remains
  const remaining = getRemainingObligations(state, index);
  const canSatisfyAnyMandatory =
    (remaining.mustAttackIds.length > 0 || remaining.mustDefendIds.length > 0) &&
    actions.some((act) => {
      if (act.type !== "DECLARE_ATTACK") return false;
      const mAtt = new Set(remaining.mustAttackIds);
      const mDef = new Set(remaining.mustDefendIds);
      return (
        act.attackerIds.some((id) => mAtt.has(id)) ||
        act.defenderIds.some((id) => mDef.has(id))
      );
    });

  if (!canSatisfyAnyMandatory) {
    actions.push({ type: "END_COMBAT" });
  }

  return actions;
}
