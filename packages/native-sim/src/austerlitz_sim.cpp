#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#include "austerlitz_engine.hpp"
#include "expectimax_policy.hpp"
#include "fast_policies.hpp"
#include "json_min.hpp"
#include "scenario_loader.hpp"

using namespace nap;

enum PolicyKind : uint8_t {
  POL_RANDOM = 0,
  POL_GREEDY = 1,
  POL_TACTICAL = 2,
  POL_EXPECTIMAX = 3
};

struct PolicyConfig {
  PolicyKind kind = POL_GREEDY;
  std::string id = "greedy-ev";
  uint32_t randomSeed = 101;
  TacticalWeights tacW;
  SearchEvalWeights expW;
};

struct GameJob {
  uint32_t seed = 1;
  int maxActions = 5000;
  PolicyConfig french;
  PolicyConfig allied;
};

struct GameOutcome {
  uint32_t seed = 1;
  std::string frenchPolicyId;
  std::string alliedPolicyId;
  int turnsPlayed = 0;
  int actionsTaken = 0;
  uint8_t winner = SIDE_DRAW;
  uint8_t outcome = OUTCOME_DRAW;
  VictoryBreakdown vb{};
  int frenchParentsDemoralized = 0;
  int alliedParentsDemoralized = 0;
  int frenchIsolatedEvents = 0;
  int alliedIsolatedEvents = 0;
  double wallMs = 0.0;
};

static const char* sideStr(uint8_t s) {
  if (s == SIDE_FRENCH) return "french";
  if (s == SIDE_ALLIED) return "allied";
  return "draw";
}

static const char* outcomeStr(uint8_t o) {
  switch (o) {
    case OUTCOME_FRENCH_DECISIVE: return "french_decisive";
    case OUTCOME_FRENCH_TACTICAL: return "french_tactical";
    case OUTCOME_DRAW: return "draw";
    case OUTCOME_ALLIED_STRATEGIC: return "allied_strategic";
    default: return "draw";
  }
}

static TacticalWeights parseTacticalWeights(const JsonValue& w) {
  TacticalWeights out = defaultFrenchTacticalWeights();
  out.pratzenWeight = w.getNum("pratzenWeight", out.pratzenWeight);
  out.westBankWeight = w.getNum("westBankWeight", out.westBankWeight);
  out.northAnchorWeight = w.getNum("northAnchorWeight", out.northAnchorWeight);
  out.elevationWeight = w.getNum("elevationWeight", out.elevationWeight);
  out.defenseTerrainWeight = w.getNum("defenseTerrainWeight", out.defenseTerrainWeight);
  out.contactAggression = w.getNum("contactAggression", out.contactAggression);
  out.artyCrestBonus = w.getNum("artyCrestBonus", out.artyCrestBonus);
  out.demorCautionWeight = w.getNum("demorCautionWeight", out.demorCautionWeight);
  out.combatAttackerLossRisk = w.getNum("combatAttackerLossRisk", out.combatAttackerLossRisk);
  out.combatMinOptionalEv = w.getNum("combatMinOptionalEv", out.combatMinOptionalEv);
  out.combatDemorTipBonus = w.getNum("combatDemorTipBonus", out.combatDemorTipBonus);
  out.advanceAggression = w.getNum("advanceAggression", out.advanceAggression);
  return out;
}

