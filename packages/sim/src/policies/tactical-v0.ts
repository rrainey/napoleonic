import {
  ELEVATION_RANK,
  areInContact,
  computeZocSet,
  hexDistance,
  isDefenseDoubledTerrain,
  otherSide,
  previewAttack,
} from "@napoleonic/engine";
import type { Action, GameState, HexId, ScenarioIndex, Side } from "@napoleonic/engine";
import type { SimPolicy } from "../types";

export interface TacticalWeights {
  pratzenWeight: number;
  westBankWeight: number;
  northAnchorWeight: number;
  elevationWeight: number;
  defenseTerrainWeight: number;
  contactAggression: number;
  artyCrestBonus: number;
  demorCautionWeight: number;
  combatAttackerLossRisk: number;
  combatMinOptionalEv: number;
  combatDemorTipBonus: number;
  advanceAggression: number;
}

export const DEFAULT_FRENCH_WEIGHTS: TacticalWeights = {
  pratzenWeight: 2.6,
  westBankWeight: 1.4,
  northAnchorWeight: 1.3,
  elevationWeight: 0.75,
  defenseTerrainWeight: 0.65,
  contactAggression: 0.85,
  artyCrestBonus: 1.4,
  demorCautionWeight: 1.2,
  combatAttackerLossRisk: 1.15,
  combatMinOptionalEv: 0.1,
  combatDemorTipBonus: 2.0,
  advanceAggression: 1.0,
};

export const DEFAULT_ALLIED_WEIGHTS: TacticalWeights = {
  pratzenWeight: 2.3,
  westBankWeight: 2.2,
  northAnchorWeight: 1.4,
  elevationWeight: 0.9,
  defenseTerrainWeight: 0.8,
  contactAggression: 0.7,
  artyCrestBonus: 1.5,
  demorCautionWeight: 1.3,
  combatAttackerLossRisk: 1.25,
  combatMinOptionalEv: 0.2,
  combatDemorTipBonus: 1.8,
  advanceAggression: 0.8,
};

function targetHexForUnit(
  unitId: string,
  state: GameState,
  index: ScenarioIndex,
  side: Side
): HexId {
  if (index.pack.scoring) {
    const uState = state.units.find((u) => u.id === unitId);
    const curHex = uState?.hex ?? index.unitDefById.get(unitId)?.entryHex ?? index.pack.scoring.objectiveHexes[0]!.hex;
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
      // Defender: retake nearest lost defender objective, else guard nearest defender objective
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
      // Defend Telnitz/Sokolnitz west bank bridges
      return 527; // Telnitz west-bank bridgehead anchor
    }
    if (pid === "fr_lannes") {
      // Hold Santon & pressure Blasowitz
      return state.objectiveControl[obj.santonHex] !== "french"
        ? obj.santonHex
        : obj.blasowitzHex;
    }
    if (pid === "fr_murat") {
      return obj.blasowitzHex;
    }
    if (pid === "fr_st_hilaire" || pid === "fr_vandamme" || pid === "fr_bernadotte") {
      return state.objectiveControl[obj.pratzenVillageHex] !== "french"
        ? obj.pratzenVillageHex
        : obj.pratzenSummitHex;
    }
    // Reserve: reinforce Pratzen or Holubitz once Pratzen is taken
    if (state.objectiveControl[obj.pratzenSummitHex] !== "french") {
      return obj.pratzenSummitHex;
    }
    return obj.holubitzHex;
  }

  // Allied sector intent
  if (pid === "al_kienmayer" || pid === "al_col1" || pid === "al_col2") {
    // Push Weyrother envelopment onto west bank of Goldbach toward Schlapanitz/Telnitz west bank
    return 325; // west bank corridor north of Telnitz
  }
  if (pid === "al_col3") {
    // Contest Sokolnitz castle / west bank or reinforce Pratzen if French approach
    return state.objectiveControl[obj.pratzenVillageHex] === "french"
      ? obj.pratzenVillageHex
      : 723;
  }
  if (pid === "al_col4" || pid === "al_ru_guard") {
    // Hold/retake Pratzen village & summit
    return state.objectiveControl[obj.pratzenVillageHex] === "french"
      ? obj.pratzenVillageHex
      : obj.pratzenSummitHex;
  }
  if (pid === "al_bagration" || pid === "al_col5") {
    // Pressure Santon / Zuran from the north
    return state.objectiveControl[obj.santonHex] === "french"
      ? obj.santonHex
      : obj.zuranHex;
  }
  return obj.pratzenSummitHex;
}

