#pragma once

#include <cmath>
#include <cstdint>
#include <cstring>

#ifdef __CUDACC__
#define HD __host__ __device__
#define HD_FN __host__ __device__ __noinline__
#else
#define HD
#define HD_FN inline
#endif

namespace nap {

// Capacity bounds (Austerlitz v1.3 = 1054 hexes, 63 units, 16 parents; leaves room for Ligny etc.)
constexpr int MAX_HEXES = 1088;
constexpr int BITSET_WORDS = (MAX_HEXES + 63) / 64; // 17 uint64_t = 136 bytes
constexpr int MAX_UNITS = 96;
constexpr int MAX_PARENTS = 32;
constexpr int MAX_HEX_ID = 3500;
constexpr int MAX_REACHABLE = 192;
constexpr int MAX_PENDING_LIST = 16;
constexpr int MAX_ACTIONS_PER_STATE = 2048;

enum Side : uint8_t { SIDE_FRENCH = 0, SIDE_ALLIED = 1, SIDE_DRAW = 2 };
enum UnitType : uint8_t { UTYPE_INFANTRY = 0, UTYPE_CAVALRY = 1, UTYPE_ARTILLERY = 2 };
enum Terrain : uint8_t {
  TER_CLEAR = 0,
  TER_BUILDING = 1,
  TER_WOODS = 2,
  TER_WOODS_ROAD = 3,
  TER_WALLED = 4,
  TER_FORTIFIED = 5,
  TER_POND = 6
};
enum Elevation : uint8_t { ELEV_LOW = 0, ELEV_SHOULDER = 1, ELEV_CREST = 2 };
enum Phase : uint8_t {
  PHASE_FRENCH_MOVEMENT = 0,
  PHASE_FRENCH_COMBAT = 1,
  PHASE_ALLIED_MOVEMENT = 2,
  PHASE_ALLIED_COMBAT = 3,
  PHASE_GAME_OVER = 4
};
enum OutcomeTier : uint8_t {
  OUTCOME_NONE = 0,
  OUTCOME_FRENCH_DECISIVE = 1,
  OUTCOME_FRENCH_TACTICAL = 2,
  OUTCOME_DRAW = 3,
  OUTCOME_ALLIED_STRATEGIC = 4
};
enum CombatResultCode : uint8_t { CR_AE = 0, CR_AR = 1, CR_EE = 2, CR_DR = 3, CR_DE = 4 };
enum PendingKind : uint8_t {
  PEND_NONE = 0,
  PEND_RETREAT = 1,
  PEND_EXCHANGE = 2,
  PEND_ADVANCE = 3,
  PEND_BOMBARD_RETREAT = 4
};
enum ActionType : uint8_t {
  ACT_MOVE_UNIT = 0,
  ACT_ENTER_REINFORCEMENT = 1,
  ACT_END_MOVEMENT = 2,
  ACT_DECLARE_ATTACK = 3,
  ACT_CHOOSE_RETREAT = 4,
  ACT_CHOOSE_EXCHANGE_LOSSES = 5,
  ACT_ADVANCE_AFTER_COMBAT = 6,
  ACT_DECLINE_ADVANCE = 7,
  ACT_BOMBARD_RETREAT = 8,
  ACT_END_COMBAT = 9
};

enum ParentRoleGroup : uint8_t {
  PG_OTHER = 0,
  PG_FR_HOLD = 1,
  PG_FR_FRIANT = 2,
  PG_FR_LANNES = 3,
  PG_FR_MURAT = 4,
  PG_FR_ST_HILAIRE = 5,
  PG_FR_VANDAMME = 6,
  PG_FR_BERNADOTTE = 7,
  PG_FR_RESERVE = 8,
  PG_AL_KIENMAYER = 9,
  PG_AL_COL1 = 10,
  PG_AL_COL2 = 11,
  PG_AL_COL3 = 12,
  PG_AL_COL4 = 13,
  PG_AL_COL5 = 14,
  PG_AL_RU_GUARD = 15,
  PG_AL_BAGRATION = 16
};

// Hex flags
constexpr uint8_t HFLAG_HAS_ROAD = 1u << 0;
constexpr uint8_t HFLAG_OBJECTIVE_TAG = 1u << 1;
constexpr uint8_t HFLAG_WEST_BANK = 1u << 2;
constexpr uint8_t HFLAG_FR_LOC_EDGE = 1u << 3;
constexpr uint8_t HFLAG_AL_LOC_EDGE = 1u << 4;
constexpr uint8_t HFLAG_DEF_DOUBLED = 1u << 5;

// Edge flags
constexpr uint8_t EFLAG_IMPASSABLE_STREAM = 1u << 0;
constexpr uint8_t EFLAG_BRIDGE = 1u << 1;
constexpr uint8_t EFLAG_FORD = 1u << 2;
constexpr uint8_t EFLAG_ROAD = 1u << 3;
constexpr uint8_t EFLAG_CROSS_INFCAV = 1u << 4;
constexpr uint8_t EFLAG_CROSS_ARTY = 1u << 5;

// UnitState flags
constexpr uint8_t UFLAG_OFF_MAP = 1u << 0;
constexpr uint8_t UFLAG_ELIMINATED = 1u << 1;
constexpr uint8_t UFLAG_HAS_MOVED = 1u << 2;
constexpr uint8_t UFLAG_HAS_ATTACKED = 1u << 3;

// ParentState flags
constexpr uint8_t PFLAG_MANEUVER_TOUCHED = 1u << 0;
constexpr uint8_t PFLAG_ISOLATED = 1u << 1;
constexpr uint8_t PFLAG_DEMORALIZED = 1u << 2;
constexpr uint8_t PFLAG_SHATTERED = 1u << 3;

// Objective slots (0..6 legacy Austerlitz; up to 16 for generic ScenarioPack.scoring)
constexpr int MAX_OBJ_SLOTS = 16;
constexpr int MAX_OBJ_RULES = 16;
constexpr int OBJ_PRATZEN_VILLAGE = 0;
constexpr int OBJ_PRATZEN_SUMMIT = 1;
constexpr int OBJ_SANTON = 2;
constexpr int OBJ_SCHLAPANITZ = 3;
constexpr int OBJ_ZURAN = 4;
constexpr int OBJ_BLASOWITZ = 5;
constexpr int OBJ_HOLUBITZ = 6;

enum ObjRuleMode : uint8_t {
  OBJ_MODE_ALL = 0,
  OBJ_MODE_ANY = 1,
  OBJ_MODE_PARTIAL = 2
};

struct GenericObjRule {
  uint8_t mode;
  uint8_t side;
  int16_t vp;
  uint8_t requireLive;
  uint8_t isDecisiveBlocker;
  uint8_t hexCount;
  uint8_t _pad;
  int16_t hexIdx[4];
  int8_t objSlot[4];
};

// Fixed bitset for up to 1088 hexes
struct Bitset1088 {
  uint64_t w[BITSET_WORDS];

  HD inline void clear() {
    for (int i = 0; i < BITSET_WORDS; ++i) w[i] = 0ULL;
  }
  HD inline void set(int idx) { w[idx >> 6] |= (1ULL << (idx & 63)); }
  HD inline void reset(int idx) { w[idx >> 6] &= ~(1ULL << (idx & 63)); }
  HD inline bool test(int idx) const { return (w[idx >> 6] & (1ULL << (idx & 63))) != 0ULL; }
};

struct UnitMask {
  uint64_t lo, hi;
  HD inline void clear() {
    lo = 0ULL;
    hi = 0ULL;
  }
  HD inline void set(int idx) {
    if (idx < 64) lo |= (1ULL << idx);
    else hi |= (1ULL << (idx - 64));
  }
  HD inline void reset(int idx) {
    if (idx < 64) lo &= ~(1ULL << idx);
    else hi &= ~(1ULL << (idx - 64));
  }
  HD inline bool test(int idx) const {
    if (idx < 64) return (lo & (1ULL << idx)) != 0ULL;
    return (hi & (1ULL << (idx - 64))) != 0ULL;
  }
};

struct UnitDef {
  uint8_t side;
  uint8_t type;
  uint8_t combatStrength;
  uint8_t movementAllowance;
  uint8_t parentIdx;
  uint8_t entryTurn; // 0 = none
  uint8_t isMorningFogHold;
  uint8_t specialTag; // 1 = au-fr-legrand, 2 = au-fr-margaron
  int16_t setupHex;   // -1 = off-map
  int16_t entryHex;   // -1 = none
  uint16_t lexRank;   // exact lexicographical rank of unit.id for JS parity tie-breaks
};

struct ParentDef {
  uint8_t side;
  uint8_t isGuard;
  uint8_t startingCs;
  uint8_t cohesionThreshold;
  uint8_t demoralizeVp;
  uint8_t shatterVp;
  uint8_t isFrReserve;
  uint8_t roleGroup;
  uint8_t memberStart;
  uint8_t memberCount;
};

struct VictoryConfig {
  int16_t pratzenBothFrenchVp;
  int16_t pratzenOneFrenchVp;
  int16_t pratzenBothAlliedVp;
  int16_t westBankInfCsCapVp;
  int16_t schlapanitzOrZuranAlliedVp;
  int16_t santonAlliedVp;
  int16_t blasowitzAndHolubitzFrenchVp;
  int16_t frenchDecisiveNetVp;
  int16_t frenchTacticalNetVp;
  int16_t drawMinNetVp;
  int16_t alliedIsolationParentVp;
  int16_t alliedIsolationCapVp;
  double pocketCsMultiplier;
};

// Read-only scenario data loaded dynamically from data.json (~230 KB, fits in CPU L2 & GPU L2!)
struct ScenarioData {
  int16_t cols;
  int16_t rows;
  int16_t numHexes;
  int16_t numUnits;
  int16_t numParents;
  int16_t turns;

  int16_t hexIdToIdx[MAX_HEX_ID];
  uint16_t hexIdxToId[MAX_HEXES];
  uint8_t hexCol[MAX_HEXES];
  uint8_t hexRow[MAX_HEXES];
  uint8_t hexTerrain[MAX_HEXES];
  uint8_t hexElev[MAX_HEXES];
  uint8_t hexFlags[MAX_HEXES];
  int8_t hexObjSlot[MAX_HEXES]; // -1 or 0..6

  int16_t neighbors[MAX_HEXES][6];
  uint8_t numNeighbors[MAX_HEXES];
  uint8_t edgeFlags[MAX_HEXES][6];
  uint8_t stepCostInfCav[MAX_HEXES][6];
  uint8_t stepCostArty[MAX_HEXES][6];

  // Precomputed artillery bombardment LOS & range bitset (excluding dynamic enemyZoc check on gunHex)
  Bitset1088 artyCanBombard[MAX_HEXES];

  UnitDef units[MAX_UNITS];
  ParentDef parents[MAX_PARENTS];
  uint8_t parentMembers[MAX_UNITS];

  int16_t objHex[7];
  VictoryConfig vc;

  // Generic data-driven scoring (used when ScenarioPack.scoring is present, e.g. Ligny)
  uint8_t useGenericScoring;
  uint8_t numObjSlots;
  uint8_t numObjRules;
  uint8_t penSide;
  uint8_t penTypeMask; // bit 0=inf, bit 1=cav, bit 2=arty
  uint8_t _gpad;
  int16_t penCapVp;
  int16_t genericObjHex[MAX_OBJ_SLOTS];
  uint8_t objInitOwner[MAX_OBJ_SLOTS];
  uint8_t objHeuristicVp[MAX_OBJ_SLOTS];
  GenericObjRule objRules[MAX_OBJ_RULES];

  // Dynamic tactical anchor indices (resolved from data.json hex IDs at load time, -1 if absent)
  int16_t cordonHexes[8];    // 1520,1521,1422,1423,1424,1425,1426,1427
  int16_t cordonAnchors[3];  // 1520,1423,1426
  int16_t bridgeHeads[4];    // 527,723,724,917
  int16_t h527, h724, h723, h623, h525, h325, h324, h1426, h1423;
};

struct UnitState {
  int16_t hex;           // -1 if null
  int16_t phaseStartHex; // -1 if null
  uint8_t mpSpent;
  uint8_t phaseStartMpSpent;
  uint8_t flags;
  uint8_t _pad;
};

struct ParentState {
  uint8_t strain;
  uint8_t eliminatedCs;
  uint8_t flags;
  uint8_t _pad;
};

struct PendingCombat {
  uint8_t kind;
  uint8_t side;
  uint8_t requiredCs;
  uint8_t unitCount;
  uint8_t awayCount;
  uint8_t vacatedCount;
  uint8_t hasNextAdvance;
  uint8_t nextAdvSide;
  uint8_t nextAdvUnitCount;
  uint8_t nextAdvVacatedCount;
  uint8_t hasNextBombardRetreat;
  uint8_t nextBombSide;
  uint8_t nextBombUnitCount;
  uint8_t nextBombAwayCount;

  uint8_t unitIds[MAX_PENDING_LIST];
  int16_t awayHexes[MAX_PENDING_LIST];
  int16_t vacatedHexes[MAX_PENDING_LIST];

  uint8_t nextAdvUnitIds[MAX_PENDING_LIST];
  int16_t nextAdvVacated[MAX_PENDING_LIST];

  uint8_t nextBombUnitIds[MAX_PENDING_LIST];
  int16_t nextBombAway[MAX_PENDING_LIST];
};

struct GameState {
  uint32_t rngState;
  uint32_t seed;
  uint8_t turn;
  uint8_t phase;
  uint8_t morningFogHold;
  uint8_t winner;
  uint8_t outcome;
  uint8_t hasCombatMandatory;
  uint8_t mustAttackCount;
  uint8_t mustDefendCount;

  uint16_t alliedParentIsolations;
  uint16_t frenchIsolatedEvents;
  uint16_t alliedIsolatedEvents;
  uint16_t _pad;

  UnitState units[MAX_UNITS];
  ParentState parents[MAX_PARENTS];
  uint8_t objControl[MAX_OBJ_SLOTS];

