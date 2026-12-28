/**
 * "Ink and lamplight" look: black line art on paper where only fire and amber keep a colour.
 * The game's look; the older storybook colours are still there under `?art=story`.
 */
import type { BuildingType } from '../config/balance';
import { BUILDINGS, TILE } from '../config/balance';
import { lookOf } from '../config/levels';
import type { Building, World } from '../sim/types';
import { buildingCenter } from '../sim/world';
import { glow, hexToRgb, makeCanvas, SPRITE_RES, type Ctx } from './draw';
import type { Perspective } from './perspective';

export const INK = '#1d1916';
export const PAPER = '#f7f1e3';
const INK_RGB = [29, 25, 22] as const;
const PAPER_RGB = [247, 241, 227] as const;

/** Fixed for the page's lifetime: cached sprites are painted in one style only. */
export const INK_ART = typeof location !== 'undefined' && new URLSearchParams(location.search).get('art') !== 'story';

const HATCH = 5 * SPRITE_RES;

/** Buildings that burn or hold amber keep it from the start; the rest earn it with their first upgrade. */
const LIT = new Set<BuildingType>(['harvester', 'lance', 'altar', 'mystery']);
export const keepsAmber = (t: BuildingType, level: number): boolean => level >= 1 || LIT.has(t);

/**
 * Crystal, runes and spring water were blue, violet or green. On top-tier buildings they are lit
 * from inside, so the most expensive one is also the most radiant. 0 = plain ink, 1 = full light.
 * The frost tower stays white: cold is its identity.
 */
export function gemLight(t: BuildingType, level: number): number {
  if (t === 'frost' || LIT.has(t)) return 0;
  if (t === 'repair') return [0.25, 0.6, 1][level] ?? 1;
  return level > 0 && lookOf(t, level).look === lookOf(t, BUILDINGS[t].levels.length - 1).look ? 1 : 0;
}

/** Overlay colours (arrows, rings, bars) come in pairs: painted look, ink look. */
export const tone = (story: string, ink: string): string => (INK_ART ? ink : story);

const tints = new Map<string, string>();

