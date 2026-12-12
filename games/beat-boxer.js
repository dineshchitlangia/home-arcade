// Beat Boxer — punch the glowing pads ON THE BEAT. A ring shrinks onto each pad; punch it when the ring closes.
// PERFECT / GOOD / MISS, with a combo multiplier. Purple bars sweeping in at head height: SQUAT under them!
// The game plays its own drum track so the targets always line up with the music.
(() => {
const LEVELS = [
  { name: 'Easy',   bpm: 92,  every: 2, doubles: 0,    squats: 0.08, beats: 72 },
  { name: 'Medium', bpm: 110, every: 1, doubles: 0.12, squats: 0.1,  beats: 96 },
  { name: 'Hard',   bpm: 128, every: 1, doubles: 0.25, squats: 0.12, beats: 120, eighths: 0.2 },
];
const LEAD = 1.6;                 // beats of warning before a pad must be hit
const PERFECT = 0.11, GOOD = 0.24; // seconds either side of the beat
const PADS = {                    // screen spots (fractions of the screen), all within easy reach
  L: [0.24, 0.42], R: [0.76, 0.42], UL: [0.34, 0.2], UR: [0.66, 0.2], C: [0.5, 0.33],
};
const BASS = [45, 45, 41, 43];    // A, A, F, G  (MIDI)
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

function buildChart(api, L) {
  // deterministic-but-varied pattern that alternates sides so both arms work
  let seed = 7 + api.level * 13; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const notes = [], intro = 4, side = ['L', 'R'], high = ['UL', 'UR'];
  let flip = 0;
  for (let b = intro; b < L.beats; b += L.every) {
    if (b % 16 === 15) continue;                                     // breathe at the end of each phrase
    const r = rnd();
    if (r < L.squats && b > 8) { notes.push({ beat: b, kind: 'squat' }); continue; }
    const pool = b % 8 < 4 ? side : (rnd() < 0.5 ? high : side);
    const pad = pool[flip++ % 2];
    notes.push({ beat: b, kind: 'pad', pad });
    if (rnd() < L.doubles) notes.push({ beat: b, kind: 'pad', pad: pool[flip % 2] });   // both hands at once
    else if (L.eighths && rnd() < L.eighths) notes.push({ beat: b + 0.5, kind: 'pad', pad: pool[flip++ % 2] });
  }
  return notes.map((n) => ({ ...n, state: 'wait' }));
}

function padPos(api, id) { const [fx, fy] = PADS[id]; return { x: api.w * fx, y: api.h * fy }; }

function judge(api, s, n, err, x, y) {
  const a = Math.abs(err);
  if (a <= PERFECT) { n.state = 'perfect'; s.combo++; s.perfect++; s.score += 100 * mult(s); api.floatText('PERFECT', x, y - api.h * 0.08, '#76ff03'); }
  else { n.state = 'good'; s.combo++; s.good++; s.score += 50 * mult(s); api.floatText('GOOD', x, y - api.h * 0.08, '#ffe66d'); }
  s.bestCombo = Math.max(s.bestCombo, s.combo); s.flashPad[n.pad || 'squat'] = 0.2;
  api.burst(x, y, a <= PERFECT ? '#76ff03' : '#ffe66d', a <= PERFECT ? 16 : 8);
  api.tone(a <= PERFECT ? 1320 : 990, 0.06, 'triangle', 0.08);
  api.score = s.score;
}
function miss(api, s, n) {
  n.state = 'miss'; s.misses++; s.combo = 0;
  const p = n.kind === 'squat' ? { x: api.w / 2, y: api.h * 0.15 } : padPos(api, n.pad);
  api.floatText('MISS', p.x, p.y - api.h * 0.08, '#ff5252');
}
function mult(s) { return s.combo >= 30 ? 4 : s.combo >= 20 ? 3 : s.combo >= 10 ? 2 : 1; }

// the drum track: kick on every beat, snare on 2 & 4, hats on the off-beats, a bass line and a little lead
function scheduleBeat(api, s, b, delay) {
  const bar = Math.floor(b / 4) % 4, inBar = b % 4, spb = 60 / s.L.bpm;
  api.tone(150, 0.18, 'sine', 0.5, 45, delay);                                         // kick
  if (inBar === 1 || inBar === 3) { api.tone(220, 0.08, 'square', 0.12, 120, delay); api.tone(1800, 0.06, 'triangle', 0.06, 900, delay); }  // snare-ish
  api.tone(6000, 0.03, 'square', 0.02, null, delay + spb / 2);                          // off-beat hat
  if (b >= 4) {
    api.tone(midi(BASS[bar]), spb * 0.9, 'triangle', 0.18, null, delay);
    if (inBar === 0 || inBar === 2) api.tone(midi(BASS[bar] + 24 + [0, 7, 12, 7][inBar]), spb * 0.5, 'sine', 0.05, null, delay + spb / 2);
  } else api.tone(880, 0.05, 'sine', 0.12, null, delay);                                // count-in click
}

Arcade.register({
  id: 'beat-boxer',
  category: 'moving',
  title: 'Beat Boxer',
  emoji: '🥊',
  blurb: 'Punch the glowing pads on the beat! Squat under the bars.',
  howTo: 'Punch each pad when the shrinking ring reaches it, right on the beat. Squat under the purple bars!',
  levels: LEVELS.map((l) => l.name),
  music: 'none',                  // the game plays its own beat
  calibrate: true,
  showSkeleton: true,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    Object.assign(api.state, { L, notes: buildChart(api, L), nextBeat: 0, score: 0, combo: 0, bestCombo: 0, perfect: 0, good: 0, misses: 0, flashPad: {}, cool: {}, endT: 0, pulse: 0 });
  },

  update(api, body, dt) {
    const s = api.state, L = s.L, spb = 60 / L.bpm, now = api.elapsed, beatNow = now / spb;
    for (const k in s.flashPad) s.flashPad[k] = Math.max(0, s.flashPad[k] - dt);
    s.pulse = Math.max(0, s.pulse - dt * 4);
    // schedule the music a little ahead so it's on time
    while (s.nextBeat < L.beats + 4 && s.nextBeat * spb < now + 0.12) {
      scheduleBeat(api, s, s.nextBeat, Math.max(0, s.nextBeat * spb - now)); s.nextBeat++; s.pulse = 1;
    }
    if (beatNow > L.beats + 2) { s.endT += dt; if (s.endT > 1) api.end(); return; }

    // punches: a fast hand that reaches a pad during its window
    const hs = api.hands();
    for (const n of s.notes) {
      if (n.state !== 'wait') continue;
      const t = n.beat * spb, err = now - t;
      if (err > GOOD) { miss(api, s, n); continue; }
      if (err < -GOOD) continue;
      if (n.kind === 'squat') {
        if (api.bodies.some((b) => b.present && b.ducking)) judge(api, s, n, Math.max(0, Math.abs(err) - 0.08), api.w / 2, api.h * 0.15);
        continue;
      }
      const p = padPos(api, n.pad), R = api.h * 0.1;
      for (const h of hs) {
        const pb = api.bodies[h.player], T = Math.max(pb.torso || 50, 20);
        const fast = pb.mode === 'mouse' ? h.speed > api.h * 0.4 : h.speed > 1.0 * T;
        if (!fast) continue;
        const d = api.distToSegment(p.x, p.y, h.prevX, h.prevY, h.x, h.y);
        if (d < R) { judge(api, s, n, err, p.x, p.y); break; }
      }
    }
  },

  draw(api, g) {
    const s = api.state, L = s.L, W = api.w, H = api.h, spb = 60 / L.bpm, now = api.elapsed;
    // stage: dark gradient, pulsing lights and an equalizer
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#120326'); bg.addColorStop(1, '#2b0a3d');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 5; i++) {
      const x = W * (0.1 + i * 0.2), a = 0.06 + s.pulse * 0.12;
      const grd = g.createLinearGradient(x, 0, x + W * 0.05, H * 0.9); grd.addColorStop(0, `rgba(${i % 2 ? '255,64,129' : '64,196,255'},${a})`); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.beginPath(); g.moveTo(x - W * 0.01, 0); g.lineTo(x + W * 0.01, 0); g.lineTo(x + W * 0.12, H); g.lineTo(x - W * 0.08, H); g.fill();
    }
    for (let i = 0; i < 32; i++) {
      const hgt = H * (0.03 + Math.abs(Math.sin(i * 1.7 + now * 4)) * 0.06 * (0.4 + s.pulse));
      g.fillStyle = `hsla(${280 + i * 4},90%,60%,0.5)`; g.fillRect(W * (i / 32), H - hgt, W / 32 - 3, hgt);
    }
    // pads
    for (const id of Object.keys(PADS)) {
      const p = padPos(api, id), R = H * 0.075, fl = s.flashPad[id] || 0;
      g.fillStyle = fl > 0 ? 'rgba(118,255,3,0.5)' : 'rgba(255,255,255,0.06)'; g.beginPath(); g.arc(p.x, p.y, R, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 3; g.stroke();
    }
    // upcoming notes: a glowing target plus a ring that closes on the beat
    for (const n of s.notes) {
      if (n.state !== 'wait') continue;
      const dtb = (n.beat * spb - now) / spb; if (dtb > LEAD || dtb < -0.4) continue;
      const k = 1 - Math.max(0, dtb) / LEAD;
      if (n.kind === 'squat') {
        const y = H * 0.15, x = W * (1.1 - k * 0.6);
        g.fillStyle = `rgba(179,136,255,${0.35 + k * 0.5})`; api.roundRect(g, 0, y - H * 0.03, W, H * 0.06, H * 0.03); g.fill();
        g.font = api.font(H * 0.05, 900); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('⬇ SQUAT ⬇', W / 2, y);
        continue;
      }
      const p = padPos(api, n.pad), R = H * 0.075;
      const col = n.pad.includes('L') ? '#ff6d00' : n.pad.includes('R') ? '#00b0ff' : '#e040fb';
      g.globalAlpha = Math.min(1, k * 1.5);
      g.fillStyle = col; g.beginPath(); g.arc(p.x, p.y, R * 0.85, 0, Math.PI * 2); g.fill();
      g.font = api.emojiFont(R * 0.9); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('🥊', p.x, p.y);
      g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.beginPath(); g.arc(p.x, p.y, R * (1 + (1 - k) * 2.2), 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
    }
    // HUD
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = api.font(H * 0.05, 900); g.fillStyle = '#fff'; g.fillText(String(s.score), W * 0.03, H * 0.06);
    if (s.combo >= 3) { g.font = api.font(H * 0.04, 900); g.fillStyle = '#ffe66d'; g.fillText(`${s.combo} combo  ×${mult(s)}`, W * 0.03, H * 0.12); }
    const prog = Math.min(1, now / (L.beats * spb));
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(W * 0.3, H * 0.94, W * 0.4, H * 0.012);
    g.fillStyle = '#e040fb'; g.fillRect(W * 0.3, H * 0.94, W * 0.4 * prog, H * 0.012);
    if (now / spb < 4) { g.textAlign = 'center'; g.font = api.font(H * 0.12, 900); g.fillStyle = '#fff'; g.fillText(String(4 - Math.floor(now / spb)), W / 2, H * 0.6); }
    g.textBaseline = 'alphabetic';
  },

  summary(api) {
    const s = api.state, total = s.perfect + s.good + s.misses, acc = total ? Math.round(((s.perfect + s.good * 0.5) / total) * 100) : 0;
    const stars = acc >= 90 ? '⭐⭐⭐' : acc >= 70 ? '⭐⭐' : acc >= 40 ? '⭐' : '';
    return `${s.L.name} · ${acc}% on the beat ${stars} · ${s.perfect} perfect · best combo ${s.bestCombo}`;
  },
});
})();
