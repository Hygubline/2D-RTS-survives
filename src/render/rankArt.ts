/**
 * What changes from one level to the next inside the same look: every level adds a visible piece
 * (lamps, bands, crests, spires), and every building carries a plate with its level.
 */
import { glow, poly, roundRect, SPRITE_RES, type Ctx } from './draw';

const LINE = 'rgba(30,18,8,0.95)';
const GOLD = '#ffc04a';

function lamp(ctx: Ctx, x: number, y: number, s = 1): void {
  glow(ctx, x, y, 8 * s, '#ffb040', 0.55);
  ctx.fillStyle = '#ffd27a';
  ctx.fillRect(x - 2 * s, y - 2.5 * s, 4 * s, 5 * s);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 2 * s, y - 2.5 * s, 4 * s, 5 * s);
  poly(ctx, [x - 3 * s, y - 2.5 * s, x, y - 5.5 * s, x + 3 * s, y - 2.5 * s], '#3a2614', LINE, 0.8);
}

function gem(ctx: Ctx, x: number, y: number, r: number): void {
  poly(ctx, [x, y - r, x + r * 0.8, y, x, y + r, x - r * 0.8, y], GOLD, LINE, 1.2);
  poly(ctx, [x, y - r, x + r * 0.8, y, x, y], '#ffe7a0');
}

/** Tower body: `by` is its foot, `deckY` the top platform, `bw` its width. */
export function towerTrim(ctx: Ctx, cx: number, by: number, deckY: number, bw: number, step: number): void {
  const l = cx - bw / 2;
  const r = cx + bw / 2;
  const mid = (by + deckY) / 2 + 4;
  if (step >= 1) for (const x of [l - 4, r + 4]) lamp(ctx, x, deckY + 21); // lamps on both corners
  if (step >= 2) {
    // buttresses at the foot
    for (const s of [-1, 1]) {
      const x = s < 0 ? l : r;
      poly(ctx, [x, by - 17, x + s * 9, by, x, by], '#b7b0a0', LINE, 1.3);
    }
  }
  if (step >= 3) {
    // a crest on the face
    poly(ctx, [cx - 8, mid - 7, cx + 8, mid - 7, cx + 8, mid + 3, cx, mid + 11, cx - 8, mid + 3], '#efe8d6', LINE, 1.4);
    gem(ctx, cx, mid + 1, 5);
  }
  if (step >= 4) {
    // tall spires left and right of the weapon
    for (const x of [l - 1, r + 1]) {
      poly(ctx, [x - 3.5, deckY - 3, x, deckY - 19, x + 3.5, deckY - 3], '#efe8d6', LINE, 1.3);
      gem(ctx, x, deckY - 21, 3);
    }
  }
}

