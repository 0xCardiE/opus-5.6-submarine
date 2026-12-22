// node test/audio-render.mjs [filter] [--png] : renders sounds and scenes offline in headless Chrome, prints levels, saves spectrogram sheets to test/shots/audio-*.png
import { chromium } from 'playwright-core'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(import.meta.url), '../..'), filt = process.argv[2]?.startsWith('--') ? '' : process.argv[2] || '', png = process.argv.includes('--png');
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] }), p = await b.newPage({ viewport: { width: 1290, height: 1000 } }); let errors = 0;
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { errors++; console.log(`[${m.type()}]`, m.text().slice(0, 400)); } }); p.on('requestfailed', (r) => console.log('failed', r.url())); p.on('response', (r) => { if (r.status() >= 400) console.log(r.status(), r.url()); }); p.on('pageerror', (e) => { errors++; console.log('[pageerror]', e.message, e.stack?.slice(0, 400)); });
await p.goto('http://localhost:8123/test/audio.html?lab'); await p.waitForFunction('window.__ready===true');
const names = await p.evaluate(() => [...Object.keys(lab.SCENES).map((k) => ['SCENES', k]), ...Object.keys(lab.EVENTS).map((k) => ['EVENTS', k])]); const sheet = []; let fails = 0;
console.log('name'.padEnd(22), 'dur   on->off      peak   rms  loud400  centroid  %<80/300/1.2k/4k/up   L-R  jump voices ms');
for (const [set, k] of names) {
  if (filt && !new RegExp(filt).test(k)) continue; const t0 = Date.now();
  const r = await p.evaluate(async ([set, k, png]) => { const buf = await lab.renderScene(lab[set][k]), m = lab.measure(buf); if (png) document.getElementById('sheet').append(lab.spectrogram(buf, `${k}  ${m.dur}s peak ${m.peak} dB rms ${m.rms}`)); return m; }, [set, k, png]);
  const flags = [r.bad && 'NAN', r.peak < -45 && 'SILENT', r.peak > -0.2 && 'CLIP', r.loud > -7 && 'TOO LOUD', set === 'EVENTS' && r.end > -35 && 'CUT?'].filter(Boolean); fails += flags.length;
  console.log(k.padEnd(22), String(r.dur).padEnd(5), `${r.on}->${r.off}`.padEnd(12), String(r.peak).padEnd(6), String(r.rms).padEnd(6), String(r.loud).padEnd(7), String(r.centroid).padEnd(7), r.bands.padEnd(18), String(r.bal).padEnd(5), r.jump, r.voices, Date.now() - t0, flags.join(' '));
}
if (png) { await p.addStyleTag({ content: 'body{margin:0;max-width:none}body>*:not(#sheet){display:none}' }); const n = await p.locator('#sheet canvas').count(); for (let i = 0; i * 6 < n; i++) { await p.evaluate(([a, z]) => document.querySelectorAll('#sheet canvas').forEach((c, j) => { c.style.display = j >= a && j < z ? '' : 'none'; }), [i * 6, i * 6 + 6]); const f = path.join(root, 'test/shots', `audio-${i}.png`); fs.mkdirSync(path.dirname(f), { recursive: true }); await p.locator('#sheet').screenshot({ path: f }); console.log(f); } }
if (!filt || /live/.test(filt)) { // real AudioContext: events before unlock, worker bake, a few minutes of play compressed, stop / restart, leaks
  await p.goto('http://localhost:8123/test/audio.html'); await p.waitForFunction('window.__ready===true');
  const live = await p.evaluate(async () => {
    const { Bus } = await import('/src/core/bus.js'), { createAudio } = await import('/src/audio/audio.js'), bus = new Bus(), A = createAudio({ bus }), wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
    A.update(0.016, undefined, undefined); A.setVolume(0.5); A.setPaused(true); A.setPaused(false); A.stop(); for (const k of A.events) bus.emit(k, {}); A.duck(); // all before unlock
    const t0 = performance.now(); while (A.bank.worker && performance.now() - t0 < 15000) await wait(50); out.bakeMs = Math.round(performance.now() - t0); out.baked = A.bank.cache.size;
    A.unlock(); await wait(100); out.state = A.context.state; A.update(0.016, undefined, { mode: 'menu' }); for (const k of A.events) bus.emit(k, {}); // events with no world
    const w = lab.makeWorld({}, { ships: [lab.ship(1, 'destroyer', 200, 0, 20), lab.ship(2, 'cargo', 500, 90, 8), lab.ship(3, 'carrier', 900, 90, 20)] }), modes = ['menu', 'bridge', 'gun', 'periscope', 'control']; let cost = 0, n = 0, mx = 0, slow = 0; const k = A.events;
    for (let i = 0; i < 600; i++) { const v = { mode: modes[Math.floor(i / 60) % 5], bearing: i * 0.05, timeScale: 1 + (i % 4) }, deep = v.mode === 'control' || v.mode === 'periscope'; Object.assign(w.player, { depth: deep ? 160 : 0, diesel: !deep, flooding: 0.4 }); w.alert = Math.floor(i / 40) % 4; const t = performance.now(); if (i % 6 === 0 && k[(i / 6) % k.length] !== 'missionEnd') bus.emit(k[(i / 6) % k.length], { pos: { x: 100, y: -20, z: 60 }, ship: w.ships[i % 3], range: 500, bearing: 1, owner: i % 5 ? 'enemy' : 'player', kind: 'main', up: true, index: i % 8, to: 3, from: 2 }); A.update(0.016, w, v); const c = performance.now() - t; cost += c; slow = Math.max(slow, c); n++; mx = Math.max(mx, A.mixer.voices.size); await wait(8); }
    out.updateMs = +(cost / n).toFixed(3); out.worstMs = +slow.toFixed(1); out.maxVoices = mx; A.stop(); await wait(400); out.afterStop = A.mixer.voices.size; await wait(6500); let liveLoops = 0; for (const l of A.mixer.loops) if (l.live) { l.set(0); if (l.live) liveLoops++; } out.liveLoops = liveLoops; out.voicesLater = A.mixer.voices.size;
    A.update(0.016, undefined, { mode: 'menu' }); await wait(500); for (let i = 0; i < 20; i++) { A.update(0.016, undefined, { mode: 'menu' }); await wait(16); } out.menuAgain = A.mixer.voices.size; A.dispose(); return out;
  }); console.log('live', JSON.stringify(live)); if (live.state !== 'running' || live.liveLoops || live.voicesLater) fails++;
}
await b.close(); console.log(`${fails} flags, ${errors} console errors`); process.exitCode = fails || errors ? 1 : 0;
