import { describe, expect, it } from 'vitest';
import { SURVIVOR, TILE } from '../src/config/balance';
import { applyCommand } from '../src/sim/commands';
import { freeCells, homeOf, inRoom } from '../src/sim/home';
import { stepWorld } from '../src/sim/step';
import type { Grove, Unit, World } from '../src/sim/types';
import { createWorld, finishConstruction, killUnit, placeBuilding } from '../src/sim/world';
import { SteerKeys } from '../src/ui/steerKeys';

function world(seed = 3): { w: World; u: Unit } {
  const w = createWorld({ seed, humanControlled: true });
  for (const p of w.players) p.isAI = false;
  return { w, u: w.units.get(w.players[0].unitId)! };
}
const place = (u: Unit, x: number, y: number): void => {
  u.x = u.px = x;
  u.y = u.py = y;
};
const run = (w: World, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds * 20); i++) stepWorld(w);
};
const steer = (w: World, x: number, y: number): void => applyCommand(w, 0, { t: 'steer', x, y });
/** direction from the room's centre out through the door */
const out = (g: Grove): { x: number; y: number } => (g.door.x < g.x0 ? { x: -1, y: 0 } : g.door.x > g.x1 ? { x: 1, y: 0 } : { x: 0, y: g.door.y < g.y0 ? -1 : 1 });
const inside = (g: Grove, u: Unit): boolean => inRoom(g, Math.floor(u.x / TILE), Math.floor(u.y / TILE));

describe('walking with direction keys', () => {
  it('walks at normal speed in all directions, and stops when told', () => {
    const { w, u } = world();
    for (const o of [...w.units.values()]) if (o !== u) killUnit(w, o); // friends at the start would bump into us
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1]]) {
      place(u, (w.plaza.x + 0.5) * TILE, (w.plaza.y + 0.5) * TILE);
      const from = { x: u.x, y: u.y };
      steer(w, x, y);
      run(w, 0.5);
      steer(w, 0, 0);
      const d = { x: u.x - from.x, y: u.y - from.y };
      expect(Math.sign(Math.round(d.x))).toBe(x);
      expect(Math.sign(Math.round(d.y))).toBe(y);
      expect(Math.hypot(d.x, d.y)).toBeCloseTo(SURVIVOR.speed * 0.5, 0);
      const stop = { x: u.x, y: u.y };
      run(w, 0.5);
      expect(Math.hypot(u.x - stop.x, u.y - stop.y)).toBeLessThan(1);
    }
  });

  it('gets through every door even when slightly off centre, but never through the hedge', () => {
    for (let seed = 1; seed <= 4; seed++)
      for (const id of world(seed).w.groves.map((g) => g.id))
        for (const off of [-20, 0, 20]) {
          const { w, u } = world(seed);
          const g = w.groves[id];
          const d = out(g);
          const base = { x: (g.door.x + 0.5) * TILE, y: (g.door.y + 0.5) * TILE };
          place(u, base.x - d.x * TILE * 1.6 + (d.y ? off : 0), base.y - d.y * TILE * 1.6 + (d.x ? off : 0));
          steer(w, d.x, d.y);
          run(w, 1.2);
          expect(inside(g, u), `seed ${seed} room ${id} off ${off}`).toBe(false);
          // the opposite wall holds
          place(u, (g.cx + 0.5) * TILE, (g.cy + 0.5) * TILE);
          steer(w, -d.x, -d.y);
          run(w, 6);
          expect(inside(g, u), `seed ${seed} room ${id} back wall`).toBe(true);
        }
  });

  it('walking in takes the room', () => {
    const { w, u } = world();
    const g = w.groves[0];
    const d = out(g);
    place(u, (g.door.x + 0.5 + d.x * 2) * TILE, (g.door.y + 0.5 + d.y * 2) * TILE);
    steer(w, -d.x, -d.y);
    run(w, 2);
    expect(homeOf(w, 0)?.grove).toBe(g);
  });

  it('pacing the own room keeps the building jobs; leaving drops them', () => {
    const { w, u } = world();
    const g = w.groves[0];
    w.players[0].amber = 100; // enough for one tower: the second job waits for income
    place(u, (g.cx + 0.5) * TILE, (g.cy + 0.5) * TILE);
    stepWorld(w);
    for (const c of freeCells(w, g).slice(0, 2)) applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'build', btype: 'bolt', tx: c.x, ty: c.y }, queue: true });
    const d = out(g);
    steer(w, -d.x, -d.y);
    run(w, 1);
    expect(u.orders.filter((o) => o.type === 'build').length).toBe(1);
    expect([...w.buildings.values()].filter((b) => b.btype === 'bolt').length).toBe(1);
    place(u, (g.door.x + 0.5 + d.x * 2) * TILE, (g.door.y + 0.5 + d.y * 2) * TILE);
    steer(w, d.x, d.y);
    run(w, 0.2);
    expect(u.orders).toEqual([]);
  });

  it('replaces a walk order, cannot cross a gate as the hunter, and ends with death', () => {
    const { w, u } = world();
    applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'move', x: 100, y: 100 }, queue: false });
    steer(w, 1, 0);
    run(w, 0.2);
    expect(u.orders).toEqual([]);
    killUnit(w, u);
    expect(u.steer).toEqual({ x: 0, y: 0 });

    run(w, 36);
    const g = w.groves[1];
    const d = out(g);
    const h = w.units.get(w.players[w.hunterPlayerIds[0]].unitId)!;
    finishConstruction(w, placeBuilding(w, 1, 'gate', g.door.x, g.door.y));
    place(h, (g.door.x + 0.5 + d.x * 2) * TILE, (g.door.y + 0.5 + d.y * 2) * TILE);
    applyCommand(w, w.hunterPlayerIds[0], { t: 'steer', x: -d.x, y: -d.y });
    run(w, 2);
    expect(inside(g, h)).toBe(false);
  });
});

describe('held keys', () => {
  it('combine, cancel out and ignore letters when those mean something else', () => {
    const k = new SteerKeys();
    expect(k.press('KeyW', true)).toBe(true);
    expect(k.press('ArrowRight', true)).toBe(true);
    expect(k.direction()).toEqual({ x: 1, y: -1 });
    k.press('KeyA', true);
    expect(k.direction()).toEqual({ x: 0, y: -1 });
    k.release('KeyA');
    k.release('KeyW');
    expect(k.direction()).toEqual({ x: 1, y: 0 });
    k.clear();
    expect(k.press('KeyW', false)).toBe(false);
    expect(k.press('KeyQ', true)).toBe(false);
    expect(k.direction()).toEqual({ x: 0, y: 0 });
  });
});
