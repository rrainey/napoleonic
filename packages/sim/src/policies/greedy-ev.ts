import {
  ELEVATION_RANK,
  hexDistance,
  previewAttack,
} from "@napoleonic/engine";
import type { Action, GameState, HexId, ScenarioIndex, Side } from "@napoleonic/engine";
import type { SimPolicy } from "../types";

/**
 * Simple 1-ply combat EV + Pratzen/objective-attraction baseline.
 */
export function createGreedyEvPolicy(): SimPolicy {
  return {
    id: "greedy-ev",
    name: "Greedy EV (Baseline)",
    chooseAction(
      state: GameState,
      legal: readonly Action[],
      index: ScenarioIndex,
      side: Side
    ): Action {
      // Pending steps
      if (state.pendingCombat) {
        if (state.pendingCombat.kind === "advance") {
          // Advance into highest-elevation / closest-to-Pratzen vacated hex
          const adv = legal.filter((a) => a.type === "ADVANCE_AFTER_COMBAT");
          if (adv.length > 0) return adv[0]!;
          return legal[0]!;
        }
        if (state.pendingCombat.kind === "exchange") {
          // Pick minimum total printed CS lost
          let best = legal[0]!;
          let bestCost = Infinity;
          for (const a of legal) {
            if (a.type !== "CHOOSE_EXCHANGE_LOSSES") continue;
            const cs = a.unitIds.reduce(
              (s, id) => s + index.unitDefById.get(id)!.combatStrength,
              0
            );
            if (cs < bestCost) {
              bestCost = cs;
              best = a;
            }
          }
          return best;
        }
        return legal[0]!;
      }

      if (state.phase === "french_movement" || state.phase === "allied_movement") {
        const reinf = legal.find((a) => a.type === "ENTER_REINFORCEMENT");
        if (reinf) return reinf;

        const obj = index.pack.objectives;
        const targets: HexId[] =
          side === "french"
            ? [obj.pratzenVillageHex, obj.pratzenSummitHex, obj.blasowitzHex]
            : [obj.pratzenVillageHex, obj.pratzenSummitHex, obj.schlapanitzHex, obj.santonHex];

        let bestMove: Action | null = null;
        let bestGain = 0.05;

        for (const a of legal) {
          if (a.type !== "MOVE_UNIT") continue;
          const u = state.units.find((x) => x.id === a.unitId)!;
          if (u.hasMoved || u.hex === null) continue;
          const target = targets.reduce((bestT, t) =>
            hexDistance(u.hex!, t) < hexDistance(u.hex!, bestT) ? t : bestT
          );
          const before = hexDistance(u.hex, target);
          const after = hexDistance(a.toHex, target);
          const elevBonus =
            (ELEVATION_RANK[index.hexById.get(a.toHex)!.elevation] -
              ELEVATION_RANK[index.hexById.get(u.hex)!.elevation]) *
            0.4;
          const gain = (before - after) + elevBonus;
          if (gain > bestGain) {
            bestGain = gain;
            bestMove = a;
          }
        }
        return bestMove ?? { type: "END_MOVEMENT" };
      }

      // Combat phase: pick highest expected net CS swing
      let bestAttack: Action | null = null;
      let bestScore = -Infinity;
      const canEnd = legal.some((a) => a.type === "END_COMBAT");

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
        const score = p.expectedDefenderLoss - p.expectedAttackerLoss * 1.15;
        if (score > bestScore) {
          bestScore = score;
          bestAttack = a;
        }
      }

      if (bestAttack && (!canEnd || bestScore > 0.15)) {
        return bestAttack;
      }
      return canEnd ? { type: "END_COMBAT" } : bestAttack ?? legal[0]!;
    },
  };
}
