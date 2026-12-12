"use client";

import React, { useMemo, type ReactNode } from "react";
import {
  DIRECTIONS,
  areInContact,
  computeSuppliedHexes,
  computeZocSet,
  findIsolatedUnitIds,
  findRetreatCandidates,
  hexCol,
  hexRow,
  neighborInDir,
  type GameState,
  type HexDef,
  type HexId,
  type ScenarioIndex,
  type UnitState,
} from "@napoleonic/engine";

import type {
  ReplayCombatSummary,
  ReplayMovePath,
} from "./replayVisuals";
import { buildScenarioRoadPaths } from "./roadCurves";

const HEX_R = 24;
const SQRT3 = Math.sqrt(3);
const PAD_X = 34;
const PAD_Y = 34;

function hexCenter(col: number, row: number): [number, number] {
  const x = PAD_X + HEX_R * 1.5 * (col - 1) + HEX_R;
  const y = PAD_Y + HEX_R * SQRT3 * (row - 1 + 0.5 * (1 - (col & 1))) + HEX_R;
  return [x, y];
}

function hexVertices(cx: number, cy: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i);
    pts.push([cx + HEX_R * Math.cos(a), cy + HEX_R * Math.sin(a)]);
  }
  return pts;
}

function hexPointsStr(cx: number, cy: number): string {
  return hexVertices(cx, cy)
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
}

const DIR_EDGE_VERTS: Record<string, [number, number]> = {
  SE: [0, 1],
  S: [1, 2],
  SW: [2, 3],
  NW: [3, 4],
  N: [4, 5],
  NE: [5, 0],
};

function hexFill(h: HexDef): string {
  if (h.terrain === "pond") return "#9ebfd4";
  if (h.terrain === "walled") return "#c5d2a4";
  if (h.terrain === "woods" || h.terrain === "woods-road") return "#7eae72";
  if (h.elevation === "crest") return "#e4d7a8";
  if (h.elevation === "shoulder") return "#efe4c4";
  return "#f7f1e6";
}

function unitColors(nationality: string): { bg: string; fg: string; border: string } {
  if (nationality === "french") return { bg: "#FFFFFF", fg: "#1B4F9C", border: "#7CA7D9" };
  if (nationality === "austrian") return { bg: "#F2C200", fg: "#1A1A1A", border: "#111111" };
  if (nationality === "prussian") return { bg: "#1E3A5F", fg: "#F8FAFC", border: "#94A3B8" };
  if (nationality === "british") return { bg: "#B91C1C", fg: "#FFFFFF", border: "#111111" };
  return { bg: "#16613C", fg: "#FFFFFF", border: "#111111" };
}

export interface HexBoardProps {
  state: GameState;
  index: ScenarioIndex;
  selectedUnitId: string | null;
  reachableCosts: Map<HexId, number>;
  selectedAttackerIds: string[];
  selectedBombardIds: string[];
  selectedDefenderIds: string[];
  /** Friendly units still obligated to attack in the current combat phase. */
  mustAttackIds?: string[];
  /** Opposing units that still must be attacked in the current combat phase. */
  mustDefendIds?: string[];
  advanceHexes: Set<HexId>;
  /** True when the human player currently controls pending combat prompts on the map. */
  pendingCanAct: boolean;
  /** Direct on-map retreat choice (arrow click -> destHex, optional HOLD -> null). */
  onRetreatChoice?: (unitId: string, toHex: HexId | null) => void;
  /** Direct on-map advance choice (arrow click -> unitId + destHex, HOLD -> null). */
  onAdvanceChoice?: (unitId: string, toHex: HexId | null) => void;
  /** Optional parent echelon ID whose constituent on-map units pulse with a yellow hex glow. */
  highlightedParentId?: string | null;
  /** Replay hex-to-hex movement / retreat / advance arrow overlay. */
  replayMovePath?: ReplayMovePath | null;
  /** Replay combat engagement overlay (bombardment lines + eliminated unit markers). */
  replayCombat?: ReplayCombatSummary | null;
  /** Docked lower-right viewport overlay (e.g. CrtFloatingWindow or ReplayCombatPopup). */
  bottomRightOverlay?: ReactNode;
  showVcOverlays: boolean;
  showWestBank: boolean;
  showHexIds: boolean;
  showZocOverlay?: boolean;
  showLocOverlay?: boolean;
  onHexClick: (hexId: HexId) => void;
  onUnitClick: (unitId: string, hexId: HexId) => void;
}

