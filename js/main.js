'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $('canvas');
  const sound = new BB.Sound();
  const input = new BB.Input();
  const game = new BB.Game(canvas, sound, input);

  const ui = {
    stage: $('stage'),
    game: $('game'),
    score: $('hud-score'),
    hi: $('hud-hi'),
    level: $('hud-level'),
    lives: $('hud-lives'),
    spark: $('hud-spark'),
    mute: $('btn-mute'),
    pause: $('btn-pause'),
    overlay: $('overlay'),
    panels: { title: $('panel-title'), pause: $('panel-pause'), over: $('panel-over') },
    finalScore: $('final-score'),
    finalHi: $('final-hi'),
    titleHi: $('title-hi'),
  };

  // ---------- layout ----------
  const HUD_ROWS = 1.3;
  let lastU = 0;
  function layout() {
    const r = ui.stage.getBoundingClientRect();
    const cs = getComputedStyle(ui.stage);
    const ring = 12; // 6px decorative border around the field on each side
    const w = r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - ring;
    const h = r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - ring;
    const u = Math.max(8, Math.floor(Math.min(w / BB.COLS, h / (BB.ROWS + HUD_ROWS))));
    if (u === lastU && game.renderer.u === u) return;
    lastU = u;
    document.documentElement.style.setProperty('--u', u + 'px');
    game.renderer.resize(u);
    game.renderer.draw();
  }
  if (window.ResizeObserver) new ResizeObserver(layout).observe(ui.stage);
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 150));

  // ---------- touch detection ----------
  const setTouch = () => {
    if (document.body.classList.contains('touch')) return;
    document.body.classList.add('touch');
    requestAnimationFrame(layout);
  };
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) setTouch();
  window.addEventListener('touchstart', setTouch, { passive: true, capture: true });

  // ---------- audio unlock (browsers require a user gesture) ----------
  const unlock = () => sound.init();
  for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(ev, unlock, true);
  document.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  // ---------- controls ----------
  input.bindJoystick($('joy-base'), $('joy-knob'));
  input.bindButton($('btn-fire'), 'fire');

  const canStart = () => game.state === 'title' || (game.state === 'gameover' && game.overT > 1);
  function start() {
    if (!canStart()) return;
    input.clear();
    game.startGame();
  }

  input.on('start', () => {
    if (canStart()) start();
    else if (game.paused) game.togglePause();
  });
  input.on('fire', () => {
    if (canStart()) start();
    else if (game.paused) game.togglePause();
    else game.throwSpark();
  });
  input.on('pause', () => game.togglePause());
  input.on('mute', () => sound.toggleMute());

  ui.overlay.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    if (canStart()) start();
    else if (game.paused) game.togglePause();
  });
  for (const el of document.querySelectorAll('[data-action]')) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sound.init();
      const a = el.dataset.action;
      if (a === 'start') start();
      else if (a === 'resume' && game.paused) game.togglePause();
    });
  }
  ui.mute.addEventListener('pointerdown', (e) => { e.preventDefault(); sound.init(); sound.toggleMute(); });
  ui.pause.addEventListener('pointerdown', (e) => { e.preventDefault(); game.togglePause(); });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.inGame && !game.paused) game.togglePause();
  });

  // ---------- HUD ----------
  const cache = {};
  const set = (key, el, val, prop = 'textContent') => {
    if (cache[key] === val) return;
    cache[key] = val;
    el[prop] = val;
  };
  const cls = (key, el, name, on) => {
    const k = key + name;
    if (cache[k] === on) return;
    cache[k] = on;
    el.classList.toggle(name, on);
  };
  const pad = (n) => String(n).padStart(6, '0');

  function syncUI() {
    set('score', ui.score, pad(game.score));
    set('hi', ui.hi, pad(game.hiScore));
    set('level', ui.level, String(game.level));
    const lives = game.state === 'title' ? 2 : Math.max(0, game.lives - (game.inGame ? 1 : 0));
    set('lives', ui.lives, lives > 6 ? `♥×${lives}` : '♥'.repeat(lives) || '—');
    const charge = game.spark ? 0 : game.sparkCharge;
    const p = Math.round(charge * 100) / 100;
    if (cache.spark !== p) { cache.spark = p; ui.spark.style.setProperty('--p', String(p)); }
    cls('spark', ui.spark, 'ready', charge >= 1 && game.inGame);
    set('mute', ui.mute, sound.muted ? '🔇' : '🔊');
    cls('mute', ui.mute, 'off', sound.muted);
    set('pauseIcon', ui.pause, game.paused ? '▶' : '❚❚');
    let panel = null;
    if (game.state === 'title') panel = 'title';
    else if (game.state === 'gameover' && game.overT > 1) panel = 'over';
    else if (game.paused) panel = 'pause';
    if (cache.panel !== panel) {
      cache.panel = panel;
      ui.overlay.classList.toggle('show', !!panel);
      for (const k in ui.panels) ui.panels[k].hidden = k !== panel;
      if (panel === 'over') {
        ui.finalScore.textContent = pad(game.score);
        ui.finalHi.textContent = pad(game.hiScore);
      }
      if (panel === 'title') ui.titleHi.textContent = pad(game.hiScore);
    }
    cls('inGame', document.body, 'in-game', game.inGame);
  }

  // ---------- main loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!game.paused) game.update(dt);
    game.renderer.draw();
    syncUI();
    requestAnimationFrame(frame);
  }

  layout();
  syncUI();
  requestAnimationFrame((t) => { last = t; frame(t); });

  window.__burrow = game;
})();