static SearchEvalWeights parseSearchWeights(const JsonValue& w) {
  SearchEvalWeights out{};
  out.vpWeight = w.getNum("vpWeight", 1.8784);
  out.csBalanceWeight = w.getNum("csBalanceWeight", 0.8273);
  out.strainWeight = w.getNum("strainWeight", 0.643);
  out.objectiveWeight = w.getNum("objectiveWeight", 1.2575);
  out.concentrationWeight = w.getNum("concentrationWeight", 1.8817);
  out.elevationWeight = w.getNum("elevationWeight", 0.9672);
  out.terrainWeight = w.getNum("terrainWeight", 0.7483);
  out.operationalThrustWeight = w.getNum("operationalThrustWeight", 1.2548);
  out.badOddsPenalty = w.getNum("badOddsPenalty", 1.1366);
  out.optionalCombatThreshold = w.getNum("optionalCombatThreshold", 0.1728);
  out.topKCombat = w.getNum("topKCombat", 8.0);
  out.cordonWeight = w.getNum("cordonWeight", 0.0);
  out.bridgeDefenseWeight = w.getNum("bridgeDefenseWeight", 0.0);
  out.cohesionProtectWeight = w.getNum("cohesionProtectWeight", 0.0);
  out.threatAvoidWeight = w.getNum("threatAvoidWeight", 0.0);
  out.retreatCutWeight = w.getNum("retreatCutWeight", 0.0);
  out.flankGuardWeight = w.getNum("flankGuardWeight", 0.0);
  out.combinedArmsGateWeight = w.getNum("combinedArmsGateWeight", 0.0);
  out.moveEvalWeight = w.getNum("moveEvalWeight", 0.0);
  out.jointPlanWeight = w.getNum("jointPlanWeight", 0.0);
  out.combatOrderWeight = w.getNum("combatOrderWeight", 0.0);
  out.objGuardWeight = w.getNum("objGuardWeight", 0.0);
  out.counterReplyWeight = w.getNum("counterReplyWeight", 0.0);
  out.voluntaryOddsWeight = w.getNum("voluntaryOddsWeight", 0.0);
  out.endgameTempoWeight = w.getNum("endgameTempoWeight", 0.0);
  out.valueNetWeight = w.getNum("valueNetWeight", 0.0);
  out.valueNetV8Weight = w.getNum("valueNetV8Weight", 0.0);
  out.unitRefineWeight = w.getNum("unitRefineWeight", 0.0);
  out.valueNetV9Weight = w.getNum("valueNetV9Weight", 0.0);
  out.oppReplyWeight = w.getNum("oppReplyWeight", 0.0);
  return out;
}

static PolicyConfig parsePolicySpec(const JsonValue& j) {
  PolicyConfig cfg;
  std::string kind = j.getStr("kind", "greedy-ev");
  if (kind == "random-legal") {
    cfg.kind = POL_RANDOM;
    cfg.id = "random-legal";
    cfg.randomSeed = static_cast<uint32_t>(j.getInt("seed", 101));
  } else if (kind == "greedy-ev") {
    cfg.kind = POL_GREEDY;
    cfg.id = "greedy-ev";
  } else if (kind == "tactical-v0") {
    cfg.kind = POL_TACTICAL;
    cfg.id = j.getStr("id", "tactical-v0");
    if (j.has("weights")) cfg.tacW = parseTacticalWeights(j.at("weights"));
  } else if (kind == "expectimax") {
    cfg.kind = POL_EXPECTIMAX;
    cfg.id = j.getStr("id", "expectimax");
    if (j.has("weights")) cfg.expW = parseSearchWeights(j.at("weights"));
  }
  return cfg;
}

// Fast-path movement chooser for expectimax-v5 (avoids redundant full listLegalActions on every step!)
static Action chooseExpectimaxV5MovementFast(
    const ScenarioData& sc, const GameState& st, uint8_t side, ExpectimaxPolicyState& pol) {
  // 1. Check due reinforcements in exact unit order
  for (int uid = 0; uid < sc.numUnits; ++uid) {
    const UnitState& u = st.units[uid];
    if ((u.flags & UFLAG_ELIMINATED) || !(u.flags & UFLAG_OFF_MAP)) continue;
    if (sc.units[uid].side != side) continue;
    int16_t eh = -1;
    if (canEnterReinforcement(sc, st, uid, eh)) {
      Action a{};
      a.type = ACT_ENTER_REINFORCEMENT;
      a.unitId = static_cast<uint8_t>(uid);
      a.toHex = eh;
      return a;
    }
  }

  uint8_t enemy = otherSide(side);
  const EnemyThreatMap* threatPtr = nullptr;
  if (pol.w.threatAvoidWeight > 0.0) {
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
    planMovementPhase(sc, st, side, pol.w, threatPtr, pol.planActions, pol.planCount);
    pol.planKey = pKey;
    pol.hasPlan = true;
    pol.planCursor = 0;
  }

  ReachableList rl;
  while (pol.planCursor < pol.planCount) {
    const Action& nextAct = pol.planActions[pol.planCursor++];
    if (nextAct.type == ACT_MOVE_UNIT) {
      computeReachableHexes(sc, st, nextAct.unitId, rl);
      for (int i = 0; i < rl.count; ++i) {
        if (rl.hexes[i] == nextAct.toHex) return nextAct;
      }
    }
  }
  Action endM{};
  endM.type = ACT_END_MOVEMENT;
  return endM;
}

