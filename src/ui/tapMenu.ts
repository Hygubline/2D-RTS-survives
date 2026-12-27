import type { CardButton } from './commands';
import { ICONS } from './icons';
import type { MenuModel } from './tapModel';

/** The little paper menu that pops up next to a tapped tile or building. */
export class TapMenu {
  private readonly el = document.getElementById('tap-menu') as HTMLElement;
  private entries: CardButton[] = [];
  private sig = '';
  onPick: (c: CardButton) => void = () => {};
  /** hovered entry (null when leaving), with its button for tooltip placement */
  onHover: (c: CardButton | null, el: HTMLButtonElement | null) => void = () => {};

  constructor() {
    const entryOf = (t: EventTarget | null): { c: CardButton; el: HTMLButtonElement } | null => {
      const el = (t as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-i]');
      const c = el && this.entries[Number(el.dataset.i)];
      return el && c ? { c, el } : null;
    };
    this.el.addEventListener('click', (e) => {
      const hit = entryOf(e.target);
      if (hit) this.onPick(hit.c);
    });
    this.el.addEventListener('mouseover', (e) => {
      const hit = entryOf(e.target);
      this.onHover(hit?.c ?? null, hit?.el ?? null);
    });
    this.el.addEventListener('mouseleave', () => this.onHover(null, null));
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  entryForKey(key: string): CardButton | undefined {
    return this.el.hidden ? undefined : this.entries.find((e) => e.key === key);
  }

  /** Show or refresh the menu. Buttons are rebuilt only when they change, so clicks never get lost. */
  render(m: MenuModel, x: number, top: number, bottom: number): void {
    this.entries = m.entries;
    const sig = `${m.title}|${m.entries.map((e) => `${e.action},${e.enabled},${e.cost},${e.label},${e.reason}`).join(';')}`;
    if (sig !== this.sig) {
      this.sig = sig;
      this.onHover(null, null);
      this.el.innerHTML = `<header><b>${m.title}</b><em></em></header><div class="tm-hp"><i></i></div><div class="tm-grid n${Math.min(4, m.entries.length)}">${m.entries.map(entryHtml).join('')}</div>`;
    }
    const status = this.el.querySelector('em')!;
    if (status.textContent !== m.status) status.textContent = m.status;
    const hp = this.el.querySelector<HTMLElement>('.tm-hp')!;
    hp.hidden = !m.hp;
    if (m.hp) (hp.firstElementChild as HTMLElement).style.width = `${Math.max(0, Math.min(1, m.hp.value / m.hp.max)) * 100}%`;
    this.el.hidden = false;
    this.place(x, top, bottom);
  }

  hide(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.sig = '';
    this.entries = [];
    this.onHover(null, null);
  }

  /** Above the target when there is room, else below; always fully on screen. */
  private place(x: number, top: number, bottom: number): void {
    const MARGIN = 8;
    const TOPBAR = 56;
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const above = top - h - 12;
    const y = above >= TOPBAR ? above : Math.min(bottom + 12, window.innerHeight - h - MARGIN);
    const left = Math.max(MARGIN, Math.min(window.innerWidth - w - MARGIN, x - w / 2));
    this.el.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(TOPBAR, y))}px)`;
  }
}

function entryHtml(c: CardButton, i: number): string {
  const cost = c.cost ? `<span class="tm-cost${c.reason === '琥珀不足' ? ' bad' : ''}">${ICONS.amber}${c.cost}</span>` : '';
  const why = !c.enabled && c.reason && c.reason !== '琥珀不足' ? `<small>${c.reason}</small>` : '';
  return `<button data-i="${i}" data-action="${c.action}" class="${c.enabled ? '' : 'off'}">${c.icon}<b>${c.label}</b>${cost}${why}</button>`;
}
