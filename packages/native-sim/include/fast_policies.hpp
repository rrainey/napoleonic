#pragma once

#include "austerlitz_engine.hpp"

namespace nap {

struct TacticalWeights {
  double pratzenWeight = 2.6;
  double westBankWeight = 1.4;
  double northAnchorWeight = 1.3;
  double elevationWeight = 0.75;
  double defenseTerrainWeight = 0.65;
  double contactAggression = 0.85;
  double artyCrestBonus = 1.4;
  double demorCautionWeight = 1.2;
  double combatAttackerLossRisk = 1.15;
  double combatMinOptionalEv = 0.1;
  double combatDemorTipBonus = 2.0;
  double advanceAggression = 1.0;
};

HD inline TacticalWeights defaultFrenchTacticalWeights() {
  return {2.6, 1.4, 1.3, 0.75, 0.65, 0.85, 1.4, 1.2, 1.15, 0.1, 2.0, 1.0};
}

HD inline TacticalWeights defaultAlliedTacticalWeights() {
  return {2.3, 2.2, 1.4, 0.9, 0.8, 0.7, 1.5, 1.3, 1.25, 0.2, 1.8, 0.8};
}

// ─── 1. Random Legal Policy (Exact Parity with random-legal.ts) ───────────────

struct RandomLegalState {
  uint32_t rng;
  HD inline void init(uint32_t seed) { rng = seed ? seed : 1u; }
};

HD inline Action chooseRandomLegalAction(
    const ScenarioData& sc, const GameState& st,
    const Action* legal, int legalCount, RandomLegalState& pol) {
  double value = 0.0;
  nextFloat(pol.rng, value, pol.rng);

  if (st.phase == PHASE_FRENCH_MOVEMENT || st.phase == PHASE_ALLIED_MOVEMENT) {
    int endIdx = -1;
    for (int i = 0; i < legalCount; ++i) {
      if (legal[i].type == ACT_ENTER_REINFORCEMENT) return legal[i];
      if (legal[i].type == ACT_END_MOVEMENT && endIdx < 0) endIdx = i;
    }
    int movedCount = 0;
    for (int i = 0; i < sc.numUnits; ++i) {
      if (st.units[i].flags & UFLAG_HAS_MOVED) movedCount++;
    }
    if (endIdx >= 0 && (legalCount == 1 || movedCount >= 8 || value < 0.12)) {
      return legal[endIdx];
    }
    int moveCount = 0;
    for (int i = 0; i < legalCount; ++i) {
      if (legal[i].type == ACT_MOVE_UNIT) moveCount++;
    }
    if (moveCount > 0) {
      int pick = static_cast<int>(value * static_cast<double>(moveCount)) % moveCount;
      int seen = 0;
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type == ACT_MOVE_UNIT) {
          if (seen == pick) return legal[i];
          seen++;
        }
      }
    }
  }
  int pick = static_cast<int>(value * static_cast<double>(legalCount)) % legalCount;
  return legal[pick];
}

// ─── 2. Greedy EV Policy (Exact Parity with greedy-ev.ts) ─────────────────────

