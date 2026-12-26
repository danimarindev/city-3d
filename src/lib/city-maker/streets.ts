import { dice } from "./dice";
import { WIDTH } from "./ground";
import { slice } from "./clip";
import type { CityData, Line, Pt } from "./tiles";

/** Cars are drawn larger than life: at their real size nobody would see them from up here. */
export const CAR = { length: 4.4, width: 1.8, scale: 1.6 };
/** Seconds between two positions of a trip, and until the whole timetable starts again. */
export const STEP = 0.25;
export const LOOP = 180;

const DRIVABLE = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "minor"]);
/** Ends closer than this, in metres, are the same junction. */
const SNAP = 1.5;

type Piece = { line: Line; pts: Pt[] };
type Edge = { a: number; b: number; pts: Pt[]; length: number; width: number; oneway: boolean };
type Way = { edge: number; forward: boolean };
/** `out`: the ways that leave each node. `rim`: nodes on the border of the model, where cars come and go. */
export type Streets = { nodes: Pt[]; edges: Edge[]; out: Way[][]; rim: boolean[] };
/** Where a car is every STEP seconds, from the step `start` of the loop on. */
export type Trip = { x: Float32Array; z: Float32Array; start: number; color: number };

function along(values: Float32Array, at: number) {
  const last = values.length - 1, i = Math.min(Math.max(Math.floor(at), 0), last - 1);
  const t = Math.min(Math.max(at - i, 0), 1);
  return values[i] + (values[i + 1] - values[i]) * t;
}
/** Where a car is and which way it looks (unit vector) `at` steps into its trip, fractions included. */
export function pose({ x, z }: Pick<Trip, "x" | "z">, at: number) {
  const dx = along(x, at + 1) - along(x, at - 1), dz = along(z, at + 1) - along(z, at - 1);
  const l = Math.hypot(dx, dz) || 1;
  return { x: along(x, at), z: along(z, at), dx: dx / l, dz: dz / l };
}

const distance = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const between = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const heading = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]);
/** How much a turn from one heading to another bends, whichever the side. */
const bend = (from: number, to: number) => Math.abs(Math.atan2(Math.sin(to - from), Math.cos(to - from)));

function put<K, V>(map: Map<K, V[]>, key: K, ...values: V[]) {
  const list = map.get(key);
  if (list) list.push(...values);
  else map.set(key, values);
}

