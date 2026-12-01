"use client";

import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Table,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  CRT_1979,
  ODDS_COLUMNS,
  type CombatResultCode,
  type OddsColumn,
} from "@napoleonic/engine";

const RESULT_COLOR: Record<CombatResultCode, string> = {
  Ae: "#ef9a9a",
  Ar: "#ffcc80",
  Ee: "#ce93d8",
  Dr: "#a5d6a7",
  De: "#81c784",
};

export interface CrtLiveOddsSelection {
  /** Best (default) available CRT column for this attack package (after shifts). */
  nativeOdds: OddsColumn;
  /** Currently selected CRT column (<= nativeOdds). */
  selectedOdds: OddsColumn;
  /** All legal selectable columns (clamped on the right by nativeOdds). */
  allowedColumns: OddsColumn[];
  /** True when the player can slide/click the column to voluntarily drop odds. */
  canSlide: boolean;
  /** Compact summary label, e.g. "ATK 12 vs DEF 6 → 2-1 (Uphill -1 → 1-1)" */
  label: string;
  /** Number of voluntary columns dropped from native (0 = native). */
  reducedSteps: number;
  /** Modifier tags active on this package (Terrain ×2, Uphill −1, Demor ±1). */
  modifiers: string[];
}

export interface CrtFloatingWindowProps {
  open: boolean;
  docked?: boolean;
  liveOddsSelection?: CrtLiveOddsSelection | null;
  onSelectOddsColumn?: (col: OddsColumn) => void;
  onResolveAttack?: () => void;
  canResolve?: boolean;
}

/**
 * Combat Results Table inset — docked in the lower-right corner of the map viewport.
 * During combat selection, displays a pulsing live index marker (▼) at the active odds
 * column that can be dragged left/right or clicked to voluntarily drop odds without
 * leaving the map, plus a direct Resolve button.
 */
