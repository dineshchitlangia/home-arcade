// Cardio Blast — targets appear around your body on the beat. Punch them, knee them, squat and jump on cue.
(() => {
const BPM = 112;
// Hand target spots, in units of torso length relative to your shoulders (so it fits kids and adults)
const HAND_SLOTS = [[-1.45, -0.25], [1.45, -0.25], [-1.05, -1.15], [1.05, -1.15], [0, -1.5], [-1.5, 0.55], [1.5, 0.55], [-0.6, -1.4], [0.6, -1.4], [-1.25, 0.2], [1.25, 0.2]];

function spawn(api, body, diff) {
  const s = api.state, bl = body.baseline || {};
  const T = bl.torso || body.torso || api.h * 0.2;
  const sx = body.shoulderMid.x, sy = bl.shoulderY ?? body.shoulderMid.y, hy = bl.hipY ?? body.hipMid.y;
  const r = Math.max(30, T * 0.3);
  const life = api.lerp(2.2, 1.4, diff);
  const roll = Math.random();
  const bannerLive = s.targets.some((t) => t.state === 'live' && (t.kind === 'squat' || t.kind === 'jump'));
  if (api.elapsed > 12 && roll < 0.12 && !bannerLive) { s.targets.push({ kind: 'squat', x: api.w / 2, y: api.h * 0.2, r, age: 0, life: 1.8, state: 'live', fade: 0, color: '#b388ff' }); return; }
  if (api.elapsed > 12 && roll < 0.22 && !bannerLive) { s.targets.push({ kind: 'jump', x: api.w / 2, y: api.h * 0.2, r, age: 0, life: 1.6, state: 'live', fade: 0, color: '#ff9f1c' }); return; }
  const hipsVisible = body.pts.leftHip && (body.pts.leftHip.vis + body.pts.rightHip.vis) / 2 > 0.5;
  if (roll < 0.42 && hipsVisible) {
    const side = Math.random() < 0.5 ? -1 : 1;
    s.targets.push({ kind: 'knee', x: sx + side * 0.35 * T, y: Math.min(api.h - r, hy + 0.1 * T), r: r * 1.1, age: 0, life, state: 'live', fade: 0, color: '#7CFF8A' });
    return;
  }
  let i; do { i = Math.floor(Math.random() * HAND_SLOTS.length); } while (i === s.lastSlot);
  s.lastSlot = i;
  const [dx, dy] = HAND_SLOTS[i];
  s.targets.push({
    kind: 'hand', x: api.clamp(sx + dx * T, r, api.w - r), y: api.clamp(sy + dy * T, r + api.h * 0.1, api.h - r),
    r, age: 0, life, state: 'live', fade: 0, color: dx < 0 ? '#ff69b4' : dx > 0 ? '#00dcff' : '#ffe66d',
  });
}

Arcade.register({
  id: 'cardio',
  music: 'workout',
  title: 'Cardio Blast',
  emoji: '🔥',
  blurb: 'Punch targets, raise knees, squat and jump on the beat.',
  howTo: 'Touch circles with either hand. Green circles = lift a knee into them. Follow SQUAT / JUMP banners. Keep the combo going!',
  duration: 90,
  calibrate: true,

  setup(api) {
    const s = api.state;
    s.targets = []; s.beat = 60 / BPM; s.beatT = 0; s.beatN = 0; s.combo = 0; s.bestCombo = 0; s.moves = 0; s.lastSlot = -1; s.pulse = 0;
  },

  update(api, body, dt) {
    const s = api.state;
    const diff = Math.min(1, api.elapsed / 60);
    s.beatT += dt;
    if (s.beatT >= s.beat) {
      s.beatT -= s.beat; s.beatN++; s.pulse = 1; if (!api.musicOn) api.sfx('beat');
      const every = diff < 0.3 ? 2 : 1;
      if (s.beatN % every === 0 && body.present) spawn(api, body, diff);
    }
    s.pulse = Math.max(0, s.pulse - dt * 4);
    s.coachT = Math.max(0, (s.coachT || 0) - dt);

    for (const tg of s.targets) {
      if (tg.state !== 'live') { tg.fade += dt; continue; }
      tg.age += dt;
      let hit = false;
      if (tg.kind === 'hand') hit = api.hands().some((h) => api.dist(h, tg) < tg.r * 1.15);
      else if (tg.kind === 'knee') hit = ['leftKnee', 'rightKnee'].some((k) => body.pts[k] && api.dist(body.pts[k], tg) < tg.r * 1.3);
      else if (tg.kind === 'squat') hit = body.ducking;
      else if (tg.kind === 'jump') hit = body.jumping;
      if (hit) {
        tg.state = 'hit'; s.combo++; s.moves++;
        const mult = 1 + Math.floor(s.combo / 5);
        api.addScore(10 * mult, tg.x, tg.y, '#7CFF8A'); api.sfx('hit'); api.burst(tg.x, tg.y, tg.color, 16);
        if (s.combo % 10 === 0) { api.floatText(`🔥 Combo ${s.combo}`, api.w / 2, api.h * 0.3, '#ffe66d'); api.sfx('combo'); }
        if (s.combo % 5 === 0) { s.coachSay = api.pick(['Great job!', 'Super!', 'Keep going!', 'Wow!', 'You rock!']); s.coachT = 1.4; }
      } else if (tg.age > tg.life) { tg.state = 'miss'; s.combo = 0; s.coachSay = 'You can do it!'; s.coachT = 1.1; }
    }
    s.targets = s.targets.filter((t) => t.state === 'live' || t.fade < 0.35);
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    api.status = `Moves ${s.moves} · x${1 + Math.floor(s.combo / 5)}`;
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h;
    if (s.pulse > 0) { // beat glow around the edges
      g.save(); g.strokeStyle = `rgba(255,80,160,${0.5 * s.pulse})`; g.lineWidth = 30 * s.pulse; g.strokeRect(0, 0, W, H); g.restore();
    }
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const tg of s.targets) {
      const fadeA = tg.state === 'live' ? 1 : Math.max(0, 1 - tg.fade / 0.35);
      if (tg.kind === 'squat' || tg.kind === 'jump') {
        g.globalAlpha = fadeA;
        const bw = W * 0.5, bh = H * 0.13, x = W / 2 - bw / 2, y = H * 0.14;
        g.fillStyle = tg.state === 'hit' ? 'rgba(124,255,138,0.85)' : tg.state === 'miss' ? 'rgba(255,77,77,0.8)' : 'rgba(0,0,0,0.55)';
        api.roundRect(g, x, y, bw, bh, 20); g.fill();
        g.lineWidth = 4; g.strokeStyle = tg.color; g.stroke();
        g.fillStyle = tg.color; g.fillRect(x, y + bh - 8, bw * Math.max(0, 1 - tg.age / tg.life), 8);
        g.font = api.font(bh * 0.55, 900); g.fillStyle = '#fff';
        g.fillText(tg.kind === 'squat' ? 'SQUAT! ⬇' : 'JUMP! ⬆', W / 2, y + bh / 2);
        continue;
      }
      const scale = tg.state === 'hit' ? 1 + tg.fade * 2 : 1;
      g.globalAlpha = fadeA * 0.85;
      g.fillStyle = tg.state === 'miss' ? 'rgba(255,77,77,0.35)' : tg.color + '55';
      g.beginPath(); g.arc(tg.x, tg.y, tg.r * scale, 0, Math.PI * 2); g.fill();
      g.lineWidth = 5; g.strokeStyle = tg.color; g.stroke();
      if (tg.state === 'live') { // timer ring
        g.lineWidth = 8; g.strokeStyle = '#fff';
        g.beginPath(); g.arc(tg.x, tg.y, tg.r * 1.18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - tg.age / tg.life)); g.stroke();
      }
      g.globalAlpha = fadeA; g.font = api.emojiFont(tg.r * 0.9);
      g.fillText(tg.kind === 'knee' ? '🦵' : '👊', tg.x, tg.y + 2);
    }
    g.restore(); g.globalAlpha = 1;
    // Coach Bunny bounces to the beat
    const cx = W * 0.9, cy = H * 0.9 - s.pulse * H * 0.03;
    g.save(); g.font = api.emojiFont(H * 0.16); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('🐰', cx, cy + H * 0.08);
    g.font = api.font(H * 0.022, 800); g.fillStyle = '#fff'; g.fillText('Coach Bunny', cx, H * 0.99);
    if (s.coachT > 0) {
      g.font = api.font(H * 0.035, 900); const tw = g.measureText(s.coachSay).width + 30;
      g.fillStyle = '#fff'; api.roundRect(g, cx - tw + 20, cy - H * 0.22, tw, H * 0.06, 14); g.fill();
      g.fillStyle = '#e63946'; g.textBaseline = 'middle'; g.fillText(s.coachSay, cx - tw / 2 + 20, cy - H * 0.19);
    }
    g.restore();
  },

  summary(api) { return `${api.state.moves} moves · best combo ${api.state.bestCombo}`; },
});
})();