struct DatasetRecord {
  float x[VN_IN];
  float target;
  uint32_t gameId;
};

struct DatasetRecordV2 {
  float x[VN2_IN];
  float target;
  uint32_t gameId;
};

static GameOutcome playSingleGame(
    const ScenarioData& sc, const GameJob& job,
    std::vector<DatasetRecord>* outSamples = nullptr, uint32_t gameId = 0,
    std::vector<DatasetRecordV2>* outSamplesV2 = nullptr) {
  auto t0 = std::chrono::steady_clock::now();
  GameState st;
  createInitialState(sc, job.seed, st, true);

  RandomLegalState randFr, randAl;
  randFr.init(job.french.randomSeed);
  randAl.init(job.allied.randomSeed);

  ExpectimaxPolicyState expFr, expAl;
  expFr.w = job.french.expW;
  expAl.w = job.allied.expW;

  std::vector<Action> legalBuf(MAX_ACTIONS_PER_STATE);
  std::vector<DatasetRecord> localSamples;
  std::vector<DatasetRecordV2> localSamplesV2;
  if (outSamples) localSamples.reserve(44);
  if (outSamplesV2) localSamplesV2.reserve(44);
  int actionsTaken = 0;

  while (st.phase != PHASE_GAME_OVER && actionsTaken < job.maxActions) {
    uint8_t deciding = getDecidingSide(st);
    const PolicyConfig& pCfg = (deciding == SIDE_FRENCH) ? job.french : job.allied;

    Action chosen{};
    bool fastHandled = false;
    if (st.pending.kind == PEND_NONE &&
        (st.phase == PHASE_FRENCH_MOVEMENT || st.phase == PHASE_ALLIED_MOVEMENT)) {
      if (pCfg.kind == POL_EXPECTIMAX && pCfg.expW.jointPlanWeight > 0.0) {
        ExpectimaxPolicyState& eSt = (deciding == SIDE_FRENCH) ? expFr : expAl;
        chosen = chooseExpectimaxV5MovementFast(sc, st, deciding, eSt);
        fastHandled = true;
      } else if (pCfg.kind == POL_RANDOM) {
        chosen = chooseRandomLegalMovementFast(sc, st, deciding,
                                               deciding == SIDE_FRENCH ? randFr : randAl);
        fastHandled = true;
      } else if (pCfg.kind == POL_GREEDY) {
        chosen = chooseGreedyMovementFast(sc, st, deciding);
        fastHandled = true;
      } else if (pCfg.kind == POL_TACTICAL) {
        chosen = chooseTacticalMovementFast(sc, st, deciding, pCfg.tacW);
        fastHandled = true;
      }
    }

    if (!fastHandled) {
      int legalCount = listLegalActions(sc, st, legalBuf.data(), MAX_ACTIONS_PER_STATE);
      if (legalCount == 0) break;
      if (pCfg.kind == POL_RANDOM) {
        chosen = chooseRandomLegalAction(sc, st, legalBuf.data(), legalCount,
                                         deciding == SIDE_FRENCH ? randFr : randAl);
      } else if (pCfg.kind == POL_GREEDY) {
        chosen = chooseGreedyEvAction(sc, st, legalBuf.data(), legalCount, deciding);
      } else if (pCfg.kind == POL_TACTICAL) {
        chosen = chooseTacticalAction(sc, st, legalBuf.data(), legalCount, deciding, pCfg.tacW);
      } else {
        chosen = chooseExpectimaxAction(sc, st, legalBuf.data(), legalCount, deciding,
                                        deciding == SIDE_FRENCH ? expFr : expAl);
      }
    }

    if (!applyActionMutating(sc, st, chosen)) break;
    actionsTaken++;

    // Sample board state at every phase transition (post-movement & post-combat) for Value Net training
    if ((outSamples || outSamplesV2) && st.phase != PHASE_GAME_OVER &&
        (chosen.type == ACT_END_MOVEMENT || chosen.type == ACT_END_COMBAT)) {
      if (outSamples) {
        double feats[VN_IN];
        extractValueNetFeatures(sc, st, feats);
        DatasetRecord rec{};
        for (int f = 0; f < VN_IN; ++f) rec.x[f] = static_cast<float>(feats[f]);
        rec.target = 0.0f;
        rec.gameId = gameId;
        localSamples.push_back(rec);
      }
      if (outSamplesV2) {
        double feats[VN2_IN];
        extractValueNetV2Features(sc, st, feats);
        DatasetRecordV2 rec{};
        for (int f = 0; f < VN2_IN; ++f) rec.x[f] = static_cast<float>(feats[f]);
        rec.target = 0.0f;
        rec.gameId = gameId;
        localSamplesV2.push_back(rec);
      }
    }
  }

  GameOutcome out;
  out.seed = job.seed;
  out.frenchPolicyId = job.french.id;
  out.alliedPolicyId = job.allied.id;
  out.turnsPlayed = st.turn;
  out.actionsTaken = actionsTaken;
  out.vb = computeVictoryBreakdown(sc, st, true);
  out.winner = st.winner;
  out.outcome = st.outcome;

  if ((outSamples && !localSamples.empty()) || (outSamplesV2 && !localSamplesV2.empty())) {
    double zWin = (st.winner == SIDE_FRENCH) ? 1.0 : (st.winner == SIDE_ALLIED ? -1.0 : 0.0);
    double zVp = std::tanh(static_cast<double>(out.vb.netVp) / 45.0);
    float target = static_cast<float>(0.55 * zWin + 0.45 * zVp);
    if (outSamples && !localSamples.empty()) {
      for (auto& rec : localSamples) rec.target = target;
      outSamples->insert(outSamples->end(), localSamples.begin(), localSamples.end());
    }
    if (outSamplesV2 && !localSamplesV2.empty()) {
      for (auto& rec : localSamplesV2) rec.target = target;
      outSamplesV2->insert(outSamplesV2->end(), localSamplesV2.begin(), localSamplesV2.end());
    }
  }
  for (int p = 0; p < sc.numParents; ++p) {
    if (st.parents[p].flags & PFLAG_DEMORALIZED) {
      if (sc.parents[p].side == SIDE_FRENCH) out.frenchParentsDemoralized++;
      else out.alliedParentsDemoralized++;
    }
  }
  out.frenchIsolatedEvents = st.frenchIsolatedEvents;
  out.alliedIsolatedEvents = st.alliedIsolatedEvents;
  auto t1 = std::chrono::steady_clock::now();
  out.wallMs = std::chrono::duration<double, std::milli>(t1 - t0).count();
  return out;
}

