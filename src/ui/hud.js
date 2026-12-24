// Silent Killer HUD. createHUD(root, { bus, actions }) -> see the methods at the bottom.
import { DEG, KN, TAU, clamp, wrapPi, wrap2pi, damp } from '../core/math.js';
import { C, Surface, el, put, cls, pad3, swallow, text, mmss } from './draw.js';
import { SonarDial } from './sonar.js';
import { DepthGauge, Telegraph, Panel } from './gauges.js';
import { Optics, firingAdvice, targetContact } from './scope.js';
import { Chart } from './chart.js';
import { Screens } from './screens.js';
import { dims } from './silhouettes.js';
import { airAlarm } from './sky.js';
import { HidingStrip } from './hiding.js';
import { TorpedoKeys } from './tubes.js';
const SYS = { engines: 'Engines', batteries: 'Battery', periscope: 'Periscope', tubes: 'Tubes', pumps: 'Pumps', flak: 'Flak gun' };
const ALERT = ['UNDETECTED', 'SUSPICIOUS', 'HUNTED', 'UNDER ATTACK'], ACOL = ['#a6eda2', '#f3cf6a', '#f1933f', '#f0512f'];
const BY = { lookout: 'Lookouts search the sea', searchlight: 'Searchlight', radar: 'Radar contact', hydrophone: 'They hear our screws', sonar: 'Sonar on our hull', 'torpedo wake': 'Torpedo wake seen', decoy: 'They hunt the bubbles' };
const SKY = ['The enemy does not know we are here', 'Watch the sky', 'Aircraft search for us', 'Aircraft attack'];
const IDLE = ['The enemy does not know we are here', 'An escort turns to look', 'Escorts search for us', 'Evade now'];
const ORDERS = [['surface', 'X', 'Surface'], ['periscopeDepth', 'C', 'Scope depth'], ['dive', 'V', 'Deep'], ['periscope', 'P', 'Scope'], ['silent', 'N', 'Silent'], ['chart', 'M', 'Chart'], ['gun', 'G', 'Gun'], ['flak', 'K', 'Flak'], ['outside', 'O', 'Outside']];

class Eye { // an eye that opens as the enemy comes closer to seeing us, or an ear when he listens
  constructor() { this.s = new Surface('sk-eye'); this.el = this.s.el; this.v = 0; this.t = 0; }
  draw(dt, w, S) {
    this.s.size(S, S); const g = this.s.begin(), c = S / 2, a = w.alert || 0, col = ACOL[a]; this.t += dt; this.v = damp(this.v, clamp(w.detection || 0), 6, dt); const v = Math.max(this.v, a >= 2 ? .75 : 0), r = c - 3;
    g.fillStyle = 'rgba(6,9,8,.72)'; g.beginPath(); g.arc(c, c, r, 0, TAU); g.fill(); g.lineWidth = S * .055; g.strokeStyle = 'rgba(226,199,138,.25)'; g.beginPath(); g.arc(c, c, r - 1, 0, TAU); g.stroke(); g.strokeStyle = col; g.beginPath(); g.arc(c, c, r - 1, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(.002, this.v)); g.stroke(); if (a === 3) { g.globalAlpha = .5 + .5 * Math.sin(this.t * 9); g.strokeStyle = col; g.stroke(); g.globalAlpha = 1; }
    g.strokeStyle = g.fillStyle = col; g.lineWidth = Math.max(1.3, S * .03); g.lineJoin = g.lineCap = 'round';
    if (w.detectedBy === 'hydrophone' || w.detectedBy === 'sonar') { const k = S / 60; g.save(); g.translate(c - 3 * k, c); g.scale(k, k); g.lineWidth = 2; g.beginPath(); g.moveTo(-7, -5); g.bezierCurveTo(-7, -18, 10, -17, 9, -4); g.bezierCurveTo(9, 4, 2, 4, 2, 10); g.bezierCurveTo(2, 16, -6, 16, -6, 10); g.moveTo(-2, -5); g.bezierCurveTo(-1, -11, 5, -10, 4, -4); g.bezierCurveTo(4, -1, 0, 0, -1, 2); g.stroke(); for (let i = 0; i < 2; i++) { g.globalAlpha = .35 + .65 * Math.max(0, Math.sin(this.t * 4 - i)); g.beginPath(); g.arc(9, -4, 7 + i * 5, -.6, .6); g.stroke(); } g.restore(); g.globalAlpha = 1; return; }
    const W = r * .64; if (v < .22) { const y = c - r * .1; g.beginPath(); g.moveTo(c - W, y); g.quadraticCurveTo(c, y + W * .95, c + W, y); for (const e of [-.62, -.22, .22, .62]) { const x = c + e * W, q = y + W * .475 * (1 - e * e); g.moveTo(x, q); g.lineTo(x + e * W * .26, q + r * .2); } g.stroke(); return; } // asleep
    const h = W * (.25 + .5 * v); g.beginPath(); g.moveTo(c - W, c); g.quadraticCurveTo(c, c - h * 1.6, c + W, c); g.quadraticCurveTo(c, c + h * 1.6, c - W, c); g.stroke(); g.save(); g.clip(); const q = W * .4; g.beginPath(); g.arc(c, c, q, 0, TAU); g.fill(); g.fillStyle = '#060908'; g.beginPath(); g.arc(c, c, q * .48, 0, TAU); g.fill(); g.restore();
  }
}

