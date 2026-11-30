import type { MatchResult } from "../types";
import type { SearchEvalWeights } from "../policies/expectimax-search";
import type { TacticalWeights } from "../policies/tactical-v0";

export type PolicySpec =
  | { kind: "random-legal"; seed: number }
  | { kind: "greedy-ev" }
  | { kind: "tactical-v0"; id: string; name: string; weights: TacticalWeights }
  | { kind: "expectimax"; id: string; name: string; weights: SearchEvalWeights };

export interface ParallelGameJob {
  seed: number;
  french: PolicySpec;
  allied: PolicySpec;
  maxActions?: number;
}

export interface WorkerRequest {
  jobId: number;
  job: ParallelGameJob;
}

export interface WorkerResponse {
  jobId: number;
  result?: MatchResult;
  error?: string;
}
