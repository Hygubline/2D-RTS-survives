/**
 * Simple controls: tap an empty tile to build, tap a building to upgrade it, tap the ground to walk.
 * Everything ends in the same Commands as the classic controls, so rules, AI and lockstep are untouched.
 */
import { BUILDINGS, TILE, type BuildingType } from '../config/balance';
import { settleSignAt } from '../render/tapHints';
import type { Grove, Order, Unit } from '../sim/types';
import { CELL } from '../config/rooms';
import { anchorFor, bodyOf, groveAt, homeOf, plannedTiles, sealPlan, shelterSpot, suggestGrove } from '../sim/home';
import { buildingCenter } from '../sim/world';
import type { CardButton } from './commands';
import type { GameHost, Input } from './input';
import { TapMenu } from './tapMenu';
import { armyIds, damagedOwn, menuModel, resolveTap, upgradeGroup, type MenuState } from './tapModel';

const GREEN = '#9fffb0';
const RED = '#ff6a6a';
const GOLD = '#ffe08a';
/** 1 s: longer than any lockstep command delay */
const JOB_LANDING_TICKS = 20;
const NO_JOB = -1000;

export class SimpleControls {
  private readonly menu = new TapMenu();
  private state: MenuState | null = null;
  private lastJobTick = NO_JOB;
  private readonly quick = document.getElementById('quickbar') as HTMLElement;

