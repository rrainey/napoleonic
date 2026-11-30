/**
 * Chance-Node Expectimax + Coordinated Movement Player (Search v1).
 *
 * Implements the RSI-Two architectural pattern from docs/research/reports/Austerlitz RSI architecture options.md:
 * - Uses ONLY `@napoleonic/engine` queries (zero duplicate movement/combat enumerators).
 * - Evaluates combat packages by expanding every distinct CRT outcome (De/Dr/Ee/Ar/Ae)
 *   on a fast cloned state weighted by exact 1/6..6/6 probabilities, capturing real
 *   post-combat effects: advances onto objectives, retreat displacement, parent strain/demoralization,
 *   and Southern Pocket LoC cutoffs.
 * - Coordinates movement around local force concentration, road/uphill efficiency,
 *   Crest artillery range-3 firing lines, and Augezd/Pratzen encirclement.
 */

import {
  CRT_1979,
  ELEVATION_RANK,
  applyActionMutating,
  areInContact,
  cloneState,
  computeVictoryBreakdown,
  computeZocSet,
  hexDistance,
  isDefenseDoubledTerrain,
  otherSide,
  previewAttack,
} from "@napoleonic/engine";
import type {
  Action,
  CombatResultCode,
  GameState,
  HexId,
  ScenarioIndex,
  Side,
} from "@napoleonic/engine";
import type { SimPolicy } from "../types";

export interface SearchEvalWeights {
  /** Weight on live engine Net VP (from side's perspective) */
  vpWeight: number;
  /** Weight on surviving printed CS balance */
  csBalanceWeight: number;
  /** Weight on parent cohesion strain differential */
  strainWeight: number;
  /** Weight on objective proximity & control shaping */
  objectiveWeight: number;
  /** Weight on local friendly concentration when entering contact */
  concentrationWeight: number;
  /** Weight on elevation & Crest artillery positioning */
  elevationWeight: number;
  /** Weight on defensive terrain (buildings/walled/fortified) */
  terrainWeight: number;
  /** Weight on Augezd / Pratzen southern pocket pressure (French) or Goldbach west-bank push (Allied) */
  operationalThrustWeight: number;
  /** Penalty for committing isolated/low-odds attacks */
  badOddsPenalty: number;
  /** Minimum state-value gain to take an optional combat */
  optionalCombatThreshold: number;
  /** Top-K combat packages to expand with full chance-node expectimax */
  topKCombat: number;
}

export const DEFAULT_SEARCH_FRENCH_WEIGHTS: SearchEvalWeights = {
  vpWeight: 1.6,
  csBalanceWeight: 0.9,
  strainWeight: 0.55,
  objectiveWeight: 1.5,
  concentrationWeight: 1.35,
  elevationWeight: 0.85,
  terrainWeight: 0.75,
  operationalThrustWeight: 1.4,
  badOddsPenalty: 1.4,
  optionalCombatThreshold: 0.15,
  topKCombat: 6,
};

export const DEFAULT_SEARCH_ALLIED_WEIGHTS: SearchEvalWeights = {
  vpWeight: 1.6,
  csBalanceWeight: 0.95,
  strainWeight: 0.55,
  objectiveWeight: 1.4,
  concentrationWeight: 1.25,
  elevationWeight: 0.95,
  terrainWeight: 0.85,
  operationalThrustWeight: 1.5,
  badOddsPenalty: 1.5,
  optionalCombatThreshold: 0.2,
  topKCombat: 6,
};

/**
 * Evaluates a board state from `side`'s perspective (higher is better for `side`).
 */
