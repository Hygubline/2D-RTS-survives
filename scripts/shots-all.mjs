// One pass over every screen and the busy moments: title, manual, lobby, menu, end screens, fights, Blood Moon, hunter side.
// Usage: URL=http://localhost:5199/ [ART=story] node scripts/shots-all.mjs
import { chromium } from 'playwright';
const B = process.env.URL ?? 'http://localhost:5199/';
const art = process.env.ART ? `&art=${process.env.ART}` : '';
const browser = await chromium.launch();
const errors = [];
const open = async (q = 'seed=1') => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${B}?${q}${art}`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  return page;
};
const shot = async (page, n) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `playtest-shots/all-${n}.png` });
};
const menus = async () => {
  const page = await open();
  await shot(page, '01-title');
  await page.click('#btn-manual');
  await shot(page, '02-manual');
  await page.click('#btn-back');
  await page.click('#btn-online');
  await shot(page, '03-lobby');
};
const end = (who, name) => async () => {
  const page = await open();
  await page.click('#btn-start');
  await page.evaluate(async (who) => {
    window.__debug.fastForward(200);
    const w = window.__debug.world();
    const m = await import('/src/sim/world.ts');
    if (who === 'hunter')
      for (const id of w.hunterPlayerIds) {
        w.players[id].hunter.lives = 1;
        const u = w.units.get(w.players[id].unitId);
        if (u?.alive) m.killUnit(w, u);
      }
    else {
      for (const p of w.players) if (p.faction === 'survivor') p.lives = w.units.get(p.unitId)?.alive ? 1 : 0;
      for (const u of [...w.units.values()]) if (u.utype === 'survivor' && u.alive) m.killUnit(w, u);
    }
    window.__debug.fastForward(1);
  }, who);
  await page.waitForTimeout(700);
  await shot(page, name);
};
/** A staged fight: every tower kind at its top tier firing at both hunters, with their skills going off. */
const fight = (minute, name) => async () => {
  const page = await open('controls=classic&seed=3');
  await page.click('#btn-start');
  await page.evaluate(async (minute) => {
    const g = window.__game;
    g.jumpTo(minute, 'turret', 3);
    const m = await import('/src/sim/world.ts');
    const w = g.world;
    const s = [...w.buildings.values()].find((b) => b.owner === 0 && b.btype === 'shelter');
    const gr = w.groves.find((o) => s.tx >= o.x0 && s.tx <= o.x1 && s.ty >= o.y0 && s.ty <= o.y1);
    for (const b of [...w.buildings.values()]) if (b.owner === 0 && ['bolt', 'frost', 'lab', 'repair', 'harvester'].includes(b.btype) && b.tx >= gr.x0) w.buildings.delete(b.id), w.grid.setOcc(b.tx, b.ty, b.size, 0, false);
    const free = gr.cells.filter((c) => [0, 1].every((y) => [0, 1].every((x) => w.grid.buildable(c.x + x, c.y + y))));
    [['bolt', 4], ['frost', 2], ['lance', 2], ['bolt', 2], ['harvester', 3], ['lance', 1], ['frost', 0], ['repair', 0]].forEach(([t, lv], i) => {
      if (!free[i]) return;
      const b = m.placeBuilding(w, 0, t, free[i].x, free[i].y);
      m.finishConstruction(w, b);
      b.level = lv;
    });
    w.hunterPlayerIds.forEach((id, i) => {
      const u = w.units.get(w.players[id].unitId);
      if (!u) return;
      u.x = u.px = (gr.cx + 0.5 + (i ? 2 : -2)) * 32;
      u.y = u.py = (gr.cy + 0.5) * 32;
      u.orders = [];
      u.path = [];
      u.hp *= 0.8;
      w.players[id].hunter.lives = 9;
    });
    const me = w.units.get(w.players[0].unitId);
    // parked far away, so the match is not decided in the middle of the photo
    if (me) (me.x = me.px = (w.plaza.x + 0.5) * 32), (me.y = me.py = (w.plaza.y + 0.5) * 32);
    g.cam.follow = false;
    g.cam.zoom = 1.4;
    window.__debug.centerOn((gr.cx + 0.5) * 32, (gr.cy + 0.5) * 32);
  }, minute);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => {
      const w = window.__debug.world();
      for (const b of w.buildings.values()) b.silenceT = 0;
      for (const u of w.units.values()) if (u.utype === 'hunter') u.hp = Math.max(u.hp, 900);
    });
    await page.waitForTimeout(550);
    await page.screenshot({ path: `playtest-shots/all-${name}-${i + 1}.png` });
  }
  await page.evaluate(() => {
    const w = window.__debug.world();
    window.__debug.select([[...w.buildings.values()].find((b) => b.owner === 0 && b.btype === 'bolt').id]);
  });
  await shot(page, `${name}-card`);
};
const hunter = async () => {
  const page = await open();
  await page.click('.role.hunter');
  await page.evaluate(() => window.__debug.fastForward(60));
  await shot(page, '08-hunter');
  await page.click('#btn-menu');
  await shot(page, '09-menu');
};
const run = async (jobs) => Promise.all(jobs.map((j) => j().catch((e) => errors.push(e.message.split('\n')[0]))));
if (!process.env.ONLY) await run([menus, end('hunter', '04-victory'), end('wardens', '05-defeat')]);
await run([fight(9, '06-fight'), fight(12.2, '07-moon'), hunter]);
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
