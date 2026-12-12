/* =====================================================================
   Home Arcade — motion-game engine
   Webcam + MediaPipe Pose  ->  a simple "body" object that games use.
   Games live in /games and call Arcade.register({...}). See README.md.
   ===================================================================== */
(() => {
'use strict';

// ---------------------------------------------------------------- config
const params = new URLSearchParams(location.search);
function storedNum(key, d) { try { const v = parseFloat(localStorage.getItem(key)); return isFinite(v) ? v : d; } catch (e) { return d; } }
const CONFIG = {
  mediapipeVersion: '0.10.14',
  model: params.get('model') || 'lite',   // 'lite' (fast) or 'full' (more accurate)
  smoothing: 0.25,         // 0..1 — how much small jitters are smoothed (lower = steadier). Big fast moves always pass through.
  // Auto-framing: zoom and centre the view on the player(s), so a comfortable arm stretch reaches the screen edges
  // no matter how far away or how tall the player is (works for kids and adults).
  autoFrame: params.get('frame') !== '0',
  reach: +(params.get('reach') || storedNum('homeArcadeReach', 1)),  // >1 = less arm movement needed, <1 = more
  minVisibility: 0.5,      // how sure the tracker must be that your shoulders are visible
  hoverSelectTime: 1.2,    // seconds to hold a hand over a button to press it
  jumpThreshold: 0.15,     // hips must rise this fraction of torso length to count as a jump
  duckThreshold: 0.35,     // shoulders must drop this fraction of torso length to count as a duck
  absentPauseAfter: 1.2,   // auto-pause when nobody is visible for this many seconds
  runSensitivity: +(params.get('run') || storedNum('homeArcadeRun', 1)),   // jogging: >1 = smaller steps count
  players: +(params.get('players') || storedNum('homeArcadePlayers', 1)),   // how many people to track (1 or 2); change it in ⚙️ Settings
  // Phone-camera pairing. The public PeerJS server is only used for the handshake;
  // pose data then flows phone -> TV directly over your Wi-Fi.
  codePrefix: 'home-arcade-v1-',
  peer: params.get('peerHost') ? { host: params.get('peerHost'), port: +(params.get('peerPort') || 443), path: params.get('peerPath') || '/', secure: params.get('peerSecure') !== '0' } : {},
};
const MP_BASE = () => `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${CONFIG.mediapipeVersion}`;
const MODEL_URLS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
};

// MediaPipe landmark indices (names are the PLAYER's left/right; the view is mirrored like a mirror)
const LANDMARKS = {
  nose: 0, leftEye: 2, rightEye: 5,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16, leftIndex: 19, rightIndex: 20,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
};
const BONES = [
  ['leftShoulder', 'rightShoulder'], ['leftShoulder', 'leftElbow'], ['leftElbow', 'leftWrist'],
  ['rightShoulder', 'rightElbow'], ['rightElbow', 'rightWrist'], ['leftShoulder', 'leftHip'],
  ['rightShoulder', 'rightHip'], ['leftHip', 'rightHip'], ['leftHip', 'leftKnee'],
  ['leftKnee', 'leftAnkle'], ['rightHip', 'rightKnee'], ['rightKnee', 'rightAnkle'],
];

// ---------------------------------------------------------------- canvas
const canvas = document.getElementById('stage');
const g = canvas.getContext('2d');
const video = document.getElementById('cam');
let W = 0, H = 0, DPR = 1;
function resize() {
  W = window.innerWidth; H = window.innerHeight;
  // cap the backing store at ~1080p so 4K TVs don't slow things down
  DPR = Math.min(window.devicePixelRatio || 1, Math.sqrt((1920 * 1080) / (W * H)));
  if (S && S.lowRes) DPR = Math.min(DPR, Math.sqrt((1280 * 720) / (W * H)));
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', () => resize());

// ---------------------------------------------------------------- utils
const U = {
  rand: (a, b) => a + Math.random() * (b - a),
  pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
  distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  },
  emojiFont: (px) => `${Math.round(px)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`,
  font: (px, weight = 700) => `${weight} ${Math.round(px)}px system-ui,"Segoe UI",Roboto,Helvetica,Arial,sans-serif`,
  roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  },
};

// ---------------------------------------------------------------- sound (synthesised, no files)
const Sfx = {
  ctx: null,
  ensure() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  },
  tone(f, dur = 0.12, type = 'sine', vol = 0.2, f2 = null, delay = 0) {
    const c = this.ensure(); if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), gn = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur = 0.15, vol = 0.2, hp = 1500) {
    const c = this.ensure(); if (!c) return;
    const len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), gn = c.createGain();
    src.buffer = buf; f.type = 'highpass'; f.frequency.value = hp; gn.gain.value = vol;
    src.connect(f).connect(gn).connect(c.destination); src.start();
  },
  play(name) {
    switch (name) {
      case 'slice': this.noise(0.13, 0.3, 2500); this.tone(900, 0.08, 'triangle', 0.06, 1800); break;
      case 'hit': this.tone(660, 0.08, 'square', 0.06); this.tone(990, 0.12, 'sine', 0.12, null, 0.05); break;
      case 'pop': this.tone(500, 0.09, 'sine', 0.22, 1300); break;
      case 'bad': this.tone(220, 0.35, 'sawtooth', 0.14, 70); break;
      case 'tick': this.tone(880, 0.06, 'sine', 0.12); break;
      case 'beat': this.tone(110, 0.1, 'sine', 0.3, 50); break;
      case 'go': this.tone(523, 0.1, 'triangle', 0.15); this.tone(784, 0.18, 'triangle', 0.15, null, 0.1); break;
      case 'select': this.tone(660, 0.07, 'triangle', 0.12); this.tone(990, 0.1, 'triangle', 0.12, null, 0.07); break;
      case 'combo': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.1, 'triangle', 0.1, null, i * 0.06)); break;
      case 'end': [784, 659, 523, 392].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.14, null, i * 0.14)); break;
      default: if (typeof name === 'number') this.tone(name);
    }
  },
};

