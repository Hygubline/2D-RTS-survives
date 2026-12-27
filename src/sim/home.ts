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

/** Does the aisle run left to right? The door sits at one end. */
const isRow = (g: Grove): boolean => g.door.x < g.x0 || g.door.x > g.x1;

export function homeOf(world: World, me: number): Home | null {
  for (const b of world.buildings.values())
    if (b.owner === me && b.btype === 'shelter') return { shelter: b, grove: world.groves.find((g) => inRoom(g, b.tx + 1, b.ty + 1)) ?? null };
  return null;
}

export const isDoor = (g: Grove | null, tx: number, ty: number): boolean => g?.door.x === tx && g.door.y === ty;

/** A tap on the hedge or path right outside the door means the door: one tile is a small target. */
export const nearDoor = (g: Grove, tx: number, ty: number): boolean => !inRoom(g, tx, ty) && Math.max(Math.abs(g.door.x - tx), Math.abs(g.door.y - ty)) <= 1;

export function inHome(home: Home, tx: number, ty: number): boolean {
  if (home.grove) return inRoom(home.grove, tx, ty) || isDoor(home.grove, tx, ty);
  return Math.hypot(home.shelter.tx + 1 - tx, home.shelter.ty + 1 - ty) <= OPEN_HOME_RADIUS;
}

/** The room whose floor or door contains this tile. */
export function groveAt(world: World, tx: number, ty: number): Grove | null {
  return world.groves.find((g) => inRoom(g, tx, ty) || isDoor(g, tx, ty)) ?? null;
}

/** Free = no other warden has anything standing in it. Being on the way there does not count. */
export function isFreeGrove(world: World, g: Grove, me: number): boolean {
  for (const b of world.buildings.values()) {
    if (b.owner === me) continue;
    const c = buildingCenter(b);
    if (inRoom(g, Math.floor(c.x / TILE), Math.floor(c.y / TILE), 1)) return false;
  }
  return true;
}

/** Best place for the shelter: the free block farthest from the door. */
export function shelterSpot(world: World, g: Grove): Point | null {
  let best: Point | null = null;
  let bd = -Infinity;
  for (const { anchor } of freeBlocks(world, g)) {
    if (!canPlace(world, 'shelter', anchor.x, anchor.y)) continue;
    const d = Math.hypot(g.door.x - anchor.x - 1, g.door.y - anchor.y - 1);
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
        if (!sealing && home && isDoor(home.grove, x, y)) return false; // keep the doorway for the gate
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

/** The door tile while it still needs a gate; null once something stands there or is on order. */
export function openDoor(world: World, home: Home, planned: ReadonlySet<number>): Point | null {
  const d = home.grove?.door;
  return d && !planned.has(world.grid.idx(d.x, d.y)) && canPlace(world, 'gate', d.x, d.y) ? d : null;
}

/** Living body of a player, if any. */
export function bodyOf(world: World, p: Player): Unit | undefined {
  const u = world.units.get(p.unitId);
  return u?.alive ? u : undefined;
}
