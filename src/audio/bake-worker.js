// Bakes the sound bank off the main thread. in: [[name, variant], ...]  out: {key, data} per sound, then {done}
import { Bank } from './bank.js';
self.onmessage = (e) => { for (const [n, v] of e.data) { const data = Bank.raw(n, v); self.postMessage({ key: n + ':' + v, data }, [data.buffer]); } self.postMessage({ done: true }); };
