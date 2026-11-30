import {
  activeSideFromPhase,
  applyActionMutating,
  computeVictoryBreakdown,
  createInitialState,
  listLegalActions,
} from "@napoleonic/engine";
import type { ScenarioIndex } from "@napoleonic/engine";
import { wilson95 } from "./eval/stats";
import type { BatchSummary, MatchResult, SimPolicy } from "./types";

export function playGame(
  frenchPolicy: SimPolicy,
  alliedPolicy: SimPolicy,
  seed: number,
  index: ScenarioIndex,
  maxActions = 5000
): MatchResult {
  const t0 = performance.now();
  const state = createInitialState(index, { seed, recordEvents: true });
  let actionsTaken = 0;

  while (state.phase !== "game_over" && actionsTaken < maxActions) {
    const side = activeSideFromPhase(state.phase)!;
    // Pending retreat/advance may belong to the non-phasing defender!
    const decidingSide =
      state.pendingCombat?.kind === "retreat" && state.pendingCombat.retreat
        ? state.pendingCombat.retreat.side
        : state.pendingCombat?.kind === "advance" && state.pendingCombat.advance
          ? state.pendingCombat.advance.side
          : state.pendingCombat?.kind === "bombard_retreat" && state.pendingCombat.bombardRetreat
            ? state.pendingCombat.bombardRetreat.side
            : side;

    const legal = listLegalActions(state, index);
    if (legal.length === 0) {
      throw new Error(`No legal actions in phase ${state.phase} turn ${state.turn}`);
    }

    const policy = decidingSide === "french" ? frenchPolicy : alliedPolicy;
    const action = policy.chooseAction(state, legal, index, decidingSide);
    applyActionMutating(state, action, index);
    actionsTaken++;
  }

  if (state.phase !== "game_over") {
    throw new Error(`Game exceeded ${maxActions} actions (turn ${state.turn}, phase ${state.phase})`);
  }

  const breakdown = computeVictoryBreakdown(state, index);
  const frenchParentsDemoralized = Object.values(state.parents).filter(
    (p) => index.parentDefById.get(p.id)!.side === "french" && p.demoralized
  ).length;
  const alliedParentsDemoralized = Object.values(state.parents).filter(
    (p) => index.parentDefById.get(p.id)!.side === "allied" && p.demoralized
  ).length;

  let frenchIsolatedEvents = 0;
  let alliedIsolatedEvents = 0;
  for (const ev of state.events) {
    if (ev.type === "ISOLATION_STRAIN") {
      const count = Array.isArray(ev.detail["parentIds"]) ? ev.detail["parentIds"].length : 0;
      if (ev.detail["side"] === "french") frenchIsolatedEvents += count;
      else alliedIsolatedEvents += count;
    }
  }

  return {
    seed,
    frenchPolicyId: frenchPolicy.id,
    alliedPolicyId: alliedPolicy.id,
    rulesPackVersion: state.rulesPackVersion,
    rulesHash: state.rulesHash,
    turnsPlayed: state.turn,
    actionsTaken,
    winner: state.winner!,
    outcome: state.outcome!,
    frenchVp: breakdown.frenchVp,
    alliedVp: breakdown.alliedVp,
    netVp: breakdown.netVp,
    breakdown,
    frenchParentsDemoralized,
    alliedParentsDemoralized,
    frenchIsolatedEvents,
    alliedIsolatedEvents,
    wallMs: performance.now() - t0,
  };
}

export function summarizeBatch(
  results: MatchResult[],
  index: ScenarioIndex
): BatchSummary {
  const n = results.length;
  const frenchWins = results.filter((r) => r.winner === "french").length;
  const alliedWins = results.filter((r) => r.winner === "allied").length;
  const draws = results.filter((r) => r.winner === "draw").length;
  const frenchDecisive = results.filter((r) => r.outcome === "french_decisive").length;
  const frenchTactical = results.filter((r) => r.outcome === "french_tactical").length;
  const alliedStrategic = results.filter((r) => r.outcome === "allied_strategic").length;

  const meanNetVp = results.reduce((s, r) => s + r.netVp, 0) / Math.max(1, n);
  const variance =
    results.reduce((s, r) => s + (r.netVp - meanNetVp) ** 2, 0) / Math.max(1, n);

  return {
    frenchPolicyId: results[0]?.frenchPolicyId ?? "unknown",
    alliedPolicyId: results[0]?.alliedPolicyId ?? "unknown",
    rulesPackVersion: index.pack.rulesPackVersion,
    rulesHash: index.pack.rulesHash,
    games: n,
    frenchWins,
    alliedWins,
    draws,
    frenchDecisive,
    frenchTactical,
    alliedStrategic,
    frenchWinRate: wilson95(frenchWins, n),
    alliedWinRate: wilson95(alliedWins, n),
    meanNetVp,
    stdNetVp: Math.sqrt(variance),
    meanFrenchDemorParents:
      results.reduce((s, r) => s + r.frenchParentsDemoralized, 0) / Math.max(1, n),
    meanAlliedDemorParents:
      results.reduce((s, r) => s + r.alliedParentsDemoralized, 0) / Math.max(1, n),
    meanPocketedAlliedCs:
      results.reduce((s, r) => s + r.breakdown.pocketedAlliedCs, 0) / Math.max(1, n),
    meanWestBankAlliedInfCs:
      results.reduce((s, r) => s + r.breakdown.westBankAlliedInfCs, 0) / Math.max(1, n),
    meanWallMs: results.reduce((s, r) => s + r.wallMs, 0) / Math.max(1, n),
    results,
  };
}

export function runBatch(
  frenchPolicyFactory: () => SimPolicy,
  alliedPolicyFactory: () => SimPolicy,
  seeds: readonly number[],
  index: ScenarioIndex
): BatchSummary {
  const results: MatchResult[] = [];
  for (const seed of seeds) {
    results.push(playGame(frenchPolicyFactory(), alliedPolicyFactory(), seed, index));
  }
  return summarizeBatch(results, index);
}
