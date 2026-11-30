import { parentPort } from "node:worker_threads";
import { getAusterlitzIndex } from "@napoleonic/engine";
import { createExpectimaxPolicy } from "../policies/expectimax-search";
import { createGreedyEvPolicy } from "../policies/greedy-ev";
import { createRandomLegalPolicy } from "../policies/random-legal";
import { createTacticalPolicy } from "../policies/tactical-v0";
import { playGame } from "../runner";
import type { SimPolicy } from "../types";
import type { PolicySpec, WorkerRequest, WorkerResponse } from "./types";

const index = getAusterlitzIndex();

function buildPolicy(spec: PolicySpec): SimPolicy {
  switch (spec.kind) {
    case "random-legal":
      return createRandomLegalPolicy(spec.seed);
    case "greedy-ev":
      return createGreedyEvPolicy();
    case "tactical-v0":
      return createTacticalPolicy(spec.id, spec.name, spec.weights);
    case "expectimax":
      return createExpectimaxPolicy(spec.id, spec.name, spec.weights);
  }
}

if (parentPort) {
  parentPort.on("message", (req: WorkerRequest) => {
    try {
      const fr = buildPolicy(req.job.french);
      const al = buildPolicy(req.job.allied);
      const result = playGame(fr, al, req.job.seed, index, req.job.maxActions);
      const resp: WorkerResponse = { jobId: req.jobId, result };
      parentPort!.postMessage(resp);
    } catch (err) {
      const resp: WorkerResponse = {
        jobId: req.jobId,
        error: err instanceof Error ? err.stack ?? err.message : String(err),
      };
      parentPort!.postMessage(resp);
    }
  });
}
