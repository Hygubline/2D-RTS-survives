/**
 * Walking by direction keys: the player holds a direction and the body goes that way, with no
 * path finding. Walls are handled by the normal terrain push-out, so units slide along them.
 */
import { DT, TILE } from '../config/balance';
import { groveAt, homeOf } from './home';
import { factionOf } from './types';
import type { Unit, World } from './types';

const tileOf = (v: number): number => Math.floor(v / TILE);
/** a doorway this far (tiles) to the side still pulls the walker in: doors are one tile wide */
const DOOR_PULL = 0.8;
/** px ahead of the body that counts as "blocked" */
const FEELER = 3;

export const isSteering = (u: Unit): boolean => u.steer.x !== 0 || u.steer.y !== 0;

/** Work goes on while pacing the own room; anything else gives way to the keys. */
export function keepRoomJobs(world: World, u: Unit): void {
  const home = homeOf(world, u.owner)?.grove;
  const inside = !!home && groveAt(world, tileOf(u.x), tileOf(u.y)) === home;
  const jobs = inside ? u.orders.filter((o) => o.type === 'build' || o.type === 'repair') : [];
  if (jobs.length === u.orders.length) return;
  u.orders = jobs;
  u.path = [];
  u.pathGoalKey = '';
}

/** Sideways direction (-1, 0, 1) that leads round the corner into an opening just beside the walker. */
function openingBeside(world: World, u: Unit): number {
  const { x, y } = u.steer;
  if (x !== 0 && y !== 0) return 0;
  const f = factionOf(u.utype);
  const ax = u.x + x * (u.radius + FEELER);
  const ay = u.y + y * (u.radius + FEELER);
  const open = (side: number): boolean => world.grid.passable(tileOf(ax + (y ? side : 0)), tileOf(ay + (x ? side : 0)), f);
  if (open(-u.radius) && open(u.radius)) return 0; // nothing in the way
  for (const s of [-1, 1]) if (open(s * DOOR_PULL * TILE) && !open(-s * u.radius)) return s;
  return 0;
}

export function steer(world: World, u: Unit, speed: number): void {
  const { x, y } = u.steer;
  const step = speed * DT;
  const side = openingBeside(world, u);
  const len = Math.hypot(x, y);
  u.x += (x / len) * step + (y ? side * step : 0);
  u.y += (y / len) * step + (x ? side * step : 0);
  u.facing = Math.atan2(y, x);
  u.moving = true;
}
