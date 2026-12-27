import { describe, expect, it } from 'vitest';
import { TILE } from '../src/config/balance';
import { ROOM_PLANS } from '../src/config/rooms';
import { applyCommand } from '../src/sim/commands';
import { anchorFor, cellAt, freeCells, homeOf, inRoom, roomCapacity, shelterSpot } from '../src/sim/home';
import { generateMap } from '../src/sim/mapgen';
import { stepWorld } from '../src/sim/step';
import type { World } from '../src/sim/types';
import { createWorld, finishConstruction, placeBuilding } from '../src/sim/world';
import { menuModel, resolveTap } from '../src/ui/tapModel';

const NONE: ReadonlySet<number> = new Set();

function settled(seed = 3, room = 0) {
  const w = createWorld({ seed, humanControlled: true });
  for (const p of w.players) p.isAI = false;
  const g = w.groves[room];
  const s = shelterSpot(w, g)!;
  finishConstruction(w, placeBuilding(w, 0, 'shelter', s.x, s.y));
  const u = w.units.get(w.players[0].unitId)!;
  w.players[0].amber = 5000;
  return { w, g, u, home: homeOf(w, 0)! };
}

const enter = (u: { x: number; y: number; px: number; py: number }, g: { cx: number; cy: number }): void => {
  u.x = u.px = (g.cx + 0.5) * TILE;
  u.y = u.py = (g.cy + 0.5) * TILE;
};

const run = (w: World, seconds: number): void => {
  for (let i = 0; i < seconds * 20; i++) stepWorld(w);
};

describe('rooms', () => {
  it('every map has all rooms, with clearly different numbers of cells', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const m = generateMap(seed);
      expect(m.groves.length, `seed ${seed}`).toBe(ROOM_PLANS.length);
      const sizes = m.groves.map(roomCapacity);
      expect(new Set(sizes).size).toBeGreaterThanOrEqual(6);
      expect(Math.max(...sizes)).toBeGreaterThanOrEqual(Math.min(...sizes) * 2);
    }
  });

  it('cells tile the floor without overlapping each other, the aisle or a door', () => {
    for (const g of generateMap(7).groves) {
      const seen = new Set<string>();
      for (const c of g.cells)
        for (const [x, y] of [[c.x, c.y], [c.x + 1, c.y], [c.x, c.y + 1], [c.x + 1, c.y + 1]]) {
          expect(seen.has(`${x},${y}`)).toBe(false);
          seen.add(`${x},${y}`);
          expect(inRoom(g, x, y)).toBe(true);
        }
      expect(cellAt(g, g.cx, g.cy)).toBeNull();
      expect(g.gaps.every((t) => !inRoom(g, t.x, t.y) && inRoom(g, t.x, t.y, 1))).toBe(true);
    }
  });

  it('the shelter leaves exactly the promised number of cells in every room', () => {
    for (let i = 0; i < ROOM_PLANS.length; i++) {
      const { w, g } = settled(4, i);
      expect(freeCells(w, g).length).toBe(roomCapacity(g));
    }
  });

  it('is fair to walk in: every room is reachable from the plaza', () => {
    for (let seed = 1; seed <= 6; seed++)
      for (let i = 0; i < ROOM_PLANS.length; i++) {
        const w = createWorld({ seed, humanControlled: true });
        for (const p of w.players) p.isAI = false;
        const g = w.groves[i];
        const u = w.units.get(w.players[0].unitId)!;
        applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'move', x: (g.cx + 0.5) * TILE, y: (g.cy + 0.5) * TILE }, queue: false });
        run(w, 30);
        expect(inRoom(g, Math.floor(u.x / TILE), Math.floor(u.y / TILE)), `seed ${seed} room ${i}`).toBe(true);
      }
  });
});

describe('building from home', () => {
  it('fills the whole room without taking a step', () => {
    const { w, g, u } = settled();
    enter(u, g);
    for (const c of freeCells(w, g)) applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'build', btype: 'bolt', tx: c.x, ty: c.y }, queue: true });
    const from = { x: u.x, y: u.y };
    run(w, 34); // before the hunters arrive
    expect([...w.buildings.values()].filter((b) => b.btype === 'bolt' && !b.constructing).length).toBeGreaterThanOrEqual(5);
    expect(Math.hypot(u.x - from.x, u.y - from.y)).toBeLessThan(2);
  });

  it('a warden outside has to come home first', () => {
    const { w, g, u } = settled();
    const c = freeCells(w, g)[0];
    applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'build', btype: 'bolt', tx: c.x, ty: c.y }, queue: false });
    run(w, 1);
    expect([...w.buildings.values()].some((b) => b.btype === 'bolt')).toBe(false);
    run(w, 33);
    expect([...w.buildings.values()].some((b) => b.btype === 'bolt')).toBe(true);
    expect(inRoom(g, Math.floor(u.x / TILE), Math.floor(u.y / TILE))).toBe(true);
  });
});

describe('cells and taps', () => {
  it('any tap inside a cell means that cell, and shows what is left', () => {
    const { w, g } = settled();
    const c = freeCells(w, g)[0];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) expect(resolveTap(w, 0, null, c.x + dx, c.y + dy)).toEqual({ do: 'menu', menu: { kind: 'build', tx: c.x, ty: c.y } });
    expect(menuModel(w, 0, { kind: 'build', tx: c.x, ty: c.y })!.status).toBe(`还剩 ${roomCapacity(g)} 格`);
  });

  it('big buildings take a free block of four or nothing', () => {
    const { w, g, home } = settled();
    const free = freeCells(w, g);
    const c = free.find((q) => anchorFor(w, home, 'barracks', q.x, q.y, NONE))!;
    const a = anchorFor(w, home, 'barracks', c.x, c.y, NONE)!;
    finishConstruction(w, placeBuilding(w, 0, 'barracks', a.x, a.y));
    expect(freeCells(w, g).length).toBe(free.length - 4);
    for (const q of freeCells(w, g).slice(0, -1)) placeBuilding(w, 0, 'bolt', q.x, q.y);
    const last = freeCells(w, g)[0];
    expect(anchorFor(w, home, 'altar', last.x, last.y, NONE)).toBeNull();
    expect(anchorFor(w, home, 'bolt', last.x, last.y, NONE)).toEqual(last);
  });

  it('a tap outside asks before sending the warden out; the aisle just walks', () => {
    const { w, g } = settled();
    expect(resolveTap(w, 0, null, w.plaza.x, w.plaza.y)).toMatchObject({ do: 'menu', menu: { kind: 'outside' } });
    expect(resolveTap(w, 0, null, g.cx, g.cy)).toEqual({ do: 'move' });
  });
});
