/**
 * Learned Residual Neural Value Network (48 -> 64 ReLU -> 32 ReLU -> 1 tanh)
 * trained on RTX 5090 CUDA over 200,000+ self-play & archive board states.
 *
 * Exact IEEE-754 bit-for-bit mirror of `packages/native-sim/include/value_net.hpp`.
 * Zero external dependencies — runs identically in Node and Next.js browser UI.
 */

import {
  ELEVATION_RANK,
  canArtilleryBombardHex,
  computeVictoryBreakdown,
  computeZocSet,
  hexCol,
  hexDistance,
  hexRow,
  isDefenseDoubledTerrain,
} from "@napoleonic/engine";
import type { GameState, HexId, ScenarioIndex } from "@napoleonic/engine";
import valueNetJson from "./value-net-v7.json" with { type: "json" };
import valueNetV8Json from "./value-net-v8.json" with { type: "json" };
import valueNetV9Json from "./value-net-v9.json" with { type: "json" };
import valueNetLignyP2Json from "./value-net-ligny-p2.json" with { type: "json" };
import valueNetLignyP3Json from "./value-net-ligny-p3.json" with { type: "json" };

export const VALUE_NET_IN = 48;
export const VALUE_NET_H1 = 64;
export const VALUE_NET_H2 = 32;

export const VALUE_NET_V2_IN = 64;
export const VALUE_NET_V2_H1 = 128;
export const VALUE_NET_V2_H2 = 64;

export interface ValueNetArtifact {
  version: string;
  architecture: number[];
  trainSamples: number;
  valSamples: number;
  bestEpoch: number;
  valMse: number;
  valR2: number;
  valAcc: number;
  w1: number[];
  b1: number[];
  w2: number[];
  b2: number[];
  w3: number[];
  b3: number;
}

export const VALUE_NET_V7: ValueNetArtifact = valueNetJson as ValueNetArtifact;
export const VALUE_NET_V8: ValueNetArtifact = valueNetV8Json as ValueNetArtifact;
export const VALUE_NET_V9: ValueNetArtifact = valueNetV9Json as ValueNetArtifact;
export const VALUE_NET_LIGNY_P2: ValueNetArtifact = valueNetLignyP2Json as ValueNetArtifact;
export const VALUE_NET_LIGNY_P3: ValueNetArtifact = valueNetLignyP3Json as ValueNetArtifact;

const PRATZEN_AUGEZD_CORDON: readonly HexId[] = [
  1520, 1521, 1422, 1423, 1424, 1425, 1426, 1427,
];

/**
 * Extracts 48 normalized, scenario-general board-state features (French perspective).
 * Exact mirror of `extractValueNetFeatures` in `packages/native-sim/include/value_net.hpp`.
 */
