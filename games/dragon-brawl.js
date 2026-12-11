// Dragon Brawl — GROWN-UP MODE (hidden from the menu until a parent unlocks it; see engine.js "Grown-up games").
// Punch and kick Grumbolt the dragon before time runs out. He moves around, flies up out of kick range,
// blocks with his wings, and spits fireballs at you: step aside or duck to dodge. Cartoon violence, no gore.
(() => {
// Difficulty levels (picked before the game starts). Tune freely.
//   hp: dragon health · hearts: your lives · time: seconds to beat him · fire: fireball frequency (higher = more often)
//   speed: how fast he moves/charges · block: how often he blocks · punch: hand speed needed for a punch (lower = easier)
const LEVELS = [
  { name: 'Easy',      hp: 220, hearts: 6, time: 90, fire: 0.75, speed: 0.8,  block: 0.6, punch: 1.7, lowFireFrom: 1 },
  { name: 'Medium',    hp: 320, hearts: 5, time: 90, fire: 1.0,  speed: 1.0,  block: 1.0, punch: 2.0, lowFireFrom: 1 },
  { name: 'Hard',      hp: 420, hearts: 4, time: 90, fire: 1.3,  speed: 1.25, block: 1.3, punch: 2.0, lowFireFrom: 0 },
  { name: 'Very hard', hp: 520, hearts: 3, time: 80, fire: 1.65, speed: 1.5,  block: 1.6, punch: 2.2, lowFireFrom: 0 },
];
let L = LEVELS[0], DRAGON_HP = L.hp, TIME_LIMIT = L.time, HEARTS = L.hearts, PUNCH_SPEED = L.punch;
const KICK_SPEED = 2.4;      // knee/ankle speed that counts as a kick
const HAND_COOLDOWN = 0.22, KICK_COOLDOWN = 0.5;
const TAUNTS = ['Is that all?', 'Ha! Tickles!', 'Too slow!', 'Missed me!', 'Come on then!'];
const OUCH = ['OOF!', 'OW!', 'GRAAH!', 'UGH!', 'NOO!'];

function T(api, b) { return Math.max((b.baseline && b.baseline.torso) || b.torso || api.h * 0.2, 20); }

// ------------------------------------------------------------ dragon hit boxes (screen space)
function boxes(api, d) {
  const S = d.size;
  return {
    body: { x: d.x + d.kx, y: d.y + S * 0.25, r: S * 0.62 },
    head: { x: d.x + d.kx, y: d.y - S * 0.62, r: S * 0.38 },
  };
}

function damage(api, s, amount, x, y, label, color) {
  const d = s.dragon;
  if (d.state === 'ko') return;
  if (d.blocking) {
    api.floatText('BLOCKED', x, y, '#b0bec5'); api.tone(300, 0.06, 'square', 0.08); d.blockHits++;
    if (d.blockHits >= 4) { d.blocking = 0; d.blockHits = 0; api.floatText('GUARD BROKEN!', d.x, d.y - d.size * 1.3, '#ffe66d'); api.sfx('combo'); }
    return;
  }
  const comboMult = 1 + Math.min(s.combo, 20) * 0.05;
  const dmg = Math.round(amount * comboMult);
  d.hp = Math.max(0, d.hp - dmg); s.dealt += dmg; s.combo++; s.comboT = 1.2; s.bestCombo = Math.max(s.bestCombo, s.combo);
  d.hurt = 0.25; d.kx += (x < d.x ? 1 : -1) * api.h * 0.04 * (amount / 8);
  api.floatText(label + ' ' + dmg, x, y, color);
  api.burst(x, y, '#ffeb3b', 10); api.burst(x, y, '#ffffff', 6);
  api.shake(Math.min(14, 3 + amount * 0.6));
  api.tone(140 + Math.random() * 40, 0.12, 'square', 0.25, 50); api.tone(900, 0.05, 'triangle', 0.08, 300);
  s.sparks.push({ x, y, t: 0, big: amount > 10 });
  if (Math.random() < 0.3) { d.say = api.pick(OUCH); d.sayT = 0.8; }
  if (d.hp <= 0) {
    d.state = 'ko'; d.t = 0; d.fire = null; d.blocking = 0; s.fireballs = []; s.koAt = api.elapsed; s.won = true;
    api.flash('rgba(255,255,255,0.7)', 0.5); api.shake(25); api.sfx('combo');
  }
}

// ------------------------------------------------------------ drawing
function drawDragon(api, g, d) {
  const S = d.size, x = d.x + d.kx, y = d.y, t = api.elapsed;
  const ko = d.state === 'ko', hurt = d.hurt > 0, charging = d.fire && d.fire.phase === 'charge';
  const angerHue = d.hp < DRAGON_HP * 0.33 ? 'rage' : '';
  const body = hurt ? '#ffffff' : angerHue ? '#8e24aa' : '#43a047';
  const dark = hurt ? '#eeeeee' : angerHue ? '#5e1b74' : '#2e7d32';
  const belly = hurt ? '#ffffff' : '#ffe082';
  g.save();
  g.translate(x, y);
  if (ko) { const k = Math.min(1, d.t / 0.8); g.translate(0, k * (api.h * 0.62 - y)); g.rotate(k * 0.45); g.scale(1, 1 - k * 0.15); }
  // tail
  g.strokeStyle = dark; g.lineWidth = S * 0.16; g.lineCap = 'round';
  g.beginPath(); g.moveTo(S * 0.3, S * 0.7);
  g.quadraticCurveTo(S * 1.1, S * (0.9 + Math.sin(t * 2) * 0.15), S * 1.25, S * (0.35 + Math.sin(t * 2.5) * 0.2)); g.stroke();
  g.fillStyle = '#ff7043'; g.beginPath(); const tx = S * 1.25, ty = S * (0.35 + Math.sin(t * 2.5) * 0.2);
  g.moveTo(tx, ty - S * 0.15); g.lineTo(tx + S * 0.15, ty); g.lineTo(tx, ty + S * 0.12); g.lineTo(tx - S * 0.1, ty); g.fill();
  // wings (flap; wrap in front when blocking)
  const flap = d.blocking ? 0 : Math.sin(t * (d.air ? 9 : 4)) * 0.35;
  if (!d.blocking) for (const side of [-1, 1]) {
    g.save(); g.scale(side, 1); g.rotate(-flap);
    g.fillStyle = dark;
    g.beginPath(); g.moveTo(S * 0.35, -S * 0.2);
    g.lineTo(S * 1.35, -S * 0.95); g.lineTo(S * 1.25, -S * 0.25); g.lineTo(S * 1.05, -S * 0.5);
    g.lineTo(S * 0.95, 0); g.lineTo(S * 0.75, -S * 0.2); g.lineTo(S * 0.55, S * 0.25); g.closePath(); g.fill();
    g.strokeStyle = body; g.lineWidth = S * 0.04;
    g.beginPath(); g.moveTo(S * 0.35, -S * 0.2); g.lineTo(S * 1.35, -S * 0.95); g.stroke();
    g.restore();
  }
  // legs
  g.fillStyle = dark;
  for (const side of [-1, 1]) {
    g.beginPath(); g.ellipse(side * S * 0.35, S * 0.85, S * 0.2, S * 0.28, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fafafa'; for (let c = -1; c <= 1; c++) { g.beginPath(); g.moveTo(side * S * 0.35 + c * S * 0.08, S * 1.08); g.lineTo(side * S * 0.35 + c * S * 0.08 + S * 0.03, S * 1.18); g.lineTo(side * S * 0.35 + c * S * 0.08 - S * 0.03, S * 1.1); g.fill(); }
    g.fillStyle = dark;
  }
  // body + belly plates
  g.fillStyle = body; g.beginPath(); g.ellipse(0, S * 0.25, S * 0.62, S * 0.72, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = belly; g.beginPath(); g.ellipse(0, S * 0.35, S * 0.38, S * 0.55, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(160,110,0,0.35)'; g.lineWidth = S * 0.025;
  for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-S * 0.3, S * (0.05 + i * 0.22)); g.quadraticCurveTo(0, S * (0.12 + i * 0.22), S * 0.3, S * (0.05 + i * 0.22)); g.stroke(); }
  // arms with claws (raised when angry/charging)
  for (const side of [-1, 1]) {
    const up = charging ? -0.6 : Math.sin(t * 3 + side) * 0.15;
    g.strokeStyle = body; g.lineWidth = S * 0.15;
    g.beginPath(); g.moveTo(side * S * 0.5, S * 0.05); g.quadraticCurveTo(side * S * 0.85, S * (0.25 + up * 0.3), side * S * 0.75, S * (0.45 + up * 0.5)); g.stroke();
    g.fillStyle = '#fafafa';
    for (let c = -1; c <= 1; c++) { const cx = side * S * 0.75 + c * S * 0.05, cy = S * (0.45 + up * 0.5); g.beginPath(); g.moveTo(cx - S * 0.025, cy); g.lineTo(cx, cy + S * 0.1); g.lineTo(cx + S * 0.025, cy); g.fill(); }
  }
  // neck + head
  g.fillStyle = body; g.beginPath(); g.ellipse(0, -S * 0.35, S * 0.25, S * 0.3, 0, 0, Math.PI * 2); g.fill();
  const hy = -S * 0.62;
  // horns
  g.fillStyle = '#fff8e1';
  for (const side of [-1, 1]) { g.beginPath(); g.moveTo(side * S * 0.18, hy - S * 0.22); g.quadraticCurveTo(side * S * 0.42, hy - S * 0.55, side * S * 0.5, hy - S * 0.6); g.lineTo(side * S * 0.3, hy - S * 0.15); g.fill(); }
  g.fillStyle = body; g.beginPath(); g.ellipse(0, hy, S * 0.38, S * 0.32, 0, 0, Math.PI * 2); g.fill();
  // snout + nostrils (smoke)
  g.fillStyle = dark; g.beginPath(); g.ellipse(0, hy + S * 0.15, S * 0.26, S * 0.17, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#1b1b1b'; for (const side of [-1, 1]) { g.beginPath(); g.arc(side * S * 0.08, hy + S * 0.1, S * 0.025, 0, Math.PI * 2); g.fill(); }
  // mouth
  if (charging || d.state === 'laugh') {
    const glow = charging ? 0.5 + 0.5 * Math.sin(t * 30) : 0;
    g.fillStyle = charging ? `rgb(255,${120 + glow * 100},0)` : '#4a0e0e';
    g.beginPath(); g.ellipse(0, hy + S * 0.24, S * 0.15, S * 0.09, 0, 0, Math.PI * 2); g.fill();
  } else {
    g.strokeStyle = '#1b1b1b'; g.lineWidth = S * 0.025;
    g.beginPath(); g.moveTo(-S * 0.16, hy + S * 0.24); g.lineTo(S * 0.16, hy + S * 0.24); g.stroke();
    g.fillStyle = '#fff'; for (const side of [-1, 1]) { g.beginPath(); g.moveTo(side * S * 0.1, hy + S * 0.24); g.lineTo(side * S * 0.07, hy + S * 0.31); g.lineTo(side * S * 0.04, hy + S * 0.24); g.fill(); }
  }
  // eyes
  for (const side of [-1, 1]) {
    const ex = side * S * 0.16, ey = hy - S * 0.08;
    if (ko) {
      g.strokeStyle = '#1b1b1b'; g.lineWidth = S * 0.02; g.beginPath();
      for (let a = 0; a < 12; a += 0.4) { const rr = a * S * 0.006; g.lineTo(ex + Math.cos(a + t * 8) * rr, ey + Math.sin(a + t * 8) * rr); }
      g.stroke();
    } else if (hurt) {
      g.strokeStyle = '#1b1b1b'; g.lineWidth = S * 0.03;
      g.beginPath(); g.moveTo(ex - S * 0.06, ey - S * 0.04); g.lineTo(ex + S * 0.06, ey + S * 0.04); g.moveTo(ex + S * 0.06, ey - S * 0.04); g.lineTo(ex - S * 0.06, ey + S * 0.04); g.stroke();
    } else {
      g.fillStyle = '#fff59d'; g.beginPath(); g.ellipse(ex, ey, S * 0.08, S * 0.065, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#1b1b1b'; g.beginPath(); g.ellipse(ex, ey, S * 0.025, S * 0.055, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#1b1b1b'; g.lineWidth = S * 0.035;     // angry brows
      g.beginPath(); g.moveTo(ex - side * S * 0.1, ey - S * 0.12); g.lineTo(ex + side * S * 0.08, ey - S * 0.05); g.stroke();
    }
  }
  // blocking: wings wrapped in front
  if (d.blocking) {
    g.fillStyle = dark; g.globalAlpha = 0.95;
    for (const side of [-1, 1]) { g.beginPath(); g.ellipse(side * S * 0.28, S * 0.25, S * 0.42, S * 0.78, side * 0.15, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = 1; g.strokeStyle = body; g.lineWidth = S * 0.03;
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * S * 0.14, -S * 0.4); g.lineTo(i * S * 0.2, S * 0.95); g.stroke(); }
  }
  g.restore();
  if (ko) {
    g.font = api.emojiFont(S * 0.25); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) { const a = t * 4 + i * 1.57; g.fillText('⭐', x + Math.cos(a) * S * 0.6, y - S * 0.2 + Math.sin(a) * S * 0.18 + Math.min(1, d.t / 0.8) * (api.h * 0.62 - y)); }
  }
  if (d.say && d.sayT > 0) {
    g.font = api.font(api.h * 0.04, 900); g.textAlign = 'center'; g.textBaseline = 'middle';
    const bx = x + S * 0.9, by = y - S * 1.25, w = g.measureText(d.say).width + api.h * 0.04;
    g.fillStyle = '#fff'; api.roundRect(g, bx - w / 2, by - api.h * 0.035, w, api.h * 0.07, api.h * 0.03); g.fill();
    g.fillStyle = '#b71c1c'; g.fillText(d.say, bx, by);
  }
}

function drawGlove(api, g, h, col, punching) {
  const H = api.h, r = H * (punching ? 0.05 : 0.04);
  g.save(); g.translate(h.x, h.y);
  g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, r, r * 1.1, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(-r * 0.3, -r * 0.35, r * 0.35, r * 0.25, -0.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fafafa'; g.fillRect(-r * 0.75, r * 0.8, r * 1.5, r * 0.45);
  g.restore();
}

function drawScene(api, g) {
  const W = api.w, H = api.h;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1a0b2e'); sky.addColorStop(0.55, '#7b2d26'); sky.addColorStop(1, '#2b1a12');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  // volcano + mountains
  g.fillStyle = '#2d1b2e';
  g.beginPath(); g.moveTo(0, H * 0.75); g.lineTo(W * 0.15, H * 0.45); g.lineTo(W * 0.3, H * 0.75); g.lineTo(W * 0.62, H * 0.75);
  g.lineTo(W * 0.78, H * 0.38); g.lineTo(W * 0.84, H * 0.38); g.lineTo(W, H * 0.7); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  g.fillStyle = '#ff6d00'; g.beginPath(); g.moveTo(W * 0.78, H * 0.38); g.lineTo(W * 0.84, H * 0.38); g.lineTo(W * 0.85, H * 0.5); g.lineTo(W * 0.8, H * 0.47); g.fill();
  // castle silhouette
  g.fillStyle = '#140c14';
  const cx = W * 0.05, cy = H * 0.78;
  g.fillRect(cx, cy - H * 0.2, W * 0.12, H * 0.2);
  for (let i = 0; i < 4; i++) g.fillRect(cx + i * W * 0.035, cy - H * 0.23, W * 0.018, H * 0.03);
  // ground
  g.fillStyle = '#3e2723'; g.fillRect(0, H * 0.78, W, H * 0.22);
  g.fillStyle = 'rgba(255,111,0,0.15)'; g.fillRect(0, H * 0.78, W, H * 0.01);
}

Arcade.register({
  id: 'dragon-brawl',
  hidden: true,                 // grown-up mode only
  levels: LEVELS.map((l) => l.name),
  music: 'battle',
  title: 'Dragon Brawl',
  emoji: '🐉',
  blurb: 'Grown-up mode: punch and kick the dragon before time runs out! 4 levels.',
  howTo: 'Punch hard and fast. Kick when he lands. Step aside or duck to dodge fireballs. Beat him before time runs out!',
  calibrate: true,
  showHands: false,
  showScore: false,

  setup(api) {
    L = LEVELS[api.level] || LEVELS[0];
    DRAGON_HP = L.hp; TIME_LIMIT = L.time; HEARTS = L.hearts; PUNCH_SPEED = L.punch;
    Object.assign(api.state, {
      dragon: {
        x: api.w / 2, y: api.h * 0.42, kx: 0, size: api.h * 0.2, hp: DRAGON_HP,
        tx: api.w / 2, moveIn: 1.5, air: false, airIn: 6, state: 'fight', t: 0,
        fireIn: 4 / L.fire, fire: null, hurt: 0, blocking: 0, blockIn: 12 / L.block, blockHits: 0, say: 'Come fight me!', sayT: 2,
      },
      fireballs: [], sparks: [], cool: {}, hearts: HEARTS, combo: 0, comboT: 0, bestCombo: 0,
      dealt: 0, punches: 0, kicks: 0, dodges: 0, won: false, lost: false, endT: 0, koAt: 0,
    });
  },

  update(api, body, dt) {
    const s = api.state, d = s.dragon, W = api.w, H = api.h;
    const rage = d.hp < DRAGON_HP * 0.33 ? 2 : d.hp < DRAGON_HP * 0.66 ? 1 : 0;
    d.hurt = Math.max(0, d.hurt - dt); d.sayT -= dt; d.kx *= Math.pow(0.02, dt);
    s.comboT -= dt; if (s.comboT <= 0) s.combo = 0;

    // ---- the end: KO or defeat, short animation then results
    if (s.won || s.lost) {
      d.t += dt; s.endT += dt;
      if (s.endT > 2.6) api.end();
      return;
    }
    if (api.elapsed >= TIME_LIMIT || s.hearts <= 0) {
      s.lost = true; d.state = 'laugh'; d.fire = null; d.say = s.hearts <= 0 ? 'BWAHAHA! Too easy!' : "Time's up! I win!"; d.sayT = 3; api.sfx('bad');
      return;
    }

    // ---- movement: wander left/right, sometimes fly up (out of kick range)
    d.moveIn -= dt;
    if (d.moveIn <= 0) { d.moveIn = api.rand(1.2, 2.6) / (1 + rage * 0.3) / L.speed; d.tx = api.rand(W * 0.25, W * 0.75); }
    d.x += (d.tx - d.x) * Math.min(1, dt * (1.2 + rage * 0.6) * L.speed);
    d.airIn -= dt;
    if (d.airIn <= 0) { d.air = !d.air; d.airIn = d.air ? api.rand(3, 4.5) : api.rand(5, 8); if (!d.air) { d.say = 'Here I come!'; d.sayT = 1; } }
    const ty = d.air ? H * 0.26 : H * 0.44, tsize = d.air ? H * 0.17 : H * 0.22;
    d.y += (ty + Math.sin(api.elapsed * (d.air ? 4 : 2)) * H * (d.air ? 0.02 : 0.008) - d.y) * Math.min(1, dt * 3);
    d.size += (tsize - d.size) * Math.min(1, dt * 3);

    // ---- block with wings now and then
    if (d.blocking) { d.blocking -= dt; if (d.blocking <= 0) { d.blocking = 0; d.blockHits = 0; } }
    else { d.blockIn -= dt; if (d.blockIn <= 0 && !d.fire) { d.blocking = 1.8; d.blockIn = (api.rand(9, 14) - rage * 2) / L.block; d.say = 'Hah! Blocked!'; d.sayT = 1; } }

    // ---- fireballs: charge (telegraphed), then fly at the player
    const targets = api.bodies.filter((b) => b.present);
    d.fireIn -= dt;
    if (!d.fire && !d.blocking && d.fireIn <= 0 && targets.length) {
      const tb = api.pick(targets);
      const high = rage < L.lowFireFrom || Math.random() < 0.65;           // high = duck or step aside, low = jump or step aside
      d.fire = { phase: 'charge', t: 0, target: tb.index, tx: tb.shoulderMid.x, high };
      d.fireIn = (api.rand(3.2, 5) - rage * 0.9) / L.fire;
      api.tone(110, 0.8, 'sawtooth', 0.08, 220);
    }
    if (d.fire) {
      d.fire.t += dt;
      if (d.fire.phase === 'charge' && d.fire.t > (0.9 - rage * 0.15) / Math.sqrt(L.speed)) {
        const tb = api.bodies[d.fire.target];
        const tyy = d.fire.high ? (tb.shoulderMid ? tb.shoulderMid.y - T(api, tb) * 0.4 : H * 0.3) : (tb.hipMid ? tb.hipMid.y + T(api, tb) * 0.5 : H * 0.8);
        s.fireballs.push({ x0: d.x + d.kx, y0: d.y - d.size * 0.38, x: d.x, y: d.y, tx: d.fire.tx, ty: tyy, t: 0, dur: (0.75 - rage * 0.1) / Math.sqrt(L.speed), high: d.fire.high, target: d.fire.target, done: false });
        api.tone(200, 0.4, 'sawtooth', 0.15, 60);
        d.fire = null;
      }
    }
    for (const f of s.fireballs) {
      f.t += dt; const k = Math.min(1, f.t / f.dur);
      f.x = api.lerp(f.x0, f.tx, k); f.y = api.lerp(f.y0, f.ty, k) - Math.sin(k * Math.PI) * H * 0.05;
      if (k >= 1 && !f.done) {
        f.done = true;
        const tb = api.bodies[f.target], tt = T(api, tb);
        const away = tb.present && Math.abs(tb.shoulderMid.x - f.tx) > tt * 0.9;
        const dodged = !tb.present || away || (f.high ? tb.ducking : tb.jumping);
        if (dodged) { s.dodges++; api.floatText('DODGED!', f.tx, f.ty - H * 0.05, '#80d8ff'); api.tone(700, 0.08, 'triangle', 0.1, 1100); }
        else { s.hearts--; api.flash('rgba(255,60,0,0.45)', 0.4); api.shake(18); api.sfx('bad'); api.burst(f.tx, f.ty, '#ff6d00', 25); s.combo = 0; d.say = api.pick(TAUNTS); d.sayT = 1.2; }
      }
    }
    s.fireballs = s.fireballs.filter((f) => f.t < f.dur + 0.3);

    // ---- player attacks
    const B = boxes(api, d);
    const inBox = (px, py) => {
      if (Math.hypot(px - B.head.x, py - B.head.y) < B.head.r + H * 0.02) return 'head';
      if (Math.hypot(px - B.body.x, py - B.body.y) < B.body.r + H * 0.02) return 'body';
      return null;
    };
    for (const h of api.hands()) {
      const pb = api.bodies[h.player], key = 'h' + h.player + h.name, tt = T(api, pb);
      s.cool[key] = Math.max(0, (s.cool[key] || 0) - dt);
      const fast = pb.mode === 'mouse' ? h.speed > H * 1.2 : h.speed > PUNCH_SPEED * tt;
      if (!fast || s.cool[key] > 0) continue;
      // check a few points along the hand's path this frame
      let zone = null;
      for (let i = 0; i <= 3 && !zone; i++) zone = inBox(api.lerp(h.prevX, h.x, i / 3), api.lerp(h.prevY, h.y, i / 3));
      if (!zone) continue;
      s.cool[key] = HAND_COOLDOWN; s.punches++;
      const power = api.clamp(h.speed / tt / PUNCH_SPEED, 1, 2.2);
      damage(api, s, (zone === 'head' ? 7 : 5) * power, h.x, h.y, zone === 'head' ? 'CRIT!' : 'POW', zone === 'head' ? '#ff5252' : '#ffffff');
    }
    for (const pb of api.bodies) {
      if (!pb.present) continue;
      const tt = T(api, pb);
      for (const side of ['left', 'right']) {
        const key = 'k' + pb.index + side; s.cool[key] = Math.max(0, (s.cool[key] || 0) - dt);
        const knee = pb.vel[side + 'Knee'], ank = pb.vel[side + 'Ankle'], kp = pb.pts[side + 'Knee'];
        if (!knee || !kp || kp.vis < 0.4 || s.cool[key] > 0) continue;
        const rising = -knee.y > KICK_SPEED * tt * 0.8;
        const swing = ank && pb.pts[side + 'Ankle'].vis > 0.4 && ank.speed > KICK_SPEED * tt * 1.3;
        if (!rising && !swing) continue;
        s.cool[key] = KICK_COOLDOWN;
        if (d.air) { api.floatText('He\'s flying! Punch!', d.x, d.y + d.size, '#ffcc80'); continue; }
        s.kicks++;
        damage(api, s, 14, B.body.x + api.rand(-1, 1) * B.body.r * 0.4, B.body.y + B.body.r * 0.3, 'KICK!', '#ffab40');
      }
    }
    for (const sp of s.sparks) sp.t += dt;
    s.sparks = s.sparks.filter((sp) => sp.t < 0.3);
    api.score = s.dealt + (s.won ? Math.round((TIME_LIMIT - s.koAt) * 10) : 0);
  },

  draw(api, g) {
    const s = api.state, d = s.dragon, W = api.w, H = api.h;
    drawScene(api, g);
    // shadow under dragon
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(d.x + d.kx, H * 0.8, d.size * (d.air ? 0.6 : 0.9), H * 0.02, 0, 0, Math.PI * 2); g.fill();
    drawDragon(api, g, d);
    // fire charge warning on the target player
    if (d.fire && d.fire.phase === 'charge') {
      const tb = api.bodies[d.fire.target];
      if (tb.present) {
        const yy = d.fire.high ? tb.shoulderMid.y - T(api, tb) * 0.4 : tb.hipMid.y + T(api, tb) * 0.5;
        g.strokeStyle = `rgba(255,${Math.sin(api.elapsed * 25) > 0 ? 60 : 200},0,0.9)`; g.lineWidth = H * 0.01;
        g.beginPath(); g.arc(d.fire.tx, yy, H * 0.07, 0, Math.PI * 2); g.stroke();
        g.font = api.font(H * 0.045, 900); g.textAlign = 'center'; g.fillStyle = '#ffcc80';
        g.fillText(d.fire.high ? '🔥 DUCK or MOVE!' : '🔥 JUMP or MOVE!', d.fire.tx, yy - H * 0.1);
      }
    }
    for (const f of s.fireballs) {
      const k = Math.min(1, f.t / f.dur), r = H * (0.03 + k * 0.06);
      if (f.done) { g.globalAlpha = Math.max(0, 1 - (f.t - f.dur) / 0.3); }
      const grd = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      grd.addColorStop(0, '#fff59d'); grd.addColorStop(0.4, '#ff9800'); grd.addColorStop(1, 'rgba(213,0,0,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(f.x, f.y, r, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }
    for (const sp of s.sparks) {
      const k = sp.t / 0.3, R = H * (sp.big ? 0.09 : 0.06) * (0.5 + k);
      g.strokeStyle = `rgba(255,235,59,${1 - k})`; g.lineWidth = H * 0.008;
      g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.moveTo(sp.x + Math.cos(a) * R * 0.4, sp.y + Math.sin(a) * R * 0.4); g.lineTo(sp.x + Math.cos(a) * R, sp.y + Math.sin(a) * R); } g.stroke();
    }
    // boxing gloves on your hands
    for (const h of api.hands()) {
      const pb = api.bodies[h.player];
      drawGlove(api, g, h, h.player ? '#1e88e5' : '#e53935', h.speed > PUNCH_SPEED * T(api, pb));
    }
    // HUD: dragon health bar, hearts, combo
    const bw = W * 0.42, bx = (W - bw) / 2, by = H * 0.035, bh = H * 0.035;
    g.fillStyle = 'rgba(0,0,0,0.5)'; api.roundRect(g, bx - 4, by - 4, bw + 8, bh + 8, bh); g.fill();
    const frac = d.hp / DRAGON_HP;
    g.fillStyle = frac > 0.66 ? '#66bb6a' : frac > 0.33 ? '#ffa726' : '#ef5350';
    api.roundRect(g, bx, by, Math.max(bh, bw * frac), bh, bh / 2); g.fill();
    g.font = api.font(H * 0.028, 900); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    g.fillText(`GRUMBOLT  ${Math.ceil(d.hp)} / ${DRAGON_HP}`, W / 2, by + bh / 2);
    g.font = api.emojiFont(H * 0.045); g.textAlign = 'left';
    g.fillText('❤️'.repeat(Math.max(0, s.hearts)) + '🖤'.repeat(HEARTS - Math.max(0, s.hearts)), W * 0.03, H * 0.055);
    const left = Math.max(0, Math.ceil(TIME_LIMIT - (s.won ? s.koAt : api.elapsed)));
    g.font = api.font(H * 0.06, 900); g.textAlign = 'right'; g.fillStyle = left <= 10 ? '#ff5252' : '#fff';
    g.fillText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, W * 0.97, H * 0.055);
    g.textAlign = 'left';
    if (s.combo >= 3) { g.font = api.font(H * 0.05, 900); g.fillStyle = '#ffe66d'; g.fillText(`${s.combo} HIT COMBO`, W * 0.03, H * 0.13); }
    if (d.air && !s.won && !s.lost) { g.font = api.font(H * 0.03, 800); g.textAlign = 'center'; g.fillStyle = '#ffcc80'; g.fillText('He\'s flying, so punch! Kick when he lands.', W / 2, H * 0.11); }
    if (s.won || s.lost) {
      g.font = api.font(H * 0.16, 900); g.textAlign = 'center'; g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,0.6)';
      const txt = s.won ? 'K.O.!' : 'DEFEATED';
      g.strokeText(txt, W / 2, H * 0.5); g.fillStyle = s.won ? '#ffe66d' : '#ef5350'; g.fillText(txt, W / 2, H * 0.5);
    }
    g.textBaseline = 'alphabetic';
  },

  summary(api) {
    const s = api.state;
    if (s.won) return `${L.name}: Grumbolt knocked out in ${Math.round(s.koAt)}s! ${s.punches} punches, ${s.kicks} kicks, best combo ${s.bestCombo}.`;
    return `${L.name}: Grumbolt survived with ${Math.ceil(s.dragon.hp)} HP. ${s.punches} punches, ${s.kicks} kicks, ${s.dodges} dodges. Try again!`;
  },
});
})();