export function evaluateBoardState(
  state: GameState,
  index: ScenarioIndex,
  side: Side,
  w: SearchEvalWeights
): number {
  // Only run full-map LoC pocket BFS in late game (turns 8-10) during inner lookahead for 10x speed
  const vc = computeVictoryBreakdown(state, index, {
    includePocketCheck: state.turn >= 8,
  });
  const sign = side === "french" ? 1 : -1;
  let score = vc.netVp * sign * w.vpWeight;

  // Surviving CS balance & parent strain pressure
  let frCs = 0;
  let alCs = 0;
  for (const u of state.units) {
    if (u.eliminated) continue;
    const def = index.unitDefById.get(u.id)!;
    if (def.side === "french") frCs += def.combatStrength;
    else alCs += def.combatStrength;
  }
  score += (frCs - alCs) * sign * w.csBalanceWeight;

  // Parent strain ratio differential (smooth gradient before demoralization triggers)
  let frStrainRatio = 0;
  let alStrainRatio = 0;
  for (const pDef of index.pack.parents) {
    const pSt = state.parents[pDef.id]!;
    const r = Math.min(1.2, pSt.strain / Math.max(1, pDef.cohesionThreshold));
    if (pDef.side === "french") frStrainRatio += r * pDef.demoralizeVp;
    else alStrainRatio += r * pDef.demoralizeVp;
  }
  score += (alStrainRatio - frStrainRatio) * sign * 0.25 * w.strainWeight;

  // Positional shaping: Pratzen proximity, Crest control, Augezd pocket pressure, west-bank advance
  const obj = index.pack.objectives;
  let posFr = 0;
  let posAl = 0;
  for (const u of state.units) {
    if (u.eliminated || u.offMap || u.hex === null) continue;
    const def = index.unitDefById.get(u.id)!;
    const hDef = index.hexById.get(u.hex)!;
    const elevVal = ELEVATION_RANK[hDef.elevation] * 0.35 * w.elevationWeight;
    const terVal = (isDefenseDoubledTerrain(hDef.terrain) ? 0.35 : 0) * w.terrainWeight;

    if (def.side === "french") {
      const dPratzen = Math.min(
        hexDistance(u.hex, obj.pratzenVillageHex),
        hexDistance(u.hex, obj.pratzenSummitHex)
      );
      posFr += elevVal + terVal + Math.max(0, 12 - dPratzen) * 0.08 * w.objectiveWeight;
      // Reward pushing Vandamme/St-Hilaire/Reserve toward Augezd (1426) once Pratzen is contested
      if (
        (def.parentId === "fr_st_hilaire" ||
          def.parentId === "fr_vandamme" ||
          def.parentId === "fr_reserve") &&
        vc.pratzenVillageOwner === "french"
      ) {
        posFr += Math.max(0, 10 - hexDistance(u.hex, 1426)) * 0.07 * w.operationalThrustWeight;
      }
      if (def.type === "artillery" && hDef.elevation === "crest") {
        posFr += 0.7 * w.elevationWeight;
      }
    } else {
      const dPratzen = Math.min(
        hexDistance(u.hex, obj.pratzenVillageHex),
        hexDistance(u.hex, obj.pratzenSummitHex)
      );
      posAl += elevVal + terVal + Math.max(0, 10 - dPratzen) * 0.06 * w.objectiveWeight;
      if (
        def.type === "infantry" &&
        (def.parentId === "al_kienmayer" ||
          def.parentId === "al_col1" ||
          def.parentId === "al_col2")
      ) {
        const dWest = hexDistance(u.hex, 324); // west-bank Goldbach corridor
        posAl += Math.max(0, 12 - dWest) * 0.09 * w.operationalThrustWeight;
      }
      if (def.type === "artillery" && hDef.elevation === "crest") {
        posAl += 0.7 * w.elevationWeight;
      }
    }
  }
  score += (posFr - posAl) * sign;

  return score;
}

/**
 * Forces a specific die face (1..6) by finding an RNG state whose next rollD6() yields `targetDie`.
 * Precomputed once per face (instant O(1) lookup!).
 */
