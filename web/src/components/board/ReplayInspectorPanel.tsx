"use client";

import React from "react";
import {
  Badge,
  Button,
  Group,
  Paper,
  SegmentedControl,
  Slider,
  Stack,
  Text,
} from "@mantine/core";
import {
  applyActionMutating,
  cloneState,
  computeVictoryBreakdown,
  createInitialState,
  type Action,
  type GameState,
  type ScenarioIndex,
} from "@napoleonic/engine";

export interface TurnVpPoint {
  turn: number;
  hour: string;
  frenchVp: number;
  alliedVp: number;
  netVp: number;
}

export interface ReplayTimeline {
  seed: number;
  actions: Action[];
  label: string;
  checkpoints: Map<number, GameState>;
  turnStartCursors: Map<number, number>;
  phaseCursors: number[];
  turnVpSeries: TurnVpPoint[];
}

const CHECKPOINT_STRIDE = 25;

export function buildReplayTimeline(
  index: ScenarioIndex,
  seed: number,
  actions: Action[],
  label: string
): ReplayTimeline {
  const s = createInitialState(index, { seed, recordEvents: false });
  const checkpoints = new Map<number, GameState>();
  const turnStartCursors = new Map<number, number>();
  const phaseCursors: number[] = [0];
  const vpByTurn = new Map<number, TurnVpPoint>();

  checkpoints.set(0, cloneState(s, false));
  turnStartCursors.set(1, 0);

  let prevTurn = s.turn;
  let prevPhase = s.phase;

  for (let i = 0; i < actions.length; i++) {
    applyActionMutating(s, actions[i]!, index);
    const cursor = i + 1;

    if (cursor % CHECKPOINT_STRIDE === 0 || cursor === actions.length) {
      checkpoints.set(cursor, cloneState(s, false));
    }

    if (s.phase !== prevPhase) {
      // Snapshot end-of-turn VP when a turn finishes (or game ends)
      if (s.turn !== prevTurn || s.phase === "game_over") {
        const vc = computeVictoryBreakdown(s, index, { includePocketCheck: true });
        const finishedTurn = s.phase === "game_over" ? s.turn : prevTurn;
        vpByTurn.set(finishedTurn, {
          turn: finishedTurn,
          hour: index.pack.turnHours[finishedTurn - 1] ?? "16:00",
          frenchVp: vc.frenchVp,
          alliedVp: vc.alliedVp,
          netVp: vc.netVp,
        });
      }
      phaseCursors.push(cursor);
      if (s.turn !== prevTurn && !turnStartCursors.has(s.turn)) {
        turnStartCursors.set(s.turn, cursor);
      }
      prevTurn = s.turn;
      prevPhase = s.phase;
    }
  }

  // Ensure final turn has a VP point even for partial replays
  if (!vpByTurn.has(s.turn)) {
    const vc = computeVictoryBreakdown(s, index, { includePocketCheck: true });
    vpByTurn.set(s.turn, {
      turn: s.turn,
      hour: index.pack.turnHours[s.turn - 1] ?? "16:00",
      frenchVp: vc.frenchVp,
      alliedVp: vc.alliedVp,
      netVp: vc.netVp,
    });
  }

  const turnVpSeries = [...vpByTurn.values()].sort((a, b) => a.turn - b.turn);

  return {
    seed,
    actions,
    label,
    checkpoints,
    turnStartCursors,
    phaseCursors,
    turnVpSeries,
  };
}

export function seekReplayTimeline(
  timeline: ReplayTimeline,
  cursor: number,
  index: ScenarioIndex
): GameState {
  const clamped = Math.max(0, Math.min(timeline.actions.length, cursor));
  const exact = timeline.checkpoints.get(clamped);
  if (exact) return cloneState(exact, false);

  const snapIdx = Math.floor(clamped / CHECKPOINT_STRIDE) * CHECKPOINT_STRIDE;
  const base = timeline.checkpoints.get(snapIdx);
  const s = base
    ? cloneState(base, false)
    : createInitialState(index, { seed: timeline.seed, recordEvents: false });
  const start = base ? snapIdx : 0;

  for (let i = start; i < clamped; i++) {
    applyActionMutating(s, timeline.actions[i]!, index);
  }
  return s;
}

