import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export interface CuratedReplayMeta {
  scenarioId: string;
  phase: string;
  phaseLabel: string;
  file: string;
  title: string;
  seed: number;
  frenchPolicyId: string;
  alliedPolicyId: string;
  winner: string;
  outcome: string;
  netVp: number | null;
  actionCount: number;
}

const ALLOWED_PHASES: ReadonlyArray<{ dir: string; label: string; scenarioId: string }> = [
  { dir: "phase-09-opponent-reply-v9-rsi", label: "Phase 09 (v1.4 · Expectimax v9 Neural + Reply)", scenarioId: "austerlitz" },
  { dir: "ligny-phase-03-neural-v2-rsi", label: "Ligny Phase 03 (v1.0 · Expectimax Gen-2 Neural + Reply)", scenarioId: "ligny" },
  { dir: "ligny-phase-02-neural-rsi", label: "Ligny Phase 02 (v1.0 · Expectimax Neural + Reply)", scenarioId: "ligny" },
  { dir: "ligny-phase-01-rsi", label: "Ligny Phase 01 (v1.0 · Expectimax + Reply)", scenarioId: "ligny" },
  { dir: "phase-07-neural-value-v7-rsi", label: "Phase 07 (v1.4 · Expectimax v7 Neural)", scenarioId: "austerlitz" },
  { dir: "phase-06-counter-reply-v6-rsi", label: "Phase 06 (v1.3 · Expectimax v6)", scenarioId: "austerlitz" },
  { dir: "phase-05b-v1.3-telnitz-rsi", label: "Phase 05b (v1.3 · Expectimax v5)", scenarioId: "austerlitz" },
  { dir: "phase-05-joint-planning-rsi", label: "Phase 05 (v1.2 · Expectimax v5)", scenarioId: "austerlitz" },
  { dir: "phase-04-v1.2-balanced-rsi", label: "Phase 04 (v1.2 · Expectimax v4)", scenarioId: "austerlitz" },
];

const FRIENDLY_TITLES: Record<string, string> = {
  "replay-french-decisive.json": "French Decisive Victory",
  "replay-french-tactical.json": "French Tactical Victory",
  "replay-allied-strategic.json": "Allied Strategic Victory",
  "replay-draw.json": "Hard-Fought Draw",
  "replay-close-finish.json": "Close Finish Duel",
  "best-french-decisive.json": "Best French Decisive",
  "best-allied-strategic.json": "Best Allied Strategic",
  "strongest-southern-pocket.json": "Strongest Southern Pocket",
  "closest-tactical-duel.json": "Closest Tactical Duel",
  "champions-seed-1805.json": "Canonical Seed 1805",
};

function resolveEvolutionDir(): string {
  // Works whether cwd is repo root or `web/`
  const fromCwd = path.resolve(process.cwd(), "evolution");
  if (existsSync(fromCwd)) return fromCwd;
  return path.resolve(process.cwd(), "..", "evolution");
}

export async function GET() {
  try {
    const evoDir = resolveEvolutionDir();
    const items: CuratedReplayMeta[] = [];

    for (const phase of ALLOWED_PHASES) {
      const replayDir = path.join(evoDir, phase.dir, "replays");
      if (!existsSync(replayDir)) continue;
      const files = readdirSync(replayDir)
        .filter((f) => /^[a-z0-9-]+\.json$/i.test(f))
        .sort();

      for (const file of files) {
        try {
          const raw = JSON.parse(readFileSync(path.join(replayDir, file), "utf-8")) as {
            seed?: number;
            frenchPolicyId?: string;
            alliedPolicyId?: string;
            winner?: string;
            outcome?: string;
            actions?: unknown[];
            finalState?: {
              netVp?: number;
              events?: Array<{ type?: string; detail?: { netVp?: number } }>;
            };
          };
          let netVp: number | null = null;
          const events = raw.finalState?.events;
          if (Array.isArray(events)) {
            for (let i = events.length - 1; i >= 0; i--) {
              const ev = events[i];
              if (ev?.type === "GAME_OVER" && typeof ev.detail?.netVp === "number") {
                netVp = ev.detail.netVp;
                break;
              }
            }
          }
          const rawTitle = FRIENDLY_TITLES[file] ?? file.replace(/\.json$/i, "");
          const title =
            phase.scenarioId === "ligny" && file === "replay-allied-strategic.json"
              ? "Prussian Strategic Victory"
              : rawTitle;
          items.push({
            scenarioId: phase.scenarioId,
            phase: phase.dir,
            phaseLabel: phase.label,
            file,
            title,
            seed: typeof raw.seed === "number" ? raw.seed : 1805,
            frenchPolicyId: raw.frenchPolicyId ?? "french",
            alliedPolicyId: raw.alliedPolicyId ?? "allied",
            winner: raw.winner ?? "unknown",
            outcome: raw.outcome ?? "unknown",
            netVp,
            actionCount: Array.isArray(raw.actions) ? raw.actions.length : 0,
          });
        } catch {
          /* skip unreadable replay file */
        }
      }
    }

    return NextResponse.json({ replays: items });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err), replays: [] },
      { status: 500 }
    );
  }
}