HD_FN Action chooseGreedyEvAction(
    const ScenarioData& sc, const GameState& st,
    const Action* legal, int legalCount, uint8_t side) {
  if (st.pending.kind != PEND_NONE) {
    if (st.pending.kind == PEND_ADVANCE) {
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type == ACT_ADVANCE_AFTER_COMBAT) return legal[i];
      }
      return legal[0];
    }
    if (st.pending.kind == PEND_EXCHANGE) {
      int bestIdx = 0;
      int bestCost = 1000000;
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type != ACT_CHOOSE_EXCHANGE_LOSSES) continue;
        int cs = 0;
        for (int k = 0; k < legal[i].attCount; ++k) cs += sc.units[legal[i].attIds[k]].combatStrength;
        if (cs < bestCost) {
          bestCost = cs;
          bestIdx = i;
        }
      }
      return legal[bestIdx];
    }
    return legal[0];
  }

  if (st.phase == PHASE_FRENCH_MOVEMENT || st.phase == PHASE_ALLIED_MOVEMENT) {
    for (int i = 0; i < legalCount; ++i) {
      if (legal[i].type == ACT_ENTER_REINFORCEMENT) return legal[i];
    }

    int16_t targets[4];
    int numTargets = 0;
    if (side == SIDE_FRENCH) {
      targets[0] = sc.objHex[OBJ_PRATZEN_VILLAGE];
      targets[1] = sc.objHex[OBJ_PRATZEN_SUMMIT];
      targets[2] = sc.objHex[OBJ_BLASOWITZ];
      numTargets = 3;
    } else {
      targets[0] = sc.objHex[OBJ_PRATZEN_VILLAGE];
      targets[1] = sc.objHex[OBJ_PRATZEN_SUMMIT];
      targets[2] = sc.objHex[OBJ_SCHLAPANITZ];
      targets[3] = sc.objHex[OBJ_SANTON];
      numTargets = 4;
    }

    int bestIdx = -1;
    double bestGain = 0.05;
    for (int i = 0; i < legalCount; ++i) {
      if (legal[i].type != ACT_MOVE_UNIT) continue;
      const UnitState& u = st.units[legal[i].unitId];
      if ((u.flags & UFLAG_HAS_MOVED) || u.hex < 0) continue;
      int16_t bestT = targets[0];
      int bestD = hexDistance(sc, u.hex, bestT);
      for (int t = 1; t < numTargets; ++t) {
        int d = hexDistance(sc, u.hex, targets[t]);
        if (d < bestD) {
          bestD = d;
          bestT = targets[t];
        }
      }
      int after = hexDistance(sc, legal[i].toHex, bestT);
      double elevBonus =
          static_cast<double>(static_cast<int>(sc.hexElev[legal[i].toHex]) -
                              static_cast<int>(sc.hexElev[u.hex])) *
          0.4;
      double gain = static_cast<double>(bestD - after) + elevBonus;
      if (gain > bestGain) {
        bestGain = gain;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) return legal[bestIdx];
    Action endM{};
    endM.type = ACT_END_MOVEMENT;
    return endM;
  }

  // Combat phase
  bool canEnd = false;
  for (int i = 0; i < legalCount; ++i) {
    if (legal[i].type == ACT_END_COMBAT) {
      canEnd = true;
      break;
    }
  }
  int bestIdx = -1;
  double bestScore = -1e30;
  for (int i = 0; i < legalCount; ++i) {
    if (legal[i].type != ACT_DECLARE_ATTACK) continue;
    AttackPreview p = previewAttack(sc, st, legal[i].attIds, legal[i].attCount,
                                    legal[i].bombIds, legal[i].bombCount,
                                    legal[i].defIds, legal[i].defCount, legal[i].reduceOddsSteps);
    if (!p.legal) continue;
    double score = p.expectedDefenderLoss - p.expectedAttackerLoss * 1.15;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  if (bestIdx >= 0 && (!canEnd || bestScore > 0.15)) return legal[bestIdx];
  if (canEnd) {
    Action endC{};
    endC.type = ACT_END_COMBAT;
    return endC;
  }
  return bestIdx >= 0 ? legal[bestIdx] : legal[0];
}

// ─── 3. Tactical v0 Policy (Exact Parity with tactical-v0.ts) ─────────────────

HD inline int16_t tacticalTargetHexForUnit(
    const ScenarioData& sc, const GameState& st, int uid, uint8_t side) {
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
  uint8_t rg = sc.parents[sc.units[uid].parentIdx].roleGroup;
  if (side == SIDE_FRENCH) {
    if (rg == PG_FR_HOLD || rg == PG_FR_FRIANT) return sc.h527;
    if (rg == PG_FR_LANNES) {
      return st.objControl[OBJ_SANTON] != SIDE_FRENCH ? sc.objHex[OBJ_SANTON]
                                                      : sc.objHex[OBJ_BLASOWITZ];
    }
    if (rg == PG_FR_MURAT) return sc.objHex[OBJ_BLASOWITZ];
    if (rg == PG_FR_ST_HILAIRE || rg == PG_FR_VANDAMME || rg == PG_FR_BERNADOTTE) {
      return st.objControl[OBJ_PRATZEN_VILLAGE] != SIDE_FRENCH ? sc.objHex[OBJ_PRATZEN_VILLAGE]
                                                               : sc.objHex[OBJ_PRATZEN_SUMMIT];
    }
    if (st.objControl[OBJ_PRATZEN_SUMMIT] != SIDE_FRENCH) return sc.objHex[OBJ_PRATZEN_SUMMIT];
    return sc.objHex[OBJ_HOLUBITZ];
  }

  if (rg == PG_AL_KIENMAYER || rg == PG_AL_COL1 || rg == PG_AL_COL2) return sc.h325;
  if (rg == PG_AL_COL3) {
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

HD_FN Action chooseTacticalAction(
    const ScenarioData& sc, const GameState& st,
    const Action* legal, int legalCount, uint8_t side, const TacticalWeights& w) {
  uint8_t enemy = otherSide(side);

  if (st.pending.kind != PEND_NONE) {
    if (st.pending.kind == PEND_RETREAT) {
      int bestIdx = 0;
      double bestScore = -1e30;
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type != ACT_CHOOSE_RETREAT) continue;
        int h = legal[i].toHex;
        double s = static_cast<double>(sc.hexElev[h]) * w.elevationWeight;
        if (isDefenseDoubled(sc, h)) s += w.defenseTerrainWeight;
        if (sc.hexFlags[h] & HFLAG_OBJECTIVE_TAG) s += 1.5;
        if (s > bestScore) {
          bestScore = s;
          bestIdx = i;
        }
      }
      return legal[bestIdx];
    }
    if (st.pending.kind == PEND_EXCHANGE) {
      int bestIdx = 0;
      double bestPen = 1e30;
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type != ACT_CHOOSE_EXCHANGE_LOSSES) continue;
        double pen = 0.0;
        for (int k = 0; k < legal[i].attCount; ++k) {
          int uid = legal[i].attIds[k];
          const UnitDef& ud = sc.units[uid];
          const ParentDef& pd = sc.parents[ud.parentIdx];
          const ParentState& ps = st.parents[ud.parentIdx];
          pen += ud.combatStrength;
          if (!(ps.flags & PFLAG_DEMORALIZED) &&
              ps.strain + ud.combatStrength >= pd.cohesionThreshold) {
            pen += pd.demoralizeVp * 0.8;
          }
        }
        if (pen < bestPen) {
          bestPen = pen;
          bestIdx = i;
        }
      }
      return legal[bestIdx];
    }
    if (st.pending.kind == PEND_ADVANCE) {
      Action best{};
      best.type = ACT_DECLINE_ADVANCE;
      double bestScore = 0.0;
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type != ACT_ADVANCE_AFTER_COMBAT) continue;
        int h = legal[i].toHex;
        double score = w.advanceAggression;
        if (sc.hexFlags[h] & HFLAG_OBJECTIVE_TAG) score += 2.5;
        if (sc.hexElev[h] == ELEV_CREST) score += 1.0;
        if (isDefenseDoubled(sc, h)) score += 0.8;
        if (side == SIDE_ALLIED && (sc.hexFlags[h] & HFLAG_WEST_BANK)) score += w.westBankWeight;
        if (score > bestScore) {
          bestScore = score;
          best = legal[i];
        }
      }
      return best;
    }
    if (st.pending.kind == PEND_BOMBARD_RETREAT) {
      for (int i = 0; i < legalCount; ++i) {
        if (legal[i].type == ACT_BOMBARD_RETREAT && legal[i].toHex < 0) return legal[i];
      }
      return legal[0];
    }
  }

  if (st.phase == PHASE_FRENCH_MOVEMENT || st.phase == PHASE_ALLIED_MOVEMENT) {
    for (int i = 0; i < legalCount; ++i) {
      if (legal[i].type == ACT_ENTER_REINFORCEMENT) return legal[i];
    }

    Bitset1088 enemyZoc;
    computeZocSet(sc, st, enemy, enemyZoc);
    uint8_t enemyUnits[MAX_UNITS];
    int enemyCount = 0;
    for (int i = 0; i < sc.numUnits; ++i) {
      if (isUnitOnMap(st.units[i]) && sc.units[i].side == enemy) {
        enemyUnits[enemyCount++] = static_cast<uint8_t>(i);
      }
    }

    int bestIdx = -1;
    double bestGain = 0.08;
    for (int i = 0; i < legalCount; ++i) {
      if (legal[i].type != ACT_MOVE_UNIT) continue;
      int uid = legal[i].unitId;
      const UnitState& u = st.units[uid];
      if (u.hex < 0) continue;
      if ((u.flags & UFLAG_HAS_MOVED) && u.mpSpent > 1) continue;

      const UnitDef& uDef = sc.units[uid];
      const ParentState& pSt = st.parents[uDef.parentIdx];
      int16_t target = tacticalTargetHexForUnit(sc, st, uid, side);
      int curHex = u.hex;
      int dstHex = legal[i].toHex;

      double sectorWeight =
          (target == sc.objHex[OBJ_PRATZEN_VILLAGE] || target == sc.objHex[OBJ_PRATZEN_SUMMIT])
              ? w.pratzenWeight
              : ((target == sc.h325 || target == sc.h527) ? w.westBankWeight : w.northAnchorWeight);

      double score = static_cast<double>(hexDistance(sc, curHex, target) -
                                         hexDistance(sc, dstHex, target)) *
                     sectorWeight;
      score += static_cast<double>(static_cast<int>(sc.hexElev[dstHex]) -
                                   static_cast<int>(sc.hexElev[curHex])) *
               w.elevationWeight;
      int defDelta = (isDefenseDoubled(sc, dstHex) ? 1 : 0) - (isDefenseDoubled(sc, curHex) ? 1 : 0);
      score += static_cast<double>(defDelta) * w.defenseTerrainWeight;

      if (dstHex == sc.objHex[OBJ_PRATZEN_VILLAGE] || dstHex == sc.objHex[OBJ_PRATZEN_SUMMIT]) {
        score += w.pratzenWeight * 1.4;
      }
      if (side == SIDE_ALLIED &&
          (dstHex == sc.objHex[OBJ_SANTON] || dstHex == sc.objHex[OBJ_SCHLAPANITZ] ||
           dstHex == sc.objHex[OBJ_ZURAN])) {
        score += 3.0;
      }
      if (side == SIDE_FRENCH &&
          (dstHex == sc.objHex[OBJ_BLASOWITZ] || dstHex == sc.objHex[OBJ_HOLUBITZ])) {
        score += 2.2;
      }
      if (side == SIDE_ALLIED && uDef.type == UTYPE_INFANTRY &&
          (sc.hexFlags[dstHex] & HFLAG_WEST_BANK) && !(sc.hexFlags[curHex] & HFLAG_WEST_BANK)) {
        score += w.westBankWeight * 1.3;
      }

      if (uDef.type == UTYPE_ARTILLERY) {
        if (enemyZoc.test(dstHex)) {
          score -= 4.0;
        } else {
          if (sc.hexElev[dstHex] == ELEV_CREST) score += w.artyCrestBonus;
          int minEnemyDist = 99;
          for (int e = 0; e < enemyCount; ++e) {
            int d = hexDistance(sc, dstHex, st.units[enemyUnits[e]].hex);
            if (d < minEnemyDist) minEnemyDist = d;
          }
          int idealMax = (sc.hexElev[dstHex] == ELEV_CREST) ? 3 : 2;
          if (minEnemyDist >= 2 && minEnemyDist <= idealMax) score += 1.6;
        }
      } else {
        if (enemyZoc.test(dstHex)) {
          int enemyCs = 0;
          for (int e = 0; e < enemyCount; ++e) {
            int eid = enemyUnits[e];
            if (areInContact(sc, dstHex, st.units[eid].hex)) enemyCs += sc.units[eid].combatStrength;
          }
          double ratio = static_cast<double>(uDef.combatStrength) /
                         static_cast<double>(enemyCs > 1 ? enemyCs : 1);
          if (pSt.flags & PFLAG_DEMORALIZED) {
            score -= w.demorCautionWeight * 2.0;
          } else if (ratio >= 0.8) {
            score += w.contactAggression * (ratio < 2.0 ? ratio : 2.0);
          } else {
            score -= (1.0 - ratio) * 1.5;
          }
        }
      }

      if ((sc.hexFlags[curHex] & HFLAG_OBJECTIVE_TAG) &&
          !(sc.hexFlags[dstHex] & HFLAG_OBJECTIVE_TAG)) {
        score -= 2.2;
      }

      if (score > bestGain) {
        bestGain = score;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) return legal[bestIdx];
    Action endM{};
    endM.type = ACT_END_MOVEMENT;
    return endM;
  }

  // Combat phase
  bool canEnd = false;
  for (int i = 0; i < legalCount; ++i) {
    if (legal[i].type == ACT_END_COMBAT) {
      canEnd = true;
      break;
    }
  }
  int bestIdx = -1;
  double bestScore = -1e30;
  for (int i = 0; i < legalCount; ++i) {
    if (legal[i].type != ACT_DECLARE_ATTACK) continue;
    AttackPreview p = previewAttack(sc, st, legal[i].attIds, legal[i].attCount,
                                    legal[i].bombIds, legal[i].bombCount,
                                    legal[i].defIds, legal[i].defCount, legal[i].reduceOddsSteps);
    if (!p.legal) continue;
    double score = p.expectedDefenderLoss - p.expectedAttackerLoss * w.combatAttackerLossRisk;
    for (int d = 0; d < legal[i].defCount; ++d) {
      int did = legal[i].defIds[d];
      const UnitDef& dd = sc.units[did];
      if (sc.hexFlags[st.units[did].hex] & HFLAG_OBJECTIVE_TAG) score += 1.0;
      const ParentDef& pd = sc.parents[dd.parentIdx];
      const ParentState& ps = st.parents[dd.parentIdx];
      if (!(ps.flags & PFLAG_DEMORALIZED) && ps.strain + dd.combatStrength >= pd.cohesionThreshold) {
        double denom = dd.combatStrength > 1 ? dd.combatStrength : 1;
        score += w.combatDemorTipBonus * (p.expectedDefenderLoss / denom);
      }
    }
    if (legal[i].attCount == 0 && legal[i].bombCount > 0) score += 0.4;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx >= 0 && (!canEnd || bestScore >= w.combatMinOptionalEv)) return legal[bestIdx];
  if (canEnd) {
    Action endC{};
    endC.type = ACT_END_COMBAT;
    return endC;
  }
  return bestIdx >= 0 ? legal[bestIdx] : legal[0];
}

