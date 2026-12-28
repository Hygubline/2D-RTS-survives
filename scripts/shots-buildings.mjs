// Upgrade sheets: all 20 levels of every building that has them, ten per row, for art review.
// Usage: npm run dev (port 5199) then: node scripts/shots-buildings.mjs
import { chromium } from 'playwright';
const URL = process.env.URL ?? 'http://localhost:5199/';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL, { waitUntil: 'load' });
for (const [file, types] of [
  ['tap-bolt', ['harvester', 'bolt']],
  ['frost-lance', ['frost', 'lance']],
  ['wall-gate', ['wall', 'gate']],
]) {
  await page.evaluate(async (types) => {
    const B = await import('/src/render/buildingSprites.ts');
    const H = await import('/src/render/harvesterArt.ts');
    const { LEVEL_NAMES } = await import('/src/config/levels.ts');
    document.getElementById('sheet')?.remove();
    const c = Object.assign(document.createElement('canvas'), { id: 'sheet', width: 1500, height: 1000 });
    Object.assign(c.style, { position: 'fixed', inset: '0', zIndex: '999' });
    document.body.appendChild(c);
    const ctx = c.getContext('2d');
    ctx.fillStyle = document.body.classList.contains('ink') ? '#e6dcc4' : '#86b35a';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.textAlign = 'center';
    types.forEach((btype, t) => {
      for (let lv = 0; lv < 20; lv++) {
        const flat = btype === 'wall' || btype === 'gate';
        const sc = flat ? 2.4 : 1.7;
        const x = 20 + (lv % 10) * 148;
        const y = 110 + (t * 2 + Math.floor(lv / 10)) * 245;
        ctx.save();
        ctx.translate(x + (flat ? 20 : 0), y + (flat ? 30 : 0));
        ctx.scale(sc, sc);
        const s = B.buildingSprite(btype, lv, '#3f7fd8', flat ? 10 : 0);
        ctx.drawImage(s, -B.PAD, -B.TOP, s.width / 2, s.height / 2);
        if (btype === 'harvester') H.drawHarvesterLive(ctx, 32, 32, lv, 1.3 + lv, 7);
        if (btype === 'bolt' || btype === 'lance') {
          ctx.translate(32, 64 - 8 - B.towerHeight(btype, lv) - 5);
          B.drawTurretHead(ctx, btype, lv, -0.4, 0, 1.3);
        }
        ctx.restore();
        ctx.font = '600 13px Fredoka, "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#2b1d10';
        ctx.fillText(`${lv + 1} ${LEVEL_NAMES[btype][lv]}`, x + 58, y + 128);
      }
    });
  }, types);
  await page.screenshot({ path: `playtest-shots/levels-${file}.png` });
}
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no page errors');
await browser.close();