  uint8_t mustAttackList[MAX_UNITS];
  uint8_t mustDefendList[MAX_UNITS];
  UnitMask mustDefendMask;
  UnitMask attackedDefMask;

  PendingCombat pending;
};

struct Action {
  uint8_t type;
  uint8_t unitId;          // MOVE, ENTER_REINFORCEMENT, RETREAT, ADVANCE, BOMBARD_RETREAT
  int16_t toHex;           // -1 for null (BOMBARD_RETREAT stay)
  uint8_t reduceOddsSteps; // DECLARE_ATTACK
  uint8_t attCount;
  uint8_t bombCount;
  uint8_t defCount;
  uint8_t attIds[8];       // also used as unitIds for CHOOSE_EXCHANGE_LOSSES
  uint8_t bombIds[8];
  uint8_t defIds[4];
};

struct AttackPreview {
  bool legal;
  int attackStrength;
  int defenseStrength;
  int baseColumn;  // 0..9 (1-5 .. 6-1)
  int finalColumn; // 0..9
  int uphillShift;
  int attackerDemoralizedShift;
  int defenderDemoralizedShift;
  double expectedAttackerLoss;
  double expectedDefenderLoss;
};

struct VictoryBreakdown {
  int frenchVp;
  int alliedVp;
  int netVp;
  uint8_t projectedOutcome;
  uint8_t winner;
  int pocketedAlliedCs;
  int westBankAlliedInfCs;
  uint8_t pratzenVillageOwner;
  uint8_t pratzenSummitOwner;
  uint8_t santonOwner;
  uint8_t schlapanitzOwner;
  uint8_t zuranOwner;
  uint8_t blasowitzOwner;
  uint8_t holubitzOwner;
  bool frenchReserveShattered;
  bool brunnRoadCut;
};

// ─── Constants & CRT ──────────────────────────────────────────────────────────

HD inline uint8_t crtLookup(int col, int die1To6) {
  static constexpr uint8_t TABLE[10][6] = {
      {CR_AE, CR_AE, CR_AE, CR_AE, CR_AE, CR_AE}, // 0: 1-5
      {CR_AR, CR_AE, CR_AE, CR_AE, CR_AE, CR_AE}, // 1: 1-4
      {CR_DR, CR_AR, CR_AE, CR_AE, CR_AE, CR_AE}, // 2: 1-3
      {CR_DR, CR_DR, CR_AR, CR_AR, CR_AE, CR_AE}, // 3: 1-2
      {CR_DE, CR_DR, CR_DR, CR_DR, CR_AR, CR_AR}, // 4: 1-1
      {CR_DE, CR_DR, CR_DR, CR_DR, CR_AR, CR_AR}, // 5: 2-1
      {CR_DE, CR_DE, CR_DR, CR_DR, CR_EE, CR_EE}, // 6: 3-1
      {CR_DE, CR_DE, CR_DE, CR_DE, CR_EE, CR_EE}, // 7: 4-1
      {CR_DE, CR_DE, CR_DE, CR_DE, CR_EE, CR_EE}, // 8: 5-1
      {CR_DE, CR_DE, CR_DE, CR_DE, CR_DE, CR_DE}, // 9: 6-1
  };
  return TABLE[col][die1To6 - 1];
}

// ─── Exact mulberry32 RNG ─────────────────────────────────────────────────────

HD inline uint32_t initRng(uint32_t seed) { return seed ? seed : 1u; }

HD inline void nextFloat(uint32_t state, double& value, uint32_t& nextState) {
  uint32_t t = state + 0x6d2b79f5u;
  nextState = t;
  t = (t ^ (t >> 15)) * (t | 1u);
  t ^= t + ((t ^ (t >> 7)) * (t | 61u));
  value = static_cast<double>(t ^ (t >> 14)) / 4294967296.0;
}

HD inline void rollD6(uint32_t state, int& die, uint32_t& nextState) {
  double v = 0.0;
  nextFloat(state, v, nextState);
  die = static_cast<int>(v * 6.0) + 1;
}

// ─── Geometry & Basic Helpers ─────────────────────────────────────────────────

HD inline uint8_t otherSide(uint8_t side) { return side == SIDE_FRENCH ? SIDE_ALLIED : SIDE_FRENCH; }

HD inline int activeSideFromPhase(uint8_t phase) {
  if (phase == PHASE_FRENCH_MOVEMENT || phase == PHASE_FRENCH_COMBAT) return SIDE_FRENCH;
  if (phase == PHASE_ALLIED_MOVEMENT || phase == PHASE_ALLIED_COMBAT) return SIDE_ALLIED;
  return -1;
}

HD inline int hexDistanceByCR(int ac, int ar, int bc, int br) {
  int ax = ac;
  int az = ar - ((ac + (ac & 1)) / 2);
  int ay = -ax - az;
  int bx = bc;
  int bz = br - ((bc + (bc & 1)) / 2);
  int by = -bx - bz;
  int dx = ax > bx ? ax - bx : bx - ax;
  int dy = ay > by ? ay - by : by - ay;
  int dz = az > bz ? az - bz : bz - az;
  int m = dx > dy ? dx : dy;
  return m > dz ? m : dz;
}

HD inline int hexDistance(const ScenarioData& sc, int a, int b) {
  return hexDistanceByCR(sc.hexCol[a], sc.hexRow[a], sc.hexCol[b], sc.hexRow[b]);
}

HD inline bool isUnitOnMap(const UnitState& u) {
  return !(u.flags & (UFLAG_ELIMINATED | UFLAG_OFF_MAP)) && u.hex >= 0;
}

HD inline bool isUnitHeldByMorningFog(const ScenarioData& sc, const GameState& st, int uid) {
  return st.morningFogHold && st.turn == 1 && sc.units[uid].isMorningFogHold != 0;
}

HD inline int findNeighborSlot(const ScenarioData& sc, int a, int b) {
  int n = sc.numNeighbors[a];
  for (int i = 0; i < n; ++i) {
    if (sc.neighbors[a][i] == b) return i;
  }
  return -1;
}

HD inline bool areInContact(const ScenarioData& sc, int a, int b) {
  int slot = findNeighborSlot(sc, a, b);
  if (slot < 0) return false;
  return (sc.edgeFlags[a][slot] & EFLAG_IMPASSABLE_STREAM) == 0;
}

HD inline bool canCrossEdge(const ScenarioData& sc, int a, int b, uint8_t unitType) {
  int slot = findNeighborSlot(sc, a, b);
  if (slot < 0) return false;
  uint8_t flag = (unitType == UTYPE_ARTILLERY) ? EFLAG_CROSS_ARTY : EFLAG_CROSS_INFCAV;
  return (sc.edgeFlags[a][slot] & flag) != 0;
}

HD inline bool canArtilleryBombardHex(
    const ScenarioData& sc, int gunHex, int targetHex, const Bitset1088& enemyZoc) {
  if (enemyZoc.test(gunHex)) return false;
  return sc.artyCanBombard[gunHex].test(targetHex);
}

HD inline bool isDefenseDoubled(const ScenarioData& sc, int hex) {
  return (sc.hexFlags[hex] & HFLAG_DEF_DOUBLED) != 0;
}

// ─── Occupancy, ZOC, and LoC Supply ───────────────────────────────────────────

HD inline void buildOccBitsets(
    const ScenarioData& sc, const GameState& st, Bitset1088& frOcc, Bitset1088& alOcc) {
  frOcc.clear();
  alOcc.clear();
  for (int i = 0; i < sc.numUnits; ++i) {
    if (!isUnitOnMap(st.units[i])) continue;
    if (sc.units[i].side == SIDE_FRENCH) frOcc.set(st.units[i].hex);
    else alOcc.set(st.units[i].hex);
  }
}

HD inline void buildOccupancy(const ScenarioData& sc, const GameState& st, int8_t occByHex[MAX_HEXES]) {
  for (int i = 0; i < sc.numHexes; ++i) occByHex[i] = -1;
  for (int i = 0; i < sc.numUnits; ++i) {
    if (isUnitOnMap(st.units[i])) {
      occByHex[st.units[i].hex] = static_cast<int8_t>(i);
    }
  }
}

HD inline bool projectsZocAcrossEdgeSlot(
    const ScenarioData& sc, int a, int slot, uint8_t unitType) {
  int nb = sc.neighbors[a][slot];
  uint8_t ter = sc.hexTerrain[nb];
  if (ter == TER_POND || ter == TER_WOODS) return false;
  uint8_t ef = sc.edgeFlags[a][slot];
  if (ef & EFLAG_IMPASSABLE_STREAM) return false;
  if ((ef & EFLAG_FORD) && unitType == UTYPE_ARTILLERY) return false;
  return true;
}

HD inline bool projectsZocAcrossEdge(
    const ScenarioData& sc, int a, int b, uint8_t unitType) {
  int slot = findNeighborSlot(sc, a, b);
  if (slot < 0) return false;
  return projectsZocAcrossEdgeSlot(sc, a, slot, unitType);
}

HD inline void computeZocSet(const ScenarioData& sc, const GameState& st, uint8_t side, Bitset1088& zoc) {
  zoc.clear();
  for (int i = 0; i < sc.numUnits; ++i) {
    if (!isUnitOnMap(st.units[i])) continue;
    if (sc.units[i].side != side) continue;
    int h = st.units[i].hex;
    uint8_t uType = sc.units[i].type;
    int n = sc.numNeighbors[h];
    for (int k = 0; k < n; ++k) {
      if (projectsZocAcrossEdgeSlot(sc, h, k, uType)) {
        zoc.set(sc.neighbors[h][k]);
      }
    }
  }
}

HD_FN void computeSuppliedHexes(
    const ScenarioData& sc, const GameState& st, uint8_t side, Bitset1088& supplied) {
  supplied.clear();
  uint8_t enemy = otherSide(side);
  Bitset1088 frOcc, alOcc;
  buildOccBitsets(sc, st, frOcc, alOcc);
  const Bitset1088& myOcc = (side == SIDE_FRENCH) ? frOcc : alOcc;
  const Bitset1088& enOcc = (side == SIDE_FRENCH) ? alOcc : frOcc;
  Bitset1088 enemyZoc;
  computeZocSet(sc, st, enemy, enemyZoc);

  uint8_t edgeFlag = (side == SIDE_FRENCH) ? HFLAG_FR_LOC_EDGE : HFLAG_AL_LOC_EDGE;

  auto canTransit = [&](int h) -> bool {
    uint8_t ter = sc.hexTerrain[h];
    if (ter == TER_POND || ter == TER_WOODS) return false;
    if (enOcc.test(h)) return false;
    if (enemyZoc.test(h)) {
      if (myOcc.test(h) && (sc.hexFlags[h] & HFLAG_HAS_ROAD)) return true;
      return false;
    }
    return true;
  };

  int16_t queue[MAX_HEXES];
  int head = 0, tail = 0;

  for (int h = 0; h < sc.numHexes; ++h) {
    if (!(sc.hexFlags[h] & edgeFlag)) continue;
    if (!canTransit(h)) continue;
    supplied.set(h);
    queue[tail++] = static_cast<int16_t>(h);
  }

  while (head < tail) {
    int cur = queue[head++];
    int n = sc.numNeighbors[cur];
    for (int k = 0; k < n; ++k) {
      int nb = sc.neighbors[cur][k];
      if (supplied.test(nb)) continue;
      if (!(sc.edgeFlags[cur][k] & EFLAG_CROSS_INFCAV)) continue;
      if (!canTransit(nb)) continue;
      supplied.set(nb);
      queue[tail++] = static_cast<int16_t>(nb);
    }
  }
}

HD inline bool isUnitInSupply(const ScenarioData& sc, int hex, const Bitset1088& supplied) {
  if (supplied.test(hex)) return true;
  int n = sc.numNeighbors[hex];
  for (int k = 0; k < n; ++k) {
    if ((sc.edgeFlags[hex][k] & EFLAG_CROSS_INFCAV) && supplied.test(sc.neighbors[hex][k])) {
      return true;
    }
  }
  return false;
}

// ─── Cohesion ─────────────────────────────────────────────────────────────────

HD inline void recomputeParentFlags(const ScenarioData& sc, GameState& st, int pid) {
  const ParentDef& pDef = sc.parents[pid];
  ParentState& pSt = st.parents[pid];

  if (!(pSt.flags & PFLAG_DEMORALIZED) && (pSt.flags & PFLAG_MANEUVER_TOUCHED) &&
      pSt.strain >= pDef.cohesionThreshold) {
    pSt.flags |= PFLAG_DEMORALIZED;
  }

  bool hasManeuver = false;
  int survivingManeuver = 0;
  for (int i = 0; i < pDef.memberCount; ++i) {
    int uid = sc.parentMembers[pDef.memberStart + i];
    if (sc.units[uid].type == UTYPE_ARTILLERY) continue;
    hasManeuver = true;
    if (!(st.units[uid].flags & UFLAG_ELIMINATED)) survivingManeuver++;
  }

  int shatterThreshold = (pDef.startingCs * 3 + 3) / 4; // exact Math.ceil(startingCs * 0.75)
  if (!(pSt.flags & PFLAG_SHATTERED) &&
      (pSt.eliminatedCs >= shatterThreshold || (hasManeuver && survivingManeuver == 0))) {
    pSt.flags |= (PFLAG_SHATTERED | PFLAG_DEMORALIZED);
  }
}

HD inline void recordUnitElimination(const ScenarioData& sc, GameState& st, int uid) {
  const UnitDef& uDef = sc.units[uid];
  ParentState& pSt = st.parents[uDef.parentIdx];
  pSt.eliminatedCs = static_cast<uint8_t>(pSt.eliminatedCs + uDef.combatStrength);
  pSt.strain = static_cast<uint8_t>(pSt.strain + uDef.combatStrength);
  if (uDef.type != UTYPE_ARTILLERY) pSt.flags |= PFLAG_MANEUVER_TOUCHED;
  recomputeParentFlags(sc, st, uDef.parentIdx);
}

HD inline void recordUnitRetreatStrain(const ScenarioData& sc, GameState& st, int uid) {
  const UnitDef& uDef = sc.units[uid];
  ParentState& pSt = st.parents[uDef.parentIdx];
  uint8_t delta = uDef.combatStrength >= 6 ? 2 : 1;
  pSt.strain = static_cast<uint8_t>(pSt.strain + delta);
  if (uDef.type != UTYPE_ARTILLERY) pSt.flags |= PFLAG_MANEUVER_TOUCHED;
  recomputeParentFlags(sc, st, uDef.parentIdx);
}

HD inline bool isUnitParentDemoralized(const ScenarioData& sc, const GameState& st, int uid) {
  return (st.parents[sc.units[uid].parentIdx].flags & PFLAG_DEMORALIZED) != 0;
}

HD inline bool isForceDemoralized(
    const ScenarioData& sc, const GameState& st, const uint8_t* ids, int count) {
  int totalCs = 0, demorCs = 0;
  for (int i = 0; i < count; ++i) {
    int uid = ids[i];
    int cs = sc.units[uid].combatStrength;
    totalCs += cs;
    if (st.parents[sc.units[uid].parentIdx].flags & PFLAG_DEMORALIZED) demorCs += cs;
  }
  return totalCs > 0 && demorCs * 2 >= totalCs;
}

HD inline void applyStartOfTurnIsolation(const ScenarioData& sc, GameState& st, uint8_t side) {
  Bitset1088 supplied;
  computeSuppliedHexes(sc, st, side, supplied);

  for (int pid = 0; pid < sc.numParents; ++pid) {
    const ParentDef& pDef = sc.parents[pid];
    if (pDef.side != side) continue;
    ParentState& pSt = st.parents[pid];

    int onMapCount = 0;
    bool anyInSupply = false;
    bool hasManeuverOnMap = false;

    for (int i = 0; i < pDef.memberCount; ++i) {
      int uid = sc.parentMembers[pDef.memberStart + i];
      if (!isUnitOnMap(st.units[uid])) continue;
      onMapCount++;
      if (sc.units[uid].type != UTYPE_ARTILLERY) hasManeuverOnMap = true;
      if (isUnitInSupply(sc, st.units[uid].hex, supplied)) anyInSupply = true;
    }

    if (onMapCount > 0 && !anyInSupply) {
      pSt.flags |= PFLAG_ISOLATED;
      pSt.strain = static_cast<uint8_t>(pSt.strain + 2);
      if (side == SIDE_ALLIED) {
        st.alliedParentIsolations++;
        st.alliedIsolatedEvents++;
      } else {
        st.frenchIsolatedEvents++;
      }
      if (hasManeuverOnMap) pSt.flags |= PFLAG_MANEUVER_TOUCHED;
      recomputeParentFlags(sc, st, pid);
    } else {
      pSt.flags &= ~PFLAG_ISOLATED;
    }
  }
}

// ─── Objective Control & Victory ──────────────────────────────────────────────

HD inline void syncObjectiveControl(const ScenarioData& sc, GameState& st) {
  for (int i = 0; i < sc.numUnits; ++i) {
    if (!isUnitOnMap(st.units[i])) continue;
    int slot = sc.hexObjSlot[st.units[i].hex];
    if (slot < 0) continue;
    if (st.parents[sc.units[i].parentIdx].flags & PFLAG_DEMORALIZED) continue;
    st.objControl[slot] = sc.units[i].side;
  }
}

HD_FN VictoryBreakdown computeVictoryBreakdown(
    const ScenarioData& sc, const GameState& st, bool includePocketCheck = true) {
  VictoryBreakdown vb{};
  UnitMask pocketed;
  pocketed.clear();
  int pocketedAlliedCs = 0;

  if (includePocketCheck) {
    Bitset1088 alSupplied;
    computeSuppliedHexes(sc, st, SIDE_ALLIED, alSupplied);
    for (int i = 0; i < sc.numUnits; ++i) {
      if (!isUnitOnMap(st.units[i])) continue;
      if (sc.units[i].side != SIDE_ALLIED) continue;
      if (!isUnitInSupply(sc, st.units[i].hex, alSupplied)) {
        pocketed.set(i);
        pocketedAlliedCs += sc.units[i].combatStrength;
      }
    }
  }
  vb.pocketedAlliedCs = pocketedAlliedCs;

  int frenchVp = 0;
  int alliedVp = 0;

  for (int i = 0; i < sc.numUnits; ++i) {
    if (st.units[i].flags & UFLAG_ELIMINATED) {
      if (sc.units[i].side == SIDE_ALLIED) frenchVp += sc.units[i].combatStrength;
      else alliedVp += sc.units[i].combatStrength;
    }
  }

  if (pocketedAlliedCs > 0) {
    frenchVp += static_cast<int>(floor(static_cast<double>(pocketedAlliedCs) * sc.vc.pocketCsMultiplier));
  }
  if (sc.vc.alliedIsolationParentVp > 0 && sc.vc.alliedIsolationCapVp > 0 &&
      st.alliedParentIsolations > 0) {
    int isoVp = st.alliedParentIsolations * sc.vc.alliedIsolationParentVp;
    if (isoVp > sc.vc.alliedIsolationCapVp) isoVp = sc.vc.alliedIsolationCapVp;
    frenchVp += isoVp;
  }

  bool frenchReserveShattered = false;
  for (int pid = 0; pid < sc.numParents; ++pid) {
    const ParentDef& pDef = sc.parents[pid];
    const ParentState& pSt = st.parents[pid];
    int effElimCs = pSt.eliminatedCs;
    int effStrain = pSt.strain;
    bool effManeuverTouched = (pSt.flags & PFLAG_MANEUVER_TOUCHED) != 0;
    bool hasManeuver = false;
    int survivingUnpocketedManeuver = 0;

    for (int i = 0; i < pDef.memberCount; ++i) {
      int uid = sc.parentMembers[pDef.memberStart + i];
      const UnitDef& uDef = sc.units[uid];
      bool isPock = (pDef.side == SIDE_ALLIED) && pocketed.test(uid);
      if (isPock) {
        effElimCs += uDef.combatStrength;
        effStrain += uDef.combatStrength;
        if (uDef.type != UTYPE_ARTILLERY) effManeuverTouched = true;
      }
      if (uDef.type != UTYPE_ARTILLERY) {
        hasManeuver = true;
        if (!(st.units[uid].flags & UFLAG_ELIMINATED) && !isPock) {
          survivingUnpocketedManeuver++;
        }
      }
    }

    int shatterThreshold = (pDef.startingCs * 3 + 3) / 4;
    bool effDemor = (pSt.flags & PFLAG_DEMORALIZED) != 0 ||
                    (effManeuverTouched && effStrain >= pDef.cohesionThreshold);
    bool effShat = (pSt.flags & PFLAG_SHATTERED) != 0 || effElimCs >= shatterThreshold ||
                   (hasManeuver && survivingUnpocketedManeuver == 0);

    if (pDef.isFrReserve && effShat) frenchReserveShattered = true;
    if (effDemor) {
      if (pDef.side == SIDE_ALLIED) frenchVp += pDef.demoralizeVp;
      else alliedVp += pDef.demoralizeVp;
    }
    if (effShat) {
      if (pDef.side == SIDE_ALLIED) frenchVp += pDef.shatterVp;
      else alliedVp += pDef.shatterVp;
    }
  }

  bool brunnRoadCut = false;
  if (sc.useGenericScoring) {
    vb.pratzenVillageOwner = SIDE_ALLIED;
    vb.pratzenSummitOwner = SIDE_ALLIED;
    vb.santonOwner = SIDE_FRENCH;
    vb.schlapanitzOwner = SIDE_FRENCH;
    vb.zuranOwner = SIDE_FRENCH;
    vb.blasowitzOwner = SIDE_ALLIED;
    vb.holubitzOwner = SIDE_ALLIED;

    for (int r = 0; r < sc.numObjRules; ++r) {
      const GenericObjRule& rule = sc.objRules[r];
      bool triggered = false;
      if (rule.requireLive) {
        int liveMatch = 0;
        for (int i = 0; i < sc.numUnits; ++i) {
          if (!isUnitOnMap(st.units[i])) continue;
          int h = st.units[i].hex;
          bool inRule = false;
          for (int k = 0; k < rule.hexCount; ++k) {
            if (rule.hexIdx[k] == h) {
              inRule = true;
              break;
            }
          }
          if (!inRule) continue;
          const UnitDef& uDef = sc.units[i];
          if (uDef.side == rule.side && !(st.parents[uDef.parentIdx].flags & PFLAG_DEMORALIZED)) {
            liveMatch++;
          }
        }
        if (rule.mode == OBJ_MODE_ALL) triggered = (liveMatch >= rule.hexCount);
        else if (rule.mode == OBJ_MODE_PARTIAL) triggered = (liveMatch > 0 && liveMatch < rule.hexCount);
        else triggered = (liveMatch > 0);
      } else {
        int count = 0;
        for (int k = 0; k < rule.hexCount; ++k) {
          int slot = rule.objSlot[k];
          uint8_t owner = (slot >= 0) ? st.objControl[slot] : static_cast<uint8_t>(SIDE_ALLIED);
          if (owner == rule.side) count++;
        }
        if (rule.mode == OBJ_MODE_ALL) triggered = (count == rule.hexCount);
        else if (rule.mode == OBJ_MODE_PARTIAL) triggered = (count > 0 && count < rule.hexCount);
        else triggered = (count > 0);
      }
      if (triggered) {
        if (rule.side == SIDE_FRENCH) frenchVp += rule.vp;
        else alliedVp += rule.vp;
        if (rule.isDecisiveBlocker) brunnRoadCut = true;
      }
    }

    int zoneCs = 0;
    if (sc.penCapVp > 0) {
      UnitMask penPocketed;
      if (sc.penSide == SIDE_FRENCH) {
        penPocketed.clear();
        if (includePocketCheck) {
          Bitset1088 frSupplied;
          computeSuppliedHexes(sc, st, SIDE_FRENCH, frSupplied);
          for (int i = 0; i < sc.numUnits; ++i) {
            if (!isUnitOnMap(st.units[i])) continue;
            if (sc.units[i].side != SIDE_FRENCH) continue;
            if (!isUnitInSupply(sc, st.units[i].hex, frSupplied)) penPocketed.set(i);
          }
        }
      } else {
        penPocketed = pocketed;
      }
      for (int i = 0; i < sc.numUnits; ++i) {
        if (!isUnitOnMap(st.units[i])) continue;
        const UnitDef& uDef = sc.units[i];
        if (uDef.side != sc.penSide) continue;
        if (!(sc.penTypeMask & (1u << uDef.type))) continue;
        if (!(sc.hexFlags[st.units[i].hex] & HFLAG_WEST_BANK)) continue;
        if (st.parents[uDef.parentIdx].flags & PFLAG_DEMORALIZED) continue;
        if (penPocketed.test(i)) continue;
        zoneCs += uDef.combatStrength;
      }
      int zoneVp = zoneCs < sc.penCapVp ? zoneCs : sc.penCapVp;
      if (sc.penSide == SIDE_FRENCH) frenchVp += zoneVp;
      else alliedVp += zoneVp;
    }
    vb.westBankAlliedInfCs = zoneCs;
  } else {
    vb.pratzenVillageOwner = st.objControl[OBJ_PRATZEN_VILLAGE];
    vb.pratzenSummitOwner = st.objControl[OBJ_PRATZEN_SUMMIT];
    vb.santonOwner = st.objControl[OBJ_SANTON];
    vb.schlapanitzOwner = st.objControl[OBJ_SCHLAPANITZ];
    vb.zuranOwner = st.objControl[OBJ_ZURAN];
    vb.blasowitzOwner = st.objControl[OBJ_BLASOWITZ];
    vb.holubitzOwner = st.objControl[OBJ_HOLUBITZ];

    if (vb.pratzenVillageOwner == SIDE_FRENCH && vb.pratzenSummitOwner == SIDE_FRENCH) {
      frenchVp += sc.vc.pratzenBothFrenchVp;
    } else if (vb.pratzenVillageOwner == SIDE_FRENCH || vb.pratzenSummitOwner == SIDE_FRENCH) {
      frenchVp += sc.vc.pratzenOneFrenchVp;
    } else {
      alliedVp += sc.vc.pratzenBothAlliedVp;
    }

    int westBankAlliedInfCs = 0;
    for (int i = 0; i < sc.numUnits; ++i) {
      if (!isUnitOnMap(st.units[i])) continue;
      const UnitDef& uDef = sc.units[i];
      if (uDef.side != SIDE_ALLIED || uDef.type != UTYPE_INFANTRY) continue;
      if (!(sc.hexFlags[st.units[i].hex] & HFLAG_WEST_BANK)) continue;
      if (st.parents[uDef.parentIdx].flags & PFLAG_DEMORALIZED) continue;
      if (pocketed.test(i)) continue;
      westBankAlliedInfCs += uDef.combatStrength;
    }
    vb.westBankAlliedInfCs = westBankAlliedInfCs;
    int westBankVp =
        westBankAlliedInfCs < sc.vc.westBankInfCsCapVp ? westBankAlliedInfCs : sc.vc.westBankInfCsCapVp;
    alliedVp += westBankVp;

    for (int i = 0; i < sc.numUnits; ++i) {
      if (!isUnitOnMap(st.units[i])) continue;
      int h = st.units[i].hex;
      if (h != sc.objHex[OBJ_SCHLAPANITZ] && h != sc.objHex[OBJ_ZURAN]) continue;
      const UnitDef& uDef = sc.units[i];
      if (uDef.side == SIDE_ALLIED && !(st.parents[uDef.parentIdx].flags & PFLAG_DEMORALIZED)) {
        brunnRoadCut = true;
        break;
      }
    }
    if (brunnRoadCut) alliedVp += sc.vc.schlapanitzOrZuranAlliedVp;
    if (vb.santonOwner == SIDE_ALLIED) alliedVp += sc.vc.santonAlliedVp;
    if (vb.blasowitzOwner == SIDE_FRENCH && vb.holubitzOwner == SIDE_FRENCH) {
      frenchVp += sc.vc.blasowitzAndHolubitzFrenchVp;
    }
  }

  vb.frenchVp = frenchVp;
  vb.alliedVp = alliedVp;
  vb.netVp = frenchVp - alliedVp;
  vb.frenchReserveShattered = frenchReserveShattered;
  vb.brunnRoadCut = brunnRoadCut;

  if (vb.netVp >= sc.vc.frenchDecisiveNetVp && !frenchReserveShattered && !brunnRoadCut) {
    vb.projectedOutcome = OUTCOME_FRENCH_DECISIVE;
    vb.winner = SIDE_FRENCH;
  } else if (vb.netVp >= sc.vc.frenchTacticalNetVp) {
    vb.projectedOutcome = OUTCOME_FRENCH_TACTICAL;
    vb.winner = SIDE_FRENCH;
  } else if (vb.netVp >= sc.vc.drawMinNetVp) {
    vb.projectedOutcome = OUTCOME_DRAW;
    vb.winner = SIDE_DRAW;
  } else {
    vb.projectedOutcome = OUTCOME_ALLIED_STRATEGIC;
    vb.winner = SIDE_ALLIED;
  }
  return vb;
}

// ─── Movement & Reachability (Exact JS Map Insertion Order Parity!) ───────────

struct ReachableList {
  int count;
  int16_t hexes[MAX_REACHABLE];
  uint8_t costs[MAX_REACHABLE];
};

HD_FN void computeReachableHexesWithCtx(
    const ScenarioData& sc, const GameState& st, int uid,
    const Bitset1088& enemyOcc, const Bitset1088& myOcc, const Bitset1088& enemyZoc,
    ReachableList& out) {
  out.count = 0;
  const UnitState& u = st.units[uid];
  if (!isUnitOnMap(u)) return;
  if (isUnitHeldByMorningFog(sc, st, uid)) return;
  const UnitDef& uDef = sc.units[uid];
  int remainingMp = static_cast<int>(uDef.movementAllowance) - static_cast<int>(u.mpSpent);
  if (remainingMp <= 0) return;
  if (enemyZoc.test(u.hex)) return;

  // Compact 17x17 local window around u.hex (289 bytes instead of 1088! Covers MA <= 8!)
  constexpr int WIN_R = 8;
  constexpr int WIN_W = 17;
  uint8_t bestDist[WIN_W * WIN_W];
  for (int i = 0; i < WIN_W * WIN_W; ++i) bestDist[i] = 255;

  int c0 = sc.hexCol[u.hex];
  int r0 = sc.hexRow[u.hex];
  auto locIdx = [&](int h) -> int {
    return (static_cast<int>(sc.hexCol[h]) - c0 + WIN_R) * WIN_W +
           (static_cast<int>(sc.hexRow[h]) - r0 + WIN_R);
  };

  int16_t insertedOrder[MAX_REACHABLE];
  int insertedCount = 0;

  struct QNode {
    int16_t hex;
    uint8_t dist;
  };
  QNode queue[MAX_REACHABLE * 2];
  int qLen = 0;

  bestDist[WIN_R * WIN_W + WIN_R] = 0;
  insertedOrder[insertedCount++] = u.hex;
  queue[qLen++] = {u.hex, 0};

  bool isArty = (uDef.type == UTYPE_ARTILLERY);

  while (qLen > 0) {
    int minIdx = 0;
    for (int i = 1; i < qLen; ++i) {
      if (queue[i].dist < queue[minIdx].dist) minIdx = i;
    }
    QNode cur = queue[minIdx];
    for (int i = minIdx; i < qLen - 1; ++i) queue[i] = queue[i + 1];
    qLen--;

    if (cur.dist > bestDist[locIdx(cur.hex)]) continue;
    if (cur.hex != u.hex && enemyZoc.test(cur.hex)) continue;

    int n = sc.numNeighbors[cur.hex];
    for (int k = 0; k < n; ++k) {
      int16_t nb = sc.neighbors[cur.hex][k];
      if (enemyOcc.test(nb)) continue;
      uint8_t step = isArty ? sc.stepCostArty[cur.hex][k] : sc.stepCostInfCav[cur.hex][k];
      if (step == 0) continue;
      int nd = static_cast<int>(cur.dist) + static_cast<int>(step);
      if (nd > remainingMp) continue;
      int li = locIdx(nb);
      if (nd < bestDist[li]) {
        if (bestDist[li] == 255 && insertedCount < MAX_REACHABLE) {
          insertedOrder[insertedCount++] = nb;
        }
        bestDist[li] = static_cast<uint8_t>(nd);
        if (qLen < MAX_REACHABLE * 2) {
          queue[qLen++] = {nb, static_cast<uint8_t>(nd)};
        }
      }
    }
  }

  for (int i = 0; i < insertedCount; ++i) {
    int16_t h = insertedOrder[i];
    if (h == u.hex) continue;
    if (myOcc.test(h) || enemyOcc.test(h)) continue;
    out.hexes[out.count] = h;
    out.costs[out.count] = bestDist[locIdx(h)];
    out.count++;
  }
}

HD inline void computeReachableHexes(
    const ScenarioData& sc, const GameState& st, int uid, ReachableList& out) {
  out.count = 0;
  const UnitState& u = st.units[uid];
  if (!isUnitOnMap(u)) return;
  if (isUnitHeldByMorningFog(sc, st, uid)) return;
  const UnitDef& uDef = sc.units[uid];
  if (static_cast<int>(uDef.movementAllowance) - static_cast<int>(u.mpSpent) <= 0) return;
  Bitset1088 frOcc, alOcc, enemyZoc;
  buildOccBitsets(sc, st, frOcc, alOcc);
  uint8_t enemy = otherSide(uDef.side);
  computeZocSet(sc, st, enemy, enemyZoc);
  const Bitset1088& enOcc = (enemy == SIDE_FRENCH) ? frOcc : alOcc;
  const Bitset1088& myOcc = (uDef.side == SIDE_FRENCH) ? frOcc : alOcc;
  computeReachableHexesWithCtx(sc, st, uid, enOcc, myOcc, enemyZoc, out);
}

HD inline bool canEnterReinforcement(
    const ScenarioData& sc, const GameState& st, int uid, int16_t& outEntryHex) {
  outEntryHex = -1;
  const UnitState& u = st.units[uid];
  const UnitDef& uDef = sc.units[uid];
  if (!(u.flags & UFLAG_OFF_MAP) || (u.flags & UFLAG_ELIMINATED)) return false;
  if (uDef.entryTurn == 0 || uDef.entryHex < 0) return false;
  if (st.turn < uDef.entryTurn) return false;
  int16_t eh = uDef.entryHex;
  uint8_t ter = sc.hexTerrain[eh];
  if (ter == TER_POND || ter == TER_WOODS) return false;

  for (int i = 0; i < sc.numUnits; ++i) {
    if (isUnitOnMap(st.units[i]) && st.units[i].hex == eh) return false;
  }
  Bitset1088 enemyZoc;
  computeZocSet(sc, st, otherSide(uDef.side), enemyZoc);
  if (enemyZoc.test(eh)) return false;
  outEntryHex = eh;
  return true;
}

// ─── Combat & CRT ─────────────────────────────────────────────────────────────

HD inline int computeBaseOddsColumn(int att, int def) {
  if (def <= 0) return 9;
  if (att <= 0) return 0;
  double ratio = static_cast<double>(att) / static_cast<double>(def);
  if (ratio >= 6.0) return 9;
  if (ratio >= 5.0) return 8;
  if (ratio >= 4.0) return 7;
  if (ratio >= 3.0) return 6;
  if (ratio >= 2.0) return 5;
  if (ratio >= 1.0) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 1.0 / 3.0) return 2;
  if (ratio >= 0.25) return 1;
  return 0;
}

