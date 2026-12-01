import {
  hexCol,
  hexRow,
  type Direction,
  type HexId,
  type ScenarioIndex,
} from "@napoleonic/engine";

type Point = [number, number];

// Flat-top, even-q neighbor offsets (matching @napoleonic/engine and generate-austerlitz-map.py)
const EVEN_Q_DELTAS: Record<0 | 1, Record<Direction, [number, number]>> = {
  0: {
    N: [0, -1],
    NE: [1, 0],
    SE: [1, 1],
    S: [0, 1],
    SW: [-1, 1],
    NW: [-1, 0],
  },
  1: {
    N: [0, -1],
    NE: [1, -1],
    SE: [1, 0],
    S: [0, 1],
    SW: [-1, 0],
    NW: [-1, -1],
  },
};

const DIR_ORDER: readonly Direction[] = ["N", "NE", "SE", "S", "SW", "NW"];

const OPPOSITE_DIR: Record<Direction, Direction> = {
  N: "S",
  NE: "SW",
  SE: "NW",
  S: "N",
  SW: "NE",
  NW: "SE",
};

function unit(dx: number, dy: number): Point {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return [1, 0];
  return [dx / len, dy / len];
}

function hexVerticesForRadius(cx: number, cy: number, radius: number): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i);
    pts.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
  }
  return pts;
}

/**
 * Signed distance outside a flat-top hex (in SVG user units).
 * Negative when inside the hex, positive when outside.
 * Direct port of `_hex_overflow` from `scripts/generate-austerlitz-map.py`.
 */
function hexOverflow(x: number, y: number, cx: number, cy: number, radius: number): number {
  const verts = hexVerticesForRadius(cx, cy, radius);
  let inside = 1e9;
  for (let i = 0; i < 6; i++) {
    const [x1, y1] = verts[i]!;
    const [x2, y2] = verts[(i + 1) % 6]!;
    const ex = x2 - x1;
    const ey = y2 - y1;
    const el = Math.hypot(ex, ey) || 1;
    const signed = (ex * (y - y1) - ey * (x - x1)) / el;
    if (signed < inside) inside = signed;
  }
  return -inside;
}

function directionBetween(fromId: HexId, toId: HexId): Direction | null {
  const c = hexCol(fromId);
  const r = hexRow(fromId);
  const tc = hexCol(toId);
  const tr = hexRow(toId);
  const parity = (c & 1) as 0 | 1;
  for (const dir of DIR_ORDER) {
    const [dc, dr] = EVEN_Q_DELTAS[parity][dir];
    if (c + dc === tc && r + dr === tr) return dir;
  }
  return null;
}

/**
 * For a degree-1 road hex lying on the outer map edge (that is not a village/place terminus),
 * compute the off-map virtual continuation hex coordinates (col, row) so the road curve
 * extends cleanly to the outer hex border instead of stopping at the hex center.
 */
function findBorderExitCoords(
  endpointId: HexId,
  neighborId: HexId,
  index: ScenarioIndex
): [number, number] | null {
  const h = index.hexById.get(endpointId);
  if (!h) return null;

  const { cols, rows } = index.pack;
  const onBorder = h.col === 1 || h.col === cols || h.row === 1 || h.row === rows;
  if (!onBorder) return null;

  // Preserve named places / villages (e.g., Menitz 0133) as interior termini.
  if (h.label || (h.terrain !== "road" && h.terrain !== "woods-road")) {
    return null;
  }

  const toNeighborDir = directionBetween(endpointId, neighborId);
  if (!toNeighborDir) return null;

  const straightExit = OPPOSITE_DIR[toNeighborDir];
  const exitIdx = DIR_ORDER.indexOf(straightExit);
  const candidateDirs: Direction[] = [
    straightExit,
    DIR_ORDER[(exitIdx + 1) % 6]!,
    DIR_ORDER[(exitIdx + 5) % 6]!,
  ];

  const parity = (h.col & 1) as 0 | 1;
  for (const dir of candidateDirs) {
    const [dc, dr] = EVEN_Q_DELTAS[parity][dir];
    const oc = h.col + dc;
    const or = h.row + dr;
    if (oc < 1 || oc > cols || or < 1 || or > rows) {
      return [oc, or];
    }
  }
  return null;
}

