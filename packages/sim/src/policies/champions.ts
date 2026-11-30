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

/** Frozen Phase 02 Champions (austerlitz-v1.1) preserved as permanent archive benchmarks. */
export const PHASE02_FRENCH_WEIGHTS: SearchEvalWeights = {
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
  cordonWeight: 1.65,
  bridgeDefenseWeight: 1.55,
  cohesionProtectWeight: 1.1,
};

export const PHASE02_ALLIED_WEIGHTS: SearchEvalWeights = {
  vpWeight: 1.6,
  csBalanceWeight: 0.95,
  strainWeight: 0.647,
  objectiveWeight: 1.5834,
  concentrationWeight: 1.25,
  elevationWeight: 1.1008,
  terrainWeight: 0.85,
  operationalThrustWeight: 1.6073,
  badOddsPenalty: 1.1868,
  optionalCombatThreshold: 0.2207,
  topKCombat: 6,
  cordonWeight: 1.3005,
  bridgeDefenseWeight: 1.2,
  cohesionProtectWeight: 1.1,
};

export function createPhase02FrenchChampion(): SimPolicy {
  return createExpectimaxPolicy(
    "fr-p2-expectimax-v2",
    "Phase 02 FR Champion (fr-gen0-expectimax-v2)",
    PHASE02_FRENCH_WEIGHTS
  );
}

export function createPhase02AlliedChampion(): SimPolicy {
  return createExpectimaxPolicy(
    "al-p2-al-gen1-c1",
    "Phase 02 AL Champion (al-gen1-c1)",
    PHASE02_ALLIED_WEIGHTS
  );
}

/** Frozen Phase 03 Champions (evolved on austerlitz-v1.1) preserved as permanent archive benchmarks. */
export const PHASE03_FRENCH_WEIGHTS: SearchEvalWeights = {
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
  moveEvalWeight: 0,
};

export const PHASE03_ALLIED_WEIGHTS: SearchEvalWeights = {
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
  moveEvalWeight: 0,
};

export function createPhase03FrenchChampion(): SimPolicy {
  return createExpectimaxPolicy(
    "fr-p3-fr-p3c-g7-c7",
    "Phase 03 FR Champion (fr-p3c-g7-c7)",
    PHASE03_FRENCH_WEIGHTS
  );
}

export function createPhase03AlliedChampion(): SimPolicy {
  return createExpectimaxPolicy(
    "al-p3-al-p3c-g8-c9",
    "Phase 03 AL Champion (al-p3c-g8-c9)",
    PHASE03_ALLIED_WEIGHTS
  );
}

/** Frozen Phase 04 Champions (evolved on austerlitz-v1.2) preserved as permanent archive benchmarks. */
export const PHASE04_FRENCH_WEIGHTS: SearchEvalWeights = {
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

export const PHASE04_ALLIED_WEIGHTS: SearchEvalWeights = {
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
  topKCombat: 6,
  cordonWeight: 1.494,
  bridgeDefenseWeight: 1.2835,
  cohesionProtectWeight: 0.9646,
  threatAvoidWeight: 0.7757,
  retreatCutWeight: 2.0464,
  flankGuardWeight: 0.8184,
  combinedArmsGateWeight: 0.1996,
  moveEvalWeight: 0.355,
};

export function createPhase04FrenchChampion(): SimPolicy {
  return createExpectimaxPolicy(
    "fr-p4-gen0-expectimax-v4",
    "Phase 04 FR Champion (fr-p4-gen0-expectimax-v4)",
    PHASE04_FRENCH_WEIGHTS
  );
}

export function createPhase04AlliedChampion(): SimPolicy {
  return createExpectimaxPolicy(
    "al-p4-g1-c12",
    "Phase 04 AL Champion (al-p4-g1-c12)",
    PHASE04_ALLIED_WEIGHTS
  );
}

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
