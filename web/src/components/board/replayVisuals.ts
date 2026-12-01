import {
  activeSideFromPhase,
  computeReachableHexes,
  isDefenseDoubledTerrain,
  previewAttack,
  resolveCrt,
  rollD6,
  type Action,
  type CombatResultCode,
  type GameState,
  type HexId,
  type Nationality,
  type OddsColumn,
  type ScenarioIndex,
  type Side,
} from "@napoleonic/engine";

export type ReplayMoveKind = "move" | "retreat" | "advance";

export interface ReplayMovePath {
  unitId: string;
  designation: string;
  side: Side;
  nationality: Nationality;
  kind: ReplayMoveKind;
  /** Ordered hex-to-hex trajectory `[fromHex, ..., toHex]`. */
  hexes: HexId[];
  /** MP cost if derived from `MOVE_UNIT` reachability, otherwise null. */
  mpCost: number | null;
}

export interface ReplayCombatUnitInfo {
  id: string;
  designation: string;
  combatStrength: number;
  effectiveStrength: number;
  nationality: Nationality;
  hex: HexId;
  /** True if the defender's combat strength was doubled by terrain. */
  doubledTerrain?: string | null;
  /** True if this unit was eliminated by this combat resolution. */
  eliminatedInCombat: boolean;
}

export interface ReplayCombatModifier {
  label: string;
  detail: string;
  tone: "negative" | "positive" | "neutral";
}

export interface ReplayCombatSummary {
  attackerSide: Side;
  isPureBombardment: boolean;
  /** Surviving & eliminated unit IDs (used to match interactive combat board highlights). */
  attackerIds: string[];
  bombardIds: string[];
  defenderIds: string[];
  attackers: ReplayCombatUnitInfo[];
  bombarders: ReplayCombatUnitInfo[];
  defenders: ReplayCombatUnitInfo[];
  meleeAttackStrength: number;
  bombardAttackStrength: number;
  attackStrength: number;
  printedDefenseStrength: number;
  defenseStrength: number;
  baseColumn: OddsColumn;
  finalColumn: OddsColumn;
  uphillShift: number;
  attackerDemoralizedShift: number;
  defenderDemoralizedShift: number;
  voluntaryReduction: number;
  modifiers: ReplayCombatModifier[];
  die: number;
  result: CombatResultCode;
  /** If this summary is carried over onto an immediate `CHOOSE_EXCHANGE_LOSSES` sub-step. */
  exchangeLosses?: string[];
}

export interface ReplayStepVisual {
  movePath: ReplayMovePath | null;
  combat: ReplayCombatSummary | null;
}

function terrainDisplayName(terrain: string): string {
  switch (terrain) {
    case "building":
      return "Building";
    case "walled":
      return "Walled";
    case "fortified":
      return "Fortified";
    case "woods-road":
      return "Woods-Road";
    default:
      return terrain;
  }
}

function reconstructShortestPath(
  prevMap: Map<HexId, HexId>,
  fromHex: HexId,
  toHex: HexId
): HexId[] {
  const rev: HexId[] = [toHex];
  let cur = toHex;
  let guard = 0;
  while (cur !== fromHex && guard < 24) {
    const p = prevMap.get(cur);
    if (p === undefined) {
      return [fromHex, toHex];
    }
    rev.push(p);
    cur = p;
    guard++;
  }
  if (cur !== fromHex) {
    return [fromHex, toHex];
  }
  rev.reverse();
  return rev;
}

