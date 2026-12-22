// node tools/shot.mjs "test/ocean.html?env=moonlit" out-name [--wait 1500] [--size 1280x720] [--eval "js"]   -> test/shots/out-name.png + console errors + fps
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(import.meta.url), '../..'), a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const [w, h] = opt('size', '1280x720').split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const quit = (why, code) => { console.log('ABORT', why); setTimeout(() => process.exit(code), 3000).unref(); b.close().catch(() => {}).finally(() => { b.process?.()?.kill?.('SIGKILL'); process.exit(code); }); };
for (const g of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(g, () => quit(g, 1)); process.on('uncaughtException', (e) => quit(e.message.slice(0, 200), 2)); setTimeout(() => quit('120 s limit', 3), 120000).unref();
const p = await b.newPage({ viewport: { width: w, height: h } }); const seen = new Set();
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { const s = m.text().slice(0, 1500); if (!seen.has(s) && seen.size < 12) { seen.add(s); console.log(`[${m.type()}]`, s); } } }); p.on('pageerror', (e) => console.log('[pageerror]', e.message, e.stack?.slice(0, 600)));
await p.goto(`http://localhost:8123/${a[0]}`); await p.waitForFunction('window.__ready===true', null, { timeout: 45000 }).catch(() => console.log('NOT READY after 45 s'));
if (opt('eval')) console.log('eval:', JSON.stringify(await p.evaluate(opt('eval'))));
await p.waitForTimeout(+opt('wait', 1200)); fs.mkdirSync(path.join(root, 'test/shots'), { recursive: true });
const out = path.join(root, 'test/shots', `${a[1] || 'shot'}.png`); await p.screenshot({ path: out }); console.log(out, JSON.stringify(await p.evaluate('window.__stats||null'))); await b.close();
