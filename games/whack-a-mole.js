// Whack-a-Mole — moles pop out of a 3×3 field of holes. Swing a hand at one to bonk it!
// A moving hand is a hammer (a hand held still doesn't count, so no camping on a hole).
// ⭐ Golden moles are worth 3. Don't bonk the bunny 🐰 (−2). 1–2 players: both players' hands bonk, scores kept apart.
(() => {
const LEVELS = [
  { name: 'Easy',   up: 1.6, gap: 0.75, max: 2, bunny: 0.08 },
  { name: 'Medium', up: 1.15, gap: 0.55, max: 3, bunny: 0.14 },
  { name: 'Hard',   up: 0.8, gap: 0.4, max: 4, bunny: 0.2 },
];
const PCOL = ['#ff8a3d', '#36c5ff'];
const HIT_SPEED = 0.8;    // torso-lengths per second

function holes(api) {
  // 3 rows × 3 columns, all within easy reach of raised hands
  const W = api.w, H = api.h, out = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ x: W * (0.25 + c * 0.25), y: H * (0.3 + r * 0.19), r, c });
  return out;
}

function drawMole(api, g, x, y, S, m) {
  // m.kind: 'mole' | 'gold' | 'bunny'; m.k = 0..1 how far out of the hole; m.bonked
  const out = m.k;
  g.save();
  // clip to above the hole rim so the mole rises out of it
  g.beginPath(); g.rect(x - S * 1.2, y - S * 2.6, S * 2.4, S * 2.6 + S * 0.08); g.clip();
  const by = y + S * 1.0 - out * S * 1.75;
  if (m.kind === 'bunny') {
    g.fillStyle = '#f5f5f5';
    for (const side of [-1, 1]) { g.beginPath(); g.ellipse(x + side * S * 0.28, by - S * 0.95, S * 0.16, S * 0.45, side * 0.15, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#f8bbd0'; for (const side of [-1, 1]) { g.beginPath(); g.ellipse(x + side * S * 0.28, by - S * 0.95, S * 0.07, S * 0.32, side * 0.15, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#fafafa';
  } else g.fillStyle = m.kind === 'gold' ? '#ffca28' : '#8d6e63';
  g.beginPath(); g.ellipse(x, by, S * 0.72, S * 0.85, 0, 0, Math.PI * 2); g.fill();
  // belly
  g.fillStyle = m.kind === 'bunny' ? '#ffffff' : m.kind === 'gold' ? '#fff3c4' : '#d7b8a3';
  g.beginPath(); g.ellipse(x, by + S * 0.25, S * 0.45, S * 0.5, 0, 0, Math.PI * 2); g.fill();
  // eyes
  const ey = by - S * 0.3;
  if (m.bonked) {
    g.strokeStyle = '#3e2723'; g.lineWidth = S * 0.07;
    for (const side of [-1, 1]) { const ex = x + side * S * 0.25; g.beginPath(); g.moveTo(ex - S * 0.1, ey - S * 0.1); g.lineTo(ex + S * 0.1, ey + S * 0.1); g.moveTo(ex + S * 0.1, ey - S * 0.1); g.lineTo(ex - S * 0.1, ey + S * 0.1); g.stroke(); }
  } else {
    for (const side of [-1, 1]) {
      const ex = x + side * S * 0.25;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, ey, S * 0.14, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#212121'; g.beginPath(); g.arc(ex + side * S * 0.02, ey + S * 0.02, S * 0.08, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + side * S * 0.04, ey - S * 0.02, S * 0.025, 0, Math.PI * 2); g.fill();
    }
  }
  // nose + teeth
  g.fillStyle = m.kind === 'bunny' ? '#f48fb1' : '#e91e63';
  g.beginPath(); g.ellipse(x, by - S * 0.08, S * 0.13, S * 0.09, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.fillRect(x - S * 0.09, by + S * 0.02, S * 0.08, S * 0.12); g.fillRect(x + S * 0.01, by + S * 0.02, S * 0.08, S * 0.12);
  // whiskers / cheeks
  g.fillStyle = 'rgba(255,120,150,0.35)'; for (const side of [-1, 1]) { g.beginPath(); g.arc(x + side * S * 0.42, by + S * 0.0, S * 0.1, 0, Math.PI * 2); g.fill(); }
  if (m.kind === 'gold' && !m.bonked) { g.font = api.emojiFont(S * 0.4); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('👑', x, by - S * 0.95); }
  // dizzy stars
  if (m.bonked) { g.font = api.emojiFont(S * 0.3); g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 3; i++) { const a = api.elapsed * 6 + i * 2.1; g.fillText('⭐', x + Math.cos(a) * S * 0.6, by - S * 0.85 + Math.sin(a) * S * 0.12); } }
  g.restore();
}

function drawHammer(api, g, h, col, swinging) {
  const H = api.h, S = H * 0.06;
  g.save(); g.translate(h.x, h.y); g.rotate(swinging ? -0.5 : 0.25);
  g.fillStyle = '#8d6e63'; g.fillRect(-S * 0.12, 0, S * 0.24, S * 1.5);              // handle
  g.fillStyle = col; api.roundRect(g, -S * 0.75, -S * 0.45, S * 1.5, S * 0.8, S * 0.25); g.fill();  // squeaky head
  g.fillStyle = 'rgba(255,255,255,0.4)'; api.roundRect(g, -S * 0.6, -S * 0.38, S * 1.2, S * 0.2, S * 0.1); g.fill();
  g.restore();
}

Arcade.register({
  id: 'whack-a-mole',
  title: 'Whack-a-Mole',
  emoji: '🔨',
  blurb: 'Bonk the moles as they pop up! Don\'t bonk the bunny. 1–2 players.',
  howTo: 'Swing a hand at a mole to bonk it! Golden moles = 3 points. Don\'t bonk the bunny!',
  levels: LEVELS.map((l) => l.name),
  duration: 60,
  music: 'arcade',
  showHands: false,
  showSkeleton: false,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    Object.assign(api.state, { L, holes: holes(api).map((h) => ({ ...h, m: null })), spawnIn: 0.8, scores: [0, 0], bonks: [0, 0], misses: 0, cool: {}, streak: [0, 0], twoP: false, pows: [] });
  },

  update(api, body, dt) {
    const s = api.state, L = s.L, H = api.h, S = H * 0.075;
    s.twoP = s.twoP || api.players >= 2;
    const hs = holes(api);
    s.holes.forEach((ho, i) => { ho.x = hs[i].x; ho.y = hs[i].y; });   // keep up with resizes
    const late = api.elapsed / 60;                                       // speeds up through the round

    // ---- pop moles up
    s.spawnIn -= dt;
    const active = s.holes.filter((h) => h.m).length;
    if (s.spawnIn <= 0 && active < L.max + (s.twoP ? 1 : 0)) {
      const free = s.holes.filter((h) => !h.m);
      if (free.length) {
        const ho = api.pick(free), roll = Math.random();
        ho.m = { kind: roll < L.bunny ? 'bunny' : roll < L.bunny + 0.1 ? 'gold' : 'mole', t: 0, k: 0, stay: L.up * (1 - late * 0.3) * api.rand(0.85, 1.2), bonked: false };
        api.tone(320 + Math.random() * 80, 0.06, 'triangle', 0.06, 520);
      }
      s.spawnIn = L.gap * (1 - late * 0.35) * api.rand(0.6, 1.3);
    }
    for (const ho of s.holes) {
      const m = ho.m; if (!m) continue;
      m.t += dt;
      if (m.bonked) { m.k = Math.max(0, m.k - dt * 3); if (m.k <= 0) ho.m = null; continue; }
      m.k = m.t < 0.15 ? m.t / 0.15 : m.t > m.stay ? Math.max(0, 1 - (m.t - m.stay) / 0.15) : 1;
      if (m.t > m.stay + 0.15) { if (m.kind !== 'bunny') s.misses++; ho.m = null; }
    }

    // ---- bonk: a moving hand that hits a mole's head
    for (const h of api.hands()) {
      const pb = api.bodies[h.player], key = h.player + h.name, T = Math.max(pb.torso || H * 0.2, 20);
      s.cool[key] = Math.max(0, (s.cool[key] || 0) - dt);
      const moving = pb.mode === 'mouse' ? h.speed > H * 0.5 : h.speed > HIT_SPEED * T;
      if (!moving || s.cool[key] > 0) continue;
      for (const ho of s.holes) {
        const m = ho.m; if (!m || m.bonked || m.k < 0.5) continue;
        const cy = ho.y - S * 0.6;
        const d = api.distToSegment(ho.x, cy, h.prevX, h.prevY, h.x, h.y);
        if (d > S * 1.0) continue;
        m.bonked = true; s.cool[key] = 0.15;
        const p = h.player;
        if (m.kind === 'bunny') {
          s.scores[p] = Math.max(0, s.scores[p] - 2); s.streak[p] = 0;
          api.floatText('Not the bunny! −2', ho.x, ho.y - S * 1.6, '#ff8a80'); api.sfx('bad'); api.shake(6);
        } else {
          const pts = (m.kind === 'gold' ? 3 : 1) + (s.streak[p] >= 5 ? 1 : 0);
          s.scores[p] += pts; s.bonks[p]++; s.streak[p]++;
          api.floatText((m.kind === 'gold' ? '⭐ ' : '') + '+' + pts, ho.x, ho.y - S * 1.6, s.twoP ? PCOL[p] : '#ffe66d');
          if (s.streak[p] === 5) api.floatText('On fire! +1 each', ho.x, ho.y - S * 2.2, '#ffab40');
          api.tone(900, 0.05, 'square', 0.12, 300); api.tone(1400, 0.08, 'triangle', 0.08, 1800, 0.04);    // squeaky bonk
          api.burst(ho.x, ho.y - S * 0.5, m.kind === 'gold' ? '#ffd54f' : '#ffffff', 10);
          s.pows.push({ x: ho.x, y: ho.y - S * 0.9, t: 0 });
        }
        break;
      }
    }
    for (const pw of s.pows) pw.t += dt;
    s.pows = s.pows.filter((pw) => pw.t < 0.35);
    api.score = s.scores[0] + s.scores[1];
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h, S = H * 0.075;
    // sunny garden
    const sky = g.createLinearGradient(0, 0, 0, H * 0.2);
    sky.addColorStop(0, '#81d4fa'); sky.addColorStop(1, '#b3e5fc');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = '#7cb342'; g.fillRect(0, H * 0.17, W, H);
    g.fillStyle = '#8bc34a';
    for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(W * (i / 8), H * 0.18, W * 0.09, H * 0.05, 0, Math.PI, 0); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,0.12)';
    for (let i = 0; i < 40; i++) { const x = (i * 131) % W, y = H * 0.22 + ((i * 89) % (H * 0.75)); g.fillRect(x, y, 3, 8); }
    g.fillStyle = '#ffffff';
    for (const [fx, fy, e] of [[0.07, 0.3, '🌼'], [0.93, 0.35, '🌷'], [0.06, 0.75, '🍄'], [0.94, 0.8, '🌻']]) { g.font = api.emojiFont(H * 0.06); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, W * fx, H * fy); }
    // holes (back rim), moles, front rim
    for (const ho of s.holes) {
      g.fillStyle = '#4e342e'; g.beginPath(); g.ellipse(ho.x, ho.y, S * 1.05, S * 0.38, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2b1b17'; g.beginPath(); g.ellipse(ho.x, ho.y + S * 0.03, S * 0.88, S * 0.28, 0, 0, Math.PI * 2); g.fill();
      if (ho.m) drawMole(api, g, ho.x, ho.y, S, ho.m);
      g.strokeStyle = '#6d4c41'; g.lineWidth = S * 0.16; g.beginPath(); g.ellipse(ho.x, ho.y, S * 1.0, S * 0.34, 0, 0, Math.PI); g.stroke();
    }
    for (const pw of s.pows) {
      const k = pw.t / 0.35; g.globalAlpha = 1 - k; g.font = api.font(H * 0.06 * (1 + k * 0.4), 900); g.textAlign = 'center';
      g.fillStyle = '#fff'; g.strokeStyle = '#e65100'; g.lineWidth = 6; g.strokeText('BONK!', pw.x, pw.y - k * H * 0.04); g.fillText('BONK!', pw.x, pw.y - k * H * 0.04); g.globalAlpha = 1;
    }
    for (const h of api.hands()) {
      const pb = api.bodies[h.player], T = Math.max(pb.torso || H * 0.2, 20);
      drawHammer(api, g, h, s.twoP ? PCOL[h.player] : '#ef5350', h.speed > HIT_SPEED * T);
    }
    // scores
    g.textBaseline = 'top'; g.font = api.font(H * 0.055, 900); g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,0.35)';
    if (s.twoP) {
      for (const p of [0, 1]) { const t = ['Orange', 'Blue'][p] + ' ' + s.scores[p], x = W / 2 + (p ? 1 : -1) * W * 0.03; g.textAlign = p ? 'left' : 'right'; g.strokeText(t, x, H * 0.03); g.fillStyle = PCOL[p]; g.fillText(t, x, H * 0.03); }
    } else { g.textAlign = 'left'; const t = '🔨 ' + s.scores[0]; g.strokeText(t, W * 0.03, H * 0.03); g.fillStyle = '#fff'; g.fillText(t, W * 0.03, H * 0.03); }
    g.textBaseline = 'alphabetic';
  },

  summary(api) {
    const s = api.state;
    if (s.twoP) { const [a, b] = s.scores; return a === b ? `Tie, ${a} each!` : `${a > b ? 'Orange' : 'Blue'} wins ${Math.max(a, b)} to ${Math.min(a, b)}!`; }
    return `${s.L.name} · ${s.bonks[0]} moles bonked`;
  },
});
})();
