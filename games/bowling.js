// Bowling — swing your arm down and forward to roll the ball. Lean left/right first to line up.
// 5 frames with real bowling scoring. 2 players in view take turns.
(() => {
const LANE_LEN = 17.1, PIN_R = 0.06, BALL_R = 0.1, HALF = 0.5;
const FRAMES = 5;
const MASCOTS = ['🐻', '🐯'];
const NAMES = ['Bear', 'Tiger'];

function rackPins() {
  const pins = [];
  for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++) pins.push({ x: (k - r / 2) * 0.286, z: 15.6 + r * 0.248, vx: 0, vz: 0, down: false, tilt: 0, gone: false });
  return pins;
}

// Standard scoring for N frames (last frame gets bonus balls)
function frameScores(rolls) {
  const out = []; let i = 0, total = 0;
  for (let f = 0; f < FRAMES; f++) {
    if (i >= rolls.length) break;
    if (rolls[i] === 10) { if (rolls[i + 2] == null) break; total += 10 + rolls[i + 1] + rolls[i + 2]; i += 1; }
    else if (rolls[i + 1] == null) break;
    else if (rolls[i] + rolls[i + 1] === 10) { if (rolls[i + 2] == null) break; total += 10 + rolls[i + 2]; i += 2; }
    else { total += rolls[i] + rolls[i + 1]; i += 2; }
    out.push(total);
  }
  return out;
}
function runningTotal(rolls) { const f = frameScores(rolls); return f.length ? f[f.length - 1] : 0; }
function rollMarks(rolls) {
  // returns per-frame arrays of marks: 'X', '/', '-', digits
  const frames = []; let i = 0;
  for (let f = 0; f < FRAMES && i < rolls.length; f++) {
    const m = [];
    if (f < FRAMES - 1) {
      if (rolls[i] === 10) { m.push('X'); i++; }
      else { m.push(rolls[i] || '-'); if (rolls[i + 1] != null) m.push(rolls[i] + rolls[i + 1] === 10 ? '/' : (rolls[i + 1] || '-')); i += 2; }
    } else {
      let prev = null;
      for (let k = 0; k < 3 && i < rolls.length; k++, i++) {
        const v = rolls[i];
        if (v === 10 && (prev === null || prev === 'X' || prev === '/')) m.push('X');
        else if (prev !== null && prev !== 'X' && prev !== '/' && +prev + v === 10) m.push('/');
        else m.push(v || '-');
        prev = m[m.length - 1]; if (prev === '-') prev = 0;
      }
    }
    frames.push(m);
  }
  return frames;
}

function laneProj(api, x, z) {
  const W = api.w, H = api.h, p = 1 / (1 + z * 0.13), pFar = 1 / (1 + LANE_LEN * 0.13);
  const t = (p - pFar) / (1 - pFar);
  return { x: W / 2 + x * 2 * W * 0.27 * p, y: H * 0.22 + (H * 0.97 - H * 0.22) * t, s: p };
}

Arcade.register({
  id: 'bowling', music: 'bowling', title: 'Bowling', emoji: '🎳', blurb: 'Swing your arm to bowl a strike! 1–2 players.',
  howTo: 'Lean left or right to line up. Then swing one arm down and forward like you are rolling a ball. A faster swing = faster ball!',
  calibrate: true, showSkeleton: false,

  setup(api) {
    const s = api.state;
    s.nPlayers = api.players >= 2 ? 2 : 1;
    s.rolls = [[], []]; s.turn = 0; s.frame = 0; s.rollInFrame = 0;
    s.pins = rackPins(); s.phase = 'aim'; s.aimX = 0; s.ball = null; s.settleT = 0; s.message = ''; s.msgT = 0;
    s.armed = {}; s.cheer = 0; s.cheerText = '';
  },

  update(api, body, dt) {
    const s = api.state;
    const b = api.bodies[s.turn].present ? api.bodies[s.turn] : body;   // if player 2 steps out, player 1 can bowl for them
    s.msgT = Math.max(0, s.msgT - dt); s.cheer = Math.max(0, s.cheer - dt);
    if (s.phase === 'aim' && b.present) {
      // lean to move the ball left/right
      const T = b.torso || 100;
      const lean = b.hipMid ? (b.shoulderMid.x - b.hipMid.x) / T : 0;
      const tilt = Math.atan2(b.pts.rightShoulder.y - b.pts.leftShoulder.y, b.pts.rightShoulder.x - b.pts.leftShoulder.x);
      const want = api.clamp((lean * 2 + tilt * 1.5) * 0.9, -0.38, 0.38);
      s.aimX += (want - s.aimX) * Math.min(1, dt * 3);
      // swing detection: a hand drops below the hip, then comes up fast
      const hipY = b.hipMid ? b.hipMid.y : b.shoulderMid.y + T;
      for (const h of api.hands().filter((x) => x.player === b.index)) {
        if (h.y > hipY - 0.05 * T) s.armed[h.name] = api.elapsed;
        const armedAgo = api.elapsed - (s.armed[h.name] ?? -9);
        if (armedAgo < 1.5 && h.vy < -1.8 * T && h.y < hipY + 0.2 * T) {
          const power = api.clamp(-h.vy / (6 * T), 0.3, 1);
          const dir = api.clamp(h.vx / -h.vy, -0.4, 0.4);
          s.ball = { x: s.aimX, z: 0.4, vz: 6 + 9 * power, vx: dir * 0.9, spin: -dir * 0.6, gutter: false, rot: 0 };
          s.phase = 'roll'; s.settleT = 0; s.armed = {};
          api.sfx('slice');
          break;
        }
      }
    } else if (s.phase === 'roll') {
      simulate(api, s, dt);
      if (s.ball.z > LANE_LEN + 1) s.settleT += dt;
      if (s.settleT > 1.4 || (s.ball.z > LANE_LEN + 1 && s.settleT > 0.6 && s.pins.every((p) => Math.hypot(p.vx, p.vz) < 0.05))) finishRoll(api, s);
    } else if (s.phase === 'pause') {
      s.settleT -= dt;
      if (s.settleT <= 0) s.phase = s.over ? 'done' : 'aim';
      if (s.over && s.settleT <= 0) {
        const totals = s.rolls.slice(0, s.nPlayers).map(runningTotal);
        api.score = Math.max(...totals);
        api.end();
      }
    }
    const tot = s.rolls.slice(0, s.nPlayers).map(runningTotal);
    api.status = s.nPlayers === 2 ? `${MASCOTS[0]} ${tot[0]}  vs  ${MASCOTS[1]} ${tot[1]}` : `Frame ${Math.min(s.frame + 1, FRAMES)} of ${FRAMES}`;
    api.score = tot[0];
  },

  draw(api, g) { drawBowling(api, g, api.state); },

  summary(api) {
    const s = api.state, t = s.rolls.slice(0, s.nPlayers).map(runningTotal);
    if (s.nPlayers === 2) return t[0] === t[1] ? `It's a tie at ${t[0]}!` : `${MASCOTS[t[0] > t[1] ? 0 : 1]} Player ${t[0] > t[1] ? 1 : 2} wins ${Math.max(...t)} to ${Math.min(...t)}!`;
    const strikes = s.rolls[0].filter((r) => r === 10).length;
    return strikes ? `${strikes} strike${strikes > 1 ? 's' : ''}! 🎉` : 'Nice bowling!';
  },
});

function simulate(api, s, dt) {
  const steps = 6, h = dt / steps, ball = s.ball;
  for (let k = 0; k < steps; k++) {
    if (!ball.gutter) {
      ball.vx += ball.spin * h * (ball.z > 8 ? 1 : 0.2);     // a little hook near the pins
      if (Math.abs(ball.x) > HALF - BALL_R * 0.5 && ball.z < 15.4) { ball.gutter = true; ball.x = Math.sign(ball.x) * (HALF + 0.05); ball.vx = 0; api.sfx('bad'); s.message = 'Gutter ball!'; s.msgT = 1.5; }
    }
    ball.x += ball.vx * h; ball.z += ball.vz * h; ball.rot += ball.vz * h * 3;
    for (const p of s.pins) {
      if (p.gone) continue;
      // ball vs pin
      if (!ball.gutter && ball.z < LANE_LEN + 0.6) collide(ball, p, BALL_R + PIN_R, 5, 1, api);
      p.x += p.vx * h; p.z += p.vz * h;
      p.vx *= 1 - 1.5 * h; p.vz *= 1 - 1.5 * h;
      if (p.down) p.tilt = Math.min(Math.PI / 2, p.tilt + h * 8);
      if (Math.abs(p.x) > HALF + 0.1 || p.z > LANE_LEN + 0.9) { p.down = true; p.gone = true; }
    }
    // pin vs pin
    for (let i = 0; i < s.pins.length; i++) for (let j = i + 1; j < s.pins.length; j++) {
      const a = s.pins[i], c = s.pins[j];
      if (a.gone || c.gone) continue;
      collide(a, c, PIN_R * 2, 1, 1, api);
    }
  }
}
function collide(a, b, minD, ma, mb, api) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d >= minD || d === 0) return;
  const nx = dx / d, nz = dz / d;
  const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  const overlap = minD - d;
  a.x -= nx * overlap * mb / (ma + mb); a.z -= nz * overlap * mb / (ma + mb);
  b.x += nx * overlap * ma / (ma + mb); b.z += nz * overlap * ma / (ma + mb);
  if (rel <= 0) return;
  const j = (2 * rel) / (ma + mb) * 0.9;
  a.vx -= j * mb * nx; a.vz -= j * mb * nz; b.vx += j * ma * nx; b.vz += j * ma * nz;
  if (j > 0.3) { if (b.down === false) { b.down = true; api.tone(300 + Math.random() * 200, 0.08, 'square', 0.08); } if (a.down === false && ma === 1) a.down = true; }
}

