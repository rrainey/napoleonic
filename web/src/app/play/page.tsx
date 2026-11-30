"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Alert,
  AppShell,
  Badge,
  Button,
  Divider,
  FileButton,
  Group,
  NumberInput,
  Paper,
  ScrollArea,
  Slider,
  Stack,
  Switch,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  CRT_1979,
  ODDS_COLUMNS,
  activeSideFromPhase,
  applyAction,
  areInContact,
  canEnterReinforcement,
  computeReachableHexes,
  computeVictoryBreakdown,
  createInitialState,
  getAusterlitzIndex,
  getRemainingObligations,
  isUnitHeldByMorningFog,
  listLegalActions,
  previewAttack,
  type Action,
  type GameState,
  type HexId,
  type OddsColumn,
  type Side,
} from "@napoleonic/engine";
import {
  DEFAULT_ALLIED_WEIGHTS,
  DEFAULT_FRENCH_WEIGHTS,
  DEFAULT_SEARCH_ALLIED_WEIGHTS,
  DEFAULT_SEARCH_FRENCH_WEIGHTS,
  createExpectimaxPolicy,
  createGreedyEvPolicy,
  createPromotedAlliedChampion,
  createPromotedFrenchChampion,
  createRandomLegalPolicy,
  createTacticalPolicy,
  type SimPolicy,
} from "@napoleonic/sim";
import { HexBoard } from "@/components/board/HexBoard";
import {
  CrtFloatingWindow,
  type CrtLiveOddsSelection,
} from "@/components/board/CrtFloatingWindow";
import { VictoryPanel } from "@/components/board/VictoryPanel";
import { OrderOfBattlePanel } from "@/components/board/OrderOfBattlePanel";

