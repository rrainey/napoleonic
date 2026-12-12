#pragma once

#include <algorithm>
#include <cmath>
#include <vector>

#include "austerlitz_engine.hpp"
#include "value_net.hpp"

namespace nap {

// Immutable read-only neural value networks loaded once at startup (thread-safe across all workers)
inline const ValueNetWeights* g_valueNet = nullptr;
inline const ValueNetV2Weights* g_valueNetV8 = nullptr;
inline const ValueNetV2Weights* g_valueNetV9 = nullptr;

struct SearchEvalWeights {
  double vpWeight = 1.8784;
  double csBalanceWeight = 0.8273;
  double strainWeight = 0.643;
  double objectiveWeight = 1.2575;
  double concentrationWeight = 1.8817;
  double elevationWeight = 0.9672;
  double terrainWeight = 0.7483;
  double operationalThrustWeight = 1.2548;
  double badOddsPenalty = 1.1366;
  double optionalCombatThreshold = 0.1728;
  double topKCombat = 8.0;
  double cordonWeight = 0.0;
  double bridgeDefenseWeight = 0.0;
  double cohesionProtectWeight = 0.0;
  double threatAvoidWeight = 0.0;
  double retreatCutWeight = 0.0;
  double flankGuardWeight = 0.0;
  double combinedArmsGateWeight = 0.0;
  double moveEvalWeight = 0.0;
  double jointPlanWeight = 0.0;
  double combatOrderWeight = 0.0;
  double objGuardWeight = 0.0;
  double counterReplyWeight = 0.0;
  double voluntaryOddsWeight = 0.0;
  double endgameTempoWeight = 0.0;
  double valueNetWeight = 0.0;
  double valueNetV8Weight = 0.0;
  double unitRefineWeight = 0.0;
  double valueNetV9Weight = 0.0;
  double oppReplyWeight = 0.0;
};

struct CordonSignal {
  int sealedRows;
  int trappedSouthCs;
  double pressure;
};

inline CordonSignal computeCordonSignal(const ScenarioData& sc, const GameState& st) {
  if (sc.useGenericScoring) return {0, 0, 0.0};
  int trappedSouthCs = 0;
  Bitset1088 frHexes, alRoadHexes, frZoc;
  frHexes.clear();
  alRoadHexes.clear();
  frZoc.clear();

  for (int i = 0; i < sc.numUnits; ++i) {
    if (!isUnitOnMap(st.units[i])) continue;
    int h = st.units[i].hex;
    if (sc.units[i].side == SIDE_FRENCH) {
      frHexes.set(h);
      int n = sc.numNeighbors[h];
      for (int k = 0; k < n; ++k) {
        if (!(sc.edgeFlags[h][k] & EFLAG_IMPASSABLE_STREAM)) {
          frZoc.set(sc.neighbors[h][k]);
        }
      }
    } else {
      int c = sc.hexCol[h];
      int r = sc.hexRow[h];
      if ((c <= 14 && r >= 21) || (sc.hexFlags[h] & HFLAG_WEST_BANK)) {
        trappedSouthCs += sc.units[i].combatStrength;
      }
      if (sc.hexFlags[h] & HFLAG_HAS_ROAD) alRoadHexes.set(h);
    }
  }

  if (trappedSouthCs == 0) return {0, 0, 0.0};

  int sealedRows = 0;
  for (int i = 0; i < 8; ++i) {
    int ch = sc.cordonHexes[i];
    if (ch < 0) continue;
    if (frHexes.test(ch) || (frZoc.test(ch) && !alRoadHexes.test(ch))) sealedRows++;
  }

  double ratio = static_cast<double>(sealedRows) / 8.0;
  double capped = trappedSouthCs < 36 ? static_cast<double>(trappedSouthCs) : 36.0;
  double pressure = std::pow(ratio, 1.55) * capped * 0.32;
  return {sealedRows, trappedSouthCs, pressure};
}

struct EnemyThreatMap {
  // Top-4 sorted descending incoming maneuver CS per hex (only top 3 are ever summed!)
  double topMan[MAX_HEXES][4];
  uint8_t topManCount[MAX_HEXES];
  double artyByHex[MAX_HEXES];

