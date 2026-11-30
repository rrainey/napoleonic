/** Pure & mutating state transitions for the Napoleonic rules engine. */

import {
  applyStartOfTurnIsolation,
  createInitialParentStates,
  isUnitParentDemoralized,
  recordUnitElimination,
  recordUnitRetreatStrain,
} from "./cohesion";
import {
  activeSideFromPhase,
  computeCombatMandatory,
  executeRetreat,
  findRetreatCandidates,
  getRemainingObligations,
  resolveAttackMutating,
} from "./combat";
import { listLegalActions } from "./legal";
import { areInContact, buildOccupancy } from "./loc";
import { canEnterReinforcement, computeReachableHexes } from "./movement";
import { initRng } from "./rng";
import type { ScenarioIndex } from "./scenario";
import type {
  Action,
  GameOptions,
  GameState,
  HexId,
  Side,
  UnitState,
} from "./types";
import {
  computeVictoryBreakdown,
  createInitialObjectiveControl,
  syncObjectiveControl,
} from "./victory";

export function createInitialState(
  index: ScenarioIndex,
  options: GameOptions = { seed: 1, recordEvents: true }
): GameState {
  const units: UnitState[] = index.pack.units.map((u) => ({
    id: u.id,
    hex: u.setupHex,
    offMap: u.setupHex === null,
    eliminated: false,
    mpSpent: 0,
    hasMoved: false,
    phaseStartHex: u.setupHex,
    phaseStartMpSpent: 0,
    hasAttacked: false,
  }));

  const state: GameState = {
    scenarioId: index.pack.scenarioId,
    rulesPackVersion: index.pack.rulesPackVersion,
    rulesHash: index.pack.rulesHash,
    turn: 1,
    phase: "french_movement",
    rngState: initRng(options.seed),
    units,
    parents: createInitialParentStates(index),
    objectiveControl: createInitialObjectiveControl(index),
    alliedParentIsolations: 0,
    combatMandatory: null,
    pendingCombat: null,
    attackedDefenderIds: [],
    outcome: null,
    winner: null,
    options: {
      seed: options.seed,
      recordEvents: options.recordEvents ?? true,
      morningFogHold: options.morningFogHold ?? true,
    },
    events: [],
  };

  // Run initial French start-of-turn LoC check (all units in supply at 07:00)
  applyStartOfTurnIsolation(state, "french", index);
  return state;
}

/** Fast deep clone of GameState (omits event log copy when `copyEvents = false` for search). */
export function cloneState(state: GameState, copyEvents = false): GameState {
  const parents: GameState["parents"] = {};
  for (const [k, v] of Object.entries(state.parents)) {
    parents[k] = { ...v };
  }
  return {
    scenarioId: state.scenarioId,
    rulesPackVersion: state.rulesPackVersion,
    rulesHash: state.rulesHash,
    turn: state.turn,
    phase: state.phase,
    rngState: state.rngState,
    units: state.units.map((u) => ({ ...u })),
    parents,
    objectiveControl: { ...state.objectiveControl },
    alliedParentIsolations: state.alliedParentIsolations,
    combatMandatory: state.combatMandatory
      ? {
          mustAttackIds: [...state.combatMandatory.mustAttackIds],
          mustDefendIds: [...state.combatMandatory.mustDefendIds],
        }
      : null,
    pendingCombat: state.pendingCombat
      ? structuredClone(state.pendingCombat)
      : null,
    attackedDefenderIds: [...state.attackedDefenderIds],
    outcome: state.outcome,
    winner: state.winner,
    options: { ...state.options },
    events: copyEvents ? state.events.map((e) => ({ ...e })) : [],
  };
}

function logEvent(
  state: GameState,
  type: string,
  detail: Record<string, unknown>
): void {
  if (!state.options.recordEvents) return;
  state.events.push({
    turn: state.turn,
    phase: state.phase,
    type,
    detail,
  });
}

function beginMovementPhase(state: GameState, side: Side, index: ScenarioIndex): void {
  state.phase = side === "french" ? "french_movement" : "allied_movement";
  state.combatMandatory = null;
  state.pendingCombat = null;
  state.attackedDefenderIds = [];
  for (const u of state.units) {
    u.mpSpent = 0;
    u.hasMoved = false;
    u.phaseStartHex = u.hex;
    u.phaseStartMpSpent = 0;
    u.hasAttacked = false;
  }
  const isolatedParents = applyStartOfTurnIsolation(state, side, index);
  if (isolatedParents.length > 0) {
    logEvent(state, "ISOLATION_STRAIN", { side, parentIds: isolatedParents });
  }
}

