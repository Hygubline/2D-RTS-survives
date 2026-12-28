import { describe, expect, it } from 'vitest';
import { BUILDINGS, investedValue, SURVIVOR, TILE } from '../src/config/balance';
import { BOX, BOX_ODDS, boxOdds, boxPrice, comebackWorth, levelWorth } from '../src/config/blindbox';
import { PERKS } from '../src/config/lategame';
import { LEVEL_NAMES, lookOf, MILESTONES, TOP_LEVEL } from '../src/config/levels';
import { sanitizeCommand } from '../src/net/validate';
import { openBox } from '../src/sim/blindbox';
import { applyCommand, upgradePlan } from '../src/sim/commands';
import { freeCells, homeOf } from '../src/sim/home';
import { stepWorld } from '../src/sim/step';
import type { World } from '../src/sim/types';
import { buildCost, canPlace, createWorld, damageEntity, destroyBuilding, paidValue, placeBuilding } from '../src/sim/world';

const LADDERS = ['harvester', 'wall', 'gate', 'bolt', 'frost', 'lance'] as const;

function settled(seed = 3): World {
  const w = createWorld({ seed, humanControlled: true });
  for (const p of w.players) p.isAI = false;
  const g = w.groves[0];
  const u = w.units.get(w.players[0].unitId)!;
  u.x = u.px = (g.cx + 0.5) * TILE;
  u.y = u.py = (g.cy + 0.5) * TILE;
  stepWorld(w);
  return w;
}

describe('twenty levels', () => {
  it('every step costs something, is stronger, has its own name and its own look', () => {
    for (const t of LADDERS) {
      const lv = BUILDINGS[t].levels;
      expect(lv.length).toBe(TOP_LEVEL);
      expect(new Set(LEVEL_NAMES[t]).size).toBe(TOP_LEVEL);
      expect(new Set(lv.map((_, i) => JSON.stringify(lookOf(t, i)))).size).toBe(TOP_LEVEL);
      for (let i = 1; i < lv.length; i++) {
        expect(lv[i].cost).toBeGreaterThan(0);
        expect(lv[i].hp).toBeGreaterThan(lv[i - 1].hp);
        expect(lv[i].dmg ?? i).toBeGreaterThan(lv[i - 1].dmg ?? i - 1);
        expect(lv[i].reqLab ?? 0).toBeGreaterThanOrEqual(lv[i - 1].reqLab ?? 0);
      }
    }
  });

  it('towers, walls and gates change their nature every five levels', () => {
    for (const t of LADDERS.slice(1)) expect(Object.keys(PERKS[t]!).map(Number)).toEqual([...MILESTONES]);
  });

  it('upgrades several levels at once, as far as amber and library allow', () => {
    const w = settled();
    const p = w.players[0];
    const c = freeCells(w, w.groves[0])[0];
    const b = placeBuilding(w, 0, 'harvester', c.x, c.y);
    p.amber = 100000;
    expect(upgradePlan(p, b, TOP_LEVEL).steps).toBe(4); // Lv6 needs the library
    const cost = BUILDINGS.harvester.levels[1].cost + BUILDINGS.harvester.levels[2].cost;
    p.amber = cost + 10;
    expect(upgradePlan(p, b, TOP_LEVEL)).toEqual({ steps: 2, cost });
    applyCommand(w, 0, { t: 'upgrade', buildingIds: [b.id], steps: TOP_LEVEL });
    expect(b.level).toBe(2);
    expect(p.amber).toBe(10);
    expect(b.hp).toBe(BUILDINGS.harvester.levels[2].hp);
  });

  it('only accepts sane step counts from the network', () => {
    expect(sanitizeCommand({ t: 'upgrade', buildingIds: [1], steps: 20 })).toEqual({ t: 'upgrade', buildingIds: [1], steps: 20 });
    for (const steps of [0, -1, 1.5, 1e6, 'x']) expect(sanitizeCommand({ t: 'upgrade', buildingIds: [1], steps })).toBeNull();
  });
});

describe('instant building', () => {
  it('stands and works the moment it is ordered inside the own room', () => {
    const w = settled();
    w.players[0].amber = 500;
    const c = freeCells(w, w.groves[0])[0];
    applyCommand(w, 0, { t: 'order', unitIds: [w.players[0].unitId], order: { type: 'build', btype: 'bolt', tx: c.x, ty: c.y }, queue: false });
    stepWorld(w);
    expect(w.buildings.get(w.grid.occ[w.grid.idx(c.x, c.y)])).toMatchObject({ btype: 'bolt', hp: BUILDINGS.bolt.levels[0].hp });
  });

  it('a broken gate cannot be replaced at once', () => {
    const w = settled();
    const d = w.groves[0].door;
    const gate = placeBuilding(w, 0, 'gate', d.x, d.y);
    destroyBuilding(w, gate, w.hunterPlayerIds[0]);
    expect(canPlace(w, 'gate', d.x, d.y)).toBe(false);
    for (let i = 0; i <= SURVIVOR.doorRebuildDelay * 20; i++) stepWorld(w);
    expect(canPlace(w, 'gate', d.x, d.y)).toBe(true);
  });
});