static std::vector<GameOutcome> runBatchThreaded(
    const ScenarioData& sc, const std::vector<GameJob>& jobs, int numThreads) {
  size_t n = jobs.size();
  std::vector<GameOutcome> results(n);
  if (n == 0) return results;
  int tCount = numThreads < 1 ? 1 : numThreads;
  if (static_cast<size_t>(tCount) > n) tCount = static_cast<int>(n);

  std::atomic<size_t> nextIdx{0};
  std::vector<std::thread> workers;
  workers.reserve(tCount);
  for (int t = 0; t < tCount; ++t) {
    workers.emplace_back([&]() {
      while (true) {
        size_t i = nextIdx.fetch_add(1, std::memory_order_relaxed);
        if (i >= n) break;
        results[i] = playSingleGame(sc, jobs[i]);
      }
    });
  }
  for (auto& w : workers) w.join();
  return results;
}

static void writeResultsJson(
    std::ostream& os, const ScenarioMeta& meta, const std::vector<GameOutcome>& results) {
  os << "{\"results\":[";
  for (size_t i = 0; i < results.size(); ++i) {
    const auto& r = results[i];
    if (i > 0) os << ',';
    os << "{\"seed\":" << r.seed
       << ",\"frenchPolicyId\":\"" << jsonEscape(r.frenchPolicyId) << "\""
       << ",\"alliedPolicyId\":\"" << jsonEscape(r.alliedPolicyId) << "\""
       << ",\"rulesPackVersion\":\"" << jsonEscape(meta.rulesPackVersion) << "\""
       << ",\"rulesHash\":\"" << jsonEscape(meta.rulesHash) << "\""
       << ",\"turnsPlayed\":" << r.turnsPlayed
       << ",\"actionsTaken\":" << r.actionsTaken
       << ",\"winner\":\"" << sideStr(r.winner) << "\""
       << ",\"outcome\":\"" << outcomeStr(r.outcome) << "\""
       << ",\"frenchVp\":" << r.vb.frenchVp
       << ",\"alliedVp\":" << r.vb.alliedVp
       << ",\"netVp\":" << r.vb.netVp
       << ",\"breakdown\":{"
       << "\"frenchVp\":" << r.vb.frenchVp
       << ",\"alliedVp\":" << r.vb.alliedVp
       << ",\"netVp\":" << r.vb.netVp
       << ",\"projectedOutcome\":\"" << outcomeStr(r.vb.projectedOutcome) << "\""
       << ",\"winner\":\"" << sideStr(r.vb.winner) << "\""
       << ",\"frenchItems\":[]"
       << ",\"alliedItems\":[]"
       << ",\"pocketedAlliedCs\":" << r.vb.pocketedAlliedCs
       << ",\"westBankAlliedInfCs\":" << r.vb.westBankAlliedInfCs
       << ",\"pratzenVillageOwner\":\"" << sideStr(r.vb.pratzenVillageOwner) << "\""
       << ",\"pratzenSummitOwner\":\"" << sideStr(r.vb.pratzenSummitOwner) << "\""
       << ",\"santonOwner\":\"" << sideStr(r.vb.santonOwner) << "\""
       << ",\"schlapanitzOwner\":\"" << sideStr(r.vb.schlapanitzOwner) << "\""
       << ",\"zuranOwner\":\"" << sideStr(r.vb.zuranOwner) << "\""
       << ",\"blasowitzOwner\":\"" << sideStr(r.vb.blasowitzOwner) << "\""
       << ",\"holubitzOwner\":\"" << sideStr(r.vb.holubitzOwner) << "\""
       << ",\"frenchReserveShattered\":" << (r.vb.frenchReserveShattered ? "true" : "false")
       << ",\"brunnRoadCut\":" << (r.vb.brunnRoadCut ? "true" : "false")
       << "}"
       << ",\"frenchParentsDemoralized\":" << r.frenchParentsDemoralized
       << ",\"alliedParentsDemoralized\":" << r.alliedParentsDemoralized
       << ",\"frenchIsolatedEvents\":" << r.frenchIsolatedEvents
       << ",\"alliedIsolatedEvents\":" << r.alliedIsolatedEvents
       << ",\"wallMs\":" << std::fixed << std::setprecision(3) << r.wallMs
       << "}";
  }
  os << "]}\n";
  os.flush();
}