function advancePendingCombat(state: GameState): void {
  const pc = state.pendingCombat;
  if (!pc) return;
  if (
    pc.nextAdvance &&
    pc.nextAdvance.eligibleUnitIds.length > 0 &&
    pc.nextAdvance.vacatedHexes.length > 0
  ) {
    state.pendingCombat = {
      kind: "advance",
      advance: pc.nextAdvance,
      nextBombardRetreat: pc.nextBombardRetreat,
    };
  } else if (pc.nextBombardRetreat) {
    state.pendingCombat = {
      kind: "bombard_retreat",
      bombardRetreat: pc.nextBombardRetreat,
    };
  } else {
    state.pendingCombat = null;
  }
}

export function applyActionMutating(
  state: GameState,
  action: Action,
  index: ScenarioIndex
): GameState {
  if (state.phase === "game_over") {
    throw new Error("Game is already over");
  }

  const side = activeSideFromPhase(state.phase);
  if (!side) throw new Error(`Invalid phase ${state.phase}`);

  if (action.type === "MOVE_UNIT") {
    if (state.phase !== "french_movement" && state.phase !== "allied_movement") {
      throw new Error("MOVE_UNIT only allowed in movement phase");
    }
    const u = state.units.find((x) => x.id === action.unitId);
    if (!u || u.eliminated || u.offMap || u.hex === null) {
      throw new Error(`Unit ${action.unitId} cannot move`);
    }
    const uDef = index.unitDefById.get(u.id)!;
    if (uDef.side !== side) throw new Error("Cannot move enemy unit");
    const { costs } = computeReachableHexes(state, u, index);
    const cost = costs.get(action.toHex);
    if (cost === undefined) {
      throw new Error(`Hex ${action.toHex} is not legally reachable for ${u.id}`);
    }
    const fromHex = u.hex;
    u.hex = action.toHex;
    u.mpSpent += cost;
    u.hasMoved = true;
    syncObjectiveControl(state, index);
    logEvent(state, "MOVE_UNIT", { unitId: u.id, fromHex, toHex: action.toHex, cost });
    return state;
  }

  if (action.type === "UNDO_UNIT_MOVE") {
    if (state.phase !== "french_movement" && state.phase !== "allied_movement") {
      throw new Error("UNDO_UNIT_MOVE only allowed in movement phase");
    }
    const u = state.units.find((x) => x.id === action.unitId);
    if (!u || u.eliminated || u.offMap || u.phaseStartHex === null) {
      throw new Error("Unit cannot be undone");
    }
    const uDef = index.unitDefById.get(u.id)!;
    if (uDef.side !== side) throw new Error("Cannot undo enemy unit");
    const { byHex } = buildOccupancy(state, index);
    const occ = byHex.get(u.phaseStartHex);
    if (occ && occ.id !== u.id) {
      throw new Error("Cannot undo: start hex is now occupied by another unit");
    }
    u.hex = u.phaseStartHex;
    u.mpSpent = u.phaseStartMpSpent;
    u.hasMoved = u.mpSpent > 0;
    logEvent(state, "UNDO_UNIT_MOVE", { unitId: u.id, toHex: u.hex });
    return state;
  }

  if (action.type === "ENTER_REINFORCEMENT") {
    if (state.phase !== "french_movement" && state.phase !== "allied_movement") {
      throw new Error("ENTER_REINFORCEMENT only allowed in movement phase");
    }
    const u = state.units.find((x) => x.id === action.unitId);
    if (!u) throw new Error(`Unknown unit ${action.unitId}`);
    const uDef = index.unitDefById.get(u.id)!;
    if (uDef.side !== side) throw new Error("Cannot enter enemy reinforcement");
    const check = canEnterReinforcement(state, u, index);
    if (!check.legal || check.entryHex === null) {
      throw new Error(`Reinforcement entry illegal: ${check.reason}`);
    }
    u.offMap = false;
    u.hex = check.entryHex;
    u.mpSpent = 1;
    u.hasMoved = true;
    u.phaseStartHex = check.entryHex;
    u.phaseStartMpSpent = 1;
    syncObjectiveControl(state, index);
    logEvent(state, "ENTER_REINFORCEMENT", { unitId: u.id, entryHex: check.entryHex });
    return state;
  }

  if (action.type === "END_MOVEMENT") {
    if (state.phase !== "french_movement" && state.phase !== "allied_movement") {
      throw new Error("END_MOVEMENT only allowed in movement phase");
    }
    syncObjectiveControl(state, index);
    state.phase = side === "french" ? "french_combat" : "allied_combat";
    state.attackedDefenderIds = [];
    state.pendingCombat = null;
    for (const u of state.units) u.hasAttacked = false;
    state.combatMandatory = computeCombatMandatory(state, side, index);
    logEvent(state, "END_MOVEMENT", { side });
    return state;
  }

  if (action.type === "DECLARE_ATTACK") {
    const res = resolveAttackMutating(
      state,
      action.attackerIds,
      action.bombardIds ?? [],
      action.defenderIds,
      action.reduceOddsSteps ?? 0,
      index
    );
    syncObjectiveControl(state, index);
    logEvent(state, "COMBAT", {
      attackerIds: action.attackerIds,
      bombardIds: action.bombardIds ?? [],
      defenderIds: action.defenderIds,
      column: res.preview.finalColumn,
      die: res.die,
      result: res.result,
    });
    return state;
  }

  if (action.type === "CHOOSE_RETREAT") {
    const pc = state.pendingCombat;
    if (!pc || pc.kind !== "retreat" || !pc.retreat) {
      throw new Error("No pending retreat");
    }
    if (!pc.retreat.unitIds.includes(action.unitId)) {
      throw new Error(`Unit ${action.unitId} is not pending retreat`);
    }
    const u = state.units.find((x) => x.id === action.unitId)!;
    if (!u || u.eliminated || u.hex === null) {
      throw new Error(`Unit ${action.unitId} cannot retreat`);
    }
    const fromHex = u.hex;
    const { empty, occupiedFriendly } = findRetreatCandidates(
      state,
      u,
      pc.retreat.awayHexes,
      index,
      new Set<HexId>()
    );
    if (empty.length > 0) {
      if (!empty.includes(action.toHex)) {
        throw new Error(`Hex ${action.toHex} is not a legal retreat hex for ${u.id}`);
      }
      u.hex = action.toHex;
      recordUnitRetreatStrain(state, u.id, index);
      syncObjectiveControl(state, index);
      logEvent(state, "RETREAT", { unitId: u.id, fromHex, toHex: action.toHex });
    } else if (occupiedFriendly.length > 0) {
      executeRetreat(state, u.id, pc.retreat.awayHexes, index, true);
      syncObjectiveControl(state, index);
      logEvent(state, "RETREAT", { unitId: u.id, fromHex, toHex: u.hex });
    } else {
      u.eliminated = true;
      u.hex = null;
      recordUnitElimination(state, u.id, index);
      logEvent(state, "RETREAT_ELIMINATED", { unitId: u.id, fromHex });
    }

    if (pc.nextAdvance) {
      pc.nextAdvance.vacatedHexes.push(fromHex);
      // Re-filter eligible advancers in case retreat strain/demoralization changed anything
      pc.nextAdvance.eligibleUnitIds = pc.nextAdvance.eligibleUnitIds.filter(
        (id) => !isUnitParentDemoralized(state, id, index)
      );
    }

    pc.retreat.unitIds = pc.retreat.unitIds.filter((id) => id !== u.id);
    if (pc.retreat.unitIds.length === 0) {
      advancePendingCombat(state);
    }
    return state;
  }

  if (action.type === "CHOOSE_EXCHANGE_LOSSES") {
    const pc = state.pendingCombat;
    if (!pc || pc.kind !== "exchange" || !pc.exchange) {
      throw new Error("No pending exchange");
    }
    const allowed = new Set(pc.exchange.adjacentAttackerIds);
    const chosen = new Set(action.unitIds);
    let lostCs = 0;
    for (const uid of chosen) {
      if (!allowed.has(uid)) throw new Error(`Unit ${uid} not eligible for exchange`);
      lostCs += index.unitDefById.get(uid)!.combatStrength;
    }
    if (lostCs < pc.exchange.requiredCs) {
      throw new Error(
        `Exchange loss ${lostCs} is below required ${pc.exchange.requiredCs}`
      );
    }
    for (const uid of chosen) {
      const u = state.units.find((x) => x.id === uid)!;
      u.eliminated = true;
      u.hex = null;
      recordUnitElimination(state, uid, index);
    }
    const survivors = pc.exchange.adjacentAttackerIds.filter(
      (id) => !chosen.has(id) && !isUnitParentDemoralized(state, id, index)
    );
    logEvent(state, "EXCHANGE_LOSSES", { unitIds: [...chosen], lostCs });

    if (survivors.length > 0 && pc.exchange.vacatedHexes.length > 0) {
      state.pendingCombat = {
        kind: "advance",
        advance: {
          side: pc.exchange.attackerSide,
          eligibleUnitIds: survivors,
          vacatedHexes: pc.exchange.vacatedHexes,
        },
        nextBombardRetreat: pc.nextBombardRetreat,
      };
    } else {
      advancePendingCombat(state);
    }
    return state;
  }

  if (action.type === "ADVANCE_AFTER_COMBAT") {
    const pc = state.pendingCombat;
    if (!pc || pc.kind !== "advance" || !pc.advance) {
      throw new Error("No pending advance");
    }
    if (!pc.advance.eligibleUnitIds.includes(action.unitId)) {
      throw new Error(`Unit ${action.unitId} not eligible to advance`);
    }
    if (!pc.advance.vacatedHexes.includes(action.toHex)) {
      throw new Error(`Hex ${action.toHex} is not a vacated hex`);
    }
    const u = state.units.find((x) => x.id === action.unitId)!;
    if (u.eliminated || u.hex === null) throw new Error("Unit cannot advance");
    const { byHex } = buildOccupancy(state, index);
    if (byHex.has(action.toHex)) throw new Error("Vacated hex is already occupied");
    const uDef = index.unitDefById.get(u.id);
    if (!areInContact(u.hex, action.toHex, index) || !index.canCrossEdge(u.hex, action.toHex, uDef?.type)) {
      throw new Error("Unit cannot legally enter vacated hex");
    }
    const fromHex = u.hex;
    u.hex = action.toHex;
    syncObjectiveControl(state, index);
    logEvent(state, "ADVANCE", { unitId: u.id, fromHex, toHex: action.toHex });

    pc.advance.eligibleUnitIds = pc.advance.eligibleUnitIds.filter((id) => id !== u.id);
    pc.advance.vacatedHexes = pc.advance.vacatedHexes.filter((h) => h !== action.toHex);
    if (pc.advance.eligibleUnitIds.length === 0 || pc.advance.vacatedHexes.length === 0) {
      advancePendingCombat(state);
    }
    return state;
  }

  if (action.type === "DECLINE_ADVANCE") {
    const pc = state.pendingCombat;
    if (!pc || pc.kind !== "advance") throw new Error("No pending advance");
    advancePendingCombat(state);
    return state;
  }

  if (action.type === "BOMBARD_RETREAT") {
    const pc = state.pendingCombat;
    if (!pc || pc.kind !== "bombard_retreat" || !pc.bombardRetreat) {
      throw new Error("No pending bombard retreat");
    }
    if (!pc.bombardRetreat.eligibleUnitIds.includes(action.unitId)) {
      throw new Error(`Artillery ${action.unitId} not eligible for bombard retreat`);
    }
    if (action.toHex !== null) {
      const u = state.units.find((x) => x.id === action.unitId)!;
      const { empty } = findRetreatCandidates(
        state,
        u,
        pc.bombardRetreat.awayHexes,
        index,
        new Set<HexId>()
      );
      if (!empty.includes(action.toHex)) {
        throw new Error(`Hex ${action.toHex} is not a safe bombard retreat hex`);
      }
      u.hex = action.toHex;
      syncObjectiveControl(state, index);
      logEvent(state, "BOMBARD_RETREAT", { unitId: u.id, toHex: action.toHex });
    }
    pc.bombardRetreat.eligibleUnitIds = pc.bombardRetreat.eligibleUnitIds.filter(
      (id) => id !== action.unitId
    );
    if (pc.bombardRetreat.eligibleUnitIds.length === 0) {
      advancePendingCombat(state);
    }
    return state;
  }

  if (action.type === "END_COMBAT") {
    if (state.phase !== "french_combat" && state.phase !== "allied_combat") {
      throw new Error("END_COMBAT only allowed in combat phase");
    }
    if (state.pendingCombat) {
      throw new Error("Cannot end combat while a combat resolution step is pending");
    }
    const rem = getRemainingObligations(state, index);
    if (rem.mustAttackIds.length > 0 || rem.mustDefendIds.length > 0) {
      const legal = listLegalActions(state, index);
      if (!legal.some((a) => a.type === "END_COMBAT")) {
        throw new Error(
          `Mandatory combat obligations remain: attack=[${rem.mustAttackIds.join(",")}], defend=[${rem.mustDefendIds.join(",")}]`
        );
      }
    }
    syncObjectiveControl(state, index);
    logEvent(state, "END_COMBAT", { side });

    if (side === "french") {
      beginMovementPhase(state, "allied", index);
    } else if (state.turn < index.pack.turns) {
      state.turn += 1;
      beginMovementPhase(state, "french", index);
    } else {
      state.phase = "game_over";
      state.combatMandatory = null;
      state.pendingCombat = null;
      const vc = computeVictoryBreakdown(state, index);
      state.outcome = vc.projectedOutcome;
      state.winner = vc.winner;
      logEvent(state, "GAME_OVER", {
        frenchVp: vc.frenchVp,
        alliedVp: vc.alliedVp,
        netVp: vc.netVp,
        outcome: vc.projectedOutcome,
        winner: vc.winner,
      });
    }
    return state;
  }

  throw new Error(`Unknown action type`);
}

export function applyAction(
  state: GameState,
  action: Action,
  index: ScenarioIndex
): GameState {
  const next = cloneState(state, state.options.recordEvents ?? false);
  return applyActionMutating(next, action, index);
}