function rgbaOf(css: string): [number, number, number, number] | null {
  if (/^#[0-9a-f]{6}$/i.test(css)) return [...hexToRgb(css), 1];
  const n = css.startsWith('rgb') ? css.match(/[\d.]+/g)?.map(Number) : undefined;
  return n && n.length >= 3 ? [n[0], n[1], n[2], n[3] ?? 1] : null;
}

const EMBER_RGB = [255, 138, 31] as const;
/** Opaque colours stay hex: `glow` and `shade` only understand that form. */
const toCss = (rgb: readonly number[], a: number): string => (a >= 1 ? `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}` : `rgba(${rgb.join(',')},${a})`);

const hueOf = (r: number, g: number, b: number): number => (60 * (g - b)) / (r - b);

/** Hue of fire and amber: roughly orange to golden yellow. */
export function isWarm(css: string): boolean {
  const c = rgbaOf(css);
  if (!c) return false;
  const [r, g, b] = c;
  if (r < 200 || r < g || g <= b || (r - b) / r < 0.3) return false;
  const hue = hueOf(r, g, b);
  return hue >= 16 && hue <= 56;
}

/** The ink version of any overlay colour: fire stays fire, light turns to paper, the rest to ink. */
export function inkOf(css: string): string {
  let out = tints.get(css);
  if (out) return out;
  const c = rgbaOf(css);
  if (!c) out = css;
  // reddish fire is pulled to one ember orange, so nothing on screen looks pink or red
  else if (isWarm(css)) out = hueOf(c[0], c[1], c[2]) < 26 ? toCss(EMBER_RGB, c[3]) : css;
  else {
    const light = (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255 > 0.55;
    out = toCss(light ? PAPER_RGB : INK_RGB, c[3]);
  }
  tints.set(css, out);
  return out;
}

export const tint = (css: string): string => (INK_ART ? inkOf(css) : css);

/** The one warm spot on the shelter: light in the doorway and the lantern. (cx, cy) is its centre. */
export function drawHearth(ctx: Ctx, cx: number, cy: number, t: number): void {
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(cx - 6, cy + 26);
  ctx.lineTo(cx - 6, cy + 16);
  ctx.quadraticCurveTo(cx, cy + 8, cx + 6, cy + 16);
  ctx.lineTo(cx + 6, cy + 26);
  ctx.fill();
  ctx.fillRect(cx - 31, cy + 3, 4, 5);
  const flicker = 0.55 + Math.sin(t * 7) * 0.06;
  glow(ctx, cx, cy + 20, 20, '#ff9a1f', flicker);
  glow(ctx, cx - 29, cy + 5, 11, '#ff9a1f', flicker);
}

/** Fire and amber colours: strongly saturated yellow-orange, and bright. */
function isAmber(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const sat = (max - Math.min(r, g, b)) / (max || 1);
  return max > 205 && sat > 0.5 && r >= g && g > r * 0.52 && g > b;
}

/** Blue, green or violet, and not just a grey with a tinge. */
function isCool(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  return r < max && (max - Math.min(r, g, b)) / (max || 1) > 0.14;
}

/**
 * Redraw a painted sprite as pen work: darks become solid ink, mid tones become diagonal
 * hatching, lights become bare paper. Runs once per cached sprite.
 */
export function inkify(src: HTMLCanvasElement, amber: boolean, gems = 0): HTMLCanvasElement {
  const { width: w, height: h } = src;
  const [out, ctx] = makeCanvas(w, h);
  const img = src.getContext('2d')!.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      if (d[k + 3] < 8) continue;
      const [r, g, b] = [d[k], d[k + 1], d[k + 2]];
      if (amber && isAmber(r, g, b)) continue;
      const l = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
      if (gems && l > 0.4 && isCool(r, g, b)) {
        const k = Math.min(1, (l - 0.4) / 0.5); // facets keep their shading
        const lit = [236 + 19 * k, 142 + 85 * k, 28 + 132 * k];
        for (let i = 0; i < 3; i++) d[(y * w + x) * 4 + i] = PAPER_RGB[i] + (lit[i] - PAPER_RGB[i]) * gems;
        continue;
      }
      // hatching keeps its world size at any sprite resolution
      const hatch = (x + y) % HATCH < SPRITE_RES;
      const cross = (x - y + HATCH * 1000) % HATCH < SPRITE_RES;
      const dark = l < 0.27 || (l < 0.36 && (hatch || cross)) || (l < 0.5 && hatch);
      const c = dark ? INK_RGB : PAPER_RGB;
      // keep a little of the original anti-aliasing so outlines stay smooth
      const mix = dark || l > 0.5 ? 1 : 0.94;
      d[k] = c[0] * mix;
      d[k + 1] = c[1] * mix;
      d[k + 2] = c[2] * mix;
    }
  ctx.putImageData(img, 0, 0);
  return out;
}

const LAYER = 192;
let layer: [HTMLCanvasElement, Ctx] | null = null;

/** Draw something animated through a greyscale pass. The origin sits at the caller's current origin. */
export function inkLayer(ctx: Ctx, paint: (c: Ctx) => void): void {
  layer ??= makeCanvas(LAYER, LAYER);
  const [cv, c] = layer;
  const ox = LAYER / 2;
  const oy = LAYER * 0.7;
  const RES = 2; // stay crisp when zoomed in
  if (cv.width !== LAYER * RES) cv.width = cv.height = LAYER * RES;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, cv.width, cv.height);
  c.setTransform(RES, 0, 0, RES, ox * RES, oy * RES);
  c.save();
  paint(c);
  c.restore();
  ctx.save();
  ctx.filter = 'grayscale(1) contrast(1.35) brightness(1.18)';
  ctx.drawImage(cv, -ox, -oy, LAYER, LAYER);
  ctx.restore();
}

interface Cel {
  canvas: HTMLCanvasElement;
  at: number;
}

const CEL = 112;
const CEL_HOLD = 0.1;
const MAX_CELS = 160;
const cels = new Map<number, Cel>();

/**
 * inkLayer for small parts that appear in large numbers (turret heads). The colour filter is the
 * slow bit, so each part holds its drawing for a tenth of a second, like hand-drawn animation;
 * `live` redraws every frame for the moment of firing. Origin in the middle, CEL px across.
 */
