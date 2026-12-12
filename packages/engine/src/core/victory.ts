/** Live Campaign Victory Point calculator and Outcome Tier evaluator. */

import { findIsolatedUnitIds } from "./loc";
import type { ScenarioIndex } from "./scenario";
import type { GameState, OutcomeTier, Side, VictoryBreakdown } from "./types";

export function createInitialObjectiveControl(
  index: ScenarioIndex
): Record<number, Side> {
  if (index.pack.scoring) {
    const out: Record<number, Side> = {};
    for (const o of index.pack.scoring.objectiveHexes) {
      out[o.hex] = o.initialOwner;
    }
    return out;
  }
  const obj = index.pack.objectives;
  return {
    [obj.pratzenVillageHex]: "allied",
    [obj.pratzenSummitHex]: "allied",
    [obj.blasowitzHex]: "allied",
    [obj.holubitzHex]: "allied",
    [obj.santonHex]: "french",
    [obj.schlapanitzHex]: "french",
    [obj.zuranHex]: "french",
  };
}

/**
 * Updates objectiveControl for every objective hex currently occupied by an
 * undemoralized unit (or any unit if objectiveControl is updated on occupation).
 * Per rules §7.1: control transfers when occupied by an undemoralized unit.
 */
export function syncObjectiveControl(
  state: GameState,
  index: ScenarioIndex
): void {
  for (const u of state.units) {
    if (u.eliminated || u.offMap || u.hex === null) continue;
    if (!index.objectiveHexIds.has(u.hex)) continue;
    const uDef = index.unitDefById.get(u.id)!;
    const pState = state.parents[uDef.parentId];
    if (pState?.demoralized) continue;
    state.objectiveControl[u.hex] = uDef.side;
  }
}

