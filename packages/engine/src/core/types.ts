/** Core types for the Napoleonic pure TypeScript rules engine (austerlitz-v1.2). */

export type Side = "french" | "allied";
export type Nationality = "french" | "austrian" | "russian" | "british" | "prussian";
export type UnitType = "infantry" | "cavalry" | "artillery";
export type Elevation = "low" | "shoulder" | "crest";
export type Terrain =
  | "clear"
  | "road"
  | "woods"
  | "woods-road"
  | "building"
  | "walled"
  | "fortified"
  | "pond";

export type Phase =
  | "french_movement"
  | "french_combat"
  | "allied_movement"
  | "allied_combat"
  | "game_over";

export type HexId = number; // col * 100 + row (1-based)
export type Direction = "N" | "NE" | "SE" | "S" | "SW" | "NW";
export type EdgeSide = "north" | "south" | "east" | "west";
export type ObjectiveTag = "pratzen" | "primary_obj" | "allied_obj" | "french_obj";
export type ParentTier = "minor" | "major" | "guard";
export type CombatResultCode = "Ae" | "Ar" | "Ee" | "Dr" | "De";

export type OddsColumn =
  | "1-5"
  | "1-4"
  | "1-3"
  | "1-2"
  | "1-1"
  | "2-1"
  | "3-1"
  | "4-1"
  | "5-1"
  | "6-1";

export type OutcomeTier =
  | "french_decisive"
  | "french_tactical"
  | "draw"
  | "allied_strategic";

export interface HexDef {
  id: HexId;
  col: number;
  row: number;
  terrain: Terrain;
  elevation: Elevation;
  elevationMeters: number;
  label?: string;
  roadNeighbors?: HexId[];
  westBankGoldbach?: boolean;
  objectiveTag?: ObjectiveTag;
}

export interface StreamEdgeDef {
  from: HexId;
  to: HexId;
  stream: "goldbach" | "litava" | "ligne" | (string & {});
  crossing: "none" | "bridge" | "ford";
  crossingName?: string;
}

export interface ParentDef {
  id: string;
  name: string;
  shortLabel: string;
  side: Side;
  tier: ParentTier;
  startingCs: number;
  cohesionThreshold: number;
  demoralizeVp: number;
  shatterVp: number;
}

export interface UnitDef {
  id: string;
  designation: string;
  nationality: Nationality;
  side: Side;
  type: UnitType;
  echelon: string | null;
  parentId: string;
  combatStrength: number;
  movementAllowance: number;
  setupHex: HexId | null;
  entryTurn: number | null;
  entryHex: HexId | null;
}

export interface ObjectivesConfig {
  pratzenVillageHex: HexId;
  pratzenSummitHex: HexId;
  santonHex: HexId;
  schlapanitzHex: HexId;
  zuranHex: HexId;
  blasowitzHex: HexId;
  holubitzHex: HexId;
  goldbachWestBankHexes: HexId[];
  frenchLocEdge: EdgeSide;
  alliedLocEdges: EdgeSide[];
}

export interface VictoryConfig {
  pratzenBothFrenchVp: number;
  pratzenOneFrenchVp: number;
  pratzenBothAlliedVp: number;
  westBankInfCsCapVp: number;
  pocketCsMultiplier?: number;
  alliedIsolationParentVp?: number;
  alliedIsolationCapVp?: number;
  schlapanitzOrZuranAlliedVp: number;
  santonAlliedVp: number;
  blasowitzAndHolubitzFrenchVp: number;
  frenchDecisiveNetVp: number;
  frenchTacticalNetVp: number;
  drawMinNetVp: number;
}

export interface ObjectiveHexDef {
  hex: HexId;
  label: string;
  initialOwner: Side;
  tag: ObjectiveTag;
}

export interface ObjectiveRuleDef {
  id: string;
  label: string;
  hexes: HexId[];
  /** "all" = every hex owned by side; "any" = >=1 hex owned by side; "partial" = >=1 but < all owned by side */
  mode: "all" | "any" | "partial";
  side: Side;
  vp: number;
  requireLiveUndemoralizedOccupant?: boolean;
}

export interface PenetrationZoneRuleDef {
  label: string;
  side: Side;
  unitTypes: UnitType[];
  hexes: HexId[];
  capVp: number;
}

export interface ScenarioScoringConfig {
  objectiveHexes: ObjectiveHexDef[];
  objectiveRules: ObjectiveRuleDef[];
  penetrationZone?: PenetrationZoneRuleDef;
  decisiveGuardParentId?: string;
  decisiveBlockerRuleId?: string;
}

export interface ScenarioPack {
  scenarioId: string;
  title: string;
  rulesPackVersion: string;
  rulesHash: string;
  hexScaleMeters: number;
  cols: number;
  rows: number;
  turns: number;
  turnHours: string[];
  frenchLabel?: string;
  alliedLabel?: string;
  objectives: ObjectivesConfig;
  victoryConfig: VictoryConfig;
  /** Optional generic scenario scoring schema (used by Ligny and future scenarios; Austerlitz v1.4 keeps legacy path). */
  scoring?: ScenarioScoringConfig;
  parents: ParentDef[];
  units: UnitDef[];
  hexes: HexDef[];
  streamEdges: StreamEdgeDef[];
}

