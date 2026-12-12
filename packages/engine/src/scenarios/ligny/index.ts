import data from "./data.json" with { type: "json" };
import { buildScenarioIndex, type ScenarioIndex } from "../../core/scenario";
import type { ScenarioPack } from "../../core/types";

export const LIGNY_PACK: ScenarioPack = data as ScenarioPack;

let cachedIndex: ScenarioIndex | null = null;

export function getLignyIndex(): ScenarioIndex {
  if (!cachedIndex) {
    cachedIndex = buildScenarioIndex(LIGNY_PACK);
  }
  return cachedIndex;
}
