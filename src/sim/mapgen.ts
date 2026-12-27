import { MAP_H, MAP_W } from '../config/balance';
import { AISLE, CELL, DEEP_ROWS, ROOM_LAYOUT, ROOM_PLANS, type RoomPlan } from '../config/rooms';
import { Grid, T_DIRT, T_GRASS, T_MEADOW, T_ROCK, T_TREE, T_WATER } from './grid';
import { fbm, Rng } from './rng';
import type { Grove, Point } from './types';

export interface MapData {
  grid: Grid;
  groves: Grove[];
  plaza: Point;
  lair: Point;
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Straight-line distance from a point to a tile rectangle (0 inside). */
function distToRect(p: Point, r: Rect): number {
  return Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.y0 - p.y, 0, p.y - r.y1));
}

const grow = (r: Rect, n: number): Rect => ({ x0: r.x0 - n, y0: r.y0 - n, x1: r.x1 + n, y1: r.y1 + n });
const overlaps = (a: Rect, b: Rect): boolean => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;

/** A room placed on the map. */
interface Room {
  c: Point;
  rect: Rect;
  cells: Point[];
  /** gap tiles of each door, and the point where its road starts */
  doors: { tiles: Point[]; road: Point }[];
}

/**
 * Lay a plan out around an aisle tile. Built along x, then flipped or turned:
 * `along` is the direction from the room's centre to its first door.
 */
function layRoom(plan: RoomPlan, c: Point, along: Point, deepSide: 1 | -1): Room {
  const half = plan.cols; // half the length in tiles: cols * CELL / 2
  const sideOf = (rows: number): number => rows * CELL;
  const deep = sideOf(DEEP_ROWS);
  const shallow = sideOf(plan.rows);
  const before = deepSide === -1 ? deep : shallow;
  const after = deepSide === -1 ? shallow : deep;
  // local axes: u runs down the aisle, v across it; the aisle is v = -1 .. AISLE - 2
  const horizontal = along.x !== 0;
  const at = (u: number, v: number): Point => (horizontal ? { x: c.x + u, y: c.y + v } : { x: c.x + v, y: c.y + u });
  const aisle0 = -1;
  const aisle1 = aisle0 + AISLE - 1;
  const a = at(-half, aisle0 - before);
  const b = at(half - 1, aisle1 + after);
  const cells: Point[] = [];
  for (let u = -half; u < half; u += CELL) {
    for (let v = aisle0 - before; v < aisle0; v += CELL) cells.push(at(u, v));
    for (let v = aisle1 + 1; v <= aisle1 + after; v += CELL) cells.push(at(u, v));
  }
  const dir = along.x + along.y;
  const ends = plan.doors === 2 ? [dir, -dir] : [dir];
  const doors = ends.map((d, i) => {
    const first = d > 0 ? half : -half - 1;
    const tiles: Point[] = [];
    // the second one is a side door, a single tile wide
    for (let v = i === 0 ? aisle0 : aisle1; v <= aisle1; v++) tiles.push(at(first, v));
    return { tiles, road: at(first + d * (ROOM_LAYOUT.hedge + 1), 0) };
  });
  return { c, rect: { x0: a.x, y0: a.y, x1: b.x, y1: b.y }, cells, doors };
}