function finishRoll(api, s) {
  const standingBefore = s.pinsStandingBefore ?? 10;
  const standing = s.pins.filter((p) => !p.down).length;
  const knocked = standingBefore - standing;
  const rolls = s.rolls[s.turn];
  rolls.push(knocked);
  const last = s.frame === FRAMES - 1;
  let frameOver = false, reset = false;
  if (!last) {
    if (s.rollInFrame === 0 && knocked === 10) { frameOver = true; cheer(api, s, 'STRIKE!'); }
    else if (s.rollInFrame === 1) { frameOver = true; if (standing === 0) cheer(api, s, 'SPARE!'); }
  } else {
    const fr = rolls.slice(-1 - s.rollInFrame);
    if (standing === 0) { reset = true; cheer(api, s, knocked === 10 ? 'STRIKE!' : 'SPARE!'); }
    if (s.rollInFrame === 1 && fr[0] + fr[1] < 10 && fr[0] !== 10) frameOver = true;
    if (s.rollInFrame === 2) frameOver = true;
  }
  if (!s.cheerText || s.cheer <= 0) { s.message = knocked === 0 ? 'Oops! Try again!' : `${knocked} pin${knocked > 1 ? 's' : ''}!`; s.msgT = 1.6; if (knocked) api.sfx('hit'); }
  if (frameOver) {
    s.rollInFrame = 0; s.pins = rackPins(); s.pinsStandingBefore = 10;
    if (s.turn + 1 < s.nPlayers) s.turn++;
    else { s.turn = 0; s.frame++; }
    if (s.frame >= FRAMES) s.over = true;
  } else {
    s.rollInFrame++;
    if (reset) { s.pins = rackPins(); s.pinsStandingBefore = 10; }
    else { s.pins = s.pins.filter((p) => !p.down).map((p) => ({ ...p, vx: 0, vz: 0 })); s.pinsStandingBefore = s.pins.length; }
  }
  s.ball = null; s.phase = 'pause'; s.settleT = 1.6;
}
function cheer(api, s, text) { s.cheer = 2.2; s.cheerText = text; s.message = ''; api.sfx('combo'); api.burst(api.w / 2, api.h * 0.3, '#ffe66d', 40, 1.5); }

