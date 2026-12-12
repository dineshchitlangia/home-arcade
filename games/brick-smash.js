// Brick Smash — a glowing ball smashes layers of bricks; your hands steer the paddle.
// Move your hands left/right to move the paddle; raise one hand higher than the other to tilt it and aim the bounce.
// Power-ups drop from some bricks: multi-ball, wide paddle, fireball, extra life. 1–2 players (a paddle each).
(() => {
const LEVELS = [
  { name: 'Easy',   speed: 0.62, paddle: 0.22, lives: 5, drop: 0.16 },
  { name: 'Medium', speed: 0.78, paddle: 0.17, lives: 3, drop: 0.12 },
  { name: 'Hard',   speed: 0.95, paddle: 0.13, lives: 3, drop: 0.09 },
];
const PCOL = ['#7cf7ff', '#ffd36e'];
const BRICK_COLORS = [   // [top, side] by hits left
  null, ['#ff6fb5', '#b8327a'], ['#59c8ff', '#2a77b8'], ['#ffd54f', '#b8860b'], ['#b39ddb', '#6a4fa3'],
];
const POWERS = [
  { id: 'multi', icon: '✨', label: 'Multi-ball!', weight: 4 },
  { id: 'wide',  icon: '↔️', label: 'Wide paddle!', weight: 4 },
  { id: 'fire',  icon: '🔥', label: 'Fireball!', weight: 3 },
  { id: 'life',  icon: '❤️', label: 'Extra life!', weight: 1 },
];

// brick layouts: return hits (0 = empty) for column c, row r
const PATTERNS = [
  (c, r) => (r < 2 ? 2 : 1),
  (c, r, C) => (Math.abs(c - (C - 1) / 2) <= r + 0.5 ? (r < 2 ? 2 : 1) : 0),              // pyramid (upside down)
  (c, r) => ((c + r) % 2 === 0 ? 2 : 1),                                                     // checker
  (c, r, C) => (c === 0 || c === C - 1 || r === 0 ? 3 : (c + r) % 3 === 0 ? 0 : 1),           // fortress
  (c, r, C, R) => ((r === 0 || r === R - 1 || c % 3 === 1) ? 2 : 1),                         // stripes
];

function buildLevel(api, s) {
  const W = api.w, H = api.h, C = 10, R = Math.min(7, 4 + s.stage);
  const pat = PATTERNS[(s.stage - 1) % PATTERNS.length];
  const x0 = W * 0.06, x1 = W * 0.94, y0 = H * 0.13, gap = W * 0.006;
  const bw = (x1 - x0 - gap * (C - 1)) / C, bh = H * 0.045;
  s.bricks = [];
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    let hp = pat(c, r, C, R);
    if (!hp) continue;
    hp = Math.min(4, hp + (s.stage > 5 ? 1 : 0));
    s.bricks.push({ x: x0 + c * (bw + gap), y: y0 + r * (bh + gap), w: bw, h: bh, hp, max: hp, hitT: 0 });
  }
}

function paddleY(api) { return api.h * 0.86; }

function newBall(api, s, p) {
  const pd = s.paddles[p] || s.paddles[0];
  s.balls.push({ x: pd.x, y: paddleY(api) - api.h * 0.04, vx: 0, vy: 0, stuck: 1.4, owner: p, trail: [] });
}

function launch(api, s, b) {
  const sp = s.speed * api.h, a = api.rand(-0.5, 0.5);
  b.vx = Math.sin(a) * sp; b.vy = -Math.cos(a) * sp; b.stuck = 0;
}

function circleRect(bx, by, r, R) {
  const cx = Math.max(R.x, Math.min(bx, R.x + R.w)), cy = Math.max(R.y, Math.min(by, R.y + R.h));
  const dx = bx - cx, dy = by - cy;
  return dx * dx + dy * dy <= r * r ? { dx, dy } : null;
}

function hitBrick(api, s, br, ball) {
  br.hp -= s.fireT > 0 ? br.hp : 1; br.hitT = 0.15;
  const [top] = BRICK_COLORS[Math.min(4, br.max)];
  if (br.hp <= 0) {
    br.dead = true;
    s.streak++;
    const pts = 10 * s.stage + (s.streak > 1 ? 5 * (s.streak - 1) : 0);
    s.score += pts;
    api.burst(br.x + br.w / 2, br.y + br.h / 2, top, 14);
    api.burst(br.x + br.w / 2, br.y + br.h / 2, '#ffffff', 5);
    for (let i = 0; i < 5; i++) s.shards.push({ x: br.x + api.rand(0, br.w), y: br.y + api.rand(0, br.h), vx: api.rand(-1, 1) * api.h * 0.4, vy: api.rand(-0.6, 0.2) * api.h, rot: api.rand(0, 6), vr: api.rand(-8, 8), s: api.rand(0.3, 0.6) * br.h, col: top, t: 0 });
    if (s.streak >= 5 && s.streak % 5 === 0) api.floatText(`${s.streak} in a row!`, br.x + br.w / 2, br.y, '#ffe66d');
    api.tone(500 + Math.min(s.streak, 12) * 60, 0.08, 'triangle', 0.12, 900 + s.streak * 60);
    if (Math.random() < s.L.drop) {
      const total = POWERS.reduce((a, p) => a + p.weight, 0);
      let r = Math.random() * total, pw = POWERS[0];
      for (const p of POWERS) { r -= p.weight; if (r <= 0) { pw = p; break; } }
      s.drops.push({ x: br.x + br.w / 2, y: br.y + br.h / 2, p: pw, t: 0 });
    }
  } else {
    api.tone(300, 0.06, 'square', 0.08, 360);
  }
  api.score = s.score;
}

function catchPower(api, s, d, p) {
  api.floatText(d.p.label, d.x, paddleY(api) - api.h * 0.08, '#ffe66d');
  api.sfx('combo');
  if (d.p.id === 'multi') {
    const live = s.balls.filter((b) => !b.stuck);
    const src = live[0] || s.balls[0];
    if (src) for (let i = 0; i < 2; i++) {
      const sp = Math.hypot(src.vx, src.vy) || s.speed * api.h, a = Math.atan2(src.vx, -src.vy) + (i ? 0.5 : -0.5);
      s.balls.push({ x: src.x, y: src.y, vx: Math.sin(a) * sp, vy: -Math.abs(Math.cos(a) * sp), stuck: 0, owner: p, trail: [] });
    }
  } else if (d.p.id === 'wide') s.paddles[p].wideT = 12;
  else if (d.p.id === 'fire') s.fireT = 8;
  else if (d.p.id === 'life') s.lives++;
}

// ------------------------------------------------------------ drawing
function drawBrick(api, g, br) {
  const [top, side] = BRICK_COLORS[Math.min(4, br.max)];
  const lift = br.h * 0.28, rr = br.h * 0.28, j = br.hitT > 0 ? api.rand(-2, 2) : 0;
  g.save(); g.translate(j, 0);
  g.fillStyle = side; api.roundRect(g, br.x, br.y + lift * 0.5, br.w, br.h, rr); g.fill();       // depth
  const grd = g.createLinearGradient(0, br.y, 0, br.y + br.h);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.12, top); grd.addColorStop(1, side);
  g.fillStyle = grd; api.roundRect(g, br.x, br.y, br.w, br.h - lift * 0.3, rr); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.28)'; api.roundRect(g, br.x + br.w * 0.08, br.y + br.h * 0.1, br.w * 0.84, br.h * 0.22, rr * 0.6); g.fill();
  if (br.hp < br.max) {                                         // cracks
    g.strokeStyle = 'rgba(40,0,40,0.55)'; g.lineWidth = Math.max(1.5, br.h * 0.05);
    const n = br.max - br.hp, cx = br.x + br.w / 2, cy = br.y + br.h / 2;
    g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = i * 2.3 + br.x * 0.01, l = br.w * (0.2 + (i % 3) * 0.08);
      g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * l * 0.5, cy + Math.sin(a) * br.h * 0.3); g.lineTo(cx + Math.cos(a + 0.4) * l, cy + Math.sin(a + 0.4) * br.h * 0.45);
    }
    g.stroke();
  }
  if (br.hitT > 0) { g.fillStyle = `rgba(255,255,255,${br.hitT * 3})`; api.roundRect(g, br.x, br.y, br.w, br.h, rr); g.fill(); }
  g.restore();
}

