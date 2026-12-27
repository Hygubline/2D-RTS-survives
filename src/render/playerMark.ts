/**
 * Whose is it, without colour: every warden household has its animal's head as a crest.
 * Rabbit, bear, fox and cat differ in outline and in how much ink they carry; your own crest
 * sits on amber.
 */
import type { Ctx } from './draw';
import { INK, PAPER } from './inkStyle';
import { speciesOf, type Species } from './unitSprites';

const AMBER = '#ffb02e';

type Shape = (ctx: Ctx) => void;

const ears = (ctx: Ctx, pts: number[]): void => {
  for (const s of [-1, 1]) {
    ctx.moveTo(pts[0] * s, pts[1]);
    ctx.lineTo(pts[2] * s, pts[3]);
    ctx.lineTo(pts[4] * s, pts[5]);
    ctx.closePath();
  }
};

/** Heads are drawn in a unit circle around (0, 0). */
const HEADS: Record<Species, Shape> = {
  rabbit: (ctx) => {
    for (const s of [-1, 1]) {
      ctx.moveTo(0.24 * s + 0.15, -0.42);
      ctx.ellipse(0.24 * s, -0.42, 0.15, 0.46, 0.12 * s, 0, Math.PI * 2);
    }
    ctx.moveTo(0.46, 0.26);
    ctx.ellipse(0, 0.26, 0.46, 0.4, 0, 0, Math.PI * 2);
  },
  bear: (ctx) => {
    for (const s of [-1, 1]) {
      ctx.moveTo(0.42 * s + 0.24, -0.38);
      ctx.arc(0.42 * s, -0.38, 0.24, 0, Math.PI * 2);
    }
    ctx.moveTo(0.6, 0.1);
    ctx.ellipse(0, 0.1, 0.6, 0.55, 0, 0, Math.PI * 2);
  },
  fox: (ctx) => {
    ears(ctx, [0.05, -0.22, 0.56, -0.78, 0.6, 0]);
    ctx.moveTo(-0.62, -0.18);
    ctx.lineTo(0.62, -0.18);
    ctx.lineTo(0, 0.74);
    ctx.closePath();
  },
  cat: (ctx) => {
    ears(ctx, [0.08, -0.3, 0.44, -0.72, 0.52, -0.05]);
    ctx.moveTo(0.54, 0.12);
    ctx.ellipse(0, 0.12, 0.54, 0.44, 0, 0, Math.PI * 2);
  },
};

/** Solid ink for bear and fox, outline for rabbit and cat: readable even at minimap size. */
const SOLID: Record<Species, boolean> = { rabbit: false, bear: true, fox: true, cat: false };

function details(ctx: Ctx, sp: Species): void {
  ctx.lineWidth = 0.1;
  ctx.strokeStyle = SOLID[sp] ? PAPER : INK;
  ctx.beginPath();
  if (sp === 'cat')
    for (const s of [-1, 1])
      for (const y of [0.12, 0.3]) {
        ctx.moveTo(0.3 * s, y);
        ctx.lineTo(0.82 * s, y - 0.06);
      }
  if (sp === 'bear') ctx.ellipse(0, 0.32, 0.22, 0.16, 0, 0, Math.PI * 2);
  if (sp === 'fox') {
    ctx.moveTo(-0.42, 0.02);
    ctx.quadraticCurveTo(-0.1, 0.06, 0, 0.5);
    ctx.quadraticCurveTo(0.1, 0.06, 0.42, 0.02);
  }
  if (sp === 'rabbit') {
    ctx.moveTo(-0.12, 0.3);
    ctx.lineTo(0.12, 0.3);
  }
  ctx.stroke();
}

export function drawPlayerMark(ctx: Ctx, x: number, y: number, r: number, owner: number, own: boolean): void {
  const sp = speciesOf(owner);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, 1.12, 0, Math.PI * 2);
  ctx.fillStyle = own ? AMBER : PAPER;
  ctx.fill();
  ctx.lineWidth = 0.16;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.scale(0.82, 0.82);
  ctx.beginPath();
  HEADS[sp](ctx);
  ctx.lineWidth = 0.26;
  ctx.stroke();
  ctx.fillStyle = SOLID[sp] ? INK : own ? '#fff3d6' : PAPER;
  ctx.fill('nonzero');
  details(ctx, sp);
  ctx.restore();
}
