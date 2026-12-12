"use client";

import React, { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Group,
  Paper,
  Progress,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import type {
  GameState,
  Nationality,
  ScenarioIndex,
  Side,
  UnitType,
} from "@napoleonic/engine";

function armShort(type: UnitType): string {
  if (type === "infantry") return "INF";
  if (type === "cavalry") return "CAV";
  return "ART";
}

function natAccent(nationality: Nationality): { dot: string; border: string } {
  if (nationality === "french") return { dot: "#1B4F9C", border: "#93b4dc" };
  if (nationality === "austrian") return { dot: "#d9a900", border: "#d9a900" };
  if (nationality === "prussian") return { dot: "#1E3A5F", border: "#64748b" };
  if (nationality === "british") return { dot: "#b91c1c", border: "#f87171" };
  return { dot: "#16613C", border: "#2f855a" };
}

export function OrderOfBattlePanel({
  state,
  index,
  selectedUnitId,
  highlightedParentId = null,
  onSelectUnit,
  onSelectParent,
}: {
  state: GameState;
  index: ScenarioIndex;
  selectedUnitId?: string | null;
  highlightedParentId?: string | null;
  onSelectUnit?: (unitId: string) => void;
  onSelectParent?: (parentId: string) => void;
}) {
  const [side, setSide] = useState<Side>("french");
  const [expanded, setExpanded] = useState<boolean>(true);

  const unitStateById = useMemo(
    () => new Map(state.units.map((u) => [u.id, u])),
    [state.units]
  );

  const summary = useMemo(() => {
    const calc = (s: Side) => {
      let aliveCs = 0;
      let startCs = 0;
      let destroyed = 0;
      let total = 0;
      let demorParents = 0;
      for (const p of index.pack.parents) {
        if (p.side !== s) continue;
        startCs += p.startingCs;
        if (state.parents[p.id]?.demoralized) demorParents++;
      }
      for (const uDef of index.pack.units) {
        if (uDef.side !== s) continue;
        total++;
        const st = unitStateById.get(uDef.id);
        if (st?.eliminated) destroyed++;
        else aliveCs += uDef.combatStrength;
      }
      return { aliveCs, startCs, destroyed, total, demorParents };
    };
    return { french: calc("french"), allied: calc("allied") };
  }, [index, state.parents, unitStateById]);

  const parentsForSide = useMemo(
    () => index.pack.parents.filter((p) => p.side === side),
    [index.pack.parents, side]
  );

  const unitsByParent = useMemo(() => {
    const map = new Map<string, typeof index.pack.units>();
    for (const uDef of index.pack.units) {
      const list = map.get(uDef.parentId) ?? [];
      list.push(uDef);
      map.set(uDef.parentId, list);
    }
    return map;
  }, [index.pack.units]);

  const activeSummary = summary[side];

  return (
    <Paper withBorder p="sm" radius="sm" bg="white">
      <Stack gap="xs">
        <Group justify="space-between" align="center" wrap="nowrap">
          <Group gap={6} wrap="nowrap">
            <Text size="xs" fw={700} tt="uppercase" c="dimmed">
              Order of Battle Status
            </Text>
            {summary.french.demorParents + summary.allied.demorParents > 0 && (
              <Badge size="xs" color="red" variant="light">
                {summary.french.demorParents + summary.allied.demorParents} Demor
              </Badge>
            )}
          </Group>
          <Button
            size="compact-xs"
            variant="subtle"
            color="gray"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "Hide" : "Show"}
          </Button>
        </Group>

        {expanded && (
          <>
            <SegmentedControl
              size="xs"
              fullWidth
              value={side}
              onChange={(v) => setSide(v as Side)}
              data={[
                {
                  value: "french",
                  label: `French (${summary.french.aliveCs}/${summary.french.startCs} CS)`,
                },
                {
                  value: "allied",
                  label: `${index.pack.alliedLabel ?? "Allied"} (${summary.allied.aliveCs}/${summary.allied.startCs} CS)`,
                },
              ]}
            />

            <Group justify="space-between">
              <Text size="10px" c="dimmed">
                Units: {activeSummary.total - activeSummary.destroyed}/{activeSummary.total} active
                {activeSummary.destroyed > 0 ? ` · ${activeSummary.destroyed} destroyed` : ""}
              </Text>
              <Text size="10px" c={activeSummary.demorParents > 0 ? "red.7" : "dimmed"} fw={600}>
                {activeSummary.demorParents}/{parentsForSide.length} formations demoralized
              </Text>
            </Group>

            <Stack gap={6}>
              {parentsForSide.map((p) => {
                const pSt = state.parents[p.id]!;
                const units = unitsByParent.get(p.id) ?? [];
                const pct = Math.min(100, (pSt.strain / p.cohesionThreshold) * 100);
                const allOffMap = units.every((uDef) => {
                  const st = unitStateById.get(uDef.id);
                  return Boolean(st?.offMap && !st.eliminated);
                });
                const allEliminated = units.every((uDef) => unitStateById.get(uDef.id)?.eliminated);
                const firstEntryTurn = units.find((u) => u.entryTurn !== null)?.entryTurn ?? null;
                const isHighlighted = highlightedParentId === p.id;

                return (
                  <Paper
                    key={p.id}
                    withBorder
                    p={6}
                    radius="xs"
                    data-testid={`oob-parent-${p.id}`}
                    role={onSelectParent ? "button" : undefined}
                    tabIndex={onSelectParent ? 0 : undefined}
                    aria-pressed={onSelectParent ? isHighlighted : undefined}
                    title={
                      onSelectParent
                        ? isHighlighted
                          ? `Click to clear map highlight for ${p.name}`
                          : `Click to highlight ${p.name} units on the map`
                        : undefined
                    }
                    onClick={() => onSelectParent?.(p.id)}
                    onKeyDown={(ev) => {
                      if (onSelectParent && (ev.key === "Enter" || ev.key === " ")) {
                        ev.preventDefault();
                        onSelectParent(p.id);
                      }
                    }}
                    style={{
                      cursor: onSelectParent ? "pointer" : "default",
                      background: isHighlighted
                        ? "#fefce8"
                        : allEliminated
                          ? "#f3f4f6"
                          : pSt.shattered
                            ? "#fef2f2"
                            : pSt.demoralized
                              ? "#fff5f5"
                              : "#fafaf9",
                      borderColor: isHighlighted
                        ? "#eab308"
                        : pSt.demoralized
                          ? "#fca5a5"
                          : "#e5e7eb",
                      boxShadow: isHighlighted
                        ? "0 0 0 1.5px rgba(234, 179, 8, 0.45)"
                        : undefined,
                      opacity: allEliminated && !isHighlighted ? 0.65 : 1,
                      transition: "background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease",
                    }}
                  >
                    <Group justify="space-between" gap={4} wrap="nowrap" mb={2}>
                      <Group gap={5} wrap="nowrap" style={{ minWidth: 0 }}>
                        {isHighlighted && (
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              background: "#eab308",
                              boxShadow: "0 0 6px rgba(234, 179, 8, 0.9)",
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <Text
                          size="11px"
                          fw={700}
                          truncate
                          c={allEliminated ? "dimmed" : pSt.demoralized ? "red.9" : "dark.8"}
                          style={{ textDecoration: allEliminated ? "line-through" : undefined }}
                          title={`${p.name} (${p.tier}) · Starting ${p.startingCs} CS · Cohesion threshold ${p.cohesionThreshold}`}
                        >
                          {p.name}
                        </Text>
                      </Group>
                      <Group gap={3} wrap="nowrap">
                        {allOffMap && firstEntryTurn && (
                          <Badge size="xs" color="gray" variant="outline">
                            T{firstEntryTurn}
                          </Badge>
                        )}
                        {pSt.isolated && (
                          <Badge size="xs" color="orange" variant="filled">
                            ISO
                          </Badge>
                        )}
                        {pSt.shattered ? (
                          <Badge size="xs" color="dark" variant="filled">
                            SHATTERED
                          </Badge>
                        ) : pSt.demoralized ? (
                          <Badge size="xs" color="red" variant="filled">
                            DEMOR
                          </Badge>
                        ) : null}
                        <Text size="10px" c="dimmed" fw={600}>
                          {pSt.strain}/{p.cohesionThreshold}
                        </Text>
                      </Group>
                    </Group>

                    <Progress
                      value={pct}
                      size={3}
                      mb={5}
                      color={
                        pSt.shattered
                          ? "dark"
                          : pSt.demoralized
                            ? "red"
                            : side === "french"
                              ? "blue"
                              : "teal"
                      }
                    />

                    {/* Subordinate echelon units */}
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 4,
                        paddingLeft: 6,
                        borderLeft: `2px solid ${
                          pSt.demoralized
                            ? "#ef4444"
                            : side === "french"
                              ? "#93b4dc"
                              : "#86efac"
                        }`,
                      }}
                    >
                      {units.map((uDef) => {
                        const st = unitStateById.get(uDef.id);
                        const eliminated = Boolean(st?.eliminated);
                        const offMap = Boolean(st?.offMap && !eliminated);
                        const isSelected = selectedUnitId === uDef.id;
                        const accent = natAccent(uDef.nationality);
                        const hexLabel =
                          st?.hex !== null && st?.hex !== undefined
                            ? `@${String(st.hex).padStart(4, "0")}`
                            : offMap && uDef.entryTurn
                              ? `T${uDef.entryTurn}`
                              : "";
                        const titleText = `${uDef.designation} (${uDef.echelon ?? armShort(uDef.type)}) · ${uDef.type} ${uDef.combatStrength}-${uDef.movementAllowance} · ${
                          eliminated
                            ? "Destroyed"
                            : offMap
                              ? `Reinforcement Turn ${uDef.entryTurn ?? "?"}`
                              : `On map ${hexLabel}`
                        }`;

                        const canClickUnit = Boolean(onSelectUnit && !eliminated && !offMap);

                        return (
                          <button
                            key={uDef.id}
                            type="button"
                            title={titleText}
                            disabled={!canClickUnit}
                            onClick={(ev) => {
                              if (canClickUnit) {
                                ev.stopPropagation();
                                onSelectUnit?.(uDef.id);
                              }
                            }}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 3,
                              padding: "1px 5px",
                              borderRadius: 3,
                              fontSize: 10,
                              lineHeight: 1.35,
                              border: isSelected
                                ? "1.5px solid #eab308"
                                : eliminated
                                  ? "1px solid #d1d5db"
                                  : offMap
                                    ? `1px dashed ${accent.border}`
                                    : `1px solid ${accent.border}`,
                              background: eliminated
                                ? "#e5e7eb"
                                : offMap
                                  ? "#f8fafc"
                                  : isSelected
                                    ? "#fefce8"
                                    : "#ffffff",
                              color: eliminated ? "#6b7280" : "#1f2937",
                              opacity: eliminated ? 0.58 : offMap ? 0.78 : 1,
                              cursor: canClickUnit ? "pointer" : "inherit",
                              pointerEvents: canClickUnit ? "auto" : "none",
                            }}
                          >
                            <span
                              style={{
                                width: 5,
                                height: 5,
                                borderRadius: "50%",
                                background: eliminated ? "#9ca3af" : accent.dot,
                                flexShrink: 0,
                              }}
                            />
                            <span
                              style={{
                                fontWeight: 600,
                                textDecoration: eliminated ? "line-through" : undefined,
                              }}
                            >
                              {uDef.designation}
                            </span>
                            {uDef.echelon && (
                              <span style={{ fontSize: 9, color: "#6b7280" }}>
                                {uDef.echelon}
                              </span>
                            )}
                            <span style={{ fontWeight: 700, fontSize: 9.5, color: eliminated ? "#6b7280" : "#374151" }}>
                              {uDef.combatStrength}-{uDef.movementAllowance}
                            </span>
                            {eliminated ? (
                              <span style={{ fontSize: 9, fontWeight: 700, color: "#6b7280" }}>×</span>
                            ) : offMap && uDef.entryTurn ? (
                              <span style={{ fontSize: 8.5, color: "#4b5563" }}>T{uDef.entryTurn}</span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </Paper>
                );
              })}
            </Stack>
          </>
        )}
      </Stack>
    </Paper>
  );
}
