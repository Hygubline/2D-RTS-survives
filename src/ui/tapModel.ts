/**
 * What a tap means and what its menu offers. Pure functions of the world (no DOM), so the
 * simple controls can be unit-tested. Menus reuse the command card's buttons and rules.
 */
import { BUILDINGS, type BuildingType } from '../config/balance';
import { PHASES } from '../config/lategame';
import { CELL } from '../config/rooms';
import { anchorFor, bodyOf, cellAt, freeCells, groveAt, homeOf, inHome, isCellFree, isFreeGrove, isGap, plannedTiles, roomCapacity, sealCost, sealPlan, shelterSpot } from '../sim/home';
import { isArmy, type Building, type Entity, type Point, type World } from '../sim/types';
import { canPlace, checkBuild, checkUpgrade, countBuildings } from '../sim/world';
import { cardFor, GRID_KEYS, type CardButton } from './commands';
import { ICONS } from './icons';

export type MenuState =
  | { kind: 'settle'; tx: number; ty: number; spot: Point }
  | { kind: 'build'; tx: number; ty: number }
  | { kind: 'gap'; tx: number; ty: number }
  | { kind: 'outside'; tx: number; ty: number }
  | { kind: 'building'; id: number }
  | { kind: 'army'; id: number };

export type TapIntent =
  | { do: 'menu'; menu: MenuState }
  | { do: 'attack'; targetId: number }
  | { do: 'help'; targetId: number }
  | { do: 'inspect'; id: number }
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
    return target.constructing || target.hp < target.maxHp ? { do: 'help', targetId: target.id } : { do: 'inspect', id: target.id };
  }
  const home = homeOf(world, me);
  if (home) {
    // once settled, home is where the game happens: leaving takes a second tap
    if (!inHome(home, tx, ty)) return world.grid.terrainPassable(tx, ty) ? { do: 'menu', menu: { kind: 'outside', tx, ty } } : { do: 'none' };
    if (!world.grid.buildable(tx, ty)) return { do: 'move' };
    if (isGap(home, tx, ty)) return { do: 'menu', menu: { kind: 'gap', tx, ty } };
    if (!home.grove) return { do: 'menu', menu: { kind: 'build', tx, ty } };
    const cell = cellAt(home.grove, tx, ty);
    return cell && isCellFree(world, cell) ? { do: 'menu', menu: { kind: 'build', tx: cell.x, ty: cell.y } } : { do: 'move' };
  }
  const g = groveAt(world, tx, ty);
  if (g && isFreeGrove(world, g, me)) {
    const spot = shelterSpot(world, g);
    if (spot) return { do: 'menu', menu: { kind: 'settle', tx, ty, spot } };
  }
  // every clearing is taken: let the player settle in the open rather than be stuck homeless
  if (!world.groves.some((o) => isFreeGrove(world, o, me)) && canPlace(world, 'shelter', tx - 1, ty - 1))
    return { do: 'menu', menu: { kind: 'settle', tx, ty, spot: { x: tx - 1, y: ty - 1 } } };
  return { do: 'move' };
}

export interface MenuModel {
  title: string;
  /** one short changing line (progress, hp); updated without rebuilding the buttons */
  status: string;
  hp: { value: number; max: number } | null;
  entries: CardButton[];
}

function button(key: string, icon: string, label: string, desc: string, action: string, extra: Partial<CardButton> = {}): CardButton {
  return { key, icon, label, desc, action, enabled: true, ...extra };
}

const walkEntry = (): CardButton => button('V', ICONS.striders, '走到这里', '让守夜人走过来（也可以直接右键）', 'tap:walk');

/** Order of the build menu: what a new player needs first comes first. */
const BUILD_MENU: BuildingType[] = ['harvester', 'bolt', 'lab', 'repair', 'frost', 'lance', 'barracks', 'altar'];
/** walls only make sense in doors, or around a home that has no room */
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
    return [blocked ? { ...c, enabled: false, reason: def.size > CELL ? '要四个连在一起的空格' : '这一格已经安排了' } : c];
  });
}

function sealEntry(world: World, me: number): CardButton | null {
  const home = homeOf(world, me);
  const u = bodyOf(world, world.players[me]);
  if (!home || !u) return null;
  const steps = sealPlan(world, home, u, plannedTiles(world, u));
  if (!steps.length) return null;
  return button('Q', ICONS.gate, `一键封门（${steps.length} 段）`, '守夜人会把每个门口都封上，并留一扇只有守夜人能过的林门。琥珀不够时会边等边建。', 'tap:seal', { cost: sealCost(steps) });
}

function sameKind(world: World, b: Building): Building[] {
  return [...world.buildings.values()].filter((o) => o.owner === b.owner && o.btype === b.btype);
}

