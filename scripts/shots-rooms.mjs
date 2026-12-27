// Room screenshots: the choice at the start, then the smallest and the largest room after a few minutes.
// Usage: URL=http://localhost:5199/ node scripts/shots-rooms.mjs
import { chromium } from 'playwright';
const B = process.env.URL ?? 'http://localhost:5199/';
const browser = await chromium.launch();
const open = async (art) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto(`${B}?seed=1&art=${art}`, { waitUntil: 'load' });
  await page.click('#btn-start');
  await page.waitForTimeout(500);
  return page;
};
const room = async (which, art) => {
  const page = await open(art);
  const info = await page.evaluate((which) => {
    const w = window.__debug.world();
    const free = w.groves.filter((g) => g.claimedBy === -1).sort((a, b) => a.cells.length - b.cells.length);
    const g = free.at(which === 'small' ? 0 : -1);
    const u = w.units.get(w.players[0].unitId);
    u.x = u.px = (g.cx + 0.5) * 32;
    u.y = u.py = (g.cy + 0.5) * 32;
    return { cx: g.cx, cy: g.cy, cells: g.cells.length };
  }, which);
  await page.click('#objectives button[data-tap="settle"]'); // the warden stands in this room, so it is the closest
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__debug.fastForward(6));
  await page.evaluate(() => {
    window.__debug.addAmber(4000);
    const w = window.__debug.world();
    w.players[0].labLevel = 1;
  });
  await page.waitForTimeout(300);
  const n = await page.evaluate((c) => {
    const w = window.__debug.world();
    const g = w.groves.find((o) => o.cx === c.cx && o.cy === c.cy);
    const free = g.cells.filter((c) => [0, 1].every((y) => [0, 1].every((x) => w.grid.buildable(c.x + x, c.y + y))));
    const kinds = ['harvester', 'harvester', 'bolt', 'harvester', 'bolt', 'frost', 'repair', 'harvester'];
    const id = w.players[0].unitId;
    const g2 = window.__game;
    g.gaps.forEach((t, i) => g2.issue({ t: 'order', unitIds: [id], order: { type: 'build', btype: i ? 'wall' : 'gate', tx: t.x, ty: t.y }, queue: true }));
    free.slice(0, Math.min(kinds.length, free.length - 1)).forEach((c, i) => g2.issue({ t: 'order', unitIds: [id], order: { type: 'build', btype: kinds[i], tx: c.x, ty: c.y }, queue: true }));
    return free.length;
  }, info);
  await page.waitForTimeout(200);
  await page.evaluate((s) => window.__debug.fastForward(s), which === 'small' ? 27 : 58); // the hunters wake at 0:35
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `playtest-shots/room-${which}-${art}.png` });
  console.log(which, art, 'free cells at start', n);
};
const start = async () => {
  const page = await open('story');
  await page.evaluate(() => window.__debug.fastForward(1)); // signs only, nobody has settled yet
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'playtest-shots/room-choice.png' });
};
await Promise.all([start(), room('small', 'story'), room('large', 'story'), room('large', 'ink')]);
await browser.close();