// ---------------------------------------------------------------- background music (generated live, no files)
// Each style: tempo, a 4-bar chord loop, drum + bass patterns (16 steps per bar) and an auto-composed melody.
// Games pick a style with `music: 'race'` etc. Toggle with the 🎵 button on the menu or the N key.
const MUSIC_STYLES = {
  menu:    { bpm: 100, chords: [[48, 'M'], [45, 'm'], [41, 'M'], [43, 'M']], kick: 'x.......x.......', snare: '................', hat: '..x...x...x...x.', bass: 'x.....x.x.......', lead: 'triangle', density: 0.35, arp: true, seed: 3 },
  arcade:  { bpm: 128, chords: [[48, 'M'], [43, 'M'], [45, 'm'], [41, 'M']], kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: 'x.x.x.x.x.x.x.x.', lead: 'square', density: 0.5, seed: 7 },
  chill:   { bpm: 92,  chords: [[41, 'M'], [48, 'M'], [50, 'm'], [46, 'M']], kick: 'x.........x.....', snare: '................', hat: '....x.......x...', bass: 'x.......x.......', lead: 'sine', density: 0.4, arp: true, seed: 11 },
  workout: { bpm: 112, chords: [[45, 'm'], [41, 'M'], [48, 'M'], [43, 'M']], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x..xx..xx..xx..x', lead: 'square', density: 0.4, seed: 21 },
  race:    { bpm: 150, chords: [[40, 'm'], [48, 'M'], [43, 'M'], [50, 'M']], kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx', bass: 'x.x.x.x.x.x.x.x.', lead: 'sawtooth', density: 0.55, seed: 5 },
  sports:  { bpm: 140, chords: [[48, 'M'], [41, 'M'], [43, 'M'], [48, 'M']], kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: 'x...x.x.x...x.x.', lead: 'square', density: 0.45, seed: 13 },
  meadow:  { bpm: 118, chords: [[43, 'M'], [48, 'M'], [43, 'M'], [50, 'M']], kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x...x...x...x...', lead: 'triangle', density: 0.45, arp: true, seed: 29 },
  battle:  { bpm: 150, chords: [[45, 'm'], [41, 'M'], [43, 'M'], [40, 'm']], kick: 'x..xx...x..xx...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: 'xx.xx.x.xx.xx.x.', lead: 'sawtooth', density: 0.5, seed: 41 },
  bowling: { bpm: 96,  chords: [[50, 'm'], [43, 'M'], [48, 'M'], [45, 'M']], kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x..x..x.x..x..x.', bass: 'x..x..x.x..x..x.', lead: 'triangle', density: 0.3, seed: 17 },
};
const Music = {
  on: (() => { try { return localStorage.getItem('homeArcadeMusic') !== '0'; } catch (e) { return true; } })(),
  style: null, step: 0, nextTime: 0, timer: 0, bus: null, melodies: {}, duck: false,
  setOn(v) { this.on = v; try { localStorage.setItem('homeArcadeMusic', v ? '1' : '0'); } catch (e) {} this.applyVolume(); banner(v ? '🎵 Music on' : '🔇 Music off', 2); },
  applyVolume() { if (this.bus) this.bus.gain.setTargetAtTime(this.on ? (this.duck ? 0.08 : 0.32) : 0, Sfx.ctx.currentTime, 0.15); },
  play(name) {
    if (this.style === name) return;
    this.style = name; this.step = 0;
    clearInterval(this.timer); this.timer = 0;
    const c = Sfx.ensure(); if (!c) return;
    if (!this.bus) { this.bus = c.createGain(); this.bus.connect(c.destination); this.applyVolume(); }
    if (!name || !MUSIC_STYLES[name]) return;
    this.nextTime = c.currentTime + 0.1;
    this.timer = setInterval(() => this.tick(), 30);
  },
  setDuck(d) { if (d !== this.duck) { this.duck = d; this.applyVolume(); } },
  melody(name) {
    if (this.melodies[name]) return this.melodies[name];
    const st = MUSIC_STYLES[name]; let seed = st.seed * 9301 + 49297;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    // melody stays in the song's key: major or minor pentatonic of the first chord (always sounds friendly)
    const minor = st.chords[0][1] === 'm', pc = st.chords[0][0] % 12;
    st.key = 60 + (pc > 5 ? pc - 12 : pc);
    const scale = minor ? [0, 3, 5, 7, 10, 12, 15, 17, 19, 22] : [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
    const mel = []; let idx = 4;
    for (let i = 0; i < 64; i++) {
      const s16 = i % 16;
      if (s16 % 2 === 1 || s16 >= 14 || rnd() > st.density) { mel.push(null); continue; }
      idx = Math.max(0, Math.min(scale.length - 1, idx + Math.round((rnd() - 0.5) * 4)));
      mel.push({ semi: scale[idx], len: rnd() < 0.3 ? 4 : 2 });
    }
    for (let i = 48; i < 64; i++) mel[i] = mel[i - 32];       // repeat the hook so it sounds like a tune
    return (this.melodies[name] = mel);
  },
  tick() {
    const c = Sfx.ctx; if (!c || c.state !== 'running' || !this.style) return;
    const st = MUSIC_STYLES[this.style], spb = 60 / st.bpm / 4;
    if (this.nextTime < c.currentTime - 0.2) this.nextTime = c.currentTime + 0.05;   // after being suspended
    while (this.nextTime < c.currentTime + 0.15) { this.playStep(st, this.step, this.nextTime, spb); this.nextTime += spb; this.step++; }
  },
  playStep(st, step, t, spb) {
    const s16 = step % 16, bar = Math.floor(step / 16) % 4, [root, q] = st.chords[bar];
    const third = q === 'm' ? 3 : 4;
    if (st.kick[s16] === 'x') this.kick(t);
    if (st.snare[s16] === 'x') this.noise(t, 0.12, 0.22, 1800, 'bandpass');
    if (st.hat[s16] === 'x') this.noise(t, 0.03, 0.06, 7000, 'highpass');
    if (st.bass[s16] === 'x') this.note(root - 12 + (s16 % 8 === 6 ? 7 : 0), t, spb * 1.6, 'triangle', 0.32);
    if (st.arp && s16 % 2 === 0) this.note(root + 12 + [0, third, 7, 12][(s16 / 2) % 4], t, spb * 1.5, 'sine', 0.06);
    const m = this.melody(this.style)[step % 64];
    if (m) this.note(st.key + m.semi, t, spb * m.len * 0.9, st.lead, st.lead === 'sine' || st.lead === 'triangle' ? 0.16 : 0.07);
  },
  note(midi, t, dur, type, vol) {
    const c = Sfx.ctx, o = c.createOscillator(), gn = c.createGain();
    o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = gn;
    if (type === 'sawtooth' || type === 'square') { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; gn.connect(f); out = f; }
    o.connect(gn); out.connect(this.bus); o.start(t); o.stop(t + dur + 0.02);
  },
  kick(t) {
    const c = Sfx.ctx, o = c.createOscillator(), gn = c.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    gn.gain.setValueAtTime(0.7, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(gn).connect(this.bus); o.start(t); o.stop(t + 0.2);
  },
  noise(t, dur, vol, freq, ftype) {
    const c = Sfx.ctx;
    if (!this.noiseBuf) { const len = c.sampleRate * 0.2; this.noiseBuf = c.createBuffer(1, len, c.sampleRate); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), gn = c.createGain();
    src.buffer = this.noiseBuf; f.type = ftype; f.frequency.value = freq;
    gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(gn).connect(this.bus); src.start(t); src.stop(t + dur + 0.02);
  },
};
function wantedMusic() {
  if (S.scene === 'menu' || S.scene === 'pairing' || S.scene === 'level' || S.scene === 'settings') return 'menu';
  if ((S.scene === 'countdown' || S.scene === 'playing') && S.game) return S.game.music || 'arcade';
  return null;   // results: let the end jingle play
}

// ---------------------------------------------------------------- state
// Camera picture behind the game (webcam mode on a computer/phone): 0 = full background, 1 = small window, 2 = hidden.
// Hidden by default: the stick figure is enough and the real footage is distracting. Remembered; ?video=full|small|off.
const VIDEO_MODES = ['Camera: full background', 'Camera: small window', 'Camera: hidden'];
function loadVideoMode() {
  const p = new URLSearchParams(location.search).get('video'), m = { full: 0, small: 1, off: 2 };
  if (p in m) return m[p];
  try { const v = +localStorage.getItem('homeArcadeVideo'); if (v >= 0 && v <= 2 && localStorage.getItem('homeArcadeVideo') !== null) return v; } catch (e) {}
  return 2;
}
function cycleVideoMode() {
  S.videoMode = (S.videoMode + 1) % 3; banner(VIDEO_MODES[S.videoMode], 2);
  try { localStorage.setItem('homeArcadeVideo', S.videoMode); } catch (e) {}
}
const games = [];
// Grown-up games (hidden: true) only show after a parent unlocks them. Unlock lasts until you go back to the menu.
//   remote/keyboard on the menu: ↑ ↑ ↓ ↓ ← → ← →   ·   click/tap the HOME ARCADE title 5 times   ·   ?grownup=1 (always on)
const GROWNUP_ALWAYS = new URLSearchParams(location.search).get('grownup') === '1';
const SECRET = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright'];
let grownup = GROWNUP_ALWAYS, secretKeys = [], titleTaps = [];
// ---------------------------------------------------------------- home screen: categories + "Play again"
// A game joins a category by id here, or by `category: 'moving'` in its Arcade.register({...}).
// Hidden (grown-up) games always go to 'grownup', which only shows once unlocked. Anything unlisted lands in 'quick'.
const CATEGORIES = [
  { id: 'moving', icon: '🏃', name: 'Get Moving', color: '#ff7043', games: ['cardio', 'sprint', 'hurdles', 'hop-duck', 'sky-flyer'] },
  { id: 'quick', icon: '🎯', name: 'Quick Hits', color: '#ab47bc', games: ['fruit-slash', 'bubble-pop', 'whack-a-mole', 'duck-hunt'] },
  { id: 'sports', icon: '🏁', name: 'Sports & Racing', color: '#29b6f6', games: ['turbo-racer', 'bike-rush', 'bowling'] },
  { id: 'arcade', icon: '🕹️', name: 'Arcade', color: '#66bb6a', games: ['brick-smash', 'block-stack', 'maze-muncher', 'pinball'] },
  { id: 'grownup', icon: '🔓', name: 'Grown-ups', color: '#e53935', games: [] },
];
const PAGE_SIZE = 6;
function categoryOf(gm) {
  if (gm.hidden) return 'grownup';
  if (gm.category && CATEGORIES.some((c) => c.id === gm.category)) return gm.category;
  const c = CATEGORIES.find((c) => c.games.includes(gm.id));
  return c ? c.id : 'quick';
}
function gamesIn(catId) {
  const c = CATEGORIES.find((x) => x.id === catId), vg = visibleGames().filter((gm) => categoryOf(gm) === catId);
  const order = c ? c.games : [];
  return vg.sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
}
function visibleCategories() { return CATEGORIES.filter((c) => gamesIn(c.id).length); }
function loadPlays() { try { return JSON.parse(localStorage.getItem('homeArcadePlays') || '{}'); } catch (e) { return {}; } }
const plays = { count: loadPlays(), last: (() => { try { return localStorage.getItem('homeArcadeLast') || ''; } catch (e) { return ''; } })() };
function recordPlay(def) {
  plays.count[def.id] = (plays.count[def.id] || 0) + 1; plays.last = def.id;
  try { localStorage.setItem('homeArcadePlays', JSON.stringify(plays.count)); localStorage.setItem('homeArcadeLast', def.id); } catch (e) {}
}
// last game played first, then the most played; hidden games only while grown-up mode is unlocked
function recentGames(n = 4) {
  const vg = visibleGames(), byId = (id) => vg.find((gm) => gm.id === id);
  const ids = [plays.last, ...Object.keys(plays.count).sort((a, b) => plays.count[b] - plays.count[a])];
  const out = [];
  for (const id of ids) { const gm = byId(id); if (gm && !out.includes(gm)) out.push(gm); if (out.length >= n) break; }
  return out;
}

function visibleGames() { return games.filter((gm) => !gm.hidden || grownup); }
function setGrownup(v) {
  grownup = v || GROWNUP_ALWAYS; S.menuFocus = 0; S.hover = {};
  if (!grownup && S.cat === 'grownup') S.cat = null;
  banner(grownup ? '🔓 Grown-up games unlocked (until you return to the menu)' : '🔒 Grown-up games hidden', 3);
  Sfx.play(grownup ? 'combo' : 'select');
}
const S = {
  scene: 'loading', msg: 'Loading…', game: null, countdown: 0, paused: false, autoPaused: false,
  videoMode: loadVideoMode(), skeleton: true, debug: false, banner: '', bannerT: 0,
  flash: null, flashT: 0, shakeA: 0, best: loadBest(), lastResult: null, resultsT: 0,
  menuFocus: 0, cat: null, page: 0, hover: {}, handsUpT: 0, fps: 0, detFps: 0, error: '',
  lowRes: params.get('quality') === 'low', autoLow: params.get('quality') !== 'sharp', slowT: 0,
};
function loadBest() { try { return JSON.parse(localStorage.getItem('homeArcadeBest') || '{}'); } catch (e) { return {}; } }
function saveBest() { try { localStorage.setItem('homeArcadeBest', JSON.stringify(S.best)); } catch (e) {} }
function banner(text, secs = 6) { S.banner = text; S.bannerT = secs; }

// ---------------------------------------------------------------- body model
function makeBody(index) {
  return {
    index, mode: 'camera',   // mode: 'camera' | 'phone' | 'mouse'
    present: false,
    pts: {}, prev: {}, vel: {},
    shoulderMid: null, hipMid: null, torso: 0,
    baseline: null,          // {shoulderY, hipY, torso} — your "standing normally" pose
    jumping: false, ducking: false, lastJump: -99, lastDuck: -99,
    run: 0,
    absentFor: 0, _jumpHeld: 0, _duckHeld: 0,
  };
}
const bodies = [makeBody(0), makeBody(1)];
const body = bodies[0];       // player 1 — what games receive as `body`
function setMode(m) { for (const b of bodies) { b.mode = m; b.baseline = null; b.present = false; } view.ready = false; }

function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

function updateBody(b, points, dt, t) {
  if (!points) { b.present = false; b.absentFor += dt; b.jumping = b.ducking = false; b.run = 0; b.stepTimes = {}; b.stepSide = {}; return; }
  const wasPresent = b.present;
  b.present = true; b.absentFor = 0;
  // Virtual "hand" points a little beyond the wrist (closer to where your fist really is)
  for (const side of ['left', 'right']) {
    const w = points[side + 'Wrist'], e = points[side + 'Elbow'];
    points[side + 'Hand'] = { x: w.x + (w.x - e.x) * 0.3, y: w.y + (w.y - e.y) * 0.3, vis: w.vis };
  }
  const step = Math.max(dt, 1e-3);
  const T0 = Math.max(b.torso || H * 0.2, 20);
  for (const n in points) {
    const q = points[n], p = b.pts[n];
    if (!p || !wasPresent) {
      b.pts[n] = { x: q.x, y: q.y, vis: q.vis }; b.prev[n] = { x: q.x, y: q.y }; b.vel[n] = { x: 0, y: 0, speed: 0 };
      continue;
    }
    b.prev[n].x = p.x; b.prev[n].y = p.y;
    // Adaptive smoothing: tiny movements (tracking jitter) are smoothed hard, real movements pass straight through
    const a = b.mode === 'mouse' ? 1 : Math.min(1, CONFIG.smoothing + Math.hypot(q.x - p.x, q.y - p.y) / (0.12 * T0));
    p.x += (q.x - p.x) * a; p.y += (q.y - p.y) * a; p.vis = q.vis;
    const v = b.vel[n]; v.x = (p.x - b.prev[n].x) / step; v.y = (p.y - b.prev[n].y) / step; v.speed = Math.hypot(v.x, v.y);
  }
  b.shoulderMid = mid(b.pts.leftShoulder, b.pts.rightShoulder);
  b.hipMid = mid(b.pts.leftHip, b.pts.rightHip);
  // If hips are out of frame, estimate torso from shoulder width
  const hipsOk = (b.pts.leftHip.vis + b.pts.rightHip.vis) / 2 > 0.4;
  b.torso = hipsOk ? U.dist(b.shoulderMid, b.hipMid) : U.dist(b.pts.leftShoulder, b.pts.rightShoulder) * 1.35;
  updatePosture(b, dt, t);
  updateRun(b, dt);
}

// Jogging in place -> b.run (0 standing still .. 1 full speed).
// STEP RATE: every time the left and right legs (or arms) swap which one is higher, that's a step.
// Small, slow kid steps count just as well as big ones, and camera jitter is ignored thanks to hysteresis.
const STEP_PAIRS = [['leftKnee', 'rightKnee', 0.05], ['leftAnkle', 'rightAnkle', 0.05], ['leftWrist', 'rightWrist', 0.08]];
function updateRun(b, dt) {
  const T = Math.max((b.baseline && b.baseline.torso) || b.torso, 10);
  const now = performance.now() / 1000, sens = CONFIG.runSensitivity;
  b.stepSide = b.stepSide || {}; b.stepTimes = b.stepTimes || {};
  let rate = 0;
  for (const [l, r, h] of STEP_PAIRS) {
    const pl = b.pts[l], pr = b.pts[r];
    if (!pl || !pr || (b.mode !== 'mouse' && (pl.vis < 0.3 || pr.vis < 0.3))) continue;
    const d = (pr.y - pl.y) / T, th = h / sens;          // >0: left side is higher
    const side = b.stepSide[l] || 0, times = b.stepTimes[l] || (b.stepTimes[l] = []);
    if (d > th && side !== 1) { if (side) times.push(now); b.stepSide[l] = 1; }
    else if (d < -th && side !== -1) { if (side) times.push(now); b.stepSide[l] = -1; }
    while (times.length && now - times[0] > 1.2) times.shift();
    const fresh = times.length && now - times[times.length - 1] < 0.7;   // stopped -> slow down quickly
    const pr8 = fresh ? times.length / 1.2 : 0;
    rate = Math.max(rate, l === 'leftWrist' ? pr8 * 0.85 : pr8);
  }
  const stepRun = U.clamp((rate - 0.4) / 2.2, 0, 1);            // easy jog (~2 steps/s) ≈ 0.75, brisk jog (2.6+/s) = full speed
  const target = stepRun;
  b.run += (target - b.run) * Math.min(1, dt / (target > b.run ? 0.2 : 0.4));   // speed up fast, slow down gently
}

function updatePosture(b, dt, t) {
  const cur = { shoulderY: b.shoulderMid.y, hipY: b.hipMid.y, torso: b.torso };
  if (!b.baseline) b.baseline = { ...cur };
  const bl = b.baseline, T = Math.max(bl.torso, 20);
  if (S.scene === 'countdown') {             // calibration: follow the player quickly while they stand still
    const k = Math.min(1, dt * 4);
    bl.shoulderY += (cur.shoulderY - bl.shoulderY) * k; bl.hipY += (cur.hipY - bl.hipY) * k; bl.torso += (cur.torso - bl.torso) * k;
    b.jumping = b.ducking = false; return;
  }
  b.jumping = cur.hipY < bl.hipY - CONFIG.jumpThreshold * T && cur.shoulderY < bl.shoulderY - CONFIG.jumpThreshold * T * 0.8;
  b.ducking = cur.shoulderY > bl.shoulderY + CONFIG.duckThreshold * T;
  if (b.jumping) b.lastJump = t;
  if (b.ducking) b.lastDuck = t;
  b._jumpHeld = b.jumping ? b._jumpHeld + dt : 0;
  b._duckHeld = b.ducking ? b._duckHeld + dt : 0;
  // Slowly re-learn "standing" so stepping forward/back doesn't break detection
  const neutral = !b.jumping && !b.ducking;
  const near = Math.abs(cur.shoulderY - bl.shoulderY) < 0.12 * T;
  let k = neutral ? (near ? dt * 0.8 : dt * 0.15) : 0;
  if (b._jumpHeld > 2.5 || b._duckHeld > 2.5) k = 1;  // nobody jumps for 2.5s — the player moved
  k = Math.min(1, k);
  bl.shoulderY += (cur.shoulderY - bl.shoulderY) * k; bl.hipY += (cur.hipY - bl.hipY) * k; bl.torso += (cur.torso - bl.torso) * k;
}

// All visible hands of all players: [{player, name, x, y, prevX, prevY, vx, vy, speed}]
function hands() {
  const out = [];
  for (const b of bodies) {
    if (!b.present) continue;
    for (const n of ['leftHand', 'rightHand']) {
      const p = b.pts[n];
      if (p && (b.mode === 'mouse' || p.vis > 0.3)) out.push({ player: b.index, name: n, x: p.x, y: p.y, prevX: b.prev[n].x, prevY: b.prev[n].y, vx: b.vel[n].x, vy: b.vel[n].y, speed: b.vel[n].speed });
    }
  }
  return out;
}

// ---------------------------------------------------------------- auto-framing
// Maps camera-space points to screen so the player's reach fills the screen. Smoothed slowly, and it ignores
// quick jumps/ducks, so movement still shows on screen.
const view = { ready: false, cx: 0, sy: 0, T: 0, zx: 1, zy: 1, absent: 0 };
function torsoOf(p) {
  const sm = mid(p.leftShoulder, p.rightShoulder), hm = mid(p.leftHip, p.rightHip);
  const hipsOk = (p.leftHip.vis + p.rightHip.vis) / 2 > 0.4;
  return Math.max(10, hipsOk ? U.dist(sm, hm) : U.dist(p.leftShoulder, p.rightShoulder) * 1.35);
}
function frameSets(sets, dt) {
  if (!CONFIG.autoFrame) return sets;
  if (!sets.length) { view.absent += dt; if (view.absent > 2) view.ready = false; return sets; }
  view.absent = 0;
  const ms = sets.map((p) => ({ x: (p.leftShoulder.x + p.rightShoulder.x) / 2, y: (p.leftShoulder.y + p.rightShoulder.y) / 2, T: torsoOf(p) }));
  const cx = ms.reduce((a, m) => a + m.x, 0) / ms.length, sy = ms.reduce((a, m) => a + m.y, 0) / ms.length, T = ms.reduce((a, m) => a + m.T, 0) / ms.length;
  if (!view.ready) { Object.assign(view, { ready: true, cx, sy, T }); }
  else {
    const k = Math.min(1, dt * 0.8);
    const neutral = Math.abs(sy - view.sy) < 0.25 * view.T && Math.abs(T - view.T) < 0.25 * view.T;
    view.cx += (cx - view.cx) * k;
    view.sy += (sy - view.sy) * (neutral ? k : Math.min(1, dt * 0.08));
    view.T += (T - view.T) * (neutral ? k * 0.5 : Math.min(1, dt * 0.05));
  }
  // Reach box: shoulders ±1.6 torso sideways, 1.6 torso up to 1.2 down  ->  almost the whole screen
  let zy = (0.36 * H / view.T) * CONFIG.reach;
  let zx = Math.min((0.46 * W / (1.6 * view.T)) * CONFIG.reach, zy * 1.4);
  if (ms.length > 1) { // two players: place them about a quarter-screen either side of centre
    const spread = Math.max(...ms.map((m) => Math.abs(m.x - view.cx)), 1e-3);
    if (spread * zx > 0.27 * W) { const f = (0.27 * W) / (spread * zx); zx *= f; zy *= f; }
  }
  view.zx = U.clamp(zx, 0.5, 10); view.zy = U.clamp(zy, 0.5, 10);
  const ax = W / 2, ay = H * 0.38;
  return sets.map((p) => {
    const out = {};
    for (const n in p) out[n] = { x: ax + (p[n].x - view.cx) * view.zx, y: ay + (p[n].y - view.sy) * view.zy, vis: p[n].vis };
    return out;
  });
}
function applyViewTransform(ctx) { // same mapping, for drawing the webcam image behind the player
  if (!CONFIG.autoFrame || !view.ready) return;
  ctx.translate(W / 2, H * 0.38); ctx.scale(view.zx, view.zy); ctx.translate(-view.cx, -view.sy);
}

// Match detected people to player slots so players don't swap between frames
function assignPoses(sets, dt, t) {
  const p0 = bodies[0], p1 = bodies[1];
  if (!sets.length) { updateBody(p0, null, dt, t); updateBody(p1, null, dt, t); return; }
  const centre = (pts) => mid(pts.leftShoulder, pts.rightShoulder);
  const d = (b, pts) => b.present && b.shoulderMid ? U.dist(b.shoulderMid, centre(pts)) : Math.abs(centre(pts).x - W / 2) + 1e6;
  if (sets.length === 1) {
    const a = sets[0];
    if (p1.present && !p0.present) { updateBody(p1, a, dt, t); updateBody(p0, null, dt, t); }
    else if (p1.present && d(p1, a) < d(p0, a)) { updateBody(p1, a, dt, t); updateBody(p0, null, dt, t); }
    else { updateBody(p0, a, dt, t); updateBody(p1, null, dt, t); }
    return;
  }
  const [a, c] = sets;
  if (d(p0, a) + d(p1, c) <= d(p0, c) + d(p1, a)) { updateBody(p0, a, dt, t); updateBody(p1, c, dt, t); }
  else { updateBody(p0, c, dt, t); updateBody(p1, a, dt, t); }
}

// Convert normalised landmarks (0..1, camera image space) to mirrored screen pixels
function landmarksToPoints(lms, rect) {
  const points = {};
  for (const n in LANDMARKS) {
    const lm = lms[LANDMARKS[n]];
    points[n] = { x: rect.x + (1 - lm.x) * rect.w, y: rect.y + lm.y * rect.h, vis: lm.visibility == null ? 1 : lm.visibility };
  }
  if ((points.leftShoulder.vis + points.rightShoulder.vis) / 2 < CONFIG.minVisibility) return null;
  return points;
}

// ---------------------------------------------------------------- camera + pose tracker
let currentDeviceId = null;
try { currentDeviceId = localStorage.getItem('homeArcadeCam'); } catch (e) {}

async function startCamera(deviceId) {
  if (video.srcObject) video.srcObject.getTracks().forEach((tr) => tr.stop());
  const vc = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
  if (deviceId) vc.deviceId = { exact: deviceId };
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: vc, audio: false }); }
  catch (e) { if (!deviceId) throw e; delete vc.deviceId; stream = await navigator.mediaDevices.getUserMedia({ video: vc, audio: false }); }
  video.srcObject = stream;
  await video.play();
  const track = stream.getVideoTracks()[0];
  currentDeviceId = track.getSettings().deviceId || null;
  return track.label;
}

async function cycleCamera() {
  try {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    if (!cams.length) { banner('No cameras found'); return; }
    const i = cams.findIndex((c) => c.deviceId === currentDeviceId);
    const next = cams[(i + 1) % cams.length];
    const label = await startCamera(next.deviceId);
    try { localStorage.setItem('homeArcadeCam', currentDeviceId); } catch (e) {}
    banner('Camera: ' + (label || next.label || 'camera ' + ((i + 1) % cams.length + 1)));
    if (!tracker.ready) { banner('Loading body tracking…'); await tracker.init(); }
    setMode('camera'); stopPhoneLink();
  } catch (e) { banner('Could not switch camera: ' + e.message); }
}

const tracker = {
  landmarker: null, ready: false, lastVideoTime: -1, lastDet: 0,
  async init() {
    const vision = await import(`${MP_BASE()}/vision_bundle.mjs`);
    const fileset = await vision.FilesetResolver.forVisionTasks(`${MP_BASE()}/wasm`);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URLS[CONFIG.model] || MODEL_URLS.lite, delegate },
      runningMode: 'VIDEO', numPoses: CONFIG.players,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { this.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
    catch (e) { console.warn('GPU delegate unavailable, using CPU', e); this.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
    this.ready = true;
  },
  // returns {sets:[points...], dt} when a new camera frame was processed, else null
  detect(nowMs) {
    if (!this.ready || video.readyState < 2 || video.currentTime === this.lastVideoTime) return null;
    this.lastVideoTime = video.currentTime;
    let res;
    try { res = this.landmarker.detectForVideo(video, nowMs); } catch (e) { console.warn(e); return null; }
    const dt = this.lastDet ? (nowMs - this.lastDet) / 1000 : 1 / 30;
    this.lastDet = nowMs;
    S.detFps = S.detFps * 0.9 + (1 / Math.max(dt, 1e-3)) * 0.1;
    const r = videoRect();
    const sets = ((res && res.landmarks) || []).map((lms) => landmarksToPoints(lms, r)).filter(Boolean);
    return { sets, dt };
  },
};

function videoRect() {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const s = Math.max(W / vw, H / vh), dw = vw * s, dh = vh * s;
  return { x: (W - dw) / 2, y: (H - dh) / 2, w: dw, h: dh };
}

// ---------------------------------------------------------------- phone-as-camera link (TV side)
// Protocol (phone -> TV, binary Float32Array): [version=1, aspect(w/h), nPoses, then nPoses x 33 x (x, y, visibility)]
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const link = { peer: null, conn: null, code: null, status: 'idle', connected: false, latest: null, fresh: false, lastData: 0, retryTimer: 0, info: '' };
function pairCode() {
  let c = params.get('code');
  if (!c) { try { c = localStorage.getItem('homeArcadeTvCode'); } catch (e) {} }
  if (!c || !/^[A-Z]{4}$/.test(c)) { c = ''; for (let i = 0; i < 4; i++) c += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]; }
  try { localStorage.setItem('homeArcadeTvCode', c); } catch (e) {}
  return c;
}
function loadScript(src) {
  return new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(el); });
}
async function startPhoneLink() {
  if (video.srcObject) { video.srcObject.getTracks().forEach((tr) => tr.stop()); video.srcObject = null; }
  setMode('phone');
  link.code = link.code || pairCode();
  if (!link.connected) S.scene = 'pairing';
  try {
    if (!window.Peer) await loadScript('vendor/peerjs.min.js');
    if (!window.qrcode) await loadScript('vendor/qrcode.js');
  } catch (e) { link.status = 'error'; link.info = e.message; return; }
  buildQr();
  if (!link.peer) connectPeer();
}
function stopPhoneLink() {
  clearTimeout(link.retryTimer);
  if (link.peer) { try { link.peer.destroy(); } catch (e) {} }
  link.peer = null; link.conn = null; link.connected = false; link.status = 'idle';
}
function scheduleReconnect(ms) {
  clearTimeout(link.retryTimer);
  link.retryTimer = setTimeout(() => { if (link.peer) { try { link.peer.destroy(); } catch (e) {} link.peer = null; } if (body.mode === 'phone') connectPeer(); }, ms);
}
function connectPeer() {
  link.status = 'connecting';
  const peer = new window.Peer(CONFIG.codePrefix + link.code, { ...CONFIG.peer, debug: 1 });
  link.peer = peer;
  peer.on('open', () => { link.status = 'waiting'; });
  peer.on('connection', (conn) => {
    if (link.conn && link.conn !== conn) { try { link.conn.close(); } catch (e) {} }
    link.conn = conn;
    conn.on('open', () => {
      link.connected = true; link.status = 'connected'; link.lastData = performance.now();
      Sfx.play('go'); banner('📱 Phone connected', 3);
      if (S.scene === 'pairing') goMenu();
    });
    conn.on('data', onPhoneData);
    const lost = () => { if (link.conn !== conn) return; link.conn = null; link.connected = false; link.status = 'waiting'; link.latest = null; link.fresh = false; banner('Phone disconnected — waiting for it to reconnect…', 6); };
    conn.on('close', lost); conn.on('error', lost);
  });
  peer.on('disconnected', () => { if (link.peer === peer && !peer.destroyed) { try { peer.reconnect(); } catch (e) { scheduleReconnect(3000); } } });
  peer.on('error', (e) => {
    console.warn('peer error', e.type, e);
    if (e.type === 'unavailable-id') { link.status = 'retrying'; link.info = 'Pairing code still in use (did this page reload?) — retrying…'; scheduleReconnect(4000); }
    else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { link.status = 'offline'; link.info = 'Cannot reach the pairing server — check internet. Retrying…'; scheduleReconnect(5000); }
  });
}
// ---------------------------------------------------------------- settings sent to the phone
// The data channel is unreliable (no retransmits), so each change is resent until the phone reports it back.
function sendPhoneSetting(key, value) {
  link.pending = link.pending || {}; link.pending[key] = { value, tries: 0 };
  flushPhoneSettings();
}
function flushPhoneSettings() {
  clearTimeout(link.pendingTimer);
  const p = link.pending || {}, keys = Object.keys(p);
  if (!keys.length || !link.connected || !link.conn) return;
  const msg = { type: 'set' };
  for (const k of keys) { msg[k] = p[k].value; if (++p[k].tries > 8) delete p[k]; }
  try { link.conn.send(JSON.stringify(msg)); } catch (e) {}
  link.pendingTimer = setTimeout(flushPhoneSettings, 1200);
}
function settleSettings() {
  const p = link.pending || {}, ps = link.phoneState || {};
  for (const k of Object.keys(p)) if (String(ps[k]) === String(p[k].value)) delete p[k];
}
function phoneValue(key) {   // what the TV shows: the pending value while it's being applied, else what the phone reported
  const p = link.pending && link.pending[key];
  return p ? p.value : link.phoneState ? link.phoneState[key] : undefined;
}

function onPhoneData(data) {
  if (typeof data === 'string') {
    try {
      const m = JSON.parse(data);
      if (m.type === 'hello' || m.type === 'state') {
        // phone reports its own settings (players, camera, tracking model); older phone pages only send reach/run
        if (m.players || m.model || m.facing) link.phoneState = { players: +m.players || 1, model: m.model || 'lite', facing: m.facing || 'environment' };
        if (m.type === 'hello') {
          link.pending = {};
          // the TV's ⚙️ Settings own the player count: push it to the phone if it differs
          if (link.phoneState && link.phoneState.players !== CONFIG.players) sendPhoneSetting('players', CONFIG.players);
        }
        settleSettings();
      }
      if (m.type === 'hello') {
        link.info = m.device || '';
        if (m.reach && !params.get('reach')) { CONFIG.reach = U.clamp(+m.reach, 0.5, 2.5); try { localStorage.setItem('homeArcadeReach', CONFIG.reach); } catch (e) {} }
        if (m.run && !params.get('run')) { CONFIG.runSensitivity = U.clamp(+m.run, 0.5, 3); try { localStorage.setItem('homeArcadeRun', CONFIG.runSensitivity); } catch (e) {} }
      }
    } catch (e) {}
    return;
  }
  if (data instanceof Blob) { data.arrayBuffer().then(onPhoneData); return; }
  const buf = data instanceof ArrayBuffer ? data : (data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : null);
  if (!buf) return;
  const f = new Float32Array(buf);
  if (f[0] !== 1) return;
  const aspect = f[1], n = Math.min(2, f[2] | 0), poses = [];
  for (let p = 0; p < n; p++) {
    const lms = [];
    for (let i = 0; i < 33; i++) { const o = 3 + p * 99 + i * 3; lms.push({ x: f[o], y: f[o + 1], visibility: f[o + 2] }); }
    poses.push(lms);
  }
  const now = performance.now();
  const dt = link.lastData ? (now - link.lastData) / 1000 : 1 / 30;
  link.lastData = now;
  S.detFps = S.detFps * 0.9 + (1 / Math.max(dt, 1e-3)) * 0.1;
  link.latest = { aspect, poses, dt }; link.fresh = true;
}
// Fit the phone's camera frame onto the screen: fill the screen for landscape, fit height for portrait
function phoneRect(aspect) {
  const sa = W / H;
  if (aspect >= 1) { const s = Math.max(W / aspect, H); const w = s * aspect, h = s; return { x: (W - w) / 2, y: (H - h) / 2, w, h }; }
  const h = H, w = H * aspect;   // portrait phone: fit height (auto-framing takes care of reach)
  return { x: (W - w) / 2, y: 0, w, h };
}
let qrCanvas = null;
function buildQr() {
  if (qrCanvas || !window.qrcode) return;
  const url = new URL('phone.html', location.href); url.hash = link.code;
  const qr = window.qrcode(0, 'M'); qr.addData(url.href); qr.make();
  const n = qr.getModuleCount(), cell = 8, pad = 4;
  qrCanvas = document.createElement('canvas'); qrCanvas.width = qrCanvas.height = (n + pad * 2) * cell;
  const c = qrCanvas.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, qrCanvas.width, qrCanvas.height); c.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect((k + pad) * cell, (r + pad) * cell, cell, cell);
  link.url = url.href;
}
function drawPairing() {
  g.save(); g.textBaseline = 'middle';
  g.textAlign = 'center'; g.font = U.font(H * 0.025, 800); g.fillStyle = '#00e0ff'; g.fillText('YOUR PHONE IS THE CAMERA', W / 2, H * 0.09);
  g.font = U.font(H * 0.07, 900); g.fillStyle = '#fff'; g.fillText('Play Home Arcade on this TV', W / 2, H * 0.17);
  const qs = H * 0.42, qx = W * 0.1, qy = H * 0.28;
  if (qrCanvas) { g.imageSmoothingEnabled = false; g.drawImage(qrCanvas, qx, qy, qs, qs); g.imageSmoothingEnabled = true; }
  else { g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(qx, qy, qs, qs); }
  const tx = qx + qs + W * 0.05; g.textAlign = 'left';
  const step = (n, text, y) => { g.font = U.font(H * 0.03, 800); g.fillStyle = '#ffe66d'; g.fillText(n, tx, y); g.fillStyle = '#fff'; g.font = U.font(H * 0.03, 500); g.fillText(text, tx + H * 0.05, y); };
  step('1', 'On your phone, scan the code — or open the phone page and type:', H * 0.32);
  const bw = H * 0.1, gap = H * 0.02;
  for (let i = 0; i < 4; i++) {
    const x = tx + H * 0.05 + i * (bw + gap), y = H * 0.37;
    U.roundRect(g, x, y, bw, bw * 1.15, 14); g.fillStyle = '#d4ff3a'; g.fill();
    g.fillStyle = '#111'; g.font = U.font(bw * 0.75, 900); g.textAlign = 'center';
    g.fillText((link.code || '????')[i], x + bw / 2, y + bw * 0.6);
  }
  g.textAlign = 'left';
  step('2', 'Lean the phone under the TV, facing the room (sideways is best).', H * 0.58);
  step('3', 'Step back until it sees all of you. Hover a hand on a button to press it.', H * 0.65);
  g.textAlign = 'center'; g.font = U.font(H * 0.028, 600);
  const msg = { idle: 'Starting…', connecting: 'Connecting to pairing server…', waiting: 'Waiting for your phone…', connected: 'Connected!', retrying: link.info, offline: link.info, error: link.info }[link.status] || '';
  g.fillStyle = link.status === 'offline' || link.status === 'error' ? '#ff8080' : 'rgba(255,255,255,0.8)';
  g.fillText(msg, W / 2, H * 0.8);
  if (link.url) { g.font = U.font(H * 0.02, 500); g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillText(link.url, W / 2, H * 0.86); }
  g.fillText('This code stays the same, so a paired phone reconnects by itself next time.', W / 2, H * 0.9);
  g.restore();
}

// ---------------------------------------------------------------- mouse / keyboard test mode
const mouse = { x: 0, y: 0, shift: false };
const keys = new Set();
function fakePoints() {
  const cx = W / 2, sy = H * 0.42, T = H * 0.2;
  const up = keys.has('ArrowUp') ? -0.45 * T : 0;
  const dn = keys.has('ArrowDown') ? 0.7 * T : 0;
  const P = (x, y) => ({ x, y, vis: 1 });
  let lk = keys.has('k') || keys.has('K'), rk = keys.has('l') || keys.has('L');
  if (keys.has('j') || keys.has('J')) { const ph = Math.sin(performance.now() / 1000 * 2 * Math.PI * 2.8); lk = ph > 0.3; rk = ph < -0.3; }
  const lean = (keys.has('ArrowLeft') ? -0.25 : 0) + (keys.has('ArrowRight') ? 0.25 : 0);
  const rw = P(mouse.x, mouse.y);
  const lw = mouse.shift ? P(mouse.x, mouse.y) : P(cx - 0.6 * T, sy + 0.95 * T + dn + up);
  return {
    nose: P(cx, sy - 0.55 * T + dn + up), leftEye: P(cx - 0.08 * T, sy - 0.62 * T + dn + up), rightEye: P(cx + 0.08 * T, sy - 0.62 * T + dn + up),
    leftShoulder: P(cx - 0.4 * T + lean * T, sy + dn + up + lean * 0.3 * T), rightShoulder: P(cx + 0.4 * T + lean * T, sy + dn + up - lean * 0.3 * T),
    leftElbow: P((cx - 0.4 * T + lw.x) / 2 - 0.1 * T, (sy + dn + up + lw.y) / 2), rightElbow: P((cx + 0.4 * T + rw.x) / 2 + 0.1 * T, (sy + dn + up + rw.y) / 2),
    leftWrist: lw, rightWrist: rw, leftIndex: lw, rightIndex: rw,
    leftHip: P(cx - 0.25 * T, sy + T + dn * 0.6 + up), rightHip: P(cx + 0.25 * T, sy + T + dn * 0.6 + up),
    leftKnee: lk ? P(cx - 0.35 * T, sy + 1.05 * T + up) : P(cx - 0.27 * T, sy + 1.55 * T + dn * 0.3 + up),
    rightKnee: rk ? P(cx + 0.35 * T, sy + 1.05 * T + up) : P(cx + 0.27 * T, sy + 1.55 * T + dn * 0.3 + up),
    leftAnkle: P(cx - 0.28 * T, sy + 2.1 * T + up), rightAnkle: P(cx + 0.28 * T, sy + 2.1 * T + up),
  };
}
function setMouseMode(reason) { setMode('mouse'); if (reason) banner(reason, 10); }

canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.shift = e.shiftKey; });
// Browsers keep sound off until the first button press / click / tap on the page. Any of these turns it on.
for (const ev of ['pointerdown', 'touchstart', 'keydown', 'click']) window.addEventListener(ev, () => Sfx.ensure(), { capture: true, passive: true });
function soundBlocked() { return !Sfx.ctx || Sfx.ctx.state !== 'running'; }

