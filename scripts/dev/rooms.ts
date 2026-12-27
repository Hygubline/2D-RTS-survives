/** How many rooms fit on a map, over many seeds, plus one map as text. npx tsx scripts/dev/rooms.ts [seed] */
import { roomCapacity } from '../../src/sim/home';
import { generateMap } from '../../src/sim/mapgen';

const N = 200;
const counts = new Map<number, number>();
for (let s = 0; s < N; s++) {
  const n = generateMap(s * 37 + 1).groves.length;
  counts.set(n, (counts.get(n) ?? 0) + 1);
}
console.log('rooms per map:', [...counts].sort((a, b) => a[0] - b[0]).map(([n, c]) => `${n} rooms ×${c}`).join(', '));
const m = generateMap(Number(process.argv[2] ?? 3));
console.log('free cells:', m.groves.map(roomCapacity).join('  '));
const cells = new Set(m.groves.flatMap((g) => g.cells.map((c) => `${c.x},${c.y}`)));
const doors = new Set(m.groves.map((g) => `${g.door.x},${g.door.y}`));
for (let y = 0; y < m.grid.h; y++) console.log(Array.from({ length: m.grid.w }, (_, x) => (doors.has(`${x},${y}`) ? 'D' : cells.has(`${x},${y}`) ? '[' : '.,:~#*'[m.grid.terrain[m.grid.idx(x, y)]] ?? '?')).join(''));
