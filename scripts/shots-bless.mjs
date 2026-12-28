// Blessing cards on three screen sizes. Usage: URL=http://localhost:5299/ node scripts/shots-bless.mjs
import { chromium } from 'playwright';

const URL = process.env.URL ?? 'http://localhost:5199/';
const browser = await chromium.launch({ headless: true });
for (const [name, width, height, query] of [['desktop', 1440, 900, ''], ['classic', 1280, 720, '&controls=classic'], ['phone', 390, 844, ''], ['phone-wide', 844, 390, '']]) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${URL}?seed=1${query}`, { waitUntil: 'networkidle' });
  await page.click('#btn-start');
  await page.evaluate(() => {
    const w = window.__debug.world();
    const p = w.players[0];
    const g = w.groves.find((o) => o.claimedBy < 0);
    const u = w.units.get(p.unitId);
    u.x = u.px = (g.cx + 0.5) * 32;
    u.y = u.py = (g.cy + 0.5) * 32;
    window.__debug.fastForward(1);
    p.blessings = ['swift', 'moss', 'river'];
    p.offer = { cards: ['purse', 'coin', 'leap'], since: w.time, until: w.time + 30 };
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `playtest-shots/bless-${name}.png` });
  await page.close();
}
await browser.close();
