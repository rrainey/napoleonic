import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface, type Interface as ReadlineInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { ScenarioIndex } from "@napoleonic/engine";
import { summarizeBatch } from "../runner";
import type { BatchSummary, MatchResult } from "../types";
import type { ParallelGameJob, PolicySpec } from "./types";

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const DEFAULT_DATA_PATH = path.join(
  REPO_ROOT,
  "packages",
  "engine",
  "src",
  "scenarios",
  "austerlitz",
  "data.json"
);
const DEFAULT_CPU_BIN = path.join(REPO_ROOT, "packages", "native-sim", "build", "austerlitz_sim");
const DEFAULT_CUDA_BIN = path.join(REPO_ROOT, "packages", "native-sim", "build", "austerlitz_cuda");
const DEFAULT_VALUE_NET_PATH = path.join(
  REPO_ROOT,
  "packages",
  "sim",
  "src",
  "policies",
  "value-net-v7.json"
);
const DEFAULT_VALUE_NET_V8_PATH = path.join(
  REPO_ROOT,
  "packages",
  "sim",
  "src",
  "policies",
  "value-net-v8.json"
);
const DEFAULT_VALUE_NET_V9_PATH = path.join(
  REPO_ROOT,
  "packages",
  "sim",
  "src",
  "policies",
  "value-net-v9.json"
);
const DEFAULT_VALUE_NET_LIGNY_P2_PATH = path.join(
  REPO_ROOT,
  "packages",
  "sim",
  "src",
  "policies",
  "value-net-ligny-p2.json"
);
const DEFAULT_VALUE_NET_LIGNY_P3_PATH = path.join(
  REPO_ROOT,
  "packages",
  "sim",
  "src",
  "policies",
  "value-net-ligny-p3.json"
);

export interface SimRunnerPool {
  readonly size: number;
  readonly backend: "js" | "native-cpp";
  runJob(job: ParallelGameJob): Promise<MatchResult>;
  runJobs(jobs: readonly ParallelGameJob[]): Promise<MatchResult[]>;
  runBatch(
    french: PolicySpec,
    allied: PolicySpec,
    seeds: readonly number[],
    index: ScenarioIndex
  ): Promise<BatchSummary>;
  close(): Promise<void>;
}

export function getScenarioDataPath(scenarioId: string): string {
  const dir = scenarioId === "ligny" ? "ligny" : "austerlitz";
  return path.join(REPO_ROOT, "packages", "engine", "src", "scenarios", dir, "data.json");
}

export function isNativeCpuAvailable(binPath = DEFAULT_CPU_BIN): boolean {
  return existsSync(binPath);
}

export function isNativeCudaAvailable(binPath = DEFAULT_CUDA_BIN): boolean {
  return existsSync(binPath);
}

interface PendingBatchRequest {
  resolve: (results: MatchResult[]) => void;
  reject: (err: Error) => void;
}

/**
 * Persistent 20-core C++20 simulation pool (`austerlitz_sim --server`).
 *
 * Keeps a single native process alive across RSI generations (zero respawn or
 * data.json reload overhead) and executes every batch across all CPU cores with
 * exact IEEE-754 (`-ffp-contract=off`) parity against `@napoleonic/engine`.
 */
export class NativeSimPool implements SimRunnerPool {
  readonly size: number;
  readonly backend = "native-cpp" as const;
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly rl: ReadlineInterface;
  private readonly pending: PendingBatchRequest[] = [];
  private closed = false;

