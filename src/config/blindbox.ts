/**
 * The blind box: pay, and something random stands on the cell. The price climbs with every box,
 * and what comes out is worth a multiple of that price. The odds get better through the night.
 * A warden who fell or lost the room gets a few comeback boxes: first price again, never empty,
 * and worth what the clock says rather than what was paid.
 */
import { BUILDINGS, investedValue, type BuildingType } from './balance';

export type BoxRarity = 'empty' | 'common' | 'rare' | 'epic' | 'legend';

export interface BoxOdds {
  id: BoxRarity;
  name: string;
  /** chance in percent at the start of the night, and from `BOX.bestAt` on; each adds up to 100 */
  chance: number;
  late: number;
  /** worth of the prize as a multiple of the price paid */
  min: number;
  max: number;
}

export const BOX = {
  cost: 100,
  growth: 1.3, // price factor per box already opened
  refund: 0.4, // an empty box gives back this share
  bestAt: 720, // seconds: the odds improve steadily until here (Blood Moon)
  comeback: 2, // boxes after a death or a lost room
  comebackFrom: 180, // seconds: early losses are cheap to make up for
  comebackPerMinute: 100, // a comeback box counts as if this much had been paid per minute since then
};

export const BOX_ODDS: readonly BoxOdds[] = [
  { id: 'empty', name: '空匣', chance: 15, late: 3, min: 0, max: 0 },
  { id: 'common', name: '普通', chance: 45, late: 22, min: 0.7, max: 1 },
  { id: 'rare', name: '稀有', chance: 26, late: 35, min: 1.2, max: 1.8 },
  { id: 'epic', name: '史诗', chance: 11, late: 28, min: 2.4, max: 3.4 },
  { id: 'legend', name: '传说', chance: 3, late: 12, min: 6, max: 8 },
];

/** what can come out, and how often relative to each other; no library needed */
export const BOX_POOL: readonly { btype: BuildingType; weight: number }[] = [
  { btype: 'harvester', weight: 3 },
  { btype: 'bolt', weight: 3 },
  { btype: 'frost', weight: 2 },
  { btype: 'lance', weight: 2 },
];

/** The odds at a moment of the match, in whole percent; "common" takes up the rounding, and the empty boxes of a comeback. */
export function boxOdds(time: number, comeback = false): BoxOdds[] {
  const f = Math.min(1, Math.max(0, time / BOX.bestAt));
  const now = BOX_ODDS.map((o) => ({ ...o, chance: comeback && o.id === 'empty' ? 0 : Math.round(o.chance + (o.late - o.chance) * f) }));
  const off = 100 - now.reduce((s, o) => s + o.chance, 0);
  return now.map((o) => (o.id === 'common' ? { ...o, chance: o.chance + off } : o));
}

/** What a comeback box counts as having cost. */
export const comebackWorth = (time: number): number => (Math.max(0, time - BOX.comebackFrom) / 60) * BOX.comebackPerMinute;

export const boxPrice = (opened: number): number => Math.round((BOX.cost * Math.pow(BOX.growth, opened)) / 10) * 10;

/** Highest level whose total price fits into `worth` (at least the first). */
export function levelWorth(btype: BuildingType, worth: number): number {
  let lv = 0;
  while (lv + 1 < BUILDINGS[btype].levels.length && investedValue(btype, lv + 1) <= worth) lv++;
  return lv;
}