function placeRooms(g: Grid, rng: Rng, plaza: Point, lair: Point): Room[] {
  const L = ROOM_LAYOUT;
  const rooms: Room[] = [];
  const lairRoad = Array.from({ length: 41 }, (_, i) => ({ x: plaza.x + ((lair.x - plaza.x) * i) / 40, y: plaza.y + ((lair.y - plaza.y) * i) / 40 }));
  // big rooms first: they are the hardest to fit
  for (const plan of ROOM_PLANS)
    for (let tries = 0; tries < 600; tries++) {
      const c = { x: rng.int(11, g.w - 12), y: rng.int(11, g.h - 12) };
      // the first door faces the plaza
      const dx = plaza.x - c.x;
      const dy = plaza.y - c.y;
      const along = Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) || 1 };
      const room = layRoom(plan, c, along, rng.next() < 0.5 ? 1 : -1);
      const { rect } = room;
      if (rect.x0 < L.edge || rect.y0 < L.edge || rect.x1 >= g.w - L.edge || rect.y1 >= g.h - L.edge) continue;
      if (distToRect(plaza, rect) < L.fromPlaza || distToRect(lair, rect) < L.fromLair) continue;
      // never let a hedge cut the hunter's road out of its lair
      if (lairRoad.some((p) => distToRect(p, rect) < L.fromLairRoad)) continue;
      if (rooms.some((o) => dist(o.c.x, o.c.y, c.x, c.y) < L.spacing || overlaps(grow(rect, L.hedge + 1), grow(o.rect, L.hedge + 1)))) continue;
      rooms.push(room);
      break;
    }
  // shuffle, so a room's number says nothing about its size
  for (let i = rooms.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [rooms[i], rooms[j]] = [rooms[j], rooms[i]];
  }
  return rooms;
}

/** Turn water, rocks and trees around the hedge into a walkable strip. */
function clearAround(g: Grid, r: Rect): void {
  const o = grow(r, ROOM_LAYOUT.hedge + ROOM_LAYOUT.path);
  for (let y = o.y0; y <= o.y1; y++) for (let x = o.x0; x <= o.x1; x++) if (g.inBounds(x, y) && !g.terrainPassable(x, y)) g.terrain[g.idx(x, y)] = T_GRASS;
}

/** Hedge, doors and floor. Runs after the roads, so no road opens an extra hole. */
function carveRoom(g: Grid, rng: Rng, room: Room, id: number, s: number): Grove {
  const { rect, c } = room;
  const o = grow(rect, ROOM_LAYOUT.hedge);
  const interior: Point[] = [];
  for (let y = o.y0; y <= o.y1; y++)
    for (let x = o.x0; x <= o.x1; x++) {
      const inside = x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1;
      if (inside) interior.push({ x, y });
      g.terrain[g.idx(x, y)] = inside ? (fbm(x / 3, y / 3, s + 300) > 0.6 ? T_MEADOW : T_GRASS) : rng.next() < 0.06 ? T_ROCK : T_TREE;
    }
  const cellTiles = new Set(room.cells.flatMap((p) => [g.idx(p.x, p.y), g.idx(p.x + 1, p.y), g.idx(p.x, p.y + 1), g.idx(p.x + 1, p.y + 1)]));
  for (const p of interior) if (!cellTiles.has(g.idx(p.x, p.y))) g.terrain[g.idx(p.x, p.y)] = T_DIRT;
  for (const d of room.doors)
    for (const t of d.tiles) {
      const sx = t.x < rect.x0 ? -1 : t.x > rect.x1 ? 1 : 0;
      const sy = t.y < rect.y0 ? -1 : t.y > rect.y1 ? 1 : 0;
      for (let k = 0; k < ROOM_LAYOUT.hedge; k++) g.terrain[g.idx(t.x + sx * k, t.y + sy * k)] = T_DIRT;
    }
  return {
    id,
    cx: c.x,
    cy: c.y,
    r: Math.max(rect.x1 - rect.x0 + 1, rect.y1 - rect.y0 + 1) / 2,
    ...rect,
    cells: room.cells,
    doors: room.doors.length,
    gaps: room.doors.flatMap((d) => d.tiles),
    interior,
    claimedBy: -1,
  };
}

function carveDisc(g: Grid, cx: number, cy: number, r: number, t: number): void {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (x < 2 || y < 2 || x >= g.w - 2 || y >= g.h - 2) continue;
      if (dist(x, y, cx, cy) <= r) g.terrain[g.idx(x, y)] = t;
    }
}

