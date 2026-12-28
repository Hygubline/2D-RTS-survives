import { describe, expect, it } from 'vitest';
import { BUILDINGS, TILE } from '../src/config/balance';
import { BLESS, BLESS_ODDS, BLESSING_IDS, BLESSINGS, blessMod, type BlessingId } from '../src/config/blessings';
import { sanitizeCommand } from '../src/net/validate';
import { worldHash } from '../src/net/hash';
import { bestCard, dealCards, takeBlessing } from '../src/sim/blessings';
import { openBox } from '../src/sim/blindbox';
import { issueCommand } from '../src/sim/commands';
import { stepWorld } from '../src/sim/step';
import type { World } from '../src/sim/types';
import { buildCost, createWorld, damageEntity, placeBuilding, playerIncome, unitStats } from '../src/sim/world';
import { ICONS } from '../src/ui/icons';

function quiet(seed = 3): World {
  const w = createWorld({ seed, humanControlled: true });
  for (const p of w.players) p.isAI = false;
  return w;
}
const offer = (w: World, ...cards: BlessingId[]): void => {
  w.players[0].offer = { cards, since: w.time, until: w.time + BLESS.wait };
};
function give(w: World, id: BlessingId): void {
  offer(w, id);
  takeBlessing(w, w.players[0], id);
}
const spot = (w: World, i = 0) => w.groves[0].cells[i];

describe('blessing cards', () => {
  it('every card does something, has an icon, and the odds add up', () => {
    for (const id of BLESSING_IDS) {
      expect(!!BLESSINGS[id].mod !== !!BLESSINGS[id].once).toBe(true);
      expect(ICONS[BLESSINGS[id].icon]).toBeTruthy();
    }
    expect(Object.values(BLESS_ODDS).reduce((s, o) => s + o.chance, 0)).toBe(100);
    for (let i = 1; i < BLESS.times.length; i++) expect(BLESS.times[i] - BLESS.times[i - 1]).toBeGreaterThan(BLESS.wait);
  });

  it('deals three different cards, never one already held or one that would do nothing', () => {
    const w = quiet();
    const p = w.players[0];
    p.amber = 0;
    p.blessings = ['swift', 'crit', 'twin'];
    const seen = new Set<BlessingId>();
    for (let i = 0; i < 300; i++) {
      dealCards(w, p);
      expect(new Set(p.offer!.cards).size).toBe(3);
      p.offer!.cards.forEach((c) => seen.add(c));
    }
    for (const id of ['swift', 'crit', 'twin', 'coin', 'leap'] as const) expect(seen.has(id)).toBe(false);
    expect(seen.size).toBe(BLESSING_IDS.length - 5);
  });

  it('deals on time to every warden; the choice is a command; late choosers get the best card', () => {
    const w = quiet();
    w.time = BLESS.times[0];
    stepWorld(w);
    expect(w.players.map((p) => !!p.offer)).toEqual(w.players.map((p) => p.faction === 'survivor'));
    for (const id of w.hunterPlayerIds) expect(w.players[id].hunter!.totalSoulfire).toBeGreaterThanOrEqual(BLESS.packSoulfire);
    const [a, b] = w.players;
    const other = BLESSING_IDS.find((id) => !a.offer!.cards.includes(id))!;
    issueCommand(w, 0, { t: 'bless', id: other });
    stepWorld(w);
    expect(a.offer).not.toBeNull(); // not on the table
    issueCommand(w, 0, { t: 'bless', id: a.offer!.cards[1] });
    stepWorld(w);
    expect(a.offer).toBeNull();
    const cards = b.offer!.cards;
    w.events = [];
    w.time = b.offer!.until;
    stepWorld(w);
    expect(b.offer).toBeNull();
    expect(w.events.some((e) => e.e === 'blessed' && e.player === 1 && e.id === bestCard(cards))).toBe(true);
    for (let i = 0; i < 40; i++) stepWorld(w);
    expect(a.offer).toBeNull(); // dealt once per round
  });

  it('computer wardens choose for themselves, soon', () => {
    const w = createWorld({ seed: 5, humanControlled: false });
    w.time = BLESS.times[0];
    for (let i = 0; i < (BLESS.aiDelay + 2) * 20; i++) stepWorld(w);
    for (const p of w.players) expect(p.offer).toBeNull();
  });

  it('two clients that play the same commands agree', () => {
    const run = (): number => {
      const w = quiet(9);
      w.time = BLESS.times[0];
      stepWorld(w);
      issueCommand(w, 0, { t: 'bless', id: w.players[0].offer!.cards[2] });
      for (let i = 0; i < 100; i++) stepWorld(w);
      return worldHash(w);
    };
    expect(run()).toBe(run());
  });

  it('malformed choices never get through the network', () => {
    expect(sanitizeCommand({ t: 'bless', id: 'crit', x: 1 })).toEqual({ t: 'bless', id: 'crit' });
    for (const id of ['nope', 'toString', 3, undefined]) expect(sanitizeCommand({ t: 'bless', id })).toBeNull();
  });
});

