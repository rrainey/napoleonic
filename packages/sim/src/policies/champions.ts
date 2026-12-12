import championsData from "./promoted-champions.json" with { type: "json" };
import lignyChampionsData from "./promoted-ligny-champions.json" with { type: "json" };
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

/** Frozen Phase 07 Neural Champions (evolved on austerlitz-v1.3) preserved as permanent archive benchmarks. */
export const PHASE07_FRENCH_WEIGHTS: SearchEvalWeights = {
  vpWeight: 2.8316,
  csBalanceWeight: 0.9348,
  strainWeight: 0.7896,
  objectiveWeight: 1.1769,
  concentrationWeight: 3.4624,
  elevationWeight: 1.1648,
  terrainWeight: 0.53,
  operationalThrustWeight: 1.311,
  badOddsPenalty: 0.8434,
  optionalCombatThreshold: 0.0833,
  topKCombat: 8,
  cordonWeight: 2.0023,
  bridgeDefenseWeight: 1.3288,
  cohesionProtectWeight: 1.2171,
  threatAvoidWeight: 1.4097,
  retreatCutWeight: 0.5997,
  flankGuardWeight: 0.6102,
  combinedArmsGateWeight: 0.4007,
  moveEvalWeight: 0.3645,
  jointPlanWeight: 1.1097,
  combatOrderWeight: 0.7949,
  objGuardWeight: 1.5431,
  counterReplyWeight: 0.9931,
  voluntaryOddsWeight: 0.3029,
  endgameTempoWeight: 0.8238,
  valueNetWeight: 0.7792,
};

export const PHASE07_ALLIED_WEIGHTS: SearchEvalWeights = {
  vpWeight: 1.779,
  csBalanceWeight: 0.6483,
  strainWeight: 0.8344,
  objectiveWeight: 0.8348,
  concentrationWeight: 1.2955,
  elevationWeight: 1.2315,
  terrainWeight: 0.6202,
  operationalThrustWeight: 1.6172,
  badOddsPenalty: 1.0518,
  optionalCombatThreshold: 0.1491,
  topKCombat: 8,
  cordonWeight: 1.6051,
  bridgeDefenseWeight: 1.8444,
  cohesionProtectWeight: 0.6137,
  threatAvoidWeight: 0.9491,
  retreatCutWeight: 2.0563,
  flankGuardWeight: 1.2539,
  combinedArmsGateWeight: 0.1216,
  moveEvalWeight: 0.2546,
  jointPlanWeight: 1.1589,
  combatOrderWeight: 0.9846,
  objGuardWeight: 1.0525,
  counterReplyWeight: 0.6408,
  voluntaryOddsWeight: 0.4497,
  endgameTempoWeight: 0.7128,
  valueNetWeight: 0.6795,
};

/** Frozen Phase 08 Neural v2 Champions (evolved on austerlitz-v1.4) preserved as permanent archive benchmarks. */
export const PHASE08_FRENCH_WEIGHTS: SearchEvalWeights = {
  vpWeight: 2.4346,
  csBalanceWeight: 0.6039,
  strainWeight: 0.688,
  objectiveWeight: 1.1423,
  concentrationWeight: 3.4201,
  elevationWeight: 1.1648,
  terrainWeight: 0.5782,
  operationalThrustWeight: 1.0657,
  badOddsPenalty: 0.665,
  optionalCombatThreshold: 0.0833,
  topKCombat: 8,
  cordonWeight: 1.823,
  bridgeDefenseWeight: 1.3288,
  cohesionProtectWeight: 1.2667,
  threatAvoidWeight: 1.2398,
  retreatCutWeight: 0.5997,
  flankGuardWeight: 0.5136,
  combinedArmsGateWeight: 0.438,
  moveEvalWeight: 0.4039,
  jointPlanWeight: 1.2348,
  combatOrderWeight: 0.6052,
  objGuardWeight: 1.3062,
  counterReplyWeight: 0.9582,
  voluntaryOddsWeight: 0.2686,
  endgameTempoWeight: 0.9078,
  valueNetWeight: 0,
  valueNetV8Weight: 1.4471,
  unitRefineWeight: 0,
};

