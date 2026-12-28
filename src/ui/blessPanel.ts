import { BLESS, BLESS_ODDS, BLESSINGS, type BlessingId } from '../config/blessings';
import type { World } from '../sim/types';
import { ICONS } from './icons';

/**
 * Three cards at the lower edge while a choice is open, and the row of blessings already held.
 * The night goes on behind them, so they stay out of the middle and can be folded away.
 */
export class BlessPanel {
  private readonly el = document.getElementById('bless') as HTMLElement;
  private readonly heldEl = document.getElementById('blessings') as HTMLElement;
  private dealt = -1;
  private sentAt = -1;
  private cards: readonly BlessingId[] = [];
  private folded = false;
  private heldSig = '';
  onPick: (id: BlessingId) => void = () => {};
  /** a held blessing was tapped: say what it does */
  onAsk: (text: string) => void = () => {};

  constructor() {
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('.bl-fold')) return this.fold(!this.folded);
      const id = t.closest<HTMLElement>('button[data-bless]')?.dataset.bless;
      if (id) this.pick(id as BlessingId);
    });
    this.heldEl.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-held]')?.dataset.held as BlessingId | undefined;
      if (id) this.onAsk(`祝福【${BLESSINGS[id].name}】：${BLESSINGS[id].desc}`);
    });
  }

  /** Number keys take a card. Returns true when the key was used. */
  key(k: string): boolean {
    const id = this.el.hidden || this.folded ? undefined : this.cards[Number(k) - 1];
    if (id) this.pick(id);
    return !!id;
  }

  private pick(id: BlessingId): void {
    this.sentAt = this.dealt; // hide at once; online the answer takes a moment
    this.el.hidden = true;
    this.onPick(id);
  }

  private fold(on: boolean): void {
    this.folded = on;
    this.el.classList.toggle('folded', on);
    this.el.querySelector('.bl-fold')!.textContent = on ? '展开' : '收起';
  }

  update(world: World, me: number, over: boolean): void {
    const p = world.players[me];
    const o = over ? null : p.offer;
    this.showHeld(over ? [] : p.blessings);
    if (!o) {
      this.el.hidden = true;
      this.dealt = this.sentAt = -1;
      return;
    }
    if (o.since !== this.dealt) this.deal(o.cards, o.since);
    this.el.hidden = this.sentAt === o.since;
    if (this.el.hidden) return;
    const left = Math.max(0, o.until - world.time);
    const text = `${Math.ceil(left)} 秒`;
    const clock = this.el.querySelector('.bl-left')!;
    if (clock.textContent !== text) clock.textContent = text;
    this.el.querySelector<HTMLElement>('.bl-time i')!.style.width = `${(left / BLESS.wait) * 100}%`;
  }

  private deal(cards: readonly BlessingId[], since: number): void {
    this.dealt = since;
    this.cards = cards;
    this.el.innerHTML = `<header><b>选一个祝福</b><span class="bl-left"></span><button class="bl-fold"></button></header><div class="bl-time"><i></i></div><div class="bl-cards">${cards
      .map((id, i) => {
        const c = BLESSINGS[id];
        return `<button data-bless="${id}" class="${c.rarity} ic-${c.icon}" style="--i:${i}"><em>${BLESS_ODDS[c.rarity].name}</em>${ICONS[c.icon]}<b>${c.name}</b><span>${c.desc}</span></button>`;
      })
      .join('')}</div>`;
    this.fold(false);
  }

  private showHeld(ids: readonly BlessingId[]): void {
    const sig = ids.join();
    if (sig === this.heldSig) return;
    this.heldSig = sig;
    this.heldEl.innerHTML = ids.map((id) => `<button data-held="${id}" class="${BLESSINGS[id].rarity} ic-${BLESSINGS[id].icon}" title="${BLESSINGS[id].name}：${BLESSINGS[id].desc}">${ICONS[BLESSINGS[id].icon]}</button>`).join('');
  }
}
