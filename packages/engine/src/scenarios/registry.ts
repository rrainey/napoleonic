import type { ScenarioIndex } from "../core/scenario";
import type { ScenarioPack } from "../core/types";
import { AUSTERLITZ_PACK, getAusterlitzIndex } from "./austerlitz/index";
import { LIGNY_PACK, getLignyIndex } from "./ligny/index";

export type ScenarioId = "austerlitz" | "ligny";

export const SCENARIO_PACKS: Readonly<Record<ScenarioId, ScenarioPack>> = {
  austerlitz: AUSTERLITZ_PACK,
  ligny: LIGNY_PACK,
};

export const SCENARIO_LIST: ReadonlyArray<ScenarioPack> = [
  AUSTERLITZ_PACK,
  LIGNY_PACK,
];

export function getScenarioIndex(scenarioId: string): ScenarioIndex {
  if (scenarioId === "ligny") return getLignyIndex();
  return getAusterlitzIndex();
}