HD inline int clampCol(int c) { return c < 0 ? 0 : (c > 9 ? 9 : c); }

HD inline void computeCombatMandatory(const ScenarioData& sc, GameState& st, uint8_t side) {
  st.hasCombatMandatory = 1;
  st.mustAttackCount = 0;
  st.mustDefendCount = 0;
  st.mustDefendMask.clear();
  UnitMask attSeen;
  attSeen.clear();

  uint8_t enemy = otherSide(side);
  for (int pu = 0; pu < sc.numUnits; ++pu) {
    if (!isUnitOnMap(st.units[pu]) || sc.units[pu].side != side) continue;
    uint8_t puType = sc.units[pu].type;
    for (int eu = 0; eu < sc.numUnits; ++eu) {
      if (!isUnitOnMap(st.units[eu]) || sc.units[eu].side != enemy) continue;
      if (!areInContact(sc, st.units[pu].hex, st.units[eu].hex)) continue;
      uint8_t euType = sc.units[eu].type;
      if (projectsZocAcrossEdge(sc, st.units[eu].hex, st.units[pu].hex, euType)) {
        if (!attSeen.test(pu)) {
          attSeen.set(pu);
          st.mustAttackList[st.mustAttackCount++] = static_cast<uint8_t>(pu);
        }
      }
      if (projectsZocAcrossEdge(sc, st.units[pu].hex, st.units[eu].hex, puType)) {
        if (!st.mustDefendMask.test(eu)) {
          st.mustDefendMask.set(eu);
          st.mustDefendList[st.mustDefendCount++] = static_cast<uint8_t>(eu);
        }
      }
    }
  }
}

