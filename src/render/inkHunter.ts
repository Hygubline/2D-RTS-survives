import type { HunterState, Unit } from '../sim/types';
import { glow, poly, type Ctx } from './draw';
import { INK, PAPER } from './inkStyle';

interface Pose {
  flip: number;
  scale: number;
  walk: number;
  /** body centre above the feet */
  cy: number;
}

function poseOf(u: Unit, h: HunterState, t: number): Pose {
  const walk = u.moving ? Math.sin(t * 9 + u.id) : Math.sin(t * 2 + u.id) * 0.25;
  return { flip: Math.cos(u.facing) < -0.05 ? -1 : 1, scale: h.evolved ? 1.75 : 1.25, walk, cy: -17 - Math.abs(walk) * 1.5 };
}

/** Drawn after the night, so the eyes burn at full strength in the dark. */
export function drawInkEyes(ctx: Ctx, u: Unit, h: HunterState, t: number, grey: boolean): void {
  const { flip, scale, cy } = poseOf(u, h, t);
  ctx.save();
  ctx.scale(flip * scale, scale);
  // eyes: hot amber, narrowing when it strikes
  const open = u.attackAnim > 0 ? 1.8 : (t * 0.6 + u.id) % 3 < 0.06 ? 0.3 : 3.1;
  for (const ex of [0, 7.5]) {
    glow(ctx, ex, cy - 3, 8, '#ff8a1a', grey ? 0.4 : 0.7);
    ctx.fillStyle = grey ? '#ffd98a' : '#ff8420';
    ctx.beginPath();
    ctx.ellipse(ex, cy - 3, 2.9, open, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillRect(ex + 0.2, cy - 3 - open * 0.7, 1.1, open * 1.4);
  }
  ctx.restore();
}

/** The Gloomhide in ink: a scribbled black shape; its lamp-like eyes are the only thing you see in the dark. */
export function drawInkHunter(ctx: Ctx, u: Unit, h: HunterState, t: number, grey: boolean): void {
  const { flip, scale, walk, cy } = poseOf(u, h, t);
  const swing = u.attackAnim > 0 ? Math.sin(((0.35 - u.attackAnim) / 0.35) * Math.PI) : 0;
  // re-scribbled a few times a second, like animated pencil tests
  const frame = Math.floor(t * 7) + u.id;
  ctx.save();
  ctx.scale(flip * scale, scale);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-6, cy + 9);
  ctx.lineTo(-7 - walk * 3, 0);
  ctx.moveTo(6, cy + 9);
  ctx.lineTo(7 + walk * 3, 0);
  ctx.stroke();
  // ragged fur silhouette
  ctx.beginPath();
  const spikes = 22;
  for (let i = 0; i <= spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const jag = i % 2 ? 1 : 1.2 + ((Math.sin((i % (spikes * 2)) * 12.9 + frame * 4.1) + 1) / 2) * 0.16;
    const x = Math.cos(a) * 13 * jag;
    const y = cy + Math.sin(a) * 13.5 * jag;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.fill();
  // a thin paper rim keeps it readable against black pines
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(247,241,227,0.55)';
  ctx.stroke();
  if (grey) {
    // the grey mane: a ruff of pale strokes down the back
    ctx.strokeStyle = '#b9b1a3';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.78 + i * 0.11);
      const reach = 17 + (i % 2) * 3;
      ctx.moveTo(Math.cos(a) * 8, cy + Math.sin(a) * 8);
      ctx.lineTo(Math.cos(a) * reach, cy + Math.sin(a) * reach);
    }
    ctx.stroke();
  }
  const horn = 9 + h.items.horn * 2;
  poly(ctx, [-9, cy - 8, -11, cy - 10 - horn, -3, cy - 12], INK, PAPER, 0.8);
  poly(ctx, [3, cy - 12, 11, cy - 10 - horn, 9, cy - 8], INK, PAPER, 0.8);
  if (h.evolved) poly(ctx, [-4, cy - 13, -5, cy - 21, -1.5, cy - 17, 1, cy - 23, 3, cy - 17, 6, cy - 21, 5, cy - 13], '#f6a823', INK, 1);
  // front paw with paper-white claws
  ctx.save();
  ctx.translate(10, cy + 3);
  ctx.rotate(0.3 - swing * 2.1 + walk * 0.2);
  ctx.beginPath();
  ctx.ellipse(0, 5, 4, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = -1; i <= 1; i++) poly(ctx, [i * 2.4 - 1.1, 10, i * 2.8, 14.5 + h.items.claws * 0.8, i * 2.4 + 1.1, 10], PAPER, INK, 0.7);
  ctx.restore();
  // jagged paper-white grin
  ctx.beginPath();
  ctx.moveTo(-3, cy + 4);
  for (let i = 0; i < 6; i++) ctx.lineTo(-2 + i * 2.4, cy + (i % 2 ? 4.2 : 6.6 + swing * 3));
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}
