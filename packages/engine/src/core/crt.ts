/** 1979 SPI Napoleon at Waterloo Combat Results Table & odds helpers. */

import type { CombatResultCode, OddsColumn } from "./types";

export const ODDS_COLUMNS: readonly OddsColumn[] = [
  "1-5",
  "1-4",
  "1-3",
  "1-2",
  "1-1",
  "2-1",
  "3-1",
  "4-1",
  "5-1",
  "6-1",
];

/** Row 0 = die 1 .. Row 5 = die 6 */
export const CRT_1979: Record<OddsColumn, readonly CombatResultCode[]> = {
  "1-5": ["Ae", "Ae", "Ae", "Ae", "Ae", "Ae"],
  "1-4": ["Ar", "Ae", "Ae", "Ae", "Ae", "Ae"],
  "1-3": ["Dr", "Ar", "Ae", "Ae", "Ae", "Ae"],
  "1-2": ["Dr", "Dr", "Ar", "Ar", "Ae", "Ae"],
  "1-1": ["De", "Dr", "Dr", "Dr", "Ar", "Ar"],
  "2-1": ["De", "Dr", "Dr", "Dr", "Ar", "Ar"],
  "3-1": ["De", "De", "Dr", "Dr", "Ee", "Ee"],
  "4-1": ["De", "De", "De", "De", "Ee", "Ee"],
  "5-1": ["De", "De", "De", "De", "Ee", "Ee"],
  "6-1": ["De", "De", "De", "De", "De", "De"],
};

export function computeBaseOddsColumn(
  attackStrength: number,
  defenseStrength: number
): OddsColumn {
  if (defenseStrength <= 0) return "6-1";
  if (attackStrength <= 0) return "1-5";
  const ratio = attackStrength / defenseStrength;
  if (ratio >= 6) return "6-1";
  if (ratio >= 5) return "5-1";
  if (ratio >= 4) return "4-1";
  if (ratio >= 3) return "3-1";
  if (ratio >= 2) return "2-1";
  if (ratio >= 1) return "1-1";
  if (ratio >= 1 / 2) return "1-2";
  if (ratio >= 1 / 3) return "1-3";
  if (ratio >= 1 / 4) return "1-4";
  return "1-5";
}

export function shiftOddsColumn(col: OddsColumn, delta: number): OddsColumn {
  const idx = ODDS_COLUMNS.indexOf(col);
  const clamped = Math.max(0, Math.min(ODDS_COLUMNS.length - 1, idx + delta));
  return ODDS_COLUMNS[clamped]!;
}

export function resolveCrt(col: OddsColumn, die: number): CombatResultCode {
  if (die < 1 || die > 6) throw new Error(`Invalid die face: ${die}`);
  return CRT_1979[col][die - 1]!;
}

export function crtExpectedLosses(
  col: OddsColumn,
  adjacentAttackPrintedCs: number,
  defenderPrintedCs: number
): { expectedAttackerLoss: number; expectedDefenderLoss: number } {
  const row = CRT_1979[col];
  let attSum = 0;
  let defSum = 0;
  for (const res of row) {
    if (res === "Ae") {
      attSum += adjacentAttackPrintedCs;
    } else if (res === "De") {
      defSum += defenderPrintedCs;
    } else if (res === "Ee") {
      defSum += defenderPrintedCs;
      attSum += Math.min(adjacentAttackPrintedCs, defenderPrintedCs);
    }
  }
  return {
    expectedAttackerLoss: attSum / 6,
    expectedDefenderLoss: defSum / 6,
  };
}
