// Maze Muncher — munch every seed in the maze while the Grumbles chase you.
// Steer by POINTING: stretch an arm out left or right to go that way, raise a hand up to go up, SQUAT to go down.
// (Arrow keys work too.) Eat a 🍓 and the Grumbles turn scared, so you can catch them for big points!
(() => {
const MAP = [
  '#####################',
  '#o........#........o#',
  '#.###.###.#.###.###.#',
  '#...................#',
  '#.###.#.#####.#.###.#',
  '#.....#.......#.....#',
  '#####.#.##-##.#.#####',
  '     ...#GGG#...     ',
  '#####.#.#####.#.#####',
  '#.........P.........#',
  '#.###.###.#.###.###.#',
  '#o..#.....#.....#..o#',
  '###.#.#.#####.#.#.###',
  '#.....#...#...#.....#',
  '#.#######.#.#######.#',
  '#...................#',
  '#####################',
];
const COLS = MAP[0].length, ROWS = MAP.length;
const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const OPP = { left: 'right', right: 'left', up: 'down', down: 'up' };
const LEVELS = [
  { name: 'Easy',   hero: 4.6, bug: 2.9, scared: 8, bugs: 3, lives: 4 },
  { name: 'Medium', hero: 5.0, bug: 3.9, scared: 6, bugs: 4, lives: 3 },
  { name: 'Hard',   hero: 5.2, bug: 4.6, scared: 4, bugs: 4, lives: 3 },
];
const BUG_COLS = ['#ab47bc', '#ef5350', '#ffa726', '#26a69a'];

function isWall(x, y) {
  if (y < 0 || y >= ROWS) return true;
  if (x < 0 || x >= COLS) return MAP[y][0] !== ' ' && MAP[y][COLS - 1] !== ' ';   // tunnel rows wrap
  const ch = MAP[y][x];
  return ch === '#' || ch === '-';
}
function openFor(e, x, y) {
  if (x < 0 || x >= COLS) return !isWall(x, y);
  const ch = MAP[y] && MAP[y][x];
  if (ch === '-') return e.isBug && (e.state === 'leaving' || e.state === 'eaten');   // only Grumbles use the house door
  return !isWall(x, y);
}
function findChar(ch) { const out = []; MAP.forEach((row, y) => [...row].forEach((c, x) => { if (c === ch) out.push([x, y]); })); return out; }

function resetActors(api, s) {
  const [px, py] = findChar('P')[0];
  s.hero = { x: px, y: py, dir: 'left', want: 'left', mouth: 0, isBug: false, dead: 0 };
  const homes = findChar('G');
  s.bugs = [];
  for (let i = 0; i < s.L.bugs; i++) {
    const [hx, hy] = homes[i % homes.length];
    s.bugs.push({ x: hx, y: hy, dir: 'up', isBug: true, state: 'home', release: 1.5 + i * 3, col: BUG_COLS[i], idx: i, wob: Math.random() * 6 });
  }
  s.scaredT = 0; s.eatChain = 0; s.readyT = 1.5;
}

function tile(e) { return [Math.round(e.x), Math.round(e.y)]; }
function atCenter(e) { return Math.abs(e.x - Math.round(e.x)) < 1e-3 && Math.abs(e.y - Math.round(e.y)) < 1e-3; }
function canGo(e, dir) { const [tx, ty] = tile(e), [dx, dy] = DIRS[dir]; return openFor(e, tx + dx, ty + dy); }

// move an actor along its direction, stopping exactly on tile centres so turns can be decided there
function step(e, speed, dt, decide) {
  let left = speed * dt;
  for (let guard = 0; left > 1e-6 && guard < 8; guard++) {
    if (atCenter(e)) {
      e.x = Math.round(e.x); e.y = Math.round(e.y);
      if (e.x < 0) e.x = COLS - 1; if (e.x > COLS - 1) e.x = 0;      // tunnel wrap
      decide(e);
      if (!e.dir || !canGo(e, e.dir)) return;
    }
    const [dx, dy] = DIRS[e.dir];
    const tx = dx ? (dx > 0 ? Math.floor(e.x + 1e-6) + 1 : Math.ceil(e.x - 1e-6) - 1) : e.x;
    const ty = dy ? (dy > 0 ? Math.floor(e.y + 1e-6) + 1 : Math.ceil(e.y - 1e-6) - 1) : e.y;
    const dist = Math.abs(tx - e.x) + Math.abs(ty - e.y), mv = Math.min(left, dist);
    e.x += dx * mv; e.y += dy * mv; left -= mv;
    if (mv >= dist - 1e-6) { e.x = Math.round(e.x); e.y = Math.round(e.y); }
    // allow instant reverse mid-corridor for the hero
    if (e.wantReverse) { e.wantReverse = false; }
  }
}

// ------------------------------------------------------------ input: point with an arm, squat for down
function readDir(api, body) {
  if (!body.present) return null;
  if (body.ducking) return 'down';
  const T = Math.max((body.baseline && body.baseline.torso) || body.torso, 20), sh = body.shoulderMid;
  let best = null, bestLen = 0;
  for (const n of ['leftHand', 'rightHand']) {
    const h = body.pts[n]; if (!h || h.vis < 0.4) continue;
    const vx = h.x - sh.x, vy = h.y - sh.y;
    // an arm pointing sideways or up; arms hanging down by your sides are ignored
    const side = Math.abs(vx) / T, up = -vy / T;
    const score = Math.max(side - 0.75, up + 0.1);
    if (score > bestLen) { bestLen = score; best = side - 0.75 > up + 0.1 ? (vx < 0 ? 'left' : 'right') : 'up'; }
  }
  return best;
}

function bugTarget(s, b) {
  const h = s.hero, [hx, hy] = tile(h);
  if (s.scatter) return [[1, 1], [COLS - 2, 1], [1, ROWS - 2], [COLS - 2, ROWS - 2]][b.idx % 4];
  if (b.idx === 0) return [hx, hy];
  if (b.idx === 1) { const [dx, dy] = DIRS[h.dir]; return [hx + dx * 4, hy + dy * 4]; }
  if (b.idx === 2) return [hx + Math.round(Math.sin(s.t * 0.7) * 5), hy + Math.round(Math.cos(s.t * 0.5) * 4)];
  const [bx, by] = tile(b); return Math.hypot(bx - hx, by - hy) > 7 ? [hx, hy] : [1, ROWS - 2];
}

function decideBug(s, b) {
  const [bx, by] = tile(b);
  if (b.state === 'eaten') {                         // eyes fly back to the house
    const door = findChar('-')[0], home = findChar('G')[1];
    if (bx === home[0] && by === home[1]) { b.state = 'leaving'; }
  }
  if (b.state === 'leaving') {
    const door = findChar('-')[0];
    if (by <= door[1] - 1) { b.state = 'out'; }
  }
  const opts = Object.keys(DIRS).filter((d) => (b.state === 'leaving' || d !== OPP[b.dir]) && canGo(b, d));
  const choices = opts.length ? opts : Object.keys(DIRS).filter((d) => canGo(b, d));
  if (!choices.length) return;
  let target;
  if (b.state === 'eaten') target = findChar('G')[1];
  else if (b.state === 'leaving') { const door = findChar('-')[0]; target = [door[0], door[1] - 1]; }
  else if (s.scaredT > 0) { b.dir = choices[Math.floor(Math.random() * choices.length)]; return; }
  else target = bugTarget(s, b);
  let best = choices[0], bd = Infinity;
  for (const d of choices) { const [dx, dy] = DIRS[d], dd = Math.hypot(bx + dx - target[0], by + dy - target[1]); if (dd < bd) { bd = dd; best = d; } }
  b.dir = best;
}

// ------------------------------------------------------------ drawing
function layout(api) {
  const cs = Math.floor(Math.min(api.h * 0.84 / ROWS, api.w * 0.7 / COLS));
  return { cs, x: Math.round((api.w - cs * COLS) / 2), y: Math.round(api.h * 0.1) };
}
function drawWalls(api, g, Lo) {
  const { cs, x: ox, y: oy } = Lo, t = cs * 0.32;
  g.fillStyle = '#5e35b1';
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const ch = MAP[y][x]; if (ch !== '#') continue;
    const cx = ox + x * cs + cs / 2, cy = oy + y * cs + cs / 2;
    g.beginPath(); g.arc(cx, cy, t, 0, Math.PI * 2); g.fill();
    if (x + 1 < COLS && MAP[y][x + 1] === '#') g.fillRect(cx, cy - t, cs, t * 2);
    if (y + 1 < ROWS && MAP[y + 1][x] === '#') g.fillRect(cx - t, cy, t * 2, cs);
  }
  g.fillStyle = '#9575cd';
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (MAP[y][x] !== '#') continue;
    const cx = ox + x * cs + cs / 2, cy = oy + y * cs + cs / 2, t2 = t * 0.45;
    g.beginPath(); g.arc(cx, cy - t * 0.25, t2, 0, Math.PI * 2); g.fill();
    if (x + 1 < COLS && MAP[y][x + 1] === '#') g.fillRect(cx, cy - t * 0.25 - t2, cs, t2 * 2);
    if (y + 1 < ROWS && MAP[y + 1][x] === '#') g.fillRect(cx - t2, cy - t * 0.25, t2 * 2, cs);
  }
  const [dx, dy] = findChar('-')[0];
  g.fillStyle = '#f48fb1'; g.fillRect(ox + dx * cs, oy + dy * cs + cs * 0.42, cs, cs * 0.16);
}

