import type { CardButton } from './commands';
import { BUILDINGS, type BuildingType } from '../config/balance';
import { buildingThumb } from '../render/thumb';
import { ICONS } from './icons';
import type { MenuModel, StatChange } from './tapModel';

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
    // rebuild only when the set of buttons changes; prices and labels are patched inside them
    const sig = `${m.art ? 'own' : 'pick'}|${m.entries.map((e) => e.action).join(';')}`;
    if (sig !== this.sig) {
      this.sig = sig;
      this.onHover(null, null);
      this.el.className = m.art ? 'own' : 'pick';
      this.el.innerHTML = `<header></header><div class="tm-hp"><i></i></div><div class="tm-stats"></div><div class="tm-grid n${Math.min(4, m.entries.length)}">${m.entries.map((e, i) => `<button data-i="${i}" data-action="${e.action}"></button>`).join('')}</div><p class="tm-note"></p>`;
    }
    patch(this.el.querySelector('header')!, headHtml(m));
    patch(this.el.querySelector('.tm-stats')!, (m.stats ?? []).map(statHtml).join(''));
    patch(this.el.querySelector('.tm-note')!, m.note ?? '');
    this.el.querySelectorAll<HTMLButtonElement>('.tm-grid button').forEach((el, i) => {
      const c = m.entries[i];
      const cls = `${kindOf(c.action)}${c.enabled ? '' : ' off'}`;
      if (el.className !== cls) el.className = cls;
      patch(el, entryHtml(c));
    });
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

/** Write only what changed: a button keeps its identity between press and release. */
function patch(el: Element, html: string): void {
  const box = el as Element & { shown?: string };
  if (box.shown === html) return;
  box.shown = html;
  el.innerHTML = html;
}

function headHtml(m: MenuModel): string {
  if (!m.art) return `<b>${m.title}</b><em></em>`;
  const max = BUILDINGS[m.art.btype].levels.length;
  const steps = max > 3 ? `<div class="tm-lv">${Array.from({ length: max }, (_, i) => `<i class="${i <= m.art!.level ? 'on' : ''}${(i + 1) % 5 ? '' : ' key'}"></i>`).join('')}</div>` : '';
  return `<img alt="" src="${buildingThumb(m.art.btype, m.art.level)}"><div><b>${m.title}</b><em></em>${steps}</div>`;
}

const statHtml = (s: StatChange): string => `<span>${s.label}<b>${s.now}</b>${s.next ? `<i>→</i><b class="up">${s.next}</b>` : ''}</span>`;

/** main = the one thing most taps want; pick = a picture card; small = the rest */
function kindOf(action: string): string {
  if (action === 'upgrade') return 'main';
  if (action === 'tap:upgradeMax' || action === 'tap:upgradeAll') return 'wide';
  return action.startsWith('build:') || action.startsWith('train:') ? 'pick' : 'small';
}

function entryHtml(c: CardButton): string {
  const cost = c.cost && !(!c.enabled && c.reason !== '琥珀不足') ? `<span class="tm-cost${c.reason === '琥珀不足' ? ' bad' : ''}">${ICONS.amber}${c.cost}</span>` : '';
  const why = !c.enabled && c.reason && c.reason !== '琥珀不足' ? `<small>${c.reason}</small>` : '';
  const art = c.action.startsWith('build:') ? `<img alt="" src="${buildingThumb(c.action.slice(6) as BuildingType, 0)}">` : c.icon;
  const hint = c.hint && !why ? `<small class="hint">${c.hint}</small>` : '';
  return `${art}<b>${c.label}</b>${hint}${cost}${why}`;
}