export interface ReplayStepSnapshot {
  prevState: GameState | null;
  state: GameState;
  action: Action | undefined;
}

/**
 * Seeks to `cursor` and also returns the immediately preceding `prevState` (at `cursor - 1`)
 * in a single pass so client-side replay overlays (movement paths, combat summaries) can be
 * derived purely from existing actions without any log enrichment.
 */
export function seekReplayStep(
  timeline: ReplayTimeline,
  cursor: number,
  index: ScenarioIndex
): ReplayStepSnapshot {
  const clamped = Math.max(0, Math.min(timeline.actions.length, cursor));
  if (clamped === 0) {
    return {
      prevState: null,
      state: seekReplayTimeline(timeline, 0, index),
      action: undefined,
    };
  }
  const prevState = seekReplayTimeline(timeline, clamped - 1, index);
  const action = timeline.actions[clamped - 1]!;
  const state = cloneState(prevState, false);
  applyActionMutating(state, action, index);
  return { prevState, state, action };
}

export function formatActionSummary(action: Action | undefined, index: ScenarioIndex): string {
  if (!action) return "Initial 07:00 deployment";
  const uName = (id: string) => index.unitDefById.get(id)?.designation ?? id;
  const hx = (h: number) => String(h).padStart(4, "0");

  switch (action.type) {
    case "MOVE_UNIT":
      return `Move ${uName(action.unitId)} → ${hx(action.toHex)}`;
    case "UNDO_UNIT_MOVE":
      return `Undo move ${uName(action.unitId)}`;
    case "ENTER_REINFORCEMENT":
      return `Enter reinforcement ${uName(action.unitId)}`;
    case "END_MOVEMENT":
      return "End Movement Phase";
    case "DECLARE_ATTACK": {
      const att = [...action.attackerIds, ...(action.bombardIds ?? [])].map(uName).join(" + ");
      const def = action.defenderIds.map(uName).join(" + ");
      const kind = action.attackerIds.length === 0 ? "Bombard" : "Attack";
      return `${kind}: ${att} → ${def}`;
    }
    case "CHOOSE_RETREAT":
      return `Retreat ${uName(action.unitId)} → ${hx(action.toHex)}`;
    case "CHOOSE_EXCHANGE_LOSSES":
      return `Exchange losses: ${action.unitIds.map(uName).join(" + ")}`;
    case "ADVANCE_AFTER_COMBAT":
      return `Advance ${uName(action.unitId)} → ${hx(action.toHex)}`;
    case "DECLINE_ADVANCE":
      return "Hold position (decline advance)";
    case "BOMBARD_RETREAT":
      return action.toHex === null
        ? `${uName(action.unitId)} holds against bombard`
        : `${uName(action.unitId)} retreats from bombard → ${hx(action.toHex)}`;
    case "END_COMBAT":
      return "End Combat Phase";
  }
}

