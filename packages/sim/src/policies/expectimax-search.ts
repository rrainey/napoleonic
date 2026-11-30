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
  canArtilleryBombardHex,
  cloneState,
  computeReachableHexes,
  computeVictoryBreakdown,
  computeZocSet,
  hexCol,
  hexDistance,
  hexRow,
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
  /** Phase 02: Weight on sealing (FR) / breaking (AL) the Pratzen-Augezd LoC cordon */
  cordonWeight?: number;
  /** Phase 02: Weight on holding Goldbach bridgeheads & denying west-bank crossings */
  bridgeDefenseWeight?: number;
  /** Phase 02: Weight on preserving near-demoralized friendly parents & breaking enemy parents */
  cohesionProtectWeight?: number;
  /** Phase 03: Weight on 2-ply opponent counterattack threat avoidance during Movement */
  threatAvoidWeight?: number;
  /** Phase 03: Weight on cutting enemy retreat exits & staging high-odds combined attacks */
  retreatCutWeight?: number;
  /** Phase 03: Weight on mutually supporting friendly flanks & Reserve/Guard preservation */
  flankGuardWeight?: number;
  /** Phase 03b: Weight on mandatory-combat suicide gate & elevation-flank / artillery strongpoint synergy */
  combinedArmsGateWeight?: number;
  /** Phase 04: Weight on Top-5 post-move exact board-state verification (evaluateBoardState delta) */
  moveEvalWeight?: number;
}

export const DEFAULT_SEARCH_FRENCH_WEIGHTS: SearchEvalWeights = {
  vpWeight: 1.8784,
  csBalanceWeight: 0.8273,
  strainWeight: 0.643,
  objectiveWeight: 1.2575,
  concentrationWeight: 1.8817,
  elevationWeight: 0.9672,
  terrainWeight: 0.7483,
  operationalThrustWeight: 1.2548,
  badOddsPenalty: 1.1366,
  optionalCombatThreshold: 0.1728,
  topKCombat: 6,
  cordonWeight: 1.9457,
  bridgeDefenseWeight: 1.1918,
  cohesionProtectWeight: 1.5163,
  threatAvoidWeight: 1.4699,
  retreatCutWeight: 0.7385,
  flankGuardWeight: 0.7646,
  combinedArmsGateWeight: 0.05,
  moveEvalWeight: 0.45,
};

export const DEFAULT_SEARCH_ALLIED_WEIGHTS: SearchEvalWeights = {
  vpWeight: 2.31,
  csBalanceWeight: 1.0733,
  strainWeight: 0.6542,
  objectiveWeight: 1.4055,
  concentrationWeight: 0.8997,
  elevationWeight: 0.8151,
  terrainWeight: 0.5397,
  operationalThrustWeight: 1.4424,
  badOddsPenalty: 1.2234,
  optionalCombatThreshold: 0.144,
  topKCombat: 6,
  cordonWeight: 1.6614,
  bridgeDefenseWeight: 1.2835,
  cohesionProtectWeight: 0.9221,
  threatAvoidWeight: 0.7481,
  retreatCutWeight: 2.0464,
  flankGuardWeight: 0.6785,
  combinedArmsGateWeight: 0.1996,
  moveEvalWeight: 0.45,
};

/** Pratzen summit (1520) -> Augezd/Litava bank (1427) LoC cordon chain (8 rows). */
const PRATZEN_AUGEZD_CORDON: readonly HexId[] = [
  1520, 1521, 1422, 1423, 1424, 1425, 1426, 1427,
];
/** Three ideal 3-unit ZOC anchor hexes that seal all 8 rows of the Pratzen-Augezd neck. */
const CORDON_ANCHORS: readonly HexId[] = [1520, 1423, 1426];
/** Southern/central Goldbach bridgeheads on the west bank. */
const GOLDBACH_BRIDGEHEADS: readonly HexId[] = [427, 723, 724, 917];

/**
 * Computes how tightly French units/ZOC are pinching the Pratzen-Augezd LoC corridor
 * while Allied combat strength is committed in the southern Goldbach valley.
 * Completely situational: returns 0 if no Allied CS is committed south/west of the neck.
 */