export function inkCel(ctx: Ctx, id: number, time: number, live: boolean, paint: (c: Ctx) => void): void {
  let cel = cels.get(id);
  if (!cel) {
    if (cels.size >= MAX_CELS) cels.clear();
    cel = { canvas: makeCanvas(CEL * SPRITE_RES, CEL * SPRITE_RES)[0], at: -1 };
    cels.set(id, cel);
  }
  if (live || cel.at < 0 || time < cel.at || time - cel.at >= CEL_HOLD) {
    // spread the redraws over frames instead of refreshing every tower at once
    cel.at = cel.at < 0 ? time - ((id * 0.037) % CEL_HOLD) : time;
    const c = cel.canvas.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cel.canvas.width, cel.canvas.height);
    c.setTransform(SPRITE_RES, 0, 0, SPRITE_RES, (CEL / 2) * SPRITE_RES, (CEL / 2) * SPRITE_RES);
    inkLayer(c, paint);
  }
  ctx.drawImage(cel.canvas, -CEL / 2, -CEL / 2, CEL, CEL);
}

interface Light {
  x: number;
  y: number;
  r: number;
}

/** Radius in tiles a building lights up. Upgrading a home visibly pushes the dark back. */
function lightRadius(b: Building): number {
  switch (b.btype) {
    case 'shelter':
      return 7;
    case 'harvester':
      return 3.4 + b.level * 0.22;
    case 'altar':
      return 8 + b.charge * 8;
    case 'lance':
      return 3.2 + b.level * 0.1;
    case 'wall':
      return 0;
    case 'gate':
      return 1.6 + b.level * 0.09;
    default:
      return 2.2 + lookOf(b.btype, b.level).look * 0.5;
  }
}

const LANTERN_RADIUS = 3.6;
/** the light map is soft, so a quarter of the screen resolution is plenty */
const SCALE = 4;
const DARK = '#89837b';
let spot: HTMLCanvasElement | null = null;

function spotSprite(): HTMLCanvasElement {
  if (spot) return spot;
  const R = 64;
  const [c, x] = makeCanvas(R * 2, R * 2);
  const g = x.createRadialGradient(R, R, 0, R, R, R);
  g.addColorStop(0, '#ffdc96');
  g.addColorStop(0.35, '#ffe7b6');
  g.addColorStop(0.62, '#f3e2c0');
  g.addColorStop(1, DARK);
  x.fillStyle = g;
  x.beginPath();
  x.arc(R, R, R, 0, Math.PI * 2);
  x.fill();
  spot = c;
  return c;
}

/** Multiplies the night over the scene and opens warm pools around every lamp the player may see. */
export class LampLight {
  private map: [HTMLCanvasElement, Ctx] | null = null;

  draw(ctx: Ctx, w: World, persp: Perspective, cam: { x: number; y: number; zoom: number; viewW: number; viewH: number }, dpr: number, time: number): void {
    const W = Math.ceil(cam.viewW / SCALE);
    const H = Math.ceil(cam.viewH / SCALE);
    if (!this.map || this.map[0].width !== W || this.map[0].height !== H) this.map = makeCanvas(W, H);
    const [cv, m] = this.map;
    m.globalCompositeOperation = 'source-over';
    m.fillStyle = DARK;
    m.fillRect(0, 0, W, H);
    m.globalCompositeOperation = 'lighten';
    const k = cam.zoom / SCALE;
    const sprite = spotSprite();
    for (const l of this.lights(w, persp, time)) {
      const x = (l.x - cam.x) * k;
      const y = (l.y - cam.y) * k;
      const r = l.r * k;
      if (x + r < 0 || y + r < 0 || x - r > W || y - r > H) continue;
      m.drawImage(sprite, x - r, y - r, r * 2, r * 2);
    }
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(cv, 0, 0, W * SCALE, H * SCALE);
    ctx.restore();
  }

  private lights(w: World, persp: Perspective, time: number): Light[] {
    const out: Light[] = [];
    for (const b of w.buildings.values()) {
      const r = lightRadius(b);
      if (!r || !persp.seesBuildingDetail(w, b)) continue;
      const c = buildingCenter(b);
      out.push({ x: c.x, y: c.y, r: r * TILE * (1 + Math.sin(time * 5 + b.id * 1.7) * 0.012) });
    }
    for (const u of w.units.values())
      if (u.alive && u.utype === 'survivor' && persp.seesUnit(w, u)) out.push({ x: u.x, y: u.y - 8, r: LANTERN_RADIUS * TILE });
    return out;
  }
}
