import championsData from "./promoted-champions.json" with { type: "json" };
import {
  createExpectimaxPolicy,
  type SearchEvalWeights,
} from "./expectimax-search";
import type { SimPolicy } from "../types";

export interface PromotedChampionManifest {
  phase: string;
  rulesPackVersion: string;
  rulesHash: string;
  updatedAt: string;
  french: {
    id: string;
    generation: number;
    weights: SearchEvalWeights;
  };
  allied: {
    id: string;
    generation: number;
    weights: SearchEvalWeights;
  };
}

export const PROMOTED_CHAMPIONS: PromotedChampionManifest =
  championsData as PromotedChampionManifest;

export function createPromotedFrenchChampion(): SimPolicy {
  return createExpectimaxPolicy(
    PROMOTED_CHAMPIONS.french.id,
    `${PROMOTED_CHAMPIONS.phase} FR Champion (${PROMOTED_CHAMPIONS.french.id})`,
    PROMOTED_CHAMPIONS.french.weights
  );
}

export function createPromotedAlliedChampion(): SimPolicy {
  return createExpectimaxPolicy(
    PROMOTED_CHAMPIONS.allied.id,
    `${PROMOTED_CHAMPIONS.phase} AL Champion (${PROMOTED_CHAMPIONS.allied.id})`,
    PROMOTED_CHAMPIONS.allied.weights
  );
}
