import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

const ALLOWED_PHASES = new Set([
  "phase-09-opponent-reply-v9-rsi",
  "ligny-phase-03-neural-v2-rsi",
  "ligny-phase-02-neural-rsi",
  "ligny-phase-01-rsi",
  "phase-07-neural-value-v7-rsi",
  "phase-06-counter-reply-v6-rsi",
  "phase-05b-v1.3-telnitz-rsi",
  "phase-05-joint-planning-rsi",
  "phase-04-v1.2-balanced-rsi",
]);

function resolveEvolutionDir(): string {
  const fromCwd = path.resolve(process.cwd(), "evolution");
  if (existsSync(fromCwd)) return fromCwd;
  return path.resolve(process.cwd(), "..", "evolution");
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ phase: string; file: string }> }
) {
  const { phase, file } = await context.params;
  if (!ALLOWED_PHASES.has(phase) || !/^[a-z0-9-]+\.json$/i.test(file)) {
    return NextResponse.json({ error: "Invalid replay path" }, { status: 400 });
  }

  const fullPath = path.join(resolveEvolutionDir(), phase, "replays", file);
  if (!existsSync(fullPath)) {
    return NextResponse.json({ error: "Replay not found" }, { status: 404 });
  }

  try {
    const raw = readFileSync(fullPath, "utf-8");
    return new NextResponse(raw, {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
