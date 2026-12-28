// Simple-controls playtest: plays an opening with left taps only, on the real page.
// Usage: npm run dev (port 5199) then: npm run playtest:simple
import { chromium } from 'playwright';

const URL = process.env.URL ?? 'http://localhost:5199/?seed=1';
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(5000);
page.setDefaultNavigationTimeout(30000);
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const ev = (fn, a) => page.evaluate(fn, a);
const wait = (ms) => page.waitForTimeout(ms);
const state = () => ev(() => window.__debug.state());
const ff = (s) => ev((s) => window.__debug.fastForward(s), s);
const shot = (n) => page.screenshot({ path: `playtest-shots/simple-${n}.png` });
const mine = async (t) => (await state()).myBuildings.filter((b) => b.btype === t);
const menuOpen = () => page.isVisible('#tap-menu');
const entry = (a) => page.locator(`#tap-menu button[data-action="${a}"]`);
const centre = async (tx, ty) => {
  await ev(([x, y]) => window.__debug.centerOn((x + 0.5) * 32, (y + 0.5) * 32), [tx, ty]);
  await wait(60);
};
const tap = async (tx, ty) => {
  const p = await ev(([x, y]) => window.__debug.tileToScreen(x, y), [tx, ty]);
  await page.mouse.click(p.x, p.y);
  await wait(120);
};
const tapBuilding = async (id) => {
  const p = await ev((i) => window.__debug.buildingScreen(i), id);
  await page.mouse.click(p.x, p.y);
  await wait(120);
};
/** run the game until the warden has no jobs left */
const finishJobs = async (max = 60) => {
  await wait(150); // let the command land
  for (let i = 0; i < max && (await state()).unit?.orders; i++) await ff(1);
};

await page.goto(URL, { waitUntil: 'networkidle' });
await shot('00-title');
await page.click('#btn-start');
await wait(500);
check('simple controls are the default and hide the command card', !(await page.isVisible('#card')) && (await page.isVisible('#minimap')));
await shot('01-start');

// walking: tap open ground outside any clearing
const s0 = await state();
await tap(48, 53);
let s = await state();
check('tapping open ground walks there, no menu', s.unit.orders === 1 && !(await menuOpen()));

// walking into the nearest free room takes it
const labels = await ev(() => window.__debug.roomLabels());
check('free rooms in view show how big they are', labels.length >= 1 && labels.every((o) => o.x > 0 && o.y > 0 && o.x < 1440 && o.y < 900), `${labels.length} labels`);
const g = labels.map((l) => s0.groves.find((o) => o.cx === l.cx && o.cy === l.cy)).sort((a, b) => Math.hypot(a.cx * 32 - s0.unit.x, a.cy * 32 - s0.unit.y) - Math.hypot(b.cx * 32 - s0.unit.x, b.cy * 32 - s0.unit.y))[0];
await tap(g.cx, g.cy);
await shot('02-walk-in');
check('tapping a room walks there and opens no menu', !(await menuOpen()) && (await state()).unit.orders === 1 && !(await mine('shelter')).length);
await finishJobs();
const shelter = (await mine('shelter'))[0];
check('walking in takes the room, shelter included', !!shelter);
await wait(500);
await shot('02b-room');
const cam = (await state()).camera;
const fits = await ev((c) => { const gr = window.__debug.world().groves.find((o) => o.cx === c.cx && o.cy === c.cy); const a = window.__debug.tileToScreen(gr.x0, gr.y0); const b = window.__debug.tileToScreen(gr.x1, gr.y1); return a.x > 0 && a.y > 46 && b.x < 1440 && b.y < 900; }, g);
check('the camera moves in and the whole room fits the screen', cam.zoom > 1.4 && fits, `zoom ${cam.zoom.toFixed(2)}`);

