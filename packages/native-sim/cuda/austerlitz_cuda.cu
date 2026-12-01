#include <cuda_runtime.h>

#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "austerlitz_engine.hpp"
#include "fast_policies.hpp"
#include "json_min.hpp"
#include "scenario_loader.hpp"

using namespace nap;

#define CUDA_CHECK(call)                                                               \
  do {                                                                                 \
    cudaError_t err = (call);                                                          \
    if (err != cudaSuccess) {                                                          \
      std::fprintf(stderr, "CUDA error at %s:%d: %s\n", __FILE__, __LINE__,            \
                   cudaGetErrorString(err));                                           \
      std::exit(1);                                                                    \
    }                                                                                  \
  } while (0)

constexpr int GPU_MAX_ACTIONS = 1024;

enum GpuPolicyKind : uint8_t {
  GPOL_RANDOM = 0,
  GPOL_GREEDY = 1,
  GPOL_TACTICAL = 2
};

struct GpuJobSpec {
  uint32_t seed;
  int maxActions;
  uint8_t frKind;
  uint8_t alKind;
  uint32_t frRandSeed;
  uint32_t alRandSeed;
  TacticalWeights frW;
  TacticalWeights alW;
};

struct GpuGameResult {
  uint32_t seed;
  int turnsPlayed;
  int actionsTaken;
  uint8_t winner;
  uint8_t outcome;
  int frenchParentsDemoralized;
  int alliedParentsDemoralized;
  int frenchIsolatedEvents;
  int alliedIsolatedEvents;
  VictoryBreakdown vb;
};

__global__ void playGamesKernel(
    const ScenarioData* __restrict__ sc,
    const GpuJobSpec* __restrict__ jobs,
    GpuGameResult* __restrict__ results,
    Action* __restrict__ scratchActions,
    int numJobs,
    int numSlots) {
  int tid = blockIdx.x * blockDim.x + threadIdx.x;
  if (tid >= numSlots) return;

  Action* legalBuf = scratchActions + static_cast<size_t>(tid) * GPU_MAX_ACTIONS;

  for (int jobIdx = tid; jobIdx < numJobs; jobIdx += numSlots) {
    const GpuJobSpec job = jobs[jobIdx];
    GameState st;
    createInitialState(*sc, job.seed, st, true);

    RandomLegalState randFr, randAl;
    randFr.init(job.frRandSeed);
    randAl.init(job.alRandSeed);

    int actionsTaken = 0;
    while (st.phase != PHASE_GAME_OVER && actionsTaken < job.maxActions) {
      uint8_t deciding = getDecidingSide(st);
      uint8_t kind = (deciding == SIDE_FRENCH) ? job.frKind : job.alKind;
      Action chosen{};

      if (st.pending.kind == PEND_NONE &&
          (st.phase == PHASE_FRENCH_MOVEMENT || st.phase == PHASE_ALLIED_MOVEMENT)) {
        if (kind == GPOL_RANDOM) {
          chosen = chooseRandomLegalMovementFast(*sc, st, deciding,
                                                 deciding == SIDE_FRENCH ? randFr : randAl);
        } else if (kind == GPOL_GREEDY) {
          chosen = chooseGreedyMovementFast(*sc, st, deciding);
        } else {
          chosen = chooseTacticalMovementFast(*sc, st, deciding,
                                              deciding == SIDE_FRENCH ? job.frW : job.alW);
        }
      } else {
        int legalCount = listLegalActions(*sc, st, legalBuf, GPU_MAX_ACTIONS);
        if (legalCount == 0) break;
        if (kind == GPOL_RANDOM) {
          chosen = chooseRandomLegalAction(*sc, st, legalBuf, legalCount,
                                           deciding == SIDE_FRENCH ? randFr : randAl);
        } else if (kind == GPOL_GREEDY) {
          chosen = chooseGreedyEvAction(*sc, st, legalBuf, legalCount, deciding);
        } else {
          chosen = chooseTacticalAction(*sc, st, legalBuf, legalCount, deciding,
                                        deciding == SIDE_FRENCH ? job.frW : job.alW);
        }
      }

      if (!applyActionMutating(*sc, st, chosen)) break;
      actionsTaken++;
    }

    GpuGameResult res{};
    res.seed = job.seed;
    res.turnsPlayed = st.turn;
    res.actionsTaken = actionsTaken;
    res.vb = computeVictoryBreakdown(*sc, st, true);
    res.winner = st.winner;
    res.outcome = st.outcome;
    res.frenchIsolatedEvents = st.frenchIsolatedEvents;
    res.alliedIsolatedEvents = st.alliedIsolatedEvents;
    int frDem = 0, alDem = 0;
    for (int p = 0; p < sc->numParents; ++p) {
      if (st.parents[p].flags & PFLAG_DEMORALIZED) {
        if (sc->parents[p].side == SIDE_FRENCH) frDem++;
        else alDem++;
      }
    }
    res.frenchParentsDemoralized = frDem;
    res.alliedParentsDemoralized = alDem;
    results[jobIdx] = res;
  }
}