/** Many side streets end on a stretch of another street that has no point there: this adds it. */
function addJunctions(pieces: Piece[], half: number): Piece[] {
  const cell = 24;
  const at = (v: number) => Math.floor(v / cell);
  const grid = new Map<string, [piece: number, side: number][]>();
  pieces.forEach(({ pts }, piece) => {
    for (let side = 1; side < pts.length; side++) {
      const a = pts[side - 1], b = pts[side];
      for (let x = at(Math.min(a[0], b[0]) - SNAP); x <= at(Math.max(a[0], b[0]) + SNAP); x++) {
        for (let y = at(Math.min(a[1], b[1]) - SNAP); y <= at(Math.max(a[1], b[1]) + SNAP); y++) {
          put(grid, `${x},${y}`, [piece, side]);
        }
      }
    }
  });

  const extra = new Map<string, { t: number; end: Pt }[]>();
  pieces.forEach(({ pts }, own) => {
    for (const end of [pts[0], pts[pts.length - 1]]) {
      if (Math.max(Math.abs(end[0]), Math.abs(end[1])) > half - 0.01) continue;
      for (const [piece, side] of grid.get(`${at(end[0])},${at(end[1])}`) ?? []) {
        if (piece === own) continue;
        const a = pieces[piece].pts[side - 1], b = pieces[piece].pts[side];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const t = ((end[0] - a[0]) * dx + (end[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
        if (t > 0 && t < 1 && distance(between(a, b, t), end) <= SNAP) put(extra, `${piece},${side}`, { t, end });
      }
    }
  });

  return pieces.map(({ line, pts }, piece) => {
    const all = pts.slice(0, 1);
    for (let side = 1; side < pts.length; side++) {
      const found = extra.get(`${piece},${side}`) ?? [];
      found.sort((p, q) => p.t - q.t);
      all.push(...found.map((f) => f.end), pts[side]);
    }
    return { line, pts: all };
  });
}

/** Joins the loose lines of the map into a graph that a car can follow. */
export function joinStreets(lines: Line[], size: number): Streets {
  const half = size / 2;
  const square = { x0: -half, y0: -half, x1: half, y1: half };
  const loose = lines
    .filter((line) => DRIVABLE.has(line.kind))
    .flatMap((line) => slice(line.pts, square).map((pts) => ({ line, pts })));

  const nodes: Pt[] = [];
  /** The height of a node in the middle of a street, or none where a street ends: ends join anything. */
  const levels: (number | undefined)[] = [];
  const near = new Map<string, number[]>();
  const nodeAt = (p: Pt, level?: number) => {
    const x = Math.floor(p[0] / SNAP), y = Math.floor(p[1] / SNAP);
    for (let i = x - 1; i <= x + 1; i++) {
      for (let j = y - 1; j <= y + 1; j++) {
        for (const n of near.get(`${i},${j}`) ?? []) {
          // A bridge does not meet the street under it.
          const apart = level !== undefined && levels[n] !== undefined && levels[n] !== level;
          if (!apart && distance(nodes[n], p) < SNAP) return n;
        }
      }
    }
    put(near, `${x},${y}`, nodes.length);
    levels.push(level);
    return nodes.push(p) - 1;
  };
  const chains = addJunctions(loose, half).map(({ line, pts }) => {
    const ids = pts.map((p, i) => nodeAt(p, i && i < pts.length - 1 ? line.level : undefined));
    return { line, ids: ids.filter((n, i) => n !== ids[i - 1]) };
  });

  // A node is a junction when a street ends there or two of them share it.
  const uses = nodes.map(() => 0);
  for (const { ids } of chains) ids.forEach((n, i) => (uses[n] += i && i < ids.length - 1 ? 1 : 2));
  const edges: Edge[] = [];
  const out: Way[][] = nodes.map(() => []);
  const seen = new Set<string>();
  for (const { line, ids } of chains) {
    let from = 0;
    for (let i = 1; i < ids.length; i++) {
      if (uses[ids[i]] < 2) continue;
      const run = ids.slice(from, i + 1);
      from = i;
      if (line.oneway === -1) run.reverse();
      const key = [...run].sort((a, b) => a - b).join();
      if (seen.has(key)) continue;
      seen.add(key);
      const pts = run.map((n) => nodes[n]);
      const length = pts.reduce((sum, p, j) => (j ? sum + distance(pts[j - 1], p) : 0), 0);
      const a = run[0], b = run[run.length - 1];
      const edge = edges.push({ a, b, pts, length, width: WIDTH[line.kind], oneway: !!line.oneway }) - 1;
      out[a].push({ edge, forward: true });
      if (!line.oneway) out[b].push({ edge, forward: false });
    }
  }
  const rim = nodes.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > half - 0.6);
  return { nodes, edges, out, rim };
}

/** A drive from one border to another, in its lane, or nothing if it ends in a cul-de-sac. */
function wander({ edges, out, rim }: Streets, first: Way, left: boolean, random: () => number) {
  const path: Pt[] = [];
  const used = new Set<number>();
  let way = first, total = 0;
  for (let hop = 0; hop < 80; hop++) {
    const edge = edges[way.edge];
    const pts = way.forward ? edge.pts : [...edge.pts].reverse();
    used.add(way.edge);
    total += edge.length;
    const lane = edge.oneway ? 0 : (edge.width / 4) * (left ? -1 : 1);
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const l = distance(a, b) || 1;
      path.push([p[0] - ((b[1] - a[1]) / l) * lane, p[1] + ((b[0] - a[0]) / l) * lane]);
    });
    const end = way.forward ? edge.b : edge.a;
    if (rim[end]) return total < 80 ? undefined : path;

    // Mostly straight on and along the large streets; never back.
    const arriving = heading(pts[pts.length - 2], pts[pts.length - 1]);
    const choices = out[end].flatMap((next) => {
      const { pts: ahead, width } = edges[next.edge];
      const [p, q] = next.forward ? ahead : [ahead[ahead.length - 1], ahead[ahead.length - 2]];
      const turn = bend(arriving, heading(p, q));
      return used.has(next.edge) || turn > 2.3 ? [] : [{ next, weight: (turn < 0.5 ? 5 : 1) * width }];
    });
    if (!choices.length) return;
    let pick = random() * choices.reduce((sum, c) => sum + c.weight, 0);
    way = (choices.find((c) => (pick -= c.weight) <= 0) ?? choices[0]).next;
  }
}

/** A point every metre, with the corners rounded. */
function rounded(path: Pt[]) {
  const line: Pt[] = [];
  for (let i = 1; i < path.length; i++) {
    const length = distance(path[i - 1], path[i]);
    if (length < 0.05) continue;
    const parts = Math.max(1, Math.round(length));
    for (let j = 0; j < parts; j++) line.push(between(path[i - 1], path[i], j / parts));
  }
  for (let pass = 0; pass < 12; pass++) {
    let [bx, by] = line[0];
    for (let i = 1; i < line.length - 1; i++) {
      const p = line[i], next = line[i + 1];
      const x = (bx + p[0] * 2 + next[0]) / 4, y = (by + p[1] * 2 + next[1]) / 4;
      [bx, by] = p;
      p[0] = x;
      p[1] = y;
    }
  }
  return line;
}

