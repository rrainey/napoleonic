"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Alert,
  AppShell,
  Badge,
  Button,
  Divider,
  Group,
  NumberInput,
  Paper,
  ScrollArea,
  Stack,
  Switch,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  CRT_1979,
  activeSideFromPhase,
  applyAction,
  canEnterReinforcement,
  computeReachableHexes,
  computeVictoryBreakdown,
  createInitialState,
  getAusterlitzIndex,
  getRemainingObligations,
  listLegalActions,
  previewAttack,
  type Action,
  type GameState,
  type HexId,
  type Side,
} from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  createGreedyEvPolicy,
  createRandomLegalPolicy,
  createTacticalPolicy,
  type SimPolicy,
} from "@napoleonic/sim";
import { HexBoard } from "@/components/board/HexBoard";
import { VictoryPanel } from "@/components/board/VictoryPanel";

function makePolicy(name: string, side: Side): SimPolicy {
  if (name === "random-legal") return createRandomLegalPolicy(side === "french" ? 701 : 907);
  if (name === "greedy-ev") return createGreedyEvPolicy();
  return createTacticalPolicy(
    `tactical-v0-${side === "french" ? "fr" : "al"}`,
    `Tactical v0 (${side})`,
    side === "french" ? DEFAULT_FRENCH_WEIGHTS : DEFAULT_ALLIED_WEIGHTS
  );
}

