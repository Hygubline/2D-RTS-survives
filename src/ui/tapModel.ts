/**
 * What a tap means and what its menu offers. Pure functions of the world (no DOM), so the
 * simple controls can be unit-tested. Menus reuse the command card's buttons and rules.
 */
import { BUILDINGS, type BuildingType, type LevelDef } from '../config/balance';
import { BLESS, blessMod } from '../config/blessings';
import { BOX_ODDS } from '../config/blindbox';
import { PERKS, perkAt, PHASES } from '../config/lategame';
import { levelName, TOP_LEVEL } from '../config/levels';
import { CELL } from '../config/rooms';
import { anchorFor, bodyOf, cellAt, freeCells, homeOf, inHome, isCellFree, isDoor, nearDoor, plannedTiles } from '../sim/home';
import { isArmy, type Building, type Entity, type Player, type World } from '../sim/types';
import { upgradePlan } from '../sim/commands';
import { countBuildings } from '../sim/world';
import { cardFor, GRID_KEYS, type CardButton } from './commands';
import { ICONS } from './icons';

export type MenuState =
  | { kind: 'build'; tx: number; ty: number }
  | { kind: 'outside'; tx: number; ty: number }
  | { kind: 'building'; id: number }
  | { kind: 'army'; id: number };

export type TapIntent =
  | { do: 'menu'; menu: MenuState }
  | { do: 'attack'; targetId: number }
  | { do: 'help'; targetId: number }
  | { do: 'inspect'; id: number }
  /** the open doorway of the own room: put the gate up */
  | { do: 'gate' }
  | { do: 'move' }
  | { do: 'none' };

/** Decide what a warden player's tap on a tile (or on the entity under it) should do. */
export function resolveTap(world: World, me: number, target: Entity | null, tx: number, ty: number): TapIntent {
  if (target?.kind === 'unit') {
    if (target.utype === 'hunter') return { do: 'attack', targetId: target.id };
    if (target.owner === me && isArmy(target.utype)) return { do: 'menu', menu: { kind: 'army', id: target.id } };
  }
  if (target?.kind === 'building') {
    if (target.owner === me) return { do: 'menu', menu: { kind: 'building', id: target.id } };
    return target.hp < target.maxHp ? { do: 'help', targetId: target.id } : { do: 'inspect', id: target.id };
  }
  const home = homeOf(world, me);
  if (home) {
    const g = home.grove;
    if (g && (isDoor(g, tx, ty) || nearDoor(g, tx, ty))) {
      const gate = world.buildings.get(world.grid.occ[world.grid.idx(g.door.x, g.door.y)]);
      if (!gate) return { do: 'gate' };
      if (gate.owner === me) return { do: 'menu', menu: { kind: 'building', id: gate.id } };
    }
    // once settled, home is where the game happens: leaving takes a second tap
    if (!inHome(home, tx, ty)) return world.grid.terrainPassable(tx, ty) ? { do: 'menu', menu: { kind: 'outside', tx, ty } } : { do: 'none' };
    if (!world.grid.buildable(tx, ty)) return { do: 'move' };
    if (!home.grove) return { do: 'menu', menu: { kind: 'build', tx, ty } };
    const cell = cellAt(home.grove, tx, ty);
    return cell && isCellFree(world, cell) ? { do: 'menu', menu: { kind: 'build', tx: cell.x, ty: cell.y } } : { do: 'move' };
  }
  // homeless: just walk; stepping into a free room is what takes it
  return { do: 'move' };
}

export interface StatChange {
  label: string;
  now: string;
  /** empty when the next level leaves it alone or there is none */
  next: string;
}

export interface MenuModel {
  title: string;
  /** one short changing line (progress, hp); updated without rebuilding the buttons */
  status: string;
  hp: { value: number; max: number } | null;
  /** the tapped building: drawn large beside its numbers */
  art?: { btype: BuildingType; level: number };
  stats?: StatChange[];
  note?: string;
  entries: CardButton[];
}

function button(key: string, icon: string, label: string, desc: string, action: string, extra: Partial<CardButton> = {}): CardButton {
  return { key, icon, label, desc, action, enabled: true, ...extra };
}

const walkEntry = (): CardButton => button('V', ICONS.striders, '走到这里', '让守夜人走过来（也可以直接右键）', 'tap:walk');

/** Order of the build menu: what a new player needs first comes first. */
const BUILD_MENU: BuildingType[] = ['harvester', 'bolt', 'mystery', 'lab', 'repair', 'frost', 'lance', 'barracks', 'altar'];
/** what it is for, in a few characters */
const HINT: Partial<Record<BuildingType, string>> = {
  harvester: '每秒产琥珀',
  bolt: '射得快又稳',
  mystery: '随机开出建筑',
  lab: '解锁更高等级',
  repair: '自动修补墙门',
  frost: '减速和冻结',
  lance: '慢而重的一击',
  barracks: '招募士兵',
  altar: '召来黎明',
  wall: '挡住猎人',
  gate: '只放自己人',
};
/** walls only make sense around a home that has no room */
const OPEN_MENU: BuildingType[] = [...BUILD_MENU, 'wall', 'gate'];

