#pragma once

#include <algorithm>
#include <fstream>
#include <queue>
#include <sstream>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include "austerlitz_engine.hpp"
#include "json_min.hpp"

namespace nap {

struct ScenarioMeta {
  std::string scenarioId;
  std::string rulesPackVersion;
  std::string rulesHash;
  std::vector<std::string> unitIds;
  std::vector<std::string> parentIds;
};

inline uint8_t parseTerrain(const std::string& t) {
  if (t == "building") return TER_BUILDING;
  if (t == "woods") return TER_WOODS;
  if (t == "woods-road") return TER_WOODS_ROAD;
  if (t == "walled") return TER_WALLED;
  if (t == "fortified") return TER_FORTIFIED;
  if (t == "pond") return TER_POND;
  return TER_CLEAR; // "clear", "road", etc.
}

inline uint8_t parseElevation(const std::string& e) {
  if (e == "crest") return ELEV_CREST;
  if (e == "shoulder") return ELEV_SHOULDER;
  return ELEV_LOW;
}

inline uint8_t parseParentRoleGroup(const std::string& id) {
  if (id == "fr_hold") return PG_FR_HOLD;
  if (id == "fr_friant") return PG_FR_FRIANT;
  if (id == "fr_lannes") return PG_FR_LANNES;
  if (id == "fr_murat") return PG_FR_MURAT;
  if (id == "fr_st_hilaire") return PG_FR_ST_HILAIRE;
  if (id == "fr_vandamme") return PG_FR_VANDAMME;
  if (id == "fr_bernadotte") return PG_FR_BERNADOTTE;
  if (id == "fr_reserve") return PG_FR_RESERVE;
  if (id == "al_kienmayer") return PG_AL_KIENMAYER;
  if (id == "al_col1") return PG_AL_COL1;
  if (id == "al_col2") return PG_AL_COL2;
  if (id == "al_col3") return PG_AL_COL3;
  if (id == "al_col4") return PG_AL_COL4;
  if (id == "al_col5") return PG_AL_COL5;
  if (id == "al_ru_guard") return PG_AL_RU_GUARD;
  if (id == "al_bagration") return PG_AL_BAGRATION;
  return PG_OTHER;
}

inline uint64_t makeEdgeKey(int a, int b) {
  int lo = a < b ? a : b;
  int hi = a < b ? b : a;
  return (static_cast<uint64_t>(lo) << 32) | static_cast<uint64_t>(hi);
}

inline bool loadScenarioFromJson(const std::string& path, ScenarioData& sc, ScenarioMeta& meta) {
  std::ifstream f(path);
  if (!f.is_open()) {
    throw std::runtime_error("Failed to open scenario JSON: " + path);
  }
  std::ostringstream ss;
  ss << f.rdbuf();
  JsonValue root = parseJson(ss.str());

  std::memset(&sc, 0, sizeof(ScenarioData));
  for (int i = 0; i < MAX_HEX_ID; ++i) sc.hexIdToIdx[i] = -1;
  for (int i = 0; i < MAX_HEXES; ++i) {
    sc.hexObjSlot[i] = -1;
    for (int k = 0; k < 6; ++k) sc.neighbors[i][k] = -1;
  }

  meta.scenarioId = root.getStr("scenarioId", "austerlitz");
  meta.rulesPackVersion = root.getStr("rulesPackVersion", "");
  meta.rulesHash = root.getStr("rulesHash", "");

  sc.cols = static_cast<int16_t>(root.getInt("cols", 31));
  sc.rows = static_cast<int16_t>(root.getInt("rows", 34));
  sc.turns = static_cast<int16_t>(root.getInt("turns", 10));

  const auto& obj = root.at("objectives");
  const auto& vc = root.at("victoryConfig");
  const auto& hexesArr = root.at("hexes").arr;
  const auto& streamsArr = root.at("streamEdges").arr;
  const auto& parentsArr = root.at("parents").arr;
  const auto& unitsArr = root.at("units").arr;

  if (static_cast<int>(hexesArr.size()) > MAX_HEXES) {
    throw std::runtime_error("Too many hexes for MAX_HEXES");
  }
  if (static_cast<int>(unitsArr.size()) > MAX_UNITS) {
    throw std::runtime_error("Too many units for MAX_UNITS");
  }
  if (static_cast<int>(parentsArr.size()) > MAX_PARENTS) {
    throw std::runtime_error("Too many parents for MAX_PARENTS");
  }

  // West bank / penetration zone set
  std::unordered_set<int> westBankIds;
  if (root.has("scoring") && root.at("scoring").has("penetrationZone")) {
    for (const auto& v : root.at("scoring").at("penetrationZone").at("hexes").arr) {
      westBankIds.insert(static_cast<int>(v.num));
    }
  } else {
    for (const auto& v : obj.at("goldbachWestBankHexes").arr) {
      westBankIds.insert(static_cast<int>(v.num));
    }
  }

  std::string frEdge = obj.getStr("frenchLocEdge", "west");
  std::vector<std::string> alEdges;
  for (const auto& v : obj.at("alliedLocEdges").arr) alEdges.push_back(v.str);

  auto isOnEdge = [&](int col, int row, const std::string& edge) -> bool {
    if (edge == "west") return col == 1;
    if (edge == "east") return col == sc.cols;
    if (edge == "north") return row == 1;
    return row == sc.rows;
  };

  // Road edges set (by HexId pair)
  std::unordered_set<uint64_t> roadEdgeSet;

  // 1. Load hexes
  sc.numHexes = static_cast<int16_t>(hexesArr.size());
  for (int i = 0; i < sc.numHexes; ++i) {
    const auto& h = hexesArr[i];
    int id = h.getInt("id");
    int col = h.getInt("col", id / 100);
    int row = h.getInt("row", id % 100);
    uint8_t ter = parseTerrain(h.getStr("terrain", "clear"));
    uint8_t elev = parseElevation(h.getStr("elevation", "low"));

    sc.hexIdToIdx[id] = static_cast<int16_t>(i);
    sc.hexIdxToId[i] = static_cast<uint16_t>(id);
    sc.hexCol[i] = static_cast<uint8_t>(col);
    sc.hexRow[i] = static_cast<uint8_t>(row);
    sc.hexTerrain[i] = ter;
    sc.hexElev[i] = elev;

    uint8_t flags = 0;
    if (h.has("roadNeighbors") && !h.at("roadNeighbors").arr.empty()) {
      flags |= HFLAG_HAS_ROAD;
      for (const auto& rn : h.at("roadNeighbors").arr) {
        roadEdgeSet.insert(makeEdgeKey(id, static_cast<int>(rn.num)));
      }
    }
    if (h.has("objectiveTag") && !h.at("objectiveTag").isNull() && !h.at("objectiveTag").str.empty()) {
      flags |= HFLAG_OBJECTIVE_TAG;
    }
    if (westBankIds.count(id)) flags |= HFLAG_WEST_BANK;
    if (isOnEdge(col, row, frEdge)) flags |= HFLAG_FR_LOC_EDGE;
    for (const auto& ae : alEdges) {
      if (isOnEdge(col, row, ae)) flags |= HFLAG_AL_LOC_EDGE;
    }
    if (ter == TER_BUILDING || ter == TER_WOODS_ROAD || ter == TER_WALLED || ter == TER_FORTIFIED) {
      flags |= HFLAG_DEF_DOUBLED;
    }
    sc.hexFlags[i] = flags;
  }

  auto lookupHex = [&](int id) -> int16_t {
    if (id < 0 || id >= MAX_HEX_ID) return -1;
    return sc.hexIdToIdx[id];
  };

  // Objectives
  sc.objHex[OBJ_PRATZEN_VILLAGE] = lookupHex(obj.getInt("pratzenVillageHex"));
  sc.objHex[OBJ_PRATZEN_SUMMIT] = lookupHex(obj.getInt("pratzenSummitHex"));
  sc.objHex[OBJ_SANTON] = lookupHex(obj.getInt("santonHex"));
  sc.objHex[OBJ_SCHLAPANITZ] = lookupHex(obj.getInt("schlapanitzHex"));
  sc.objHex[OBJ_ZURAN] = lookupHex(obj.getInt("zuranHex"));
  sc.objHex[OBJ_BLASOWITZ] = lookupHex(obj.getInt("blasowitzHex"));
  sc.objHex[OBJ_HOLUBITZ] = lookupHex(obj.getInt("holubitzHex"));

  std::string guardParentId = "fr_reserve";
  if (root.has("scoring")) {
    const auto& scfg = root.at("scoring");
    sc.useGenericScoring = 1;
    if (scfg.has("decisiveGuardParentId")) {
      guardParentId = scfg.getStr("decisiveGuardParentId", "fr_reserve");
    }
    std::string blockerId = scfg.getStr("decisiveBlockerRuleId", "");

    const auto& ohexes = scfg.at("objectiveHexes").arr;
    sc.numObjSlots = static_cast<uint8_t>(std::min<size_t>(ohexes.size(), MAX_OBJ_SLOTS));
    for (int s = 0; s < sc.numObjSlots; ++s) {
      int16_t hIdx = lookupHex(ohexes[s].getInt("hex"));
      sc.genericObjHex[s] = hIdx;
      sc.objInitOwner[s] = (ohexes[s].getStr("initialOwner") == "french") ? SIDE_FRENCH : SIDE_ALLIED;
      std::string tag = ohexes[s].getStr("tag", "");
      sc.objHeuristicVp[s] = (tag == "primary_obj" || tag == "pratzen") ? 10 : 6;
      if (hIdx >= 0) sc.hexObjSlot[hIdx] = static_cast<int8_t>(s);
    }

    const auto& orules = scfg.at("objectiveRules").arr;
    sc.numObjRules = static_cast<uint8_t>(std::min<size_t>(orules.size(), MAX_OBJ_RULES));
    for (int r = 0; r < sc.numObjRules; ++r) {
      const auto& ro = orules[r];
      GenericObjRule& gr = sc.objRules[r];
      std::string m = ro.getStr("mode", "all");
      gr.mode = (m == "partial") ? OBJ_MODE_PARTIAL : (m == "any" ? OBJ_MODE_ANY : OBJ_MODE_ALL);
      gr.side = (ro.getStr("side") == "french") ? SIDE_FRENCH : SIDE_ALLIED;
      gr.vp = static_cast<int16_t>(ro.getInt("vp"));
      gr.requireLive = ro.getBool("requireLiveUndemoralizedOccupant", false) ? 1 : 0;
      gr.isDecisiveBlocker = (!blockerId.empty() && ro.getStr("id") == blockerId) ? 1 : 0;
      const auto& hxArr = ro.at("hexes").arr;
      gr.hexCount = static_cast<uint8_t>(std::min<size_t>(hxArr.size(), 4));
      for (int k = 0; k < gr.hexCount; ++k) {
        int16_t hIdx = lookupHex(static_cast<int>(hxArr[k].num));
        gr.hexIdx[k] = hIdx;
        gr.objSlot[k] = (hIdx >= 0) ? sc.hexObjSlot[hIdx] : -1;
      }
    }

    if (scfg.has("penetrationZone")) {
      const auto& pz = scfg.at("penetrationZone");
      sc.penSide = (pz.getStr("side") == "french") ? SIDE_FRENCH : SIDE_ALLIED;
      sc.penCapVp = static_cast<int16_t>(pz.getInt("capVp", 0));
      uint8_t mask = 0;
      for (const auto& ut : pz.at("unitTypes").arr) {
        if (ut.str == "infantry") mask |= (1u << UTYPE_INFANTRY);
        else if (ut.str == "cavalry") mask |= (1u << UTYPE_CAVALRY);
        else if (ut.str == "artillery") mask |= (1u << UTYPE_ARTILLERY);
      }
      sc.penTypeMask = mask;
    }
  } else {
    sc.useGenericScoring = 0;
    sc.numObjSlots = 7;
    for (int s = 0; s < 7; ++s) {
      if (sc.objHex[s] >= 0) sc.hexObjSlot[sc.objHex[s]] = static_cast<int8_t>(s);
    }
  }

  // Victory config
  sc.vc.pratzenBothFrenchVp = static_cast<int16_t>(vc.getInt("pratzenBothFrenchVp"));
  sc.vc.pratzenOneFrenchVp = static_cast<int16_t>(vc.getInt("pratzenOneFrenchVp"));
  sc.vc.pratzenBothAlliedVp = static_cast<int16_t>(vc.getInt("pratzenBothAlliedVp"));
  sc.vc.westBankInfCsCapVp = static_cast<int16_t>(vc.getInt("westBankInfCsCapVp"));
  sc.vc.schlapanitzOrZuranAlliedVp = static_cast<int16_t>(vc.getInt("schlapanitzOrZuranAlliedVp"));
  sc.vc.santonAlliedVp = static_cast<int16_t>(vc.getInt("santonAlliedVp"));
  sc.vc.blasowitzAndHolubitzFrenchVp = static_cast<int16_t>(vc.getInt("blasowitzAndHolubitzFrenchVp"));
  sc.vc.frenchDecisiveNetVp = static_cast<int16_t>(vc.getInt("frenchDecisiveNetVp"));
  sc.vc.frenchTacticalNetVp = static_cast<int16_t>(vc.getInt("frenchTacticalNetVp"));
  sc.vc.drawMinNetVp = static_cast<int16_t>(vc.getInt("drawMinNetVp"));
  sc.vc.alliedIsolationParentVp = static_cast<int16_t>(vc.getInt("alliedIsolationParentVp", 0));
  sc.vc.alliedIsolationCapVp = static_cast<int16_t>(vc.getInt("alliedIsolationCapVp", 0));
  sc.vc.pocketCsMultiplier = vc.getNum("pocketCsMultiplier", 1.0);

  // Dynamic tactical anchor indices (Austerlitz-only; disabled for generic scoring scenarios)
  if (sc.useGenericScoring) {
    for (int i = 0; i < 8; ++i) sc.cordonHexes[i] = -1;
    for (int i = 0; i < 3; ++i) sc.cordonAnchors[i] = -1;
    for (int i = 0; i < 4; ++i) sc.bridgeHeads[i] = -1;
    sc.h527 = sc.h724 = sc.h723 = sc.h623 = sc.h525 = sc.h325 = sc.h324 = sc.h1426 = sc.h1423 = -1;
  } else {
    static constexpr int CORDON_IDS[8] = {1520, 1521, 1422, 1423, 1424, 1425, 1426, 1427};
    for (int i = 0; i < 8; ++i) sc.cordonHexes[i] = lookupHex(CORDON_IDS[i]);
    static constexpr int ANCHOR_IDS[3] = {1520, 1423, 1426};
    for (int i = 0; i < 3; ++i) sc.cordonAnchors[i] = lookupHex(ANCHOR_IDS[i]);
    static constexpr int BRIDGE_IDS[4] = {527, 723, 724, 917};
    for (int i = 0; i < 4; ++i) sc.bridgeHeads[i] = lookupHex(BRIDGE_IDS[i]);
    sc.h527 = lookupHex(527);
    sc.h724 = lookupHex(724);
    sc.h723 = lookupHex(723);
    sc.h623 = lookupHex(623);
    sc.h525 = lookupHex(525);
    sc.h325 = lookupHex(325);
    sc.h324 = lookupHex(324);
    sc.h1426 = lookupHex(1426);
    sc.h1423 = lookupHex(1423);
  }

  // 2. Stream edges map (crossing: 1=none/impassable, 2=bridge, 3=ford)
  std::unordered_map<uint64_t, uint8_t> streamCrossing;
  for (const auto& se : streamsArr) {
    int a = se.getInt("from");
    int b = se.getInt("to");
    std::string cr = se.getStr("crossing", "none");
    uint8_t code = (cr == "bridge") ? 2 : (cr == "ford" ? 3 : 1);
    streamCrossing[makeEdgeKey(a, b)] = code;
  }

  // 3. Adjacency & edge tables in EXACT getNeighbors order (N, NE, SE, S, SW, NW)
  static constexpr int EVEN_DC[6] = {0, 1, 1, 0, -1, -1};
  static constexpr int EVEN_DR[6] = {-1, 0, 1, 1, 1, 0};
  static constexpr int ODD_DC[6] = {0, 1, 1, 0, -1, -1};
  static constexpr int ODD_DR[6] = {-1, -1, 0, 1, 0, -1};

  for (int h = 0; h < sc.numHexes; ++h) {
    int col = sc.hexCol[h];
    int row = sc.hexRow[h];
    int hid = sc.hexIdxToId[h];
    const int* dc = (col & 1) == 0 ? EVEN_DC : ODD_DC;
    const int* dr = (col & 1) == 0 ? EVEN_DR : ODD_DR;
    int cnt = 0;

    for (int d = 0; d < 6; ++d) {
      int nc = col + dc[d];
      int nr = row + dr[d];
      if (nc < 1 || nc > sc.cols || nr < 1 || nr > sc.rows) continue;
      int nid = nc * 100 + nr;
      int16_t nb = lookupHex(nid);
      if (nb < 0) continue;

      uint8_t ef = 0;
      uint64_t ek = makeEdgeKey(hid, nid);
      auto sit = streamCrossing.find(ek);
      uint8_t crossing = (sit != streamCrossing.end()) ? sit->second : 0;
      if (crossing == 1) ef |= EFLAG_IMPASSABLE_STREAM;
      else if (crossing == 2) ef |= EFLAG_BRIDGE;
      else if (crossing == 3) ef |= EFLAG_FORD;

      bool isRoad = roadEdgeSet.count(ek) > 0;
      if (isRoad) ef |= EFLAG_ROAD;

      uint8_t ta = sc.hexTerrain[h];
      uint8_t tb = sc.hexTerrain[nb];
      bool passableTer = (tb != TER_POND && tb != TER_WOODS);
      bool woodsRoadOk = (ta != TER_WOODS_ROAD && tb != TER_WOODS_ROAD) || isRoad;

      bool crossInf = passableTer && (crossing != 1) && woodsRoadOk;
      bool crossArty = crossInf && (crossing != 3);
      if (crossInf) ef |= EFLAG_CROSS_INFCAV;
      if (crossArty) ef |= EFLAG_CROSS_ARTY;

      uint8_t costInf = 0, costArty = 0;
      int uphill = (sc.hexElev[nb] > sc.hexElev[h] && !isRoad) ? 1 : 0;
      if (crossInf) costInf = static_cast<uint8_t>((crossing == 3 ? 2 : 1) + uphill);
      if (crossArty) costArty = static_cast<uint8_t>(1 + uphill);

      sc.neighbors[h][cnt] = nb;
      sc.edgeFlags[h][cnt] = ef;
      sc.stepCostInfCav[h][cnt] = costInf;
      sc.stepCostArty[h][cnt] = costArty;
      cnt++;
    }
    sc.numNeighbors[h] = static_cast<uint8_t>(cnt);
  }

  // 4. Precompute exact `artyCanBombard` LOS & range table matching `canArtilleryBombardHex`!
  for (int g = 0; g < sc.numHexes; ++g) {
    sc.artyCanBombard[g].clear();
    int maxRange = (sc.hexElev[g] == ELEV_CREST) ? 3 : 2;
    for (int t = 0; t < sc.numHexes; ++t) {
      if (g == t) continue;
      int dist = hexDistance(sc, g, t);
      if (dist == 1) {
        int slot = findNeighborSlot(sc, g, t);
        if (slot >= 0 && (sc.edgeFlags[g][slot] & (EFLAG_IMPASSABLE_STREAM | EFLAG_FORD))) {
          sc.artyCanBombard[g].set(t);
        }
        continue;
      }
      if (dist < 2 || dist > maxRange) continue;

      // Exact intermediateHexes BFS from g to t bounded to radius dist-1
      bool blocked = false;
      std::vector<uint8_t> vis(sc.numHexes, 0);
      std::queue<std::pair<int, int>> q;
      vis[g] = 1;
      q.push({g, 0});
      while (!q.empty() && !blocked) {
        auto [cur, curD] = q.front();
        q.pop();
        if (curD >= dist - 1) continue;
        for (int k = 0; k < sc.numNeighbors[cur]; ++k) {
          int nb = sc.neighbors[cur][k];
          if (vis[nb]) continue;
          vis[nb] = 1;
          int nd = curD + 1;
          if (nb != g && nb != t && nd + hexDistance(sc, nb, t) == dist) {
            uint8_t ter = sc.hexTerrain[nb];
            if (ter == TER_WOODS || ter == TER_WOODS_ROAD || ter == TER_POND) {
              blocked = true;
              break;
            }
          }
          q.push({nb, nd});
        }
      }
      if (!blocked) sc.artyCanBombard[g].set(t);
    }
  }

  // 5. Parents & Units
  sc.numParents = static_cast<int16_t>(parentsArr.size());
  meta.parentIds.clear();
  std::unordered_map<std::string, int> parentIdToIdx;
  for (int i = 0; i < sc.numParents; ++i) {
    const auto& p = parentsArr[i];
    std::string pid = p.getStr("id");
    meta.parentIds.push_back(pid);
    parentIdToIdx[pid] = i;

    ParentDef& pd = sc.parents[i];
    pd.side = (p.getStr("side") == "french") ? SIDE_FRENCH : SIDE_ALLIED;
    pd.isGuard = (p.getStr("tier") == "guard") ? 1 : 0;
    pd.startingCs = static_cast<uint8_t>(p.getInt("startingCs"));
    pd.cohesionThreshold = static_cast<uint8_t>(p.getInt("cohesionThreshold"));
    pd.demoralizeVp = static_cast<uint8_t>(p.getInt("demoralizeVp"));
    pd.shatterVp = static_cast<uint8_t>(p.getInt("shatterVp"));
    pd.isFrReserve = (pid == guardParentId) ? 1 : 0;
    pd.roleGroup = parseParentRoleGroup(pid);
    pd.memberStart = 0;
    pd.memberCount = 0;
  }

  sc.numUnits = static_cast<int16_t>(unitsArr.size());
  meta.unitIds.clear();
  std::vector<std::vector<uint8_t>> membersByParent(sc.numParents);
  for (int i = 0; i < sc.numUnits; ++i) {
    const auto& u = unitsArr[i];
    std::string uid = u.getStr("id");
    meta.unitIds.push_back(uid);

    UnitDef& ud = sc.units[i];
    ud.side = (u.getStr("side") == "french") ? SIDE_FRENCH : SIDE_ALLIED;
    std::string ut = u.getStr("type");
    ud.type = (ut == "artillery") ? UTYPE_ARTILLERY : (ut == "cavalry" ? UTYPE_CAVALRY : UTYPE_INFANTRY);
    ud.combatStrength = static_cast<uint8_t>(u.getInt("combatStrength"));
    ud.movementAllowance = static_cast<uint8_t>(u.getInt("movementAllowance"));
    int pIdx = parentIdToIdx.at(u.getStr("parentId"));
    ud.parentIdx = static_cast<uint8_t>(pIdx);
    membersByParent[pIdx].push_back(static_cast<uint8_t>(i));

    if (u.has("setupHex") && !u.at("setupHex").isNull()) {
      ud.setupHex = lookupHex(static_cast<int>(u.at("setupHex").num));
    } else {
      ud.setupHex = -1;
    }
    if (u.has("entryTurn") && !u.at("entryTurn").isNull()) {
      ud.entryTurn = static_cast<uint8_t>(u.at("entryTurn").num);
    } else {
      ud.entryTurn = 0;
    }
    if (u.has("entryHex") && !u.at("entryHex").isNull()) {
      ud.entryHex = lookupHex(static_cast<int>(u.at("entryHex").num));
    } else {
      ud.entryHex = -1;
    }

    ud.isMorningFogHold =
        (uid == "au-fr-sthilaire" || uid == "au-fr-vandamme" || uid == "au-fr-arty-iv") ? 1 : 0;
    ud.specialTag = (uid == "au-fr-legrand") ? 1 : (uid == "au-fr-margaron" ? 2 : 0);
  }

  // Exact JS lexicographical rank of unit.id for parity tie-breaking
  std::vector<int> lexOrder(sc.numUnits);
  for (int i = 0; i < sc.numUnits; ++i) lexOrder[i] = i;
  std::sort(lexOrder.begin(), lexOrder.end(),
            [&](int a, int b) { return meta.unitIds[a] < meta.unitIds[b]; });
  for (int rank = 0; rank < sc.numUnits; ++rank) {
    sc.units[lexOrder[rank]].lexRank = static_cast<uint16_t>(rank);
  }

  int cursor = 0;
  for (int p = 0; p < sc.numParents; ++p) {
    sc.parents[p].memberStart = static_cast<uint8_t>(cursor);
    sc.parents[p].memberCount = static_cast<uint8_t>(membersByParent[p].size());
    for (uint8_t uid : membersByParent[p]) {
      sc.parentMembers[cursor++] = uid;
    }
  }

  return true;
}

} // namespace nap
