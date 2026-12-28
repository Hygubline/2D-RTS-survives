/**
 * Blessings: every few minutes each warden draws three cards and keeps one. Cards either change
 * a number for the rest of the night (`mod`) or do something once (`once`).
 */
export type BlessRarity = 'common' | 'rare' | 'epic';

/** shares added on top of 1, except crit (a chance), range (tiles) and moss (share of max hp per second) */
export type BlessMod = 'towerRate' | 'towerDmg' | 'income' | 'guard' | 'speed' | 'crit' | 'range' | 'moss';

export type BlessOnce = 'purse' | 'ticket' | 'luckyBox' | 'coin' | 'leap' | 'life';

export type BlessingId =
  | 'swift' | 'sharp' | 'sap' | 'bark' | 'steps' | 'purse' | 'ticket'
  | 'crit' | 'far' | 'moss' | 'clover' | 'coin'
  | 'twin' | 'river' | 'leap' | 'ember';

export interface Blessing {
  name: string;
  desc: string;
  rarity: BlessRarity;
  /** name in the icon set */
  icon: string;
  mod?: Partial<Record<BlessMod, number>>;
  once?: BlessOnce;
  /** how much computer wardens (and the timeout) want it; 0 = only if nothing else is there */
  want: number;
}

export const BLESS = {
  /** when cards are dealt, seconds */
  times: [120, 270, 420, 570, 720],
  /** seconds to choose before the best plain card is taken */
  wait: 30,
  /** a computer warden thinks this long */
  aiDelay: 2,
  cards: 3,
  critMult: 3,
  purseBase: 80,
  purseSeconds: 45, // of current income
  coinWin: 0.5, // chance
  coinLoss: 0.5, // share of the purse lost
  coinMinAmber: 100, // no such card for an empty purse
  leapLevels: 3,
  /** the pack feeds on the same magic: each hunter gets this, times the round (1, 2, 3 ...) */
  packSoulfire: 300,
  packXp: 120,
};

/** chance per card in percent */
export const BLESS_ODDS: Record<BlessRarity, { name: string; chance: number }> = {
  common: { name: '普通', chance: 60 },
  rare: { name: '稀有', chance: 30 },
  epic: { name: '史诗', chance: 10 },
};

export const BLESSINGS: Record<BlessingId, Blessing> = {
  swift: { name: '弦上风', desc: '所有塔射速 +12%', rarity: 'common', icon: 'bolt', mod: { towerRate: 0.12 }, want: 5 },
  sharp: { name: '淬火箭', desc: '所有塔伤害 +12%', rarity: 'common', icon: 'lance', mod: { towerDmg: 0.12 }, want: 5 },
  sap: { name: '丰蜜', desc: '琥珀收入 +12%', rarity: 'common', icon: 'income', mod: { income: 0.12 }, want: 6 },
  bark: { name: '铁树皮', desc: '所有建筑受伤 -15%', rarity: 'common', icon: 'hide', mod: { guard: 0.15 }, want: 5 },
  steps: { name: '鹿步', desc: '守夜人走路快 10%', rarity: 'common', icon: 'striders', mod: { speed: 0.1 }, want: 1 },
  purse: { name: '路遇商队', desc: `马上得到 ${BLESS.purseBase} 琥珀，外加 ${BLESS.purseSeconds} 秒的收入`, rarity: 'common', icon: 'amber', once: 'purse', want: 3 },
  ticket: { name: '旧盲匣', desc: '下一个盲匣免费', rarity: 'common', icon: 'mystery', once: 'ticket', want: 0 },
  crit: { name: '会心', desc: `塔每一发有 10% 机会打出 ${BLESS.critMult} 倍伤害`, rarity: 'rare', icon: 'attack', mod: { crit: 0.1 }, want: 7 },
  far: { name: '鹰眼', desc: '所有塔射程 +1.5 格', rarity: 'rare', icon: 'eye', mod: { range: 1.5 }, want: 6 },
  moss: { name: '活苔', desc: '所有建筑每秒自愈 0.6%', rarity: 'rare', icon: 'repair', mod: { moss: 0.006 }, want: 7 },
  clover: { name: '四叶草', desc: '下一个盲匣免费，而且必出稀有以上', rarity: 'rare', icon: 'clover', once: 'luckyBox', want: 0 },
  coin: { name: '孤注一掷', desc: `一半机会琥珀翻倍，一半机会输掉一半`, rarity: 'rare', icon: 'coin', once: 'coin', want: 0 },
  twin: { name: '双生弦', desc: '所有塔射速 +30%', rarity: 'epic', icon: 'bolt', mod: { towerRate: 0.3 }, want: 9 },
  river: { name: '蜜河', desc: '琥珀收入 +30%', rarity: 'epic', icon: 'income', mod: { income: 0.3 }, want: 9 },
  leap: { name: '拔苗', desc: `随机一座塔或琥珀泉连升 ${BLESS.leapLevels} 级`, rarity: 'epic', icon: 'upgrade', once: 'leap', want: 8 },
  ember: { name: '余烬', desc: '多一条命', rarity: 'epic', icon: 'heart', once: 'life', want: 8 },
};

export const BLESSING_IDS = Object.keys(BLESSINGS) as BlessingId[];

/** Sum of one effect over the blessings somebody holds. */
export function blessMod(held: readonly BlessingId[], mod: BlessMod): number {
  let sum = 0;
  for (const id of held) sum += BLESSINGS[id].mod?.[mod] ?? 0;
  return sum;
}