function buildEntries(world: World, me: number, tx: number, ty: number, types: BuildingType[]): CardButton[] {
  const u = bodyOf(world, world.players[me]);
  if (!u) return [];
  const home = homeOf(world, me);
  const planned = plannedTiles(world, u);
  const card = cardFor(world, me, [u], 'normal');
  return types.flatMap((bt) => {
    if (bt === 'altar' && world.time < PHASES.altarWarnAt) return [];
    // keep the menu short: nothing still locked behind the lab, nothing already at its limit
    const def = BUILDINGS[bt];
    if ((def.levels[0].reqLab ?? 0) > world.players[me].labLevel) return [];
    if (def.maxCount !== undefined && countBuildings(world, me, bt) >= def.maxCount) return [];
    const c = card.find((e) => e?.action === `build:${bt}`);
    if (!c) return [];
    const blocked = c.enabled && !anchorFor(world, home, bt, tx, ty, planned);
    const shown = { ...c, hint: HINT[bt] };
    return [blocked ? { ...shown, enabled: false, reason: def.size > CELL ? '要四个连在一起的空格' : '这一格已经安排了' } : shown];
  });
}

function sameKind(world: World, b: Building): Building[] {
  return [...world.buildings.values()].filter((o) => o.owner === b.owner && o.btype === b.btype);
}

/** Own buildings of this kind that can still grow, lowest first: "upgrade all" evens them out. */
export function upgradeGroup(world: World, b: Building): Building[] {
  const lab = world.players[b.owner].labLevel;
  const next = (o: Building): LevelDef | undefined => BUILDINGS[o.btype].levels[o.level + 1];
  return sameKind(world, b)
    .filter((o) => next(o) && (next(o)!.reqLab ?? 0) <= lab)
    .sort((x, y) => x.level - y.level || x.id - y.id);
}

export function damagedOwn(world: World, me: number): Building[] {
  return [...world.buildings.values()].filter((b) => b.owner === me && b.hp < b.maxHp);
}

export const armyIds = (world: World, me: number): number[] =>
  [...world.units.values()].filter((u) => u.alive && u.owner === me && isArmy(u.utype)).map((u) => u.id);

const armyEntries = (n: number): CardButton[] => [
  button('Z', ICONS.attack, '全军出击', `${n} 名士兵一起去找噬林魔`, 'tap:armyAttack', { enabled: n > 0, reason: '还没有士兵' }),
  button('X', ICONS.shelter, '全军回家', '所有士兵撤回庇护所旁', 'tap:armyRecall', { enabled: n > 0, reason: '还没有士兵' }),
];

/** The odds are open: a gamble, not a trick. */
const BOX_NOTE = `盲匣：${BOX_ODDS.map((o) => `${o.name} ${o.chance}%`).join(' ')}`;

/** What one more level changes (blessings included), for the "now → next" line of the menu. */
function statChanges(b: Building, held: Player['blessings']): StatChange[] {
  const lv = BUILDINGS[b.btype].levels;
  const now = lv[b.level];
  const next = lv[b.level + 1];
  const row = (label: string, v: (l: LevelDef) => number | undefined): StatChange[] => {
    const a = v(now);
    if (a === undefined) return [];
    const to = next && v(next);
    return [{ label, now: fmt(a), next: to === undefined || fmt(to) === fmt(a) ? '' : fmt(to) }];
  };
  const rich = 1 + blessMod(held, 'income');
  const fierce = (1 + blessMod(held, 'towerDmg')) * (1 + blessMod(held, 'towerRate')) * (1 + blessMod(held, 'crit') * (BLESS.critMult - 1));
  const main = [...row('收入/秒', (l) => l.income && l.income * rich), ...row('秒伤', (l) => (l.dmg ? (l.dmg / (l.cooldown ?? 1)) * fierce : undefined)), ...row('修复/秒', (l) => l.heal)];
  return [...main, ...row('耐久', (l) => l.hp)];
}

const fmt = (v: number): string => (v >= 10000 ? `${(v / 10000).toFixed(1)}万` : v < 20 && v % 1 ? v.toFixed(1) : String(Math.round(v)));

/** The perk it has, and how far away the next one is. */
function perkNote(b: Building): string {
  const ahead = Object.entries(PERKS[b.btype] ?? {}).find(([lv]) => Number(lv) > b.level);
  if (ahead) return `再升 ${Number(ahead[0]) - b.level} 级质变【${ahead[1]!.name}】${ahead[1]!.desc}`;
  const have = perkAt(b.btype, b.level);
  return have ? `【${have.name}】${have.desc}` : '';
}

