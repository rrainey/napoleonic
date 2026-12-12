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
  ODDS_COLUMNS,
  applyActionMutating,
  areInContact,
  canArtilleryBombardHex,
  canEnterReinforcement,
  cloneState,
  computeReachableHexes,
  computeVictoryBreakdown,
  computeZocSet,
  getRemainingObligations,
  hexCol,
  hexDistance,
  hexRow,
  isDefenseDoubledTerrain,
  isUnitHeldByMorningFog,
  listLegalActions,
  otherSide,
  previewAttack,
  syncObjectiveControl,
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
import {
  VALUE_NET_V8,
  VALUE_NET_V9,
  VALUE_NET_LIGNY_P2,
  VALUE_NET_LIGNY_P3,
  evalValueNet,
  evalValueNetV2,
  extractValueNetFeatures,
  extractValueNetV2Features,
} from "./value-net";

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
  /** Phase 05: Weight on Joint Movement-to-Combat Beam Planning & 2-ply expected combat rollout */
  jointPlanWeight?: number;
  /** Phase 05: Weight on Combat-Phase multi-attack ordering synergy & enriched Top-K pre-ranking */
  combatOrderWeight?: number;
  /** Phase 05: Weight on unscreened VP objective guard, Guard shatter avoidance, and pocket closing */
  objGuardWeight?: number;
  /** Phase 06: Weight on 2-ply opponent counterattack & no-retreat-trap evaluation across Movement, Combat, Advance & Retreat */
  counterReplyWeight?: number;
  /** Phase 06: Weight on SPI voluntary odds reduction (3-1 -> 2-1 Exchange avoidance) & 2-ply combat follow-up lookahead */
  voluntaryOddsWeight?: number;
  /** Phase 06: Weight on dynamic turn-horizon / VP-margin tempo adaptation & 6-profile movement beam */
  endgameTempoWeight?: number;
  /** Phase 07: Weight on learned 48->64->32->1 neural value network (trained on RTX 5090 CUDA) */
  valueNetWeight?: number;
  /** Phase 08: Weight on learned 64->128->64->1 tactical neural value network v2 (trained on Phase 07 self-play) */
  valueNetV8Weight?: number;
  /** Phase 08: Critical-unit coordinate-ascent full-board refinement in Movement Phase */
  unitRefineWeight?: number;
  /** Phase 09: Weight on Generation-3 64->128->64->1 neural value network v3 (trained on Phase 08 self-play) */
  valueNetV9Weight?: number;
  /** Phase 09: True full-turn opponent-reply lookahead re-ranking over Top-3 movement plans */
  oppReplyWeight?: number;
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
  topKCombat: 8,
  cordonWeight: 1.9457,
  bridgeDefenseWeight: 1.1918,
  cohesionProtectWeight: 1.5163,
  threatAvoidWeight: 1.4699,
  retreatCutWeight: 0.7385,
  flankGuardWeight: 0.7646,
  combinedArmsGateWeight: 0.35,
  moveEvalWeight: 0.45,
  jointPlanWeight: 1.15,
  combatOrderWeight: 1.0,
  objGuardWeight: 1.25,
};

export const DEFAULT_SEARCH_ALLIED_WEIGHTS: SearchEvalWeights = {
  vpWeight: 2.4963,
  csBalanceWeight: 0.9969,
  strainWeight: 0.6542,
  objectiveWeight: 1.4055,
  concentrationWeight: 0.9717,
  elevationWeight: 0.8685,
  terrainWeight: 0.6218,
  operationalThrustWeight: 1.7379,
  badOddsPenalty: 1.4907,
  optionalCombatThreshold: 0.144,
  topKCombat: 8,
  cordonWeight: 1.494,
  bridgeDefenseWeight: 1.2835,
  cohesionProtectWeight: 0.9646,
  threatAvoidWeight: 0.7757,
  retreatCutWeight: 2.0464,
  flankGuardWeight: 0.8184,
  combinedArmsGateWeight: 0.1996,
  moveEvalWeight: 0.355,
  jointPlanWeight: 1.15,
  combatOrderWeight: 1.0,
  objGuardWeight: 1.25,
};

/** Pratzen summit (1520) -> Augezd/Litava bank (1427) LoC cordon chain (8 rows). */
const PRATZEN_AUGEZD_CORDON: readonly HexId[] = [
  1520, 1521, 1422, 1423, 1424, 1425, 1426, 1427,
];
/** Three ideal 3-unit ZOC anchor hexes that seal all 8 rows of the Pratzen-Augezd neck. */
const CORDON_ANCHORS: readonly HexId[] = [1520, 1423, 1426];
/** Southern/central Goldbach bridgeheads on the west bank (Telnitz bridgehead 0527, Sokolnitz 0723/0724, Kobelnitz 0917). */
const GOLDBACH_BRIDGEHEADS: readonly HexId[] = [527, 723, 724, 917];

/**
 * Computes how tightly French units/ZOC are pinching the Pratzen-Augezd LoC corridor
 * while Allied combat strength is committed in the southern Goldbach valley.
 * Completely situational: returns 0 if no Allied CS is committed south/west of the neck.
 */
