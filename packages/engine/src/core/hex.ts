/** Flat-top even-q hex geometry (even columns shifted south by 0.5 hex). */

import type { Direction, HexId } from "./types";

export function hexCol(id: HexId): number {
  return Math.floor(id / 100);
}

export function hexRow(id: HexId): number {
  return id % 100;
}

export function makeHexId(col: number, row: number): HexId {
  return col * 100 + row;
}

export const DIRECTIONS: readonly Direction[] = ["N", "NE", "SE", "S", "SW", "NW"];

export const OPPOSITE_DIR: Record<Direction, Direction> = {
  N: "S",
  NE: "SW",
  SE: "NW",
  S: "N",
  SW: "NE",
  NW: "SE",
};

const EVEN_DELTAS: Record<Direction, readonly [number, number]> = {
  N: [0, -1],
  NE: [1, 0],
  SE: [1, 1],
  S: [0, 1],
  SW: [-1, 1],
  NW: [-1, 0],
};

const ODD_DELTAS: Record<Direction, readonly [number, number]> = {
  N: [0, -1],
  NE: [1, -1],
  SE: [1, 0],
  S: [0, 1],
  SW: [-1, 0],
  NW: [-1, -1],
};

export function neighborInDir(
  id: HexId,
  dir: Direction,
  cols: number,
  rows: number
): HexId | null {
  const col = hexCol(id);
  const row = hexRow(id);
  const [dc, dr] = (col & 1) === 0 ? EVEN_DELTAS[dir] : ODD_DELTAS[dir];
  const nc = col + dc;
  const nr = row + dr;
  if (nc < 1 || nc > cols || nr < 1 || nr > rows) return null;
  return makeHexId(nc, nr);
}

export function getNeighbors(id: HexId, cols: number, rows: number): HexId[] {
  const col = hexCol(id);
  const row = hexRow(id);
  const deltas = (col & 1) === 0 ? EVEN_DELTAS : ODD_DELTAS;
  const out: HexId[] = [];
  for (const dir of DIRECTIONS) {
    const [dc, dr] = deltas[dir];
    const nc = col + dc;
    const nr = row + dr;
    if (nc >= 1 && nc <= cols && nr >= 1 && nr <= rows) {
      out.push(makeHexId(nc, nr));
    }
  }
  return out;
}

export function toCube(id: HexId): [number, number, number] {
  const col = hexCol(id);
  const row = hexRow(id);
  const x = col;
  const z = row - Math.floor((col + (col & 1)) / 2);
  const y = -x - z;
  return [x, y, z];
}

export function hexDistance(a: HexId, b: HexId): number {
  const [ax, ay, az] = toCube(a);
  const [bx, by, bz] = toCube(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

export function areAdjacent(a: HexId, b: HexId): boolean {
  return hexDistance(a, b) === 1;
}

/**
 * Returns every hex strictly between `a` and `b` that lies on at least one
 * shortest hex path between them (distance(a, h) + distance(h, b) === distance(a, b)).
 * For distance 2, this is exactly the 1 or 2 hexes adjacent to both `a` and `b`.
 * For distance 3 (Crest artillery), this is the small diamond of intermediate hexes.
 */
export function intermediateHexes(
  a: HexId,
  b: HexId,
  cols: number,
  rows: number
): HexId[] {
  const d = hexDistance(a, b);
  if (d <= 1) return [];
  const out: HexId[] = [];
  const seen = new Set<HexId>([a, b]);
  // BFS bounded to radius d-1 from a
  const queue: Array<[HexId, number]> = [[a, 0]];
  const visited = new Set<HexId>([a]);
  while (queue.length > 0) {
    const [cur, dist] = queue.shift()!;
    if (dist >= d - 1) continue;
    for (const nb of getNeighbors(cur, cols, rows)) {
      if (visited.has(nb)) continue;
      visited.add(nb);
      const nd = dist + 1;
      if (!seen.has(nb) && nd + hexDistance(nb, b) === d) {
        out.push(nb);
        seen.add(nb);
      }
      queue.push([nb, nd]);
    }
  }
  return out;
}