export function VpProgressionChart({
  points,
  currentTurn,
  onSelectTurn,
  compact = false,
}: {
  points: readonly TurnVpPoint[];
  currentTurn: number;
  onSelectTurn?: (turn: number) => void;
  compact?: boolean;
}) {
  const width = 360;
  const height = compact ? 74 : 96;
  const padL = 28;
  const padR = 10;
  const padT = 10;
  const padB = 18;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxAbs = Math.max(
    30,
    ...points.map((p) => Math.ceil(Math.abs(p.netVp) / 10) * 10)
  );
  const yMin = -maxAbs;
  const yMax = maxAbs;

  const xForTurn = (t: number) => padL + ((t - 1) / 9) * plotW;
  const yForVp = (vp: number) => padT + ((yMax - vp) / (yMax - yMin)) * plotH;
  const yZero = yForVp(0);

  const linePts = points.map((p) => `${xForTurn(p.turn).toFixed(1)},${yForVp(p.netVp).toFixed(1)}`).join(" ");
  const areaPath =
    points.length >= 2
      ? `M ${xForTurn(points[0]!.turn).toFixed(1)} ${yZero.toFixed(1)} ` +
        points.map((p) => `L ${xForTurn(p.turn).toFixed(1)} ${yForVp(p.netVp).toFixed(1)}`).join(" ") +
        ` L ${xForTurn(points[points.length - 1]!.turn).toFixed(1)} ${yZero.toFixed(1)} Z`
      : "";

  const latest = points[points.length - 1];
  const areaFill = latest && latest.netVp >= 0 ? "rgba(37, 99, 235, 0.14)" : "rgba(220, 38, 38, 0.14)";

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: "100%", height: "auto", display: "block" }}
      aria-label="Net VP Progression Chart"
    >
      {/* Background */}
      <rect x={padL} y={padT} width={plotW} height={plotH} fill="#f8fafc" rx={3} />

      {/* Reference thresholds: +20 Decisive, +10 Tactical, 0 Balance */}
      {[20, 10, 0, -20].map((v) => {
        if (v > yMax || v < yMin) return null;
        const y = yForVp(v);
        return (
          <g key={v}>
            <line
              x1={padL}
              y1={y}
              x2={padL + plotW}
              y2={y}
              stroke={v === 0 ? "#64748b" : "#cbd5e1"}
              strokeWidth={v === 0 ? 1.1 : 0.8}
              strokeDasharray={v === 0 ? undefined : "3 2"}
            />
            <text
              x={padL - 4}
              y={y + 3}
              textAnchor="end"
              fontSize={7.5}
              fill={v === 0 ? "#334155" : "#94a3b8"}
              fontWeight={v === 0 ? 700 : 500}
            >
              {v > 0 ? `+${v}` : v}
            </text>
          </g>
        );
      })}

      {/* Current turn vertical marker */}
      <line
        x1={xForTurn(currentTurn)}
        y1={padT}
        x2={xForTurn(currentTurn)}
        y2={padT + plotH}
        stroke="#f59e0b"
        strokeWidth={1.3}
        strokeDasharray="2 2"
      />

      {/* Area & polyline */}
      {areaPath && <path d={areaPath} fill={areaFill} />}
      {points.length >= 2 && (
        <polyline
          points={linePts}
          fill="none"
          stroke="#1d4ed8"
          strokeWidth={1.8}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {/* Turn points */}
      {points.map((p) => {
        const cx = xForTurn(p.turn);
        const cy = yForVp(p.netVp);
        const isCur = p.turn === currentTurn;
        return (
          <g
            key={p.turn}
            onClick={() => onSelectTurn?.(p.turn)}
            style={{ cursor: onSelectTurn ? "pointer" : "default" }}
          >
            <title>
              {`Turn ${p.turn} (${p.hour}): Net VP ${p.netVp >= 0 ? "+" : ""}${p.netVp} (FR ${p.frenchVp} / AL ${p.alliedVp})`}
            </title>
            <circle
              cx={cx}
              cy={cy}
              r={isCur ? 4.2 : 2.8}
              fill={p.netVp >= 10 ? "#1d4ed8" : p.netVp >= 1 ? "#eab308" : "#dc2626"}
              stroke="#ffffff"
              strokeWidth={1.1}
            />
          </g>
        );
      })}

      {/* X-axis turn labels */}
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((t) => (
        <text
          key={t}
          x={xForTurn(t)}
          y={height - 4}
          textAnchor="middle"
          fontSize={7.5}
          fontWeight={t === currentTurn ? 800 : 500}
          fill={t === currentTurn ? "#b45309" : "#64748b"}
        >
          T{t}
        </text>
      ))}
    </svg>
  );
}

