#pragma once

#include <cmath>
#include <cstdint>
#include <fstream>
#include <sstream>
#include <stdexcept>
#include <string>

#include "austerlitz_engine.hpp"
#include "json_min.hpp"

namespace nap {

constexpr int VN_IN = 48;
constexpr int VN_H1 = 64;
constexpr int VN_H2 = 32;

struct ValueNetWeights {
  bool loaded = false;
  double w1[VN_H1][VN_IN];
  double b1[VN_H1];
  double w2[VN_H2][VN_H1];
  double b2[VN_H2];
  double w3[VN_H2];
  double b3 = 0.0;
};

inline bool loadValueNetFromJson(const std::string& path, ValueNetWeights& vn) {
  std::ifstream f(path);
  if (!f.is_open()) return false;
  std::ostringstream ss;
  ss << f.rdbuf();
  JsonValue root = parseJson(ss.str());
  if (!root.has("w1") || !root.has("b1") || !root.has("w2") || !root.has("b2") ||
      !root.has("w3") || !root.has("b3")) {
    throw std::runtime_error("Invalid value-net JSON schema: " + path);
  }
  const auto& w1 = root.at("w1").arr;
  const auto& b1 = root.at("b1").arr;
  const auto& w2 = root.at("w2").arr;
  const auto& b2 = root.at("b2").arr;
  const auto& w3 = root.at("w3").arr;
  if (static_cast<int>(w1.size()) != VN_H1 * VN_IN || static_cast<int>(b1.size()) != VN_H1 ||
      static_cast<int>(w2.size()) != VN_H2 * VN_H1 || static_cast<int>(b2.size()) != VN_H2 ||
      static_cast<int>(w3.size()) != VN_H2) {
    throw std::runtime_error("Value-net dimension mismatch in: " + path);
  }
  for (int i = 0; i < VN_H1; ++i) {
    vn.b1[i] = b1[i].num;
    for (int j = 0; j < VN_IN; ++j) vn.w1[i][j] = w1[i * VN_IN + j].num;
  }
  for (int i = 0; i < VN_H2; ++i) {
    vn.b2[i] = b2[i].num;
    for (int j = 0; j < VN_H1; ++j) vn.w2[i][j] = w2[i * VN_H1 + j].num;
  }
  for (int i = 0; i < VN_H2; ++i) vn.w3[i] = w3[i].num;
  vn.b3 = root.at("b3").num;
  vn.loaded = true;
  return true;
}

/**
 * Extracts 48 normalized, scenario-general board-state features from `st`
 * (from French perspective: positive = French advantage, negative = Allied advantage).
 * Exact bit-for-bit mirror of `extractValueNetFeatures` in `packages/sim/src/policies/value-net.ts`.
 */
inline void extractValueNetFeatures(
    const ScenarioData& sc, const GameState& st, double out[VN_IN]) {
  VictoryBreakdown vc = computeVictoryBreakdown(sc, st, false);

  // 1. Turn & Phase (4)
  out[0] = static_cast<double>(st.turn) / 10.0;
  out[1] = (st.turn >= 6) ? static_cast<double>(st.turn - 5) / 5.0 : 0.0;
  out[2] = (st.phase == PHASE_FRENCH_MOVEMENT || st.phase == PHASE_FRENCH_COMBAT) ? 1.0 : -1.0;
  out[3] = (st.phase == PHASE_FRENCH_COMBAT || st.phase == PHASE_ALLIED_COMBAT) ? 1.0 : 0.0;

  // 2. Live VP & Objective Control (12)
  out[4] = std::tanh(static_cast<double>(vc.netVp) / 40.0);
  out[5] = static_cast<double>(vc.frenchVp) / 80.0;
  out[6] = static_cast<double>(vc.alliedVp) / 80.0;
  for (int s = 0; s < 7; ++s) {
    out[7 + s] = (st.objControl[s] == SIDE_FRENCH) ? 1.0 : -1.0;
  }
  out[14] = vc.brunnRoadCut ? 1.0 : 0.0;
  double isoNorm = static_cast<double>(st.alliedParentIsolations) / 6.0;
  out[15] = isoNorm < 1.0 ? isoNorm : 1.0;

  // 3. Force Balance, Spatial Sectors & Cordon (single pass over units!)
  int frSurv = 0, alSurv = 0;
  int frInf = 0, alInf = 0, frCav = 0, alCav = 0, frArty = 0, alArty = 0;
  int frArtyCrest = 0, alArtyCrest = 0;
  int frWest = 0;
  int frNorth = 0, alNorth = 0, frCenter = 0, alCenter = 0, frSouth = 0, alSouth = 0;
  int frPratzenProx = 0, alPratzenProx = 0;
  int frElev = 0, alElev = 0;
  int frDefTer = 0, alDefTer = 0;

  int trappedSouthCs = 0;
  Bitset1088 frHexes, alRoadHexes, frZoc;
  frHexes.clear();
  alRoadHexes.clear();
  frZoc.clear();

  int16_t pvHex = sc.objHex[OBJ_PRATZEN_VILLAGE];
  int16_t psHex = sc.objHex[OBJ_PRATZEN_SUMMIT];

  for (int i = 0; i < sc.numUnits; ++i) {
    const UnitState& u = st.units[i];
    if (u.flags & UFLAG_ELIMINATED) continue;
    const UnitDef& d = sc.units[i];
    int cs = d.combatStrength;
    if (d.side == SIDE_FRENCH) {
      frSurv += cs;
      if (d.type == UTYPE_INFANTRY) frInf += cs;
      else if (d.type == UTYPE_CAVALRY) frCav += cs;
      else frArty += cs;
    } else {
      alSurv += cs;
      if (d.type == UTYPE_INFANTRY) alInf += cs;
      else if (d.type == UTYPE_CAVALRY) alCav += cs;
      else alArty += cs;
    }

    if ((u.flags & UFLAG_OFF_MAP) || u.hex < 0) continue;
    int h = u.hex;
    int col = sc.hexCol[h];
    int row = sc.hexRow[h];
    int el = sc.hexElev[h];
    bool defD = isDefenseDoubled(sc, h);
    int d1 = hexDistance(sc, h, pvHex);
    int d2 = hexDistance(sc, h, psHex);
    int dPr = d1 < d2 ? d1 : d2;

    if (d.side == SIDE_FRENCH) {
      frHexes.set(h);
      int n = sc.numNeighbors[h];
      for (int k = 0; k < n; ++k) {
        if (!(sc.edgeFlags[h][k] & EFLAG_IMPASSABLE_STREAM)) frZoc.set(sc.neighbors[h][k]);
      }
      if (d.type == UTYPE_ARTILLERY && el == ELEV_CREST) frArtyCrest += cs;
      if (sc.hexFlags[h] & HFLAG_WEST_BANK) frWest += cs;
      if (row <= 11) frNorth += cs;
      else if (row <= 21) frCenter += cs;
      else frSouth += cs;
      if (dPr <= 4) frPratzenProx += cs;
      frElev += cs * el;
      if (defD) frDefTer += cs;
    } else {
      if ((col <= 14 && row >= 21) || (sc.hexFlags[h] & HFLAG_WEST_BANK)) trappedSouthCs += cs;
      if (sc.hexFlags[h] & HFLAG_HAS_ROAD) alRoadHexes.set(h);
      if (d.type == UTYPE_ARTILLERY && el == ELEV_CREST) alArtyCrest += cs;
      if (row <= 11) alNorth += cs;
      else if (row <= 21) alCenter += cs;
      else alSouth += cs;
      if (dPr <= 4) alPratzenProx += cs;
      alElev += cs * el;
      if (defD) alDefTer += cs;
    }
  }

  out[16] = static_cast<double>(frSurv) / 100.0;
  out[17] = static_cast<double>(alSurv) / 100.0;
  out[18] = static_cast<double>(frSurv - alSurv) / 40.0;
  out[19] = static_cast<double>(frInf) / 80.0;
  out[20] = static_cast<double>(alInf) / 80.0;
  out[21] = static_cast<double>(frCav) / 30.0;
  out[22] = static_cast<double>(alCav) / 30.0;
  out[23] = static_cast<double>(frArty) / 20.0;
  out[24] = static_cast<double>(alArty) / 20.0;
  out[25] = static_cast<double>(frArtyCrest - alArtyCrest) / 15.0;

  // 4. Parent Cohesion, Demoralization & Guard Integrity (10)
  int frDem = 0, alDem = 0, frShat = 0, alShat = 0;
  int frNear = 0, alNear = 0;
  double frStrainW = 0.0, alStrainW = 0.0;
  double frGuardHealth = 1.0, alGuardHealth = 1.0;

  for (int pid = 0; pid < sc.numParents; ++pid) {
    const ParentDef& pd = sc.parents[pid];
    const ParentState& ps = st.parents[pid];
    double thresh = pd.cohesionThreshold > 1 ? static_cast<double>(pd.cohesionThreshold) : 1.0;
    double r = static_cast<double>(ps.strain) / thresh;
    double rCap = r < 1.2 ? r : 1.2;

    if (pd.side == SIDE_FRENCH) {
      if (ps.flags & PFLAG_DEMORALIZED) frDem++;
      if (ps.flags & PFLAG_SHATTERED) frShat++;
      if (!(ps.flags & PFLAG_DEMORALIZED) && ps.strain >= pd.cohesionThreshold - 2) frNear++;
      frStrainW += rCap * pd.demoralizeVp;
      if (pd.isGuard) {
        if (ps.flags & PFLAG_SHATTERED) frGuardHealth = -1.0;
        else if (ps.flags & PFLAG_DEMORALIZED) frGuardHealth = 0.25;
        else {
          double h = 1.0 - r * 0.65;
          frGuardHealth = h > 0.35 ? h : 0.35;
        }
      }
    } else {
      if (ps.flags & PFLAG_DEMORALIZED) alDem++;
      if (ps.flags & PFLAG_SHATTERED) alShat++;
      if (!(ps.flags & PFLAG_DEMORALIZED) && ps.strain >= pd.cohesionThreshold - 2) alNear++;
      alStrainW += rCap * pd.demoralizeVp;
      if (pd.isGuard) {
        if (ps.flags & PFLAG_SHATTERED) alGuardHealth = -1.0;
        else if (ps.flags & PFLAG_DEMORALIZED) alGuardHealth = 0.25;
        else {
          double h = 1.0 - r * 0.65;
          alGuardHealth = h > 0.35 ? h : 0.35;
        }
      }
    }
  }

  out[26] = static_cast<double>(frDem) / 8.0;
  out[27] = static_cast<double>(alDem) / 8.0;
  out[28] = static_cast<double>(frShat) / 8.0;
  out[29] = static_cast<double>(alShat) / 8.0;
  out[30] = frStrainW / 60.0;
  out[31] = alStrainW / 60.0;
  out[32] = static_cast<double>(frNear) / 4.0;
  out[33] = static_cast<double>(alNear) / 4.0;
  out[34] = frGuardHealth;
  out[35] = alGuardHealth;

  // 5. Spatial & Operational Features (12)
  int sealedRows = 0;
  if (trappedSouthCs > 0) {
    for (int i = 0; i < 8; ++i) {
      int ch = sc.cordonHexes[i];
      if (ch < 0) continue;
      if (frHexes.test(ch) || (frZoc.test(ch) && !alRoadHexes.test(ch))) sealedRows++;
    }
  }

  out[36] = static_cast<double>(vc.westBankAlliedInfCs) / 25.0;
  out[37] = static_cast<double>(frWest) / 25.0;
  out[38] = static_cast<double>(frNorth - alNorth) / 30.0;
  out[39] = static_cast<double>(frCenter - alCenter) / 30.0;
  out[40] = static_cast<double>(frSouth - alSouth) / 30.0;
  out[41] = static_cast<double>(frPratzenProx) / 50.0;
  out[42] = static_cast<double>(alPratzenProx) / 50.0;
  out[43] = static_cast<double>(frElev) / 40.0;
  out[44] = static_cast<double>(alElev) / 40.0;
  if (sc.useGenericScoring && sc.numObjSlots >= 9) {
    out[45] = (st.objControl[7] == SIDE_FRENCH) ? 1.0 : -1.0;
    out[46] = (st.objControl[8] == SIDE_FRENCH) ? 1.0 : -1.0;
  } else {
    out[45] = static_cast<double>(sealedRows) / 8.0;
    double trCap = static_cast<double>(trappedSouthCs) / 36.0;
    out[46] = trCap < 1.0 ? trCap : 1.0;
  }
  out[47] = static_cast<double>(frDefTer - alDefTer) / 30.0;
}

/** Forward pass of 48 -> 64 (ReLU) -> 32 (ReLU) -> 1 (tanh) value network in [-1, +1] (French perspective). */
inline double evalValueNet(const ValueNetWeights& vn, const double x[VN_IN]) {
  double h1[VN_H1];
  for (int i = 0; i < VN_H1; ++i) {
    double s = vn.b1[i];
    for (int j = 0; j < VN_IN; ++j) s += vn.w1[i][j] * x[j];
    h1[i] = s > 0.0 ? s : 0.0;
  }
  double out = vn.b3;
  for (int i = 0; i < VN_H2; ++i) {
    double s = vn.b2[i];
    for (int j = 0; j < VN_H1; ++j) s += vn.w2[i][j] * h1[j];
    if (s > 0.0) out += vn.w3[i] * s;
  }
  return std::tanh(out);
}

// ─── Value Network v2 / v3 (64 -> 128 ReLU -> 64 ReLU -> 1 tanh, 16,641 params) ───

constexpr int VN2_IN = 64;
constexpr int VN2_H1 = 128;
constexpr int VN2_H2 = 64;

struct ValueNetV2Weights {
  bool loaded = false;
  double w1[VN2_H1][VN2_IN];
  double b1[VN2_H1];
  double w2[VN2_H2][VN2_H1];
  double b2[VN2_H2];
  double w3[VN2_H2];
  double b3 = 0.0;
};

inline bool loadValueNetV2FromJson(const std::string& path, ValueNetV2Weights& vn) {
  std::ifstream f(path);
  if (!f.is_open()) return false;
  std::ostringstream ss;
  ss << f.rdbuf();
  JsonValue root = parseJson(ss.str());
  if (!root.has("w1") || !root.has("b1") || !root.has("w2") || !root.has("b2") ||
      !root.has("w3") || !root.has("b3")) {
    throw std::runtime_error("Invalid value-net-v2 JSON schema: " + path);
  }
  const auto& w1 = root.at("w1").arr;
  const auto& b1 = root.at("b1").arr;
  const auto& w2 = root.at("w2").arr;
  const auto& b2 = root.at("b2").arr;
  const auto& w3 = root.at("w3").arr;
  if (static_cast<int>(w1.size()) != VN2_H1 * VN2_IN || static_cast<int>(b1.size()) != VN2_H1 ||
      static_cast<int>(w2.size()) != VN2_H2 * VN2_H1 || static_cast<int>(b2.size()) != VN2_H2 ||
      static_cast<int>(w3.size()) != VN2_H2) {
    throw std::runtime_error("Value-net-v2 dimension mismatch in: " + path);
  }
  for (int i = 0; i < VN2_H1; ++i) {
    vn.b1[i] = b1[i].num;
    for (int j = 0; j < VN2_IN; ++j) vn.w1[i][j] = w1[i * VN2_IN + j].num;
  }
  for (int i = 0; i < VN2_H2; ++i) {
    vn.b2[i] = b2[i].num;
    for (int j = 0; j < VN2_H1; ++j) vn.w2[i][j] = w2[i * VN2_H1 + j].num;
  }
  for (int i = 0; i < VN2_H2; ++i) vn.w3[i] = w3[i].num;
  vn.b3 = root.at("b3").num;
  vn.loaded = true;
  return true;
}

/**
 * Extracts 64 normalized tactical & structural features (48 base + 16 tactical contact,
 * retreat-trap, objective-garrison, proximity, artillery-fire, and critical-strain features).
 * Exact bit-for-bit mirror of `extractValueNetV2Features` in `packages/sim/src/policies/value-net.ts`.
 */
inline void extractValueNetV2Features(
    const ScenarioData& sc, const GameState& st, double out[VN2_IN]) {
  extractValueNetFeatures(sc, st, out);

  Bitset1088 frOcc, alOcc, frZoc, alZoc;
  buildOccBitsets(sc, st, frOcc, alOcc);
  computeZocSet(sc, st, SIDE_FRENCH, frZoc);
  computeZocSet(sc, st, SIDE_ALLIED, alZoc);

  int frInEzocCs = 0, alInEzocCs = 0;
  int frTrappedCs = 0, alTrappedCs = 0;
  int frOffMapCs = 0, frGuardPratzenCs = 0;
  int frObjGarrCs = 0, alObjGarrCs = 0;
  int frMinPr = 15, alMinPr = 15, alMinBrunn = 15, frMinNorth = 15;
  int frLiveArtyCs = 0, alLiveArtyCs = 0;

  int16_t pvHex = sc.objHex[OBJ_PRATZEN_VILLAGE];
  int16_t psHex = sc.objHex[OBJ_PRATZEN_SUMMIT];
  int16_t schHex = sc.objHex[OBJ_SCHLAPANITZ];
  int16_t zurHex = sc.objHex[OBJ_ZURAN];
  int16_t blaHex = sc.objHex[OBJ_BLASOWITZ];
  int16_t holHex = sc.objHex[OBJ_HOLUBITZ];

  for (int i = 0; i < sc.numUnits; ++i) {
    const UnitState& u = st.units[i];
    if (u.flags & UFLAG_ELIMINATED) continue;
    const UnitDef& d = sc.units[i];
    int cs = d.combatStrength;
    if ((u.flags & UFLAG_OFF_MAP) || u.hex < 0) {
      if (d.side == SIDE_FRENCH) frOffMapCs += cs;
      continue;
    }
    int h = u.hex;
    const Bitset1088& enZoc = (d.side == SIDE_FRENCH) ? alZoc : frZoc;
    const Bitset1088& enOcc = (d.side == SIDE_FRENCH) ? alOcc : frOcc;

    bool inEz = enZoc.test(h);
    if (inEz) {
      if (d.side == SIDE_FRENCH) frInEzocCs += cs;
      else alInEzocCs += cs;

      bool hasEscape = false;
      int n = sc.numNeighbors[h];
      uint8_t crossFlag = (d.type == UTYPE_ARTILLERY) ? EFLAG_CROSS_ARTY : EFLAG_CROSS_INFCAV;
      for (int k = 0; k < n; ++k) {
        if (!(sc.edgeFlags[h][k] & crossFlag)) continue;
        int nb = sc.neighbors[h][k];
        if (!enZoc.test(nb) && !frOcc.test(nb) && !alOcc.test(nb)) {
          hasEscape = true;
          break;
        }
      }
      if (!hasEscape) {
        if (d.side == SIDE_FRENCH) frTrappedCs += cs;
        else alTrappedCs += cs;
      }
    }

    if (sc.hexObjSlot[h] >= 0) {
      if (d.side == SIDE_FRENCH) frObjGarrCs += cs;
      else alObjGarrCs += cs;
    }

    int d1 = hexDistance(sc, h, pvHex);
    int d2 = hexDistance(sc, h, psHex);
    int dPr = d1 < d2 ? d1 : d2;

    if (d.side == SIDE_FRENCH) {
      if (sc.parents[d.parentIdx].isGuard && dPr <= 5) frGuardPratzenCs += cs;
      if (d.type != UTYPE_ARTILLERY) {
        if (dPr < frMinPr) frMinPr = dPr;
        int dn1 = hexDistance(sc, h, blaHex);
        int dn2 = hexDistance(sc, h, holHex);
        int dn = dn1 < dn2 ? dn1 : dn2;
        if (dn < frMinNorth) frMinNorth = dn;
      } else if (!inEz) {
        bool hasTarget = false;
        for (int j = 0; j < sc.numUnits; ++j) {
          if (sc.units[j].side == SIDE_ALLIED && isUnitOnMap(st.units[j]) &&
              sc.artyCanBombard[h].test(st.units[j].hex)) {
            hasTarget = true;
            break;
          }
        }
        (void)enOcc;
        if (hasTarget) frLiveArtyCs += cs;
      }
    } else {
      if (d.type != UTYPE_ARTILLERY) {
        if (dPr < alMinPr) alMinPr = dPr;
        int db1 = hexDistance(sc, h, schHex);
        int db2 = hexDistance(sc, h, zurHex);
        int db = db1 < db2 ? db1 : db2;
        if (db < alMinBrunn) alMinBrunn = db;
      } else if (!inEz) {
        bool hasTarget = false;
        for (int j = 0; j < sc.numUnits; ++j) {
          if (sc.units[j].side == SIDE_FRENCH && isUnitOnMap(st.units[j]) &&
              sc.artyCanBombard[h].test(st.units[j].hex)) {
            hasTarget = true;
            break;
          }
        }
        if (hasTarget) alLiveArtyCs += cs;
      }
    }
  }

  int frCritVp = 0, alCritVp = 0;
  for (int pid = 0; pid < sc.numParents; ++pid) {
    const ParentDef& pd = sc.parents[pid];
    const ParentState& ps = st.parents[pid];
    if (!(ps.flags & PFLAG_DEMORALIZED) && ps.strain >= pd.cohesionThreshold - 2) {
      if (pd.side == SIDE_FRENCH) frCritVp += pd.demoralizeVp;
      else alCritVp += pd.demoralizeVp;
    }
  }

  out[48] = static_cast<double>(frInEzocCs) / 50.0;
  out[49] = static_cast<double>(alInEzocCs) / 50.0;
  out[50] = static_cast<double>(frTrappedCs) / 30.0;
  out[51] = static_cast<double>(alTrappedCs) / 30.0;
  out[52] = static_cast<double>(frOffMapCs) / 25.0;
  out[53] = static_cast<double>(frGuardPratzenCs) / 25.0;
  out[54] = static_cast<double>(frObjGarrCs) / 25.0;
  out[55] = static_cast<double>(alObjGarrCs) / 25.0;
  out[56] = static_cast<double>(15 - frMinPr) / 15.0;
  out[57] = static_cast<double>(15 - alMinPr) / 15.0;
  out[58] = static_cast<double>(15 - alMinBrunn) / 15.0;
  out[59] = static_cast<double>(15 - frMinNorth) / 15.0;
  out[60] = static_cast<double>(frLiveArtyCs) / 15.0;
  out[61] = static_cast<double>(alLiveArtyCs) / 15.0;
  out[62] = static_cast<double>(frCritVp) / 20.0;
  out[63] = static_cast<double>(alCritVp) / 20.0;
}

/** Forward pass of 64 -> 128 (ReLU) -> 64 (ReLU) -> 1 (tanh) value network in [-1, +1] (French perspective). */
inline double evalValueNetV2(const ValueNetV2Weights& vn, const double x[VN2_IN]) {
  double h1[VN2_H1];
  for (int i = 0; i < VN2_H1; ++i) {
    double s = vn.b1[i];
    for (int j = 0; j < VN2_IN; ++j) s += vn.w1[i][j] * x[j];
    h1[i] = s > 0.0 ? s : 0.0;
  }
  double out = vn.b3;
  for (int i = 0; i < VN2_H2; ++i) {
    double s = vn.b2[i];
    for (int j = 0; j < VN2_H1; ++j) s += vn.w2[i][j] * h1[j];
    if (s > 0.0) out += vn.w3[i] * s;
  }
  return std::tanh(out);
}

} // namespace nap