static std::vector<GameJob> parseJobsPayload(const std::string& payload) {
  JsonValue root = parseJson(payload);
  std::vector<GameJob> jobs;
  const auto& arr = root.at("jobs").arr;
  jobs.reserve(arr.size());
  for (const auto& j : arr) {
    GameJob job;
    job.seed = static_cast<uint32_t>(j.getInt("seed", 1));
    job.maxActions = j.getInt("maxActions", 5000);
    job.french = parsePolicySpec(j.at("french"));
    job.allied = parsePolicySpec(j.at("allied"));
    jobs.push_back(std::move(job));
  }
  return jobs;
}

static SearchEvalWeights defaultBenchFrenchSearchW() {
  SearchEvalWeights w;
  w.vpWeight = 1.8784;
  w.csBalanceWeight = 0.8273;
  w.strainWeight = 0.643;
  w.objectiveWeight = 1.2575;
  w.concentrationWeight = 1.8817;
  w.elevationWeight = 0.9672;
  w.terrainWeight = 0.7483;
  w.operationalThrustWeight = 1.2548;
  w.badOddsPenalty = 1.1366;
  w.optionalCombatThreshold = 0.1728;
  w.topKCombat = 8;
  w.cordonWeight = 1.9457;
  w.bridgeDefenseWeight = 1.1918;
  w.cohesionProtectWeight = 1.5163;
  w.threatAvoidWeight = 1.4699;
  w.retreatCutWeight = 0.7385;
  w.flankGuardWeight = 0.7646;
  w.combinedArmsGateWeight = 0.35;
  w.moveEvalWeight = 0.45;
  w.jointPlanWeight = 1.15;
  w.combatOrderWeight = 1.0;
  w.objGuardWeight = 1.25;
  return w;
}

