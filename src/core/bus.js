export class Bus {
  constructor() { this.map = new Map(); }
  on(type, fn) { if (!this.map.has(type)) this.map.set(type, new Set()); this.map.get(type).add(fn); return () => this.off(type, fn); }
  off(type, fn) { this.map.get(type)?.delete(fn); }
  emit(type, data = {}) {
    for (const key of [type, '*']) for (const fn of [...(this.map.get(key) || [])]) {
      try { fn(data, type); } catch (e) { console.error(`bus handler for "${type}" failed`, e); }
    }
  }
}
