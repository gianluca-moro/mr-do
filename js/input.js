'use strict';
(() => {
  // Directions: 0 up, 1 right, 2 down, 3 left
  const KEY_DIRS = {
    ArrowUp: 0, KeyW: 0,
    ArrowRight: 1, KeyD: 1,
    ArrowDown: 2, KeyS: 2,
    ArrowLeft: 3, KeyA: 3,
  };
  const FIRE_KEYS = new Set(['Space', 'KeyZ', 'KeyX', 'KeyJ', 'KeyK']);

  class Input {
    constructor() {
      this.stack = [];
      this.joyDir = -1;
      this.listeners = {};
      window.addEventListener('keydown', (e) => this.onKeyDown(e));
      window.addEventListener('keyup', (e) => this.onKeyUp(e));
      window.addEventListener('blur', () => this.clear());
    }

    on(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); }
    emit(name, ...args) { (this.listeners[name] || []).forEach((fn) => fn(...args)); }
    clear() { this.stack.length = 0; this.joyDir = -1; }

    get dir() {
      if (this.joyDir >= 0) return this.joyDir;
      return this.stack.length ? KEY_DIRS[this.stack[this.stack.length - 1]] : -1;
    }

    onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const code = e.code;
      this.emit('any');
      if (code in KEY_DIRS) {
        e.preventDefault();
        const i = this.stack.indexOf(code);
        if (i >= 0) this.stack.splice(i, 1);
        this.stack.push(code);
        return;
      }
      const isFire = FIRE_KEYS.has(code);
      const isStart = code === 'Enter' || code === 'NumpadEnter';
      if (isFire || isStart) e.preventDefault();
      if (e.repeat) return;
      if (isFire) this.emit('fire');
      else if (isStart) this.emit('start');
      else if (code === 'KeyP' || code === 'Escape') this.emit('pause');
      else if (code === 'KeyM') this.emit('mute');
    }

    onKeyUp(e) {
      const i = this.stack.indexOf(e.code);
      if (i >= 0) this.stack.splice(i, 1);
    }

    bindDpad(pad) {
      // Pointer id -> pressed direction; the most recent press wins.
      const active = new Map();
      const refresh = () => {
        const dirs = [...active.values()].filter((d) => d >= 0);
        this.joyDir = dirs.length ? dirs[dirs.length - 1] : -1;
        for (const btn of pad.querySelectorAll('.dir')) {
          btn.classList.toggle('pressed', Number(btn.dataset.dir) === this.joyDir);
        }
      };
      // Sliding a finger onto another button switches direction.
      const dirAt = (e) => {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const btn = el && el.closest('#dpad .dir');
        return btn ? Number(btn.dataset.dir) : -1;
      };
      pad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try { pad.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        this.emit('any');
        active.delete(e.pointerId);
        active.set(e.pointerId, dirAt(e));
        refresh();
      });
      pad.addEventListener('pointermove', (e) => {
        if (!active.has(e.pointerId)) return;
        e.preventDefault();
        const d = dirAt(e);
        if (d !== active.get(e.pointerId)) {
          active.delete(e.pointerId);
          active.set(e.pointerId, d);
          refresh();
        }
      });
      const end = (e) => {
        if (active.delete(e.pointerId)) refresh();
      };
      pad.addEventListener('pointerup', end);
      pad.addEventListener('pointercancel', end);
      pad.addEventListener('lostpointercapture', end);
      pad.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    bindButton(el, name) {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.classList.add('pressed');
        this.emit('any');
        this.emit(name);
      });
      const up = () => el.classList.remove('pressed');
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  BB.Input = Input;
})();
