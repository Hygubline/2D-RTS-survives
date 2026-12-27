/**
 * Early-game objective tracker: the five things a new warden must do before the hunter
 * finds them. Pure function of world state so it can be unit-tested and stays lockstep-safe.
 */
import { PHASES } from '../config/lategame';
import { homeOf } from '../sim/home';
import type { Building, Grove, World } from '../sim/types';

export interface Objective {
  text: string;
  key: string;
  done: boolean;
  progress?: string;
  /** simple controls: one-tap helper shown while this step is current */
  action?: { tap: string; label: string };
}

export interface ObjectiveState {
  visible: boolean;
  items: Objective[];
  /** index of the first unfinished step, or -1 when all are done */
  current: number;
}

const HARVESTERS_WANTED = 2;

function myBuildings(world: World, me: number): Building[] {
  const out: Building[] = [];
  for (const b of world.buildings.values()) if (b.owner === me) out.push(b);
  return out;
}

/** Wording for the tap controls, in the same order as the steps below. */
const SIMPLE_STEPS: Pick<Objective, 'text' | 'key' | 'action'>[] = [
  { text: '挑一间空房安家', key: '', action: { tap: 'settle', label: '帮我选' } },
  { text: '点房里的空格，种琥珀泉', key: '' },
  { text: '点闪烁的门口封门', key: '', action: { tap: 'seal', label: '一键封门' } },
  { text: '点靠门的空格，建弩塔', key: '' },
  { text: '点琥珀泉，升级它', key: '' },
];

function sealedGaps(world: World, g: Grove): number {
  let n = 0;
  for (const t of g.gaps) if (world.grid.occ[world.grid.idx(t.x, t.y)] > 0) n++;
  return n;
}

export function objectives(world: World, me: number, simple = false): ObjectiveState {
  const mine = myBuildings(world, me);
  const shelter = mine.find((b) => b.btype === 'shelter');
  const harvesters = mine.filter((b) => b.btype === 'harvester');
  const grove = homeOf(world, me)?.grove ?? null;
  const sealed = grove ? sealedGaps(world, grove) : 0;
  const gapTotal = grove ? grove.gaps.length : 0;

  const steps: Objective[] = [
    { text: '在林间房间建造庇护所', key: 'Z', done: !!shelter },
    {
      text: `建造 ${HARVESTERS_WANTED} 座琥珀泉`,
      key: 'Q',
      done: harvesters.length >= HARVESTERS_WANTED,
      progress: `${Math.min(harvesters.length, HARVESTERS_WANTED)}/${HARVESTERS_WANTED}`,
    },
    {
      text: '用壁垒 / 林门封住门口',
      key: 'W E',
      done: !!grove && sealed >= gapTotal,
      progress: grove ? `${sealed}/${gapTotal}` : undefined,
    },
    { text: '在墙后建一座弩塔', key: 'R', done: mine.some((b) => b.btype === 'bolt') },
    { text: '升级琥珀泉（选中后按 Q）', key: 'Q', done: harvesters.some((b) => b.level >= 1) },
  ];
  const items = simple ? steps.map((s, i) => ({ ...s, ...SIMPLE_STEPS[i] })) : steps;
  const current = items.findIndex((i) => !i.done);
  const player = world.players[me];
  const visible = player.faction === 'survivor' && world.time < PHASES.midAt && current !== -1 && player.lives > 0 && !world.winner;
  return { visible, items, current };
}
