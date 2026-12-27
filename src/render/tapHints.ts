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

export interface RoomLabel {
  grove: Grove;
  /** screen position of the label's centre */
  x: number;
  y: number;
}

const LABEL_W = 62;
const LABEL_H = 28;
/** keeps an edge label clear of the HUD cards */
const EDGE_X = 48;
const EDGE_TOP = 240;
/** share of the height: below it sit the messages and the minimap */
const EDGE_LOW = 0.62;

const freeRooms = (w: World, me: number): Grove[] =>
  w.players[me].faction !== 'survivor' || w.players[me].lives <= 0 || homeOf(w, me) ? [] : w.groves.filter((g) => isFreeGrove(w, g, me));

/**
 * What a homeless player sees on the rooms still free: their size. Information only, a tap there
 * walks like anywhere else. With no free room in view, the nearest one is hinted at the edge.
 */
export function roomLabels(w: World, me: number, cam: View): RoomLabel[] {
  const all = freeRooms(w, me).map((grove) => ({ grove, ...cam.toScreen(((grove.x0 + grove.x1 + 1) / 2) * TILE, ((grove.y0 + grove.y1 + 1) / 2) * TILE) }));
  const seen = all.filter((s) => s.x > EDGE_X && s.x < cam.viewW - EDGE_X && s.y > 0 && s.y < cam.viewH);
  if (seen.length || !all.length) return seen;
  const away = (s: RoomLabel): number => Math.hypot(s.x - cam.viewW / 2, s.y - cam.viewH / 2);
  const next = all.reduce((a, b) => (away(b) < away(a) ? b : a));
  const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
  return [{ ...next, x: clamp(next.x, EDGE_X, cam.viewW - EDGE_X), y: clamp(next.y, Math.min(EDGE_TOP, cam.viewH / 2), cam.viewH * EDGE_LOW) }];
}

/** Above the fog (rooms are on the minimap anyway): the outline of every room still free. */
export function drawFreeRooms(ctx: Ctx, w: World, view: ViewState, time: number): void {
  ctx.globalAlpha = 0.5 + Math.sin(time * 3) * 0.2;
  ctx.strokeStyle = '#ffd27a';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  for (const g of freeRooms(w, view.localPlayer)) ctx.strokeRect(g.x0 * TILE, g.y0 * TILE, (g.x1 - g.x0 + 1) * TILE, (g.y1 - g.y0 + 1) * TILE);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/** In screen space, over the vignette: how many cells each free room has. */
export function drawRoomLabels(ctx: Ctx, w: World, view: ViewState, cam: View): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 15px "Microsoft YaHei", sans-serif';
  for (const { grove: g, x, y } of roomLabels(w, view.localPlayer, cam)) {
    ctx.fillStyle = tone('#fffaf0', PAPER);
    ctx.strokeStyle = tone('#3d2817', INK);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x - LABEL_W / 2, y - LABEL_H / 2, LABEL_W, LABEL_H, LABEL_H / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = tone('#3d2817', INK);
    ctx.fillText(`${roomCapacity(g)} 格`, x, y + 1);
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
