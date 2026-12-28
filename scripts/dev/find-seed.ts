/** Seeds whose match is still undecided at a given minute (for dev jumps): npx tsx scripts/dev/find-seed.ts 12.1 turret 24 [first] */
import { PHASES } from '../../src/config/lategame';
import { stepWorld } from '../../src/sim/step';
import { createWorld } from '../../src/sim/world';

const [min, route, n, first] = [Number(process.argv[2] ?? 12.1), process.argv[3] ?? 'turret', Number(process.argv[4] ?? 24), Number(process.argv[5] ?? 1000)];
for (let k = 0; k < n; k++) {
  const w = createWorld({ seed: first + k, humanControlled: true });
  w.players[0].isAI = true;
  w.players[0].strategy = route;
  while (!w.winner && w.time < Math.min(min * 60, PHASES.dawnAt - 30)) {
    stepWorld(w);
    w.events.length = 0;
  }
  const home = [...w.buildings.values()].some((b) => b.owner === 0 && b.btype === 'shelter');
  if (!w.winner) process.stdout.write(`seed ${first + k} undecided, own base ${home ? 'stands' : 'lost'}\n`);
}