canvas.addEventListener('mousedown', (e) => {
  Sfx.ensure();
  if (S.scene === 'menu' && e.clientY < H * 0.16 && Math.abs(e.clientX - W / 2) < W * 0.2) {   // secret: 5 quick taps on the title
    const t = performance.now(); titleTaps = [...titleTaps.filter((x) => t - x < 3000), t];
    if (titleTaps.length >= 5) { titleTaps = []; setGrownup(!grownup); }
    return;
  }
  for (const btn of currentButtons()) {
    if (e.clientX >= btn.x && e.clientX <= btn.x + btn.w && e.clientY >= btn.y && e.clientY <= btn.y + btn.h) { Sfx.play('select'); btn.onSelect(); return; }
  }
});
window.addEventListener('keyup', (e) => { keys.delete(e.key); mouse.shift = e.shiftKey; });
window.addEventListener('keydown', (e) => {
  keys.add(e.key); mouse.shift = e.shiftKey; Sfx.ensure();
  if (['ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
  const k = e.key.toLowerCase();
  if (S.scene === 'menu' && k.startsWith('arrow')) {
    secretKeys = [...secretKeys, k].slice(-SECRET.length);
    if (secretKeys.join() === SECRET.join()) { secretKeys = []; setGrownup(!grownup); return; }
  }
  if (k === 'f') { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); else document.exitFullscreen(); }
  else if (k === 'v') cycleVideoMode();
  else if (k === 's') { S.skeleton = !S.skeleton; }
  else if (k === 'd') { S.debug = !S.debug; }
  else if (k === 'c') { cycleCamera(); }
  else if (k === 'm') {
    if (body.mode === 'mouse' && tracker.ready) { setMode('camera'); banner('Camera mode', 2); }
    else if (body.mode !== 'mouse') setMouseMode('Mouse mode: mouse = right hand, Shift = both hands, ↑ jump, ↓ duck, K/L knees');
  }
  else if (k === 't') { startPhoneLink(); }
  else if (k === 'n') { Sfx.ensure(); Music.setOn(!Music.on); }
  else if (k === '[' || k === ']' || k === '-' || k === '=') {
    CONFIG.reach = U.clamp(Math.round((CONFIG.reach + (k === ']' || k === '=' ? 0.1 : -0.1)) * 10) / 10, 0.5, 2.5);
    try { localStorage.setItem('homeArcadeReach', CONFIG.reach); } catch (e) {}
    banner(`Reach ${CONFIG.reach.toFixed(1)}  (higher = smaller arm movements)`, 2);
  }
  else if (k === 'q') { S.lowRes = !S.lowRes; S.autoLow = false; resize(); banner(S.lowRes ? 'Graphics: performance' : 'Graphics: sharp', 2); }
  else if (k === 'escape' || k === 'backspace') { if (S.scene === 'menu' && S.cat) closeCategory(); else if (S.scene !== 'pairing' || link.connected) goMenu(); }
  else if (k === 'p' || (k === ' ' && S.scene === 'playing')) { if (S.scene === 'playing') S.paused = !S.paused; }
  else if (S.scene === 'menu') {
    const nav = menuButtons().filter((b) => b.nav), tiles = nav.filter((b) => (S.cat ? b.game : b.cat));   // home: 1-5 = groups; in a group: 1-6 = games
    if (/^[1-9]$/.test(k) && tiles[+k - 1]) tiles[+k - 1].onSelect();
    else if (k === 'arrowright' || k === 'arrowdown') S.menuFocus = (S.menuFocus + 1) % nav.length;
    else if (k === 'arrowleft' || k === 'arrowup') S.menuFocus = (S.menuFocus - 1 + nav.length) % nav.length;
    else if ((k === 'enter' || k === ' ') && nav[S.menuFocus]) nav[S.menuFocus].onSelect();
  } else if (S.scene === 'settings') {
    const n = settingItems().length;
    if (k === 'arrowright') S.setFocus = (S.setFocus + 1) % n;
    else if (k === 'arrowleft') S.setFocus = (S.setFocus - 1 + n) % n;
    else if (k === 'arrowdown') S.setFocus = Math.min(n - 1, S.setFocus + 3);
    else if (k === 'arrowup') S.setFocus = Math.max(0, S.setFocus - 3);
    else if (k === 'enter' || k === ' ') { const b = settingsButtons()[S.setFocus]; if (b) { Sfx.play('select'); b.onSelect(); } }
  } else if (S.scene === 'level') {
    const n = S.game.levels.length;
    if (/^[1-9]$/.test(k) && +k <= n) startGame(S.game, +k - 1);
    else if (k === 'arrowright') S.levelFocus = (S.levelFocus + 1) % n;
    else if (k === 'arrowleft') S.levelFocus = (S.levelFocus - 1 + n) % n;
    else if (k === 'enter' || k === ' ') startGame(S.game, S.levelFocus);
  } else if (S.scene === 'results' && (k === 'enter' || k === ' ')) startGame(S.game);
  else if (S.scene === 'pairing' && (k === 'enter' || k === ' ')) { if (link.connected) goMenu(); }
});

// ---------------------------------------------------------------- effects
const particles = [], floats = [];
function burst(x, y, color = '#fff', n = 16, speed = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = U.rand(H * 0.15, H * 0.6) * speed;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - H * 0.1, life: U.rand(0.4, 0.9), max: 0.9, color, size: U.rand(3, 8) });
  }
}
function floatText(text, x, y, color = '#fff', size = 0) {
  floats.push({ text: String(text), x, y, vy: -H * 0.12, life: 1.1, color, size: size || H * 0.045 });
}