export function createHUD(root, { bus, actions = {} } = {}) {
  root.classList.add('sk-hud'); const css = getComputedStyle(root).getPropertyValue('--sk-css'); if (!css) { const l = el('link'); l.rel = 'stylesheet'; l.href = new URL('../../css/style.css', import.meta.url).href; document.head.append(l); }
  { const n = document.createElement('canvas'); n.width = n.height = 160; const g = n.getContext('2d'); for (let i = 0; i < 5200; i++) { g.fillStyle = Math.random() < .55 ? `rgba(80,56,20,${Math.random() * .1})` : `rgba(255,252,236,${Math.random() * .16})`; g.fillRect(Math.random() * 160, Math.random() * 160, 1 + Math.random() * 2, 1); } document.documentElement.style.setProperty('--sk-grain', `url(${n.toDataURL()})`); }
  const cmd = (n) => { bus?.emit('ui', { action: n }); if (actions.command) actions.command(n); else if (n === 'chart') chart.toggle(); else if (n === 'help') screens.help(); };
  const optics = new Optics(), game = el('div', 'sk-game', '', root); game.append(optics.el); game.hidden = true;
  // left: sonar + course plate + target card (identical in every view)
  const left = el('section', 'sk-left', '', game); left.setAttribute('aria-label', 'Sonar and course'); const sonar = new SonarDial((b) => { bus?.emit('ui', { action: 'steer' }); actions.steerTo?.(b); }); left.append(sonar.el);
  const course = el('div', 'sk-course sk-metal', '<p><b>Course</b><span></span></p><p><b>Ordered</b><span></span></p><p><b>View</b><span></span></p>', left), [cH, cO, cV] = course.querySelectorAll('span');
  const card = el('div', 'sk-target sk-metal', '<div class="sk-tn"><strong></strong><em></em></div><dl><div><dt>Bearing</dt><dd></dd></div><div><dt>Range</dt><dd></dd></div><div><dt>Course</dt><dd></dd></div><div><dt>Speed</dt><dd></dd></div><div><dt>Angle</dt><dd></dd></div></dl>', left), tn = card.querySelector('strong'), te = card.querySelector('em'), td = card.querySelectorAll('dd');
  // right: telegraph, depth, panel, order keys
  const right = el('section', 'sk-right', '', game); right.setAttribute('aria-label', 'Engine, depth and ship state'); const dials = el('div', 'sk-dials', '', right), tele = new Telegraph((i) => { bus?.emit('ui', { action: 'telegraph' }); actions.setTelegraph?.(i); }), depth = new DepthGauge((m) => { bus?.emit('ui', { action: 'depth' }); actions.setDepth?.(m); }), panel = new Panel((k) => cmd(k)); dials.append(tele.el, depth.el); right.append(panel.el); const torps = new TorpedoKeys(right, panel.el, (k) => cmd(k));
  const keys = el('div', 'sk-orders-keys', ORDERS.map(([c, k, t]) => `<button class="sk-key" data-c="${c}" tabindex="-1"><kbd>${k}</kbd>${t}</button>`).join(''), right), keyEl = Object.fromEntries([...keys.children].map((b) => [b.dataset.c, b])); keys.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { cmd(b.dataset.c); b.blur(); } });
  const hiding = new HidingStrip(right, keys, () => cmd('decoy')); swallow(hiding.el); hiding.el.classList.add('sk-hit');
  // top
  const obj = el('section', 'sk-obj', '<h2>Orders</h2><ul></ul>', game), ul = obj.lastChild; const det = el('section', 'sk-det', '', game), eye = new Eye(); const dt0 = el('div', 'sk-det-t', '<strong role="status"></strong><span></span><div class="sk-time"><kbd>T</kbd><button tabindex="-1" aria-label="Slower">&#9666;</button><b></b><button tabindex="-1" aria-label="Faster">&#9656;</button></div>', det); det.append(eye.el); const dS = dt0.children[0], dB = dt0.children[1], tB = dt0.querySelector('b'), [b1, b2] = dt0.querySelectorAll('button'); b1.onclick = () => { cmd('slower'); b1.blur(); }; b2.onclick = () => { cmd('time'); b2.blur(); };
  const log = el('div', 'sk-log', '', game); log.setAttribute('role', 'log'); for (const e of [sonar.el, tele.el, depth.el, panel.el, torps.el, keys, dt0.lastChild]) { swallow(e); e.classList.add('sk-hit'); }
  // damage and repair, only while something is broken; warning of bombs; the small caption of the outside camera
  const dmg = el('section', 'sk-dmg', '<h2>Damage <kbd>R</kbd></h2>', game), rows = {}; dmg.hidden = true; swallow(dmg); dmg.classList.add('sk-hit'); for (const k of Object.keys(SYS)) { const b = el('button', '', `<span>${SYS[k]}</span><i><u></u></i><em></em>`, dmg); b.tabIndex = -1; b.hidden = true; b.onclick = () => { bus?.emit('ui', { action: 'repair' }); actions.setRepair?.(k); b.blur(); }; rows[k] = { b, bar: b.querySelector('u'), e: b.querySelector('em') }; }
  const pipe = el('button', 'low', '<span>Pipes</span><i><u></u></i><em></em>', dmg), pipeBar = pipe.querySelector('u'), pipeN = pipe.querySelector('em'); pipe.tabIndex = -1; pipe.hidden = true; dmg.insertBefore(pipe, dmg.children[1]); pipe.onclick = () => { bus?.emit('ui', { action: 'repair' }); actions.setRepair?.(null); pipe.blur(); }; let pipeW = ''; // burst pipes: the bar shows how far the first one is closed
  const alarm = el('div', 'sk-alarm', '<strong role="alert"></strong><span></span>', game); alarm.hidden = true;
  const cine = el('section', 'sk-cine', '<p class="sk-cap"><b></b><span><kbd>O</kbd> next view <kbd>Esc</kbd> back</span></p><p class="sk-num"><span></span><span></span><span></span></p>', game), cap = cine.querySelector('.sk-cap b'), nums = cine.querySelectorAll('.sk-num span');
  function damage(p) {
    const h = p.systems, L = p.leaks; let any = !!L?.length; if (pipe.hidden === any) pipe.hidden = !any; if (any) { const w = Math.round(L[0].fix * 100) + '%', job = L[0].fix > 0 && !p.repair?.priority; if (pipeW !== w) pipeBar.style.width = pipeW = w; cls(pipe, 'job', job); put(pipeN, L.length > 1 ? L.length + ' burst' : job ? 'Repair' : 'Burst'); } if (h) for (const k in rows) { const v = h[k] ?? 1, r = rows[k], bad = v < .995; if (r.b.hidden === bad) r.b.hidden = !bad; if (!bad) continue; any = true; const job = p.repair?.job === k, w = Math.round(v * 100) + '%'; if (r.w !== w) { r.w = w; r.bar.style.width = w; } cls(r.b, 'low', v < .35); cls(r.b, 'job', job); cls(r.b, 'first', p.repair?.priority === k); put(r.e, job ? 'Repair' : v < .2 ? 'Out' : p.repair?.priority === k ? 'First' : ''); } if (dmg.hidden === any) dmg.hidden = !any;
  }
  function cinema(world, v) { const p = world.player; put(cap, v.outside?.name || ''); put(nums[0], p.depth < 1.2 ? 'Surface' : `${Math.round(p.depth)} m`); put(nums[1], `${Math.abs(p.speed / KN).toFixed(1)} kn`); put(nums[2], pad3(p.heading) + '°' + (v.timeScale > 1 ? `   ×${v.timeScale}` : '')); }
  let chart, screens, inGame = false, U = 1, W = 0, H = 0, mode = '', acc = 1, tick = 0, last = null; const lines = [];
  const changed = () => { root.classList.toggle('sk-covered', !!screens?.base); };
  chart = new Chart(root, (b) => { bus?.emit('ui', { action: 'steer' }); actions.steerTo?.(b); });
  screens = new Screens(root, actions, { inGame: () => inGame && screens.base !== 'end', changed, ui: (a) => bus?.emit('ui', { action: a }) });
  const say = ({ text: s, kind = 'info', speaker }) => { if (!s) return; const p = el('p', kind, speaker ? `<b></b><span></span>` : '<span></span>', log); if (speaker) p.firstChild.textContent = speaker + ': '; const L = { p, s: String(s), n: 0, t: 0, span: p.lastChild }; lines.push(L); while (lines.length > 4) lines.shift().p.remove(); };
  bus?.on('message', say);
  const objKey = (o) => o.id + o.state + o.text; let objSig = '';
  function layout(m) {
    W = root.clientWidth || innerWidth; H = root.clientHeight || innerHeight; mode = m; U = clamp(Math.min(H / 720, W / 1160), .86, 2.4); root.style.setProperty('--u', U + 'px'); root.dataset.mode = m; const room = m === 'control', D = room ? Math.min(H * .37, W * .245) : Math.min(H * .29, W * .185), k = room ? 1.16 : .82; // small instruments wherever the player looks at the sea
    layout.D = D; layout.T = Math.min(H * .19, W * .117) * k; layout.G = Math.min(H * .215, W * .132) * k; layout.P = layout.T + layout.G + 4 * U; layout.Ph = 112 * layout.P / 288; left.style.width = D + 'px'; right.style.width = layout.P + 'px'; layout.E = 52 * U;
  }
  function slow(world, view) { // text plates, ~8 Hz
    const p = world.player, H0 = p.heading; put(cH, pad3(H0) + '°'); const o = p.orderedHeading, d = o == null ? 0 : wrapPi(o - H0); put(cO, o == null ? (Math.abs(p.rudder) > .04 ? 'HELM' : '—') : pad3(o) + '°'); cls(course, 'turning', o != null && Math.abs(d) > .02); put(cV, view.mode === 'control' ? '—' : pad3(view.bearing) + '°');
    const L = targetContact(world); let c = L; if (!c) for (const k of world.contacts) if (k.range && k.state !== 'dead' && k.state !== 'sinking' && (!c || k.range < c.range)) c = k; cls(card, 'locked', L); cls(card, 'has', c);
    if (c) {
      const ship = world.ships.find((q) => q.id === c.shipId), known = !!c.type, aob = wrapPi(c.bearing + Math.PI - (c.heading || 0)), adv = L && firingAdvice(world); put(tn, !L ? `Nearest: ${known ? dims(c.type).label : 'unknown'}` : known ? ship?.name || dims(c.type).label : 'Unknown vessel'); put(te, !L ? 'Lock  L' : adv.turn ? adv.text : known && ship?.name ? dims(c.type).label : c.source === 'hydrophone' ? 'Hydrophone' : ''); cls(te, 'warn', L && adv.turn);
      put(td[0], `${pad3(c.bearing)}°`); put(td[1], c.range ? `${(Math.round(c.range / 50) * 50).toLocaleString('en-US')} m` : '?'); put(td[2], pad3(c.heading || 0) + '°'); put(td[3], `${(c.speed / KN || 0).toFixed(0)} kn`); put(td[4], `${Math.round(Math.abs(aob) / DEG)}° ${aob > 0 ? 'R' : 'L'}`); td[4].style.color = aob > 0 ? '#9fe0a2' : '#f59a80';
    } else { put(tn, 'No contact'); put(te, 'Sea is quiet'); }
    const a = world.alert || 0; put(dS, ALERT[a]); det.style.setProperty('--c', ACOL[a]); put(dB, !world.ships.length ? SKY[a] : (a || world.detection > .25) && world.detectedBy ? BY[world.detectedBy] || world.detectedBy : IDLE[a]); put(tB, `Time ×${view.timeScale || 1}`); cls(dt0, 'fast', view.timeScale > 1);
    const sig = world.objectives.map(objKey).join('|'); if (sig !== objSig) { objSig = sig; ul.replaceChildren(); for (const q of world.objectives) { const li = el('li', q.state + (q.optional ? ' opt' : ''), '<i></i><span></span>', ul); li.lastChild.textContent = q.text + (q.optional ? ' (optional)' : ''); } }
    damage(p); const al = airAlarm(world); if (alarm.hidden === !!al) alarm.hidden = !al; if (al) { put(alarm.firstChild, al.text); put(alarm.lastChild, al.sub); }
    cls(keyEl.gun, 'on', p.gun.manned); cls(keyEl.flak, 'on', p.flak?.manned); cls(keyEl.silent, 'on', p.silent); cls(keyEl.periscope, 'on', p.scopeWanted); cls(keyEl.chart, 'on', chart.open); cls(keyEl.surface, 'on', p.orderedDepth < 1); cls(keyEl.periscopeDepth, 'on', Math.abs(p.orderedDepth - 13) < 1.5); cls(keyEl.dive, 'on', p.orderedDepth > 30);
  }
  function update(dt, world, view) {
    if (!world || !view) return; const v = view, w2 = root.clientWidth || innerWidth, h2 = root.clientHeight || innerHeight; if (v.mode === 'menu' || !inGame) { if (!game.hidden) game.hidden = true; return; }
    if (game.hidden) game.hidden = false; if (v.mode !== mode || w2 !== W || h2 !== H) layout(v.mode); if (world !== last) { last = world; chart.reset(); objSig = ''; lines.splice(0).forEach((l) => l.p.remove()); }
    chart.record(world); if (screens.base && screens.base !== 'pause') return;
    for (let i = lines.length - 1; i >= 0; i--) { const L = lines[i]; if (L.n < L.s.length) { L.n = Math.min(L.s.length, L.n + dt * 55); L.span.textContent = L.s.slice(0, Math.ceil(L.n)); } L.t += dt; if (L.t > 8) { L.p.classList.add('gone'); if (L.t > 9) { L.p.remove(); lines.splice(i, 1); } } }
    acc += dt; if (chart.open) { if (acc > 1 / 32) { chart.draw(acc, world, W, H, U); acc = 0; } return; }
    optics.draw(world, v, W, H, U); if (acc < 1 / 32) return; const q = Math.min(acc, .1); acc = 0; tick++; if (v.mode === 'outside') { if (tick % 4 === 1) { cinema(world, v); slow(world, v); } return; }
    sonar.draw(q, world, v, layout.D); if (tick & 1) { panel.draw(world, v, layout.P, layout.Ph, q * 2); eye.draw(q * 2, world, layout.E); } else { depth.draw(world.player, layout.G, world.layer); hiding.update(world); torps.update(world); } tele.draw(world.player, layout.T, q); if (tick % 4 === 1) slow(world, v);
  }
  return {
    el: root, update, say,
    showMenu(list) { inGame = false; chart.toggle(false); screens.menu(list); }, showBriefing(s) { inGame = false; screens.briefing(s); },
    showGame() { inGame = true; screens.closeModal(); screens.show(null); chart.toggle(false); lines.splice(0).forEach((l) => l.p.remove()); }, showEnd(world, info) { chart.toggle(false); screens.end(world, info); },
    setPaused(b) { if (b) screens.pause(true); else if (screens.base === 'pause') screens.pause(false); }, toggleChart() { chart.toggle(); return chart.open; }, toggleHelp() { screens.help(); return screens.modal === 'help'; },
    /** closes the topmost help / credits / chart; true if something was closed */
    closeOverlay() { if (screens.closeModal()) return true; if (chart.open) { chart.toggle(false); return true; } return false; }, isOverlayOpen: () => !!(screens.base || screens.modal || chart.open || !screens.load.hidden),
    setTerrain(t) { chart.setTerrain(t); sonar.setTerrain(t && !t.isOpenSea ? { at: t.heightAt } : null); }, setCredits(l) { screens.credits = l || []; }, setLoading(p, t) { screens.loading(p, t); }, hide() { inGame = false; screens.closeModal(); screens.show(null); chart.toggle(false); game.hidden = true; },
  };
}
void wrap2pi; void text; void mmss; void C;
