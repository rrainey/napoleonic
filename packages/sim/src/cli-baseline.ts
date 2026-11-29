import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAusterlitzIndex } from "@napoleonic/engine";
import { createGreedyEvPolicy } from "./policies/greedy-ev";
import { createRandomLegalPolicy } from "./policies/random-legal";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  createTacticalPolicy,
} from "./policies/tactical-v0";
import { runBatch } from "./runner";
import type { BatchSummary, SimPolicy } from "./types";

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

function main(): void {
  const n = parseArg("--games", 40);
  const index = getAusterlitzIndex();
  const seeds = Array.from({ length: n }, (_, i) => 1000 + i * 17);

  const roster: Array<{ id: string; label: string; french: () => SimPolicy; allied: () => SimPolicy }> = [
    {
      id: "random-legal",
      label: "Random Legal",
      french: () => createRandomLegalPolicy(701),
      allied: () => createRandomLegalPolicy(907),
    },
    {
      id: "greedy-ev",
      label: "Greedy EV",
      french: () => createGreedyEvPolicy(),
      allied: () => createGreedyEvPolicy(),
    },
    {
      id: "tactical-v0",
      label: "Tactical v0",
      french: () => createTacticalPolicy("tactical-v0-fr", "Tactical v0 (French)", DEFAULT_FRENCH_WEIGHTS),
      allied: () => createTacticalPolicy("tactical-v0-al", "Tactical v0 (Allied)", DEFAULT_ALLIED_WEIGHTS),
    },
  ];

  const summaries: BatchSummary[] = [];
  console.log(
    `Running Phase 00 Baseline Matrix on ${index.pack.rulesPackVersion} (${index.pack.rulesHash.slice(0, 12)}) — ${n} paired seeds/cell`
  );

  for (const fr of roster) {
    for (const al of roster) {
      const summary = runBatch(fr.french, al.allied, seeds, index);
      summaries.push(summary);
      console.log(
        `  FR=${fr.id.padEnd(12)} vs AL=${al.id.padEnd(12)} | ` +
          `FR ${pct(summary.frenchWinRate.rate)} / Draw ${pct(summary.draws / n)} / AL ${pct(summary.alliedWinRate.rate)} | ` +
          `NetVP ${summary.meanNetVp.toFixed(1)}±${summary.stdNetVp.toFixed(1)} | ` +
          `Demor F=${summary.meanFrenchDemorParents.toFixed(1)} A=${summary.meanAlliedDemorParents.toFixed(1)} | ` +
          `Pocket=${summary.meanPocketedAlliedCs.toFixed(1)} WBank=${summary.meanWestBankAlliedInfCs.toFixed(1)} | ` +
          `${summary.meanWallMs.toFixed(0)}ms/g`
      );
    }
  }

  const outDir = path.join(REPO_ROOT, "evolution", "phase-00-baseline");
  mkdirSync(outDir, { recursive: true });

  const compact = summaries.map(({ results: _r, ...rest }) => rest);
  writeFileSync(
    path.join(outDir, "results.json"),
    JSON.stringify(
      {
        phase: "phase-00-baseline",
        rulesPackVersion: index.pack.rulesPackVersion,
        rulesHash: index.pack.rulesHash,
        gamesPerCell: n,
        seeds,
        generatedAt: new Date().toISOString(),
        matchups: compact,
      },
      null,
      2
    ) + "\n",
    "utf-8"
  );

  const rows = compact
    .map(
      (m) =>
        `| \`${m.frenchPolicyId}\` | \`${m.alliedPolicyId}\` | ${m.frenchWins}/${m.draws}/${m.alliedWins} | ` +
        `${pct(m.frenchWinRate.rate)} [${pct(m.frenchWinRate.low)}, ${pct(m.frenchWinRate.high)}] | ` +
        `${m.meanNetVp >= 0 ? "+" : ""}${m.meanNetVp.toFixed(1)} ± ${m.stdNetVp.toFixed(1)} | ` +
        `${m.meanFrenchDemorParents.toFixed(1)} / ${m.meanAlliedDemorParents.toFixed(1)} | ` +
        `${m.meanPocketedAlliedCs.toFixed(1)} / ${m.meanWestBankAlliedInfCs.toFixed(1)} |`
    )
    .join("\n");

  const md = `# Phase 00 — Baseline Players & Balance Verification

**Rules Pack:** \`${index.pack.rulesPackVersion}\` (hash \`${index.pack.rulesHash.slice(0, 16)}…\`)  
**Sample Size:** ${n} paired seeds per matchup (${n * compact.length} total games)

## Purpose

Establish three transparent, non-RSI baseline agents backed strictly by \`@napoleonic/engine\` and verify that the Austerlitz v1.0 mechanics (400 m/hex scale, uphill movement/combat shifts, Crest range-3 artillery, Formation Cohesion, LoC isolation, and Campaign Victory Points) produce genuine two-sided strategic play before starting parallel RSI evolution.

## Baseline Roster

1. **\`random-legal\`** — Deterministic random legal actions (always enters reinforcements on time). Sanity floor.
2. **\`greedy-ev\`** — 1-ply CRT expected-loss combat picker + simple nearest-objective movement.
3. **\`tactical-v0\`** — Hand-authored sector-aware heuristic (\`tactical-v0-fr\` / \`tactical-v0-al\`) using Pratzen, Goldbach west-bank, Santon/Blasowitz objectives, crest artillery positioning, and parent cohesion awareness. Serves as the initial incumbent for Phase 01 parallel RSI.

## Paired-Seed Cross-Play Matrix

| French Policy | Allied Policy | F / D / A | French Win (95% Wilson) | Mean Net VP | Demor Parents (F / A) | Pocketed CS / W-Bank Inf CS |
|---|---|---:|---:|---:|---:|---:|
${rows}

## Next Step (Phase 01)

Seed the frozen opponent archive with \`random-legal\`, \`greedy-ev\`, and \`tactical-v0\`, then evolve parallel French and Allied tactical/search policies via \`npm run rsi:run\` against paired holdout seeds.
`;

  writeFileSync(path.join(outDir, "README.md"), md, "utf-8");
  console.log(`Wrote ${path.join(outDir, "README.md")} and results.json`);
}

main();
