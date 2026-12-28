/**
 * Twenty levels from a few anchor points. Designers tune the anchors; the steps between them are
 * filled in so that total spending and strength both grow by a constant factor inside a segment.
 */
import type { BuildingType, LevelDef } from './balance';

export const TOP_LEVEL = 20;

/** Level indices at which a building changes its nature: Lv5, Lv10, Lv15 and Lv20. */
export const MILESTONES = [4, 9, 14, 19] as const;

/** First level index of each look. Every look also changes a little with each level inside it. */
const LOOKS: Partial<Record<BuildingType, readonly number[]>> = {
  harvester: [0, 3, 6, 9, 14, 19],
  wall: [0, 4, 9, 14, 19],
  gate: [0, 4, 9, 14, 19],
  bolt: [0, 4, 9, 14, 19],
  frost: [0, 4, 9, 14, 19],
  lance: [0, 4, 9, 14, 19],
};

/** look = which drawing, step = how far into it (0 = just reached). */
export function lookOf(btype: BuildingType, level: number): { look: number; step: number } {
  const starts = LOOKS[btype];
  if (!starts) return { look: level, step: 0 };
  let look = 0;
  while (look + 1 < starts.length && level >= starts[look + 1]) look++;
  return { look, step: level - starts[look] };
}

/** How strong a shot looks: 0..4 for bolts, 0..2 for frost and fire. */
export function shotPower(ptype: string, level: number): number {
  const btype = ({ bolt: 'bolt', frost: 'frost', ember: 'lance' } as Record<string, BuildingType>)[ptype];
  if (!btype) return 0;
  const { look, step } = lookOf(btype, level);
  const power = Math.min(4, look + step * 0.19);
  return ptype === 'bolt' ? power : power / 2;
}

const geo = (a: number, b: number, f: number): number => a * Math.pow(b / a, f);
const lin = (a: number, b: number, f: number): number => a + (b - a) * f;
const round = (v: number, unit: number): number => Math.round(v / unit) * unit;
/** two or three meaningful digits: prices people can read at a glance */
const nice = (v: number): number => (v < 200 ? round(v, 5) : v < 2000 ? round(v, 10) : round(v, 50));
const fine = (v: number): number => (v < 20 ? round(v, 0.1) : Math.round(v));

/** @param at level index of each anchor; the first must be 0, the last TOP_LEVEL - 1 */
export function ladder(anchors: readonly LevelDef[], at: readonly number[]): LevelDef[] {
  const total: number[] = [];
  anchors.forEach((a, i) => total.push((total[i - 1] ?? 0) + a.cost));
  const out: LevelDef[] = [];
  for (let n = 0; n < TOP_LEVEL; n++) {
    const i = Math.max(0, at.findIndex((v) => v >= n) - (at.includes(n) ? 0 : 1));
    const a = anchors[i];
    const b = anchors[i + 1] ?? a;
    const f = i + 1 < at.length ? (n - at[i]) / (at[i + 1] - at[i]) : 0;
    const spent = geo(total[i], total[i + 1] ?? total[i], f);
    const before = n === 0 ? 0 : spentAt(total, at, n - 1);
    const lv: LevelDef = { cost: Math.max(5, nice(spent - before)), hp: Math.round(geo(a.hp, b.hp, f)), armor: Math.round(lin(a.armor, b.armor, f)) };
    const lab = f > 0 ? b.reqLab : a.reqLab;
    if (lab) lv.reqLab = lab;
    if (a.income) lv.income = +fine(geo(a.income, b.income!, f)).toFixed(1);
    if (a.dmg) lv.dmg = Math.round(geo(a.dmg, b.dmg!, f));
    for (const k of ['cooldown', 'range', 'slow', 'slowTime', 'splash'] as const) if (a[k]) lv[k] = +lin(a[k], b[k]!, f).toFixed(2);
    out.push(lv);
  }
  return out;
}

function spentAt(total: readonly number[], at: readonly number[], n: number): number {
  let i = 0;
  while (i + 2 < at.length && n >= at[i + 1]) i++;
  return geo(total[i], total[i + 1], (n - at[i]) / (at[i + 1] - at[i]));
}

export const LEVEL_NAMES: Partial<Record<BuildingType, readonly string[]>> = {
  harvester: ['涓流', '泥泉', '石泉', '细泉', '木栏泉', '双轮泉', '涌泉', '喷泉', '灯火泉', '琥珀井', '藏金井', '晶簇井', '红瓦井', '镇林井', '金脉', '金穹', '金冠', '流金殿', '万金殿', '永燃之心'],
  wall: ['木栅', '尖木栅', '双层栅', '桩墙', '石墙', '垛墙', '厚石墙', '堡墙', '城墙', '铁箍墙', '铆钉墙', '铁棘墙', '重铁墙', '玄铁墙', '黑曜墙', '符文墙', '金纹墙', '封魔墙', '镇魔墙', '晶壁'],
  gate: ['藤门', '木门', '栓木门', '箍木门', '石门', '拱石门', '厚石门', '堡门', '城门', '铁门', '铆钉门', '铁棘门', '重铁门', '玄铁门', '黑曜门', '符文门', '金纹门', '封魔门', '镇魔门', '晶门'],
  bolt: ['木弩', '硬木弩', '绞弦弩', '重木弩', '铁弩', '钢臂弩', '双簧弩', '强弩', '破甲弩', '连弩', '疾连弩', '铁雨弩', '金臂弩', '烈金弩', '三联弩', '赤金弩', '流火弩', '龙脊弩', '猎王弩', '猎魔神弩'],
  frost: ['冰芽', '霜芽', '冰棱', '霜棱', '寒锋', '寒簇', '霜簇', '冰丛', '霜林', '冰封塔', '凝霜塔', '寒潮塔', '雪暴塔', '极寒塔', '碎冰塔', '冰川塔', '霜星塔', '冰魄塔', '永冬塔', '永冬之冠'],
  lance: ['火矛', '炽矛', '赤矛', '灼矛', '焰矛', '烈焰矛', '双焰矛', '焚风矛', '熔心矛', '灼魂矛', '炼狱矛', '熔岩矛', '烬火矛', '焚天矛', '赤阳炉', '炎阳炉', '流星炉', '日冕炉', '焚星炉', '陨星王座'],
};

export const levelName = (btype: BuildingType, level: number): string => LEVEL_NAMES[btype]?.[level] ?? '';