// Rollout kernel starting from arbitrary pre-populated GameStates (foundation for Round 6 GPU MC search!)
__global__ void mcRolloutFromStatesKernel(
    const ScenarioData* __restrict__ sc,
    const GameState* __restrict__ baseStates,
    const uint32_t* __restrict__ rolloutSeeds,
    const TacticalWeights* __restrict__ frW,
    const TacticalWeights* __restrict__ alW,
    int numBaseStates,
    int rolloutsPerState,
    int maxActions,
    int16_t* __restrict__ outNetVp,
    uint8_t* __restrict__ outWinner,
    Action* __restrict__ scratchActions,
    int numSlots) {
  int tid = blockIdx.x * blockDim.x + threadIdx.x;
  if (tid >= numSlots) return;

  Action* legalBuf = scratchActions + static_cast<size_t>(tid) * GPU_MAX_ACTIONS;
  int totalRollouts = numBaseStates * rolloutsPerState;

  for (int idx = tid; idx < totalRollouts; idx += numSlots) {
    int stateIdx = idx / rolloutsPerState;
    GameState st = baseStates[stateIdx];
    st.rngState = initRng(rolloutSeeds[idx]);

    int actionsTaken = 0;
    while (st.phase != PHASE_GAME_OVER && actionsTaken < maxActions) {
      uint8_t deciding = getDecidingSide(st);
      Action chosen{};
      if (st.pending.kind == PEND_NONE &&
          (st.phase == PHASE_FRENCH_MOVEMENT || st.phase == PHASE_ALLIED_MOVEMENT)) {
        chosen = chooseTacticalMovementFast(*sc, st, deciding,
                                            deciding == SIDE_FRENCH ? *frW : *alW);
      } else {
        int legalCount = listLegalActions(*sc, st, legalBuf, GPU_MAX_ACTIONS);
        if (legalCount == 0) break;
        chosen = chooseTacticalAction(*sc, st, legalBuf, legalCount, deciding,
                                      deciding == SIDE_FRENCH ? *frW : *alW);
      }
      if (!applyActionMutating(*sc, st, chosen)) break;
      actionsTaken++;
    }
    VictoryBreakdown vb = computeVictoryBreakdown(*sc, st, true);
    outNetVp[idx] = static_cast<int16_t>(vb.netVp);
    outWinner[idx] = st.winner;
  }
}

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

