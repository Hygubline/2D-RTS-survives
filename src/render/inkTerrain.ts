/** Pen-and-paper ground and trees for the ink look. */
import { TILE } from '../config/balance';
import { type Grid, T_DIRT, T_MEADOW, T_ROCK, T_TREE, T_WATER } from '../sim/grid';
import { artRng, blobPath, GROUND_RES, makeCanvas, SPRITE_RES, type Ctx } from './draw';
import { INK, PAPER } from './inkStyle';

const LIGHT_INK = 'rgba(29,25,22,0.42)';

function line(ctx: Ctx, w: number, color = INK): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

/** Two-pass blob union: an ink rim from slightly bigger blobs, then the fill on top. */
function region(ctx: Ctx, tiles: [number, number][], salt: number, r: number, rim: number, fill: string, ink: string): void {
  for (const [grow, color] of [[rim, ink], [0, fill]] as const) {
    ctx.fillStyle = color;
    for (const [x, y] of tiles) {
      blobPath(ctx, x * TILE + 16, y * TILE + 16, r + grow, artRng(x * salt + y * 8191), 0.16, 9);
      ctx.fill();
    }
  }
}

export function inkChunk(g: Grid, ox: number, oy: number, tiles: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(tiles * TILE * GROUND_RES, tiles * TILE * GROUND_RES);
  ctx.scale(GROUND_RES, GROUND_RES);
  ctx.translate(-ox * TILE, -oy * TILE);
  ctx.lineCap = 'round';
  ctx.fillStyle = PAPER;
  ctx.fillRect(ox * TILE, oy * TILE, tiles * TILE, tiles * TILE);
  const of = (...types: number[]): [number, number][] => {
    const out: [number, number][] = [];
    for (let y = oy - 1; y <= oy + tiles; y++) for (let x = ox - 1; x <= ox + tiles; x++) if (g.inBounds(x, y) && types.includes(g.terrain[g.idx(x, y)])) out.push([x, y]);
    return out;
  };
  region(ctx, of(T_TREE), 31, 21, 0, '#cfc8b8', '#cfc8b8');
  region(ctx, of(T_DIRT, T_ROCK), 53, 21.5, 1.1, '#ebe3d0', LIGHT_INK);
  region(ctx, of(T_WATER), 19, 24, 1.9, '#d9d6cd', INK);
  for (let y = oy - 1; y <= oy + tiles; y++) for (let x = ox - 1; x <= ox + tiles; x++) if (g.inBounds(x, y)) detail(ctx, g, x, y);
  return c;
}

function detail(ctx: Ctx, g: Grid, x: number, y: number): void {
  const t = g.terrain[g.idx(x, y)];
  const r = artRng(x * 92821 + y * 68917 + 5);
  const px = x * TILE;
  const py = y * TILE;
  if (t === T_WATER) {
    // engraved ripples: broken horizontal lines
    for (let i = 0; i < 4; i++) {
      const wy = py + 4 + i * 8;
      const wx = px + r() * 16;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 5, wy - 2, wx + 9 + r() * 8, wy);
      line(ctx, 1, i % 2 ? LIGHT_INK : INK);
    }
  } else if (t === T_DIRT) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = LIGHT_INK;
      ctx.beginPath();
      ctx.arc(px + r() * TILE, py + r() * TILE, 0.5 + r() * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (t === T_ROCK) {
    boulder(ctx, px + 10 + r() * 12, py + 14 + r() * 8, 9 + r() * 5, r);
  } else if (t !== T_TREE) {
    // sparse tufts: empty paper is what makes the lines read
    const n = t === T_MEADOW ? 2 : r() < 0.55 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const gx = px + r() * TILE;
      const gy = py + r() * TILE;
      ctx.beginPath();
      for (let k = -1; k <= 1; k++) {
        ctx.moveTo(gx + k, gy);
        ctx.quadraticCurveTo(gx + k * 1.5, gy - 3, gx + k * 3, gy - 5 - r() * 2);
      }
      line(ctx, 0.9, LIGHT_INK);
      if (t === T_MEADOW) {
        ctx.beginPath();
        ctx.arc(gx + 6, gy - 5, 1.7, 0, Math.PI * 2);
        ctx.fillStyle = PAPER;
        ctx.fill();
        line(ctx, 0.9);
      }
    }
  }
}

function boulder(ctx: Ctx, x: number, y: number, s: number, r: () => number): void {
  blobPath(ctx, x, y, s, r, 0.16, 7, 0.8);
  ctx.fillStyle = PAPER;
  ctx.fill();
  line(ctx, 1.7);
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    ctx.moveTo(x + s * (0.1 + i * 0.18), y + s * 0.5);
    ctx.lineTo(x + s * (0.3 + i * 0.16), y - s * (0.1 - i * 0.08));
  }
  line(ctx, 0.9);
}