export interface UnitState {
  id: string;
  hex: HexId | null;
  offMap: boolean;
  eliminated: boolean;
  mpSpent: number;
  hasMoved: boolean;
  phaseStartHex: HexId | null;
  phaseStartMpSpent: number;
  hasAttacked: boolean;
}

export interface ParentState {
  id: string;
  strain: number;
  eliminatedCs: number;
  maneuverTouched: boolean;
  isolated: boolean;
  demoralized: boolean;
  shattered: boolean;
}

export interface PendingAdvance {
  side: Side;
  eligibleUnitIds: string[];
  vacatedHexes: HexId[];
}

export interface PendingExchange {
  attackerSide: Side;
  requiredCs: number;
  adjacentAttackerIds: string[];
  vacatedHexes: HexId[];
}

export interface PendingBombardRetreat {
  side: Side;
  eligibleUnitIds: string[];
  awayHexes: HexId[];
}

export interface PendingRetreat {
  side: Side;
  unitIds: string[];
  awayHexes: HexId[];
  optional: boolean;
}

export interface PendingCombatResolution {
  kind: "retreat" | "exchange" | "advance" | "bombard_retreat";
  retreat?: PendingRetreat;
  exchange?: PendingExchange;
  advance?: PendingAdvance;
  bombardRetreat?: PendingBombardRetreat;
  /** Queued steps to run after current pending step finishes */
  nextAdvance?: PendingAdvance;
  nextBombardRetreat?: PendingBombardRetreat;
}

export interface CombatMandatory {
  mustAttackIds: string[];
  mustDefendIds: string[];
}

export interface GameOptions {
  seed: number;
  recordEvents?: boolean;
  /**
   * Optional realism rule (default true): On Turn 1 (07:00), Soult's IV Corps assault
   * echelon (Saint-Hilaire, Vandamme, and IV Corps Reserve Artillery) holds position
   * in the Goldbach morning fog and cannot move until Turn 2 (08:00).
   */
  morningFogHold?: boolean;
}

export interface GameEvent {
  turn: number;
  phase: Phase;
  type: string;
  detail: Record<string, unknown>;
}

export interface GameState {
  scenarioId: string;
  rulesPackVersion: string;
  rulesHash: string;
  turn: number; // 1..turns
  phase: Phase;
  rngState: number;
  units: UnitState[];
  parents: Record<string, ParentState>;
  /** Last side to control each named objective hex (hexId -> side) */
  objectiveControl: Record<number, Side>;
  /** Cumulative count of Allied parent-turns isolated at start of Allied Movement Phase (v1.2) */
  alliedParentIsolations: number;
  combatMandatory: CombatMandatory | null;
  pendingCombat: PendingCombatResolution | null;
  attackedDefenderIds: string[];
  outcome: OutcomeTier | null;
  winner: Side | "draw" | null;
  options: GameOptions;
  events: GameEvent[];
}

export interface AttackPreview {
  legal: boolean;
  reason?: string;
  attackStrength: number;
  defenseStrength: number;
  baseColumn: OddsColumn;
  finalColumn: OddsColumn;
  uphillShift: number; // 0 or -1
  attackerDemoralizedShift: number; // 0 or -1
  defenderDemoralizedShift: number; // 0 or +1
  voluntaryReduction: number;
  doubledDefenderIds: string[];
  expectedAttackerLoss: number;
  expectedDefenderLoss: number;
}

export interface VictoryBreakdown {
  frenchVp: number;
  alliedVp: number;
  netVp: number;
  projectedOutcome: OutcomeTier;
  winner: Side | "draw";
  frenchItems: Array<{ label: string; vp: number; detail?: string }>;
  alliedItems: Array<{ label: string; vp: number; detail?: string }>;
  pratzenVillageOwner: Side;
  pratzenSummitOwner: Side;
  santonOwner: Side;
  schlapanitzOwner: Side;
  zuranOwner: Side;
  blasowitzOwner: Side;
  holubitzOwner: Side;
  westBankAlliedInfCs: number;
  pocketedAlliedUnitIds: string[];
  pocketedAlliedCs: number;
  frenchReserveShattered: boolean;
  brunnRoadCut: boolean;
}

export type Action =
  | { type: "MOVE_UNIT"; unitId: string; toHex: HexId }
  | { type: "UNDO_UNIT_MOVE"; unitId: string }
  | { type: "ENTER_REINFORCEMENT"; unitId: string; toHex?: HexId }
  | { type: "END_MOVEMENT" }
  | {
      type: "DECLARE_ATTACK";
      attackerIds: string[];
      bombardIds?: string[];
      defenderIds: string[];
      reduceOddsSteps?: number;
    }
  | { type: "CHOOSE_RETREAT"; unitId: string; toHex: HexId }
  | { type: "CHOOSE_EXCHANGE_LOSSES"; unitIds: string[] }
  | { type: "ADVANCE_AFTER_COMBAT"; unitId: string; toHex: HexId }
  | { type: "DECLINE_ADVANCE" }
  | { type: "BOMBARD_RETREAT"; unitId: string; toHex: HexId | null }
  | { type: "END_COMBAT" };
