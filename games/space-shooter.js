// Space Shooter — your ship follows your hands left and right and fires by itself.
//   PUNCH (a fast hand) → triple blast      JUMP → space bomb (clears the screen, when you have one)
// Waves of wobbly aliens drift down and swoop at you; every 4th wave a big mothership shows up.
// Power-ups: 🛡️ shield, ⚡ rapid fire, 💣 extra bomb. Keyboard: ← → move, X triple blast, B bomb.
(() => {
const LEVELS = [
  { name: 'Easy',   lives: 5, enemyFire: 0.35, bulletSpeed: 0.32, swoop: 0.5, speed: 0.8 },
  { name: 'Medium', lives: 3, enemyFire: 0.6,  bulletSpeed: 0.42, swoop: 1.0, speed: 1.0 },
  { name: 'Hard',   lives: 3, enemyFire: 0.95, bulletSpeed: 0.55, swoop: 1.5, speed: 1.25 },
];
const ALIEN_COLS = ['#76ff03', '#ff4081', '#40c4ff', '#ffd740', '#b388ff'];
const POWERS = [{ id: 'shield', icon: '🛡️' }, { id: 'rapid', icon: '⚡' }, { id: 'bomb', icon: '💣' }];

function shipY(api) { return api.h * 0.86; }

function spawnWave(api, s) {
  s.wave++;
  const W = api.w, H = api.h;
  if (s.wave % 4 === 0) {                                   // mothership
    const hp = 40 + s.wave * 6;
    s.enemies.push({ boss: true, x: W / 2, y: -H * 0.2, ty: H * 0.2, r: H * 0.12, hp, max: hp, t: 0, fireT: 1.5, col: '#e040fb' });
    s.banner = { text: '⚠️ MOTHERSHIP!', t: 2 };
    return;
  }
  const rows = Math.min(2 + Math.floor(s.wave / 3), 4), cols = Math.min(5 + Math.floor(s.wave / 2), 8);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    s.enemies.push({ gx: (c - (cols - 1) / 2) * W * 0.085, gy: H * (0.12 + r * 0.09), x: W / 2, y: -H * 0.1 - r * H * 0.05, r: H * 0.032,
      hp: r === 0 && s.wave > 2 ? 2 : 1, col: ALIEN_COLS[(r + s.wave) % ALIEN_COLS.length], t: Math.random() * 6, state: 'enter', swoopT: 0 });
  }
  s.banner = { text: `WAVE ${s.wave}`, t: 1.5 };
}

function fire(api, s, spread) {
  const x = s.ship.x, y = shipY(api) - api.h * 0.05, sp = -api.h * 1.4;
  const angles = spread ? [-0.22, 0, 0.22] : [0];
  for (const a of angles) s.shots.push({ x, y, vx: Math.sin(a) * -sp, vy: sp * Math.cos(a), big: spread });
  api.tone(spread ? 520 : 880, spread ? 0.12 : 0.05, 'square', spread ? 0.1 : 0.04, spread ? 200 : 600);
}

function bomb(api, s) {
  if (s.bombs <= 0) return;
  s.bombs--; api.flash('rgba(255,255,255,0.8)', 0.5); api.shake(16); api.sfx('combo');
  for (const e of s.enemies) { if (e.boss) { e.hp -= 15; } else { e.dead = true; s.score += 20; api.burst(e.x, e.y, e.col, 10); } }
  s.ebullets = [];
}

function hurt(api, s) {
  if (s.ship.inv > 0 || s.over) return;
  if (s.ship.shield > 0) { s.ship.shield = 0; s.ship.inv = 1; api.floatText('Shield!', s.ship.x, shipY(api) - api.h * 0.1, '#80d8ff'); api.tone(300, 0.2, 'sine', 0.15, 600); return; }
  s.lives--; s.ship.inv = 2.2; api.sfx('bad'); api.shake(12); api.burst(s.ship.x, shipY(api), '#ff8a65', 25);
  if (s.lives <= 0) { s.over = 0.01; }
}

function drawAlien(api, g, e) {
  const r = e.r, wob = Math.sin(e.t * 6) * r * 0.1;
  g.save(); g.translate(e.x, e.y);
  if (e.hitT > 0) g.globalAlpha = 0.6;
  g.fillStyle = e.col;
  g.beginPath(); g.ellipse(0, wob * 0.3, r, r * 0.85, 0, 0, Math.PI * 2); g.fill();
  for (let i = -1; i <= 1; i++) { g.beginPath(); g.ellipse(i * r * 0.55, r * 0.75 + (i ? wob : -wob), r * 0.18, r * 0.3, 0, 0, Math.PI * 2); g.fill(); }   // little legs
  g.strokeStyle = e.col; g.lineWidth = r * 0.12;
  for (const side of [-1, 1]) { g.beginPath(); g.moveTo(side * r * 0.35, -r * 0.7); g.lineTo(side * r * 0.6, -r * 1.2 + wob); g.stroke(); g.beginPath(); g.arc(side * r * 0.6, -r * 1.25 + wob, r * 0.14, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#fff'; g.beginPath(); g.arc(0, -r * 0.1, r * 0.42, 0, Math.PI * 2); g.fill();           // one big eye
  g.fillStyle = '#1a1036'; g.beginPath(); g.arc(Math.sin(e.t * 2) * r * 0.12, -r * 0.05, r * 0.2, 0, Math.PI * 2); g.fill();
  if (e.hp > 1) { g.strokeStyle = '#fff'; g.lineWidth = r * 0.08; g.beginPath(); g.arc(0, 0, r * 1.15, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}

function drawBoss(api, g, e) {
  const r = e.r;
  g.save(); g.translate(e.x, e.y);
  g.fillStyle = 'rgba(178,235,242,0.6)'; g.beginPath(); g.ellipse(0, -r * 0.35, r * 0.55, r * 0.45, 0, Math.PI, 0); g.fill();   // dome
  g.font = api.emojiFont(r * 0.5); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('👽', 0, -r * 0.45);
  const grd = g.createLinearGradient(0, -r * 0.3, 0, r * 0.4); grd.addColorStop(0, '#ce93d8'); grd.addColorStop(1, '#6a1b9a');
  g.fillStyle = e.hitT > 0 ? '#fff' : grd; g.beginPath(); g.ellipse(0, 0, r * 1.4, r * 0.38, 0, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 7; i++) { const a = e.t * 3 + i; g.fillStyle = Math.sin(a) > 0 ? '#ffeb3b' : '#ff7043'; g.beginPath(); g.arc((i - 3) * r * 0.35, r * 0.08, r * 0.07, 0, Math.PI * 2); g.fill(); }
  g.restore();
  // health bar
  const bw = api.w * 0.4, bx = (api.w - bw) / 2;
  g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(bx, api.h * 0.09, bw, api.h * 0.02);
  g.fillStyle = '#e040fb'; g.fillRect(bx, api.h * 0.09, bw * Math.max(0, e.hp / e.max), api.h * 0.02);
}

function drawShip(api, g, s) {
  const H = api.h, x = s.ship.x, y = shipY(api), S = H * 0.06;
  if (s.ship.inv > 0 && Math.floor(s.ship.inv * 10) % 2 === 0) return;
  g.save(); g.translate(x, y); g.rotate(s.ship.tilt * 0.4);
  g.fillStyle = 'rgba(255,152,0,0.8)'; g.beginPath(); g.moveTo(-S * 0.25, S * 0.55); g.lineTo(0, S * (0.9 + Math.random() * 0.4)); g.lineTo(S * 0.25, S * 0.55); g.fill();   // flame
  g.fillStyle = '#e0e0e0'; g.beginPath(); g.moveTo(0, -S); g.lineTo(S * 0.45, S * 0.3); g.lineTo(S * 0.3, S * 0.6); g.lineTo(-S * 0.3, S * 0.6); g.lineTo(-S * 0.45, S * 0.3); g.closePath(); g.fill();
  g.fillStyle = '#ff5252'; for (const side of [-1, 1]) { g.beginPath(); g.moveTo(side * S * 0.35, 0); g.lineTo(side * S * 1.0, S * 0.6); g.lineTo(side * S * 0.35, S * 0.55); g.fill(); }
  g.fillStyle = '#40c4ff'; g.beginPath(); g.ellipse(0, -S * 0.2, S * 0.18, S * 0.3, 0, 0, Math.PI * 2); g.fill();
  if (s.ship.shield > 0) { g.strokeStyle = 'rgba(128,216,255,0.8)'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, S * 1.3, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}

Arcade.register({
  id: 'space-shooter',
  category: 'arcade',
  title: 'Space Shooter',
  emoji: '🚀',
  blurb: 'Move your hands to fly, punch for a triple blast, jump for a space bomb!',
  howTo: 'Your ship follows your hands and fires by itself. PUNCH for a triple blast. JUMP for a space bomb!',
  levels: LEVELS.map((l) => l.name),
  music: 'race',
  calibrate: true,
  showSkeleton: false,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    const s = Object.assign(api.state, { L, ship: { x: api.w / 2, tilt: 0, inv: 1.5, shield: 0, rapid: 0 }, shots: [], ebullets: [], enemies: [], drops: [],
      stars: Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() })),
      wave: 0, lives: L.lives, bombs: 1, score: 0, fireT: 0, punchCd: 0, wasJumping: false, over: 0, banner: null, waveDelay: 1, kills: 0 });
    s.onKey = (e) => {
      if (api.state !== s) return; const k = e.key.toLowerCase();
      if (k === 'arrowleft') s.keyX = -1; else if (k === 'arrowright') s.keyX = 1;
      else if (k === 'x') { if (s.punchCd <= 0) { fire(api, s, true); s.punchCd = 0.5; } }
      else if (k === 'b') bomb(api, s);
    };
    s.onKeyUp = (e) => { if (api.state === s && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) s.keyX = 0; };
    if (window.__shooterKeys) { window.removeEventListener('keydown', window.__shooterKeys[0]); window.removeEventListener('keyup', window.__shooterKeys[1]); }
    window.__shooterKeys = [s.onKey, s.onKeyUp];
    window.addEventListener('keydown', s.onKey); window.addEventListener('keyup', s.onKeyUp);
  },

  update(api, body, dt) {
    const s = api.state, L = s.L, W = api.w, H = api.h, sy = shipY(api);
    for (const st of s.stars) { st.y += dt * (0.05 + st.z * 0.25); if (st.y > 1) { st.y = 0; st.x = Math.random(); } }
    if (s.over) { s.over += dt; if (s.over > 2) api.end(); return; }
    if (s.banner) { s.banner.t -= dt; if (s.banner.t <= 0) s.banner = null; }

    // ---- ship follows your hands (mid-point), keyboard overrides
    const hs = api.hands().filter((h) => h.player === 0 && (body.mode !== 'mouse' || h.name === 'rightHand'));
    let tx = s.ship.x;
    if (s.keyX) tx = s.ship.x + s.keyX * W * 0.9 * dt;
    else if (hs.length) { const hx = hs.reduce((a, h) => a + h.x, 0) / hs.length; tx = W * 0.05 + api.clamp((hx - W * 0.2) / (W * 0.6), 0, 1) * W * 0.9; }
    const old = s.ship.x;
    s.ship.x += (tx - s.ship.x) * Math.min(1, dt * 12);
    s.ship.tilt += (api.clamp((s.ship.x - old) / (dt * W * 0.6 + 1e-6), -1, 1) - s.ship.tilt) * Math.min(1, dt * 8);
    s.ship.inv = Math.max(0, s.ship.inv - dt); s.ship.shield = Math.max(0, s.ship.shield - dt); s.ship.rapid = Math.max(0, s.ship.rapid - dt);

    // ---- auto-fire, punch = triple blast, jump = bomb
    s.fireT -= dt; s.punchCd = Math.max(0, s.punchCd - dt);
    if (s.fireT <= 0) { fire(api, s, false); s.fireT = s.ship.rapid > 0 ? 0.11 : 0.3; }
    const T = Math.max((body.baseline && body.baseline.torso) || body.torso || 50, 20);
    if (s.punchCd <= 0 && hs.some((h) => (body.mode === 'mouse' ? h.speed > H * 1.5 : h.speed > 2.4 * T))) { fire(api, s, true); s.punchCd = 0.45; }
    const jumped = body.present && body.jumping && !s.wasJumping; s.wasJumping = body.present && body.jumping;
    if (jumped) bomb(api, s);

    // ---- waves
    if (!s.enemies.length) { s.waveDelay -= dt; if (s.waveDelay <= 0) { spawnWave(api, s); s.waveDelay = 1.5; } }
    const formX = Math.sin(api.elapsed * 0.6 * L.speed) * W * 0.12;
    for (const e of s.enemies) {
      e.t += dt; e.hitT = Math.max(0, (e.hitT || 0) - dt);
      if (e.boss) {
        e.y += (e.ty - e.y) * Math.min(1, dt * 1.5); e.x = W / 2 + Math.sin(e.t * 0.7 * L.speed) * W * 0.3;
        e.fireT -= dt;
        if (e.fireT <= 0) { e.fireT = 1.6 / L.enemyFire; for (let i = -2; i <= 2; i++) s.ebullets.push({ x: e.x, y: e.y + e.r * 0.3, vx: i * H * 0.08, vy: H * L.bulletSpeed }); api.tone(160, 0.2, 'sawtooth', 0.08, 90); }
        continue;
      }
      if (e.state === 'enter') {
        const gx = W / 2 + e.gx + formX, gy = e.gy;
        e.x += (gx - e.x) * Math.min(1, dt * 3); e.y += (gy - e.y) * Math.min(1, dt * 3);
        if (Math.abs(gy - e.y) < 2) e.state = 'form';
      } else if (e.state === 'form') {
        e.x = W / 2 + e.gx + formX; e.y = e.gy + Math.sin(e.t * 2) * H * 0.008 + Math.min(api.elapsed * 0.0006, 0.12) * H;
        if (Math.random() < dt * 0.04 * L.swoop * (1 + s.wave * 0.1)) { e.state = 'swoop'; e.swoopT = 0; e.sx = e.x; e.sy = e.y; e.tx = s.ship.x; }
        if (Math.random() < dt * 0.05 * L.enemyFire * (1 + s.wave * 0.08)) s.ebullets.push({ x: e.x, y: e.y + e.r, vx: 0, vy: H * L.bulletSpeed });
      } else if (e.state === 'swoop') {                            // dive in a curve toward where you were, then loop back up
        e.swoopT += dt * 0.45 * L.speed; const k = e.swoopT;
        e.x = api.lerp(e.sx, e.tx, Math.min(1, k)) + Math.sin(k * Math.PI * 2) * W * 0.08;
        e.y = e.sy + Math.sin(Math.min(k, 1) * Math.PI) * (sy - e.sy + H * 0.05);
        if (k >= 1) { e.state = 'enter'; }
      }
      if (Math.hypot(e.x - s.ship.x, e.y - sy) < e.r + H * 0.035) { e.dead = true; api.burst(e.x, e.y, e.col, 12); hurt(api, s); }
    }

    // ---- shots
    for (const sh of s.shots) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      for (const e of s.enemies) {
        if (e.dead || sh.gone) continue;
        const hit = e.boss ? Math.abs(sh.x - e.x) < e.r * 1.4 && Math.abs(sh.y - e.y) < e.r * 0.4 : Math.hypot(sh.x - e.x, sh.y - e.y) < e.r * 1.1;
        if (!hit) continue;
        sh.gone = true; e.hp -= sh.big ? 2 : 1; e.hitT = 0.08;
        if (e.hp <= 0) {
          e.dead = true; s.kills++;
          const pts = e.boss ? 500 : 10 * (1 + Math.floor(s.wave / 2));
          s.score += pts; api.floatText('+' + pts, e.x, e.y, '#ffe66d');
          api.burst(e.x, e.y, e.col, e.boss ? 60 : 14); api.tone(e.boss ? 120 : 300, e.boss ? 0.6 : 0.1, 'sawtooth', 0.1, 60);
          if (e.boss) { api.shake(20); api.flash('rgba(255,255,255,0.6)', 0.4); for (let i = 0; i < 3; i++) s.drops.push({ x: e.x + (i - 1) * H * 0.1, y: e.y, p: POWERS[i] }); }
          else if (Math.random() < 0.06) s.drops.push({ x: e.x, y: e.y, p: api.pick(POWERS) });
        } else api.tone(1200, 0.03, 'square', 0.04);
      }
    }
    s.shots = s.shots.filter((sh) => !sh.gone && sh.y > -20 && sh.x > -20 && sh.x < W + 20);
    s.enemies = s.enemies.filter((e) => !e.dead);
    for (const b of s.ebullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.hypot(b.x - s.ship.x, b.y - sy) < H * 0.035) { b.gone = true; hurt(api, s); }
    }
    s.ebullets = s.ebullets.filter((b) => !b.gone && b.y < H + 20);
    for (const d of s.drops) {
      d.y += H * 0.18 * dt;
      if (Math.hypot(d.x - s.ship.x, d.y - sy) < H * 0.07) {
        d.got = true; api.sfx('combo');
        if (d.p.id === 'shield') s.ship.shield = 12; else if (d.p.id === 'rapid') s.ship.rapid = 8; else s.bombs = Math.min(3, s.bombs + 1);
        api.floatText({ shield: 'Shield!', rapid: 'Rapid fire!', bomb: '+1 Bomb' }[d.p.id], d.x, sy - H * 0.1, '#80d8ff');
      }
    }
    s.drops = s.drops.filter((d) => !d.got && d.y < H + 30);
    api.score = s.score;
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h;
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0b0428'); bg.addColorStop(1, '#1a0b3d');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    for (const st of s.stars) { g.fillStyle = `rgba(255,255,255,${0.3 + st.z * 0.7})`; const sz = 1 + st.z * 2; g.fillRect(st.x * W, st.y * H, sz, sz * (1 + st.z * 2)); }
    g.fillStyle = 'rgba(179,136,255,0.15)'; g.beginPath(); g.arc(W * 0.85, H * 0.25, H * 0.12, 0, Math.PI * 2); g.fill();   // planet
    for (const e of s.enemies) (e.boss ? drawBoss : drawAlien)(api, g, e);
    for (const sh of s.shots) { g.fillStyle = sh.big ? '#ffeb3b' : '#80ffea'; api.roundRect(g, sh.x - (sh.big ? 4 : 2.5), sh.y - 12, sh.big ? 8 : 5, 24, 3); g.fill(); }
    for (const b of s.ebullets) { g.fillStyle = '#ff4081'; g.beginPath(); g.arc(b.x, b.y, H * 0.01, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(255,64,129,0.3)'; g.beginPath(); g.arc(b.x, b.y, H * 0.02, 0, Math.PI * 2); g.fill(); }
    g.font = api.emojiFont(H * 0.05); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    for (const d of s.drops) g.fillText(d.p.icon, d.x, d.y);
    if (!s.over) drawShip(api, g, s);
    // HUD
    g.textBaseline = 'middle'; g.font = api.font(H * 0.045, 900); g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText(String(s.score), W * 0.03, H * 0.05);
    g.textAlign = 'right'; g.font = api.emojiFont(H * 0.035); g.fillText('🚀'.repeat(Math.max(0, s.lives)), W * 0.97, H * 0.05);
    g.fillText('💣'.repeat(s.bombs), W * 0.97, H * 0.11);
    g.textAlign = 'left'; g.font = api.font(H * 0.026, 600); g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillText(`Wave ${s.wave}  ·  👊 punch = triple blast  ·  ⬆️ jump = bomb`, W * 0.03, H * 0.1);
    if (s.ship.rapid > 0) { g.fillStyle = '#ffeb3b'; g.fillText(`⚡ Rapid fire ${Math.ceil(s.ship.rapid)}s`, W * 0.03, H * 0.145); }
    if (s.banner) { g.globalAlpha = Math.min(1, s.banner.t * 2); g.textAlign = 'center'; g.font = api.font(H * 0.08, 900); g.fillStyle = '#80ffea'; g.fillText(s.banner.text, W / 2, H * 0.45); g.globalAlpha = 1; }
    if (s.over) { g.textAlign = 'center'; g.font = api.font(H * 0.11, 900); g.fillStyle = '#ff4081'; g.fillText('GAME OVER', W / 2, H * 0.45); }
    g.textBaseline = 'alphabetic';
  },

  summary(api) { const s = api.state; return `${s.L.name} · reached wave ${s.wave} · ${s.kills} aliens zapped`; },
});
})();
