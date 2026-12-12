// Air Drums & Xylophone — hit the rainbow xylophone bars and the drum pads with your hands (a moving hand = mallet).
// JUMP for the big bass drum. Modes: Free play, or follow a song (the next bar glows and bounces; colours show what's next).
// Songs are public-domain melodies: Twinkle Twinkle, Mary Had a Little Lamb, Ode to Joy.
(() => {
const NOTES = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77, 1046.5];      // C5 … C6
const NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'];
const COLS = ['#ef5350', '#ff9800', '#ffeb3b', '#66bb6a', '#26c6da', '#42a5f5', '#7e57c2', '#ec407a'];
const SONGS = {
  'Twinkle Twinkle': [0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0, 4, 4, 3, 3, 2, 2, 1, 4, 4, 3, 3, 2, 2, 1, 0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0],
  'Mary Had a Little Lamb': [2, 1, 0, 1, 2, 2, 2, 1, 1, 1, 2, 4, 4, 2, 1, 0, 1, 2, 2, 2, 2, 1, 1, 2, 1, 0],
  'Ode to Joy': [2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 2, 1, 1, 2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 1, 0, 0],
};
const MODES = ['Free play', ...Object.keys(SONGS)];
const DRUMS = [
  { id: 'hat', name: 'Hi-hat', icon: '🎩', col: '#b0bec5' },
  { id: 'snare', name: 'Snare', icon: '🥁', col: '#ef9a9a' },
  { id: 'tom', name: 'Tom', icon: '🪘', col: '#ffcc80' },
  { id: 'crash', name: 'Crash', icon: '✨', col: '#fff59d' },
];

function layout(api) {
  const W = api.w, H = api.h, bars = [], pads = [];
  const bw = W * 0.085, gap = W * 0.012, x0 = (W - (8 * bw + 7 * gap)) / 2;
  for (let i = 0; i < 8; i++) {
    const h = H * (0.26 - i * 0.012);                                      // bars get shorter as the notes go up
    const cx = x0 + i * (bw + gap) + bw / 2, cy = H * 0.3 + Math.abs(i - 3.5) * H * 0.012;
    bars.push({ i, x: cx - bw / 2, y: cy - h / 2, w: bw, h });
  }
  DRUMS.forEach((d, i) => pads.push({ ...d, i, x: W * (0.2 + i * 0.2), y: H * 0.62, r: H * 0.085 }));
  return { bars, pads };
}

function playBar(api, i) {
  const f = NOTES[i];
  api.tone(f, 0.9, 'sine', 0.28); api.tone(f * 2, 0.35, 'sine', 0.06); api.tone(f * 4, 0.05, 'triangle', 0.06);
}
function playDrum(api, id) {
  if (id === 'hat') { api.tone(8200, 0.05, 'square', 0.035); api.tone(6100, 0.04, 'square', 0.03); }
  else if (id === 'snare') { api.tone(210, 0.13, 'triangle', 0.3, 110); api.tone(3200, 0.12, 'square', 0.05, 1600); api.tone(5200, 0.08, 'square', 0.03); }
  else if (id === 'tom') { api.tone(150, 0.35, 'sine', 0.45, 80); }
  else if (id === 'crash') { for (const f of [5100, 6300, 7400, 8900]) api.tone(f, 0.9, 'square', 0.015, f * 0.9); }
  else if (id === 'kick') { api.tone(130, 0.35, 'sine', 0.7, 40); api.tone(60, 0.25, 'triangle', 0.3); }
}

Arcade.register({
  id: 'air-drums',
  category: 'quick',
  title: 'Air Drums',
  emoji: '🥁',
  blurb: 'Play the xylophone and drums with your hands! Free play or follow a song.',
  howTo: 'Swing your hands at the bars and drums to play. Jump for the big bass drum! In a song, hit the glowing bar.',
  levels: MODES,                          // the "level" screen picks the mode
  levelIcons: ['🎶', '⭐', '🐑', '🎻'],
  levelPrompt: 'Free play or play a song?',
  music: 'none',
  calibrate: true,
  showHands: false,
  showSkeleton: true,
  showScore: false,

  setup(api) {
    const mode = MODES[api.level] || MODES[0];
    Object.assign(api.state, { mode, song: SONGS[mode] || null, pos: 0, played: 0, right: 0, wrong: 0, hitT: {}, cool: {}, notesFx: [], wasJumping: false, doneT: 0, kickT: 0, freeTime: 90 });
  },

  update(api, body, dt) {
    const s = api.state, { bars, pads } = layout(api), H = api.h;
    for (const k in s.hitT) s.hitT[k] = Math.max(0, s.hitT[k] - dt);
    s.kickT = Math.max(0, s.kickT - dt);
    for (const n of s.notesFx) { n.t += dt; n.y -= H * 0.25 * dt; }
    s.notesFx = s.notesFx.filter((n) => n.t < 1.2);
    if (s.doneT > 0) { s.doneT += dt; if (s.doneT > 3) api.end(); return; }
    if (!s.song && api.elapsed >= s.freeTime) { api.end(); return; }

    // big bass drum: jump
    const jumped = api.bodies.some((b) => b.present && b.jumping) && !s.wasJumping; s.wasJumping = api.bodies.some((b) => b.present && b.jumping);
    if (jumped) { playDrum(api, 'kick'); s.kickT = 0.3; s.played++; api.shake(6); }

    for (const h of api.hands()) {
      const pb = api.bodies[h.player], T = Math.max(pb.torso || 50, 20);
      const fast = pb.mode === 'mouse' ? h.speed > H * 0.35 : h.speed > 0.7 * T;
      if (!fast) continue;
      const key = h.player + h.name;
      // xylophone bars
      for (const b of bars) {
        const k2 = key + 'b' + b.i; if ((s.cool[k2] || 0) > api.elapsed) continue;
        const inside = (x, y) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;
        if (!inside(h.x, h.y) || inside(h.prevX, h.prevY)) continue;         // count the moment the mallet enters the bar
        s.cool[k2] = api.elapsed + 0.18; s.hitT['b' + b.i] = 0.25; s.played++;
        playBar(api, b.i);
        s.notesFx.push({ x: b.x + b.w / 2, y: b.y, t: 0, col: COLS[b.i], ch: api.pick(['♪', '♫', '♬']) });
        if (s.song) {
          if (b.i === s.song[s.pos]) {
            s.pos++; s.right++; api.score = s.right;
            if (s.pos >= s.song.length) { s.doneT = 0.01; api.sfx('combo'); api.flash('rgba(255,255,255,0.4)', 0.4); api.burst(api.w / 2, api.h * 0.4, '#ffd54f', 40); }
          } else s.wrong++;
        } else api.score = s.played;
      }
      // drum pads
      for (const p of pads) {
        const k2 = key + 'd' + p.i; if ((s.cool[k2] || 0) > api.elapsed) continue;
        const d = api.distToSegment(p.x, p.y, h.prevX, h.prevY, h.x, h.y), dPrev = Math.hypot(h.prevX - p.x, h.prevY - p.y);
        if (d > p.r || dPrev < p.r) continue;
        s.cool[k2] = api.elapsed + 0.15; s.hitT['d' + p.i] = 0.2; s.played++;
        playDrum(api, p.id);
        if (!s.song) api.score = s.played;
      }
    }
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h, { bars, pads } = layout(api);
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#1a237e'); bg.addColorStop(1, '#4a148c');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // stage lights + floor
    g.fillStyle = 'rgba(255,255,255,0.04)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(W * (0.1 + i * 0.16), 0); g.lineTo(W * (0.03 + i * 0.16), H); g.lineTo(W * (0.2 + i * 0.16), H); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, H * 0.82, W, H * 0.18);
    // xylophone frame
    const fx0 = bars[0].x - W * 0.02, fx1 = bars[7].x + bars[7].w + W * 0.02;
    g.fillStyle = '#6d4c41'; api.roundRect(g, fx0, H * 0.2, fx1 - fx0, H * 0.025, 8); g.fill(); api.roundRect(g, fx0, H * 0.39, fx1 - fx0, H * 0.025, 8); g.fill();
    const target = s.song && s.doneT <= 0 ? s.song[s.pos] : -1;
    for (const b of bars) {
      const hit = s.hitT['b' + b.i] || 0, bounce = hit * H * 0.04, isNext = b.i === target;
      g.save(); g.translate(0, bounce);
      if (isNext && !api.lowQuality) { g.shadowColor = '#ffffff'; g.shadowBlur = 30 + Math.sin(api.elapsed * 8) * 10; }
      g.fillStyle = COLS[b.i]; api.roundRect(g, b.x, b.y, b.w, b.h, b.w * 0.2); g.fill(); g.shadowBlur = 0;
      g.fillStyle = 'rgba(255,255,255,0.35)'; api.roundRect(g, b.x + b.w * 0.15, b.y + b.h * 0.06, b.w * 0.7, b.h * 0.1, b.w * 0.1); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.25)'; for (const yy of [0.15, 0.85]) { g.beginPath(); g.arc(b.x + b.w / 2, b.y + b.h * yy, b.w * 0.07, 0, Math.PI * 2); g.fill(); }   // pegs
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.font = api.font(b.w * 0.35, 900); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(NAMES[b.i], b.x + b.w / 2, b.y + b.h * 0.55);
      if (hit > 0) { g.fillStyle = `rgba(255,255,255,${hit * 2})`; api.roundRect(g, b.x, b.y, b.w, b.h, b.w * 0.2); g.fill(); }
      g.restore();
      if (isNext) {                                                        // bouncing pointer above the next bar
        const by = b.y - H * 0.05 - Math.abs(Math.sin(api.elapsed * 5)) * H * 0.03;
        g.font = api.emojiFont(H * 0.05); g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('👇', b.x + b.w / 2, by);
      }
    }
    // drums
    for (const p of pads) {
      const hit = s.hitT['d' + p.i] || 0, r = p.r * (1 + hit * 0.6);
      g.fillStyle = '#37474f'; g.beginPath(); g.ellipse(p.x, p.y + r * 0.25, r * 1.05, r * 0.55, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = hit > 0 ? '#ffffff' : p.col; g.beginPath(); g.ellipse(p.x, p.y, r, r * 0.5, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#cfd8dc'; g.lineWidth = 5; g.stroke();
      g.font = api.emojiFont(r * 0.6); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(p.icon, p.x, p.y - r * 0.05);
      g.font = api.font(H * 0.025, 700); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillText(p.name, p.x, p.y + r * 0.85);
    }
    // bass drum (jump)
    const kr = H * 0.09 * (1 + s.kickT);
    g.fillStyle = '#c62828'; g.beginPath(); g.arc(W / 2, H * 0.9, kr, Math.PI, 0); g.fill();
    g.font = api.font(H * 0.025, 800); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText('⬆️ JUMP = BOOM', W / 2, H * 0.87);
    // floating notes
    for (const n of s.notesFx) { g.globalAlpha = 1 - n.t / 1.2; g.fillStyle = n.col; g.font = api.font(H * 0.06, 900); g.fillText(n.ch, n.x, n.y); }
    g.globalAlpha = 1;
    // mallets on your hands
    for (const h of api.hands()) {
      g.strokeStyle = '#8d6e63'; g.lineWidth = H * 0.012; g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(h.x - H * 0.03, h.y + H * 0.08); g.stroke();
      g.fillStyle = h.player ? '#40c4ff' : '#ff5252'; g.beginPath(); g.arc(h.x, h.y, H * 0.025, 0, Math.PI * 2); g.fill();
    }
    // song strip: coloured dots of the coming notes (no reading needed)
    g.textBaseline = 'middle';
    if (s.song) {
      const n = 10, r = H * 0.022;
      for (let i = 0; i < n && s.pos + i < s.song.length; i++) {
        const idx = s.song[s.pos + i], x = W / 2 + (i - 0) * r * 2.6 - r * 2.6 * 2;
        g.globalAlpha = i === 0 ? 1 : Math.max(0.25, 1 - i * 0.08);
        g.fillStyle = COLS[idx]; g.beginPath(); g.arc(x, H * 0.08, i === 0 ? r * 1.4 : r, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
      g.font = api.font(H * 0.03, 700); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(`🎵 ${s.mode}  ${s.pos}/${s.song.length}`, W * 0.03, H * 0.06);
      if (s.doneT > 0) { g.textAlign = 'center'; g.font = api.font(H * 0.09, 900); g.fillStyle = '#ffd54f'; g.fillText('🎉 You played the song!', W / 2, H * 0.5); }
    } else {
      g.font = api.font(H * 0.035, 800); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(`🎶 ${s.played} notes`, W * 0.03, H * 0.06);
      g.textAlign = 'right'; g.fillText(`${Math.max(0, Math.ceil(s.freeTime - api.elapsed))}s`, W * 0.97, H * 0.06);
    }
    g.textBaseline = 'alphabetic';
  },

  summary(api) {
    const s = api.state;
    if (s.song) return s.pos >= s.song.length ? `You played ${s.mode}! ${s.wrong <= 3 ? '⭐⭐⭐' : s.wrong <= 8 ? '⭐⭐' : '⭐'}` : `${s.mode}: ${s.pos} of ${s.song.length} notes`;
    return `Free play · ${s.played} notes and beats`;
  },
});
})();
