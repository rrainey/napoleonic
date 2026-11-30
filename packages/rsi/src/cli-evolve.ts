import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  activeSideFromPhase,
  applyActionMutating,
  createInitialState,
  getAusterlitzIndex,
  listLegalActions,
} from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  createExpectimaxPolicy,
  createGreedyEvPolicy,
  createTacticalPolicy,
  runBatch,
  type SimPolicy,
} from "@napoleonic/sim";
import { runParallelEvolution } from "./evolver";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

function parseArg(flag: string, fallback: number): number {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    const val = Number(process.argv[idx + 1]);
    if (Number.isFinite(val) && val > 0) return Math.floor(val);
  }
  return fallback;
}

function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

function recordFullReplay(
  french: SimPolicy,
  allied: SimPolicy,
  seed: number
) {
  const index = getAusterlitzIndex();
  const state = createInitialState(index, { seed, recordEvents: true });
  const actions: unknown[] = [];
  let steps = 0;
  while (state.phase !== "game_over" && steps < 5000) {
    const active = activeSideFromPhase(state.phase)!;
    const deciding =
      state.pendingCombat?.kind === "retreat" && state.pendingCombat.retreat
        ? state.pendingCombat.retreat.side
        : state.pendingCombat?.kind === "advance" && state.pendingCombat.advance
          ? state.pendingCombat.advance.side
          : state.pendingCombat?.kind === "bombard_retreat" && state.pendingCombat.bombardRetreat
            ? state.pendingCombat.bombardRetreat.side
            : active;
    const legal = listLegalActions(state, index);
    const act = (deciding === "french" ? french : allied).chooseAction(state, legal, index, deciding);
    actions.push(act);
    applyActionMutating(state, act, index);
    steps++;
  }
  return {
    scenarioId: state.scenarioId,
    rulesPackVersion: state.rulesPackVersion,
    rulesHash: state.rulesHash,
    seed,
    frenchPolicyId: french.id,
    alliedPolicyId: allied.id,
    winner: state.winner,
    outcome: state.outcome,
    actions,
    finalState: state,
  };
}

