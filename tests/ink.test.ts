import { describe, expect, it } from 'vitest';
import { BUILDINGS, type BuildingType } from '../src/config/balance';
import { gemLight, inkOf, isWarm, keepsAmber } from '../src/render/inkStyle';

describe('ink palette', () => {
  it('only fire and amber count as warm', () => {
    for (const c of ['#ffb02e', '#ff8a1f', '#ffe08a', '#ff6a1a', 'rgba(255,176,46,0.5)']) expect(isWarm(c), c).toBe(true);
    for (const c of ['#ff6a6a', '#ff8a7a', '#9fffb0', '#bff2ff', '#c890ff', '#ffffff', '#1d1916', '#808080']) expect(isWarm(c), c).toBe(false);
  });

  it('turns every other colour into paper or ink and keeps its opacity', () => {
    expect(inkOf('#bff2ff')).toBe('#f7f1e3');
    expect(inkOf('rgba(160,40,80,0.45)')).toBe('rgba(29,25,22,0.45)');
    expect(inkOf('#ffb02e')).toBe('#ffb02e');
    expect(inkOf('#ff6a1a')).toBe('#ff8a1f');
    expect(inkOf('var(--ink)')).toBe('var(--ink)');
  });

  it('an upgrade never loses light, and every top tier but frost is lit', () => {
    const lit = (t: BuildingType, lv: number): number => Number(keepsAmber(t, lv)) + gemLight(t, lv);
    for (const t of Object.keys(BUILDINGS) as BuildingType[]) {
      const n = BUILDINGS[t].levels.length;
      for (let lv = 1; lv < n; lv++) expect(lit(t, lv), `${t} ${lv + 1}`).toBeGreaterThanOrEqual(lit(t, lv - 1));
      if (n > 1 && t !== 'frost') expect(lit(t, n - 1), t).toBeGreaterThan(0);
    }
  });
});