function drawHero(api, g, h, Lo) {
  const { cs, x: ox, y: oy } = Lo, cx = ox + h.x * cs + cs / 2, cy = oy + h.y * cs + cs / 2, R = cs * 0.46;
  g.save(); g.translate(cx, cy);
  if (h.dead) { g.rotate(h.dead * 12); g.scale(Math.max(0, 1 - h.dead / 1.2), Math.max(0, 1 - h.dead / 1.2)); }
  const squish = 1 + Math.sin(h.mouth * 18) * 0.05;
  g.fillStyle = '#76ff03'; g.beginPath(); g.ellipse(0, 0, R * squish, R / squish, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(-R * 0.35, -R * 0.4, R * 0.28, R * 0.18, -0.5, 0, Math.PI * 2); g.fill();
  // little leaf on top
  g.fillStyle = '#2e7d32'; g.beginPath(); g.ellipse(R * 0.15, -R * 1.0, R * 0.28, R * 0.12, -0.6, 0, Math.PI * 2); g.fill();
  const [ldx, ldy] = DIRS[h.dir] || [0, 0];
  for (const side of [-1, 1]) {                        // big eyes that look where you're going
    const ex = side * R * 0.36, ey = -R * 0.18;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, ey, R * 0.27, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(ex + ldx * R * 0.1, ey + ldy * R * 0.1, R * 0.13, 0, Math.PI * 2); g.fill();
  }
  const open = Math.abs(Math.sin(h.mouth * 10));      // chomping oval mouth
  g.fillStyle = '#33691e'; g.beginPath(); g.ellipse(ldx * R * 0.15, R * 0.4 + ldy * R * 0.08, R * 0.3, R * (0.06 + open * 0.2), 0, 0, Math.PI * 2); g.fill();
  g.restore();
}

function drawBug(api, g, b, Lo, scaredT) {
  const { cs, x: ox, y: oy } = Lo, cx = ox + b.x * cs + cs / 2, cy = oy + b.y * cs + cs / 2, R = cs * 0.44;
  const scared = scaredT > 0 && b.state === 'out';
  const flashing = scared && scaredT < 2 && Math.floor(scaredT * 6) % 2 === 0;
  const [ldx, ldy] = DIRS[b.dir] || [0, 0];
  g.save(); g.translate(cx, cy + Math.sin(b.wob) * cs * 0.04);
  if (b.state !== 'eaten') {
    const col = scared ? (flashing ? '#ffffff' : '#90caf9') : b.col;
    // antennae
    g.strokeStyle = scared ? '#5c6bc0' : '#3e2723'; g.lineWidth = Math.max(1.5, cs * 0.05);
    for (const side of [-1, 1]) { g.beginPath(); g.moveTo(side * R * 0.25, -R * 0.75); g.quadraticCurveTo(side * R * 0.5, -R * 1.2, side * R * 0.65, -R * 1.05); g.stroke(); }
    // shell
    g.fillStyle = col; api.roundRect(g, -R, -R * 0.85, R * 2, R * 1.75, R * 0.7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = Math.max(1, cs * 0.03); g.beginPath(); g.moveTo(0, -R * 0.5); g.lineTo(0, R * 0.85); g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.18)'; for (const [sx, sy] of [[-0.5, 0.3], [0.5, 0.3], [-0.45, 0.65], [0.45, 0.65]]) { g.beginPath(); g.arc(sx * R, sy * R, R * 0.12, 0, Math.PI * 2); g.fill(); }
    // little legs
    g.strokeStyle = '#3e2723'; for (const side of [-1, 1]) for (let i = 0; i < 2; i++) { g.beginPath(); g.moveTo(side * R * 0.9, R * (0.1 + i * 0.35)); g.lineTo(side * R * 1.15, R * (0.2 + i * 0.35) + Math.sin(b.wob * 2 + i) * R * 0.08); g.stroke(); }
    if (scared) { g.strokeStyle = '#3949ab'; g.lineWidth = Math.max(1.5, cs * 0.04); g.beginPath(); for (let i = 0; i <= 6; i++) g.lineTo(-R * 0.45 + i * R * 0.15, R * 0.2 + (i % 2 ? -1 : 1) * R * 0.07); g.stroke(); }
    else { g.fillStyle = '#3e2723'; g.beginPath(); g.ellipse(0, R * 0.3, R * 0.25, R * 0.08, 0, 0, Math.PI * 2); g.fill(); }
  }
  // eyes (all that's left when eaten)
  for (const side of [-1, 1]) {
    const ex = side * R * 0.38, ey = -R * 0.2;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, ey, R * 0.25, 0, Math.PI * 2); g.fill();
    g.fillStyle = scared ? '#3949ab' : '#1b1b1b'; g.beginPath(); g.arc(ex + ldx * R * 0.09, ey + ldy * R * 0.09, R * 0.12, 0, Math.PI * 2); g.fill();
    if (!scared && b.state !== 'eaten') { g.strokeStyle = '#1b1b1b'; g.lineWidth = Math.max(1.5, cs * 0.05); g.beginPath(); g.moveTo(ex - side * R * 0.25, ey - R * 0.35); g.lineTo(ex + side * R * 0.15, ey - R * 0.22); g.stroke(); }
  }
  g.restore();
}

