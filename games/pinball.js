// Pinball — raise your LEFT hand for the left flipper and your RIGHT hand for the right flipper
// (hand above your shoulder = flipper up). JUMP to nudge the table. Keyboard: ← / → (or Z / M) flippers, Shift nudges.
// Pop bumpers, slingshots, three rollover lanes (light all three for a bonus + multiplier) and a star target.
(() => {
const TW = 600, TH = 1000, BALL_R = 12;
const LEVELS = [
  { name: 'Easy',   gravity: 1050, balls: 5, save: 8, flip: 100 },
  { name: 'Medium', gravity: 1350, balls: 3, save: 4, flip: 92 },
  { name: 'Hard',   gravity: 1650, balls: 3, save: 0, flip: 86 },
];
const FLIP_REST = 0.55, FLIP_UP = -0.5, FLIP_SPEED = 20;   // radians, radians/second

// ---------------------------------------------------------- table layout (table units, y down)
function buildTable() {
  const walls = [];
  const arc = [];
  for (let i = 0; i <= 16; i++) { const a = Math.PI + (i / 16) * Math.PI; arc.push([300 + Math.cos(a) * 260, 250 + Math.sin(a) * 215]); }
  for (let i = 0; i < arc.length - 1; i++) walls.push([...arc[i], ...arc[i + 1]]);
  walls.push([40, 250, 40, 760], [560, 250, 560, 760]);            // sides
  walls.push([40, 760, 190, 872], [560, 760, 410, 872]);           // guides into the flippers
  // rollover lane posts at the top
  for (const x of [260, 340]) walls.push([x, 105, x, 160]);
  const slings = [
    { a: [100, 640], b: [165, 770], n: [0.894, -0.447] },          // kicking faces (normal points into the field)
    { a: [500, 640], b: [435, 770], n: [-0.894, -0.447] },
  ];
  walls.push([100, 640, 100, 740], [100, 740, 165, 770], [500, 640, 500, 740], [500, 740, 435, 770]);   // backs; the inlanes run underneath
  const bumpers = [{ x: 215, y: 300, r: 36 }, { x: 385, y: 300, r: 36 }, { x: 300, y: 410, r: 36 }].map((b) => ({ ...b, flash: 0 }));
  const lanes = [{ x: 220, y: 135 }, { x: 300, y: 125 }, { x: 380, y: 135 }].map((l) => ({ ...l, lit: false }));
  const star = { x: 300, y: 590, r: 26, flash: 0 };
  return { walls, slings, bumpers, lanes, star };
}

function flipperPts(side, ang, len) {
  const px = side < 0 ? 195 : 405, py = 880;
  const dx = Math.cos(ang) * len * (side < 0 ? 1 : -1), dy = Math.sin(ang) * len;
  return [px, py, px + dx, py + dy];
}

// circle vs line segment: returns {nx, ny, depth, t} or null
function hitSeg(x, y, r, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L2));
  const cx = ax + vx * t, cy = ay + vy * t, dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
  if (d >= r || d === 0) return null;
  return { nx: dx / d, ny: dy / d, depth: r - d, t };
}
function bounce(ball, nx, ny, e, svx = 0, svy = 0) {
  const rvx = ball.vx - svx, rvy = ball.vy - svy, vn = rvx * nx + rvy * ny;
  if (vn >= 0) return false;
  ball.vx -= (1 + e) * vn * nx; ball.vy -= (1 + e) * vn * ny;
  return true;
}

function addScore(api, s, pts, x, y, col) {
  const v = pts * s.mult; s.score += v; api.score = s.score;
  if (x != null) { const P = toScreen(api, x, y); api.floatText('+' + v, P.x, P.y - 20, col || '#ffffff'); }
}

// ---------------------------------------------------------- screen mapping
function tableRect(api) {
  const k = (api.h * 0.94) / TH, w = TW * k;
  return { k, x: (api.w - w) / 2, y: api.h * 0.03 };
}
function toScreen(api, x, y) { const R = tableRect(api); return { x: R.x + x * R.k, y: R.y + y * R.k }; }