function upgradeEntries(world: World, me: number, b: Building, one: CardButton): CardButton[] {
  const p = world.players[me];
  const out: CardButton[] = [{ ...one, label: one.label.replace('升级为 ', '升级 · ') }];
  const run = upgradePlan(p, b, TOP_LEVEL);
  // always there, so the buttons never move under the finger while amber ticks up
  if (one.label !== '升级' && BUILDINGS[b.btype].levels.length > b.level + 2)
    out.push(button('W', ICONS.upgrade, run.steps > 1 ? `连升 ${run.steps} 级` : '连升', '把现有的琥珀都升在这一座上', 'tap:upgradeMax', { cost: run.steps > 1 ? run.cost : undefined, enabled: run.steps > 1, reason: run.steps > 1 ? undefined : '琥珀只够升一级' }));
  const group = upgradeGroup(world, b);
  if (group.length > 1) {
    const lowest = BUILDINGS[b.btype].levels[group[0].level + 1].cost;
    const cost = group.reduce((s, o) => s + BUILDINGS[b.btype].levels[o.level + 1].cost, 0);
    out.push(button('A', ICONS.upgrade, `${group.length} 座各升一级`, '每座升一级，低的先升；琥珀不够就升到用完为止', 'tap:upgradeAll', { cost, enabled: p.amber >= lowest, reason: p.amber >= lowest ? undefined : '琥珀不足' }));
  }
  return out;
}

function buildingModel(world: World, me: number, b: Building): MenuModel {
  const def = BUILDINGS[b.btype];
  const card = cardFor(world, me, [b], 'normal').filter((c): c is CardButton => !!c);
  const entries: CardButton[] = [];
  for (const c of card) {
    if (c.action === 'upgrade') entries.push(...upgradeEntries(world, me, b, c));
    else if (c.action === 'repairSel') {
      if (!c.enabled) continue;
      entries.push(c);
      const hurt = damagedOwn(world, me).length;
      if (hurt > 1) entries.push(button('S', ICONS.repairCmd, `全部修理 ×${hurt}`, '依次修好所有受损的建筑', 'tap:repairAll'));
    } else entries.push(c);
  }
  // training buttons use A and S on the command card; keep every key in a menu unique
  if (b.btype === 'barracks') entries.push(...armyEntries(armyIds(world, me).length));
  const top = def.levels.length > 1 && !def.levels[b.level + 1];
  const status = b.train?.queue.length ? `训练中，还有 ${b.train.queue.length} 名` : top ? '已满级' : '';
  return {
    title: `${levelName(b.btype, b.level) || def.name} <small>${levelName(b.btype, b.level) ? `${def.name} · ` : ''}Lv${b.level + 1}${def.levels.length > 1 ? `/${def.levels.length}` : ''}</small>`,
    status,
    hp: { value: b.hp, max: b.maxHp },
    art: { btype: b.btype, level: b.level },
    stats: statChanges(b, world.players[me].blessings),
    note: perkNote(b),
    entries: uniqueKeys(entries),
  };
}

function uniqueKeys(entries: CardButton[]): CardButton[] {
  const used = new Set<string>();
  return entries.map((e) => {
    const key = used.has(e.key) ? (GRID_KEYS.find((k) => !used.has(k) && !entries.some((o) => o.key === k)) ?? e.key) : e.key;
    used.add(key);
    return key === e.key ? e : { ...e, key };
  });
}

/** Current contents of an open menu, or null when it no longer makes sense and should close. */
export function menuModel(world: World, me: number, m: MenuState): MenuModel | null {
  if (m.kind === 'building') {
    const b = world.buildings.get(m.id);
    return b && b.owner === me ? buildingModel(world, me, b) : null;
  }
  if (m.kind === 'army') {
    const u = world.units.get(m.id);
    if (!u?.alive) return null;
    const n = armyIds(world, me).length;
    return { title: `军团 <small>${n} 名</small>`, status: '', hp: null, entries: armyEntries(n) };
  }
  if (!bodyOf(world, world.players[me])) return null;
  if (m.kind === 'outside') return { title: '屋外', status: '出门就没有墙护着了', hp: null, entries: [walkEntry()] };
  if (!world.grid.buildable(m.tx, m.ty)) return null; // something was built here meanwhile
  const room = homeOf(world, me)?.grove;
  if (room) return { title: '建造', status: `还剩 ${freeCells(world, room).length} 格`, hp: null, note: BOX_NOTE, entries: buildEntries(world, me, m.tx, m.ty, BUILD_MENU) };
  return { title: '建造', status: '', hp: null, entries: [...buildEntries(world, me, m.tx, m.ty, OPEN_MENU), walkEntry()] };
}
