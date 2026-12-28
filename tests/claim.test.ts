import { describe, expect, it } from 'vitest';
import { SURVIVOR, TILE } from '../src/config/balance';
import { applyCommand } from '../src/sim/commands';
import { homeOf, inRoom } from '../src/sim/home';
import { stepWorld } from '../src/sim/step';
import type { Grove, World } from '../src/sim/types';
import { createWorld, destroyBuilding } from '../src/sim/world';

/** Nobody moves on their own. */
function quiet(seed = 3): World {
  const w = createWorld({ seed, humanControlled: true });
  for (const p of w.players) p.isAI = false;
  return w;
}

const body = (w: World, id: number) => w.units.get(w.players[id].unitId)!;
const put = (w: World, id: number, g: Grove): void => {
  const u = body(w, id);
  u.x = u.px = (g.cx + 0.5) * TILE;
  u.y = u.py = (g.cy + 0.5) * TILE;
};
const run = (w: World, seconds: number): void => {
  for (let i = 0; i < seconds * 20; i++) stepWorld(w);
};

describe('taking a room', () => {
  it('walking in makes it yours, with a finished shelter, for free', () => {
    const w = quiet();
    const g = w.groves[2];
    const u = body(w, 0);
    const amber = w.players[0].amber;
    applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'move', x: (g.cx + 0.5) * TILE, y: (g.cy + 0.5) * TILE }, queue: false });
    expect(homeOf(w, 0)).toBeNull();
    run(w, 30);
    expect(homeOf(w, 0)?.grove).toBe(g);
    expect(homeOf(w, 0)?.shelter.hp).toBe(homeOf(w, 0)?.shelter.maxHp);
    expect(g.claimedBy).toBe(0);
    expect(w.players[0].amber).toBeGreaterThanOrEqual(amber);
    expect(inRoom(g, Math.floor(u.x / TILE), Math.floor(u.y / TILE))).toBe(true);
  });

  it('gives a room to one warden only, and a warden one room only', () => {
    const w = quiet();
    const [a, b] = w.groves;
    put(w, 0, a);
    put(w, 1, a);
    stepWorld(w);
    expect(homeOf(w, 0)?.grove).toBe(a);
    expect(homeOf(w, 1)).toBeNull();
    put(w, 0, b);
    put(w, 1, b);
    run(w, 1);
    expect(homeOf(w, 0)?.grove).toBe(a);
    expect(homeOf(w, 1)?.grove).toBe(b);
  });

  it('tells a homeless visitor once that the room is taken', () => {
    const w = quiet();
    const g = w.groves[0];
    put(w, 0, g);
    stepWorld(w);
    const u = body(w, 1);
    u.x = u.px = (g.door.x + 0.5) * TILE;
    u.y = u.py = (g.door.y + 0.5) * TILE;
    applyCommand(w, 1, { t: 'order', unitIds: [u.id], order: { type: 'move', x: (g.cx + 0.5) * TILE, y: (g.cy + 0.5) * TILE }, queue: false });
    run(w, 8);
    expect(w.events.filter((e) => e.e === 'msg' && e.player === 1 && /有人/.test(e.text))).toHaveLength(1);
  });

  it('after losing the shelter, a new room costs amber and takes a breather', () => {
    const w = quiet();
    const p = w.players[0];
    put(w, 0, w.groves[0]);
    stepWorld(w);
    destroyBuilding(w, homeOf(w, 0)!.shelter, -1);
    put(w, 0, w.groves[1]);
    p.amber = SURVIVOR.shelterRebuildCost + 5;
    run(w, SURVIVOR.reclaimDelay - 1);
    expect(homeOf(w, 0)).toBeNull();
    run(w, 2);
    expect(homeOf(w, 0)?.grove).toBe(w.groves[1]);
    expect(p.amber).toBeLessThan(SURVIVOR.shelterRebuildCost);
  });

  it('says so when the amber is missing', () => {
    const w = quiet();
    const p = w.players[0];
    p.sheltersBuilt = 1;
    p.amber = 0;
    put(w, 0, w.groves[0]);
    stepWorld(w);
    expect(homeOf(w, 0)).toBeNull();
    expect(w.events.filter((e) => e.e === 'msg' && e.player === 0)).toHaveLength(1);
  });

  it('AI wardens all find their own room before the hunters wake', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = createWorld({ seed, humanControlled: false });
      run(w, 34);
      const homes = w.players.filter((p) => p.faction === 'survivor').map((p) => homeOf(w, p.id)?.grove?.id);
      expect(homes.every((h) => h !== undefined), `seed ${seed}`).toBe(true);
      expect(new Set(homes).size).toBe(homes.length);
    }
  });

  it('AI wardens give up a room they were heading for when a person picks it', () => {
    const w = createWorld({ seed: 1, humanControlled: true });
    run(w, 7);
    const g = w.groves.find((o) => o.claimedBy > 0 && !homeOf(w, o.claimedBy))!;
    expect(g).toBeDefined();
    const rival = g.claimedBy;
    applyCommand(w, 0, { t: 'order', unitIds: [body(w, 0).id], order: { type: 'move', x: (g.cx + 0.5) * TILE, y: (g.cy + 0.5) * TILE }, queue: false });
    run(w, 27);
    expect(homeOf(w, 0)?.grove).toBe(g);
    expect(homeOf(w, rival)?.grove).toBeTruthy();
  });

  it('AI wardens keep away from the room a person is walking to', () => {
    const w = createWorld({ seed: 3, humanControlled: true });
    const u = body(w, 0);
    const near = [...w.groves].sort((a, b) => Math.hypot(a.cx * TILE - u.x, a.cy * TILE - u.y) - Math.hypot(b.cx * TILE - u.x, b.cy * TILE - u.y))[0];
    applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'move', x: (near.cx + 0.5) * TILE, y: (near.cy + 0.5) * TILE }, queue: false });
    run(w, 34);
    expect(homeOf(w, 0)?.grove).toBe(near);
  });
});
