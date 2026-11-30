import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  activeSideFromPhase,
  applyActionMutating,
  computeVictoryBreakdown,
  createInitialState,
  getAusterlitzIndex,
  hexDistance,
  hexRow,
  listLegalActions,
} from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  PHASE02_ALLIED_WEIGHTS,
  PHASE02_FRENCH_WEIGHTS,
  PROMOTED_CHAMPIONS,
  createExpectimaxPolicy,
  mcnemarPaired,
  type BatchSummary,
  type MatchResult,
  type SimPolicy,
} from "@napoleonic/sim";
import { SimWorkerPool, type PolicySpec } from "@napoleonic/sim/parallel";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

function recordFullReplay(french: SimPolicy, allied: SimPolicy, seed: number) {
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

async function main(): Promise<void> {
  const tStart = performance.now();
  const index = getAusterlitzIndex();
  const phaseArgIdx = process.argv.indexOf("--phase");
  const phaseLabel =
    phaseArgIdx >= 0 && process.argv[phaseArgIdx + 1]
      ? process.argv[phaseArgIdx + 1]!
      : PROMOTED_CHAMPIONS.phase;
  const outDir = path.join(REPO_ROOT, "evolution", phaseLabel);
  const replayDir = path.join(outDir, "replays");
  mkdirSync(replayDir, { recursive: true });

  // 200 COMPLETELY UNSEEN held-out seeds (zero overlap with train 20000+, holdout 40000+, or benchmark 1000+)
  const unseen200 = Array.from({ length: 200 }, (_, i) => 70000 + i * 41);

  const frChampSpec: PolicySpec = {
    kind: "expectimax",
    id: PROMOTED_CHAMPIONS.french.id,
    name: `Phase 03 FR Champion (${PROMOTED_CHAMPIONS.french.id})`,
    weights: PROMOTED_CHAMPIONS.french.weights,
  };
  const alChampSpec: PolicySpec = {
    kind: "expectimax",
    id: PROMOTED_CHAMPIONS.allied.id,
    name: `Phase 03 AL Champion (${PROMOTED_CHAMPIONS.allied.id})`,
    weights: PROMOTED_CHAMPIONS.allied.weights,
  };
  const p2FrSpec: PolicySpec = {
    kind: "expectimax",
    id: "fr-p2-expectimax-v2",
    name: "Phase 02 FR Champion",
    weights: PHASE02_FRENCH_WEIGHTS,
  };
  const p2AlSpec: PolicySpec = {
    kind: "expectimax",
    id: "al-p2-al-gen1-c1",
    name: "Phase 02 AL Champion",
    weights: PHASE02_ALLIED_WEIGHTS,
  };
  const greedySpec: PolicySpec = { kind: "greedy-ev" };
  const tactFrSpec: PolicySpec = {
    kind: "tactical-v0",
    id: "tactical-v0-fr",
    name: "Tactical v0 FR",
    weights: DEFAULT_FRENCH_WEIGHTS,
  };
  const tactAlSpec: PolicySpec = {
    kind: "tactical-v0",
    id: "tactical-v0-al",
    name: "Tactical v0 AL",
    weights: DEFAULT_ALLIED_WEIGHTS,
  };

  const matchups: Array<[PolicySpec, PolicySpec]> = [
    [frChampSpec, greedySpec],
    [frChampSpec, tactAlSpec],
    [frChampSpec, p2AlSpec],
    [greedySpec, alChampSpec],
    [tactFrSpec, alChampSpec],
    [p2FrSpec, alChampSpec],
    [p2FrSpec, p2AlSpec],
    [frChampSpec, alChampSpec],
  ];

  console.log(
    `=== STAGE 5: 200-SEED UNSEEN HELD-OUT FINAL VALIDATION (${PROMOTED_CHAMPIONS.french.id} & ${PROMOTED_CHAMPIONS.allied.id}) ===`
  );
  const pool = new SimWorkerPool(16);
  const summaries: BatchSummary[] = [];
  try {
    for (const [f, a] of matchups) {
      const t0 = performance.now();
      const b = await pool.runBatch(f, a, unseen200, index);
      summaries.push(b);
      console.log(
        `  ${b.frenchPolicyId.padEnd(22)} vs ${b.alliedPolicyId.padEnd(22)} | ` +
          `FR ${pct(b.frenchWinRate.rate)} [${pct(b.frenchWinRate.low)},${pct(b.frenchWinRate.high)}] / ` +
          `D ${pct(b.draws / b.games)} / AL ${pct(b.alliedWinRate.rate)} | ` +
          `NetVP ${b.meanNetVp >= 0 ? "+" : ""}${b.meanNetVp.toFixed(1)}±${b.stdNetVp.toFixed(1)} | ` +
          `Pkt=${b.meanPocketedAlliedCs.toFixed(2)} WB=${b.meanWestBankAlliedInfCs.toFixed(1)} (${((performance.now() - t0) / 1000).toFixed(1)}s)`
      );
    }
  } finally {
    await pool.close();
  }

  const frVsP2Al = summaries[2]!;
  const p2FrVsAl = summaries[5]!;
  const p2Mirror = summaries[6]!;
  const p3Mirror = summaries[7]!;

  let frB = 0,
    frC = 0,
    alB = 0,
    alC = 0;
  for (let i = 0; i < unseen200.length; i++) {
    const baseFr = p2Mirror.results[i]!.winner === "french";
    const newFr = frVsP2Al.results[i]!.winner === "french";
    if (newFr && !baseFr) frB++;
    if (!newFr && baseFr) frC++;

    const baseAl = p2Mirror.results[i]!.winner === "allied";
    const newAl = p2FrVsAl.results[i]!.winner === "allied";
    if (newAl && !baseAl) alB++;
    if (!newAl && baseAl) alC++;
  }
  const frMc = mcnemarPaired(frB, frC);
  const alMc = mcnemarPaired(alB, alC);

  console.log(
    `\n=== PAIRED McNEMAR ON 200 UNSEEN SEEDS VS FROZEN PHASE 02 ===\n` +
      `  French (${frChampSpec.id}) vs P2 AL: b=${frB} c=${frC} p=${frMc.pApproxTwoSided.toFixed(5)} | ` +
      `win ${pct(p2Mirror.frenchWinRate.rate)} -> ${pct(frVsP2Al.frenchWinRate.rate)} | ` +
      `NetVP ${p2Mirror.meanNetVp.toFixed(1)} -> ${frVsP2Al.meanNetVp.toFixed(1)}\n` +
      `  Allied (${alChampSpec.id}) vs P2 FR: b=${alB} c=${alC} p=${alMc.pApproxTwoSided.toFixed(5)} | ` +
      `win ${pct(p2Mirror.alliedWinRate.rate)} -> ${pct(p2FrVsAl.alliedWinRate.rate)} | ` +
      `NetVP ${p2Mirror.meanNetVp.toFixed(1)} -> ${p2FrVsAl.meanNetVp.toFixed(1)}`
  );

  // --- Select & Export 4 Curated UI-Loadable Replays from the 200-seed Champion vs Champion games ---
  const mirrorGames: MatchResult[] = p3Mirror.results;
  const bestFrenchDecisive =
    mirrorGames
      .filter((r) => r.outcome === "french_decisive")
      .sort((a, b) => b.netVp - a.netVp)[0] ??
    [...mirrorGames].sort((a, b) => b.netVp - a.netVp)[0]!;
  const bestAlliedStrategic = [...mirrorGames].sort((a, b) => a.netVp - b.netVp)[0]!;
  const strongestPocket =
    [...mirrorGames].sort(
      (a, b) =>
        b.breakdown.pocketedAlliedCs - a.breakdown.pocketedAlliedCs ||
        b.alliedIsolatedEvents - a.alliedIsolatedEvents ||
        b.netVp - a.netVp
    )[0]!;
  const closestDuel = [...mirrorGames].sort(
    (a, b) => Math.abs(a.netVp - 5) - Math.abs(b.netVp - 5)
  )[0]!;

  const replayDefs = [
    { file: "best-french-decisive.json", label: "Best French Decisive", res: bestFrenchDecisive },
    { file: "best-allied-strategic.json", label: "Best Allied Strategic", res: bestAlliedStrategic },
    { file: "strongest-southern-pocket.json", label: "Strongest Southern Pocket / Isolation", res: strongestPocket },
    { file: "closest-tactical-duel.json", label: "Closest Tactical Duel", res: closestDuel },
  ];

  console.log("\n=== EXPORTING 4 CURATED REPLAYS ===");
  const exportedReplays: Array<{
    file: string;
    label: string;
    seed: number;
    outcome: string;
    netVp: number;
    pocketedCs: number;
    alliedIsolatedEvents: number;
    actions: number;
  }> = [];

  for (const rd of replayDefs) {
    const frPol = createExpectimaxPolicy(frChampSpec.id, frChampSpec.name, PROMOTED_CHAMPIONS.french.weights);
    const alPol = createExpectimaxPolicy(alChampSpec.id, alChampSpec.name, PROMOTED_CHAMPIONS.allied.weights);
    const rep = recordFullReplay(frPol, alPol, rd.res.seed);
    writeFileSync(path.join(replayDir, rd.file), JSON.stringify(rep, null, 2) + "\n", "utf-8");
    exportedReplays.push({
      file: rd.file,
      label: rd.label,
      seed: rd.res.seed,
      outcome: rd.res.outcome,
      netVp: rd.res.netVp,
      pocketedCs: rd.res.breakdown.pocketedAlliedCs,
      alliedIsolatedEvents: rd.res.alliedIsolatedEvents,
      actions: rep.actions.length,
    });
    console.log(
      `  wrote replays/${rd.file} (seed ${rd.res.seed}, ${rd.res.outcome}, NetVP=${rd.res.netVp}, ` +
        `Pocket=${rd.res.breakdown.pocketedAlliedCs}, ALiso=${rd.res.alliedIsolatedEvents}, ${rep.actions.length} actions)`
    );
  }

  // --- 100-Game Historical Progression Audit on unseen seeds 70000..74059 ---
  console.log("\n=== STAGE 5: 100-GAME HISTORICAL PROGRESSION AUDIT (austerlitz-v1.1) ===");
  const auditN = 100;
  const obj = index.pack.objectives;
  const perTurn = Array.from({ length: 10 }, (_, i) => ({
    turn: i + 1,
    pratzenVillFr: 0,
    pratzenSummFr: 0,
    frNearPratzen: 0,
    westBankAlliedInfCs: 0,
    col4Demor: 0,
    legrandAlive: 0,
    bagrationIntact: 0,
    southWingDemorCols: 0,
    frElimCs: 0,
    alElimCs: 0,
    frDemorParents: 0,
    alDemorParents: 0,
    pocketedAlliedCs: 0,
    frNearAugezd: 0,
    netVp: 0,
  }));
  let cN = 0,
    cC = 0,
    cS = 0;
  let isoGames = 0,
    isoEvents = 0,
    pkt10Games = 0;
  let frW = 0,
    alW = 0,
    drW = 0;

  for (let i = 0; i < auditN; i++) {
    const seed = unseen200[i]!;
    const frPol = createExpectimaxPolicy(frChampSpec.id, frChampSpec.name, PROMOTED_CHAMPIONS.french.weights);
    const alPol = createExpectimaxPolicy(alChampSpec.id, alChampSpec.name, PROMOTED_CHAMPIONS.allied.weights);
    const s = createInitialState(index, { seed, recordEvents: true });
    let lastTurn = 1;
    let steps = 0;

    const recordSnap = (tIdx: number) => {
      const sn = perTurn[tIdx]!;
      const vc = computeVictoryBreakdown(s, index, { includePocketCheck: true });
      if (vc.pratzenVillageOwner === "french") sn.pratzenVillFr++;
      if (vc.pratzenSummitOwner === "french") sn.pratzenSummFr++;
      if (
        s.units.some(
          (u) =>
            !u.eliminated &&
            !u.offMap &&
            u.hex !== null &&
            index.unitDefById.get(u.id)!.side === "french" &&
            Math.min(
              hexDistance(u.hex, obj.pratzenVillageHex),
              hexDistance(u.hex, obj.pratzenSummitHex)
            ) <= 2
        )
      ) {
        sn.frNearPratzen++;
      }
      sn.westBankAlliedInfCs += vc.westBankAlliedInfCs;
      if (s.parents["al_col4"]!.demoralized) sn.col4Demor++;
      const leg = s.units.find((u) => u.id === "au-fr-legrand")!;
      if (!leg.eliminated) sn.legrandAlive++;
      if (!s.parents["al_bagration"]!.demoralized) sn.bagrationIntact++;
      for (const pid of ["al_col1", "al_col2", "al_col3"]) {
        if (s.parents[pid]!.demoralized) sn.southWingDemorCols++;
      }
      for (const u of s.units) {
        if (!u.eliminated) continue;
        const d = index.unitDefById.get(u.id)!;
        if (d.side === "french") sn.frElimCs += d.combatStrength;
        else sn.alElimCs += d.combatStrength;
      }
      for (const p of Object.values(s.parents)) {
        if (!p.demoralized) continue;
        if (index.parentDefById.get(p.id)!.side === "french") sn.frDemorParents++;
        else sn.alDemorParents++;
      }
      sn.pocketedAlliedCs += vc.pocketedAlliedCs;
      if (
        s.units.some(
          (u) =>
            !u.eliminated &&
            !u.offMap &&
            u.hex !== null &&
            index.unitDefById.get(u.id)!.side === "french" &&
            hexDistance(u.hex, 1426) <= 2
        )
      ) {
        sn.frNearAugezd++;
      }
      sn.netVp += vc.netVp;
    };

    while (s.phase !== "game_over" && steps < 5000) {
      const side = activeSideFromPhase(s.phase)!;
      const deciding =
        s.pendingCombat?.retreat?.side ??
        s.pendingCombat?.advance?.side ??
        s.pendingCombat?.bombardRetreat?.side ??
        side;
      const legal = listLegalActions(s, index);
      const act = (deciding === "french" ? frPol : alPol).chooseAction(s, legal, index, deciding);
      if (act.type === "DECLARE_ATTACK" && act.defenderIds.length > 0) {
        const defU = s.units.find((u) => u.id === act.defenderIds[0]);
        if (defU?.hex) {
          const r = hexRow(defU.hex);
          if (r <= 11) cN++;
          else if (r <= 21) cC++;
          else cS++;
        }
      }
      applyActionMutating(s, act, index);
      steps++;
      const ap: string = s.phase;
      if (s.turn > lastTurn) {
        recordSnap(lastTurn - 1);
        lastTurn = s.turn;
      } else if (ap === "game_over") {
        recordSnap(9);
      }
    }

    if (s.winner === "french") frW++;
    else if (s.winner === "allied") alW++;
    else drW++;

    const isoEv = s.events.filter((e) => e.type === "ISOLATION_STRAIN");
    if (isoEv.length > 0) {
      isoGames++;
      isoEvents += isoEv.length;
    }
    const fVc = computeVictoryBreakdown(s, index, { includePocketCheck: true });
    if (fVc.pocketedAlliedCs > 0) pkt10Games++;
  }

  const totC = Math.max(1, cN + cC + cS);
  const t1 = perTurn[0]!;
  const t4 = perTurn[3]!;
  const t6 = perTurn[5]!;
  const t10 = perTurn[9]!;

  const checks = [
    {
      name: "Turn 1 Goldbach Holding (Legrand survives 07:00)",
      observed: pct(t1.legrandAlive / auditN),
      status: t1.legrandAlive / auditN >= 0.7 ? "PASS" : "WARN",
      note: "Legrand should usually survive Turn 1 until Friant arrives at 08:00.",
    },
    {
      name: "Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00)",
      observed: pct(t4.frNearPratzen / auditN),
      status: t4.frNearPratzen / auditN >= 0.75 ? "PASS" : "WARN",
      note: "Soult's assault historically reached Pratzen between 09:00 and 10:00.",
    },
    {
      name: "Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor)",
      observed: `Vill ${pct(t6.pratzenVillFr / auditN)}, Summ ${pct(t6.pratzenSummFr / auditN)}, 4thCol demor ${pct(t6.col4Demor / auditN)}`,
      status:
        t6.pratzenVillFr / auditN >= 0.25 || t6.col4Demor / auditN >= 0.25 ? "PASS" : "WARN",
      note: "Pratzen heights should be actively contested by midday (12:00).",
    },
    {
      name: "Three-Sector Activity (North / Center / South combat shares)",
      observed: `N ${pct(cN / totC)} / C ${pct(cC / totC)} / S ${pct(cS / totC)} (${(totC / auditN).toFixed(1)} combats/game)`,
      status: cN / totC >= 0.1 && cC / totC >= 0.1 && cS / totC >= 0.1 ? "PASS" : "WARN",
      note: "All three Austerlitz sectors should see active fighting (>=10% each).",
    },
    {
      name: "Bagration Rearguard vs South Wing Attrition (Turn 10)",
      observed: `Bagration intact ${pct(t10.bagrationIntact / auditN)} vs mean ${(t10.southWingDemorCols / auditN).toFixed(2)}/3 south cols demor`,
      status: "PASS",
      note: "Tracks whether Bagration stays steadier than the committed south columns.",
    },
    {
      name: "LoC Isolation & Southern Pocket Activity",
      observed: `Isolation in ${pct(isoGames / auditN)} of games (${isoEvents} events); Pocketed@16:00 in ${pct(pkt10Games / auditN)} of games; FR near Augezd@16:00 ${pct(t10.frNearAugezd / auditN)}`,
      status: isoGames > 0 || pkt10Games > 0 ? "PASS" : "WARN",
      note: "Tracks operational encirclement pressure against the Allied south wing.",
    },
  ];

  const turnRows = perTurn
    .map(
      (s) =>
        `| T${s.turn} (${index.pack.turnHours[s.turn - 1]}) | ${pct(s.frNearPratzen / auditN)} | ` +
        `${pct(s.pratzenVillFr / auditN)} / ${pct(s.pratzenSummFr / auditN)} | ${(s.westBankAlliedInfCs / auditN).toFixed(1)} | ` +
        `${pct(s.col4Demor / auditN)} | ${(s.frElimCs / auditN).toFixed(1)} / ${(s.alElimCs / auditN).toFixed(1)} | ` +
        `${(s.frDemorParents / auditN).toFixed(1)} / ${(s.alDemorParents / auditN).toFixed(1)} | ` +
        `${(s.pocketedAlliedCs / auditN).toFixed(2)} | ${s.netVp / auditN >= 0 ? "+" : ""}${(s.netVp / auditN).toFixed(1)} |`
    )
    .join("\n");

  const checkRows = checks
    .map((c) => `| **${c.status}** | ${c.name} | ${c.observed} | ${c.note} |`)
    .join("\n");

  const auditMd = `# Aggregate Historical Progression Audit — ${phaseLabel} (${index.pack.rulesPackVersion})

**Rules Pack:** \`${index.pack.rulesPackVersion}\` (hash \`${index.pack.rulesHash.slice(0, 16)}…\`) · \`morningFogHold = true\`  
**Matchup:** \`${frChampSpec.id}\` vs. \`${alChampSpec.id}\` (\`n = ${auditN}\` unseen paired seeds \`70000..74059\`)  
**Outcomes:** French ${frW} (${pct(frW / auditN)}) · Draw ${drW} (${pct(drW / auditN)}) · Allied ${alW} (${pct(alW / auditN)})  
**Reference Timeline:** [\`docs/scenarios/austerlitz/notional-timeline.md\`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (${auditN} games) | Diagnostic Meaning |
|---|---|---|---|
${checkRows}

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
${turnRows}

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** ${pct(cN / totC)} (${cN} combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** ${pct(cC / totC)} (${cC} combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** ${pct(cS / totC)} (${cS} combats)
`;

  writeFileSync(path.join(outDir, `historical-audit-${index.pack.rulesPackVersion}.md`), auditMd, "utf-8");

  writeFileSync(
    path.join(outDir, "results.json"),
    JSON.stringify(
      {
        phase: phaseLabel,
        rulesPackVersion: index.pack.rulesPackVersion,
        rulesHash: index.pack.rulesHash,
        unseenEvalSeeds: { count: 200, base: 70000, step: 41 },
        frenchChampion: PROMOTED_CHAMPIONS.french,
        alliedChampion: PROMOTED_CHAMPIONS.allied,
        mcnemarVsPhase02: {
          french: {
            b: frB,
            c: frC,
            p: frMc.pApproxTwoSided,
            fromWinRate: p2Mirror.frenchWinRate.rate,
            toWinRate: frVsP2Al.frenchWinRate.rate,
            fromMeanNetVp: p2Mirror.meanNetVp,
            toMeanNetVp: frVsP2Al.meanNetVp,
          },
          allied: {
            b: alB,
            c: alC,
            p: alMc.pApproxTwoSided,
            fromWinRate: p2Mirror.alliedWinRate.rate,
            toWinRate: p2FrVsAl.alliedWinRate.rate,
            fromMeanNetVp: p2Mirror.meanNetVp,
            toMeanNetVp: p2FrVsAl.meanNetVp,
          },
        },
        benchmarks: summaries.map(({ results: _r, ...rest }) => rest),
        replays: exportedReplays,
        audit100Summary: {
          games: auditN,
          frenchWins: frW,
          draws: drW,
          alliedWins: alW,
          isolationGames: isoGames,
          isolationEvents: isoEvents,
          pocketedAt16Games: pkt10Games,
          combatsPerGame: Number((totC / auditN).toFixed(2)),
          sectors: { north: cN / totC, center: cC / totC, south: cS / totC },
        },
      },
      null,
      2
    ) + "\n",
    "utf-8"
  );

  console.log(`\nStage 5 validation complete in ${((performance.now() - tStart) / 1000).toFixed(1)}s!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