/** Drives along a line, slowing down for the corners: the position at every STEP. */
function drive(line: Pt[]) {
  const last = line.length - 1;
  // Metres per second at each point, then what the brakes and the engine allow.
  const speed = line.map((p, i) => {
    const turn = bend(heading(line[Math.max(0, i - 4)], p), heading(p, line[Math.min(last, i + 4)]));
    return i === 0 || i === last ? 11 : Math.max(3.5, 11 - turn * 9);
  });
  for (let i = 1; i <= last; i++) speed[i] = Math.min(speed[i], Math.sqrt(speed[i - 1] ** 2 + 4));
  for (let i = last - 1; i >= 0; i--) speed[i] = Math.min(speed[i], Math.sqrt(speed[i + 1] ** 2 + 5));

  const x: number[] = [], z: number[] = [];
  let time = 0;
  for (let i = 1; i <= last; i++) {
    const takes = distance(line[i - 1], line[i]) / speed[i];
    while (x.length * STEP < time + takes) {
      const p = between(line[i - 1], line[i], (x.length * STEP - time) / takes);
      x.push(p[0]);
      z.push(p[1]);
    }
    time += takes;
  }
  return { x: Float32Array.from(x), z: Float32Array.from(z) };
}

/** Remembers which spots are taken at each half step of the loop. A car is four discs in a row that cover its corners. */
function timetable(steps: number) {
  const length = CAR.length * CAR.scale, width = CAR.width * CAR.scale;
  const discs = [-3, -1, 1, 3].map((eighths) => (eighths * length) / 8);
  const clearance = 2 * Math.hypot(length / 8, width / 2) + 0.3;
  const taken = new Map<number, number[]>();
  const cell = (v: number) => Math.floor(v / clearance) + 512;
  const key = (half: number, col: number, row: number) => (half * 1024 + col) * 1024 + row;
  const free = (half: number, x: number, z: number) => {
    const col = cell(x), row = cell(z);
    for (let i = col - 1; i <= col + 1; i++) {
      for (let j = row - 1; j <= row + 1; j++) {
        const others = taken.get(key(half, i, j));
        if (!others) continue;
        for (let k = 0; k < others.length; k += 2) {
          if (Math.hypot(others[k] - x, others[k + 1] - z) < clearance) return false;
        }
      }
    }
    return true;
  };
  /** Books the trip if no other car is in its way. */
  return (route: Pick<Trip, "x" | "z">, start: number) => {
    const spots: [key: number, x: number, z: number][] = [];
    // Half steps too: at a crossing, two cars could touch between one step and the next.
    for (let i = 0; i < route.x.length * 2 - 1; i++) {
      const car = pose(route, i / 2), half = (start * 2 + i) % (steps * 2);
      for (const d of discs) {
        const x = car.x + car.dx * d, z = car.z + car.dz * d;
        if (!free(half, x, z)) return false;
        spots.push([key(half, cell(x), cell(z)), x, z]);
      }
    }
    for (const [spot, x, z] of spots) put(taken, spot, x, z);
    return true;
  };
}

/** From the lines of the map to the timetable of its cars, in slices. */
export function* planTraffic({ lines, size }: Pick<CityData, "lines" | "size">, want: number, left: boolean) {
  const streets = joinStreets(lines, size);
  yield;
  return yield* schedule(streets, want, left);
}

/**
 * The timetable of up to `want` cars that never touch, so that drawing them needs no simulation.
 * It takes a while: the caller runs it in slices, one `next()` at a time, and drops it when the city changes.
 */
export function* schedule(streets: Streets, want: number, left: boolean): Generator<void, Trip[]> {
  const { edges, out, rim } = streets;
  const random = dice(11);
  // The wider the street, the more cars come in by it.
  const entries = out.flatMap((ways, node) =>
    rim[node] ? ways.flatMap((way) => Array<Way>(Math.round(edges[way.edge].width / 3)).fill(way)) : [],
  );
  const steps = LOOP / STEP;
  const book = timetable(steps);
  const trips: Trip[] = [];
  for (let tries = 0; entries.length && trips.length < want && tries < want * 5; tries++) {
    yield;
    const path = wander(streets, entries[Math.floor(random() * entries.length)], left, random);
    if (!path) continue;
    const route = drive(rounded(path));
    if (route.x.length > steps || route.x.length < 8) continue;
    for (let again = 0; again < 6; again++) {
      const start = Math.floor(random() * steps);
      yield;
      if (!book(route, start)) continue;
      trips.push({ ...route, start, color: Math.floor(random() * 1e6) });
      break;
    }
  }
  return trips;
}
