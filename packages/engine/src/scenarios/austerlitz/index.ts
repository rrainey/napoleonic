import data from "./data.json" with { type: "json" };
import { buildScenarioIndex, type ScenarioIndex } from "../../core/scenario";
import type { ScenarioPack } from "../../core/types";

export const AUSTERLITZ_PACK: ScenarioPack = data as ScenarioPack;

let cachedIndex: ScenarioIndex | null = null;

export function getAusterlitzIndex(): ScenarioIndex {
  if (!cachedIndex) {
    cachedIndex = buildScenarioIndex(AUSTERLITZ_PACK);
  }
  return cachedIndex;
}