// ─── Zero-Buffer Fast Movement Paths (Exact Parity with Random, Greedy & Tactical!) ───

HD_FN Action chooseRandomLegalMovementFast(
    const ScenarioData& sc, const GameState& st, uint8_t side, RandomLegalState& pol) {
  double value = 0.0;
  nextFloat(pol.rng, value, pol.rng);

  for (int uid = 0; uid < sc.numUnits; ++uid) {
    const UnitState& u = st.units[uid];
    if ((u.flags & UFLAG_ELIMINATED) || !(u.flags & UFLAG_OFF_MAP) || sc.units[uid].side != side) {
      continue;
    }
    int16_t eh = -1;
    if (canEnterReinforcement(sc, st, uid, eh)) {
      Action a{};
      a.type = ACT_ENTER_REINFORCEMENT;
      a.unitId = static_cast<uint8_t>(uid);
      a.toHex = eh;
      return a;
    }
  }

  int movedCount = 0;
  for (int i = 0; i < sc.numUnits; ++i) {
    if (st.units[i].flags & UFLAG_HAS_MOVED) movedCount++;
  }
  if (movedCount >= 8 || value < 0.12) {
    Action endM{};
    endM.type = ACT_END_MOVEMENT;
    return endM;
  }

  Bitset1088 frOcc, alOcc, enemyZoc;
  buildOccBitsets(sc, st, frOcc, alOcc);
  uint8_t enemy = otherSide(side);
  computeZocSet(sc, st, enemy, enemyZoc);
  const Bitset1088& enOcc = (enemy == SIDE_FRENCH) ? frOcc : alOcc;
  const Bitset1088& myOcc = (side == SIDE_FRENCH) ? frOcc : alOcc;

  uint16_t counts[MAX_UNITS];
  int totalMoves = 0;
  ReachableList rl;
  for (int uid = 0; uid < sc.numUnits; ++uid) {
    counts[uid] = 0;
    if (!isUnitOnMap(st.units[uid]) || sc.units[uid].side != side) continue;
    computeReachableHexesWithCtx(sc, st, uid, enOcc, myOcc, enemyZoc, rl);
    counts[uid] = static_cast<uint16_t>(rl.count);
    totalMoves += rl.count;
  }

  if (totalMoves == 0) {
    Action endM{};
    endM.type = ACT_END_MOVEMENT;
    return endM;
  }

  int pick = static_cast<int>(value * static_cast<double>(totalMoves)) % totalMoves;
  int acc = 0;
  for (int uid = 0; uid < sc.numUnits; ++uid) {
    if (pick < acc + counts[uid]) {
      computeReachableHexesWithCtx(sc, st, uid, enOcc, myOcc, enemyZoc, rl);
      Action a{};
      a.type = ACT_MOVE_UNIT;
      a.unitId = static_cast<uint8_t>(uid);
      a.toHex = rl.hexes[pick - acc];
      return a;
    }
    acc += counts[uid];
  }
  Action endM{};
  endM.type = ACT_END_MOVEMENT;
  return endM;
}