static SearchEvalWeights defaultBenchAlliedSearchW() {
  SearchEvalWeights w;
  w.vpWeight = 2.4963;
  w.csBalanceWeight = 0.9969;
  w.strainWeight = 0.6542;
  w.objectiveWeight = 1.4055;
  w.concentrationWeight = 0.9717;
  w.elevationWeight = 0.8685;
  w.terrainWeight = 0.6218;
  w.operationalThrustWeight = 1.7379;
  w.badOddsPenalty = 1.4907;
  w.optionalCombatThreshold = 0.144;
  w.topKCombat = 8;
  w.cordonWeight = 1.494;
  w.bridgeDefenseWeight = 1.2835;
  w.cohesionProtectWeight = 0.9646;
  w.threatAvoidWeight = 0.7757;
  w.retreatCutWeight = 2.0464;
  w.flankGuardWeight = 0.8184;
  w.combinedArmsGateWeight = 0.1996;
  w.moveEvalWeight = 0.355;
  w.jointPlanWeight = 1.15;
  w.combatOrderWeight = 1.0;
  w.objGuardWeight = 1.25;
  return w;
}

int main(int argc, char** argv) {
  std::string dataPath = "packages/engine/src/scenarios/austerlitz/data.json";
  std::string valueNetPath = "packages/sim/src/policies/value-net-v7.json";
  std::string valueNetV8Path = "packages/sim/src/policies/value-net-v8.json";
  std::string valueNetV9Path = "packages/sim/src/policies/value-net-v9.json";
  std::string dumpDatasetPath;
  std::string dumpDatasetV2Path;
  int threads = static_cast<int>(std::thread::hardware_concurrency());
  if (threads < 1) threads = 4;
  bool serverMode = false;
  bool benchMode = false;
  std::string benchPolicy = "expectimax";
  int benchGames = 100;

  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    if (arg == "--data" && i + 1 < argc) dataPath = argv[++i];
    else if (arg == "--value-net" && i + 1 < argc) valueNetPath = argv[++i];
    else if (arg == "--value-net-v8" && i + 1 < argc) valueNetV8Path = argv[++i];
    else if (arg == "--value-net-v9" && i + 1 < argc) valueNetV9Path = argv[++i];
    else if (arg == "--dump-dataset" && i + 1 < argc) dumpDatasetPath = argv[++i];
    else if (arg == "--dump-dataset-v2" && i + 1 < argc) dumpDatasetV2Path = argv[++i];
    else if (arg == "--threads" && i + 1 < argc) threads = std::atoi(argv[++i]);
    else if (arg == "--server") serverMode = true;
    else if (arg == "--bench") benchMode = true;
    else if (arg == "--policy" && i + 1 < argc) benchPolicy = argv[++i];
    else if (arg == "--games" && i + 1 < argc) benchGames = std::atoi(argv[++i]);
  }

  ScenarioData sc;
  ScenarioMeta meta;
  try {
    loadScenarioFromJson(dataPath, sc, meta);
  } catch (const std::exception& e) {
    std::cerr << "Error loading scenario: " << e.what() << "\n";
    return 1;
  }

  ValueNetWeights vn;
  ValueNetV2Weights vnV8, vnV9;
  try {
    if (loadValueNetFromJson(valueNetPath, vn)) {
      g_valueNet = &vn;
    }
    if (loadValueNetV2FromJson(valueNetV8Path, vnV8)) {
      g_valueNetV8 = &vnV8;
    }
    if (loadValueNetV2FromJson(valueNetV9Path, vnV9)) {
      g_valueNetV9 = &vnV9;
    }
  } catch (const std::exception& e) {
    std::cerr << "Warning: failed to load value net: " << e.what() << "\n";
  }

  if (!dumpDatasetV2Path.empty()) {
    std::ostringstream ss;
    ss << std::cin.rdbuf();
    auto jobs = parseJobsPayload(ss.str());
    size_t n = jobs.size();
    int tCount = threads < 1 ? 1 : threads;
    if (static_cast<size_t>(tCount) > n) tCount = static_cast<int>(n);

    std::atomic<size_t> nextIdx{0};
    std::vector<std::vector<DatasetRecordV2>> perThread(tCount);
    std::vector<std::thread> workers;
    auto t0 = std::chrono::steady_clock::now();
    for (int t = 0; t < tCount; ++t) {
      workers.emplace_back([&, t]() {
        auto& buf = perThread[t];
        buf.reserve((n / tCount + 4) * 40);
        while (true) {
          size_t i = nextIdx.fetch_add(1, std::memory_order_relaxed);
          if (i >= n) break;
          playSingleGame(sc, jobs[i], nullptr, static_cast<uint32_t>(i + 1), &buf);
        }
      });
    }
    for (auto& w : workers) w.join();

    uint32_t totalSamples = 0;
    for (const auto& b : perThread) totalSamples += static_cast<uint32_t>(b.size());
    std::ofstream out(dumpDatasetV2Path, std::ios::binary);
    uint32_t nFeats = VN2_IN;
    out.write(reinterpret_cast<const char*>(&totalSamples), sizeof(uint32_t));
    out.write(reinterpret_cast<const char*>(&nFeats), sizeof(uint32_t));
    for (const auto& b : perThread) {
      if (!b.empty()) {
        out.write(reinterpret_cast<const char*>(b.data()), sizeof(DatasetRecordV2) * b.size());
      }
    }
    out.close();
    double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    std::cout << "{\"games\":" << n << ",\"samples\":" << totalSamples
              << ",\"features\":" << nFeats
              << ",\"wallSec\":" << std::fixed << std::setprecision(2) << sec << "}\n";
    return 0;
  }

  if (!dumpDatasetPath.empty()) {
    std::ostringstream ss;
    ss << std::cin.rdbuf();
    auto jobs = parseJobsPayload(ss.str());
    size_t n = jobs.size();
    int tCount = threads < 1 ? 1 : threads;
    if (static_cast<size_t>(tCount) > n) tCount = static_cast<int>(n);

    std::atomic<size_t> nextIdx{0};
    std::vector<std::vector<DatasetRecord>> perThread(tCount);
    std::vector<std::thread> workers;
    auto t0 = std::chrono::steady_clock::now();
    for (int t = 0; t < tCount; ++t) {
      workers.emplace_back([&, t]() {
        auto& buf = perThread[t];
        buf.reserve((n / tCount + 4) * 40);
        while (true) {
          size_t i = nextIdx.fetch_add(1, std::memory_order_relaxed);
          if (i >= n) break;
          playSingleGame(sc, jobs[i], &buf, static_cast<uint32_t>(i + 1));
        }
      });
    }
    for (auto& w : workers) w.join();

    uint32_t totalSamples = 0;
    for (const auto& b : perThread) totalSamples += static_cast<uint32_t>(b.size());
    std::ofstream out(dumpDatasetPath, std::ios::binary);
    uint32_t nFeats = VN_IN;
    out.write(reinterpret_cast<const char*>(&totalSamples), sizeof(uint32_t));
    out.write(reinterpret_cast<const char*>(&nFeats), sizeof(uint32_t));
    for (const auto& b : perThread) {
      if (!b.empty()) {
        out.write(reinterpret_cast<const char*>(b.data()), sizeof(DatasetRecord) * b.size());
      }
    }
    out.close();
    double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    std::cout << "{\"games\":" << n << ",\"samples\":" << totalSamples
              << ",\"wallSec\":" << std::fixed << std::setprecision(2) << sec << "}\n";
    return 0;
  }

  if (benchMode) {
    std::vector<GameJob> jobs;
    jobs.reserve(benchGames);
    for (int i = 0; i < benchGames; ++i) {
      GameJob j;
      j.seed = static_cast<uint32_t>(1000 + i * 17);
      if (benchPolicy == "random") {
        j.french.kind = POL_RANDOM;
        j.french.id = "random-legal";
        j.french.randomSeed = 101 + i;
        j.allied.kind = POL_RANDOM;
        j.allied.id = "random-legal";
        j.allied.randomSeed = 202 + i;
      } else if (benchPolicy == "greedy") {
        j.french.kind = POL_GREEDY;
        j.french.id = "greedy-ev";
        j.allied.kind = POL_GREEDY;
        j.allied.id = "greedy-ev";
      } else if (benchPolicy == "tactical") {
        j.french.kind = POL_TACTICAL;
        j.french.id = "tactical-v0-fr";
        j.french.tacW = defaultFrenchTacticalWeights();
        j.allied.kind = POL_TACTICAL;
        j.allied.id = "tactical-v0-al";
        j.allied.tacW = defaultAlliedTacticalWeights();
      } else {
        j.french.kind = POL_EXPECTIMAX;
        j.french.id = "expectimax-v5-fr";
        j.french.expW = defaultBenchFrenchSearchW();
        j.allied.kind = POL_EXPECTIMAX;
        j.allied.id = "expectimax-v5-al";
        j.allied.expW = defaultBenchAlliedSearchW();
      }
      jobs.push_back(j);
    }

    auto t0 = std::chrono::steady_clock::now();
    auto res = runBatchThreaded(sc, jobs, threads);
    auto t1 = std::chrono::steady_clock::now();
    double wallSec = std::chrono::duration<double>(t1 - t0).count();
    int frW = 0, alW = 0, drW = 0;
    double sumVp = 0.0, sumAct = 0.0;
    for (const auto& r : res) {
      if (r.winner == SIDE_FRENCH) frW++;
      else if (r.winner == SIDE_ALLIED) alW++;
      else drW++;
      sumVp += r.vb.netVp;
      sumAct += r.actionsTaken;
    }
    std::cout << "[C++20] " << benchPolicy << " | games=" << benchGames << " threads=" << threads
              << " | wall=" << std::fixed << std::setprecision(3) << wallSec << "s"
              << " (" << std::setprecision(1) << (benchGames / wallSec) << " games/s, "
              << std::setprecision(2) << (wallSec * 1000.0 / benchGames) << " ms/game effective)"
              << " | FR=" << frW << " D=" << drW << " AL=" << alW
              << " | meanNetVP=" << std::setprecision(2) << (sumVp / benchGames)
              << " | avgActions=" << std::setprecision(1) << (sumAct / benchGames) << "\n";
    return 0;
  }

  if (serverMode) {
    std::string line;
    while (std::getline(std::cin, line)) {
      if (line.empty()) continue;
      try {
        auto jobs = parseJobsPayload(line);
        auto res = runBatchThreaded(sc, jobs, threads);
        writeResultsJson(std::cout, meta, res);
      } catch (const std::exception& e) {
        std::cout << "{\"error\":\"" << jsonEscape(e.what()) << "\"}\n";
        std::cout.flush();
      }
    }
    return 0;
  }

  // Single batch on stdin
  std::ostringstream ss;
  ss << std::cin.rdbuf();
  try {
    auto jobs = parseJobsPayload(ss.str());
    auto res = runBatchThreaded(sc, jobs, threads);
    writeResultsJson(std::cout, meta, res);
  } catch (const std::exception& e) {
    std::cerr << "Batch error: " << e.what() << "\n";
    return 1;
  }
  return 0;
}