function carveRoad(g: Grid, rng: Rng, a: Point, b: Point, width: number): void {
  const steps = Math.ceil(dist(a.x, a.y, b.x, b.y) * 2);
  const wob = rng.range(0, Math.PI * 2);
  const amp = rng.range(1.5, 4);
  const nx = -(b.y - a.y);
  const ny = b.x - a.x;
  const nl = Math.hypot(nx, ny) || 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const off = Math.sin(t * Math.PI * 2 + wob) * amp * Math.sin(t * Math.PI);
    const x = a.x + (b.x - a.x) * t + (nx / nl) * off;
    const y = a.y + (b.y - a.y) * t + (ny / nl) * off;
    carveDisc(g, x, y, width / 2, T_DIRT);
  }
}

function floodPassable(g: Grid, sx: number, sy: number, blocked?: Set<number>): Uint8Array {
  const seen = new Uint8Array(g.w * g.h);
  const stack = [g.idx(sx, sy)];
  seen[stack[0]] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % g.w;
    const y = (i - x) / g.w;
    const nb = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ];
    for (const [nx, ny] of nb) {
      if (!g.terrainPassable(nx, ny)) continue;
      const j = g.idx(nx, ny);
      if (seen[j] || blocked?.has(j)) continue;
      seen[j] = 1;
      stack.push(j);
    }
  }
  return seen;
}

export function generateMap(seed: number): MapData {
  const rng = new Rng(seed);
  const g = new Grid(MAP_W, MAP_H);
  const s = seed % 10000;

  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++) {
      const forest = fbm(x / 9, y / 9, s + 1);
      const rock = fbm(x / 6, y / 6, s + 50);
      const water = fbm(x / 13, y / 13, s + 99);
      const flowers = fbm(x / 5, y / 5, s + 150);
      let t = T_GRASS;
      if (water > 0.69) t = T_WATER;
      else if (rock > 0.73) t = T_ROCK;
      else if (forest > 0.55) t = T_TREE;
      else if (flowers > 0.64) t = T_MEADOW;
      else if (fbm(x / 4, y / 4, s + 200) > 0.7) t = T_DIRT;
      if (x < 2 || y < 2 || x >= g.w - 2 || y >= g.h - 2) t = x === 0 || y === 0 || x === g.w - 1 || y === g.h - 1 ? T_ROCK : T_TREE;
      g.terrain[g.idx(x, y)] = t;
    }

  const plaza = { x: 48, y: 50 };
  const lair = { x: 9, y: 9 };

  const rooms = placeRooms(g, rng, plaza, lair);
  const centres = rooms.map((r) => r.c);
  for (const r of rooms) clearAround(g, r.rect);
  for (const r of rooms) for (const d of r.doors.slice(0, 1)) carveRoad(g, rng, plaza, d.road, 3);
  carveRoad(g, rng, plaza, lair, 3);
  // a ring road so the hunter has multiple approaches
  for (let i = 0; i < centres.length; i++) {
    const a = centres[i];
    let best: Point | null = null;
    let bd = 1e9;
    for (const b of centres) {
      if (b === a) continue;
      const d = dist(a.x, a.y, b.x, b.y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (best && rng.next() < 0.6) carveRoad(g, rng, a, best, 2);
  }
  carveDisc(g, plaza.x, plaza.y, 6.5, T_DIRT);
  carveDisc(g, lair.x, lair.y, 6, T_DIRT);

  const groves = rooms.map((r, i) => carveRoom(g, rng, r, i, s));

  // remove pockets not connected to the plaza
  const reach = floodPassable(g, plaza.x, plaza.y);
  for (let i = 0; i < g.w * g.h; i++) {
    const t = g.terrain[i];
    if ((t === T_GRASS || t === T_DIRT || t === T_MEADOW) && !reach[i]) g.terrain[i] = T_TREE;
  }

  // safety net: the lair must connect to the plaza (otherwise the hunter would be sealed in)
  const reachLair = floodPassable(g, plaza.x, plaza.y);
  if (!g.terrainPassable(lair.x, lair.y) || !reachLair[g.idx(lair.x, lair.y)]) {
    carveDisc(g, lair.x, lair.y, 6, T_DIRT);
    carveRoad(g, rng, plaza, lair, 3);
  }
  return { grid: g, groves, plaza, lair };
}
