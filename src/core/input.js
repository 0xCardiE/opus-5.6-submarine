// Keyboard + mouse. Click on the sea locks the pointer (falls back to drag-look when the browser refuses). Tab frees the cursor.
export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.keys = new Set(); this.dx = 0; this.dy = 0; this.wheel = 0; this.fire = false; this.zoomHeld = false;
    this.handlers = {}; this.enabled = false; this.drag = false; this.lockFailed = false;
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Escape') { if (!e.repeat) this.handlers.key?.('Escape', e); return; }
      if (!this.enabled || /INPUT|SELECT|TEXTAREA/.test(e.target?.tagName || '')) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash', 'Quote'].includes(e.code)) e.preventDefault();
      const again = e.repeat || this.keys.has(e.code); this.keys.add(e.code); if (again) return; // one press is one order, also with key repeat or a chattering key
      if (e.code === 'Space') { this.trigger(true); this.handlers.fire?.(true); } else this.handlers.key?.(e.code, e);
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.key === 'Meta') this.keys.clear(); /* macOS sends no keyup for keys that go up while Cmd is down */ if (e.code === 'Space') this.trigger(false); });
    addEventListener('blur', () => { this.keys.clear(); this.drag = false; this.zoomHeld = false; this.trigger(false); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return; canvas.focus({ preventScroll: true });
      if (e.button === 2) { this.handlers.zoom?.(true); return; }
      if (e.button !== 0) return;
      if (this.locked) { this.trigger(true); this.handlers.fire?.(); return; }
      if (this.lockFailed) this.trigger(true); this.drag = true; this.lock();
    });
    addEventListener('pointerup', (e) => { if (e.button === 0) { this.drag = false; this.trigger(false); } });
    addEventListener('pointermove', (e) => { if (!this.enabled) return; if (this.locked || this.drag) { this.dx += clampMove(e.movementX); this.dy += clampMove(e.movementY); } });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (this.enabled) this.wheel += Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 40); }, { passive: false });
    document.addEventListener('pointerlockchange', () => this.handlers.lock?.(this.locked));
  }
  /** fire button (Space or left mouse) goes down or up */
  trigger(on) { if (this.held === on) return; this.held = on; this.handlers.trigger?.(on); }
  get locked() { return document.pointerLockElement === this.canvas; }
  lock() { if (this.lockFailed) return; try { const p = this.canvas.requestPointerLock?.(); p?.catch?.(() => { this.lockFailed = true; }); } catch { this.lockFailed = true; } }
  unlock() { if (this.locked) document.exitPointerLock(); }
  axis(neg, pos) { return (this.keys.has(pos) ? 1 : 0) - (this.keys.has(neg) ? 1 : 0); }
  take() { const r = { dx: this.dx, dy: this.dy, wheel: this.wheel }; this.dx = this.dy = this.wheel = 0; return r; }
}
const clampMove = (v) => Math.max(-150, Math.min(150, v || 0));