/** Amber Tap, S = 64: things pile up around the basin. */
export function tapTrim(ctx: Ctx, S: number, step: number): void {
  const y = S - 9;
  if (step >= 1) {
    // a sack of amber
    poly(ctx, [4, y + 2, 2, y - 7, 6, y - 12, 13, y - 12, 17, y - 7, 15, y + 2], '#d9ccb0', LINE, 1.3);
    gem(ctx, 9.5, y - 13, 4);
  }
  if (step >= 2) {
    // an open chest
    ctx.fillStyle = '#7a5230';
    roundRect(ctx, S - 19, y - 8, 17, 11, 2);
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.ellipse(S - 10.5, y - 8, 7.5, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (step >= 3)
    // coin stacks along the front
    for (const [x, n] of [[22, 2], [30, 4], [38, 3]] as const)
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.ellipse(x, y + 3 - i * 3, 4.4, 2, 0, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 ? '#ffe08a' : GOLD;
        ctx.fill();
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
  if (step >= 4) for (const x of [1, S - 1]) lamp(ctx, x, y - 22, 1.2);
}

/** Frost tower, S = 64: `py` is the plinth. */
export function frostTrim(ctx: Ctx, S: number, py: number, step: number): void {
  const cx = S / 2;
  const ice = (x: number, y: number, w: number, h: number): void => {
    poly(ctx, [x - w, y, x, y - h, x + w, y], '#e4fbff', 'rgba(20,60,90,0.95)', 1.2);
    poly(ctx, [x - w * 0.3, y, x, y - h, x, y], '#ffffff');
  };
  if (step >= 1) for (const x of [cx - 25, cx + 25]) ice(x, py + 4, 4, 17);
  if (step >= 2) {
    // icicles hang from the plinth
    for (let i = 0; i < 5; i++) poly(ctx, [cx - 14 + i * 6, py + 10, cx - 11 + i * 6, py + 18 + (i % 2) * 3, cx - 8 + i * 6, py + 10], '#e4fbff', 'rgba(20,60,90,0.95)', 0.9);
  }
  if (step >= 3) for (const x of [cx - 31, cx + 31]) ice(x, py + 7, 3.4, 26);
  if (step >= 4) {
    // shards circle the spires
    for (const a of [0.15, 0.85, 1.15, 1.85]) ice(cx + Math.cos(a * Math.PI) * 27, py - 32 + Math.sin(a * Math.PI) * 8, 2.4, 8);
  }
}

/** One wall tile between x0 and x1; `top` is the front edge of its crown, `bottom` its foot. */
export function wallTrim(ctx: Ctx, x0: number, x1: number, top: number, bottom: number, step: number): void {
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = LINE;
  if (step >= 1) {
    ctx.fillStyle = '#efe8d6';
    ctx.fillRect(x0, bottom - 5, w, 3.5);
    ctx.strokeRect(x0, bottom - 5, w, 3.5);
  }
  if (step >= 2)
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = '#efe8d6';
      ctx.beginPath();
      ctx.arc(x0 + (w * (i + 0.5)) / 4, top + 4, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  if (step >= 3) gem(ctx, cx, (top + bottom) / 2, 5);
  if (step >= 4) for (const x of [x0 + 5, x1 - 5]) lamp(ctx, x, top - 4, 0.8);
}

/** Gate posts at (x, y) = top centre; the crest sits between them. */
export function gateTrim(ctx: Ctx, posts: readonly (readonly [number, number])[], cx: number, cy: number, step: number): void {
  if (step >= 1) for (const [x, y] of posts) lamp(ctx, x, y - 3, 0.9);
  if (step >= 2) {
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - 6);
    ctx.lineTo(cx + 7, cy + 6);
    ctx.moveTo(cx + 7, cy - 6);
    ctx.lineTo(cx - 7, cy + 6);
    ctx.stroke();
    ctx.strokeStyle = '#efe8d6';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  if (step >= 3) gem(ctx, cx, cy, 5);
  if (step >= 4) for (const [x, y] of posts) poly(ctx, [x - 3, y - 7, x, y - 18, x + 3, y - 7], '#ffe08a', LINE, 1.1);
}

/** Numbered plate at the foot of the building. The last levels wear gold. */
export function levelPlate(ctx: Ctx, cx: number, y: number, level: number, max: number): void {
  const text = String(level + 1);
  const gold = max > 3 && level + 1 >= max;
  const rich = gold || level >= 14;
  const w = text.length > 1 ? 17 : 13;
  ctx.save();
  ctx.scale(SPRITE_RES, SPRITE_RES);
  ctx.translate(cx, y);
  ctx.lineJoin = 'round';
  roundRect(ctx, -w / 2, -5.5, w, 11, 4);
  ctx.fillStyle = gold ? '#ffb02e' : '#1d1916';
  ctx.fill();
  ctx.strokeStyle = gold ? '#1d1916' : rich ? '#ffb02e' : '#f7f1e3';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.font = '700 9px Fredoka, "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = gold ? '#1d1916' : level >= 4 ? '#ffc658' : '#f7f1e3';
  ctx.fillText(text, 0, 0.6);
  ctx.restore();
}