HD inline void getRemainingObligations(
    const ScenarioData& sc, const GameState& st,
    uint8_t outMustAtt[MAX_UNITS], int& outMustAttCount,
    uint8_t outMustDef[MAX_UNITS], int& outMustDefCount) {
  outMustAttCount = 0;
  outMustDefCount = 0;
  if (!st.hasCombatMandatory) return;
  int sideI = activeSideFromPhase(st.phase);
  if (sideI < 0) return;
  uint8_t side = static_cast<uint8_t>(sideI);
  uint8_t enemy = otherSide(side);
  Bitset1088 enemyZoc;
  computeZocSet(sc, st, enemy, enemyZoc);

  for (int i = 0; i < st.mustAttackCount; ++i) {
    int uid = st.mustAttackList[i];
    const UnitState& u = st.units[uid];
    if (!isUnitOnMap(u) || (u.flags & UFLAG_HAS_ATTACKED)) continue;
    if (!enemyZoc.test(u.hex)) continue;
    bool hasTarget = false;
    for (int e = 0; e < sc.numUnits; ++e) {
      if (!isUnitOnMap(st.units[e]) || sc.units[e].side == side) continue;
      if (st.attackedDefMask.test(e)) continue;
      if (areInContact(sc, u.hex, st.units[e].hex)) {
        hasTarget = true;
        break;
      }
    }
    if (hasTarget) outMustAtt[outMustAttCount++] = static_cast<uint8_t>(uid);
  }

  for (int i = 0; i < st.mustDefendCount; ++i) {
    int eid = st.mustDefendList[i];
    const UnitState& e = st.units[eid];
    if (!isUnitOnMap(e) || st.attackedDefMask.test(eid)) continue;
    bool covered = false;
    for (int p = 0; p < sc.numUnits; ++p) {
      const UnitState& pu = st.units[p];
      if (!isUnitOnMap(pu) || (pu.flags & UFLAG_HAS_ATTACKED) || sc.units[p].side != side) continue;
      if (areInContact(sc, pu.hex, e.hex) ||
          (sc.units[p].type == UTYPE_ARTILLERY &&
           canArtilleryBombardHex(sc, pu.hex, e.hex, enemyZoc))) {
        covered = true;
        break;
      }
    }
    if (covered) outMustDef[outMustDefCount++] = static_cast<uint8_t>(eid);
  }
}