export function computeVictoryBreakdown(
  state: GameState,
  index: ScenarioIndex,
  options: { includePocketCheck?: boolean } = {}
): VictoryBreakdown {
  const obj = index.pack.objectives;
  const vc = index.pack.victoryConfig;

  const frenchItems: Array<{ label: string; vp: number; detail?: string }> = [];
  const alliedItems: Array<{ label: string; vp: number; detail?: string }> = [];

  // 1. Pocketed Allied units (units currently unable to trace LoC to North/East edge)
  const pocketedAlliedUnitIds =
    options.includePocketCheck === false ? [] : findIsolatedUnitIds(state, index, "allied");
  const pocketedSet = new Set(pocketedAlliedUnitIds);
  let pocketedAlliedCs = 0;
  for (const uid of pocketedAlliedUnitIds) {
    pocketedAlliedCs += index.unitDefById.get(uid)!.combatStrength;
  }

  // 2. Eliminated CS + Parent demoralization/shatter (including pocketed Allied units for end-of-day scoring)
  let alliedElimCs = 0;
  let frenchElimCs = 0;
  for (const u of state.units) {
    const def = index.unitDefById.get(u.id)!;
    if (u.eliminated) {
      if (def.side === "allied") alliedElimCs += def.combatStrength;
      else frenchElimCs += def.combatStrength;
    }
  }
  const alliedName = index.pack.alliedLabel ?? "Allied";
  if (alliedElimCs > 0) {
    frenchItems.push({ label: `${alliedName} CS eliminated`, vp: alliedElimCs });
  }
  if (frenchElimCs > 0) {
    alliedItems.push({ label: "French CS eliminated", vp: frenchElimCs });
  }
  if (pocketedAlliedCs > 0) {
    const mult = vc.pocketCsMultiplier ?? 1;
    const pocketVp = Math.floor(pocketedAlliedCs * mult);
    frenchItems.push({
      label: index.pack.scoring
        ? `Pocketed ${alliedName} CS (cut off)`
        : "Southern Pocket (Allied CS cut off)",
      vp: pocketVp,
      detail: `${pocketedAlliedUnitIds.length} unit(s), ${pocketedAlliedCs} CS × ${mult}`,
    });
  }
  const isoPerParent = vc.alliedIsolationParentVp ?? 0;
  const isoCap = vc.alliedIsolationCapVp ?? 0;
  const isoCount = state.alliedParentIsolations ?? 0;
  if (isoPerParent > 0 && isoCap > 0 && isoCount > 0) {
    const isoVp = Math.min(isoCap, isoCount * isoPerParent);
    frenchItems.push({
      label: `${alliedName} operational isolation`,
      vp: isoVp,
      detail: `${isoCount} parent-turn(s)`,
    });
  }

  // Parent demoralization & shatter VP
  const guardParentId = index.pack.scoring?.decisiveGuardParentId ?? "fr_reserve";
  let frenchReserveShattered = false;
  for (const pDef of index.pack.parents) {
    const pState = state.parents[pDef.id]!;
    const memberIds = index.unitIdsByParent.get(pDef.id) ?? [];

    // For Allied/Prussian parents, pocketed units also count toward end-of-day demoralization/shatter
    let effectiveElimCs = pState.eliminatedCs;
    let effectiveStrain = pState.strain;
    let effectiveManeuverTouched = pState.maneuverTouched;
    let hasManeuver = false;
    let survivingUnpocketedManeuver = 0;

    for (const uid of memberIds) {
      const uDef = index.unitDefById.get(uid)!;
      const uState = state.units.find((u) => u.id === uid);
      const isPocketed = pDef.side === "allied" && pocketedSet.has(uid);
      if (isPocketed) {
        effectiveElimCs += uDef.combatStrength;
        effectiveStrain += uDef.combatStrength;
        if (uDef.type !== "artillery") effectiveManeuverTouched = true;
      }
      if (uDef.type !== "artillery") {
        hasManeuver = true;
        if (uState && !uState.eliminated && !isPocketed) {
          survivingUnpocketedManeuver++;
        }
      }
    }

    const effectiveDemoralized =
      pState.demoralized ||
      (effectiveManeuverTouched && effectiveStrain >= pDef.cohesionThreshold);
    const effectiveShattered =
      pState.shattered ||
      effectiveElimCs >= Math.ceil(pDef.startingCs * 0.75) ||
      (hasManeuver && survivingUnpocketedManeuver === 0);

    if (pDef.id === guardParentId && effectiveShattered) {
      frenchReserveShattered = true;
    }

    if (effectiveDemoralized) {
      const target = pDef.side === "allied" ? frenchItems : alliedItems;
      target.push({
        label: `Demoralized ${pDef.shortLabel}`,
        vp: pDef.demoralizeVp,
        detail: pDef.name,
      });
    }
    if (effectiveShattered) {
      const target = pDef.side === "allied" ? frenchItems : alliedItems;
      target.push({
        label: `Shattered ${pDef.shortLabel}`,
        vp: pDef.shatterVp,
        detail: pDef.name,
      });
    }
  }

  // 3. Strategic Terrain Control
  const ownerOf = (hex: number, fallback: Side): Side =>
    state.objectiveControl[hex] ?? fallback;

  const scoring = index.pack.scoring;
  let pratzenVillageOwner: Side = "allied";
  let pratzenSummitOwner: Side = "allied";
  let santonOwner: Side = "french";
  let schlapanitzOwner: Side = "french";
  let zuranOwner: Side = "french";
  let blasowitzOwner: Side = "allied";
  let holubitzOwner: Side = "allied";
  let westBankAlliedInfCs = 0;
  let brunnRoadCut = false;

  if (scoring) {
    // Generic data-driven scenario scoring (Ligny, Salamanca, etc.)
    const initOwnerByHex = new Map<number, Side>();
    for (const o of scoring.objectiveHexes) {
      initOwnerByHex.set(o.hex, o.initialOwner);
    }
    for (const rule of scoring.objectiveRules) {
      let triggered = false;
      if (rule.requireLiveUndemoralizedOccupant) {
        const hexSet = new Set(rule.hexes);
        let liveMatch = 0;
        for (const u of state.units) {
          if (u.eliminated || u.offMap || u.hex === null) continue;
          if (!hexSet.has(u.hex)) continue;
          const uDef = index.unitDefById.get(u.id)!;
          if (uDef.side === rule.side && !state.parents[uDef.parentId]?.demoralized) {
            liveMatch++;
          }
        }
        triggered =
          rule.mode === "all"
            ? liveMatch >= rule.hexes.length
            : rule.mode === "partial"
              ? liveMatch > 0 && liveMatch < rule.hexes.length
              : liveMatch > 0;
      } else {
        let count = 0;
        for (const hx of rule.hexes) {
          if (ownerOf(hx, initOwnerByHex.get(hx) ?? "allied") === rule.side) {
            count++;
          }
        }
        triggered =
          rule.mode === "all"
            ? count === rule.hexes.length
            : rule.mode === "partial"
              ? count > 0 && count < rule.hexes.length
              : count > 0;
      }
      if (triggered) {
        (rule.side === "french" ? frenchItems : alliedItems).push({
          label: rule.label,
          vp: rule.vp,
        });
        if (scoring.decisiveBlockerRuleId && rule.id === scoring.decisiveBlockerRuleId) {
          brunnRoadCut = true;
        }
      }
    }

    if (scoring.penetrationZone) {
      const pz = scoring.penetrationZone;
      const typeSet = new Set(pz.unitTypes);
      const frPocketed =
        pz.side === "french" && options.includePocketCheck !== false
          ? new Set(findIsolatedUnitIds(state, index, "french"))
          : pocketedSet;
      let zoneCs = 0;
      for (const u of state.units) {
        if (u.eliminated || u.offMap || u.hex === null) continue;
        const uDef = index.unitDefById.get(u.id)!;
        if (uDef.side !== pz.side || !typeSet.has(uDef.type)) continue;
        if (!index.penetrationHexSet.has(u.hex)) continue;
        if (state.parents[uDef.parentId]?.demoralized) continue;
        if (frPocketed.has(u.id)) continue;
        zoneCs += uDef.combatStrength;
      }
      westBankAlliedInfCs = zoneCs;
      const zoneVp = Math.min(pz.capVp, zoneCs);
      if (zoneVp > 0) {
        (pz.side === "french" ? frenchItems : alliedItems).push({
          label: pz.label,
          vp: zoneVp,
          detail: `${zoneCs} CS`,
        });
      }
    }
  } else {
    // Legacy Austerlitz v1.4 scoring (preserved bit-for-bit)
    pratzenVillageOwner = ownerOf(obj.pratzenVillageHex, "allied");
    pratzenSummitOwner = ownerOf(obj.pratzenSummitHex, "allied");
    santonOwner = ownerOf(obj.santonHex, "french");
    schlapanitzOwner = ownerOf(obj.schlapanitzHex, "french");
    zuranOwner = ownerOf(obj.zuranHex, "french");
    blasowitzOwner = ownerOf(obj.blasowitzHex, "allied");
    holubitzOwner = ownerOf(obj.holubitzHex, "allied");

    if (pratzenVillageOwner === "french" && pratzenSummitOwner === "french") {
      frenchItems.push({ label: "Pratzen Heights (both)", vp: vc.pratzenBothFrenchVp });
    } else if (pratzenVillageOwner === "french" || pratzenSummitOwner === "french") {
      frenchItems.push({ label: "Pratzen Heights (one hex)", vp: vc.pratzenOneFrenchVp });
    } else {
      alliedItems.push({ label: "Pratzen Heights held", vp: vc.pratzenBothAlliedVp });
    }

    // Brünn-Vienna Line: undemoralized, supplied Allied infantry CS in deep west-bank zone (cols 1-4)
    for (const u of state.units) {
      if (u.eliminated || u.offMap || u.hex === null) continue;
      const uDef = index.unitDefById.get(u.id)!;
      if (uDef.side !== "allied" || uDef.type !== "infantry") continue;
      if (!index.westBankGoldbachSet.has(u.hex)) continue;
      if (state.parents[uDef.parentId]?.demoralized) continue;
      if (pocketedSet.has(u.id)) continue; // Cut-off units without LoC back east do not score Vienna line
      westBankAlliedInfCs += uDef.combatStrength;
    }
    const westBankVp = Math.min(vc.westBankInfCsCapVp, westBankAlliedInfCs);
    if (westBankVp > 0) {
      alliedItems.push({
        label: "Brünn–Vienna line (west bank)",
        vp: westBankVp,
        detail: `${westBankAlliedInfCs} Allied inf CS`,
      });
    }

    // Brünn Road Severed: undemoralized Allied unit occupying Schlapanitz or Zuran
    for (const u of state.units) {
      if (u.eliminated || u.offMap || u.hex === null) continue;
      if (u.hex !== obj.schlapanitzHex && u.hex !== obj.zuranHex) continue;
      const uDef = index.unitDefById.get(u.id)!;
      if (uDef.side === "allied" && !state.parents[uDef.parentId]?.demoralized) {
        brunnRoadCut = true;
        break;
      }
    }
    if (brunnRoadCut) {
      alliedItems.push({
        label: "Brünn road severed (Schlapanitz/Zuran)",
        vp: vc.schlapanitzOrZuranAlliedVp,
      });
    }

    // Northern anchor
    if (santonOwner === "allied") {
      alliedItems.push({ label: "Santon captured", vp: vc.santonAlliedVp });
    }
    if (blasowitzOwner === "french" && holubitzOwner === "french") {
      frenchItems.push({
        label: "Blasowitz & Holubitz captured",
        vp: vc.blasowitzAndHolubitzFrenchVp,
      });
    }
  }

  const frenchVp = frenchItems.reduce((s, it) => s + it.vp, 0);
  const alliedVp = alliedItems.reduce((s, it) => s + it.vp, 0);
  const netVp = frenchVp - alliedVp;

  let projectedOutcome: OutcomeTier;
  let winner: Side | "draw";
  if (netVp >= vc.frenchDecisiveNetVp && !frenchReserveShattered && !brunnRoadCut) {
    projectedOutcome = "french_decisive";
    winner = "french";
  } else if (netVp >= vc.frenchTacticalNetVp) {
    projectedOutcome = "french_tactical";
    winner = "french";
  } else if (netVp >= vc.drawMinNetVp) {
    projectedOutcome = "draw";
    winner = "draw";
  } else {
    projectedOutcome = "allied_strategic";
    winner = "allied";
  }

  return {
    frenchVp,
    alliedVp,
    netVp,
    projectedOutcome,
    winner,
    frenchItems,
    alliedItems,
    pratzenVillageOwner,
    pratzenSummitOwner,
    santonOwner,
    schlapanitzOwner,
    zuranOwner,
    blasowitzOwner,
    holubitzOwner,
    westBankAlliedInfCs,
    pocketedAlliedUnitIds,
    pocketedAlliedCs,
    frenchReserveShattered,
    brunnRoadCut,
  };
}
