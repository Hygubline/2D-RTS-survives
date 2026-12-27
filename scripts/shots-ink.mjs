// One home at three stages of the match, in the ink look. Usage: URL=http://localhost:5199/ node scripts/shots-ink.mjs
import { chromium } from 'playwright';
const B = process.env.URL ?? 'http://localhost:5199/';
const browser = await chromium.launch({ args: ['--use-angle=default', '--enable-gpu'] });
const shoot = async (art, minute, name) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => console.log(art, 'ERR', e.message));
  await page.goto(`${B}?art=${art}&seed=3`, { waitUntil: 'load' });
  await page.click('#btn-start');
  await page.evaluate((minute) => {
    const g = window.__game;
    const j = g.jumpTo(minute, 'turret', 3);
    const w = g.world;
    // stage the scene: this home, with a hunter at the door
    const s = [...w.buildings.values()].find((b) => b.owner === 0 && b.btype === 'shelter');
    const gr = w.groves.find((o) => Math.hypot(o.cx - s.tx - 1, o.cy - s.ty - 1) < o.r + 1);
    const me = w.units.get(w.players[0].unitId);
    me.x = me.px = (s.tx + 1.5) * 32;
    me.y = me.py = (s.ty + 4) * 32;
    const hu = w.units.get(w.players[4].unitId);
    const q = gr.gaps[0];
    const a = Math.atan2(q.y - gr.cy, q.x - gr.cx);
    if (hu) {
      hu.x = hu.px = (q.x + Math.cos(a) * 2.5) * 32;
      hu.y = hu.py = (q.y + Math.sin(a) * 2.5) * 32;
      hu.facing = a + Math.PI;
    }
    w.vision.fill(2);
    w.tick++;
    g.paused = true;
    document.getElementById('msgs').innerHTML = '';
    window.__debug.centerOn((s.tx + 1.5) * 32, (s.ty + 1.5) * 32);
    return j;
  }, minute);
  await page.waitForTimeout(700);
  await page.addStyleTag({ content: '#pause-ind{display:none!important}#msgs{display:none!important}' });
  await page.screenshot({ path: `playtest-shots/ink-${name}.png` });
  await page.close();
};
await Promise.all([shoot('ink', 5, 'mid'), shoot('ink', 1.2, 'early'), shoot('ink', 11, 'late')]);
await browser.close();
