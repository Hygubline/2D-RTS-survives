/** Opening a blind box. All chance comes from the world's own random stream, so clients agree. */
import { BUILDINGS, investedValue, TILE } from '../config/balance';
import { BOX, BOX_POOL, boxOdds, boxPrice, comebackWorth, levelWorth, type BoxOdds } from '../config/blindbox';
import type { Player, World } from './types';
import { countBuildings, emit, finishConstruction, msg, placeBuilding, survivorPlayers } from './world';

function pick<T>(world: World, list: readonly T[], weight: (t: T) => number): T {
  let at = world.rng.next() * list.reduce((s, t) => s + weight(t), 0);
  for (const t of list) if ((at -= weight(t)) < 0) return t;
  return list[list.length - 1];
}

/** `paid` is gone already (0 for a free box); the spot has been checked. A free box is worth a bought one. */
export function openBox(world: World, p: Player, tx: number, ty: number, paid: number): void {
  const price = paid || boxPrice(p.boxesOpened);
  if (paid) p.boxesOpened++;
  else p.freeBoxes--;
  const lucky = p.luckyBoxes > 0;
  if (lucky) p.luckyBoxes--;
  const comeback = p.comebackBoxes > 0;
  if (comeback) p.comebackBoxes--;
  const odds: BoxOdds = pick(world, boxOdds(world.time, comeback).filter((o) => !lucky || (o.id !== 'empty' && o.id !== 'common')), (o) => o.chance);
  const size = BUILDINGS.mystery.size;
  const at = { x: (tx + size / 2) * TILE, y: (ty + size / 2) * TILE };
  if (odds.id === 'empty') {
    const refund = Math.round(price * BOX.refund);
    p.amber += refund;
    emit(world, { e: 'box', ...at, owner: p.id, rarity: odds.id, btype: null, level: 0, id: 0, refund });
    return;
  }
  const worth = Math.max(price, comeback ? comebackWorth(world.time) : 0) * (odds.min + (odds.max - odds.min) * world.rng.next());
  const pool = BOX_POOL.filter(({ btype }) => {
    const def = BUILDINGS[btype];
    // nothing over its limit, and nothing whose very first level is worth far more than was rolled
    return (def.maxCount === undefined || countBuildings(world, p.id, btype) < def.maxCount) && investedValue(btype, 0) <= Math.max(worth * 1.3, BUILDINGS.bolt.levels[0].cost);
  });
  const { btype } = pick(world, pool, (t) => t.weight);
  const b = placeBuilding(world, p.id, btype, tx, ty);
  b.level = levelWorth(btype, worth);
  b.gift = Math.max(0, investedValue(btype, b.level) - paid);
  finishConstruction(world, b, true);
  emit(world, { e: 'box', ...at, owner: p.id, rarity: odds.id, btype, level: b.level, id: b.id, refund: 0 });
  if (odds.id === 'legend' || odds.id === 'epic')
    for (const o of survivorPlayers(world)) if (o !== p) msg(world, o.id, `${p.name} 开出了${odds.name}【Lv${b.level + 1} ${BUILDINGS[btype].name}】！`, 'good');
}
