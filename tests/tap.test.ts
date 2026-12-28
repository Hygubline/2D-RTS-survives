import { describe, expect, it } from 'vitest';
import { TILE } from '../src/config/balance';
import { PHASES } from '../src/config/lategame';
import { applyCommand } from '../src/sim/commands';
import { anchorFor, freeCells, homeOf, isFreeGrove, openDoor, plannedTiles, shelterSpot } from '../src/sim/home';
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
  it('just walks while homeless: into a free room, a taken one or the open', () => {
    const w = fresh();
    const [a, b] = w.groves;
    placeBuilding(w, 1, 'shelter', b.cx - 1, b.cy - 1);
    expect(isFreeGrove(w, a, 0)).toBe(true);
    expect(isFreeGrove(w, b, 0)).toBe(false);
    for (const p of [a.door, { x: a.cx, y: a.cy }, b.door, w.plaza]) expect(resolveTap(w, 0, null, p.x, p.y)).toEqual({ do: 'move' });
  });

  it('opens build and building menus at home, and builds the gate in one tap', () => {
    const { w, g, home } = settled();
    const t = freeCells(w, g)[0];
    expect(resolveTap(w, 0, null, t.x, t.y)).toMatchObject({ menu: { kind: 'build' } });
    expect(resolveTap(w, 0, null, g.door.x, g.door.y)).toEqual({ do: 'gate' });
    const gate = placeBuilding(w, 0, 'gate', g.door.x, g.door.y);
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => [g.door.x + x, g.door.y + y]).find(([x, y]) => x < g.x0 || x > g.x1 || y < g.y0 || y > g.y1)!;
    expect(resolveTap(w, 0, null, near[0], near[1])).toMatchObject({ menu: { kind: 'building', id: gate.id } });
    expect(resolveTap(w, 0, home.shelter, 0, 0)).toMatchObject({ menu: { kind: 'building', id: home.shelter.id } });
  });

  it("helps on a teammate's damaged building", () => {
    const w = fresh();
    const b = placeBuilding(w, 1, 'wall', w.plaza.x, w.plaza.y);
    b.hp = 10;
    expect(resolveTap(w, 0, b, b.tx, b.ty)).toEqual({ do: 'help', targetId: b.id });
    finishConstruction(w, b);
    expect(resolveTap(w, 0, b, b.tx, b.ty)).toEqual({ do: 'inspect', id: b.id });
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
      for (let y = a.y; y < a.y + 2; y++) for (let x = a.x; x < a.x + 2; x++) expect(g.door.x === x && g.door.y === y).toBe(false);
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

describe('one gate per room', () => {
  it('closes every room on many maps and still lets the warden out', () => {
    for (let seed = 1; seed <= 12; seed++)
      for (const id of fresh(seed).groves.map((o) => o.id)) {
        const w = fresh(seed);
        const g = w.groves[id];
        const s = shelterSpot(w, g)!;
        finishConstruction(w, placeBuilding(w, 0, 'shelter', s.x, s.y));
        const where = `seed ${seed} room ${id}`;
        expect(reaches(w, g.cx, g.cy, 'hunter'), `${where}: open at first`).toBe(true);
        placeBuilding(w, 0, 'gate', g.door.x, g.door.y);
        expect(reaches(w, g.cx, g.cy, 'survivor'), `${where}: warden can leave`).toBe(true);
        expect(reaches(w, g.cx, g.cy, 'hunter'), `${where}: hunter is kept out`).toBe(false);
      }
  });

  it('is really built by the warden, once', () => {
    const { w, g, home, u } = settled();
    u.x = u.px = (g.cx + 0.5) * TILE;
    u.y = u.py = (g.cy + 0.5) * TILE;
    const at = openDoor(w, home, NONE)!;
    expect(at).toEqual(g.door);
    applyCommand(w, 0, { t: 'order', unitIds: [u.id], order: { type: 'build', btype: 'gate', tx: at.x, ty: at.y }, queue: false });
    expect(openDoor(w, home, plannedTiles(w, u))).toBeNull();
    for (let i = 0; i < 20 * 20 && u.orders.length; i++) stepWorld(w);
    expect(w.buildings.get(w.grid.occ[w.grid.idx(g.door.x, g.door.y)])).toMatchObject({ btype: 'gate', level: 0 });
    expect(openDoor(w, home, NONE)).toBeNull();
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
    expect(labels(w, m)).toEqual(['build:harvester', 'build:bolt', 'build:mystery', 'build:lab', 'build:repair']);
    w.players[0].labLevel = 1;
    expect(labels(w, m)).toContain('build:frost');
  });

  it('offers upgrade-all for equal buildings and repair only when damaged', () => {
    const { w, g } = settled();
    const walls = freeCells(w, g).slice(0, 3).map((t) => placeBuilding(w, 0, 'bolt', t.x, t.y));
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
    for (const m of [{ kind: 'building', id: b.id }, { kind: 'build', tx: g.cells[0].x, ty: g.cells[0].y }] as const) {
      const keys = menuModel(w, 0, m)!.entries.map((e) => e.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('closes when its building is gone', () => {
    expect(menuModel(fresh(), 0, { kind: 'building', id: 999 })).toBeNull();
  });
});
