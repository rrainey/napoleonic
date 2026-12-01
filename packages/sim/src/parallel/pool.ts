import os from "node:os";
import { Worker } from "node:worker_threads";
import type { ScenarioIndex } from "@napoleonic/engine";
import { summarizeBatch } from "../runner";
import type { BatchSummary, MatchResult } from "../types";
import type {
  ParallelGameJob,
  PolicySpec,
  WorkerRequest,
  WorkerResponse,
} from "./types";
import {
  NativeSimPool,
  isNativeCpuAvailable,
  isNativeCudaAvailable,
  runCudaBatchJobs,
  type SimRunnerPool,
} from "./native-pool";

export type { ParallelGameJob, PolicySpec } from "./types";
export {
  NativeSimPool,
  isNativeCpuAvailable,
  isNativeCudaAvailable,
  runCudaBatchJobs,
  type SimRunnerPool,
} from "./native-pool";

interface PendingJob {
  jobId: number;
  job: ParallelGameJob;
  resolve: (res: MatchResult) => void;
  reject: (err: Error) => void;
}

/**
 * Reusable deterministic Node `worker_threads` simulation pool.
 *
 * Every game job runs on an isolated worker using the unmodified `@napoleonic/engine`
 * referee, and results are returned in exact input order so batch summaries and
 * paired-seed statistics are bit-for-bit identical to single-threaded execution.
 */
export class SimWorkerPool implements SimRunnerPool {
  readonly size: number;
  readonly backend = "js" as const;
  private readonly workers: Worker[] = [];
  private readonly idle: Worker[] = [];
  private readonly queue: PendingJob[] = [];
  private readonly inflight = new Map<number, PendingJob>();
  private nextJobId = 1;
  private closed = false;

  constructor(workerCount?: number) {
    const cpuCount = os.cpus().length;
    const defaultWorkers = Math.max(1, Math.min(16, Math.max(1, cpuCount - 4)));
    this.size = Math.max(1, workerCount ?? defaultWorkers);

    const workerUrl = new URL("./worker.ts", import.meta.url);
    const hasTsxImport = process.execArgv.some((a) => a.includes("tsx"));
    const execArgv = hasTsxImport
      ? process.execArgv
      : [...process.execArgv, "--import", "tsx"];

    for (let i = 0; i < this.size; i++) {
      const w = new Worker(workerUrl, { execArgv });
      w.on("message", (resp: WorkerResponse) => {
        const entry = this.inflight.get(resp.jobId);
        this.inflight.delete(resp.jobId);
        if (!this.closed) {
          this.idle.push(w);
          this.pump();
        }
        if (!entry) return;
        if (resp.error) {
          entry.reject(new Error(resp.error));
        } else if (resp.result) {
          entry.resolve(resp.result);
        } else {
          entry.reject(new Error(`Empty worker response for job ${resp.jobId}`));
        }
      });
      w.on("error", (err) => {
        for (const entry of this.inflight.values()) {
          entry.reject(err);
        }
        this.inflight.clear();
      });
      this.workers.push(w);
      this.idle.push(w);
    }
  }

  private pump(): void {
    while (this.idle.length > 0 && this.queue.length > 0) {
      const w = this.idle.pop()!;
      const pending = this.queue.shift()!;
      this.inflight.set(pending.jobId, pending);
      const req: WorkerRequest = { jobId: pending.jobId, job: pending.job };
      w.postMessage(req);
    }
  }

  runJob(job: ParallelGameJob): Promise<MatchResult> {
    if (this.closed) {
      return Promise.reject(new Error("SimWorkerPool is closed"));
    }
    const jobId = this.nextJobId++;
    return new Promise<MatchResult>((resolve, reject) => {
      this.queue.push({ jobId, job, resolve, reject });
      this.pump();
    });
  }

  async runJobs(jobs: readonly ParallelGameJob[]): Promise<MatchResult[]> {
    return Promise.all(jobs.map((j) => this.runJob(j)));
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
    this.closed = true;
    await Promise.all(this.workers.map((w) => w.terminate()));
    this.workers.length = 0;
    this.idle.length = 0;
  }
}

export function createBestSimPool(
  workerCount?: number,
  engine: "auto" | "native" | "js" = "auto"
): SimRunnerPool {
  if (engine === "native") {
    return new NativeSimPool(workerCount);
  }
  if (engine === "auto" && isNativeCpuAvailable()) {
    return new NativeSimPool(workerCount);
  }
  return new SimWorkerPool(workerCount);
}

export async function runBatchParallel(
  french: PolicySpec,
  allied: PolicySpec,
  seeds: readonly number[],
  index: ScenarioIndex,
  workerCount?: number,
  engine: "auto" | "native" | "js" = "auto"
): Promise<BatchSummary> {
  const pool = createBestSimPool(workerCount, engine);
  try {
    return await pool.runBatch(french, allied, seeds, index);
  } finally {
    await pool.close();
  }
}