function computeCordonSignal(
  state: GameState,
  index: ScenarioIndex
): { sealedRows: number; trappedSouthCs: number; pressure: number } {
  let trappedSouthCs = 0;
  const frHexes = new Set<HexId>();
  const alRoadHexes = new Set<HexId>();
  const frZoc = new Set<HexId>();

  for (const u of state.units) {
    if (u.eliminated || u.offMap || u.hex === null) continue;
    const def = index.unitDefById.get(u.id)!;
    if (def.side === "french") {
      frHexes.add(u.hex);
      const nbs = index.neighborsById.get(u.hex);
      if (nbs) {
        for (const nb of nbs) {
          if (!index.isImpassableStreamEdge(u.hex, nb)) frZoc.add(nb);
        }
      }
    } else {
      const c = hexCol(u.hex);
      const r = hexRow(u.hex);
      if ((c <= 14 && r >= 21) || index.westBankGoldbachSet.has(u.hex)) {
        trappedSouthCs += def.combatStrength;
      }
      const hDef = index.hexById.get(u.hex);
      if (hDef && (hDef.roadNeighbors?.length ?? 0) > 0) {
        alRoadHexes.add(u.hex);
      }
    }
  }

  if (trappedSouthCs === 0) {
    return { sealedRows: 0, trappedSouthCs: 0, pressure: 0 };
  }

  let sealedRows = 0;
  for (const ch of PRATZEN_AUGEZD_CORDON) {
    if (frHexes.has(ch) || (frZoc.has(ch) && !alRoadHexes.has(ch))) {
      sealedRows++;
    }
  }

  const ratio = sealedRows / PRATZEN_AUGEZD_CORDON.length;
  // Super-linear ramp so every additional row sealed increases marginal value toward the LoC cutoff
  const pressure = Math.pow(ratio, 1.55) * Math.min(36, trappedSouthCs) * 0.32;
  return { sealedRows, trappedSouthCs, pressure };
}

interface EnemyThreatMap {
  /** Per-hex sorted list (descending) of enemy maneuver CS able to attack that hex next turn */
  maneuverByHex: Map<HexId, number[]>;
  /** Per-hex total enemy artillery bombardment CS able to fire on that hex next turn */
  artyByHex: Map<HexId, number>;
}

/**
 * Phase 03: Builds a 2-ply Opponent Counterattack Threat Map using ONLY `@napoleonic/engine`
 * reachability (`computeReachableHexes`) and artillery LOS (`canArtilleryBombardHex`).
 * Computed once per Movement Phase (~0.3 ms) and cached by turn+phase inside the policy.
 */
function buildEnemyThreatMap(
  state: GameState,
  index: ScenarioIndex,
  enemy: Side
): EnemyThreatMap {
  const maneuverByHex = new Map<HexId, number[]>();
  const artyByHex = new Map<HexId, number>();

  // Temporary view where enemy units have 0 mpSpent for next-turn reachability
  const enemyView = cloneState(state, false);
  for (const u of enemyView.units) {
    u.mpSpent = 0;
  }

  // Occupied hexes (used only for artillery LOS; engine ignores units for LOS anyway)
  const emptyBlocked = new Set<HexId>();

  for (const e of enemyView.units) {
    if (e.eliminated || e.offMap || e.hex === null) continue;
    const eDef = index.unitDefById.get(e.id)!;
    if (eDef.side !== enemy) continue;

    if (eDef.type === "artillery") {
      const ehDef = index.hexById.get(e.hex)!;
      const maxRange = ehDef.elevation === "crest" ? 3 : 2;
      // Check all hexes within maxRange of artillery's current position (incl. range 1 across impassable streams)
      for (const h of index.pack.hexes) {
        const d = hexDistance(e.hex, h.id);
        if (d < 1 || d > maxRange) continue;
        if (canArtilleryBombardHex(e.hex, h.id, emptyBlocked, index)) {
          artyByHex.set(h.id, (artyByHex.get(h.id) ?? 0) + eDef.combatStrength);
        }
      }
      continue;
    }

    // Maneuver unit (infantry / cavalry): exact next-turn reachability via engine!
    const { costs } = computeReachableHexes(enemyView, e, index);
    const threatened = new Map<HexId, number>();

    const markAdjacentFrom = (pos: HexId, mult: number): void => {
      const nbs = index.neighborsById.get(pos);
      if (!nbs) return;
      const effCs = eDef.combatStrength * mult;
      for (const nb of nbs) {
        if (index.isImpassableStreamEdge(pos, nb)) continue;
        const prev = threatened.get(nb) ?? 0;
        if (effCs > prev) threatened.set(nb, effCs);
      }
    };

    // Can attack immediately from current hex
    markAdjacentFrom(e.hex, 1.0);
    // Or after a short 1-2 MP counter-move on opponent's next Movement Phase
    // (excludes distant 3-5 MP phantom threats that over-penalize normal advances)
    for (const [rh, mp] of costs.entries()) {
      if (mp > 2) continue;
      const mult = mp === 1 ? 0.95 : 0.72;
      markAdjacentFrom(rh, mult);
    }

    for (const [th, cs] of threatened.entries()) {
      let arr = maneuverByHex.get(th);
      if (!arr) {
        arr = [];
        maneuverByHex.set(th, arr);
      }
      arr.push(cs);
    }
  }

  for (const arr of maneuverByHex.values()) {
    arr.sort((a, b) => b - a);
  }
  return { maneuverByHex, artyByHex };
}

