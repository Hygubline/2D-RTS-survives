// Frame cost of the ink look against the painted one, late game, one page at a time.
// Usage: URL=http://localhost:5199/ node scripts/dev/ink-perf.mjs
import { chromium } from 'playwright';
const B = process.env.URL ?? 'http://localhost:5199/';
const browser = await chromium.launch({ args: ['--use-angle=default', '--enable-gpu'] });
for (const art of ['ink', 'story']) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => console.log(art, 'ERR', e.message));
  await page.goto(`${B}?art=${art}&seed=3`, { waitUntil: 'load' });
  await page.click('#btn-start');
  const r = await page.evaluate(async () => {
    const g = window.__game;
    g.jumpTo(11, 'legion', 3);
    const s = [...g.world.buildings.values()].find((b) => b.owner === 0 && b.btype === 'shelter');
    if (s) window.__debug.centerOn(s.tx * 32 + 48, s.ty * 32 + 48);
    await new Promise((r) => setTimeout(r, 1500));
    const orig = g.renderer.render.bind(g.renderer);
    const js = [];
    g.renderer.render = (...a) => {
      const t = performance.now();
      orig(...a);
      js.push(performance.now() - t);
    };
    const gaps = [];
    let last = performance.now();
    const t0 = last;
    while (last - t0 < 6000) {
      await new Promise((r) => requestAnimationFrame(r));
      const n = performance.now();
      gaps.push(n - last);
      last = n;
    }
    const q = (a, p) => +[...a].sort((x, y) => x - y)[Math.floor(a.length * p)].toFixed(1);
    return { units: g.world.units.size, renderMs: q(js, 0.5), render95: q(js, 0.95), frame: q(gaps, 0.5), frame95: q(gaps, 0.95) };
  });
  console.log(art, JSON.stringify(r));
  await page.close();
}
await browser.close();