static std::vector<GpuGameResult> runGpuBatch(
    const ScenarioData* d_sc,
    const std::vector<GpuJobSpec>& h_jobs,
    double& outKernelMs) {
  int n = static_cast<int>(h_jobs.size());
  std::vector<GpuGameResult> h_res(n);
  if (n == 0) {
    outKernelMs = 0.0;
    return h_res;
  }

  // Up to 21760 resident threads (128 threads/block x 170 SMs on RTX 5090)
  int blockSize = 128;
  int maxSlots = 21760;
  int numSlots = n < maxSlots ? n : maxSlots;
  int gridSize = (numSlots + blockSize - 1) / blockSize;
  numSlots = gridSize * blockSize;

  GpuJobSpec* d_jobs = nullptr;
  GpuGameResult* d_res = nullptr;
  Action* d_scratch = nullptr;

  CUDA_CHECK(cudaMalloc(&d_jobs, sizeof(GpuJobSpec) * n));
  CUDA_CHECK(cudaMalloc(&d_res, sizeof(GpuGameResult) * n));
  CUDA_CHECK(cudaMalloc(&d_scratch, sizeof(Action) * static_cast<size_t>(numSlots) * GPU_MAX_ACTIONS));

  CUDA_CHECK(cudaMemcpy(d_jobs, h_jobs.data(), sizeof(GpuJobSpec) * n, cudaMemcpyHostToDevice));

  cudaEvent_t evStart, evStop;
  CUDA_CHECK(cudaEventCreate(&evStart));
  CUDA_CHECK(cudaEventCreate(&evStop));
  CUDA_CHECK(cudaEventRecord(evStart));

  playGamesKernel<<<gridSize, blockSize>>>(d_sc, d_jobs, d_res, d_scratch, n, numSlots);
  CUDA_CHECK(cudaGetLastError());

  CUDA_CHECK(cudaEventRecord(evStop));
  CUDA_CHECK(cudaEventSynchronize(evStop));
  float ms = 0.0f;
  CUDA_CHECK(cudaEventElapsedTime(&ms, evStart, evStop));
  outKernelMs = static_cast<double>(ms);

  CUDA_CHECK(cudaMemcpy(h_res.data(), d_res, sizeof(GpuGameResult) * n, cudaMemcpyDeviceToHost));

  CUDA_CHECK(cudaEventDestroy(evStart));
  CUDA_CHECK(cudaEventDestroy(evStop));
  CUDA_CHECK(cudaFree(d_scratch));
  CUDA_CHECK(cudaFree(d_res));
  CUDA_CHECK(cudaFree(d_jobs));
  return h_res;
}