  constructor(private readonly g: GameHost, private readonly input: Input) {
    this.menu.onPick = (c) => this.pick(c);
    this.menu.onHover = (c, el) => this.hover(c, el);
    this.quick.addEventListener('click', (e) => this.act((e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.tap ?? ''));
    // the objective note carries one-tap helpers ("pick a spot for me", "seal the gaps")
    document.getElementById('objectives')!.addEventListener('click', (e) => this.act((e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.tap ?? ''));
  }

  get open(): boolean {
    return this.state !== null;
  }

  private get me(): number {
    return this.input.me;
  }

  private warden(): Unit | undefined {
    return bodyOf(this.g.world, this.g.world.players[this.me]);
  }

  /** Close the menu. Leaves the classic controls' selection and placement alone when none is open. */
  close(): void {
    if (this.g.view.simple) this.g.view.selection.clear();
    if (!this.state) return;
    this.state = null;
    this.g.view.tapTile = null;
    this.g.view.placement = null;
    this.menu.hide();
  }

  /** A tap (press and release without dragging) on the battlefield. */
  tap(sx: number, sy: number): void {
    const wasOpen = this.open;
    this.close();
    const w = this.g.cam.toWorld(sx, sy);
    const target = this.input.pick(sx, sy);
    if (this.input.isHunter()) return this.input.contextOrder(sx, sy, false);
    const room = settleSignAt(this.g.world, this.me, this.g.cam, sx, sy);
    if (room) return this.visit(room);
    const intent = resolveTap(this.g.world, this.me, target, Math.floor(w.x / TILE), Math.floor(w.y / TILE));
    const u = this.warden();
    switch (intent.do) {
      case 'menu':
        if (!u && intent.menu.kind !== 'building' && intent.menu.kind !== 'army') return this.g.toast('你的守夜人尚未复活', 'warn');
        // tapping outside while a menu is open only closes that menu
        if (wasOpen && intent.menu.kind === 'outside') return;
        return this.show(intent.menu);
      case 'inspect':
        this.g.view.selection.add(intent.id);
        return;
      case 'help':
        if (u) this.order({ type: 'repair', targetId: intent.targetId }, w.x, w.y, GOLD);
        return;
      case 'attack': {
        const army = armyIds(this.g.world, this.me);
        const ids = army.length ? army : u ? [u.id] : [];
        if (ids.length) this.g.issue({ t: 'order', unitIds: ids, order: { type: 'attack', targetId: intent.targetId }, queue: false });
        this.mark(w.x, w.y, RED);
        return;
      }
      case 'move':
        // tapping away from an open menu only closes it; it must not send the warden outside
        if (!wasOpen && u) this.walk(w.x, w.y);
    }
  }

  /** Tapping a room's sign looks at that room and offers to settle there. */
  private visit(room: Grove): void {
    const spot = shelterSpot(this.g.world, room);
    if (!spot) return this.g.toast('这间房现在住不进去', 'warn');
    if (!this.warden()) return this.g.toast('你的守夜人尚未复活', 'warn');
    this.g.cam.follow = false;
    this.g.cam.centerOn((room.cx + 0.5) * TILE, (room.cy + 0.5) * TILE);
    this.show({ kind: 'settle', tx: room.cx, ty: room.cy, spot });
  }

  private show(m: MenuState): void {
    this.state = m;
    if (m.kind === 'building' || m.kind === 'army') this.g.view.selection.add(m.id);
    else this.g.view.tapTile = { x: m.tx, y: m.ty, size: this.tapSize(m) };
    this.update();
  }

  /** Per frame: keep the open menu's prices, progress and position current. */
  update(): void {
    if (this.quick.hidden === this.quickVisible()) this.quick.hidden = !this.quickVisible();
    if (!this.quick.hidden) {
      const army = armyIds(this.g.world, this.me).length > 0;
      this.quick.querySelector<HTMLElement>('[data-tap="find"]')!.hidden = this.g.cam.follow;
      for (const el of this.quick.querySelectorAll<HTMLElement>('.army')) el.hidden = !army;
    }
    const m = this.state;
    if (!m) return;
    const model = this.g.isOver() ? null : menuModel(this.g.world, this.me, m);
    if (!model) return this.close();
    const box = this.anchorBox(m);
    const a = this.g.cam.toScreen(box.x, box.y0);
    const b = this.g.cam.toScreen(box.x, box.y1);
    this.menu.render(model, a.x, a.y, b.y);
  }

  private quickVisible(): boolean {
    return this.input.controls === 'simple' && !this.input.isHunter() && !this.g.isOver();
  }

  private anchorBox(m: MenuState): { x: number; y0: number; y1: number } {
    if (m.kind === 'building') {
      const b = this.g.world.buildings.get(m.id)!;
      return { x: buildingCenter(b).x, y0: b.ty * TILE - (b.size === 1 ? 14 : 26), y1: (b.ty + b.size) * TILE };
    }
    if (m.kind === 'army') {
      const u = this.g.world.units.get(m.id)!;
      return { x: u.x, y0: u.y - 34, y1: u.y + 10 };
    }
    const size = this.tapSize(m);
    return { x: (m.tx + size / 2) * TILE, y0: m.ty * TILE, y1: (m.ty + size) * TILE };
  }

  /** Tiles the tapped spot covers: a whole cell in the own room, else one tile. */
  private tapSize(m: MenuState): number {
    return m.kind === 'build' && homeOf(this.g.world, this.me)?.grove ? CELL : 1;
  }

  /** Letter keys pick from the open menu. Returns true when the key was used. */
  key(k: string): boolean {
    const c = this.menu.entryForKey(k);
    if (c) this.pick(c);
    return !!c;
  }

  private hover(c: CardButton | null, el: HTMLButtonElement | null): void {
    const m = this.state;
    this.g.view.placement = null;
    this.g.showTip(c, el);
    if (!c || !m || !('tx' in m)) return;
    const bt: BuildingType | null = c.action === 'tap:settle' ? 'shelter' : c.action.startsWith('build:') ? (c.action.slice(6) as BuildingType) : null;
    const at = m.kind === 'settle' && bt ? m.spot : bt ? this.anchor(bt, m.tx, m.ty) : null;
    if (bt && at) this.g.view.placement = { btype: bt, tx: at.x, ty: at.y };
  }

  private anchor(bt: BuildingType, tx: number, ty: number): { x: number; y: number } | null {
    return anchorFor(this.g.world, homeOf(this.g.world, this.me), bt, tx, ty, plannedTiles(this.g.world, this.warden()));
  }

  private pick(c: CardButton): void {
    const m = this.state;
    if (!m) return;
    if (!c.enabled) {
      const p = this.g.world.players[this.me];
      const short = c.reason === '琥珀不足' && c.cost ? `琥珀不足，还差 ${Math.ceil(c.cost - p.amber)}` : c.reason;
      if (short) this.g.toast(short, 'warn');
      return;
    }
    if (c.action.startsWith('build:') && 'tx' in m) {
      const bt = c.action.slice(6) as BuildingType;
      const at = this.anchor(bt, m.tx, m.ty);
      if (at) this.build(bt, at.x, at.y);
      return this.close();
    }
    if (c.action.startsWith('tap:')) return this.act(c.action.slice(4));
    if (c.action === 'repairSel' && m.kind === 'building') {
      const b = this.g.world.buildings.get(m.id);
      if (b) this.order({ type: 'repair', targetId: b.id }, buildingCenter(b).x, buildingCenter(b).y, GOLD);
      return this.close();
    }
    // upgrade, cancel, train and demolish act on the tapped building, like the command card
    this.input.runAction(c.action);
  }

  /** One-tap helpers, from a menu, the quick bar or the objective note. */
  private act(what: string): void {
    const m = this.state;
    if (what === 'upgradeAll' && m?.kind === 'building') {
      const b = this.g.world.buildings.get(m.id);
      if (b) this.g.issue({ t: 'upgrade', buildingIds: upgradeGroup(this.g.world, b).map((o) => o.id) });
      return;
    }
    if (what === 'settle') this.settle(m?.kind === 'settle' ? m.spot : null);
    else if (what === 'seal') this.seal();
    else if (what === 'repairAll') damagedOwn(this.g.world, this.me).forEach((b) => this.order({ type: 'repair', targetId: b.id }, buildingCenter(b).x, buildingCenter(b).y, GOLD));
    else if (what === 'walk' && m && 'tx' in m) this.walk((m.tx + 0.5) * TILE, (m.ty + 0.5) * TILE);
    else if (what === 'find') this.input.focusOwn();
    else if (what === 'armyAttack') this.armyAttack();
    else if (what === 'armyRecall') this.armyRecall();
    else return;
    this.close();
  }

  private settle(spot: { x: number; y: number } | null): void {
    const u = this.warden();
    if (!u) return this.g.toast('你的守夜人尚未复活', 'warn');
    const g = spot ? null : suggestGrove(this.g.world, this.me, u);
    const at = spot ?? (g && shelterSpot(this.g.world, g));
    if (!at) return this.g.toast('没有空房间了，点一块开阔的地面安家', 'warn');
    this.g.issue({ t: 'order', unitIds: [u.id], order: { type: 'build', btype: 'shelter', tx: at.x, ty: at.y }, queue: false });
    // then stand in the aisle: from there everything in the room is within reach
    const room = groveAt(this.g.world, at.x, at.y);
    if (room) this.g.issue({ t: 'order', unitIds: [u.id], order: { type: 'move', x: (room.cx + 0.5) * TILE, y: (room.cy + 0.5) * TILE }, queue: true });
    this.mark((at.x + 1.5) * TILE, (at.y + 1.5) * TILE, GREEN);
    this.g.toast('守夜人正赶去安家', 'good');
  }

  private seal(): void {
    const u = this.warden();
    const home = homeOf(this.g.world, this.me);
    if (!u || !home) return this.g.toast(u ? '先安个家' : '你的守夜人尚未复活', 'warn');
    const steps = sealPlan(this.g.world, home, u, plannedTiles(this.g.world, u));
    if (!steps.length) return this.g.toast('门口已经封好，或正在施工', 'info');
    let queue = this.busy(u);
    for (const s of steps) {
      this.g.issue({ t: 'order', unitIds: [u.id], order: { type: 'build', btype: s.btype, tx: s.x, ty: s.y }, queue });
      this.mark((s.x + 0.5) * TILE, (s.y + 0.5) * TILE, GREEN);
      queue = true;
    }
    this.lastJobTick = this.g.world.tick;
  }

  private build(bt: BuildingType, tx: number, ty: number): void {
    const half = BUILDINGS[bt].size / 2;
    this.order({ type: 'build', btype: bt, tx, ty }, (tx + half) * TILE, (ty + half) * TILE, GREEN);
  }

  /** Working, or given a job so recently that the command (delayed online) has not landed yet. */
  private busy(u: Unit): boolean {
    const since = this.g.world.tick - this.lastJobTick;
    return (since >= 0 && since < JOB_LANDING_TICKS) || u.orders.some((o) => o.type === 'build' || o.type === 'repair');
  }

  /** Give the warden a job; jobs line up instead of replacing each other. */
  private order(order: Order, x: number, y: number, color: string): void {
    const u = this.warden();
    if (!u) return this.g.toast('你的守夜人尚未复活', 'warn');
    this.g.issue({ t: 'order', unitIds: [u.id], order, queue: this.busy(u) });
    this.lastJobTick = this.g.world.tick;
    this.mark(x, y, color);
  }

  private walk(x: number, y: number): void {
    const u = this.warden();
    if (!u) return;
    this.g.issue({ t: 'order', unitIds: [u.id], order: { type: 'move', x, y }, queue: false });
    this.lastJobTick = NO_JOB;
    this.mark(x, y, GREEN);
  }

  private armyAttack(): void {
    const w = this.g.world;
    const ids = armyIds(w, this.me);
    if (!ids.length) return;
    const seen = [...w.units.values()].find((u) => u.alive && u.utype === 'hunter' && this.g.view.persp.seesUnit(w, u));
    const to = seen ?? { x: (w.lair.x + 0.5) * TILE, y: (w.lair.y + 0.5) * TILE };
    this.g.issue({ t: 'order', unitIds: ids, order: { type: 'attackMove', x: to.x, y: to.y }, queue: false });
    this.g.toast(seen ? '全军出击！' : '没看见噬林魔，全军向巢穴推进', 'good');
  }

  private armyRecall(): void {
    const w = this.g.world;
    const ids = armyIds(w, this.me);
    const home = homeOf(w, this.me);
    const to = home ? buildingCenter(home.shelter) : this.warden();
    if (!ids.length || !to) return;
    this.g.issue({ t: 'order', unitIds: ids, order: { type: 'move', x: to.x, y: to.y + (home ? 2 * TILE : 0) }, queue: false });
    this.g.toast('全军回家', 'info');
  }

  private mark(x: number, y: number, color: string): void {
    this.g.view.markers.push({ x, y, t: 0, color });
  }
}
