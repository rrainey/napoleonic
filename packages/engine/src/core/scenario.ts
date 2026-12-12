/** Indexed read-only view of a ScenarioPack for fast O(1) engine queries. */

import { getNeighbors, hexCol, hexRow } from "./hex";
import type {
  EdgeSide,
  Elevation,
  HexDef,
  HexId,
  ObjectiveHexDef,
  ParentDef,
  ScenarioPack,
  Side,
  StreamEdgeDef,
  UnitDef,
  UnitType,
} from "./types";

export function edgeKey(a: HexId, b: HexId): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export const ELEVATION_RANK: Record<Elevation, number> = {
  low: 0,
  shoulder: 1,
  crest: 2,
};

export interface ScenarioIndex {
  pack: ScenarioPack;
  hexById: Map<HexId, HexDef>;
  neighborsById: Map<HexId, HexId[]>;
  streamByEdge: Map<string, StreamEdgeDef>;
  roadEdges: Set<string>;
  unitDefById: Map<string, UnitDef>;
  parentDefById: Map<string, ParentDef>;
  unitIdsByParent: Map<string, string[]>;
  westBankGoldbachSet: Set<HexId>;
  penetrationHexSet: Set<HexId>;
  objectiveHexIds: Set<HexId>;
  objectiveHexList: ObjectiveHexDef[];
  getStreamCrossing(a: HexId, b: HexId): "none" | "bridge" | "ford" | null;
  isImpassableStreamEdge(a: HexId, b: HexId): boolean;
  projectsZocAcrossEdge(a: HexId, b: HexId, unitType?: UnitType): boolean;
  isRoadConnected(a: HexId, b: HexId): boolean;
  canCrossEdge(a: HexId, b: HexId, unitType?: UnitType): boolean;
  isHexOnEdge(hex: HexId, edge: EdgeSide): boolean;
  isFriendlyLocEdge(hex: HexId, side: Side): boolean;
}

