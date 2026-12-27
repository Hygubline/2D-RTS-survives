/**
 * Taking a room: the first homeless warden to step onto a free room's floor owns it, and the
 * shelter goes up on the spot. People and AI wardens follow the same rule.
 */
import { SURVIVOR, TILE } from '../config/balance';
import { homeOf, inRoom, isFreeGrove, shelterSpot } from './home';
import type { Grove, Player, World } from './types';
import { buildCost, finishConstruction, hunterUnits, msg, placeBuilding, survivorPlayers } from './world';

/** Nobody settles down with a hunter at the door. */
const hunterClose = (world: World, g: Grove): boolean => hunterUnits(world).some((h) => inRoom(g, Math.floor(h.x / TILE), Math.floor(h.y / TILE), SURVIVOR.claimHunterDist));

function refuse(world: World, p: Player, why: string): void {
  p.claimAt = world.time + SURVIVOR.claimRetry;
  msg(world, p.id, why, 'warn');
}

function tryClaim(world: World, p: Player): void {
  const u = world.units.get(p.unitId);
  if (!u?.alive || world.time < p.claimAt) return;
  const g = world.groves.find((o) => inRoom(o, Math.floor(u.x / TILE), Math.floor(u.y / TILE)));
  if (!g || homeOf(world, p.id) || hunterClose(world, g)) return;
  if (!isFreeGrove(world, g, p.id)) {
    // said once, at the door: hiding at a friend's place is fine
    if (!inRoom(g, Math.floor(u.px / TILE), Math.floor(u.py / TILE))) msg(world, p.id, '这间房已经有人了，换一间吧', 'warn');
    return;
  }
  const at = shelterSpot(world, g);
  if (!at) return refuse(world, p, '这间房放不下庇护所了，换一间吧');
  const cost = buildCost(world, p, 'shelter');
  if (p.amber < cost) return refuse(world, p, `占下这间房需要 ${cost} 琥珀`);
  p.amber -= cost;
  for (const o of world.groves) if (o.claimedBy === p.id) o.claimedBy = -1;
  g.claimedBy = p.id;
  finishConstruction(world, placeBuilding(world, p.id, 'shelter', at.x, at.y));
  // stand in the aisle: from there everything in the room is within reach
  if (u.orders.length <= 1 && u.orders[0]?.type === 'move') {
    u.path = [];
    u.orders = [{ type: 'move', x: (g.cx + 0.5) * TILE, y: (g.cy + 0.5) * TILE }];
  }
}

export function updateClaims(world: World): void {
  for (const p of survivorPlayers(world)) tryClaim(world, p);
}