HD_FN AttackPreview previewAttack(
    const ScenarioData& sc, const GameState& st,
    const uint8_t* attIds, int attCount,
    const uint8_t* bombIds, int bombCount,
    const uint8_t* defIds, int defCount,
    int reduceOddsSteps) {
  AttackPreview p{};
  p.legal = false;
  if (st.pending.kind != PEND_NONE) return p;
  if (st.phase != PHASE_FRENCH_COMBAT && st.phase != PHASE_ALLIED_COMBAT) return p;
  if (defCount <= 0 || (attCount <= 0 && bombCount <= 0) || reduceOddsSteps < 0) return p;

  uint8_t side = (st.phase == PHASE_FRENCH_COMBAT) ? SIDE_FRENCH : SIDE_ALLIED;
  uint8_t enemy = otherSide(side);

  UnitMask uniqueAtt, uniqueBomb, uniqueDef;
  uniqueAtt.clear();
  uniqueBomb.clear();
  uniqueDef.clear();

  for (int i = 0; i < attCount; ++i) {
    if (uniqueAtt.test(attIds[i])) return p;
    uniqueAtt.set(attIds[i]);
  }
  for (int i = 0; i < bombCount; ++i) {
    if (uniqueBomb.test(bombIds[i]) || uniqueAtt.test(bombIds[i])) return p;
    uniqueBomb.set(bombIds[i]);
  }
  for (int i = 0; i < defCount; ++i) {
    if (uniqueDef.test(defIds[i])) return p;
    uniqueDef.set(defIds[i]);
  }

  Bitset1088 enemyZoc;
  computeZocSet(sc, st, enemy, enemyZoc);

  for (int i = 0; i < defCount; ++i) {
    int did = defIds[i];
    if (!isUnitOnMap(st.units[did]) || sc.units[did].side != enemy || st.attackedDefMask.test(did)) {
      return p;
    }
  }

  for (int i = 0; i < attCount; ++i) {
    int aid = attIds[i];
    if (!isUnitOnMap(st.units[aid]) || sc.units[aid].side != side ||
        (st.units[aid].flags & UFLAG_HAS_ATTACKED)) {
      return p;
    }
    for (int j = 0; j < defCount; ++j) {
      if (!areInContact(sc, st.units[aid].hex, st.units[defIds[j]].hex)) return p;
    }
  }

  if (attCount == 0 && defCount > 1) return p;
  for (int i = 0; i < bombCount; ++i) {
    int bid = bombIds[i];
    if (!isUnitOnMap(st.units[bid]) || sc.units[bid].side != side ||
        sc.units[bid].type != UTYPE_ARTILLERY || (st.units[bid].flags & UFLAG_HAS_ATTACKED)) {
      return p;
    }
    bool inRangeAny = false;
    for (int j = 0; j < defCount; ++j) {
      if (canArtilleryBombardHex(sc, st.units[bid].hex, st.units[defIds[j]].hex, enemyZoc)) {
        inRangeAny = true;
        break;
      }
    }
    if (!inRangeAny) return p;
  }

  // Unattacked friendly units not participating in this attack
  uint8_t unattFr[MAX_UNITS];
  int unattFrCount = 0;
  for (int u = 0; u < sc.numUnits; ++u) {
    if (!isUnitOnMap(st.units[u]) || sc.units[u].side != side) continue;
    if (st.units[u].flags & UFLAG_HAS_ATTACKED) continue;
    if (uniqueAtt.test(u) || uniqueBomb.test(u)) continue;
    unattFr[unattFrCount++] = static_cast<uint8_t>(u);
  }

  // Rule: Every adjacent attacker cannot leave a mandatory defender uncovered
  for (int i = 0; i < attCount; ++i) {
    int aHex = st.units[attIds[i]].hex;
    for (int m = 0; m < st.mustDefendCount; ++m) {
      int eid = st.mustDefendList[m];
      if (uniqueDef.test(eid) || st.attackedDefMask.test(eid)) continue;
      if (!isUnitOnMap(st.units[eid])) continue;
      int eHex = st.units[eid].hex;
      if (!areInContact(sc, aHex, eHex)) continue;
      bool coveredByOther = false;
      for (int k = 0; k < unattFrCount; ++k) {
        int o = unattFr[k];
        int oHex = st.units[o].hex;
        if (areInContact(sc, oHex, eHex) ||
            (sc.units[o].type == UTYPE_ARTILLERY &&
             canArtilleryBombardHex(sc, oHex, eHex, enemyZoc))) {
          coveredByOther = true;
          break;
        }
      }
      if (!coveredByOther) return p;
    }
  }

  // Rule (Sole unit): A phasing unit in contact ONLY with defender(s) in this attack must join
  for (int k = 0; k < unattFrCount; ++k) {
    int o = unattFr[k];
    int oHex = st.units[o].hex;
    if (!enemyZoc.test(oHex)) continue;
    bool contactWithDef = false;
    for (int j = 0; j < defCount; ++j) {
      if (areInContact(sc, oHex, st.units[defIds[j]].hex)) {
        contactWithDef = true;
        break;
      }
    }
    if (!contactWithDef) continue;
    bool hasOtherUnattackedEnemy = false;
    for (int e = 0; e < sc.numUnits; ++e) {
      if (!isUnitOnMap(st.units[e]) || sc.units[e].side != enemy) continue;
      if (st.attackedDefMask.test(e) || uniqueDef.test(e)) continue;
      if (areInContact(sc, oHex, st.units[e].hex)) {
        hasOtherUnattackedEnemy = true;
        break;
      }
    }
    if (!hasOtherUnattackedEnemy) {
      bool canJoinAll = true;
      for (int j = 0; j < defCount; ++j) {
        if (!areInContact(sc, oHex, st.units[defIds[j]].hex)) {
          canJoinAll = false;
          break;
        }
      }
      if (canJoinAll) return p;
    }
  }

  // Strengths
  int adjAttCs = 0, bombAttCs = 0;
  for (int i = 0; i < attCount; ++i) adjAttCs += sc.units[attIds[i]].combatStrength;
  for (int i = 0; i < bombCount; ++i) bombAttCs += sc.units[bombIds[i]].combatStrength;
  int attStr = adjAttCs + bombAttCs;

  int defStr = 0, defPrintedCs = 0;
  for (int j = 0; j < defCount; ++j) {
    int cs = sc.units[defIds[j]].combatStrength;
    defPrintedCs += cs;
    defStr += isDefenseDoubled(sc, st.units[defIds[j]].hex) ? (cs * 2) : cs;
  }

  int baseCol = computeBaseOddsColumn(attStr, defStr);

  int uphillShift = 0;
  if (attCount > 0) {
    int maxAttElev = -1;
    for (int i = 0; i < attCount; ++i) {
      int el = sc.hexElev[st.units[attIds[i]].hex];
      if (el > maxAttElev) maxAttElev = el;
    }
    int minDefElev = 99;
    for (int j = 0; j < defCount; ++j) {
      int el = sc.hexElev[st.units[defIds[j]].hex];
      if (el < minDefElev) minDefElev = el;
    }
    if (maxAttElev < minDefElev) uphillShift = -1;
  }

  uint8_t allAtt[16];
  int allAttCount = 0;
  for (int i = 0; i < attCount; ++i) allAtt[allAttCount++] = attIds[i];
  for (int i = 0; i < bombCount; ++i) allAtt[allAttCount++] = bombIds[i];

  int attDemorShift = isForceDemoralized(sc, st, allAtt, allAttCount) ? -1 : 0;
  int defDemorShift = isForceDemoralized(sc, st, defIds, defCount) ? 1 : 0;
  int afterVol = clampCol(baseCol - reduceOddsSteps);
  int finalCol = clampCol(afterVol + uphillShift + attDemorShift + defDemorShift);

  double attSum = 0.0, defSum = 0.0;
  for (int d = 1; d <= 6; ++d) {
    uint8_t r = crtLookup(finalCol, d);
    if (r == CR_AE) attSum += adjAttCs;
    else if (r == CR_DE) defSum += defPrintedCs;
    else if (r == CR_EE) {
      defSum += defPrintedCs;
      attSum += (adjAttCs < defPrintedCs ? adjAttCs : defPrintedCs);
    }
  }

  p.legal = true;
  p.attackStrength = attStr;
  p.defenseStrength = defStr;
  p.baseColumn = baseCol;
  p.finalColumn = finalCol;
  p.uphillShift = uphillShift;
  p.attackerDemoralizedShift = attDemorShift;
  p.defenderDemoralizedShift = defDemorShift;
  p.expectedAttackerLoss = attSum / 6.0;
  p.expectedDefenderLoss = defSum / 6.0;
  return p;
}

// ─── Retreat & Displacement ───────────────────────────────────────────────────

struct RetreatCandidates {
  int16_t empty[6];
  int emptyCount;
  int16_t occFriendly[6];
  int occFriendlyCount;
};

HD_FN void findRetreatCandidates(
    const ScenarioData& sc, const GameState& st, int uid,
    const int16_t* awayHexes, int awayCount,
    const Bitset1088* blockedHexes, RetreatCandidates& out) {
  out.emptyCount = 0;
  out.occFriendlyCount = 0;
  const UnitState& u = st.units[uid];
  if (u.hex < 0) return;

  const UnitDef& uDef = sc.units[uid];
  uint8_t enemy = otherSide(uDef.side);
  Bitset1088 frOcc, alOcc, enemyZoc;
  buildOccBitsets(sc, st, frOcc, alOcc);
  const Bitset1088& enOcc = (enemy == SIDE_FRENCH) ? frOcc : alOcc;
  const Bitset1088& myOcc = (uDef.side == SIDE_FRENCH) ? frOcc : alOcc;
  computeZocSet(sc, st, enemy, enemyZoc);

  int16_t raw[6];
  int rawCount = 0;
  int n = sc.numNeighbors[u.hex];
  uint8_t crossFlag = (uDef.type == UTYPE_ARTILLERY) ? EFLAG_CROSS_ARTY : EFLAG_CROSS_INFCAV;

  for (int k = 0; k < n; ++k) {
    int16_t nb = sc.neighbors[u.hex][k];
    if (blockedHexes && blockedHexes->test(nb)) continue;
    if (!(sc.edgeFlags[u.hex][k] & crossFlag)) continue;
    if (enemyZoc.test(nb)) continue;
    if (enOcc.test(nb)) continue;
    raw[rawCount++] = nb;
  }
  if (rawCount == 0) return;

  int16_t notAdj[6];
  int notAdjCount = 0;
  for (int i = 0; i < rawCount; ++i) {
    bool adj = false;
    for (int j = 0; j < awayCount; ++j) {
      if (hexDistance(sc, raw[i], awayHexes[j]) == 1) {
        adj = true;
        break;
      }
    }
    if (!adj) notAdj[notAdjCount++] = raw[i];
  }

  const int16_t* filtered = (notAdjCount > 0) ? notAdj : raw;
  int filteredCount = (notAdjCount > 0) ? notAdjCount : rawCount;

  for (int i = 0; i < filteredCount; ++i) {
    int16_t h = filtered[i];
    if (myOcc.test(h)) out.occFriendly[out.occFriendlyCount++] = h;
    else out.empty[out.emptyCount++] = h;
  }
}

HD_FN bool executeRetreat(
    const ScenarioData& sc, GameState& st, int uid,
    const int16_t* awayHexes, int awayCount,
    bool recordStrain, Bitset1088 visited, int16_t& outVacatedHex, int depth = 0) {
  outVacatedHex = -1;
  UnitState& u = st.units[uid];
  if ((u.flags & UFLAG_ELIMINATED) || u.hex < 0) return false;
  int16_t startHex = u.hex;
  visited.set(startHex);

  RetreatCandidates rc;
  findRetreatCandidates(sc, st, uid, awayHexes, awayCount, &visited, rc);

  if (rc.emptyCount > 0) {
    int16_t best = rc.empty[0];
    int bestMinD = -1;
    for (int i = 0; i < rc.emptyCount; ++i) {
      int16_t h = rc.empty[i];
      int minD = 999;
      for (int j = 0; j < awayCount; ++j) {
        int d = hexDistance(sc, h, awayHexes[j]);
        if (d < minD) minD = d;
      }
      if (minD > bestMinD || (minD == bestMinD && sc.hexIdxToId[h] < sc.hexIdxToId[best])) {
        bestMinD = minD;
        best = h;
      }
    }
    u.hex = best;
    if (recordStrain) recordUnitRetreatStrain(sc, st, uid);
    outVacatedHex = startHex;
    return true;
  }

  if (depth < 6) {
    for (int i = 0; i < rc.occFriendlyCount; ++i) {
      int16_t cand = rc.occFriendly[i];
      int occUid = -1;
      for (int j = 0; j < sc.numUnits; ++j) {
        if (isUnitOnMap(st.units[j]) && st.units[j].hex == cand) {
          occUid = j;
          break;
        }
      }
      if (occUid < 0) continue;
      // Save unit hex/elim snapshot for clean rollback
      int16_t savedHex[MAX_UNITS];
      uint8_t savedFlags[MAX_UNITS];
      for (int j = 0; j < sc.numUnits; ++j) {
        savedHex[j] = st.units[j].hex;
        savedFlags[j] = st.units[j].flags;
      }
      int16_t chainVac = -1;
      int16_t singleAway[1] = {startHex};
      if (executeRetreat(sc, st, occUid, singleAway, 1, false, visited, chainVac, depth + 1)) {
        st.units[uid].hex = cand;
        if (recordStrain) recordUnitRetreatStrain(sc, st, uid);
        outVacatedHex = startHex;
        return true;
      }
      for (int j = 0; j < sc.numUnits; ++j) {
        st.units[j].hex = savedHex[j];
        st.units[j].flags = savedFlags[j];
      }
    }
  }

  u.flags |= UFLAG_ELIMINATED;
  u.hex = -1;
  recordUnitElimination(sc, st, uid);
  outVacatedHex = startHex;
  return false;
}

// ─── Pending Combat & Attack Resolution ───────────────────────────────────────

HD inline void clearPending(PendingCombat& pc) {
  pc.kind = PEND_NONE;
  pc.unitCount = 0;
  pc.awayCount = 0;
  pc.vacatedCount = 0;
  pc.hasNextAdvance = 0;
  pc.nextAdvUnitCount = 0;
  pc.nextAdvVacatedCount = 0;
  pc.hasNextBombardRetreat = 0;
  pc.nextBombUnitCount = 0;
  pc.nextBombAwayCount = 0;
}

HD inline void advancePendingCombat(GameState& st) {
  PendingCombat& pc = st.pending;
  if (pc.kind == PEND_NONE) return;

  if (pc.hasNextAdvance && pc.nextAdvUnitCount > 0 && pc.nextAdvVacatedCount > 0) {
    uint8_t advSide = pc.nextAdvSide;
    uint8_t uCnt = pc.nextAdvUnitCount;
    uint8_t vCnt = pc.nextAdvVacatedCount;
    uint8_t uIds[MAX_PENDING_LIST];
    int16_t vHex[MAX_PENDING_LIST];
    for (int i = 0; i < uCnt; ++i) uIds[i] = pc.nextAdvUnitIds[i];
    for (int i = 0; i < vCnt; ++i) vHex[i] = pc.nextAdvVacated[i];

    uint8_t hasBomb = pc.hasNextBombardRetreat;
    uint8_t bSide = pc.nextBombSide;
    uint8_t bCnt = pc.nextBombUnitCount;
    uint8_t baCnt = pc.nextBombAwayCount;
    uint8_t bIds[MAX_PENDING_LIST];
    int16_t bAway[MAX_PENDING_LIST];
    for (int i = 0; i < bCnt; ++i) bIds[i] = pc.nextBombUnitIds[i];
    for (int i = 0; i < baCnt; ++i) bAway[i] = pc.nextBombAway[i];

    clearPending(pc);
    pc.kind = PEND_ADVANCE;
    pc.side = advSide;
    pc.unitCount = uCnt;
    for (int i = 0; i < uCnt; ++i) pc.unitIds[i] = uIds[i];
    pc.vacatedCount = vCnt;
    for (int i = 0; i < vCnt; ++i) pc.vacatedHexes[i] = vHex[i];
    pc.hasNextBombardRetreat = hasBomb;
    pc.nextBombSide = bSide;
    pc.nextBombUnitCount = bCnt;
    for (int i = 0; i < bCnt; ++i) pc.nextBombUnitIds[i] = bIds[i];
    pc.nextBombAwayCount = baCnt;
    for (int i = 0; i < baCnt; ++i) pc.nextBombAway[i] = bAway[i];
  } else if (pc.hasNextBombardRetreat && pc.nextBombUnitCount > 0) {
    uint8_t bSide = pc.nextBombSide;
    uint8_t bCnt = pc.nextBombUnitCount;
    uint8_t baCnt = pc.nextBombAwayCount;
    uint8_t bIds[MAX_PENDING_LIST];
    int16_t bAway[MAX_PENDING_LIST];
    for (int i = 0; i < bCnt; ++i) bIds[i] = pc.nextBombUnitIds[i];
    for (int i = 0; i < baCnt; ++i) bAway[i] = pc.nextBombAway[i];

    clearPending(pc);
    pc.kind = PEND_BOMBARD_RETREAT;
    pc.side = bSide;
    pc.unitCount = bCnt;
    for (int i = 0; i < bCnt; ++i) pc.unitIds[i] = bIds[i];
    pc.awayCount = baCnt;
    for (int i = 0; i < baCnt; ++i) pc.awayHexes[i] = bAway[i];
  } else {
    clearPending(pc);
  }
}

