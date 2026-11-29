/** Deterministic Mulberry32 PRNG (identical contract to NaW). */

export function initRng(seed: number): number {
  return (seed >>> 0) || 1;
}

export function nextFloat(rngState: number): { value: number; nextState: number } {
  let t = (rngState + 0x6d2b79f5) | 0;
  const nextState = t >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function rollD6(rngState: number): { die: number; nextState: number } {
  const { value, nextState } = nextFloat(rngState);
  return { die: Math.floor(value * 6) + 1, nextState };
}