export function CrtFloatingWindow({
  open,
  docked = true,
  liveOddsSelection = null,
  onSelectOddsColumn,
  onResolveAttack,
  canResolve = false,
}: CrtFloatingWindowProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [sliding, setSliding] = useState(false);
  const colRefs = useRef<Array<HTMLTableCellElement | null>>([]);
  const lastPickedCol = useRef<OddsColumn | null>(null);

  const live = liveOddsSelection ?? null;
  const activeOdds = live?.selectedOdds ?? null;
  const hi = activeOdds ? ODDS_COLUMNS.indexOf(activeOdds) : -1;
  const nativeIdx = live ? ODDS_COLUMNS.indexOf(live.nativeOdds) : -1;

  const allowedIdxSet = new Set<number>(
    live ? live.allowedColumns.map((c) => ODDS_COLUMNS.indexOf(c)) : []
  );
  const minAllowedIdx = allowedIdxSet.size > 0 ? Math.min(...allowedIdxSet) : -1;
  const maxAllowedIdx = allowedIdxSet.size > 0 ? Math.max(...allowedIdxSet) : -1;

  const pickColFromClientX = useCallback(
    (clientX: number) => {
      if (!live || !live.canSlide || !onSelectOddsColumn) return;
      if (minAllowedIdx < 0 || maxAllowedIdx < 0) return;

      let bestIdx = minAllowedIdx;
      let bestDist = Infinity;
      for (let i = minAllowedIdx; i <= maxAllowedIdx; i++) {
        if (!allowedIdxSet.has(i)) continue;
        const el = colRefs.current[i];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const d = Math.abs(clientX - cx);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const col = ODDS_COLUMNS[bestIdx];
      if (col && col !== lastPickedCol.current) {
        lastPickedCol.current = col;
        onSelectOddsColumn(col);
      }
    },
    [live, onSelectOddsColumn, minAllowedIdx, maxAllowedIdx, allowedIdxSet]
  );

  const onSlideStart = useCallback(
    (e: ReactPointerEvent) => {
      if (!live || !live.canSlide || !onSelectOddsColumn) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      lastPickedCol.current = null;
      setSliding(true);
      pickColFromClientX(e.clientX);
    },
    [live, onSelectOddsColumn, pickColFromClientX]
  );

  const onSlideMove = useCallback(
    (e: ReactPointerEvent) => {
      if (!sliding) return;
      e.preventDefault();
      e.stopPropagation();
      pickColFromClientX(e.clientX);
    },
    [sliding, pickColFromClientX]
  );

  const onSlideEnd = useCallback((e: ReactPointerEvent) => {
    setSliding(false);
    lastPickedCol.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }, []);

  const onMarkerKeyDown = useCallback(
    (e: ReactKeyboardEvent) => {
      if (!live || !live.canSlide || !onSelectOddsColumn || hi < 0) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        for (let i = hi - 1; i >= minAllowedIdx; i--) {
          if (allowedIdxSet.has(i)) {
            onSelectOddsColumn(ODDS_COLUMNS[i]!);
            break;
          }
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        for (let i = hi + 1; i <= maxAllowedIdx; i++) {
          if (allowedIdxSet.has(i)) {
            onSelectOddsColumn(ODDS_COLUMNS[i]!);
            break;
          }
        }
      }
    },
    [live, onSelectOddsColumn, hi, minAllowedIdx, maxAllowedIdx, allowedIdxSet]
  );

  if (!open) return null;

  const isInteractive = Boolean(live && live.canSlide && onSelectOddsColumn);

  return (
    <Paper
      data-testid="crt-floating-window"
      shadow="lg"
      withBorder
      radius="md"
      p={0}
      style={{
        position: docked ? "relative" : "fixed",
        right: docked ? undefined : 24,
        bottom: docked ? undefined : 24,
        zIndex: docked ? 30 : 400,
        width: collapsed ? 245 : "min(410px, calc(100vw - 460px))",
        background: "rgba(22, 19, 17, 0.92)",
        backdropFilter: "blur(4px)",
        borderColor: live ? "rgba(255, 193, 7, 0.75)" : "#57534e",
        userSelect: "none",
      }}
    >
      <Group
        justify="space-between"
        px="xs"
        py={4}
        gap={6}
        wrap="nowrap"
        style={{
          borderBottom: collapsed ? undefined : "1px solid #3f3b36",
          background: "rgba(38, 33, 29, 0.95)",
          borderRadius: collapsed ? "6px" : "6px 6px 0 0",
        }}
      >
        <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
          <Text size="xs" fw={700} c="orange.3" style={{ whiteSpace: "nowrap" }}>
            COMBAT RESULTS TABLE
          </Text>
          {live && (
            <Badge
              size="xs"
              color={live.reducedSteps > 0 ? "teal" : "yellow"}
              variant="light"
              data-testid="crt-live-badge"
            >
              {live.selectedOdds}
              {live.reducedSteps > 0 ? ` (−${live.reducedSteps})` : ""}
            </Badge>
          )}
        </Group>

        <Group gap={4} wrap="nowrap">
          {live && canResolve && onResolveAttack && !collapsed && (
            <Button
              size="compact-xs"
              color="orange"
              data-testid="crt-resolve-attack"
              onClick={(e) => {
                e.stopPropagation();
                onResolveAttack();
              }}
            >
              Resolve
            </Button>
          )}
          <Tooltip label={collapsed ? "Expand CRT" : "Minimize CRT"}>
            <ActionIcon
              size="xs"
              variant="subtle"
              color="gray"
              data-testid="crt-toggle"
              aria-label={collapsed ? "Expand CRT" : "Minimize CRT"}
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
      </Group>

      {!collapsed && (
        <Box px={8} pb={6} pt={4}>
          {live && (
            <Box mb={4}>
              <Group justify="space-between" gap={4} wrap="nowrap">
                <Text size="11px" c="yellow.3" fw={600} lineClamp={1}>
                  {live.label}
                </Text>
                {isInteractive && (
                  <Text size="10px" c="gray.4" style={{ whiteSpace: "nowrap" }}>
                    ← click/slide →
                  </Text>
                )}
              </Group>
              {live.modifiers.length > 0 && (
                <Group gap={4} mt={3}>
                  {live.modifiers.map((m, i) => (
                    <Badge key={i} size="xs" variant="dot" color="orange">
                      {m}
                    </Badge>
                  ))}
                </Group>
              )}
            </Box>
          )}

          <Box style={{ overflowX: "auto" }}>
            <Table
              withTableBorder
              withColumnBorders
              horizontalSpacing={3}
              verticalSpacing={1}
              fz={10}
              data-testid="crt-table"
              style={{ borderColor: "#44403c" }}
            >
              <Table.Thead>
                {live && (
                  <Table.Tr
                    data-testid="crt-marker-row"
                    tabIndex={isInteractive ? 0 : -1}
                    onKeyDown={onMarkerKeyDown}
                    onPointerDown={onSlideStart}
                    onPointerMove={onSlideMove}
                    onPointerUp={onSlideEnd}
                    onPointerCancel={onSlideEnd}
                    style={{
                      cursor: isInteractive ? "ew-resize" : "default",
                      background: "rgba(18, 16, 14, 0.78)",
                      touchAction: "none",
                    }}
                  >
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
                      const isSel = i === hi;
                      const isNativeGhost = i === nativeIdx && i !== hi;
                      const isAllowed = allowedIdxSet.has(i);
                      return (
                        <Table.Td
                          key={`mk-${col}`}
                          ref={(el) => {
                            colRefs.current[i] = el;
                          }}
                          data-testid={`crt-marker-cell-${col}`}
                          style={{
                            textAlign: "center",
                            padding: "1px 0",
                            height: 18,
                            background: isSel
                              ? "rgba(255, 193, 7, 0.24)"
                              : isAllowed
                                ? "rgba(255, 255, 255, 0.04)"
                                : "transparent",
                            opacity: isAllowed ? 1 : 0.28,
                          }}
                        >
                          {isSel ? (
                            <span
                              data-testid="crt-live-marker"
                              className={
                                sliding || !isInteractive ? undefined : "map-prompt-pulse"
                              }
                              style={{
                                display: "inline-block",
                                color: "#ffd43b",
                                fontSize: 12,
                                lineHeight: 1,
                                fontWeight: 900,
                                textShadow: "0 0 6px rgba(255, 212, 59, 0.85)",
                              }}
                            >
                              ▼
                            </span>
                          ) : isNativeGhost ? (
                            <span
                              style={{
                                display: "inline-block",
                                color: "#adb5bd",
                                fontSize: 10,
                                lineHeight: 1,
                              }}
                              title={`Native best column: ${col}`}
                            >
                              ▽
                            </span>
                          ) : isAllowed ? (
                            <span style={{ color: "#78716c", fontSize: 8 }}>·</span>
                          ) : null}
                        </Table.Td>
                      );
                    })}
                  </Table.Tr>
                )}

                <Table.Tr
                  onPointerDown={isInteractive ? onSlideStart : undefined}
                  onPointerMove={isInteractive ? onSlideMove : undefined}
                  onPointerUp={isInteractive ? onSlideEnd : undefined}
                  onPointerCancel={isInteractive ? onSlideEnd : undefined}
                  style={{
                    cursor: isInteractive ? "ew-resize" : "default",
                    touchAction: isInteractive ? "none" : undefined,
                  }}
                >
                  <Table.Th style={{ textAlign: "center", color: "#a8a29e", fontWeight: 600 }}>
                    Die
                  </Table.Th>
                  {ODDS_COLUMNS.map((col, i) => {
                    const isOverMax = live != null && i > maxAllowedIdx;
                    const isAllowed = live != null && allowedIdxSet.has(i);
                    return (
                      <Table.Th
                        key={col}
                        ref={(el) => {
                          if (!live) colRefs.current[i] = el;
                        }}
                        onClick={
                          isInteractive && isAllowed
                            ? (e) => {
                                e.stopPropagation();
                                onSelectOddsColumn?.(col);
                              }
                            : undefined
                        }
                        style={{
                          textAlign: "center",
                          fontWeight: 700,
                          cursor:
                            isInteractive && isAllowed
                              ? "pointer"
                              : isOverMax
                                ? "not-allowed"
                                : undefined,
                          opacity: isOverMax ? 0.35 : 1,
                          background: i === hi ? "rgba(255, 193, 7, 0.34)" : "transparent",
                          color: i === hi ? "#fef08a" : "#d6d3d1",
                          boxShadow:
                            i === hi ? "inset 0 0 0 1px rgba(255,193,7,0.85)" : undefined,
                        }}
                      >
                        {col}
                      </Table.Th>
                    );
                  })}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {[0, 1, 2, 3, 4, 5].map((dieIdx) => (
                  <Table.Tr key={dieIdx}>
                    <Table.Td style={{ textAlign: "center", fontWeight: 700, color: "#a8a29e" }}>
                      {dieIdx + 1}
                    </Table.Td>
                    {ODDS_COLUMNS.map((col, colIdx) => {
                      const cell = CRT_1979[col][dieIdx]!;
                      const isOverMax = live != null && colIdx > maxAllowedIdx;
                      const isAllowed = live != null && allowedIdxSet.has(colIdx);
                      return (
                        <Table.Td
                          key={`${dieIdx}-${col}`}
                          onClick={
                            isInteractive && isAllowed
                              ? (e) => {
                                  e.stopPropagation();
                                  onSelectOddsColumn?.(col);
                                }
                              : undefined
                          }
                          style={{
                            textAlign: "center",
                            fontWeight: 600,
                            cursor: isInteractive && isAllowed ? "pointer" : undefined,
                            opacity: isOverMax ? 0.35 : 1,
                            color: RESULT_COLOR[cell],
                            background: colIdx === hi ? "rgba(255, 193, 7, 0.14)" : "transparent",
                          }}
                        >
                          {cell}
                        </Table.Td>
                      );
                    })}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Box>
          <Text size="10px" c="gray.5" mt={4} lh={1.25}>
            Ae atk elim · Ar atk ret · Ee equal · Dr def ret · De def elim
          </Text>
        </Box>
      )}
    </Paper>
  );
}
