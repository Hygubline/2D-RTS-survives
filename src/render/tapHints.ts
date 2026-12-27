import { TILE } from '../config/balance';
import { CELL } from '../config/rooms';
import { homeOf, isCellFree, isFreeGrove, plannedTiles, roomCapacity } from '../sim/home';
import type { Grove, World } from '../sim/types';
import { checkUpgrade } from '../sim/world';
import { INK, PAPER, tone } from './inkStyle';
import type { ViewState } from './renderer';

type Ctx = CanvasRenderingContext2D;

/** Ground layer: the tapped tile. */
export function drawTapTile(ctx: Ctx, view: ViewState, time: number): void {
  if (view.tapTile) {
    const grow = Math.sin(time * 6) * 1.5;
    ctx.strokeStyle = '#fff6d0';
    ctx.lineWidth = 2.5;
    ctx.fillStyle = 'rgba(255,246,208,0.28)';
    const x = view.tapTile.x * TILE + 2 - grow;
    const y = view.tapTile.y * TILE + 2 - grow;
    const s = view.tapTile.size * TILE - 4 + grow * 2;
    ctx.fillRect(x, y, s, s);
    ctx.strokeRect(x, y, s, s);
  }
}

/** The cells of every room in view: one cell, one building. The own room stands out. */
export function drawRoomCells(ctx: Ctx, w: World, view: ViewState, vx0: number, vy0: number, vx1: number, vy1: number): void {
  const home = homeOf(w, view.localPlayer)?.grove;
  const planned = plannedTiles(w, w.units.get(w.players[view.localPlayer].unitId));
  const S = CELL * TILE;
  ctx.lineWidth = 1.5;
  for (const g of w.groves) {
    if (g.x0 * TILE > vx1 || (g.x1 + 1) * TILE < vx0 || g.y0 * TILE > vy1 || (g.y1 + 1) * TILE < vy0) continue;
    const mine = g === home;
    for (const c of g.cells) {
      if (!isCellFree(w, c)) continue;
      const queued = mine && planned.has(w.grid.idx(c.x, c.y));
      ctx.fillStyle = queued ? 'rgba(255,190,80,0.3)' : mine ? tone('rgba(255,248,220,0.34)', 'rgba(255,252,240,0.5)') : 'rgba(255,248,220,0.14)';
      ctx.strokeStyle = queued ? '#e39a2d' : mine ? tone('rgba(110,80,40,0.55)', 'rgba(29,25,22,0.6)') : tone('rgba(110,80,40,0.28)', 'rgba(29,25,22,0.25)');
      ctx.beginPath();
      ctx.roundRect(c.x * TILE + 3, c.y * TILE + 3, S - 6, S - 6, 7);
      ctx.fill();
      ctx.stroke();
    }
  }
}

interface View {
  viewW: number;
  viewH: number;
  zoom: number;
  toScreen(x: number, y: number): { x: number; y: number };
}

export interface SettleSign {
  grove: Grove;
  /** screen position of the sign's centre */
  x: number;
  y: number;
}

const SIGN_W = 116;
const SIGN_H = 46;

/**
 * One sign per room a homeless player can still take. Rooms outside the view keep their sign at
 * the screen edge, so the choice is always visible; it stays clear of the note and the minimap.
 */
export function settleSigns(w: World, me: number, cam: View): SettleSign[] {
  if (w.players[me].faction !== 'survivor' || w.players[me].lives <= 0 || homeOf(w, me)) return [];
  const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
  const out: SettleSign[] = [];
  for (const g of w.groves) {
    if (!isFreeGrove(w, g, me)) continue;
    const p = cam.toScreen(((g.x0 + g.x1 + 1) / 2) * TILE, ((g.y0 + g.y1 + 1) / 2) * TILE);
    const y = clamp(p.y, 112, cam.viewH - 40);
    const left = y < 290 ? 360 : y > cam.viewH - 210 ? 270 : 70;
    const sign = { grove: g, x: clamp(p.x, Math.min(left, cam.viewW - 70), cam.viewW - 70), y };
    // signs pushed to the same edge spot stack up instead of covering each other
    while (out.some((o) => Math.abs(o.x - sign.x) < SIGN_W && Math.abs(o.y - sign.y) < SIGN_H + 4)) sign.y += sign.y > cam.viewH / 2 ? -(SIGN_H + 6) : SIGN_H + 6;
    out.push(sign);
  }
  return out;
}

export function settleSignAt(w: World, me: number, cam: View, sx: number, sy: number): Grove | null {
  return settleSigns(w, me, cam).find((s) => Math.abs(s.x - sx) <= SIGN_W / 2 && Math.abs(s.y - sy) <= SIGN_H / 2)?.grove ?? null;
}

/** Above the fog (rooms are on the minimap anyway): the outline of every room still free. */
export function drawFreeRooms(ctx: Ctx, w: World, view: ViewState, cam: View, time: number): void {
  ctx.globalAlpha = 0.5 + Math.sin(time * 3) * 0.2;
  ctx.strokeStyle = '#ffd27a';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  for (const { grove: g } of settleSigns(w, view.localPlayer, cam)) ctx.strokeRect(g.x0 * TILE, g.y0 * TILE, (g.x1 - g.x0 + 1) * TILE, (g.y1 - g.y0 + 1) * TILE);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/** In screen space, over the vignette: what each free room offers. */
export function drawSettleSigns(ctx: Ctx, w: World, view: ViewState, cam: View): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { grove: g, x, y } of settleSigns(w, view.localPlayer, cam)) {
    ctx.fillStyle = tone('#fffaf0', PAPER);
    ctx.strokeStyle = tone('#3d2817', INK);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - SIGN_W / 2, y - SIGN_H / 2, SIGN_W, SIGN_H, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = tone('#3d2817', INK);
    ctx.font = '700 17px "Microsoft YaHei", sans-serif';
    ctx.fillText(`${roomCapacity(g)} 格 · ${g.doors} 门`, x, y - 8);
    ctx.font = '600 12px "Microsoft YaHei", sans-serif';
    ctx.fillText('点此安家', x, y + 12);
  }
  ctx.textBaseline = 'alphabetic';
}

/** Top layer: a bobbing arrow over every own building the player can afford to upgrade now. */
export function drawUpgradeArrows(ctx: Ctx, w: World, view: ViewState, time: number): void {
  const p = w.players[view.localPlayer];
  for (const b of w.buildings.values()) {
    if (b.owner !== p.id || checkUpgrade(w, p, b)) continue;
    const x = (b.tx + b.size) * TILE - 7;
    const y = b.ty * TILE + 2 + Math.sin(time * 4 + b.id) * 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 8);
    ctx.lineTo(x + 7, y);
    ctx.lineTo(x + 3, y);
    ctx.lineTo(x + 3, y + 7);
    ctx.lineTo(x - 3, y + 7);
    ctx.lineTo(x - 3, y);
    ctx.lineTo(x - 7, y);
    ctx.closePath();
    ctx.fillStyle = tone('#8fd66a', '#ffb02e');
    ctx.strokeStyle = tone('#3d2817', INK);
    ctx.lineWidth = 1.8;
    ctx.fill();
    ctx.stroke();
  }
}
