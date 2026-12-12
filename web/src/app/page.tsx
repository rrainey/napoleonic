"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  Card,
  Container,
  Divider,
  Group,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Title,
} from "@mantine/core";
import { AUSTERLITZ_PACK, LIGNY_PACK, type ScenarioId } from "@napoleonic/engine";

type PlayMode = "human_human" | "human_french" | "human_allied" | "ai_ai";

const AI_POLICIES = [
  { value: "promoted-champion", label: "Phase 09 RSI Champion (Expectimax v9 Neural + Reply)" },
  { value: "expectimax-v5", label: "Expectimax v5 (Default Joint-Planning Search)" },
  { value: "tactical-v0", label: "Tactical v0 (Phase 00 Baseline)" },
  { value: "greedy-ev", label: "Greedy EV (1-ply Combat)" },
  { value: "random-legal", label: "Random Legal (Floor)" },
];

const AUSTERLITZ_REPLAYS = [
  {
    phase: "phase-09-opponent-reply-v9-rsi",
    file: "replay-french-decisive.json",
    title: "French Decisive Victory",
    badge: "+47 VP",
    color: "blue",
    desc: "Seed 330523 · Phase 09 Neural+Reply Champions (v1.4)",
  },
  {
    phase: "phase-09-opponent-reply-v9-rsi",
    file: "replay-allied-strategic.json",
    title: "Allied Strategic Victory",
    badge: "−30 VP",
    color: "red",
    desc: "Seed 330987 · Phase 09 Neural+Reply Champions (v1.4)",
  },
  {
    phase: "phase-09-opponent-reply-v9-rsi",
    file: "replay-french-tactical.json",
    title: "French Tactical Duel",
    badge: "+15 VP",
    color: "indigo",
    desc: "Seed 331741 · Phase 09 Neural+Reply Champions (v1.4)",
  },
  {
    phase: "phase-09-opponent-reply-v9-rsi",
    file: "replay-draw.json",
    title: "Knife-Edge Draw",
    badge: "+5 VP Draw",
    color: "yellow",
    desc: "Seed 330291 · Phase 09 Neural+Reply Champions (v1.4)",
  },
];

const LIGNY_REPLAYS = [
  {
    phase: "ligny-phase-02-neural-rsi",
    file: "replay-french-decisive.json",
    title: "French Decisive Breakthrough",
    badge: "+53 VP",
    color: "blue",
    desc: "Seed 851161 · Ligny Phase 02 Neural Champions (v1.0)",
  },
  {
    phase: "ligny-phase-02-neural-rsi",
    file: "replay-allied-strategic.json",
    title: "Prussian Strategic Victory",
    badge: "−40 VP",
    color: "red",
    desc: "Seed 851103 · Ligny Phase 02 Neural Champions (v1.0)",
  },
  {
    phase: "ligny-phase-02-neural-rsi",
    file: "replay-french-tactical.json",
    title: "French Tactical Victory",
    badge: "+16 VP",
    color: "indigo",
    desc: "Seed 851451 · Ligny Phase 02 Neural Champions (v1.0)",
  },
  {
    phase: "ligny-phase-02-neural-rsi",
    file: "replay-draw.json",
    title: "Knife-Edge Draw",
    badge: "+1 VP Draw",
    color: "yellow",
    desc: "Seed 852205 · Ligny Phase 02 Neural Champions (v1.0)",
  },
];