HD_FN void resolveAttackMutating(
    const ScenarioData& sc, GameState& st,
    const uint8_t* attIds, int attCount,
    const uint8_t* bombIds, int bombCount,
    const uint8_t* defIds, int defCount,
    int reduceOddsSteps) {
  AttackPreview prev = previewAttack(sc, st, attIds, attCount, bombIds, bombCount, defIds, defCount, reduceOddsSteps);
  if (!prev.legal) return;

  uint8_t side = (st.phase == PHASE_FRENCH_COMBAT) ? SIDE_FRENCH : SIDE_ALLIED;
  uint8_t enemy = otherSide(side);

  int16_t attHexes[8], defHexes[4];
  for (int i = 0; i < attCount; ++i) attHexes[i] = st.units[attIds[i]].hex;
  for (int i = 0; i < defCount; ++i) defHexes[i] = st.units[defIds[i]].hex;

  for (int i = 0; i < attCount; ++i) st.units[attIds[i]].flags |= UFLAG_HAS_ATTACKED;
  for (int i = 0; i < bombCount; ++i) st.units[bombIds[i]].flags |= UFLAG_HAS_ATTACKED;
  for (int i = 0; i < defCount; ++i) st.attackedDefMask.set(defIds[i]);

  int die = 1;
  rollD6(st.rngState, die, st.rngState);
  uint8_t res = crtLookup(prev.finalColumn, die);

  bool hasBombRet = bombCount > 0 && (res == CR_AE || res == CR_AR || res == CR_EE);
  auto setNextBomb = [&](PendingCombat& pc) {
    if (!hasBombRet) return;
    pc.hasNextBombardRetreat = 1;
    pc.nextBombSide = side;
    pc.nextBombUnitCount = static_cast<uint8_t>(bombCount);
    for (int i = 0; i < bombCount; ++i) pc.nextBombUnitIds[i] = bombIds[i];
    pc.nextBombAwayCount = static_cast<uint8_t>(defCount);
    for (int i = 0; i < defCount; ++i) pc.nextBombAway[i] = defHexes[i];
  };

  if (res == CR_AE) {
    int16_t vacated[8];
    int vacCount = 0;
    for (int i = 0; i < attCount; ++i) {
      UnitState& u = st.units[attIds[i]];
      if (u.hex >= 0) vacated[vacCount++] = u.hex;
      u.flags |= UFLAG_ELIMINATED;
      u.hex = -1;
      recordUnitElimination(sc, st, attIds[i]);
    }
    uint8_t eligAdv[4];
    int eligCount = 0;
    for (int i = 0; i < defCount; ++i) {
      if (!isUnitParentDemoralized(sc, st, defIds[i])) eligAdv[eligCount++] = defIds[i];
    }
    if (eligCount > 0 && vacCount > 0) {
      clearPending(st.pending);
      st.pending.kind = PEND_ADVANCE;
      st.pending.side = enemy;
      st.pending.unitCount = static_cast<uint8_t>(eligCount);
      for (int i = 0; i < eligCount; ++i) st.pending.unitIds[i] = eligAdv[i];
      st.pending.vacatedCount = static_cast<uint8_t>(vacCount);
      for (int i = 0; i < vacCount; ++i) st.pending.vacatedHexes[i] = vacated[i];
      setNextBomb(st.pending);
    } else if (hasBombRet) {
      clearPending(st.pending);
      st.pending.kind = PEND_BOMBARD_RETREAT;
      st.pending.side = side;
      st.pending.unitCount = static_cast<uint8_t>(bombCount);
      for (int i = 0; i < bombCount; ++i) st.pending.unitIds[i] = bombIds[i];
      st.pending.awayCount = static_cast<uint8_t>(defCount);
      for (int i = 0; i < defCount; ++i) st.pending.awayHexes[i] = defHexes[i];
    }
  } else if (res == CR_AR) {
    int16_t vacated[8];
    int vacCount = 0;
    uint8_t pendRet[8];
    int pendRetCount = 0;
    for (int i = 0; i < attCount; ++i) {
      int aid = attIds[i];
      RetreatCandidates rc;
      findRetreatCandidates(sc, st, aid, defHexes, defCount, nullptr, rc);
      if (rc.emptyCount > 0) {
        pendRet[pendRetCount++] = static_cast<uint8_t>(aid);
      } else if (rc.occFriendlyCount > 0) {
        Bitset1088 vis;
        vis.clear();
        int16_t vh = -1;
        executeRetreat(sc, st, aid, defHexes, defCount, true, vis, vh);
        if (vh >= 0) vacated[vacCount++] = vh;
      } else {
        UnitState& u = st.units[aid];
        if (u.hex >= 0) vacated[vacCount++] = u.hex;
        u.flags |= UFLAG_ELIMINATED;
        u.hex = -1;
        recordUnitElimination(sc, st, aid);
      }
    }
    uint8_t eligAdv[4];
    int eligCount = 0;
    for (int i = 0; i < defCount; ++i) {
      if (!isUnitParentDemoralized(sc, st, defIds[i])) eligAdv[eligCount++] = defIds[i];
    }
    if (pendRetCount > 0) {
      clearPending(st.pending);
      st.pending.kind = PEND_RETREAT;
      st.pending.side = side;
      st.pending.unitCount = static_cast<uint8_t>(pendRetCount);
      for (int i = 0; i < pendRetCount; ++i) st.pending.unitIds[i] = pendRet[i];
      st.pending.awayCount = static_cast<uint8_t>(defCount);
      for (int i = 0; i < defCount; ++i) st.pending.awayHexes[i] = defHexes[i];
      if (eligCount > 0) {
        st.pending.hasNextAdvance = 1;
        st.pending.nextAdvSide = enemy;
        st.pending.nextAdvUnitCount = static_cast<uint8_t>(eligCount);
        for (int i = 0; i < eligCount; ++i) st.pending.nextAdvUnitIds[i] = eligAdv[i];
        st.pending.nextAdvVacatedCount = static_cast<uint8_t>(vacCount);
        for (int i = 0; i < vacCount; ++i) st.pending.nextAdvVacated[i] = vacated[i];
      }
      setNextBomb(st.pending);
    } else if (eligCount > 0 && vacCount > 0) {
      clearPending(st.pending);
      st.pending.kind = PEND_ADVANCE;
      st.pending.side = enemy;
      st.pending.unitCount = static_cast<uint8_t>(eligCount);
      for (int i = 0; i < eligCount; ++i) st.pending.unitIds[i] = eligAdv[i];
      st.pending.vacatedCount = static_cast<uint8_t>(vacCount);
      for (int i = 0; i < vacCount; ++i) st.pending.vacatedHexes[i] = vacated[i];
      setNextBomb(st.pending);
    } else if (hasBombRet) {
      clearPending(st.pending);
      st.pending.kind = PEND_BOMBARD_RETREAT;
      st.pending.side = side;
      st.pending.unitCount = static_cast<uint8_t>(bombCount);
      for (int i = 0; i < bombCount; ++i) st.pending.unitIds[i] = bombIds[i];
      st.pending.awayCount = static_cast<uint8_t>(defCount);
      for (int i = 0; i < defCount; ++i) st.pending.awayHexes[i] = defHexes[i];
    }
  } else if (res == CR_DE) {
    int16_t vacated[4];
    int vacCount = 0;
    for (int i = 0; i < defCount; ++i) {
      UnitState& u = st.units[defIds[i]];
      if (u.hex >= 0) vacated[vacCount++] = u.hex;
      u.flags |= UFLAG_ELIMINATED;
      u.hex = -1;
      recordUnitElimination(sc, st, defIds[i]);
    }
    uint8_t eligAdv[8];
    int eligCount = 0;
    for (int i = 0; i < attCount; ++i) {
      if (!isUnitParentDemoralized(sc, st, attIds[i])) eligAdv[eligCount++] = attIds[i];
    }
    if (eligCount > 0 && vacCount > 0) {
      clearPending(st.pending);
      st.pending.kind = PEND_ADVANCE;
      st.pending.side = side;
      st.pending.unitCount = static_cast<uint8_t>(eligCount);
      for (int i = 0; i < eligCount; ++i) st.pending.unitIds[i] = eligAdv[i];
      st.pending.vacatedCount = static_cast<uint8_t>(vacCount);
      for (int i = 0; i < vacCount; ++i) st.pending.vacatedHexes[i] = vacated[i];
    }
  } else if (res == CR_DR) {
    int16_t away[8];
    int awayCount = 0;
    if (attCount > 0) {
      awayCount = attCount;
      for (int i = 0; i < attCount; ++i) away[i] = attHexes[i];
    } else {
      awayCount = bombCount;
      for (int i = 0; i < bombCount; ++i) away[i] = st.units[bombIds[i]].hex;
    }

    int16_t vacated[4];
    int vacCount = 0;
    uint8_t pendRet[4];
    int pendRetCount = 0;
    for (int i = 0; i < defCount; ++i) {
      int did = defIds[i];
      RetreatCandidates rc;
      findRetreatCandidates(sc, st, did, away, awayCount, nullptr, rc);
      if (rc.emptyCount > 0) {
        pendRet[pendRetCount++] = static_cast<uint8_t>(did);
      } else if (rc.occFriendlyCount > 0) {
        Bitset1088 vis;
        vis.clear();
        int16_t vh = -1;
        executeRetreat(sc, st, did, away, awayCount, true, vis, vh);
        if (vh >= 0) vacated[vacCount++] = vh;
      } else {
        UnitState& u = st.units[did];
        if (u.hex >= 0) vacated[vacCount++] = u.hex;
        u.flags |= UFLAG_ELIMINATED;
        u.hex = -1;
        recordUnitElimination(sc, st, did);
      }
    }
    uint8_t eligAdv[8];
    int eligCount = 0;
    for (int i = 0; i < attCount; ++i) {
      if (!isUnitParentDemoralized(sc, st, attIds[i])) eligAdv[eligCount++] = attIds[i];
    }
    if (pendRetCount > 0) {
      clearPending(st.pending);
      st.pending.kind = PEND_RETREAT;
      st.pending.side = enemy;
      st.pending.unitCount = static_cast<uint8_t>(pendRetCount);
      for (int i = 0; i < pendRetCount; ++i) st.pending.unitIds[i] = pendRet[i];
      st.pending.awayCount = static_cast<uint8_t>(awayCount);
      for (int i = 0; i < awayCount; ++i) st.pending.awayHexes[i] = away[i];
      if (eligCount > 0) {
        st.pending.hasNextAdvance = 1;
        st.pending.nextAdvSide = side;
        st.pending.nextAdvUnitCount = static_cast<uint8_t>(eligCount);
        for (int i = 0; i < eligCount; ++i) st.pending.nextAdvUnitIds[i] = eligAdv[i];
        st.pending.nextAdvVacatedCount = static_cast<uint8_t>(vacCount);
        for (int i = 0; i < vacCount; ++i) st.pending.nextAdvVacated[i] = vacated[i];
      }
    } else if (eligCount > 0 && vacCount > 0) {
      clearPending(st.pending);
      st.pending.kind = PEND_ADVANCE;
      st.pending.side = side;
      st.pending.unitCount = static_cast<uint8_t>(eligCount);
      for (int i = 0; i < eligCount; ++i) st.pending.unitIds[i] = eligAdv[i];
      st.pending.vacatedCount = static_cast<uint8_t>(vacCount);
      for (int i = 0; i < vacCount; ++i) st.pending.vacatedHexes[i] = vacated[i];
    }
  } else if (res == CR_EE) {
    int requiredCs = 0;
    int16_t vacated[4];
    int vacCount = 0;
    for (int i = 0; i < defCount; ++i) {
      int did = defIds[i];
      UnitState& u = st.units[did];
      requiredCs += sc.units[did].combatStrength;
      if (u.hex >= 0) vacated[vacCount++] = u.hex;
      u.flags |= UFLAG_ELIMINATED;
      u.hex = -1;
      recordUnitElimination(sc, st, did);
    }
    int adjTotalCs = 0;
    for (int i = 0; i < attCount; ++i) adjTotalCs += sc.units[attIds[i]].combatStrength;

    if (attCount == 0) {
      if (hasBombRet) {
        clearPending(st.pending);
        st.pending.kind = PEND_BOMBARD_RETREAT;
        st.pending.side = side;
        st.pending.unitCount = static_cast<uint8_t>(bombCount);
        for (int i = 0; i < bombCount; ++i) st.pending.unitIds[i] = bombIds[i];
        st.pending.awayCount = static_cast<uint8_t>(defCount);
        for (int i = 0; i < defCount; ++i) st.pending.awayHexes[i] = defHexes[i];
      }
    } else if (adjTotalCs <= requiredCs || attCount == 1) {
      for (int i = 0; i < attCount; ++i) {
        UnitState& u = st.units[attIds[i]];
        u.flags |= UFLAG_ELIMINATED;
        u.hex = -1;
        recordUnitElimination(sc, st, attIds[i]);
      }
      if (hasBombRet) {
        clearPending(st.pending);
        st.pending.kind = PEND_BOMBARD_RETREAT;
        st.pending.side = side;
        st.pending.unitCount = static_cast<uint8_t>(bombCount);
        for (int i = 0; i < bombCount; ++i) st.pending.unitIds[i] = bombIds[i];
        st.pending.awayCount = static_cast<uint8_t>(defCount);
        for (int i = 0; i < defCount; ++i) st.pending.awayHexes[i] = defHexes[i];
      }
    } else {
      clearPending(st.pending);
      st.pending.kind = PEND_EXCHANGE;
      st.pending.side = side;
      st.pending.requiredCs = static_cast<uint8_t>(requiredCs);
      st.pending.unitCount = static_cast<uint8_t>(attCount);
      for (int i = 0; i < attCount; ++i) st.pending.unitIds[i] = attIds[i];
      st.pending.vacatedCount = static_cast<uint8_t>(vacCount);
      for (int i = 0; i < vacCount; ++i) st.pending.vacatedHexes[i] = vacated[i];
      setNextBomb(st.pending);
    }
  }
}