function main(): void {
  const generations = parseArg("--generations", 4);
  const candidatesPerGen = parseArg("--candidates", 4);
  const trainN = parseArg("--train", 9);
  const holdoutN = parseArg("--holdout", 12);
  const evalN = parseArg("--eval", 20);
  const phaseLabel =
    process.argv.includes("--phase") && process.argv[process.argv.indexOf("--phase") + 1]
      ? process.argv[process.argv.indexOf("--phase") + 1]!
      : "phase-02-cordon-rsi";
  const phaseTitle =
    phaseLabel === "phase-02-cordon-rsi"
      ? "Phase 02 — LoC-Cordon & Bridgehead Expectimax v2 on Austerlitz v1.1"
      : `${phaseLabel} — Parallel Archive RSI`;

  const index = getAusterlitzIndex();
  const trainSeeds = Array.from({ length: trainN }, (_, i) => 5000 + i * 31);
  const holdoutSeeds = Array.from({ length: holdoutN }, (_, i) => 9000 + i * 37);
  const benchmarkSeeds = Array.from({ length: evalN }, (_, i) => 1000 + i * 17);

  console.log(
    `Starting ${phaseLabel} on ${index.pack.rulesPackVersion} (${index.pack.rulesHash.slice(0, 12)})`
  );
  const out = runParallelEvolution(index, {
    generations,
    candidatesPerGen,
    trainSeeds,
    holdoutSeeds,
    mutationScale: 0.3,
    rngSeed: 20261202,
    onRoundComplete: (r) => {
      console.log(
        `  Gen ${r.generation} [${r.side.padEnd(6)}] ${r.bestCandidateId} vs ${r.incumbentId} | ` +
          `win ${pct(r.candidateWinRate)} vs ${pct(r.incumbentWinRate)} | ` +
          `NetVP ${r.candidateMeanNetVp.toFixed(1)} vs ${r.incumbentMeanNetVp.toFixed(1)} | ` +
          `McNemar b=${r.mcnemarB} c=${r.mcnemarC} p=${r.mcnemarP.toFixed(3)} -> ${r.promoted ? "PROMOTED" : "rejected"}`
      );
    },
  });

  // Final paired-seed benchmark on Phase 00 seeds (1000 + 17*i) so comparisons are apples-to-apples!
  const frChampFactory = () =>
    createExpectimaxPolicy(out.frenchChampion.id, `${phaseLabel} FR Champion`, out.frenchChampion.weights);
  const alChampFactory = () =>
    createExpectimaxPolicy(out.alliedChampion.id, `${phaseLabel} AL Champion`, out.alliedChampion.weights);
  const greedyFactory = () => createGreedyEvPolicy();
  const tactFrFactory = () =>
    createTacticalPolicy("tactical-v0-fr", "Tactical v0 FR", DEFAULT_FRENCH_WEIGHTS);
  const tactAlFactory = () =>
    createTacticalPolicy("tactical-v0-al", "Tactical v0 AL", DEFAULT_ALLIED_WEIGHTS);

  console.log(`\nBenchmarking ${phaseLabel} Champions on paired seeds (n=${evalN}):`);
  const benchmarks = [
    runBatch(frChampFactory, greedyFactory, benchmarkSeeds, index),
    runBatch(frChampFactory, tactAlFactory, benchmarkSeeds, index),
    runBatch(greedyFactory, alChampFactory, benchmarkSeeds, index),
    runBatch(tactFrFactory, alChampFactory, benchmarkSeeds, index),
    runBatch(frChampFactory, alChampFactory, benchmarkSeeds, index),
  ];
  for (const b of benchmarks) {
    console.log(
      `  ${b.frenchPolicyId.padEnd(22)} vs ${b.alliedPolicyId.padEnd(22)} | ` +
        `FR ${pct(b.frenchWinRate.rate)} / D ${pct(b.draws / b.games)} / AL ${pct(b.alliedWinRate.rate)} | ` +
        `NetVP ${b.meanNetVp.toFixed(1)}±${b.stdNetVp.toFixed(1)} | ` +
        `Pocket=${b.meanPocketedAlliedCs.toFixed(1)} WBank=${b.meanWestBankAlliedInfCs.toFixed(1)}`
    );
  }

  // Persist promoted champions for Web UI & future phases
  const championsPath = path.join(
    REPO_ROOT,
    "packages",
    "sim",
    "src",
    "policies",
    "promoted-champions.json"
  );
  writeFileSync(
    championsPath,
    JSON.stringify(
      {
        phase: phaseLabel,
        rulesPackVersion: index.pack.rulesPackVersion,
        rulesHash: index.pack.rulesHash,
        updatedAt: new Date().toISOString(),
        french: out.frenchChampion,
        allied: out.alliedChampion,
      },
      null,
      2
    ) + "\n",
    "utf-8"
  );

  // Write evolution phase directory & notable replay
  const outDir = path.join(REPO_ROOT, "evolution", phaseLabel);
  const replayDir = path.join(outDir, "replays");
  mkdirSync(replayDir, { recursive: true });

  const sampleReplay = recordFullReplay(frChampFactory(), alChampFactory(), 1805);
  writeFileSync(
    path.join(replayDir, "champions-seed-1805.json"),
    JSON.stringify(sampleReplay, null, 2) + "\n",
    "utf-8"
  );

  writeFileSync(
    path.join(outDir, "results.json"),
    JSON.stringify(
      {
        phase: phaseLabel,
        rulesPackVersion: index.pack.rulesPackVersion,
        rulesHash: index.pack.rulesHash,
        config: { generations, candidatesPerGen, trainN, holdoutN, evalN },
        rounds: out.rounds,
        frenchChampion: out.frenchChampion,
        alliedChampion: out.alliedChampion,
        benchmarks: benchmarks.map(({ results: _r, ...rest }) => rest),
      },
      null,
      2
    ) + "\n",
    "utf-8"
  );

  const roundRows = out.rounds
    .map(
      (r) =>
        `| ${r.generation} | ${r.side} | \`${r.bestCandidateId}\` | ` +
        `${pct(r.incumbentWinRate)} → ${pct(r.candidateWinRate)} | ` +
        `${r.incumbentMeanNetVp.toFixed(1)} → ${r.candidateMeanNetVp.toFixed(1)} | ` +
        `b=${r.mcnemarB}, c=${r.mcnemarC} (p=${r.mcnemarP.toFixed(3)}) | ${r.promoted ? "**PROMOTED**" : "rejected"} |`
    )
    .join("\n");

  const benchRows = benchmarks
    .map(
      (b) =>
        `| \`${b.frenchPolicyId}\` | \`${b.alliedPolicyId}\` | ${b.frenchWins}/${b.draws}/${b.alliedWins} | ` +
        `${pct(b.frenchWinRate.rate)} [${pct(b.frenchWinRate.low)}, ${pct(b.frenchWinRate.high)}] | ` +
        `${b.meanNetVp >= 0 ? "+" : ""}${b.meanNetVp.toFixed(1)} ± ${b.stdNetVp.toFixed(1)} | ` +
        `${b.meanPocketedAlliedCs.toFixed(1)} / ${b.meanWestBankAlliedInfCs.toFixed(1)} |`
    )
    .join("\n");

  const md = `# ${phaseTitle}

**Rules Pack:** \`${index.pack.rulesPackVersion}\` (hash \`${index.pack.rulesHash.slice(0, 16)}…\`) · \`morningFogHold = true\`  
**Experiment:** Upgraded chance-node expectimax to \`expectimax-v2\` with three principled operational evaluators — **Pratzen–Augezd LoC cordon pressure** (\`cordonWeight\`, plus Turn 6+ live pocket checks and 3-anchor cordon spreading across \`1520\` / \`1423\` / \`1426\`), **Goldbach bridgehead defense discipline** (\`bridgeDefenseWeight\`, anchoring both Telnitz \`0427\` and Sokolnitz \`0724\`/\`0723\`), and **parent cohesion brinkmanship** (\`cohesionProtectWeight\`) — then evolved French and Allied 13-weight policies in parallel against the frozen archive on \`${index.pack.rulesPackVersion}\`.

## Parallel Evolution Ledger (${generations} generations · ${trainN} train / ${holdoutN} paired holdout seeds)

| Gen | Side | Best Candidate | Holdout Win Rate | Holdout Mean Net VP | Paired McNemar | Verdict |
|---:|---|---|---:|---:|---|---|
${roundRows}

## Apples-to-Apples Benchmark on Phase 00 Paired Seeds (n = ${evalN})

| French Policy | Allied Policy | F / D / A | French Win (95% Wilson) | Mean Net VP | Pocketed CS / W-Bank Inf CS |
|---|---|---:|---:|---:|---:|
${benchRows}

## Promoted Champions

- **French Champion:** \`${out.frenchChampion.id}\` (gen ${out.frenchChampion.generation}, archive size ${out.frenchArchive.length})
- **Allied Champion:** \`${out.alliedChampion.id}\` (gen ${out.alliedChampion.generation}, archive size ${out.alliedArchive.length})
- **Saved Replay:** [\`replays/champions-seed-1805.json\`](replays/champions-seed-1805.json) (seed 1805, outcome \`${sampleReplay.outcome}\`, ${sampleReplay.actions.length} actions — loadable directly in the Web UI!)
`;

  writeFileSync(path.join(outDir, "README.md"), md, "utf-8");
  console.log(`\nWrote ${path.join(outDir, "README.md")}, results.json, champions JSON, and replay!`);
}

main();