export function buildScenarioIndex(pack: ScenarioPack): ScenarioIndex {
  const hexById = new Map<HexId, HexDef>();
  const neighborsById = new Map<HexId, HexId[]>();
  const roadEdges = new Set<string>();

  for (const h of pack.hexes) {
    hexById.set(h.id, h);
    if (h.roadNeighbors) {
      for (const nb of h.roadNeighbors) {
        roadEdges.add(edgeKey(h.id, nb));
      }
    }
  }

  for (const h of pack.hexes) {
    neighborsById.set(
      h.id,
      getNeighbors(h.id, pack.cols, pack.rows).filter((nb) => hexById.has(nb))
    );
  }

  const streamByEdge = new Map<string, StreamEdgeDef>();
  for (const se of pack.streamEdges) {
    streamByEdge.set(edgeKey(se.from, se.to), se);
  }

  const unitDefById = new Map<string, UnitDef>();
  const unitIdsByParent = new Map<string, string[]>();
  for (const u of pack.units) {
    unitDefById.set(u.id, u);
    const list = unitIdsByParent.get(u.parentId) ?? [];
    list.push(u.id);
    unitIdsByParent.set(u.parentId, list);
  }

  const parentDefById = new Map<string, ParentDef>();
  for (const p of pack.parents) {
    parentDefById.set(p.id, p);
  }

  const westBankGoldbachSet = new Set<HexId>(pack.objectives.goldbachWestBankHexes);
  const penetrationHexSet = new Set<HexId>(
    pack.scoring?.penetrationZone?.hexes ?? pack.objectives.goldbachWestBankHexes
  );
  const objectiveHexList: ObjectiveHexDef[] = pack.scoring
    ? pack.scoring.objectiveHexes
    : [
        { hex: pack.objectives.pratzenVillageHex, label: "Pratzen", initialOwner: "allied", tag: "pratzen" },
        { hex: pack.objectives.pratzenSummitHex, label: "Pratzen Summit", initialOwner: "allied", tag: "pratzen" },
        { hex: pack.objectives.santonHex, label: "Santon", initialOwner: "french", tag: "allied_obj" },
        { hex: pack.objectives.schlapanitzHex, label: "Schlapanitz", initialOwner: "french", tag: "allied_obj" },
        { hex: pack.objectives.zuranHex, label: "Zuran", initialOwner: "french", tag: "allied_obj" },
        { hex: pack.objectives.blasowitzHex, label: "Blasowitz", initialOwner: "allied", tag: "french_obj" },
        { hex: pack.objectives.holubitzHex, label: "Holubitz", initialOwner: "allied", tag: "french_obj" },
      ];
  const objectiveHexIds = new Set<HexId>(objectiveHexList.map((o) => o.hex));

  const getStreamCrossing = (
    a: HexId,
    b: HexId
  ): "none" | "bridge" | "ford" | null => {
    const se = streamByEdge.get(edgeKey(a, b));
    return se ? se.crossing : null;
  };

  const isImpassableStreamEdge = (a: HexId, b: HexId): boolean => {
    const se = streamByEdge.get(edgeKey(a, b));
    return se !== undefined && se.crossing === "none";
  };

  /**
   * Returns true if a unit of `unitType` at adjacent hex `a` exerts ZOC into hex `b`.
   * - Impassable terrain (`pond`, `woods`) never receives ZOC.
   * - Impassable stream edges (`crossing === "none"`) block ZOC for all arms.
   * - Fords (`crossing === "ford"`) transmit ZOC for infantry/cavalry only (blocked for artillery).
   * - Bridges transmit ZOC for all arms.
   */
  const projectsZocAcrossEdge = (
    a: HexId,
    b: HexId,
    unitType?: UnitType
  ): boolean => {
    const hb = hexById.get(b);
    if (!hb || hb.terrain === "pond" || hb.terrain === "woods") return false;
    const se = streamByEdge.get(edgeKey(a, b));
    if (!se) return true;
    if (se.crossing === "none") return false;
    if (se.crossing === "ford" && unitType === "artillery") return false;
    return true;
  };

  const isRoadConnected = (a: HexId, b: HexId): boolean =>
    roadEdges.has(edgeKey(a, b));

  const canCrossEdge = (a: HexId, b: HexId, unitType?: UnitType): boolean => {
    const ha = hexById.get(a);
    const hb = hexById.get(b);
    if (!ha || !hb) return false;
    if (hb.terrain === "pond" || hb.terrain === "woods") return false;
    const crossing = getStreamCrossing(a, b);
    if (crossing === "none") return false;
    if (crossing === "ford" && unitType === "artillery") return false;
    if (ha.terrain === "woods-road" || hb.terrain === "woods-road") {
      return isRoadConnected(a, b);
    }
    return true;
  };

  const isHexOnEdge = (hex: HexId, edge: EdgeSide): boolean => {
    const c = hexCol(hex);
    const r = hexRow(hex);
    if (edge === "west") return c === 1;
    if (edge === "east") return c === pack.cols;
    if (edge === "north") return r === 1;
    return r === pack.rows;
  };

  const isFriendlyLocEdge = (hex: HexId, side: Side): boolean => {
    if (side === "french") {
      return isHexOnEdge(hex, pack.objectives.frenchLocEdge);
    }
    return pack.objectives.alliedLocEdges.some((e) => isHexOnEdge(hex, e));
  };

  return {
    pack,
    hexById,
    neighborsById,
    streamByEdge,
    roadEdges,
    unitDefById,
    parentDefById,
    unitIdsByParent,
    westBankGoldbachSet,
    penetrationHexSet,
    objectiveHexIds,
    objectiveHexList,
    getStreamCrossing,
    isImpassableStreamEdge,
    projectsZocAcrossEdge,
    isRoadConnected,
    canCrossEdge,
    isHexOnEdge,
    isFriendlyLocEdge,
  };
}
