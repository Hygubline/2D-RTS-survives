// The buildings without twenty levels (see shots-buildings.mjs for those), plus the household crests. Usage: URL=http://localhost:5199/ node scripts/shots-levels.mjs
import { chromium } from 'playwright';
const B = process.env.URL ?? 'http://localhost:5199/';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1300, height: 1250 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto(`${B}?seed=1${process.env.ART ? `&art=${process.env.ART}` : ''}`);
await page.evaluate(async () => {
  const m = await import('/src/render/buildingSprites.ts');
  const h = await import('/src/render/harvesterArt.ts');
  const k = await import('/src/render/playerMark.ts');
  const { BUILDINGS } = await import('/src/config/balance.ts');
  const c = document.createElement('canvas');
  c.width = 1300;
  c.height = 1250;
  c.style.cssText = 'position:fixed;inset:0;z-index:99';
  const x = c.getContext('2d');
  x.fillStyle = document.body.classList.contains('ink') ? '#e6dcc4' : '#9cc46a';
  x.fillRect(0, 0, 1300, 1250);
  ['repair', 'lab', 'barracks', 'altar', 'mystery'].forEach((t, row) =>
    BUILDINGS[t].levels.forEach((_, lv) => {
      const s = m.buildingSprite(t, lv, '#4a80c0', t === 'wall' || t === 'gate' ? 10 : 0);
      const z = 0.72;
      const px = 20 + lv * 215;
      const py = 6 + row * 155;
      x.drawImage(s, px, py, s.width * z, s.height * z);
      if (t === 'harvester') {
        x.save();
        x.scale(z * 2, z * 2);
        h.drawHarvesterLive(x, px / (z * 2) + 42, py / (z * 2) + 76, lv, 3, 1);
        x.restore();
      }
    }),
  );
  for (let o = 0; o < 4; o++) {
    k.drawPlayerMark(x, 1170, 80 + o * 120, 40, o, false);
    k.drawPlayerMark(x, 1250, 60 + o * 120, 12, o, true);
    k.drawPlayerMark(x, 1250, 100 + o * 120, 6, o, false);
  }
  document.body.append(c);
});
await page.screenshot({ path: 'playtest-shots/all-10-levels.png' });
await browser.close();