// ---------------------------------------------------------------- game API handed to every game
const api = {
  get w() { return W; }, get h() { return H; },
  get now() { return performance.now() / 1000; },   // same clock as body.lastJump / lastDuck
  get body() { return body; },
  get bodies() { return bodies; },               // [player1, player2] — check .present
  get lowQuality() { return S.lowRes; },
  get musicOn() { return Music.on && !!Music.style; },
  get best() { return S.game ? S.best[S.game.id] || 0 : 0; },   // this game's saved best score
  get players() { return bodies.filter((b) => b.present).length; },
  elapsed: 0, score: 0, level: 0, levelName: '', status: '', state: {}, config: CONFIG,
  hands,
  addScore(n, x, y, color) { api.score = Math.max(0, api.score + n); if (x != null) floatText((n > 0 ? '+' : '') + n, x, y, color || (n >= 0 ? '#fff' : '#ff6b6b')); },
  end() { endGame(); },
  sfx: (name) => Sfx.play(name),
  tone: (...a) => Sfx.tone(...a),
  burst, floatText,
  flash(color = 'rgba(255,255,255,0.4)', secs = 0.35) { S.flash = color; S.flashT = secs; },
  shake(amount = 12) { S.shakeA = Math.max(S.shakeA, amount); },
  ...U,
};