function makePolicy(name: string, side: Side): SimPolicy {
  if (
    name === "promoted-champion" ||
    name === "phase01-champion" ||
    name === "phase02-champion" ||
    name === "phase03-champion" ||
    name === "phase04-champion" ||
    name === "phase05-champion"
  ) {
    return side === "french" ? createPromotedFrenchChampion() : createPromotedAlliedChampion();
  }
  if (
    name === "expectimax-v5" ||
    name === "expectimax-v4" ||
    name === "expectimax-v3" ||
    name === "expectimax-v2" ||
    name === "expectimax-v1"
  ) {
    return createExpectimaxPolicy(
      `expectimax-v5-${side === "french" ? "fr" : "al"}`,
      `Expectimax v5 (${side})`,
      side === "french" ? DEFAULT_SEARCH_FRENCH_WEIGHTS : DEFAULT_SEARCH_ALLIED_WEIGHTS
    );
  }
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
  const morningFogHold = params.get("fog") !== "0";

  const index = useMemo(() => getAusterlitzIndex(), []);
  const frenchPolicy = useMemo(() => makePolicy(frAiName, "french"), [frAiName]);
  const alliedPolicy = useMemo(() => makePolicy(alAiName, "allied"), [alAiName]);

  const [state, setState] = useState<GameState>(() =>
    createInitialState(index, { seed, recordEvents: true, morningFogHold })
  );
  const stateRef = useRef<GameState>(state);
  stateRef.current = state;
  const [actionLog, setActionLog] = useState<Action[]>([]);
  const [replayMode, setReplayMode] = useState<{
    seed: number;
    actions: Action[];
    cursor: number;
    label: string;
  } | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [selectedFriendlyIds, setSelectedFriendlyIds] = useState<string[]>([]);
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
    state.pendingCombat?.kind === "retreat" && state.pendingCombat.retreat
      ? state.pendingCombat.retreat.side
      : state.pendingCombat?.kind === "advance" && state.pendingCombat.advance
        ? state.pendingCombat.advance.side
        : state.pendingCombat?.kind === "bombard_retreat" && state.pendingCombat.bombardRetreat
          ? state.pendingCombat.bombardRetreat.side
          : activeSide;

  const isAiTurn =
    replayMode === null &&
    decidingSide !== null &&
    isSideAi(decidingSide) &&
    state.phase !== "game_over";

  const dispatch = useCallback(
    (action: Action) => {
      try {
        const next = applyAction(stateRef.current, action, index);
        stateRef.current = next;
        setState(next);
        setActionLog((prev) => [...prev, action]);
        if (action.type === "DECLARE_ATTACK" || action.type === "END_COMBAT" || action.type === "END_MOVEMENT") {
          setSelectedUnitId(null);
          setSelectedFriendlyIds([]);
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

  const seekReplay = useCallback(
    (rSeed: number, actions: Action[], cursor: number) => {
      let s = createInitialState(index, { seed: rSeed, recordEvents: false });
      const clamped = Math.max(0, Math.min(actions.length, cursor));
      for (let i = 0; i < clamped; i++) {
        s = applyAction(s, actions[i]!, index);
      }
      stateRef.current = s;
      setState(s);
    },
    [index]
  );

  const loadReplayFile = useCallback(
    async (file: File | null) => {
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text()) as {
          seed?: number;
          actions?: Action[];
          frenchPolicyId?: string;
          alliedPolicyId?: string;
        };
        if (!Array.isArray(parsed.actions) || typeof parsed.seed !== "number") {
          throw new Error("Replay JSON must include numeric `seed` and `actions` array.");
        }
        setAiAutoRun(false);
        const label =
          parsed.frenchPolicyId && parsed.alliedPolicyId
            ? `${parsed.frenchPolicyId} vs ${parsed.alliedPolicyId}`
            : file.name;
        setReplayMode({
          seed: parsed.seed,
          actions: parsed.actions,
          cursor: 0,
          label,
        });
        seekReplay(parsed.seed, parsed.actions, 0);
      } catch (err) {
        notifications.show({
          color: "red",
          title: "Failed to load replay",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [seekReplay]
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

  // Partition selected friendly combat units into melee attackers vs. bombarding artillery
  // based on actual contact with selected defenders (independent of click order).
  const { attIds, bombIds } = useMemo(() => {
    const att: string[] = [];
    const bomb: string[] = [];
    const unitById = new Map(state.units.map((u) => [u.id, u]));
    const defUnits = defIds
      .map((id) => unitById.get(id))
      .filter(
        (u): u is NonNullable<typeof u> =>
          Boolean(u && !u.eliminated && !u.offMap && u.hex !== null)
      );

    for (const uid of selectedFriendlyIds) {
      const u = unitById.get(uid);
      const uDef = index.unitDefById.get(uid);
      if (!u || !uDef || u.eliminated || u.offMap || u.hex === null) continue;
      if (uDef.type !== "artillery") {
        att.push(uid);
      } else {
        const inContactWithAllDefs =
          defUnits.length > 0 &&
          defUnits.every((d) => areInContact(u.hex!, d.hex!, index));
        if (inContactWithAllDefs) {
          att.push(uid);
        } else {
          bomb.push(uid);
        }
      }
    }
    return { attIds: att, bombIds: bomb };
  }, [defIds, index, selectedFriendlyIds, state.units]);

  const combatPreview = useMemo(() => {
    if (state.phase !== "french_combat" && state.phase !== "allied_combat") return null;
    if (defIds.length === 0 || (attIds.length === 0 && bombIds.length === 0)) return null;
    return previewAttack(state, attIds, bombIds, defIds, reduceOdds, index);
  }, [attIds, bombIds, defIds, index, reduceOdds, state]);

  // Native (unreduced) preview for the docked CRT odds slider
  const nativeCombatPreview = useMemo(() => {
    if (state.phase !== "french_combat" && state.phase !== "allied_combat") return null;
    if (defIds.length === 0 || (attIds.length === 0 && bombIds.length === 0)) return null;
    return previewAttack(state, attIds, bombIds, defIds, 0, index);
  }, [attIds, bombIds, defIds, index, state]);

  const liveOddsSelection = useMemo<CrtLiveOddsSelection | null>(() => {
    if (!combatPreview?.legal || !nativeCombatPreview?.legal) return null;
    const nativeIdx = ODDS_COLUMNS.indexOf(nativeCombatPreview.finalColumn);
    const allowedColumns = ODDS_COLUMNS.slice(0, nativeIdx + 1);
    const modifiers: string[] = [];
    if (combatPreview.doubledDefenderIds.length > 0) modifiers.push("Terrain ×2");
    if (combatPreview.uphillShift !== 0) modifiers.push(`Uphill ${combatPreview.uphillShift}`);
    if (combatPreview.attackerDemoralizedShift !== 0) modifiers.push("Att Demor −1");
    if (combatPreview.defenderDemoralizedShift !== 0) modifiers.push("Def Demor +1");
    return {
      nativeOdds: nativeCombatPreview.finalColumn,
      selectedOdds: combatPreview.finalColumn,
      allowedColumns,
      canSlide: !isAiTurn && !replayMode && allowedColumns.length > 1,
      label: `ATK ${combatPreview.attackStrength} vs DEF ${combatPreview.defenseStrength} → ${combatPreview.finalColumn}`,
      reducedSteps: reduceOdds,
      modifiers,
    };
  }, [combatPreview, isAiTurn, nativeCombatPreview, reduceOdds, replayMode]);

  const handleSelectOddsColumn = useCallback(
    (col: OddsColumn) => {
      if (!nativeCombatPreview?.legal) return;
      const nativeIdx = ODDS_COLUMNS.indexOf(nativeCombatPreview.finalColumn);
      const targetIdx = ODDS_COLUMNS.indexOf(col);
      if (targetIdx < 0 || targetIdx > nativeIdx) return;
      // Map final-column delta directly to voluntary reduceOddsSteps
      setReduceOdds(nativeIdx - targetIdx);
    },
    [nativeCombatPreview]
  );

  const handleResolveSelectedAttack = useCallback(() => {
    if (!combatPreview?.legal) return;
    dispatch({
      type: "DECLARE_ATTACK",
      attackerIds: attIds,
      bombardIds: bombIds,
      defenderIds: defIds,
      reduceOddsSteps: reduceOdds,
    });
  }, [attIds, bombIds, combatPreview, defIds, dispatch, reduceOdds]);

  const handleRetreatChoice = useCallback(
    (unitId: string, toHex: HexId | null) => {
      if (state.pendingCombat?.kind === "retreat" && toHex !== null) {
        dispatch({ type: "CHOOSE_RETREAT", unitId, toHex });
      } else if (state.pendingCombat?.kind === "bombard_retreat") {
        dispatch({ type: "BOMBARD_RETREAT", unitId, toHex });
      }
    },
    [dispatch, state.pendingCombat]
  );

  const handleAdvanceChoice = useCallback(
    (unitId: string, toHex: HexId | null) => {
      if (toHex === null) {
        dispatch({ type: "DECLINE_ADVANCE" });
      } else {
        dispatch({ type: "ADVANCE_AFTER_COMBAT", unitId, toHex });
      }
    },
    [dispatch]
  );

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
      if (state.pendingCombat) return;
      const clickedUnit = state.units.find((u) => u.id === unitId);
      if (!clickedUnit || clickedUnit.eliminated || clickedUnit.offMap) return;

      if (uDef.side !== activeSide) {
        if (state.attackedDefenderIds.includes(unitId)) {
          notifications.show({
            color: "yellow",
            title: "Already Attacked",
            message: `${uDef.designation} was already attacked this combat phase.`,
          });
          return;
        }
        setDefIds((prev) =>
          prev.includes(unitId) ? prev.filter((x) => x !== unitId) : [...prev, unitId]
        );
      } else {
        if (clickedUnit.hasAttacked) {
          notifications.show({
            color: "yellow",
            title: "Unit Already Attacked",
            message: `${uDef.designation} has already attacked this combat phase.`,
          });
          return;
        }
        // Toggle friendly unit (auto-classified into melee vs. bombard based on contact)
        setSelectedFriendlyIds((prev) =>
          prev.includes(unitId) ? prev.filter((x) => x !== unitId) : [...prev, unitId]
        );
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
    const payload = {
      scenarioId: state.scenarioId,
      rulesPackVersion: state.rulesPackVersion,
      rulesHash: state.rulesHash,
      seed,
      frenchPolicyId: mode === "human_french" || mode === "human_human" ? "human" : frAiName,
      alliedPolicyId: mode === "human_allied" || mode === "human_human" ? "human" : alAiName,
      actions: actionLog,
      finalState: state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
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
                  <FileButton onChange={loadReplayFile} accept="application/json">
                    {(props) => (
                      <Button {...props} size="compact-xs" variant="light">
                        Replay
                      </Button>
                    )}
                  </FileButton>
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

            {/* Replay Scrubber (when inspecting a loaded replay JSON) */}
            {replayMode && (
              <Paper withBorder p="sm" bg="#fffbeb">
                <Stack gap="xs">
                  <Group justify="space-between">
                    <Text size="xs" fw={700} c="orange.9">
                      REPLAY: {replayMode.label}
                    </Text>
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      color="gray"
                      onClick={() => setReplayMode(null)}
                    >
                      Exit Replay
                    </Button>
                  </Group>
                  <Slider
                    min={0}
                    max={replayMode.actions.length}
                    value={replayMode.cursor}
                    onChange={(val) => {
                      setReplayMode((prev) => (prev ? { ...prev, cursor: val } : null));
                      seekReplay(replayMode.seed, replayMode.actions, val);
                    }}
                  />
                  <Group justify="space-between">
                    <Text size="xs" c="dimmed">
                      Action {replayMode.cursor} / {replayMode.actions.length}
                    </Text>
                    <Group gap={4}>
                      <Button
                        size="compact-xs"
                        variant="light"
                        disabled={replayMode.cursor <= 0}
                        onClick={() => {
                          const next = Math.max(0, replayMode.cursor - 1);
                          setReplayMode((p) => (p ? { ...p, cursor: next } : null));
                          seekReplay(replayMode.seed, replayMode.actions, next);
                        }}
                      >
                        Prev
                      </Button>
                      <Button
                        size="compact-xs"
                        variant="light"
                        disabled={replayMode.cursor >= replayMode.actions.length}
                        onClick={() => {
                          const next = Math.min(replayMode.actions.length, replayMode.cursor + 1);
                          setReplayMode((p) => (p ? { ...p, cursor: next } : null));
                          seekReplay(replayMode.seed, replayMode.actions, next);
                        }}
                      >
                        Next
                      </Button>
                    </Group>
                  </Group>
                </Stack>
              </Paper>
            )}

            {/* Movement Controls */}
            {!replayMode && (state.phase === "french_movement" || state.phase === "allied_movement") && !isAiTurn && (
              <Paper withBorder p="sm" bg="white">
                <Stack gap="xs">
                  <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                    Movement Phase
                  </Text>
                  {state.turn === 1 &&
                    state.phase === "french_movement" &&
                    state.options.morningFogHold !== false && (
                      <Badge color="yellow" variant="light" size="xs">
                        Morning Fog Hold: Soult&apos;s IV Corps assault releases at 08:00 (Turn 2)
                      </Badge>
                    )}
                  {selectedUnit && selectedUnitDef ? (
                    <Group justify="space-between">
                      <div>
                        <Text size="sm" fw={700}>
                          {selectedUnitDef.designation} ({selectedUnitDef.combatStrength}-
                          {selectedUnitDef.movementAllowance})
                        </Text>
                        <Text size="xs" c="dimmed">
                          {isUnitHeldByMorningFog(state, selectedUnit.id)
                            ? "Held in Morning Fog (Turn 1) · Releases at 08:00"
                            : `MP left: ${selectedUnitDef.movementAllowance - selectedUnit.mpSpent} · Parent: ${index.parentDefById.get(selectedUnitDef.parentId)!.shortLabel}`}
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
                      Click a friendly unit to highlight feasible moves in green (faint numbers show MP cost).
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
            {!replayMode && (state.phase === "french_combat" || state.phase === "allied_combat") && !isAiTurn && (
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
                      {state.pendingCombat.kind === "retreat" && state.pendingCombat.retreat && (
                        <Text size="xs">
                          Click a pulsing orange retreat arrow on the map for{" "}
                          <strong>
                            {index.unitDefById.get(state.pendingCombat.retreat.unitIds[0]!)?.designation}
                          </strong>
                          .
                        </Text>
                      )}
                      {state.pendingCombat.kind === "advance" && (
                        <Stack gap="xs">
                          <Text size="xs">
                            Click a pulsing cyan advance arrow on the map (or click <strong>HOLD</strong> on the vacated hex).
                          </Text>
                          <Button size="xs" variant="light" onClick={() => dispatch({ type: "DECLINE_ADVANCE" })}>
                            Decline Advance (HOLD)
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
                        {obligations.mustAttackIds.length + obligations.mustDefendIds.length > 0
                          ? " Highlighted: amber = must attack, red = must be attacked."
                          : ""}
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
                        {(selectedFriendlyIds.length > 0 || defIds.length > 0) && (
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            onClick={() => {
                              setSelectedFriendlyIds([]);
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

            {/* Victory Conditions Panel */}
            <VictoryPanel state={state} index={index} vc={vc} />

            {/* Order of Battle Status Panel */}
            <OrderOfBattlePanel
              state={state}
              index={index}
              selectedUnitId={selectedUnitId}
              onSelectUnit={(unitId) => {
                const u = state.units.find((x) => x.id === unitId);
                if (u && !u.eliminated && !u.offMap && u.hex !== null) {
                  handleUnitClick(unitId, u.hex);
                }
              }}
            />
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
          mustAttackIds={
            !state.pendingCombat &&
            (state.phase === "french_combat" || state.phase === "allied_combat")
              ? obligations.mustAttackIds
              : []
          }
          mustDefendIds={
            !state.pendingCombat &&
            (state.phase === "french_combat" || state.phase === "allied_combat")
              ? obligations.mustDefendIds
              : []
          }
          advanceHexes={advanceHexes}
          pendingCanAct={!isAiTurn && !replayMode}
          onRetreatChoice={handleRetreatChoice}
          onAdvanceChoice={handleAdvanceChoice}
          bottomLeftOverlay={
            <CrtFloatingWindow
              open
              docked
              liveOddsSelection={liveOddsSelection}
              onSelectOddsColumn={handleSelectOddsColumn}
              onResolveAttack={handleResolveSelectedAttack}
              canResolve={Boolean(combatPreview?.legal && !isAiTurn && !replayMode)}
            />
          }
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
