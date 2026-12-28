/**
 * Shots in the ink look. Tiers still get visibly stronger, through size, line work and the
 * amount of fire: bolts are ink until tier 3 lights the tip, frost is paper-white crystal,
 * the lance is always fire.
 */
import { shotPower } from '../config/levels';
import type { Projectile } from '../sim/types';
import { glow, poly, type Ctx } from './draw';
import { INK, PAPER } from './inkStyle';
import type { TrailFn } from './projectileArt';

const AMBER = '#ffb02e';
const EMBER = '#ff8a1f';

/** Speed lines behind a shot. */
function dashes(ctx: Ctx, len: number, rows: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < rows; i++) {
    const y = (i - (rows - 1) / 2) * 3.4;
    const from = 14 + (i % 2) * 5;
    ctx.moveTo(-from, y);
    ctx.lineTo(-from - len * (i % 2 ? 0.6 : 1), y);
  }
  ctx.stroke();
}

function bolt(ctx: Ctx, p: Projectile, t: number, trail: TrailFn): void {
  const lv = p.level;
  const hot = lv >= 2;
  dashes(ctx, 8 + lv * 5, 1 + lv, INK);
  if (hot) glow(ctx, 2, 0, 9 + lv * 4, EMBER, 0.75);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2 + lv * 0.4;
  ctx.beginPath();
  ctx.moveTo(-12 - lv, 0);
  ctx.lineTo(4, 0);
  ctx.moveTo(-12 - lv, 0);
  ctx.lineTo(-15 - lv, -3);
  ctx.moveTo(-12 - lv, 0);
  ctx.lineTo(-15 - lv, 3);
  ctx.stroke();
  const s = 1 + lv * 0.2;
  poly(ctx, [9 * s, 0, 2, -3.2 * s, 2, 3.2 * s], hot ? AMBER : PAPER, INK, 1.1);
  if (p.variant === 'mark') {
    ctx.save();
    ctx.rotate(t * 9);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
      ctx.lineTo(Math.cos(a + 2.1) * 10, Math.sin(a + 2.1) * 10);
    }
    ctx.stroke();
    ctx.restore();
  }
  if (lv >= 3 && Math.random() < 0.5) trail(AMBER, 2, 0.35);
}

function frost(ctx: Ctx, p: Projectile, t: number): void {
  const lv = p.level;
  const R = 6 + lv * 3;
  dashes(ctx, 8 + lv * 6, 2 + lv, INK);
  ctx.save();
  ctx.rotate(t * 5);
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    poly(ctx, [0, -2 - lv * 0.5, R, 0, 0, 2 + lv * 0.5], PAPER, INK, 1);
  }
  ctx.restore();
}

function ember(ctx: Ctx, p: Projectile, t: number, trail: TrailFn): void {
  const big = p.variant === 'meteor';
  const r = big ? 9 : 4 + p.level * 1.8;
  const flick = 1 + Math.sin(t * 30 + p.id) * 0.1;
  glow(ctx, 0, 0, r * 4 * flick, EMBER, 0.9);
  // a flame-shaped tail with an ink edge, then the hot core
  poly(ctx, [r, 0, 0, -r, -r * 2.4, -r * 0.5, -r * 1.6, 0, -r * 4 * flick, r * 0.2, -r * 1.4, r * 0.6, 0, r], EMBER, INK, 1.2);
  ctx.fillStyle = '#ffe3a0';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  if (Math.random() < 0.6 + p.level * 0.2) trail(AMBER, big ? 4 : 2.5 + p.level, 0.5);
}

export function drawInkProjectile(ctx: Ctx, p: Projectile, t: number, trail: TrailFn): void {
  ctx.lineCap = ctx.lineJoin = 'round';
  const q = { ...p, level: shotPower(p.ptype, p.level) };
  if (p.ptype === 'bolt') return bolt(ctx, q, t, trail);
  if (p.ptype === 'frost') return frost(ctx, q, t);
  if (p.ptype === 'ember') return ember(ctx, q, t, trail);
  if (p.ptype === 'arrow') {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(5, 0);
    ctx.stroke();
    poly(ctx, [8, 0, 4, -2, 4, 2], PAPER, INK, 0.8);
    return;
  }
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
}