function drawBowling(api, g, s) {
  const W = api.w, H = api.h;
  g.fillStyle = '#1b1035'; g.fillRect(0, 0, W, H);
  // lane
  const c = [laneProj(api, -HALF - 0.12, 0), laneProj(api, HALF + 0.12, 0), laneProj(api, HALF + 0.12, LANE_LEN + 1), laneProj(api, -HALF - 0.12, LANE_LEN + 1)];
  g.fillStyle = '#2a2a3a'; poly(g, c);
  const l = [laneProj(api, -HALF, 0), laneProj(api, HALF, 0), laneProj(api, HALF, LANE_LEN + 1), laneProj(api, -HALF, LANE_LEN + 1)];
  const wood = g.createLinearGradient(0, l[2].y, 0, l[0].y); wood.addColorStop(0, '#c99a5b'); wood.addColorStop(1, '#e8c48a');
  g.fillStyle = wood; poly(g, l);
  g.strokeStyle = 'rgba(120,70,20,0.25)'; g.lineWidth = 1;
  for (let i = -0.45; i <= 0.45; i += 0.06) { const a = laneProj(api, i, 0), b = laneProj(api, i, LANE_LEN + 1); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
  // aiming arrows
  for (let i = -2; i <= 2; i++) { const p = laneProj(api, i * 0.1, 5); g.fillStyle = '#7a4a1a'; g.beginPath(); g.moveTo(p.x, p.y - 10 * p.s * 3); g.lineTo(p.x - 6, p.y); g.lineTo(p.x + 6, p.y); g.fill(); }
  // pins (far to near)
  const pins = s.pins.filter((p) => !p.gone).sort((a, b) => b.z - a.z);
  for (const p of pins) drawPin(api, g, p);
  // ball
  const ballX = s.phase === 'aim' ? s.aimX : s.ball ? s.ball.x : null;
  if (s.phase === 'aim') {
    const a = laneProj(api, s.aimX, 0.4), t = laneProj(api, s.aimX, 12);
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.setLineDash([12, 12]); g.lineWidth = 4; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(t.x, t.y); g.stroke(); g.setLineDash([]);
  }
  if (ballX != null) {
    const z = s.ball ? s.ball.z : 0.4, p = laneProj(api, ballX, z), r = BALL_R * 2 * W * 0.3 * p.s;
    if (z < LANE_LEN + 0.8) {
      const grd = g.createRadialGradient(p.x - r * 0.3, p.y - r * 1.3, r * 0.1, p.x, p.y - r, r);
      grd.addColorStop(0, '#9b5de5'); grd.addColorStop(1, '#3c096c');
      g.fillStyle = grd; g.beginPath(); g.arc(p.x, p.y - r, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#1a0033'; const rot = s.ball ? s.ball.rot : 0;
      for (let k = 0; k < 3; k++) { const a = rot + k * 0.5; g.beginPath(); g.arc(p.x + Math.cos(a) * r * 0.35, p.y - r - r * 0.35 + Math.sin(a) * r * 0.2, r * 0.1, 0, Math.PI * 2); g.fill(); }
    }
  }
  // scoreboard
  drawBoard(api, g, s);
  // mascot + cheering
  const m = MASCOTS[s.turn], bob = Math.sin(api.elapsed * (s.cheer > 0 ? 14 : 3)) * H * (s.cheer > 0 ? 0.02 : 0.006);
  g.font = api.emojiFont(H * 0.16); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(m, W * 0.1, H * 0.8 + bob);
  // the mascot's arm copies your bowling arm
  const bd = api.bodies[s.turn].present ? api.bodies[s.turn] : api.body;
  if (bd.present && s.phase === 'aim') {
    const hs = api.hands().filter((h) => h.player === bd.index).sort((a, b2) => b2.y - a.y)[0];
    if (hs) {
      const ang = Math.atan2(hs.y - bd.shoulderMid.y, hs.x - bd.shoulderMid.x);
      const sx = W * 0.1 + H * 0.06, sy = H * 0.8, len = H * 0.12;
      g.strokeStyle = '#8d5a2b'; g.lineWidth = H * 0.025; g.lineCap = 'round';
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); g.stroke();
      g.fillStyle = '#9b5de5'; g.beginPath(); g.arc(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len, H * 0.03, 0, Math.PI * 2); g.fill();
    }
  }
  g.font = api.font(H * 0.025, 800); g.fillStyle = '#fff';
  g.fillText(s.nPlayers === 2 ? `Player ${s.turn + 1}` : NAMES[0], W * 0.1, H * 0.92);
  if (s.cheer > 0) {
    g.font = api.emojiFont(H * 0.07); g.fillText('🎉', W * 0.03 + Math.sin(api.elapsed * 9) * 10, H * 0.66); g.fillText('🎉', W * 0.17 - Math.sin(api.elapsed * 9) * 10, H * 0.66);
    const sc = 1 + 0.1 * Math.sin(api.elapsed * 12);
    g.font = api.font(H * 0.13 * sc, 900); g.lineWidth = 10; g.strokeStyle = '#000'; g.strokeText(s.cheerText, W / 2, H * 0.42); g.fillStyle = '#ffe66d'; g.fillText(s.cheerText, W / 2, H * 0.42);
  } else if (s.msgT > 0 && s.message) {
    g.font = api.font(H * 0.07, 900); g.fillStyle = '#fff'; g.fillText(s.message, W / 2, H * 0.42);
  } else if (s.phase === 'aim') {
    g.font = api.font(H * 0.035, 800); g.fillStyle = '#fff';
    g.fillText('Lean to aim · swing your arm down and forward to bowl!', W / 2, H * 0.97 - H * 0.03);
  }
  g.textBaseline = 'alphabetic';
}
function drawPin(api, g, p) {
  const q = laneProj(api, p.x, p.z), s = q.s * api.w * 0.3, h = 0.42 * s, w = 0.1 * s;
  g.save(); g.translate(q.x, q.y); g.rotate(p.down ? Math.sign(p.vx || 1) * p.tilt : 0);
  g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1;
  g.beginPath(); g.ellipse(0, -h * 0.35, w, h * 0.35, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(0, -h * 0.85, w * 0.55, h * 0.16, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#e63946'; g.fillRect(-w * 0.55, -h * 0.68, w * 1.1, h * 0.05); g.fillRect(-w * 0.6, -h * 0.62, w * 1.2, h * 0.05);
  g.restore();
}
function drawBoard(api, g, s) {
  const W = api.w, H = api.h, bw = W * 0.06, bh = H * 0.07, x0 = W / 2 - (bw * FRAMES + bw * 1.4) / 2;
  for (let p = 0; p < s.nPlayers; p++) {
    const y = H * 0.035 + p * (bh + 6) + H * 0.05;
    const marks = rollMarks(s.rolls[p]), scores = frameScores(s.rolls[p]);
    g.font = api.emojiFont(bh * 0.6); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(MASCOTS[p], x0 - bw * 0.5, y + bh / 2);
    for (let f = 0; f < FRAMES; f++) {
      const x = x0 + f * bw;
      g.fillStyle = p === s.turn && f === s.frame && !s.over ? 'rgba(255,230,109,0.35)' : 'rgba(255,255,255,0.1)';
      g.fillRect(x, y, bw - 3, bh);
      g.fillStyle = '#fff'; g.font = api.font(bh * 0.3, 800);
      (marks[f] || []).forEach((m, k) => g.fillText(String(m), x + bw * (0.25 + k * 0.25), y + bh * 0.27));
      if (scores[f] != null) { g.font = api.font(bh * 0.38, 900); g.fillText(scores[f], x + bw / 2, y + bh * 0.7); }
    }
    g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(x0 + FRAMES * bw, y, bw * 1.4, bh);
    g.fillStyle = '#ffe66d'; g.font = api.font(bh * 0.5, 900); g.fillText(runningTotal(s.rolls[p]), x0 + FRAMES * bw + bw * 0.7, y + bh / 2);
  }
  g.textBaseline = 'alphabetic';
}
function poly(g, pts) { g.beginPath(); g.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) g.lineTo(p.x, p.y); g.closePath(); g.fill(); }
})();
