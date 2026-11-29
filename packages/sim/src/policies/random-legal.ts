import { nextFloat } from "@napoleonic/engine";
import type { Action, GameState, ScenarioIndex, Side } from "@napoleonic/engine";
import type { SimPolicy } from "../types";

export function createRandomLegalPolicy(seed = 101): SimPolicy {
  let rng = seed >>> 0 || 1;
  return {
    id: "random-legal",
    name: "Random Legal (Floor)",
    chooseAction(
      state: GameState,
      legal: readonly Action[],
      _index: ScenarioIndex,
      _side: Side
    ): Action {
      const { value, nextState } = nextFloat(rng);
      rng = nextState;
      if (state.phase === "french_movement" || state.phase === "allied_movement") {
        // Always bring in reinforcements if available
        const reinf = legal.find((a) => a.type === "ENTER_REINFORCEMENT");
        if (reinf) return reinf;
        const end = legal.find((a) => a.type === "END_MOVEMENT");
        // Move ~8 units per movement phase on average
        const movedCount = state.units.filter((u) => u.hasMoved).length;
        if (end && (legal.length === 1 || movedCount >= 8 || value < 0.12)) {
          return end;
        }
        const moves = legal.filter((a) => a.type === "MOVE_UNIT");
        if (moves.length > 0) {
          return moves[Math.floor(value * moves.length) % moves.length]!;
        }
      }
      return legal[Math.floor(value * legal.length) % legal.length]!;
    },
  };
}
