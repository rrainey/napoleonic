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

function outcomeLabel(tier: OutcomeTier): { text: string; color: string } {
  if (tier === "french_decisive") return { text: "French Decisive (Pressburg)", color: "blue" };
  if (tier === "french_tactical") return { text: "French Tactical Victory", color: "indigo" };
  if (tier === "draw") return { text: "Contested / Draw", color: "yellow" };
  return { text: "Allied Strategic Victory", color: "red" };
}

function OwnerChip({ label, owner }: { label: string; owner: Side }) {
  return (
    <Group justify="space-between" gap={4} wrap="nowrap">
      <Text size="xs" truncate>
        {label}
      </Text>
      <Badge size="xs" color={owner === "french" ? "blue" : "teal"} variant="filled">
        {owner === "french" ? "FR" : "AL"}
      </Badge>
    </Group>
  );
}

export function VictoryPanel({
  state,
  index,
  vc,
}: {
  state: GameState;
  index: ScenarioIndex;
  vc: VictoryBreakdown;
}) {
  const tier = outcomeLabel(vc.projectedOutcome);
  // Map Net VP [-20, +30] into [0, 100] progress gauge
  const gaugePct = Math.max(0, Math.min(100, ((vc.netVp + 20) / 50) * 100));

  const frenchParents = index.pack.parents.filter((p) => p.side === "french");
  const alliedParents = index.pack.parents.filter((p) => p.side === "allied");

  return (
    <Paper withBorder p="sm" radius="sm" bg="white">
      <Stack gap="xs">
        <Group justify="space-between" align="center">
          <Text size="xs" fw={700} tt="uppercase" c="dimmed">
            Victory Conditions ({state.phase === "game_over" ? "Final" : "Live @ 16:00"})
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
            Allied {vc.alliedVp} VP
          </Text>
        </Group>

        <Progress
          value={gaugePct}
          color={vc.netVp >= 10 ? "blue" : vc.netVp >= 1 ? "yellow" : "red"}
          size="sm"
        />
        <Group justify="space-between">
          <Text size="10px" c="dimmed">
            ≤0 Allied Win
          </Text>
          <Text size="10px" c="dimmed">
            +1..+9 Draw
          </Text>
          <Text size="10px" c="dimmed">
            +10 Tactical
          </Text>
          <Text size="10px" c="dimmed">
            +20 Decisive
          </Text>
        </Group>

        <Divider />

        {/* Key Strategic Hexes & Operational Conditions */}
        <SimpleGrid cols={2} spacing={6}>
          <OwnerChip label="★ Pratzen Vill." owner={vc.pratzenVillageOwner} />
          <OwnerChip label="★ Pratzen Summ." owner={vc.pratzenSummitOwner} />
          <OwnerChip label="◆ Santon (AL +6)" owner={vc.santonOwner} />
          <OwnerChip label="◆ Schlapanitz" owner={vc.schlapanitzOwner} />
          <OwnerChip label="◆ Blasowitz" owner={vc.blasowitzOwner} />
          <OwnerChip label="◆ Holubitz" owner={vc.holubitzOwner} />
        </SimpleGrid>

        <SimpleGrid cols={2} spacing={6}>
          <Paper withBorder p={6} bg="#f8fafc">
            <Text size="10px" c="dimmed">
              Deep West-Bank AL Inf (Cols 1–4)
            </Text>
            <Text size="xs" fw={700} c={vc.westBankAlliedInfCs > 0 ? "red.7" : "dimmed"}>
              {vc.westBankAlliedInfCs} CS (+
              {Math.min(index.pack.victoryConfig.westBankInfCsCapVp, vc.westBankAlliedInfCs)} AL VP)
            </Text>
          </Paper>
          <Paper withBorder p={6} bg="#f8fafc">
            <Text size="10px" c="dimmed">
              Southern Pocket / Isolation
            </Text>
            <Text
              size="xs"
              fw={700}
              c={vc.pocketedAlliedCs > 0 || state.alliedParentIsolations > 0 ? "blue.8" : "dimmed"}
            >
              {vc.pocketedAlliedCs} CS (+
              {Math.floor(
                vc.pocketedAlliedCs * (index.pack.victoryConfig.pocketCsMultiplier ?? 1)
              )}{" "}
              FR)
              {state.alliedParentIsolations > 0
                ? ` · Iso +${Math.min(
                    index.pack.victoryConfig.alliedIsolationCapVp ?? 0,
                    state.alliedParentIsolations *
                      (index.pack.victoryConfig.alliedIsolationParentVp ?? 0)
                  )}`
                : ""}
            </Text>
          </Paper>
        </SimpleGrid>

        {(vc.brunnRoadCut || vc.frenchReserveShattered) && (
          <Group gap="xs">
            {vc.brunnRoadCut && (
              <Badge color="red" size="xs">
                Brünn Road Cut (+8 AL VP, blocks FR Decisive)
              </Badge>
            )}
            {vc.frenchReserveShattered && (
              <Badge color="red" size="xs">
                FR Reserve Shattered (blocks FR Decisive)
              </Badge>
            )}
          </Group>
        )}

        <Accordion variant="separated" chevronPosition="right" defaultValue={null}>
          <Accordion.Item value="vp-items">
            <Accordion.Control py={4}>
              <Text size="xs" fw={600}>
                VP Breakdown ({vc.frenchItems.length} FR / {vc.alliedItems.length} AL items)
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
                  ALLIED VP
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

          <Accordion.Item value="cohesion">
            <Accordion.Control py={4}>
              <Text size="xs" fw={600}>
                Formation Cohesion (16 Parents)
              </Text>
            </Accordion.Control>
            <Accordion.Panel>
              <Stack gap={6}>
                {[
                  { title: "French Parents", list: frenchParents, color: "blue" },
                  { title: "Allied Parents", list: alliedParents, color: "teal" },
                ].map((grp) => (
                  <div key={grp.title}>
                    <Text size="10px" fw={700} c={`${grp.color}.8`} mb={4}>
                      {grp.title}
                    </Text>
                    <Stack gap={3}>
                      {grp.list.map((p) => {
                        const st = state.parents[p.id]!;
                        const pct = Math.min(100, (st.strain / p.cohesionThreshold) * 100);
                        return (
                          <div key={p.id}>
                            <Group justify="space-between" gap={4}>
                              <Text size="11px" fw={600}>
                                {p.shortLabel}
                              </Text>
                              <Group gap={4}>
                                {st.isolated && (
                                  <Badge size="xs" color="orange">
                                    ISO
                                  </Badge>
                                )}
                                {st.shattered ? (
                                  <Badge size="xs" color="dark">
                                    SHAT
                                  </Badge>
                                ) : st.demoralized ? (
                                  <Badge size="xs" color="red">
                                    DEMOR
                                  </Badge>
                                ) : null}
                                <Text size="10px" c="dimmed">
                                  {st.strain}/{p.cohesionThreshold}
                                </Text>
                              </Group>
                            </Group>
                            <Progress
                              value={pct}
                              size={4}
                              color={st.demoralized ? "red" : grp.color}
                            />
                          </div>
                        );
                      })}
                    </Stack>
                  </div>
                ))}
              </Stack>
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>
      </Stack>
    </Paper>
  );
}