  void clear(int numHexes) {
    for (int i = 0; i < numHexes; ++i) {
      topManCount[i] = 0;
      artyByHex[i] = 0.0;
    }
  }
  void addManeuver(int h, double cs) {
    // Keep top 4 descending
    uint8_t cnt = topManCount[h];
    int pos = cnt;
    if (cnt < 4) {
      topManCount[h] = static_cast<uint8_t>(cnt + 1);
    } else if (cs <= topMan[h][3]) {
      return;
    } else {
      pos = 3;
    }
    while (pos > 0 && cs > topMan[h][pos - 1]) {
      topMan[h][pos] = topMan[h][pos - 1];
      pos--;
    }
    topMan[h][pos] = cs;
  }
};

inline void buildEnemyThreatMap(
    const ScenarioData& sc, const GameState& st, uint8_t enemy, EnemyThreatMap& out) {
  out.clear(sc.numHexes);
  GameState enemyView = st;
  for (int i = 0; i < sc.numUnits; ++i) enemyView.units[i].mpSpent = 0;

  double threatened[MAX_HEXES];
  int16_t touched[MAX_HEXES];
  ReachableList rl;
  for (int i = 0; i < sc.numHexes; ++i) threatened[i] = 0.0;

  for (int e = 0; e < sc.numUnits; ++e) {
    if (!isUnitOnMap(enemyView.units[e]) || sc.units[e].side != enemy) continue;
    int eHex = enemyView.units[e].hex;
    const UnitDef& eDef = sc.units[e];

    if (eDef.type == UTYPE_ARTILLERY) {
      const Bitset1088& los = sc.artyCanBombard[eHex];
      for (int w = 0; w < BITSET_WORDS; ++w) {
        uint64_t bits = los.w[w];
        while (bits) {
          int bit = __builtin_ctzll(bits);
          int h = (w << 6) + bit;
          if (h < sc.numHexes) out.artyByHex[h] += eDef.combatStrength;
          bits &= (bits - 1);
        }
      }
      continue;
    }

    computeReachableHexes(sc, enemyView, e, rl);
    int touchedCount = 0;
    auto markAdj = [&](int pos, double mult) {
      double effCs = static_cast<double>(eDef.combatStrength) * mult;
      int n = sc.numNeighbors[pos];
      for (int k = 0; k < n; ++k) {
        if (sc.edgeFlags[pos][k] & EFLAG_IMPASSABLE_STREAM) continue;
        int nb = sc.neighbors[pos][k];
        if (threatened[nb] == 0.0) touched[touchedCount++] = static_cast<int16_t>(nb);
        if (effCs > threatened[nb]) threatened[nb] = effCs;
      }
    };

    markAdj(eHex, 1.0);
    for (int i = 0; i < rl.count; ++i) {
      if (rl.costs[i] > 2) continue;
      markAdj(rl.hexes[i], rl.costs[i] == 1 ? 0.95 : 0.72);
    }
    for (int i = 0; i < touchedCount; ++i) {
      int h = touched[i];
      out.addManeuver(h, threatened[h]);
      threatened[h] = 0.0;
    }
  }
}

inline double evaluateBoardState(
    const ScenarioData& sc, const GameState& st, uint8_t side, const SearchEvalWeights& w) {
  int pocketTurn = (w.moveEvalWeight > 0.0) ? 5 : 6;
  VictoryBreakdown vc = computeVictoryBreakdown(sc, st, st.turn >= pocketTurn);
  double sign = (side == SIDE_FRENCH) ? 1.0 : -1.0;
  double score = static_cast<double>(vc.netVp) * sign * w.vpWeight;

  int frCs = 0, alCs = 0;
  for (int i = 0; i < sc.numUnits; ++i) {
    if (st.units[i].flags & UFLAG_ELIMINATED) continue;
    if (sc.units[i].side == SIDE_FRENCH) frCs += sc.units[i].combatStrength;
    else alCs += sc.units[i].combatStrength;
  }
  score += static_cast<double>(frCs - alCs) * sign * w.csBalanceWeight;

  double frStrainRatio = 0.0, alStrainRatio = 0.0;
  for (int pid = 0; pid < sc.numParents; ++pid) {
    const ParentDef& pd = sc.parents[pid];
    const ParentState& ps = st.parents[pid];
    double r = static_cast<double>(ps.strain) / static_cast<double>(pd.cohesionThreshold > 1 ? pd.cohesionThreshold : 1);
    if (r > 1.2) r = 1.2;
    if (pd.side == SIDE_FRENCH) frStrainRatio += r * pd.demoralizeVp;
    else alStrainRatio += r * pd.demoralizeVp;
  }
  score += (alStrainRatio - frStrainRatio) * sign * 0.25 * w.strainWeight;

  double posFr = 0.0, posAl = 0.0;
  int16_t pvHex = sc.objHex[OBJ_PRATZEN_VILLAGE];
  int16_t psHex = sc.objHex[OBJ_PRATZEN_SUMMIT];

  for (int i = 0; i < sc.numUnits; ++i) {
    if (!isUnitOnMap(st.units[i])) continue;
    const UnitDef& def = sc.units[i];
    int h = st.units[i].hex;
    double elevVal = static_cast<double>(sc.hexElev[h]) * 0.35 * w.elevationWeight;
    double terVal = (isDefenseDoubled(sc, h) ? 0.35 : 0.0) * w.terrainWeight;
    if (sc.useGenericScoring) {
      int minObjD = 99;
      for (int s = 0; s < sc.numObjSlots; ++s) {
        if (sc.objHeuristicVp[s] < 10) continue;
        int d = hexDistance(sc, h, sc.genericObjHex[s]);
        if (d < minObjD) minObjD = d;
      }
      if (def.side == SIDE_FRENCH) {
        double prox = minObjD < 12 ? static_cast<double>(12 - minObjD) : 0.0;
        posFr += elevVal + terVal + prox * 0.08 * w.objectiveWeight;
        if (def.type == UTYPE_ARTILLERY && sc.hexElev[h] == ELEV_CREST) {
          posFr += 0.7 * w.elevationWeight;
        }
      } else {
        double prox = minObjD < 10 ? static_cast<double>(10 - minObjD) : 0.0;
        posAl += elevVal + terVal + prox * 0.06 * w.objectiveWeight;
        if (def.type == UTYPE_ARTILLERY && sc.hexElev[h] == ELEV_CREST) {
          posAl += 0.7 * w.elevationWeight;
        }
      }
      continue;
    }

    int d1 = hexDistance(sc, h, pvHex);
    int d2 = hexDistance(sc, h, psHex);
    int dPratzen = d1 < d2 ? d1 : d2;

    if (def.side == SIDE_FRENCH) {
      double prox = dPratzen < 12 ? static_cast<double>(12 - dPratzen) : 0.0;
      posFr += elevVal + terVal + prox * 0.08 * w.objectiveWeight;
      uint8_t rg = sc.parents[def.parentIdx].roleGroup;
      if ((rg == PG_FR_ST_HILAIRE || rg == PG_FR_VANDAMME || rg == PG_FR_RESERVE) &&
          vc.pratzenVillageOwner == SIDE_FRENCH && sc.h1426 >= 0) {
        int dAug = hexDistance(sc, h, sc.h1426);
        if (dAug < 10) posFr += static_cast<double>(10 - dAug) * 0.07 * w.operationalThrustWeight;
      }
      if (def.type == UTYPE_ARTILLERY && sc.hexElev[h] == ELEV_CREST) {
        posFr += 0.7 * w.elevationWeight;
      }
    } else {
      double prox = dPratzen < 10 ? static_cast<double>(10 - dPratzen) : 0.0;
      posAl += elevVal + terVal + prox * 0.06 * w.objectiveWeight;
      uint8_t rg = sc.parents[def.parentIdx].roleGroup;
      if (def.type == UTYPE_INFANTRY &&
          (rg == PG_AL_KIENMAYER || rg == PG_AL_COL1 || rg == PG_AL_COL2) && sc.h324 >= 0) {
        int dWest = hexDistance(sc, h, sc.h324);
        if (dWest < 12) posAl += static_cast<double>(12 - dWest) * 0.09 * w.operationalThrustWeight;
      }
      if (def.type == UTYPE_ARTILLERY && sc.hexElev[h] == ELEV_CREST) {
        posAl += 0.7 * w.elevationWeight;
      }
    }
  }
  score += (posFr - posAl) * sign;

  if (!sc.useGenericScoring && w.cordonWeight > 0.0 && st.turn >= 3) {
    CordonSignal cs = computeCordonSignal(sc, st);
    score += cs.pressure * sign * w.cordonWeight;
  }

  if (!sc.useGenericScoring && w.bridgeDefenseWeight > 0.0 && st.turn <= 7) {
    double bridgeScore = 0.0;
    Bitset1088 frOcc;
    frOcc.clear();
    int16_t alInfHexes[MAX_UNITS];
    int alInfCnt = 0;
    for (int i = 0; i < sc.numUnits; ++i) {
      if (!isUnitOnMap(st.units[i])) continue;
      if (sc.units[i].side == SIDE_FRENCH) frOcc.set(st.units[i].hex);
      else if (sc.units[i].type == UTYPE_INFANTRY) alInfHexes[alInfCnt++] = st.units[i].hex;
    }
    for (int b = 0; b < 4; ++b) {
      int bh = sc.bridgeHeads[b];
      if (bh < 0) continue;
      bool threatened = false;
      for (int a = 0; a < alInfCnt; ++a) {
        if (hexDistance(sc, alInfHexes[a], bh) <= 4) {
          threatened = true;
          break;
        }
      }
      if (!threatened) continue;
      bool heldDirect = frOcc.test(bh);
      bool heldZoc = false;
      if (!heldDirect) {
        int n = sc.numNeighbors[bh];
        for (int k = 0; k < n; ++k) {
          int nb = sc.neighbors[bh][k];
          if (frOcc.test(nb) && !(sc.edgeFlags[bh][k] & EFLAG_IMPASSABLE_STREAM)) {
            heldZoc = true;
            break;
          }
        }
      }
      if (heldDirect) bridgeScore += 1.4;
      else if (heldZoc) bridgeScore += 0.7;
      else bridgeScore -= 1.2;
    }
    score += bridgeScore * sign * w.bridgeDefenseWeight * 0.45;
  }

  if (w.cohesionProtectWeight > 0.0) {
    double brinkFr = 0.0, brinkAl = 0.0;
    for (int pid = 0; pid < sc.numParents; ++pid) {
      const ParentDef& pd = sc.parents[pid];
      const ParentState& ps = st.parents[pid];
      if (ps.flags & PFLAG_DEMORALIZED) continue;
      int rem = static_cast<int>(pd.cohesionThreshold) - static_cast<int>(ps.strain);
      if (rem <= 2) {
        double urg = static_cast<double>(3 - (rem > 0 ? rem : 0)) * 0.4 * (pd.demoralizeVp / 6.0);
        if (pd.side == SIDE_FRENCH) brinkFr += urg;
        else brinkAl += urg;
      }
    }
    score += (brinkAl - brinkFr) * sign * w.cohesionProtectWeight;
  }

  if (w.objGuardWeight > 0.0) {
    static constexpr int OBJ_VP[7] = {10, 10, 6, 6, 5, 3, 3};
    Bitset1088 frOcc, alOcc;
    frOcc.clear();
    alOcc.clear();
    int16_t frManHex[MAX_UNITS], alManHex[MAX_UNITS];
    uint8_t frManMa[MAX_UNITS], alManMa[MAX_UNITS];
    int frManCnt = 0, alManCnt = 0;
    for (int i = 0; i < sc.numUnits; ++i) {
      if (!isUnitOnMap(st.units[i])) continue;
      if (sc.units[i].side == SIDE_FRENCH) {
        frOcc.set(st.units[i].hex);
        if (sc.units[i].type != UTYPE_ARTILLERY) {
          frManHex[frManCnt] = st.units[i].hex;
          frManMa[frManCnt] = sc.units[i].movementAllowance;
          frManCnt++;
        }
      } else {
        alOcc.set(st.units[i].hex);
        if (sc.units[i].type != UTYPE_ARTILLERY) {
          alManHex[alManCnt] = st.units[i].hex;
          alManMa[alManCnt] = sc.units[i].movementAllowance;
          alManCnt++;
        }
      }
    }

    double objRiskFr = 0.0, objRiskAl = 0.0;
    int objCount = sc.useGenericScoring ? sc.numObjSlots : 7;
    for (int s = 0; s < objCount; ++s) {
      int oh = sc.useGenericScoring ? sc.genericObjHex[s] : sc.objHex[s];
      if (oh < 0) continue;
      uint8_t owner = st.objControl[s];
      const Bitset1088& ownerOcc = (owner == SIDE_FRENCH) ? frOcc : alOcc;
      if (ownerOcc.test(oh)) continue;
      bool zocCovered = false;
      int n = sc.numNeighbors[oh];
      for (int k = 0; k < n; ++k) {
        if (ownerOcc.test(sc.neighbors[oh][k]) && !(sc.edgeFlags[oh][k] & EFLAG_IMPASSABLE_STREAM)) {
          zocCovered = true;
          break;
        }
      }
      if (zocCovered) continue;
      const int16_t* attH = (owner == SIDE_FRENCH) ? alManHex : frManHex;
      const uint8_t* attMa = (owner == SIDE_FRENCH) ? alManMa : frManMa;
      int attCnt = (owner == SIDE_FRENCH) ? alManCnt : frManCnt;
      double threat = 0.0;
      for (int a = 0; a < attCnt; ++a) {
        int d = hexDistance(sc, attH[a], oh);
        if (d <= attMa[a]) {
          double t = (d <= 2) ? 0.65 : 0.35;
          if (t > threat) threat = t;
        }
      }
      if (threat > 0.0) {
        int vpVal = sc.useGenericScoring ? sc.objHeuristicVp[s] : OBJ_VP[s];
        if (owner == SIDE_FRENCH) objRiskFr += vpVal * threat;
        else objRiskAl += vpVal * threat;
      }
    }
    score += (objRiskAl - objRiskFr) * sign * 0.45 * w.objGuardWeight;

    double guardRiskFr = 0.0, guardRiskAl = 0.0;
    for (int pid = 0; pid < sc.numParents; ++pid) {
      const ParentDef& pd = sc.parents[pid];
      if (!pd.isGuard) continue;
      const ParentState& ps = st.parents[pid];
      double pen = 0.0;
      if (ps.flags & PFLAG_SHATTERED) {
        pen = 4.5;
      } else if (ps.flags & PFLAG_DEMORALIZED) {
        pen = 1.6 + (static_cast<double>(ps.eliminatedCs) /
                     static_cast<double>(pd.startingCs > 1 ? pd.startingCs : 1)) *
                        2.5;
      } else if (ps.strain >= pd.cohesionThreshold - 3) {
        int rem = static_cast<int>(pd.cohesionThreshold) - static_cast<int>(ps.strain);
        pen = static_cast<double>(4 - (rem > 0 ? rem : 0)) * 0.38;
      }
      if (pd.side == SIDE_FRENCH) guardRiskFr += pen;
      else guardRiskAl += pen;
    }
    score += (guardRiskAl - guardRiskFr) * sign * w.objGuardWeight;

    if (st.turn >= 5 && vc.pratzenVillageOwner == SIDE_FRENCH) {
      CordonSignal cs = computeCordonSignal(sc, st);
      if (cs.sealedRows >= 5 && cs.trappedSouthCs >= 8) {
        double capped = cs.trappedSouthCs < 28 ? static_cast<double>(cs.trappedSouthCs) : 28.0;
        double closeBonus = static_cast<double>(cs.sealedRows - 4) * capped * 0.045;
        score += closeBonus * sign * w.objGuardWeight;
      }
    }
  }

  // Phase 06: 2-ply Opponent Counterattack & No-Retreat-Trap Exposure
  if (w.counterReplyWeight > 0.0) {
    auto computeSideCounterPenalty = [&](uint8_t defSide) -> double {
      uint8_t attSide = otherSide(defSide);
      Bitset1088 attZoc, defZoc, occAll;
      computeZocSet(sc, st, attSide, attZoc);
      computeZocSet(sc, st, defSide, defZoc);
      occAll.clear();
      uint8_t attUnits[MAX_UNITS], defUnits[MAX_UNITS];
      int attCnt = 0, defCnt = 0;
      for (int i = 0; i < sc.numUnits; ++i) {
        if (!isUnitOnMap(st.units[i])) continue;
        occAll.set(st.units[i].hex);
        if (sc.units[i].side == attSide) attUnits[attCnt++] = static_cast<uint8_t>(i);
        else defUnits[defCnt++] = static_cast<uint8_t>(i);
      }

      double totalPen = 0.0;
      for (int fi = 0; fi < defCnt; ++fi) {
        int fid = defUnits[fi];
        int fh = st.units[fid].hex;
        const UnitDef& fDef = sc.units[fid];
        const ParentDef& pDef = sc.parents[fDef.parentIdx];
        const ParentState& pSt = st.parents[fDef.parentIdx];

        double top1 = 0.0, top2 = 0.0, top3 = 0.0, artyIn = 0.0;
        for (int ei = 0; ei < attCnt; ++ei) {
          int eid = attUnits[ei];
          int eh = st.units[eid].hex;
          const UnitDef& eDef = sc.units[eid];
          if (eDef.type == UTYPE_ARTILLERY) {
            if (!defZoc.test(eh) && sc.artyCanBombard[eh].test(fh)) {
              artyIn += eDef.combatStrength;
            }
            continue;
          }
          double eff = 0.0;
          if (areInContact(sc, eh, fh)) {
            eff = eDef.combatStrength;
          } else if (!defZoc.test(eh)) {
            int d = hexDistance(sc, eh, fh);
            if (d == 2) eff = eDef.combatStrength * 0.72;
            else if (d == 3 && eDef.movementAllowance >= 4) eff = eDef.combatStrength * 0.45;
          }
          if (eff > top1) {
            top3 = top2;
            top2 = top1;
            top1 = eff;
          } else if (eff > top2) {
            top3 = top2;
            top2 = eff;
          } else if (eff > top3) {
            top3 = eff;
          }
        }

        double incoming = top1 + top2 + top3 + artyIn;
        if (incoming <= 0.0) continue;

        double myDef = fDef.combatStrength * (isDefenseDoubled(sc, fh) ? 2.0 : 1.0);
        double ratio = incoming / (myDef > 1.0 ? myDef : 1.0);
        if (ratio < 2.0) continue;

        uint8_t cFlag = (fDef.type == UTYPE_ARTILLERY) ? EFLAG_CROSS_ARTY : EFLAG_CROSS_INFCAV;
        int safeRetreats = 0;
        int n = sc.numNeighbors[fh];
        for (int k = 0; k < n; ++k) {
          if (!(sc.edgeFlags[fh][k] & cFlag)) continue;
          int nb = sc.neighbors[fh][k];
          if (occAll.test(nb) || attZoc.test(nb)) continue;
          safeRetreats++;
        }

        double baseRisk = (ratio >= 4.0) ? 2.4 : (ratio >= 3.0 ? 1.65 : 0.75);
        if (safeRetreats == 0) baseRisk += 1.15;
        if (pSt.flags & PFLAG_DEMORALIZED) baseRisk *= 1.3;

        double tierMult = pDef.isGuard ? 2.15 : (pDef.demoralizeVp / 6.0);
        double nearBreakMult =
            (!(pSt.flags & PFLAG_DEMORALIZED) &&
             pSt.strain + fDef.combatStrength >= pDef.cohesionThreshold)
                ? 1.7
                : 1.0;
        double fragileMult = (fDef.combatStrength <= 2) ? 1.25 : 1.0;
        double objDamp = (sc.hexFlags[fh] & HFLAG_OBJECTIVE_TAG) ? 0.55 : 1.0;

        totalPen += baseRisk * tierMult * nearBreakMult * fragileMult * objDamp;
      }
      return totalPen;
    };

    double frCounterPen = computeSideCounterPenalty(SIDE_FRENCH);
    double alCounterPen = computeSideCounterPenalty(SIDE_ALLIED);
    score += (alCounterPen - frCounterPen) * sign * 0.16 * w.counterReplyWeight;
  }

  // Phase 06: Dynamic Turn-Horizon & VP-Margin Endgame Tempo
  if (w.endgameTempoWeight > 0.0 && st.turn >= 6) {
    double lateFactor = static_cast<double>(st.turn - 5) / 5.0;
    double tacGrad = std::tanh(static_cast<double>(vc.netVp - 10) / 8.0) * 3.2;
    double decGrad = std::tanh(static_cast<double>(vc.netVp - 20) / 8.0) * 2.4;
    double drawGrad = std::tanh(static_cast<double>(vc.netVp - 1) / 6.0) * 2.0;
    score += (tacGrad + decGrad + drawGrad) * sign * lateFactor * w.endgameTempoWeight;

    double myLead = static_cast<double>(vc.netVp) * sign;
    if (myLead >= 10.0) {
      double myGuardSafe = 0.0;
      int myDemor = 0;
      for (int pid = 0; pid < sc.numParents; ++pid) {
        const ParentDef& pd = sc.parents[pid];
        if (pd.side != side) continue;
        const ParentState& ps = st.parents[pid];
        if (ps.flags & PFLAG_DEMORALIZED) myDemor++;
        if (pd.isGuard && !(ps.flags & PFLAG_SHATTERED)) {
          myGuardSafe += (ps.flags & PFLAG_DEMORALIZED) ? 1.0 : 3.5;
        }
      }
      score += (myGuardSafe - static_cast<double>(myDemor) * 0.9) * lateFactor * 0.65 *
               w.endgameTempoWeight;
    }
  }

  // Phase 07: Learned Residual Neural Value Network (48->64->32->1 MLP trained on RTX 5090!)
  if (w.valueNetWeight > 0.0 && g_valueNet && g_valueNet->loaded) {
    double feats[VN_IN];
    extractValueNetFeatures(sc, st, feats);
    double nnVal = evalValueNet(*g_valueNet, feats);
    score += nnVal * sign * 22.0 * w.valueNetWeight;
  }

  // Phase 08: Learned 64-feature Tactical Neural Value Network v2 (64->128->64->1 MLP)
  if (w.valueNetV8Weight > 0.0 && g_valueNetV8 && g_valueNetV8->loaded) {
    double feats2[VN2_IN];
    extractValueNetV2Features(sc, st, feats2);
    double nnVal2 = evalValueNetV2(*g_valueNetV8, feats2);
    score += nnVal2 * sign * 22.0 * w.valueNetV8Weight;
  }

  // Phase 09: Learned 64-feature Generation-3 Neural Value Network v3 (trained on Phase 08 self-play)
  if (w.valueNetV9Weight > 0.0 && g_valueNetV9 && g_valueNetV9->loaded) {
    double feats3[VN2_IN];
    extractValueNetV2Features(sc, st, feats3);
    double nnVal3 = evalValueNetV2(*g_valueNetV9, feats3);
    score += nnVal3 * sign * 22.0 * w.valueNetV9Weight;
  }

  return score;
}

// Precomputed RNG seeds producing fixed die faces 1..6 (exact match to FIXED_DIE_RNG_STATE)
inline const uint32_t* getFixedDieSeeds() {
  static uint32_t seeds[7] = {0};
  static bool init = false;
  if (!init) {
    int found = 0;
    for (uint32_t s = 1; s < 500 && found < 6; ++s) {
      int die = 0;
      uint32_t nxt = 0;
      rollD6(s, die, nxt);
      if (die >= 1 && die <= 6 && seeds[die] == 0) {
        seeds[die] = s;
        found++;
      }
    }
    init = true;
  }
  return seeds;
}

inline void settlePendingCombatInClone(
    const ScenarioData& sc, GameState& clone, const SearchEvalWeights& w) {
  for (int guard = 0; guard < 12 && clone.pending.kind != PEND_NONE; ++guard) {
    const PendingCombat& pc = clone.pending;
    if (pc.kind == PEND_RETREAT) {
      uint8_t uid = pc.unitIds[0];
      const UnitState& u = clone.units[uid];
      if ((u.flags & UFLAG_ELIMINATED) || u.hex < 0) break;
      uint8_t retSide = pc.side;
      int16_t bestHex = u.hex;
      double bestVal = -1e30;
      int n = sc.numNeighbors[u.hex];
      for (int k = 0; k < n; ++k) {
        int16_t nb = sc.neighbors[u.hex][k];
        GameState trial = clone;
        Action a{};
        a.type = ACT_CHOOSE_RETREAT;
        a.unitId = uid;
        a.toHex = nb;
        if (applyActionMutating(sc, trial, a)) {
          double v = evaluateBoardState(sc, trial, retSide, w);
          if (v > bestVal) {
            bestVal = v;
            bestHex = nb;
          }
        }
      }
      Action chosen{};
      chosen.type = ACT_CHOOSE_RETREAT;
      chosen.unitId = uid;
      chosen.toHex = bestHex;
      applyActionMutating(sc, clone, chosen);
    } else if (pc.kind == PEND_EXCHANGE) {
      int n = pc.unitCount < 6 ? pc.unitCount : 6;
      int req = pc.requiredCs;
      Action bestAct{};
      bestAct.type = ACT_CHOOSE_EXCHANGE_LOSSES;
      bestAct.attCount = pc.unitCount;
      for (int i = 0; i < pc.unitCount; ++i) bestAct.attIds[i] = pc.unitIds[i];
      int bestCost = 1000000;
      int masks = 1 << n;
      for (int m = 1; m < masks; ++m) {
        Action a{};
        a.type = ACT_CHOOSE_EXCHANGE_LOSSES;
        int cs = 0;
        for (int i = 0; i < n; ++i) {
          if (m & (1 << i)) {
            a.attIds[a.attCount++] = pc.unitIds[i];
            cs += sc.units[pc.unitIds[i]].combatStrength;
          }
        }
        if (cs >= req && cs < bestCost) {
          bestCost = cs;
          bestAct = a;
        }
      }
      applyActionMutating(sc, clone, bestAct);
    } else if (pc.kind == PEND_ADVANCE) {
      uint8_t advSide = pc.side;
      double bestVal = evaluateBoardState(sc, clone, advSide, w);
      Action bestAct{};
      bestAct.type = ACT_DECLINE_ADVANCE;
      for (int i = 0; i < pc.unitCount; ++i) {
        uint8_t uid = pc.unitIds[i];
        const UnitState& u = clone.units[uid];
        if ((u.flags & UFLAG_ELIMINATED) || u.hex < 0) continue;
        for (int j = 0; j < pc.vacatedCount; ++j) {
          int16_t vh = pc.vacatedHexes[j];
          if (!areInContact(sc, u.hex, vh) || !canCrossEdge(sc, u.hex, vh, sc.units[uid].type)) {
            continue;
          }
          bool occ = false;
          for (int x = 0; x < sc.numUnits; ++x) {
            if (isUnitOnMap(clone.units[x]) && clone.units[x].hex == vh) {
              occ = true;
              break;
            }
          }
          if (occ) continue;
          GameState trial = clone;
          Action a{};
          a.type = ACT_ADVANCE_AFTER_COMBAT;
          a.unitId = uid;
          a.toHex = vh;
          applyActionMutating(sc, trial, a);
          double v = evaluateBoardState(sc, trial, advSide, w);
          if (v > bestVal) {
            bestVal = v;
            bestAct = a;
          }
        }
      }
      applyActionMutating(sc, clone, bestAct);
    } else if (pc.kind == PEND_BOMBARD_RETREAT) {
      Action a{};
      a.type = ACT_BOMBARD_RETREAT;
      a.unitId = pc.unitIds[0];
      a.toHex = -1;
      applyActionMutating(sc, clone, a);
    }
  }
}

inline double bestFollowUpCombatSwing(
    const ScenarioData& sc, const GameState& st, uint8_t side) {
  uint8_t enemy = otherSide(side);
  uint8_t availAtt[MAX_UNITS], availDef[MAX_UNITS];
  int attCnt = 0, defCnt = 0;
  for (int i = 0; i < sc.numUnits; ++i) {
    if (!isUnitOnMap(st.units[i])) continue;
    if (sc.units[i].side == side) {
      if (!(st.units[i].flags & UFLAG_HAS_ATTACKED)) availAtt[attCnt++] = static_cast<uint8_t>(i);
    } else {
      if (!st.attackedDefMask.test(i)) availDef[defCnt++] = static_cast<uint8_t>(i);
    }
  }
  if (attCnt == 0 || defCnt == 0) return 0.0;

  Bitset1088 enemyZoc;
  computeZocSet(sc, st, enemy, enemyZoc);
  double bestSwing = 0.0;

  for (int di = 0; di < defCnt; ++di) {
    uint8_t did = availDef[di];
    int dh = st.units[did].hex;
    uint8_t adjIds[8], bombIds[8];
    int adjCnt = 0, bombCnt = 0;
    for (int ai = 0; ai < attCnt; ++ai) {
      uint8_t aid = availAtt[ai];
      int ah = st.units[aid].hex;
      if (areInContact(sc, ah, dh)) {
        if (adjCnt < 8) adjIds[adjCnt++] = aid;
      } else if (sc.units[aid].type == UTYPE_ARTILLERY &&
                 canArtilleryBombardHex(sc, ah, dh, enemyZoc)) {
        if (bombCnt < 8) bombIds[bombCnt++] = aid;
      }
    }
    if (adjCnt == 0 && bombCnt == 0) continue;
    uint8_t dArr[1] = {did};
    AttackPreview p = previewAttack(sc, st, adjIds, adjCnt, bombIds, bombCnt, dArr, 1, 0);
    if (!p.legal) continue;
    double sw = p.expectedDefenderLoss - p.expectedAttackerLoss * 1.15;
    if (adjCnt == 0) sw += 0.35;
    if (sw > bestSwing) bestSwing = sw;
  }
  return bestSwing;
}

inline double expectimaxAttackValue(
    const ScenarioData& sc, const GameState& st, const Action& act,
    uint8_t side, const SearchEvalWeights& w, bool includeFollowUp = false) {
  AttackPreview prev = previewAttack(sc, st, act.attIds, act.attCount,
                                     act.bombIds, act.bombCount,
                                     act.defIds, act.defCount, act.reduceOddsSteps);
  if (!prev.legal) return -1e9;

  // Group die faces by unique CombatResultCode in order of first appearance
  uint8_t codes[6];
  int counts[6];
  int sampleDie[6];
  int uniqueCnt = 0;
  for (int d = 1; d <= 6; ++d) {
    uint8_t code = crtLookup(prev.finalColumn, d);
    int found = -1;
    for (int u = 0; u < uniqueCnt; ++u) {
      if (codes[u] == code) {
        found = u;
        break;
      }
    }
    if (found >= 0) counts[found]++;
    else {
      codes[uniqueCnt] = code;
      counts[uniqueCnt] = 1;
      sampleDie[uniqueCnt] = d;
      uniqueCnt++;
    }
  }

  const uint32_t* fixedSeeds = getFixedDieSeeds();
  double ev = 0.0;
  for (int u = 0; u < uniqueCnt; ++u) {
    GameState clone = st;
    clone.rngState = fixedSeeds[sampleDie[u]];
    applyActionMutating(sc, clone, act);
    settlePendingCombatInClone(sc, clone, w);
    double val = evaluateBoardState(sc, clone, side, w);
    if (includeFollowUp && w.voluntaryOddsWeight > 0.0) {
      val += bestFollowUpCombatSwing(sc, clone, side) * 0.22 * w.voluntaryOddsWeight;
    }
    ev += (static_cast<double>(counts[u]) / 6.0) * val;
  }

  if (prev.finalColumn <= 2) ev -= w.badOddsPenalty * 2.0;
  else if (prev.finalColumn == 3) ev -= w.badOddsPenalty * 0.6;
  return ev;
}

inline int16_t sectorTarget(
    const ScenarioData& sc, const GameState& st, int uid, uint8_t side,
    int cordonSealedRows, int trappedSouthCs) {
  if (sc.useGenericScoring) {
    int curHex = st.units[uid].hex >= 0 ? st.units[uid].hex : sc.units[uid].entryHex;
    if (curHex < 0) curHex = sc.genericObjHex[0];
    if (side == SIDE_FRENCH) {
      int16_t bestHex = sc.genericObjHex[0];
      int bestD = 999999;
      for (int s = 0; s < sc.numObjSlots; ++s) {
        if (st.objControl[s] == SIDE_FRENCH) continue;
        int d = hexDistance(sc, curHex, sc.genericObjHex[s]);
        if (d < bestD) {
          bestD = d;
          bestHex = sc.genericObjHex[s];
        }
      }
      return bestHex;
    } else {
      int16_t bestLost = -1;
      int bestLostD = 999999;
      int16_t bestGuard = sc.genericObjHex[0];
      int bestGuardD = 999999;
      for (int s = 0; s < sc.numObjSlots; ++s) {
        if (sc.objInitOwner[s] != SIDE_ALLIED) continue;
        int d = hexDistance(sc, curHex, sc.genericObjHex[s]);
        if (st.objControl[s] != SIDE_ALLIED && d < bestLostD) {
          bestLostD = d;
          bestLost = sc.genericObjHex[s];
        }
        if (d < bestGuardD) {
          bestGuardD = d;
          bestGuard = sc.genericObjHex[s];
        }
      }
      return bestLost >= 0 ? bestLost : bestGuard;
    }
  }
  const UnitDef& uDef = sc.units[uid];
  uint8_t rg = sc.parents[uDef.parentIdx].roleGroup;

  if (side == SIDE_FRENCH) {
    if (rg == PG_FR_HOLD || rg == PG_FR_FRIANT) {
      if (uDef.specialTag == 1) return sc.h724; // au-fr-legrand
      if (uDef.specialTag == 2) {              // au-fr-margaron
        bool nearSok = false;
        for (int e = 0; e < sc.numUnits; ++e) {
          if (isUnitOnMap(st.units[e]) && sc.units[e].side == SIDE_ALLIED &&
              hexDistance(sc, st.units[e].hex, sc.h723) <= 2) {
            nearSok = true;
            break;
          }
        }
        return nearSok ? sc.h623 : sc.h525;
      }
      return sc.h527;
    }
    if (rg == PG_FR_LANNES) {
      return st.objControl[OBJ_SANTON] != SIDE_FRENCH ? sc.objHex[OBJ_SANTON]
                                                      : sc.objHex[OBJ_BLASOWITZ];
    }
    if (rg == PG_FR_MURAT) {
      return st.objControl[OBJ_BLASOWITZ] != SIDE_FRENCH ? sc.objHex[OBJ_BLASOWITZ]
                                                         : sc.objHex[OBJ_HOLUBITZ];
    }

    auto pickCordonAnchor = [&](int16_t fallback) -> int16_t {
      if (trappedSouthCs < 8) return fallback;
      Bitset1088 frOcc;
      frOcc.clear();
      for (int i = 0; i < sc.numUnits; ++i) {
        if (i != uid && isUnitOnMap(st.units[i]) && sc.units[i].side == SIDE_FRENCH) {
          frOcc.set(st.units[i].hex);
        }
      }
      int16_t open[3];
      int openCnt = 0;
      for (int i = 0; i < 3; ++i) {
        if (sc.cordonAnchors[i] >= 0 && !frOcc.test(sc.cordonAnchors[i])) {
          open[openCnt++] = sc.cordonAnchors[i];
        }
      }
      if (openCnt == 0) return sc.h1426;
      if (st.units[uid].hex < 0) return open[0];
      int16_t best = open[0];
      int bestD = hexDistance(sc, st.units[uid].hex, best);
      for (int i = 1; i < openCnt; ++i) {
        int d = hexDistance(sc, st.units[uid].hex, open[i]);
        if (d < bestD) {
          bestD = d;
          best = open[i];
        }
      }
      return best;
    };

    if (rg == PG_FR_ST_HILAIRE || rg == PG_FR_VANDAMME) {
      if (st.objControl[OBJ_PRATZEN_VILLAGE] != SIDE_FRENCH) return sc.objHex[OBJ_PRATZEN_VILLAGE];
      if (st.objControl[OBJ_PRATZEN_SUMMIT] != SIDE_FRENCH) return sc.objHex[OBJ_PRATZEN_SUMMIT];
      return pickCordonAnchor(sc.h1426);
    }
    if (rg == PG_FR_BERNADOTTE) {
      if (st.objControl[OBJ_PRATZEN_VILLAGE] != SIDE_FRENCH) return sc.objHex[OBJ_PRATZEN_VILLAGE];
      if (st.turn >= 5 && trappedSouthCs >= 10 && cordonSealedRows < 7) {
        return pickCordonAnchor(sc.objHex[OBJ_BLASOWITZ]);
      }
      return sc.objHex[OBJ_BLASOWITZ];
    }
    if (st.objControl[OBJ_PRATZEN_SUMMIT] != SIDE_FRENCH) return sc.objHex[OBJ_PRATZEN_SUMMIT];
    if (st.turn >= 5 && trappedSouthCs >= 10 && cordonSealedRows < 7) {
      return pickCordonAnchor(sc.objHex[OBJ_HOLUBITZ]);
    }
    if (st.objControl[OBJ_HOLUBITZ] != SIDE_FRENCH) return sc.objHex[OBJ_HOLUBITZ];
    return sc.h1426;
  }

  // Allied
  if (st.turn >= 4 && cordonSealedRows >= 4 &&
      (rg == PG_AL_COL1 || rg == PG_AL_COL2 || rg == PG_AL_COL3)) {
    int h = st.units[uid].hex;
    if (h >= 0 && !(sc.hexFlags[h] & HFLAG_WEST_BANK)) {
      return hexDistance(sc, h, sc.h1426) <= hexDistance(sc, h, sc.h1423) ? sc.h1426 : sc.h1423;
    }
  }
  if (rg == PG_AL_KIENMAYER || rg == PG_AL_COL1 || rg == PG_AL_COL2) return sc.h324;
  if (rg == PG_AL_COL3) {
    if (uDef.type == UTYPE_ARTILLERY) return sc.objHex[OBJ_PRATZEN_SUMMIT];
    return st.objControl[OBJ_PRATZEN_VILLAGE] == SIDE_FRENCH ? sc.objHex[OBJ_PRATZEN_VILLAGE]
                                                             : sc.h723;
  }
  if (rg == PG_AL_COL4 || rg == PG_AL_RU_GUARD) {
    return st.objControl[OBJ_PRATZEN_VILLAGE] == SIDE_FRENCH ? sc.objHex[OBJ_PRATZEN_VILLAGE]
                                                             : sc.objHex[OBJ_PRATZEN_SUMMIT];
  }
  if (rg == PG_AL_BAGRATION || rg == PG_AL_COL5) {
    return st.objControl[OBJ_SANTON] == SIDE_FRENCH ? sc.objHex[OBJ_SANTON] : sc.objHex[OBJ_ZURAN];
  }
  return sc.objHex[OBJ_PRATZEN_SUMMIT];
}

inline int objVpValue(const ScenarioData& sc, int h) {
  int slot = sc.hexObjSlot[h];
  if (slot < 0) return 0;
  if (sc.useGenericScoring) return sc.objHeuristicVp[slot];
  static constexpr int VP[7] = {10, 10, 6, 6, 5, 3, 3};
  return VP[slot];
}

struct PostMoveEvalResult {
  double totalScore;
  uint8_t flaggedIds[MAX_UNITS];
  int flaggedCount;
};

inline PostMoveEvalResult evaluatePostMovementWithCombat(
    const ScenarioData& sc, const GameState& postMoveState, uint8_t side,
    const SearchEvalWeights& w, const EnemyThreatMap* threatMap) {
  uint8_t enemy = otherSide(side);
  double jointW = w.jointPlanWeight > 0.0 ? w.jointPlanWeight : 1.0;
  double threatW = w.threatAvoidWeight;

  double boardVal = evaluateBoardState(sc, postMoveState, side, w);

  GameState sim = postMoveState;
  Action endM{};
  endM.type = ACT_END_MOVEMENT;
  applyActionMutating(sc, sim, endM);

  uint8_t remAtt[MAX_UNITS], remDef[MAX_UNITS];
  int remAttCnt = 0, remDefCnt = 0;
  getRemainingObligations(sc, sim, remAtt, remAttCnt, remDef, remDefCnt);

  Bitset1088 enemyZoc, friendlyZoc, friendlyOcc, enemyOcc;
  computeZocSet(sc, sim, enemy, enemyZoc);
  computeZocSet(sc, sim, side, friendlyZoc);
  friendlyOcc.clear();
  enemyOcc.clear();

  uint8_t actFr[MAX_UNITS], actEn[MAX_UNITS];
  int actFrCnt = 0, actEnCnt = 0;
  for (int i = 0; i < sc.numUnits; ++i) {
    if (!isUnitOnMap(sim.units[i])) continue;
    if (sc.units[i].side == side) {
      actFr[actFrCnt++] = static_cast<uint8_t>(i);
      friendlyOcc.set(sim.units[i].hex);
    } else {
      actEn[actEnCnt++] = static_cast<uint8_t>(i);
      enemyOcc.set(sim.units[i].hex);
    }
  }

  auto isRetreatTrapped = [&](int eHex, uint8_t eType) -> bool {
    uint8_t flag = (eType == UTYPE_ARTILLERY) ? EFLAG_CROSS_ARTY : EFLAG_CROSS_INFCAV;
    int n = sc.numNeighbors[eHex];
    for (int k = 0; k < n; ++k) {
      if (!(sc.edgeFlags[eHex][k] & flag)) continue;
      int nb = sc.neighbors[eHex][k];
      if (friendlyOcc.test(nb) || enemyOcc.test(nb) || friendlyZoc.test(nb)) continue;
      return false;
    }
    return true;
  };

  auto scoreCombatPackage = [&](const uint8_t* attIds, int attCnt, const uint8_t* bombIds,
                                int bombCnt, uint8_t defId, bool mandatory,
                                bool& outBadOdds) -> double {
    const UnitDef& defDef = sc.units[defId];
    const ParentDef& defPDef = sc.parents[defDef.parentIdx];
    const ParentState& defPSt = sim.parents[defDef.parentIdx];
    int defHex = sim.units[defId].hex;

    uint8_t dArr[1] = {defId};
    AttackPreview prev = previewAttack(sc, sim, attIds, attCnt, bombIds, bombCnt, dArr, 1, 0);
    int netColIdx = prev.finalColumn;
    if (!prev.legal) {
      int attCs = 0, maxAttElev = -1;
      bool anyAttDemor = false;
      for (int i = 0; i < attCnt; ++i) {
        int aid = attIds[i];
        attCs += sc.units[aid].combatStrength;
        int el = sc.hexElev[sim.units[aid].hex];
        if (el > maxAttElev) maxAttElev = el;
        if (sim.parents[sc.units[aid].parentIdx].flags & PFLAG_DEMORALIZED) anyAttDemor = true;
      }
      for (int i = 0; i < bombCnt; ++i) attCs += sc.units[bombIds[i]].combatStrength;
      int defCs = defDef.combatStrength * (isDefenseDoubled(sc, defHex) ? 2 : 1);
      int idxCol = computeBaseOddsColumn(attCs, defCs > 1 ? defCs : 1);
      if (attCnt > 0 && maxAttElev < sc.hexElev[defHex]) idxCol--;
      if (anyAttDemor) idxCol--;
      if (defPSt.flags & PFLAG_DEMORALIZED) idxCol++;
      netColIdx = clampCol(idxCol);
    }

    bool trapped = isRetreatTrapped(defHex, defDef.type);
    int defObj = objVpValue(sc, defHex);
    bool defWouldBreak = !(defPSt.flags & PFLAG_DEMORALIZED) &&
                         defPSt.strain + defDef.combatStrength >= defPDef.cohesionThreshold;
    double defBreakVal = defWouldBreak ? defPDef.demoralizeVp * 0.75 : 0.0;

    int totalAttCs = 0;
    int minAttCs = 1000000;
    double attBreakRisk = 0.0;
    bool hasGuardOrNearBreak = false;
    for (int i = 0; i < attCnt; ++i) {
      const UnitDef& ad = sc.units[attIds[i]];
      const ParentDef& ap = sc.parents[ad.parentIdx];
      const ParentState& as = sim.parents[ad.parentIdx];
      totalAttCs += ad.combatStrength;
      if (ad.combatStrength < minAttCs) minAttCs = ad.combatStrength;
      double tierMult = ap.isGuard ? 1.65 : 1.0;
      if (!(as.flags & PFLAG_DEMORALIZED) && as.strain + ad.combatStrength >= ap.cohesionThreshold) {
        attBreakRisk += ap.demoralizeVp * 0.85 * tierMult;
        hasGuardOrNearBreak = true;
      } else if (ap.isGuard) {
        attBreakRisk += 2.2;
        hasGuardOrNearBreak = true;
      }
    }
    if (minAttCs == 1000000) minAttCs = 0;

    double ev = 0.0;
    bool isPureBombard = (attCnt == 0);
    for (int d = 1; d <= 6; ++d) {
      uint8_t code = crtLookup(netColIdx, d);
      if (code == CR_DE) {
        ev += (defDef.combatStrength * 1.25 + defObj * 0.9 + defBreakVal) / 6.0;
      } else if (code == CR_DR) {
        if (trapped && !isPureBombard) {
          ev += (defDef.combatStrength * 1.25 + defObj * 0.9 + defBreakVal) / 6.0;
        } else {
          ev += (defDef.combatStrength * 0.35 + defObj * 0.65 + (defWouldBreak ? 1.2 : 0.0)) / 6.0;
        }
      } else if (code == CR_EE) {
        if (isPureBombard) {
          ev += (defDef.combatStrength * 0.15) / 6.0;
        } else {
          ev += (defDef.combatStrength * 1.0 - minAttCs * 1.2 + defBreakVal * 0.6 -
                 attBreakRisk * 0.45) /
                6.0;
        }
      } else if (code == CR_AR) {
        if (!isPureBombard) {
          ev -= (totalAttCs * 0.25 + (hasGuardOrNearBreak ? 0.9 : 0.2)) / 6.0;
        }
      } else if (code == CR_AE) {
        if (!isPureBombard) {
          ev -= (totalAttCs * 1.45 + attBreakRisk * 1.35) / 6.0;
        }
      }
    }

    if (mandatory && netColIdx <= 2) ev -= w.badOddsPenalty * 3.5;
    else if (mandatory && netColIdx == 3) ev -= w.badOddsPenalty * 1.5;

    outBadOdds = mandatory && !isPureBombard &&
                 (netColIdx <= 3 || (netColIdx == 4 && (hasGuardOrNearBreak || ev < -0.8)));
    return ev;
  };

  // Sort mandatory defenders by descending objective VP (stable sort matches JS Array.sort)
  std::stable_sort(remDef, remDef + remDefCnt, [&](uint8_t a, uint8_t b) {
    return objVpValue(sc, sim.units[a].hex) > objVpValue(sc, sim.units[b].hex);
  });

  int8_t mandDefRank[MAX_UNITS];
  for (int i = 0; i < sc.numUnits; ++i) mandDefRank[i] = -1;
  for (int i = 0; i < remDefCnt; ++i) mandDefRank[remDef[i]] = static_cast<int8_t>(i);

  UnitMask usedAtt, usedBomb, flaggedMask;
  usedAtt.clear();
  usedBomb.clear();
  flaggedMask.clear();
  PostMoveEvalResult out{};
  out.flaggedCount = 0;
  double combatSwing = 0.0;

  for (int mi = 0; mi < remDefCnt; ++mi) {
    uint8_t eid = remDef[mi];
    int eHex = sim.units[eid].hex;
    uint8_t adjAtt[8];
    int adjAttCnt = 0;

    for (int fi = 0; fi < actFrCnt; ++fi) {
      uint8_t fid = actFr[fi];
      if (usedAtt.test(fid)) continue;
      int fHex = sim.units[fid].hex;
      if (!areInContact(sc, fHex, eHex)) continue;
      // Check if sole cover for any later mandatory defender
      bool isSoleElsewhere = false;
      for (int mj = mi + 1; mj < remDefCnt; ++mj) {
        uint8_t oe = remDef[mj];
        int oeHex = sim.units[oe].hex;
        if (!areInContact(sc, fHex, oeHex)) continue;
        bool hasOther = false;
        for (int fk = 0; fk < actFrCnt; ++fk) {
          uint8_t ofid = actFr[fk];
          if (ofid == fid || usedAtt.test(ofid)) continue;
          if (areInContact(sc, sim.units[ofid].hex, oeHex)) {
            hasOther = true;
            break;
          }
        }
        if (!hasOther) {
          isSoleElsewhere = true;
          break;
        }
      }
      if (!isSoleElsewhere && adjAttCnt < 8) adjAtt[adjAttCnt++] = fid;
    }

    uint8_t freeBomb[8];
    int freeBombCnt = 0;
    for (int fi = 0; fi < actFrCnt; ++fi) {
      uint8_t fid = actFr[fi];
      if (usedAtt.test(fid) || usedBomb.test(fid)) continue;
      if (sc.units[fid].type != UTYPE_ARTILLERY) continue;
      if (canArtilleryBombardHex(sc, sim.units[fid].hex, eHex, enemyZoc) && freeBombCnt < 8) {
        freeBomb[freeBombCnt++] = fid;
      }
    }

    if (adjAttCnt == 0 && freeBombCnt == 0) continue;
    for (int i = 0; i < adjAttCnt; ++i) usedAtt.set(adjAtt[i]);
    for (int i = 0; i < freeBombCnt; ++i) usedBomb.set(freeBomb[i]);

    bool badOdds = false;
    combatSwing += scoreCombatPackage(adjAtt, adjAttCnt, freeBomb, freeBombCnt, eid, true, badOdds);
    if (badOdds) {
      for (int i = 0; i < adjAttCnt; ++i) {
        if (!flaggedMask.test(adjAtt[i])) {
          flaggedMask.set(adjAtt[i]);
          out.flaggedIds[out.flaggedCount++] = adjAtt[i];
        }
      }
    }
  }

  // Remaining unused free artillery pure bombardment
  for (int fi = 0; fi < actFrCnt; ++fi) {
    uint8_t fid = actFr[fi];
    if (usedAtt.test(fid) || usedBomb.test(fid)) continue;
    if (sc.units[fid].type != UTYPE_ARTILLERY) continue;
    int fHex = sim.units[fid].hex;
    if (enemyZoc.test(fHex)) continue;
    double bestBombEv = 0.0;
    for (int ei = 0; ei < actEnCnt; ++ei) {
      uint8_t eid = actEn[ei];
      if (mandDefRank[eid] >= 0) continue;
      if (!canArtilleryBombardHex(sc, fHex, sim.units[eid].hex, enemyZoc)) continue;
      bool dummy = false;
      double ev = scoreCombatPackage(nullptr, 0, &fid, 1, eid, false, dummy);
      if (ev > bestBombEv) bestBombEv = ev;
    }
    if (bestBombEv > 0.0) {
      combatSwing += bestBombEv;
      usedBomb.set(fid);
    }
  }

  double exposurePen = 0.0;
  if (threatW > 0.0 && threatMap) {
    for (int fi = 0; fi < actFrCnt; ++fi) {
      uint8_t fid = actFr[fi];
      const UnitDef& fDef = sc.units[fid];
      const ParentDef& pDef = sc.parents[fDef.parentIdx];
      const ParentState& pSt = postMoveState.parents[fDef.parentIdx];
      int fh = sim.units[fid].hex;
      double topIn = threatMap->artyByHex[fh];
      int cnt = threatMap->topManCount[fh] < 2 ? threatMap->topManCount[fh] : 2;
      for (int k = 0; k < cnt; ++k) topIn += threatMap->topMan[fh][k];
      if (topIn <= 0.0) continue;
      double myDef = fDef.combatStrength * (isDefenseDoubled(sc, fh) ? 2.0 : 1.0);
      double ratio = topIn / (myDef > 1.0 ? myDef : 1.0);
      bool nearBreak = !(pSt.flags & PFLAG_DEMORALIZED) && pSt.strain >= pDef.cohesionThreshold - 2;
      if (ratio >= 3.2 && (fDef.combatStrength <= 2 || pDef.isGuard || nearBreak)) {
        double mult = pDef.isGuard ? 1.6 : (nearBreak ? 1.3 : 1.0);
        exposurePen += (ratio - 2.4) * 0.65 * mult;
        if (out.flaggedCount < 6 && ratio >= 3.8 && !flaggedMask.test(fid)) {
          flaggedMask.set(fid);
          out.flaggedIds[out.flaggedCount++] = fid;
        }
      }
    }
  }

  out.totalScore = boardVal + combatSwing * 0.45 * jointW - exposurePen * 0.3 * threatW;
  return out;
}

struct RolloutMoveCtx {
  const Bitset1088* enemyZoc;
  const uint8_t* actEn;
  int actEnCnt;
  const Bitset1088* enemyOcc;
  const uint8_t* actFr;
  int actFrCnt;
  const Bitset1088* friendlyOcc;
  const Bitset1088* friendlyZoc;
  CordonSignal cordonBefore;
  int16_t target;
};

inline bool isBridgeHex(const ScenarioData& sc, int h) {
  return h == sc.bridgeHeads[0] || h == sc.bridgeHeads[1] || h == sc.bridgeHeads[2] ||
         h == sc.bridgeHeads[3];
}
inline bool isCordonAnchorHex(const ScenarioData& sc, int h) {
  return h == sc.cordonAnchors[0] || h == sc.cordonAnchors[1] || h == sc.cordonAnchors[2];
}
inline bool isCriticalObjHex(const ScenarioData& sc, int h) {
  int slot = sc.hexObjSlot[h];
  if (sc.useGenericScoring) return slot >= 0;
  return slot >= 0 && slot <= 4; // PV, PS, Santon, Schlapanitz, Zuran
}

inline double scoreMoveStep(
    const ScenarioData& sc, const GameState& st, int uid, int dstHex, uint8_t side,
    const SearchEvalWeights& w, const EnemyThreatMap* threatMap,
    const UnitMask& clusterTargets, bool avoidEzoc, const RolloutMoveCtx& ctx) {
  const UnitState& u = st.units[uid];
  if (u.hex < 0) return -1e9;
  int curHex = u.hex;

  if (avoidEzoc && ctx.enemyZoc->test(dstHex) && !ctx.enemyZoc->test(curHex)) return -1e6;

  const UnitDef& uDef = sc.units[uid];
  const ParentDef& pDef = sc.parents[uDef.parentIdx];
  const ParentState& pSt = st.parents[uDef.parentIdx];

  double score = static_cast<double>(hexDistance(sc, curHex, ctx.target) -
                                     hexDistance(sc, dstHex, ctx.target)) *
                 1.6 * w.objectiveWeight;
  score += static_cast<double>(static_cast<int>(sc.hexElev[dstHex]) -
                               static_cast<int>(sc.hexElev[curHex])) *
           w.elevationWeight;
  int defDelta = (isDefenseDoubled(sc, dstHex) ? 1 : 0) - (isDefenseDoubled(sc, curHex) ? 1 : 0);
  score += static_cast<double>(defDelta) * w.terrainWeight;

  if (dstHex == sc.objHex[OBJ_PRATZEN_VILLAGE] || dstHex == sc.objHex[OBJ_PRATZEN_SUMMIT]) {
    score += 3.2 * w.objectiveWeight;
  }
  if (side == SIDE_ALLIED &&
      (dstHex == sc.objHex[OBJ_SANTON] || dstHex == sc.objHex[OBJ_SCHLAPANITZ] ||
       dstHex == sc.objHex[OBJ_ZURAN])) {
    score += 3.5 * w.objectiveWeight;
  }
  if (side == SIDE_FRENCH &&
      (dstHex == sc.objHex[OBJ_BLASOWITZ] || dstHex == sc.objHex[OBJ_HOLUBITZ])) {
    score += 2.6 * w.objectiveWeight;
  }
  if (!sc.useGenericScoring && side == SIDE_ALLIED && uDef.type == UTYPE_INFANTRY &&
      (sc.hexFlags[dstHex] & HFLAG_WEST_BANK) && !(sc.hexFlags[curHex] & HFLAG_WEST_BANK)) {
    score += 3.0 * w.operationalThrustWeight;
  }
  if (sc.useGenericScoring && sc.penCapVp > 0 && side == sc.penSide &&
      (sc.penTypeMask & (1u << uDef.type)) &&
      (sc.hexFlags[dstHex] & HFLAG_WEST_BANK) && !(sc.hexFlags[curHex] & HFLAG_WEST_BANK)) {
    score += 2.6 * w.operationalThrustWeight;
  }

  if (w.objGuardWeight > 0.0) {
    bool curCrit = isCriticalObjHex(sc, curHex);
    bool dstCrit = isCriticalObjHex(sc, dstHex);
    if (curCrit && !dstCrit) {
      bool otherCovers = false;
      for (int i = 0; i < ctx.actFrCnt; ++i) {
        int fid = ctx.actFr[i];
        if (fid == uid) continue;
        int fh = st.units[fid].hex;
        if (fh == curHex || areInContact(sc, fh, curHex)) {
          otherCovers = true;
          break;
        }
      }
      if (!otherCovers) {
        bool enemyThr = false;
        for (int i = 0; i < ctx.actEnCnt; ++i) {
          int eid = ctx.actEn[i];
          if (sc.units[eid].type != UTYPE_ARTILLERY &&
              hexDistance(sc, st.units[eid].hex, curHex) <= sc.units[eid].movementAllowance + 1) {
            enemyThr = true;
            break;
          }
        }
        if (enemyThr) score -= 6.5 * w.objGuardWeight;
      }
    }
    if (!curCrit && dstCrit && st.objControl[sc.hexObjSlot[dstHex]] == side) {
      bool enemyThr = false;
      for (int i = 0; i < ctx.actEnCnt; ++i) {
        int eid = ctx.actEn[i];
        if (sc.units[eid].type != UTYPE_ARTILLERY &&
            hexDistance(sc, st.units[eid].hex, dstHex) <= sc.units[eid].movementAllowance) {
          enemyThr = true;
          break;
        }
      }
      if (enemyThr) score += 3.2 * w.objGuardWeight;
    }
  }

  if (side == SIDE_FRENCH && w.bridgeDefenseWeight > 0.0 && st.turn <= 7) {
    bool curB = isBridgeHex(sc, curHex);
    bool dstB = isBridgeHex(sc, dstHex);
    if (curB && !dstB) {
      bool near = false;
      for (int i = 0; i < ctx.actEnCnt; ++i) {
        int eid = ctx.actEn[i];
        if (sc.units[eid].type == UTYPE_INFANTRY && hexDistance(sc, st.units[eid].hex, curHex) <= 4) {
          near = true;
          break;
        }
      }
      if (near) score -= 4.2 * w.bridgeDefenseWeight;
    }
    if (!curB && dstB) {
      bool near = false;
      for (int i = 0; i < ctx.actEnCnt; ++i) {
        int eid = ctx.actEn[i];
        if (sc.units[eid].type == UTYPE_INFANTRY && hexDistance(sc, st.units[eid].hex, dstHex) <= 4) {
          near = true;
          break;
        }
      }
      if (near) score += 2.6 * w.bridgeDefenseWeight;
    }
  }

  if (side == SIDE_FRENCH && w.cordonWeight > 0.0 && st.turn >= 3 &&
      ctx.cordonBefore.trappedSouthCs >= 8) {
    bool curA = isCordonAnchorHex(sc, curHex);
    bool dstA = isCordonAnchorHex(sc, dstHex);
    if (dstA && !curA) score += 2.8 * w.cordonWeight;
    else if (curA && !dstA && st.turn >= 5) score -= 2.4 * w.cordonWeight;
    int dc = sc.hexCol[dstHex], dr = sc.hexRow[dstHex];
    if (dc >= 13 && dc <= 16 && dr >= 20 && dr <= 27) {
      int newly = 0, prevC = 0;
      for (int i = 0; i < 8; ++i) {
        int ch = sc.cordonHexes[i];
        if (ch < 0) continue;
        if (ch == dstHex || areInContact(sc, dstHex, ch)) newly++;
        if (ch == curHex || areInContact(sc, curHex, ch)) prevC++;
      }
      score += static_cast<double>(newly - prevC) * 0.75 * w.cordonWeight;
    }
  }

  if ((sc.hexFlags[curHex] & HFLAG_OBJECTIVE_TAG) && !(sc.hexFlags[dstHex] & HFLAG_OBJECTIVE_TAG)) {
    score -= 2.8 * w.objectiveWeight;
  }

  bool nearBreak = !(pSt.flags & PFLAG_DEMORALIZED) && pSt.strain >= pDef.cohesionThreshold - 2;
  if (w.cohesionProtectWeight > 0.0 && nearBreak && defDelta > 0) {
    score += 0.9 * w.cohesionProtectWeight;
  }

  if (w.flankGuardWeight > 0.0 && uDef.type != UTYPE_ARTILLERY) {
    int adjFr = 0;
    for (int i = 0; i < ctx.actFrCnt; ++i) {
      int fid = ctx.actFr[i];
      if (fid != uid && areInContact(sc, dstHex, st.units[fid].hex)) adjFr++;
    }
    score += static_cast<double>(adjFr < 2 ? adjFr : 2) * 0.32 * w.flankGuardWeight;
  }

  bool launchingStrongAttack = false;

  if (uDef.type == UTYPE_ARTILLERY) {
    if (ctx.enemyZoc->test(dstHex)) {
      score -= 6.5;
    } else {
      if (sc.hexElev[dstHex] == ELEV_CREST) score += 2.0 * w.elevationWeight;
      int targetsInRange = 0, strongpoint = 0, clusterInRange = 0;
      for (int i = 0; i < ctx.actEnCnt; ++i) {
        int eid = ctx.actEn[i];
        int eh = st.units[eid].hex;
        if (!sc.artyCanBombard[dstHex].test(eh)) continue;
        targetsInRange++;
        if (isDefenseDoubled(sc, eh) || sc.hexElev[eh] != ELEV_LOW ||
            (sc.hexFlags[eh] & HFLAG_OBJECTIVE_TAG)) {
          strongpoint++;
        }
        if (clusterTargets.test(eid)) clusterInRange++;
      }
      double gateScale = w.combinedArmsGateWeight > 0.35 ? w.combinedArmsGateWeight : 0.35;
      score += static_cast<double>(targetsInRange < 3 ? targetsInRange : 3) * 0.9 +
               static_cast<double>(strongpoint < 2 ? strongpoint : 2) * 1.15 * gateScale +
               static_cast<double>(clusterInRange) * 1.4;
    }
  } else {
    if (ctx.enemyZoc->test(dstHex)) {
      uint8_t adjEn[8];
      int adjEnCnt = 0;
      int localEnemyDefCs = 0;
      int minEnemyElev = 2;
      bool joiningCluster = false;
      bool defDemor = false;
      bool enemyNearBreak = false;

      for (int i = 0; i < ctx.actEnCnt; ++i) {
        int eid = ctx.actEn[i];
        int eh = st.units[eid].hex;
        if (!areInContact(sc, dstHex, eh)) continue;
        if (adjEnCnt < 8) adjEn[adjEnCnt++] = static_cast<uint8_t>(eid);
        const UnitDef& ed = sc.units[eid];
        localEnemyDefCs += ed.combatStrength * (isDefenseDoubled(sc, eh) ? 2 : 1);
        if (sc.hexElev[eh] < minEnemyElev) minEnemyElev = sc.hexElev[eh];
        if (clusterTargets.test(eid)) joiningCluster = true;
        const ParentState& es = st.parents[ed.parentIdx];
        if (es.flags & PFLAG_DEMORALIZED) defDemor = true;
        else if (es.strain >= sc.parents[ed.parentIdx].cohesionThreshold - 2) enemyNearBreak = true;
      }

      int alreadyAdjCs = 0, potentialFollowupCs = 0, bombardSupportCs = 0;
      int maxAttElev = sc.hexElev[dstHex];

      for (int i = 0; i < ctx.actFrCnt; ++i) {
        int fid = ctx.actFr[i];
        if (fid == uid) continue;
        const UnitDef& fd = sc.units[fid];
        const UnitState& fu = st.units[fid];
        if (fd.type == UTYPE_ARTILLERY) {
          if (!ctx.enemyZoc->test(fu.hex)) {
            for (int j = 0; j < adjEnCnt; ++j) {
              if (sc.artyCanBombard[fu.hex].test(st.units[adjEn[j]].hex)) {
                bombardSupportCs += fd.combatStrength;
                break;
              }
            }
          }
          continue;
        }
        bool isAdj = false;
        for (int j = 0; j < adjEnCnt; ++j) {
          if (areInContact(sc, fu.hex, st.units[adjEn[j]].hex)) {
            isAdj = true;
            break;
          }
        }
        if (isAdj) {
          alreadyAdjCs += fd.combatStrength;
          if (sc.hexElev[fu.hex] > maxAttElev) maxAttElev = sc.hexElev[fu.hex];
        } else if (!(fu.flags & UFLAG_HAS_MOVED) && !ctx.enemyZoc->test(fu.hex) &&
                   !isUnitHeldByMorningFog(sc, st, fid)) {
          for (int j = 0; j < adjEnCnt; ++j) {
            if (hexDistance(sc, fu.hex, st.units[adjEn[j]].hex) <= 3) {
              potentialFollowupCs += fd.combatStrength;
              break;
            }
          }
        }
      }

      double combinedAttCs = static_cast<double>(uDef.combatStrength + alreadyAdjCs) +
                             static_cast<double>(potentialFollowupCs) * 0.55 +
                             static_cast<double>(bombardSupportCs) * 0.95;
      double effectiveRatio = combinedAttCs / static_cast<double>(localEnemyDefCs > 1 ? localEnemyDefCs : 1);
      int uphillShift = (maxAttElev < minEnemyElev) ? -1 : 0;

      if (w.combinedArmsGateWeight > 0.0 && minEnemyElev > 0 && sc.hexElev[dstHex] >= minEnemyElev) {
        score += 2.3 * w.elevationWeight * w.combinedArmsGateWeight;
      }
      if (joiningCluster && effectiveRatio >= 1.1) {
        score += 1.85 * w.concentrationWeight;
      }

      int baseColIdx = effectiveRatio >= 6.0 ? 9
                     : effectiveRatio >= 5.0 ? 8
                     : effectiveRatio >= 4.0 ? 7
                     : effectiveRatio >= 3.0 ? 6
                     : effectiveRatio >= 2.0 ? 5
                     : effectiveRatio >= 1.0 ? 4
                     : effectiveRatio >= 0.5 ? 3
                     : effectiveRatio >= (1.0 / 3.0) ? 2
                     : effectiveRatio >= 0.25 ? 1 : 0;
      int netColIdx = clampCol(baseColIdx + uphillShift + (defDemor ? 1 : 0) +
                               ((pSt.flags & PFLAG_DEMORALIZED) ? -1 : 0));
      double adjRatio = uphillShift < 0 ? effectiveRatio * 0.62 : effectiveRatio;
      if (netColIdx >= 5) launchingStrongAttack = true;

      if (w.combinedArmsGateWeight > 0.0) {
        double tierMult = pDef.isGuard ? 1.85 : (pDef.demoralizeVp / 6.0);
        if (netColIdx <= 2) {
          score -= 8.5 * w.badOddsPenalty * tierMult * w.combinedArmsGateWeight;
        } else if (netColIdx == 3 &&
                   (uDef.combatStrength >= 5 || tierMult > 1.2 || uphillShift < 0)) {
          score -= 4.2 * w.badOddsPenalty * tierMult * w.combinedArmsGateWeight;
        } else if (netColIdx == 4 && pDef.isGuard && uphillShift < 0) {
          score -= 2.5 * w.badOddsPenalty * w.combinedArmsGateWeight;
        }
      }

      if (w.cohesionProtectWeight > 0.0 && enemyNearBreak && adjRatio >= 1.2) {
        score += 1.1 * w.cohesionProtectWeight;
      }

      if (w.retreatCutWeight > 0.0 && ctx.friendlyZoc && adjRatio >= 1.15) {
        double bestCut = 0.0;
        for (int j = 0; j < adjEnCnt; ++j) {
          int eid = adjEn[j];
          int eh = st.units[eid].hex;
          uint8_t cFlag = (sc.units[eid].type == UTYPE_ARTILLERY) ? EFLAG_CROSS_ARTY : EFLAG_CROSS_INFCAV;
          int safeBefore = 0, safeAfter = 0;
          int n = sc.numNeighbors[eh];
          for (int k = 0; k < n; ++k) {
            if (!(sc.edgeFlags[eh][k] & cFlag)) continue;
            int nb = sc.neighbors[eh][k];
            if (ctx.friendlyOcc->test(nb) && nb != curHex) continue;
            if (nb == dstHex) continue;
            bool inOld = ctx.friendlyZoc->test(nb);
            bool inNew = inOld || areInContact(sc, dstHex, nb);
            if (!ctx.enemyOcc->test(nb)) {
              if (!inOld) safeBefore++;
              if (!inNew) safeAfter++;
            }
          }
          int cut = safeBefore - safeAfter;
          if (cut > 0) {
            double b = (safeAfter == 0) ? 2.1 : static_cast<double>(cut) * 0.55;
            if (b > bestCut) bestCut = b;
          }
        }
        score += bestCut * w.retreatCutWeight;
      }

      if (pSt.flags & PFLAG_DEMORALIZED) {
        score -= pDef.isGuard ? 4.5 : 3.2;
      } else if (nearBreak && adjRatio < 1.5 && w.cohesionProtectWeight > 0.0) {
        score -= 1.8 * w.cohesionProtectWeight;
      } else if (adjRatio >= 1.8) {
        score += w.concentrationWeight * (adjRatio < 2.5 ? adjRatio : 2.5);
      } else if (adjRatio >= 1.0) {
        score += w.concentrationWeight * 0.5;
      } else {
        score -= (1.0 - adjRatio) * 3.5 * w.concentrationWeight;
      }
    } else {
      int nearFr = 0;
      for (int i = 0; i < ctx.actFrCnt; ++i) {
        int fid = ctx.actFr[i];
        if (fid != uid && hexDistance(sc, dstHex, st.units[fid].hex) <= 2) nearFr++;
      }
      score += static_cast<double>(nearFr < 2 ? nearFr : 2) * 0.22 * w.concentrationWeight;
    }
  }

  if (w.threatAvoidWeight > 0.0 && threatMap) {
    auto evalRisk = [&](int hx) -> double {
      int n = sc.numNeighbors[hx];
      int openSides = 0;
      bool higherThanOpen = true;
      bool localAdjInf = false;
      for (int k = 0; k < n; ++k) {
        if (sc.edgeFlags[hx][k] & EFLAG_IMPASSABLE_STREAM) continue;
        int nb = sc.neighbors[hx][k];
        uint8_t nbTer = sc.hexTerrain[nb];
        if (nbTer == TER_POND || nbTer == TER_WOODS) continue;
        if (ctx.friendlyOcc->test(nb) && nb != curHex) {
          for (int fi = 0; fi < ctx.actFrCnt; ++fi) {
            if (st.units[ctx.actFr[fi]].hex == nb) {
              if (sc.units[ctx.actFr[fi]].type == UTYPE_INFANTRY) localAdjInf = true;
              break;
            }
          }
          continue;
        }
        openSides++;
        if (sc.hexElev[nb] >= sc.hexElev[hx]) higherThanOpen = false;
      }
      double incomingCs = threatMap->artyByHex[hx];
      if (openSides > 0) {
        int cap = openSides < 3 ? openSides : 3;
        int cnt = threatMap->topManCount[hx] < cap ? threatMap->topManCount[hx] : cap;
        for (int k = 0; k < cnt; ++k) incomingCs += threatMap->topMan[hx][k];
      }
      if (incomingCs <= 0.0) return 0.0;
      double myDefCs = uDef.combatStrength * (isDefenseDoubled(sc, hx) ? 2.0 : 1.0);
      double elevFactor = (higherThanOpen && openSides > 0) ? 0.72 : 1.0;
      double exposure = (incomingCs * elevFactor) / (myDefCs > 1.0 ? myDefCs : 1.0);
      double tierMult = pDef.isGuard ? 1.55 : (pDef.demoralizeVp / 6.0);
      double breakMult = (nearBreak || (pSt.flags & PFLAG_DEMORALIZED)) ? 1.35 : 1.0;
      double fragileMult =
          (uDef.combatStrength <= 2 && !isDefenseDoubled(sc, hx) && !localAdjInf) ? 1.55 : 1.0;
      if (exposure >= 3.4) {
        return (exposure - 2.2) * 0.75 * tierMult * breakMult * fragileMult;
      }
      if (exposure >= 2.5 && (uDef.combatStrength <= 2 || tierMult > 1.2 || nearBreak)) {
        return (exposure - 2.2) * 0.45 * tierMult * breakMult * fragileMult;
      }
      return 0.0;
    };
    double curRisk = evalRisk(curHex);
    double dstRisk = evalRisk(dstHex);
    double boldDamp = (launchingStrongAttack || (sc.hexFlags[dstHex] & HFLAG_OBJECTIVE_TAG)) ? 0.42 : 1.0;
    score += (curRisk - dstRisk * boldDamp) * w.threatAvoidWeight;
  }

  return score;
}

inline bool isAlreadyMovedV5(const UnitState& u) {
  return (u.flags & UFLAG_HAS_MOVED) && !(u.hex == u.phaseStartHex && u.mpSpent == 1);
}

enum PlanProfileKind {
  PROF_BALANCED = 0,
  PROF_ASSAULT = 1,
  PROF_CAUTION = 2,
  PROF_CORDON = 3,
  PROF_PRESERVE = 4,
  PROF_FLANK = 5
};

struct MovePlan {
  Action actions[MAX_UNITS];
  int count;
  GameState endState;
};

inline void rolloutMovementPlan(
    const ScenarioData& sc, const GameState& startState, uint8_t side,
    PlanProfileKind profile, const SearchEvalWeights& baseW,
    const EnemyThreatMap* threatMap, const UnitMask* avoidEzocUnits, MovePlan& out) {
  out.endState = startState;
  out.count = 0;
  GameState& sim = out.endState;
  uint8_t enemy = otherSide(side);

  SearchEvalWeights pw = baseW;
  if (profile == PROF_ASSAULT) {
    pw.concentrationWeight = baseW.concentrationWeight * 1.35;
    pw.objectiveWeight = baseW.objectiveWeight * 1.25;
    pw.threatAvoidWeight = (baseW.threatAvoidWeight > 0.0 ? baseW.threatAvoidWeight : 1.0) * 0.7;
  } else if (profile == PROF_CAUTION) {
    pw.threatAvoidWeight = (baseW.threatAvoidWeight > 0.0 ? baseW.threatAvoidWeight : 1.0) * 1.55;
    pw.cohesionProtectWeight =
        (baseW.cohesionProtectWeight > 0.0 ? baseW.cohesionProtectWeight : 1.0) * 1.5;
    double g = (baseW.combinedArmsGateWeight > 0.0 ? baseW.combinedArmsGateWeight : 0.3) * 1.65;
    pw.combinedArmsGateWeight = g > 0.45 ? g : 0.45;
    pw.badOddsPenalty = baseW.badOddsPenalty * 1.35;
  } else if (profile == PROF_CORDON) {
    if (side == SIDE_FRENCH) {
      pw.cordonWeight = (baseW.cordonWeight > 0.0 ? baseW.cordonWeight : 1.0) * 1.65;
      pw.retreatCutWeight = (baseW.retreatCutWeight > 0.0 ? baseW.retreatCutWeight : 1.0) * 1.5;
      pw.objGuardWeight = (baseW.objGuardWeight > 0.0 ? baseW.objGuardWeight : 1.0) * 1.5;
    } else {
      pw.operationalThrustWeight = baseW.operationalThrustWeight * 1.55;
      pw.objectiveWeight = baseW.objectiveWeight * 1.35;
      pw.retreatCutWeight = (baseW.retreatCutWeight > 0.0 ? baseW.retreatCutWeight : 1.0) * 1.4;
    }
  } else if (profile == PROF_PRESERVE) {
    pw.threatAvoidWeight = (baseW.threatAvoidWeight > 0.0 ? baseW.threatAvoidWeight : 1.0) * 1.85;
    pw.cohesionProtectWeight =
        (baseW.cohesionProtectWeight > 0.0 ? baseW.cohesionProtectWeight : 1.0) * 1.75;
    pw.objGuardWeight = (baseW.objGuardWeight > 0.0 ? baseW.objGuardWeight : 1.0) * 1.65;
    double g = (baseW.combinedArmsGateWeight > 0.0 ? baseW.combinedArmsGateWeight : 0.35) * 1.8;
    pw.combinedArmsGateWeight = g > 0.55 ? g : 0.55;
    pw.badOddsPenalty = baseW.badOddsPenalty * 1.5;
    pw.concentrationWeight = baseW.concentrationWeight * 0.85;
  } else if (profile == PROF_FLANK) {
    pw.retreatCutWeight = (baseW.retreatCutWeight > 0.0 ? baseW.retreatCutWeight : 1.0) * 1.7;
    pw.concentrationWeight = baseW.concentrationWeight * 1.45;
    pw.operationalThrustWeight = baseW.operationalThrustWeight * 1.4;
    pw.elevationWeight = baseW.elevationWeight * 1.25;
  }

  auto unitRoleRank = [&](int uid) -> int {
    const UnitState& u = sim.units[uid];
    if ((u.flags & UFLAG_HAS_MOVED) && u.hex == u.phaseStartHex && u.mpSpent == 1) return -1;
    const UnitDef& d = sc.units[uid];
    const ParentDef& p = sc.parents[d.parentIdx];
    if (p.roleGroup == PG_FR_HOLD || p.roleGroup == PG_FR_FRIANT) return 0;
    if (u.hex >= 0 && (u.hex == sc.objHex[OBJ_SANTON] || u.hex == sc.objHex[OBJ_SCHLAPANITZ] ||
                       u.hex == sc.objHex[OBJ_PRATZEN_VILLAGE] ||
                       u.hex == sc.objHex[OBJ_PRATZEN_SUMMIT])) {
      return 0;
    }
    if ((profile == PROF_CORDON || profile == PROF_FLANK) && d.type == UTYPE_CAVALRY) return 1;
    if (d.type == UTYPE_ARTILLERY) return profile == PROF_ASSAULT ? 3 : 1;
    if (p.isGuard) return 5;
    if (d.type == UTYPE_INFANTRY && d.combatStrength >= 5) return 2;
    if (d.type == UTYPE_INFANTRY) return 3;
    return 4;
  };

  uint8_t movableIds[MAX_UNITS];
  int movableCnt = 0;
  for (int i = 0; i < sc.numUnits; ++i) {
    const UnitState& u = sim.units[i];
    if (!isUnitOnMap(u) || isAlreadyMovedV5(u)) continue;
    if (sc.units[i].side != side) continue;
    if (isUnitHeldByMorningFog(sc, sim, i)) continue;
    if (u.mpSpent < sc.units[i].movementAllowance) {
      movableIds[movableCnt++] = static_cast<uint8_t>(i);
    }
  }

  std::sort(movableIds, movableIds + movableCnt, [&](uint8_t a, uint8_t b) {
    int ra = unitRoleRank(a), rb = unitRoleRank(b);
    if (ra != rb) return ra < rb;
    int ca = sc.units[a].combatStrength, cb = sc.units[b].combatStrength;
    if (ca != cb) return ca > cb;
    return sc.units[a].lexRank < sc.units[b].lexRank;
  });

  UnitMask clusterTargets;
  clusterTargets.clear();
  Bitset1088 enemyZoc, enemyOcc;
  computeZocSet(sc, sim, enemy, enemyZoc);
  enemyOcc.clear();
  uint8_t actEn[MAX_UNITS];
  int actEnCnt = 0;
  for (int i = 0; i < sc.numUnits; ++i) {
    if (isUnitOnMap(sim.units[i]) && sc.units[i].side == enemy) {
      actEn[actEnCnt++] = static_cast<uint8_t>(i);
      enemyOcc.set(sim.units[i].hex);
    }
  }

  ReachableList rl;
  for (int mi = 0; mi < movableCnt; ++mi) {
    uint8_t uid = movableIds[mi];
    if (!isUnitOnMap(sim.units[uid]) || isAlreadyMovedV5(sim.units[uid])) continue;
    computeReachableHexes(sc, sim, uid, rl);
    if (rl.count == 0) continue;

    uint8_t actFr[MAX_UNITS];
    int actFrCnt = 0;
    Bitset1088 friendlyOcc, friendlyZoc;
    friendlyOcc.clear();
    for (int i = 0; i < sc.numUnits; ++i) {
      if (isUnitOnMap(sim.units[i]) && sc.units[i].side == side) {
        actFr[actFrCnt++] = static_cast<uint8_t>(i);
        friendlyOcc.set(sim.units[i].hex);
      }
    }
    if (pw.retreatCutWeight > 0.0) computeZocSet(sc, sim, side, friendlyZoc);
    CordonSignal cordonBefore = computeCordonSignal(sc, sim);

    RolloutMoveCtx ctx{};
    ctx.enemyZoc = &enemyZoc;
    ctx.actEn = actEn;
    ctx.actEnCnt = actEnCnt;
    ctx.enemyOcc = &enemyOcc;
    ctx.actFr = actFr;
    ctx.actFrCnt = actFrCnt;
    ctx.friendlyOcc = &friendlyOcc;
    ctx.friendlyZoc = (pw.retreatCutWeight > 0.0) ? &friendlyZoc : nullptr;
    ctx.cordonBefore = cordonBefore;
    ctx.target = sectorTarget(sc, sim, uid, side, cordonBefore.sealedRows, cordonBefore.trappedSouthCs);

    bool avoid = avoidEzocUnits && avoidEzocUnits->test(uid);
    int16_t bestHex = -1;
    double bestScore = 0.1;
    for (int i = 0; i < rl.count; ++i) {
      double s = scoreMoveStep(sc, sim, uid, rl.hexes[i], side, pw, threatMap, clusterTargets, avoid, ctx);
      if (s > bestScore) {
        bestScore = s;
        bestHex = rl.hexes[i];
      }
    }
    if (bestHex >= 0) {
      Action act{};
      act.type = ACT_MOVE_UNIT;
      act.unitId = uid;
      act.toHex = bestHex;
      applyActionMutating(sc, sim, act);
      out.actions[out.count++] = act;
      if (sc.units[uid].type != UTYPE_ARTILLERY) {
        for (int ei = 0; ei < actEnCnt; ++ei) {
          uint8_t eid = actEn[ei];
          if (areInContact(sc, bestHex, sim.units[eid].hex)) clusterTargets.set(eid);
        }
      }
    }
  }
}

struct ExpectimaxPolicyState {
  SearchEvalWeights w;
  bool hasThreat = false;
  uint64_t threatKey = 0;
  EnemyThreatMap threatMap;