HD_FN Action chooseGreedyMovementFast(const ScenarioData& sc, const GameState& st, uint8_t side) {
  for (int uid = 0; uid < sc.numUnits; ++uid) {
    const UnitState& u = st.units[uid];
    if ((u.flags & UFLAG_ELIMINATED) || !(u.flags & UFLAG_OFF_MAP) || sc.units[uid].side != side) {
      continue;
    }
    int16_t eh = -1;
    if (canEnterReinforcement(sc, st, uid, eh)) {
      Action a{};
      a.type = ACT_ENTER_REINFORCEMENT;
      a.unitId = static_cast<uint8_t>(uid);
      a.toHex = eh;
      return a;
    }
  }

  int16_t targets[4];
  int numTargets = 0;
  if (side == SIDE_FRENCH) {
    targets[0] = sc.objHex[OBJ_PRATZEN_VILLAGE];
    targets[1] = sc.objHex[OBJ_PRATZEN_SUMMIT];
    targets[2] = sc.objHex[OBJ_BLASOWITZ];
    numTargets = 3;
  } else {
    targets[0] = sc.objHex[OBJ_PRATZEN_VILLAGE];
    targets[1] = sc.objHex[OBJ_PRATZEN_SUMMIT];
    targets[2] = sc.objHex[OBJ_SCHLAPANITZ];
    targets[3] = sc.objHex[OBJ_SANTON];
    numTargets = 4;
  }

  Bitset1088 frOcc, alOcc, enemyZoc;
  buildOccBitsets(sc, st, frOcc, alOcc);
  uint8_t enemy = otherSide(side);
  computeZocSet(sc, st, enemy, enemyZoc);
  const Bitset1088& enOcc = (enemy == SIDE_FRENCH) ? frOcc : alOcc;
  const Bitset1088& myOcc = (side == SIDE_FRENCH) ? frOcc : alOcc;

  Action bestMove{};
  bestMove.type = ACT_END_MOVEMENT;
  double bestGain = 0.05;
  ReachableList rl;

  for (int uid = 0; uid < sc.numUnits; ++uid) {
    const UnitState& u = st.units[uid];
    if (!isUnitOnMap(u) || sc.units[uid].side != side) continue;
    if (u.flags & UFLAG_HAS_MOVED) continue; // Greedy skips any unit that already moved!
    computeReachableHexesWithCtx(sc, st, uid, enOcc, myOcc, enemyZoc, rl);
    if (rl.count == 0) continue;

    int16_t bestT = targets[0];
    int bestD = hexDistance(sc, u.hex, bestT);
    for (int t = 1; t < numTargets; ++t) {
      int d = hexDistance(sc, u.hex, targets[t]);
      if (d < bestD) {
        bestD = d;
        bestT = targets[t];
      }
    }
    int curElev = sc.hexElev[u.hex];

    for (int i = 0; i < rl.count; ++i) {
      int16_t dstHex = rl.hexes[i];
      int after = hexDistance(sc, dstHex, bestT);
      double elevBonus = static_cast<double>(static_cast<int>(sc.hexElev[dstHex]) - curElev) * 0.4;
      double gain = static_cast<double>(bestD - after) + elevBonus;
      if (gain > bestGain) {
        bestGain = gain;
        bestMove.type = ACT_MOVE_UNIT;
        bestMove.unitId = static_cast<uint8_t>(uid);
        bestMove.toHex = dstHex;
      }
    }
  }
  return bestMove;
}

