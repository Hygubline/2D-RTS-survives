import { describe, expect, it } from 'vitest';
import { BUILDINGS, TILE } from '../src/config/balance';
import { PHASES } from '../src/config/lategame';
import { applyCommand } from '../src/sim/commands';
import { anchorFor, homeOf, isFreeGrove, plannedTiles, sealCost, sealPlan, shelterSpot, suggestGrove } from '../src/sim/home';
import { stepWorld } from '../src/sim/step';
import type { World } from '../src/sim/types';
import { createWorld, finishConstruction, placeBuilding } from '../src/sim/world';
import { menuModel, resolveTap } from '../src/ui/tapModel';

const NONE: ReadonlySet<number> = new Set();
const fresh = (seed = 3): World => createWorld({ seed, humanControlled: true });

function settled(seed = 3) {
  const w = fresh(seed);
  const g = w.groves[0];
  const s = shelterSpot(w, g)!;
  finishConstruction(w, placeBuilding(w, 0, 'shelter', s.x, s.y));
  return { w, g, home: homeOf(w, 0)!, u: w.units.get(w.players[0].unitId)! };
}

/** Can this faction walk from a tile beside the shelter to the plaza? */
function reaches(w: World, sx: number, sy: number, f: 'survivor' | 'hunter'): boolean {
  const seen = new Set([w.grid.idx(sx, sy)]);
  const list = [[sx, sy]];
  for (const [x, y] of list)
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (seen.has(w.grid.idx(nx, ny)) || !w.grid.passable(nx, ny, f)) continue;
      seen.add(w.grid.idx(nx, ny));
      list.push([nx, ny]);
    }
  return seen.has(w.grid.idx(w.plaza.x, w.plaza.y));
}

describe('tap intent', () => {
  it('offers to settle a free clearing, and walks elsewhere', () => {
    const w = fresh();
    const g = w.groves[0];
    expect(resolveTap(w, 0, null, g.cx, g.cy)).toMatchObject({ do: 'menu', menu: { kind: 'settle' } });
    expect(resolveTap(w, 0, null, w.plaza.x, w.plaza.y)).toEqual({ do: 'move' });
  });

  it('does not offer a clearing another warden took', () => {
    const w = fresh();
    const g = w.groves[0];
    placeBuilding(w, 1, 'shelter', g.cx - 1, g.cy - 1);
    expect(isFreeGrove(w, g, 0)).toBe(false);
    expect(suggestGrove(w, 0, { x: g.cx * TILE, y: g.cy * TILE })).not.toBe(g);
    const t = g.interior.find((p) => w.grid.buildable(p.x, p.y))!;
    expect(resolveTap(w, 0, null, t.x, t.y)).toEqual({ do: 'move' });
  });

  it('opens build, gap and building menus at home', () => {
    const { w, g, home } = settled();
    const t = g.interior.find((p) => w.grid.buildable(p.x, p.y) && !g.gaps.includes(p))!;
    expect(resolveTap(w, 0, null, t.x, t.y)).toMatchObject({ menu: { kind: 'build' } });
    expect(resolveTap(w, 0, null, g.gaps[0].x, g.gaps[0].y)).toMatchObject({ menu: { kind: 'gap' } });
    expect(resolveTap(w, 0, home.shelter, 0, 0)).toMatchObject({ menu: { kind: 'building', id: home.shelter.id } });
  });

  it("helps on a teammate's damaged building", () => {
    const w = fresh();
    const b = placeBuilding(w, 1, 'wall', w.plaza.x, w.plaza.y);
    expect(resolveTap(w, 0, b, b.tx, b.ty)).toEqual({ do: 'help', targetId: b.id });
    finishConstruction(w, b);
    expect(resolveTap(w, 0, b, b.tx, b.ty)).toEqual({ do: 'inspect', id: b.id });
  });

  it('lets a homeless player settle in the open once every clearing is taken', () => {
    const w = fresh();
    for (const g of w.groves) g.claimedBy = 1;
    expect(resolveTap(w, 0, null, w.plaza.x, w.plaza.y)).toMatchObject({ menu: { kind: 'settle' } });
  });
});

describe('footprints', () => {
  it('always covers the tapped tile and stays off the doorway', () => {
    const { w, g, home } = settled();
    let placed = 0;
    for (const t of g.interior) {
      const a = anchorFor(w, home, 'harvester', t.x, t.y, NONE);
      if (!a) continue;
      placed++;
      expect(t.x - a.x).toBeGreaterThanOrEqual(0);
      expect(t.x - a.x).toBeLessThan(2);
      expect(t.y - a.y).toBeGreaterThanOrEqual(0);
      expect(t.y - a.y).toBeLessThan(2);
      for (let y = a.y; y < a.y + 2; y++) for (let x = a.x; x < a.x + 2; x++) expect(g.gaps.some((q) => q.x === x && q.y === y)).toBe(false);
    }
    expect(placed).toBeGreaterThan(10);
  });

  it('avoids tiles already queued for building', () => {
    const { w, g, home, u } = settled();
    const t = g.interior.find((p) => anchorFor(w, home, 'harvester', p.x, p.y, NONE))!;
    const a = anchorFor(w, home, 'harvester', t.x, t.y, NONE)!;
    u.orders = [{ type: 'build', btype: 'harvester', tx: a.x, ty: a.y }];
    expect(anchorFor(w, home, 'harvester', t.x, t.y, plannedTiles(w, u))).toBeNull();
  });
});

