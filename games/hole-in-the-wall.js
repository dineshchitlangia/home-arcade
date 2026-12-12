// Hole in the Wall — a wall with a body-shaped hole slides toward you. Strike the same pose before it arrives!
// Poses: 🙌 arms up · ✈️ T-pose (arms out) · ☝️ one arm up (left or right) · 🦵 squat · ↖️↗️ lean left / right.
// The hole is sized to YOUR body and lines up with your stick figure as the wall arrives. Miss and you get SPLAT!
(() => {
const LEVELS = [
  { name: 'Easy',   approach: 5.5, gap: 1.6, hearts: 5, poses: ['armsUp', 'tPose', 'leftUp', 'rightUp', 'squat'] },
  { name: 'Medium', approach: 4.2, gap: 1.2, hearts: 3, poses: ['armsUp', 'tPose', 'leftUp', 'rightUp', 'squat', 'leanL', 'leanR'] },
  { name: 'Hard',   approach: 3.2, gap: 0.9, hearts: 3, poses: ['armsUp', 'tPose', 'leftUp', 'rightUp', 'squat', 'leanL', 'leanR'] },
];
const POSE_NAME = { armsUp: '🙌 Arms up!', tPose: '✈️ Arms out!', leftUp: '☝️ This arm up!', rightUp: '☝️ This arm up!', squat: '🦵 Squat!', leanL: '↖️ Lean!', leanR: '↗️ Lean!' };
const WALL_COLS = ['#ef5350', '#ab47bc', '#29b6f6', '#66bb6a', '#ffa726', '#ec407a'];

// stick-figure shape of each pose, in torso units, origin at the hips, y down. [L] = screen-left side.
function poseShape(id) {
  const down = { lE: [-0.55, -0.45], lH: [-0.6, 0.05], rE: [0.55, -0.45], rH: [0.6, 0.05] };
  const up = { lE: [-0.5, -1.7], lH: [-0.45, -2.4], rE: [0.5, -1.7], rH: [0.45, -2.4] };
  const out = { lE: [-1.0, -1.0], lH: [-1.75, -1.0], rE: [1.0, -1.0], rH: [1.75, -1.0] };
  const base = { hip: [0, 0], sh: [0, -1], head: [0, -1.5], lK: [-0.25, 0.9], lF: [-0.3, 1.8], rK: [0.25, 0.9], rF: [0.3, 1.8] };
  let f;
  if (id === 'armsUp') f = { ...base, ...up };
  else if (id === 'tPose') f = { ...base, ...out };
  else if (id === 'leftUp') f = { ...base, ...down, lE: up.lE, lH: up.lH };
  else if (id === 'rightUp') f = { ...base, ...down, rE: up.rE, rH: up.rH };
  else if (id === 'squat') f = { hip: [0, 0.65], sh: [0, -0.3], head: [0, -0.8], lE: [-0.6, -0.1], lH: [-0.9, 0.2], rE: [0.6, -0.1], rH: [0.9, 0.2], lK: [-0.6, 1.05], lF: [-0.35, 1.8], rK: [0.6, 1.05], rF: [0.35, 1.8] };
  else {                                       // lean: tilt the upper body around the hips
    const a = id === 'leanL' ? -0.45 : 0.45, rot = ([x, y]) => (y < 0 ? [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] : [x, y]);
    f = { ...base, ...down };
    for (const k of ['sh', 'head', 'lE', 'lH', 'rE', 'rH']) f[k] = rot(f[k]);
  }
  return f;
}

// does the body match the pose right now?
function matches(api, b, id) {
  if (!b.present || !b.shoulderMid) return false;
  const T = Math.max((b.baseline && b.baseline.torso) || b.torso, 20), sh = b.shoulderMid, hip = b.hipMid || { x: sh.x, y: sh.y + T };
  const nose = b.pts.nose || { y: sh.y - T * 0.5 }, L = b.pts.leftHand, R = b.pts.rightHand;
  if (id === 'squat') return !!b.ducking;
  if (id === 'leanL' || id === 'leanR') { const lean = (sh.x - hip.x) / T; return id === 'leanL' ? lean < -0.28 : lean > 0.28; }
  if (!L || !R || L.vis < 0.4 || R.vis < 0.4) return false;
  const [a, c] = L.x < R.x ? [L, R] : [R, L];                         // a = screen-left hand
  if (id === 'armsUp') return a.y < nose.y && c.y < nose.y;
  if (id === 'tPose') return Math.abs(a.y - sh.y) < 0.6 * T && Math.abs(c.y - sh.y) < 0.6 * T && sh.x - a.x > 0.95 * T && c.x - sh.x > 0.95 * T;
  if (id === 'leftUp') return a.y < nose.y && c.y > sh.y + 0.1 * T;
  if (id === 'rightUp') return c.y < nose.y && a.y > sh.y + 0.1 * T;
  return false;
}

function drawFigure(g, f, cx, cy, T, width, col) {
  const P = ([x, y]) => [cx + x * T, cy + y * T];
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
  const line = (...ks) => { g.beginPath(); g.moveTo(...P(f[ks[0]])); for (const k of ks.slice(1)) g.lineTo(...P(f[k])); g.stroke(); };
  line('lF', 'lK', 'hip', 'rK', 'rF'); line('hip', 'sh');
  line('lH', 'lE', 'sh', 'rE', 'rH');
  g.beginPath(); g.arc(...P(f.head), T * 0.42, 0, Math.PI * 2); g.fill();
  // fill the body so it reads as one silhouette
  g.beginPath(); g.moveTo(...P([f.sh[0] - 0.45, f.sh[1]])); g.lineTo(...P([f.sh[0] + 0.45, f.sh[1]])); g.lineTo(...P([f.hip[0] + 0.35, f.hip[1]])); g.lineTo(...P([f.hip[0] - 0.35, f.hip[1]])); g.closePath(); g.fill();
}

Arcade.register({
  id: 'hole-in-the-wall',
  category: 'moving',
  title: 'Hole in the Wall',
  emoji: '🕳️',
  blurb: 'Match the shape in the wall before it hits you!',
  howTo: 'A wall is coming! Make the same shape as the hole: arms up, arms out, one arm up, squat or lean.',
  levels: LEVELS.map((l) => l.name),
  music: 'arcade',
  calibrate: true,
  showSkeleton: true,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    Object.assign(api.state, { L, hearts: L.hearts, passed: 0, wall: null, nextIn: 1.2, lastPose: '', matchT: -9, over: 0, splat: 0, streak: 0, speed: 1 });
  },

  update(api, body, dt) {
    const s = api.state, L = s.L;
    s.splat = Math.max(0, s.splat - dt);
    if (s.over) { s.over += dt; if (s.over > 2) api.end(); return; }
    if (!s.wall) {
      s.nextIn -= dt;
      if (s.nextIn <= 0) {
        let pose; do pose = api.pick(L.poses); while (pose === s.lastPose);
        s.lastPose = pose;
        s.wall = { pose, t: 0, dur: L.approach / s.speed, col: api.pick(WALL_COLS), result: null };
        api.tone(200, 0.3, 'sawtooth', 0.06, 260);
      }
      return;
    }
    const w = s.wall;
    w.t += dt;
    const ok = matches(api, body, w.pose) || s.autoPass;            // autoPass: used by automated tests only
    if (ok) s.matchT = api.elapsed;
    w.ok = ok;
    if (!w.result && w.t >= w.dur) {
      if (api.elapsed - s.matchT < 0.3) {
        w.result = 'pass'; s.passed++; s.streak++;
        const pts = 100 + Math.min(s.streak, 10) * 20; api.score += pts;
        api.floatText(`THROUGH! +${pts}`, api.w / 2, api.h * 0.3, '#76ff03'); api.sfx('combo'); api.burst(api.w / 2, api.h * 0.5, '#76ff03', 20);
        if (s.passed % 4 === 0) { s.speed = Math.min(1.8, s.speed + 0.1); api.floatText('Faster!', api.w / 2, api.h * 0.22, '#ffe66d'); }
      } else {
        w.result = 'fail'; s.hearts--; s.streak = 0; s.splat = 0.8;
        api.sfx('bad'); api.shake(18); api.floatText('SPLAT!', api.w / 2, api.h * 0.35, '#ff5252');
        if (s.hearts <= 0) s.over = 0.01;
      }
    }
    if (w.t >= w.dur + 0.6) { s.wall = null; s.nextIn = L.gap / s.speed; }
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h, body = api.body;
    // a bright TV-studio corridor
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#4fc3f7'); bg.addColorStop(1, '#e1f5fe');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const vx = W / 2, vy = H * 0.3;
    g.fillStyle = '#ffe082'; g.beginPath(); g.moveTo(0, H); g.lineTo(vx - W * 0.05, vy); g.lineTo(vx + W * 0.05, vy); g.lineTo(W, H); g.fill();      // floor
    g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 2;
    for (let i = 1; i < 8; i++) { const k = Math.pow(i / 8, 1.8), y = vy + (H - vy) * k; g.beginPath(); g.moveTo(vx - (W * 0.05 + (W / 2) * k), y); g.lineTo(vx + (W * 0.05 + (W / 2) * k), y); g.stroke(); }

    // where the player is: the hole lines up with them at the moment of impact
    const T = Math.max((body.baseline && body.baseline.torso) || body.torso || H * 0.2, H * 0.08);
    const px = body.present && body.hipMid ? body.hipMid.x : W / 2, py = body.present && body.hipMid ? body.hipMid.y : H * 0.7;
    const w = s.wall;
    if (w && !(w.result === 'pass' && w.t > w.dur + 0.15)) {
      const k = Math.min(1, w.t / w.dur), e = k * k;                              // ease-in: feels like it speeds up toward you
      const sc = 0.12 + e * 0.88, ww = W * 1.02 * sc, wh = H * 1.02 * sc;
      const cx = api.lerp(vx, px, e), cy = api.lerp(vy + H * 0.08, py, e);
      const wx = cx - ww / 2, wy = api.lerp(vy - wh * 0.4, cy - wh * 0.62, e);
      g.save();
      if (w.result === 'fail') { g.globalAlpha = Math.max(0, 1 - (w.t - w.dur) * 2); }
      g.fillStyle = w.col; g.fillRect(wx, wy, ww, wh);
      g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = Math.max(1, 3 * sc);          // bricks
      const bh = wh / 12; for (let r = 0; r < 12; r++) { g.beginPath(); g.moveTo(wx, wy + r * bh); g.lineTo(wx + ww, wy + r * bh); g.stroke(); for (let c = 0; c < 10; c++) { const x = wx + ((c + (r % 2) * 0.5) / 10) * ww; g.beginPath(); g.moveTo(x, wy + r * bh); g.lineTo(x, wy + (r + 1) * bh); g.stroke(); } }
      // the hole: the pose silhouette, sized to your body
      drawFigure(g, poseShape(w.pose), cx, cy, T * sc, T * 0.55 * sc, '#bfe9ff');
      g.restore();
      // pose name + live "you match!" light
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = api.font(H * 0.06, 900);
      g.fillStyle = w.ok ? '#76ff03' : '#ffffff'; g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 8;
      const label = w.ok ? '✔ Hold it!' : POSE_NAME[w.pose];
      g.strokeText(label, W / 2, H * 0.08); g.fillText(label, W / 2, H * 0.08);
      // little arrow for one-arm / lean poses so it's clear which side
      if (['leftUp', 'leanL'].includes(w.pose)) { g.font = api.font(H * 0.08, 900); g.fillText('⬅', W * 0.2, H * 0.08); }
      if (['rightUp', 'leanR'].includes(w.pose)) { g.font = api.font(H * 0.08, 900); g.fillText('➡', W * 0.8, H * 0.08); }
    }
    if (s.splat > 0) { g.fillStyle = `rgba(255,82,82,${s.splat * 0.4})`; g.fillRect(0, 0, W, H); }
    // HUD
    g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = api.font(H * 0.045, 900); g.fillStyle = '#0d47a1';
    g.fillText(`🧱 ${s.passed}`, W * 0.03, H * 0.06);
    g.textAlign = 'right'; g.font = api.emojiFont(H * 0.04); g.fillText('❤️'.repeat(Math.max(0, s.hearts)), W * 0.97, H * 0.06);
    if (s.over) { g.textAlign = 'center'; g.font = api.font(H * 0.1, 900); g.fillStyle = '#d32f2f'; g.fillText('SQUISHED!', W / 2, H * 0.45); }
    g.textBaseline = 'alphabetic';
  },

  summary(api) { const s = api.state; return `${s.L.name} · squeezed through ${s.passed} walls`; },
});
})();
