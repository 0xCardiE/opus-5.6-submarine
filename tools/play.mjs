// node tools/play.mjs script.json : [{key:'KeyC'},{hold:'KeyD',ms:500},{skip:20},{eval:'js'},{wait:500},{shot:'name'},{mouse:[dx,dy]}], first item may have {url}
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(import.meta.url), '../..'), steps = JSON.parse(fs.readFileSync(process.argv[2])), url = steps[0].url;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
setTimeout(() => { console.log('WATCHDOG: 200 s'); b.close().finally(() => process.exit(3)); }, 200000).unref();
process.on('uncaughtException', async (e) => { console.log('FAIL', e.message.slice(0, 200)); try { console.log('page alive:', await Promise.race([p.evaluate('performance.now()'), new Promise((r) => setTimeout(() => r('NO ANSWER'), 4000))])); } catch {} await b.close(); process.exit(2); });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }), seen = new Set();
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { const s = m.text().slice(0, 900); if (!seen.has(s) && seen.size < 15) { seen.add(s); console.log(`[${m.type()}]`, s); } } }); p.on('pageerror', (e) => console.log('[pageerror]', e.message, e.stack?.slice(0, 600)));
await p.goto(`http://localhost:8123/${url}`); await p.waitForFunction('window.__ready===true', null, { timeout: 60000 });
for (const s of steps) {
  if (s.key) await p.keyboard.press(s.key); if (s.hold) { await p.keyboard.down(s.hold); await p.waitForTimeout(s.ms || 500); await p.keyboard.up(s.hold); }
  if (s.click) await p.mouse.click(...s.click); if (s.mouse) { await p.mouse.move(800, 300); await p.mouse.down(); await p.mouse.move(800 + s.mouse[0], 300 + s.mouse[1], { steps: 12 }); await p.mouse.up(); }
  if (s.skip) await p.evaluate(`__game.skip(${s.skip})`); if (s.eval) console.log('>', JSON.stringify(await p.evaluate(s.eval))); if (s.wait) await p.waitForTimeout(s.wait);
  if (s.shot) { const f = path.join(root, 'test/shots', s.shot + '.png'); await p.screenshot({ path: f }); console.log(f, JSON.stringify(await p.evaluate('window.__stats||null'))); }
}
await b.close();