// two harvesters: tap an empty home tile, pick from the menu
await centre(g.cx, g.cy);
const free = () =>
  ev((c) => {
    const w = window.__debug.world();
    const gr = w.groves.find((o) => o.cx === c.cx && o.cy === c.cy);
    const planned = w.units.get(w.players[0].unitId).orders.filter((o) => o.type === 'build');
    const ok = (x, y) => w.grid.buildable(x, y) && gr.interior.some((p) => p.x === x && p.y === y) && !planned.some((o) => x >= o.tx && x < o.tx + 2 && y >= o.ty && y < o.ty + 2);
    return gr.cells.find((t) => [0, 1].every((dy) => [0, 1].every((dx) => ok(t.x + dx, t.y + dy))));
  }, g);
let t = await free();
await tap(t.x, t.y);
await entry('build:harvester').hover();
await wait(80);
await shot('03-build-menu');
const box = await page.locator('#tap-menu').boundingBox();
check('build menu fits on screen', box.x >= 0 && box.y >= 46 && box.x + box.width <= 1440 && box.y + box.height <= 900);
await entry('build:harvester').click();
await wait(150);
t = await free();
await tap(t.x, t.y);
await entry('build:harvester').click();
await wait(150);
check('both are up at once, no building time', (await mine('harvester')).length === 2);
await finishJobs();
const spot0 = (await state()).unit;
check('both harvesters stand', (await mine('harvester')).length === 2);

// unaffordable entries explain themselves instead of doing nothing
t = await free();
await tap(t.x, t.y);
await entry('build:bolt').click();
check('unaffordable building says how much is missing', /还差 \d+/.test(await page.textContent('#msgs')));
await page.mouse.click(1425, 480); // the forest beside the room: closes the menu only
await wait(120);
check('tapping away closes the menu without walking off', !(await menuOpen()) && !(await state()).unit.orders);

// one tap on the doorway puts the gate up
await ev(() => window.__debug.addAmber(600));
await centre(g.cx, g.cy);
await shot('04-door');
await tap(g.door.x, g.door.y);
check('tapping the doorway puts the gate up, no menu', !(await menuOpen()));
await finishJobs();
const gates = await mine('gate');
check('one gate closes the room', gates.length === 1 && gates[0].tx === g.door.x && gates[0].ty === g.door.y);

// tower, upgrade, upgrade all
await centre(g.cx, g.cy);
t = await free();
await tap(t.x, t.y);
await entry('build:bolt').click();
await finishJobs();
check('bolt tower built from the menu', (await mine('bolt')).length === 1);
const spot1 = (await state()).unit;
check('the warden built it all without leaving the aisle', Math.hypot(spot1.x - spot0.x, spot1.y - spot0.y) < 4);
await page.keyboard.press('Escape');
await ev(() => window.__debug.addAmber(900));
await centre(g.cx, g.cy);
const h = (await mine('harvester'))[0];
await tapBuilding(h.id);
await shot('05-upgrade-menu');
await entry('upgrade').click();
await wait(150);
const levelOf = (id) => ev((i) => window.__debug.world().buildings.get(i).level, id);
const lv1 = await levelOf(h.id);
check('tapping a building upgrades it at once, menu stays', lv1 === h.level + 1 && (await menuOpen()));
await entry('tap:upgradeMax').click();
await wait(150);
check('several levels in one tap', (await levelOf(h.id)) > lv1 + 1, `Lv${(await levelOf(h.id)) + 1}`);
await page.keyboard.press('Escape');
await centre(g.door.x, g.door.y);
await tapBuilding(gates[0].id);
check('tapping the gate offers its upgrade', (await entry('upgrade').isVisible()));
await page.keyboard.press('Escape');
await ev(() => window.__debug.addAmber(900));
await centre(g.cx, g.cy);
const h2 = (await mine('harvester'))[1];
await tapBuilding(h2.id);
check('upgrade-all shows for the springs that can still grow', (await entry('tap:upgradeAll').count()) === (await ev((id) => import('/src/ui/tapModel.ts').then((m) => { const w = window.__debug.world(); return m.upgradeGroup(w, w.buildings.get(id)).length > 1 ? 1 : 0; }), h2.id)));
await page.keyboard.press('Escape');