// ─── Legal Action Enumeration (Exact Order Parity with legal.ts) ──────────────

HD_FN int listLegalActions(
    const ScenarioData& sc, const GameState& st, Action* out, int maxOut = MAX_ACTIONS_PER_STATE) {
  int count = 0;
  if (st.phase == PHASE_GAME_OVER) return 0;

  if (st.pending.kind != PEND_NONE) {
    const PendingCombat& pc = st.pending;
    if (pc.kind == PEND_RETREAT) {
      int uid = pc.unitIds[0];
      const UnitState& u = st.units[uid];
      if ((u.flags & UFLAG_ELIMINATED) || u.hex < 0) return 0;
      RetreatCandidates rc;
      findRetreatCandidates(sc, st, uid, pc.awayHexes, pc.awayCount, nullptr, rc);
      const int16_t* targets = rc.emptyCount > 0 ? rc.empty : rc.occFriendly;
      int tCount = rc.emptyCount > 0 ? rc.emptyCount : rc.occFriendlyCount;
      if (tCount == 0) {
        Action a{};
        a.type = ACT_CHOOSE_RETREAT;
        a.unitId = static_cast<uint8_t>(uid);
        a.toHex = u.hex;
        out[count++] = a;
        return count;
      }
      for (int i = 0; i < tCount && count < maxOut; ++i) {
        Action a{};
        a.type = ACT_CHOOSE_RETREAT;
        a.unitId = static_cast<uint8_t>(uid);
        a.toHex = targets[i];
        out[count++] = a;
      }
      return count;
    }
    if (pc.kind == PEND_EXCHANGE) {
      int n = pc.unitCount < 8 ? pc.unitCount : 8;
      int totalMasks = 1 << n;
      for (int mask = 1; mask < totalMasks && count < maxOut; ++mask) {
        Action a{};
        a.type = ACT_CHOOSE_EXCHANGE_LOSSES;
        int sum = 0;
        for (int i = 0; i < n; ++i) {
          if (mask & (1 << i)) {
            uint8_t uid = pc.unitIds[i];
            a.attIds[a.attCount++] = uid;
            sum += sc.units[uid].combatStrength;
          }
        }
        if (sum >= pc.requiredCs) out[count++] = a;
      }
      return count;
    }
    if (pc.kind == PEND_ADVANCE) {
      Action decl{};
      decl.type = ACT_DECLINE_ADVANCE;
      out[count++] = decl;
      Bitset1088 frOcc, alOcc;
      buildOccBitsets(sc, st, frOcc, alOcc);
      for (int i = 0; i < pc.unitCount; ++i) {
        uint8_t uid = pc.unitIds[i];
        const UnitState& u = st.units[uid];
        if ((u.flags & UFLAG_ELIMINATED) || u.hex < 0) continue;
        for (int j = 0; j < pc.vacatedCount && count < maxOut; ++j) {
          int16_t vh = pc.vacatedHexes[j];
          if (frOcc.test(vh) || alOcc.test(vh)) continue;
          if (!areInContact(sc, u.hex, vh)) continue;
          if (!canCrossEdge(sc, u.hex, vh, sc.units[uid].type)) continue;
          Action a{};
          a.type = ACT_ADVANCE_AFTER_COMBAT;
          a.unitId = uid;
          a.toHex = vh;
          out[count++] = a;
        }
      }
      return count;
    }
    if (pc.kind == PEND_BOMBARD_RETREAT) {
      uint8_t uid = pc.unitIds[0];
      Action stay{};
      stay.type = ACT_BOMBARD_RETREAT;
      stay.unitId = uid;
      stay.toHex = -1;
      out[count++] = stay;
      const UnitState& u = st.units[uid];
      if (!(u.flags & UFLAG_ELIMINATED) && u.hex >= 0) {
        RetreatCandidates rc;
        findRetreatCandidates(sc, st, uid, pc.awayHexes, pc.awayCount, nullptr, rc);
        for (int i = 0; i < rc.emptyCount && count < maxOut; ++i) {
          Action a{};
          a.type = ACT_BOMBARD_RETREAT;
          a.unitId = uid;
          a.toHex = rc.empty[i];
          out[count++] = a;
        }
      }
      return count;
    }
  }

  int sideI = activeSideFromPhase(st.phase);
  if (sideI < 0) return 0;
  uint8_t side = static_cast<uint8_t>(sideI);

  if (st.phase == PHASE_FRENCH_MOVEMENT || st.phase == PHASE_ALLIED_MOVEMENT) {
    Action endM{};
    endM.type = ACT_END_MOVEMENT;
    out[count++] = endM;
    Bitset1088 frOcc, alOcc, enemyZoc;
    buildOccBitsets(sc, st, frOcc, alOcc);
    uint8_t enemy = otherSide(side);
    computeZocSet(sc, st, enemy, enemyZoc);
    const Bitset1088& enOcc = (enemy == SIDE_FRENCH) ? frOcc : alOcc;
    const Bitset1088& myOcc = (side == SIDE_FRENCH) ? frOcc : alOcc;

    ReachableList rl;
    for (int uid = 0; uid < sc.numUnits; ++uid) {
      const UnitState& u = st.units[uid];
      if (u.flags & UFLAG_ELIMINATED) continue;
      if (sc.units[uid].side != side) continue;
      if (u.flags & UFLAG_OFF_MAP) {
        int16_t eh = -1;
        if (canEnterReinforcement(sc, st, uid, eh) && count < maxOut) {
          Action a{};
          a.type = ACT_ENTER_REINFORCEMENT;
          a.unitId = static_cast<uint8_t>(uid);
          a.toHex = eh;
          out[count++] = a;
        }
        continue;
      }
      computeReachableHexesWithCtx(sc, st, uid, enOcc, myOcc, enemyZoc, rl);
      for (int i = 0; i < rl.count && count < maxOut; ++i) {
        Action a{};
        a.type = ACT_MOVE_UNIT;
        a.unitId = static_cast<uint8_t>(uid);
        a.toHex = rl.hexes[i];
        out[count++] = a;
      }
    }
    return count;
  }

  // Combat Phase
  uint8_t enemy = otherSide(side);
  Bitset1088 enemyZoc;
  computeZocSet(sc, st, enemy, enemyZoc);

  uint8_t availUnits[MAX_UNITS];
  int availUnitsCount = 0;
  uint8_t availDefs[MAX_UNITS];
  int availDefsCount = 0;
  for (int i = 0; i < sc.numUnits; ++i) {
    if (!isUnitOnMap(st.units[i])) continue;
    if (sc.units[i].side == side) {
      if (!(st.units[i].flags & UFLAG_HAS_ATTACKED)) {
        availUnits[availUnitsCount++] = static_cast<uint8_t>(i);
      }
    } else {
      if (!st.attackedDefMask.test(i)) {
        availDefs[availDefsCount++] = static_cast<uint8_t>(i);
      }
    }
  }

  for (int di = 0; di < availDefsCount; ++di) {
    uint8_t did = availDefs[di];
    int dHex = st.units[did].hex;
    uint8_t adjAtt[8];
    int adjAttCount = 0;
    uint8_t bombArty[8];
    int bombArtyCount = 0;

    for (int ai = 0; ai < availUnitsCount; ++ai) {
      uint8_t aid = availUnits[ai];
      int aHex = st.units[aid].hex;
      if (areInContact(sc, aHex, dHex)) {
        if (adjAttCount < 8) adjAtt[adjAttCount++] = aid;
      }
      if (sc.units[aid].type == UTYPE_ARTILLERY && canArtilleryBombardHex(sc, aHex, dHex, enemyZoc)) {
        if (bombArtyCount < 8) bombArty[bombArtyCount++] = aid;
      }
    }

    uint8_t singleDef[1] = {did};
    if (bombArtyCount > 0 && count < maxOut) {
      AttackPreview p = previewAttack(sc, st, nullptr, 0, bombArty, bombArtyCount, singleDef, 1, 0);
      if (p.legal) {
        Action a{};
        a.type = ACT_DECLARE_ATTACK;
        a.bombCount = static_cast<uint8_t>(bombArtyCount);
        for (int b = 0; b < bombArtyCount; ++b) a.bombIds[b] = bombArty[b];
        a.defCount = 1;
        a.defIds[0] = did;
        out[count++] = a;
      }
    }

    int k = adjAttCount < 6 ? adjAttCount : 6;
    int masks = 1 << k;
    for (int m = 1; m < masks && count < maxOut; ++m) {
      uint8_t sub[6];
      int subCount = 0;
      for (int i = 0; i < k; ++i) {
        if (m & (1 << i)) sub[subCount++] = adjAtt[i];
      }
      AttackPreview pm = previewAttack(sc, st, sub, subCount, nullptr, 0, singleDef, 1, 0);
      if (pm.legal && count < maxOut) {
        Action a{};
        a.type = ACT_DECLARE_ATTACK;
        a.attCount = static_cast<uint8_t>(subCount);
        for (int i = 0; i < subCount; ++i) a.attIds[i] = sub[i];
        a.defCount = 1;
        a.defIds[0] = did;
        out[count++] = a;
      }
      if (bombArtyCount > 0 && count < maxOut) {
        AttackPreview pc = previewAttack(sc, st, sub, subCount, bombArty, bombArtyCount, singleDef, 1, 0);
        if (pc.legal) {
          Action a{};
          a.type = ACT_DECLARE_ATTACK;
          a.attCount = static_cast<uint8_t>(subCount);
          for (int i = 0; i < subCount; ++i) a.attIds[i] = sub[i];
          a.bombCount = static_cast<uint8_t>(bombArtyCount);
          for (int i = 0; i < bombArtyCount; ++i) a.bombIds[i] = bombArty[i];
          a.defCount = 1;
          a.defIds[0] = did;
          out[count++] = a;
        }
      }
    }
  }

  // Two-defender combined attacks
  for (int i = 0; i < availDefsCount; ++i) {
    for (int j = i + 1; j < availDefsCount && count < maxOut; ++j) {
      uint8_t d1 = availDefs[i], d2 = availDefs[j];
      int h1 = st.units[d1].hex, h2 = st.units[d2].hex;
      uint8_t shared[8];
      int sharedCount = 0;
      for (int ai = 0; ai < availUnitsCount; ++ai) {
        uint8_t aid = availUnits[ai];
        int aHex = st.units[aid].hex;
        if (areInContact(sc, aHex, h1) && areInContact(sc, aHex, h2)) {
          if (sharedCount < 8) shared[sharedCount++] = aid;
        }
      }
      if (sharedCount == 0) continue;
      uint8_t defs2[2] = {d1, d2};
      AttackPreview p2 = previewAttack(sc, st, shared, sharedCount, nullptr, 0, defs2, 2, 0);
      if (p2.legal) {
        Action a{};
        a.type = ACT_DECLARE_ATTACK;
        a.attCount = static_cast<uint8_t>(sharedCount);
        for (int k = 0; k < sharedCount; ++k) a.attIds[k] = shared[k];
        a.defCount = 2;
        a.defIds[0] = d1;
        a.defIds[1] = d2;
        out[count++] = a;
      }
    }
  }

  uint8_t remAtt[MAX_UNITS], remDef[MAX_UNITS];
  int remAttCount = 0, remDefCount = 0;
  getRemainingObligations(sc, st, remAtt, remAttCount, remDef, remDefCount);

  bool canSatisfyAny = false;
  if (remAttCount > 0 || remDefCount > 0) {
    UnitMask mAtt, mDef;
    mAtt.clear();
    mDef.clear();
    for (int i = 0; i < remAttCount; ++i) mAtt.set(remAtt[i]);
    for (int i = 0; i < remDefCount; ++i) mDef.set(remDef[i]);
    for (int i = 0; i < count; ++i) {
      if (out[i].type != ACT_DECLARE_ATTACK) continue;
      for (int k = 0; k < out[i].attCount; ++k) {
        if (mAtt.test(out[i].attIds[k])) {
          canSatisfyAny = true;
          break;
        }
      }
      if (canSatisfyAny) break;
      for (int k = 0; k < out[i].defCount; ++k) {
        if (mDef.test(out[i].defIds[k])) {
          canSatisfyAny = true;
          break;
        }
      }
      if (canSatisfyAny) break;
    }
  }

  if (!canSatisfyAny && count < maxOut) {
    Action endC{};
    endC.type = ACT_END_COMBAT;
    out[count++] = endC;
  }

  return count;
}

// ─── State Initialization & Transitions ───────────────────────────────────────

HD inline void beginMovementPhase(const ScenarioData& sc, GameState& st, uint8_t side) {
  st.phase = (side == SIDE_FRENCH) ? PHASE_FRENCH_MOVEMENT : PHASE_ALLIED_MOVEMENT;
  st.hasCombatMandatory = 0;
  st.mustAttackCount = 0;
  st.mustDefendCount = 0;
  st.mustDefendMask.clear();
  st.attackedDefMask.clear();
  clearPending(st.pending);
  for (int i = 0; i < sc.numUnits; ++i) {
    UnitState& u = st.units[i];
    u.mpSpent = 0;
    u.phaseStartHex = u.hex;
    u.phaseStartMpSpent = 0;
    u.flags &= ~(UFLAG_HAS_MOVED | UFLAG_HAS_ATTACKED);
  }
  applyStartOfTurnIsolation(sc, st, side);
}