function drawPaddle(api, g, pd, p) {
  const H = api.h, half = pd.w / 2, th = H * 0.022;
  g.save(); g.translate(pd.x, paddleY(api)); g.rotate(pd.tilt);
  if (!api.lowQuality) { g.shadowColor = PCOL[p]; g.shadowBlur = 30; }
  const grd = g.createLinearGradient(-half, 0, half, 0);
  grd.addColorStop(0, '#ff6fb5'); grd.addColorStop(0.5, PCOL[p]); grd.addColorStop(1, '#a78bfa');
  g.fillStyle = grd; api.roundRect(g, -half, -th / 2, pd.w, th, th / 2); g.fill();
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,0.75)'; api.roundRect(g, -half * 0.9, -th * 0.35, pd.w * 0.9, th * 0.25, th * 0.12); g.fill();
  g.restore();
}

function drawBall(api, g, b, fire) {
  const H = api.h, r = H * 0.018;
  for (let i = 0; i < b.trail.length; i++) {          // comet trail
    const p = b.trail[i], k = i / b.trail.length;
    g.fillStyle = fire ? `rgba(255,${120 + k * 100},40,${k * 0.5})` : `rgba(120,240,255,${k * 0.45})`;
    g.beginPath(); g.arc(p.x, p.y, r * (0.3 + k * 0.7), 0, Math.PI * 2); g.fill();
  }
  const grd = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, r * 2.6);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.35, fire ? 'rgba(255,200,80,0.9)' : 'rgba(255,255,255,0.9)');
  grd.addColorStop(1, fire ? 'rgba(255,80,0,0)' : 'rgba(120,240,255,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(b.x, b.y, r * 2.6, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(b.x, b.y, r, 0, Math.PI * 2); g.fill();
}

