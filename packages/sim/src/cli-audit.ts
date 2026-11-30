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
  PROMOTED_CHAMPIONS,
  createPromotedAlliedChampion,
  createPromotedFrenchChampion,
  type SimPolicy,
} from "./index";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

interface TurnSnap {
  turn: number;
  pratzenVillFr: number;
  pratzenSummFr: number;
  frNearPratzen: number;
  westBankAlliedInfCs: number;
  col4Demor: number;
  legrandAlive: number;
  bagrationIntact: number;
  southWingDemorCols: number;
  frElimCs: number;
  alElimCs: number;
  frDemorParents: number;
  alDemorParents: number;
  pocketedAlliedCs: number;
  frNearAugezd: number;
  netVp: number;
}

function parseArg(flag: string, fallback: number): number {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    const val = Number(process.argv[idx + 1]);
    if (Number.isFinite(val) && val > 0) return Math.floor(val);
  }
  return fallback;
}

function pct(x: number): string {
  return `${(x * 100).toFixed(0)}%`;
}

function main(): void {
  const n = parseArg("--games", 20);
  const index = getAusterlitzIndex();
  const obj = index.pack.objectives;
  const seeds = Array.from({ length: n }, (_, i) => 1000 + i * 17);

  const perTurn: TurnSnap[] = Array.from({ length: 10 }, (_, i) => ({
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

  let combatsNorth = 0;
  let combatsCenter = 0;
  let combatsSouth = 0;
  let isolationTriggers = 0;
  let gamesWithIsolation = 0;
  let gamesWithPocketAt10 = 0;
  let frWins = 0;
  let draws = 0;
  let alWins = 0;

  console.log(
    `Running Aggregate Historical Progression Audit (${n} games) — ` +
      `${PROMOTED_CHAMPIONS.phase} Champions on ${index.pack.rulesPackVersion} (${index.pack.rulesHash.slice(0, 12)})`
  );

  for (const seed of seeds) {
    const fr: SimPolicy = createPromotedFrenchChampion();
    const al: SimPolicy = createPromotedAlliedChampion();
    const state = createInitialState(index, { seed, recordEvents: true });

    let lastRecordedTurn = 0;
    let gameHadIso = false;
    let steps = 0;

    const snapshotTurn = (t: number) => {
      const slot = perTurn[t - 1]!;
      const vc = computeVictoryBreakdown(state, index);
      if (vc.pratzenVillageOwner === "french") slot.pratzenVillFr++;
      if (vc.pratzenSummitOwner === "french") slot.pratzenSummFr++;
      const hasFrPratzen = state.units.some(
        (u) =>
          !u.eliminated &&
          !u.offMap &&
          u.hex !== null &&
          index.unitDefById.get(u.id)!.side === "french" &&
          (hexDistance(u.hex, obj.pratzenVillageHex) <= 2 ||
            hexDistance(u.hex, obj.pratzenSummitHex) <= 2)
      );
      if (hasFrPratzen) slot.frNearPratzen++;
      const hasFrAugezd = state.units.some(
        (u) =>
          !u.eliminated &&
          !u.offMap &&
          u.hex !== null &&
          index.unitDefById.get(u.id)!.side === "french" &&
          hexDistance(u.hex, 1426) <= 2
      );
      if (hasFrAugezd) slot.frNearAugezd++;

      slot.westBankAlliedInfCs += vc.westBankAlliedInfCs;
      if (state.parents["al_col4"]?.demoralized) slot.col4Demor++;
      const legrand = state.units.find((u) => u.id === "au-fr-legrand");
      if (legrand && !legrand.eliminated) slot.legrandAlive++;
      if (!state.parents["al_bagration"]?.demoralized) slot.bagrationIntact++;
      const swDemor = ["al_col1", "al_col2", "al_col3"].filter(
        (id) => state.parents[id]?.demoralized
      ).length;
      slot.southWingDemorCols += swDemor;

      let fElim = 0;
      let aElim = 0;
      for (const u of state.units) {
        if (!u.eliminated) continue;
        const d = index.unitDefById.get(u.id)!;
        if (d.side === "french") fElim += d.combatStrength;
        else aElim += d.combatStrength;
      }
      slot.frElimCs += fElim;
      slot.alElimCs += aElim;
      slot.frDemorParents += Object.values(state.parents).filter(
        (p) => index.parentDefById.get(p.id)!.side === "french" && p.demoralized
      ).length;
      slot.alDemorParents += Object.values(state.parents).filter(
        (p) => index.parentDefById.get(p.id)!.side === "allied" && p.demoralized
      ).length;
      slot.pocketedAlliedCs += vc.pocketedAlliedCs;
      slot.netVp += vc.netVp;
      if (t === 10 && vc.pocketedAlliedCs > 0) gamesWithPocketAt10++;
    };

    while (state.phase !== "game_over" && steps < 5000) {
      const prevTurn = state.turn;
      const prevPhase = state.phase;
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
      const act = (deciding === "french" ? fr : al).chooseAction(state, legal, index, deciding);

      // Classify combat sector by first defender's row before applying
      if (act.type === "DECLARE_ATTACK" && act.defenderIds.length > 0) {
        const du = state.units.find((u) => u.id === act.defenderIds[0]);
        if (du && du.hex !== null) {
          const r = hexRow(du.hex);
          if (r <= 11) combatsNorth++;
          else if (r <= 21) combatsCenter++;
          else combatsSouth++;
        }
      }

      applyActionMutating(state, act, index);
      steps++;

      // Record end-of-turn snapshot whenever Allied Combat finishes (turn increments or game ends)
      const afterPhase: string = state.phase;
      if (
        prevPhase === "allied_combat" &&
        (state.turn > prevTurn || afterPhase === "game_over") &&
        prevTurn > lastRecordedTurn
      ) {
        snapshotTurn(prevTurn);
        lastRecordedTurn = prevTurn;
      }
    }

    for (const ev of state.events) {
      if (ev.type === "ISOLATION_STRAIN") {
        isolationTriggers++;
        gameHadIso = true;
      }
    }
    if (gameHadIso) gamesWithIsolation++;
    if (state.winner === "french") frWins++;
    else if (state.winner === "allied") alWins++;
    else draws++;
  }

  const totalCombats = Math.max(1, combatsNorth + combatsCenter + combatsSouth);
  const northShare = combatsNorth / totalCombats;
  const centerShare = combatsCenter / totalCombats;
  const southShare = combatsSouth / totalCombats;

  const t1 = perTurn[0]!;
  const t4 = perTurn[3]!;
  const t6 = perTurn[5]!;
  const t10 = perTurn[9]!;

  // Automated disconnect checks
  const checks: Array<{ name: string; observed: string; status: "PASS" | "WARN" | "DISCONNECT"; note: string }> = [
    {
      name: "Turn 1 Goldbach Holding (Legrand survives 07:00)",
      observed: pct(t1.legrandAlive / n),
      status: t1.legrandAlive / n >= 0.6 ? "PASS" : "DISCONNECT",
      note: "Legrand should usually survive Turn 1 until Friant arrives at 08:00.",
    },
    {
      name: "Turn 4 Pratzen Reachability (FR within 2 hexes by 10:00)",
      observed: pct(t4.frNearPratzen / n),
      status: t4.frNearPratzen / n >= 0.5 ? "PASS" : t4.frNearPratzen / n >= 0.2 ? "WARN" : "DISCONNECT",
      note: "Soult's assault historically reached Pratzen between 09:00 and 10:00.",
    },
    {
      name: "Midday Pratzen Contestation (Turn 6 village/summit FR or 4th Col demor)",
      observed: `Vill ${pct(t6.pratzenVillFr / n)}, Summ ${pct(t6.pratzenSummFr / n)}, 4thCol demor ${pct(t6.col4Demor / n)}`,
      status:
        t6.pratzenVillFr / n >= 0.15 || t6.col4Demor / n >= 0.25 ? "PASS" : "WARN",
      note: "Pratzen heights should be actively contested by midday (12:00).",
    },
    {
      name: "Three-Sector Activity (North / Center / South combat shares)",
      observed: `N ${pct(northShare)} / C ${pct(centerShare)} / S ${pct(southShare)} (${(totalCombats / n).toFixed(1)} combats/game)`,
      status:
        northShare >= 0.1 && centerShare >= 0.1 && southShare >= 0.1
          ? "PASS"
          : "DISCONNECT",
      note: "All three Austerlitz sectors should see active fighting (>=10% each).",
    },
    {
      name: "Bagration Rearguard vs South Wing Attrition (Turn 10)",
      observed: `Bagration intact ${pct(t10.bagrationIntact / n)} vs mean ${(t10.southWingDemorCols / n).toFixed(2)}/3 south cols demor`,
      status: "PASS",
      note: "Tracks whether Bagration stays steadier than the committed south columns.",
    },
    {
      name: "LoC Isolation & Southern Pocket Activity",
      observed: `Isolation in ${pct(gamesWithIsolation / n)} of games (${isolationTriggers} events); Pocketed@16:00 in ${pct(gamesWithPocketAt10 / n)} of games; FR near Augezd@16:00 ${pct(t10.frNearAugezd / n)}`,
      status:
        gamesWithIsolation > 0 || gamesWithPocketAt10 > 0
          ? "PASS"
          : "WARN",
      note: "If 0%, either AI hasn't learned the Augezd encirclement yet or east-bank Litava LoC stays too wide open.",
    },
  ];

  console.log("\n=== HISTORICAL DISCONNECT CHECKS ===");
  for (const c of checks) {
    console.log(`  [${c.status.padEnd(10)}] ${c.name}: ${c.observed}`);
  }

  const turnRows = perTurn
    .map(
      (s) =>
        `| T${s.turn} (${index.pack.turnHours[s.turn - 1]}) | ${pct(s.frNearPratzen / n)} | ` +
        `${pct(s.pratzenVillFr / n)} / ${pct(s.pratzenSummFr / n)} | ${(s.westBankAlliedInfCs / n).toFixed(1)} | ` +
        `${pct(s.col4Demor / n)} | ${(s.frElimCs / n).toFixed(1)} / ${(s.alElimCs / n).toFixed(1)} | ` +
        `${(s.frDemorParents / n).toFixed(1)} / ${(s.alDemorParents / n).toFixed(1)} | ` +
        `${(s.pocketedAlliedCs / n).toFixed(1)} | ${(s.netVp / n) >= 0 ? "+" : ""}${(s.netVp / n).toFixed(1)} |`
    )
    .join("\n");

  const checkRows = checks
    .map((c) => `| **${c.status}** | ${c.name} | ${c.observed} | ${c.note} |`)
    .join("\n");

  const md = `# Aggregate Historical Progression Audit — ${PROMOTED_CHAMPIONS.phase} (${index.pack.rulesPackVersion})

**Rules Pack:** \`${index.pack.rulesPackVersion}\` (hash \`${index.pack.rulesHash.slice(0, 16)}…\`) · \`morningFogHold = true\`  
**Matchup:** \`${PROMOTED_CHAMPIONS.french.id}\` vs. \`${PROMOTED_CHAMPIONS.allied.id}\` (\`n = ${n}\` paired seeds)  
**Outcomes:** French ${frWins} (${pct(frWins / n)}) · Draw ${draws} (${pct(draws / n)}) · Allied ${alWins} (${pct(alWins / n)})  
**Reference Timeline:** [\`docs/scenarios/austerlitz/notional-timeline.md\`](../../docs/scenarios/austerlitz/notional-timeline.md)

## Structural Disconnect Checks

| Status | Check | Observed (${n} games) | Diagnostic Meaning |
|---|---|---|---|
${checkRows}

## Hour-by-Hour Aggregate Progression (07:00 → 16:00)

| Turn (Hour) | FR ≤2 hex of Pratzen | Pratzen Vill / Summ FR | W-Bank AL Inf CS | 4th Col Demor | Elim CS (FR / AL) | Demor Parents (FR / AL) | Pocketed AL CS | Mean Net VP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
${turnRows}

## Sector Engagement Share

- **North (Santon / Blasowitz / Holubitz, rows 1–11):** ${pct(northShare)} (${combatsNorth} combats)
- **Center (Pratzen / Girzikowitz / Puntowitz, rows 12–21):** ${pct(centerShare)} (${combatsCenter} combats)
- **South (Sokolnitz / Telnitz / Augezd, rows 22–34):** ${pct(southShare)} (${combatsSouth} combats)
`;

  const outDir = path.join(REPO_ROOT, "evolution", PROMOTED_CHAMPIONS.phase);
  mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `historical-audit-${index.pack.rulesPackVersion}.md`);
  writeFileSync(outPath, md, "utf-8");
  console.log(`\nWrote ${outPath}`);
}

main();
