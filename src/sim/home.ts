/**
 * Read-only questions about homes, clearings and footprints. Used by the tap controls, the
 * objective tracker and the map hints. Never mutates the world, so it is lockstep-safe.
 */
import { BUILDINGS, TILE, type BuildingType } from '../config/balance';
import { CELL, SHELTER_CELLS } from '../config/rooms';
import type { Building, Grove, Player, Point, Unit, World } from './types';
import { buildingCenter, canPlace } from './world';

export interface Home {
  shelter: Building;
  /** the clearing around the shelter, or null when it was built in the open */
  grove: Grove | null;
}

/** Radius (tiles) that counts as "home" around a shelter built outside any clearing. */
const OPEN_HOME_RADIUS = 6;

/** Is this tile on the room's floor, or within `pad` tiles of it? */
export function inRoom(g: Grove, tx: number, ty: number, pad = 0): boolean {
  return tx >= g.x0 - pad && tx <= g.x1 + pad && ty >= g.y0 - pad && ty <= g.y1 + pad;
}

/** The cell under a tile, as its top-left tile. */
export function cellAt(g: Grove, tx: number, ty: number): Point | null {
  return g.cells.find((c) => tx >= c.x && tx < c.x + CELL && ty >= c.y && ty < c.y + CELL) ?? null;
}

const NO_TILES: ReadonlySet<number> = new Set();

export function isCellFree(world: World, c: Point, planned: ReadonlySet<number> = NO_TILES): boolean {
  for (let y = c.y; y < c.y + CELL; y++) for (let x = c.x; x < c.x + CELL; x++) if (!world.grid.buildable(x, y) || planned.has(world.grid.idx(x, y))) return false;
  return true;
}

export const freeCells = (world: World, g: Grove): Point[] => g.cells.filter((c) => isCellFree(world, c));

/** Cells left for the player once the shelter stands: the number shown on the map. */
export const roomCapacity = (g: Grove): number => g.cells.length - SHELTER_CELLS;

export interface Block {
  /** where the 3x3 building goes: against the aisle, so people can always get in and out */
  anchor: Point;
  cells: Point[];
}

/** Every free 2x2 block of cells: room for a shelter, barracks or altar. */
export function freeBlocks(world: World, g: Grove, planned: ReadonlySet<number> = NO_TILES): Block[] {
  const free = new Map(g.cells.filter((c) => isCellFree(world, c, planned)).map((c) => [world.grid.idx(c.x, c.y), c]));
  const out: Block[] = [];
  for (const c of free.values()) {
    const cells = [c, { x: c.x + CELL, y: c.y }, { x: c.x, y: c.y + CELL }, { x: c.x + CELL, y: c.y + CELL }];
    if (!cells.every((q) => free.has(world.grid.idx(q.x, q.y)))) continue;
    out.push({ anchor: { x: c.x + (c.x + CELL < g.cx && !isRow(g) ? 1 : 0), y: c.y + (c.y + CELL < g.cy && isRow(g) ? 1 : 0) }, cells });
  }
  return out;
}

/** Does the aisle run left to right? Doors sit at its ends. */
const isRow = (g: Grove): boolean => g.gaps[0].x < g.x0 || g.gaps[0].x > g.x1;

export function homeOf(world: World, me: number): Home | null {
  for (const b of world.buildings.values())
    if (b.owner === me && b.btype === 'shelter') return { shelter: b, grove: world.groves.find((g) => inRoom(g, b.tx + 1, b.ty + 1)) ?? null };
  return null;
}

const has = (list: readonly Point[], x: number, y: number): boolean => list.some((p) => p.x === x && p.y === y);

export function isGap(home: Home, tx: number, ty: number): boolean {
  return !!home.grove && has(home.grove.gaps, tx, ty);
}

export function inHome(home: Home, tx: number, ty: number): boolean {
  if (home.grove) return has(home.grove.interior, tx, ty) || has(home.grove.gaps, tx, ty);
  return Math.hypot(home.shelter.tx + 1 - tx, home.shelter.ty + 1 - ty) <= OPEN_HOME_RADIUS;
}

/** The clearing whose floor or gap contains this tile. */
export function groveAt(world: World, tx: number, ty: number): Grove | null {
  return world.groves.find((g) => has(g.interior, tx, ty) || has(g.gaps, tx, ty)) ?? null;
}