function buildCombatSummaryFromAttack(
  prevState: GameState,
  curState: GameState,
  action: Extract<Action, { type: "DECLARE_ATTACK" }>,
  index: ScenarioIndex
): ReplayCombatSummary | null {
  const bombardIds = action.bombardIds ?? [];
  const reduceOddsSteps = action.reduceOddsSteps ?? 0;
  const preview = previewAttack(
    prevState,
    action.attackerIds,
    bombardIds,
    action.defenderIds,
    reduceOddsSteps,
    index
  );
  if (!preview.legal) return null;

  const { die } = rollD6(prevState.rngState);
  const result = resolveCrt(preview.finalColumn, die);

  const prevById = new Map(prevState.units.map((u) => [u.id, u]));
  const curById = new Map(curState.units.map((u) => [u.id, u]));
  const doubledSet = new Set(preview.doubledDefenderIds);

  const mapUnit = (id: string, isDefender: boolean): ReplayCombatUnitInfo | null => {
    const prevU = prevById.get(id);
    const curU = curById.get(id);
    const def = index.unitDefById.get(id);
    if (!prevU || prevU.hex === null || !def) return null;
    const hDef = index.hexById.get(prevU.hex);
    const doubled = isDefender && doubledSet.has(id);
    return {
      id,
      designation: def.designation,
      combatStrength: def.combatStrength,
      effectiveStrength: doubled ? def.combatStrength * 2 : def.combatStrength,
      nationality: def.nationality,
      hex: prevU.hex,
      doubledTerrain:
        doubled && hDef && isDefenseDoubledTerrain(hDef.terrain)
          ? terrainDisplayName(hDef.terrain)
          : null,
      eliminatedInCombat: Boolean(curU?.eliminated && !prevU.eliminated),
    };
  };

  const attackers = action.attackerIds
    .map((id) => mapUnit(id, false))
    .filter((u): u is ReplayCombatUnitInfo => u !== null);
  const bombarders = bombardIds
    .map((id) => mapUnit(id, false))
    .filter((u): u is ReplayCombatUnitInfo => u !== null);
  const defenders = action.defenderIds
    .map((id) => mapUnit(id, true))
    .filter((u): u is ReplayCombatUnitInfo => u !== null);

  const meleeAttackStrength = attackers.reduce((sum, u) => sum + u.combatStrength, 0);
  const bombardAttackStrength = bombarders.reduce((sum, u) => sum + u.combatStrength, 0);
  const printedDefenseStrength = defenders.reduce((sum, u) => sum + u.combatStrength, 0);

  const modifiers: ReplayCombatModifier[] = [];
  if (preview.doubledDefenderIds.length > 0) {
    const terrains = Array.from(
      new Set(defenders.map((d) => d.doubledTerrain).filter((t): t is string => Boolean(t)))
    );
    modifiers.push({
      label: "Terrain ×2",
      detail:
        terrains.length > 0
          ? `Defender CS doubled (${terrains.join(", ")})`
          : "Defender CS doubled by terrain",
      tone: "negative",
    });
  }
  if (preview.uphillShift !== 0) {
    modifiers.push({
      label: `Uphill ${preview.uphillShift} col`,
      detail: "All melee attackers at strictly lower elevation than defenders",
      tone: "negative",
    });
  }
  if (preview.attackerDemoralizedShift !== 0) {
    modifiers.push({
      label: "Att Demoralized −1 col",
      detail: "Demoralized attacking force shifts odds 1 column left",
      tone: "negative",
    });
  }
  if (preview.defenderDemoralizedShift !== 0) {
    modifiers.push({
      label: "Def Demoralized +1 col",
      detail: "Demoralized defending force shifts odds 1 column right",
      tone: "positive",
    });
  }
  if (preview.voluntaryReduction > 0) {
    modifiers.push({
      label: `Voluntary Drop −${preview.voluntaryReduction} col`,
      detail: `Attacker voluntarily reduced odds by ${preview.voluntaryReduction} column${preview.voluntaryReduction > 1 ? "s" : ""}`,
      tone: "neutral",
    });
  }

  const attackerSide =
    activeSideFromPhase(prevState.phase) ??
    index.unitDefById.get(action.attackerIds[0] ?? bombardIds[0] ?? "")?.side ??
    "french";

  return {
    attackerSide,
    isPureBombardment: action.attackerIds.length === 0 && bombardIds.length > 0,
    attackerIds: [...action.attackerIds],
    bombardIds: [...bombardIds],
    defenderIds: [...action.defenderIds],
    attackers,
    bombarders,
    defenders,
    meleeAttackStrength,
    bombardAttackStrength,
    attackStrength: preview.attackStrength,
    printedDefenseStrength,
    defenseStrength: preview.defenseStrength,
    baseColumn: preview.baseColumn,
    finalColumn: preview.finalColumn,
    uphillShift: preview.uphillShift,
    attackerDemoralizedShift: preview.attackerDemoralizedShift,
    defenderDemoralizedShift: preview.defenderDemoralizedShift,
    voluntaryReduction: preview.voluntaryReduction,
    modifiers,
    die,
    result,
  };
}

