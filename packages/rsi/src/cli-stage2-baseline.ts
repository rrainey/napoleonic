import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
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
  DEFAULT_SEARCH_ALLIED_WEIGHTS,
  DEFAULT_SEARCH_FRENCH_WEIGHTS,
  PHASE02_ALLIED_WEIGHTS,
  PHASE02_FRENCH_WEIGHTS,
  createExpectimaxPolicy,
  mcnemarPaired,
} from "@napoleonic/sim";
import { SimWorkerPool, type PolicySpec } from "@napoleonic/sim/parallel";

function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

async function main() {
  const index = getAusterlitzIndex();
  const seeds100 = Array.from({ length: 100 }, (_, i) => 1000 + i * 17);
  const pool = new SimWorkerPool(16);

  const v3Fr: PolicySpec = { kind: "expectimax", id: "fr-expectimax-v3", name: "FR v3", weights: DEFAULT_SEARCH_FRENCH_WEIGHTS };
  const v3Al: PolicySpec = { kind: "expectimax", id: "al-expectimax-v3", name: "AL v3", weights: DEFAULT_SEARCH_ALLIED_WEIGHTS };
  const p2Fr: PolicySpec = { kind: "expectimax", id: "fr-p2-expectimax-v2", name: "P2 FR", weights: PHASE02_FRENCH_WEIGHTS };
  const p2Al: PolicySpec = { kind: "expectimax", id: "al-p2-al-gen1-c1", name: "P2 AL", weights: PHASE02_ALLIED_WEIGHTS };
  const greedy: PolicySpec = { kind: "greedy-ev" };
  const tactFr: PolicySpec = { kind: "tactical-v0", id: "tactical-v0-fr", name: "Tact FR", weights: DEFAULT_FRENCH_WEIGHTS };
  const tactAl: PolicySpec = { kind: "tactical-v0", id: "tactical-v0-al", name: "Tact AL", weights: DEFAULT_ALLIED_WEIGHTS };

  const pairs: Array<[PolicySpec, PolicySpec]> = [
    [v3Fr, greedy],
    [v3Fr, tactAl],
    [v3Fr, p2Al],
    [greedy, v3Al],
    [tactFr, v3Al],
    [p2Fr, v3Al],
    [v3Fr, v3Al],
    [p2Fr, p2Al],
  ];

  console.log("=== STAGE 2: 100-SEED PARALLEL DIAGNOSTIC BENCHMARK (expectimax-v3 vs Phase 00 & Frozen Phase 02) ===");
  const summaries = [];
  for (const [f, a] of pairs) {
    const t0 = performance.now();
    const b = await pool.runBatch(f, a, seeds100, index);
    summaries.push(b);
    console.log(
      `  ${b.frenchPolicyId.padEnd(20)} vs ${b.alliedPolicyId.padEnd(20)} | ` +
        `FR ${pct(b.frenchWinRate.rate)} / D ${pct(b.draws / b.games)} / AL ${pct(b.alliedWinRate.rate)} | ` +
        `NetVP ${b.meanNetVp >= 0 ? "+" : ""}${b.meanNetVp.toFixed(1)}±${b.stdNetVp.toFixed(1)} | ` +
        `FRd=${b.meanFrenchDemorParents.toFixed(1)} ALd=${b.meanAlliedDemorParents.toFixed(1)} ` +
        `Pkt=${b.meanPocketedAlliedCs.toFixed(1)} WB=${b.meanWestBankAlliedInfCs.toFixed(1)} (${((performance.now() - t0) / 1000).toFixed(1)}s)`
    );
  }
  await pool.close();

  const frVsP2Al = summaries[2]!;
  const p2FrVsAl = summaries[5]!;
  const p2Mirror = summaries[7]!;
  let frB = 0, frC = 0, alB = 0, alC = 0;
  for (let i = 0; i < 100; i++) {
    const baseFr = p2Mirror.results[i]!.winner === "french";
    const newFr = frVsP2Al.results[i]!.winner === "french";
    if (newFr && !baseFr) frB++;
    if (!newFr && baseFr) frC++;
    const baseAl = p2Mirror.results[i]!.winner === "allied";
    const newAl = p2FrVsAl.results[i]!.winner === "allied";
    if (newAl && !baseAl) alB++;
    if (!newAl && baseAl) alC++;
  }
  console.log(
    `\nPaired McNemar vs Frozen Phase 02 (n=100):\n` +
      `  FR v3 vs P2 AL: b=${frB} c=${frC} p=${mcnemarPaired(frB, frC).pApproxTwoSided.toFixed(4)} | ` +
      `win ${pct(p2Mirror.frenchWinRate.rate)} -> ${pct(frVsP2Al.frenchWinRate.rate)} | ` +
      `NetVP ${p2Mirror.meanNetVp.toFixed(1)} -> ${frVsP2Al.meanNetVp.toFixed(1)}\n` +
      `  AL v3 vs P2 FR: b=${alB} c=${alC} p=${mcnemarPaired(alB, alC).pApproxTwoSided.toFixed(4)} | ` +
      `win ${pct(p2Mirror.alliedWinRate.rate)} -> ${pct(p2FrVsAl.alliedWinRate.rate)} | ` +
      `NetVP ${p2Mirror.meanNetVp.toFixed(1)} -> ${p2FrVsAl.meanNetVp.toFixed(1)}`
  );

  // 40-game Historical Progression Audit for default v3 vs v3
  console.log("\n=== STAGE 2: 40-GAME HISTORICAL PROGRESSION AUDIT (v3 vs v3) ===");
  const n = 40;
  const obj = index.pack.objectives;
  const snaps = Array.from({ length: 10 }, (_, i) => ({
    turn: i + 1, frNearPr: 0, prVill: 0, prSumm: 0, wBank: 0, col4D: 0, frElim: 0, alElim: 0, frDem: 0, alDem: 0, pkt: 0, vp: 0,
  }));
  let legrandT1 = 0, isoGames = 0, pkt10Games = 0, aug10 = 0;
  let cN = 0, cC = 0, cS = 0;

  for (let i = 0; i < n; i++) {
    const seed = 1000 + i * 17;
    const fr = createExpectimaxPolicy("fr-v3", "FR v3", DEFAULT_SEARCH_FRENCH_WEIGHTS);
    const al = createExpectimaxPolicy("al-v3", "AL v3", DEFAULT_SEARCH_ALLIED_WEIGHTS);
    const s = createInitialState(index, { seed, recordEvents: true });
    let lastTurn = 1;
    let steps = 0;
    const rec = (turnIdx: number) => {
      const sn = snaps[turnIdx]!;
      const vc = computeVictoryBreakdown(s, index, { includePocketCheck: true });
      if (vc.pratzenVillageOwner === "french") sn.prVill++;
      if (vc.pratzenSummitOwner === "french") sn.prSumm++;
      if (s.units.some((u) => !u.eliminated && !u.offMap && u.hex !== null && index.unitDefById.get(u.id)!.side === "french" && Math.min(hexDistance(u.hex, obj.pratzenVillageHex), hexDistance(u.hex, obj.pratzenSummitHex)) <= 2)) sn.frNearPr++;
      sn.wBank += vc.westBankAlliedInfCs;
      if (s.parents["al_col4"]!.demoralized) sn.col4D++;
      for (const u of s.units) {
        if (!u.eliminated) continue;
        const d = index.unitDefById.get(u.id)!;
        if (d.side === "french") sn.frElim += d.combatStrength;
        else sn.alElim += d.combatStrength;
      }
      for (const p of Object.values(s.parents)) {
        if (!p.demoralized) continue;
        if (index.parentDefById.get(p.id)!.side === "french") sn.frDem++;
        else sn.alDem++;
      }
      sn.pkt += vc.pocketedAlliedCs;
      sn.vp += vc.netVp;
      if (turnIdx === 0) {
        const leg = s.units.find((u) => u.id === "au-fr-legrand")!;
        if (!leg.eliminated) legrandT1++;
      }
      if (turnIdx === 9) {
        if (vc.pocketedAlliedCs > 0) pkt10Games++;
        if (s.units.some((u) => !u.eliminated && !u.offMap && u.hex !== null && index.unitDefById.get(u.id)!.side === "french" && hexDistance(u.hex, 1426) <= 2)) aug10++;
      }
    };

    while (s.phase !== "game_over" && steps < 5000) {
      const side = activeSideFromPhase(s.phase)!;
      const deciding = s.pendingCombat?.retreat?.side ?? s.pendingCombat?.advance?.side ?? s.pendingCombat?.bombardRetreat?.side ?? side;
      const legal = listLegalActions(s, index);
      const act = (deciding === "french" ? fr : al).chooseAction(s, legal, index, deciding);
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
        rec(lastTurn - 1);
        lastTurn = s.turn;
      } else if (ap === "game_over") {
        rec(9);
      }
    }
    if (s.events.some((e) => e.type === "ISOLATION_STRAIN")) isoGames++;
  }

  const totC = Math.max(1, cN + cC + cS);
  console.log(`Legrand T1 survival: ${pct(legrandT1 / n)} | Isolation: ${pct(isoGames / n)} | Pocket@16:00: ${pct(pkt10Games / n)} | FR near Augezd@16:00: ${pct(aug10 / n)}`);
  console.log(`Sectors: N ${pct(cN / totC)} / C ${pct(cC / totC)} / S ${pct(cS / totC)} (${(totC / n).toFixed(1)} combats/game)`);
  console.log("Turn | FR<=2Pr | PrV/PrS | WBank | 4ColD | Elim FR/AL | Dem FR/AL | Pkt | NetVP");
  for (const sn of snaps) {
    console.log(
      `T${String(sn.turn).padStart(2)}  | ${pct(sn.frNearPr / n).padStart(6)} | ${pct(sn.prVill / n).padStart(5)}/${pct(sn.prSumm / n).padStart(5)} | ` +
        `${(sn.wBank / n).toFixed(1).padStart(5)} | ${pct(sn.col4D / n).padStart(5)} | ` +
        `${(sn.frElim / n).toFixed(1).padStart(4)} / ${(sn.alElim / n).toFixed(1).padStart(4)} | ` +
        `${(sn.frDem / n).toFixed(1).padStart(3)} / ${(sn.alDem / n).toFixed(1).padStart(3)} | ` +
        `${(sn.pkt / n).toFixed(1).padStart(3)} | ${(sn.vp / n >= 0 ? "+" : "")}${(sn.vp / n).toFixed(1)}`
    );
  }

  const outDir = path.resolve("evolution/phase-03-threat-search-rsi");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    path.join(outDir, "stage2-baseline.json"),
    JSON.stringify({ benchmarks: summaries.map(({ results: _r, ...rest }) => rest), snaps, legrandT1, isoGames, pkt10Games, aug10 }, null, 2) + "\n",
    "utf-8"
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
