'use strict';
(() => {
  const NOTE_IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midiFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const noteFreq = (n) => {
    const m = /^([A-G])(#|b)?(\d)$/.exec(n);
    const semi = NOTE_IDX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return midiFreq((+m[3] + 1) * 12 + semi);
  };

  // Original 8-bar loop in A minor. '.' = rest, '-' = hold previous note.
  const LEAD = (
    'E4 G4 A4 .  A4 C5 B4 A4 ' +
    'G4 .  E4 G4 A4 -  -  .  ' +
    'E4 G4 A4 .  A4 D5 C5 B4 ' +
    'C5 .  B4 G4 A4 -  -  .  ' +
    'C5 C5 D5 .  E5 D5 C5 A4 ' +
    'G4 .  A4 C5 D5 -  -  .  ' +
    'E5 D5 C5 A4 G4 A4 C5 D5 ' +
    'E5 -  D5 -  A4 -  -  .'
  ).trim().split(/\s+/);
  const BASS_ROOTS = [45, 43, 45, 40, 41, 43, 45, 40]; // A G A E F G A E (octave 2)
  const BASS_PATTERN = [0, null, 12, 0, null, 7, 12, null];
  const BPM = 140;

  class Sound {
    constructor() {
      this.ctx = null;
      this.muted = localStorage.getItem('bb_muted') === '1';
      this.musicOn = false;
      this.tempo = 1;
      this.step = 0;
      this.nextNoteTime = 0;
      this.timer = null;
    }

    init() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = (this.ctx = new AC());
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.6;
        this.master.connect(ctx.destination);
        this.sfx = ctx.createGain();
        this.sfx.gain.value = 0.75;
        this.sfx.connect(this.master);
        this.music = ctx.createGain();
        this.music.gain.value = 0.3;
        this.music.connect(this.master);
        const len = ctx.sampleRate;
        this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended' && !this.paused) this.ctx.resume();
    }

    get ready() { return !!this.ctx; }

    setMuted(m) {
      this.muted = m;
      localStorage.setItem('bb_muted', m ? '1' : '0');
      if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02);
    }
    toggleMute() { this.setMuted(!this.muted); return this.muted; }

    pause() { this.paused = true; if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
    resume() { this.paused = false; if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

    tone({ f, f2 = 0, dur = 0.1, type = 'square', vol = 0.25, delay = 0, attack = 0.005, out = null }) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, t0);
      if (f2) osc.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(out || this.sfx);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    }

    noise({ dur = 0.1, vol = 0.2, freq = 1000, freq2 = 0, q = 1, filter = 'lowpass', delay = 0, out = null, at = null }) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const t0 = at !== null ? at : ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bq = ctx.createBiquadFilter();
      bq.type = filter;
      bq.frequency.setValueAtTime(freq, t0);
      if (freq2) bq.frequency.exponentialRampToValueAtTime(freq2, t0 + dur);
      bq.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(bq);
      bq.connect(g);
      g.connect(out || this.sfx);
      src.start(t0, Math.random() * 0.5);
      src.stop(t0 + dur + 0.03);
    }

    seq(notes, step, opts = {}) {
      notes.forEach((n, i) => {
        if (n) this.tone({ f: noteFreq(n), dur: opts.dur || step * 0.95, type: opts.type || 'square', vol: opts.vol || 0.2, delay: (opts.delay || 0) + i * step });
      });
    }

    // ---- sound effects ----
    dig() { this.noise({ dur: 0.06, vol: 0.12, freq: 380, q: 0.7 }); }
    gem(streak) {
      const f = 740 * Math.pow(2, ((streak - 1) % 8) / 12);
      this.tone({ f, dur: 0.07, vol: 0.18 });
      this.tone({ f: f * 1.5, dur: 0.09, vol: 0.15, delay: 0.05 });
    }
    streak() { this.seq(['C6', 'E6', 'G6', 'C7'], 0.06, { vol: 0.16 }); }
    throwSpark() { this.tone({ f: 260, f2: 1300, dur: 0.16, type: 'sawtooth', vol: 0.14 }); }
    sparkReady() { this.tone({ f: 1320, dur: 0.12, type: 'triangle', vol: 0.18 }); }
    catchSpark() { this.tone({ f: 900, f2: 1500, dur: 0.08, type: 'triangle', vol: 0.2 }); }
    hit() {
      this.noise({ dur: 0.18, vol: 0.35, freq: 2500, freq2: 300, filter: 'bandpass', q: 2 });
      this.tone({ f: 900, f2: 90, dur: 0.25, vol: 0.18 });
    }
    wobble() {
      for (let i = 0; i < 5; i++) this.noise({ dur: 0.04, vol: 0.18, freq: 900, filter: 'bandpass', q: 4, delay: i * 0.13 });
    }
    fall() { this.tone({ f: 620, f2: 140, dur: 0.45, type: 'triangle', vol: 0.18 }); }
    thud() {
      this.noise({ dur: 0.2, vol: 0.4, freq: 500 });
      this.tone({ f: 110, f2: 45, dur: 0.2, type: 'sine', vol: 0.4 });
    }
    crash() {
      this.noise({ dur: 0.45, vol: 0.55, freq: 1400, freq2: 200 });
      this.tone({ f: 95, f2: 35, dur: 0.35, type: 'sine', vol: 0.45 });
    }
    crush() {
      this.tone({ f: 240, f2: 50, dur: 0.22, vol: 0.22 });
      this.noise({ dur: 0.12, vol: 0.3, freq: 700 });
    }
    eat() { this.tone({ f: 330, f2: 1700, dur: 0.16, type: 'square', vol: 0.18 }); }
    spawn() { this.tone({ f: 140, f2: 260, dur: 0.12, type: 'triangle', vol: 0.2 }); }
    bonusAppear() { this.seq(['G5', 'D6', 'G6'], 0.07, { type: 'triangle', vol: 0.18 }); }
    mushroom() { this.seq(['C5', 'G5', 'E5', 'C6', 'G6', 'E6', 'C7'], 0.05, { vol: 0.16 }); }
    extraLife() { this.seq(['E5', 'G5', 'E6', 'C6', 'D6', 'G6'], 0.08, { type: 'triangle', vol: 0.25 }); }
    death() {
      for (let i = 0; i < 12; i++) this.tone({ f: 880 * Math.pow(2, -i / 6), dur: 0.08, vol: 0.18, delay: i * 0.075 });
      this.noise({ dur: 0.5, vol: 0.3, freq: 800, freq2: 100, delay: 0.95 });
    }
    roundStart() { this.seq(['A4', 'C5', 'E5', 'A5', null, 'E5', 'A5'], 0.11, { vol: 0.18 }); }
    levelClear() {
      this.seq(['C5', 'E5', 'G5', 'C6', null, 'A5', 'C6', 'E6', '', 'D6', 'E6', 'G6'], 0.1, { vol: 0.18 });
      this.seq(['C3', null, 'G3', null, 'A3', null, 'E3', null, 'F3', null, 'G3'], 0.1, { type: 'triangle', vol: 0.25, dur: 0.18 });
    }
    gameOver() { this.seq(['A4', 'G4', 'E4', 'D4', 'C4', null, 'A3'], 0.22, { type: 'triangle', vol: 0.28, dur: 0.3 }); }

    // ---- background music ----
    setTempo(t) { this.tempo = t; }
    startMusic() {
      if (!this.ctx || this.musicOn) return;
      this.musicOn = true;
      this.step = 0;
      this.nextNoteTime = this.ctx.currentTime + 0.06;
      this.timer = setInterval(() => this.schedule(), 25);
    }
    stopMusic() {
      this.musicOn = false;
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
    }
    schedule() {
      if (!this.ctx || !this.musicOn) return;
      const spb = 60 / (BPM * this.tempo) / 2;
      // If the tab stalled, skip ahead instead of firing a burst of notes.
      if (this.nextNoteTime < this.ctx.currentTime - 0.2) this.nextNoteTime = this.ctx.currentTime + 0.05;
      while (this.nextNoteTime < this.ctx.currentTime + 0.12) {
        this.playStep(this.step, this.nextNoteTime, spb);
        this.nextNoteTime += spb;
        this.step = (this.step + 1) % LEAD.length;
      }
    }
    playStep(i, t, spb) {
      const ctx = this.ctx;
      const n = LEAD[i];
      if (n !== '.' && n !== '-') {
        let len = 1;
        while (LEAD[(i + len) % LEAD.length] === '-') len++;
        this.musicNote(noteFreq(n), t, spb * len * 0.9, 'square', 0.13);
      }
      const bar = Math.floor(i / 8), pos = i % 8;
      const off = BASS_PATTERN[pos];
      if (off !== null) this.musicNote(midiFreq(BASS_ROOTS[bar] + off), t, spb * 0.85, 'triangle', 0.4);
      if (pos === 0 || pos === 4) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(130, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
        g.gain.setValueAtTime(0.5, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        o.connect(g); g.connect(this.music);
        o.start(t); o.stop(t + 0.16);
      }
      if (pos === 2 || pos === 6) this.noise({ dur: 0.1, vol: 0.18, freq: 1800, filter: 'bandpass', q: 0.8, out: this.music, at: t });
      if (pos % 2 === 1) this.noise({ dur: 0.03, vol: 0.08, freq: 7000, filter: 'highpass', out: this.music, at: t });
    }
    musicNote(f, t, dur, type, vol) {
      const ctx = this.ctx;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.setValueAtTime(vol, t + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.music);
      o.start(t); o.stop(t + dur + 0.02);
    }
  }

  BB.Sound = Sound;
})();