function PlayContent() {
  const params = useSearchParams();
  const mode = params.get("mode") ?? "human_french";
  const seed = Number(params.get("seed") ?? "1805") || 1805;
  const frAiName = params.get("frAi") ?? "tactical-v0";
  const alAiName = params.get("alAi") ?? "tactical-v0";

  const index = useMemo(() => getAusterlitzIndex(), []);
  const frenchPolicy = useMemo(() => makePolicy(frAiName, "french"), [frAiName]);
  const alliedPolicy = useMemo(() => makePolicy(alAiName, "allied"), [alAiName]);

  const [state, setState] = useState<GameState>(() =>
    createInitialState(index, { seed, recordEvents: true })
  );
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [attIds, setAttIds] = useState<string[]>([]);
  const [bombIds, setBombIds] = useState<string[]>([]);
  const [defIds, setDefIds] = useState<string[]>([]);
  const [reduceOdds, setReduceOdds] = useState<number>(0);
  const [aiAutoRun, setAiAutoRun] = useState<boolean>(mode === "ai_ai");
  const [showVcOverlays, setShowVcOverlays] = useState<boolean>(true);
  const [showWestBank, setShowWestBank] = useState<boolean>(true);
  const [showHexIds, setShowHexIds] = useState<boolean>(false);

  const isSideAi = useCallback(
    (side: Side): boolean => {
      if (mode === "ai_ai") return true;
      if (mode === "human_french") return side === "allied";
      if (mode === "human_allied") return side === "french";
      return false;
    },
    [mode]
  );

  const activeSide = activeSideFromPhase(state.phase);
  const decidingSide: Side | null =
    state.pendingCombat?.kind === "advance" && state.pendingCombat.advance
      ? state.pendingCombat.advance.side
      : state.pendingCombat?.kind === "bombard_retreat" && state.pendingCombat.bombardRetreat
        ? state.pendingCombat.bombardRetreat.side
        : activeSide;

  const isAiTurn = decidingSide !== null && isSideAi(decidingSide) && state.phase !== "game_over";

  const dispatch = useCallback(
    (action: Action) => {
      try {
        setState((prev) => applyAction(prev, action, index));
        if (action.type === "DECLARE_ATTACK" || action.type === "END_COMBAT" || action.type === "END_MOVEMENT") {
          setSelectedUnitId(null);
          setAttIds([]);
          setBombIds([]);
          setDefIds([]);
          setReduceOdds(0);
        }
      } catch (err) {
        notifications.show({
          color: "red",
          title: "Illegal Action",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [index]
  );

  const stepAi = useCallback(() => {
    if (!decidingSide || state.phase === "game_over") return;
    const legal = listLegalActions(state, index);
    if (legal.length === 0) return;
    const pol = decidingSide === "french" ? frenchPolicy : alliedPolicy;
    const act = pol.chooseAction(state, legal, index, decidingSide);
    dispatch(act);
  }, [alliedPolicy, decidingSide, dispatch, frenchPolicy, index, state]);

  useEffect(() => {
    if (!isAiTurn || !aiAutoRun) return;
    const timer = setTimeout(() => {
      stepAi();
    }, mode === "ai_ai" ? 60 : 120);
    return () => clearTimeout(timer);
  }, [aiAutoRun, isAiTurn, mode, stepAi]);

  // Also automatically step opponent AI in human-vs-AI modes unless paused
  useEffect(() => {
    if (mode === "human_french" || mode === "human_allied") {
      setAiAutoRun(true);
    }
  }, [mode]);

  const vc = useMemo(() => computeVictoryBreakdown(state, index), [state, index]);
  const obligations = useMemo(() => getRemainingObligations(state, index), [state, index]);

  const reachableCosts = useMemo(() => {
    if (!selectedUnitId || (state.phase !== "french_movement" && state.phase !== "allied_movement")) {
      return new Map<HexId, number>();
    }
    const u = state.units.find((x) => x.id === selectedUnitId);
    if (!u) return new Map<HexId, number>();
    return computeReachableHexes(state, u, index).costs;
  }, [index, selectedUnitId, state]);

  const advanceHexes = useMemo(() => {
    if (state.pendingCombat?.kind === "advance" && state.pendingCombat.advance) {
      return new Set(state.pendingCombat.advance.vacatedHexes);
    }
    return new Set<HexId>();
  }, [state.pendingCombat]);

  const combatPreview = useMemo(() => {
    if (state.phase !== "french_combat" && state.phase !== "allied_combat") return null;
    if (defIds.length === 0 || (attIds.length === 0 && bombIds.length === 0)) return null;
    return previewAttack(state, attIds, bombIds, defIds, reduceOdds, index);
  }, [attIds, bombIds, defIds, index, reduceOdds, state]);

  const handleHexClick = (hexId: HexId) => {
    if (isAiTurn) return;
    if (state.pendingCombat?.kind === "advance" && state.pendingCombat.advance && selectedUnitId) {
      if (state.pendingCombat.advance.vacatedHexes.includes(hexId)) {
        dispatch({ type: "ADVANCE_AFTER_COMBAT", unitId: selectedUnitId, toHex: hexId });
        setSelectedUnitId(null);
      }
      return;
    }
    if (selectedUnitId && reachableCosts.has(hexId)) {
      dispatch({ type: "MOVE_UNIT", unitId: selectedUnitId, toHex: hexId });
    }
  };

  const handleUnitClick = (unitId: string, _hexId: HexId) => {
    if (isAiTurn) return;
    const uDef = index.unitDefById.get(unitId)!;

    if (state.pendingCombat?.kind === "advance" && state.pendingCombat.advance) {
      if (state.pendingCombat.advance.eligibleUnitIds.includes(unitId)) {
        setSelectedUnitId(unitId);
      }
      return;
    }

    if (state.phase === "french_movement" || state.phase === "allied_movement") {
      if (uDef.side === activeSide) {
        setSelectedUnitId((prev) => (prev === unitId ? null : unitId));
      }
      return;
    }

    if (state.phase === "french_combat" || state.phase === "allied_combat") {
      if (uDef.side !== activeSide) {
        setDefIds((prev) =>
          prev.includes(unitId) ? prev.filter((x) => x !== unitId) : [...prev, unitId]
        );
      } else {
        // Toggle friendly unit in attackerIds or bombardIds (artillery at range >= 2)
        if (attIds.includes(unitId)) {
          setAttIds((prev) => prev.filter((x) => x !== unitId));
        } else if (bombIds.includes(unitId)) {
          setBombIds((prev) => prev.filter((x) => x !== unitId));
        } else if (uDef.type === "artillery" && defIds.length > 0) {
          // Try melee first if legal, else bombard
          const tryBomb = previewAttack(state, attIds, [...bombIds, unitId], defIds, reduceOdds, index);
          if (tryBomb.legal) {
            setBombIds((prev) => [...prev, unitId]);
          } else {
            setAttIds((prev) => [...prev, unitId]);
          }
        } else {
          setAttIds((prev) => [...prev, unitId]);
        }
      }
    }
  };

  const dueReinforcements = useMemo(() => {
    if (state.phase !== "french_movement") return [];
    return state.units.filter((u) => {
      if (!u.offMap || u.eliminated) return false;
      const d = index.unitDefById.get(u.id)!;
      return d.entryTurn !== null && d.entryTurn <= state.turn;
    });
  }, [index, state]);

  const selectedUnit = selectedUnitId ? state.units.find((u) => u.id === selectedUnitId) : null;
  const selectedUnitDef = selectedUnit ? index.unitDefById.get(selectedUnit.id) : null;

  const exportReplay = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `austerlitz-seed-${seed}-turn-${state.turn}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hour = index.pack.turnHours[state.turn - 1] ?? "16:00";

  return (
    <AppShell navbar={{ width: 420, breakpoint: "sm" }} padding="sm">
      <AppShell.Navbar p="sm" bg="#f7f3eb">
        <ScrollArea h="100%" offsetScrollbars>
          <Stack gap="sm">
            {/* Header & Turn Clock */}
            <Paper withBorder p="sm" bg="white">
              <Group justify="space-between" mb={6}>
                <Group gap="xs">
                  <Title order={4}>Austerlitz</Title>
                  <Badge color="indigo" variant="light">
                    Turn {state.turn}/10 · {hour}
                  </Badge>
                </Group>
                <Group gap={6}>
                  <Button component={Link} href="/" size="compact-xs" variant="subtle">
                    Home
                  </Button>
                  <Button size="compact-xs" variant="outline" onClick={exportReplay}>
                    Export
                  </Button>
                </Group>
              </Group>
              <Group justify="space-between" align="center">
                <Badge
                  size="md"
                  color={
                    state.phase === "game_over"
                      ? "dark"
                      : activeSide === "french"
                        ? "blue"
                        : "teal"
                  }
                >
                  {state.phase.replace("_", " ").toUpperCase()}
                </Badge>
                {isAiTurn && (
                  <Group gap={6}>
                    <Button size="compact-xs" onClick={stepAi} variant="light">
                      Step AI
                    </Button>
                    <Switch
                      size="xs"
                      label="Auto"
                      checked={aiAutoRun}
                      onChange={(e) => setAiAutoRun(e.currentTarget.checked)}
                    />
                  </Group>
                )}
              </Group>
            </Paper>

            {/* Movement Controls */}
            {(state.phase === "french_movement" || state.phase === "allied_movement") && !isAiTurn && (
              <Paper withBorder p="sm" bg="white">
                <Stack gap="xs">
                  <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                    Movement Phase
                  </Text>
                  {selectedUnit && selectedUnitDef ? (
                    <Group justify="space-between">
                      <div>
                        <Text size="sm" fw={700}>
                          {selectedUnitDef.designation} ({selectedUnitDef.combatStrength}-
                          {selectedUnitDef.movementAllowance})
                        </Text>
                        <Text size="xs" c="dimmed">
                          MP left: {selectedUnitDef.movementAllowance - selectedUnit.mpSpent} · Parent:{" "}
                          {index.parentDefById.get(selectedUnitDef.parentId)!.shortLabel}
                        </Text>
                      </div>
                      {selectedUnit.hasMoved && (
                        <Button
                          size="compact-xs"
                          variant="light"
                          color="gray"
                          onClick={() => dispatch({ type: "UNDO_UNIT_MOVE", unitId: selectedUnit.id })}
                        >
                          Undo
                        </Button>
                      )}
                    </Group>
                  ) : (
                    <Text size="xs" c="dimmed">
                      Click a friendly unit to see reachable hexes (green = 1 MP, amber = 2 MP uphill).
                    </Text>
                  )}

                  {dueReinforcements.length > 0 && (
                    <>
                      <Divider label="Due Reinforcements" />
                      <Group gap={6}>
                        {dueReinforcements.map((u) => {
                          const d = index.unitDefById.get(u.id)!;
                          const chk = canEnterReinforcement(state, u, index);
                          return (
                            <Button
                              key={u.id}
                              size="compact-xs"
                              variant="light"
                              color="blue"
                              disabled={!chk.legal}
                              onClick={() => dispatch({ type: "ENTER_REINFORCEMENT", unitId: u.id })}
                            >
                              Enter {d.designation} @{String(d.entryHex).padStart(4, "0")}
                            </Button>
                          );
                        })}
                      </Group>
                    </>
                  )}

                  <Button
                    color={activeSide === "french" ? "blue" : "teal"}
                    onClick={() => dispatch({ type: "END_MOVEMENT" })}
                  >
                    End Movement Phase
                  </Button>
                </Stack>
              </Paper>
            )}

            {/* Combat Controls */}
            {(state.phase === "french_combat" || state.phase === "allied_combat") && !isAiTurn && (
              <Paper withBorder p="sm" bg="white">
                <Stack gap="xs">
                  <Group justify="space-between">
                    <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                      Combat Phase
                    </Text>
                    <Badge
                      size="xs"
                      color={
                        obligations.mustAttackIds.length + obligations.mustDefendIds.length > 0
                          ? "red"
                          : "green"
                      }
                    >
                      Mandatory: {obligations.mustAttackIds.length} att / {obligations.mustDefendIds.length} def
                    </Badge>
                  </Group>

                  {state.pendingCombat ? (
                    <Alert color="orange" title={`Pending: ${state.pendingCombat.kind}`}>
                      {state.pendingCombat.kind === "advance" && (
                        <Stack gap="xs">
                          <Text size="xs">
                            Click an eligible unit, then click a highlighted vacated hex, or decline.
                          </Text>
                          <Button size="xs" variant="light" onClick={() => dispatch({ type: "DECLINE_ADVANCE" })}>
                            Decline Advance
                          </Button>
                        </Stack>
                      )}
                      {state.pendingCombat.kind === "exchange" && state.pendingCombat.exchange && (
                        <Stack gap="xs">
                          <Text size="xs">
                            Choose adjacent attackers totaling ≥ {state.pendingCombat.exchange.requiredCs} CS to eliminate:
                          </Text>
                          {listLegalActions(state, index)
                            .filter((a): a is Extract<Action, { type: "CHOOSE_EXCHANGE_LOSSES" }> => a.type === "CHOOSE_EXCHANGE_LOSSES")
                            .slice(0, 6)
                            .map((a, i) => (
                              <Button
                                key={i}
                                size="xs"
                                color="red"
                                variant="light"
                                onClick={() => dispatch(a)}
                              >
                                Lose: {a.unitIds.map((id) => index.unitDefById.get(id)!.designation).join(" + ")}
                              </Button>
                            ))}
                        </Stack>
                      )}
                      {state.pendingCombat.kind === "bombard_retreat" && state.pendingCombat.bombardRetreat && (
                        <Button
                          size="xs"
                          variant="light"
                          onClick={() =>
                            dispatch({
                              type: "BOMBARD_RETREAT",
                              unitId: state.pendingCombat!.bombardRetreat!.eligibleUnitIds[0]!,
                              toHex: null,
                            })
                          }
                        >
                          Keep Bombarding Artillery in Place
                        </Button>
                      )}
                    </Alert>
                  ) : (
                    <>
                      <Text size="xs" c="dimmed">
                        Click enemy defender(s), then click friendly melee/bombard unit(s).
                      </Text>
                      <Group gap={6}>
                        <Badge variant="outline" color="blue">
                          Melee: {attIds.length}
                        </Badge>
                        <Badge variant="outline" color="grape">
                          Bombard: {bombIds.length}
                        </Badge>
                        <Badge variant="outline" color="red">
                          Target: {defIds.length}
                        </Badge>
                        {(attIds.length > 0 || bombIds.length > 0 || defIds.length > 0) && (
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            onClick={() => {
                              setAttIds([]);
                              setBombIds([]);
                              setDefIds([]);
                              setReduceOdds(0);
                            }}
                          >
                            Clear
                          </Button>
                        )}
                      </Group>

                      {combatPreview && (
                        <Paper withBorder p="xs" bg="#f8fafc">
                          {combatPreview.legal ? (
                            <Stack gap={4}>
                              <Group justify="space-between">
                                <Text size="xs" fw={700}>
                                  {combatPreview.attackStrength} vs {combatPreview.defenseStrength} →{" "}
                                  {combatPreview.baseColumn} ⇒{" "}
                                  <Text span c="indigo" fw={800}>
                                    {combatPreview.finalColumn}
                                  </Text>
                                </Text>
                                <Text size="10px" c="dimmed">
                                  CRT: {CRT_1979[combatPreview.finalColumn].join(" ")}
                                </Text>
                              </Group>
                              <Group gap={4}>
                                {combatPreview.doubledDefenderIds.length > 0 && (
                                  <Badge size="xs" color="gray">
                                    Terrain ×2
                                  </Badge>
                                )}
                                {combatPreview.uphillShift !== 0 && (
                                  <Badge size="xs" color="orange">
                                    Uphill {combatPreview.uphillShift} col
                                  </Badge>
                                )}
                                {combatPreview.attackerDemoralizedShift !== 0 && (
                                  <Badge size="xs" color="red">
                                    Att Demor -1
                                  </Badge>
                                )}
                                {combatPreview.defenderDemoralizedShift !== 0 && (
                                  <Badge size="xs" color="green">
                                    Def Demor +1
                                  </Badge>
                                )}
                              </Group>
                              <Group justify="space-between" align="center" mt={4}>
                                <NumberInput
                                  size="xs"
                                  w={110}
                                  label="Vol. drop"
                                  min={0}
                                  max={4}
                                  value={reduceOdds}
                                  onChange={(v) => setReduceOdds(typeof v === "number" ? v : 0)}
                                />
                                <Button
                                  size="xs"
                                  color="red"
                                  onClick={() =>
                                    dispatch({
                                      type: "DECLARE_ATTACK",
                                      attackerIds: attIds,
                                      bombardIds: bombIds,
                                      defenderIds: defIds,
                                      reduceOddsSteps: reduceOdds,
                                    })
                                  }
                                >
                                  Resolve Attack
                                </Button>
                              </Group>
                            </Stack>
                          ) : (
                            <Text size="xs" c="red">
                              {combatPreview.reason}
                            </Text>
                          )}
                        </Paper>
                      )}

                      <Button
                        variant="light"
                        color={activeSide === "french" ? "blue" : "teal"}
                        onClick={() => dispatch({ type: "END_COMBAT" })}
                      >
                        End Combat Phase
                      </Button>
                    </>
                  )}
                </Stack>
              </Paper>
            )}

            {/* Map Overlay Toggles */}
            <Paper withBorder p="xs" bg="white">
              <Group justify="space-between">
                <Switch
                  size="xs"
                  label="VC Hexes"
                  checked={showVcOverlays}
                  onChange={(e) => setShowVcOverlays(e.currentTarget.checked)}
                />
                <Switch
                  size="xs"
                  label="West Bank"
                  checked={showWestBank}
                  onChange={(e) => setShowWestBank(e.currentTarget.checked)}
                />
                <Switch
                  size="xs"
                  label="Hex IDs"
                  checked={showHexIds}
                  onChange={(e) => setShowHexIds(e.currentTarget.checked)}
                />
              </Group>
            </Paper>

            {/* Victory Conditions & Formation Cohesion Panel (bottom of left panel) */}
            <VictoryPanel state={state} index={index} vc={vc} />
          </Stack>
        </ScrollArea>
      </AppShell.Navbar>

      <AppShell.Main h="100vh">
        <HexBoard
          state={state}
          index={index}
          selectedUnitId={selectedUnitId}
          reachableCosts={reachableCosts}
          selectedAttackerIds={attIds}
          selectedBombardIds={bombIds}
          selectedDefenderIds={defIds}
          advanceHexes={advanceHexes}
          showVcOverlays={showVcOverlays}
          showWestBank={showWestBank}
          showHexIds={showHexIds}
          onHexClick={handleHexClick}
          onUnitClick={handleUnitClick}
        />
      </AppShell.Main>
    </AppShell>
  );
}

export default function PlayPage() {
  return (
    <Suspense fallback={<Text p="md">Loading Austerlitz battlefield...</Text>}>
      <PlayContent />
    </Suspense>
  );
}