/** Free = no other warden has claimed it or built inside it. */
export function isFreeGrove(world: World, g: Grove, me: number): boolean {
  if (g.claimedBy !== -1 && g.claimedBy !== me) return false;
  for (const b of world.buildings.values()) {
    if (b.owner === me) continue;
    const c = buildingCenter(b);
    if (inRoom(g, Math.floor(c.x / TILE), Math.floor(c.y / TILE), 1)) return false;
  }
  return true;
}

/** Best place for the shelter: the free block farthest from the doors. */
export function shelterSpot(world: World, g: Grove): Point | null {
  let best: Point | null = null;
  let bd = -Infinity;
  for (const { anchor } of freeBlocks(world, g)) {
    if (!canPlace(world, 'shelter', anchor.x, anchor.y)) continue;
    const d = Math.min(...g.gaps.map((t) => Math.hypot(t.x - anchor.x - 1, t.y - anchor.y - 1)));
    if (d > bd) {
      best = anchor;
      bd = d;
    }
  }
  return best;
}

/**
 * The warden's own room, when `b` stands in it. Work inside the own room needs no walking:
 * being home is enough.
 */
export function ownRoomOf(world: World, owner: number, b: { tx: number; ty: number }): Grove | null {
  const g = homeOf(world, owner)?.grove;
  return g && inRoom(g, b.tx, b.ty, 1) ? g : null;
}

/** Closest clearing the player could still settle, with few gaps preferred. */
export function suggestGrove(world: World, me: number, from: Point): Grove | null {
  const GAP_WEIGHT = 2.5; // tiles of extra walking one less gap tile is worth
  const score = (g: Grove): number => Math.hypot(g.cx - from.x / TILE, g.cy - from.y / TILE) + g.gaps.length * GAP_WEIGHT;
  return world.groves
    .filter((g) => isFreeGrove(world, g, me) && shelterSpot(world, g))
    .reduce<Grove | null>((best, g) => (!best || score(g) < score(best) ? g : best), null);
}

/** Tiles already promised to build orders the warden has not started yet. */
export function plannedTiles(world: World, u: Unit | undefined): Set<number> {
  const out = new Set<number>();
  for (const o of u?.orders ?? []) {
    if (o.type !== 'build' || o.siteId !== undefined) continue;
    const size = BUILDINGS[o.btype].size;
    for (let y = o.ty; y < o.ty + size; y++) for (let x = o.tx; x < o.tx + size; x++) out.add(world.grid.idx(x, y));
  }
  return out;
}

/**
 * Top-left tile for a building so that its footprint covers the tapped tile.
 * Bigger buildings slide around the tap until they fit; null when nothing fits.
 */
export function anchorFor(world: World, home: Home | null, btype: BuildingType, tx: number, ty: number, planned: ReadonlySet<number>): Point | null {
  const size = BUILDINGS[btype].size;
  const sealing = btype === 'wall' || btype === 'gate';
  if (home?.grove && !sealing) return cellAnchor(world, home.grove, btype, tx, ty, planned);
  const fits = (ax: number, ay: number): boolean => {
    if (!canPlace(world, btype, ax, ay)) return false;
    for (let y = ay; y < ay + size; y++)
      for (let x = ax; x < ax + size; x++) {
        if (planned.has(world.grid.idx(x, y))) return false;
        if (!sealing && home && isGap(home, x, y)) return false; // keep the doorway for walls
      }
    return true;
  };
  const mid = (size - 1) / 2;
  const offsets: Point[] = [];
  for (let oy = 0; oy < size; oy++) for (let ox = 0; ox < size; ox++) offsets.push({ x: ox, y: oy });
  offsets.sort((a, b) => Math.hypot(a.x - mid, a.y - mid) - Math.hypot(b.x - mid, b.y - mid));
  for (const o of offsets) if (fits(tx - o.x, ty - o.y)) return { x: tx - o.x, y: ty - o.y };
  return null;
}

/** In a room everything snaps to cells: one cell per building, a block of four for the big ones. */
function cellAnchor(world: World, g: Grove, btype: BuildingType, tx: number, ty: number, planned: ReadonlySet<number>): Point | null {
  const cell = cellAt(g, tx, ty);
  if (!cell || !isCellFree(world, cell, planned)) return null;
  const at = BUILDINGS[btype].size <= CELL ? cell : freeBlocks(world, g, planned).find((b) => b.cells.some((c) => c.x === cell.x && c.y === cell.y))?.anchor;
  return at && canPlace(world, btype, at.x, at.y) ? at : null;
}

