/** Dealing and taking blessing cards. All chance comes from the world's own random stream. */
import { BLESS, BLESS_ODDS, BLESSING_IDS, BLESSINGS, type BlessingId, type BlessRarity } from '../config/blessings';
import { BUILDINGS } from '../config/balance';
import { PHASES } from '../config/lategame';
import { raiseLevel } from './buildings';
import type { Building, Player, World } from './types';
import { addHunterXp, addSoulfire, emit, hunterPlayers, msg, playerBuildings, playerIncome, survivorPlayers } from './world';

/** Towers and springs that can still grow. */
const growable = (world: World, p: Player): Building[] =>
  playerBuildings(world, p.id).filter((b) => (b.btype === 'harvester' || BUILDINGS[b.btype].category === 'tower') && b.level + 1 < BUILDINGS[b.btype].levels.length);

/** Cards that would do nothing are never dealt. */
function dealable(world: World, p: Player, id: BlessingId): boolean {
  if (p.blessings.includes(id)) return false;
  switch (BLESSINGS[id].once) {
    case 'coin':
      return p.amber >= BLESS.coinMinAmber;
    case 'leap':
      return growable(world, p).length > 0;
    case 'life':
      return world.time < PHASES.bloodMoonWarnAt; // spare lives are void under the Blood Moon
    default:
      return true;
  }
}

function rollRarity(world: World): BlessRarity {
  let at = world.rng.next() * 100;
  for (const r of ['epic', 'rare'] as const) if ((at -= BLESS_ODDS[r].chance) < 0) return r;
  return 'common';
}

export function dealCards(world: World, p: Player): void {
  const cards: BlessingId[] = [];
  while (cards.length < BLESS.cards) {
    const open = BLESSING_IDS.filter((id) => !cards.includes(id) && dealable(world, p, id));
    if (!open.length) break;
    const rarity = rollRarity(world);
    const same = open.filter((id) => BLESSINGS[id].rarity === rarity);
    const pool = same.length ? same : open;
    cards.push(pool[Math.floor(world.rng.next() * pool.length)]);
  }
  if (!cards.length) return;
  p.offer = { cards, since: world.time, until: world.time + BLESS.wait };
  emit(world, { e: 'blessOffer', player: p.id });
}

/** The card with the strongest plain effect; the first one on a tie. */
export const bestCard = (cards: readonly BlessingId[]): BlessingId => cards.reduce((a, b) => (BLESSINGS[b].want > BLESSINGS[a].want ? b : a));

export function takeBlessing(world: World, p: Player, id: BlessingId): void {
  if (!p.offer?.cards.includes(id)) return;
  p.offer = null;
  const def = BLESSINGS[id];
  if (def.mod) p.blessings.push(id);
  emit(world, { e: 'blessed', player: p.id, id });
  const news = def.once ? applyOnce(world, p, id) : def.desc;
  msg(world, p.id, `祝福【${def.name}】：${news}`, 'good');
}

/** Returns what happened, in words. */
function applyOnce(world: World, p: Player, id: BlessingId): string {
  switch (BLESSINGS[id].once) {
    case 'purse':
      return purse(world, p);
    case 'ticket':
      p.freeBoxes++;
      return BLESSINGS[id].desc;
    case 'luckyBox':
      p.freeBoxes++;
      p.luckyBoxes++;
      return BLESSINGS[id].desc;
    case 'coin': {
      const won = world.rng.next() < BLESS.coinWin;
      const change = Math.floor(won ? p.amber : p.amber * BLESS.coinLoss);
      p.amber += won ? change : -change;
      return won ? `正面！琥珀翻倍，+${change}` : `反面……失去 ${change} 琥珀`;
    }
    case 'leap': {
      const list = growable(world, p);
      if (!list.length) return purse(world, p); // all lost since the cards were dealt
      const b = list[Math.floor(world.rng.next() * list.length)];
      raiseLevel(world, b, Math.min(BLESS.leapLevels, BUILDINGS[b.btype].levels.length - 1 - b.level));
      return `${BUILDINGS[b.btype].name}长到了 Lv${b.level + 1}`;
    }
    case 'life':
      p.lives++;
      return '多了一条命';
    default:
      return '';
  }
}

function purse(world: World, p: Player): string {
  const gain = Math.round(BLESS.purseBase + playerIncome(world, p.id) * BLESS.purseSeconds);
  p.amber += gain;
  return `+${gain} 琥珀`;
}

export function updateBlessings(world: World): void {
  BLESS.times.forEach((t, i) => {
    const key = `bless${i}`;
    if (world.time < t || world.announced.has(key)) return;
    world.announced.add(key);
    for (const p of survivorPlayers(world)) if (p.lives > 0) dealCards(world, p);
    for (const hp of hunterPlayers(world)) {
      if (hp.hunter!.lives <= 0) continue;
      const fire = BLESS.packSoulfire * (i + 1);
      addSoulfire(world, hp.id, fire);
      addHunterXp(world, hp.id, BLESS.packXp * (i + 1));
      msg(world, hp.id, `祝福落在林间，你也分到一份：+${fire} 魂火和经验`, 'good');
    }
  });
  for (const p of survivorPlayers(world)) {
    if (!p.offer) continue;
    if (p.lives <= 0) p.offer = null;
    else if (world.time >= p.offer.until) takeBlessing(world, p, bestCard(p.offer.cards));
  }
}
