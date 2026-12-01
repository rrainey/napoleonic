"use client";

import { useState } from "react";
import {
  ActionIcon,
  Badge,
  Box,
  Group,
  Paper,
  Stack,
  Table,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  CRT_1979,
  ODDS_COLUMNS,
  type CombatResultCode,
} from "@napoleonic/engine";
import type { ReplayCombatSummary } from "./replayVisuals";

const RESULT_TEXT_COLOR: Record<CombatResultCode, string> = {
  Ae: "#ef9a9a",
  Ar: "#ffcc80",
  Ee: "#ce93d8",
  Dr: "#a5d6a7",
  De: "#81c784",
};

const RESULT_BADGE_COLOR: Record<CombatResultCode, string> = {
  Ae: "red",
  Ar: "orange",
  Ee: "grape",
  Dr: "teal",
  De: "green",
};

const RESULT_LONG_LABEL: Record<CombatResultCode, string> = {
  Ae: "Attacker Eliminated",
  Ar: "Attacker Retreats",
  Ee: "Exchange",
  Dr: "Defender Retreats",
  De: "Defender Eliminated",
};

const RESULT_CELL_BG: Record<CombatResultCode, string> = {
  Ae: "#dc2626",
  Ar: "#ea580c",
  Ee: "#9333ea",
  Dr: "#16a34a",
  De: "#15803d",
};

export interface ReplayCombatPopupProps {
  combat: ReplayCombatSummary;
}

/**
 * Floating replay combat summary pop-up — docked cleanly in the lower-right map overlay slot
 * during combat replay steps. Summarizes engaged forces, odds calculation, active modifiers,
 * actual die roll, and highlights both the active CRT column and the exact rolled cell.
 */