/** Own buildings of this type and level that "upgrade all" would touch. */
export function upgradeGroup(world: World, b: Building): Building[] {
  return sameKind(world, b).filter((o) => o.level === b.level && !o.constructing && !o.upgrading);
}

export function damagedOwn(world: World, me: number): Building[] {
  return [...world.buildings.values()].filter((b) => b.owner === me && !b.constructing && b.hp < b.maxHp);
}

export const armyIds = (world: World, me: number): number[] =>
  [...world.units.values()].filter((u) => u.alive && u.owner === me && isArmy(u.utype)).map((u) => u.id);

const armyEntries = (n: number): CardButton[] => [
  button('Z', ICONS.attack, '全军出击', `${n} 名士兵一起去找噬林魔`, 'tap:armyAttack', { enabled: n > 0, reason: '还没有士兵' }),
  button('X', ICONS.shelter, '全军回家', '所有士兵撤回庇护所旁', 'tap:armyRecall', { enabled: n > 0, reason: '还没有士兵' }),
];

function buildingModel(world: World, me: number, b: Building): MenuModel {
  const def = BUILDINGS[b.btype];
  const p = world.players[me];
  const card = cardFor(world, me, [b], 'normal').filter((c): c is CardButton => !!c);
  const entries: CardButton[] = [];
  for (const c of card) {
    if (c.action === 'upgrade') {
      if (b.constructing || b.upgrading) continue;
      entries.push(c);
      const group = upgradeGroup(world, b);
      const next = def.levels[b.level + 1];
      if (next && group.length > 1) {
        const err = checkUpgrade(world, p, b);
        entries.push(button('A', ICONS.upgrade, `全部升级 ×${group.length}`, `同时升级 ${group.length} 座同级${def.name}，琥珀不够时先升一部分`, 'tap:upgradeAll', { cost: next.cost * group.length, enabled: !err, reason: err ?? undefined }));
      }
    } else if (c.action === 'repairSel') {
      if (!c.enabled) continue;
      entries.push(b.constructing ? { ...c, label: '继续建造', desc: '派守夜人把它建完' } : c);
      const hurt = damagedOwn(world, me).length;
      if (!b.constructing && hurt > 1) entries.push(button('S', ICONS.repairCmd, `全部修理 ×${hurt}`, '依次修好所有受损的建筑', 'tap:repairAll'));
    } else entries.push(c);
  }
  // training buttons use A and S on the command card; keep every key in a menu unique
  if (b.btype === 'barracks') entries.push(...armyEntries(armyIds(world, me).length));
  const status = b.constructing ? `建造中 ${Math.floor(b.progress * 100)}%` : b.upgrading ? `升级中 ${Math.floor(b.upgrading.progress * 100)}%` : b.train?.queue.length ? `训练中，还有 ${b.train.queue.length} 名` : def.levels[b.level + 1] ? '' : '已满级';
  return { title: `${def.name} <small>Lv${b.level + 1}</small>`, status, hp: { value: b.hp, max: b.maxHp }, entries: uniqueKeys(entries) };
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
  if (m.kind === 'settle') {
    if (homeOf(world, me)) return null;
    const err = checkBuild(world, world.players[me], 'shelter');
    const cost = cardFor(world, me, [bodyOf(world, world.players[me])!], 'normal').find((c) => c?.action === 'build:shelter')?.cost;
    const g = groveAt(world, m.tx, m.ty);
    return {
      title: g ? '空房间' : '野地',
      status: g ? `${roomCapacity(g)} 格 · ${g.doors} 扇门` : '四周没有树墙',
      hp: null,
      entries: [button('Q', ICONS.shelter, '在此安家', '守夜人走过来安顿好，之后点房里的空格就能盖东西，人不用再跑', 'tap:settle', { cost, enabled: !err, reason: err ?? undefined }), walkEntry()],
    };
  }
  if (m.kind === 'outside') return { title: '屋外', status: '出门就没有墙护着了', hp: null, entries: [walkEntry()] };
  if (!world.grid.buildable(m.tx, m.ty)) return null; // something was built here meanwhile
  if (m.kind === 'gap') {
    const seal = sealEntry(world, me);
    const singles = buildEntries(world, me, m.tx, m.ty, ['wall', 'gate']);
    return { title: '门口', status: '封住它，噬林魔就得先破墙', hp: null, entries: uniqueKeys([...(seal ? [seal] : []), ...singles, walkEntry()]) };
  }
  const room = homeOf(world, me)?.grove;
  if (room) return { title: '建造', status: `还剩 ${freeCells(world, room).length} 格`, hp: null, entries: buildEntries(world, me, m.tx, m.ty, BUILD_MENU) };
  return { title: '建造', status: '', hp: null, entries: [...buildEntries(world, me, m.tx, m.ty, OPEN_MENU), walkEntry()] };
}