  constructor(
    threadCount?: number,
    options?: { binaryPath?: string; dataPath?: string; scenarioId?: string; valueNetPath?: string }
  ) {
    const binPath = options?.binaryPath ?? DEFAULT_CPU_BIN;
    const dataPath =
      options?.dataPath ??
      (options?.scenarioId ? getScenarioDataPath(options.scenarioId) : DEFAULT_DATA_PATH);
    const valueNetPath = options?.valueNetPath ?? DEFAULT_VALUE_NET_PATH;
    if (!existsSync(binPath)) {
      throw new Error(
        `Native C++ simulator binary not found at ${binPath}. Build it with: npm run build:native`
      );
    }
    this.size = Math.max(1, threadCount ?? os.cpus().length);
    const args = [
      "--data",
      dataPath,
      "--value-net",
      valueNetPath,
    ];
    const isLigny = options?.scenarioId === "ligny" || dataPath.includes(`${path.sep}ligny${path.sep}`);
    const v8Path = isLigny ? DEFAULT_VALUE_NET_LIGNY_P2_PATH : DEFAULT_VALUE_NET_V8_PATH;
    if (existsSync(v8Path)) {
      args.push("--value-net-v8", v8Path);
    }
    const v9Path = isLigny ? DEFAULT_VALUE_NET_LIGNY_P3_PATH : DEFAULT_VALUE_NET_V9_PATH;
    if (existsSync(v9Path)) {
      args.push("--value-net-v9", v9Path);
    }
    args.push("--threads", String(this.size), "--server");
    this.child = spawn(binPath, args);

    this.rl = createInterface({ input: this.child.stdout, crlfDelay: Infinity });
    this.rl.on("line", (line) => {
      const req = this.pending.shift();
      if (!req) return;
      try {
        const parsed = JSON.parse(line) as { results?: MatchResult[]; error?: string };
        if (parsed.error) {
          req.reject(new Error(`Native sim error: ${parsed.error}`));
        } else if (Array.isArray(parsed.results)) {
          req.resolve(parsed.results);
        } else {
          req.reject(new Error("Malformed response from native simulator"));
        }
      } catch (err) {
        req.reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    let stderrBuf = "";
    this.child.stderr.on("data", (chunk: Buffer) => {
      stderrBuf += chunk.toString("utf8");
    });

    this.child.on("exit", (code, signal) => {
      this.closed = true;
      if (this.pending.length > 0) {
        const err = new Error(
          `Native simulator exited unexpectedly (code=${code}, signal=${signal}): ${stderrBuf.trim()}`
        );
        while (this.pending.length > 0) {
          this.pending.shift()!.reject(err);
        }
      }
    });
  }

  runJobs(jobs: readonly ParallelGameJob[]): Promise<MatchResult[]> {
    if (this.closed) {
      return Promise.reject(new Error("NativeSimPool is closed"));
    }
    if (jobs.length === 0) return Promise.resolve([]);
    return new Promise<MatchResult[]>((resolve, reject) => {
      this.pending.push({ resolve, reject });
      const payload = JSON.stringify({ jobs }) + "\n";
      this.child.stdin.write(payload, "utf8");
    });
  }

  async runJob(job: ParallelGameJob): Promise<MatchResult> {
    const [res] = await this.runJobs([job]);
    if (!res) throw new Error("Empty result from NativeSimPool.runJob");
    return res;
  }

  async runBatch(
    french: PolicySpec,
    allied: PolicySpec,
    seeds: readonly number[],
    index: ScenarioIndex
  ): Promise<BatchSummary> {
    const jobs: ParallelGameJob[] = seeds.map((seed) => ({
      seed,
      french,
      allied,
    }));
    const results = await this.runJobs(jobs);
    return summarizeBatch(results, index);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.rl.close();
    this.child.stdin.end();
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.child.kill("SIGTERM");
        resolve();
      }, 2000);
      this.child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

/**
 * Executes a batch of fast-policy jobs (`random-legal`, `greedy-ev`, `tactical-v0`)
 * in massive parallel on the NVIDIA RTX 5090 CUDA accelerator (`austerlitz_cuda`).
 */
export async function runCudaBatchJobs(
  jobs: readonly ParallelGameJob[],
  options?: { binaryPath?: string; dataPath?: string }
): Promise<{ results: MatchResult[]; kernelMs: number }> {
  const binPath = options?.binaryPath ?? DEFAULT_CUDA_BIN;
  const dataPath = options?.dataPath ?? DEFAULT_DATA_PATH;
  if (!existsSync(binPath)) {
    throw new Error(
      `CUDA simulator binary not found at ${binPath}. Build it with: npm run build:cuda`
    );
  }
  for (const j of jobs) {
    if (j.french.kind === "expectimax" || j.allied.kind === "expectimax") {
      throw new Error(
        "CUDA batch runner supports fast rollout policies (random-legal, greedy-ev, tactical-v0); use NativeSimPool (C++20 20-core) for expectimax."
      );
    }
  }
  const payload = JSON.stringify({ jobs });
  const child = spawn(binPath, ["--data", dataPath, "--batch"]);
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (c: Buffer) => {
    stdout += c.toString("utf8");
  });
  child.stderr.on("data", (c: Buffer) => {
    stderr += c.toString("utf8");
  });
  child.stdin.end(payload, "utf8");

  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  if (exitCode !== 0) {
    throw new Error(`austerlitz_cuda exited with code ${exitCode}: ${stderr.trim()}`);
  }
  const parsed = JSON.parse(stdout) as { results: MatchResult[]; kernelMs: number };
  return parsed;
}

export async function probeNativeBinary(binPath = DEFAULT_CPU_BIN): Promise<boolean> {
  if (!existsSync(binPath)) return false;
  try {
    await execFileAsync(binPath, ["--bench", "--policy", "random", "--games", "1", "--threads", "1"]);
    return true;
  } catch {
    return false;
  }
}
