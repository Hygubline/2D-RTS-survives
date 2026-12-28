/**
 * The blind box: pay, and something random stands on the cell. The price climbs with every box,
 * and what comes out is worth a multiple of that price, so a box stays a fair gamble all match.
 */
import { BUILDINGS, investedValue, type BuildingType } from './balance';

export type BoxRarity = 'empty' | 'common' | 'rare' | 'epic' | 'legend';

export interface BoxOdds {
  id: BoxRarity;
  name: string;
  /** chance in percent; all together 100 */
  chance: number;
  /** worth of the prize as a multiple of the price paid */
  min: number;
  max: number;
}

export const BOX = {
  cost: 100,
  growth: 1.3, // price factor per box already opened
  refund: 0.4, // an empty box gives back this share
};

export const BOX_ODDS: readonly BoxOdds[] = [
  { id: 'empty', name: '空匣', chance: 15, min: 0, max: 0 },
  { id: 'common', name: '普通', chance: 45, min: 0.7, max: 1 },
  { id: 'rare', name: '稀有', chance: 26, min: 1.2, max: 1.8 },
  { id: 'epic', name: '史诗', chance: 11, min: 2.4, max: 3.4 },
  { id: 'legend', name: '传说', chance: 3, min: 6, max: 8 },
];

/** what can come out, and how often relative to each other; no library needed */
export const BOX_POOL: readonly { btype: BuildingType; weight: number }[] = [
  { btype: 'harvester', weight: 3 },
  { btype: 'bolt', weight: 3 },
  { btype: 'frost', weight: 2 },
  { btype: 'lance', weight: 2 },
];

export const boxPrice = (opened: number): number => Math.round((BOX.cost * Math.pow(BOX.growth, opened)) / 10) * 10;

/** Highest level whose total price fits into `worth` (at least the first). */
export function levelWorth(btype: BuildingType, worth: number): number {
  let lv = 0;
  while (lv + 1 < BUILDINGS[btype].levels.length && investedValue(btype, lv + 1) <= worth) lv++;
  return lv;
}