function safe(fn) { try { return fn(); } catch (e) { console.error(e); S.error = (S.game ? S.game.id + ': ' : '') + e.message; banner('Game error: ' + S.error, 8); return undefined; } }

// ---------------------------------------------------------------- scenes
// Games can offer difficulty levels: levels: ['Easy', 'Medium', 'Hard', 'Very hard'] (first = default).
// Picking the game shows a level screen; the game reads api.level (0, 1, 2…) and api.levelName in setup().
function chooseGame(def) {
  if (!def.levels || !def.levels.length) { startGame(def); return; }
  S.game = def; S.scene = 'level'; S.levelFocus = 0; S.hover = {}; Sfx.play('select');
}
function levelButtons() {
  const L = S.game.levels, n = L.length, gap = W * 0.025, bw = Math.min((W * 0.84 - gap * (n - 1)) / n, H * 0.42), bh = H * 0.3;
  const x0 = (W - (n * bw + (n - 1) * gap)) / 2;
  const icons = S.game.levelIcons || ['🙂', '😤', '🔥', '💀', '👑', '⚡'];   // games can give their own (e.g. modes)
  const btns = L.map((name, i) => ({ id: 'lv' + i, x: x0 + i * (bw + gap), y: H * 0.3, w: bw, h: bh, icon: icons[i] || '⭐', label: name + (i === 0 && !S.game.levelIcons ? ' (default)' : ''), focus: i === S.levelFocus, onSelect: () => startGame(S.game, i) }));
  btns.push({ id: 'back', x: W * 0.03, y: H * 0.045, w: W * 0.12, h: H * 0.15, icon: '🏠', label: 'Back', onSelect: goMenu });
  return btns;
}
function drawLevelSelect() {
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, W, H);
  bigText(`${S.game.emoji || ''} ${S.game.title}`, H * 0.1, H * 0.07, '#fff');
  bigText(S.game.levelPrompt || 'Choose difficulty', H * 0.2, H * 0.04, 'rgba(255,255,255,0.8)', 600);
  for (const b of levelButtons()) drawButton(b);
}
// ---------------------------------------------------------------- ⚙️ Settings (TV), change anything while connected
function storeNum(key, v) { try { localStorage.setItem(key, v); } catch (e) {} }
const EASE = [[1, 'Normal'], [1.3, 'Easier'], [1.6, 'Easiest']], JOG = [[1, 'Normal'], [1.4, 'Easier'], [1.8, 'Easiest']];
function nextOf(list, cur) { const i = list.findIndex(([v]) => Math.abs(v - cur) < 0.05); return list[(i + 1) % list.length]; }
function labelOf(list, cur) { const f = list.find(([v]) => Math.abs(v - cur) < 0.05); return f ? f[1] : cur.toFixed(1); }
function settingItems() {
  const phone = body.mode === 'phone' && link.connected;
  const items = [
    { id: 'players', icon: CONFIG.players === 2 ? '👥' : '🧍', name: 'Players', value: CONFIG.players === 2 ? '2 players' : '1 player',
      next() {
        CONFIG.players = CONFIG.players === 2 ? 1 : 2; storeNum('homeArcadePlayers', CONFIG.players);
        if (link.connected) sendPhoneSetting('players', CONFIG.players);
        if (tracker.landmarker) tracker.landmarker.setOptions({ numPoses: CONFIG.players }).catch(() => {});
      } },
    { id: 'reach', icon: '💪', name: 'Arm reach', value: labelOf(EASE, CONFIG.reach), hint: 'Easier = smaller arm moves (kids)',
      next() { CONFIG.reach = nextOf(EASE, CONFIG.reach)[0]; storeNum('homeArcadeReach', CONFIG.reach); } },
    { id: 'jog', icon: '🏃', name: 'Jogging effort', value: labelOf(JOG, CONFIG.runSensitivity), hint: 'Easier = small steps count',
      next() { CONFIG.runSensitivity = nextOf(JOG, CONFIG.runSensitivity)[0]; storeNum('homeArcadeRun', CONFIG.runSensitivity); } },
  ];
  if (phone) {
    const facing = phoneValue('facing') || 'environment', model = phoneValue('model') || 'lite';
    items.push(
      { id: 'facing', icon: '📱', name: 'Phone camera', value: facing === 'user' ? 'Front' : 'Back', hint: link.phoneState ? 'Back camera is sharper' : 'Update the phone page to change this',
        next() { if (link.phoneState) sendPhoneSetting('facing', facing === 'user' ? 'environment' : 'user'); } },
      { id: 'model', icon: '🎯', name: 'Tracking', value: model === 'full' ? 'Accurate' : 'Fast', hint: 'Accurate needs a newer phone',
        next() { if (link.phoneState) sendPhoneSetting('model', model === 'full' ? 'lite' : 'full'); } });
  } else if (body.mode === 'camera') {
    items.push({ id: 'video', icon: ['📷', '🖼️', '🙈'][S.videoMode], name: 'Camera picture', value: ['Full', 'Small', 'Off'][S.videoMode], next: cycleVideoMode });
  }
  items.push({ id: 'music', icon: Music.on ? '🎵' : '🔇', name: 'Music', value: Music.on ? 'On' : 'Off', next: () => Music.setOn(!Music.on) });
  return items;
}
function settingsButtons() {
  const items = settingItems(), n = items.length, cols = 3, rows = Math.ceil(n / cols), gap = W * 0.025;
  const tw = Math.min((W * 0.8 - gap * (cols - 1)) / cols, H * 0.42), th = Math.min(H * 0.21, (H * 0.5 - gap * (rows - 1)) / rows);
  const x0 = (W - (cols * tw + (cols - 1) * gap)) / 2, y0 = H * 0.2;
  const btns = items.map((it, i) => ({ id: 'set:' + it.id, x: x0 + (i % cols) * (tw + gap), y: y0 + Math.floor(i / cols) * (th + gap), w: tw, h: th,
    setting: it, cycle: true, focus: i === S.setFocus, onSelect: () => { it.next(); banner(`${it.name}: ${settingItems().find((x) => x.id === it.id).value}`, 1.5); } }));
  btns.push({ id: 'back', x: W * 0.03, y: H * 0.045, w: W * 0.12, h: H * 0.15, icon: '🏠', label: 'Done', onSelect: goMenu });
  return btns;
}
function drawSettings() {
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, W, H);
  bigText('⚙️ Settings', H * 0.1, H * 0.07, '#fff');
  bigText('Hover a setting to change it · move away and back to change again', H * 0.165, H * 0.028, 'rgba(255,255,255,0.7)', 500);
  for (const b of settingsButtons()) drawButton(b);
  const pend = link.pending && Object.keys(link.pending).length;
  if (body.mode === 'phone') bigText(link.connected ? (pend ? '📱 Sending to phone…' : `📱 Phone connected${link.info ? ' · ' + link.info : ''}`) : '📱 Phone not connected', H * 0.8, H * 0.03, pend ? '#ffe66d' : 'rgba(255,255,255,0.75)', 600);
}
function bestKey(def, level) { return def.levels && level ? `${def.id}:${level}` : def.id; }
function startGame(def, level) {
  if (level != null) api.level = level;
  else if (S.game !== def) api.level = 0;
  api.levelName = def.levels ? def.levels[api.level] || def.levels[0] : '';
  S.game = def; S.scene = 'countdown'; S.countdown = def.calibrate ? 4 : 3; S.paused = false; S.autoPaused = false;
  recordPlay(def);
  api.state = {}; api.score = 0; api.status = ''; api.elapsed = 0; particles.length = 0; floats.length = 0; S.hover = {};
  safe(() => def.setup && def.setup(api));
  Sfx.play('select');
}
function fmtScore(def, v) { return def && def.formatScore ? safe(() => def.formatScore(v)) : String(v); }
function isBetter(def, v, prev) {
  if (!v) return false;
  if (!prev) return true;
  return def.lowerIsBetter ? v < prev : v > prev;
}
function endGame() {
  if (S.scene !== 'playing') return;
  const id = bestKey(S.game, api.level), prev = S.best[id] || 0, better = isBetter(S.game, api.score, prev);
  S.lastResult = { score: api.score, best: better ? api.score : prev, isBest: better, extra: (S.game.summary && safe(() => S.game.summary(api))) || '' };
  if (better && !S.game.noBestFor?.(api)) { S.best[id] = api.score; saveBest(); }
  S.scene = 'results'; S.resultsT = 0; S.hover = {};
  Sfx.play('end');
}
function openSettings() { S.scene = 'settings'; S.setFocus = 0; S.hover = {}; S.hoverLock = null; }
function goMenu() { if (grownup && !GROWNUP_ALWAYS) { grownup = false; S.menuFocus = 0; if (S.cat === 'grownup') S.cat = null; } S.scene = 'menu'; S.game = null; S.hover = {}; S.paused = false; }