function serve(api, s) {
  s.ball = { x: 300 + api.rand(-60, 60), y: 190, vx: api.rand(-120, 120), vy: 0, live: true };
  s.serveT = 1.2; s.saveT = s.L.save;
}

Arcade.register({
  id: 'pinball',
  title: 'Pinball',
  emoji: '🕹️',
  blurb: 'Raise a hand to flip that flipper! Jump to nudge. Keep the ball alive.',
  howTo: 'Left hand up = left flipper, right hand up = right flipper. Jump to nudge the table!',
  levels: LEVELS.map((l) => l.name),
  music: 'arcade',
  calibrate: true,
  showSkeleton: false,
  showHands: false,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    const s = Object.assign(api.state, { L, tbl: buildTable(), balls: L.balls, score: 0, mult: 1, sets: 0,
      flipL: FLIP_REST, flipR: FLIP_REST, upL: false, upR: false, keyL: false, keyR: false, nudgeCd: 0, wasJumping: false,
      over: 0, drainT: 0, hits: 0, lastHit: 0 });
    serve(api, s);
    const keys = (down) => (e) => {
      if (api.state !== s) return;
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'z') s.keyL = down;
      if (k === 'arrowright' || k === 'm' || k === '/') s.keyR = down;
      if (down && k === 'shift') s.nudgeKey = true;
    };
    if (window.__pinKeys) { window.removeEventListener('keydown', window.__pinKeys[0]); window.removeEventListener('keyup', window.__pinKeys[1]); }
    window.__pinKeys = [keys(true), keys(false)];
    window.addEventListener('keydown', window.__pinKeys[0]); window.addEventListener('keyup', window.__pinKeys[1]);
  },

  update(api, body, dt) {
    const s = api.state, L = s.L, T = s.tbl;
    if (s.over) { s.over += dt; if (s.over > 2) api.end(); return; }

    // ---- flippers from your hands: a hand raised above your shoulder lifts the flipper on that side
    let handL = false, handR = false;
    if (body.present && body.shoulderMid) {
      const sh = body.shoulderMid, Tq = Math.max(body.torso || 50, 20);
      for (const n of ['leftHand', 'rightHand']) {
        const h = body.pts[n]; if (!h || h.vis < 0.4) continue;
        if (body.mode === 'mouse' && n !== 'rightHand') continue;
        if (h.y < sh.y - Tq * 0.05) { if (h.x < sh.x) handL = true; else handR = true; }
      }
    }
    const upL = handL || s.keyL, upR = handR || s.keyR;
    if (upL && !s.upL) api.tone(180, 0.04, 'square', 0.08, 120);
    if (upR && !s.upR) api.tone(200, 0.04, 'square', 0.08, 140);
    s.upL = upL; s.upR = upR;

    // ---- nudge: jump (or Shift) gives the ball a little hop
    s.nudgeCd = Math.max(0, s.nudgeCd - dt);
    const jumped = body.present && body.jumping && !s.wasJumping; s.wasJumping = body.present && body.jumping;
    if ((jumped || s.nudgeKey) && s.nudgeCd <= 0 && s.ball && s.ball.live) {
      s.ball.vy -= 380; s.ball.vx += api.rand(-120, 120); s.nudgeCd = 1.2; api.shake(10); api.floatText('NUDGE!', api.w / 2, api.h * 0.5, '#ffcc80');
    }
    s.nudgeKey = false;

    for (const b of T.bumpers) b.flash = Math.max(0, b.flash - dt);
    T.star.flash = Math.max(0, T.star.flash - dt);
    s.saveT = Math.max(0, s.saveT - dt);

    // ---- drain / serve
    if (!s.ball) {
      s.drainT -= dt;
      if (s.drainT <= 0) { if (s.balls <= 0) { s.over = 0.01; api.sfx('end'); return; } serve(api, s); }
    }
    if (s.ball && s.serveT > 0) {               // hold the ball for a moment before it drops
      s.serveT -= dt;
      const oldL = s.flipL, oldR = s.flipR;
      s.flipL = upL ? Math.max(FLIP_UP, s.flipL - FLIP_SPEED * dt) : Math.min(FLIP_REST, s.flipL + FLIP_SPEED * dt);
      s.flipR = upR ? Math.max(FLIP_UP, s.flipR - FLIP_SPEED * dt) : Math.min(FLIP_REST, s.flipR + FLIP_SPEED * dt);
      return;
    }

    // ---- physics with substeps
    const N = 10, h = dt / N;
    for (let i = 0; i < N; i++) {
      const pL = s.flipL, pR = s.flipR;
      s.flipL = upL ? Math.max(FLIP_UP, s.flipL - FLIP_SPEED * h) : Math.min(FLIP_REST, s.flipL + FLIP_SPEED * h);
      s.flipR = upR ? Math.max(FLIP_UP, s.flipR - FLIP_SPEED * h) : Math.min(FLIP_REST, s.flipR + FLIP_SPEED * h);
      const ball = s.ball; if (!ball) break;
      ball.vy += L.gravity * h;
      const sp = Math.hypot(ball.vx, ball.vy); if (sp > 2300) { ball.vx *= 2300 / sp; ball.vy *= 2300 / sp; }
      ball.x += ball.vx * h; ball.y += ball.vy * h;

      for (const w of T.walls) { const c = hitSeg(ball.x, ball.y, BALL_R + 3, ...w); if (c) { ball.x += c.nx * c.depth; ball.y += c.ny * c.depth; bounce(ball, c.nx, c.ny, 0.45); } }
      for (const sl of T.slings) {
        const c = hitSeg(ball.x, ball.y, BALL_R + 3, sl.a[0], sl.a[1], sl.b[0], sl.b[1]);
        if (c && c.nx * sl.n[0] + c.ny * sl.n[1] > 0.5) {
          ball.x += c.nx * c.depth; ball.y += c.ny * c.depth;
          if (bounce(ball, c.nx, c.ny, 0.5)) { ball.vx += sl.n[0] * 520; ball.vy += sl.n[1] * 520; sl.flash = 0.15; addScore(api, s, 10); api.tone(500, 0.05, 'square', 0.08, 300); }
        }
      }
      for (const b of T.bumpers) {
        const dx = ball.x - b.x, dy = ball.y - b.y, d = Math.hypot(dx, dy);
        if (d < b.r + BALL_R && d > 0) {
          const nx = dx / d, ny = dy / d; ball.x = b.x + nx * (b.r + BALL_R); ball.y = b.y + ny * (b.r + BALL_R);
          bounce(ball, nx, ny, 0.6); ball.vx += nx * 560; ball.vy += ny * 560; b.flash = 0.18;
          addScore(api, s, 100, b.x, b.y - b.r, '#7cf7ff'); api.tone(700 + Math.random() * 200, 0.07, 'triangle', 0.12, 1100); api.burst(toScreen(api, b.x, b.y).x, toScreen(api, b.x, b.y).y, '#7cf7ff', 6);
        }
      }
      // flippers: moving capsules that hand their speed to the ball
      for (const side of [-1, 1]) {
        const ang = side < 0 ? s.flipL : s.flipR, prev = side < 0 ? pL : pR;
        const [ax, ay, bx, by] = flipperPts(side, ang, L.flip);
        const c = hitSeg(ball.x, ball.y, BALL_R + 9, ax, ay, bx, by);
        if (!c) continue;
        const [, , pbx, pby] = flipperPts(side, prev, L.flip);
        const cxNow = ax + (bx - ax) * c.t, cyNow = ay + (by - ay) * c.t, cxPrev = ax + (pbx - ax) * c.t, cyPrev = ay + (pby - ay) * c.t;
        const svx = (cxNow - cxPrev) / h, svy = (cyNow - cyPrev) / h;
        ball.x += c.nx * c.depth; ball.y += c.ny * c.depth;
        bounce(ball, c.nx, c.ny, 0.35, svx, svy);
      }
      // rollovers + star (sensors)
      for (const ln of T.lanes) if (!ln.lit && Math.hypot(ball.x - ln.x, ball.y - ln.y) < 22) {
        ln.lit = true; addScore(api, s, 250, ln.x, ln.y, '#ffe66d'); api.tone(880, 0.08, 'triangle', 0.1, 1320);
        if (T.lanes.every((l) => l.lit)) {
          s.sets++; s.mult = Math.min(5, 1 + s.sets); addScore(api, s, 1000, 300, 200, '#ffe66d');
          api.floatText(`ALL LANES! ×${s.mult}`, api.w / 2, api.h * 0.3, '#ffe66d'); api.sfx('combo');
          setTimeout(() => { for (const l of T.lanes) l.lit = false; }, 600);
        }
      }
      if (T.star.flash <= 0 && Math.hypot(ball.x - T.star.x, ball.y - T.star.y) < T.star.r + BALL_R) {
        T.star.flash = 1; addScore(api, s, 500, T.star.x, T.star.y, '#ff80ab'); api.tone(1200, 0.1, 'sine', 0.1, 1800);
      }
      // safety: a ball that sits still somewhere gets a little nudge
      if (Math.hypot(ball.vx, ball.vy) < 25) s.stillT = (s.stillT || 0) + h; else s.stillT = 0;
      if (s.stillT > 2.5 && !s.upL && !s.upR) { s.stillT = 0; ball.vy -= 420; ball.vx += ball.x < 300 ? 200 : -200; api.shake(6); }
      // drain
      if (ball.y > TH + 40) {
        if (s.saveT > 0) { api.floatText('BALL SAVED!', api.w / 2, api.h * 0.55, '#7cf7ff'); serve(api, s); s.saveT = 0; break; }
        s.ball = null; s.balls--; s.drainT = 1.3; api.sfx('bad'); break;
      }
    }
  },

  draw(api, g) {
    const s = api.state, T = s.tbl, W = api.w, H = api.h, R = tableRect(api), k = R.k;
    const P = (x, y) => [R.x + x * k, R.y + y * k];
    g.fillStyle = '#090616'; g.fillRect(0, 0, W, H);
    // playfield
    g.save();
    g.beginPath(); g.moveTo(...P(195, 1000)); g.lineTo(...P(195, 880)); g.lineTo(...P(40, 760)); g.lineTo(...P(40, 250));
    g.ellipse(R.x + 300 * k, R.y + 250 * k, 260 * k, 215 * k, 0, Math.PI, Math.PI * 2);
    g.lineTo(...P(560, 760)); g.lineTo(...P(405, 880)); g.lineTo(...P(405, 1000)); g.closePath();
    const pf = g.createLinearGradient(0, R.y, 0, R.y + TH * k);
    pf.addColorStop(0, '#2a1a5e'); pf.addColorStop(1, '#13234a');
    g.fillStyle = pf; g.fill(); g.clip();
    // table art: big octopus mascot and stars
    g.globalAlpha = 0.18; g.font = api.emojiFont(220 * k); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('🐙', ...P(300, 560)); g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = 0; i < 30; i++) { const [x, y] = P(60 + (i * 97) % 480, 80 + (i * 61) % 820); g.fillRect(x, y, 2, 2); }
    g.restore();
    // walls (neon)
    g.lineCap = 'round'; g.strokeStyle = '#b388ff'; g.lineWidth = Math.max(3, 8 * k);
    if (!api.lowQuality) { g.shadowColor = '#b388ff'; g.shadowBlur = 12; }
    for (const w of T.walls) { g.beginPath(); g.moveTo(...P(w[0], w[1])); g.lineTo(...P(w[2], w[3])); g.stroke(); }
    g.shadowBlur = 0;
    for (const sl of T.slings) { g.strokeStyle = sl.flash > 0 ? '#ffffff' : '#ff80ab'; g.lineWidth = Math.max(4, 11 * k); g.beginPath(); g.moveTo(...P(...sl.a)); g.lineTo(...P(...sl.b)); g.stroke(); sl.flash = Math.max(0, (sl.flash || 0) - 1 / 60); }
    // rollover lanes
    for (const ln of T.lanes) { const [x, y] = P(ln.x, ln.y); g.fillStyle = ln.lit ? '#ffe66d' : 'rgba(255,230,109,0.2)'; g.beginPath(); g.arc(x, y, 12 * k, 0, Math.PI * 2); g.fill(); }
    // star target
    { const [x, y] = P(T.star.x, T.star.y); g.font = api.emojiFont(T.star.r * 2 * k * (1 + T.star.flash * 0.4)); g.fillStyle = '#fff'; g.globalAlpha = 0.6 + T.star.flash * 0.4; g.fillText('⭐', x, y); g.globalAlpha = 1; }
    // bumpers
    for (const b of T.bumpers) {
      const [x, y] = P(b.x, b.y), r = b.r * k * (1 + b.flash * 0.6);
      g.fillStyle = '#4a148c'; g.beginPath(); g.arc(x, y + 4 * k, r, 0, Math.PI * 2); g.fill();
      const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      gr.addColorStop(0, b.flash > 0 ? '#ffffff' : '#80deea'); gr.addColorStop(1, b.flash > 0 ? '#7cf7ff' : '#00838f');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2, 4 * k); g.beginPath(); g.arc(x, y, r * 0.6, 0, Math.PI * 2); g.stroke();
    }
    // flippers
    for (const side of [-1, 1]) {
      const ang = side < 0 ? s.flipL : s.flipR, [ax, ay, bx, by] = flipperPts(side, ang, s.L.flip);
      g.strokeStyle = (side < 0 ? s.upL : s.upR) ? '#ffeb3b' : '#ff7043'; g.lineWidth = 20 * k;
      g.beginPath(); g.moveTo(...P(ax, ay)); g.lineTo(...P(bx, by)); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(...P(ax, ay), 5 * k, 0, Math.PI * 2); g.fill();
    }
    // ball
    if (s.ball) {
      const [x, y] = P(s.ball.x, s.ball.y), r = BALL_R * k;
      const gr = g.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#cfd8dc'); gr.addColorStop(1, '#607d8b');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // side panels: score, balls, multiplier, how to play
    const lx = R.x + TW * k + W * 0.03, rx = R.x - W * 0.03;
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = api.font(H * 0.03, 700); g.fillText('SCORE', lx, H * 0.08);
    g.fillStyle = '#fff'; g.font = api.font(H * 0.065, 900); g.fillText(String(s.score), lx, H * 0.12);
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = api.font(H * 0.03, 700); g.fillText('BALLS', lx, H * 0.25);
    g.font = api.emojiFont(H * 0.04); g.fillStyle = '#fff'; g.fillText('⚪'.repeat(Math.max(0, s.balls - (s.ball ? 1 : 0))) || '—', lx, H * 0.29);
    if (s.mult > 1) { g.fillStyle = '#ffe66d'; g.font = api.font(H * 0.05, 900); g.fillText(`×${s.mult}`, lx, H * 0.38); }
    if (s.saveT > 0 && s.ball) { g.fillStyle = '#7cf7ff'; g.font = api.font(H * 0.028, 800); g.fillText('🛟 Ball save on', lx, H * 0.47); }
    g.textAlign = 'right'; g.font = api.font(H * 0.027, 600); g.fillStyle = 'rgba(255,255,255,0.75)';
    ['✋ Left hand up = left flipper', '🤚 Right hand up = right flipper', '⬆️ Jump = nudge'].forEach((t, i) => g.fillText(t, rx, H * (0.1 + i * 0.055)));
    // big flipper lights at the bottom corners so you can see what your hands are doing
    for (const [side, on] of [[-1, s.upL], [1, s.upR]]) {
      g.fillStyle = on ? '#ffeb3b' : 'rgba(255,255,255,0.12)'; g.beginPath(); g.arc(side < 0 ? W * 0.08 : W * 0.92, H * 0.85, H * 0.05, 0, Math.PI * 2); g.fill();
    }
    if (s.serveT > 0 && s.ball) { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffe66d'; g.font = api.font(H * 0.05, 900); g.fillText('READY!', ...P(300, 520)); }
    if (s.over) { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ff80ab'; g.font = api.font(H * 0.08, 900); g.fillText('GAME OVER', ...P(300, 520)); }
    g.textBaseline = 'alphabetic';
  },

  summary(api) { const s = api.state; return `${s.L.name} · lane bonus ×${1 + s.sets}`; },
});
})();