export function ReplayCombatPopup({ combat }: ReplayCombatPopupProps) {
  const [collapsed, setCollapsed] = useState(false);

  const finalColIdx = ODDS_COLUMNS.indexOf(combat.finalColumn);
  const baseColIdx = ODDS_COLUMNS.indexOf(combat.baseColumn);
  const rolledDieIdx = combat.die - 1;
  const shifted = baseColIdx !== finalColIdx;

  return (
    <Paper
      data-testid="replay-combat-popup"
      shadow="xl"
      withBorder
      radius="md"
      p={0}
      style={{
        position: "relative",
        zIndex: 35,
        width: collapsed ? 270 : "min(450px, calc(100vw - 460px))",
        background: "rgba(20, 17, 15, 0.95)",
        backdropFilter: "blur(5px)",
        borderColor: "rgba(250, 204, 21, 0.85)",
        borderWidth: 1.5,
        userSelect: "none",
      }}
    >
      {/* Header Banner */}
      <Group
        justify="space-between"
        px="xs"
        py={5}
        gap={6}
        wrap="nowrap"
        style={{
          borderBottom: collapsed ? undefined : "1px solid #3f3b36",
          background: "rgba(38, 32, 27, 0.96)",
          borderRadius: collapsed ? "6px" : "6px 6px 0 0",
        }}
      >
        <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
          <Text size="xs" fw={800} c="yellow.3" style={{ whiteSpace: "nowrap" }}>
            {combat.isPureBombardment ? "BOMBARDMENT" : "COMBAT"}
          </Text>
          <Badge
            size="xs"
            color={combat.attackerSide === "french" ? "blue" : "teal"}
            variant="light"
          >
            {combat.attackerSide === "french" ? "FR" : "AL"}
          </Badge>
          <Badge
            size="xs"
            color="gray"
            variant="filled"
            data-testid="replay-combat-die"
            style={{
              background: "#292524",
              border: "1px solid #facc15",
              color: "#fef08a",
              fontWeight: 800,
            }}
          >
            d6 = {combat.die}
          </Badge>
          <Badge
            size="xs"
            color={RESULT_BADGE_COLOR[combat.result]}
            variant="filled"
            data-testid="replay-combat-result"
          >
            {combat.result}
            {!collapsed ? ` · ${RESULT_LONG_LABEL[combat.result]}` : ""}
          </Badge>
        </Group>

        <Tooltip label={collapsed ? "Expand Combat Summary" : "Minimize Combat Summary"}>
          <ActionIcon
            size="xs"
            variant="subtle"
            color="gray"
            data-testid="replay-combat-toggle"
            aria-label={collapsed ? "Expand Combat Summary" : "Minimize Combat Summary"}
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed((c) => !c);
            }}
          >
            <Text size="xs" fw={700} lh={1} c="gray.3">
              {collapsed ? "+" : "−"}
            </Text>
          </ActionIcon>
        </Tooltip>
      </Group>

      {!collapsed && (
        <Stack gap={6} px={10} py={7}>
          {/* Engaged Units (color-coded to match board rings) */}
          <Group gap={5} wrap="wrap" align="center">
            {combat.attackers.map((u) => (
              <Badge
                key={`att-${u.id}`}
                size="xs"
                variant="outline"
                style={{
                  borderColor: "#38bdf8",
                  color: "#bae6fd",
                  background: "rgba(56, 189, 248, 0.12)",
                  textTransform: "none",
                }}
              >
                {u.designation} ({u.combatStrength})
                {u.eliminatedInCombat ? " ✕" : ""}
              </Badge>
            ))}
            {combat.bombarders.map((u) => (
              <Badge
                key={`bomb-${u.id}`}
                size="xs"
                variant="outline"
                style={{
                  borderColor: "#c084fc",
                  color: "#e9d5ff",
                  background: "rgba(192, 132, 252, 0.14)",
                  textTransform: "none",
                }}
              >
                Art: {u.designation} ({u.combatStrength})
              </Badge>
            ))}
            <Text size="10px" fw={800} c="gray.4">
              vs
            </Text>
            {combat.defenders.map((u) => (
              <Badge
                key={`def-${u.id}`}
                size="xs"
                variant="outline"
                style={{
                  borderColor: "#ef4444",
                  color: "#fecaca",
                  background: "rgba(239, 68, 68, 0.14)",
                  textTransform: "none",
                }}
              >
                {u.designation} (
                {u.doubledTerrain
                  ? `${u.combatStrength}×2=${u.effectiveStrength}`
                  : u.combatStrength}
                ){u.eliminatedInCombat ? " ✕" : ""}
              </Badge>
            ))}
          </Group>

          {/* Odds Breakdown & Active Modifiers */}
          <Box
            px={7}
            py={5}
            style={{
              background: "rgba(255, 255, 255, 0.04)",
              borderRadius: 4,
              border: "1px solid rgba(120, 113, 108, 0.35)",
            }}
          >
            <Group justify="space-between" gap={6} wrap="nowrap">
              <Text size="11px" fw={700} c="gray.1">
                ATK {combat.attackStrength}
                {combat.bombardAttackStrength > 0 && combat.meleeAttackStrength > 0
                  ? ` (${combat.meleeAttackStrength}+${combat.bombardAttackStrength})`
                  : ""}{" "}
                vs DEF {combat.defenseStrength}
                {combat.defenseStrength !== combat.printedDefenseStrength
                  ? ` (${combat.printedDefenseStrength} raw)`
                  : ""}
              </Text>
              <Group gap={4} wrap="nowrap">
                {shifted && (
                  <>
                    <Badge
                      size="xs"
                      variant="outline"
                      style={{
                        borderColor: "rgba(168, 162, 158, 0.55)",
                        color: "#d6d3d1",
                        background: "rgba(168, 162, 158, 0.12)",
                      }}
                    >
                      Base {combat.baseColumn}
                    </Badge>
                    <Text size="11px" c="yellow.4" fw={800}>
                      ⇒
                    </Text>
                  </>
                )}
                <Badge size="xs" color="yellow" variant="filled" c="dark.9">
                  Odds {combat.finalColumn}
                </Badge>
              </Group>
            </Group>

            <Group gap={4} mt={4} wrap="wrap">
              {combat.modifiers.length > 0 ? (
                combat.modifiers.map((m, idx) => {
                  const palette =
                    m.tone === "positive"
                      ? {
                          border: "rgba(74, 222, 128, 0.7)",
                          color: "#bbf7d0",
                          bg: "rgba(34, 197, 94, 0.16)",
                        }
                      : m.tone === "negative"
                        ? {
                            border: "rgba(251, 146, 60, 0.75)",
                            color: "#fed7aa",
                            bg: "rgba(249, 115, 22, 0.18)",
                          }
                        : {
                            border: "rgba(56, 189, 248, 0.7)",
                            color: "#bae6fd",
                            bg: "rgba(14, 165, 233, 0.16)",
                          };
                  return (
                    <Tooltip key={idx} label={m.detail}>
                      <Badge
                        size="xs"
                        variant="outline"
                        style={{
                          textTransform: "none",
                          borderColor: palette.border,
                          color: palette.color,
                          background: palette.bg,
                        }}
                      >
                        {m.label}
                      </Badge>
                    </Tooltip>
                  );
                })
              ) : (
                <Text size="10px" c="gray.5">
                  No terrain or column-shift modifiers
                </Text>
              )}
              {combat.exchangeLosses && combat.exchangeLosses.length > 0 && (
                <Badge
                  size="xs"
                  variant="outline"
                  style={{
                    textTransform: "none",
                    borderColor: "rgba(192, 132, 252, 0.75)",
                    color: "#e9d5ff",
                    background: "rgba(168, 85, 247, 0.18)",
                  }}
                >
                  Exchange loss: {combat.exchangeLosses.join(" + ")}
                </Badge>
              )}
            </Group>
          </Box>

          {/* 1979 SPI CRT with Final Column & Actual Roll Cell Highlighted */}
          <Box style={{ overflowX: "auto" }}>
            <Table
              withTableBorder
              withColumnBorders
              horizontalSpacing={3}
              verticalSpacing={1}
              fz={10}
              data-testid="replay-combat-crt"
              style={{ borderColor: "#44403c" }}
            >
              <Table.Thead>
                {/* Shift & Final Column Marker Row */}
                <Table.Tr style={{ background: "rgba(15, 13, 12, 0.8)" }}>
                  <Table.Td
                    style={{
                      textAlign: "center",
                      fontSize: 9,
                      color: "#a8a29e",
                      padding: "1px 2px",
                    }}
                  >
                    Col
                  </Table.Td>
                  {ODDS_COLUMNS.map((col, i) => {
                    const isFinal = i === finalColIdx;
                    const isBaseGhost = shifted && i === baseColIdx;
                    return (
                      <Table.Td
                        key={`rmk-${col}`}
                        style={{
                          textAlign: "center",
                          padding: "1px 0",
                          height: 16,
                          background: isFinal
                            ? "rgba(250, 204, 21, 0.25)"
                            : isBaseGhost
                              ? "rgba(168, 162, 158, 0.14)"
                              : "transparent",
                        }}
                      >
                        {isFinal ? (
                          <span
                            style={{
                              display: "inline-block",
                              color: "#ffd43b",
                              fontSize: 11,
                              lineHeight: 1,
                              fontWeight: 900,
                              textShadow: "0 0 6px rgba(255, 212, 59, 0.9)",
                            }}
                            title={`Final odds column: ${col}`}
                          >
                            ▼
                          </span>
                        ) : isBaseGhost ? (
                          <span
                            style={{
                              display: "inline-block",
                              color: "#a8a29e",
                              fontSize: 10,
                              lineHeight: 1,
                            }}
                            title={`Base odds column before shifts: ${col}`}
                          >
                            ▽
                          </span>
                        ) : null}
                      </Table.Td>
                    );
                  })}
                </Table.Tr>

                {/* Column Header Row */}
                <Table.Tr>
                  <Table.Th style={{ textAlign: "center", color: "#a8a29e", fontWeight: 600 }}>
                    Die
                  </Table.Th>
                  {ODDS_COLUMNS.map((col, i) => {
                    const isFinal = i === finalColIdx;
                    const isBaseGhost = shifted && i === baseColIdx;
                    return (
                      <Table.Th
                        key={col}
                        data-testid={isFinal ? "replay-crt-active-col" : undefined}
                        style={{
                          textAlign: "center",
                          fontWeight: 700,
                          background: isFinal
                            ? "rgba(250, 204, 21, 0.34)"
                            : isBaseGhost
                              ? "rgba(168, 162, 158, 0.14)"
                              : "transparent",
                          color: isFinal ? "#fef08a" : isBaseGhost ? "#e7e5e4" : "#a8a29e",
                          boxShadow: isFinal
                            ? "inset 0 0 0 1px rgba(250, 204, 21, 0.9)"
                            : undefined,
                        }}
                      >
                        {col}
                      </Table.Th>
                    );
                  })}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {[0, 1, 2, 3, 4, 5].map((dieIdx) => {
                  const isRolledRow = dieIdx === rolledDieIdx;
                  return (
                    <Table.Tr key={dieIdx}>
                      <Table.Td
                        style={{
                          textAlign: "center",
                          fontWeight: isRolledRow ? 900 : 700,
                          color: isRolledRow ? "#fef08a" : "#a8a29e",
                          background: isRolledRow
                            ? "rgba(250, 204, 21, 0.22)"
                            : "transparent",
                        }}
                      >
                        {dieIdx + 1}
                      </Table.Td>
                      {ODDS_COLUMNS.map((col, colIdx) => {
                        const cell = CRT_1979[col][dieIdx]!;
                        const isFinalCol = colIdx === finalColIdx;
                        const isRolledCell = isFinalCol && isRolledRow;
                        return (
                          <Table.Td
                            key={`${dieIdx}-${col}`}
                            data-testid={isRolledCell ? "replay-crt-rolled-cell" : undefined}
                            style={{
                              textAlign: "center",
                              fontWeight: isRolledCell ? 900 : isFinalCol ? 700 : 600,
                              color: isRolledCell ? "#ffffff" : RESULT_TEXT_COLOR[cell],
                              opacity: isFinalCol || isRolledRow ? 1 : 0.58,
                              background: isRolledCell
                                ? RESULT_CELL_BG[cell]
                                : isFinalCol
                                  ? "rgba(250, 204, 21, 0.17)"
                                  : isRolledRow
                                    ? "rgba(250, 204, 21, 0.08)"
                                    : "transparent",
                              boxShadow: isRolledCell
                                ? "inset 0 0 0 2px #fde047, 0 0 8px rgba(250, 204, 21, 0.75)"
                                : undefined,
                            }}
                          >
                            {cell}
                          </Table.Td>
                        );
                      })}
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Box>

          <Text size="10px" c="gray.5" lh={1.2}>
            Ae atk elim · Ar atk ret · Ee equal · Dr def ret · De def elim
          </Text>
        </Stack>
      )}
    </Paper>
  );
}