HD inline void createInitialState(
    const ScenarioData& sc, uint32_t seed, GameState& st, bool morningFogHold = true) {
  std::memset(&st, 0, sizeof(GameState));
  st.seed = seed;
  st.rngState = initRng(seed);
  st.turn = 1;
  st.phase = PHASE_FRENCH_MOVEMENT;
  st.morningFogHold = morningFogHold ? 1 : 0;
  st.winner = SIDE_DRAW;
  st.outcome = OUTCOME_NONE;

  for (int i = 0; i < sc.numUnits; ++i) {
    UnitState& u = st.units[i];
    u.hex = sc.units[i].setupHex;
    u.phaseStartHex = sc.units[i].setupHex;
    u.mpSpent = 0;
    u.phaseStartMpSpent = 0;
    u.flags = (sc.units[i].setupHex < 0) ? UFLAG_OFF_MAP : 0;
  }

  if (sc.useGenericScoring) {
    for (int s = 0; s < sc.numObjSlots; ++s) {
      st.objControl[s] = sc.objInitOwner[s];
    }
  } else {
    st.objControl[OBJ_PRATZEN_VILLAGE] = SIDE_ALLIED;
    st.objControl[OBJ_PRATZEN_SUMMIT] = SIDE_ALLIED;
    st.objControl[OBJ_BLASOWITZ] = SIDE_ALLIED;
    st.objControl[OBJ_HOLUBITZ] = SIDE_ALLIED;
    st.objControl[OBJ_SANTON] = SIDE_FRENCH;
    st.objControl[OBJ_SCHLAPANITZ] = SIDE_FRENCH;
    st.objControl[OBJ_ZURAN] = SIDE_FRENCH;
  }

  applyStartOfTurnIsolation(sc, st, SIDE_FRENCH);
}

HD_FN bool applyActionMutating(const ScenarioData& sc, GameState& st, const Action& act) {
  if (st.phase == PHASE_GAME_OVER) return false;
  int sideI = activeSideFromPhase(st.phase);
  if (sideI < 0) return false;
  uint8_t side = static_cast<uint8_t>(sideI);

  switch (act.type) {
    case ACT_MOVE_UNIT: {
      if (st.phase != PHASE_FRENCH_MOVEMENT && st.phase != PHASE_ALLIED_MOVEMENT) return false;
      UnitState& u = st.units[act.unitId];
      if (!isUnitOnMap(u) || sc.units[act.unitId].side != side) return false;
      ReachableList rl;
      computeReachableHexes(sc, st, act.unitId, rl);
      int cost = -1;
      for (int i = 0; i < rl.count; ++i) {
        if (rl.hexes[i] == act.toHex) {
          cost = rl.costs[i];
          break;
        }
      }
      if (cost < 0) return false;
      u.hex = act.toHex;
      u.mpSpent = static_cast<uint8_t>(u.mpSpent + cost);
      u.flags |= UFLAG_HAS_MOVED;
      syncObjectiveControl(sc, st);
      return true;
    }

    case ACT_ENTER_REINFORCEMENT: {
      if (st.phase != PHASE_FRENCH_MOVEMENT && st.phase != PHASE_ALLIED_MOVEMENT) return false;
      if (sc.units[act.unitId].side != side) return false;
      int16_t eh = -1;
      if (!canEnterReinforcement(sc, st, act.unitId, eh)) return false;
      UnitState& u = st.units[act.unitId];
      u.flags &= ~UFLAG_OFF_MAP;
      u.flags |= UFLAG_HAS_MOVED;
      u.hex = eh;
      u.mpSpent = 1;
      u.phaseStartHex = eh;
      u.phaseStartMpSpent = 1;
      syncObjectiveControl(sc, st);
      return true;
    }

    case ACT_END_MOVEMENT: {
      if (st.phase != PHASE_FRENCH_MOVEMENT && st.phase != PHASE_ALLIED_MOVEMENT) return false;
      syncObjectiveControl(sc, st);
      st.phase = (side == SIDE_FRENCH) ? PHASE_FRENCH_COMBAT : PHASE_ALLIED_COMBAT;
      st.attackedDefMask.clear();
      clearPending(st.pending);
      for (int i = 0; i < sc.numUnits; ++i) st.units[i].flags &= ~UFLAG_HAS_ATTACKED;
      computeCombatMandatory(sc, st, side);
      return true;
    }

    case ACT_DECLARE_ATTACK: {
      resolveAttackMutating(sc, st, act.attIds, act.attCount, act.bombIds, act.bombCount,
                            act.defIds, act.defCount, act.reduceOddsSteps);
      syncObjectiveControl(sc, st);
      return true;
    }

    case ACT_CHOOSE_RETREAT: {
      PendingCombat& pc = st.pending;
      if (pc.kind != PEND_RETREAT) return false;
      int pos = -1;
      for (int i = 0; i < pc.unitCount; ++i) {
        if (pc.unitIds[i] == act.unitId) {
          pos = i;
          break;
        }
      }
      if (pos < 0) return false;
      UnitState& u = st.units[act.unitId];
      if ((u.flags & UFLAG_ELIMINATED) || u.hex < 0) return false;
      int16_t fromHex = u.hex;

      RetreatCandidates rc;
      findRetreatCandidates(sc, st, act.unitId, pc.awayHexes, pc.awayCount, nullptr, rc);
      if (rc.emptyCount > 0) {
        bool ok = false;
        for (int i = 0; i < rc.emptyCount; ++i) {
          if (rc.empty[i] == act.toHex) {
            ok = true;
            break;
          }
        }
        if (!ok) return false;
        u.hex = act.toHex;
        recordUnitRetreatStrain(sc, st, act.unitId);
        syncObjectiveControl(sc, st);
      } else if (rc.occFriendlyCount > 0) {
        Bitset1088 vis;
        vis.clear();
        int16_t vh = -1;
        executeRetreat(sc, st, act.unitId, pc.awayHexes, pc.awayCount, true, vis, vh);
        syncObjectiveControl(sc, st);
      } else {
        u.flags |= UFLAG_ELIMINATED;
        u.hex = -1;
        recordUnitElimination(sc, st, act.unitId);
      }

      if (pc.hasNextAdvance) {
        if (pc.nextAdvVacatedCount < MAX_PENDING_LIST) {
          pc.nextAdvVacated[pc.nextAdvVacatedCount++] = fromHex;
        }
        int dst = 0;
        for (int i = 0; i < pc.nextAdvUnitCount; ++i) {
          if (!isUnitParentDemoralized(sc, st, pc.nextAdvUnitIds[i])) {
            pc.nextAdvUnitIds[dst++] = pc.nextAdvUnitIds[i];
          }
        }
        pc.nextAdvUnitCount = static_cast<uint8_t>(dst);
      }

      for (int i = pos; i < pc.unitCount - 1; ++i) pc.unitIds[i] = pc.unitIds[i + 1];
      pc.unitCount--;
      if (pc.unitCount == 0) advancePendingCombat(st);
      return true;
    }

    case ACT_CHOOSE_EXCHANGE_LOSSES: {
      PendingCombat& pc = st.pending;
      if (pc.kind != PEND_EXCHANGE) return false;
      UnitMask chosen;
      chosen.clear();
      int lostCs = 0;
      for (int i = 0; i < act.attCount; ++i) {
        uint8_t uid = act.attIds[i];
        if (!chosen.test(uid)) {
          chosen.set(uid);
          lostCs += sc.units[uid].combatStrength;
        }
      }
      if (lostCs < pc.requiredCs) return false;
      for (int i = 0; i < act.attCount; ++i) {
        uint8_t uid = act.attIds[i];
        st.units[uid].flags |= UFLAG_ELIMINATED;
        st.units[uid].hex = -1;
        recordUnitElimination(sc, st, uid);
      }
      uint8_t surv[MAX_PENDING_LIST];
      int survCount = 0;
      for (int i = 0; i < pc.unitCount; ++i) {
        uint8_t uid = pc.unitIds[i];
        if (!chosen.test(uid) && !isUnitParentDemoralized(sc, st, uid)) {
          surv[survCount++] = uid;
        }
      }
      if (survCount > 0 && pc.vacatedCount > 0) {
        uint8_t attSide = pc.side;
        int16_t vac[MAX_PENDING_LIST];
        uint8_t vCnt = pc.vacatedCount;
        for (int i = 0; i < vCnt; ++i) vac[i] = pc.vacatedHexes[i];
        uint8_t hasBomb = pc.hasNextBombardRetreat;
        uint8_t bSide = pc.nextBombSide;
        uint8_t bCnt = pc.nextBombUnitCount;
        uint8_t baCnt = pc.nextBombAwayCount;
        uint8_t bIds[MAX_PENDING_LIST];
        int16_t bAway[MAX_PENDING_LIST];
        for (int i = 0; i < bCnt; ++i) bIds[i] = pc.nextBombUnitIds[i];
        for (int i = 0; i < baCnt; ++i) bAway[i] = pc.nextBombAway[i];

        clearPending(pc);
        pc.kind = PEND_ADVANCE;
        pc.side = attSide;
        pc.unitCount = static_cast<uint8_t>(survCount);
        for (int i = 0; i < survCount; ++i) pc.unitIds[i] = surv[i];
        pc.vacatedCount = vCnt;
        for (int i = 0; i < vCnt; ++i) pc.vacatedHexes[i] = vac[i];
        pc.hasNextBombardRetreat = hasBomb;
        pc.nextBombSide = bSide;
        pc.nextBombUnitCount = bCnt;
        for (int i = 0; i < bCnt; ++i) pc.nextBombUnitIds[i] = bIds[i];
        pc.nextBombAwayCount = baCnt;
        for (int i = 0; i < baCnt; ++i) pc.nextBombAway[i] = bAway[i];
      } else {
        advancePendingCombat(st);
      }
      return true;
    }

    case ACT_ADVANCE_AFTER_COMBAT: {
      PendingCombat& pc = st.pending;
      if (pc.kind != PEND_ADVANCE) return false;
      int uPos = -1, vPos = -1;
      for (int i = 0; i < pc.unitCount; ++i) {
        if (pc.unitIds[i] == act.unitId) {
          uPos = i;
          break;
        }
      }
      for (int i = 0; i < pc.vacatedCount; ++i) {
        if (pc.vacatedHexes[i] == act.toHex) {
          vPos = i;
          break;
        }
      }
      if (uPos < 0 || vPos < 0) return false;
      UnitState& u = st.units[act.unitId];
      if ((u.flags & UFLAG_ELIMINATED) || u.hex < 0) return false;
      if (!areInContact(sc, u.hex, act.toHex) ||
          !canCrossEdge(sc, u.hex, act.toHex, sc.units[act.unitId].type)) {
        return false;
      }
      for (int i = 0; i < sc.numUnits; ++i) {
        if (isUnitOnMap(st.units[i]) && st.units[i].hex == act.toHex) return false;
      }
      u.hex = act.toHex;
      syncObjectiveControl(sc, st);
      for (int i = uPos; i < pc.unitCount - 1; ++i) pc.unitIds[i] = pc.unitIds[i + 1];
      pc.unitCount--;
      for (int i = vPos; i < pc.vacatedCount - 1; ++i) pc.vacatedHexes[i] = pc.vacatedHexes[i + 1];
      pc.vacatedCount--;
      if (pc.unitCount == 0 || pc.vacatedCount == 0) advancePendingCombat(st);
      return true;
    }

    case ACT_DECLINE_ADVANCE: {
      if (st.pending.kind != PEND_ADVANCE) return false;
      advancePendingCombat(st);
      return true;
    }

    case ACT_BOMBARD_RETREAT: {
      PendingCombat& pc = st.pending;
      if (pc.kind != PEND_BOMBARD_RETREAT) return false;
      int uPos = -1;
      for (int i = 0; i < pc.unitCount; ++i) {
        if (pc.unitIds[i] == act.unitId) {
          uPos = i;
          break;
        }
      }
      if (uPos < 0) return false;
      if (act.toHex >= 0) {
        UnitState& u = st.units[act.unitId];
        RetreatCandidates rc;
        findRetreatCandidates(sc, st, act.unitId, pc.awayHexes, pc.awayCount, nullptr, rc);
        bool ok = false;
        for (int i = 0; i < rc.emptyCount; ++i) {
          if (rc.empty[i] == act.toHex) {
            ok = true;
            break;
          }
        }
        if (!ok) return false;
        u.hex = act.toHex;
        syncObjectiveControl(sc, st);
      }
      for (int i = uPos; i < pc.unitCount - 1; ++i) pc.unitIds[i] = pc.unitIds[i + 1];
      pc.unitCount--;
      if (pc.unitCount == 0) advancePendingCombat(st);
      return true;
    }

    case ACT_END_COMBAT: {
      if (st.phase != PHASE_FRENCH_COMBAT && st.phase != PHASE_ALLIED_COMBAT) return false;
      if (st.pending.kind != PEND_NONE) return false;
      syncObjectiveControl(sc, st);
      if (side == SIDE_FRENCH) {
        beginMovementPhase(sc, st, SIDE_ALLIED);
      } else if (st.turn < sc.turns) {
        st.turn++;
        beginMovementPhase(sc, st, SIDE_FRENCH);
      } else {
        st.phase = PHASE_GAME_OVER;
        st.hasCombatMandatory = 0;
        clearPending(st.pending);
        VictoryBreakdown vb = computeVictoryBreakdown(sc, st, true);
        st.outcome = vb.projectedOutcome;
        st.winner = vb.winner;
      }
      return true;
    }
  }
  return false;
}

HD inline uint8_t getDecidingSide(const GameState& st) {
  if (st.pending.kind == PEND_RETREAT || st.pending.kind == PEND_ADVANCE ||
      st.pending.kind == PEND_BOMBARD_RETREAT) {
    return st.pending.side;
  }
  return static_cast<uint8_t>(activeSideFromPhase(st.phase));
}

} // namespace nap
