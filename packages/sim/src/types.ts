import type {
  Action,
  GameState,
  OutcomeTier,
  ScenarioIndex,
  Side,
  VictoryBreakdown,
} from "@napoleonic/engine";

export interface SimPolicy {
  readonly id: string;
  readonly name: string;
  chooseAction(
    state: GameState,
    legalActions: readonly Action[],
    index: ScenarioIndex,
    side: Side
  ): Action;
}

export interface MatchResult {
  seed: number;
  frenchPolicyId: string;
  alliedPolicyId: string;
  rulesPackVersion: string;
  rulesHash: string;
  turnsPlayed: number;
  actionsTaken: number;
  winner: Side | "draw";
  outcome: OutcomeTier;
  frenchVp: number;
  alliedVp: number;
  netVp: number;
  breakdown: VictoryBreakdown;
  frenchParentsDemoralized: number;
  alliedParentsDemoralized: number;
  frenchIsolatedEvents: number;
  alliedIsolatedEvents: number;
  wallMs: number;
}

export interface WilsonInterval {
  rate: number;
  low: number;
  high: number;
}

export interface BatchSummary {
  frenchPolicyId: string;
  alliedPolicyId: string;
  rulesPackVersion: string;
  rulesHash: string;
  games: number;
  frenchWins: number;
  alliedWins: number;
  draws: number;
  frenchDecisive: number;
  frenchTactical: number;
  alliedStrategic: number;
  frenchWinRate: WilsonInterval;
  alliedWinRate: WilsonInterval;
  meanNetVp: number;
  stdNetVp: number;
  meanFrenchDemorParents: number;
  meanAlliedDemorParents: number;
  meanPocketedAlliedCs: number;
  meanWestBankAlliedInfCs: number;
  meanWallMs: number;
  results: MatchResult[];
}