/**
 * Port of `_road_curve` from `scripts/generate-austerlitz-map.py`, scaled to arbitrary hexRadius
 * and generalized with optional off-map virtual endpoints so border roads extend cleanly to the
 * outer hex edge midpoint.
 */
function buildRoadCurveSvgPath(
  ids: HexId[],
  pinned: Set<HexId>,
  phase: number,
  hexCenter: (col: number, row: number) => Point,
  hexRadius: number,
  startVirtual: Point | null,
  endVirtual: Point | null
): string {
  const n = ids.length;
  if (n < 2) return "";

  const scale = hexRadius / 18;
  const centers: Point[] = ids.map((hid) => hexCenter(hexCol(hid), hexRow(hid)));
  const offset = startVirtual ? 1 : 0;
  const extCenters: Point[] = [
    ...(startVirtual ? [startVirtual] : []),
    ...centers,
    ...(endVirtual ? [endVirtual] : []),
  ];
  const extN = extCenters.length;
  const stepCount = extN - 1;

  const stepDir = (k: number): Point =>
    unit(
      extCenters[k + 1]![0] - extCenters[k]![0],
      extCenters[k + 1]![1] - extCenters[k]![1]
    );

  const smoothDir = (k: number): Point => {
    let accx = 0;
    let accy = 0;
    const lo = Math.max(0, k - 1);
    const hi = Math.min(stepCount, k + 2);
    for (let j = lo; j < hi; j++) {
      const weight = j === k ? 1.0 : 0.6;
      const [sx, sy] = stepDir(j);
      accx += sx * weight;
      accy += sy * weight;
    }
    return unit(accx, accy);
  };

  const edgeTangent = (k: number): Point => {
    const [sx, sy] = stepDir(k);
    const [mx, my] = smoothDir(k);
    return unit(sx * 0.35 + mx * 0.65, sy * 0.35 + my * 0.65);
  };

  const mids: Point[] = [];
  const tangents: Point[] = [];
  for (let k = 0; k < stepCount; k++) {
    mids.push([
      (extCenters[k]![0] + extCenters[k + 1]![0]) / 2,
      (extCenters[k]![1] + extCenters[k + 1]![1]) / 2,
    ]);
    tangents.push(edgeTangent(k));
  }

  const maxHandle = 10.0 * scale;
  const minHandle = 2.5 * scale;
  const handleTol = 0.4 * scale;

  const handleLen = (k: number): number => {
    const [mx, my] = mids[k]!;
    const [tx, ty] = tangents[k]!;
    const c0 = extCenters[k]!;
    const c1 = extCenters[k + 1]!;
    let length = maxHandle;
    while (length > minHandle) {
      if (
        hexOverflow(mx - tx * length, my - ty * length, c0[0], c0[1], hexRadius) <= handleTol &&
        hexOverflow(mx + tx * length, my + ty * length, c1[0], c1[1], hexRadius) <= handleTol
      ) {
        return length;
      }
      length *= 0.72;
    }
    return minHandle;
  };

  const lengths: number[] = [];
  for (let k = 0; k < stepCount; k++) {
    lengths.push(handleLen(k));
  }

  const bow = (i: number): number => {
    if (pinned.has(ids[i]!)) return 0;
    let turn = 0;
    const extI = i + offset;
    if (extI > 0 && extI < extN - 1) {
      const [ax, ay] = stepDir(extI - 1);
      const [bx, by] = stepDir(extI);
      turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    }
    const turnScale = turn < 0.45 ? 1.0 : Math.max(0.25, 1.0 - (turn - 0.45) * 0.7);
    return Math.sin((i + phase) * 0.42) * (4.2 * scale) * turnScale;
  };

  const chordPoint = (i: number, entry: Point, exit: Point): Point => {
    const [cx, cy] = centers[i]!;
    if (pinned.has(ids[i]!)) return [cx, cy];
    const mx = (entry[0] + exit[0]) / 2;
    const my = (entry[1] + exit[1]) / 2;
    const [dx, dy] = unit(exit[0] - entry[0], exit[1] - entry[1]);
    const nx = -dy;
    const ny = dx;
    const pull = 0.22;
    const b = bow(i);
    let qx = mx + (cx - mx) * pull + nx * b;
    let qy = my + (cy - my) * pull + ny * b;
    if (hexOverflow(qx, qy, cx, cy, hexRadius) > 0.2 * scale) {
      qx = mx + (cx - mx) * 0.55;
      qy = my + (cy - my) * 0.55;
    }
    return [qx, qy];
  };

  const hermite = (
    p0: Point,
    p1: Point,
    d0: Point,
    d1: Point,
    mag0: number,
    mag1: number
  ): [Point, Point] => [
    [p0[0] + (d0[0] * mag0) / 3, p0[1] + (d0[1] * mag0) / 3],
    [p1[0] - (d1[0] * mag1) / 3, p1[1] - (d1[1] * mag1) / 3],
  ];

  const fitTol = 0.35 * scale;
  const fit = (
    p0: Point,
    p1: Point,
    d0: Point,
    d1: Point,
    mag0Init: number,
    mag1Init: number,
    cx: number,
    cy: number
  ): [Point, Point] => {
    let mag0 = mag0Init;
    let mag1 = mag1Init;
    for (let iter = 0; iter < 7; iter++) {
      const [c1, c2] = hermite(p0, p1, d0, d1, mag0, mag1);
      if (
        hexOverflow(c1[0], c1[1], cx, cy, hexRadius) <= fitTol &&
        hexOverflow(c2[0], c2[1], cx, cy, hexRadius) <= fitTol
      ) {
        return [c1, c2];
      }
      mag0 *= 0.7;
      mag1 *= 0.7;
    }
    return hermite(p0, p1, d0, d1, mag0, mag1);
  };

  const startPt = startVirtual ? mids[0]! : centers[0]!;
  const cmds: string[] = [`M ${startPt[0].toFixed(1)},${startPt[1].toFixed(1)}`];
  const minSegDist = 0.6 * scale;

  for (let i = 0; i < n; i++) {
    let entry: Point;
    let dIn: Point;
    let capIn: number;
    if (i === 0 && !startVirtual) {
      entry = centers[0]!;
      dIn = tangents[offset]!;
      capIn = 1e9;
    } else {
      const kIn = i + offset - 1;
      entry = mids[kIn]!;
      dIn = tangents[kIn]!;
      capIn = lengths[kIn]! * 3;
    }

    let exit: Point;
    let dOut: Point;
    let capOut: number;
    if (i === n - 1 && !endVirtual) {
      exit = centers[n - 1]!;
      dOut = tangents[offset + n - 2]!;
      capOut = 1e9;
    } else {
      const kOut = i + offset;
      exit = mids[kOut]!;
      dOut = tangents[kOut]!;
      capOut = lengths[kOut]! * 3;
    }

    const q = chordPoint(i, entry, exit);
    const dQ = unit(exit[0] - entry[0], exit[1] - entry[1]);
    const distIn = Math.hypot(q[0] - entry[0], q[1] - entry[1]);
    const distOut = Math.hypot(exit[0] - q[0], exit[1] - q[1]);
    const [cx, cy] = centers[i]!;

    if (distIn > minSegDist) {
      const [c1, c2] = fit(
        entry,
        q,
        dIn,
        dQ,
        Math.min(distIn * 0.9, capIn),
        distIn * 0.75,
        cx,
        cy
      );
      cmds.push(
        `C ${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}`
      );
    }

    if (distOut > minSegDist) {
      const [c3, c4] = fit(
        q,
        exit,
        dQ,
        dOut,
        distOut * 0.75,
        Math.min(distOut * 0.9, capOut),
        cx,
        cy
      );
      cmds.push(
        `C ${c3[0].toFixed(1)},${c3[1].toFixed(1)} ${c4[0].toFixed(1)},${c4[1].toFixed(1)} ${exit[0].toFixed(1)},${exit[1].toFixed(1)}`
      );
    }
  }

  return cmds.join(" ");
}