/**
 * Scenario-generalized tactical baseline (Tactical v0) with evolvable weights.
 * Uses only `@napoleonic/engine` queries (zero duplicate rules code).
 */
export function createTacticalPolicy(
  id: string,
  name: string,
  weights: TacticalWeights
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
      const obj = index.pack.objectives;
      const enemy = otherSide(side);

      // 1. Pending combat sub-steps
      if (state.pendingCombat) {
        if (state.pendingCombat.kind === "retreat") {
          // Prefer retreating onto higher ground / defensive terrain / toward friendly objective
          let best = legal[0]!;
          let bestScore = -Infinity;
          for (const a of legal) {
            if (a.type !== "CHOOSE_RETREAT") continue;
            const hDef = index.hexById.get(a.toHex)!;
            let s = ELEVATION_RANK[hDef.elevation] * weights.elevationWeight;
            if (isDefenseDoubledTerrain(hDef.terrain)) s += weights.defenseTerrainWeight;
            if (hDef.objectiveTag) s += 1.5;
            if (s > bestScore) {
              bestScore = s;
              best = a;
            }
          }
          return best;
        }
        if (state.pendingCombat.kind === "exchange") {
          // Minimize lost CS + avoid tipping a parent over cohesion threshold
          let best = legal[0]!;
          let bestPenalty = Infinity;
          for (const a of legal) {
            if (a.type !== "CHOOSE_EXCHANGE_LOSSES") continue;
            let pen = 0;
            for (const uid of a.unitIds) {
              const uDef = index.unitDefById.get(uid)!;
              const pDef = index.parentDefById.get(uDef.parentId)!;
              const pSt = state.parents[uDef.parentId]!;
              pen += uDef.combatStrength;
              if (!pSt.demoralized && pSt.strain + uDef.combatStrength >= pDef.cohesionThreshold) {
                pen += pDef.demoralizeVp * 0.8;
              }
            }
            if (pen < bestPenalty) {
              bestPenalty = pen;
              best = a;
            }
          }
          return best;
        }

        if (state.pendingCombat.kind === "advance") {
          let best: Action = { type: "DECLINE_ADVANCE" };
          let bestScore = 0;
          for (const a of legal) {
            if (a.type !== "ADVANCE_AFTER_COMBAT") continue;
            const hDef = index.hexById.get(a.toHex)!;
            let score = weights.advanceAggression;
            if (hDef.objectiveTag) score += 2.5;
            if (hDef.elevation === "crest") score += 1.0;
            if (isDefenseDoubledTerrain(hDef.terrain)) score += 0.8;
            if (side === "allied" && index.westBankGoldbachSet.has(a.toHex)) {
              score += weights.westBankWeight;
            }
            if (score > bestScore) {
              bestScore = score;
              best = a;
            }
          }
          return best;
        }

        if (state.pendingCombat.kind === "bombard_retreat") {
          // Stay put unless a safe crest/further hex exists
          return legal.find((a) => a.type === "BOMBARD_RETREAT" && a.toHex === null) ?? legal[0]!;
        }
      }

      // 2. Movement Phase
      if (state.phase === "french_movement" || state.phase === "allied_movement") {
        // Always bring in due reinforcements immediately
        const reinf = legal.find((a) => a.type === "ENTER_REINFORCEMENT");
        if (reinf) return reinf;

        const enemyZoc = computeZocSet(state, index, enemy);
        const enemyUnits = state.units.filter(
          (u) =>
            !u.eliminated &&
            !u.offMap &&
            u.hex !== null &&
            index.unitDefById.get(u.id)!.side === enemy
        );

        let bestMove: Action | null = null;
        let bestGain = 0.08;

        for (const a of legal) {
          if (a.type !== "MOVE_UNIT") continue;
          const u = state.units.find((x) => x.id === a.unitId)!;
          if (u.hex === null) continue;
          // Avoid endless micro-stepping after a unit already moved once
          if (u.hasMoved && u.mpSpent > 1) continue;

          const uDef = index.unitDefById.get(u.id)!;
          const pSt = state.parents[uDef.parentId]!;
          const target = targetHexForUnit(u.id, state, index, side);

          const curHex = u.hex;
          const dstHex = a.toHex;
          const curDef = index.hexById.get(curHex)!;
          const dstDef = index.hexById.get(dstHex)!;

          // Distance improvement toward sector objective
          const sectorWeight =
            target === obj.pratzenVillageHex || target === obj.pratzenSummitHex
              ? weights.pratzenWeight
              : target === 325 || target === 527
                ? weights.westBankWeight
                : weights.northAnchorWeight;

          let score = (hexDistance(curHex, target) - hexDistance(dstHex, target)) * sectorWeight;

          // Elevation & defensive terrain
          const elevDelta = ELEVATION_RANK[dstDef.elevation] - ELEVATION_RANK[curDef.elevation];
          score += elevDelta * weights.elevationWeight;

          const defDelta =
            (isDefenseDoubledTerrain(dstDef.terrain) ? 1 : 0) -
            (isDefenseDoubledTerrain(curDef.terrain) ? 1 : 0);
          score += defDelta * weights.defenseTerrainWeight;

          // Objective hex occupation bonus
          if (dstHex === obj.pratzenVillageHex || dstHex === obj.pratzenSummitHex) {
            score += weights.pratzenWeight * 1.4;
          }
          if (side === "allied" && (dstHex === obj.santonHex || dstHex === obj.schlapanitzHex || dstHex === obj.zuranHex)) {
            score += 3.0;
          }
          if (side === "french" && (dstHex === obj.blasowitzHex || dstHex === obj.holubitzHex)) {
            score += 2.2;
          }
          if (side === "allied" && uDef.type === "infantry" && index.westBankGoldbachSet.has(dstHex) && !index.westBankGoldbachSet.has(curHex)) {
            score += weights.westBankWeight * 1.3;
          }

          // Artillery prefers Crest & Range 2-3 outside enemy ZOC
          if (uDef.type === "artillery") {
            if (enemyZoc.has(dstHex)) {
              score -= 4.0;
            } else {
              if (dstDef.elevation === "crest") score += weights.artyCrestBonus;
              const minEnemyDist = enemyUnits.reduce(
                (m, e) => Math.min(m, hexDistance(dstHex, e.hex!)),
                99
              );
              const idealMax = dstDef.elevation === "crest" ? 3 : 2;
              if (minEnemyDist >= 2 && minEnemyDist <= idealMax) {
                score += 1.6;
              }
            }
          } else {
            // Infantry/cavalry ZOC contact evaluation
            if (enemyZoc.has(dstHex)) {
              const adjEnemies = enemyUnits.filter((e) => areInContact(dstHex, e.hex!, index));
              const enemyCs = adjEnemies.reduce(
                (s, e) => s + index.unitDefById.get(e.id)!.combatStrength,
                0
              );
              const ratio = uDef.combatStrength / Math.max(1, enemyCs);
              if (pSt.demoralized) {
                score -= weights.demorCautionWeight * 2.0;
              } else if (ratio >= 0.8) {
                score += weights.contactAggression * Math.min(2.0, ratio);
              } else {
                score -= (1.0 - ratio) * 1.5;
              }
            }
          }

          // Don't abandon a key owned objective hex unless moving to another objective
          if (curDef.objectiveTag && !dstDef.objectiveTag) {
            score -= 2.2;
          }

          if (score > bestGain) {
            bestGain = score;
            bestMove = a;
          }
        }

        return bestMove ?? { type: "END_MOVEMENT" };
      }

      // 3. Combat Phase
      const canEnd = legal.some((a) => a.type === "END_COMBAT");
      let bestAttack: Action | null = null;
      let bestScore = -Infinity;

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

        let score =
          p.expectedDefenderLoss - p.expectedAttackerLoss * weights.combatAttackerLossRisk;

        // Bonus for attacking defenders on objective hexes or tipping enemy parent cohesion
        for (const did of a.defenderIds) {
          const dUnit = state.units.find((u) => u.id === did)!;
          const dDef = index.unitDefById.get(did)!;
          const dHexDef = index.hexById.get(dUnit.hex!)!;
          if (dHexDef.objectiveTag) score += 1.0;
          const pDef = index.parentDefById.get(dDef.parentId)!;
          const pSt = state.parents[dDef.parentId]!;
          if (!pSt.demoralized && pSt.strain + dDef.combatStrength >= pDef.cohesionThreshold) {
            score += weights.combatDemorTipBonus * (p.expectedDefenderLoss / Math.max(1, dDef.combatStrength));
          }
        }

        // Pure bombardment has zero attacker loss risk — reward taking free shots
        if (a.attackerIds.length === 0 && (a.bombardIds?.length ?? 0) > 0) {
          score += 0.4;
        }

        if (score > bestScore) {
          bestScore = score;
          bestAttack = a;
        }
      }

      if (bestAttack && (!canEnd || bestScore >= weights.combatMinOptionalEv)) {
        return bestAttack;
      }
      return canEnd ? { type: "END_COMBAT" } : bestAttack ?? legal[0]!;
    },
  };
}