// hover-to-press buttons (work with hands, mouse click, or keyboard)
function openCategory(id) { S.cat = id; S.page = 0; S.menuFocus = 0; S.hover = {}; S.hoverLock = null; Sfx.play('select'); }
function closeCategory() { S.cat = null; S.menuFocus = 0; S.hover = {}; S.hoverLock = null; }
function flipPage(d) {
  const pages = Math.ceil(gamesIn(S.cat).length / PAGE_SIZE);
  S.page = (S.page + d + pages) % pages; S.menuFocus = 0; S.hover = {}; Sfx.play('select');
}
function menuButtons() {
  const btns = [];
  if (S.cat && !gamesIn(S.cat).length) S.cat = null;
  if (!S.cat) {
    // ---- home: "Play again" row + big category tiles (everything inside the easy-reach band)
    const recent = recentGames(4), cats = visibleCategories(), gap = W * 0.025;
    if (recent.length) {
      const n = recent.length, tw = Math.min(W * 0.19, (W * 0.84 - gap * (n - 1)) / n), th = H * 0.19;
      const x0 = (W - (n * tw + (n - 1) * gap)) / 2;
      recent.forEach((gm, i) => btns.push({ id: 'r:' + gm.id, x: x0 + i * (tw + gap), y: H * 0.23, w: tw, h: th, game: gm, compact: true,
        ribbon: i === 0 && gm.id === plays.last ? '▶ Play again' : (plays.count[gm.id] || 0) >= 3 ? '⭐ Favourite' : '🕑 Recent', nav: true, onSelect: () => chooseGame(gm) }));
    }
    const n = cats.length, tw = Math.min(W * 0.22, (W * 0.9 - gap * (n - 1)) / n), th = recent.length ? H * 0.23 : H * 0.34;
    const x0 = (W - (n * tw + (n - 1) * gap)) / 2, y = recent.length ? H * 0.46 : H * 0.27;
    cats.forEach((c, i) => btns.push({ id: 'c:' + c.id, x: x0 + i * (tw + gap), y, w: tw, h: th, cat: c, count: gamesIn(c.id).length, nav: true, onSelect: () => openCategory(c.id) }));
  } else {
    // ---- one category: up to 6 big games per page, page arrows when there are more
    const list = gamesIn(S.cat), pages = Math.ceil(list.length / PAGE_SIZE);
    S.page = Math.min(S.page || 0, pages - 1);
    const page = list.slice(S.page * PAGE_SIZE, S.page * PAGE_SIZE + PAGE_SIZE);
    const cols = Math.min(3, page.length), rows = Math.ceil(page.length / 3), gap = W * 0.025;
    const tw = Math.min(W * 0.25, H * 0.42), th = Math.min(H * 0.22, rows === 1 ? H * 0.34 : H * 0.22);
    const x0 = (W - (cols * tw + (cols - 1) * gap)) / 2, y0 = rows === 1 ? H * 0.27 : H * 0.22;
    btns.push({ id: 'back', x: W * 0.03, y: H * 0.045, w: W * 0.12, h: H * 0.15, icon: '🏠', label: 'Back', nav: true, onSelect: closeCategory });
    page.forEach((gm, i) => btns.push({ id: 'g:' + gm.id, x: x0 + (i % 3) * (tw + gap), y: y0 + Math.floor(i / 3) * (th + gap), w: tw, h: th, game: gm, nav: true, onSelect: () => chooseGame(gm) }));
    if (pages > 1) {
      btns.push({ id: 'prev', x: W * 0.015, y: H * 0.27, w: W * 0.07, h: H * 0.3, icon: '◀', label: '', arrow: true, cycle: true, nav: true, onSelect: () => flipPage(-1) });
      btns.push({ id: 'next', x: W * 0.915, y: H * 0.27, w: W * 0.07, h: H * 0.3, icon: '▶', label: '', arrow: true, cycle: true, nav: true, onSelect: () => flipPage(1) });
    }
  }
  const nav = btns.filter((b) => b.nav);
  if (S.menuFocus >= nav.length) S.menuFocus = 0;
  nav.forEach((b, i) => { b.focus = i === S.menuFocus; });
  btns.push({ id: 'settings', x: W * 0.75, y: H * 0.045, w: W * 0.1, h: H * 0.13, icon: '⚙️', label: 'Settings', onSelect: openSettings });
  btns.push({ id: 'music', x: W * 0.87, y: H * 0.045, w: W * 0.1, h: H * 0.13, icon: Music.on ? '🎵' : '🔇', label: Music.on ? 'Music on' : 'Music off', onSelect: () => Music.setOn(!Music.on) });
  return btns;
}
function resultButtons() {
  const bw = W * 0.22, bh = H * 0.22;
  return [
    { id: 'again', x: W * 0.06, y: H * 0.22, w: bw, h: bh, label: 'Play again', icon: '🔁', onSelect: () => startGame(S.game) },
    { id: 'menu', x: W * 0.94 - bw, y: H * 0.22, w: bw, h: bh, label: 'Menu', icon: '🏠', onSelect: goMenu },
  ];
}
function pauseButtons() {
  const bw = W * 0.2, bh = H * 0.2;
  return [
    { id: 'resume', x: W * 0.08, y: H * 0.25, w: bw, h: bh, label: 'Resume', icon: '▶️', onSelect: () => { S.paused = false; } },
    { id: 'quit', x: W * 0.92 - bw, y: H * 0.25, w: bw, h: bh, label: 'Quit', icon: '🏠', onSelect: goMenu },
  ];
}
function currentButtons() {
  if (S.scene === 'menu') return menuButtons();
  if (S.scene === 'results') return resultButtons();
  if (S.scene === 'level') return levelButtons();
  if (S.scene === 'settings') return settingsButtons();
  if (S.scene === 'playing' && S.paused) return pauseButtons();
  return [];
}
// Only a RAISED hand presses buttons, so hands resting at your sides never start things by accident
function pointerHands() {
  return hands().filter((h) => {
    const b = bodies[h.player];
    if (b.mode === 'mouse') return h.name === 'rightHand' || mouse.shift;
    const hipY = b.hipMid ? b.hipMid.y : b.shoulderMid.y + b.torso;
    return h.y < hipY - 0.15 * b.torso;
  });
}
function updateButtons(btns, dt) {
  const hs = pointerHands();
  for (const b of btns) {
    const over = hs.some((p) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (S.hoverLock === b.id) { if (!over) S.hoverLock = null; continue; }   // settings: move away before changing again
    const v = S.hover[b.id] || 0;
    S.hover[b.id] = over ? v + dt / CONFIG.hoverSelectTime : Math.max(0, v - dt * 2);
    if (S.hover[b.id] >= 1) { S.hover = {}; if (b.cycle) S.hoverLock = b.id; Sfx.play('select'); b.onSelect(); return; }
  }
}

// ---------------------------------------------------------------- update
function update(dt) {
  Music.play(wantedMusic());
  Music.setDuck(S.paused || S.autoPaused);
  S.bannerT = Math.max(0, S.bannerT - dt);
  S.flashT = Math.max(0, S.flashT - dt);
  S.shakeA *= Math.pow(0.001, dt);
  for (const p of particles) { p.life -= dt; p.vy += H * 1.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  for (const f of floats) { f.life -= dt; f.y += f.vy * dt; }
  removeDead(particles); removeDead(floats);

  if (S.scene === 'menu') updateButtons(menuButtons(), dt);
  else if (S.scene === 'level') updateButtons(levelButtons(), dt);
  else if (S.scene === 'settings') updateButtons(settingsButtons(), dt);
  else if (S.scene === 'results') { S.resultsT += dt; if (S.resultsT > 1.5) updateButtons(resultButtons(), dt); }
  else if (S.scene === 'countdown') {
    const before = Math.ceil(S.countdown);
    if (body.present || body.mode === 'mouse') S.countdown -= dt;
    if (Math.ceil(S.countdown) !== before && S.countdown > 0 && S.countdown <= 3) Sfx.play('tick');
    if (S.countdown <= 0) { S.scene = 'playing'; Sfx.play('go'); }
  } else if (S.scene === 'playing') {
    S.autoPaused = body.mode !== 'mouse' && !body.present && (body.absentFor > CONFIG.absentPauseAfter || (body.mode === 'phone' && !link.connected));
    // Body gesture to pause: both hands well above your head for 3 seconds
    const nose = body.pts.nose;
    const up = body.present && nose && hands().length === 2 && hands().every((h) => h.y < nose.y - body.torso * 0.5);
    S.handsUpT = up && !S.paused ? S.handsUpT + dt : 0;
    if (S.handsUpT > 3) { S.paused = true; S.handsUpT = 0; S.hover = {}; }
    if (S.paused) { updateButtons(pauseButtons(), dt); return; }
    if (S.autoPaused) return;
    api.elapsed += dt;
    safe(() => S.game.update && S.game.update(api, body, dt));
    if (S.scene === 'playing' && S.game.duration && api.elapsed >= S.game.duration) endGame();
  }
}
function removeDead(arr) { for (let i = arr.length - 1; i >= 0; i--) if (arr[i].life <= 0) arr.splice(i, 1); }

// ---------------------------------------------------------------- drawing
function drawBackground() {
  const grd = g.createLinearGradient(0, 0, W, H);
  grd.addColorStop(0, '#120c2e'); grd.addColorStop(1, '#04203a');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  const hasVideo = body.mode === 'camera' && video.readyState >= 2;
  if (hasVideo && S.videoMode === 0) {
    const r = videoRect();
    g.save(); applyViewTransform(g); g.translate(r.x + r.w, r.y); g.scale(-1, 1); g.drawImage(video, 0, 0, r.w, r.h); g.restore();
    g.fillStyle = 'rgba(10,8,30,0.55)'; g.fillRect(0, 0, W, H);
  }
}
function drawPip() {
  if (body.mode !== 'camera' || video.readyState < 2 || S.videoMode !== 1) return;
  const pw = W * 0.2, ph = pw * (video.videoHeight / video.videoWidth || 0.5625), x = W - pw - 16, y = H - ph - 16;
  g.save(); U.roundRect(g, x, y, pw, ph, 12); g.clip();
  g.translate(x + pw, y); g.scale(-1, 1); g.drawImage(video, 0, 0, pw, ph); g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2; U.roundRect(g, x, y, pw, ph, 12); g.stroke();
}
const HAND_COLORS = [['255,105,180', '0,220,255'], ['255,200,0', '120,255,120']];
function drawSkeleton() {
  if (S.scene === 'playing' && S.game && S.game.showSkeleton === false) return;
  for (const b of bodies) drawOneSkeleton(b);
}
function drawOneSkeleton(body) {
  if (!body.present) return;
  if (S.skeleton) {
    g.save(); g.lineCap = 'round'; g.strokeStyle = (S.scene === 'menu' || S.scene === 'level' || S.scene === 'settings' || S.scene === 'results') ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.55)'; g.lineWidth = Math.max(4, H * 0.008);
    for (const [a, b] of BONES) {
      const p = body.pts[a], q = body.pts[b];
      if (!p || !q || (body.mode === 'camera' && (p.vis < 0.4 || q.vis < 0.4))) continue;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
    }
    const n = body.pts.nose;
    if (n) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(n.x, n.y, body.torso * 0.22, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  if (S.scene !== 'playing' || !S.game || S.game.showHands !== false) {
    const uiScene = S.scene === 'menu' || S.scene === 'level' || S.scene === 'settings' || S.scene === 'results' || S.paused;
    const active = uiScene ? new Set(pointerHands().map((x) => x.player + x.name)) : null;
    for (const h of hands().filter((x) => x.player === body.index)) {
      const col = HAND_COLORS[body.index][h.name === 'leftHand' ? 0 : 1];
      g.globalAlpha = !active || active.has(h.player + h.name) ? 1 : 0.3;   // resting hands are faded on menus
      const r = Math.max(14, H * 0.025);
      const grd = g.createRadialGradient(h.x, h.y, 0, h.x, h.y, r * 2.2);
      grd.addColorStop(0, `rgba(${col},0.9)`); grd.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = grd; g.beginPath(); g.arc(h.x, h.y, r * 2.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(h.x, h.y, r * 0.45, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }
}
function drawButton(b, opts = {}) {
  const prog = S.hover[b.id] || 0;
  g.save();
  U.roundRect(g, b.x, b.y, b.w, b.h, 24);
  g.fillStyle = opts.fill || 'rgba(255,255,255,0.1)'; g.fill();
  g.lineWidth = b.focus ? 5 : 3; g.strokeStyle = b.focus ? '#ffe66d' : 'rgba(255,255,255,0.35)'; g.stroke();
  if (prog > 0) { // fill from bottom as you hover
    g.save(); U.roundRect(g, b.x, b.y, b.w, b.h, 24); g.clip();
    g.fillStyle = 'rgba(0,220,255,0.35)'; g.fillRect(b.x, b.y + b.h * (1 - prog), b.w, b.h * prog); g.restore();
  }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  if (b.setting) {
    const it = b.setting;
    g.font = U.emojiFont(b.h * 0.28); g.fillText(it.icon, b.x + b.w * 0.17, b.y + b.h * 0.45);
    g.textAlign = 'left'; g.font = U.font(b.h * 0.13, 600); g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillText(it.name, b.x + b.w * 0.32, b.y + b.h * 0.3);
    g.font = U.font(b.h * 0.2, 800); g.fillStyle = '#ffe66d'; g.fillText(it.value, b.x + b.w * 0.32, b.y + b.h * 0.54);
    if (it.hint) { g.font = U.font(b.h * 0.085, 500); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText(it.hint, b.x + b.w * 0.32, b.y + b.h * 0.78); }
  } else if (b.cat) {
    g.save(); U.roundRect(g, b.x, b.y, b.w, b.h, 24); g.clip();
    const cg = g.createLinearGradient(b.x, b.y, b.x, b.y + b.h); cg.addColorStop(0, b.cat.color + 'cc'); cg.addColorStop(1, b.cat.color + '44');
    g.fillStyle = cg; g.fillRect(b.x, b.y, b.w, b.h); g.restore();
    g.font = U.emojiFont(b.h * 0.36); g.fillText(b.cat.icon, b.x + b.w / 2, b.y + b.h * 0.36);
    g.font = U.font(Math.min(b.h * 0.13, b.w * 0.11), 900); g.fillText(b.cat.name, b.x + b.w / 2, b.y + b.h * 0.7);
    g.font = U.font(b.h * 0.075, 600); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillText(`${b.count} game${b.count === 1 ? '' : 's'}`, b.x + b.w / 2, b.y + b.h * 0.86);
  } else if (b.game && b.compact) {
    g.font = U.emojiFont(b.h * 0.36); g.fillText(b.game.emoji || '🎮', b.x + b.w / 2, b.y + b.h * 0.4);
    g.font = U.font(Math.min(b.h * 0.12, b.w * 0.1), 800); g.fillText(b.game.title, b.x + b.w / 2, b.y + b.h * 0.76);
    if (b.ribbon) {
      g.font = U.font(b.h * 0.08, 800); const rw = g.measureText(b.ribbon).width + b.h * 0.1;
      g.fillStyle = b.ribbon.startsWith('▶') ? '#ffe66d' : 'rgba(255,255,255,0.85)'; U.roundRect(g, b.x + b.w / 2 - rw / 2, b.y - b.h * 0.07, rw, b.h * 0.14, b.h * 0.07); g.fill();
      g.fillStyle = '#1a1036'; g.fillText(b.ribbon, b.x + b.w / 2, b.y);
    }
  } else if (b.arrow) {
    g.font = U.font(b.w * 0.6, 900); g.fillText(b.icon, b.x + b.w / 2, b.y + b.h / 2);
  } else if (b.game) {
    g.font = U.emojiFont(b.h * 0.34); g.fillText(b.game.emoji || '🎮', b.x + b.w / 2, b.y + b.h * 0.3);
    g.font = U.font(b.h * 0.1, 800); g.fillText(b.game.title, b.x + b.w / 2, b.y + b.h * 0.6);
    g.font = U.font(b.h * 0.055, 500); g.fillStyle = 'rgba(255,255,255,0.75)';
    wrapText(b.game.blurb || '', b.x + b.w / 2, b.y + b.h * 0.72, b.w * 0.86, b.h * 0.07, 2);
    const best = S.best[b.game.id];
    if (best) { g.fillStyle = '#ffe66d'; g.font = U.font(b.h * 0.06, 700); g.fillText('Best ' + fmtScore(b.game, best), b.x + b.w / 2, b.y + b.h * 0.91); }
  } else {
    g.font = U.emojiFont(b.h * 0.32); g.fillText(b.icon || '', b.x + b.w / 2, b.y + b.h * 0.36);
    let fs = b.h * 0.15; g.font = U.font(fs, 800);
    const tw = g.measureText(b.label).width; if (tw > b.w * 0.9) { fs *= (b.w * 0.9) / tw; g.font = U.font(fs, 800); }   // long labels shrink to fit
    g.fillText(b.label, b.x + b.w / 2, b.y + b.h * 0.75);
  }
  g.restore();
}
function wrapText(text, x, y, maxW, lineH, maxLines) {
  const words = text.split(' '); let line = '', n = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (g.measureText(test).width > maxW && line) {
      g.fillText(n === maxLines - 1 ? line + '…' : line, x, y + n * lineH); n++; line = words[i];
      if (n >= maxLines) return;
    } else line = test;
  }
  if (line) g.fillText(line, x, y + n * lineH);
}
function bigText(text, y, size, color = '#fff', weight = 900) {
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = U.font(size, weight);
  g.lineWidth = size * 0.12; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.strokeText(text, W / 2, y);
  g.fillStyle = color; g.fillText(text, W / 2, y); g.restore();
}

function drawMenu() {
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  const grd = g.createLinearGradient(W * 0.3, 0, W * 0.7, 0);
  grd.addColorStop(0, '#ff6ec7'); grd.addColorStop(1, '#00e0ff');
  const cat = S.cat && CATEGORIES.find((c) => c.id === S.cat);
  if (cat) { g.font = U.font(H * 0.075, 900); g.fillStyle = '#fff'; g.fillText(`${cat.icon} ${cat.name}`, W / 2, H * 0.1); }
  else { g.font = U.font(H * 0.085, 900); g.fillStyle = grd; g.fillText('HOME ARCADE', W / 2, H * 0.1); }
  g.font = U.font(H * 0.03, 500); g.fillStyle = 'rgba(255,255,255,0.8)';
  g.fillText(body.mode !== 'mouse' ? (body.present ? (cat ? 'Hold a raised hand over a game to play' : 'Raise a hand and hold it over a tile') : 'Step back until your whole upper body is on screen') : 'Mouse mode: move over a tile (or click / press 1-9)', W / 2, H * 0.18);
  g.restore();
  const btns = menuButtons();
  for (const b of btns) drawButton(b);
  if (cat) {                                           // page dots
    const pages = Math.ceil(gamesIn(cat.id).length / PAGE_SIZE);
    if (pages > 1) for (let i = 0; i < pages; i++) { g.fillStyle = i === S.page ? '#ffe66d' : 'rgba(255,255,255,0.3)'; g.beginPath(); g.arc(W / 2 + (i - (pages - 1) / 2) * H * 0.04, H * 0.74, H * 0.011, 0, Math.PI * 2); g.fill(); }
  } else if (btns.some((b) => b.compact)) {
    g.save(); g.font = U.font(H * 0.026, 700); g.fillStyle = 'rgba(255,255,255,0.6)'; g.textAlign = 'center';
    g.fillText('CHOOSE A GROUP', W / 2, H * 0.445); g.restore();
  }
  g.save(); g.textAlign = 'center'; g.font = U.font(H * 0.02, 500); g.fillStyle = 'rgba(255,255,255,0.5)';
  g.fillText(body.mode === 'phone' ? `📱 Phone camera · code ${link.code} · T pairing screen · Q graphics · D debug`
    : 'F fullscreen · V camera view · S skeleton · C switch camera · T use phone as camera · M mouse mode · Q graphics · D debug · Esc menu', W / 2, H * 0.965);
  g.restore();
}
function drawHud() {
  g.save(); g.textBaseline = 'top';
  g.font = U.font(H * 0.06, 900); g.fillStyle = '#fff'; g.textAlign = 'left';
  if (S.game.showScore !== false) g.fillText(fmtScore(S.game, api.score), W * 0.03, H * 0.03);
  if (S.game.duration) {
    const left = Math.max(0, Math.ceil(S.game.duration - api.elapsed));
    g.textAlign = 'right'; g.fillStyle = left <= 5 ? '#ff6b6b' : '#fff';
    g.fillText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, W * 0.97, H * 0.03);
  }
  if (api.status) { g.textAlign = 'center'; g.font = U.font(H * 0.04, 700); g.fillStyle = '#fff'; g.fillText(api.status, W / 2, H * 0.035); }
  if (S.handsUpT > 1) { g.textAlign = 'center'; g.font = U.font(H * 0.03, 700); g.fillStyle = '#ffe66d'; g.fillText(`Hold to pause… ${Math.ceil(3 - S.handsUpT)}`, W / 2, H * 0.1); }
  g.restore();
}
function drawCountdown() {
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, W, H);
  bigText(S.game.title, H * 0.2, H * 0.08);
  g.save(); g.textAlign = 'center'; g.font = U.font(H * 0.032, 500); g.fillStyle = 'rgba(255,255,255,0.85)';
  wrapText(S.game.howTo || S.game.blurb || '', W / 2, H * 0.3, W * 0.7, H * 0.045, 3); g.restore();
  if (!body.present && body.mode === 'camera') bigText('Step into view 👀', H * 0.6, H * 0.07, '#ffe66d');
  else {
    if (S.game.calibrate) bigText('Stand tall and still', H * 0.48, H * 0.05, '#00e0ff', 700);
    bigText(String(Math.max(1, Math.ceil(Math.min(S.countdown, 3)))), H * 0.66, H * 0.22, '#ffe66d');
  }
}
function drawResults() {
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 0, W, H);
  const r = S.lastResult;
  bigText(S.game.title + (api.levelName ? ' · ' + api.levelName : ''), H * 0.12, H * 0.06, 'rgba(255,255,255,0.85)', 700);
  bigText(r.score ? fmtScore(S.game, r.score) : '—', H * 0.38, H * 0.2, '#fff');
  if (r.isBest) bigText('🏆 NEW BEST!', H * 0.55, H * 0.06, '#ffe66d');
  else if (r.best) bigText('Best ' + fmtScore(S.game, r.best), H * 0.55, H * 0.045, 'rgba(255,255,255,0.75)', 600);
  if (r.extra) bigText(r.extra, H * 0.65, H * 0.035, '#9ff', 600);
  for (const b of resultButtons()) drawButton(b);
}
function drawEffects() {
  for (const p of particles) {
    g.globalAlpha = Math.max(0, p.life / p.max); g.fillStyle = p.color;
    g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const f of floats) {
    g.globalAlpha = Math.min(1, f.life * 2); g.font = U.font(f.size, 900);
    g.lineWidth = f.size * 0.12; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(f.text, f.x, f.y);
    g.fillStyle = f.color; g.fillText(f.text, f.x, f.y);
  }
  g.restore(); g.globalAlpha = 1;
}
function drawDebug() {
  g.save(); g.font = U.font(16, 500); g.fillStyle = '#0f0'; g.textAlign = 'left'; g.textBaseline = 'bottom';
  const bl = body.baseline;
  g.fillText(`fps ${S.fps.toFixed(0)}  tracking ${S.detFps.toFixed(0)}/s  mode ${body.mode}  p1 ${body.present} p2 ${bodies[1].present}  jump ${body.jumping}  duck ${body.ducking}`, 12, H - 12);
  if (bl && body.present) {
    g.setLineDash([8, 8]); g.strokeStyle = 'rgba(0,255,0,0.7)'; g.lineWidth = 2;
    for (const y of [bl.shoulderY, bl.hipY]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.strokeStyle = 'rgba(255,200,0,0.7)';
    const jy = bl.hipY - CONFIG.jumpThreshold * bl.torso, dy = bl.shoulderY + CONFIG.duckThreshold * bl.torso;
    for (const y of [jy, dy]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  }
  g.restore();
}

function draw() {
  g.save();
  if (S.shakeA > 0.5) g.translate(U.rand(-S.shakeA, S.shakeA), U.rand(-S.shakeA, S.shakeA));
  drawBackground();
  if (S.scene === 'loading') {
    bigText('HOME ARCADE', H * 0.4, H * 0.08, '#00e0ff');
    bigText(S.msg, H * 0.55, H * 0.035, '#fff', 500);
  } else if (S.scene === 'pairing') { drawPairing(); }
  else if (S.scene === 'menu') { drawMenu(); drawSkeleton(); }
  else if (S.scene === 'level') { drawLevelSelect(); drawSkeleton(); }
  else if (S.scene === 'settings') { drawSettings(); drawSkeleton(); }
  else if (S.game) {
    if (S.scene === 'playing' || S.scene === 'countdown') safe(() => S.game.draw && S.game.draw(api, g, body));
    drawSkeleton();
    drawEffects();
    if (S.scene === 'playing') {
      drawHud();
      if (S.paused) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, H); bigText('Paused', H * 0.12, H * 0.08); for (const b of pauseButtons()) drawButton(b); drawSkeleton(); }
      else if (S.autoPaused) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, H); bigText(body.mode === 'phone' && !link.connected ? '📱 Phone disconnected…' : 'Step back into view 👀', H * 0.5, H * 0.07, '#ffe66d'); }
    }
    if (S.scene === 'countdown') drawCountdown();
    if (S.scene === 'results') { drawResults(); drawSkeleton(); }
  }
  if (S.flashT > 0) { g.globalAlpha = Math.min(1, S.flashT / 0.35); g.fillStyle = S.flash; g.fillRect(-50, -50, W + 100, H + 100); g.globalAlpha = 1; }
  g.restore();
  drawPip();
  if (S.bannerT > 0) {
    g.save(); g.font = U.font(H * 0.026, 600); g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(S.banner).width + 40, y = H * 0.9;
    g.globalAlpha = Math.min(1, S.bannerT); g.fillStyle = 'rgba(0,0,0,0.75)'; U.roundRect(g, W / 2 - tw / 2, y - H * 0.03, tw, H * 0.06, 14); g.fill();
    g.fillStyle = '#fff'; g.fillText(S.banner, W / 2, y); g.restore();
  }
  if (soundBlocked() && S.scene !== 'loading') {
    const t = '🔇 Press OK on the remote (or any key) to turn on sound';
    g.save(); g.font = U.font(H * 0.024, 800); g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(t).width + 40, y = S.scene === 'playing' ? H * 0.95 : H * 0.026;
    g.globalAlpha = 0.8 + 0.2 * Math.sin(performance.now() / 300);
    g.fillStyle = '#ffe66d'; U.roundRect(g, W / 2 - tw / 2, y - H * 0.022, tw, H * 0.044, 12); g.fill();
    g.fillStyle = '#111'; g.fillText(t, W / 2, y); g.restore();
  }
  if (S.debug) drawDebug();
}

