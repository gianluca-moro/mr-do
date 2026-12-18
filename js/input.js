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

    bindJoystick(base, knob) {
      let pid = null;
      const setDir = (d) => {
        this.joyDir = d;
        base.dataset.dir = String(d);
      };
      const update = (e) => {
        const r = base.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const rad = r.width / 2;
        const len = Math.hypot(dx, dy);
        const max = rad * 0.55;
        const k = len > max ? max / len : 1;
        knob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
        if (len < rad * 0.16) { setDir(-1); return; }
        const ax = Math.abs(dx), ay = Math.abs(dy);
        let horizontal = ax > ay;
        // Hysteresis near diagonals keeps the direction from flickering.
        if (this.joyDir >= 0) {
          const wasHorizontal = this.joyDir === 1 || this.joyDir === 3;
          if (wasHorizontal && ay < ax * 1.25) horizontal = true;
          else if (!wasHorizontal && ax < ay * 1.25) horizontal = false;
        }
        setDir(horizontal ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
      };
      const end = (e) => {
        if (e.pointerId !== pid) return;
        pid = null;
        setDir(-1);
        knob.style.transform = 'translate(-50%, -50%)';
      };
      base.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (pid !== null) return;
        pid = e.pointerId;
        try { base.setPointerCapture(pid); } catch (_) { /* ignore */ }
        this.emit('any');
        update(e);
      });
      base.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        e.preventDefault();
        update(e);
      });
      base.addEventListener('pointerup', end);
      base.addEventListener('pointercancel', end);
      base.addEventListener('lostpointercapture', end);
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
