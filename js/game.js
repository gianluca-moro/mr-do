'use strict';
(() => {
  const { COLS, ROWS } = BB;
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], OPP = [2, 3, 0, 1];
  const PLAYER_SPEED = 4.0, DIG_SPEED = 3.2, PUSH_SPEED = 2.2;
  const FALL_SPEED = 7.5, WOBBLE_TIME = 0.75;
  const SPARK_SPEED = 7.5, SPARK_LIFE = 4, SPARK_HW = 0.27;
  const FRENZY_TIME = 7;
  const EXTRA_LIFE_EVERY = 20000;
  const EPS = 1e-4;
  const TAU = Math.PI * 2;
  const idx = (c, r) => r * COLS + c;
  const inb = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const hSeg = (px, py, x0, x1, y) => {
    const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0, dy = py - y;
    return dx * dx + dy * dy;
  };
  const vSeg = (px, py, y0, y1, x) => {
    const dy = py < y0 ? y0 - py : py > y1 ? py - y1 : 0, dx = px - x;
    return dx * dx + dy * dy;
  };

  function difficulty(n) {
    return {
      quota: Math.min(5 + n, 12),
      enemySpeed: Math.min(2.4 + 0.16 * (n - 1), 3.9),
      spawnInterval: Math.max(2.6 - 0.15 * (n - 1), 1.1),
      frustration: Math.max(6 - 0.4 * (n - 1), 2.5),
      maxDrillers: Math.min(1 + Math.floor(n / 2), 4),
      randomness: Math.max(0.25 - 0.02 * (n - 1), 0.06),
    };
  }

  class Game {
    constructor(canvas, sound, input) {
      this.sound = sound;
      this.input = input;
      this.renderer = new BB.Renderer(canvas, this);
      this.hiScore = parseInt(localStorage.getItem('bb_hiscore') || '0', 10) || 0;
      this.particles = [];
      this.popups = [];
      this.enemies = [];
      this.boulders = [];
      this.time = 0;
      this.paused = false;
      this.score = 0;
      this.lives = 3;
      this.level = 1;
      this.nextLife = EXTRA_LIFE_EVERY;
      this.clearBonus = 0;
      this.overT = 0;
      this.dist = new Int16Array(COLS * ROWS);
      this.queue = new Int16Array(COLS * ROWS);
      this.bgrid = new Uint8Array(COLS * ROWS);
      this.loadLevel(1);
      this.state = 'title';
    }

    // ---------- level setup ----------
    loadLevel(n) {
      this.level = n;
      const map = BB.MAPS[(n - 1) % BB.MAPS.length];
      this.palette = BB.PALETTES[(n - 1) % BB.PALETTES.length];
      this.diff = difficulty(n);
      const L = (this.lvl = {
        dug: new Uint8Array(COLS * ROWS),
        ehA: new Float32Array((COLS - 1) * ROWS),
        ehB: new Float32Array((COLS - 1) * ROWS),
        evA: new Float32Array(COLS * (ROWS - 1)),
        evB: new Float32Array(COLS * (ROWS - 1)),
        gems: new Uint8Array(COLS * ROWS),
        gemsLeft: 0,
        start: { c: 6, r: ROWS - 1 },
      });
      this.boulders = [];
      let nest = { c: 6, r: 5 };
      const rnd = BB.mulberry32(n * 31 + 7);
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const ch = map[r][c];
          if (ch === '=' || ch === 'P' || ch === 'N') L.dug[idx(c, r)] = 1;
          if (ch === 'P') L.start = { c, r };
          else if (ch === 'N') nest = { c, r };
          else if (ch === 'g') { L.gems[idx(c, r)] = 1; L.gemsLeft++; }
          else if (ch === 'o') this.boulders.push(this.makeBoulder(c, r, rnd));
        }
      }
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (!L.dug[idx(c, r)]) continue;
          if (c + 1 < COLS && L.dug[idx(c + 1, r)]) this.openEdge(c, r, 1);
          if (r + 1 < ROWS && L.dug[idx(c, r + 1)]) this.openEdge(c, r, 2);
        }
      }
      this.quota = this.diff.quota;
      this.spawned = 0;
      this.killed = 0;
      this.nest = { c: nest.c, r: nest.r, state: 'spawning', timer: 1.5, bonusTaken: false };
      this.renderer.buildDirt();
      this.resetRound();
    }

    makeBoulder(c, r, rnd) {
      const shape = [];
      for (let i = 0; i < 9; i++) shape.push(0.86 + rnd() * 0.16);
      return { x: c, y: r, state: 'idle', t: 0, startY: r, kills: 0, targetX: c, rot: rnd() * TAU, shape, remove: false };
    }

    resetRound() {
      const s = this.findSafeStart();
      this.player = {
        x: s.c, y: s.r, dir: 1, face: 1, moving: false, digging: false, anim: 0,
        pushing: null, digT: 0, dead: false, deathT: 0, deathKind: '',
      };
      this.enemies = [];
      this.spark = null;
      this.sparkCharge = 1;
      this.sparkRecharge = 1.2;
      this.frenzyT = 0;
      this.eatChain = 0;
      this.sound.setTempo(1);
      this.gemStreak = 0;
      this.lastGemT = -10;
      this.nest.timer = 1.5;
      if (this.spawned < this.quota) this.nest.state = 'spawning';
      this.state = 'ready';
      this.stateT = 2.2;
    }

    findSafeStart() {
      const st = this.lvl.start;
      if (!this.boulderAt(st.c, st.r)) return st;
      let best = null, bestD = Infinity;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (!this.lvl.dug[idx(c, r)] || this.boulderAt(c, r)) continue;
          if (c === this.nest.c && r === this.nest.r) continue;
          const d = Math.abs(c - st.c) + Math.abs(r - st.r);
          if (d < bestD) { bestD = d; best = { c, r }; }
        }
      }
      return best || st;
    }

    // ---------- tunnel graph ----------
    edgeSum(c, r, d) {
      const L = this.lvl;
      let i;
      switch (d) {
        case 1: if (c < 0 || c >= COLS - 1 || r < 0 || r >= ROWS) return 0; i = r * (COLS - 1) + c; return L.ehA[i] + L.ehB[i];
        case 3: if (c <= 0 || c >= COLS || r < 0 || r >= ROWS) return 0; i = r * (COLS - 1) + c - 1; return L.ehA[i] + L.ehB[i];
        case 2: if (r < 0 || r >= ROWS - 1 || c < 0 || c >= COLS) return 0; i = r * COLS + c; return L.evA[i] + L.evB[i];
        case 0: if (r <= 0 || r >= ROWS || c < 0 || c >= COLS) return 0; i = (r - 1) * COLS + c; return L.evA[i] + L.evB[i];
      }
      return 0;
    }

    isOpen(c, r, d) { return this.edgeSum(c, r, d) >= 0.999; }

    // Records how far an edge has been dug, measured from cell (c,r) going in direction d.
    digEdge(c, r, d, t) {
      const L = this.lvl;
      const v = Math.min(1, t);
      let arr, i;
      switch (d) {
        case 1: if (c < 0 || c >= COLS - 1) return; arr = L.ehA; i = r * (COLS - 1) + c; break;
        case 3: if (c <= 0 || c >= COLS) return; arr = L.ehB; i = r * (COLS - 1) + c - 1; break;
        case 2: if (r < 0 || r >= ROWS - 1) return; arr = L.evA; i = r * COLS + c; break;
        case 0: if (r <= 0 || r >= ROWS) return; arr = L.evB; i = (r - 1) * COLS + c; break;
        default: return;
      }
      if (arr[i] < v) arr[i] = v;
    }

    openEdge(c, r, d) { this.digEdge(c, r, d, 1); }

    digCell(c, r) { if (inb(c, r)) this.lvl.dug[idx(c, r)] = 1; }

    // Is the point inside the dug tunnel shape, shrunk by `hw` (tunnel half width is 0.4)?
    inTunnel(px, py, hw) {
      const L = this.lvl, hw2 = hw * hw;
      const cx = Math.round(px), cy = Math.round(py);
      if (inb(cx, cy) && L.dug[idx(cx, cy)]) {
        const dx = px - cx, dy = py - cy;
        if (dx * dx + dy * dy <= hw2) return true;
      }
      if (cy >= 0 && cy < ROWS && Math.abs(py - cy) <= hw) {
        const f = Math.floor(px);
        for (let c = f - 1; c <= f + 1; c++) {
          if (c < 0 || c >= COLS - 1) continue;
          const i = cy * (COLS - 1) + c, a = Math.min(1, L.ehA[i]), b = Math.min(1, L.ehB[i]);
          if (a + b >= 0.999) { if (hSeg(px, py, c, c + 1, cy) <= hw2) return true; continue; }
          if (a > 0 && hSeg(px, py, c, c + a, cy) <= hw2) return true;
          if (b > 0 && hSeg(px, py, c + 1 - b, c + 1, cy) <= hw2) return true;
        }
      }
      if (cx >= 0 && cx < COLS && Math.abs(px - cx) <= hw) {
        const f = Math.floor(py);
        for (let r = f - 1; r <= f + 1; r++) {
          if (r < 0 || r >= ROWS - 1) continue;
          const i = r * COLS + cx, a = Math.min(1, L.evA[i]), b = Math.min(1, L.evB[i]);
          if (a + b >= 0.999) { if (vSeg(px, py, r, r + 1, cx) <= hw2) return true; continue; }
          if (a > 0 && vSeg(px, py, r, r + a, cx) <= hw2) return true;
          if (b > 0 && vSeg(px, py, r + 1 - b, r + 1, cx) <= hw2) return true;
        }
      }
      return false;
    }

    // ---------- boulder occupancy ----------
    occupies(b, c, r) {
      if (b.remove) return false;
      if (b.state === 'slide') return r === b.y && (c === Math.floor(b.x) || c === Math.ceil(b.x));
      if (b.state === 'fall') return c === b.x && (r === Math.floor(b.y) || r === Math.ceil(b.y));
      return c === b.x && r === b.y;
    }

    boulderAt(c, r, except = null) {
      for (const b of this.boulders) if (b !== except && this.occupies(b, c, r)) return b;
      return null;
    }

    refreshBoulderGrid() {
      const G = this.bgrid;
      G.fill(0);
      const mark = (c, r) => { if (inb(c, r)) G[idx(c, r)] = 1; };
      for (const b of this.boulders) {
        if (b.remove) continue;
        if (b.state === 'slide') { mark(Math.floor(b.x), b.y); mark(Math.ceil(b.x), b.y); }
        else if (b.state === 'fall') { mark(b.x, Math.floor(b.y)); mark(b.x, Math.ceil(b.y)); }
        else mark(b.x, b.y);
      }
    }

    // ---------- game flow ----------
    get inGame() { return this.state !== 'title' && this.state !== 'gameover'; }

    startGame() {
      this.sound.init();
      this.paused = false;
      this.sound.resume();
      this.score = 0;
      this.lives = 3;
      this.nextLife = EXTRA_LIFE_EVERY;
      this.particles = [];
      this.popups = [];
      this.loadLevel(1);
      this.sound.roundStart();
    }

    togglePause() {
      if (!this.inGame) return;
      this.paused = !this.paused;
      if (this.paused) this.sound.pause();
      else this.sound.resume();
    }

    update(dt) {
      this.time += dt;
      this.updateEffects(dt);
      switch (this.state) {
        case 'ready':
          this.stateT -= dt;
          if (this.stateT <= 0) { this.state = 'playing'; this.sound.startMusic(); }
          break;
        case 'playing':
          this.updatePlaying(dt);
          break;
        case 'dying':
          this.stateT -= dt;
          this.player.deathT += dt;
          this.refreshBoulderGrid();
          this.updateBoulders(dt);
          this.updateEnemyDeaths(dt);
          if (this.stateT <= 0) this.afterDeath();
          break;
        case 'levelclear':
          this.stateT -= dt;
          this.updateEnemyDeaths(dt);
          if (this.stateT <= 0) { this.loadLevel(this.level + 1); this.sound.roundStart(); }
          break;
        case 'gameover':
          this.overT += dt;
          break;
      }
    }

    updatePlaying(dt) {
      if (this.frenzyT > 0) {
        this.frenzyT -= dt;
        if (this.frenzyT <= 0) { this.frenzyT = 0; this.sound.setTempo(1); }
      }
      this.updatePlayer(dt);
      if (this.state !== 'playing') return;
      this.refreshBoulderGrid();
      this.computeDist();
      this.updateNest(dt);
      for (const e of this.enemies) this.updateEnemy(e, dt);
      this.updateEnemyDeaths(dt);
      this.updateBoulders(dt);
      if (this.state !== 'playing') return;
      this.updateSpark(dt);
      this.checkCollisions();
      if (this.state !== 'playing') return;
      this.updateSparkCharge(dt);
      this.checkLevelClear();
    }

    checkLevelClear() {
      if (this.lvl.gemsLeft > 0 && this.killed < this.quota) return;
      this.state = 'levelclear';
      this.stateT = 3.2;
      this.clearBonus = 1000 + 500 * (this.level - 1);
      this.addScore(this.clearBonus);
      this.spark = null;
      this.frenzyT = 0;
      this.sound.stopMusic();
      this.sound.setTempo(1);
      this.sound.levelClear();
    }

    killPlayer(kind) {
      if (this.state !== 'playing') return;
      this.state = 'dying';
      this.stateT = 2.4;
      const p = this.player;
      p.dead = true;
      p.deathT = 0;
      p.deathKind = kind;
      p.moving = false;
      p.pushing = null;
      this.spark = null;
      this.sound.stopMusic();
      this.sound.setTempo(1);
      this.sound.death();
    }

    afterDeath() {
      this.lives--;
      // Living beetles go back into the nest and will be spawned again.
      this.spawned -= this.enemies.filter((e) => e.state !== 'dead').length;
      if (this.lives <= 0) { this.gameOver(); return; }
      this.resetRound();
      this.sound.roundStart();
    }

    gameOver() {
      this.state = 'gameover';
      this.overT = 0;
      this.enemies = [];
      if (this.score > this.hiScore) this.hiScore = this.score;
      localStorage.setItem('bb_hiscore', String(this.hiScore));
      this.sound.stopMusic();
      this.sound.gameOver();
    }

    addScore(pts, x, y, color, big, label) {
      this.score += pts;
      if (x !== undefined) {
        this.popups.push({ x, y, text: label || String(pts), t: 0, max: 1.1, color: color || '#ffffff', big: !!big });
      }
      while (this.score >= this.nextLife) {
        this.nextLife += EXTRA_LIFE_EVERY;
        this.lives++;
        this.sound.extraLife();
        const p = this.player;
        this.popups.push({ x: p.x, y: p.y - 0.6, text: '1UP!', t: 0, max: 1.5, color: '#7dffc8', big: true });
      }
      if (this.score > this.hiScore) this.hiScore = this.score;
    }

    // ---------- player ----------
    updatePlayer(dt) {
      const p = this.player;
      p.moving = false;
      p.digging = false;
      const want = this.input.dir;
      if (want >= 0) {
        let remaining = dt, guard = 0;
        while (remaining > 1e-6 && guard++ < 8) {
          const cx = Math.round(p.x), cy = Math.round(p.y);
          if (Math.abs(p.x - cx) < EPS && Math.abs(p.y - cy) < EPS) {
            p.x = cx;
            p.y = cy;
            p.pushing = null;
            p.face = want;
            const res = this.playerCanEnter(cx, cy, want);
            if (!res) break;
            p.dir = want;
            if (res !== true) p.pushing = res;
          } else if (want === OPP[p.dir]) {
            p.dir = want;
            p.face = want;
            p.pushing = null;
          }
          // Perpendicular input while between cells: keep going and turn at the next cell.
          const d = p.dir;
          const tx = DX[d] > 0 ? Math.floor(p.x) + 1 : DX[d] < 0 ? Math.ceil(p.x) - 1 : Math.round(p.x);
          const ty = DY[d] > 0 ? Math.floor(p.y) + 1 : DY[d] < 0 ? Math.ceil(p.y) - 1 : Math.round(p.y);
          if (!inb(tx, ty)) break;
          if (!p.pushing && this.boulderAt(tx, ty)) break;
          const ox = tx - DX[d], oy = ty - DY[d];
          const open = this.isOpen(ox, oy, d);
          const speed = p.pushing ? PUSH_SPEED : open ? PLAYER_SPEED : DIG_SPEED;
          const dist = Math.abs(tx - p.x) + Math.abs(ty - p.y);
          const step = Math.min(dist, speed * remaining);
          remaining -= step / speed;
          p.x += DX[d] * step;
          p.y += DY[d] * step;
          p.moving = true;
          const t = 1 - (dist - step);
          if (!open) {
            p.digging = true;
            this.digEdge(ox, oy, d, t);
          }
          if (t >= 0.5) this.digCell(tx, ty);
          const arrived = step >= dist - 1e-9;
          if (arrived) { p.x = tx; p.y = ty; }
          if (p.pushing) {
            const b = p.pushing;
            b.x = arrived ? b.targetX : p.x + DX[d];
            b.rot += DX[d] * step * 2.4;
            this.slideDig(b, d);
            if (arrived) { b.state = 'idle'; p.pushing = null; }
          }
          this.playerTouch();
        }
      }
      if (p.moving) p.anim += dt;
      if (p.digging) {
        p.digT -= dt;
        if (p.digT <= 0) {
          p.digT = 0.12;
          this.sound.dig();
          this.dirtBurst(p.x + DX[p.dir] * 0.35, p.y + DY[p.dir] * 0.35, 2);
        }
      }
    }

    // Returns false (blocked), true (free) or the boulder that starts being pushed.
    playerCanEnter(cx, cy, d) {
      const tx = cx + DX[d], ty = cy + DY[d];
      if (!inb(tx, ty)) return false;
      const b = this.boulderAt(tx, ty);
      if (!b) return true;
      if (b.state !== 'idle' || DY[d] !== 0) return false;
      const bx = tx + DX[d];
      if (!inb(bx, ty) || this.boulderAt(bx, ty)) return false;
      if (bx === this.nest.c && ty === this.nest.r) return false;
      if (this.lvl.gems[idx(bx, ty)]) return false;
      for (const e of this.enemies) {
        if (e.state !== 'dead' && Math.abs(e.x - bx) < 0.9 && Math.abs(e.y - ty) < 0.9) return false;
      }
      b.state = 'slide';
      b.targetX = bx;
      return b;
    }

    playerTouch() {
      const p = this.player;
      const cx = Math.round(p.x), cy = Math.round(p.y);
      if (this.lvl.gems[idx(cx, cy)] && Math.abs(p.x - cx) + Math.abs(p.y - cy) < 0.45) this.collectGem(cx, cy);
      const n = this.nest;
      if (n.state === 'bonus' && Math.abs(p.x - n.c) + Math.abs(p.y - n.r) < 0.5) this.collectBonus();
    }

    collectGem(c, r) {
      this.lvl.gems[idx(c, r)] = 0;
      this.lvl.gemsLeft--;
      if (this.time - this.lastGemT < 1.1) this.gemStreak++;
      else this.gemStreak = 1;
      this.lastGemT = this.time;
      this.addScore(50);
      this.sound.gem(this.gemStreak);
      this.sparkle(c, r, this.palette.gem, 10);
      if (this.gemStreak % 8 === 0) {
        this.addScore(500, c, r - 0.3, '#ffcf3f', true, '+500 STREAK');
        this.sound.streak();
      }
    }

    collectBonus() {
      const n = this.nest;
      n.state = 'gone';
      n.bonusTaken = true;
      this.addScore(1000, n.c, n.r - 0.3, '#7dffc8', true);
      this.frenzyT = FRENZY_TIME;
      this.eatChain = 0;
      this.sound.mushroom();
      this.sound.setTempo(1.3);
      this.sparkle(n.c, n.r, '#7dffc8', 18);
    }

    // ---------- boulders ----------
    slideDig(b, d) {
      const ox = b.targetX - DX[d];
      const t = Math.abs(b.x - ox);
      this.digEdge(ox, b.y, d, t);
      if (t >= 0.5) this.digCell(b.targetX, b.y);
    }

    unsupported(b) {
      const r = b.y + 1;
      if (r >= ROWS) return false;
      return !!this.lvl.dug[idx(b.x, r)] && !this.boulderAt(b.x, r, b);
    }

    playerHolding(b) {
      const p = this.player;
      if (!p || p.dead) return false;
      return Math.abs(p.x - b.x) < 0.75 && p.y > b.y + 0.25 && p.y < b.y + 1.5;
    }

    canFallInto(c, r, b) {
      return inb(c, r) && !!this.lvl.dug[idx(c, r)] && !this.boulderAt(c, r, b);
    }

    updateBoulders(dt) {
      const p = this.player;
      for (const b of this.boulders) {
        if (b.remove) continue;
        switch (b.state) {
          case 'idle':
            if (this.unsupported(b)) {
              b.state = 'wobble';
              b.t = 0;
              this.sound.wobble();
            }
            break;
          case 'wobble':
            if (!this.unsupported(b)) { b.state = 'idle'; b.t = 0; break; }
            if (this.playerHolding(b)) { b.t = Math.min(b.t + dt, WOBBLE_TIME * 0.4); break; }
            b.t += dt;
            if (b.t >= WOBBLE_TIME) {
              b.state = 'fall';
              b.startY = b.y;
              b.kills = 0;
              b.t = 0;
              this.digCell(b.x, b.y);
              this.sound.fall();
            }
            break;
          case 'slide': {
            if (p.pushing === b && !p.dead) break;
            const d = b.targetX > b.x ? 1 : 3;
            const step = PUSH_SPEED * dt;
            if (Math.abs(b.targetX - b.x) <= step) b.x = b.targetX;
            else b.x += DX[d] * step;
            b.rot += DX[d] * step * 2.4;
            this.slideDig(b, d);
            if (b.x === b.targetX) b.state = 'idle';
            break;
          }
          case 'fall': {
            b.t += dt;
            let move = FALL_SPEED * dt;
            while (move > 0) {
              const next = Math.floor(b.y + EPS) + 1;
              const gap = next - b.y;
              if (move < gap) { b.y += move; move = 0; break; }
              move -= gap;
              b.y = next;
              if (!this.canFallInto(b.x, next + 1, b)) { this.landBoulder(b); break; }
              this.openEdge(b.x, next, 2);
            }
            if (!b.remove) this.crushCheck(b);
            break;
          }
        }
      }
      this.boulders = this.boulders.filter((b) => !b.remove);
    }

    landBoulder(b) {
      this.crushCheck(b);
      const fell = b.y - b.startY;
      const onNest = b.x === this.nest.c && b.y === this.nest.r;
      const onStart = b.x === this.lvl.start.c && b.y === this.lvl.start.r;
      if (fell >= 2 || onNest || onStart) {
        b.remove = true;
        this.debris(b.x, b.y);
        this.sound.crash();
      } else {
        b.state = 'idle';
        b.t = 0;
        this.dirtBurst(b.x, b.y + 0.4, 6);
        this.sound.thud();
      }
    }

    crushCheck(b) {
      for (const e of this.enemies) {
        if (e.state === 'dead') continue;
        const dy = e.y - b.y;
        if (Math.abs(e.x - b.x) < 0.7 && dy > -0.3 && dy < 0.75) {
          const pts = Math.min(1000 * Math.pow(2, b.kills), 8000);
          b.kills++;
          this.killEnemy(e, 'crush');
          this.addScore(pts, e.x, e.y - 0.3, '#ffcf3f', true);
          this.sound.crush();
        }
      }
      const p = this.player;
      if (this.state === 'playing' && !p.dead) {
        const dy = p.y - b.y;
        if (Math.abs(p.x - b.x) < 0.6 && dy > -0.2 && dy < 0.65) this.killPlayer('crush');
      }
    }

    // ---------- enemies ----------
    computeDist() {
      const D = this.dist, Q = this.queue, G = this.bgrid, L = this.lvl, p = this.player;
      D.fill(-1);
      let head = 0, tail = 0;
      const seed = (c, r) => {
        if (!inb(c, r)) return;
        const i = idx(c, r);
        if (D[i] === 0 || !L.dug[i] || G[i]) return;
        D[i] = 0;
        Q[tail++] = i;
      };
      seed(Math.floor(p.x + EPS), Math.floor(p.y + EPS));
      seed(Math.ceil(p.x - EPS), Math.ceil(p.y - EPS));
      while (head < tail) {
        const i = Q[head++];
        const c = i % COLS, r = (i - c) / COLS;
        for (let d = 0; d < 4; d++) {
          const nc = c + DX[d], nr = r + DY[d];
          if (!inb(nc, nr)) continue;
          const n = idx(nc, nr);
          if (D[n] !== -1 || G[n] || !this.isOpen(c, r, d)) continue;
          D[n] = D[i] + 1;
          Q[tail++] = n;
        }
      }
    }

    updateNest(dt) {
      const n = this.nest;
      if (n.state !== 'spawning') return;
      if (this.spawned >= this.quota) {
        if (n.bonusTaken) n.state = 'gone';
        else {
          n.state = 'bonus';
          this.sound.bonusAppear();
          this.sparkle(n.c, n.r, '#7dffc8', 14);
        }
        return;
      }
      n.timer -= dt;
      if (n.timer > 0) return;
      const p = this.player;
      const blocked = Math.hypot(p.x - n.c, p.y - n.r) < 1.2 || this.bgrid[idx(n.c, n.r)] ||
        this.enemies.some((e) => e.state !== 'dead' && Math.hypot(e.x - n.c, e.y - n.r) < 0.7);
      if (blocked) { n.timer = 0.3; return; }
      this.spawnEnemy();
      n.timer = this.diff.spawnInterval;
    }

    spawnEnemy() {
      const n = this.nest;
      this.enemies.push({
        x: n.c, y: n.r, dir: 2, type: 'bug', state: 'spawn', t: 0, anim: Math.random() * 3,
        deadT: 0, deathKind: '', frust: 0, drillT: 0, waitT: 0, stuck: false,
      });
      this.spawned++;
      this.sound.spawn();
    }

    drillerCount() {
      let k = 0;
      for (const e of this.enemies) if (e.state !== 'dead' && e.type === 'driller') k++;
      return k;
    }

    updateEnemy(e, dt) {
      if (e.state === 'dead') return;
      e.anim += dt;
      if (e.state === 'spawn') {
        e.t += dt;
        if (e.t >= 0.6) { e.state = 'walk'; e.stuck = true; }
        return;
      }
      const ci = idx(Math.round(e.x), Math.round(e.y));
      if (e.type === 'driller') e.drillT += dt;
      else if (this.dist[ci] < 0) e.frust += dt;
      else e.frust = Math.max(0, e.frust - dt * 2);
      if (e.waitT > 0) { e.waitT -= dt; return; }
      const frenzy = this.frenzyT > 0;
      const base = this.diff.enemySpeed * (frenzy ? 0.65 : 1);
      let remaining = dt, guard = 0;
      while (remaining > 1e-6 && guard++ < 8) {
        const cx = Math.round(e.x), cy = Math.round(e.y);
        if (Math.abs(e.x - cx) < EPS && Math.abs(e.y - cy) < EPS) {
          e.x = cx;
          e.y = cy;
          this.enemyAtCenter(e);
          if (e.stuck || e.waitT > 0) break;
        }
        const d = e.dir;
        const tx = DX[d] > 0 ? Math.floor(e.x) + 1 : DX[d] < 0 ? Math.ceil(e.x) - 1 : Math.round(e.x);
        const ty = DY[d] > 0 ? Math.floor(e.y) + 1 : DY[d] < 0 ? Math.ceil(e.y) - 1 : Math.round(e.y);
        if (!inb(tx, ty) || this.bgrid[idx(tx, ty)]) {
          // Path got blocked (e.g. a boulder moved in): turn back.
          e.dir = OPP[d];
          if (guard > 2) break;
          continue;
        }
        const ox = tx - DX[d], oy = ty - DY[d];
        const open = this.isOpen(ox, oy, d);
        if (!open && e.type !== 'driller') { e.type = 'driller'; e.drillT = 0; }
        const speed = open ? base : base * 0.6;
        const dist = Math.abs(tx - e.x) + Math.abs(ty - e.y);
        const step = Math.min(dist, speed * remaining);
        remaining -= step / speed;
        e.x += DX[d] * step;
        e.y += DY[d] * step;
        if (!open) {
          const t = 1 - (dist - step);
          this.digEdge(ox, oy, d, t);
          if (t >= 0.5) this.digCell(tx, ty);
          if (Math.random() < dt * 8) this.dirtBurst(e.x + DX[d] * 0.35, e.y + DY[d] * 0.35, 1);
        }
        if (step >= dist - 1e-9) { e.x = tx; e.y = ty; }
      }
    }

    enemyAtCenter(e) {
      const i = idx(e.x, e.y);
      const reach = this.dist[i] >= 0;
      const frenzy = this.frenzyT > 0;
      if (e.type === 'driller') {
        if (frenzy || (reach && e.drillT > 1.5) || e.drillT > 8) { e.type = 'bug'; e.frust = 0; }
      } else if (!frenzy && e.frust > this.diff.frustration && this.drillerCount() < this.diff.maxDrillers) {
        e.type = 'driller';
        e.drillT = 0;
      }
      if (e.type === 'driller') this.chooseDrillDir(e);
      else this.chooseDir(e, reach, frenzy);
    }

    chooseDir(e, reach, frenzy) {
      const c = e.x, r = e.y, D = this.dist, p = this.player;
      const opts = [];
      for (let d = 0; d < 4; d++) {
        const nc = c + DX[d], nr = r + DY[d];
        if (inb(nc, nr) && !this.bgrid[idx(nc, nr)] && this.isOpen(c, r, d)) opts.push(d);
      }
      e.stuck = opts.length === 0;
      if (e.stuck) return;
      const back = e.dir >= 0 ? OPP[e.dir] : -1;
      const fwd = opts.length > 1 ? opts.filter((d) => d !== back) : opts;
      const dn = (d) => D[idx(c + DX[d], r + DY[d])];
      if (frenzy) {
        let best = -1, bestV = -Infinity;
        for (const d of fwd) {
          const v = (dn(d) < 0 ? 99 : dn(d)) + Math.random() * 0.5;
          if (v > bestV) { bestV = v; best = d; }
        }
        e.dir = best;
        return;
      }
      if (reach && D[idx(c, r)] === 0) {
        const dx = p.x - c, dy = p.y - r;
        let d = -1;
        if (Math.abs(dx) > 0.02) d = dx > 0 ? 1 : 3;
        else if (Math.abs(dy) > 0.02) d = dy > 0 ? 2 : 0;
        if (d >= 0 && opts.includes(d)) { e.dir = d; return; }
        e.waitT = 0.2;
        return;
      }
      if (reach) {
        if (Math.random() < this.diff.randomness && fwd.length > 1) { e.dir = pick(fwd); return; }
        const cur = D[idx(c, r)];
        let best = -1, bestV = Infinity;
        for (const d of opts) {
          const v = dn(d);
          if (v >= 0 && v < cur && v + Math.random() * 0.01 < bestV) { bestV = v; best = d; }
        }
        e.dir = best >= 0 ? best : pick(fwd);
        return;
      }
      // Player unreachable: wander, leaning towards the player.
      if (Math.random() < 0.6) {
        const toward = fwd.filter((d) => (DX[d] !== 0 && Math.sign(p.x - c) === DX[d]) || (DY[d] !== 0 && Math.sign(p.y - r) === DY[d]));
        if (toward.length) { e.dir = pick(toward); return; }
      }
      e.dir = pick(fwd);
    }

    chooseDrillDir(e) {
      const c = e.x, r = e.y, p = this.player;
      const dx = Math.round(p.x) - c, dy = Math.round(p.y) - r;
      const prefs = [];
      const hx = dx > 0 ? 1 : 3, vy = dy > 0 ? 2 : 0;
      if (Math.abs(dx) >= Math.abs(dy)) {
        if (dx !== 0) prefs.push(hx);
        if (dy !== 0) prefs.push(vy);
      } else {
        prefs.push(vy);
        if (dx !== 0) prefs.push(hx);
      }
      if (dx === 0 && dy === 0) {
        const ex = p.x - c, ey = p.y - r;
        if (Math.abs(ex) > 0.02) prefs.push(ex > 0 ? 1 : 3);
        else if (Math.abs(ey) > 0.02) prefs.push(ey > 0 ? 2 : 0);
      }
      const ok = (d) => {
        const nc = c + DX[d], nr = r + DY[d];
        return inb(nc, nr) && !this.bgrid[idx(nc, nr)];
      };
      for (const d of prefs) if (ok(d)) { e.dir = d; e.stuck = false; return; }
      if (dx === 0 && dy === 0) { e.waitT = 0.2; e.stuck = false; return; }
      const back = OPP[e.dir];
      const rest = [0, 1, 2, 3].filter((d) => ok(d) && d !== back);
      if (rest.length) { e.dir = pick(rest); e.stuck = false; return; }
      if (ok(back)) { e.dir = back; e.stuck = false; return; }
      e.stuck = true;
    }

    updateEnemyDeaths(dt) {
      for (const e of this.enemies) if (e.state === 'dead') e.deadT += dt;
      this.enemies = this.enemies.filter((e) => e.state !== 'dead' || e.deadT < 0.8);
    }

    killEnemy(e, kind) {
      if (e.state === 'dead') return;
      e.state = 'dead';
      e.deadT = 0;
      e.deathKind = kind;
      this.killed++;
      this.sparkle(e.x, e.y, e.type === 'driller' ? '#c9a2ff' : '#ff8a5c', 10);
    }

    // ---------- spark ----------
    throwSpark() {
      if (this.state !== 'playing' || this.spark || this.sparkCharge < 1) return;
      const p = this.player, k = Math.SQRT1_2;
      let vx, vy;
      switch (p.face) {
        case 0: vx = k; vy = -k; break;
        case 1: vx = k; vy = -k; break;
        case 2: vx = -k; vy = k; break;
        default: vx = -k; vy = -k; break;
      }
      this.spark = { x: p.x, y: p.y, vx, vy, life: SPARK_LIFE, age: 0, trail: [] };
      this.sparkCharge = 0;
      this.sound.throwSpark();
    }

    updateSpark(dt) {
      const s = this.spark;
      if (!s) return;
      s.age += dt;
      s.life -= dt;
      if (s.life <= 0) {
        this.sparkle(s.x, s.y, '#ffd84a', 6);
        this.spark = null;
        this.sparkRecharge = 1.2;
        return;
      }
      const p = this.player;
      let dist = SPARK_SPEED * dt;
      while (dist > 1e-6) {
        const st = Math.min(0.05, dist);
        dist -= st;
        let nx = s.x + s.vx * st, ny = s.y + s.vy * st;
        if (!this.inTunnel(nx, ny, SPARK_HW)) {
          const okX = this.inTunnel(nx, s.y, SPARK_HW), okY = this.inTunnel(s.x, ny, SPARK_HW);
          if (okX && !okY) { s.vy = -s.vy; ny = s.y; }
          else if (okY && !okX) { s.vx = -s.vx; nx = s.x; }
          else { s.vx = -s.vx; s.vy = -s.vy; nx = s.x; ny = s.y; }
        }
        s.x = nx;
        s.y = ny;
        for (const e of this.enemies) {
          if (e.state !== 'walk') continue;
          if (Math.hypot(e.x - s.x, e.y - s.y) < 0.5) {
            this.killEnemy(e, 'spark');
            this.addScore(500, e.x, e.y - 0.3, '#ffd84a');
            this.sound.hit();
            this.spark = null;
            this.sparkRecharge = 3.5;
            return;
          }
        }
        if (s.age > 0.35 && Math.hypot(p.x - s.x, p.y - s.y) < 0.45) {
          this.spark = null;
          this.sparkCharge = 1;
          this.sound.catchSpark();
          return;
        }
      }
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 8) s.trail.shift();
    }

    updateSparkCharge(dt) {
      if (this.spark || this.sparkCharge >= 1) return;
      this.sparkCharge = Math.min(1, this.sparkCharge + dt / this.sparkRecharge);
      if (this.sparkCharge >= 1) this.sound.sparkReady();
    }

    checkCollisions() {
      const p = this.player;
      for (const e of this.enemies) {
        if (e.state !== 'walk') continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) >= 0.62) continue;
        if (this.frenzyT > 0) {
          const pts = Math.min(400 * Math.pow(2, this.eatChain), 3200);
          this.eatChain++;
          this.killEnemy(e, 'eaten');
          this.addScore(pts, e.x, e.y - 0.3, '#7fd6ff', true);
          this.sound.eat();
        } else {
          this.killPlayer('caught');
          return;
        }
      }
    }

    // ---------- effects ----------
    dirtBurst(x, y, n) {
      const cols = this.palette.dirt;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, v = 0.8 + Math.random() * 1.8;
        this.particles.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, grav: 7,
          life: 0.35 + Math.random() * 0.3, max: 0.65, size: 0.07 + Math.random() * 0.07,
          color: pick(cols), round: false,
        });
      }
    }

    sparkle(x, y, color, n) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + Math.random() * 0.4, v = 1.2 + Math.random() * 1.6;
        this.particles.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, grav: 0,
          life: 0.4 + Math.random() * 0.3, max: 0.7, size: 0.06 + Math.random() * 0.06,
          color: Math.random() < 0.3 ? '#ffffff' : color, round: true,
        });
      }
    }

    debris(x, y) {
      const cols = ['#d8d2dd', '#8d8496', '#4a4352', '#6b6275'];
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * TAU, v = 1 + Math.random() * 2.6;
        this.particles.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, grav: 9,
          life: 0.5 + Math.random() * 0.4, max: 0.9, size: 0.09 + Math.random() * 0.1,
          color: pick(cols), round: false,
        });
      }
      this.dirtBurst(x, y + 0.3, 6);
    }

    updateEffects(dt) {
      for (const p of this.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.grav * dt;
        p.life -= dt;
      }
      this.particles = this.particles.filter((p) => p.life > 0);
      if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
      for (const q of this.popups) q.t += dt;
      this.popups = this.popups.filter((q) => q.t < q.max);
    }
  }

  BB.Game = Game;
})();
