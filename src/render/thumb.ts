/** Small pictures of buildings for menus: the real game art, drawn once per level. */
import type { BuildingType } from '../config/balance';
import { buildingSprite, drawTurretHead, PAD, TOP, towerHeight } from './buildingSprites';
import { makeCanvas, SPRITE_RES, type Ctx } from './draw';
import { drawHarvesterLive } from './harvesterArt';
import { INK_ART, inkLayer } from './inkStyle';

const SIZE = 128;
const cache = new Map<string, string>();

/** Data URL of a square picture, building centred and filling the frame. */
export function buildingThumb(btype: BuildingType, level: number): string {
  const key = `${btype}:${level}`;
  const have = cache.get(key);
  if (have) return have;
  const spr = buildingSprite(btype, level, '#4a80c0', btype === 'wall' || btype === 'gate' ? 10 : 0, false);
  const w = spr.width / SPRITE_RES;
  const h = spr.height / SPRITE_RES;
  const S = w - PAD * 2;
  const RES = 2;
  const [cv, ctx] = makeCanvas(w * RES, h * RES);
  ctx.scale(RES, RES);
  ctx.drawImage(spr, 0, 0, w, h);
  ctx.translate(PAD, TOP);
  if (btype === 'harvester') drawHarvesterLive(ctx, S / 2, S / 2, level, 1.3, 1);
  if (btype === 'bolt' || btype === 'lance') {
    ctx.translate(S / 2, S - 8 - towerHeight(btype, level) - 5);
    if (INK_ART) inkLayer(ctx, (c) => drawTurretHead(c, btype, level, -0.4, 0, 1));
    else drawTurretHead(ctx, btype, level, -0.4, 0, 1);
  }
  const url = fitted(cv, ctx).toDataURL();
  cache.set(key, url);
  return url;
}

/** Crop to what is solidly painted (shadows and glows do not count) and fill a square with it. */
function fitted(cv: HTMLCanvasElement, ctx: Ctx): HTMLCanvasElement {
  const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
  let [x0, y0, x1, y1] = [cv.width, cv.height, 0, 0];
  for (let y = 0; y < cv.height; y++)
    for (let x = 0; x < cv.width; x++)
      if (data[(y * cv.width + x) * 4 + 3] > 200) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  const [out, o] = makeCanvas(SIZE, SIZE);
  const k = (SIZE - 8) / Math.max(1, x1 - x0, y1 - y0);
  o.translate(SIZE / 2, SIZE / 2);
  o.scale(k, k);
  o.drawImage(cv, -(x0 + x1) / 2, -(y0 + y1) / 2);
  return out;
}