// direction keys walk; the view follows and jobs at home go on
await page.click('#quickbar [data-tap="find"]').catch(() => {});
for (const [key, axis, sign] of [['ArrowLeft', 'x', -1], ['ArrowRight', 'x', 1], ['w', 'y', -1], ['s', 'y', 1]]) {
  await ev((c) => { const w = window.__debug.world(); const u = w.units.get(w.players[0].unitId); u.x = u.px = (c.cx + 0.5) * 32; u.y = u.py = (c.cy + 0.5) * 32; }, g);
  const a = (await state()).unit;
  await page.keyboard.down(key);
  await wait(350);
  await page.keyboard.up(key);
  await wait(150);
  const b = (await state()).unit;
  await wait(200);
  const c = (await state()).unit;
  check(`holding ${key} walks, letting go stops`, (b[axis] - a[axis]) * sign > 8 && Math.hypot(c.x - b.x, c.y - b.y) < 2, `${(b[axis] - a[axis]).toFixed(0)}px`);
}
const view = await state();
check('the view keeps up with the walker', Math.hypot(view.camera.x + 720 / view.camera.zoom - view.unit.x, view.camera.y + 450 / view.camera.zoom - view.unit.y) < 60);

// drag pans and never counts as a tap
await centre(48, 50); // away from the map edge, where the camera would clamp
const c0 = (await state()).camera;
await page.mouse.move(700, 450);
await page.mouse.down();
await page.mouse.move(560, 380, { steps: 5 });
await page.mouse.up();
await wait(100);
const c1 = (await state()).camera;
check('dragging moves the map and opens nothing', Math.abs((c1.x - c0.x) * c0.zoom - 140) < 6 && Math.abs((c1.y - c0.y) * c0.zoom - 70) < 6 && !(await menuOpen()), `${(c1.x - c0.x).toFixed(0)},${(c1.y - c0.y).toFixed(0)}`);
await page.click('#quickbar [data-tap="find"]');
await wait(200);
const c2 = await state();
check('"back to warden" recentres the camera', Math.hypot(c2.camera.x + 720 / c2.camera.zoom - c2.unit.x, c2.camera.y + 450 / c2.camera.zoom - c2.unit.y) < 40);
await shot('06-home');

// barracks + army buttons
await ev(() => {
  const w = window.__debug.world();
  w.players[0].labLevel = 3;
  // this part is about the army buttons: a real level 1 gate falls to the pack around now
  for (const b of w.buildings.values()) if (b.owner === 0 && b.btype === 'gate') b.hp = b.maxHp = 1e6;
  window.__debug.addAmber(5000);
});
await centre(g.cx, g.cy);
let barracks = null;
for (const q of await ev((c) => window.__debug.world().groves.find((o) => o.cx === c.cx && o.cy === c.cy).cells, g)) {
  const can = await ev(([x, y]) => { const w = window.__debug.world(); for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (!w.grid.buildable(x + i, y + j)) return false; return true; }, [q.x, q.y]);
  if (!can) continue;
  await tap(q.x, q.y);
  if (!(await entry('build:barracks').count()) || /\boff\b/.test(await entry('build:barracks').getAttribute('class'))) continue;
  await entry('build:barracks').click();
  await finishJobs();
  barracks = (await mine('barracks'))[0];
  break;
}
if (barracks) {
  await tapBuilding(barracks.id);
  await entry('train:ranger').click();
  await wait(100);
  await shot('07-barracks');
  await page.keyboard.press('Escape');
  await ff(11); // a ranger takes 10 s
  await wait(100);
  await page.click('#quickbar [data-tap="armyAttack"]');
  await wait(150);
  const o = await ev(() => [...window.__debug.world().units.values()].filter((u) => u.owner === 0 && u.utype === 'ranger').map((u) => u.orders[0]?.type));
  check('train from the menu, then one-tap army attack', o.length === 1 && /attack/.test(o[0] ?? ''), JSON.stringify(o));
} else check('barracks fits at home', false);