export function extractValueNetFeatures(
  state: GameState,
  index: ScenarioIndex
): Float64Array {
  const out = new Float64Array(VALUE_NET_IN);
  const vc = computeVictoryBreakdown(state, index, { includePocketCheck: false });
  const obj = index.pack.objectives;

  // 1. Turn & Phase (4)
  out[0] = state.turn / 10.0;
  out[1] = state.turn >= 6 ? (state.turn - 5) / 5.0 : 0.0;
  out[2] =
    state.phase === "french_movement" || state.phase === "french_combat" ? 1.0 : -1.0;
  out[3] =
    state.phase === "french_combat" || state.phase === "allied_combat" ? 1.0 : 0.0;

  // 2. Live VP & Objective Control (12)
  out[4] = Math.tanh(vc.netVp / 40.0);
  out[5] = vc.frenchVp / 80.0;
  out[6] = vc.alliedVp / 80.0;

  if (index.pack.scoring) {
    const ohexes = index.pack.scoring.objectiveHexes;
    for (let s = 0; s < 7; s++) {
      const hx = ohexes[s]?.hex;
      out[7 + s] = hx !== undefined && state.objectiveControl[hx] === "french" ? 1.0 : -1.0;
    }
  } else {
    const objHexes = [
      obj.pratzenVillageHex,
      obj.pratzenSummitHex,
      obj.santonHex,
      obj.schlapanitzHex,
      obj.zuranHex,
      obj.blasowitzHex,
      obj.holubitzHex,
    ];
    for (let s = 0; s < 7; s++) {
      out[7 + s] = state.objectiveControl[objHexes[s]!] === "french" ? 1.0 : -1.0;
    }
  }
  out[14] = vc.brunnRoadCut ? 1.0 : 0.0;
  const isoNorm = (state.alliedParentIsolations ?? 0) / 6.0;
  out[15] = isoNorm < 1.0 ? isoNorm : 1.0;

  // 3. Force Balance, Spatial Sectors & Cordon (single pass over units)
  let frSurv = 0,
    alSurv = 0;
  let frInf = 0,
    alInf = 0,
    frCav = 0,
    alCav = 0,
    frArty = 0,
    alArty = 0;
  let frArtyCrest = 0,
    alArtyCrest = 0;
  let frWest = 0;
  let frNorth = 0,
    alNorth = 0,
    frCenter = 0,
    alCenter = 0,
    frSouth = 0,
    alSouth = 0;
  let frPratzenProx = 0,
    alPratzenProx = 0;
  let frElev = 0,
    alElev = 0;
  let frDefTer = 0,
    alDefTer = 0;

  let trappedSouthCs = 0;
  const frHexes = new Set<HexId>();
  const alRoadHexes = new Set<HexId>();
  const frZoc = new Set<HexId>();

  for (const u of state.units) {
    if (u.eliminated) continue;
    const d = index.unitDefById.get(u.id)!;
    const cs = d.combatStrength;
    if (d.side === "french") {
      frSurv += cs;
      if (d.type === "infantry") frInf += cs;
      else if (d.type === "cavalry") frCav += cs;
      else frArty += cs;
    } else {
      alSurv += cs;
      if (d.type === "infantry") alInf += cs;
      else if (d.type === "cavalry") alCav += cs;
      else alArty += cs;
    }

    if (u.offMap || u.hex === null) continue;
    const h = u.hex;
    const hDef = index.hexById.get(h)!;
    const col = hexCol(h);
    const row = hexRow(h);
    const el = ELEVATION_RANK[hDef.elevation];
    const defD = isDefenseDoubledTerrain(hDef.terrain);
    const d1 = hexDistance(h, obj.pratzenVillageHex);
    const d2 = hexDistance(h, obj.pratzenSummitHex);
    const dPr = d1 < d2 ? d1 : d2;

    if (d.side === "french") {
      frHexes.add(h);
      const nbs = index.neighborsById.get(h);
      if (nbs) {
        for (const nb of nbs) {
          if (!index.isImpassableStreamEdge(h, nb)) frZoc.add(nb);
        }
      }
      if (d.type === "artillery" && hDef.elevation === "crest") frArtyCrest += cs;
      if (index.westBankGoldbachSet.has(h)) frWest += cs;
      if (row <= 11) frNorth += cs;
      else if (row <= 21) frCenter += cs;
      else frSouth += cs;
      if (dPr <= 4) frPratzenProx += cs;
      frElev += cs * el;
      if (defD) frDefTer += cs;
    } else {
      if ((col <= 14 && row >= 21) || index.westBankGoldbachSet.has(h)) {
        trappedSouthCs += cs;
      }
      if ((hDef.roadNeighbors?.length ?? 0) > 0) alRoadHexes.add(h);
      if (d.type === "artillery" && hDef.elevation === "crest") alArtyCrest += cs;
      if (row <= 11) alNorth += cs;
      else if (row <= 21) alCenter += cs;
      else alSouth += cs;
      if (dPr <= 4) alPratzenProx += cs;
      alElev += cs * el;
      if (defD) alDefTer += cs;
    }
  }

  out[16] = frSurv / 100.0;
  out[17] = alSurv / 100.0;
  out[18] = (frSurv - alSurv) / 40.0;
  out[19] = frInf / 80.0;
  out[20] = alInf / 80.0;
  out[21] = frCav / 30.0;
  out[22] = alCav / 30.0;
  out[23] = frArty / 20.0;
  out[24] = alArty / 20.0;
  out[25] = (frArtyCrest - alArtyCrest) / 15.0;

  // 4. Parent Cohesion, Demoralization & Guard Integrity (10)
  let frDem = 0,
    alDem = 0,
    frShat = 0,
    alShat = 0;
  let frNear = 0,
    alNear = 0;
  let frStrainW = 0.0,
    alStrainW = 0.0;
  let frGuardHealth = 1.0,
    alGuardHealth = 1.0;

  for (const pd of index.pack.parents) {
    const ps = state.parents[pd.id]!;
    const thresh = pd.cohesionThreshold > 1 ? pd.cohesionThreshold : 1.0;
    const r = ps.strain / thresh;
    const rCap = r < 1.2 ? r : 1.2;

    if (pd.side === "french") {
      if (ps.demoralized) frDem++;
      if (ps.shattered) frShat++;
      if (!ps.demoralized && ps.strain >= pd.cohesionThreshold - 2) frNear++;
      frStrainW += rCap * pd.demoralizeVp;
      if (pd.tier === "guard") {
        if (ps.shattered) frGuardHealth = -1.0;
        else if (ps.demoralized) frGuardHealth = 0.25;
        else {
          const h = 1.0 - r * 0.65;
          frGuardHealth = h > 0.35 ? h : 0.35;
        }
      }
    } else {
      if (ps.demoralized) alDem++;
      if (ps.shattered) alShat++;
      if (!ps.demoralized && ps.strain >= pd.cohesionThreshold - 2) alNear++;
      alStrainW += rCap * pd.demoralizeVp;
      if (pd.tier === "guard") {
        if (ps.shattered) alGuardHealth = -1.0;
        else if (ps.demoralized) alGuardHealth = 0.25;
        else {
          const h = 1.0 - r * 0.65;
          alGuardHealth = h > 0.35 ? h : 0.35;
        }
      }
    }
  }

  out[26] = frDem / 8.0;
  out[27] = alDem / 8.0;
  out[28] = frShat / 8.0;
  out[29] = alShat / 8.0;
  out[30] = frStrainW / 60.0;
  out[31] = alStrainW / 60.0;
  out[32] = frNear / 4.0;
  out[33] = alNear / 4.0;
  out[34] = frGuardHealth;
  out[35] = alGuardHealth;

  // 5. Spatial & Operational Features (12)
  let sealedRows = 0;
  if (!index.pack.scoring && trappedSouthCs > 0) {
    for (const ch of PRATZEN_AUGEZD_CORDON) {
      if (frHexes.has(ch) || (frZoc.has(ch) && !alRoadHexes.has(ch))) sealedRows++;
    }
  }

  out[36] = vc.westBankAlliedInfCs / 25.0;
  out[37] = frWest / 25.0;
  out[38] = (frNorth - alNorth) / 30.0;
  out[39] = (frCenter - alCenter) / 30.0;
  out[40] = (frSouth - alSouth) / 30.0;
  out[41] = frPratzenProx / 50.0;
  out[42] = alPratzenProx / 50.0;
  out[43] = frElev / 40.0;
  out[44] = alElev / 40.0;
  if (index.pack.scoring && index.pack.scoring.objectiveHexes.length >= 9) {
    out[45] = state.objectiveControl[index.pack.scoring.objectiveHexes[7]!.hex] === "french" ? 1.0 : -1.0;
    out[46] = state.objectiveControl[index.pack.scoring.objectiveHexes[8]!.hex] === "french" ? 1.0 : -1.0;
  } else {
    out[45] = sealedRows / 8.0;
    const trCap = trappedSouthCs / 36.0;
    out[46] = trCap < 1.0 ? trCap : 1.0;
  }
  out[47] = (frDefTer - alDefTer) / 30.0;

  return out;
}

