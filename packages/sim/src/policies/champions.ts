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

/** Frozen Phase 05b Champions (evolved on austerlitz-v1.3) preserved as permanent archive benchmarks. */
export const PHASE05B_FRENCH_WEIGHTS: SearchEvalWeights = {
  vpWeight: 2.2243,
  csBalanceWeight: 0.766,
  strainWeight: 0.743,
  objectiveWeight: 1.0841,
  concentrationWeight: 1.8817,
  elevationWeight: 1.081,
  terrainWeight: 0.6453,
  operationalThrustWeight: 1.3307,
  badOddsPenalty: 1.144,
  optionalCombatThreshold: 0.125,
  topKCombat: 8,
  cordonWeight: 1.5518,
  bridgeDefenseWeight: 1.4803,
  cohesionProtectWeight: 1.1194,
  threatAvoidWeight: 1.6183,
  retreatCutWeight: 0.9022,
  flankGuardWeight: 0.8526,
  combinedArmsGateWeight: 0.3287,
  moveEvalWeight: 0.4217,
  jointPlanWeight: 0.7536,
  combatOrderWeight: 0.9323,
  objGuardWeight: 1.365,
};

export const PHASE05B_ALLIED_WEIGHTS: SearchEvalWeights = {
  vpWeight: 1.5105,
  csBalanceWeight: 0.6928,
  strainWeight: 0.7552,
  objectiveWeight: 0.9521,
  concentrationWeight: 1.3345,
  elevationWeight: 1.1013,
  terrainWeight: 0.6407,
  operationalThrustWeight: 1.9539,
  badOddsPenalty: 1.7315,
  optionalCombatThreshold: 0.1258,
  topKCombat: 8,
  cordonWeight: 1.7213,
  bridgeDefenseWeight: 1.0725,
  cohesionProtectWeight: 0.6743,
  threatAvoidWeight: 1.0475,
  retreatCutWeight: 2.3275,
  flankGuardWeight: 0.906,
  combinedArmsGateWeight: 0.1377,
  moveEvalWeight: 0.355,
  jointPlanWeight: 1.0431,
  combatOrderWeight: 1.1259,
  objGuardWeight: 1.0973,
};

export function createPhase05bFrenchChampion(): SimPolicy {
  return createExpectimaxPolicy(
    "fr-p5b-g5-c13",
    "Phase 05b FR Champion (fr-p5b-g5-c13)",
    PHASE05B_FRENCH_WEIGHTS
  );
}

export function createPhase05bAlliedChampion(): SimPolicy {
  return createExpectimaxPolicy(
    "al-p5b-g6-c2",
    "Phase 05b AL Champion (al-p5b-g6-c2)",
    PHASE05B_ALLIED_WEIGHTS
  );
}

/** Frozen Phase 06 Champions (evolved on austerlitz-v1.3) preserved as permanent archive benchmarks. */
export const PHASE06_FRENCH_WEIGHTS: SearchEvalWeights = {
  vpWeight: 2.5977,
  csBalanceWeight: 0.8981,
  strainWeight: 0.8662,
  objectiveWeight: 1.1769,
  concentrationWeight: 2.7545,
  elevationWeight: 1.1648,
  terrainWeight: 0.6203,
  operationalThrustWeight: 1.2799,
  badOddsPenalty: 0.8284,
  optionalCombatThreshold: 0.0803,
  topKCombat: 8,
  cordonWeight: 1.7729,
  bridgeDefenseWeight: 1.3038,
  cohesionProtectWeight: 1.566,
  threatAvoidWeight: 1.5528,
  retreatCutWeight: 0.6918,
  flankGuardWeight: 0.6268,
  combinedArmsGateWeight: 0.3648,
  moveEvalWeight: 0.3423,
  jointPlanWeight: 1.0759,
  combatOrderWeight: 0.9323,
  objGuardWeight: 1.6186,
  counterReplyWeight: 0.9931,
  voluntaryOddsWeight: 0.4243,
  endgameTempoWeight: 0.8,
};

export const PHASE06_ALLIED_WEIGHTS: SearchEvalWeights = {
  vpWeight: 1.5895,
  csBalanceWeight: 0.6402,
  strainWeight: 0.8786,
  objectiveWeight: 0.9521,
  concentrationWeight: 1.4111,
  elevationWeight: 1.1013,
  terrainWeight: 0.5598,
  operationalThrustWeight: 1.6172,
  badOddsPenalty: 1.0729,
  optionalCombatThreshold: 0.1443,
  topKCombat: 8,
  cordonWeight: 1.3068,
  bridgeDefenseWeight: 1.3806,
  cohesionProtectWeight: 0.6044,
  threatAvoidWeight: 1.0475,
  retreatCutWeight: 2.0563,
  flankGuardWeight: 1.1691,
  combinedArmsGateWeight: 0.1253,
  moveEvalWeight: 0.3323,
  jointPlanWeight: 1.1447,
  combatOrderWeight: 1.009,
  objGuardWeight: 1.1118,
  counterReplyWeight: 0.8549,
  voluntaryOddsWeight: 0.4322,
  endgameTempoWeight: 0.7774,
};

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