export default function HomePage() {
  const router = useRouter();
  const [scenario, setScenario] = useState<ScenarioId>("austerlitz");
  const [mode, setMode] = useState<PlayMode>("human_french");
  const [frenchPolicy, setFrenchPolicy] = useState<string>("promoted-champion");
  const [alliedPolicy, setAlliedPolicy] = useState<string>("promoted-champion");
  const [seed, setSeed] = useState<number>(1805);
  const [morningFogHold, setMorningFogHold] = useState<boolean>(true);

  const activePack = scenario === "ligny" ? LIGNY_PACK : AUSTERLITZ_PACK;
  const alliedLabel = activePack.alliedLabel ?? "Allied";
  const frStartCs = activePack.units
    .filter((u) => u.side === "french")
    .reduce((s, u) => s + u.combatStrength, 0);
  const alStartCs = activePack.units
    .filter((u) => u.side === "allied")
    .reduce((s, u) => s + u.combatStrength, 0);
  const scenarioPolicies =
    scenario === "ligny"
      ? [
          { value: "promoted-champion", label: "Ligny Phase 02 RSI Champion (Expectimax Neural + Reply)" },
          ...AI_POLICIES.slice(1),
        ]
      : AI_POLICIES;
  const curatedReplays = scenario === "ligny" ? LIGNY_REPLAYS : AUSTERLITZ_REPLAYS;

  const handleScenarioChange = (next: ScenarioId) => {
    setScenario(next);
    setSeed(next === "ligny" ? 1815 : 1805);
  };

  const launch = () => {
    const params = new URLSearchParams({
      scenario,
      mode,
      seed: String(seed || (scenario === "ligny" ? 1815 : 1805)),
      frAi: frenchPolicy,
      alAi: alliedPolicy,
      fog: scenario === "austerlitz" && morningFogHold ? "1" : "0",
    });
    router.push(`/play?${params.toString()}`);
  };

  return (
    <Container size="md" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-end">
          <div>
            <Group gap="xs" mb={4}>
              <Badge color="indigo" variant="filled">
                MIT Open Source
              </Badge>
              <Badge color="teal" variant="light">
                {activePack.rulesPackVersion}
              </Badge>
              <Badge color="gray" variant="outline">
                {activePack.hexScaleMeters} m/hex · {activePack.cols}×{activePack.rows}
              </Badge>
            </Group>
            <Title order={1}>Napoleonic Wargame &amp; RSI Platform</Title>
            <Text c="dimmed" size="sm" mt={4}>
              Historical hex-and-counter rules referee, human-playable battlefield, and parallel AI evolution testbed.
            </Text>
          </div>
        </Group>

        <Card withBorder shadow="sm" padding="lg" radius="md" bg="white">
          <Stack gap="md">
            <div>
              <Text size="xs" tt="uppercase" fw={700} c="indigo" mb={6}>
                Select Scenario
              </Text>
              <SegmentedControl
                fullWidth
                value={scenario}
                onChange={(v) => handleScenarioChange(v as ScenarioId)}
                data={[
                  { value: "austerlitz", label: "Austerlitz (1805 · v1.4)" },
                  { value: "ligny", label: "Ligny (1815 · v1.0 · New)" },
                ]}
              />
            </div>

            <Group justify="space-between" align="flex-start">
              <div>
                <Title order={2} mt={2}>
                  {activePack.title}
                </Title>
                <Text size="sm" c="dimmed" mt={4}>
                  {activePack.turns} turns ({activePack.turnHours[0]}–{activePack.turnHours[activePack.turns - 1]}) ·{" "}
                  {activePack.units.length} units ({frStartCs} French CS vs. {alStartCs} {alliedLabel} CS) ·{" "}
                  {activePack.parents.length} Parent Formations ·{" "}
                  {scenario === "ligny"
                    ? "Copernicus GLO-90 relief, Ligne Brook (6 bridges & 2 fords), fortified villages, Lobau VI Corps T4 arrival, and Namur–Nivelles Plateau VPs."
                    : "Elevation, Goldbach/Litava bridges & ford, LoC Isolation, and Campaign VPs."}
                </Text>
              </div>
            </Group>

            <Divider />

            <div>
              <Text size="sm" fw={600} mb={6}>
                Play Mode
              </Text>
              <SegmentedControl
                fullWidth
                value={mode}
                onChange={(v) => setMode(v as PlayMode)}
                data={[
                  { value: "human_french", label: "Play French vs AI" },
                  { value: "human_allied", label: `Play ${alliedLabel} vs AI` },
                  { value: "human_human", label: "Hotseat (2 Human)" },
                  { value: "ai_ai", label: "Watch AI vs AI" },
                ]}
              />
            </div>

            <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
              <Select
                label="French AI Seat"
                data={scenarioPolicies}
                value={frenchPolicy}
                onChange={(v) => v && setFrenchPolicy(v)}
                disabled={mode === "human_human" || mode === "human_french"}
              />
              <Select
                label={`${alliedLabel} AI Seat`}
                data={scenarioPolicies}
                value={alliedPolicy}
                onChange={(v) => v && setAlliedPolicy(v)}
                disabled={mode === "human_human" || mode === "human_allied"}
              />
              <NumberInput
                label="Deterministic RNG Seed"
                value={seed}
                onChange={(v) => setSeed(typeof v === "number" ? v : scenario === "ligny" ? 1815 : 1805)}
                min={1}
                max={99999999}
              />
            </SimpleGrid>

            {scenario === "austerlitz" && (
              <Switch
                checked={morningFogHold}
                onChange={(e) => setMorningFogHold(e.currentTarget.checked)}
                label="Morning Fog Hold — Optional Realism Rule (Recommended / Training Default)"
                description="On Turn 1 (07:00), Soult's IV Corps assault echelon (Saint-Hilaire, Vandamme, IV Arty) holds in the Goldbach valley fog until releasing on Turn 2 (08:00)."
              />
            )}

            <Group justify="flex-end" mt="xs">
              <Button size="md" color="indigo" onClick={launch}>
                Launch {scenario === "ligny" ? "Battle of Ligny" : "Battle of Austerlitz"}
              </Button>
            </Group>
          </Stack>
        </Card>

        <Card withBorder shadow="xs" padding="md" radius="md" bg="white">
          <Stack gap="xs">
            <Group justify="space-between" align="center">
              <div>
                <Text size="xs" tt="uppercase" fw={700} c="orange.8">
                  {scenario === "ligny"
                    ? "Curated Battle Replays (Ligny Phase 02 Neural · ligny-v1.0)"
                    : "Curated Battle Replays (Phase 09 · austerlitz-v1.4)"}
                </Text>
                <Text size="xs" c="dimmed">
                  One-click launch into the turn-by-turn Replay &amp; Game Inspector with VP trajectory, ZOC, and LoC overlays.
                </Text>
              </div>
            </Group>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
              {curatedReplays.map((r) => (
                <Paper
                  key={`${r.phase}/${r.file}`}
                  withBorder
                  p="xs"
                  radius="sm"
                  bg="#fafaf9"
                  style={{ cursor: "pointer" }}
                  onClick={() =>
                    router.push(
                      `/play?scenario=${scenario}&replay=${encodeURIComponent(`${r.phase}/${r.file}`)}`
                    )
                  }
                >
                  <Group justify="space-between" wrap="nowrap" mb={2}>
                    <Text size="xs" fw={700} truncate>
                      {r.title}
                    </Text>
                    <Badge size="xs" color={r.color} variant="light">
                      {r.badge}
                    </Badge>
                  </Group>
                  <Text size="11px" c="dimmed">
                    {r.desc}
                  </Text>
                </Paper>
              ))}
            </SimpleGrid>
          </Stack>
        </Card>

        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
          <Paper withBorder p="md" bg="white">
            <Text fw={700} size="sm" mb={4}>
              Terrain &amp; Elevation
            </Text>
            <Text size="xs" c="dimmed">
              +1 MP uphill (negated by roads), −1 column shift defending strictly uphill,
              Crest artillery range 3, Goldbach &amp; Litava streams with 4 bridges (1 MP) and Kobelnitz ford (2 MP, no artillery).
            </Text>
          </Paper>
          <Paper withBorder p="md" bg="white">
            <Text fw={700} size="sm" mb={4}>
              Formation Cohesion
            </Text>
            <Text size="xs" c="dimmed">
              Engine-tracked echelon demoralization across 16 parents (eliminations + retreat
              strain + start-of-turn LoC isolation). Local ±1 shifts, no army-wide cascade.
            </Text>
          </Paper>
          <Paper withBorder p="md" bg="white">
            <Text fw={700} size="sm" mb={4}>
              Campaign Victory Points
            </Text>
            <Text size="xs" c="dimmed">
              Pratzen Heights, Brünn–Vienna west-bank envelopment, Santon &amp; Blasowitz/Holubitz
              anchors, echelon breaks, and Southern Pocket cutoffs evaluated at 16:00.
            </Text>
          </Paper>
        </SimpleGrid>
      </Stack>
    </Container>
  );
}