export interface SealStep {
  btype: 'wall' | 'gate';
  x: number;
  y: number;
}

/**
 * Gap tiles that should become gates: the ones on the way from the shelter to the plaza that crosses
 * the fewest gaps. Usually one; two where the gap is two tiles deep. Empty when a gate already works.
 */
function doorTiles(world: World, home: Home, gaps: readonly Point[]): Set<number> {
  const { grid, plaza } = world;
  const gapSet = new Set(gaps.map((t) => grid.idx(t.x, t.y)));
  const from = new Map<number, number>();
  const { tx, ty, size } = home.shelter;
  let layer: number[] = [];
  for (let y = ty - 1; y <= ty + size; y++)
    for (let x = tx - 1; x <= tx + size; x++)
      if (grid.passable(x, y, 'survivor') && !gapSet.has(grid.idx(x, y))) {
        layer.push(grid.idx(x, y));
        from.set(grid.idx(x, y), -1);
      }
  const goal = grid.idx(plaza.x, plaza.y);
  // each layer floods everything reachable through the same number of gap tiles
  while (layer.length && !from.has(goal)) {
    const next: number[] = [];
    for (let k = 0; k < layer.length; k++) {
      const i = layer[k];
      const x = i % grid.w;
      const y = (i - x) / grid.w;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (!grid.passable(nx, ny, 'survivor')) continue;
        const j = grid.idx(nx, ny);
        if (from.has(j)) continue;
        from.set(j, i);
        (gapSet.has(j) ? next : layer).push(j);
      }
    }
    layer = next;
  }
  const doors = new Set<number>();
  if (from.has(goal)) for (let i = goal; i !== -1; i = from.get(i)!) if (gapSet.has(i)) doors.add(i);
  return doors;
}

/** Gap tiles grouped into separate openings (8-connected). */
function openings(tiles: readonly Point[]): Point[][] {
  const left = [...tiles];
  const out: Point[][] = [];
  while (left.length) {
    const group = [left.pop()!];
    for (let k = 0; k < group.length; k++)
      for (let i = left.length - 1; i >= 0; i--)
        if (Math.max(Math.abs(left[i].x - group[k].x), Math.abs(left[i].y - group[k].y)) <= 1) group.push(...left.splice(i, 1));
    out.push(group);
  }
  return out;
}

/**
 * Everything still needed to close the home clearing: walls plus a usable gate. Openings are done
 * nearest first; inside one, the outer tiles come first so the warden never walls off its own work.
 */
export function sealPlan(world: World, home: Home, from: Point, planned: ReadonlySet<number>): SealStep[] {
  const g = home.grove;
  if (!g) return [];
  const { grid } = world;
  const open = g.gaps.filter((t) => !planned.has(grid.idx(t.x, t.y)) && canPlace(world, 'wall', t.x, t.y));
  if (!open.length) return [];
  // a gate that is already queued counts as the door
  const doors = [...planned].some((i) => g.gaps.some((t) => grid.idx(t.x, t.y) === i)) ? new Set<number>() : doorTiles(world, home, open);
  // of two door tiles above each other the front one becomes the gate, where it is easy to see and tap
  for (const t of open) {
    const here = grid.idx(t.x, t.y);
    const front = grid.idx(t.x, t.y + 1);
    if (doors.has(here) && !doors.has(front) && has(open, t.x, t.y + 1)) {
      doors.delete(here);
      doors.add(front);
    }
  }
  const toWarden = (t: Point): number => Math.hypot(t.x - from.x / TILE, t.y - from.y / TILE);
  const outward = (t: Point): number => Math.hypot(t.x - g.cx, t.y - g.cy);
  return openings(open)
    .map((tiles) => ({ tiles, d: Math.min(...tiles.map(toWarden)) }))
    .sort((a, b) => a.d - b.d)
    .flatMap(({ tiles }) => [...tiles].sort((a, b) => outward(b) - outward(a)))
    .map((t) => ({ btype: doors.has(grid.idx(t.x, t.y)) ? 'gate' : 'wall', x: t.x, y: t.y }));
}

export const sealCost = (steps: readonly SealStep[]): number => steps.reduce((s, t) => s + BUILDINGS[t.btype].levels[0].cost, 0);

/** Living body of a player, if any. */
export function bodyOf(world: World, p: Player): Unit | undefined {
  const u = world.units.get(p.unitId);
  return u?.alive ? u : undefined;
}