// ---------------------------------------------------------------- main loop
let last = performance.now();
function autoQuality(dt) {
  if (!S.autoLow || S.lowRes || S.scene === 'loading') return;
  S.slowT = S.fps < 40 ? S.slowT + dt : Math.max(0, S.slowT - dt);
  if (S.slowT > 4) { S.lowRes = true; resize(); banner('Switched to performance graphics (press Q to change)', 4); }
}
function frame(now) {
  try { tick(now); } catch (e) { console.error(e); S.error = e.message; }
  requestAnimationFrame(frame);
}
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  S.fps = S.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
  if (body.mode === 'camera') {
    const det = tracker.detect(now);
    if (det) assignPoses(frameSets(det.sets, det.dt), det.dt, now / 1000);
  } else if (body.mode === 'phone') {
    if (link.fresh && link.latest) {
      link.fresh = false;
      const r = phoneRect(link.latest.aspect);
      assignPoses(frameSets(link.latest.poses.map((lms) => landmarksToPoints(lms, r)).filter(Boolean), link.latest.dt), link.latest.dt, now / 1000);
    } else if (!link.connected || now - link.lastData > 1000) {
      for (const b of bodies) { b.present = false; b.absentFor += dt; }
    }
  } else if (S.scene !== 'loading') {
    updateBody(body, fakePoints(), dt, now / 1000);
  }
  autoQuality(dt);
  update(dt);
  draw();
}