export function ReplayInspectorPanel({
  timeline,
  cursor,
  currentTurn,
  playing,
  speed,
  index,
  onSeek,
  onTogglePlay,
  onChangeSpeed,
  onExit,
}: {
  timeline: ReplayTimeline;
  cursor: number;
  currentTurn: number;
  playing: boolean;
  speed: number;
  index: ScenarioIndex;
  onSeek: (nextCursor: number) => void;
  onTogglePlay: () => void;
  onChangeSpeed: (nextSpeed: number) => void;
  onExit: () => void;
}) {
  const total = timeline.actions.length;
  const lastAction = cursor > 0 ? timeline.actions[cursor - 1] : undefined;

  const jumpPrevPhase = () => {
    for (let i = timeline.phaseCursors.length - 1; i >= 0; i--) {
      const pc = timeline.phaseCursors[i]!;
      if (pc < cursor) {
        onSeek(pc);
        return;
      }
    }
    onSeek(0);
  };

  const jumpNextPhase = () => {
    for (const pc of timeline.phaseCursors) {
      if (pc > cursor) {
        onSeek(pc);
        return;
      }
    }
    onSeek(total);
  };

  return (
    <Paper withBorder p="sm" bg="#fffbeb" radius="sm">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap">
          <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
            <Badge size="xs" color="orange" variant="filled">
              REPLAY
            </Badge>
            <Text size="xs" fw={700} c="orange.9" truncate title={timeline.label}>
              {timeline.label}
            </Text>
          </Group>
          <Button size="compact-xs" variant="subtle" color="gray" onClick={onExit}>
            Exit
          </Button>
        </Group>

        {/* Playback & phase transport */}
        <Group justify="space-between" gap={4}>
          <Group gap={4}>
            <Button
              size="compact-xs"
              color={playing ? "orange" : "indigo"}
              variant="filled"
              onClick={onTogglePlay}
            >
              {playing ? "Pause" : "Play"}
            </Button>
            <Button
              size="compact-xs"
              variant="light"
              disabled={cursor <= 0}
              onClick={jumpPrevPhase}
              title="Jump to previous phase"
            >
              « Phase
            </Button>
            <Button
              size="compact-xs"
              variant="light"
              disabled={cursor <= 0}
              onClick={() => onSeek(Math.max(0, cursor - 1))}
            >
              ‹
            </Button>
            <Button
              size="compact-xs"
              variant="light"
              disabled={cursor >= total}
              onClick={() => onSeek(Math.min(total, cursor + 1))}
            >
              ›
            </Button>
            <Button
              size="compact-xs"
              variant="light"
              disabled={cursor >= total}
              onClick={jumpNextPhase}
              title="Jump to next phase"
            >
              Phase »
            </Button>
          </Group>
          <SegmentedControl
            size="xs"
            value={String(speed)}
            onChange={(v) => onChangeSpeed(Number(v))}
            data={[
              { value: "1", label: "1×" },
              { value: "4", label: "4×" },
              { value: "10", label: "10×" },
            ]}
          />
        </Group>

        <Slider
          min={0}
          max={total}
          value={cursor}
          color="orange"
          onChange={(val) => onSeek(val)}
        />

        <Group justify="space-between" gap={4}>
          <Text size="11px" fw={600} c="dark.7" truncate style={{ flex: 1 }}>
            {formatActionSummary(lastAction, index)}
          </Text>
          <Text size="10px" c="dimmed" style={{ flexShrink: 0 }}>
            {cursor}/{total} · Seed {timeline.seed}
          </Text>
        </Group>

        {/* Quick turn jump strip */}
        <Group gap={3}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((t) => {
            const c = timeline.turnStartCursors.get(t);
            const active = currentTurn === t && cursor < total;
            return (
              <Button
                key={t}
                size="compact-xs"
                px={5}
                variant={active ? "filled" : "light"}
                color={active ? "orange" : "gray"}
                disabled={c === undefined}
                onClick={() => c !== undefined && onSeek(c)}
              >
                T{t}
              </Button>
            );
          })}
          <Button
            size="compact-xs"
            px={6}
            variant={cursor === total ? "filled" : "light"}
            color={cursor === total ? "dark" : "gray"}
            onClick={() => onSeek(total)}
          >
            End
          </Button>
        </Group>

        {/* Turn-by-Turn Net VP Chart */}
        <Paper withBorder p={6} bg="white">
          <Group justify="space-between" mb={2}>
            <Text size="10px" fw={700} tt="uppercase" c="dimmed">
              Net VP Trajectory (click turn dot to jump)
            </Text>
            <Text size="10px" c="dimmed">
              +FR / −AL
            </Text>
          </Group>
          <VpProgressionChart
            points={timeline.turnVpSeries}
            currentTurn={currentTurn}
            onSelectTurn={(t) => {
              const c = timeline.turnStartCursors.get(t);
              if (c !== undefined) onSeek(c);
            }}
          />
        </Paper>
      </Stack>
    </Paper>
  );
}
