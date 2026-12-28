/** The blind box: its picture, and the moment between paying and knowing. */
import type { BoxRarity } from '../config/blindbox';
import { glow, poly, type Ctx } from './draw';
import type { Fx } from './fx';

const LINE = '#1d1916';

/** (cx, y) is the middle of its foot. `lid` 0..1 = how far it has opened. */
export function drawBoxArt(ctx: Ctx, cx: number, y: number, scale: number, lid: number): void {
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  poly(ctx, [-20, -20, 20, -20, 17, 0, -17, 0], '#efe3c6', LINE, 1.8);
  poly(ctx, [-4, -20, 4, -20, 3.4, 0, -3.4, 0], '#ffb02e', LINE, 1.2);
  ctx.save();
  ctx.translate(-22, -20);
  ctx.rotate(-lid * 1.1);
  poly(ctx, [0, 0, 44, 0, 44, -9, 0, -9], '#f9f2de', LINE, 1.8);
  poly(ctx, [18, 0, 26, 0, 26, -9, 18, -9], '#ffb02e', LINE, 1.2);
  // a bow
  poly(ctx, [22, -9, 12, -19, 9, -11], '#ffb02e', LINE, 1.4);
  poly(ctx, [22, -9, 32, -19, 35, -11], '#ffb02e', LINE, 1.4);
  ctx.restore();
  ctx.font = '700 15px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = LINE;
  ctx.fillText('?', -10.5, -4.5);
  ctx.fillText('?', 10.5, -4.5);
  ctx.restore();
}

/** seconds of shaking before the lid flies open */
const SUSPENSE = 1.15;
const OPENING = 0.25;

export interface Reveal {
  x: number;
  y: number;
  /** building that came out (0 = nothing): hidden until the box opens */
  id: number;
  rarity: BoxRarity;
  label: string;
  onOpen: () => void;
}

const POWER: Record<BoxRarity, number> = { empty: 0, common: 1, rare: 2, epic: 3, legend: 4 };

export class Reveals {
  private list: (Reveal & { t: number; opened: boolean })[] = [];

  constructor(private readonly fx: Fx) {}

  add(r: Reveal): void {
    this.list.push({ ...r, t: 0, opened: false });
  }

  clear(): void {
    this.list = [];
  }

  hides(id: number): boolean {
    return this.list.some((r) => r.id === id && r.t < SUSPENSE);
  }

  update(dt: number): void {
    for (const r of this.list) {
      r.t += dt;
      if (r.t < SUSPENSE || r.opened) continue;
      r.opened = true;
      this.burst(r);
      r.onOpen();
    }
    this.list = this.list.filter((r) => r.t < SUSPENSE + OPENING);
  }

  private burst(r: Reveal): void {
    const p = POWER[r.rarity];
    const fx = this.fx;
    if (!p) fx.burst('smoke', r.x, r.y, 9, 'rgba(120,112,100,0.6)', 30, 1, 9, 20);
    else {
      fx.burst('coin', r.x, r.y - 8, 6 + p * 9, '#ffc04a', 60 + p * 35, 1.1, 3, 120 + p * 30);
      fx.add({ kind: 'ring', x: r.x, y: r.y, life: 0.6, size: 30 + p * 14, color: '#ffb02e' });
      if (p >= 3) {
        fx.add({ kind: 'pillar', x: r.x, y: r.y, life: 1.2 + p * 0.3, size: 14 + p * 8, color: '#ffd870' });
        fx.add({ kind: 'shock', x: r.x, y: r.y, life: 0.8, size: 50 + p * 25, color: '#ffb02e' });
        fx.addShake(p * 2);
      }
    }
    fx.text(r.x, r.y - 46, r.label, p >= 2 ? '#ffd27a' : '#ffffff', 13 + p * 2, 1.6 + p * 0.3, 20);
  }

  draw(ctx: Ctx): void {
    for (const r of this.list) {
      const k = Math.min(1, r.t / SUSPENSE);
      const lid = Math.max(0, (r.t - SUSPENSE) / OPENING);
      ctx.save();
      ctx.globalAlpha = 1 - lid;
      glow(ctx, r.x, r.y, 24 + k * 34, '#ffb02e', 0.25 + k * 0.6);
      ctx.translate(r.x, r.y + 20);
      // hops, and shakes harder and harder
      ctx.rotate(Math.sin(r.t * 38) * 0.05 * (0.4 + k * 2.4));
      ctx.translate(0, -Math.abs(Math.sin(r.t * 9)) * 7 * k);
      drawBoxArt(ctx, 0, 0, 1 + k * 0.12, lid);
      ctx.restore();
    }
  }
}
