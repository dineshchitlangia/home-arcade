// Snake — steer by POINTING: stretch an arm left or right, raise a hand to go up, SQUAT to go down (arrow keys too).
// Eat 🍎 to grow; grab 🌟 before it fades for bonus points.
// Easy: 90 s, the snake wraps around the edges, and biting your tail just snips it off. Medium: walls are deadly. Hard: faster + rocks.
(() => {
const COLS = 28, ROWS = 16;
const LEVELS = [
  { name: 'Easy',   speed: 4.5, wrap: true,  forgiving: true,  rocks: 0, time: 90 },
  { name: 'Medium', speed: 6.5, wrap: false, forgiving: false, rocks: 0 },
  { name: 'Hard',   speed: 8.5, wrap: false, forgiving: false, rocks: 10 },
];
const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const OPP = { left: 'right', right: 'left', up: 'down', down: 'up' };

function readDir(api, body) {                 // same pointing controls as Maze Muncher
  if (!body.present) return null;
  if (body.ducking) return 'down';
  const T = Math.max((body.baseline && body.baseline.torso) || body.torso, 20), sh = body.shoulderMid;
  let best = null, bestScore = 0;
  for (const n of ['leftHand', 'rightHand']) {
    const h = body.pts[n]; if (!h || h.vis < 0.4) continue;
    const side = Math.abs(h.x - sh.x) / T, up = -(h.y - sh.y) / T;
    const score = Math.max(side - 0.75, up + 0.1);
    if (score > bestScore) { bestScore = score; best = side - 0.75 > up + 0.1 ? (h.x < sh.x ? 'left' : 'right') : 'up'; }
  }
  return best;
}

function layout(api) {
  const cs = Math.floor(Math.min(api.h * 0.78 / ROWS, api.w * 0.86 / COLS));
  return { cs, x: Math.round((api.w - cs * COLS) / 2), y: Math.round(api.h * 0.15) };
}
function free(s, x, y) { return !s.snake.some((p) => p[0] === x && p[1] === y) && !s.rocks.some((r) => r[0] === x && r[1] === y); }
function placeFood(api, s, kind) {
  for (let i = 0; i < 500; i++) {
    const x = Math.floor(Math.random() * COLS), y = Math.floor(Math.random() * ROWS);
    if (free(s, x, y) && !(s.apple && s.apple[0] === x && s.apple[1] === y)) return [x, y];
  }
  return [0, 0];
}

Arcade.register({
  id: 'snake',
  category: 'arcade',
  title: 'Snake',
  emoji: '🐍',
  blurb: 'Point to steer the snake to the apples. Don\'t bite your tail!',
  howTo: 'Point left or right to turn. Raise a hand to go up, squat to go down. Eat apples to grow!',
  levels: LEVELS.map((l) => l.name),
  music: 'chill',
  calibrate: true,
  showSkeleton: false,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    const s = Object.assign(api.state, { L, snake: [[8, 8], [7, 8], [6, 8], [5, 8]], dir: 'right', want: 'right', stepT: 0, grow: 0, apple: null, star: null, starIn: 12,
      rocks: [], score: 0, apples: 0, over: 0, readyT: 1.5, hurtT: 0, prevSnake: null });
    for (let i = 0; i < L.rocks; i++) { const [x, y] = placeFood(api, s); if (Math.abs(y - 8) > 1) s.rocks.push([x, y]); }
    s.apple = placeFood(api, s);
    s.onKey = (e) => { if (api.state !== s) return; const m = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key]; if (m) { s.keyDir = m; s.keyT = api.elapsed; } };
    if (window.__snakeKey) window.removeEventListener('keydown', window.__snakeKey);
    window.__snakeKey = s.onKey; window.addEventListener('keydown', s.onKey);
  },

  update(api, body, dt) {
    const s = api.state, L = s.L;
    s.hurtT = Math.max(0, s.hurtT - dt);
    if (s.over) { s.over += dt; if (s.over > 2) api.end(); return; }
    if (L.time && api.elapsed >= L.time) { s.over = 0.01; api.sfx('end'); return; }
    if (s.readyT > 0) { s.readyT -= dt; return; }
    const pointed = readDir(api, body);
    const w = s.keyDir && api.elapsed - s.keyT < 0.5 ? s.keyDir : pointed;
    if (w && w !== OPP[s.dir]) s.want = w;
    // golden star now and then
    s.starIn -= dt;
    if (!s.star && s.starIn <= 0) { s.star = { p: placeFood(api, s), t: 6 }; }
    if (s.star) { s.star.t -= dt; if (s.star.t <= 0) { s.star = null; s.starIn = api.rand(8, 14); } }

    const speed = L.speed * (1 + Math.min(s.apples, 30) * 0.012);
    s.stepT += dt;
    if (s.stepT < 1 / speed) return;
    s.stepT = 0;
    if (s.want !== OPP[s.dir]) s.dir = s.want;
    s.prevSnake = s.snake.map((p) => p.slice());
    const [dx, dy] = DIRS[s.dir], head = s.snake[0];
    let nx = head[0] + dx, ny = head[1] + dy;
    if (L.wrap) { nx = (nx + COLS) % COLS; ny = (ny + ROWS) % ROWS; }
    else if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) { s.over = 0.01; api.sfx('bad'); api.shake(10); return; }
    if (s.rocks.some((r) => r[0] === nx && r[1] === ny)) { s.over = 0.01; api.sfx('bad'); api.shake(10); return; }
    const bite = s.snake.findIndex((p, i) => i < s.snake.length - (s.grow ? 0 : 1) && p[0] === nx && p[1] === ny);
    if (bite >= 0) {
      if (!L.forgiving) { s.over = 0.01; api.sfx('bad'); api.shake(10); return; }
      s.snake = s.snake.slice(0, Math.max(3, bite)); s.hurtT = 0.4;      // Easy: just snip the tail off
      api.tone(200, 0.2, 'sawtooth', 0.08, 90);
      const Lo = layout(api); api.floatText('Ouch! Snip!', Lo.x + nx * Lo.cs, Lo.y + ny * Lo.cs, '#ff8a80');
    }
    s.snake.unshift([nx, ny]);
    if (s.grow > 0) s.grow--; else s.snake.pop();
    const Lo = layout(api);
    if (s.apple && nx === s.apple[0] && ny === s.apple[1]) {
      s.apples++; s.grow += 1; s.score += 10; s.apple = placeFood(api, s);
      api.tone(660, 0.06, 'triangle', 0.1, 990); api.burst(Lo.x + (nx + 0.5) * Lo.cs, Lo.y + (ny + 0.5) * Lo.cs, '#ef5350', 8);
    }
    if (s.star && nx === s.star.p[0] && ny === s.star.p[1]) {
      s.score += 50; s.grow += 2; api.floatText('+50', Lo.x + nx * Lo.cs, Lo.y + ny * Lo.cs, '#ffd54f'); api.sfx('combo');
      s.star = null; s.starIn = api.rand(8, 14);
    }
    api.score = s.score;
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h, Lo = layout(api), { cs, x: ox, y: oy } = Lo;
    g.fillStyle = '#1b5e20'; g.fillRect(0, 0, W, H);
    // checkerboard lawn
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { g.fillStyle = (x + y) % 2 ? '#7cb342' : '#8bc34a'; g.fillRect(ox + x * cs, oy + y * cs, cs, cs); }
    g.strokeStyle = s.L.wrap ? 'rgba(255,255,255,0.3)' : '#3e2723'; g.lineWidth = s.L.wrap ? 2 : 8;
    if (s.L.wrap) g.setLineDash([10, 8]);
    g.strokeRect(ox - 4, oy - 4, COLS * cs + 8, ROWS * cs + 8); g.setLineDash([]);
    g.font = api.emojiFont(cs * 0.85); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    for (const r of s.rocks) g.fillText('🪨', ox + (r[0] + 0.5) * cs, oy + (r[1] + 0.5) * cs);
    if (s.apple) { const p = 1 + Math.sin(api.elapsed * 6) * 0.08; g.save(); g.translate(ox + (s.apple[0] + 0.5) * cs, oy + (s.apple[1] + 0.5) * cs); g.scale(p, p); g.fillText('🍎', 0, 0); g.restore(); }
    if (s.star) { g.globalAlpha = s.star.t < 2 ? 0.4 + 0.6 * Math.abs(Math.sin(api.elapsed * 10)) : 1; g.fillText('🌟', ox + (s.star.p[0] + 0.5) * cs, oy + (s.star.p[1] + 0.5) * cs); g.globalAlpha = 1; }
    // snake: smooth body from tail to head
    const n = s.snake.length;
    for (let i = n - 1; i >= 0; i--) {
      const [x, y] = s.snake[i], k = i / Math.max(1, n - 1);
      const r = cs * (0.46 - k * 0.12);
      g.fillStyle = s.hurtT > 0 && i > 0 ? '#ffcdd2' : `hsl(${125 - k * 25},70%,${42 + (i % 2) * 6}%)`;
      g.beginPath(); g.arc(ox + (x + 0.5) * cs, oy + (y + 0.5) * cs, r, 0, Math.PI * 2); g.fill();
    }
    // head: eyes looking where it's going, flicking tongue
    const [hx, hy] = s.snake[0], [dx, dy] = DIRS[s.dir], cx = ox + (hx + 0.5) * cs, cy = oy + (hy + 0.5) * cs;
    g.fillStyle = '#2e7d32'; g.beginPath(); g.arc(cx, cy, cs * 0.52, 0, Math.PI * 2); g.fill();
    if (Math.sin(api.elapsed * 8) > 0.3) { g.strokeStyle = '#e53935'; g.lineWidth = Math.max(2, cs * 0.07); g.beginPath(); g.moveTo(cx + dx * cs * 0.45, cy + dy * cs * 0.45); g.lineTo(cx + dx * cs * 0.8, cy + dy * cs * 0.8); g.stroke(); }
    for (const side of [-1, 1]) {
      const ex = cx + dx * cs * 0.15 + -dy * side * cs * 0.22, ey = cy + dy * cs * 0.15 + dx * side * cs * 0.22;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, ey, cs * 0.15, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#111'; g.beginPath(); g.arc(ex + dx * cs * 0.05, ey + dy * cs * 0.05, cs * 0.08, 0, Math.PI * 2); g.fill();
    }
    // HUD
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = api.font(H * 0.045, 900); g.fillStyle = '#fff';
    g.fillText(`🍎 ${s.apples}   ${s.score}`, W * 0.03, H * 0.07);
    g.textAlign = 'center'; g.font = api.font(H * 0.026, 600); g.fillStyle = 'rgba(255,255,255,0.8)';
    g.fillText('👉 Point to turn  ·  ☝️ Hand up = up  ·  🦵 Squat = down', W / 2, H * 0.07);
    if (s.L.time) { g.textAlign = 'right'; g.font = api.font(H * 0.045, 900); g.fillStyle = '#fff'; g.fillText(`${Math.max(0, Math.ceil(s.L.time - api.elapsed))}s`, W * 0.97, H * 0.07); }
    if (s.readyT > 0) { g.textAlign = 'center'; g.font = api.font(H * 0.08, 900); g.fillStyle = '#fff'; g.fillText('READY!', W / 2, H * 0.55); }
    if (s.over) { g.textAlign = 'center'; g.font = api.font(H * 0.09, 900); g.fillStyle = '#fff59d'; g.fillText(s.L.time && api.elapsed >= s.L.time ? "TIME'S UP!" : 'BONK!', W / 2, H * 0.55); }
    g.textBaseline = 'alphabetic';
  },

  summary(api) { const s = api.state; return `${s.L.name} · ${s.apples} apples · ${s.snake.length} long`; },
});
})();