export function HexBoard({
  state,
  index,
  selectedUnitId,
  reachableCosts,
  selectedAttackerIds,
  selectedBombardIds,
  selectedDefenderIds,
  mustAttackIds = [],
  mustDefendIds = [],
  advanceHexes,
  pendingCanAct,
  onRetreatChoice,
  onAdvanceChoice,
  highlightedParentId = null,
  replayMovePath = null,
  replayCombat = null,
  bottomRightOverlay,
  showVcOverlays,
  showWestBank,
  showHexIds,
  showZocOverlay = false,
  showLocOverlay = false,
  onHexClick,
  onUnitClick,
}: HexBoardProps) {
  const { cols, rows } = index.pack;
  const width = Math.ceil(PAD_X * 2 + HEX_R * 1.5 * (cols - 1) + HEX_R * 2);
  const height = Math.ceil(PAD_Y * 2 + HEX_R * SQRT3 * (rows + 0.5) + HEX_R);

  const unitByHex = useMemo(() => {
    const map = new Map<HexId, UnitState>();
    for (const u of state.units) {
      if (!u.eliminated && !u.offMap && u.hex !== null) {
        map.set(u.hex, u);
      }
    }
    return map;
  }, [state.units]);

  // Precompute curved road paths and stream edge coordinates once per scenario
  const { roadPaths, streamSegments, bridgeDots } = useMemo(() => {
    const rPaths = buildScenarioRoadPaths(index, hexCenter, HEX_R);

    const sSegs: Array<{ x1: number; y1: number; x2: number; y2: number; stream: string }> = [];
    const bDots: Array<{ mx: number; my: number; kind: "bridge" | "ford"; name?: string }> = [];

    for (const se of index.pack.streamEdges) {
      const c = hexCol(se.from);
      const r = hexRow(se.from);
      let matchedDir: string | null = null;
      for (const dir of DIRECTIONS) {
        if (neighborInDir(se.from, dir, cols, rows) === se.to) {
          matchedDir = dir;
          break;
        }
      }
      if (!matchedDir) continue;
      const [cx, cy] = hexCenter(c, r);
      const verts = hexVertices(cx, cy);
      const [va, vb] = DIR_EDGE_VERTS[matchedDir]!;
      const [x1, y1] = verts[va]!;
      const [x2, y2] = verts[vb]!;
      sSegs.push({ x1, y1, x2, y2, stream: se.stream });
      if (se.crossing === "bridge" || se.crossing === "ford") {
        bDots.push({
          mx: (x1 + x2) / 2,
          my: (y1 + y2) / 2,
          kind: se.crossing,
          name: se.crossingName,
        });
      }
    }

    return { roadPaths: rPaths, streamSegments: sSegs, bridgeDots: bDots };
  }, [index, cols, rows]);

  const attSet = useMemo(() => new Set(selectedAttackerIds), [selectedAttackerIds]);
  const bombSet = useMemo(() => new Set(selectedBombardIds), [selectedBombardIds]);
  const defSet = useMemo(() => new Set(selectedDefenderIds), [selectedDefenderIds]);
  const mustAttackSet = useMemo(() => new Set(mustAttackIds), [mustAttackIds]);
  const mustDefendSet = useMemo(() => new Set(mustDefendIds), [mustDefendIds]);
  const attackedDefenderSet = useMemo(
    () => new Set(state.attackedDefenderIds),
    [state.attackedDefenderIds]
  );
  const isCombatPhase = state.phase === "french_combat" || state.phase === "allied_combat";
  const replayCombatHexRoles = useMemo(() => {
    if (!replayCombat) return null;
    const map = new Map<HexId, "attacker" | "bombard" | "defender">();
    for (const u of replayCombat.attackers) map.set(u.hex, "attacker");
    for (const u of replayCombat.bombarders) map.set(u.hex, "bombard");
    for (const u of replayCombat.defenders) map.set(u.hex, "defender");
    return map;
  }, [replayCombat]);

  const highlightedParentHexes = useMemo(() => {
    if (!highlightedParentId) return null;
    const hexes: HexId[] = [];
    for (const u of state.units) {
      if (u.eliminated || u.offMap || u.hex === null) continue;
      const uDef = index.unitDefById.get(u.id);
      if (uDef?.parentId === highlightedParentId) {
        hexes.push(u.hex);
      }
    }
    return hexes.length > 0 ? hexes : null;
  }, [highlightedParentId, index.unitDefById, state.units]);

  // Engine-derived ZOC & LoC inspector overlays (only computed when toggled ON)
  const zocSets = useMemo(() => {
    if (!showZocOverlay) return null;
    return {
      french: computeZocSet(state, index, "french"),
      allied: computeZocSet(state, index, "allied"),
    };
  }, [index, showZocOverlay, state]);

  const locSets = useMemo(() => {
    if (!showLocOverlay) return null;
    const frSupplied = computeSuppliedHexes(state, index, "french");
    const alSupplied = computeSuppliedHexes(state, index, "allied");
    const isolatedUnitIds = new Set<string>([
      ...findIsolatedUnitIds(state, index, "french"),
      ...findIsolatedUnitIds(state, index, "allied"),
    ]);
    return { frSupplied, alSupplied, isolatedUnitIds };
  }, [index, showLocOverlay, state]);

  const counterSide = HEX_R * 1.18;

  // Compute active retreat unit & legal retreat target hexes for on-map orange arrows/HOLD
  const activeRetreatPrompt = useMemo(() => {
    if (!pendingCanAct || !state.pendingCombat) return null;
    if (state.pendingCombat.kind === "retreat" && state.pendingCombat.retreat) {
      const uid = state.pendingCombat.retreat.unitIds[0];
      if (!uid) return null;
      const u = state.units.find((x) => x.id === uid);
      if (!u || u.eliminated || u.hex === null) return null;
      const { empty, occupiedFriendly } = findRetreatCandidates(
        state,
        u,
        state.pendingCombat.retreat.awayHexes,
        index,
        new Set<HexId>()
      );
      return {
        unitId: uid,
        fromHex: u.hex,
        targets: empty.length > 0 ? empty : occupiedFriendly,
        optional: false,
      };
    }
    if (state.pendingCombat.kind === "bombard_retreat" && state.pendingCombat.bombardRetreat) {
      const uid = state.pendingCombat.bombardRetreat.eligibleUnitIds[0];
      if (!uid) return null;
      const u = state.units.find((x) => x.id === uid);
      if (!u || u.eliminated || u.hex === null) return null;
      const { empty } = findRetreatCandidates(
        state,
        u,
        state.pendingCombat.bombardRetreat.awayHexes,
        index,
        new Set<HexId>()
      );
      return {
        unitId: uid,
        fromHex: u.hex,
        targets: empty,
        optional: true,
      };
    }
    return null;
  }, [index, pendingCanAct, state]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: "#efe8da",
        borderRadius: 6,
        border: "1px solid #d4cab8",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          overflow: "auto",
        }}
      >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: "100%", minWidth: 960, height: "auto", display: "block" }}
      >
        <defs>
          <filter id="parent-yellow-glow" x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <rect x={0} y={0} width={width} height={height} fill="#f7f1e6" />

        {/* Base hexes */}
        <g id="hexes">
          {index.pack.hexes.map((h) => {
            const [cx, cy] = hexCenter(h.col, h.row);
            const pts = hexPointsStr(cx, cy);
            const reachCost = reachableCosts.get(h.id);
            const isAdv = advanceHexes.has(h.id);
            const isWestBank = showWestBank && index.penetrationHexSet.has(h.id);

            return (
              <g
                key={h.id}
                onClick={() => onHexClick(h.id)}
                style={{ cursor: reachCost !== undefined || isAdv ? "pointer" : "default" }}
              >
                <polygon
                  points={pts}
                  fill={hexFill(h)}
                  stroke="#9a907f"
                  strokeWidth={0.65}
                />
                {isWestBank && (
                  <polygon
                    points={pts}
                    fill="#3b82f6"
                    fillOpacity={0.09}
                    pointerEvents="none"
                  />
                )}
                {zocSets &&
                  h.terrain !== "pond" &&
                  h.terrain !== "woods" &&
                  (() => {
                    const frZ = zocSets.french.has(h.id);
                    const alZ = zocSets.allied.has(h.id);
                    if (!frZ && !alZ) return null;
                    const fill = frZ && alZ ? "#9333ea" : frZ ? "#2563eb" : "#059669";
                    const stroke = frZ && alZ ? "#7e22ce" : frZ ? "#1d4ed8" : "#047857";
                    return (
                      <polygon
                        points={pts}
                        fill={fill}
                        fillOpacity={frZ && alZ ? 0.2 : 0.14}
                        stroke={stroke}
                        strokeOpacity={0.5}
                        strokeWidth={1}
                        strokeDasharray={frZ && alZ ? "2 2" : undefined}
                        pointerEvents="none"
                      />
                    );
                  })()}
                {locSets &&
                  (() => {
                    const occ = unitByHex.get(h.id);
                    if (occ && locSets.isolatedUnitIds.has(occ.id)) {
                      return (
                        <polygon
                          points={pts}
                          fill="#f97316"
                          fillOpacity={0.28}
                          stroke="#ea580c"
                          strokeWidth={2.2}
                          className="map-prompt-pulse"
                          pointerEvents="none"
                        />
                      );
                    }
                    const frS = locSets.frSupplied.has(h.id);
                    const alS = locSets.alSupplied.has(h.id);
                    if (frS && !alS) {
                      return (
                        <polygon
                          points={pts}
                          fill="#2563eb"
                          fillOpacity={0.08}
                          pointerEvents="none"
                        />
                      );
                    }
                    if (alS && !frS) {
                      return (
                        <polygon
                          points={pts}
                          fill="#059669"
                          fillOpacity={0.08}
                          pointerEvents="none"
                        />
                      );
                    }
                    if (!frS && !alS && h.terrain !== "pond" && h.terrain !== "woods") {
                      return (
                        <polygon
                          points={pts}
                          fill="#ea580c"
                          fillOpacity={0.13}
                          stroke="#ea580c"
                          strokeOpacity={0.35}
                          strokeWidth={0.8}
                          strokeDasharray="2 2"
                          pointerEvents="none"
                        />
                      );
                    }
                    return null;
                  })()}
                {h.terrain === "building" && (
                  <rect
                    x={cx - 6}
                    y={cy - 4}
                    width={12}
                    height={8}
                    fill="#2b3a4a"
                    opacity={0.75}
                    rx={1}
                    pointerEvents="none"
                  />
                )}
                {h.terrain === "walled" && (
                  <rect
                    x={cx - 8}
                    y={cy - 9}
                    width={16}
                    height={18}
                    fill="none"
                    stroke="#2f4f2f"
                    strokeWidth={1.8}
                    pointerEvents="none"
                  />
                )}
                {h.terrain === "fortified" && (
                  <polygon
                    points={`${cx},${cy - 9} ${cx + 9},${cy + 6} ${cx - 9},${cy + 6}`}
                    fill="none"
                    stroke="#7c2d12"
                    strokeWidth={1.8}
                    pointerEvents="none"
                  />
                )}
                {reachCost !== undefined && (
                  <>
                    <polygon
                      points={pts}
                      fill="#22c55e"
                      fillOpacity={0.22}
                      stroke="#16a34a"
                      strokeOpacity={0.55}
                      strokeWidth={1.1}
                    />
                    <text
                      x={cx}
                      y={cy + 3.5}
                      textAnchor="middle"
                      fontSize={8.5}
                      fontWeight={600}
                      fill="#14532d"
                      fillOpacity={0.42}
                      pointerEvents="none"
                    >
                      {reachCost}
                    </text>
                  </>
                )}
                {(() => {
                  const occ = unitByHex.get(h.id);
                  if (!occ) return null;
                  if (mustDefendSet.has(occ.id)) {
                    return (
                      <polygon
                        points={pts}
                        fill="#ef4444"
                        fillOpacity={0.18}
                        stroke="#dc2626"
                        strokeWidth={1.6}
                        strokeDasharray="3 2"
                        pointerEvents="none"
                      />
                    );
                  }
                  if (mustAttackSet.has(occ.id)) {
                    return (
                      <polygon
                        points={pts}
                        fill="#f59e0b"
                        fillOpacity={0.18}
                        stroke="#d97706"
                        strokeWidth={1.6}
                        strokeDasharray="3 2"
                        pointerEvents="none"
                      />
                    );
                  }
                  return null;
                })()}
                {replayCombatHexRoles?.has(h.id) &&
                  (() => {
                    const role = replayCombatHexRoles.get(h.id)!;
                    const color =
                      role === "attacker"
                        ? "#38bdf8"
                        : role === "bombard"
                          ? "#c084fc"
                          : "#ef4444";
                    return (
                      <polygon
                        points={pts}
                        fill={color}
                        fillOpacity={0.22}
                        stroke={color}
                        strokeWidth={2.0}
                        pointerEvents="none"
                      />
                    );
                  })()}
                {isAdv && (
                  <polygon
                    points={pts}
                    fill="#2563eb"
                    fillOpacity={0.32}
                    stroke="#1d4ed8"
                    strokeWidth={2.2}
                  />
                )}
                {showHexIds && (
                  <text
                    x={cx}
                    y={cy - HEX_R * 0.56}
                    textAnchor="middle"
                    fontSize={6.2}
                    fill="#8a8172"
                    pointerEvents="none"
                  >
                    {String(h.id).padStart(4, "0")}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* LoC Supply Edge Banners (when LoC Inspector Overlay is active) */}
        {locSets && (() => {
          const frEdge = index.pack.objectives.frenchLocEdge;
          const alEdges = index.pack.objectives.alliedLocEdges;
          const alLabel = (index.pack.alliedLabel ?? "Allied").toUpperCase();
          const renderEdgeBar = (
            edge: "north" | "south" | "east" | "west",
            fill: string,
            textFill: string,
            label: string,
            key: string
          ) => {
            if (edge === "west") {
              return (
                <g key={key}>
                  <rect x={8} y={PAD_Y} width={7} height={height - PAD_Y * 2} rx={3} fill={fill} opacity={0.65} />
                  <text x={11.5} y={height / 2} textAnchor="middle" fontSize={8} fontWeight={800} fill={textFill} transform={`rotate(-90 11.5 ${height / 2})`} dy={-8}>
                    {label}
                  </text>
                </g>
              );
            }
            if (edge === "east") {
              return (
                <g key={key}>
                  <rect x={width - 15} y={PAD_Y} width={7} height={height - PAD_Y * 2} rx={3} fill={fill} opacity={0.65} />
                  <text x={width - 11.5} y={height / 2} textAnchor="middle" fontSize={8} fontWeight={800} fill={textFill} transform={`rotate(90 ${width - 11.5} ${height / 2})`} dy={-8}>
                    {label}
                  </text>
                </g>
              );
            }
            if (edge === "north") {
              return (
                <g key={key}>
                  <rect x={PAD_X} y={8} width={width - PAD_X * 2} height={7} rx={3} fill={fill} opacity={0.65} />
                  <text x={width / 2} y={24} textAnchor="middle" fontSize={8} fontWeight={800} fill={textFill}>
                    {label}
                  </text>
                </g>
              );
            }
            return (
              <g key={key}>
                <rect x={PAD_X} y={height - 15} width={width - PAD_X * 2} height={7} rx={3} fill={fill} opacity={0.65} />
                <text x={width / 2} y={height - 20} textAnchor="middle" fontSize={8} fontWeight={800} fill={textFill}>
                  {label}
                </text>
              </g>
            );
          };
          return (
            <g id="loc-edge-bars" pointerEvents="none">
              {renderEdgeBar(frEdge, "#2563eb", "#1d4ed8", `FRENCH LoC EDGE (${frEdge.toUpperCase()})`, `fr-${frEdge}`)}
              {alEdges.map((ae) =>
                renderEdgeBar(ae, "#059669", "#047857", `${alLabel} LoC EDGE (${ae.toUpperCase()})`, `al-${ae}`)
              )}
            </g>
          );
        })()}

        {/* Roads (smooth cubic-Bezier curves matching the standalone cartographic maps) */}
        <g
          id="roads"
          fill="none"
          stroke="#8a5a2b"
          strokeWidth={2.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.85}
          pointerEvents="none"
        >
          {roadPaths.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>

        {/* Streams */}
        <g id="streams" stroke="#2a6fbf" strokeWidth={3.8} strokeLinecap="round" pointerEvents="none">
          {streamSegments.map((s, i) => (
            <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
          ))}
        </g>

        {/* VC Objective Hex Overlays */}
        {showVcOverlays && (
          <g id="vc-markers" pointerEvents="none">
            {index.pack.hexes
              .filter((h) => h.objectiveTag !== undefined)
              .map((h) => {
                const [cx, cy] = hexCenter(h.col, h.row);
                const owner = state.objectiveControl[h.id];
                const isPrimary = h.objectiveTag === "pratzen" || h.objectiveTag === "primary_obj";
                const alShort = index.pack.alliedLabel === "Prussian" ? "PR" : "AL";
                const ringColor = isPrimary
                  ? "#d97706"
                  : h.objectiveTag === "allied_obj"
                    ? "#dc2626"
                    : "#1d4ed8";
                const tagText =
                  h.objectiveTag === "pratzen"
                    ? "★ PRATZEN"
                    : h.objectiveTag === "primary_obj"
                      ? "★ KEY OBJ"
                      : h.objectiveTag === "allied_obj"
                        ? `◆ ${alShort} OBJ`
                        : "◆ FR OBJ";
                return (
                  <g key={`vc-${h.id}`}>
                    <polygon
                      points={hexPointsStr(cx, cy)}
                      fill="none"
                      stroke={ringColor}
                      strokeWidth={2.6}
                      strokeDasharray={isPrimary ? undefined : "4 2"}
                    />
                    <rect
                      x={cx - 21}
                      y={cy - HEX_R - 5}
                      width={42}
                      height={11}
                      rx={3}
                      fill={owner === "french" ? "#1B4F9C" : "#b91c1c"}
                      stroke="#ffffff"
                      strokeWidth={0.8}
                    />
                    <text
                      x={cx}
                      y={cy - HEX_R + 3}
                      textAnchor="middle"
                      fontSize={6.5}
                      fontWeight={700}
                      fill="#ffffff"
                    >
                      {tagText}
                    </text>
                  </g>
                );
              })}
          </g>
        )}

        {/* Place Labels */}
        <g id="place-labels" pointerEvents="none">
          {index.pack.hexes
            .filter((h) => Boolean(h.label))
            .map((h) => {
              const [cx, cy] = hexCenter(h.col, h.row);
              const occupied = unitByHex.has(h.id);
              return (
                <text
                  key={`lbl-${h.id}`}
                  x={cx}
                  y={occupied ? cy + HEX_R * 0.92 : cy + 12}
                  textAnchor="middle"
                  fontSize={7.5}
                  fontWeight={700}
                  fill="#2a241c"
                  stroke="#f7f1e6"
                  strokeWidth={2.2}
                  paintOrder="stroke"
                >
                  {h.label}
                </text>
              );
            })}
        </g>

        {/* Entry Hex Markers */}
        <g id="entry-markers" pointerEvents="none">
          {[
            { hex: 127, text: "T2 Friant" },
            { hex: 108, text: "T3 Bernad." },
          ].map((e) => {
            const [cx, cy] = hexCenter(hexCol(e.hex), hexRow(e.hex));
            return (
              <g key={e.hex}>
                <circle cx={cx - HEX_R * 0.7} cy={cy} r={3.5} fill="#1B4F9C" />
                <text
                  x={cx - HEX_R * 0.7}
                  y={cy - 6}
                  textAnchor="start"
                  fontSize={7}
                  fontWeight={700}
                  fill="#1B4F9C"
                  stroke="#f7f1e6"
                  strokeWidth={2}
                  paintOrder="stroke"
                >
                  {e.text}
                </text>
              </g>
            );
          })}
        </g>

        {/* Bridges & Fords (drawn above place labels so crossing markers are never obscured) */}
        <g id="bridges" pointerEvents="none">
          {bridgeDots.map((b, i) =>
            b.kind === "ford" ? (
              <g key={i}>
                <circle
                  cx={b.mx}
                  cy={b.my}
                  r={6.0}
                  fill="#fde68a"
                  stroke="#92400e"
                  strokeWidth={1.6}
                />
                <text
                  x={b.mx}
                  y={b.my + 0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={7.8}
                  fontWeight={800}
                  fill="#78350f"
                >
                  F
                </text>
              </g>
            ) : (
              <circle
                key={i}
                cx={b.mx}
                cy={b.my}
                r={5.0}
                fill="#ffffff"
                stroke="#1a1a1a"
                strokeWidth={1.6}
              />
            )
          )}
        </g>

        {/* Throbbing yellow hex glow behind constituent units of a selected OOB parent echelon */}
        {highlightedParentHexes && (
          <g
            id="parent-echelon-highlight"
            data-testid="parent-echelon-highlight"
            className="parent-hex-throb"
            pointerEvents="none"
          >
            {highlightedParentHexes.map((hid) => {
              const [cx, cy] = hexCenter(hexCol(hid), hexRow(hid));
              const pts = hexPointsStr(cx, cy);
              return (
                <g key={`ph-${hid}`} filter="url(#parent-yellow-glow)">
                  <polygon
                    points={pts}
                    fill="#fde047"
                    fillOpacity={0.58}
                    stroke="#facc15"
                    strokeWidth={3.0}
                  />
                  <circle cx={cx} cy={cy} r={HEX_R * 0.72} fill="#fef08a" fillOpacity={0.45} />
                </g>
              );
            })}
          </g>
        )}

        {/* Units */}
        <g id="units">
          {state.units
            .filter((u) => !u.eliminated && !u.offMap && u.hex !== null)
            .map((u) => {
              const uDef = index.unitDefById.get(u.id)!;
              const pDef = index.parentDefById.get(uDef.parentId)!;
              const pSt = state.parents[uDef.parentId]!;
              const [cx, cy] = hexCenter(hexCol(u.hex!), hexRow(u.hex!));
              const { bg, fg, border } = unitColors(uDef.nationality);
              const x = cx - counterSide / 2;
              const y = cy - counterSide / 2;
              const isSelected = selectedUnitId === u.id;
              const isAtt = attSet.has(u.id);
              const isBomb = bombSet.has(u.id);
              const isDef = defSet.has(u.id);
              const isReplayMoved =
                replayMovePath !== null && replayMovePath.unitId === u.id;
              const replayMoveRingColor = isReplayMoved
                ? replayMovePath.kind === "retreat"
                  ? "#ff9800"
                  : replayMovePath.kind === "advance"
                    ? "#26c6da"
                    : "#facc15"
                : null;
              const isMustAttack = mustAttackSet.has(u.id);
              const isMustDefend = mustDefendSet.has(u.id);
              const isSpentInCombat =
                isCombatPhase &&
                !(isAtt || isBomb || isDef) &&
                (u.hasAttacked || attackedDefenderSet.has(u.id));
              const ring = isSelected
                ? "#facc15"
                : isAtt
                  ? "#38bdf8"
                  : isBomb
                    ? "#c084fc"
                    : isDef
                      ? "#ef4444"
                      : replayMoveRingColor;
              const obligationRing =
                !ring && isMustDefend
                  ? "#ef4444"
                  : !ring && isMustAttack
                    ? "#f59e0b"
                    : null;

              const fw = counterSide * 0.46;
              const fh = counterSide * 0.25;
              const fx = x + (counterSide - fw) / 2;
              const fy = y + counterSide * 0.16;

              return (
                <g
                  key={u.id}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onUnitClick(u.id, u.hex!);
                  }}
                  style={{ cursor: isSpentInCombat ? "not-allowed" : "pointer" }}
                >
                  <title>
                    {`${uDef.designation} (${uDef.combatStrength}-${uDef.movementAllowance}) · ${pDef.name}${
                      isMustDefend
                        ? " · MUST BE ATTACKED"
                        : isMustAttack
                          ? " · MUST ATTACK"
                          : isSpentInCombat
                            ? " · Already participated in combat this phase"
                            : ""
                    }`}
                  </title>
                  {ring && (
                    <rect
                      x={x - 2.5}
                      y={y - 2.5}
                      width={counterSide + 5}
                      height={counterSide + 5}
                      rx={3}
                      fill="none"
                      stroke={ring}
                      strokeWidth={2.8}
                    />
                  )}
                  {obligationRing && (
                    <rect
                      x={x - 2.4}
                      y={y - 2.4}
                      width={counterSide + 4.8}
                      height={counterSide + 4.8}
                      rx={3}
                      fill="none"
                      stroke={obligationRing}
                      strokeWidth={2.1}
                      strokeDasharray="3 2"
                      className="map-prompt-pulse"
                      pointerEvents="none"
                    />
                  )}
                  <rect
                    x={x}
                    y={y}
                    width={counterSide}
                    height={counterSide}
                    rx={2}
                    fill={bg}
                    stroke={border}
                    strokeWidth={uDef.nationality === "french" ? 0.85 : 1.1}
                    opacity={isSpentInCombat ? 0.58 : 1}
                  />
                  {/* NATO frame */}
                  <rect
                    x={fx}
                    y={fy}
                    width={fw}
                    height={fh}
                    fill="none"
                    stroke={fg}
                    strokeWidth={1}
                  />
                  {uDef.type === "infantry" && (
                    <>
                      <line x1={fx} y1={fy} x2={fx + fw} y2={fy + fh} stroke={fg} strokeWidth={1} />
                      <line x1={fx} y1={fy + fh} x2={fx + fw} y2={fy} stroke={fg} strokeWidth={1} />
                    </>
                  )}
                  {uDef.type === "cavalry" && (
                    <line x1={fx} y1={fy + fh} x2={fx + fw} y2={fy} stroke={fg} strokeWidth={1.1} />
                  )}
                  {uDef.type === "artillery" && (
                    <circle cx={fx + fw / 2} cy={fy + fh / 2} r={2.2} fill={fg} />
                  )}
                  <text
                    x={cx}
                    y={y + counterSide * 0.61}
                    textAnchor="middle"
                    fontSize={5.8}
                    fontWeight={700}
                    fill={fg}
                  >
                    {uDef.designation.slice(0, 9)}
                  </text>
                  <text
                    x={cx}
                    y={y + counterSide * 0.76}
                    textAnchor="middle"
                    fontSize={4.8}
                    fill={fg}
                    opacity={0.85}
                  >
                    {pDef.shortLabel}
                  </text>
                  <text
                    x={x + 2.4}
                    y={y + counterSide - 2}
                    textAnchor="start"
                    fontSize={7.2}
                    fontWeight={800}
                    fill={fg}
                  >
                    {uDef.combatStrength}
                  </text>
                  <text
                    x={x + counterSide - 2.4}
                    y={y + counterSide - 2}
                    textAnchor="end"
                    fontSize={7.2}
                    fontWeight={800}
                    fill={fg}
                  >
                    {uDef.movementAllowance}
                  </text>

                  {/* Demoralized / Isolated status pips */}
                  {pSt.demoralized && (
                    <g>
                      <circle cx={x + counterSide} cy={y} r={5.2} fill="#dc2626" stroke="#fff" strokeWidth={0.8} />
                      <text x={x + counterSide} y={y + 2.4} textAnchor="middle" fontSize={7} fontWeight={800} fill="#fff">
                        !
                      </text>
                    </g>
                  )}
                  {pSt.isolated && (
                    <g>
                      <circle cx={x} cy={y} r={5.2} fill="#ea580c" stroke="#fff" strokeWidth={0.8} />
                      <text x={x} y={y + 2.3} textAnchor="middle" fontSize={6.5} fontWeight={800} fill="#fff">
                        ⊘
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
        </g>

        {/* Replay Visualization Overlays (Movement Path Arrow & Combat Engagement Details) */}
        {replayMovePath &&
          replayMovePath.hexes.length >= 2 &&
          (() => {
            const pts = replayMovePath.hexes.map((hid) =>
              hexCenter(hexCol(hid), hexRow(hid))
            );
            const first = pts[0]!;
            const prev = pts[pts.length - 2]!;
            const last = pts[pts.length - 1]!;
            const dx = last[0] - prev[0];
            const dy = last[1] - prev[1];
            const segLen = Math.hypot(dx, dy) || 1;
            const ux = dx / segLen;
            const uy = dy / segLen;

            // Stop arrowhead cleanly at the edge of the destination counter so its numbers stay readable
            const tipBack = Math.min(segLen * 0.42, counterSide * 0.56);
            const shaftBack = Math.min(segLen * 0.62, tipBack + 6.5);
            const tipX = last[0] - ux * tipBack;
            const tipY = last[1] - uy * tipBack;
            const shaftEndX = last[0] - ux * shaftBack;
            const shaftEndY = last[1] - uy * shaftBack;
            const deg = (Math.atan2(dy, dx) * 180) / Math.PI;

            const shaftPts: Array<[number, number]> = [
              ...pts.slice(0, -1),
              [shaftEndX, shaftEndY],
            ];
            const polylineStr = shaftPts
              .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
              .join(" ");

            const accent =
              replayMovePath.kind === "retreat"
                ? "#ff9800"
                : replayMovePath.kind === "advance"
                  ? "#26c6da"
                  : "#facc15";
            const isDashed = replayMovePath.kind === "retreat";

            return (
              <g id="replay-move-path" data-testid="replay-move-path" pointerEvents="none">
                {/* Origin hex dashed footprint */}
                <polygon
                  points={hexPointsStr(first[0], first[1])}
                  fill={accent}
                  fillOpacity={0.14}
                  stroke={accent}
                  strokeWidth={1.8}
                  strokeDasharray="4 2.5"
                />

                {/* Soft semi-transparent gray casing for subtle legibility without heavy dark outlines */}
                <polyline
                  points={polylineStr}
                  fill="none"
                  stroke="rgba(100, 116, 139, 0.35)"
                  strokeWidth={5.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={isDashed ? "7 5" : undefined}
                />
                {/* Vivid inner movement shaft */}
                <polyline
                  points={polylineStr}
                  fill="none"
                  stroke={accent}
                  strokeWidth={3.1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={isDashed ? "7 5" : undefined}
                />

                {/* Intermediate hex center waypoints */}
                {pts.slice(1, -1).map(([wx, wy], i) => (
                  <circle
                    key={`wp-${i}`}
                    cx={wx}
                    cy={wy}
                    r={3.0}
                    fill={accent}
                    stroke="rgba(100, 116, 139, 0.45)"
                    strokeWidth={1.1}
                  />
                ))}

                {/* Origin dot */}
                <circle
                  cx={first[0]}
                  cy={first[1]}
                  r={4.8}
                  fill={accent}
                  stroke="rgba(100, 116, 139, 0.5)"
                  strokeWidth={1.5}
                />
                <circle cx={first[0]} cy={first[1]} r={2.0} fill="#ffffff" />

                {/* Directional arrowhead pointing into destination counter */}
                <g transform={`translate(${tipX.toFixed(1)}, ${tipY.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
                  <polygon
                    points="-11,-6.2 1.8,0 -11,6.2 -7.8,0"
                    fill={accent}
                    stroke="rgba(100, 116, 139, 0.48)"
                    strokeWidth={1.1}
                    strokeLinejoin="round"
                  />
                </g>
              </g>
            );
          })()}

        {replayCombat && (
          <g id="replay-combat-overlay" data-testid="replay-combat-overlay" pointerEvents="none">
            {/* Bombardment sightlines from artillery batteries to target hexes */}
            {replayCombat.bombarders.flatMap((b) => {
              const [bx, by] = hexCenter(hexCol(b.hex), hexRow(b.hex));
              return replayCombat.defenders.map((d) => {
                const [dx, dy] = hexCenter(hexCol(d.hex), hexRow(d.hex));
                return (
                  <g key={`bomb-line-${b.id}-${d.id}`}>
                    <line
                      x1={bx}
                      y1={by}
                      x2={dx}
                      y2={dy}
                      stroke="rgba(20, 17, 15, 0.72)"
                      strokeWidth={3.6}
                      strokeDasharray="6 4"
                      strokeLinecap="round"
                    />
                    <line
                      x1={bx}
                      y1={by}
                      x2={dx}
                      y2={dy}
                      stroke="#c084fc"
                      strokeWidth={1.9}
                      strokeDasharray="6 4"
                      strokeLinecap="round"
                    />
                  </g>
                );
              });
            })}

            {/* Ghost counter badges for units eliminated in this combat step */}
            {[
              ...replayCombat.attackers.map((u) => ({ u, role: "attacker" as const })),
              ...replayCombat.defenders.map((u) => ({ u, role: "defender" as const })),
            ]
              .filter(({ u }) => u.eliminatedInCombat && !unitByHex.has(u.hex))
              .map(({ u, role }) => {
                const [cx, cy] = hexCenter(hexCol(u.hex), hexRow(u.hex));
                const ringColor = role === "defender" ? "#ef4444" : "#38bdf8";
                const gx = cx - counterSide / 2;
                const gy = cy - counterSide / 2;
                return (
                  <g key={`elim-${u.id}`} data-testid={`replay-elim-marker-${u.id}`}>
                    <rect
                      x={gx - 2.5}
                      y={gy - 2.5}
                      width={counterSide + 5}
                      height={counterSide + 5}
                      rx={3}
                      fill="rgba(24, 20, 18, 0.52)"
                      stroke={ringColor}
                      strokeWidth={2.4}
                      strokeDasharray="3.5 2"
                    />
                    <line
                      x1={gx + 4}
                      y1={gy + 4}
                      x2={gx + counterSide - 4}
                      y2={gy + counterSide - 4}
                      stroke={ringColor}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      opacity={0.85}
                    />
                    <line
                      x1={gx + counterSide - 4}
                      y1={gy + 4}
                      x2={gx + 4}
                      y2={gy + counterSide - 4}
                      stroke={ringColor}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      opacity={0.85}
                    />
                    <text
                      x={cx}
                      y={gy + counterSide + 8.5}
                      textAnchor="middle"
                      fontSize={6.2}
                      fontWeight={800}
                      fill="#ffffff"
                      stroke="#14110f"
                      strokeWidth={2.2}
                      paintOrder="stroke"
                    >
                      {u.designation.slice(0, 10)} ✕
                    </text>
                  </g>
                );
              })}
          </g>
        )}

        {/*
          Interactive on-map Retreat & Advance prompts (drawn above unit counters, NaW style):
          - Pulsing orange hex-side arrows for mandatory/optional retreats + pulsing HOLD pill for optional bombard retreat
          - Pulsing cyan hex-side arrows for every eligible advancing unit + pulsing HOLD pill inside vacated hexes
        */}
        {pendingCanAct && (activeRetreatPrompt || (state.pendingCombat?.kind === "advance" && state.pendingCombat.advance)) && (
          <g data-testid="map-pending-prompts">
            {activeRetreatPrompt &&
              (() => {
                const [fx, fy] = hexCenter(
                  hexCol(activeRetreatPrompt.fromHex),
                  hexRow(activeRetreatPrompt.fromHex)
                );
                const uLabel =
                  index.unitDefById.get(activeRetreatPrompt.unitId)?.designation ??
                  activeRetreatPrompt.unitId;
                return (
                  <g data-testid="map-retreat-prompts">
                    <circle
                      cx={fx}
                      cy={fy}
                      r={HEX_R * 0.85}
                      fill="none"
                      stroke="#ffb74d"
                      strokeWidth={2}
                      strokeDasharray="3 2"
                      className="map-prompt-pulse"
                      pointerEvents="none"
                    />
                    {activeRetreatPrompt.targets.map((destHex) => {
                      const [tx, ty] = hexCenter(hexCol(destHex), hexRow(destHex));
                      const mx = (fx + tx) / 2;
                      const my = (fy + ty) / 2;
                      const deg = (Math.atan2(ty - fy, tx - fx) * 180) / Math.PI;
                      return (
                        <g
                          key={`ret-arr-${activeRetreatPrompt.unitId}-${destHex}`}
                          transform={`translate(${mx.toFixed(1)}, ${my.toFixed(1)}) rotate(${deg.toFixed(1)})`}
                          className="map-prompt-pulse"
                          style={{ cursor: "pointer" }}
                          data-testid={`map-retreat-arrow-${destHex}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onRetreatChoice?.(activeRetreatPrompt.unitId, destHex);
                          }}
                        >
                          <title>
                            Retreat {uLabel} → {String(destHex).padStart(4, "0")}
                          </title>
                          <circle r={12} fill="transparent" />
                          <polygon
                            points="-7,-4.6 1,-4.6 1,-8 9.8,0 1,8 1,4.6 -7,4.6"
                            fill="#ff9800"
                            stroke="#1c140d"
                            strokeWidth={1.35}
                            strokeLinejoin="round"
                          />
                        </g>
                      );
                    })}
                    {activeRetreatPrompt.optional && (
                      <g
                        className="map-prompt-pulse"
                        style={{ cursor: "pointer" }}
                        data-testid="map-retreat-hold"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRetreatChoice?.(activeRetreatPrompt.unitId, null);
                        }}
                      >
                        <title>Hold position (decline optional bombard retreat for {uLabel})</title>
                        <rect
                          x={fx - 17}
                          y={fy - 7}
                          width={34}
                          height={14}
                          rx={3.5}
                          fill="rgba(22, 18, 14, 0.92)"
                          stroke="#ffb74d"
                          strokeWidth={1.3}
                        />
                        <text
                          x={fx}
                          y={fy + 0.5}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={7.6}
                          fontWeight={800}
                          letterSpacing={0.5}
                          fill="#fff3e0"
                        >
                          HOLD
                        </text>
                      </g>
                    )}
                  </g>
                );
              })()}

            {state.pendingCombat?.kind === "advance" &&
              state.pendingCombat.advance &&
              (() => {
                const adv = state.pendingCombat.advance;
                const fallbackUnitId = adv.eligibleUnitIds[0] ?? null;
                return (
                  <g data-testid="map-advance-prompts">
                    {adv.eligibleUnitIds.map((uid) => {
                      const u = state.units.find((x) => x.id === uid);
                      if (!u || u.eliminated || u.hex === null) return null;
                      const [fx, fy] = hexCenter(hexCol(u.hex), hexRow(u.hex));
                      const uDef = index.unitDefById.get(uid);
                      const uLabel = uDef?.designation ?? uid;
                      return adv.vacatedHexes
                        .filter(
                          (vh) =>
                            !unitByHex.has(vh) &&
                            areInContact(u.hex!, vh, index) &&
                            index.canCrossEdge(u.hex!, vh, uDef?.type)
                        )
                        .map((targetHex) => {
                          const [tx, ty] = hexCenter(hexCol(targetHex), hexRow(targetHex));
                          const mx = (fx + tx) / 2;
                          const my = (fy + ty) / 2;
                          const deg = (Math.atan2(ty - fy, tx - fx) * 180) / Math.PI;
                          return (
                            <g
                              key={`adv-arr-${uid}-${targetHex}`}
                              transform={`translate(${mx.toFixed(1)}, ${my.toFixed(1)}) rotate(${deg.toFixed(1)})`}
                              className="map-prompt-pulse"
                              style={{ cursor: "pointer" }}
                              data-testid={`map-advance-arrow-${uid}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onAdvanceChoice?.(uid, targetHex);
                              }}
                            >
                              <title>
                                Advance {uLabel} → {String(targetHex).padStart(4, "0")}
                              </title>
                              <circle r={12} fill="transparent" />
                              <polygon
                                points="-7,-4.6 1,-4.6 1,-8 9.8,0 1,8 1,4.6 -7,4.6"
                                fill="#26c6da"
                                stroke="#0c1c20"
                                strokeWidth={1.35}
                                strokeLinejoin="round"
                              />
                            </g>
                          );
                        });
                    })}
                    {fallbackUnitId &&
                      adv.vacatedHexes
                        .filter((vh) => !unitByHex.has(vh))
                        .map((targetHex) => {
                          const [tx, ty] = hexCenter(hexCol(targetHex), hexRow(targetHex));
                          return (
                            <g
                              key={`adv-hold-${targetHex}`}
                              className="map-prompt-pulse"
                              style={{ cursor: "pointer" }}
                              data-testid="map-advance-hold"
                              onClick={(e) => {
                                e.stopPropagation();
                                onAdvanceChoice?.(fallbackUnitId, null);
                              }}
                            >
                              <title>
                                Hold (decline advance into {String(targetHex).padStart(4, "0")})
                              </title>
                              <rect
                                x={tx - 17}
                                y={ty - 7}
                                width={34}
                                height={14}
                                rx={3.5}
                                fill="rgba(16, 26, 30, 0.92)"
                                stroke="#4dd0e1"
                                strokeWidth={1.3}
                              />
                              <text
                                x={tx}
                                y={ty + 0.5}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize={7.6}
                                fontWeight={800}
                                letterSpacing={0.5}
                                fill="#e0f7fa"
                              >
                                HOLD
                              </text>
                            </g>
                          );
                        })}
                  </g>
                );
              })()}
          </g>
        )}
      </svg>
      </div>

      {/* Docked lower-right viewport overlay (1979 CRT inset with odds-column selector) */}
      {bottomRightOverlay && (
        <div
          style={{
            position: "absolute",
            right: 20,
            bottom: 16,
            zIndex: 35,
            pointerEvents: "auto",
          }}
        >
          {bottomRightOverlay}
        </div>
      )}
    </div>
  );
}