/**
 * Purely derives movement-path and combat-resolution visualization overlays from
 * existing replay actions + pre/post `GameState` snapshots (zero log enrichment).
 */
export function deriveReplayStepVisual(
  prevState: GameState | null,
  curState: GameState,
  action: Action | undefined,
  index: ScenarioIndex,
  /** Optional immediately preceding DECLARE_ATTACK context when stepping onto CHOOSE_EXCHANGE_LOSSES. */
  precedingAttack?: {
    prevState: GameState;
    afterAttackState: GameState;
    action: Extract<Action, { type: "DECLARE_ATTACK" }>;
  } | null
): ReplayStepVisual {
  if (!prevState || !action) {
    return { movePath: null, combat: null };
  }

  if (action.type === "MOVE_UNIT") {
    const unit = prevState.units.find((u) => u.id === action.unitId);
    const uDef = index.unitDefById.get(action.unitId);
    if (!unit || !uDef || unit.hex === null || unit.hex === action.toHex) {
      return { movePath: null, combat: null };
    }
    const { costs, prev } = computeReachableHexes(prevState, unit, index);
    const hexes = reconstructShortestPath(prev, unit.hex, action.toHex);
    return {
      movePath: {
        unitId: unit.id,
        designation: uDef.designation,
        side: uDef.side,
        nationality: uDef.nationality,
        kind: "move",
        hexes,
        mpCost: costs.get(action.toHex) ?? null,
      },
      combat: null,
    };
  }

  if (
    action.type === "CHOOSE_RETREAT" ||
    action.type === "ADVANCE_AFTER_COMBAT" ||
    (action.type === "BOMBARD_RETREAT" && action.toHex !== null)
  ) {
    const toHex = action.toHex;
    const unit = prevState.units.find((u) => u.id === action.unitId);
    const uDef = index.unitDefById.get(action.unitId);
    if (!unit || !uDef || unit.hex === null || toHex === null || unit.hex === toHex) {
      return { movePath: null, combat: null };
    }
    return {
      movePath: {
        unitId: unit.id,
        designation: uDef.designation,
        side: uDef.side,
        nationality: uDef.nationality,
        kind: action.type === "ADVANCE_AFTER_COMBAT" ? "advance" : "retreat",
        hexes: [unit.hex, toHex],
        mpCost: null,
      },
      combat: null,
    };
  }

  if (action.type === "DECLARE_ATTACK") {
    const combat = buildCombatSummaryFromAttack(prevState, curState, action, index);
    return { movePath: null, combat };
  }

  if (action.type === "CHOOSE_EXCHANGE_LOSSES" && precedingAttack) {
    const base = buildCombatSummaryFromAttack(
      precedingAttack.prevState,
      curState,
      precedingAttack.action,
      index
    );
    if (base) {
      return {
        movePath: null,
        combat: {
          ...base,
          exchangeLosses: action.unitIds.map(
            (id) => index.unitDefById.get(id)?.designation ?? id
          ),
        },
      };
    }
  }

  return { movePath: null, combat: null };
}
