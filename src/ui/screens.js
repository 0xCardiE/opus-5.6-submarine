// Full-screen sheets: menu, briefing, help, credits, pause, end, loading.
import { el, esc, put, swallow, TYPED, text } from './draw.js';
import { profile, poster, dims } from './silhouettes.js';
import { KN } from '../core/math.js';
const BOAT = { type7: 'Type VII U-boat', gato: 'Gato-class submarine', uclass: 'U-class submarine' };
// Lettering drawn for this game: condensed wood-type capitals, 100 units high.
const S = 'fill="none" stroke="currentColor" stroke-width="19" stroke-linejoin="miter"';
const LET = {
  S: [50, `<path ${S} d="M40.5 33V25A15.5 15.5 0 0 0 9.5 25V30C9.5 51 40.5 48 40.5 70V75A15.5 15.5 0 0 1 9.5 75V67"/>`], I: [19, `<path ${S} d="M9.5 0V100"/>`], L: [40, `<path ${S} d="M9.5 0V90.5H40"/>`], E: [42, `<path ${S} d="M42 9.5H9.5V90.5H42M9.5 49H37"/>`],
  N: [54, `<path ${S} d="M9.5 0V100M44.5 0V100"/><path fill="currentColor" d="M0 0H20L54 100H34Z"/>`], T: [48, `<path ${S} d="M0 9.5H48M24 0V100"/>`], K: [55, `<path ${S} d="M9.5 0V100"/><path fill="currentColor" d="M34 0H54L31 47L55 100H34L19 64V34Z"/>`], R: [52, `<path ${S} d="M9.5 100V9.5H26A14.5 14.5 0 0 1 40.5 24V38A14.5 14.5 0 0 1 26 52.5H9.5"/><path fill="currentColor" d="M21 55L37 50L52 100H32Z"/>`],
  P: [19, `<path ${S} d="M9.5 0V100"/><path fill="currentColor" d="M4.5 2V-27H1V-43Q1-48 6-48H18Q22-48 22-44V-31H14.5V2Z"/><circle cx="17.5" cy="-39.5" r="3.6" fill="#d8482a"/>`],
};
export function title() { // the first I is a raised periscope; the letters stand in the sea
  let x = 0, a = ''; /* P = periscope I */ for (const c of 'SPLENT KILLER') { if (c === ' ') { x += 26; continue; } const [w, p] = LET[c]; a += `<g transform="translate(${x} 0)">${p}</g>`; x += w + 9; } x -= 9;
  let wave = `M-10 71`; for (let i = 0; i <= x + 20; i += 24) wave += `q6 -5 12 0t12 0`; const low = wave + `V130H-10Z`;
  return `<svg class="sk-title" viewBox="-2 -52 ${x + 4} 158" role="img" aria-label="Silent Killer"><defs><clipPath id="skL"><path d="${low}"/></clipPath><filter id="skInk" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency=".09 .5" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -8 6.7"/><feComposite in="SourceGraphic" operator="in"/></filter></defs>
  <g filter="url(#skInk)"><g color="#efe4c6">${a}</g></g><g clip-path="url(#skL)"><g color="#1d3a45">${a}</g></g><path d="${wave}" fill="none" stroke="#efe4c6" stroke-width="2.2"/></svg>`;
}
const canvas = (w, h, fn, cls = '') => { const c = document.createElement('canvas'), d = Math.min(2, devicePixelRatio || 1); c.width = w * d; c.height = h * d; c.className = cls; const g = c.getContext('2d'); g.scale(d, d); fn(g, w, h); c.setAttribute('aria-hidden', 'true'); return c; };
const targetOf = (s) => (s.ships || []).find((q) => q.isTarget)?.type || (s.ships || []).find((q) => !/corvette|destroyer|patrol/.test(q.type))?.type || 'cargo';
export const KEYS = [
  ['The boat', [['W S', 'Engine order up, down'], ['A D', 'Rudder to port, to starboard'], ['Q E', 'Five metres shallower, deeper'], ['X', 'Surface'], ['C', 'Periscope depth'], ['V', 'Dive deep'], ['N', 'Silent running'], ['T', 'Steer where you look']]],
  ['The attack', [['L', 'Lock the ship in view'], ['Space', 'Fire (or left click)'], ['F', 'Salvo of 1, 2 or 4'], ['G', 'Man the deck gun'], ['P', 'Periscope up, down'], ['B', 'Go to the bridge']]],
  ['The view', [['Mouse', 'Look around (click the sea first)'], ['Tab', 'Free the cursor'], ['Wheel', 'Zoom, also right button'], ['M', 'Tactical chart'], [', .', 'Time slower, faster'], ['H', 'This page'], ['Esc', 'Pause']]],
];
export class Screens {
  constructor(root, actions, hooks) {
    this.a = actions; this.hooks = hooks; this.base = null; this.modal = null; this.credits = [];
    this.el = el('div', 'sk-screens', '', root); this.over = el('div', 'sk-screens sk-over', '', root); this.load = el('div', 'sk-load', `<div class="sk-load-in">${title()}<div class="sk-load-bar"><i></i></div><p role="status"></p></div>`, root); this.load.hidden = true;
    for (const e of [this.el, this.over, this.load]) swallow(e);
    this.el.addEventListener('click', (e) => this.click(e)); this.over.addEventListener('click', (e) => this.click(e));
    addEventListener('keydown', (e) => { // menus only: the game's own keys belong to the input module
      if (e.key === 'Escape' && !this.hooks.inGame()) { if (this.modal) this.closeModal(); else if (this.base === 'briefing') this.menu(this.list); return; }
      const box = this.modal ? this.over : this.base ? this.el : null; if (!box) return; const f = [...box.querySelectorAll('button,input,a[href]')].filter((b) => !b.disabled); if (!f.length) return; const i = f.indexOf(document.activeElement);
      if (e.key === 'Tab') { if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
      else if (/^Arrow(Left|Right|Up|Down)$/.test(e.key) && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); f[(Math.max(i, 0) + (/Right|Down/.test(e.key) ? (i < 0 ? 0 : 1) : f.length - 1)) % f.length].focus(); }
    });
  }
  show(name, node) { this.base = name; this.el.replaceChildren(); this.el.className = `sk-screens is-${name || 'none'}`; if (node) { this.el.append(node); node.scrollTop = 0; (node.querySelector('[data-first]') || node.querySelector('button'))?.focus({ preventScroll: true }); } this.hooks.changed(); }
  openModal(name, node) { this.back = document.activeElement; this.modal = name; this.over.replaceChildren(node); this.over.classList.add('on'); (node.querySelector('[data-first]') || node.querySelector('button'))?.focus({ preventScroll: true }); this.hooks.changed(); }
  closeModal() { if (!this.modal) return false; this.modal = null; this.over.replaceChildren(); this.over.classList.remove('on'); if (this.back?.isConnected) this.back.focus({ preventScroll: true }); this.hooks.changed(); return true; }
  click(e) {
    const b = e.target.closest('[data-do]'); if (!b) return; const [d, v] = b.dataset.do.split(':'), A = this.a; this.hooks.ui(d);
    if (d === 'pick') { const s = this.list.find((q) => q.id === v); A.selectScenario?.(v); if (this.base === 'menu') this.briefing(s); }
    else if (d === 'start') A.start?.(v); else if (d === 'menu') this.menu(this.list); else if (d === 'help') this.help(); else if (d === 'credits') { this.showCredits(); A.credits?.(); } else if (d === 'close') this.closeModal();
    else if (d === 'resume') { this.show(null); A.resume?.(); } else if (d === 'restart') { this.show(null); A.restart?.(); } else if (d === 'quit') { A.quitToMenu?.(); if (this.base !== 'menu' && this.list) this.menu(this.list); }
    else if (d === 'quality') { A.setQuality?.(v); this.set().quality = v; b.parentNode.querySelectorAll('button').forEach((q) => q.setAttribute('aria-pressed', q === b)); }
  }
  set() { return this.settings || (this.settings = { volume: .8, quality: 'high', sensitivity: 1, ...(this.a.settings || {}) }); }
  menu(list) {
    this.list = list || this.list || []; const n = el('main', 'sk-menu', `<header>${title()}<p class="sk-sub"><span>Five submarine patrols</span><i></i><span>1939 &ndash; 1945</span></p></header><nav class="sk-nav"><button class="sk-link" data-do="help">Controls</button><button class="sk-link" data-do="credits">Credits</button></nav><div class="sk-cards" role="group" aria-label="Missions"></div><footer>Non-commercial fan demo, made with Claude Opus 5.6</footer>`), box = n.querySelector('.sk-cards');
    this.list.forEach((s, i) => { let best = 0; try { best = JSON.parse(localStorage.getItem('sk.best.' + s.id)) || 0; } catch { /* no storage */ } const b = el('button', 'sk-card', '', box); b.dataset.do = 'pick:' + s.id; if (!i) b.dataset.first = 1; b.style.setProperty('--i', i); b.append(canvas(240, 160, (g, w, h) => poster(g, w, h, s.env, targetOf(s), s.boat))); const lv = '◆'.repeat(s.difficulty || 1) + '<b>' + '◆'.repeat(5 - (s.difficulty || 1)) + '</b>'; el('div', 'sk-card-t', `<time>${esc(s.date)}</time><h2>${esc(s.title)}</h2><p>${esc(s.place)}</p><p class="sk-card-b"><span>${esc(s.boatName)}</span><span class="sk-lv" aria-label="Difficulty ${s.difficulty} of 5">${lv}</span></p>${best ? `<p class="sk-best">Best ${Math.round(best).toLocaleString('en-US')} t</p>` : ''}`, b); });
    this.closeModal(); this.show('menu', n);
  }
  briefing(s) {
    this.cur = s; const types = [...new Map((s.ships || []).slice().sort((a, b) => (b.isTarget ? 1 : 0) - (a.isTarget ? 1 : 0) || dims(b.type).length - dims(a.type).length).map((q) => [q.type, q])).values()].slice(0, 4), count = (t) => (s.ships || []).filter((q) => q.type === t).length;
    const n = el('main', 'sk-brief', `<article class="sk-paper sk-orders"><div class="sk-ohead"><span>Operation order</span><span>${esc(s.date)}${s.time ? ', ' + esc(s.time) : ''}</span></div><h1>${esc(s.title)}</h1><dl><dt>Boat</dt><dd>${esc(s.boatName)}, ${BOAT[s.boat] || ''}</dd><dt>Captain</dt><dd>${esc(s.captain)}</dd><dt>Area</dt><dd>${esc(s.place)}</dd><dt>Armament</dt><dd>${(s.bow || 0) + (s.stern || 0)} tubes, ${s.torpedoes ?? 0} spare torpedoes, ${s.gunAmmo ?? 0} shells</dd></dl><p class="sk-intro">${esc(s.intro)}</p><h3>Objectives</h3><ol>${(s.objectives || []).map((o) => `<li>${esc(o.text)}${o.optional ? ' <em>(optional)</em>' : ''}</li>`).join('')}</ol></article>
      <section class="sk-paper sk-recog"><div class="sk-ohead"><span>Ship recognition</span><span>${esc(s.boatName)}</span></div><div class="sk-sils"></div><h3>What really happened</h3><p class="sk-hist">${esc(s.history)}</p></section><div class="sk-row"><button class="sk-btn" data-do="menu">Back</button><button class="sk-btn sk-go" data-first data-do="start:${esc(s.id)}">Start patrol</button></div>`);
    const box = n.querySelector('.sk-sils'); for (const q of types) { const d = dims(q.type), f = el('figure', q.isTarget ? 'tgt' : '', '', box); f.append(canvas(420, 62, (g, w, h) => { const px = w * .96 * Math.max(.22, d.length / 262); g.strokeStyle = 'rgba(30,24,14,.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, h - 9.5); g.lineTo(w, h - 9.5); g.stroke(); profile(g, q.type, (w - px) / 2, h - 10, px, '#1e1912', 1, 1.05); })); el('figcaption', '', `<b>${esc(d.label)}${q.isTarget && q.name ? `, ${esc(q.name)}` : ''}</b><span>${d.length} m &nbsp; ${(d.tons || 0).toLocaleString('en-US')} t &nbsp; ${d.maxSpeed} kn${count(q.type) > 1 ? ` &nbsp; &times;${count(q.type)}` : ''}</span>`, f); }
    this.closeModal(); this.show('briefing', n);
  }
  help() {
    if (this.modal === 'help') return this.closeModal();
    this.openModal('help', el('div', 'sk-sheet sk-paper', `<div class="sk-ohead"><span>Standing orders</span><span>Controls</span></div><div class="sk-keys">${KEYS.map(([h, r]) => `<section><h3>${h}</h3><dl>${r.map(([k, t]) => `<dt>${k.split(' ').map((q) => `<kbd>${q}</kbd>`).join('')}</dt><dd>${t}</dd>`).join('')}</dl></section>`).join('')}</div>
      <section class="sk-how"><h3>How to sink a ship</h3><p>Find the contact on the sonar dial. The red mark at the top is your bow. Click the dial at the contact and the boat turns to it. Raise the periscope, point at the ship and press <kbd>L</kbd>. Hold the lock until the solution is good, then press <kbd>Space</kbd>. The best shot meets the target from the side, at 500 to 1,500 metres.</p><h3>How to stay alive</h3><p>Escorts hear a fast boat and see a high periscope. Go slow, use silent running, and lower the scope between looks. If they attack, dive deep, change course after each pattern, and turn your bow or stern to the sonar.</p></section><div class="sk-row"><button class="sk-btn" data-first data-do="close">Close</button></div>`));
  }
  showCredits() { this.openModal('credits', el('div', 'sk-sheet sk-paper', `<div class="sk-ohead"><span>Credits and sources</span><span>Non-commercial</span></div><p class="sk-lead">A fan demo made with Claude Opus 5.6. The code uses or adapts the work below. Thank you to every author.</p><ul class="sk-cred">${this.credits.map((c) => `<li><b>${/^https?:/.test(c.url || '') ? `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.name)}</a>` : esc(c.name)}</b><span>${esc(c.author)}</span><i>${esc(c.license)}</i><p>${esc(c.usedFor)}</p></li>`).join('')}</ul><div class="sk-row"><button class="sk-btn" data-first data-do="close">Close</button></div>`)); }
  pause(on) {
    if (!on) { if (this.base === 'pause') this.show(null); this.closeModal(); return; } const s = this.set(), n = el('div', 'sk-pause', `<div class="sk-plate"><h1>Paused</h1><button class="sk-btn sk-go" data-first data-do="resume">Resume patrol</button><button class="sk-btn" data-do="help">Controls</button><button class="sk-btn" data-do="restart">Restart mission</button><button class="sk-btn" data-do="quit">Main menu</button><hr>
      <label>Volume<input type="range" min="0" max="1" step=".02" value="${s.volume}" data-set="volume"></label><label>Mouse<input type="range" min=".3" max="2.5" step=".05" value="${s.sensitivity}" data-set="sensitivity"></label><div class="sk-seg" role="group" aria-label="Quality"><span>Quality</span>${['low', 'medium', 'high'].map((q) => `<button data-do="quality:${q}" aria-pressed="${q === s.quality}">${q}</button>`).join('')}</div></div>`);
    n.addEventListener('input', (e) => { const k = e.target.dataset.set, v = +e.target.value; s[k] = v; if (k === 'volume') this.a.setVolume?.(v); else this.a.setSensitivity?.(v); }); this.show('pause', n);
  }
  end(w, info = {}) {
    if (typeof info === 'string') info = { won: w.status === 'won', reason: info }; const won = info.won ?? w.status === 'won', s = w.scenario || this.cur || {}, st = w.stats || {}, sunk = st.sunk || [], i = (this.list || []).findIndex((q) => q.id === s.id), nx = this.list?.[i + 1], tons = Math.round(st.tonnage || 0).toLocaleString('en-US');
    const n = el('main', 'sk-end', `<article class="sk-paper"><div class="sk-ohead"><span>Patrol report, ${esc(s.boatName)}</span><span>${esc(s.date)}</span></div><div class="sk-stamp ${won ? 'won' : ''}">${won ? 'Mission<br>accomplished' : w.player?.hull <= 0 ? 'Boat<br>lost' : 'Mission<br>failed'}</div><h1>${esc(s.title)}</h1><p class="sk-reason">${esc(info.reason || '')}</p>
      <table><tbody><tr><th>Tonnage sunk</th><td>${tons} t</td><th>Ships sunk</th><td>${sunk.length}</td></tr><tr><th>Torpedoes</th><td>${st.hits || 0} hits of ${st.fired || 0}${st.fired ? ` (${Math.round(100 * (st.hits || 0) / st.fired)}%)` : ''}</td><th>Gun</th><td>${st.shellHits || 0} hits of ${st.shells || 0}</td></tr><tr><th>Times detected</th><td>${st.timesDetected || 0}</td><th>Time at sea</th><td>${Math.floor((w.t || 0) / 60)} min</td></tr></tbody></table>
      <div class="sk-obj2">${(w.objectives || []).map((o) => `<p class="${o.state}"><span>${o.state === 'done' ? 'Done' : o.state === 'failed' ? 'Failed' : 'Not met'}</span>${esc(o.text)}</p>`).join('')}</div><div class="sk-sunk"></div><h3>What really happened</h3><p class="sk-hist">${esc(s.history)}</p></article><div class="sk-row"><button class="sk-btn" data-do="quit">Main menu</button><button class="sk-btn ${won ? '' : 'sk-go'}" ${won && nx ? '' : 'data-first'} data-do="restart">${won ? 'Play again' : 'Try again'}</button>${nx ? `<button class="sk-btn ${won ? 'sk-go' : ''}" ${won ? 'data-first' : ''} data-do="pick2">Next: ${esc(nx.title)}</button>` : ''}</div>`);
    if (nx) n.querySelector('[data-do=pick2]').addEventListener('click', () => { this.a.selectScenario?.(nx.id); this.briefing(nx); });
    const box = n.querySelector('.sk-sunk'); for (const q of sunk.slice(0, 8)) { const f = el('figure', '', '', box); f.append(canvas(128, 34, (g, W, H) => { const px = 124 * Math.max(.3, dims(q.type).length / 262); profile(g, q.type, (W - px) / 2, H - 4, px, '#1e1912', 1, 1.1); g.fillRect(0, H - 4, W, 1); })); el('figcaption', '', `${esc(q.name || dims(q.type).label)}<br>${(q.tons || 0).toLocaleString('en-US')} t`, f); } if (sunk.length > 8) el('span', 'sk-more', `and ${sunk.length - 8} more`, box);
    this.closeModal(); this.show('end', n);
  }
  loading(p, t) { const on = p < 1; this.load.hidden = !on; if (!on) return; this.load.querySelector('i').style.width = `${Math.round(p * 100)}%`; put(this.load.querySelector('p'), t || ''); }
}
void TYPED; void text; void KN;
