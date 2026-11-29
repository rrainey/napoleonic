import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAusterlitzIndex } from "@napoleonic/engine";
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

function main(): void {
  const generations = parseArg("--generations", 3);
  const candidatesPerGen = parseArg("--candidates", 4);
  const trainN = parseArg("--train", 8);
  const holdoutN = parseArg("--holdout", 12);
  const phaseLabel =
    process.argv.includes("--phase") && process.argv[process.argv.indexOf("--phase") + 1]
      ? process.argv[process.argv.indexOf("--phase") + 1]!
      : "phase-01-parallel-archive";

  const index = getAusterlitzIndex();
  const trainSeeds = Array.from({ length: trainN }, (_, i) => 5000 + i * 31);
  const holdoutSeeds = Array.from({ length: holdoutN }, (_, i) => 9000 + i * 37);

  console.log(
    `Starting parallel French/Allied RSI (${phaseLabel}) on ${index.pack.rulesPackVersion} (${index.pack.rulesHash.slice(0, 12)})`
  );
  const out = runParallelEvolution(index, {
    generations,
    candidatesPerGen,
    trainSeeds,
    holdoutSeeds,
    mutationScale: 0.3,
    rngSeed: 20261202,
  });

  for (const r of out.rounds) {
    console.log(
      `  Gen ${r.generation} [${r.side.padEnd(6)}] ${r.bestCandidateId} vs ${r.incumbentId} | ` +
        `win ${(r.candidateWinRate * 100).toFixed(1)}% vs ${(r.incumbentWinRate * 100).toFixed(1)}% | ` +
        `NetVP ${r.candidateMeanNetVp.toFixed(1)} vs ${r.incumbentMeanNetVp.toFixed(1)} | ` +
        `McNemar b=${r.mcnemarB} c=${r.mcnemarC} p=${r.mcnemarP.toFixed(3)} -> ${r.promoted ? "PROMOTED" : "rejected"}`
    );
  }

  const outDir = path.join(REPO_ROOT, "evolution", phaseLabel);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    path.join(outDir, "results.json"),
    JSON.stringify(
      {
        phase: phaseLabel,
        rulesPackVersion: index.pack.rulesPackVersion,
        rulesHash: index.pack.rulesHash,
        config: { generations, candidatesPerGen, trainN, holdoutN },
        ...out,
      },
      null,
      2
    ) + "\n",
    "utf-8"
  );

  const tableRows = out.rounds
    .map(
      (r) =>
        `| ${r.generation} | ${r.side} | \`${r.bestCandidateId}\` | ` +
        `${(r.incumbentWinRate * 100).toFixed(1)}% → ${(r.candidateWinRate * 100).toFixed(1)}% | ` +
        `${r.incumbentMeanNetVp.toFixed(1)} → ${r.candidateMeanNetVp.toFixed(1)} | ` +
        `b=${r.mcnemarB}, c=${r.mcnemarC} (p=${r.mcnemarP.toFixed(3)}) | ${r.promoted ? "**PROMOTED**" : "rejected"} |`
    )
    .join("\n");

  const md = `# ${phaseLabel} — Parallel French & Allied Archive Evolution

**Rules Pack:** \`${index.pack.rulesPackVersion}\` (hash \`${index.pack.rulesHash.slice(0, 16)}…\`)  
**Setup:** ${generations} generations × ${candidatesPerGen} candidates/side · ${trainN} train seeds · ${holdoutN} paired holdout seeds

## Round Ledger

| Gen | Side | Best Candidate | Holdout Win Rate | Holdout Mean Net VP | Paired McNemar | Verdict |
|---:|---|---|---:|---:|---|---|
${tableRows}

## Sitting Champions

- **French:** \`${out.frenchChampion.id}\` (gen ${out.frenchChampion.generation}, archive size ${out.frenchArchive.length})
- **Allied:** \`${out.alliedChampion.id}\` (gen ${out.alliedChampion.generation}, archive size ${out.alliedArchive.length})
`;
  writeFileSync(path.join(outDir, "README.md"), md, "utf-8");
  console.log(`Wrote ${path.join(outDir, "README.md")}`);
}

main();