/** Tree sprite in ink. Same variants, size and trunk base as the painted trees. */
export function inkTree(variant: number, W: number, H: number): HTMLCanvasElement {
  const [cv, ctx] = makeCanvas(W * SPRITE_RES, H * SPRITE_RES);
  ctx.scale(SPRITE_RES, SPRITE_RES);
  ctx.lineCap = ctx.lineJoin = 'round';
  const r = artRng(variant * 1013 + 77);
  const bx = W / 2;
  const by = H - 14;
  // cast shadow as a few flat strokes
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    ctx.moveTo(bx - 8 + i * 4, by + 1 + i * 1.8);
    ctx.lineTo(bx + 20 - i * 2, by + 1 + i * 1.8);
  }
  line(ctx, 1, LIGHT_INK);
  if (variant === 4 || variant === 5) return pine(ctx, cv, bx, by, r);
  ctx.beginPath();
  ctx.moveTo(bx - 4, by);
  ctx.quadraticCurveTo(bx - 2, by - 12, bx - 2, by - 26);
  ctx.lineTo(bx + 3, by - 26);
  ctx.quadraticCurveTo(bx + 3, by - 12, bx + 6, by);
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.fill();
  if (variant >= 6) return bareTree(ctx, cv, bx, by, r);
  const cy = by - 40;
  const lobes: [number, number, number][] = [];
  const n = 7 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.5;
    lobes.push([bx + Math.cos(a) * 14, cy + Math.sin(a) * 11, 9 + r() * 5]);
  }
  lobes.push([bx, cy, 15]);
  for (const [x, y, s] of lobes) {
    ctx.beginPath();
    ctx.arc(x, y, s + 1.7, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
  }
  ctx.save();
  const crown = new Path2D();
  for (const [x, y, s] of lobes) {
    crown.moveTo(x + s, y);
    crown.arc(x, y, s, 0, Math.PI * 2);
  }
  ctx.fillStyle = PAPER;
  ctx.fill(crown);
  ctx.clip(crown);
  // hatching on the shaded lower right
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const x = bx - 14 + i * 3;
    ctx.moveTo(x, cy + 26);
    ctx.lineTo(x + 16, cy + 6 - i * 0.9);
  }
  line(ctx, 1.1);
  // leaf scallops
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    const x = bx + (r() - 0.6) * 32;
    const y = cy + (r() - 0.75) * 24;
    ctx.moveTo(x - 3, y);
    ctx.quadraticCurveTo(x, y + 3.4, x + 3, y);
  }
  line(ctx, 1);
  ctx.restore();
  return cv;
}

/** Solid black pines are the dark accents of the forest. */
function pine(ctx: Ctx, cv: HTMLCanvasElement, bx: number, by: number, r: () => number): HTMLCanvasElement {
  ctx.fillStyle = INK;
  ctx.fillRect(bx - 2.5, by - 14, 5, 14);
  for (let i = 0; i < 4; i++) {
    const w = 25 - i * 5;
    const top = by - 34 - i * 13;
    ctx.beginPath();
    ctx.moveTo(bx, top);
    ctx.quadraticCurveTo(bx + w * 0.4, top + 14, bx + w, top + 22);
    ctx.quadraticCurveTo(bx, top + 28, bx - w, top + 22);
    ctx.quadraticCurveTo(bx - w * 0.4, top + 14, bx, top);
    ctx.fillStyle = INK;
    ctx.fill();
    line(ctx, 1.4, PAPER);
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const x = bx - w * 0.55 + k * w * 0.22 + r();
      ctx.moveTo(x, top + 20);
      ctx.lineTo(x + 2.5, top + 14);
    }
    line(ctx, 0.9, 'rgba(247,241,227,0.7)');
  }
  return cv;
}

function bareTree(ctx: Ctx, cv: HTMLCanvasElement, bx: number, by: number, r: () => number): HTMLCanvasElement {
  const branch = (x: number, y: number, a: number, len: number, w: number): void => {
    const x2 = x + Math.cos(a) * len;
    const y2 = y + Math.sin(a) * len;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo((x + x2) / 2 + (r() - 0.5) * 5, (y + y2) / 2, x2, y2);
    line(ctx, w);
    if (w < 1.2) return;
    branch(x2, y2, a - 0.35 - r() * 0.35, len * 0.74, w * 0.66);
    branch(x2, y2, a + 0.35 + r() * 0.35, len * 0.74, w * 0.66);
  };
  branch(bx, by - 22, -Math.PI / 2, 17, 4);
  return cv;
}