HD_FN Action chooseTacticalMovementFast(
    const ScenarioData& sc, const GameState& st, uint8_t side, const TacticalWeights& w) {
  for (int uid = 0; uid < sc.numUnits; ++uid) {
    const UnitState& u = st.units[uid];
    if ((u.flags & UFLAG_ELIMINATED) || !(u.flags & UFLAG_OFF_MAP) || sc.units[uid].side != side) {
      continue;
    }
    int16_t eh = -1;
    if (canEnterReinforcement(sc, st, uid, eh)) {
      Action a{};
      a.type = ACT_ENTER_REINFORCEMENT;
      a.unitId = static_cast<uint8_t>(uid);
      a.toHex = eh;
      return a;
    }
  }

  Bitset1088 frOcc, alOcc, enemyZoc;
  buildOccBitsets(sc, st, frOcc, alOcc);
  uint8_t enemy = otherSide(side);
  computeZocSet(sc, st, enemy, enemyZoc);
  const Bitset1088& enOcc = (enemy == SIDE_FRENCH) ? frOcc : alOcc;
  const Bitset1088& myOcc = (side == SIDE_FRENCH) ? frOcc : alOcc;

  uint8_t enemyUnits[MAX_UNITS];
  int enemyCount = 0;
  for (int i = 0; i < sc.numUnits; ++i) {
    if (isUnitOnMap(st.units[i]) && sc.units[i].side == enemy) {
      enemyUnits[enemyCount++] = static_cast<uint8_t>(i);
    }
  }

  Action bestMove{};
  bestMove.type = ACT_END_MOVEMENT;
  double bestGain = 0.08;
  ReachableList rl;

  for (int uid = 0; uid < sc.numUnits; ++uid) {
    const UnitState& u = st.units[uid];
    if (!isUnitOnMap(u) || sc.units[uid].side != side) continue;
    if ((u.flags & UFLAG_HAS_MOVED) && u.mpSpent > 1) continue; // Skip already-moved BEFORE Dijkstra!
    computeReachableHexesWithCtx(sc, st, uid, enOcc, myOcc, enemyZoc, rl);
    if (rl.count == 0) continue;

    const UnitDef& uDef = sc.units[uid];
    const ParentState& pSt = st.parents[uDef.parentIdx];
    int16_t target = tacticalTargetHexForUnit(sc, st, uid, side);
    int curHex = u.hex;
    int curDist = hexDistance(sc, curHex, target);
    int curElev = sc.hexElev[curHex];
    int curDefD = isDefenseDoubled(sc, curHex) ? 1 : 0;
    bool curObj = (sc.hexFlags[curHex] & HFLAG_OBJECTIVE_TAG) != 0;
    bool curWest = (sc.hexFlags[curHex] & HFLAG_WEST_BANK) != 0;

    double sectorWeight =
        (target == sc.objHex[OBJ_PRATZEN_VILLAGE] || target == sc.objHex[OBJ_PRATZEN_SUMMIT])
            ? w.pratzenWeight
            : ((target == sc.h325 || target == sc.h527) ? w.westBankWeight : w.northAnchorWeight);

    for (int i = 0; i < rl.count; ++i) {
      int dstHex = rl.hexes[i];
      double score = static_cast<double>(curDist - hexDistance(sc, dstHex, target)) * sectorWeight;
      score += static_cast<double>(static_cast<int>(sc.hexElev[dstHex]) - curElev) * w.elevationWeight;
      int defDelta = (isDefenseDoubled(sc, dstHex) ? 1 : 0) - curDefD;
      score += static_cast<double>(defDelta) * w.defenseTerrainWeight;

      if (dstHex == sc.objHex[OBJ_PRATZEN_VILLAGE] || dstHex == sc.objHex[OBJ_PRATZEN_SUMMIT]) {
        score += w.pratzenWeight * 1.4;
      }
      if (side == SIDE_ALLIED &&
          (dstHex == sc.objHex[OBJ_SANTON] || dstHex == sc.objHex[OBJ_SCHLAPANITZ] ||
           dstHex == sc.objHex[OBJ_ZURAN])) {
        score += 3.0;
      }
      if (side == SIDE_FRENCH &&
          (dstHex == sc.objHex[OBJ_BLASOWITZ] || dstHex == sc.objHex[OBJ_HOLUBITZ])) {
        score += 2.2;
      }
      if (side == SIDE_ALLIED && uDef.type == UTYPE_INFANTRY &&
          (sc.hexFlags[dstHex] & HFLAG_WEST_BANK) && !curWest) {
        score += w.westBankWeight * 1.3;
      }

      if (uDef.type == UTYPE_ARTILLERY) {
        if (enemyZoc.test(dstHex)) {
          score -= 4.0;
        } else {
          if (sc.hexElev[dstHex] == ELEV_CREST) score += w.artyCrestBonus;
          int minEnemyDist = 99;
          for (int e = 0; e < enemyCount; ++e) {
            int d = hexDistance(sc, dstHex, st.units[enemyUnits[e]].hex);
            if (d < minEnemyDist) minEnemyDist = d;
          }
          int idealMax = (sc.hexElev[dstHex] == ELEV_CREST) ? 3 : 2;
          if (minEnemyDist >= 2 && minEnemyDist <= idealMax) score += 1.6;
        }
      } else {
        if (enemyZoc.test(dstHex)) {
          int enemyCs = 0;
          for (int e = 0; e < enemyCount; ++e) {
            int eid = enemyUnits[e];
            if (areInContact(sc, dstHex, st.units[eid].hex)) enemyCs += sc.units[eid].combatStrength;
          }
          double ratio = static_cast<double>(uDef.combatStrength) /
                         static_cast<double>(enemyCs > 1 ? enemyCs : 1);
          if (pSt.flags & PFLAG_DEMORALIZED) {
            score -= w.demorCautionWeight * 2.0;
          } else if (ratio >= 0.8) {
            score += w.contactAggression * (ratio < 2.0 ? ratio : 2.0);
          } else {
            score -= (1.0 - ratio) * 1.5;
          }
        }
      }

      if (curObj && !(sc.hexFlags[dstHex] & HFLAG_OBJECTIVE_TAG)) {
        score -= 2.2;
      }

      if (score > bestGain) {
        bestGain = score;
        bestMove.type = ACT_MOVE_UNIT;
        bestMove.unitId = static_cast<uint8_t>(uid);
        bestMove.toHex = static_cast<int16_t>(dstHex);
      }
    }
  }
  return bestMove;
}

} // namespace nap
