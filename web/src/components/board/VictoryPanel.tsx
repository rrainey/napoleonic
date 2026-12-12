"use client";

import React from "react";
import {
  Accordion,
  Badge,
  Divider,
  Group,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import type {
  GameState,
  OutcomeTier,
  ScenarioIndex,
  Side,
  VictoryBreakdown,
} from "@napoleonic/engine";
import { VpProgressionChart, type TurnVpPoint } from "./ReplayInspectorPanel";

function outcomeLabel(
  tier: OutcomeTier,
  scenarioId: string,
  alliedName: string
): { text: string; color: string } {
  if (tier === "french_decisive") {
    return {
      text: scenarioId === "austerlitz" ? "French Decisive (Pressburg)" : "French Decisive Victory",
      color: "blue",
    };
  }
  if (tier === "french_tactical") return { text: "French Tactical Victory", color: "indigo" };
  if (tier === "draw") return { text: "Contested / Draw", color: "yellow" };
  return { text: `${alliedName} Strategic Victory`, color: "red" };
}

function OwnerChip({ label, owner, alliedShort }: { label: string; owner: Side; alliedShort: string }) {
  return (
    <Group justify="space-between" gap={4} wrap="nowrap">
      <Text size="xs" truncate>
        {label}
      </Text>
      <Badge size="xs" color={owner === "french" ? "blue" : "teal"} variant="filled">
        {owner === "french" ? "FR" : alliedShort}
      </Badge>
    </Group>
  );
}

export function VictoryPanel({
  state,
  index,
  vc,
  vpHistory,
}: {
  state: GameState;
  index: ScenarioIndex;
  vc: VictoryBreakdown;
  vpHistory?: readonly TurnVpPoint[];
}) {
  const alliedName = index.pack.alliedLabel ?? "Allied";
  const alliedShort = alliedName === "Prussian" ? "PR" : "AL";
  const tier = outcomeLabel(vc.projectedOutcome, index.pack.scenarioId, alliedName);
  const vcfg = index.pack.victoryConfig;
  const scoring = index.pack.scoring;
  // Map Net VP [-20, +30] into [0, 100] progress gauge
  const gaugePct = Math.max(0, Math.min(100, ((vc.netVp + 20) / 50) * 100));
  const currentHour = index.pack.turnHours[state.turn - 1] ?? "16:00";

  return (
    <Paper withBorder p="sm" radius="sm" bg="white">
      <Stack gap="xs">
        <Group justify="space-between" align="center">
          <Text size="xs" fw={700} tt="uppercase" c="dimmed">
            Victory Conditions ({state.phase === "game_over" ? "Final" : `Turn ${state.turn} · ${currentHour}`})
          </Text>
          <Badge color={tier.color} variant="light" size="sm">
            {tier.text}
          </Badge>
        </Group>

        <Group justify="space-between" align="baseline">
          <Text size="sm" fw={700} c="blue.8">
            French {vc.frenchVp} VP
          </Text>
          <Text size="sm" fw={800}>
            Net {vc.netVp >= 0 ? `+${vc.netVp}` : vc.netVp}
          </Text>
          <Text size="sm" fw={700} c="teal.8">
            {alliedName} {vc.alliedVp} VP
          </Text>
        </Group>

        <Progress
          value={gaugePct}
          color={vc.netVp >= vcfg.frenchTacticalNetVp ? "blue" : vc.netVp >= vcfg.drawMinNetVp ? "yellow" : "red"}
          size="sm"
        />
        <Group justify="space-between">
          <Text size="10px" c="dimmed">
            ≤{vcfg.drawMinNetVp - 1} {alliedName} Win
          </Text>
          <Text size="10px" c="dimmed">
            {vcfg.drawMinNetVp >= 0 ? `+${vcfg.drawMinNetVp}` : vcfg.drawMinNetVp}..+{vcfg.frenchTacticalNetVp - 1} Draw
          </Text>
          <Text size="10px" c="dimmed">
            +{vcfg.frenchTacticalNetVp} Tactical
          </Text>
          <Text size="10px" c="dimmed">
            +{vcfg.frenchDecisiveNetVp} Decisive
          </Text>
        </Group>

        {vpHistory && vpHistory.length >= 2 && (
          <VpProgressionChart points={vpHistory} currentTurn={state.turn} compact />
        )}

        <Divider />

        {/* Key Strategic Hexes & Operational Conditions */}
        {scoring ? (
          <SimpleGrid cols={2} spacing={6}>
            {scoring.objectiveHexes.map((o) => (
              <OwnerChip
                key={o.hex}
                label={`${o.tag === "primary_obj" ? "★" : "◆"} ${o.label}`}
                owner={state.objectiveControl[o.hex] ?? o.initialOwner}
                alliedShort={alliedShort}
              />
            ))}
          </SimpleGrid>
        ) : (
          <SimpleGrid cols={2} spacing={6}>
            <OwnerChip label="★ Pratzen Vill." owner={vc.pratzenVillageOwner} alliedShort={alliedShort} />
            <OwnerChip label="★ Pratzen Summ." owner={vc.pratzenSummitOwner} alliedShort={alliedShort} />
            <OwnerChip label="◆ Santon (AL +6)" owner={vc.santonOwner} alliedShort={alliedShort} />
            <OwnerChip label="◆ Schlapanitz" owner={vc.schlapanitzOwner} alliedShort={alliedShort} />
            <OwnerChip label="◆ Blasowitz" owner={vc.blasowitzOwner} alliedShort={alliedShort} />
            <OwnerChip label="◆ Holubitz" owner={vc.holubitzOwner} alliedShort={alliedShort} />
          </SimpleGrid>
        )}

        <SimpleGrid cols={2} spacing={6}>
          <Paper withBorder p={6} bg="#f8fafc">
            <Text size="10px" c="dimmed">
              {scoring?.penetrationZone ? scoring.penetrationZone.label : "Deep West-Bank AL Inf (Cols 1–4)"}
            </Text>
            <Text
              size="xs"
              fw={700}
              c={
                vc.westBankAlliedInfCs > 0
                  ? scoring?.penetrationZone?.side === "french"
                    ? "blue.8"
                    : "red.7"
                  : "dimmed"
              }
            >
              {vc.westBankAlliedInfCs} CS (+
              {Math.min(
                scoring?.penetrationZone?.capVp ?? vcfg.westBankInfCsCapVp,
                vc.westBankAlliedInfCs
              )}{" "}
              {scoring?.penetrationZone?.side === "french" ? "FR" : alliedShort} VP)
            </Text>
          </Paper>
          <Paper withBorder p={6} bg="#f8fafc">
            <Text size="10px" c="dimmed">
              {scoring ? `${alliedName} Pocket / Isolation` : "Southern Pocket / Isolation"}
            </Text>
            <Text
              size="xs"
              fw={700}
              c={vc.pocketedAlliedCs > 0 || state.alliedParentIsolations > 0 ? "blue.8" : "dimmed"}
            >
              {vc.pocketedAlliedCs} CS (+
              {Math.floor(
                vc.pocketedAlliedCs * (vcfg.pocketCsMultiplier ?? 1)
              )}{" "}
              FR)
              {state.alliedParentIsolations > 0
                ? ` · Iso +${Math.min(
                    vcfg.alliedIsolationCapVp ?? 0,
                    state.alliedParentIsolations * (vcfg.alliedIsolationParentVp ?? 0)
                  )}`
                : ""}
            </Text>
          </Paper>
        </SimpleGrid>

        {(vc.brunnRoadCut || vc.frenchReserveShattered) && (
          <Group gap="xs">
            {vc.brunnRoadCut && (
              <Badge color="red" size="xs">
                {scoring ? "French Base Seized (blocks FR Decisive)" : "Brünn Road Cut (+8 AL VP, blocks FR Decisive)"}
              </Badge>
            )}
            {vc.frenchReserveShattered && (
              <Badge color="red" size="xs">
                {scoring ? "Imperial Guard Shattered (blocks FR Decisive)" : "FR Reserve Shattered (blocks FR Decisive)"}
              </Badge>
            )}
          </Group>
        )}

        <Accordion variant="separated" chevronPosition="right" defaultValue={null}>
          <Accordion.Item value="vp-items">
            <Accordion.Control py={4}>
              <Text size="xs" fw={600}>
                VP Breakdown ({vc.frenchItems.length} FR / {vc.alliedItems.length} {alliedShort} items)
              </Text>
            </Accordion.Control>
            <Accordion.Panel>
              <Stack gap={4}>
                <Text size="10px" fw={700} c="blue.8">
                  FRENCH VP
                </Text>
                {vc.frenchItems.length === 0 ? (
                  <Text size="xs" c="dimmed">
                    None yet
                  </Text>
                ) : (
                  vc.frenchItems.map((it, i) => (
                    <Group key={i} justify="space-between" gap={4}>
                      <Text size="xs">{it.label}</Text>
                      <Text size="xs" fw={700}>
                        +{it.vp}
                      </Text>
                    </Group>
                  ))
                )}
                <Divider my={2} />
                <Text size="10px" fw={700} c="teal.8">
                  {alliedName.toUpperCase()} VP
                </Text>
                {vc.alliedItems.length === 0 ? (
                  <Text size="xs" c="dimmed">
                    None yet
                  </Text>
                ) : (
                  vc.alliedItems.map((it, i) => (
                    <Group key={i} justify="space-between" gap={4}>
                      <Text size="xs">{it.label}</Text>
                      <Text size="xs" fw={700}>
                        +{it.vp}
                      </Text>
                    </Group>
                  ))
                )}
              </Stack>
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>
      </Stack>
    </Paper>
  );
}