describe('blind box', () => {
  it('has odds that add up, and climbs in price', () => {
    expect(BOX_ODDS.reduce((s, o) => s + o.chance, 0)).toBe(100);
    expect(boxPrice(0)).toBe(BOX.cost);
    for (let i = 1; i < 10; i++) expect(boxPrice(i)).toBeGreaterThan(boxPrice(i - 1));
  });

  it('through a build order: pays, counts and puts something random on the cell', () => {
    const w = settled();
    const p = w.players[0];
    p.amber = 1000;
    const c = freeCells(w, homeOf(w, 0)!.grove!)[0];
    applyCommand(w, 0, { t: 'order', unitIds: [p.unitId], order: { type: 'build', btype: 'mystery', tx: c.x, ty: c.y }, queue: false });
    w.events.length = 0;
    stepWorld(w);
    expect(p.boxesOpened).toBe(1);
    const e = w.events.find((x) => x.e === 'box');
    expect(e).toBeDefined();
    const b = w.buildings.get(w.grid.occ[w.grid.idx(c.x, c.y)]);
    expect(b?.btype ?? null).toBe(e!.e === 'box' ? e!.btype : 'x');
    expect([...w.buildings.values()].some((o) => o.btype === 'mystery')).toBe(false);
  });

  it('is worth its price on average, and can go both ways', () => {
    const seen = new Set<string>();
    let paid = 0;
    let got = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = settled(seed);
      const p = w.players[0];
      for (let n = 0; n < 40; n++) {
        const c = freeCells(w, w.groves[0])[0];
        const price = boxPrice(n % 10);
        p.amber = 0;
        openBox(w, p, c.x, c.y, price);
        paid += price;
        got += p.amber;
        const e = w.events.pop();
        const b = w.buildings.get(w.grid.occ[w.grid.idx(c.x, c.y)]);
        for (const x of w.events) if (x.e === 'box') seen.add(x.rarity);
        if (e?.e === 'box') seen.add(e.rarity);
        if (!b) continue;
        for (let i = 0; i <= b.level; i++) got += BUILDINGS[b.btype].levels[i].cost;
        expect(b.hp).toBe(BUILDINGS[b.btype].levels[b.level].hp);
        w.buildings.delete(b.id);
        w.grid.setOcc(b.tx, b.ty, b.size, 0, false);
        w.events.length = 0;
      }
    }
    expect(seen.size).toBe(BOX_ODDS.length);
    expect(got / paid).toBeGreaterThan(0.95);
    expect(got / paid).toBeLessThan(1.5);
  });

  it('has better odds the later it gets, and shows whole percents that add up', () => {
    const at = (t: number, id: string, comeback = false) => boxOdds(t, comeback).find((o) => o.id === id)!.chance;
    for (let t = 0; t <= 900; t += 15)
      for (const back of [false, true]) {
        const all = boxOdds(t, back);
        expect(all.reduce((s, o) => s + o.chance, 0)).toBe(100);
        expect(all.every((o) => Number.isInteger(o.chance) && o.chance >= 0)).toBe(true);
      }
    for (const id of ['rare', 'epic', 'legend']) expect(at(720, id)).toBeGreaterThan(at(360, id));
    for (const id of ['rare', 'epic', 'legend']) expect(at(360, id)).toBeGreaterThan(at(0, id));
    expect(at(720, 'empty')).toBeLessThan(at(0, 'empty'));
    expect(at(900, 'epic')).toBe(at(720, 'epic'));
    expect(at(0, 'empty', true)).toBe(0);
  });

  it('a death or a lost room brings a few cheap boxes that match the hour', () => {
    const w = settled();
    const p = w.players[0];
    p.boxesOpened = 9;
    destroyBuilding(w, homeOf(w, 0)!.shelter, w.hunterPlayerIds[0]);
    expect([p.comebackBoxes, buildCost(w, p, 'mystery')]).toEqual([BOX.comeback, BOX.cost]);

    const v = settled();
    const q = v.players[0];
    q.boxesOpened = 9;
    damageEntity(v, v.units.get(q.unitId)!, 1e6, null, 'melee');
    expect(q.lives).toBeGreaterThan(0);
    expect([q.comebackBoxes, buildCost(v, q, 'mystery')]).toEqual([BOX.comeback, BOX.cost]);

    v.time = 600;
    for (let n = 0; n < BOX.comeback; n++) {
      const c = freeCells(v, v.groves[0])[0];
      v.events.length = 0;
      openBox(v, q, c.x, c.y, BOX.cost);
      const b = v.buildings.get(v.grid.occ[v.grid.idx(c.x, c.y)])!;
      expect(b).toBeDefined();
      expect(b.level).toBeGreaterThanOrEqual(levelWorth(b.btype, comebackWorth(600) * 0.7));
    }
    expect(q.comebackBoxes).toBe(0);
  });

  it('cannot be turned into amber: demolishing pays back only what was paid', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = settled(seed);
      const p = w.players[0];
      w.time = 700;
      p.comebackBoxes = 1;
      const c = freeCells(w, w.groves[0])[0];
      openBox(w, p, c.x, c.y, 100);
      const b = w.buildings.get(w.grid.occ[w.grid.idx(c.x, c.y)])!;
      expect(paidValue(b)).toBeLessThanOrEqual(100);
      p.amber = 0;
      applyCommand(w, 0, { t: 'demolish', buildingIds: [b.id] });
      expect(p.amber).toBeLessThanOrEqual(100 * SURVIVOR.demolishRefund);
    }
  });

  it('turns worth into the highest level that fits', () => {
    expect(levelWorth('bolt', 0)).toBe(0);
    expect(levelWorth('bolt', investedValue('bolt', 2))).toBe(2);
    expect(levelWorth('bolt', 1e9)).toBe(TOP_LEVEL - 1);
  });
});