/**
 * Forward pass of 48 -> 64 (ReLU) -> 32 (ReLU) -> 1 (tanh) value network.
 * Returns scalar in [-1, +1] from French perspective.
 */
export function evalValueNet(
  x: Float64Array,
  net: ValueNetArtifact = VALUE_NET_V7
): number {
  const { w1, b1, w2, b2, w3, b3 } = net;
  const h1 = new Float64Array(VALUE_NET_H1);
  for (let i = 0; i < VALUE_NET_H1; i++) {
    let s = b1[i]!;
    const rowOff = i * VALUE_NET_IN;
    for (let j = 0; j < VALUE_NET_IN; j++) {
      s += w1[rowOff + j]! * x[j]!;
    }
    h1[i] = s > 0.0 ? s : 0.0;
  }
  let out = b3;
  for (let i = 0; i < VALUE_NET_H2; i++) {
    let s = b2[i]!;
    const rowOff = i * VALUE_NET_H1;
    for (let j = 0; j < VALUE_NET_H1; j++) {
      s += w2[rowOff + j]! * h1[j]!;
    }
    if (s > 0.0) out += w3[i]! * s;
  }
  return Math.tanh(out);
}

/**
 * Extracts 64 normalized tactical & structural features (48 base + 16 tactical contact,
 * retreat-trap, objective-garrison, proximity, artillery-fire, and critical-strain features).
 * Exact bit-for-bit mirror of `extractValueNetV2Features` in `packages/native-sim/include/value_net.hpp`.
 */