export const PHASE08_ALLIED_WEIGHTS: SearchEvalWeights = {
  vpWeight: 2.349,
  csBalanceWeight: 0.6517,
  strainWeight: 0.8662,
  objectiveWeight: 0.8129,
  concentrationWeight: 1.1857,
  elevationWeight: 1.2867,
  terrainWeight: 0.7421,
  operationalThrustWeight: 1.9494,
  badOddsPenalty: 1.1173,
  optionalCombatThreshold: 0.1496,
  topKCombat: 8,
  cordonWeight: 1.8196,
  bridgeDefenseWeight: 1.5515,
  cohesionProtectWeight: 0.7062,
  threatAvoidWeight: 0.5309,
  retreatCutWeight: 2.1713,
  flankGuardWeight: 1.4932,
  combinedArmsGateWeight: 0.0869,
  moveEvalWeight: 0.2391,
  jointPlanWeight: 1.4428,
  combatOrderWeight: 0.7928,
  objGuardWeight: 1.0031,
  counterReplyWeight: 0.6042,
  voluntaryOddsWeight: 0.4678,
  endgameTempoWeight: 0.5694,
  valueNetWeight: 0,
  valueNetV8Weight: 1.5462,
  unitRefineWeight: 0,
};

/** Frozen Phase 09 Neural v3 + Full-Turn Opponent-Reply Champions (evolved on austerlitz-v1.4). */
export const PHASE09_FRENCH_WEIGHTS: SearchEvalWeights = {
  vpWeight: 2.4346,
  csBalanceWeight: 0.5521,
  strainWeight: 0.5401,
  objectiveWeight: 0.894,
  concentrationWeight: 3.4201,
  elevationWeight: 1.1648,
  terrainWeight: 0.535,
  operationalThrustWeight: 1.2336,
  badOddsPenalty: 0.665,
  optionalCombatThreshold: 0.1002,
  topKCombat: 8,
  cordonWeight: 1.823,
  bridgeDefenseWeight: 1.3288,
  cohesionProtectWeight: 1.388,
  threatAvoidWeight: 1.1493,
  retreatCutWeight: 0.4842,
  flankGuardWeight: 0.5136,
  combinedArmsGateWeight: 0.438,
  moveEvalWeight: 0.3688,
  jointPlanWeight: 1.2348,
  combatOrderWeight: 0.6052,
  objGuardWeight: 1.3062,
  counterReplyWeight: 1.1708,
  voluntaryOddsWeight: 0.2979,
  endgameTempoWeight: 1.1254,
  valueNetWeight: 0,
  valueNetV8Weight: 0,
  unitRefineWeight: 0,
  valueNetV9Weight: 1.7419,
  oppReplyWeight: 0.75,
};

export const PHASE09_ALLIED_WEIGHTS: SearchEvalWeights = {
  vpWeight: 2.164,
  csBalanceWeight: 0.6972,
  strainWeight: 0.8662,
  objectiveWeight: 0.6885,
  concentrationWeight: 1.0042,
  elevationWeight: 1.2867,
  terrainWeight: 0.8986,
  operationalThrustWeight: 2.2413,
  badOddsPenalty: 1.0356,
  optionalCombatThreshold: 0.1156,
  topKCombat: 8,
  cordonWeight: 1.6911,
  bridgeDefenseWeight: 1.7414,
  cohesionProtectWeight: 0.6243,
  threatAvoidWeight: 0.6112,
  retreatCutWeight: 2.0663,
  flankGuardWeight: 1.5599,
  combinedArmsGateWeight: 0.0751,
  moveEvalWeight: 0.2334,
  jointPlanWeight: 1.4818,
  combatOrderWeight: 0.8093,
  objGuardWeight: 1.0225,
  counterReplyWeight: 0.6049,
  voluntaryOddsWeight: 0.5369,
  endgameTempoWeight: 0.5685,
  valueNetWeight: 0,
  valueNetV8Weight: 0,
  unitRefineWeight: 0,
  valueNetV9Weight: 1.6004,
  oppReplyWeight: 0.2515,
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

export const PROMOTED_LIGNY_CHAMPIONS: PromotedChampionManifest =
  lignyChampionsData as PromotedChampionManifest;

export function createPromotedLignyFrenchChampion(): SimPolicy {
  return createExpectimaxPolicy(
    PROMOTED_LIGNY_CHAMPIONS.french.id,
    `${PROMOTED_LIGNY_CHAMPIONS.phase} FR Champion (${PROMOTED_LIGNY_CHAMPIONS.french.id})`,
    PROMOTED_LIGNY_CHAMPIONS.french.weights
  );
}

export function createPromotedLignyAlliedChampion(): SimPolicy {
  return createExpectimaxPolicy(
    PROMOTED_LIGNY_CHAMPIONS.allied.id,
    `${PROMOTED_LIGNY_CHAMPIONS.phase} PR Champion (${PROMOTED_LIGNY_CHAMPIONS.allied.id})`,
    PROMOTED_LIGNY_CHAMPIONS.allied.weights
  );
}