/**
 * Decomposes the scenario's undirected road graph into continuous chains and renders
 * smooth cubic-Bezier SVG path strings matching the standalone cartographic maps, while
 * extending border-exiting roads cleanly across their outer map edge.
 */
export function buildScenarioRoadPaths(
  index: ScenarioIndex,
  hexCenter: (col: number, row: number) => Point,
  hexRadius: number
): string[] {
  const adj = new Map<HexId, HexId[]>();
  const pinned = new Set<HexId>();

  for (const h of index.pack.hexes) {
    if (h.terrain === "building" || h.terrain === "walled" || h.terrain === "fortified") {
      pinned.add(h.id);
    }
    if (!h.roadNeighbors || h.roadNeighbors.length === 0) continue;
    const valid = Array.from(
      new Set(h.roadNeighbors.filter((nb) => index.hexById.has(nb)))
    ).sort((a, b) => a - b);
    if (valid.length > 0) {
      adj.set(h.id, valid);
      if (valid.length >= 3) {
        pinned.add(h.id);
      }
    }
  }

  const edgeKey = (a: HexId, b: HexId): string => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const visitedEdges = new Set<string>();
  const chains: HexId[][] = [];

  const sortedNodes = Array.from(adj.keys()).sort((a, b) => a - b);

  // 1. Trace maximal chains starting from every non-degree-2 node (endpoints and junctions)
  for (const start of sortedNodes) {
    const startNbs = adj.get(start)!;
    if (startNbs.length === 2) continue;

    for (const firstNb of startNbs) {
      const firstKey = edgeKey(start, firstNb);
      if (visitedEdges.has(firstKey)) continue;

      const chain: HexId[] = [start];
      let prev = start;
      let cur = firstNb;
      visitedEdges.add(firstKey);
      chain.push(cur);

      while (true) {
        const curNbs = adj.get(cur)!;
        if (curNbs.length !== 2) break;
        const next = curNbs[0] === prev ? curNbs[1]! : curNbs[0]!;
        const ek = edgeKey(cur, next);
        if (visitedEdges.has(ek)) break;
        visitedEdges.add(ek);
        chain.push(next);
        prev = cur;
        cur = next;
      }

      chains.push(chain);
    }
  }

  // 2. Trace any remaining pure cycles (all nodes degree 2)
  for (const start of sortedNodes) {
    const startNbs = adj.get(start)!;
    for (const firstNb of startNbs) {
      const firstKey = edgeKey(start, firstNb);
      if (visitedEdges.has(firstKey)) continue;

      const chain: HexId[] = [start, firstNb];
      visitedEdges.add(firstKey);
      let prev = start;
      let cur = firstNb;

      while (cur !== start) {
        const curNbs = adj.get(cur)!;
        const next = curNbs.find((nb) => nb !== prev && !visitedEdges.has(edgeKey(cur, nb)));
        if (next === undefined) break;
        visitedEdges.add(edgeKey(cur, next));
        chain.push(next);
        prev = cur;
        cur = next;
      }

      chains.push(chain);
    }
  }

  const paths: string[] = [];
  for (const chain of chains) {
    if (chain.length < 2) continue;
    const first = chain[0]!;
    const second = chain[1]!;
    const last = chain[chain.length - 1]!;
    const prevLast = chain[chain.length - 2]!;

    let startVirtual: Point | null = null;
    if ((adj.get(first)?.length ?? 0) === 1) {
      const exitCoords = findBorderExitCoords(first, second, index);
      if (exitCoords) {
        startVirtual = hexCenter(exitCoords[0], exitCoords[1]);
      }
    }

    let endVirtual: Point | null = null;
    if ((adj.get(last)?.length ?? 0) === 1) {
      const exitCoords = findBorderExitCoords(last, prevLast, index);
      if (exitCoords) {
        endVirtual = hexCenter(exitCoords[0], exitCoords[1]);
      }
    }

    const phase = ((first * 31 + last * 17) % 9) * 0.55;
    const d = buildRoadCurveSvgPath(
      chain,
      pinned,
      phase,
      hexCenter,
      hexRadius,
      startVirtual,
      endVirtual
    );
    if (d) paths.push(d);
  }

  return paths;
}