export function extractValueNetV2Features(
  state: GameState,
  index: ScenarioIndex
): Float64Array {
  const base = extractValueNetFeatures(state, index);
  const out = new Float64Array(VALUE_NET_V2_IN);
  for (let i = 0; i < VALUE_NET_IN; i++) out[i] = base[i]!;

  const frOcc = new Set<HexId>();
  const alOcc = new Set<HexId>();
  for (const u of state.units) {
    if (u.eliminated || u.offMap || u.hex === null) continue;
    const d = index.unitDefById.get(u.id)!;
    if (d.side === "french") frOcc.add(u.hex);
    else alOcc.add(u.hex);
  }
  const frZoc = computeZocSet(state, index, "french");
  const alZoc = computeZocSet(state, index, "allied");

  let frInEzocCs = 0,
    alInEzocCs = 0;
  let frTrappedCs = 0,
    alTrappedCs = 0;
  let frOffMapCs = 0,
    frGuardPratzenCs = 0;
  let frObjGarrCs = 0,
    alObjGarrCs = 0;
  let frMinPr = 15,
    alMinPr = 15,
    alMinBrunn = 15,
    frMinNorth = 15;
  let frLiveArtyCs = 0,
    alLiveArtyCs = 0;

  const obj = index.pack.objectives;
  const pvHex = obj.pratzenVillageHex;
  const psHex = obj.pratzenSummitHex;
  const schHex = obj.schlapanitzHex;
  const zurHex = obj.zuranHex;
  const blaHex = obj.blasowitzHex;
  const holHex = obj.holubitzHex;

  for (const u of state.units) {
    if (u.eliminated) continue;
    const d = index.unitDefById.get(u.id)!;
    const cs = d.combatStrength;
    if (u.offMap || u.hex === null) {
      if (d.side === "french") frOffMapCs += cs;
      continue;
    }
    const h = u.hex;
    const enZoc = d.side === "french" ? alZoc : frZoc;

    const inEz = enZoc.has(h);
    if (inEz) {
      if (d.side === "french") frInEzocCs += cs;
      else alInEzocCs += cs;

      let hasEscape = false;
      const nbs = index.neighborsById.get(h);
      if (nbs) {
        for (const nb of nbs) {
          if (!index.canCrossEdge(h, nb, d.type)) continue;
          if (!enZoc.has(nb) && !frOcc.has(nb) && !alOcc.has(nb)) {
            hasEscape = true;
            break;
          }
        }
      }
      if (!hasEscape) {
        if (d.side === "french") frTrappedCs += cs;
        else alTrappedCs += cs;
      }
    }

    if (index.objectiveHexIds.has(h)) {
      if (d.side === "french") frObjGarrCs += cs;
      else alObjGarrCs += cs;
    }

    const d1 = hexDistance(h, pvHex);
    const d2 = hexDistance(h, psHex);
    const dPr = d1 < d2 ? d1 : d2;

    if (d.side === "french") {
      if (index.parentDefById.get(d.parentId)!.tier === "guard" && dPr <= 5) {
        frGuardPratzenCs += cs;
      }
      if (d.type !== "artillery") {
        if (dPr < frMinPr) frMinPr = dPr;
        const dn1 = hexDistance(h, blaHex);
        const dn2 = hexDistance(h, holHex);
        const dn = dn1 < dn2 ? dn1 : dn2;
        if (dn < frMinNorth) frMinNorth = dn;
      } else if (!inEz) {
        let hasTarget = false;
        for (const eu of state.units) {
          if (eu.eliminated || eu.offMap || eu.hex === null) continue;
          if (index.unitDefById.get(eu.id)!.side !== "allied") continue;
          if (canArtilleryBombardHex(h, eu.hex, alZoc, index)) {
            hasTarget = true;
            break;
          }
        }
        if (hasTarget) frLiveArtyCs += cs;
      }
    } else {
      if (d.type !== "artillery") {
        if (dPr < alMinPr) alMinPr = dPr;
        const db1 = hexDistance(h, schHex);
        const db2 = hexDistance(h, zurHex);
        const db = db1 < db2 ? db1 : db2;
        if (db < alMinBrunn) alMinBrunn = db;
      } else if (!inEz) {
        let hasTarget = false;
        for (const eu of state.units) {
          if (eu.eliminated || eu.offMap || eu.hex === null) continue;
          if (index.unitDefById.get(eu.id)!.side !== "french") continue;
          if (canArtilleryBombardHex(h, eu.hex, frZoc, index)) {
            hasTarget = true;
            break;
          }
        }
        if (hasTarget) alLiveArtyCs += cs;
      }
    }
  }

  let frCritVp = 0,
    alCritVp = 0;
  for (const pd of index.pack.parents) {
    const ps = state.parents[pd.id]!;
    if (!ps.demoralized && ps.strain >= pd.cohesionThreshold - 2) {
      if (pd.side === "french") frCritVp += pd.demoralizeVp;
      else alCritVp += pd.demoralizeVp;
    }
  }

  out[48] = frInEzocCs / 50.0;
  out[49] = alInEzocCs / 50.0;
  out[50] = frTrappedCs / 30.0;
  out[51] = alTrappedCs / 30.0;
  out[52] = frOffMapCs / 25.0;
  out[53] = frGuardPratzenCs / 25.0;
  out[54] = frObjGarrCs / 25.0;
  out[55] = alObjGarrCs / 25.0;
  out[56] = (15 - frMinPr) / 15.0;
  out[57] = (15 - alMinPr) / 15.0;
  out[58] = (15 - alMinBrunn) / 15.0;
  out[59] = (15 - frMinNorth) / 15.0;
  out[60] = frLiveArtyCs / 15.0;
  out[61] = alLiveArtyCs / 15.0;
  out[62] = frCritVp / 20.0;
  out[63] = alCritVp / 20.0;

  return out;
}

/**
 * Forward pass of 64 -> 128 (ReLU) -> 64 (ReLU) -> 1 (tanh) value network.
 * Returns scalar in [-1, +1] from French perspective.
 */
export function evalValueNetV2(
  x: Float64Array,
  net: ValueNetArtifact = VALUE_NET_V8
): number {
  const { w1, b1, w2, b2, w3, b3 } = net;
  const h1 = new Float64Array(VALUE_NET_V2_H1);
  for (let i = 0; i < VALUE_NET_V2_H1; i++) {
    let s = b1[i]!;
    const rowOff = i * VALUE_NET_V2_IN;
    for (let j = 0; j < VALUE_NET_V2_IN; j++) {
      s += w1[rowOff + j]! * x[j]!;
    }
    h1[i] = s > 0.0 ? s : 0.0;
  }
  let out = b3;
  for (let i = 0; i < VALUE_NET_V2_H2; i++) {
    let s = b2[i]!;
    const rowOff = i * VALUE_NET_V2_H1;
    for (let j = 0; j < VALUE_NET_V2_H1; j++) {
      s += w2[rowOff + j]! * h1[j]!;
    }
    if (s > 0.0) out += w3[i]! * s;
  }
  return Math.tanh(out);
}