describe('one-tap seal', () => {
  it('closes every clearing on many maps and leaves the warden a working door', () => {
    for (let seed = 1; seed <= 12; seed++)
      for (const g of fresh(seed).groves.map((o) => o.id)) {
        const w = fresh(seed);
        for (const p of w.players) p.isAI = false;
        w.players[0].amber = 1000;
        const grove = w.groves[g];
        const s = shelterSpot(w, grove)!;
        finishConstruction(w, placeBuilding(w, 0, 'shelter', s.x, s.y));
        const u = w.units.get(w.players[0].unitId)!;
        u.x = u.px = (grove.cx + 0.5) * TILE;
        u.y = u.py = (grove.cy + 2.5) * TILE;
        const plan = sealPlan(w, homeOf(w, 0)!, u, NONE);
        expect(plan.length).toBe(grove.gaps.length);
        expect(sealCost(plan)).toBe(plan.reduce((n, p) => n + BUILDINGS[p.btype].levels[0].cost, 0));
        plan.forEach((p, i) => applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'build', btype: p.btype, tx: p.x, ty: p.y }, queue: i > 0 }));
        for (let i = 0; i < 20 * 34 && u.orders.length; i++) stepWorld(w);
        const where = `seed ${seed} clearing ${g}`;
        expect(grove.gaps.filter((q) => !w.grid.occ[w.grid.idx(q.x, q.y)]), where).toEqual([]);
        const blocked = (f: 'survivor' | 'hunter') => reaches(w, s.x + 1, s.y + 3, f);
        expect(blocked('survivor'), `${where}: warden can leave`).toBe(true);
        expect(blocked('hunter'), `${where}: hunter is kept out`).toBe(false);
      }
  });

  it('is really carried out by the warden and then has nothing left to do', () => {
    const { w, g, home, u } = settled();
    w.players[0].amber = 1000;
    u.x = u.px = (g.cx + 0.5) * TILE;
    u.y = u.py = (g.cy + 2.5) * TILE;
    for (const [i, s] of sealPlan(w, home, u, NONE).entries())
      applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'build', btype: s.btype, tx: s.x, ty: s.y }, queue: i > 0 });
    expect(sealPlan(w, home, u, plannedTiles(w, u))).toEqual([]);
    for (let i = 0; i < 20 * 60 && u.orders.length; i++) stepWorld(w);
    expect(g.gaps.every((t) => w.grid.occ[w.grid.idx(t.x, t.y)] > 0)).toBe(true);
    expect(sealPlan(w, home, u, NONE)).toEqual([]);
  });
});

describe('menus', () => {
  const labels = (w: World, m: Parameters<typeof menuModel>[2]) => menuModel(w, 0, m)!.entries.map((e) => e.action);

  it('hides the altar until it is announced and marks unaffordable buildings', () => {
    const { w, g } = settled();
    const t = g.interior.find((p) => w.grid.buildable(p.x, p.y))!;
    const m = { kind: 'build', tx: t.x, ty: t.y } as const;
    expect(labels(w, m)).not.toContain('build:altar');
    w.players[0].amber = 0;
    expect(menuModel(w, 0, m)!.entries.find((e) => e.action === 'build:harvester')).toMatchObject({ enabled: false, reason: '琥珀不足' });
    w.players[0].labLevel = 3;
    expect(labels(w, m)).not.toContain('build:altar');
    w.time = PHASES.altarWarnAt;
    expect(labels(w, m)).toContain('build:altar');
  });

  it('starts short and grows with the lab', () => {
    const { w, g } = settled();
    const t = g.interior.find((p) => w.grid.buildable(p.x, p.y))!;
    const m = { kind: 'build', tx: t.x, ty: t.y } as const;
    expect(labels(w, m)).toEqual(['build:harvester', 'build:bolt', 'build:lab', 'build:repair']);
    w.players[0].labLevel = 1;
    expect(labels(w, m)).toContain('build:frost');
  });

  it('offers upgrade-all for equal buildings and repair only when damaged', () => {
    const { w, g } = settled();
    const walls = g.gaps.slice(0, 3).map((t) => placeBuilding(w, 0, 'wall', t.x, t.y));
    walls.forEach((b) => finishConstruction(w, b));
    const m = { kind: 'building', id: walls[0].id } as const;
    expect(labels(w, m)).toContain('tap:upgradeAll');
    expect(labels(w, m)).not.toContain('repairSel');
    walls[0].hp = walls[1].hp = 10;
    expect(labels(w, m)).toEqual(expect.arrayContaining(['repairSel', 'tap:repairAll']));
  });

  it('never reuses a hotkey inside one menu', () => {
    const { w, g } = settled();
    const b = placeBuilding(w, 0, 'barracks', g.cx + 1, g.cy + 1);
    finishConstruction(w, b);
    b.hp = 10;
    for (const m of [{ kind: 'building', id: b.id }, { kind: 'gap', tx: g.gaps[0].x, ty: g.gaps[0].y }] as const) {
      const keys = menuModel(w, 0, m)!.entries.map((e) => e.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('closes when its building is gone', () => {
    expect(menuModel(fresh(), 0, { kind: 'building', id: 999 })).toBeNull();
  });
});
