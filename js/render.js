'use strict';
(() => {
  const { COLS, ROWS } = BB;
  const TAU = Math.PI * 2;
  const DIR_ANGLE = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class Renderer {
    constructor(canvas, game) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.game = game;
      this.u = 32;
      this.dpr = 1;
      this.dirt = document.createElement('canvas');
    }

    get scale() { return this.u * this.dpr; }

    resize(u) {
      this.u = u;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const w = COLS * u, h = ROWS * u;
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this.buildDirt();
    }

    buildDirt() {
      const g = this.game;
      if (!g.palette) return;
      const pal = g.palette;
      const s = this.scale;
      const dc = this.dirt;
      dc.width = this.canvas.width;
      dc.height = this.canvas.height;
      const x = dc.getContext('2d');
      x.setTransform(s, 0, 0, s, s / 2, s / 2);
      const rnd = mulberry32(g.level * 977 + 13);
      const L = -0.5, R = COLS - 0.5, T = -0.5, B = ROWS - 0.5;
      for (let k = 0; k < 4; k++) {
        x.fillStyle = pal.dirt[k];
        x.beginPath();
        if (k === 0) {
          x.rect(L, T, COLS, ROWS);
        } else {
          const top = T + k * (ROWS / 4);
          const ph = rnd() * TAU, amp = 0.12 + rnd() * 0.14, fr = 0.5 + rnd() * 0.6;
          x.moveTo(L, B);
          for (let px = L; px <= R + 0.001; px += 0.25) {
            x.lineTo(px, top + Math.sin(px * fr + ph) * amp + Math.sin(px * 2.3 + ph * 1.7) * amp * 0.4);
          }
          x.lineTo(R, B);
          x.closePath();
        }
        x.fill();
      }
      for (let i = 0; i < 1200; i++) {
        const px = L + rnd() * COLS, py = T + rnd() * ROWS, r = 0.02 + rnd() * 0.05;
        x.fillStyle = rnd() < 0.62 ? 'rgba(0,0,0,0.17)' : 'rgba(255,240,210,0.10)';
        x.fillRect(px, py, r, r);
      }
      for (let i = 0; i < 50; i++) {
        const px = L + rnd() * COLS, py = T + rnd() * ROWS;
        const rx = 0.05 + rnd() * 0.08, ry = rx * (0.55 + rnd() * 0.3);
        x.fillStyle = pal.pebble;
        x.beginPath();
        x.ellipse(px, py, rx, ry, rnd() * TAU, 0, TAU);
        x.fill();
        x.fillStyle = 'rgba(255,255,255,0.18)';
        x.beginPath();
        x.ellipse(px - rx * 0.3, py - ry * 0.3, rx * 0.35, ry * 0.3, 0, 0, TAU);
        x.fill();
      }
      // Soft vignette for depth.
      x.setTransform(1, 0, 0, 1, 0, 0);
      const vg = x.createRadialGradient(dc.width / 2, dc.height / 2, Math.min(dc.width, dc.height) * 0.35, dc.width / 2, dc.height / 2, Math.max(dc.width, dc.height) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.35)');
      x.fillStyle = vg;
      x.fillRect(0, 0, dc.width, dc.height);
    }

    draw() {
      const g = this.game, ctx = this.ctx, s = this.scale;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.dirt, 0, 0);
      ctx.setTransform(s, 0, 0, s, s / 2, s / 2);
      this.drawTunnels(ctx);
      this.drawGems(ctx);
      this.drawNest(ctx);
      for (const b of g.boulders) this.drawBoulder(ctx, b);
      for (const e of g.enemies) this.drawEnemy(ctx, e);
      if (g.state !== 'title') this.drawPlayer(ctx);
      else this.drawPlayer(ctx, true);
      if (g.spark) this.drawSpark(ctx, g.spark);
      this.drawParticles(ctx);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.drawPopups(ctx);
      this.drawMessages(ctx);
    }

    drawTunnels(ctx) {
      const g = this.game, L = g.lvl, pal = g.palette;
      const path = new Path2D();
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS - 1; c++) {
          const i = r * (COLS - 1) + c, a = L.ehA[i], b = L.ehB[i];
          if (a + b >= 0.999) { path.moveTo(c, r); path.lineTo(c + 1, r); continue; }
          if (a > 0) { path.moveTo(c, r); path.lineTo(c + a, r); }
          if (b > 0) { path.moveTo(c + 1, r); path.lineTo(c + 1 - b, r); }
        }
      }
      for (let r = 0; r < ROWS - 1; r++) {
        for (let c = 0; c < COLS; c++) {
          const i = r * COLS + c, a = L.evA[i], b = L.evB[i];
          if (a + b >= 0.999) { path.moveTo(c, r); path.lineTo(c, r + 1); continue; }
          if (a > 0) { path.moveTo(c, r); path.lineTo(c, r + a); }
          if (b > 0) { path.moveTo(c, r + 1); path.lineTo(c, r + 1 - b); }
        }
      }
      const dots = (rad) => {
        const p = new Path2D();
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (!L.dug[r * COLS + c]) continue;
            p.moveTo(c + rad, r);
            p.arc(c, r, rad, 0, TAU);
          }
        }
        return p;
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const layers = [[0.94, pal.rim], [0.8, pal.tunnel], [0.5, pal.floor]];
      for (const [w, col] of layers) {
        ctx.lineWidth = w;
        ctx.strokeStyle = col;
        ctx.stroke(path);
        ctx.fillStyle = col;
        ctx.fill(dots(w / 2));
      }
    }

    drawGems(ctx) {
      const g = this.game, L = g.lvl, t = g.time;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (L.gems[r * COLS + c]) this.drawGem(ctx, c, r, g.palette.gem, t);
        }
      }
    }

    drawGem(ctx, x, y, color, t) {
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = 0.22 + 0.08 * Math.sin(t * 3 + x + y);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, 0.33, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(-0.27, -0.06);
      ctx.lineTo(-0.15, -0.2);
      ctx.lineTo(0.15, -0.2);
      ctx.lineTo(0.27, -0.06);
      ctx.lineTo(0, 0.25);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 0.035;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.moveTo(-0.15, -0.2); ctx.lineTo(0.15, -0.2); ctx.lineTo(0.08, -0.06); ctx.lineTo(-0.08, -0.06);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.moveTo(0.27, -0.06); ctx.lineTo(0.08, -0.06); ctx.lineTo(0, 0.25);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.moveTo(-0.27, -0.06); ctx.lineTo(-0.08, -0.06); ctx.lineTo(0, 0.25);
      ctx.closePath(); ctx.fill();
      const tw = (t * 0.9 + x * 0.37 + y * 0.71) % 3;
      if (tw < 0.3) this.drawStar(ctx, -0.1, -0.14, 0.14 * Math.sin((tw / 0.3) * Math.PI), '#fff');
      ctx.restore();
    }

    drawStar(ctx, x, y, r, color) {
      if (r <= 0) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.quadraticCurveTo(x, y, x, y + r);
      ctx.quadraticCurveTo(x, y, x - r, y);
      ctx.quadraticCurveTo(x, y, x, y - r);
      ctx.fill();
    }

    drawNest(ctx) {
      const g = this.game, n = g.nest, t = g.time;
      if (!n) return;
      ctx.save();
      ctx.translate(n.c, n.r);
      if (n.state === 'spawning') {
        ctx.fillStyle = '#5a3a1c';
        ctx.beginPath();
        ctx.ellipse(0, 0.05, 0.44, 0.36, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#050204';
        ctx.beginPath();
        ctx.ellipse(0, 0.07, 0.32, 0.25, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#8a6136';
        ctx.lineWidth = 0.04;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU + 0.3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 0.3, 0.05 + Math.sin(a) * 0.24);
          ctx.lineTo(Math.cos(a + 0.5) * 0.46, 0.05 + Math.sin(a + 0.5) * 0.37);
          ctx.stroke();
        }
        const blink = Math.sin(t * 2.3) > -0.85;
        if (blink) {
          const glow = 0.6 + 0.4 * Math.sin(t * 6);
          ctx.fillStyle = `rgba(255,${60 + 60 * glow},40,${0.7 + 0.3 * glow})`;
          ctx.beginPath();
          ctx.arc(-0.09, 0.05, 0.045, 0, TAU);
          ctx.arc(0.09, 0.05, 0.045, 0, TAU);
          ctx.fill();
        }
      } else if (n.state === 'bonus') {
        const bob = Math.sin(t * 3) * 0.04;
        const pulse = 0.5 + 0.5 * Math.sin(t * 5);
        const gr = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 0.5);
        gr.addColorStop(0, `rgba(120,255,220,${0.35 + 0.25 * pulse})`);
        gr.addColorStop(1, 'rgba(120,255,220,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(0, 0, 0.5, 0, TAU);
        ctx.fill();
        ctx.translate(0, bob);
        ctx.fillStyle = '#f3e6c4';
        ctx.beginPath();
        ctx.moveTo(-0.08, 0);
        ctx.quadraticCurveTo(-0.12, 0.2, -0.1, 0.3);
        ctx.lineTo(0.1, 0.3);
        ctx.quadraticCurveTo(0.12, 0.2, 0.08, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#25c4a6';
        ctx.beginPath();
        ctx.ellipse(0, 0.02, 0.34, 0.27, 0, Math.PI, TAU);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0d5c4e';
        ctx.lineWidth = 0.035;
        ctx.stroke();
        ctx.fillStyle = '#fff36b';
        for (const [dx, dy, r] of [[-0.17, -0.07, 0.05], [0.04, -0.17, 0.06], [0.2, -0.06, 0.045], [-0.03, -0.04, 0.035]]) {
          ctx.beginPath();
          ctx.arc(dx, dy, r, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    drawBoulder(ctx, b) {
      ctx.save();
      let rot = b.rot;
      if (b.state === 'wobble') {
        ctx.translate(b.x + Math.sin(b.t * 45) * 0.05, b.y);
        rot += Math.sin(b.t * 30) * 0.12;
      } else {
        ctx.translate(b.x, b.y);
      }
      const n = b.shape.length;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rot;
        const r = 0.41 * b.shape[i];
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const gr = ctx.createRadialGradient(-0.13, -0.15, 0.03, 0, 0, 0.46);
      gr.addColorStop(0, '#d8d2dd');
      gr.addColorStop(0.45, '#8d8496');
      gr.addColorStop(1, '#4a4352');
      ctx.fillStyle = gr;
      ctx.fill();
      ctx.lineWidth = 0.04;
      ctx.strokeStyle = '#231e29';
      ctx.stroke();
      ctx.strokeStyle = 'rgba(30,25,35,0.6)';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      const c1 = rot + 0.6, c2 = rot + 2.6;
      ctx.moveTo(Math.cos(c1) * 0.1, Math.sin(c1) * 0.1);
      ctx.lineTo(Math.cos(c1 + 0.3) * 0.25, Math.sin(c1 + 0.3) * 0.25);
      ctx.lineTo(Math.cos(c1 + 0.1) * 0.34, Math.sin(c1 + 0.1) * 0.34);
      ctx.moveTo(Math.cos(c2) * 0.05, Math.sin(c2) * 0.05);
      ctx.lineTo(Math.cos(c2 - 0.2) * 0.22, Math.sin(c2 - 0.2) * 0.22);
      ctx.stroke();
      ctx.restore();
    }

    drawEnemy(ctx, e) {
      const g = this.game;
      ctx.save();
      ctx.translate(e.x, e.y);
      let scale = 1, alpha = 1;
      if (e.state === 'spawn') scale = 0.25 + 0.75 * Math.min(1, e.t / 0.6);
      if (e.state === 'dead') {
        const k = Math.min(1, e.deadT / 0.6);
        alpha = 1 - k;
        if (e.deathKind === 'crush') ctx.scale(1.3, 0.35);
        else { scale = 1 - 0.6 * k; ctx.rotate(k * 8); }
      }
      ctx.globalAlpha = alpha;
      ctx.rotate(DIR_ANGLE[e.dir]);
      ctx.scale(scale, scale);
      const frenzy = g.frenzyT > 0 && e.state !== 'dead';
      let shell = e.type === 'driller' ? '#9b5de5' : '#e8542f';
      let spot = e.type === 'driller' ? '#4b2382' : '#5a1408';
      if (frenzy) {
        const flash = g.frenzyT < 2 && Math.floor(g.time * 8) % 2 === 0;
        shell = flash ? '#ffffff' : '#7fd6ff';
        spot = flash ? '#9fdcff' : '#2b6f9c';
      }
      const legPhase = e.anim * 18;
      ctx.strokeStyle = '#1b1118';
      ctx.lineWidth = 0.05;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        for (let j = 0; j < 3; j++) {
          const yb = -0.1 + j * 0.13;
          const swing = Math.sin(legPhase + j * 2 + (side > 0 ? Math.PI : 0)) * 0.06;
          ctx.beginPath();
          ctx.moveTo(side * 0.18, yb);
          ctx.lineTo(side * 0.37, yb + swing + (j - 1) * 0.07);
          ctx.stroke();
        }
      }
      if (e.type === 'driller' && !frenzy) {
        ctx.fillStyle = '#c8ccd6';
        ctx.beginPath();
        ctx.moveTo(-0.14, -0.2);
        ctx.lineTo(0.14, -0.2);
        ctx.lineTo(0, -0.5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#6b7080';
        ctx.lineWidth = 0.03;
        const off = (e.anim * 0.8) % 0.1;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const yy = -0.22 - k * 0.1 - off;
          const hw = 0.14 * ((yy + 0.5) / 0.3);
          if (hw <= 0) continue;
          ctx.moveTo(-hw, yy + 0.03);
          ctx.lineTo(hw, yy - 0.03);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1b1118';
        ctx.beginPath();
        ctx.arc(0, -0.27, 0.13, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#1b1118';
        ctx.lineWidth = 0.03;
        ctx.beginPath();
        ctx.moveTo(-0.05, -0.36); ctx.quadraticCurveTo(-0.1, -0.48, -0.2, -0.5);
        ctx.moveTo(0.05, -0.36); ctx.quadraticCurveTo(0.1, -0.48, 0.2, -0.5);
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(-0.06, -0.31, 0.038, 0, TAU);
        ctx.arc(0.06, -0.31, 0.038, 0, TAU);
        ctx.fill();
        ctx.fillStyle = frenzy ? '#2b6f9c' : '#000';
        ctx.beginPath();
        ctx.arc(-0.06, -0.325, 0.018, 0, TAU);
        ctx.arc(0.06, -0.325, 0.018, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = shell;
      ctx.beginPath();
      ctx.ellipse(0, 0.04, 0.25, 0.3, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 0.03;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -0.24);
      ctx.lineTo(0, 0.33);
      ctx.stroke();
      ctx.fillStyle = spot;
      for (const [sx, sy, sr] of [[-0.12, -0.04, 0.05], [0.12, -0.04, 0.05], [-0.1, 0.16, 0.045], [0.1, 0.16, 0.045]]) {
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(-0.1, -0.08, 0.04, 0.1, 0.2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    drawPlayer(ctx, idle = false) {
      const g = this.game, p = g.player;
      if (!p) return;
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.dead) {
        const k = Math.min(1, p.deathT / 1.2);
        if (p.deathKind === 'crush') {
          ctx.translate(0, 0.2);
          ctx.scale(1.35, 0.3);
        } else {
          ctx.rotate(p.deathT * 9);
          const sc = 1 - 0.5 * k;
          ctx.scale(sc, sc);
        }
      }
      const f = p.face;
      if (f === 3) ctx.scale(-1, 1);
      else if (f === 0) ctx.rotate(-Math.PI / 2);
      else if (f === 2) { ctx.rotate(Math.PI / 2); ctx.scale(1, -1); }
      const anim = p.anim;
      const bob = p.moving && !idle ? Math.sin(anim * 22) * 0.025 : 0;
      ctx.translate(0, bob);
      if (!p.dead) {
        ctx.fillStyle = 'rgba(255,240,150,0.13)';
        ctx.beginPath();
        ctx.moveTo(0.26, -0.21);
        ctx.lineTo(0.95, -0.5);
        ctx.lineTo(0.95, 0.12);
        ctx.closePath();
        ctx.fill();
      }
      // tail
      ctx.strokeStyle = '#e88aa0';
      ctx.lineWidth = 0.04;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-0.34, 0.08);
      ctx.quadraticCurveTo(-0.45, 0.05 + Math.sin(anim * 10) * 0.04, -0.46, -0.04);
      ctx.stroke();
      // back paw
      const paw = p.moving ? Math.sin(anim * 22) * 0.06 : 0;
      ctx.fillStyle = '#f2a0b4';
      ctx.beginPath();
      ctx.ellipse(-0.14 - paw, 0.29, 0.08, 0.05, 0, 0, TAU);
      ctx.fill();
      // body
      ctx.fillStyle = '#5b4a62';
      ctx.beginPath();
      ctx.ellipse(-0.03, 0.05, 0.34, 0.27, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#76627e';
      ctx.beginPath();
      ctx.ellipse(-0.06, -0.03, 0.22, 0.13, -0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#8f7a96';
      ctx.beginPath();
      ctx.ellipse(0.02, 0.17, 0.2, 0.08, 0, 0, TAU);
      ctx.fill();
      // front paw (digging claw)
      ctx.fillStyle = '#f2a0b4';
      ctx.beginPath();
      ctx.ellipse(0.2 + paw, 0.25, 0.1, 0.06, -0.4, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#fff2d6';
      ctx.lineWidth = 0.022;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const cx = 0.27 + paw + i * 0.015, cy = 0.2 + i * 0.04;
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 0.06, cy - 0.01);
      }
      ctx.stroke();
      // snout
      ctx.fillStyle = '#ff9fb3';
      ctx.beginPath();
      ctx.ellipse(0.3, 0.06, 0.12, 0.075, 0.1, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#c2405e';
      ctx.beginPath();
      ctx.arc(0.41, 0.05, 0.04, 0, TAU);
      ctx.fill();
      // eye
      if (p.dead) {
        ctx.strokeStyle = '#120a12';
        ctx.lineWidth = 0.025;
        ctx.beginPath();
        ctx.moveTo(0.12, -0.08); ctx.lineTo(0.18, -0.02);
        ctx.moveTo(0.18, -0.08); ctx.lineTo(0.12, -0.02);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#120a12';
        ctx.beginPath();
        ctx.arc(0.15, -0.05, 0.035, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(0.162, -0.062, 0.012, 0, TAU);
        ctx.fill();
      }
      // helmet
      ctx.fillStyle = '#ffc93c';
      ctx.beginPath();
      ctx.arc(0.0, -0.13, 0.21, Math.PI, TAU);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e09a14';
      ctx.fillRect(-0.25, -0.15, 0.5, 0.05);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.arc(0.0, -0.13, 0.21, Math.PI, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(-0.07, -0.25, 0.06, 0.03, -0.4, 0, TAU);
      ctx.fill();
      // lamp
      ctx.fillStyle = '#7a5a12';
      ctx.fillRect(0.15, -0.26, 0.08, 0.09);
      ctx.fillStyle = p.dead ? '#776' : '#fffbe0';
      ctx.beginPath();
      ctx.arc(0.24, -0.215, 0.045, 0, TAU);
      ctx.fill();
      ctx.restore();

      if (p.dead && p.deathT > 0.3) {
        ctx.save();
        ctx.translate(p.x, p.y - 0.15);
        for (let i = 0; i < 3; i++) {
          const a = g.time * 5 + (i / 3) * TAU;
          this.drawStar(ctx, Math.cos(a) * 0.32, Math.sin(a) * 0.12 - 0.25, 0.09, '#fff36b');
        }
        ctx.restore();
      }
    }

    drawSpark(ctx, s) {
      for (let i = 0; i < s.trail.length; i++) {
        const tp = s.trail[i];
        const k = (i + 1) / s.trail.length;
        ctx.globalAlpha = k * 0.6;
        ctx.fillStyle = '#ffd84a';
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 0.1 * k, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      const gr = ctx.createRadialGradient(s.x, s.y, 0.02, s.x, s.y, 0.34);
      gr.addColorStop(0, 'rgba(255,255,230,1)');
      gr.addColorStop(0.35, 'rgba(255,220,80,0.85)');
      gr.addColorStop(1, 'rgba(255,160,40,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 0.34, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 0.08, 0, TAU);
      ctx.fill();
    }

    drawParticles(ctx) {
      for (const p of this.game.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.max);
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size / 2, 0, TAU);
          ctx.fill();
        } else {
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Pixel-space helpers (CSS px).
    px(x) { return (x + 0.5) * this.u; }

    text(ctx, str, x, y, size, color, outline = '#120a16') {
      ctx.font = `800 ${Math.round(size)}px ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, size * 0.18);
      ctx.strokeStyle = outline;
      ctx.strokeText(str, x, y);
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
    }

    drawPopups(ctx) {
      for (const p of this.game.popups) {
        const k = p.t / p.max;
        ctx.globalAlpha = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
        this.text(ctx, p.text, this.px(p.x), this.px(p.y - k * 0.8), this.u * (p.big ? 0.55 : 0.42), p.color || '#fff');
      }
      ctx.globalAlpha = 1;
    }

    drawMessages(ctx) {
      const g = this.game, u = this.u;
      const cx = (COLS * u) / 2;
      if (g.state === 'ready') {
        const y = this.px(g.lvl.start.r - 1.6);
        this.text(ctx, `LEVEL ${g.level}`, cx, y - u * 0.75, u * 0.55, '#cbb7ea');
        if (Math.floor(g.time * 4) % 2 === 0 || g.stateT < 0.8) this.text(ctx, 'READY!', cx, y, u * 0.9, '#ffcf3f');
      } else if (g.state === 'levelclear') {
        const y = (ROWS * u) / 2;
        this.text(ctx, 'LEVEL CLEAR!', cx, y - u * 0.5, u * 0.95, '#7dffc8');
        this.text(ctx, `BONUS ${g.clearBonus}`, cx, y + u * 0.6, u * 0.55, '#ffcf3f');
      } else if (g.state === 'playing' && g.frenzyT > 0 && g.frenzyT > 6.2) {
        this.text(ctx, 'FRENZY!', cx, (ROWS * u) / 2 - u * 1.5, u * 0.8, '#7fd6ff');
      }
    }
  }

  BB.Renderer = Renderer;
  BB.mulberry32 = mulberry32;
})();