Arcade.register({
  id: 'maze-muncher',
  title: 'Maze Muncher',
  emoji: '🟢',
  blurb: 'Munch all the seeds, dodge the Grumbles! Point to steer.',
  howTo: 'Point an arm left or right to go that way. Raise a hand to go up, squat to go down. Eat a strawberry, then catch the Grumbles!',
  levels: LEVELS.map((l) => l.name),
  music: 'arcade',
  calibrate: true,
  showSkeleton: false,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    const s = Object.assign(api.state, { L, round: 1, lives: L.lives, score: 0, t: 0, dots: new Set(), power: new Set(), over: 0, clearT: 0, modeT: 0, scatter: true });
    const fill = () => { s.dots.clear(); s.power.clear(); MAP.forEach((row, y) => [...row].forEach((c, x) => { if (c === '.') s.dots.add(x + ',' + y); if (c === 'o') s.power.add(x + ',' + y); })); };
    s.fill = fill; fill(); resetActors(api, s);
    s.onKey = (e) => { if (api.state !== s) return; const m = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key]; if (m) { s.keyDir = m; s.keyT = api.elapsed; } };
    if (window.__mazeKey) window.removeEventListener('keydown', window.__mazeKey);
    window.__mazeKey = s.onKey; window.addEventListener('keydown', s.onKey);
  },

  update(api, body, dt) {
    const s = api.state, L = s.L, h = s.hero;
    s.t += dt;
    if (s.over) { s.over += dt; if (s.over > 2) api.end(); return; }
    if (s.clearT > 0) {
      s.clearT -= dt;
      if (s.clearT <= 0) { s.round++; s.fill(); resetActors(api, s); }
      return;
    }
    if (h.dead) {
      h.dead += dt;
      if (h.dead > 1.4) {
        s.lives--;
        if (s.lives <= 0) { s.over = 0.01; api.sfx('end'); return; }
        resetActors(api, s);
      }
      return;
    }
    if (s.readyT > 0) { s.readyT -= dt; return; }

    // scatter / chase rhythm
    s.modeT += dt;
    const cycle = s.modeT % 27; s.scatter = cycle < 7;
    s.scaredT = Math.max(0, s.scaredT - dt);
    if (s.scaredT <= 0) s.eatChain = 0;

    // ---- hero
    const pointed = readDir(api, body);
    const want = (s.keyDir && api.elapsed - s.keyT < 0.6) ? s.keyDir : pointed;
    if (want) h.want = want;
    if (h.want === OPP[h.dir]) h.dir = h.want;                   // reverse any time
    const roundBoost = 1 + (s.round - 1) * 0.05;
    let moved = false;
    const hx0 = h.x, hy0 = h.y;
    step(h, L.hero, dt, (e) => {
      if (e.want && canGo(e, e.want)) e.dir = e.want;
    });
    moved = h.x !== hx0 || h.y !== hy0;
    if (moved) h.mouth += dt;
    const key = Math.round(h.x) + ',' + Math.round(h.y);
    if (s.dots.has(key)) {
      s.dots.delete(key); s.score += 10;
      if ((s.dots.size & 1) === 0) api.tone(660, 0.03, 'triangle', 0.05, 760);
    }
    if (s.power.has(key)) {
      s.power.delete(key); s.score += 50; s.scaredT = L.scared; s.eatChain = 0;
      for (const b of s.bugs) if (b.state === 'out') b.dir = OPP[b.dir];
      api.sfx('combo'); api.floatText('🍓 Catch them!', api.w / 2, api.h * 0.06, '#ffe66d');
    }
    if (!s.dots.size && !s.power.size) { s.clearT = 2; s.score += 500; api.sfx('combo'); api.flash('rgba(255,255,255,0.4)', 0.3); }

    // ---- Grumbles
    for (const b of s.bugs) {
      b.wob += dt * 8;
      if (b.state === 'home') { b.release -= dt; b.y = findChar('G')[0][1] + Math.sin(s.t * 5 + b.idx) * 0.15; if (b.release <= 0) { b.state = 'leaving'; b.y = Math.round(b.y); const d = findChar('-')[0]; b.x = d[0]; b.y = d[1] + 1; b.dir = 'up'; } continue; }
      const spd = b.state === 'eaten' ? 9 : (s.scaredT > 0 && b.state === 'out') ? L.bug * 0.55 : L.bug * roundBoost;
      const inTunnel = MAP[Math.round(b.y)] && MAP[Math.round(b.y)][Math.round(b.x)] === ' ';
      step(b, inTunnel ? spd * 0.6 : spd, dt, (e) => decideBug(s, e));
      // touch the hero?
      if (b.state === 'out' && Math.hypot(b.x - h.x, b.y - h.y) < 0.6) {
        if (s.scaredT > 0) {
          b.state = 'eaten'; s.eatChain++;
          const pts = 200 * Math.pow(2, s.eatChain - 1); s.score += pts;
          const Lo = layout(api); api.floatText('+' + pts, Lo.x + b.x * Lo.cs, Lo.y + b.y * Lo.cs, '#7cf7ff');
          api.tone(300, 0.2, 'square', 0.12, 1200);
        } else { h.dead = 0.01; api.sfx('bad'); api.shake(8); }
      }
    }
    api.score = s.score;
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h, Lo = layout(api), { cs, x: ox, y: oy } = Lo;
    const bg = g.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, W * 0.7);
    bg.addColorStop(0, '#1a1036'); bg.addColorStop(1, '#07061a');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    drawWalls(api, g, Lo);
    // seeds and strawberries
    g.fillStyle = '#ffe082';
    for (const k of s.dots) { const [x, y] = k.split(',').map(Number); g.beginPath(); g.arc(ox + x * cs + cs / 2, oy + y * cs + cs / 2, cs * 0.1, 0, Math.PI * 2); g.fill(); }
    g.font = api.emojiFont(cs * 0.75); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    for (const k of s.power) { const [x, y] = k.split(',').map(Number); const p = 1 + Math.sin(s.t * 6) * 0.1; g.save(); g.translate(ox + x * cs + cs / 2, oy + y * cs + cs / 2); g.scale(p, p); g.fillText('🍓', 0, 0); g.restore(); }
    for (const b of s.bugs) drawBug(api, g, b, Lo, s.scaredT);
    drawHero(api, g, s.hero, Lo);
    // tunnel shading
    g.fillStyle = '#07061a'; g.fillRect(0, oy, ox, ROWS * cs); g.fillRect(ox + COLS * cs, oy, W - ox - COLS * cs, ROWS * cs);
    // HUD
    g.textBaseline = 'middle'; g.font = api.font(H * 0.045, 900); g.fillStyle = '#fff';
    g.textAlign = 'left'; g.fillText(String(s.score), W * 0.03, H * 0.05);
    g.textAlign = 'center'; g.font = api.font(H * 0.03, 700); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillText(`Round ${s.round}`, W / 2, H * 0.05);
    g.textAlign = 'right'; g.font = api.emojiFont(H * 0.035); g.fillText('🟢'.repeat(Math.max(0, s.lives)), W * 0.97, H * 0.05);
    // move guide
    g.textAlign = 'left'; g.font = api.font(H * 0.024, 600); g.fillStyle = 'rgba(255,255,255,0.6)';
    ['👉 Point left / right', '☝️ Hand up = up', '🦵 Squat = down'].forEach((t, i) => g.fillText(t, W * 0.02, H * (0.3 + i * 0.05)));
    const cx = ox + COLS * cs / 2, cy = oy + 9 * cs + cs / 2;
    g.textAlign = 'center'; g.font = api.font(cs * 0.9, 900);
    if (s.readyT > 0 && !s.hero.dead) { g.fillStyle = '#ffe66d'; g.fillText('READY!', cx, oy + 11 * cs + cs / 2); }
    if (s.clearT > 0) { g.fillStyle = '#76ff03'; g.fillText('ALL MUNCHED!', cx, oy + 11 * cs + cs / 2); }
    if (s.over) { g.fillStyle = '#ff8a80'; g.fillText('GAME OVER', cx, oy + 11 * cs + cs / 2); }
    g.textBaseline = 'alphabetic';
  },

  summary(api) { const s = api.state; return `${s.L.name} · reached round ${s.round}`; },
});
})();