async function start() {
  resize();
  Sfx.ensure();
  mouse.x = W / 2; mouse.y = H * 0.97;
  requestAnimationFrame(frame);
  if (!games.length) { S.msg = 'No games registered — check the <script> tags in index.html'; return; }
  if (params.has('tv') || params.has('phone')) { startPhoneLink(); return; }
  if (params.get('mouse') === '1') { setMouseMode('Mouse mode: mouse = right hand, Shift = both hands, ↑ jump, ↓ duck, K/L knees'); S.scene = 'menu'; return; }
  S.msg = 'Starting camera…';
  try { await startCamera(currentDeviceId); }
  catch (e) { console.warn(e); banner('No camera on this device — use your phone as the camera', 6); startPhoneLink(); return; }
  S.msg = 'Loading body tracking…';
  try { await tracker.init(); }
  catch (e) { console.error(e); setMouseMode('Could not load body tracking (needs internet the first time) — mouse mode.'); S.scene = 'menu'; return; }
  setMode('camera'); S.scene = 'menu';
}

// ---------------------------------------------------------------- public
window.Arcade = {
  register(def) {
    if (!def || !def.id || !def.title) { console.error('Arcade.register needs at least {id, title}', def); return; }
    if (games.some((x) => x.id === def.id)) { console.warn('Duplicate game id', def.id); return; }
    games.push(def);
  },
  start, config: CONFIG, LANDMARKS,
  _debug: { S, body, bodies, api, games, link, Music },
};
})();