int main(int argc, char** argv) {
  std::string dataPath = "packages/engine/src/scenarios/austerlitz/data.json";
  bool benchMode = false;
  bool batchMode = false;
  std::string benchPolicy = "tactical";
  int benchGames = 4096;

  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    if (arg == "--data" && i + 1 < argc) dataPath = argv[++i];
    else if (arg == "--bench") benchMode = true;
    else if (arg == "--batch") batchMode = true;
    else if (arg == "--policy" && i + 1 < argc) benchPolicy = argv[++i];
    else if (arg == "--games" && i + 1 < argc) benchGames = std::atoi(argv[++i]);
  }

  ScenarioData h_sc;
  ScenarioMeta meta;
  try {
    loadScenarioFromJson(dataPath, h_sc, meta);
  } catch (const std::exception& e) {
    std::cerr << "Error loading scenario: " << e.what() << "\n";
    return 1;
  }

  int dev = 0;
  cudaDeviceProp prop{};
  CUDA_CHECK(cudaGetDevice(&dev));
  CUDA_CHECK(cudaGetDeviceProperties(&prop, dev));
  CUDA_CHECK(cudaDeviceSetLimit(cudaLimitStackSize, 16384));

  ScenarioData* d_sc = nullptr;
  CUDA_CHECK(cudaMalloc(&d_sc, sizeof(ScenarioData)));
  CUDA_CHECK(cudaMemcpy(d_sc, &h_sc, sizeof(ScenarioData), cudaMemcpyHostToDevice));

  if (benchMode) {
    std::vector<GpuJobSpec> jobs(benchGames);
    for (int i = 0; i < benchGames; ++i) {
      GpuJobSpec j{};
      j.seed = static_cast<uint32_t>(1000 + i * 17);
      j.maxActions = 5000;
      if (benchPolicy == "random") {
        j.frKind = GPOL_RANDOM;
        j.alKind = GPOL_RANDOM;
        j.frRandSeed = 101 + i;
        j.alRandSeed = 202 + i;
      } else if (benchPolicy == "greedy") {
        j.frKind = GPOL_GREEDY;
        j.alKind = GPOL_GREEDY;
      } else {
        j.frKind = GPOL_TACTICAL;
        j.alKind = GPOL_TACTICAL;
        j.frW = defaultFrenchTacticalWeights();
        j.alW = defaultAlliedTacticalWeights();
      }
      jobs[i] = j;
    }

    // Warmup GPU context (16 games) so timing reflects steady-state throughput
    std::vector<GpuJobSpec> warm(jobs.begin(), jobs.begin() + (benchGames < 16 ? benchGames : 16));
    double warmMs = 0.0;
    runGpuBatch(d_sc, warm, warmMs);

    double kernelMs = 0.0;
    auto t0 = std::chrono::steady_clock::now();
    auto res = runGpuBatch(d_sc, jobs, kernelMs);
    auto t1 = std::chrono::steady_clock::now();
    double wallSec = std::chrono::duration<double>(t1 - t0).count();
    double kernSec = kernelMs / 1000.0;

    int frW = 0, alW = 0, drW = 0;
    double sumVp = 0.0, sumAct = 0.0;
    for (const auto& r : res) {
      if (r.winner == SIDE_FRENCH) frW++;
      else if (r.winner == SIDE_ALLIED) alW++;
      else drW++;
      sumVp += r.vb.netVp;
      sumAct += r.actionsTaken;
    }
    std::cout << "[CUDA " << prop.name << " sm_" << prop.major << prop.minor << "] " << benchPolicy
              << " | games=" << benchGames << " | kernel=" << std::fixed << std::setprecision(3)
              << kernSec << "s (" << std::setprecision(1) << (benchGames / kernSec)
              << " games/s) | totalWall=" << std::setprecision(3) << wallSec << "s ("
              << std::setprecision(1) << (benchGames / wallSec) << " games/s)"
              << " | FR=" << frW << " D=" << drW << " AL=" << alW
              << " | meanNetVP=" << std::setprecision(2) << (sumVp / benchGames)
              << " | avgActions=" << std::setprecision(1) << (sumAct / benchGames) << "\n";
    CUDA_CHECK(cudaFree(d_sc));
    return 0;
  }

  if (batchMode || !benchMode) {
    std::ostringstream ss;
    ss << std::cin.rdbuf();
    JsonValue root = parseJson(ss.str());
    const auto& arr = root.at("jobs").arr;
    std::vector<GpuJobSpec> jobs;
    std::vector<std::string> frIds, alIds;
    jobs.reserve(arr.size());
    for (const auto& j : arr) {
      GpuJobSpec g{};
      g.seed = static_cast<uint32_t>(j.getInt("seed", 1));
      g.maxActions = j.getInt("maxActions", 5000);
      auto parseSide = [&](const JsonValue& p, uint8_t& kind, uint32_t& rSeed,
                           TacticalWeights& tw, std::string& idOut) {
        std::string k = p.getStr("kind", "greedy-ev");
        if (k == "random-legal") {
          kind = GPOL_RANDOM;
          rSeed = static_cast<uint32_t>(p.getInt("seed", 101));
          idOut = "random-legal";
        } else if (k == "greedy-ev") {
          kind = GPOL_GREEDY;
          idOut = "greedy-ev";
        } else {
          kind = GPOL_TACTICAL;
          idOut = p.getStr("id", "tactical-v0");
          if (p.has("weights")) tw = parseTacticalWeights(p.at("weights"));
          else tw = defaultFrenchTacticalWeights();
        }
      };
      std::string fid, aid;
      parseSide(j.at("french"), g.frKind, g.frRandSeed, g.frW, fid);
      parseSide(j.at("allied"), g.alKind, g.alRandSeed, g.alW, aid);
      frIds.push_back(fid);
      alIds.push_back(aid);
      jobs.push_back(g);
    }

    double kernelMs = 0.0;
    auto res = runGpuBatch(d_sc, jobs, kernelMs);
    double perGameMs = jobs.empty() ? 0.0 : kernelMs / static_cast<double>(jobs.size());

    std::cout << "{\"kernelMs\":" << std::fixed << std::setprecision(3) << kernelMs
              << ",\"results\":[";
    for (size_t i = 0; i < res.size(); ++i) {
      const auto& r = res[i];
      if (i > 0) std::cout << ',';
      std::cout << "{\"seed\":" << r.seed
                << ",\"frenchPolicyId\":\"" << jsonEscape(frIds[i]) << "\""
                << ",\"alliedPolicyId\":\"" << jsonEscape(alIds[i]) << "\""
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
                << ",\"wallMs\":" << std::fixed << std::setprecision(3) << perGameMs
                << "}";
    }
    std::cout << "]}\n";
  }

  CUDA_CHECK(cudaFree(d_sc));
  return 0;
}