Arcade.register({
  id: 'brick-smash',
  title: 'Brick Smash',
  emoji: '🧱',
  blurb: 'Steer a glowing paddle with your hands and smash all the bricks! 1–2 players.',
  howTo: 'Move your hands to move the paddle. Raise one hand higher to tilt it. Catch power-ups!',
  levels: LEVELS.map((l) => l.name),
  music: 'arcade',
  showSkeleton: false,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    Object.assign(api.state, {
      L, stage: 1, speed: L.speed, lives: L.lives, score: 0, streak: 0,
      paddles: [0, 1].map(() => ({ x: api.w / 2, tilt: 0, w: api.w * L.paddle, wideT: 0 })),
      balls: [], bricks: [], drops: [], shards: [], fireT: 0, clearT: 0, overT: 0, twoP: false, stageBanner: 2,
    });
    buildLevel(api, api.state);
    newBall(api, api.state, 0);
  },

  update(api, body, dt) {
    const s = api.state, W = api.w, H = api.h, L = s.L, py = paddleY(api);
    s.twoP = s.twoP || api.players >= 2;
    s.stageBanner -= dt;
    if (s.overT > 0) { s.overT += dt; if (s.overT > 1.8) api.end(); return; }

    // ---- paddles follow each player's hands
    const nP = s.twoP ? 2 : 1;
    // 2 players: each paddle keeps to the half of the screen its player is standing on
    const b0 = api.bodies[0], b1 = api.bodies[1];
    if (s.twoP && b0.present && b1.present) s.side = b0.shoulderMid.x <= b1.shoulderMid.x ? [0, 1] : [1, 0];
    for (let p = 0; p < nP; p++) {
      const pd = s.paddles[p], hs = api.hands().filter((h) => h.player === p && (api.bodies[p].mode !== 'mouse' || h.name === 'rightHand'));
      pd.wideT = Math.max(0, pd.wideT - dt);
      const baseW = W * L.paddle * (s.twoP ? 0.8 : 1), targetW = baseW * (pd.wideT > 0 ? 1.6 : 1);
      pd.w += (targetW - pd.w) * Math.min(1, dt * 6);
      if (hs.length) {
        let tx = hs.reduce((a, h) => a + h.x, 0) / hs.length, tilt = 0;
        if (hs.length >= 2) {
          const [a, b] = hs[0].x < hs[1].x ? [hs[0], hs[1]] : [hs[1], hs[0]];
          if (b.x - a.x > W * 0.12) tilt = api.clamp(Math.atan2(b.y - a.y, b.x - a.x) * 0.6, -0.4, 0.4);
        }
        // in 2-player mode each paddle stays on its own half
        const side = s.side ? s.side[p] : p;
        const lo = s.twoP ? (side === 0 ? 0 : W / 2) : 0, hi = s.twoP ? (side === 0 ? W / 2 : W) : W;
        tx = api.clamp(tx, lo + pd.w / 2, hi - pd.w / 2);
        pd.x += (tx - pd.x) * Math.min(1, dt * 14);
        pd.tilt += (tilt - pd.tilt) * Math.min(1, dt * 8);
      }
    }

    s.fireT = Math.max(0, s.fireT - dt);

    // ---- balls
    for (const b of s.balls) {
      if (b.stuck > 0) {
        const pd = s.paddles[b.owner] || s.paddles[0];
        b.x = pd.x; b.y = py - H * 0.035; b.stuck -= dt;
        if (b.stuck <= 0) launch(api, s, b);
        continue;
      }
      const steps = Math.ceil(Math.hypot(b.vx, b.vy) * dt / (H * 0.01));
      const r = H * 0.018;
      for (let i = 0; i < steps && !b.gone; i++) {
        b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
        if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx); }
        if (b.x > W - r) { b.x = W - r; b.vx = -Math.abs(b.vx); }
        if (b.y < r + H * 0.09) { b.y = r + H * 0.09; b.vy = Math.abs(b.vy); }
        // bricks
        for (const br of s.bricks) {
          if (br.dead) continue;
          const hit = circleRect(b.x, b.y, r, br);
          if (!hit) continue;
          hitBrick(api, s, br, b);
          if (s.fireT > 0) continue;                                   // fireball ploughs through
          if (Math.abs(hit.dx) > Math.abs(hit.dy)) b.vx = Math.sign(hit.dx || -b.vx) * Math.abs(b.vx);
          else b.vy = Math.sign(hit.dy || -b.vy) * Math.abs(b.vy);
          break;
        }
        // paddles (tilted line segment)
        for (let p = 0; p < nP; p++) {
          const pd = s.paddles[p], ux = Math.cos(pd.tilt), uy = Math.sin(pd.tilt);
          const rx = b.x - pd.x, ry = b.y - py, along = rx * ux + ry * uy, across = -rx * uy + ry * ux;
          if (Math.abs(along) > pd.w / 2 + r * 0.5 || Math.abs(across) > r + H * 0.011) continue;
          const nx = uy, ny = -ux;                                       // paddle normal (points up)
          if (b.vx * nx + b.vy * ny >= 0) continue;                      // already moving away
          const off = api.clamp(along / (pd.w / 2), -1, 1) * 1.0;        // edge hits angle the ball more
          const sp = Math.min(Math.hypot(b.vx, b.vy) * 1.015, H * 1.6);
          const ang = Math.atan2(nx, -ny) + off;
          b.vx = Math.sin(ang) * sp; b.vy = -Math.abs(Math.cos(ang) * sp);
          if (Math.abs(b.vy) < sp * 0.35) { b.vy = -sp * 0.35; b.vx = Math.sign(b.vx) * Math.sqrt(sp * sp - b.vy * b.vy); }
          b.owner = p; s.streak = 0;
          api.tone(260, 0.06, 'triangle', 0.12, 420);
          api.burst(b.x, py, PCOL[p], 6);
          break;
        }
        if (b.y > H + r) b.gone = true;
      }
      b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 12) b.trail.shift();
    }
    s.bricks = s.bricks.filter((br) => { br.hitT = Math.max(0, br.hitT - dt); return !br.dead; });
    s.balls = s.balls.filter((b) => !b.gone);
    if (!s.balls.length && s.clearT <= 0) {
      s.lives--; s.streak = 0; api.sfx('bad'); api.shake(8);
      if (s.lives <= 0) { s.overT = 0.01; return; }
      api.floatText(s.lives === 1 ? 'Last ball!' : `${s.lives} balls left`, W / 2, H * 0.6, '#ffe66d');
      for (let p = 0; p < nP; p++) newBall(api, s, p);
    }

    // ---- power-up capsules
    for (const d of s.drops) {
      d.t += dt; d.y += H * 0.28 * dt;
      for (let p = 0; p < nP; p++) {
        const pd = s.paddles[p];
        if (!d.got && Math.abs(d.y - py) < H * 0.04 && Math.abs(d.x - pd.x) < pd.w / 2 + H * 0.02) { d.got = true; catchPower(api, s, d, p); }
      }
    }
    s.drops = s.drops.filter((d) => !d.got && d.y < H + 40);
    for (const sh of s.shards) { sh.t += dt; sh.vy += H * 2 * dt; sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.rot += sh.vr * dt; }
    s.shards = s.shards.filter((sh) => sh.t < 1.2);

    // ---- level cleared → next layout, a bit faster
    if (!s.bricks.length && s.clearT <= 0) { s.clearT = 2; s.score += 100 * s.stage; api.score = s.score; api.sfx('combo'); api.flash('rgba(255,255,255,0.4)', 0.3); }
    if (s.clearT > 0) {
      s.clearT -= dt;
      if (s.clearT <= 0) {
        s.stage++; s.speed = L.speed * (1 + (s.stage - 1) * 0.08); s.drops = []; s.balls = []; s.fireT = 0; s.stageBanner = 2;
        buildLevel(api, s);
        for (let p = 0; p < nP; p++) newBall(api, s, p);
      }
    }
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h;
    // background: deep purple space with soft light beams
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2a1458'); bg.addColorStop(1, '#0d0a24');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 40; i++) { const x = (i * 97.3) % W, y = ((i * 53.1 + api.elapsed * 8 * (1 + i % 3)) % H); g.fillRect(x, y, 2, 2); }
    if (s.twoP) { g.strokeStyle = 'rgba(255,255,255,0.08)'; g.setLineDash([8, 10]); g.beginPath(); g.moveTo(W / 2, H * 0.5); g.lineTo(W / 2, H); g.stroke(); g.setLineDash([]); }

    for (const br of s.bricks) drawBrick(api, g, br);
    for (const sh of s.shards) {
      g.save(); g.translate(sh.x, sh.y); g.rotate(sh.rot); g.globalAlpha = Math.max(0, 1 - sh.t / 1.2);
      g.fillStyle = sh.col; g.beginPath(); g.moveTo(-sh.s / 2, -sh.s / 3); g.lineTo(sh.s / 2, -sh.s / 2); g.lineTo(sh.s / 3, sh.s / 2); g.closePath(); g.fill();
      g.restore();
    }
    g.globalAlpha = 1;
    for (const d of s.drops) {
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.beginPath(); g.arc(d.x, d.y, H * 0.035, 0, Math.PI * 2); g.fill();
      g.font = api.emojiFont(H * 0.045); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d.p.icon, d.x, d.y + Math.sin(d.t * 6) * 3);
    }
    for (const b of s.balls) drawBall(api, g, b, s.fireT > 0);
    for (let p = 0; p < (s.twoP ? 2 : 1); p++) drawPaddle(api, g, s.paddles[p], p);

    // HUD
    g.textBaseline = 'middle'; g.font = api.font(H * 0.045, 900); g.fillStyle = '#fff';
    g.textAlign = 'left'; g.fillText(String(s.score), W * 0.03, H * 0.05);
    g.textAlign = 'center'; g.font = api.font(H * 0.032, 700); g.fillStyle = 'rgba(255,255,255,0.8)';
    g.fillText(`Level ${s.stage}`, W / 2, H * 0.05);
    g.textAlign = 'right'; g.font = api.emojiFont(H * 0.035);
    g.fillText('⚪'.repeat(Math.max(0, Math.min(s.lives, 8))), W * 0.97, H * 0.05);
    if (s.fireT > 0) { g.textAlign = 'center'; g.font = api.font(H * 0.03, 800); g.fillStyle = '#ffab40'; g.fillText(`🔥 Fireball ${Math.ceil(s.fireT)}s`, W / 2, H * 0.095); }
    if (s.balls.some((b) => b.stuck > 0) && s.overT <= 0) {
      g.textAlign = 'center'; g.font = api.font(H * 0.035, 800); g.fillStyle = '#fff';
      g.fillText('Get ready…', W / 2, H * 0.7);
    }
    if (s.stageBanner > 0 && s.stage > 1) {
      g.globalAlpha = Math.min(1, s.stageBanner); g.textAlign = 'center'; g.font = api.font(H * 0.1, 900); g.fillStyle = '#ffe66d';
      g.fillText(`LEVEL ${s.stage}`, W / 2, H * 0.55); g.globalAlpha = 1;
    }
    if (s.clearT > 0) { g.textAlign = 'center'; g.font = api.font(H * 0.1, 900); g.fillStyle = '#7cf7ff'; g.fillText('CLEARED!', W / 2, H * 0.55); }
    if (s.overT > 0) { g.textAlign = 'center'; g.font = api.font(H * 0.12, 900); g.fillStyle = '#ff6fb5'; g.fillText('GAME OVER', W / 2, H * 0.55); }
    g.textBaseline = 'alphabetic';
  },

  summary(api) {
    const s = api.state;
    return `${s.L.name} · reached level ${s.stage}` + (s.stage > 3 ? ' · Brick master!' : '');
  },
});
})();