const FIXED_DIE_RNG_STATE: Record<number, number> = (() => {
  const map: Record<number, number> = {};
  for (let seed = 1; seed < 500; seed++) {
    let t = (seed + 0x6d2b79f5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const val = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    const die = Math.floor(val * 6) + 1;
    if (map[die] === undefined) map[die] = seed;
    if (Object.keys(map).length === 6) break;
  }
  return map;
})();

/**
 * Resolves any immediate post-combat pending steps (exchange / advance / bombard retreat)
 * greedily inside a lookahead clone so expectimax evaluates the true settled position.
 */
function settlePendingCombatInClone(
  clone: GameState,
  index: ScenarioIndex,
  w: SearchEvalWeights
): void {
  let guard = 0;
  while (clone.pendingCombat && guard < 12) {
    guard++;
    const pc = clone.pendingCombat;
    if (pc.kind === "retreat" && pc.retreat) {
      const uid = pc.retreat.unitIds[0]!;
      const u = clone.units.find((x) => x.id === uid);
      if (!u || u.eliminated || u.hex === null) break;
      const retSide = pc.retreat.side;
      // Pick the best retreat hex for the retreating side
      const nbs = index.neighborsById.get(u.hex) ?? [];
      let bestHex: HexId = u.hex;
      let bestVal = -Infinity;
      for (const nb of nbs) {
        try {
          const trial = cloneState(clone, false);
          applyActionMutating(trial, { type: "CHOOSE_RETREAT", unitId: uid, toHex: nb }, index);
          const v = evaluateBoardState(trial, index, retSide, w);
          if (v > bestVal) {
            bestVal = v;
            bestHex = nb;
          }
        } catch {
          /* illegal retreat hex */
        }
      }
      applyActionMutating(clone, { type: "CHOOSE_RETREAT", unitId: uid, toHex: bestHex }, index);
    } else if (pc.kind === "exchange" && pc.exchange) {
      // Pick minimum-CS subset >= requiredCs
      const ids = pc.exchange.adjacentAttackerIds;
      const req = pc.exchange.requiredCs;
      let bestSub = ids;
      let bestCost = Infinity;
      const masks = 1 << Math.min(ids.length, 6);
      for (let m = 1; m < masks; m++) {
        const sub: string[] = [];
        let cs = 0;
        for (let i = 0; i < Math.min(ids.length, 6); i++) {
          if (m & (1 << i)) {
            sub.push(ids[i]!);
            cs += index.unitDefById.get(ids[i]!)!.combatStrength;
          }
        }
        if (cs >= req && cs < bestCost) {
          bestCost = cs;
          bestSub = sub;
        }
      }
      applyActionMutating(clone, { type: "CHOOSE_EXCHANGE_LOSSES", unitIds: bestSub }, index);
    } else if (pc.kind === "advance" && pc.advance) {
      const advSide = pc.advance.side;
      // Evaluate decline vs advancing first eligible unit into highest-value vacated hex
      const declineVal = evaluateBoardState(clone, index, advSide, w);
      let bestAct: Action = { type: "DECLINE_ADVANCE" };
      let bestVal = declineVal;
      for (const uid of pc.advance.eligibleUnitIds) {
        const u = clone.units.find((x) => x.id === uid);
        if (!u || u.eliminated || u.hex === null) continue;
        const uDef = index.unitDefById.get(uid);
        for (const vh of pc.advance.vacatedHexes) {
          if (!areInContact(u.hex, vh, index) || !index.canCrossEdge(u.hex, vh, uDef?.type)) continue;
          const occupied = clone.units.some((x) => !x.eliminated && !x.offMap && x.hex === vh);
          if (occupied) continue;
          const trial = cloneState(clone, false);
          applyActionMutating(trial, { type: "ADVANCE_AFTER_COMBAT", unitId: uid, toHex: vh }, index);
          const v = evaluateBoardState(trial, index, advSide, w);
          if (v > bestVal) {
            bestVal = v;
            bestAct = { type: "ADVANCE_AFTER_COMBAT", unitId: uid, toHex: vh };
          }
        }
      }
      applyActionMutating(clone, bestAct, index);
    } else if (pc.kind === "bombard_retreat" && pc.bombardRetreat) {
      applyActionMutating(
        clone,
        {
          type: "BOMBARD_RETREAT",
          unitId: pc.bombardRetreat.eligibleUnitIds[0]!,
          toHex: null,
        },
        index
      );
    }
  }
}

/**
 * Exact CRT chance-node expectimax value for a single `DECLARE_ATTACK` action.
 * Groups identical CRT faces (e.g. 2-1 has 1 De, 3 Dr, 2 Ar -> only 3 clones!)
 * and computes exact expected `evaluateBoardState` after resolving exchanges & advances.
 */
function expectimaxAttackValue(
  state: GameState,
  action: Extract<Action, { type: "DECLARE_ATTACK" }>,
  index: ScenarioIndex,
  side: Side,
  w: SearchEvalWeights
): number {
  const prev = previewAttack(
    state,
    action.attackerIds,
    action.bombardIds ?? [],
    action.defenderIds,
    action.reduceOddsSteps ?? 0,
    index
  );
  if (!prev.legal) return -1e9;

  const row = CRT_1979[prev.finalColumn];
  // Group die faces by unique CombatResultCode
  const byResult = new Map<CombatResultCode, { count: number; sampleDie: number }>();
  for (let d = 1; d <= 6; d++) {
    const code = row[d - 1]!;
    const existing = byResult.get(code);
    if (existing) existing.count++;
    else byResult.set(code, { count: 1, sampleDie: d });
  }

  let ev = 0;
  for (const { count, sampleDie } of byResult.values()) {
    const clone = cloneState(state, false);
    clone.rngState = FIXED_DIE_RNG_STATE[sampleDie]!;
    applyActionMutating(clone, action, index);
    settlePendingCombatInClone(clone, index, w);
    ev += (count / 6) * evaluateBoardState(clone, index, side, w);
  }

  // Discourage suicidal low-odds optional attacks when better options exist
  if (prev.finalColumn === "1-5" || prev.finalColumn === "1-4" || prev.finalColumn === "1-3") {
    ev -= w.badOddsPenalty * 2.0;
  } else if (prev.finalColumn === "1-2") {
    ev -= w.badOddsPenalty * 0.6;
  }

  return ev;
}

function sectorTarget(
  unitId: string,
  state: GameState,
  index: ScenarioIndex,
  side: Side
): HexId {
  const obj = index.pack.objectives;
  const uDef = index.unitDefById.get(unitId)!;
  const pid = uDef.parentId;

  if (side === "french") {
    if (pid === "fr_hold" || pid === "fr_friant") {
      // Anchor Telnitz & Sokolnitz west-bank bridges
      return state.turn <= 3 ? 427 : 723;
    }
    if (pid === "fr_lannes") {
      return state.objectiveControl[obj.santonHex] !== "french"
        ? obj.santonHex
        : obj.blasowitzHex;
    }
    if (pid === "fr_murat") {
      return state.objectiveControl[obj.blasowitzHex] !== "french"
        ? obj.blasowitzHex
        : obj.holubitzHex;
    }
    if (pid === "fr_st_hilaire" || pid === "fr_vandamme") {
      if (state.objectiveControl[obj.pratzenVillageHex] !== "french") return obj.pratzenVillageHex;
      if (state.objectiveControl[obj.pratzenSummitHex] !== "french") return obj.pratzenSummitHex;
      return 1426; // Push south to Augezd to pocket the Allied south wing!
    }
    if (pid === "fr_bernadotte") {
      return state.objectiveControl[obj.pratzenVillageHex] !== "french"
        ? obj.pratzenVillageHex
        : obj.blasowitzHex;
    }
    // Guard & Oudinot Reserve
    if (state.objectiveControl[obj.pratzenSummitHex] !== "french") return obj.pratzenSummitHex;
    if (state.objectiveControl[obj.holubitzHex] !== "french") return obj.holubitzHex;
    return 1426;
  }

  // Allied sector targets
  if (pid === "al_kienmayer" || pid === "al_col1" || pid === "al_col2") {
    return 324; // Push west across Goldbach toward Brünn–Vienna road
  }
  if (pid === "al_col3") {
    return state.objectiveControl[obj.pratzenVillageHex] === "french"
      ? obj.pratzenVillageHex
      : 723;
  }
  if (pid === "al_col4" || pid === "al_ru_guard") {
    return state.objectiveControl[obj.pratzenVillageHex] === "french"
      ? obj.pratzenVillageHex
      : obj.pratzenSummitHex;
  }
  if (pid === "al_bagration" || pid === "al_col5") {
    return state.objectiveControl[obj.santonHex] === "french" ? obj.santonHex : obj.zuranHex;
  }
  return obj.pratzenSummitHex;
}

export function createExpectimaxPolicy(
  id: string,
  name: string,
  weights: SearchEvalWeights
): SimPolicy {
  return {
    id,
    name,
    chooseAction(
      state: GameState,
      legal: readonly Action[],
      index: ScenarioIndex,
      side: Side
    ): Action {
      const enemy = otherSide(side);
      const obj = index.pack.objectives;

      // 1. Pending combat sub-steps evaluated via exact board evaluator
      if (state.pendingCombat) {
        if (state.pendingCombat.kind === "retreat") {
          let best = legal[0]!;
          let bestVal = -Infinity;
          for (const a of legal) {
            if (a.type !== "CHOOSE_RETREAT") continue;
            const c = cloneState(state, false);
            applyActionMutating(c, a, index);
            const v = evaluateBoardState(c, index, side, weights);
            if (v > bestVal) {
              bestVal = v;
              best = a;
            }
          }
          return best;
        }
        if (state.pendingCombat.kind === "exchange") {
          let best = legal[0]!;
          let bestVal = -Infinity;
          for (const a of legal) {
            const c = cloneState(state, false);
            applyActionMutating(c, a, index);
            const v = evaluateBoardState(c, index, side, weights);
            if (v > bestVal) {
              bestVal = v;
              best = a;
            }
          }
          return best;
        }
        if (state.pendingCombat.kind === "advance") {
          let best: Action = { type: "DECLINE_ADVANCE" };
          let bestVal = evaluateBoardState(state, index, side, weights);
          for (const a of legal) {
            if (a.type !== "ADVANCE_AFTER_COMBAT") continue;
            const c = cloneState(state, false);
            applyActionMutating(c, a, index);
            const v = evaluateBoardState(c, index, side, weights);
            if (v > bestVal) {
              bestVal = v;
              best = a;
            }
          }
          return best;
        }
        if (state.pendingCombat.kind === "bombard_retreat") {
          let best = legal.find((a) => a.type === "BOMBARD_RETREAT" && a.toHex === null) ?? legal[0]!;
          let bestVal = evaluateBoardState(state, index, side, weights);
          for (const a of legal) {
            if (a.type !== "BOMBARD_RETREAT" || a.toHex === null) continue;
            const c = cloneState(state, false);
            applyActionMutating(c, a, index);
            const v = evaluateBoardState(c, index, side, weights);
            if (v > bestVal) {
              bestVal = v;
              best = a;
            }
          }
          return best;
        }
      }

      // 2. Movement Phase (coordinated local-concentration & objective scoring)
      if (state.phase === "french_movement" || state.phase === "allied_movement") {
        const reinf = legal.find((a) => a.type === "ENTER_REINFORCEMENT");
        if (reinf) return reinf;

        const enemyZoc = computeZocSet(state, index, enemy);
        const activeEnemies = state.units.filter(
          (u) =>
            !u.eliminated &&
            !u.offMap &&
            u.hex !== null &&
            index.unitDefById.get(u.id)!.side === enemy
        );
        const activeFriendlies = state.units.filter(
          (u) =>
            !u.eliminated &&
            !u.offMap &&
            u.hex !== null &&
            index.unitDefById.get(u.id)!.side === side
        );

        let bestMove: Action | null = null;
        let bestGain = 0.1;

        for (const a of legal) {
          if (a.type !== "MOVE_UNIT") continue;
          const u = state.units.find((x) => x.id === a.unitId)!;
          if (u.hex === null) continue;
          if (u.hasMoved && u.mpSpent > 1) continue;

          const uDef = index.unitDefById.get(u.id)!;
          const pSt = state.parents[uDef.parentId]!;
          const curHex = u.hex;
          const dstHex = a.toHex;
          const curDef = index.hexById.get(curHex)!;
          const dstDef = index.hexById.get(dstHex)!;
          const target = sectorTarget(u.id, state, index, side);

          // Progress toward sector target
          let score =
            (hexDistance(curHex, target) - hexDistance(dstHex, target)) *
            1.6 *
            weights.objectiveWeight;

          // Elevation & defensive terrain
          const elevDelta = ELEVATION_RANK[dstDef.elevation] - ELEVATION_RANK[curDef.elevation];
          score += elevDelta * weights.elevationWeight;
          const defDelta =
            (isDefenseDoubledTerrain(dstDef.terrain) ? 1 : 0) -
            (isDefenseDoubledTerrain(curDef.terrain) ? 1 : 0);
          score += defDelta * weights.terrainWeight;

          // Objective hex bonuses
          if (dstHex === obj.pratzenVillageHex || dstHex === obj.pratzenSummitHex) {
            score += 3.2 * weights.objectiveWeight;
          }
          if (
            side === "allied" &&
            (dstHex === obj.santonHex || dstHex === obj.schlapanitzHex || dstHex === obj.zuranHex)
          ) {
            score += 3.5 * weights.objectiveWeight;
          }
          if (side === "french" && (dstHex === obj.blasowitzHex || dstHex === obj.holubitzHex)) {
            score += 2.6 * weights.objectiveWeight;
          }
          if (
            side === "allied" &&
            uDef.type === "infantry" &&
            index.westBankGoldbachSet.has(dstHex) &&
            !index.westBankGoldbachSet.has(curHex)
          ) {
            score += 2.8 * weights.operationalThrustWeight;
          }
          // French pocketing pressure toward Augezd (1426)
          if (side === "french" && dstHex === 1426) {
            score += 2.2 * weights.operationalThrustWeight;
          }

          // Don't step off a held objective hex unless moving to another objective
          if (curDef.objectiveTag && !dstDef.objectiveTag) {
            score -= 2.8 * weights.objectiveWeight;
          }

          // Artillery: stay out of EZOC, climb onto Crest for range-3 bombardment
          if (uDef.type === "artillery") {
            if (enemyZoc.has(dstHex)) {
              score -= 6.0;
            } else {
              if (dstDef.elevation === "crest") score += 1.8 * weights.elevationWeight;
              const idealRange = dstDef.elevation === "crest" ? 3 : 2;
              const targetsInRange = activeEnemies.filter((e) => {
                const d = hexDistance(dstHex, e.hex!);
                return d >= 2 && d <= idealRange;
              }).length;
              score += Math.min(3, targetsInRange) * 0.9;
            }
          } else {
            // Coordinated concentration: evaluate local friendly vs enemy strength when entering EZOC!
            if (enemyZoc.has(dstHex)) {
              const adjEnemies = activeEnemies.filter((e) => areInContact(dstHex, e.hex!, index));
              const localEnemyDefCs = adjEnemies.reduce((sum, e) => {
                const eDef = index.unitDefById.get(e.id)!;
                const eh = index.hexById.get(e.hex!)!;
                return sum + eDef.combatStrength * (isDefenseDoubledTerrain(eh.terrain) ? 2 : 1);
              }, 0);
              // Count friendly maneuver CS already adjacent to those same enemies (or within 1 hex of dstHex)
              const supportCs = activeFriendlies
                .filter(
                  (f) =>
                    f.id !== u.id &&
                    adjEnemies.some((e) => areInContact(f.hex!, e.hex!, index))
                )
                .reduce((sum, f) => sum + index.unitDefById.get(f.id)!.combatStrength, 0);

              const combinedAttCs = uDef.combatStrength + supportCs;
              const effectiveRatio = combinedAttCs / Math.max(1, localEnemyDefCs);

              // Check if we'd be attacking uphill
              const attackingUphill = adjEnemies.some(
                (e) =>
                  ELEVATION_RANK[dstDef.elevation] <
                  ELEVATION_RANK[index.hexById.get(e.hex!)!.elevation]
              );
              const adjRatio = attackingUphill ? effectiveRatio * 0.65 : effectiveRatio;

              if (pSt.demoralized) {
                score -= 3.2;
              } else if (adjRatio >= 1.8) {
                score += weights.concentrationWeight * Math.min(2.5, adjRatio);
              } else if (adjRatio >= 1.0) {
                score += weights.concentrationWeight * 0.5;
              } else {
                // Avoid throwing a single division piecemeal uphill into a doubled defender!
                score -= (1.0 - adjRatio) * 3.5 * weights.concentrationWeight;
              }
            } else {
              // Mild cohesion bonus for staging near friendly units when approaching the enemy
              const nearFriends = activeFriendlies.filter(
                (f) => f.id !== u.id && hexDistance(dstHex, f.hex!) <= 2
              ).length;
              score += Math.min(2, nearFriends) * 0.22 * weights.concentrationWeight;
            }
          }

          if (score > bestGain) {
            bestGain = score;
            bestMove = a;
          }
        }

        return bestMove ?? { type: "END_MOVEMENT" };
      }

      // 3. Combat Phase: pre-rank legal attacks by fast preview EV, then run EXACT
      // CRT chance-node expectimax on the Top-K candidates!
      const canEnd = legal.some((a) => a.type === "END_COMBAT");
      const baseValue = evaluateBoardState(state, index, side, weights);

      const attackCandidates: Array<{
        action: Extract<Action, { type: "DECLARE_ATTACK" }>;
        quickEv: number;
      }> = [];

      for (const a of legal) {
        if (a.type !== "DECLARE_ATTACK") continue;
        const p = previewAttack(
          state,
          a.attackerIds,
          a.bombardIds ?? [],
          a.defenderIds,
          a.reduceOddsSteps ?? 0,
          index
        );
        if (!p.legal) continue;
        const quickEv =
          p.expectedDefenderLoss -
          p.expectedAttackerLoss * 1.1 +
          (a.attackerIds.length === 0 ? 0.5 : 0);
        attackCandidates.push({ action: a, quickEv });
      }

      if (attackCandidates.length === 0) {
        return { type: "END_COMBAT" };
      }

      attackCandidates.sort((a, b) => b.quickEv - a.quickEv);
      const topK = attackCandidates.slice(0, Math.max(4, Math.round(weights.topKCombat)));

      let bestAct: Action = topK[0]!.action;
      let bestVal = -Infinity;
      for (const cand of topK) {
        const ev = expectimaxAttackValue(state, cand.action, index, side, weights);
        if (ev > bestVal) {
          bestVal = ev;
          bestAct = cand.action;
        }
      }

      if (!canEnd || bestVal >= baseValue + weights.optionalCombatThreshold) {
        return bestAct;
      }
      return { type: "END_COMBAT" };
    },
  };
}
