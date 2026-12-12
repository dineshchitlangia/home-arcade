// Dodgeball — Robo Rex winds up and throws balls at you. A flashing ring shows where it's aimed:
//   at your HEAD → duck (or step aside)     at your SIDE → step or lean out of the way     at your FEET → jump
// ✨ Golden balls: CATCH them with your hands for bonus points (they never hurt). 1–2 players.
(() => {
const LEVELS = [
  { name: 'Easy',   flight: 1.45, windup: 1.0,  gap: 1.2, hearts: 5, doubles: 0 },
  { name: 'Medium', flight: 1.05, windup: 0.8,  gap: 0.8, hearts: 3, doubles: 0.12 },
  { name: 'Hard',   flight: 0.78, windup: 0.6,  gap: 0.5, hearts: 3, doubles: 0.3 },
];
const TARGET_TEXT = { head: '⬇ DUCK!', left: '⬅➡ MOVE!', right: '⬅➡ MOVE!', feet: '⬆ JUMP!', gold: '✨ CATCH IT!' };

function T(b, H) { return Math.max((b.baseline && b.baseline.torso) || b.torso || H * 0.2, 20); }
function aimPoint(api, b, zone) {
  const t = T(b, api.h), sh = b.shoulderMid, hip = b.hipMid || { x: sh.x, y: sh.y + t };
  if (zone === 'head') return { x: sh.x, y: sh.y - t * 0.55 };
  if (zone === 'left') return { x: sh.x - t * 0.35, y: sh.y + t * 0.35 };
  if (zone === 'right') return { x: sh.x + t * 0.35, y: sh.y + t * 0.35 };
  if (zone === 'feet') return { x: hip.x, y: hip.y + t * 1.6 };
  return { x: sh.x + api.rand(-1, 1) * t * 0.6, y: sh.y };                      // gold: chest height, easy to catch
}

function drawRobot(api, g, s) {
  const H = api.h, x = s.bot.x, y = api.h * 0.24, S = H * 0.065, w = s.bot;
  const wind = w.wind > 0 ? Math.min(1, 1 - w.wind / s.L.windup) : 0, threw = w.throwT > 0;
  g.save(); g.translate(x, y);
  if (w.dizzy > 0) g.rotate(Math.sin(api.elapsed * 12) * 0.1);
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(0, S * 2.3, S * 1.1, S * 0.2, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#546e7a'; g.fillRect(-S * 0.5, S * 1.2, S * 0.35, S * 1.0); g.fillRect(S * 0.15, S * 1.2, S * 0.35, S * 1.0);      // legs
  g.fillStyle = '#ff7043'; api.roundRect(g, -S * 0.8, -S * 0.1, S * 1.6, S * 1.4, S * 0.3); g.fill();                              // body
  g.fillStyle = '#ffccbc'; api.roundRect(g, -S * 0.4, S * 0.2, S * 0.8, S * 0.5, S * 0.12); g.fill();
  g.font = api.font(S * 0.35, 900); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#bf360c'; g.fillText('RR', 0, S * 0.46);
  // arms: the throwing arm swings back during the wind-up, forward on the throw
  g.strokeStyle = '#78909c'; g.lineWidth = S * 0.28; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-S * 0.8, S * 0.15); g.lineTo(-S * 1.25, S * 0.9); g.stroke();
  const aa = threw ? 0.9 : -1.9 * wind - 0.2;
  g.beginPath(); g.moveTo(S * 0.8, S * 0.15); g.lineTo(S * 0.8 + Math.cos(aa) * S * 0.9, S * 0.15 + Math.sin(aa) * S * 0.9); g.stroke();
  if (w.wind > 0) { const bx = S * 0.8 + Math.cos(aa) * S * 1.05, by = S * 0.15 + Math.sin(aa) * S * 1.05; g.fillStyle = w.next === 'gold' ? '#ffd54f' : '#e53935'; g.beginPath(); g.arc(bx, by, S * 0.3, 0, Math.PI * 2); g.fill(); }
  // head with a screen face
  g.fillStyle = '#90a4ae'; api.roundRect(g, -S * 0.65, -S * 1.15, S * 1.3, S * 1.0, S * 0.25); g.fill();
  g.fillStyle = '#263238'; api.roundRect(g, -S * 0.5, -S * 1.0, S * 1.0, S * 0.7, S * 0.15); g.fill();
  g.fillStyle = w.dizzy > 0 ? '#ffeb3b' : '#76ff03';
  if (w.dizzy > 0) { g.font = api.font(S * 0.35, 900); g.fillText('@ @', 0, -S * 0.65); }
  else if (wind > 0) { g.fillRect(-S * 0.32, -S * 0.75, S * 0.2, S * 0.08); g.fillRect(S * 0.12, -S * 0.75, S * 0.2, S * 0.08); }   // squinting
  else { g.beginPath(); g.arc(-S * 0.2, -S * 0.7, S * 0.09, 0, Math.PI * 2); g.arc(S * 0.2, -S * 0.7, S * 0.09, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = '#90a4ae'; g.lineWidth = S * 0.08; g.beginPath(); g.moveTo(0, -S * 1.15); g.lineTo(0, -S * 1.45); g.stroke();
  g.fillStyle = '#ff5252'; g.beginPath(); g.arc(0, -S * 1.5, S * 0.1, 0, Math.PI * 2); g.fill();
  g.restore();
}

Arcade.register({
  id: 'dodgeball',
  category: 'moving',
  title: 'Dodgeball',
  emoji: '🔴',
  blurb: 'Duck, jump and dodge Robo Rex\'s throws. Catch the golden balls!',
  howTo: 'Watch the ring: duck when it\'s on your head, jump when it\'s on your feet, step aside for your side. Catch golden balls!',
  levels: LEVELS.map((l) => l.name),
  duration: 60,
  music: 'sports',
  calibrate: true,
  showSkeleton: true,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    Object.assign(api.state, { L, hearts: L.hearts, dodges: 0, catches: 0, hits: 0, balls: [], bot: { x: api.w / 2, tx: api.w / 2, wind: 0, waitT: 1.2, throwT: 0, dizzy: 0, next: null }, over: 0, hurtT: 0 });
  },

  update(api, body, dt) {
    const s = api.state, L = s.L, W = api.w, H = api.h, bot = s.bot;
    s.hurtT = Math.max(0, s.hurtT - dt);
    if (s.over) { s.over += dt; if (s.over > 1.8) api.end(); return; }
    // Robo Rex shuffles side to side, winds up and throws
    bot.x += (bot.tx - bot.x) * Math.min(1, dt * 2);
    bot.throwT = Math.max(0, bot.throwT - dt); bot.dizzy = Math.max(0, bot.dizzy - dt);
    const targets = api.bodies.filter((b) => b.present && b.shoulderMid);
    if (bot.wind > 0) {
      bot.wind -= dt;
      if (bot.wind <= 0 && targets.length) {
        const tb = api.pick(targets), zones = [bot.next];
        if (bot.next !== 'gold' && Math.random() < L.doubles) zones.push(bot.next === 'head' ? 'feet' : 'head');
        for (const z of zones) {
          const aim = aimPoint(api, tb, z);
          s.balls.push({ zone: z, target: tb.index, x0: bot.x + H * 0.07, y0: H * 0.22, tx: aim.x, ty: aim.y, t: 0, dur: L.flight * (z === 'gold' ? 1.2 : 1), done: false });
        }
        bot.throwT = 0.3; bot.waitT = L.gap + L.flight; api.tone(300, 0.15, 'sawtooth', 0.08, 140);
      }
    } else if (bot.dizzy <= 0) {
      bot.waitT -= dt;
      if (bot.waitT <= 0 && targets.length) {
        bot.wind = L.windup; bot.tx = api.rand(W * 0.3, W * 0.7);
        bot.next = Math.random() < 0.1 ? 'gold' : api.pick(['head', 'head', 'left', 'right', 'feet', 'feet']);
      }
    }
    // balls fly toward their target, the ring follows the player while it's in the air
    for (const b of s.balls) {
      b.t += dt;
      const tb = api.bodies[b.target];
      if (!b.done && tb.present && b.t < b.dur * 0.55) { const a = aimPoint(api, tb, b.zone); if (b.zone !== 'left' && b.zone !== 'right') { b.tx += (a.x - b.tx) * Math.min(1, dt * 2); } b.ty += (a.y - b.ty) * Math.min(1, dt * 2); }
      if (b.done || b.t < b.dur) continue;
      b.done = true;
      const t = T(tb, H), sh = tb.shoulderMid || { x: W / 2, y: H / 2 };
      if (b.zone === 'gold') {
        const caught = api.hands().some((h) => Math.hypot(h.x - b.tx, h.y - b.ty) < H * 0.14);
        if (caught) { s.catches++; api.score += 3; api.floatText('CAUGHT! +3', b.tx, b.ty - H * 0.08, '#ffd54f'); api.sfx('combo'); api.burst(b.tx, b.ty, '#ffd54f', 25); bot.dizzy = 2; }
        else api.floatText('Missed the catch', b.tx, b.ty - H * 0.08, '#ffffff');
        continue;
      }
      let dodged;
      if (b.zone === 'head') dodged = tb.ducking || Math.abs(sh.x - b.tx) > t * 0.8;
      else if (b.zone === 'feet') dodged = tb.jumping || Math.abs(sh.x - b.tx) > t * 0.9;
      else dodged = Math.abs(sh.x - b.tx) > t * 0.75;
      if (dodged) { s.dodges++; api.score += 1; api.floatText('DODGED!', b.tx, b.ty - H * 0.08, '#76ff03'); api.tone(800, 0.08, 'triangle', 0.08, 1200); }
      else {
        s.hits++; s.hearts--; s.hurtT = 0.5; api.floatText('BONK!', b.tx, b.ty - H * 0.08, '#ff5252'); api.sfx('bad'); api.shake(12); api.burst(b.tx, b.ty, '#e53935', 20);
        if (s.hearts <= 0) s.over = 0.01;
      }
    }
    s.balls = s.balls.filter((b) => b.t < b.dur + 0.5);
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h;
    // school gym: wooden floor in perspective, walls, bleachers
    g.fillStyle = '#90caf9'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#bbdefb'; g.fillRect(0, H * 0.12, W, H * 0.33);
    g.fillStyle = '#5c6bc0'; for (let i = 0; i < 4; i++) g.fillRect(0, H * (0.15 + i * 0.06), W, H * 0.03);       // bleachers
    g.fillStyle = '#d7a86e'; g.beginPath(); g.moveTo(0, H); g.lineTo(W * 0.15, H * 0.45); g.lineTo(W * 0.85, H * 0.45); g.lineTo(W, H); g.fill();
    g.strokeStyle = 'rgba(120,70,20,0.25)'; g.lineWidth = 2;
    for (let i = 0; i <= 12; i++) { const x0 = W * 0.15 + (W * 0.7) * (i / 12), x1 = W * (i / 12); g.beginPath(); g.moveTo(x0, H * 0.45); g.lineTo(x1, H); g.stroke(); }
    g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.beginPath(); g.moveTo(W * 0.08, H * 0.62); g.lineTo(W * 0.92, H * 0.62); g.stroke();  // centre line
    drawRobot(api, g, s);
    // aim rings on the player while a throw is coming
    const bot = s.bot;
    const rings = s.balls.filter((b) => !b.done).map((b) => ({ x: b.tx, y: b.ty, zone: b.zone }));
    for (const r of rings) {
      const flash = Math.sin(api.elapsed * 20) > 0;
      g.strokeStyle = r.zone === 'gold' ? '#ffd54f' : flash ? '#ff1744' : '#ffffff'; g.lineWidth = H * 0.008;
      g.beginPath(); g.arc(r.x, r.y, H * 0.07, 0, Math.PI * 2); g.stroke();
      g.font = api.font(H * 0.05, 900); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = r.zone === 'gold' ? '#ffd54f' : '#ffffff';
      g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 6; g.strokeText(TARGET_TEXT[r.zone], r.x, r.y - H * 0.12); g.fillText(TARGET_TEXT[r.zone], r.x, r.y - H * 0.12);
    }
    if (bot.wind > 0 && bot.next) {
      g.font = api.font(H * 0.04, 900); g.textAlign = 'center'; g.fillStyle = bot.next === 'gold' ? '#ffd54f' : '#ffffff';
      g.fillText(bot.next === 'gold' ? '✨ Golden ball!' : 'Get ready…', bot.x, H * 0.06);
    }
    // balls: grow as they come toward you
    for (const b of s.balls) {
      const k = Math.min(1, b.t / b.dur);
      if (b.done) continue;
      const x = api.lerp(b.x0, b.tx, k), y = api.lerp(b.y0, b.ty, k) - Math.sin(k * Math.PI) * H * 0.08, r = H * (0.02 + k * k * 0.07);
      g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(x, api.lerp(H * 0.48, H * 0.95, k), r, r * 0.3, 0, 0, Math.PI * 2); g.fill();
      const grd = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      grd.addColorStop(0, b.zone === 'gold' ? '#fff8e1' : '#ff8a80'); grd.addColorStop(1, b.zone === 'gold' ? '#ffb300' : '#c62828');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r * 0.95, -0.6 + b.t * 8, 1.2 + b.t * 8); g.stroke();
    }
    if (s.hurtT > 0) { g.fillStyle = `rgba(255,23,68,${s.hurtT * 0.5})`; g.fillRect(0, 0, W, H); }
    // HUD
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = api.font(H * 0.045, 900); g.fillStyle = '#0d47a1';
    g.fillText(`💨 ${s.dodges}  ✨ ${s.catches}`, W * 0.03, H * 0.05);
    g.textAlign = 'right'; g.font = api.emojiFont(H * 0.04); g.fillText('❤️'.repeat(Math.max(0, s.hearts)), W * 0.85, H * 0.05);
    if (s.over) { g.textAlign = 'center'; g.font = api.font(H * 0.1, 900); g.fillStyle = '#c62828'; g.fillText('OUT!', W / 2, H * 0.5); }
    g.textBaseline = 'alphabetic';
  },

  summary(api) { const s = api.state; return `${s.L.name} · ${s.dodges} dodges · ${s.catches} catches · hit ${s.hits} times`; },
});
})();