  bool hasPlan = false;
  uint64_t planKey = 0;
  Action planActions[MAX_UNITS];
  int planCount = 0;
  int planCursor = 0;
};

/**
 * Phase 09 True Full-Turn Opponent-Reply Lookahead:
 * Deterministically settles our expected combat phase at median die (d6=3),
 * advances into the opponent's Movement Phase, rolls out the opponent's
 * coordinated "balanced" movement + expected combat reply, and returns
 * the resulting full-turn evaluation from OUR perspective (-oppEval.totalScore).
 */
inline double evaluateOpponentReplyScore(
    const ScenarioData& sc, const GameState& postMoveState, uint8_t side,
    const SearchEvalWeights& w) {
  GameState sim = postMoveState;
  uint8_t enemy = otherSide(side);
  uint8_t combatPhase = (side == SIDE_FRENCH) ? PHASE_FRENCH_COMBAT : PHASE_ALLIED_COMBAT;
  uint8_t oppMovePhase = (enemy == SIDE_FRENCH) ? PHASE_FRENCH_MOVEMENT : PHASE_ALLIED_MOVEMENT;

  Action endM{};
  endM.type = ACT_END_MOVEMENT;
  applyActionMutating(sc, sim, endM);

  const uint32_t* fixedSeeds = getFixedDieSeeds();
  Action legalBuf[MAX_ACTIONS_PER_STATE];

  for (int step = 0; step < 10 && sim.phase == combatPhase; ++step) {
    if (sim.pending.kind != PEND_NONE) {
      settlePendingCombatInClone(sc, sim, w);
      continue;
    }
    uint8_t mAtt[MAX_UNITS], mDef[MAX_UNITS];
    int mAttCnt = 0, mDefCnt = 0;
    getRemainingObligations(sc, sim, mAtt, mAttCnt, mDef, mDefCnt);
    UnitMask obAtt, obDef;
    obAtt.clear();
    obDef.clear();
    for (int i = 0; i < mAttCnt; ++i) obAtt.set(mAtt[i]);
    for (int i = 0; i < mDefCnt; ++i) obDef.set(mDef[i]);

    int legalCnt = listLegalActions(sc, sim, legalBuf, MAX_ACTIONS_PER_STATE);
    int bestIdx = -1;
    double bestRank = -1e30;
    int bestCol = 0;
    for (int i = 0; i < legalCnt; ++i) {
      if (legalBuf[i].type != ACT_DECLARE_ATTACK) continue;
      AttackPreview p = previewAttack(sc, sim, legalBuf[i].attIds, legalBuf[i].attCount,
                                      legalBuf[i].bombIds, legalBuf[i].bombCount,
                                      legalBuf[i].defIds, legalBuf[i].defCount,
                                      legalBuf[i].reduceOddsSteps);
      if (!p.legal) continue;
      bool coversOb = false;
      for (int j = 0; j < legalBuf[i].attCount; ++j) {
        if (obAtt.test(legalBuf[i].attIds[j])) coversOb = true;
      }
      for (int j = 0; j < legalBuf[i].defCount; ++j) {
        if (obDef.test(legalBuf[i].defIds[j])) coversOb = true;
      }
      double rank = (coversOb ? 100.0 : 0.0) + static_cast<double>(p.finalColumn - 4) * 3.0 +
                    (p.expectedDefenderLoss - p.expectedAttackerLoss * 1.1);
      if (rank > bestRank) {
        bestRank = rank;
        bestIdx = i;
        bestCol = p.finalColumn;
      }
    }
    if (bestIdx < 0) break;
    if (mAttCnt == 0 && mDefCnt == 0 && bestCol < 4) break;
    sim.rngState = fixedSeeds[3]; // median CRT roll (d6=3)
    applyActionMutating(sc, sim, legalBuf[bestIdx]);
    settlePendingCombatInClone(sc, sim, w);
  }

  if (sim.phase == combatPhase && sim.pending.kind == PEND_NONE) {
    uint8_t mAtt[MAX_UNITS], mDef[MAX_UNITS];
    int mAttCnt = 0, mDefCnt = 0;
    getRemainingObligations(sc, sim, mAtt, mAttCnt, mDef, mDefCnt);
    if (mAttCnt == 0 && mDefCnt == 0) {
      Action endC{};
      endC.type = ACT_END_COMBAT;
      applyActionMutating(sc, sim, endC);
    }
  }

  if (sim.phase == PHASE_GAME_OVER) {
    return evaluateBoardState(sc, sim, side, w);
  }
  if (sim.phase != oppMovePhase) {
    return evaluateBoardState(sc, sim, side, w);
  }

  // Enter any due opponent reinforcements
  for (int uid = 0; uid < sc.numUnits; ++uid) {
    const UnitState& u = sim.units[uid];
    if ((u.flags & UFLAG_ELIMINATED) || !(u.flags & UFLAG_OFF_MAP)) continue;
    if (sc.units[uid].side != enemy) continue;
    int16_t eh = -1;
    if (canEnterReinforcement(sc, sim, uid, eh)) {
      Action a{};
      a.type = ACT_ENTER_REINFORCEMENT;
      a.unitId = static_cast<uint8_t>(uid);
      a.toHex = eh;
      applyActionMutating(sc, sim, a);
    }
  }

  MovePlan oppPlan;
  rolloutMovementPlan(sc, sim, enemy, PROF_BALANCED, w, nullptr, nullptr, oppPlan);
  PostMoveEvalResult oppEv = evaluatePostMovementWithCombat(sc, oppPlan.endState, enemy, w, nullptr);
  return -oppEv.totalScore;
}

inline void planMovementPhase(
    const ScenarioData& sc, const GameState& st, uint8_t side,
    const SearchEvalWeights& w, const EnemyThreatMap* threatMap,
    Action outActions[MAX_UNITS], int& outCount) {
  static constexpr PlanProfileKind PROFILES[6] = {
      PROF_BALANCED, PROF_ASSAULT, PROF_CAUTION, PROF_CORDON, PROF_PRESERVE, PROF_FLANK};
  bool useV6Beam = (w.endgameTempoWeight > 0.0);
  int numProfiles = useV6Beam ? 6 : 4;

  struct ProfileEval {
    int idx;
    PlanProfileKind prof;
    double immScore;
    MovePlan plan;
    uint8_t flagged[MAX_UNITS];
    int flaggedCnt;
  };
  ProfileEval profEvals[6];

  double bestScore = -1e30;
  PlanProfileKind bestProfile = PROF_BALANCED;
  uint8_t bestFlagged[MAX_UNITS];
  int bestFlaggedCnt = 0;
  bool hasBestEnd = false;
  GameState bestEndState;
  outCount = 0;

  for (int p = 0; p < numProfiles; ++p) {
    profEvals[p].idx = p;
    profEvals[p].prof = PROFILES[p];
    rolloutMovementPlan(sc, st, side, PROFILES[p], w, threatMap, nullptr, profEvals[p].plan);
    PostMoveEvalResult ev =
        evaluatePostMovementWithCombat(sc, profEvals[p].plan.endState, side, w, threatMap);
    profEvals[p].immScore = ev.totalScore;
    profEvals[p].flaggedCnt = ev.flaggedCount;
    for (int i = 0; i < ev.flaggedCount; ++i) profEvals[p].flagged[i] = ev.flaggedIds[i];

    if (ev.totalScore > bestScore) {
      bestScore = ev.totalScore;
      outCount = profEvals[p].plan.count;
      for (int i = 0; i < profEvals[p].plan.count; ++i) outActions[i] = profEvals[p].plan.actions[i];
      bestEndState = profEvals[p].plan.endState;
      hasBestEnd = true;
      bestProfile = PROFILES[p];
      bestFlaggedCnt = ev.flaggedCount;
      for (int i = 0; i < ev.flaggedCount; ++i) bestFlagged[i] = ev.flaggedIds[i];
    }
  }

  // Phase 09: Re-rank Top-3 movement plans via true full-turn opponent-reply simulation!
  if (w.oppReplyWeight > 0.0 && numProfiles >= 2) {
    int order[6];
    for (int i = 0; i < numProfiles; ++i) order[i] = i;
    std::sort(order, order + numProfiles, [&](int a, int b) {
      if (profEvals[a].immScore != profEvals[b].immScore) {
        return profEvals[a].immScore > profEvals[b].immScore;
      }
      return a < b;
    });
    int topK = numProfiles < 3 ? numProfiles : 3;
    double bestCombined = -1e30;
    int winIdx = order[0];
    for (int k = 0; k < topK; ++k) {
      int pi = order[k];
      double replySc = evaluateOpponentReplyScore(sc, profEvals[pi].plan.endState, side, w);
      double combined = profEvals[pi].immScore + replySc * 0.45 * w.oppReplyWeight;
      if (combined > bestCombined) {
        bestCombined = combined;
        winIdx = pi;
      }
    }
    bestScore = profEvals[winIdx].immScore;
    outCount = profEvals[winIdx].plan.count;
    for (int i = 0; i < profEvals[winIdx].plan.count; ++i) {
      outActions[i] = profEvals[winIdx].plan.actions[i];
    }
    bestEndState = profEvals[winIdx].plan.endState;
    hasBestEnd = true;
    bestProfile = profEvals[winIdx].prof;
    bestFlaggedCnt = profEvals[winIdx].flaggedCnt;
    for (int i = 0; i < profEvals[winIdx].flaggedCnt; ++i) {
      bestFlagged[i] = profEvals[winIdx].flagged[i];
    }
  }

  MovePlan plan;

  UnitMask acceptedAvoid;
  acceptedAvoid.clear();
  int maxRef = useV6Beam ? 6 : 4;
  int refineLimit = bestFlaggedCnt < maxRef ? bestFlaggedCnt : maxRef;
  for (int i = 0; i < refineLimit; ++i) {
    UnitMask trialAvoid = acceptedAvoid;
    trialAvoid.set(bestFlagged[i]);
    rolloutMovementPlan(sc, st, side, bestProfile, w, threatMap, &trialAvoid, plan);
    PostMoveEvalResult ev = evaluatePostMovementWithCombat(sc, plan.endState, side, w, threatMap);
    if (ev.totalScore > bestScore + 0.05) {
      bestScore = ev.totalScore;
      outCount = plan.count;
      for (int k = 0; k < plan.count; ++k) outActions[k] = plan.actions[k];
      bestEndState = plan.endState;
      hasBestEnd = true;
      acceptedAvoid.set(bestFlagged[i]);
    }
  }

  // Phase 08: Critical-unit coordinate-ascent full-board refinement
  if (w.unitRefineWeight > 0.0 && hasBestEnd && outCount > 0) {
    int maxUnitRef = static_cast<int>(std::floor(w.unitRefineWeight * 3.0 + 0.5));
    if (maxUnitRef < 1) maxUnitRef = 1;
    if (maxUnitRef > 5) maxUnitRef = 5;

    uint8_t enemy = otherSide(side);
    auto isNearObj = [&](int hx) -> bool {
      for (int s = 0; s < 7; ++s) {
        if (sc.objHex[s] >= 0 && hexDistance(sc, hx, sc.objHex[s]) <= 2) return true;
      }
      return false;
    };

    struct CritUnit {
      uint8_t uid;
      double prio;
    };
    CritUnit critList[MAX_UNITS];
    int critCnt = 0;
    UnitMask seenMoved;
    seenMoved.clear();
    for (int i = 0; i < outCount; ++i) {
      if (outActions[i].type == ACT_MOVE_UNIT && !seenMoved.test(outActions[i].unitId)) {
        uint8_t uid = outActions[i].unitId;
        seenMoved.set(uid);
        const UnitState& u = bestEndState.units[uid];
        if (!isUnitOnMap(u) || u.phaseStartHex < 0) continue;
        if (isUnitHeldByMorningFog(sc, bestEndState, uid)) continue;
        const UnitDef& uDef = sc.units[uid];
        const ParentDef& pDef = sc.parents[uDef.parentIdx];
        double prio = static_cast<double>(uDef.combatStrength) * (pDef.isGuard ? 1.5 : 1.0) +
                      (isNearObj(u.hex) ? 3.0 : 0.0) +
                      (uDef.type == UTYPE_ARTILLERY ? 1.0 : 0.0);
        critList[critCnt++] = {uid, prio};
      }
    }
    std::sort(critList, critList + critCnt, [&](const CritUnit& a, const CritUnit& b) {
      if (a.prio != b.prio) return a.prio > b.prio;
      return sc.units[a.uid].lexRank < sc.units[b.uid].lexRank;
    });

    Bitset1088 enemyZoc, enemyOcc;
    computeZocSet(sc, bestEndState, enemy, enemyZoc);
    enemyOcc.clear();
    uint8_t actEn[MAX_UNITS];
    int actEnCnt = 0;
    for (int i = 0; i < sc.numUnits; ++i) {
      if (isUnitOnMap(bestEndState.units[i]) && sc.units[i].side == enemy) {
        actEn[actEnCnt++] = static_cast<uint8_t>(i);
        enemyOcc.set(bestEndState.units[i].hex);
      }
    }
    UnitMask emptyCluster;
    emptyCluster.clear();
    ReachableList rl;

    int lim = maxUnitRef < critCnt ? maxUnitRef : critCnt;
    for (int ci = 0; ci < lim; ++ci) {
      uint8_t uid = critList[ci].uid;
      const UnitState& curU = bestEndState.units[uid];
      if (!isUnitOnMap(curU) || curU.phaseStartHex < 0) continue;
      int16_t curDst = curU.hex;
      int16_t startHex = curU.phaseStartHex;
      if (startHex == curDst) continue;

      bool startOccupied = false;
      for (int i = 0; i < sc.numUnits; ++i) {
        if (i != uid && isUnitOnMap(bestEndState.units[i]) && bestEndState.units[i].hex == startHex) {
          startOccupied = true;
          break;
        }
      }
      if (startOccupied) continue;

      GameState trialBase = bestEndState;
      UnitState& tU = trialBase.units[uid];
      tU.hex = startHex;
      tU.mpSpent = tU.phaseStartMpSpent;
      if (tU.phaseStartMpSpent > 0) tU.flags |= UFLAG_HAS_MOVED;
      else tU.flags &= static_cast<uint8_t>(~UFLAG_HAS_MOVED);
      syncObjectiveControl(sc, trialBase);

      computeReachableHexes(sc, trialBase, uid, rl);
      if (rl.count == 0) continue;

      uint8_t actFr[MAX_UNITS];
      int actFrCnt = 0;
      Bitset1088 friendlyOcc, friendlyZoc;
      friendlyOcc.clear();
      for (int i = 0; i < sc.numUnits; ++i) {
        if (isUnitOnMap(trialBase.units[i]) && sc.units[i].side == side) {
          actFr[actFrCnt++] = static_cast<uint8_t>(i);
          friendlyOcc.set(trialBase.units[i].hex);
        }
      }
      if (w.retreatCutWeight > 0.0) computeZocSet(sc, trialBase, side, friendlyZoc);
      CordonSignal cordonBefore = computeCordonSignal(sc, trialBase);

      RolloutMoveCtx ctx{};
      ctx.enemyZoc = &enemyZoc;
      ctx.actEn = actEn;
      ctx.actEnCnt = actEnCnt;
      ctx.enemyOcc = &enemyOcc;
      ctx.actFr = actFr;
      ctx.actFrCnt = actFrCnt;
      ctx.friendlyOcc = &friendlyOcc;
      ctx.friendlyZoc = (w.retreatCutWeight > 0.0) ? &friendlyZoc : nullptr;
      ctx.cordonBefore = cordonBefore;
      ctx.target = sectorTarget(sc, trialBase, uid, side, cordonBefore.sealedRows,
                                cordonBefore.trappedSouthCs);

      struct AltCand {
        int16_t hx;
        double scVal;
      };
      AltCand scoredAlts[MAX_REACHABLE];
      int altCnt = 0;
      for (int i = 0; i < rl.count; ++i) {
        int16_t dstHex = rl.hexes[i];
        if (dstHex == curDst) continue;
        double scVal = scoreMoveStep(sc, trialBase, uid, dstHex, side, w, threatMap, emptyCluster,
                                     false, ctx);
        scoredAlts[altCnt++] = {dstHex, scVal};
      }
      std::sort(scoredAlts, scoredAlts + altCnt, [&](const AltCand& a, const AltCand& b) {
        if (a.scVal != b.scVal) return a.scVal > b.scVal;
        return sc.hexIdxToId[a.hx] < sc.hexIdxToId[b.hx];
      });

      int16_t candHexes[4];
      int candCnt = 0;
      int take = altCnt < 3 ? altCnt : 3;
      for (int i = 0; i < take; ++i) candHexes[candCnt++] = scoredAlts[i].hx;
      candHexes[candCnt++] = startHex;

      int16_t bestAltHex = -1;
      double bestAltScore = bestScore + 0.04;
      GameState bestAltState;

      for (int i = 0; i < candCnt; ++i) {
        int16_t altHex = candHexes[i];
        GameState candState = trialBase;
        if (altHex != startHex) {
          Action mv{};
          mv.type = ACT_MOVE_UNIT;
          mv.unitId = uid;
          mv.toHex = altHex;
          applyActionMutating(sc, candState, mv);
        }
        PostMoveEvalResult ev = evaluatePostMovementWithCombat(sc, candState, side, w, threatMap);
        if (ev.totalScore > bestAltScore) {
          bestAltScore = ev.totalScore;
          bestAltHex = altHex;
          bestAltState = candState;
        }
      }

      if (bestAltHex >= 0) {
        bestScore = bestAltScore;
        bestEndState = bestAltState;
        int writeIdx = 0;
        for (int i = 0; i < outCount; ++i) {
          if (!(outActions[i].type == ACT_MOVE_UNIT && outActions[i].unitId == uid)) {
            outActions[writeIdx++] = outActions[i];
          }
        }
        outCount = writeIdx;
        if (bestAltHex != startHex && outCount < MAX_UNITS) {
          Action mv{};
          mv.type = ACT_MOVE_UNIT;
          mv.unitId = uid;
          mv.toHex = bestAltHex;
          outActions[outCount++] = mv;
        }
      }
    }
  }
}

inline Action chooseExpectimaxAction(
    const ScenarioData& sc, const GameState& st,
    const Action* legal, int legalCount, uint8_t side, ExpectimaxPolicyState& pol) {
  const SearchEvalWeights& w = pol.w;
  uint8_t enemy = otherSide(side);

  // 1. Pending combat sub-steps
  if (st.pending.kind != PEND_NONE) {
    if (st.pending.kind == PEND_RETREAT) {
      int bestIdx = 0;
      double bestVal = -1e30;
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type != ACT_CHOOSE_RETREAT) continue;
        GameState c = st;
        applyActionMutating(sc, c, legal[i]);
        double v = evaluateBoardState(sc, c, side, w);
        if (v > bestVal) {
          bestVal = v;
          bestIdx = i;
        }
      }
      return legal[bestIdx];
    }
    if (st.pending.kind == PEND_EXCHANGE) {
      int bestIdx = 0;
      double bestVal = -1e30;
      for (int i = 0; i < legalCount; ++i) {
        GameState c = st;
        applyActionMutating(sc, c, legal[i]);
        double v = evaluateBoardState(sc, c, side, w);
        if (v > bestVal) {
          bestVal = v;
          bestIdx = i;
        }
      }
      return legal[bestIdx];
    }
    if (st.pending.kind == PEND_ADVANCE) {
      Action best{};
      best.type = ACT_DECLINE_ADVANCE;
      double bestVal = evaluateBoardState(sc, st, side, w);
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type != ACT_ADVANCE_AFTER_COMBAT) continue;
        GameState c = st;
        applyActionMutating(sc, c, legal[i]);
        double v = evaluateBoardState(sc, c, side, w);
        if (v > bestVal) {
          bestVal = v;
          best = legal[i];
        }
      }
      return best;
    }
    if (st.pending.kind == PEND_BOMBARD_RETREAT) {
      Action best = legal[0];
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type == ACT_BOMBARD_RETREAT && legal[i].toHex < 0) {
          best = legal[i];
          break;
        }
      }
      double bestVal = evaluateBoardState(sc, st, side, w);
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type != ACT_BOMBARD_RETREAT || legal[i].toHex < 0) continue;
        GameState c = st;
        applyActionMutating(sc, c, legal[i]);
        double v = evaluateBoardState(sc, c, side, w);
        if (v > bestVal) {
          bestVal = v;
          best = legal[i];
        }
      }
      return best;
    }
  }

  // 2. Movement Phase
  if (st.phase == PHASE_FRENCH_MOVEMENT || st.phase == PHASE_ALLIED_MOVEMENT) {
    for (int i = 0; i < legalCount; ++i) {
      if (legal[i].type == ACT_ENTER_REINFORCEMENT) return legal[i];
    }

    const EnemyThreatMap* threatPtr = nullptr;
    if (w.threatAvoidWeight > 0.0) {
      uint64_t tKey = (static_cast<uint64_t>(st.turn) << 40) ^
                      (static_cast<uint64_t>(st.phase) << 36) ^
                      (static_cast<uint64_t>(st.seed) << 16) ^ static_cast<uint64_t>(st.rngState);
      if (!pol.hasThreat || pol.threatKey != tKey) {
        buildEnemyThreatMap(sc, st, enemy, pol.threatMap);
        pol.threatKey = tKey;
        pol.hasThreat = true;
      }
      threatPtr = &pol.threatMap;
    }

    // Phase 05 Joint Movement-to-Combat Beam Planning
    if (w.jointPlanWeight > 0.0) {
      int movedCount = 0, offMapCount = 0;
      for (int i = 0; i < sc.numUnits; ++i) {
        const UnitState& u = st.units[i];
        if ((u.flags & UFLAG_OFF_MAP) && !(u.flags & UFLAG_ELIMINATED)) offMapCount++;
        if (isUnitOnMap(u) && sc.units[i].side == side && (u.flags & UFLAG_HAS_MOVED)) movedCount++;
      }
      uint64_t pKey = (static_cast<uint64_t>(st.turn) << 48) ^
                      (static_cast<uint64_t>(st.phase) << 44) ^
                      (static_cast<uint64_t>(offMapCount) << 36) ^
                      (static_cast<uint64_t>(st.seed) << 16) ^ static_cast<uint64_t>(st.rngState);
      if (!pol.hasPlan || pol.planKey != pKey || (movedCount == 0 && pol.planCursor > 0)) {
        planMovementPhase(sc, st, side, w, threatPtr, pol.planActions, pol.planCount);
        pol.planKey = pKey;
        pol.hasPlan = true;
        pol.planCursor = 0;
      }
      while (pol.planCursor < pol.planCount) {
        const Action& nextAct = pol.planActions[pol.planCursor++];
        if (nextAct.type == ACT_MOVE_UNIT) {
          for (int i = 0; i < legalCount; ++i) {
            if (legal[i].type == ACT_MOVE_UNIT && legal[i].unitId == nextAct.unitId &&
                legal[i].toHex == nextAct.toHex) {
              return nextAct;
            }
          }
        }
      }
      Action endM{};
      endM.type = ACT_END_MOVEMENT;
      return endM;
    }

    // Legacy v1..v4 Movement Phase (exact match to lines 1907-2355 of expectimax-search.ts)
    Bitset1088 enemyZoc, enemyOcc, friendlyOcc, friendlyZoc;
    computeZocSet(sc, st, enemy, enemyZoc);
    enemyOcc.clear();
    friendlyOcc.clear();
    uint8_t actEn[MAX_UNITS], actFr[MAX_UNITS];
    int actEnCnt = 0, actFrCnt = 0;
    for (int i = 0; i < sc.numUnits; ++i) {
      if (!isUnitOnMap(st.units[i])) continue;
      if (sc.units[i].side == enemy) {
        actEn[actEnCnt++] = static_cast<uint8_t>(i);
        enemyOcc.set(st.units[i].hex);
      } else {
        actFr[actFrCnt++] = static_cast<uint8_t>(i);
        friendlyOcc.set(st.units[i].hex);
      }
    }
    if (w.retreatCutWeight > 0.0) computeZocSet(sc, st, side, friendlyZoc);
    CordonSignal cordonBefore = computeCordonSignal(sc, st);

    struct ScoredMove {
      Action act;
      double score;
    };
    std::vector<ScoredMove> scoredMoves;
    int bestIdx = -1;
    double bestGain = 0.1;
    UnitMask emptyCluster;
    emptyCluster.clear();

    for (int i = 0; i < legalCount; ++i) {
      if (legal[i].type != ACT_MOVE_UNIT) continue;
      int uid = legal[i].unitId;
      const UnitState& u = st.units[uid];
      if (u.hex < 0) continue;
      if ((u.flags & UFLAG_HAS_MOVED) && u.mpSpent > 1) continue;

      RolloutMoveCtx ctx{};
      ctx.enemyZoc = &enemyZoc;
      ctx.actEn = actEn;
      ctx.actEnCnt = actEnCnt;
      ctx.enemyOcc = &enemyOcc;
      ctx.actFr = actFr;
      ctx.actFrCnt = actFrCnt;
      ctx.friendlyOcc = &friendlyOcc;
      ctx.friendlyZoc = (w.retreatCutWeight > 0.0) ? &friendlyZoc : nullptr;
      ctx.cordonBefore = cordonBefore;
      ctx.target = sectorTarget(sc, st, uid, side, cordonBefore.sealedRows, cordonBefore.trappedSouthCs);

      double s = scoreMoveStep(sc, st, uid, legal[i].toHex, side, w, threatPtr, emptyCluster, false, ctx);
      if (s > 0.1) {
        if (w.moveEvalWeight > 0.0) scoredMoves.push_back({legal[i], s});
        if (s > bestGain) {
          bestGain = s;
          bestIdx = i;
        }
      }
    }

    if (w.moveEvalWeight > 0.0 && !scoredMoves.empty()) {
      std::stable_sort(scoredMoves.begin(), scoredMoves.end(),
                       [](const ScoredMove& a, const ScoredMove& b) { return a.score > b.score; });
      double baseVal = evaluateBoardState(sc, st, side, w);
      int lim = static_cast<int>(scoredMoves.size()) < 5 ? static_cast<int>(scoredMoves.size()) : 5;
      int bestVIdx = -1;
      double bestVScore = 0.1;
      for (int i = 0; i < lim; ++i) {
        GameState c = st;
        applyActionMutating(sc, c, scoredMoves[i].act);
        double delta = evaluateBoardState(sc, c, side, w) - baseVal;
        double tot = scoredMoves[i].score + delta * w.moveEvalWeight;
        if (tot > bestVScore) {
          bestVScore = tot;
          bestVIdx = i;
        }
      }
      if (bestVIdx >= 0) return scoredMoves[bestVIdx].act;
      Action endM{};
      endM.type = ACT_END_MOVEMENT;
      return endM;
    }

    if (bestIdx >= 0) return legal[bestIdx];
    Action endM{};
    endM.type = ACT_END_MOVEMENT;
    return endM;
  }

  // 3. Combat Phase: pre-rank + Top-K exact CRT chance-node expectimax
  bool canEnd = false;
  for (int i = 0; i < legalCount; ++i) {
    if (legal[i].type == ACT_END_COMBAT) {
      canEnd = true;
      break;
    }
  }
  double baseValue = evaluateBoardState(sc, st, side, w);

  Bitset1088 friendlyZocCombat, occAllCombat;
  if (w.combatOrderWeight > 0.0) {
    computeZocSet(sc, st, side, friendlyZocCombat);
    occAllCombat.clear();
    for (int i = 0; i < sc.numUnits; ++i) {
      if (isUnitOnMap(st.units[i])) occAllCombat.set(st.units[i].hex);
    }
  }

  struct AttCand {
    int legalIdx;
    double quickEv;
    double orderSynergy;
  };
  std::vector<AttCand> cands;
  cands.reserve(64);

  for (int i = 0; i < legalCount; ++i) {
    const Action& a = legal[i];
    if (a.type != ACT_DECLARE_ATTACK) continue;
    AttackPreview p = previewAttack(sc, st, a.attIds, a.attCount, a.bombIds, a.bombCount,
                                    a.defIds, a.defCount, a.reduceOddsSteps);
    if (!p.legal) continue;
    double quickEv =
        p.expectedDefenderLoss - p.expectedAttackerLoss * 1.1 + (a.attCount == 0 ? 0.5 : 0.0);
    double orderSynergy = 0.0;

    if (w.combatOrderWeight > 0.0) {
      double deDrProb = 0.0;
      for (int d = 1; d <= 6; ++d) {
        uint8_t code = crtLookup(p.finalColumn, d);
        if (code == CR_DE || code == CR_DR) deDrProb += 1.0 / 6.0;
      }
      for (int di = 0; di < a.defCount; ++di) {
        uint8_t did = a.defIds[di];
        int dh = st.units[did].hex;
        if (dh < 0) continue;
        const UnitDef& dDef = sc.units[did];
        const ParentDef& dpDef = sc.parents[dDef.parentIdx];
        const ParentState& dpSt = st.parents[dDef.parentIdx];

        int slot = sc.hexObjSlot[dh];
        if (sc.useGenericScoring) {
          if (slot >= 0) quickEv += (sc.objHeuristicVp[slot] >= 10 ? 2.2 : 1.4) * deDrProb;
        } else if (slot == OBJ_PRATZEN_VILLAGE || slot == OBJ_PRATZEN_SUMMIT) {
          quickEv += 2.2 * deDrProb;
        } else if (slot >= 2 && slot <= 6) {
          quickEv += 1.4 * deDrProb;
        }

        if (a.attCount > 0) {
          uint8_t cFlag = (dDef.type == UTYPE_ARTILLERY) ? EFLAG_CROSS_ARTY : EFLAG_CROSS_INFCAV;
          bool hasSafe = false;
          int n = sc.numNeighbors[dh];
          for (int k = 0; k < n; ++k) {
            if (!(sc.edgeFlags[dh][k] & cFlag)) continue;
            int nb = sc.neighbors[dh][k];
            if (!occAllCombat.test(nb) && !friendlyZocCombat.test(nb)) {
              hasSafe = true;
              break;
            }
          }
          if (!hasSafe) quickEv += 1.25 * deDrProb;
        }

        if (!(dpSt.flags & PFLAG_DEMORALIZED) &&
            dpSt.strain + dDef.combatStrength >= dpDef.cohesionThreshold) {
          quickEv += 1.35 * deDrProb;
          int otherInContact = 0;
          for (int ou = 0; ou < sc.numUnits; ++ou) {
            if (ou == did || !isUnitOnMap(st.units[ou]) || st.attackedDefMask.test(ou)) continue;
            bool inDefs = false;
            for (int x = 0; x < a.defCount; ++x)
              if (a.defIds[x] == ou) inDefs = true;
            if (inDefs) continue;
            if (sc.units[ou].parentIdx != dDef.parentIdx) continue;
            for (int f = 0; f < sc.numUnits; ++f) {
              if (!isUnitOnMap(st.units[f]) || (st.units[f].flags & UFLAG_HAS_ATTACKED)) continue;
              if (sc.units[f].side != side) continue;
              bool inAtt = false;
              for (int x = 0; x < a.attCount; ++x)
                if (a.attIds[x] == f) inAtt = true;
              if (inAtt) continue;
              if (areInContact(sc, st.units[f].hex, st.units[ou].hex)) {
                otherInContact++;
                break;
              }
            }
          }
          if (otherInContact > 0) {
            orderSynergy += static_cast<double>(otherInContact) * 0.9 * deDrProb * w.combatOrderWeight;
          }
        }
      }
    }
    cands.push_back({i, quickEv, orderSynergy});
  }

  if (cands.empty()) {
    Action endC{};
    endC.type = ACT_END_COMBAT;
    return endC;
  }

  std::stable_sort(cands.begin(), cands.end(),
                   [](const AttCand& a, const AttCand& b) { return a.quickEv > b.quickEv; });
  int minK = (w.voluntaryOddsWeight > 0.0) ? 10 : ((w.combatOrderWeight > 0.0) ? 8 : 4);
  int topK = static_cast<int>(std::llround(w.topKCombat));
  if (topK < minK) topK = minK;
  if (topK > static_cast<int>(cands.size())) topK = static_cast<int>(cands.size());

  Action bestAct = legal[cands[0].legalIdx];
  double bestVal = -1e30;
  double bestRawVal = -1e30;
  for (int i = 0; i < topK; ++i) {
    const Action& candAct = legal[cands[i].legalIdx];
    bool useFollowUp = (w.voluntaryOddsWeight > 0.0 && i < 4);
    double rawEv = expectimaxAttackValue(sc, st, candAct, side, w, useFollowUp);
    double totEv = rawEv + cands[i].orderSynergy;
    if (totEv > bestVal) {
      bestVal = totEv;
      bestRawVal = rawEv;
      bestAct = candAct;
    }

    // Phase 06: SPI Voluntary Odds Reduction (3-1 -> 2-1 Exchange Avoidance)
    if (w.voluntaryOddsWeight > 0.0 && candAct.attCount > 0 && i < 6) {
      AttackPreview pCheck = previewAttack(sc, st, candAct.attIds, candAct.attCount,
                                           candAct.bombIds, candAct.bombCount,
                                           candAct.defIds, candAct.defCount, 0);
      if (pCheck.legal && pCheck.finalColumn == 6 && pCheck.baseColumn != 0) {
        Action reducedAct = candAct;
        reducedAct.reduceOddsSteps = 1;
        double redRawEv = expectimaxAttackValue(sc, st, reducedAct, side, w, useFollowUp);
        double redTotEv = redRawEv + cands[i].orderSynergy;
        if (redTotEv > bestVal) {
          bestVal = redTotEv;
          bestRawVal = redRawEv;
          bestAct = reducedAct;
        }
      }
    }
  }

  if (!canEnd || bestRawVal >= baseValue + w.optionalCombatThreshold) {
    return bestAct;
  }
  Action endC{};
  endC.type = ACT_END_COMBAT;
  return endC;
}

} // namespace nap