function computeCordonSignal(
  state: GameState,
  index: ScenarioIndex
): { sealedRows: number; trappedSouthCs: number; pressure: number } {
  if (index.pack.scoring) {
    return { sealedRows: 0, trappedSouthCs: 0, pressure: 0 };
  }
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

  // Positional shaping: scenario objectives, Crest control, operational thrust
  const obj = index.pack.objectives;
  const scoring = index.pack.scoring;
  let posFr = 0;
  let posAl = 0;
  for (const u of state.units) {
    if (u.eliminated || u.offMap || u.hex === null) continue;
    const def = index.unitDefById.get(u.id)!;
    const hDef = index.hexById.get(u.hex)!;
    const elevVal = ELEVATION_RANK[hDef.elevation] * 0.35 * w.elevationWeight;
    const terVal = (isDefenseDoubledTerrain(hDef.terrain) ? 0.35 : 0) * w.terrainWeight;

    if (scoring) {
      // Generic multi-scenario objective proximity (Ligny, Salamanca, etc.)
      let minObjD = 99;
      for (const o of scoring.objectiveHexes) {
        if (o.tag !== "primary_obj" && o.tag !== "pratzen") continue;
        const d = hexDistance(u.hex, o.hex);
        if (d < minObjD) minObjD = d;
      }
      if (def.side === "french") {
        posFr += elevVal + terVal + Math.max(0, 12 - minObjD) * 0.08 * w.objectiveWeight;
        if (def.type === "artillery" && hDef.elevation === "crest") {
          posFr += 0.7 * w.elevationWeight;
        }
      } else {
        posAl += elevVal + terVal + Math.max(0, 10 - minObjD) * 0.06 * w.objectiveWeight;
        if (def.type === "artillery" && hDef.elevation === "crest") {
          posAl += 0.7 * w.elevationWeight;
        }
      }
      continue;
    }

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

  // Phase 02: Smooth Pratzen-Augezd LoC cordon signal (Austerlitz only)
  if (!scoring && cordonW > 0 && state.turn >= 3) {
    const cordon = computeCordonSignal(state, index);
    score += cordon.pressure * sign * cordonW;
  }

  // Phase 02: Goldbach bridgehead defense vs west-bank penetration (Austerlitz only)
  if (!scoring && bridgeW > 0 && state.turn <= 7) {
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

  // Phase 05: General unscreened VP objective guard, Guard shatter avoidance, and Southern Pocket closing
  const objGuardW = w.objGuardWeight ?? 0;
  if (objGuardW > 0) {
    const objList: Array<{ hex: HexId; vp: number }> = scoring
      ? scoring.objectiveHexes.map((o) => ({
          hex: o.hex,
          vp: o.tag === "primary_obj" || o.tag === "pratzen" ? 10 : 6,
        }))
      : [
          { hex: obj.pratzenVillageHex, vp: 10 },
          { hex: obj.pratzenSummitHex, vp: 10 },
          { hex: obj.santonHex, vp: 6 },
          { hex: obj.schlapanitzHex, vp: 6 },
          { hex: obj.zuranHex, vp: 5 },
          { hex: obj.blasowitzHex, vp: 3 },
          { hex: obj.holubitzHex, vp: 3 },
        ];
    const frOcc = new Set<HexId>();
    const alOcc = new Set<HexId>();
    const frManeuver: Array<{ hex: HexId; ma: number }> = [];
    const alManeuver: Array<{ hex: HexId; ma: number }> = [];
    for (const u of state.units) {
      if (u.eliminated || u.offMap || u.hex === null) continue;
      const ud = index.unitDefById.get(u.id)!;
      if (ud.side === "french") {
        frOcc.add(u.hex);
        if (ud.type !== "artillery") frManeuver.push({ hex: u.hex, ma: ud.movementAllowance });
      } else {
        alOcc.add(u.hex);
        if (ud.type !== "artillery") alManeuver.push({ hex: u.hex, ma: ud.movementAllowance });
      }
    }

    let objRiskFr = 0;
    let objRiskAl = 0;
    for (const o of objList) {
      const owner = state.objectiveControl[o.hex];
      if (!owner) continue;
      const ownerOcc = owner === "french" ? frOcc : alOcc;
      if (ownerOcc.has(o.hex)) continue;
      // Check if covered by owner's ZOC
      const nbs = index.neighborsById.get(o.hex) ?? [];
      const zocCovered = nbs.some(
        (nb) => ownerOcc.has(nb) && !index.isImpassableStreamEdge(nb, o.hex)
      );
      if (zocCovered) continue;
      const attackers = owner === "french" ? alManeuver : frManeuver;
      let threat = 0;
      for (const a of attackers) {
        const d = hexDistance(a.hex, o.hex);
        if (d <= a.ma) {
          threat = Math.max(threat, d <= 2 ? 0.65 : 0.35);
        }
      }
      if (threat > 0) {
        if (owner === "french") objRiskFr += o.vp * threat;
        else objRiskAl += o.vp * threat;
      }
    }
    score += (objRiskAl - objRiskFr) * sign * 0.45 * objGuardW;

    // Guard / Reserve shatter-risk avoidance (symmetric: fr_reserve & al_ru_guard carry 14 VP + Decisive gate)
    let guardRiskFr = 0;
    let guardRiskAl = 0;
    for (const pDef of index.pack.parents) {
      if (pDef.tier !== "guard") continue;
      const pSt = state.parents[pDef.id]!;
      let pen = 0;
      if (pSt.shattered) {
        pen = 4.5;
      } else if (pSt.demoralized) {
        pen = 1.6 + (pSt.eliminatedCs / Math.max(1, pDef.startingCs)) * 2.5;
      } else if (pSt.strain >= pDef.cohesionThreshold - 3) {
        pen = (4 - Math.max(0, pDef.cohesionThreshold - pSt.strain)) * 0.38;
      }
      if (pDef.side === "french") guardRiskFr += pen;
      else guardRiskAl += pen;
    }
    score += (guardRiskAl - guardRiskFr) * sign * objGuardW;

    // Late-game Southern Pocket closing pressure once Pratzen Village is French
    if (state.turn >= 5 && vc.pratzenVillageOwner === "french") {
      const cordon = computeCordonSignal(state, index);
      if (cordon.sealedRows >= 5 && cordon.trappedSouthCs >= 8) {
        const closeBonus =
          (cordon.sealedRows - 4) * Math.min(28, cordon.trappedSouthCs) * 0.045;
        score += closeBonus * sign * objGuardW;
      }
    }
  }

  // Phase 06: 2-ply Opponent Counterattack & No-Retreat-Trap Exposure (symmetric; guides Movement, Combat, Advance & Retreat!)
  const counterReplyW = w.counterReplyWeight ?? 0;
  if (counterReplyW > 0) {
    const computeSideCounterPenalty = (defSide: Side): number => {
      const attSide = otherSide(defSide);
      const attZoc = computeZocSet(state, index, attSide);
      const defZoc = computeZocSet(state, index, defSide);
      const occAll = new Set<HexId>();
      const attUnits: GameState["units"] = [];
      const defUnits: GameState["units"] = [];
      for (const u of state.units) {
        if (u.eliminated || u.offMap || u.hex === null) continue;
        occAll.add(u.hex);
        if (index.unitDefById.get(u.id)!.side === attSide) attUnits.push(u);
        else defUnits.push(u);
      }
      const emptyBlocked = new Set<HexId>();
      let totalPen = 0;

      for (const f of defUnits) {
        const fh = f.hex!;
        const fDef = index.unitDefById.get(f.id)!;
        const pDef = index.parentDefById.get(fDef.parentId)!;
        const pSt = state.parents[fDef.parentId]!;
        const fhDef = index.hexById.get(fh)!;

        // Top-3 incoming enemy maneuver threats + free enemy bombardment
        let top1 = 0;
        let top2 = 0;
        let top3 = 0;
        let artyIn = 0;
        for (const e of attUnits) {
          const eh = e.hex!;
          const eDef = index.unitDefById.get(e.id)!;
          if (eDef.type === "artillery") {
            if (!defZoc.has(eh) && canArtilleryBombardHex(eh, fh, emptyBlocked, index)) {
              artyIn += eDef.combatStrength;
            }
            continue;
          }
          let eff = 0;
          if (areInContact(eh, fh, index)) {
            eff = eDef.combatStrength;
          } else if (!defZoc.has(eh)) {
            const d = hexDistance(eh, fh);
            if (d === 2) eff = eDef.combatStrength * 0.72;
            else if (d === 3 && eDef.movementAllowance >= 4) eff = eDef.combatStrength * 0.45;
          }
          if (eff > top1) {
            top3 = top2;
            top2 = top1;
            top1 = eff;
          } else if (eff > top2) {
            top3 = top2;
            top2 = eff;
          } else if (eff > top3) {
            top3 = eff;
          }
        }

        const incoming = top1 + top2 + top3 + artyIn;
        if (incoming <= 0) continue;

        const myDef = fDef.combatStrength * (isDefenseDoubledTerrain(fhDef.terrain) ? 2 : 1);
        const ratio = incoming / Math.max(1, myDef);
        if (ratio < 2.0) continue;

        // Check whether unit has any safe retreat hex (if 0, opponent Dr -> De!)
        const nbs = index.neighborsById.get(fh) ?? [];
        let safeRetreats = 0;
        for (const nb of nbs) {
          if (!index.canCrossEdge(fh, nb, fDef.type)) continue;
          if (occAll.has(nb) || attZoc.has(nb)) continue;
          safeRetreats++;
        }

        let baseRisk = ratio >= 4.0 ? 2.4 : ratio >= 3.0 ? 1.65 : 0.75;
        if (safeRetreats === 0) baseRisk += 1.15;
        if (pSt.demoralized) baseRisk *= 1.3;

        const tierMult = pDef.tier === "guard" ? 2.15 : pDef.demoralizeVp / 6.0;
        const nearBreakMult =
          !pSt.demoralized && pSt.strain + fDef.combatStrength >= pDef.cohesionThreshold
            ? 1.7
            : 1.0;
        const fragileMult = fDef.combatStrength <= 2 ? 1.25 : 1.0;
        const objDamp = fhDef.objectiveTag ? 0.55 : 1.0;

        totalPen += baseRisk * tierMult * nearBreakMult * fragileMult * objDamp;
      }
      return totalPen;
    };

    const frCounterPen = computeSideCounterPenalty("french");
    const alCounterPen = computeSideCounterPenalty("allied");
    score += (alCounterPen - frCounterPen) * sign * 0.16 * counterReplyW;
  }

  // Phase 06: Dynamic Turn-Horizon & VP-Margin Endgame Tempo (symmetric victory-tier awareness!)
  const endgameW = w.endgameTempoWeight ?? 0;
  if (endgameW > 0 && state.turn >= 6) {
    const lateFactor = (state.turn - 5) / 5.0; // 0.2 on T6 .. 1.0 on T10
    // Smooth victory-tier threshold gradients (Tactical >= 10, Decisive >= 20, Draw >= 1)
    const tacGrad = Math.tanh((vc.netVp - 10) / 8) * 3.2;
    const decGrad = Math.tanh((vc.netVp - 20) / 8) * 2.4;
    const drawGrad = Math.tanh((vc.netVp - 1) / 6) * 2.0;
    score += (tacGrad + decGrad + drawGrad) * sign * lateFactor * endgameW;

    // Lead-preservation discipline: when ahead in late game, protect Guard/Reserve & cohesion
    const myLead = vc.netVp * sign;
    if (myLead >= 10) {
      let myGuardSafe = 0;
      let myDemor = 0;
      for (const pDef of index.pack.parents) {
        if (pDef.side !== side) continue;
        const pSt = state.parents[pDef.id]!;
        if (pSt.demoralized) myDemor++;
        if (pDef.tier === "guard" && !pSt.shattered) {
          myGuardSafe += pSt.demoralized ? 1.0 : 3.5;
        }
      }
      score += (myGuardSafe - myDemor * 0.9) * lateFactor * 0.65 * endgameW;
    }
  }

  // Phase 07: Learned Residual Neural Value Network (48->64->32->1 MLP trained on RTX 5090 CUDA)
  const valueNetW = w.valueNetWeight ?? 0;
  if (valueNetW > 0) {
    const feats = extractValueNetFeatures(state, index);
    const nnVal = evalValueNet(feats);
    score += nnVal * sign * 22.0 * valueNetW;
  }

  // Phase 08 / Ligny Phase 02: Learned 64-feature Tactical Neural Value Network
  const valueNetV8W = w.valueNetV8Weight ?? 0;
  if (valueNetV8W > 0) {
    const feats2 = extractValueNetV2Features(state, index);
    const netV8 = index.pack.scenarioId === "ligny" ? VALUE_NET_LIGNY_P2 : VALUE_NET_V8;
    const nnVal2 = evalValueNetV2(feats2, netV8);
    score += nnVal2 * sign * 22.0 * valueNetV8W;
  }

  // Phase 09 / Ligny Phase 03: Generation-2/3 64-feature Neural Value Network
  const valueNetV9W = w.valueNetV9Weight ?? 0;
  if (valueNetV9W > 0) {
    const feats3 = extractValueNetV2Features(state, index);
    const netV9 = index.pack.scenarioId === "ligny" ? VALUE_NET_LIGNY_P3 : VALUE_NET_V9;
    const nnVal3 = evalValueNetV2(feats3, netV9);
    score += nnVal3 * sign * 22.0 * valueNetV9W;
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
 * Phase 06: Fast 2nd-attack follow-up evaluator inside a post-combat lookahead clone.
 * Captures multi-attack cascades (e.g., breaking an enemy parent on Attack #1 so Attack #2
 * gains +1 demoralized-defender column shift, or freeing overlapping attackers).
 */
function bestFollowUpCombatSwing(
  state: GameState,
  index: ScenarioIndex,
  side: Side
): number {
  const enemy = otherSide(side);
  const attackedSet = new Set(state.attackedDefenderIds);
  const availAtt = state.units.filter(
    (u) =>
      !u.eliminated &&
      !u.offMap &&
      u.hex !== null &&
      !u.hasAttacked &&
      index.unitDefById.get(u.id)!.side === side
  );
  if (availAtt.length === 0) return 0;
  const availDef = state.units.filter(
    (u) =>
      !u.eliminated &&
      !u.offMap &&
      u.hex !== null &&
      !attackedSet.has(u.id) &&
      index.unitDefById.get(u.id)!.side === enemy
  );
  if (availDef.length === 0) return 0;

  const enemyZoc = computeZocSet(state, index, enemy);
  let bestSwing = 0;

  for (const def of availDef) {
    const adjIds: string[] = [];
    const bombIds: string[] = [];
    for (const a of availAtt) {
      if (areInContact(a.hex!, def.hex!, index)) {
        adjIds.push(a.id);
      } else if (
        index.unitDefById.get(a.id)!.type === "artillery" &&
        canArtilleryBombardHex(a.hex!, def.hex!, enemyZoc, index)
      ) {
        bombIds.push(a.id);
      }
    }
    if (adjIds.length === 0 && bombIds.length === 0) continue;
    const p = previewAttack(state, adjIds, bombIds, [def.id], 0, index);
    if (!p.legal) continue;
    let sw = p.expectedDefenderLoss - p.expectedAttackerLoss * 1.15;
    if (adjIds.length === 0) sw += 0.35;
    if (sw > bestSwing) bestSwing = sw;
  }
  return bestSwing;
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
  w: SearchEvalWeights,
  includeFollowUp = false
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

  const volW = w.voluntaryOddsWeight ?? 0;
  let ev = 0;
  for (const { count, sampleDie } of byResult.values()) {
    const clone = cloneState(state, false);
    clone.rngState = FIXED_DIE_RNG_STATE[sampleDie]!;
    applyActionMutating(clone, action, index);
    settlePendingCombatInClone(clone, index, w);
    let val = evaluateBoardState(clone, index, side, w);
    if (includeFollowUp && volW > 0) {
      val += bestFollowUpCombatSwing(clone, index, side) * 0.22 * volW;
    }
    ev += (count / 6) * val;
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
  if (index.pack.scoring) {
    const uState = state.units.find((u) => u.id === unitId);
    const curHex =
      uState?.hex ?? index.unitDefById.get(unitId)?.entryHex ?? index.pack.scoring.objectiveHexes[0]!.hex;
    const ohexes = index.pack.scoring.objectiveHexes;
    if (side === "french") {
      let bestHex = ohexes[0]!.hex;
      let bestD = Infinity;
      for (const o of ohexes) {
        const owner = state.objectiveControl[o.hex] ?? o.initialOwner;
        if (owner === "french") continue;
        const d = hexDistance(curHex, o.hex);
        if (d < bestD) {
          bestD = d;
          bestHex = o.hex;
        }
      }
      return bestHex;
    } else {
      let bestLost = -1;
      let bestLostD = Infinity;
      let bestGuard = ohexes[0]!.hex;
      let bestGuardD = Infinity;
      for (const o of ohexes) {
        if (o.initialOwner !== "allied") continue;
        const owner = state.objectiveControl[o.hex] ?? o.initialOwner;
        const d = hexDistance(curHex, o.hex);
        if (owner !== "allied" && d < bestLostD) {
          bestLostD = d;
          bestLost = o.hex;
        }
        if (d < bestGuardD) {
          bestGuardD = d;
          bestGuard = o.hex;
        }
      }
      return bestLost >= 0 ? bestLost : bestGuard;
    }
  }
  const obj = index.pack.objectives;
  const uDef = index.unitDefById.get(unitId)!;
  const pid = uDef.parentId;

  if (side === "french") {
    if (pid === "fr_hold" || pid === "fr_friant") {
      // Split Goldbach defense: 3e/Tir. & Friant contest east-bank Telnitz (0627) / anchor west-bank bridgehead (0527);
      // Legrand anchors Sokolnitz (0724/0723).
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
      return 527;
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

/**
 * Phase 05: Fast deterministic 2-ply Movement-to-Combat expected-value evaluator.
 *
 * Transitions a candidate end-of-movement state into the Combat Phase (on a clone),
 * partitions all mandatory & best opportunistic attacks using `@napoleonic/engine`,
 * computes exact 1/6..6/6 CRT expected swings (including retreat-trapped De,
 * objective capture, and parent demoralization/shatter risk), and identifies any
 * friendly units left stuck in unfavorable mandatory combats (`flaggedUnitIds`).
 */
function evaluatePostMovementWithCombat(
  postMoveState: GameState,
  index: ScenarioIndex,
  side: Side,
  w: SearchEvalWeights,
  threatMap: EnemyThreatMap | null
): { totalScore: number; flaggedUnitIds: string[] } {
  const enemy = otherSide(side);
  const obj = index.pack.objectives;
  const jointW = w.jointPlanWeight ?? 1.0;
  const threatW = w.threatAvoidWeight ?? 0;

  // Base end-of-movement board evaluation (includes live VP, cordon, unscreened objectives, Guard risk)
  const boardVal = evaluateBoardState(postMoveState, index, side, w);

  // Transition clone into Combat Phase to get exact engine mandatory obligations!
  const sim = cloneState(postMoveState, false);
  applyActionMutating(sim, { type: "END_MOVEMENT" }, index);

  const obligations = getRemainingObligations(sim, index);
  const enemyZoc = computeZocSet(sim, index, enemy);
  const friendlyZoc = computeZocSet(sim, index, side);

  const unitById = new Map(sim.units.map((u) => [u.id, u]));
  const activeFriendlies = sim.units.filter(
    (u) => !u.eliminated && !u.offMap && u.hex !== null && index.unitDefById.get(u.id)!.side === side
  );
  const activeEnemies = sim.units.filter(
    (u) => !u.eliminated && !u.offMap && u.hex !== null && index.unitDefById.get(u.id)!.side === enemy
  );
  const friendlyOcc = new Set<HexId>(activeFriendlies.map((f) => f.hex!));
  const enemyOcc = new Set<HexId>(activeEnemies.map((e) => e.hex!));

  const objVpValue = (hx: HexId): number => {
    if (index.pack.scoring) {
      const o = index.pack.scoring.objectiveHexes.find((x) => x.hex === hx);
      if (!o) return 0;
      return o.tag === "primary_obj" || o.tag === "pratzen" ? 10 : 6;
    }
    if (hx === obj.pratzenVillageHex || hx === obj.pratzenSummitHex) return 10;
    if (hx === obj.santonHex || hx === obj.schlapanitzHex) return 6;
    if (hx === obj.zuranHex) return 5;
    if (hx === obj.blasowitzHex || hx === obj.holubitzHex) return 3;
    return 0;
  };

  const isRetreatTrapped = (eHex: HexId, eType: "infantry" | "cavalry" | "artillery"): boolean => {
    const nbs = index.neighborsById.get(eHex) ?? [];
    for (const nb of nbs) {
      if (!index.canCrossEdge(eHex, nb, eType)) continue;
      if (friendlyOcc.has(nb) || enemyOcc.has(nb) || friendlyZoc.has(nb)) continue;
      return false;
    }
    return true;
  };

  // Evaluate a single combat package using exact 1/6..6/6 CRT outcome weights
  const scoreCombatPackage = (
    attIds: string[],
    bombIds: string[],
    defId: string,
    mandatory: boolean
  ): { ev: number; badOdds: boolean; netColIdx: number } => {
    const defU = unitById.get(defId)!;
    const defDef = index.unitDefById.get(defId)!;
    const defParentDef = index.parentDefById.get(defDef.parentId)!;
    const defParentSt = sim.parents[defDef.parentId]!;

    const prev = previewAttack(sim, attIds, bombIds, [defId], 0, index);
    let col = prev.finalColumn;
    if (!prev.legal) {
      // Fallback exact ratio estimate when sole-unit constraints require merging two targets
      let attCs = 0;
      let maxAttElev = -1;
      let anyAttDemor = false;
      for (const aid of attIds) {
        const au = unitById.get(aid)!;
        const ad = index.unitDefById.get(aid)!;
        attCs += ad.combatStrength;
        maxAttElev = Math.max(maxAttElev, ELEVATION_RANK[index.hexById.get(au.hex!)!.elevation]);
        if (sim.parents[ad.parentId]!.demoralized) anyAttDemor = true;
      }
      for (const bid of bombIds) {
        attCs += index.unitDefById.get(bid)!.combatStrength;
      }
      const dh = index.hexById.get(defU.hex!)!;
      const defCs = defDef.combatStrength * (isDefenseDoubledTerrain(dh.terrain) ? 2 : 1);
      const ratio = attCs / Math.max(1, defCs);
      const cols = ["1-5", "1-4", "1-3", "1-2", "1-1", "2-1", "3-1", "4-1", "5-1", "6-1"] as const;
      let idxCol =
        ratio >= 6 ? 9 : ratio >= 5 ? 8 : ratio >= 4 ? 7 : ratio >= 3 ? 6 : ratio >= 2 ? 5 : ratio >= 1 ? 4 : ratio >= 0.5 ? 3 : ratio >= 1 / 3 ? 2 : ratio >= 0.25 ? 1 : 0;
      if (attIds.length > 0 && maxAttElev < ELEVATION_RANK[dh.elevation]) idxCol--;
      if (anyAttDemor) idxCol--;
      if (defParentSt.demoralized) idxCol++;
      col = cols[Math.max(0, Math.min(9, idxCol))]!;
    }

    const cols = ["1-5", "1-4", "1-3", "1-2", "1-1", "2-1", "3-1", "4-1", "5-1", "6-1"] as const;
    const netColIdx = cols.indexOf(col);
    const row = CRT_1979[col];
    const trapped = isRetreatTrapped(defU.hex!, defDef.type);
    const defObj = objVpValue(defU.hex!);

    const defWouldBreak =
      !defParentSt.demoralized &&
      defParentSt.strain + defDef.combatStrength >= defParentDef.cohesionThreshold;
    const defBreakVal = defWouldBreak ? defParentDef.demoralizeVp * 0.75 : 0;

    let totalAttCs = 0;
    let minAttCs = Infinity;
    let attBreakRisk = 0;
    let hasGuardOrNearBreak = false;
    for (const aid of attIds) {
      const ad = index.unitDefById.get(aid)!;
      const ap = index.parentDefById.get(ad.parentId)!;
      const as = sim.parents[ad.parentId]!;
      totalAttCs += ad.combatStrength;
      if (ad.combatStrength < minAttCs) minAttCs = ad.combatStrength;
      const tierMult = ap.tier === "guard" ? 1.65 : 1.0;
      if (!as.demoralized && as.strain + ad.combatStrength >= ap.cohesionThreshold) {
        attBreakRisk += ap.demoralizeVp * 0.85 * tierMult;
        hasGuardOrNearBreak = true;
      } else if (ap.tier === "guard") {
        attBreakRisk += 2.2;
        hasGuardOrNearBreak = true;
      }
    }
    if (!Number.isFinite(minAttCs)) minAttCs = 0;

    let ev = 0;
    const isPureBombard = attIds.length === 0;
    for (let d = 0; d < 6; d++) {
      const code = row[d]!;
      if (code === "De") {
        ev += (defDef.combatStrength * 1.25 + defObj * 0.9 + defBreakVal) / 6;
      } else if (code === "Dr") {
        if (trapped && !isPureBombard) {
          ev += (defDef.combatStrength * 1.25 + defObj * 0.9 + defBreakVal) / 6;
        } else {
          ev += (defDef.combatStrength * 0.35 + defObj * 0.65 + (defWouldBreak ? 1.2 : 0)) / 6;
        }
      } else if (code === "Ee") {
        if (isPureBombard) {
          ev += (defDef.combatStrength * 0.15) / 6;
        } else {
          ev += (defDef.combatStrength * 1.0 - minAttCs * 1.2 + defBreakVal * 0.6 - attBreakRisk * 0.45) / 6;
        }
      } else if (code === "Ar") {
        if (!isPureBombard) {
          ev -= (totalAttCs * 0.25 + (hasGuardOrNearBreak ? 0.9 : 0.2)) / 6;
        }
      } else if (code === "Ae") {
        if (!isPureBombard) {
          ev -= (totalAttCs * 1.45 + attBreakRisk * 1.35) / 6;
        }
      }
    }

    if (mandatory && netColIdx <= 2) {
      ev -= w.badOddsPenalty * 3.5;
    } else if (mandatory && netColIdx === 3) {
      ev -= w.badOddsPenalty * 1.5;
    }

    const badOdds =
      mandatory &&
      !isPureBombard &&
      (netColIdx <= 3 ||
        (netColIdx === 4 && (hasGuardOrNearBreak || ev < -0.8)));
    return { ev, badOdds, netColIdx };
  };

  // Partition mandatory defenders into coordinated attacks
  const usedAtt = new Set<string>();
  const usedBomb = new Set<string>();
  const flaggedSet = new Set<string>();
  let combatSwing = 0;

  const mandatoryDefIds = [...obligations.mustDefendIds].sort((a, b) => {
    const ua = unitById.get(a)!;
    const ub = unitById.get(b)!;
    return objVpValue(ub.hex!) - objVpValue(ua.hex!);
  });

  // Precompute adjacent friendly contacts per mandatory defender
  const contactEnemiesByFriendly = new Map<string, string[]>();
  for (const f of activeFriendlies) {
    const hits: string[] = [];
    for (const eid of mandatoryDefIds) {
      const eu = unitById.get(eid)!;
      if (areInContact(f.hex!, eu.hex!, index)) hits.push(eid);
    }
    if (hits.length > 0) contactEnemiesByFriendly.set(f.id, hits);
  }

  for (const eid of mandatoryDefIds) {
    const eu = unitById.get(eid)!;
    const adjAtt: string[] = [];
    for (const f of activeFriendlies) {
      if (usedAtt.has(f.id)) continue;
      if (!areInContact(f.hex!, eu.hex!, index)) continue;
      // Don't pull away the sole friendly unit covering another unattacked mandatory defender
      const otherContacts = (contactEnemiesByFriendly.get(f.id) ?? []).filter(
        (oe) => oe !== eid && mandatoryDefIds.indexOf(oe) > mandatoryDefIds.indexOf(eid)
      );
      const isSoleCoverElsewhere = otherContacts.some((oe) => {
        const oeu = unitById.get(oe)!;
        return !activeFriendlies.some(
          (other) => other.id !== f.id && !usedAtt.has(other.id) && areInContact(other.hex!, oeu.hex!, index)
        );
      });
      if (!isSoleCoverElsewhere) adjAtt.push(f.id);
    }

    // Attach free friendly artillery able to bombard this defender
    const freeBomb: string[] = [];
    for (const f of activeFriendlies) {
      if (usedAtt.has(f.id) || usedBomb.has(f.id)) continue;
      if (index.unitDefById.get(f.id)!.type !== "artillery") continue;
      if (canArtilleryBombardHex(f.hex!, eu.hex!, enemyZoc, index)) {
        freeBomb.push(f.id);
      }
    }

    if (adjAtt.length === 0 && freeBomb.length === 0) continue;
    for (const aid of adjAtt) usedAtt.add(aid);
    for (const bid of freeBomb) usedBomb.add(bid);

    const res = scoreCombatPackage(adjAtt, freeBomb, eid, true);
    combatSwing += res.ev;
    if (res.badOdds) {
      for (const aid of adjAtt) flaggedSet.add(aid);
    }
  }

  // Remaining unused free artillery can still perform risk-free pure bombardment!
  for (const f of activeFriendlies) {
    if (usedAtt.has(f.id) || usedBomb.has(f.id)) continue;
    if (index.unitDefById.get(f.id)!.type !== "artillery") continue;
    if (enemyZoc.has(f.hex!)) continue;
    let bestBombEv = 0;
    for (const e of activeEnemies) {
      if (mandatoryDefIds.includes(e.id)) continue;
      if (!canArtilleryBombardHex(f.hex!, e.hex!, enemyZoc, index)) continue;
      const r = scoreCombatPackage([], [f.id], e.id, false);
      if (r.ev > bestBombEv) bestBombEv = r.ev;
    }
    if (bestBombEv > 0) {
      combatSwing += bestBombEv;
      usedBomb.add(f.id);
    }
  }

  // Post-movement exposure check for Guard / fragile / near-break units left in enemy killboxes
  let exposurePen = 0;
  if (threatW > 0 && threatMap) {
    for (const f of activeFriendlies) {
      const fDef = index.unitDefById.get(f.id)!;
      const pDef = index.parentDefById.get(fDef.parentId)!;
      const pSt = postMoveState.parents[fDef.parentId]!;
      const hDef = index.hexById.get(f.hex!)!;
      const incoming = threatMap.maneuverByHex.get(f.hex!);
      const artyIn = threatMap.artyByHex.get(f.hex!) ?? 0;
      const topIn =
        artyIn +
        (incoming ? incoming.slice(0, 2).reduce((s, v) => s + v, 0) : 0);
      if (topIn <= 0) continue;
      const myDef = fDef.combatStrength * (isDefenseDoubledTerrain(hDef.terrain) ? 2 : 1);
      const ratio = topIn / Math.max(1, myDef);
      const nearBreak = !pSt.demoralized && pSt.strain >= pDef.cohesionThreshold - 2;
      if (ratio >= 3.2 && (fDef.combatStrength <= 2 || pDef.tier === "guard" || nearBreak)) {
        const mult = pDef.tier === "guard" ? 1.6 : nearBreak ? 1.3 : 1.0;
        exposurePen += (ratio - 2.4) * 0.65 * mult;
        if (flaggedSet.size < 6 && ratio >= 3.8) flaggedSet.add(f.id);
      }
    }
  }

  return {
    totalScore: boardVal + combatSwing * 0.45 * jointW - exposurePen * 0.3 * threatW,
    flaggedUnitIds: [...flaggedSet],
  };
}

type PlanProfileKind = "balanced" | "assault" | "caution" | "cordon" | "preserve" | "flank";

interface RolloutMoveCtx {
  enemyZoc: Set<HexId>;
  activeEnemies: GameState["units"];
  enemyOcc: Set<HexId>;
  activeFriendlies: GameState["units"];
  friendlyOcc: Set<HexId>;
  friendlyZoc: Set<HexId> | null;
  cordonBefore: { sealedRows: number; trappedSouthCs: number; pressure: number };
  bridgeSet: Set<HexId>;
  cordonAnchorSet: Set<HexId>;
  target: HexId;
}

/**
 * Scores a single candidate destination hex `dstHex` for unit `u` during a coordinated
 * Movement Phase rollout. Uses ONLY `@napoleonic/engine` state & terrain/LOS queries.
 */
function scoreMoveStep(
  state: GameState,
  uId: string,
  dstHex: HexId,
  index: ScenarioIndex,
  side: Side,
  weights: SearchEvalWeights,
  threatMap: EnemyThreatMap | null,
  clusterTargets: ReadonlySet<string>,
  avoidEzoc: boolean,
  ctx: RolloutMoveCtx
): number {
  const obj = index.pack.objectives;
  const u = state.units.find((x) => x.id === uId)!;
  if (u.hex === null) return -1e9;

  const uDef = index.unitDefById.get(u.id)!;
  const pDef = index.parentDefById.get(uDef.parentId)!;
  const pSt = state.parents[uDef.parentId]!;
  const curHex = u.hex;
  const curDef = index.hexById.get(curHex)!;
  const dstDef = index.hexById.get(dstHex)!;

  const {
    enemyZoc,
    activeEnemies,
    activeFriendlies,
    cordonBefore,
    bridgeSet,
    cordonAnchorSet,
    friendlyOcc,
    friendlyZoc,
    enemyOcc,
    target,
  } = ctx;

  if (avoidEzoc && enemyZoc.has(dstHex) && !enemyZoc.has(curHex)) {
    return -1e6;
  }

  const cordonW = weights.cordonWeight ?? 0;
  const bridgeW = weights.bridgeDefenseWeight ?? 0;
  const cohW = weights.cohesionProtectWeight ?? 0;
  const threatW = weights.threatAvoidWeight ?? 0;
  const retreatCutW = weights.retreatCutWeight ?? 0;
  const flankW = weights.flankGuardWeight ?? 0;
  const combinedGateW = weights.combinedArmsGateWeight ?? 0;
  const objGuardW = weights.objGuardWeight ?? 0;

  let score =
    (hexDistance(curHex, target) - hexDistance(dstHex, target)) * 1.6 * weights.objectiveWeight;

  const elevDelta = ELEVATION_RANK[dstDef.elevation] - ELEVATION_RANK[curDef.elevation];
  score += elevDelta * weights.elevationWeight;
  const defDelta =
    (isDefenseDoubledTerrain(dstDef.terrain) ? 1 : 0) -
    (isDefenseDoubledTerrain(curDef.terrain) ? 1 : 0);
  score += defDelta * weights.terrainWeight;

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
    !index.pack.scoring &&
    side === "allied" &&
    uDef.type === "infantry" &&
    index.westBankGoldbachSet.has(dstHex) &&
    !index.westBankGoldbachSet.has(curHex)
  ) {
    score += 3.0 * weights.operationalThrustWeight;
  }
  if (
    index.pack.scoring?.penetrationZone &&
    side === index.pack.scoring.penetrationZone.side &&
    index.pack.scoring.penetrationZone.unitTypes.includes(uDef.type) &&
    index.penetrationHexSet.has(dstHex) &&
    !index.penetrationHexSet.has(curHex)
  ) {
    score += 2.6 * weights.operationalThrustWeight;
  }

  // Phase 05: Objective garrison discipline — don't vacate a threatened friendly VP objective
  // (e.g., Santon, Schlapanitz, Zuran, Pratzen) if an enemy maneuver unit can capture it!
  if (objGuardW > 0) {
    const isCriticalObj = (hx: HexId) =>
      index.pack.scoring
        ? index.objectiveHexIds.has(hx)
        : hx === obj.santonHex ||
          hx === obj.schlapanitzHex ||
          hx === obj.zuranHex ||
          hx === obj.pratzenVillageHex ||
          hx === obj.pratzenSummitHex;
    if (isCriticalObj(curHex) && !isCriticalObj(dstHex)) {
      const otherCovers = activeFriendlies.some(
        (f) => f.id !== u.id && (f.hex === curHex || areInContact(f.hex!, curHex, index))
      );
      const enemyThreatens = activeEnemies.some((e) => {
        const ed = index.unitDefById.get(e.id)!;
        return ed.type !== "artillery" && hexDistance(e.hex!, curHex) <= ed.movementAllowance + 1;
      });
      if (!otherCovers && enemyThreatens) {
        score -= 6.5 * objGuardW;
      }
    }
    if (!isCriticalObj(curHex) && isCriticalObj(dstHex) && state.objectiveControl[dstHex] === side) {
      const enemyThreatens = activeEnemies.some((e) => {
        const ed = index.unitDefById.get(e.id)!;
        return ed.type !== "artillery" && hexDistance(e.hex!, dstHex) <= ed.movementAllowance;
      });
      if (enemyThreatens) {
        score += 3.2 * objGuardW;
      }
    }
  }

  // French Goldbach bridgehead anchor discipline
  if (side === "french" && bridgeW > 0 && state.turn <= 7) {
    const curIsBridge = bridgeSet.has(curHex);
    const dstIsBridge = bridgeSet.has(dstHex);
    if (curIsBridge && !dstIsBridge) {
      const enemyNear = activeEnemies.some(
        (e) => index.unitDefById.get(e.id)!.type === "infantry" && hexDistance(e.hex!, curHex) <= 4
      );
      if (enemyNear) score -= 4.2 * bridgeW;
    }
    if (!curIsBridge && dstIsBridge) {
      const enemyNear = activeEnemies.some(
        (e) => index.unitDefById.get(e.id)!.type === "infantry" && hexDistance(e.hex!, dstHex) <= 4
      );
      if (enemyNear) score += 2.6 * bridgeW;
    }
  }

  // French Pratzen-Augezd cordon sealing
  if (side === "french" && cordonW > 0 && state.turn >= 3 && cordonBefore.trappedSouthCs >= 8) {
    if (cordonAnchorSet.has(dstHex) && !cordonAnchorSet.has(curHex)) {
      score += 2.8 * cordonW;
    } else if (cordonAnchorSet.has(curHex) && !cordonAnchorSet.has(dstHex) && state.turn >= 5) {
      score -= 2.4 * cordonW;
    }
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

  if (curDef.objectiveTag && !dstDef.objectiveTag) {
    score -= 2.8 * weights.objectiveWeight;
  }

  const nearBreak = !pSt.demoralized && pSt.strain >= pDef.cohesionThreshold - 2;
  if (cohW > 0 && nearBreak && defDelta > 0) {
    score += 0.9 * cohW;
  }

  let adjFriendCount = 0;
  if (flankW > 0 || threatW > 0) {
    for (const f of activeFriendlies) {
      if (f.id === u.id) continue;
      if (areInContact(dstHex, f.hex!, index)) adjFriendCount++;
    }
    if (flankW > 0 && uDef.type !== "artillery") {
      score += Math.min(2, adjFriendCount) * 0.32 * flankW;
    }
  }

  let launchingStrongAttack = false;

  if (uDef.type === "artillery") {
    if (enemyZoc.has(dstHex)) {
      score -= 6.5;
    } else {
      if (dstDef.elevation === "crest") score += 2.0 * weights.elevationWeight;
      const idealRange = dstDef.elevation === "crest" ? 3 : 2;
      const emptyBlocked = new Set<HexId>();
      let targetsInRange = 0;
      let strongpointTargets = 0;
      let clusterTargetsInRange = 0;
      for (const e of activeEnemies) {
        const d = hexDistance(dstHex, e.hex!);
        if (d < 1 || d > idealRange) continue;
        if (!canArtilleryBombardHex(dstHex, e.hex!, emptyBlocked, index)) continue;
        targetsInRange++;
        const eh = index.hexById.get(e.hex!)!;
        if (isDefenseDoubledTerrain(eh.terrain) || eh.elevation !== "low" || eh.objectiveTag) {
          strongpointTargets++;
        }
        if (clusterTargets.has(e.id)) clusterTargetsInRange++;
      }
      score +=
        Math.min(3, targetsInRange) * 0.9 +
        Math.min(2, strongpointTargets) * 1.15 * Math.max(0.35, combinedGateW) +
        clusterTargetsInRange * 1.4;
    }
  } else {
    if (enemyZoc.has(dstHex)) {
      const adjEnemies = activeEnemies.filter((e) => areInContact(dstHex, e.hex!, index));
      const localEnemyDefCs = adjEnemies.reduce((sum, e) => {
        const eDef = index.unitDefById.get(e.id)!;
        const eh = index.hexById.get(e.hex!)!;
        return sum + eDef.combatStrength * (isDefenseDoubledTerrain(eh.terrain) ? 2 : 1);
      }, 0);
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
            !isUnitHeldByMorningFog(state, f.id) &&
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
          return adjEnemies.some((e) => canArtilleryBombardHex(f.hex!, e.hex!, emptyBlocked, index));
        })
        .reduce((sum, f) => sum + index.unitDefById.get(f.id)!.combatStrength, 0);

      const combinedAttCs =
        uDef.combatStrength + alreadyAdjCs + potentialFollowupCs * 0.55 + bombardSupportCs * 0.95;
      const effectiveRatio = combinedAttCs / Math.max(1, localEnemyDefCs);

      const minEnemyElev = adjEnemies.reduce(
        (m, e) => Math.min(m, ELEVATION_RANK[index.hexById.get(e.hex!)!.elevation]),
        2
      );
      const maxAttElev = Math.max(
        ELEVATION_RANK[dstDef.elevation],
        ...alreadyAdjFriends.map((f) => ELEVATION_RANK[index.hexById.get(f.hex!)!.elevation])
      );
      const uphillShift = maxAttElev < minEnemyElev ? -1 : 0;

      if (combinedGateW > 0 && minEnemyElev > 0 && ELEVATION_RANK[dstDef.elevation] >= minEnemyElev) {
        score += 2.3 * weights.elevationWeight * combinedGateW;
      }

      // Phase 05: Cluster follow-up synergy! Joining an active assault cluster amplifies odds!
      const joiningCluster = adjEnemies.some((e) => clusterTargets.has(e.id));
      if (joiningCluster && effectiveRatio >= 1.1) {
        score += 1.85 * weights.concentrationWeight;
      }

      const baseColIdx =
        effectiveRatio >= 6 ? 9 : effectiveRatio >= 5 ? 8 : effectiveRatio >= 4 ? 7 : effectiveRatio >= 3 ? 6 : effectiveRatio >= 2 ? 5 : effectiveRatio >= 1 ? 4 : effectiveRatio >= 0.5 ? 3 : effectiveRatio >= 1 / 3 ? 2 : effectiveRatio >= 0.25 ? 1 : 0;
      const defDemorShift = adjEnemies.some(
        (e) => state.parents[index.unitDefById.get(e.id)!.parentId]!.demoralized
      )
        ? 1
        : 0;
      const attDemorShift = pSt.demoralized ? -1 : 0;
      const netColIdx = Math.max(0, Math.min(9, baseColIdx + uphillShift + defDemorShift + attDemorShift));
      const adjRatio = uphillShift < 0 ? effectiveRatio * 0.62 : effectiveRatio;
      if (netColIdx >= 5) launchingStrongAttack = true;

      if (combinedGateW > 0) {
        const tierMult = pDef.tier === "guard" ? 1.85 : pDef.demoralizeVp / 6.0;
        if (netColIdx <= 2) {
          score -= 8.5 * weights.badOddsPenalty * tierMult * combinedGateW;
        } else if (
          netColIdx === 3 &&
          (uDef.combatStrength >= 5 || tierMult > 1.2 || uphillShift < 0)
        ) {
          score -= 4.2 * weights.badOddsPenalty * tierMult * combinedGateW;
        } else if (netColIdx === 4 && pDef.tier === "guard" && uphillShift < 0) {
          score -= 2.5 * weights.badOddsPenalty * combinedGateW;
        }
      }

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
        score -= pDef.tier === "guard" ? 4.5 : 3.2;
      } else if (nearBreak && adjRatio < 1.5 && cohW > 0) {
        score -= 1.8 * cohW;
      } else if (adjRatio >= 1.8) {
        score += weights.concentrationWeight * Math.min(2.5, adjRatio);
      } else if (adjRatio >= 1.0) {
        score += weights.concentrationWeight * 0.5;
      } else {
        score -= (1.0 - adjRatio) * 3.5 * weights.concentrationWeight;
      }
    } else {
      const nearFriends = activeFriendlies.filter(
        (f) => f.id !== u.id && hexDistance(dstHex, f.hex!) <= 2
      ).length;
      score += Math.min(2, nearFriends) * 0.22 * weights.concentrationWeight;
    }
  }

  // Comparative 2-ply counterattack exposure delta
  if (threatW > 0 && threatMap) {
    const evalRisk = (hx: HexId, hDef: (typeof curDef)): number => {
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
          if (fu && index.unitDefById.get(fu.id)!.type === "infantry") localAdjInf = true;
          continue;
        }
        openAttackSides++;
        if (ELEVATION_RANK[nbDef.elevation] >= ELEVATION_RANK[hDef.elevation]) {
          higherThanOpen = false;
        }
      }
      const incomingList = threatMap.maneuverByHex.get(hx);
      const artyIncoming = threatMap.artyByHex.get(hx) ?? 0;
      let incomingCs = artyIncoming;
      if (incomingList && openAttackSides > 0) {
        const cap = Math.min(openAttackSides, 3);
        for (let k = 0; k < Math.min(cap, incomingList.length); k++) {
          incomingCs += incomingList[k]!;
        }
      }
      if (incomingCs <= 0) return 0;
      const myDefCs = uDef.combatStrength * (isDefenseDoubledTerrain(hDef.terrain) ? 2 : 1);
      const elevFactor = higherThanOpen && openAttackSides > 0 ? 0.72 : 1.0;
      const exposure = (incomingCs * elevFactor) / Math.max(1, myDefCs);
      const tierMult = pDef.tier === "guard" ? 1.55 : pDef.demoralizeVp / 6.0;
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
    const curRisk = evalRisk(curHex, curDef);
    const dstRisk = evalRisk(dstHex, dstDef);
    const boldDamp = launchingStrongAttack || dstDef.objectiveTag !== undefined ? 0.42 : 1.0;
    score += (curRisk - dstRisk * boldDamp) * threatW;
  }

  return score;
}

/**
 * Generates one complete Movement Phase action sequence using role-ordered coordinated
 * multi-unit staging (calling `@napoleonic/engine` `computeReachableHexes` once per unit).
 */
function rolloutMovementPlan(
  startState: GameState,
  index: ScenarioIndex,
  side: Side,
  profile: PlanProfileKind,
  baseWeights: SearchEvalWeights,
  threatMap: EnemyThreatMap | null,
  avoidEzocUnitIds?: ReadonlySet<string>
): { actions: Action[]; endState: GameState } {
  const sim = cloneState(startState, false);
  const enemy = otherSide(side);
  const obj = index.pack.objectives;

  // Profile-adjusted tactical posture
  const pw: SearchEvalWeights = { ...baseWeights };
  if (profile === "assault") {
    pw.concentrationWeight = baseWeights.concentrationWeight * 1.35;
    pw.objectiveWeight = baseWeights.objectiveWeight * 1.25;
    pw.threatAvoidWeight = (baseWeights.threatAvoidWeight ?? 1.0) * 0.7;
  } else if (profile === "caution") {
    pw.threatAvoidWeight = (baseWeights.threatAvoidWeight ?? 1.0) * 1.55;
    pw.cohesionProtectWeight = (baseWeights.cohesionProtectWeight ?? 1.0) * 1.5;
    pw.combinedArmsGateWeight = Math.max(0.45, (baseWeights.combinedArmsGateWeight ?? 0.3) * 1.65);
    pw.badOddsPenalty = baseWeights.badOddsPenalty * 1.35;
  } else if (profile === "cordon") {
    if (side === "french") {
      pw.cordonWeight = (baseWeights.cordonWeight ?? 1.0) * 1.65;
      pw.retreatCutWeight = (baseWeights.retreatCutWeight ?? 1.0) * 1.5;
      pw.objGuardWeight = (baseWeights.objGuardWeight ?? 1.0) * 1.5;
    } else {
      pw.operationalThrustWeight = baseWeights.operationalThrustWeight * 1.55;
      pw.objectiveWeight = baseWeights.objectiveWeight * 1.35;
      pw.retreatCutWeight = (baseWeights.retreatCutWeight ?? 1.0) * 1.4;
    }
  } else if (profile === "preserve") {
    pw.threatAvoidWeight = (baseWeights.threatAvoidWeight ?? 1.0) * 1.85;
    pw.cohesionProtectWeight = (baseWeights.cohesionProtectWeight ?? 1.0) * 1.75;
    pw.objGuardWeight = (baseWeights.objGuardWeight ?? 1.0) * 1.65;
    pw.combinedArmsGateWeight = Math.max(0.55, (baseWeights.combinedArmsGateWeight ?? 0.35) * 1.8);
    pw.badOddsPenalty = baseWeights.badOddsPenalty * 1.5;
    pw.concentrationWeight = baseWeights.concentrationWeight * 0.85;
  } else if (profile === "flank") {
    pw.retreatCutWeight = (baseWeights.retreatCutWeight ?? 1.0) * 1.7;
    pw.concentrationWeight = baseWeights.concentrationWeight * 1.45;
    pw.operationalThrustWeight = baseWeights.operationalThrustWeight * 1.4;
    pw.elevationWeight = baseWeights.elevationWeight * 1.25;
  }

  const isAlreadyMoved = (u: GameState["units"][number]): boolean =>
    u.hasMoved && !(u.hex === u.phaseStartHex && u.mpSpent === 1);

  // Order movable friendly units by role tier so freshly-entered reinforcements vacate
  // entry hexes first (unblocking subsequent Turn 2/3 reinforcements), then artillery,
  // anchors, heavy assault clusters, cavalry flankers, and Guard Reserve last.
  const unitRoleRank = (uid: string): number => {
    const u = sim.units.find((x) => x.id === uid)!;
    if (u.hasMoved && u.hex === u.phaseStartHex && u.mpSpent === 1) return -1;
    const d = index.unitDefById.get(uid)!;
    const p = index.parentDefById.get(d.parentId)!;
    if (d.parentId === "fr_hold" || d.parentId === "fr_friant") return 0;
    if (
      u.hex !== null &&
      (u.hex === obj.santonHex ||
        u.hex === obj.schlapanitzHex ||
        u.hex === obj.pratzenVillageHex ||
        u.hex === obj.pratzenSummitHex)
    ) {
      return 0;
    }
    if ((profile === "cordon" || profile === "flank") && d.type === "cavalry") return 1;
    if (d.type === "artillery") return profile === "assault" ? 3 : 1;
    if (p.tier === "guard") return 5; // Guard/Reserve always decides LAST with full board visibility!
    if (d.type === "infantry" && d.combatStrength >= 5) return 2;
    if (d.type === "infantry") return 3;
    return 4;
  };

  const movableIds = sim.units
    .filter((u) => {
      if (u.eliminated || u.offMap || u.hex === null || isAlreadyMoved(u)) return false;
      const d = index.unitDefById.get(u.id)!;
      if (d.side !== side) return false;
      if (isUnitHeldByMorningFog(sim, u.id)) return false;
      return u.mpSpent < d.movementAllowance;
    })
    .map((u) => u.id)
    .sort((a, b) => {
      const ra = unitRoleRank(a);
      const rb = unitRoleRank(b);
      if (ra !== rb) return ra - rb;
      // Within same tier, heavier CS moves first so lighter units wrap around them
      const ca = index.unitDefById.get(a)!.combatStrength;
      const cb = index.unitDefById.get(b)!.combatStrength;
      if (ca !== cb) return cb - ca;
      return a < b ? -1 : 1;
    });

  const actions: Action[] = [];
  const clusterTargets = new Set<string>();
  const enemyZoc = computeZocSet(sim, index, enemy);
  const activeEnemies = sim.units.filter(
    (x) => !x.eliminated && !x.offMap && x.hex !== null && index.unitDefById.get(x.id)!.side === enemy
  );
  const enemyOcc = new Set<HexId>(activeEnemies.map((e) => e.hex!));
  const bridgeSet = new Set<HexId>(index.pack.scoring ? [] : GOLDBACH_BRIDGEHEADS);
  const cordonAnchorSet = new Set<HexId>(index.pack.scoring ? [] : CORDON_ANCHORS);
  const retreatCutW = pw.retreatCutWeight ?? 0;

  for (const uid of movableIds) {
    const u = sim.units.find((x) => x.id === uid);
    if (!u || u.eliminated || u.offMap || u.hex === null || isAlreadyMoved(u)) continue;
    const { costs } = computeReachableHexes(sim, u, index);
    if (costs.size === 0) continue;

    const activeFriendlies = sim.units.filter(
      (x) => !x.eliminated && !x.offMap && x.hex !== null && index.unitDefById.get(x.id)!.side === side
    );
    const cordonBefore = computeCordonSignal(sim, index);
    const ctx: RolloutMoveCtx = {
      enemyZoc,
      activeEnemies,
      enemyOcc,
      activeFriendlies,
      friendlyOcc: new Set<HexId>(activeFriendlies.map((f) => f.hex!)),
      friendlyZoc: retreatCutW > 0 ? computeZocSet(sim, index, side) : null,
      cordonBefore,
      bridgeSet,
      cordonAnchorSet,
      target: sectorTarget(
        uid,
        sim,
        index,
        side,
        cordonBefore.sealedRows,
        cordonBefore.trappedSouthCs
      ),
    };

    const avoidEzoc = Boolean(avoidEzocUnitIds?.has(uid));
    let bestHex: HexId | null = null;
    let bestScore = 0.1;

    for (const dstHex of costs.keys()) {
      const s = scoreMoveStep(sim, uid, dstHex, index, side, pw, threatMap, clusterTargets, avoidEzoc, ctx);
      if (s > bestScore) {
        bestScore = s;
        bestHex = dstHex;
      }
    }

    if (bestHex !== null) {
      const act: Action = { type: "MOVE_UNIT", unitId: uid, toHex: bestHex };
      applyActionMutating(sim, act, index);
      actions.push(act);

      // If this maneuver unit entered contact with enemy units, register them as active cluster
      // targets so nearby unmoved allies pile onto the same assault hex!
      if (index.unitDefById.get(uid)!.type !== "artillery") {
        for (const e of sim.units) {
          if (
            !e.eliminated &&
            !e.offMap &&
            e.hex !== null &&
            index.unitDefById.get(e.id)!.side === enemy &&
            areInContact(bestHex, e.hex, index)
          ) {
            clusterTargets.add(e.id);
          }
        }
      }
    }
  }

  return { actions, endState: sim };
}

/**
 * Phase 09 True Full-Turn Opponent-Reply Lookahead:
 * Deterministically settles our expected combat phase at median die (d6=3),
 * advances into the opponent's Movement Phase, rolls out the opponent's
 * coordinated "balanced" movement + expected combat reply, and returns
 * the resulting full-turn evaluation from OUR perspective (-oppEval.totalScore).
 */
function evaluateOpponentReplyScore(
  postMoveState: GameState,
  index: ScenarioIndex,
  side: Side,
  weights: SearchEvalWeights
): number {
  const sim = cloneState(postMoveState, false);
  const enemy = otherSide(side);
  const combatPhase = side === "french" ? "french_combat" : "allied_combat";
  const oppMovePhase = enemy === "french" ? "french_movement" : "allied_movement";

  applyActionMutating(sim, { type: "END_MOVEMENT" }, index);

  for (let step = 0; step < 10 && sim.phase === combatPhase; step++) {
    if (sim.pendingCombat !== null) {
      settlePendingCombatInClone(sim, index, weights);
      continue;
    }
    const ob = getRemainingObligations(sim, index);
    const obAtt = new Set(ob.mustAttackIds);
    const obDef = new Set(ob.mustDefendIds);

    const legal = listLegalActions(sim, index);
    let bestAct: Extract<Action, { type: "DECLARE_ATTACK" }> | null = null;
    let bestRank = -Infinity;
    let bestCol = 0;
    for (const a of legal) {
      if (a.type !== "DECLARE_ATTACK") continue;
      const p = previewAttack(
        sim,
        a.attackerIds,
        a.bombardIds ?? [],
        a.defenderIds,
        a.reduceOddsSteps ?? 0,
        index
      );
      if (!p.legal) continue;
      const colIdx = ODDS_COLUMNS.indexOf(p.finalColumn);
      const coversOb =
        a.attackerIds.some((id) => obAtt.has(id)) || a.defenderIds.some((id) => obDef.has(id));
      const rank =
        (coversOb ? 100.0 : 0.0) +
        (colIdx - 4) * 3.0 +
        (p.expectedDefenderLoss - p.expectedAttackerLoss * 1.1);
      if (rank > bestRank) {
        bestRank = rank;
        bestAct = a;
        bestCol = colIdx;
      }
    }
    if (!bestAct) break;
    if (ob.mustAttackIds.length === 0 && ob.mustDefendIds.length === 0 && bestCol < 4) break;
    sim.rngState = FIXED_DIE_RNG_STATE[3]!;
    applyActionMutating(sim, bestAct, index);
    settlePendingCombatInClone(sim, index, weights);
  }

  if (sim.phase === combatPhase && sim.pendingCombat === null) {
    const ob = getRemainingObligations(sim, index);
    if (ob.mustAttackIds.length === 0 && ob.mustDefendIds.length === 0) {
      applyActionMutating(sim, { type: "END_COMBAT" }, index);
    }
  }

  if (sim.phase === "game_over") {
    return evaluateBoardState(sim, index, side, weights);
  }
  if (sim.phase !== oppMovePhase) {
    return evaluateBoardState(sim, index, side, weights);
  }

  // Enter any due opponent reinforcements
  for (const u of sim.units) {
    if (u.eliminated || !u.offMap) continue;
    if (index.unitDefById.get(u.id)!.side !== enemy) continue;
    const chk = canEnterReinforcement(sim, u, index);
    if (chk.legal && chk.entryHex !== null) {
      applyActionMutating(sim, { type: "ENTER_REINFORCEMENT", unitId: u.id, toHex: chk.entryHex }, index);
    }
  }

  const oppPlan = rolloutMovementPlan(sim, index, enemy, "balanced", weights, null);
  const oppEv = evaluatePostMovementWithCombat(oppPlan.endState, index, enemy, weights, null);
  return -oppEv.totalScore;
}

/**
 * Phase 05 Joint Movement-Phase Beam Planner:
 * Evaluates 4 diverse coordinated phase plans via true Movement -> Expected Combat 2-ply
 * lookahead, then runs 1-pass local refinement to pull back up to 4 units stuck in bad
 * mandatory combats or suicidal exposure.
 */
function planMovementPhase(
  state: GameState,
  index: ScenarioIndex,
  side: Side,
  weights: SearchEvalWeights,
  threatMap: EnemyThreatMap | null
): Action[] {
  const useV6Beam = (weights.endgameTempoWeight ?? 0) > 0;
  const profiles: readonly PlanProfileKind[] = useV6Beam
    ? ["balanced", "assault", "caution", "cordon", "preserve", "flank"]
    : ["balanced", "assault", "caution", "cordon"];

  const profEvals: Array<{
    idx: number;
    prof: PlanProfileKind;
    immScore: number;
    plan: { actions: Action[]; endState: GameState };
    flagged: string[];
  }> = [];

  let bestActions: Action[] = [];
  let bestEndState: GameState | null = null;
  let bestScore = -Infinity;
  let bestProfile: PlanProfileKind = "balanced";
  let bestFlagged: string[] = [];

  for (let p = 0; p < profiles.length; p++) {
    const prof = profiles[p]!;
    const plan = rolloutMovementPlan(state, index, side, prof, weights, threatMap);
    const ev = evaluatePostMovementWithCombat(plan.endState, index, side, weights, threatMap);
    profEvals.push({ idx: p, prof, immScore: ev.totalScore, plan, flagged: ev.flaggedUnitIds });
    if (ev.totalScore > bestScore) {
      bestScore = ev.totalScore;
      bestActions = plan.actions;
      bestEndState = plan.endState;
      bestProfile = prof;
      bestFlagged = ev.flaggedUnitIds;
    }
  }

  // Phase 09: Re-rank Top-3 movement plans via true full-turn opponent-reply simulation!
  const oppReplyW = weights.oppReplyWeight ?? 0;
  if (oppReplyW > 0 && profEvals.length >= 2) {
    const order = profEvals.map((_, i) => i).sort((a, b) => {
      if (profEvals[a]!.immScore !== profEvals[b]!.immScore) {
        return profEvals[b]!.immScore - profEvals[a]!.immScore;
      }
      return a - b;
    });
    const topK = Math.min(3, order.length);
    let bestCombined = -Infinity;
    let winIdx = order[0]!;
    for (let k = 0; k < topK; k++) {
      const pi = order[k]!;
      const replySc = evaluateOpponentReplyScore(profEvals[pi]!.plan.endState, index, side, weights);
      const combined = profEvals[pi]!.immScore + replySc * 0.45 * oppReplyW;
      if (combined > bestCombined) {
        bestCombined = combined;
        winIdx = pi;
      }
    }
    const win = profEvals[winIdx]!;
    bestScore = win.immScore;
    bestActions = win.plan.actions;
    bestEndState = win.plan.endState;
    bestProfile = win.prof;
    bestFlagged = win.flagged;
  }

  // Coordinate refinement: test pulling back flagged units out of bad EZOCs / traps
  const maxRefine = useV6Beam ? 6 : 4;
  const acceptedAvoid = new Set<string>();
  for (const uid of bestFlagged.slice(0, maxRefine)) {
    const trialAvoid = new Set(acceptedAvoid);
    trialAvoid.add(uid);
    const refined = rolloutMovementPlan(
      state,
      index,
      side,
      bestProfile,
      weights,
      threatMap,
      trialAvoid
    );
    const ev = evaluatePostMovementWithCombat(refined.endState, index, side, weights, threatMap);
    if (ev.totalScore > bestScore + 0.05) {
      bestScore = ev.totalScore;
      bestActions = refined.actions;
      bestEndState = refined.endState;
      acceptedAvoid.add(uid);
    }
  }

  // Phase 08: Critical-unit coordinate-ascent full-board refinement
  const unitRefineW = weights.unitRefineWeight ?? 0;
  if (unitRefineW > 0 && bestEndState && bestActions.length > 0) {
    const maxUnitRef = Math.max(1, Math.min(5, Math.round(unitRefineW * 3)));
    const enemy = otherSide(side);
    const obj = index.pack.objectives;
    const objHexes = [
      obj.pratzenVillageHex,
      obj.pratzenSummitHex,
      obj.santonHex,
      obj.schlapanitzHex,
      obj.zuranHex,
      obj.blasowitzHex,
      obj.holubitzHex,
    ];
    const isNearObj = (hx: HexId): boolean => objHexes.some((oh) => hexDistance(hx, oh) <= 2);

    // Collect distinct moved units in bestActions and rank by tactical criticality
    const movedIds: string[] = [];
    const seenMoved = new Set<string>();
    for (const a of bestActions) {
      if (a.type === "MOVE_UNIT" && !seenMoved.has(a.unitId)) {
        seenMoved.add(a.unitId);
        movedIds.push(a.unitId);
      }
    }

    const critList: Array<{ uid: string; prio: number }> = [];
    for (const uid of movedIds) {
      const u = bestEndState.units.find((x) => x.id === uid);
      if (!u || u.eliminated || u.offMap || u.hex === null || u.phaseStartHex === null) continue;
      if (isUnitHeldByMorningFog(bestEndState, uid)) continue;
      const uDef = index.unitDefById.get(uid)!;
      const pDef = index.parentDefById.get(uDef.parentId)!;
      const prio =
        uDef.combatStrength * (pDef.tier === "guard" ? 1.5 : 1.0) +
        (isNearObj(u.hex) ? 3.0 : 0.0) +
        (uDef.type === "artillery" ? 1.0 : 0.0);
      critList.push({ uid, prio });
    }
    critList.sort((a, b) => {
      if (a.prio !== b.prio) return b.prio - a.prio;
      return a.uid < b.uid ? -1 : 1;
    });

    const enemyZoc = computeZocSet(bestEndState, index, enemy);
    const activeEnemies = bestEndState.units.filter(
      (x) => !x.eliminated && !x.offMap && x.hex !== null && index.unitDefById.get(x.id)!.side === enemy
    );
    const enemyOcc = new Set<HexId>(activeEnemies.map((e) => e.hex!));
    const bridgeSet = new Set<HexId>(GOLDBACH_BRIDGEHEADS);
    const cordonAnchorSet = new Set<HexId>(CORDON_ANCHORS);
    const emptyCluster = new Set<string>();
    const retreatCutW = weights.retreatCutWeight ?? 0;

    for (let ci = 0; ci < Math.min(maxUnitRef, critList.length); ci++) {
      const uid = critList[ci]!.uid;
      const curU = bestEndState.units.find((x) => x.id === uid);
      if (!curU || curU.eliminated || curU.offMap || curU.hex === null || curU.phaseStartHex === null) {
        continue;
      }
      const curDst = curU.hex;
      const startHex = curU.phaseStartHex;
      if (startHex === curDst) continue;

      // Ensure no other unit currently occupies startHex
      const startOccupied = bestEndState.units.some(
        (x) => x.id !== uid && !x.eliminated && !x.offMap && x.hex === startHex
      );
      if (startOccupied) continue;

      const trialBase = cloneState(bestEndState, false);
      const tU = trialBase.units.find((x) => x.id === uid)!;
      tU.hex = startHex;
      tU.mpSpent = tU.phaseStartMpSpent;
      tU.hasMoved = tU.phaseStartMpSpent > 0;
      syncObjectiveControl(trialBase, index);

      const { costs } = computeReachableHexes(trialBase, tU, index);
      if (costs.size === 0) continue;

      const activeFriendlies = trialBase.units.filter(
        (x) => !x.eliminated && !x.offMap && x.hex !== null && index.unitDefById.get(x.id)!.side === side
      );
      const cordonBefore = computeCordonSignal(trialBase, index);
      const ctx: RolloutMoveCtx = {
        enemyZoc,
        activeEnemies,
        enemyOcc,
        activeFriendlies,
        friendlyOcc: new Set<HexId>(activeFriendlies.map((f) => f.hex!)),
        friendlyZoc: retreatCutW > 0 ? computeZocSet(trialBase, index, side) : null,
        cordonBefore,
        bridgeSet,
        cordonAnchorSet,
        target: sectorTarget(
          uid,
          trialBase,
          index,
          side,
          cordonBefore.sealedRows,
          cordonBefore.trappedSouthCs
        ),
      };

      const scoredAlts: Array<{ hx: HexId; sc: number }> = [];
      for (const dstHex of costs.keys()) {
        if (dstHex === curDst) continue;
        const sc = scoreMoveStep(
          trialBase,
          uid,
          dstHex,
          index,
          side,
          weights,
          threatMap,
          emptyCluster,
          false,
          ctx
        );
        scoredAlts.push({ hx: dstHex, sc });
      }
      scoredAlts.sort((a, b) => {
        if (a.sc !== b.sc) return b.sc - a.sc;
        return a.hx - b.hx;
      });

      const candHexes: HexId[] = scoredAlts.slice(0, 3).map((x) => x.hx);
      candHexes.push(startHex); // also test holding position at phaseStartHex

      let bestAltHex: HexId | null = null;
      let bestAltScore = bestScore + 0.04;
      let bestAltState: GameState | null = null;

      for (const altHex of candHexes) {
        const candState = cloneState(trialBase, false);
        if (altHex !== startHex) {
          applyActionMutating(candState, { type: "MOVE_UNIT", unitId: uid, toHex: altHex }, index);
        }
        const ev = evaluatePostMovementWithCombat(candState, index, side, weights, threatMap);
        if (ev.totalScore > bestAltScore) {
          bestAltScore = ev.totalScore;
          bestAltHex = altHex;
          bestAltState = candState;
        }
      }

      if (bestAltHex !== null && bestAltState !== null) {
        bestScore = bestAltScore;
        bestEndState = bestAltState;
        bestActions = bestActions.filter((a) => !(a.type === "MOVE_UNIT" && a.unitId === uid));
        if (bestAltHex !== startHex) {
          bestActions.push({ type: "MOVE_UNIT", unitId: uid, toHex: bestAltHex });
        }
      }
    }
  }

  return bestActions;
}

export function createExpectimaxPolicy(
  id: string,
  name: string,
  weights: SearchEvalWeights
): SimPolicy {
  // Phase-scoped caches (pure functions of phase start; 0 cross-game state)
  let cachedThreatKey = "";
  let cachedThreat: EnemyThreatMap | null = null;
  let cachedPlanKey = "";
  let cachedPlanActions: Action[] = [];
  let cachedPlanCursor = 0;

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

        // Phase 05: Joint Movement-to-Combat Beam Planning (4 strategic profiles + 1-pass refinement)
        if ((weights.jointPlanWeight ?? 0) > 0) {
          const movedCount = activeFriendlies.filter((u) => u.hasMoved).length;
          const offMapCount = state.units.filter((u) => u.offMap && !u.eliminated).length;
          const pKey = `${state.turn}:${state.phase}:${state.options.seed}:${state.rngState}:${offMapCount}`;
          if (cachedPlanKey !== pKey || (movedCount === 0 && cachedPlanCursor > 0)) {
            cachedPlanActions = planMovementPhase(state, index, side, weights, threatMap);
            cachedPlanKey = pKey;
            cachedPlanCursor = 0;
          }
          while (cachedPlanCursor < cachedPlanActions.length) {
            const nextAct = cachedPlanActions[cachedPlanCursor++]!;
            if (
              nextAct.type === "MOVE_UNIT" &&
              legal.some(
                (a) =>
                  a.type === "MOVE_UNIT" &&
                  a.unitId === nextAct.unitId &&
                  a.toHex === nextAct.toHex
              )
            ) {
              return nextAct;
            }
          }
          return { type: "END_MOVEMENT" };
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
      const combatOrderW = weights.combatOrderWeight ?? 0;

      const unitById = new Map(state.units.map((u) => [u.id, u]));
      const friendlyZocCombat = combatOrderW > 0 ? computeZocSet(state, index, side) : null;
      const occAllCombat =
        combatOrderW > 0
          ? new Set<HexId>(
              state.units
                .filter((u) => !u.eliminated && !u.offMap && u.hex !== null)
                .map((u) => u.hex!)
            )
          : null;
      const attackedDefSet = new Set(state.attackedDefenderIds);

      const attackCandidates: Array<{
        action: Extract<Action, { type: "DECLARE_ATTACK" }>;
        quickEv: number;
        orderSynergy: number;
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
        let quickEv =
          p.expectedDefenderLoss -
          p.expectedAttackerLoss * 1.1 +
          (a.attackerIds.length === 0 ? 0.5 : 0);

        let orderSynergy = 0;
        if (combatOrderW > 0) {
          const row = CRT_1979[p.finalColumn];
          let deDrProb = 0;
          for (const code of row) {
            if (code === "De" || code === "Dr") deDrProb += 1 / 6;
          }
          for (const did of a.defenderIds) {
            const du = unitById.get(did);
            if (!du || du.hex === null) continue;
            const dDef = index.unitDefById.get(did)!;
            const dpDef = index.parentDefById.get(dDef.parentId)!;
            const dpSt = state.parents[dDef.parentId]!;

            // Objective capture priority in pre-ranking
            if (index.pack.scoring) {
              const oDef = index.pack.scoring.objectiveHexes.find((x) => x.hex === du.hex);
              if (oDef) {
                quickEv += (oDef.tag === "primary_obj" || oDef.tag === "pratzen" ? 2.2 : 1.4) * deDrProb;
              }
            } else if (du.hex === obj.pratzenVillageHex || du.hex === obj.pratzenSummitHex) {
              quickEv += 2.2 * deDrProb;
            } else if (
              du.hex === obj.santonHex ||
              du.hex === obj.schlapanitzHex ||
              du.hex === obj.zuranHex ||
              du.hex === obj.blasowitzHex ||
              du.hex === obj.holubitzHex
            ) {
              quickEv += 1.4 * deDrProb;
            }

            // Retreat-trapped defender bonus in pre-ranking (Dr -> De!)
            if (friendlyZocCombat && occAllCombat && a.attackerIds.length > 0) {
              const nbs = index.neighborsById.get(du.hex) ?? [];
              const hasSafeRetreat = nbs.some(
                (nb) =>
                  index.canCrossEdge(du.hex!, nb, dDef.type) &&
                  !occAllCombat.has(nb) &&
                  !friendlyZocCombat.has(nb)
              );
              if (!hasSafeRetreat) quickEv += 1.25 * deDrProb;
            }

            // Multi-attack ordering synergy: resolve parent-breaking attacks FIRST to unlock
            // the +1 demoralized-defender column shift on other units of that same parent!
            if (
              !dpSt.demoralized &&
              dpSt.strain + dDef.combatStrength >= dpDef.cohesionThreshold
            ) {
              quickEv += 1.35 * deDrProb;
              const otherParentUnitsInContact = state.units.filter((ou) => {
                if (
                  ou.id === did ||
                  ou.eliminated ||
                  ou.offMap ||
                  ou.hex === null ||
                  attackedDefSet.has(ou.id) ||
                  a.defenderIds.includes(ou.id)
                ) {
                  return false;
                }
                const od = index.unitDefById.get(ou.id)!;
                if (od.parentId !== dDef.parentId) return false;
                return state.units.some(
                  (f) =>
                    !f.eliminated &&
                    !f.offMap &&
                    f.hex !== null &&
                    !f.hasAttacked &&
                    !a.attackerIds.includes(f.id) &&
                    index.unitDefById.get(f.id)!.side === side &&
                    areInContact(f.hex, ou.hex!, index)
                );
              }).length;
              if (otherParentUnitsInContact > 0) {
                orderSynergy += otherParentUnitsInContact * 0.9 * deDrProb * combatOrderW;
              }
            }
          }
        }

        attackCandidates.push({ action: a, quickEv, orderSynergy });
      }

      if (attackCandidates.length === 0) {
        return { type: "END_COMBAT" };
      }

      attackCandidates.sort((a, b) => b.quickEv - a.quickEv);
      const volOddsW = weights.voluntaryOddsWeight ?? 0;
      const topKCount =
        volOddsW > 0
          ? Math.max(10, Math.round(weights.topKCombat))
          : combatOrderW > 0
            ? Math.max(8, Math.round(weights.topKCombat))
            : Math.max(4, Math.round(weights.topKCombat));
      const topK = attackCandidates.slice(0, topKCount);

      let bestAct: Action = topK[0]!.action;
      let bestVal = -Infinity;
      let bestRawVal = -Infinity;
      for (let ci = 0; ci < topK.length; ci++) {
        const cand = topK[ci]!;
        const useFollowUp = volOddsW > 0 && ci < 4;
        const rawEv = expectimaxAttackValue(
          state,
          cand.action,
          index,
          side,
          weights,
          useFollowUp
        );
        const totalEv = rawEv + cand.orderSynergy;
        if (totalEv > bestVal) {
          bestVal = totalEv;
          bestRawVal = rawEv;
          bestAct = cand.action;
        }

        // Phase 06: SPI Voluntary Odds Reduction (3-1 -> 2-1 Exchange Avoidance!)
        // On 3-1, rolls 5-6 cause Ee (33.3% elimination risk!). Reducing to 2-1 eliminates Ee risk
        // completely (rolls 5-6 become Ar) — vital when Guard or near-break formations attack!
        if (volOddsW > 0 && cand.action.attackerIds.length > 0 && ci < 6) {
          const pCheck = previewAttack(
            state,
            cand.action.attackerIds,
            cand.action.bombardIds ?? [],
            cand.action.defenderIds,
            0,
            index
          );
          if (pCheck.legal && pCheck.finalColumn === "3-1" && pCheck.baseColumn !== "1-5") {
            const reducedAct: Extract<Action, { type: "DECLARE_ATTACK" }> = {
              ...cand.action,
              reduceOddsSteps: 1,
            };
            const redRawEv = expectimaxAttackValue(
              state,
              reducedAct,
              index,
              side,
              weights,
              useFollowUp
            );
            const redTotEv = redRawEv + cand.orderSynergy;
            if (redTotEv > bestVal) {
              bestVal = redTotEv;
              bestRawVal = redRawEv;
              bestAct = reducedAct;
            }
          }
        }
      }

      if (!canEnd || bestRawVal >= baseValue + weights.optionalCombatThreshold) {
        return bestAct;
      }
      return { type: "END_COMBAT" };
    },
  };
}