/**
 * Evaluates a board state from `side`'s perspective (higher is better for `side`).
 */
export function evaluateBoardState(
  state: GameState,
  index: ScenarioIndex,
  side: Side,
  w: SearchEvalWeights
): number {
  // Run exact LoC pocket BFS from Turn 5 onward for v4 (Turn 6+ for legacy v2/v3)
  const pocketTurn = (w.moveEvalWeight ?? 0) > 0 ? 5 : 6;
  const vc = computeVictoryBreakdown(state, index, {
    includePocketCheck: state.turn >= pocketTurn,
  });
  const sign = side === "french" ? 1 : -1;
  let score = vc.netVp * sign * w.vpWeight;
  const cordonW = w.cordonWeight ?? 0;
  const bridgeW = w.bridgeDefenseWeight ?? 0;
  const cohW = w.cohesionProtectWeight ?? 0;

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

  // Phase 02: Smooth Pratzen-Augezd LoC cordon signal (symmetric: FR seals, AL breaks/escapes)
  if (cordonW > 0 && state.turn >= 3) {
    const cordon = computeCordonSignal(state, index);
    score += cordon.pressure * sign * cordonW;
  }

  // Phase 02: Goldbach bridgehead defense vs west-bank penetration
  if (bridgeW > 0 && state.turn <= 7) {
    let bridgeScore = 0;
    const frOcc = new Set<HexId>();
    const alInfHexes: HexId[] = [];
    for (const u of state.units) {
      if (u.eliminated || u.offMap || u.hex === null) continue;
      const d = index.unitDefById.get(u.id)!;
      if (d.side === "french") frOcc.add(u.hex);
      else if (d.type === "infantry") alInfHexes.push(u.hex);
    }
    for (const bh of GOLDBACH_BRIDGEHEADS) {
      const threatened = alInfHexes.some((ah) => hexDistance(ah, bh) <= 4);
      if (!threatened) continue;
      const heldDirectly = frOcc.has(bh);
      const heldByZoc =
        !heldDirectly &&
        (index.neighborsById.get(bh) ?? []).some(
          (nb) => frOcc.has(nb) && !index.isImpassableStreamEdge(nb, bh)
        );
      if (heldDirectly) bridgeScore += 1.4;
      else if (heldByZoc) bridgeScore += 0.7;
      else bridgeScore -= 1.2;
    }
    score += bridgeScore * sign * bridgeW * 0.45;
  }

  // Phase 02: Cohesion threshold brinkmanship (bonus for pushing enemy parent within 1-2 strain of break)
  if (cohW > 0) {
    let brinkFr = 0;
    let brinkAl = 0;
    for (const pDef of index.pack.parents) {
      const pSt = state.parents[pDef.id]!;
      if (pSt.demoralized) continue;
      const rem = pDef.cohesionThreshold - pSt.strain;
      if (rem <= 2) {
        const urgency = (3 - Math.max(0, rem)) * 0.4 * (pDef.demoralizeVp / 6);
        if (pDef.side === "french") brinkFr += urgency;
        else brinkAl += urgency;
      }
    }
    score += (brinkAl - brinkFr) * sign * cohW;
  }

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
  side: Side,
  cordonSealedRows: number,
  trappedSouthCs: number
): HexId {
  const obj = index.pack.objectives;
  const uDef = index.unitDefById.get(unitId)!;
  const pid = uDef.parentId;

  if (side === "french") {
    if (pid === "fr_hold" || pid === "fr_friant") {
      // Split Goldbach defense: 3e/Tir. & Friant hold Telnitz (0427); Legrand anchors Sokolnitz (0724/0723)
      if (unitId === "au-fr-legrand") {
        return 724;
      }
      if (unitId === "au-fr-margaron") {
        // Screen whichever west-bank gap has enemy infantry closer
        const hasWestEnemyNearSok = state.units.some(
          (e) =>
            !e.eliminated &&
            !e.offMap &&
            e.hex !== null &&
            index.unitDefById.get(e.id)!.side === "allied" &&
            hexDistance(e.hex, 723) <= 2
        );
        return hasWestEnemyNearSok ? 623 : 525;
      }
      return 427;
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

    // Helper: pick an unoccupied Pratzen-Augezd cordon anchor [1520, 1423, 1426] when Allies are committed south
    const pickCordonAnchor = (fallback: HexId): HexId => {
      if (trappedSouthCs < 8) return fallback;
      const frOccupied = new Set<HexId>(
        state.units
          .filter(
            (x) =>
              !x.eliminated &&
              !x.offMap &&
              x.hex !== null &&
              x.id !== unitId &&
              index.unitDefById.get(x.id)!.side === "french"
          )
          .map((x) => x.hex!)
      );
      const u = state.units.find((x) => x.id === unitId);
      const openAnchors = CORDON_ANCHORS.filter((ah) => !frOccupied.has(ah));
      if (openAnchors.length === 0) return 1426;
      if (!u || u.hex === null) return openAnchors[0]!;
      let best = openAnchors[0]!;
      let bestD = hexDistance(u.hex, best);
      for (const ah of openAnchors.slice(1)) {
        const d = hexDistance(u.hex, ah);
        if (d < bestD) {
          bestD = d;
          best = ah;
        }
      }
      return best;
    };

    if (pid === "fr_st_hilaire" || pid === "fr_vandamme") {
      if (state.objectiveControl[obj.pratzenVillageHex] !== "french") return obj.pratzenVillageHex;
      if (state.objectiveControl[obj.pratzenSummitHex] !== "french") return obj.pratzenSummitHex;
      return pickCordonAnchor(1426);
    }
    if (pid === "fr_bernadotte") {
      if (state.objectiveControl[obj.pratzenVillageHex] !== "french") return obj.pratzenVillageHex;
      if (state.turn >= 5 && trappedSouthCs >= 10 && cordonSealedRows < 7) {
        return pickCordonAnchor(obj.blasowitzHex);
      }
      return obj.blasowitzHex;
    }
    // Guard & Oudinot Reserve
    if (state.objectiveControl[obj.pratzenSummitHex] !== "french") return obj.pratzenSummitHex;
    if (state.turn >= 5 && trappedSouthCs >= 10 && cordonSealedRows < 7) {
      return pickCordonAnchor(obj.holubitzHex);
    }
    if (state.objectiveControl[obj.holubitzHex] !== "french") return obj.holubitzHex;
    return 1426;
  }

  // Allied sector targets
  // Counterplay: if French are actively sealing the Pratzen-Augezd cordon, nearby Allied units counter-punch it
  if (
    state.turn >= 4 &&
    cordonSealedRows >= 4 &&
    (pid === "al_col1" || pid === "al_col2" || pid === "al_col3")
  ) {
    const u = state.units.find((x) => x.id === unitId);
    if (u && u.hex !== null && !index.westBankGoldbachSet.has(u.hex)) {
      return hexDistance(u.hex, 1426) <= hexDistance(u.hex, 1423) ? 1426 : 1423;
    }
  }
  if (pid === "al_kienmayer" || pid === "al_col1" || pid === "al_col2") {
    return 324; // Push west across Goldbach toward Brünn–Vienna road
  }
  if (pid === "al_col3") {
    // 3rd Col artillery cannot cross Kobelnitz ford; move it to Pratzen heights for range-3 support
    if (uDef.type === "artillery") return obj.pratzenSummitHex;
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
  // Phase-scoped cache for the 2-ply enemy threat map (pure function of phase start; 0 cross-game state)
  let cachedThreatKey = "";
  let cachedThreat: EnemyThreatMap | null = null;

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

        const cordonBefore = computeCordonSignal(state, index);
        const cordonW = weights.cordonWeight ?? 0;
        const bridgeW = weights.bridgeDefenseWeight ?? 0;
        const cohW = weights.cohesionProtectWeight ?? 0;
        const threatW = weights.threatAvoidWeight ?? 0;
        const retreatCutW = weights.retreatCutWeight ?? 0;
        const flankW = weights.flankGuardWeight ?? 0;
        const combinedGateW = weights.combinedArmsGateWeight ?? 0;
        const moveEvalW = weights.moveEvalWeight ?? 0;
        const bridgeSet = new Set<HexId>(GOLDBACH_BRIDGEHEADS);
        const cordonAnchorSet = new Set<HexId>(CORDON_ANCHORS);

        // Phase 03: Build/reuse 2-ply enemy counterattack threat map once per Movement Phase
        let threatMap: EnemyThreatMap | null = null;
        if (threatW > 0) {
          const tKey = `${state.turn}:${state.phase}:${state.options.seed}:${state.rngState}`;
          if (cachedThreatKey !== tKey || cachedThreat === null) {
            cachedThreat = buildEnemyThreatMap(state, index, enemy);
            cachedThreatKey = tKey;
          }
          threatMap = cachedThreat;
        }

        const friendlyOcc = new Set<HexId>(activeFriendlies.map((f) => f.hex!));
        const friendlyZoc = retreatCutW > 0 ? computeZocSet(state, index, side) : null;
        const enemyOcc = new Set<HexId>(activeEnemies.map((e) => e.hex!));

        let bestMove: Action | null = null;
        let bestGain = 0.1;
        const scoredMoves: Array<{ action: Action; score: number }> = [];

        for (const a of legal) {
          if (a.type !== "MOVE_UNIT") continue;
          const u = state.units.find((x) => x.id === a.unitId)!;
          if (u.hex === null) continue;
          if (u.hasMoved && u.mpSpent > 1) continue;

          const uDef = index.unitDefById.get(u.id)!;
          const pDef = index.parentDefById.get(uDef.parentId)!;
          const pSt = state.parents[uDef.parentId]!;
          const curHex = u.hex;
          const dstHex = a.toHex;
          const curDef = index.hexById.get(curHex)!;
          const dstDef = index.hexById.get(dstHex)!;
          const target = sectorTarget(
            u.id,
            state,
            index,
            side,
            cordonBefore.sealedRows,
            cordonBefore.trappedSouthCs
          );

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

          // Phase 02: French Goldbach bridgehead anchor discipline (never abandon Sokolnitz/Telnitz while threatened!)
          if (side === "french" && bridgeW > 0 && state.turn <= 7) {
            const curIsBridge = bridgeSet.has(curHex);
            const dstIsBridge = bridgeSet.has(dstHex);
            if (curIsBridge && !dstIsBridge) {
              const enemyNear = activeEnemies.some(
                (e) =>
                  index.unitDefById.get(e.id)!.type === "infantry" &&
                  hexDistance(e.hex!, curHex) <= 4
              );
              if (enemyNear) score -= 4.2 * bridgeW;
            }
            if (!curIsBridge && dstIsBridge) {
              const enemyNear = activeEnemies.some(
                (e) =>
                  index.unitDefById.get(e.id)!.type === "infantry" &&
                  hexDistance(e.hex!, dstHex) <= 4
              );
              if (enemyNear) score += 2.6 * bridgeW;
            }
          }

          // Phase 02: French Pratzen-Augezd cordon sealing (reward occupying open cordon anchors & sealing rows!)
          if (
            side === "french" &&
            cordonW > 0 &&
            state.turn >= 3 &&
            cordonBefore.trappedSouthCs >= 8
          ) {
            if (cordonAnchorSet.has(dstHex) && !cordonAnchorSet.has(curHex)) {
              score += 2.8 * cordonW;
            } else if (cordonAnchorSet.has(curHex) && !cordonAnchorSet.has(dstHex) && state.turn >= 5) {
              // Hold the sealed cordon once in position!
              score -= 2.4 * cordonW;
            }
            // Also reward any step that newly seals rows of the Pratzen-Augezd neck
            if (hexCol(dstHex) >= 13 && hexCol(dstHex) <= 16 && hexRow(dstHex) >= 20 && hexRow(dstHex) <= 27) {
              const newlyCovered = PRATZEN_AUGEZD_CORDON.filter(
                (ch) => ch === dstHex || areInContact(dstHex, ch, index)
              ).length;
              const prevCovered = PRATZEN_AUGEZD_CORDON.filter(
                (ch) => ch === curHex || areInContact(curHex, ch, index)
              ).length;
              score += (newlyCovered - prevCovered) * 0.75 * cordonW;
            }
          }

          // Don't step off a held objective hex unless moving to another objective
          if (curDef.objectiveTag && !dstDef.objectiveTag) {
            score -= 2.8 * weights.objectiveWeight;
          }

          // Phase 02: Cohesion preservation for near-demoralized friendly parents
          const nearBreak = !pSt.demoralized && pSt.strain >= pDef.cohesionThreshold - 2;
          if (cohW > 0 && nearBreak && defDelta > 0) {
            score += 0.9 * cohW;
          }

          // Phase 03: Adjacent friendly flank support & Reserve/Guard line cohesion
          let adjFriendCount = 0;
          let adjFriendInf = false;
          if (flankW > 0 || threatW > 0) {
            for (const f of activeFriendlies) {
              if (f.id === u.id) continue;
              if (areInContact(dstHex, f.hex!, index)) {
                adjFriendCount++;
                if (index.unitDefById.get(f.id)!.type === "infantry") adjFriendInf = true;
              }
            }
            if (flankW > 0 && uDef.type !== "artillery") {
              score += Math.min(2, adjFriendCount) * 0.32 * flankW;
            }
          }

          // Track whether this move launches a favorable (>= 2.0:1) combined attack right now
          let launchingStrongAttack = false;

          // Artillery: stay out of EZOC, climb onto Crest for range-3 bombardment,
          // and prioritize firing positions that can bombard doubled-defense / elevated strongpoints!
          if (uDef.type === "artillery") {
            if (enemyZoc.has(dstHex)) {
              score -= 6.0;
            } else {
              if (dstDef.elevation === "crest") score += 1.8 * weights.elevationWeight;
              const idealRange = dstDef.elevation === "crest" ? 3 : 2;
              const emptyBlocked = new Set<HexId>();
              let targetsInRange = 0;
              let strongpointTargets = 0;
              for (const e of activeEnemies) {
                const d = hexDistance(dstHex, e.hex!);
                if (d < 1 || d > idealRange) continue;
                if (!canArtilleryBombardHex(dstHex, e.hex!, emptyBlocked, index)) continue;
                targetsInRange++;
                const eh = index.hexById.get(e.hex!)!;
                if (isDefenseDoubledTerrain(eh.terrain) || eh.elevation !== "low") {
                  strongpointTargets++;
                }
              }
              score +=
                Math.min(3, targetsInRange) * 0.9 +
                (combinedGateW > 0 ? Math.min(2, strongpointTargets) * 1.1 * combinedGateW : 0);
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
              // Count friendly maneuver CS already adjacent to those same enemies,
              // PLUS unmoved nearby friendlies (<= 3 hexes, not frozen) ready to follow up this phase,
              // PLUS friendly artillery currently able to bombard those enemies!
              const alreadyAdjFriends = activeFriendlies.filter(
                (f) =>
                  f.id !== u.id &&
                  index.unitDefById.get(f.id)!.type !== "artillery" &&
                  adjEnemies.some((e) => areInContact(f.hex!, e.hex!, index))
              );
              const alreadyAdjCs = alreadyAdjFriends.reduce(
                (sum, f) => sum + index.unitDefById.get(f.id)!.combatStrength,
                0
              );

              const potentialFollowupCs = activeFriendlies
                .filter(
                  (f) =>
                    f.id !== u.id &&
                    !f.hasMoved &&
                    !enemyZoc.has(f.hex!) &&
                    index.unitDefById.get(f.id)!.type !== "artillery" &&
                    !adjEnemies.some((e) => areInContact(f.hex!, e.hex!, index)) &&
                    adjEnemies.some((e) => hexDistance(f.hex!, e.hex!) <= 3)
                )
                .reduce((sum, f) => sum + index.unitDefById.get(f.id)!.combatStrength, 0);

              const emptyBlocked = new Set<HexId>();
              const bombardSupportCs = activeFriendlies
                .filter((f) => {
                  const fd = index.unitDefById.get(f.id)!;
                  if (fd.type !== "artillery") return false;
                  if (enemyZoc.has(f.hex!)) return false;
                  return adjEnemies.some((e) =>
                    canArtilleryBombardHex(f.hex!, e.hex!, emptyBlocked, index)
                  );
                })
                .reduce((sum, f) => sum + index.unitDefById.get(f.id)!.combatStrength, 0);

              const combinedAttCs =
                uDef.combatStrength +
                alreadyAdjCs +
                potentialFollowupCs * 0.5 +
                bombardSupportCs * 0.9;
              const effectiveRatio = combinedAttCs / Math.max(1, localEnemyDefCs);

              // Exact uphill-shift check: shift (-1 col) only applies if EVERY adjacent attacker
              // is strictly lower than EVERY defending unit.
              const minEnemyElev = adjEnemies.reduce(
                (m, e) => Math.min(m, ELEVATION_RANK[index.hexById.get(e.hex!)!.elevation]),
                2
              );
              const maxAttElev = Math.max(
                ELEVATION_RANK[dstDef.elevation],
                ...alreadyAdjFriends.map((f) => ELEVATION_RANK[index.hexById.get(f.hex!)!.elevation])
              );
              const uphillShift = maxAttElev < minEnemyElev ? -1 : 0;

              // Phase 03b: Elevation-flank bonus! Reward occupying a same-or-higher elevation hex
              // adjacent to an elevated enemy (canceling the -1 uphill shift for the whole assault!)
              if (combinedGateW > 0 && minEnemyElev > 0 && ELEVATION_RANK[dstDef.elevation] >= minEnemyElev) {
                score += 2.2 * weights.elevationWeight * combinedGateW;
              }

              // Estimate net CRT column index (0 = 1-5 .. 4 = 1-1 .. 9 = 6-1)
              const baseColIdx =
                effectiveRatio >= 6
                  ? 9
                  : effectiveRatio >= 5
                    ? 8
                    : effectiveRatio >= 4
                      ? 7
                      : effectiveRatio >= 3
                        ? 6
                        : effectiveRatio >= 2
                          ? 5
                          : effectiveRatio >= 1
                            ? 4
                            : effectiveRatio >= 0.5
                              ? 3
                              : effectiveRatio >= 1 / 3
                                ? 2
                                : effectiveRatio >= 0.25
                                  ? 1
                                  : 0;
              const defDemorShift = adjEnemies.some(
                (e) => state.parents[index.unitDefById.get(e.id)!.parentId]!.demoralized
              )
                ? 1
                : 0;
              const attDemorShift = pSt.demoralized ? -1 : 0;
              const netColIdx = Math.max(
                0,
                Math.min(9, baseColIdx + uphillShift + defDemorShift + attDemorShift)
              );

              const adjRatio = uphillShift < 0 ? effectiveRatio * 0.62 : effectiveRatio;
              if (netColIdx >= 5) launchingStrongAttack = true;

              // Phase 03b: Mandatory-Combat Suicide Gate (scaled by evolvable combinedArmsGateWeight).
              // Entering EZOC forces mandatory combat. Stepping into 1-3 or worse (67-100% Ae!)
              // or 1-2 (33% Ae!) with a heavy/Guard division shatters entire formations.
              if (combinedGateW > 0) {
                const tierMult = pDef.demoralizeVp / 6.0;
                if (netColIdx <= 2) {
                  score -= 8.0 * weights.badOddsPenalty * tierMult * combinedGateW;
                } else if (
                  netColIdx === 3 &&
                  (uDef.combatStrength >= 5 || tierMult > 1.2 || uphillShift < 0)
                ) {
                  score -= 3.8 * weights.badOddsPenalty * tierMult * combinedGateW;
                }
              }

              // Bonus for pressuring an enemy parent within 2 strain of demoralization
              if (cohW > 0 && adjEnemies.length > 0) {
                const enemyNearBreak = adjEnemies.some((e) => {
                  const ed = index.unitDefById.get(e.id)!;
                  const ep = index.parentDefById.get(ed.parentId)!;
                  const es = state.parents[ed.parentId]!;
                  return !es.demoralized && es.strain >= ep.cohesionThreshold - 2;
                });
                if (enemyNearBreak && adjRatio >= 1.2) {
                  score += 1.1 * cohW;
                }
              }

              // Phase 03: Retreat-exit cutting bonus (trapping an enemy so Dr becomes De!)
              if (retreatCutW > 0 && friendlyZoc && adjRatio >= 1.15) {
                let bestCutBonus = 0;
                for (const e of adjEnemies) {
                  const eDef = index.unitDefById.get(e.id)!;
                  const eNbs = index.neighborsById.get(e.hex!) ?? [];
                  let safeBefore = 0;
                  let safeAfter = 0;
                  for (const nb of eNbs) {
                    if (!index.canCrossEdge(e.hex!, nb, eDef.type)) continue;
                    if (friendlyOcc.has(nb) && nb !== curHex) continue;
                    if (nb === dstHex) continue;
                    const inOldZoc = friendlyZoc.has(nb);
                    const inNewZoc = inOldZoc || areInContact(dstHex, nb, index);
                    if (!inOldZoc && !enemyOcc.has(nb)) safeBefore++;
                    if (!inNewZoc && !enemyOcc.has(nb)) safeAfter++;
                  }
                  const cut = Math.max(0, safeBefore - safeAfter);
                  if (cut > 0) {
                    const b = safeAfter === 0 ? 2.1 : cut * 0.55;
                    if (b > bestCutBonus) bestCutBonus = b;
                  }
                }
                score += bestCutBonus * retreatCutW;
              }

              if (pSt.demoralized) {
                score -= 3.2;
              } else if (nearBreak && adjRatio < 1.5 && cohW > 0) {
                score -= 1.8 * cohW;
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

          // Phase 03: Comparative 2-Ply Opponent Counterattack Exposure Delta!
          // Compares exposure(dstHex) vs exposure(curHex) so units freely escape danger and advance
          // cleanly, while preventing fragile 1-2 CS cavalry and Guard/Reserve from walking into
          // uncompensated 3-1/4-1 enemy killboxes.
          if (threatW > 0 && threatMap) {
            const evalExposureRisk = (hx: HexId, hDef: (typeof curDef)): number => {
              const hNbs = index.neighborsById.get(hx) ?? [];
              let openAttackSides = 0;
              let higherThanOpen = true;
              let localAdjInf = false;
              for (const nb of hNbs) {
                if (index.isImpassableStreamEdge(hx, nb)) continue;
                const nbDef = index.hexById.get(nb);
                if (!nbDef || nbDef.terrain === "pond" || nbDef.terrain === "woods") continue;
                if (friendlyOcc.has(nb) && nb !== curHex) {
                  const fu = activeFriendlies.find((f) => f.hex === nb);
                  if (fu && index.unitDefById.get(fu.id)!.type === "infantry") {
                    localAdjInf = true;
                  }
                  continue;
                }
                openAttackSides++;
                if (ELEVATION_RANK[nbDef.elevation] >= ELEVATION_RANK[hDef.elevation]) {
                  higherThanOpen = false;
                }
              }
              const incomingList = threatMap!.maneuverByHex.get(hx);
              const artyIncoming = threatMap!.artyByHex.get(hx) ?? 0;
              let incomingCs = artyIncoming;
              if (incomingList && openAttackSides > 0) {
                const cap = Math.min(openAttackSides, 3);
                for (let k = 0; k < Math.min(cap, incomingList.length); k++) {
                  incomingCs += incomingList[k]!;
                }
              }
              if (incomingCs <= 0) return 0;

              const myDefCs =
                uDef.combatStrength * (isDefenseDoubledTerrain(hDef.terrain) ? 2 : 1);
              const elevFactor = higherThanOpen && openAttackSides > 0 ? 0.72 : 1.0;
              const exposure = (incomingCs * elevFactor) / Math.max(1, myDefCs);

              const tierMult = pDef.demoralizeVp / 6.0;
              const breakMult = nearBreak || pSt.demoralized ? 1.35 : 1.0;
              const fragileMult =
                uDef.combatStrength <= 2 && !isDefenseDoubledTerrain(hDef.terrain) && !localAdjInf
                  ? 1.55
                  : 1.0;

              if (exposure >= 3.4) {
                return (exposure - 2.2) * 0.75 * tierMult * breakMult * fragileMult;
              }
              if (exposure >= 2.5 && (uDef.combatStrength <= 2 || tierMult > 1.2 || nearBreak)) {
                return (exposure - 2.2) * 0.45 * tierMult * breakMult * fragileMult;
              }
              return 0;
            };

            const curRisk = evalExposureRisk(curHex, curDef);
            const dstRisk = evalExposureRisk(dstHex, dstDef);
            const boldDamp =
              launchingStrongAttack || dstDef.objectiveTag !== undefined ? 0.42 : 1.0;
            // Reward escaping danger & penalize walking into worse killboxes
            score += (curRisk - dstRisk * boldDamp) * threatW;
          }

          if (score > 0.1) {
            if (moveEvalW > 0) {
              scoredMoves.push({ action: a, score });
            }
            if (score > bestGain) {
              bestGain = score;
              bestMove = a;
            }
          }
        }

        // Phase 04: Top-5 exact post-move board-state verification (sees exact v1.2 Net VP swings
        // for Pratzen, deep west-bank LoC, Southern Pocket cutoffs, and parent strain!)
        if (moveEvalW > 0 && scoredMoves.length > 0) {
          scoredMoves.sort((x, y) => y.score - x.score);
          const topMoves = scoredMoves.slice(0, 5);
          const baseVal = evaluateBoardState(state, index, side, weights);
          let bestVerified: Action | null = null;
          let bestVerifiedScore = 0.1;
          for (const cand of topMoves) {
            const c = cloneState(state, false);
            applyActionMutating(c, cand.action, index);
            const deltaVal = evaluateBoardState(c, index, side, weights) - baseVal;
            const total = cand.score + deltaVal * moveEvalW;
            if (total > bestVerifiedScore) {
              bestVerifiedScore = total;
              bestVerified = cand.action;
            }
          }
          return bestVerified ?? { type: "END_MOVEMENT" };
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