describe('what blessings do', () => {
  it('income, speed and protection', () => {
    const w = quiet();
    placeBuilding(w, 0, 'harvester', spot(w).x, spot(w).y);
    const u = w.units.get(w.players[0].unitId)!;
    const [inc, speed] = [playerIncome(w, 0), unitStats(w, u).speed];
    give(w, 'river');
    give(w, 'steps');
    expect(playerIncome(w, 0)).toBeCloseTo(inc * 1.3);
    expect(unitStats(w, u).speed).toBeCloseTo(speed * 1.1);
    const before = w.players[0].amber;
    stepWorld(w);
    expect(w.players[0].amber - before).toBeCloseTo((inc * 1.3) / 20);
    const wall = placeBuilding(w, 0, 'wall', spot(w, 1).x, spot(w, 1).y);
    const plain = damageEntity(w, wall, 10, null, 'melee');
    give(w, 'bark');
    expect(damageEntity(w, wall, 10, null, 'melee')).toBeCloseTo(plain * 0.85);
  });

  it('towers shoot faster, harder, farther and sometimes critically', () => {
    const shots = (ids: BlessingId[], tiles: number): { n: number; dmg: number[] } => {
      const w = quiet();
      ids.forEach((id) => give(w, id));
      const b = placeBuilding(w, 0, 'bolt', spot(w).x, spot(w).y);
      w.time = 60;
      stepWorld(w); // the pack wakes
      const h = w.units.get(w.players[w.hunterPlayerIds[0]].unitId)!;
      const dmg = new Map<number, number>();
      for (let i = 0; i < 600; i++) {
        h.x = (b.tx + 1 + tiles) * TILE;
        h.y = (b.ty + 1) * TILE;
        h.hp = 1e6;
        stepWorld(w);
        for (const p of w.projectiles) dmg.set(p.id, p.dmg);
      }
      return { n: dmg.size, dmg: [...dmg.values()] };
    };
    const base = shots([], 3);
    expect(shots(['twin'], 3).n).toBeGreaterThan(base.n * 1.2);
    expect(shots(['sharp'], 3).dmg[0]).toBeCloseTo(base.dmg[0] * 1.12);
    const crits = shots(['crit'], 3).dmg.filter((d) => d > base.dmg[0] * 2.9).length / base.n;
    expect(crits).toBeGreaterThan(0);
    expect(crits).toBeLessThan(0.35);
    const edge = BUILDINGS.bolt.levels[0].range! + 1.3;
    expect(shots([], edge).n).toBe(0);
    expect(shots(['far'], edge).n).toBeGreaterThan(0);
  });

  it('moss heals, a leap raises, an ember is one more life, the caravan pays', () => {
    const w = quiet();
    const p = w.players[0];
    const b = placeBuilding(w, 0, 'bolt', spot(w).x, spot(w).y);
    give(w, 'moss');
    b.hp = 1;
    stepWorld(w);
    expect(b.hp).toBeCloseTo(1 + (b.maxHp * blessMod(['moss'], 'moss')) / 20);
    give(w, 'leap');
    expect(b.level).toBe(BLESS.leapLevels);
    const lives = p.lives;
    give(w, 'ember');
    expect(p.lives).toBe(lives + 1);
    const amber = p.amber;
    give(w, 'purse');
    expect(p.amber).toBeGreaterThanOrEqual(amber + BLESS.purseBase);
  });

  it('the coin doubles the purse or halves it, about evenly', () => {
    const w = quiet();
    const p = w.players[0];
    let won = 0;
    for (let i = 0; i < 400; i++) {
      p.amber = 200;
      give(w, 'coin');
      expect([100, 400]).toContain(p.amber);
      if (p.amber === 400) won++;
    }
    expect(won).toBeGreaterThan(150);
    expect(won).toBeLessThan(250);
  });

  it('a clover box is free, does not raise the price and is never plain', () => {
    for (let seed = 1; seed < 40; seed++) {
      const w = quiet(seed);
      const p = w.players[0];
      const price = buildCost(w, p, 'mystery');
      give(w, 'clover');
      expect(buildCost(w, p, 'mystery')).toBe(0);
      w.events = [];
      openBox(w, p, spot(w).x, spot(w).y, 0);
      const box = w.events.find((e) => e.e === 'box');
      expect(box?.e === 'box' && ['rare', 'epic', 'legend'].includes(box.rarity)).toBe(true);
      expect([p.freeBoxes, p.luckyBoxes, buildCost(w, p, 'mystery')]).toEqual([0, 0, price]);
    }
  });
});