// the blind box: pay, wait for the lid, get something or part of the money back
await ev(() => window.__debug.addAmber(900));
await centre(g.cx, g.cy);
t = await free();
await tap(t.x, t.y);
const rich = (await state()).amber;
await entry('build:mystery').click();
await wait(500);
await shot('05b-box');
check('a blind box costs its price', (await state()).amber < rich - 40);
await wait(1200);
await shot('05c-box-open');
const news = `${await page.textContent('#msgs')} ${await page.textContent('#banner')}`;
check('the box tells what came out', /盲匣|开出了/.test(news) && (await ev(() => window.__debug.world().players[0].boxesOpened)) === 1);

// blessings: three cards on the table, one tap (or a number key) keeps one
const deal = (cards) => ev((cards) => { const w = window.__debug.world(); w.players[0].offer = { cards, since: w.time, until: w.time + 30 }; }, cards);
const held = () => ev(() => window.__debug.world().players[0].blessings);
await ev(() => { window.__debug.world().players[0].offer = null; });
await wait(100);
const had = (await held()).length;
await deal(['bark', 'sap', 'river']);
await wait(700);
const panel = await page.locator('#bless').boundingBox();
await shot('09-blessing');
check('three blessing cards fit on screen', (await page.locator('.bl-cards button').count()) === 3 && panel.x >= 0 && panel.y > 400 && panel.y + panel.height <= 900);
await page.click('.bl-fold');
check('the cards fold away', !(await page.isVisible('.bl-cards')));
await page.click('.bl-fold');
await page.click('[data-bless="river"]');
await wait(200);
check('one tap keeps a card and the rest go', (await held()).length === had + 1 && (await held()).includes('river') && !(await page.isVisible('#bless')));
check('blessings held stay in view', (await page.locator('#blessings button').count()) === had + 1);
await deal(['far', 'coin', 'ember']);
await wait(500);
await page.keyboard.press('1');
await wait(200);
check('number keys pick too', (await held()).includes('far') && !(await page.isVisible('#bless')));

// switching schemes mid-game
await page.click('#btn-menu');
await page.click('#gm-controls');
await page.click('#gm-resume');
await wait(100);
check('classic controls bring the command card back', await page.isVisible('#card'));
await page.click('#btn-menu');
await page.click('#gm-controls');
await page.click('#gm-resume');

// hunter on simple controls: left tap walks, card stays
await page.goto(URL, { waitUntil: 'networkidle' });
await page.click('#btn-hunt');
await ff(40);
await wait(300);
const hx = await ev(() => { const w = window.__debug.world(); const u = w.units.get(w.players[4].unitId); window.__debug.centerOn(u.x, u.y); const p = window.__debug.worldToScreen(u.x + 60, u.y + 60); return p; });
await page.mouse.click(hx.x, hx.y);
await wait(150);
check('hunter walks on left tap and keeps the skill card', (await ev(() => { const w = window.__debug.world(); return w.units.get(w.players[4].unitId).orders[0]?.type; })) === 'move' && (await page.isVisible('#card')));
const hk = () => ev(() => { const w = window.__debug.world(); const u = w.units.get(w.players[4].unitId); return { x: u.x, y: u.y }; });
const h0 = await hk();
await page.keyboard.down('ArrowRight');
await page.keyboard.down('ArrowDown');
await wait(500);
await page.keyboard.up('ArrowRight');
await page.keyboard.up('ArrowDown');
const h1 = await hk();
check('the hunter walks with the arrows too', Math.hypot(h1.x - h0.x, h1.y - h0.y) > 15, `${(h1.x - h0.x).toFixed(0)},${(h1.y - h0.y).toFixed(0)}`);
await shot('08-hunter');

check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
