// Block Stack — falling-block puzzle you play with your body.
//   move your hands left/right   → the piece follows (a ghost shows where it will land)
//   raise a hand above your head → rotate (one turn per raise)
//   squat                        → drop faster      ·   jump → drop instantly
// Fill a whole row to clear it. Keyboard (laptop): ← → move, ↑ or X rotate, ↓ soft drop.
(() => {
const COLS = 10, ROWS = 20;
const LEVELS = [
  { name: 'Easy',   fall: 0.9,  speedUp: 0.04, lockDelay: 0.8 },
  { name: 'Medium', fall: 0.6,  speedUp: 0.06, lockDelay: 0.5 },
  { name: 'Hard',   fall: 0.38, speedUp: 0.08, lockDelay: 0.35 },
];
const PIECES = {
  I: { c: '#4dd0e1', m: [[0, 1], [1, 1], [2, 1], [3, 1]] },
  O: { c: '#ffd54f', m: [[1, 0], [2, 0], [1, 1], [2, 1]] },
  T: { c: '#ba68c8', m: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  S: { c: '#81c784', m: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  Z: { c: '#e57373', m: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  J: { c: '#64b5f6', m: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  L: { c: '#ffb74d', m: [[2, 0], [0, 1], [1, 1], [2, 1]] },
};
const LINE_POINTS = [0, 100, 300, 500, 800];

function rotateCells(cells, type) {
  if (type === 'O') return cells;
  const n = type === 'I' ? 4 : 3;
  return cells.map(([x, y]) => [n - 1 - y, x]);
}
function bag(api) { const b = Object.keys(PIECES); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
function nextType(api, s) { if (!s.queue.length) s.queue = bag(api); return s.queue.shift(); }

function fits(s, cells, px, py) {
  for (const [x, y] of cells) {
    const cx = px + x, cy = py + y;
    if (cx < 0 || cx >= COLS || cy >= ROWS) return false;
    if (cy >= 0 && s.grid[cy][cx]) return false;
  }
  return true;
}
function spawn(api, s) {
  const type = s.next || nextType(api, s); s.next = nextType(api, s);
  s.piece = { type, cells: PIECES[type].m.map((c) => c.slice()), x: 3, y: -1 };
  s.lockT = 0; s.fallT = 0;
  if (!fits(s, s.piece.cells, s.piece.x, s.piece.y)) { s.piece.y = -2; if (!fits(s, s.piece.cells, s.piece.x, s.piece.y)) s.over = 0.01; }
}
function pieceSpan(p) { const xs = p.cells.map((c) => c[0]); return [Math.min(...xs), Math.max(...xs)]; }
function ghostY(s) { let y = s.piece.y; while (fits(s, s.piece.cells, s.piece.x, y + 1)) y++; return y; }

function lockPiece(api, s) {
  const p = s.piece, col = PIECES[p.type].c;
  for (const [x, y] of p.cells) { if (p.y + y < 0) { s.over = 0.01; return; } s.grid[p.y + y][p.x + x] = col; }
  api.tone(180, 0.06, 'square', 0.1, 120);
  // clear full rows
  const full = [];
  for (let r = 0; r < ROWS; r++) if (s.grid[r].every(Boolean)) full.push(r);
  if (full.length) {
    s.clearing = { rows: full, t: 0 };
    const pts = LINE_POINTS[full.length] * s.lvl;
    s.score += pts; s.lines += full.length;
    const B = boardRect(api);
    api.floatText(full.length === 4 ? `BLOCK PARTY! +${pts}` : `+${pts}`, B.x + B.w / 2, B.y + full[0] * B.cs, full.length >= 3 ? '#ffe66d' : '#ffffff');
    for (const r of full) for (let c = 0; c < COLS; c++) api.burst(B.x + (c + 0.5) * B.cs, B.y + (r + 0.5) * B.cs, s.grid[r][c], 3);
    api.sfx(full.length >= 3 ? 'combo' : 'hit');
    if (full.length >= 3) api.shake(8);
    const newLvl = 1 + Math.floor(s.lines / 10);
    if (newLvl > s.lvl) { s.lvl = newLvl; api.floatText(`Level ${s.lvl}!`, B.x + B.w / 2, B.y + B.h * 0.4, '#7cf7ff'); }
    s.piece = null;
  } else spawn(api, s);
  api.score = s.score;
}

function tryMove(s, dx, dy) {
  const p = s.piece; if (!p) return false;
  if (fits(s, p.cells, p.x + dx, p.y + dy)) { p.x += dx; p.y += dy; if (dx) s.lockT = 0; return true; }
  return false;
}
function tryRotate(api, s) {
  const p = s.piece; if (!p) return;
  const r = rotateCells(p.cells, p.type);
  for (const k of [0, -1, 1, -2, 2]) if (fits(s, r, p.x + k, p.y)) { p.cells = r; p.x += k; s.lockT = 0; api.tone(600, 0.04, 'triangle', 0.08, 800); return; }
}
function hardDrop(api, s) {
  if (!s.piece) return;
  const gy = ghostY(s), d = gy - s.piece.y; s.piece.y = gy; s.score += d * 2;
  const B = boardRect(api); api.shake(4);
  for (const [x, y] of s.piece.cells) api.burst(B.x + (s.piece.x + x + 0.5) * B.cs, B.y + (gy + y + 1) * B.cs, '#ffffff', 2);
  lockPiece(api, s);
}

function boardRect(api) {
  const cs = Math.floor(api.h * 0.042), w = cs * COLS, h = cs * ROWS;
  return { x: Math.round((api.w - w) / 2), y: Math.round(api.h * 0.08), w, h, cs };
}

function drawCell(g, x, y, cs, col, alpha = 1) {
  g.globalAlpha = alpha;
  g.fillStyle = col; g.fillRect(x + 1, y + 1, cs - 2, cs - 2);
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 1, y + 1, cs - 2, cs * 0.22);
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x + 1, y + cs * 0.78, cs - 2, cs * 0.21);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + cs * 0.25, y + cs * 0.3, cs * 0.5, cs * 0.4);
  g.globalAlpha = 1;
}

Arcade.register({
  id: 'block-stack',
  title: 'Block Stack',
  emoji: '🧩',
  blurb: 'Falling blocks! Move with your hands, raise a hand to spin, jump to drop.',
  howTo: 'Move your hands left/right to move the piece. Raise a hand above your head to rotate. Squat to drop faster, jump to drop!',
  levels: LEVELS.map((l) => l.name),
  music: 'chill',
  calibrate: true,
  showSkeleton: false,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    Object.assign(api.state, {
      L, grid: Array.from({ length: ROWS }, () => Array(COLS).fill(null)), queue: [], next: null, piece: null,
      score: 0, lines: 0, lvl: 1, fallT: 0, lockT: 0, moveT: 0, rotHeld: false, rotFreeze: 0, wasJumping: false,
      clearing: null, over: 0, keys: {},
    });
    spawn(api, api.state);
    // keyboard play (handy on a laptop); the engine ignores keys it doesn't use
    const s = api.state;
    s.onKey = (e) => {
      if (!s.piece || s.over || api.state !== s) return;
      const k = e.key;
      if (k === 'ArrowLeft') { s.kbUntil = api.elapsed + 3; tryMove(s, -1, 0); }
      else if (k === 'ArrowRight') { s.kbUntil = api.elapsed + 3; tryMove(s, 1, 0); }
      else if (k === 'ArrowUp' && body0(api).mode !== 'mouse') tryRotate(api, s);
      else if (k === 'ArrowDown' && body0(api).mode !== 'mouse') { if (tryMove(s, 0, 1)) s.score++; }
      else if (k === 'x' || k === 'X') tryRotate(api, s);
    };
    // one listener for the whole page; it always acts on the current game's state
    if (window.__blockStackKey) window.removeEventListener('keydown', window.__blockStackKey);
    window.__blockStackKey = s.onKey; window.addEventListener('keydown', s.onKey);
  },

  update(api, body, dt) {
    const s = api.state, L = s.L, B = boardRect(api);
    if (s.over) {
      s.over += dt;
      if (s.over > 2.2) api.end();
      return;
    }
    if (s.clearing) {                         // short flash, then collapse the cleared rows
      s.clearing.t += dt;
      if (s.clearing.t > 0.3) {
        for (const r of s.clearing.rows) { s.grid.splice(r, 1); s.grid.unshift(Array(COLS).fill(null)); }
        s.clearing = null; spawn(api, s);
      }
      return;
    }
    if (!s.piece) return;
    const p = s.piece;

    // ---- rotate: raise either hand above your head (rising edge)
    const head = body.pts && body.pts.nose ? body.pts.nose.y : (body.shoulderMid ? body.shoulderMid.y - body.torso * 0.5 : 0);
    const T = Math.max(body.torso || 50, 20);
    const handUp = body.present && ['leftHand', 'rightHand'].some((n) => body.pts[n] && body.pts[n].vis > 0.4 && body.pts[n].y < head - T * 0.15);
    if (handUp && !s.rotHeld) { tryRotate(api, s); s.rotFreeze = 0.35; }
    s.rotHeld = handUp;
    s.rotFreeze = Math.max(0, s.rotFreeze - dt);

    // ---- move: the piece follows your hands (mid-point of both, or the one that's visible)
    const hs = api.hands().filter((h) => h.player === 0 && (body.mode !== 'mouse' || h.name === 'rightHand'));
    if (hs.length && s.rotFreeze <= 0 && !(s.kbUntil > api.elapsed)) {
      const hx = hs.reduce((a, h) => a + h.x, 0) / hs.length;
      const [lo, hi] = pieceSpan(p), width = hi - lo + 1;
      const f = api.clamp((hx - api.w * 0.2) / (api.w * 0.6), 0, 1);
      s.targetX = Math.round(f * (COLS - width)) - lo;
      s.moveT -= dt;
      if (s.moveT <= 0 && s.targetX !== p.x) { tryMove(s, Math.sign(s.targetX - p.x), 0); s.moveT = 0.045; }
    }

    // ---- drops: squat = soft drop, jump = hard drop
    const jumped = body.present && body.jumping && !s.wasJumping; s.wasJumping = body.present && body.jumping;
    if (jumped) { hardDrop(api, s); return; }
    const speed = Math.max(0.06, L.fall * Math.pow(1 - L.speedUp, s.lvl - 1));
    const interval = body.present && body.ducking ? Math.min(0.05, speed) : speed;
    s.fallT += dt;
    if (s.fallT >= interval) {
      s.fallT = 0;
      if (!tryMove(s, 0, 1)) { s.lockT += interval; }
      else if (body.ducking) s.score += 1;
    }
    if (!fits(s, p.cells, p.x, p.y + 1)) { s.lockT += dt; if (s.lockT >= L.lockDelay) lockPiece(api, s); }
    api.score = s.score;
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h, B = boardRect(api);
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#1b1446'); bg.addColorStop(1, '#0a2a43');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // floating background squares
    for (let i = 0; i < 14; i++) {
      const x = (i * 137) % W, y = ((i * 71 + api.elapsed * 12 * (1 + (i % 3))) % (H + 80)) - 40, sz = 18 + (i % 4) * 10;
      g.fillStyle = `rgba(255,255,255,${0.03 + (i % 3) * 0.015})`; g.fillRect(x, y, sz, sz);
    }
    // board
    g.fillStyle = 'rgba(0,0,0,0.45)'; api.roundRect(g, B.x - 8, B.y - 8, B.w + 16, B.h + 16, 12); g.fill();
    g.strokeStyle = 'rgba(124,247,255,0.5)'; g.lineWidth = 3; api.roundRect(g, B.x - 8, B.y - 8, B.w + 16, B.h + 16, 12); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1;
    for (let c = 1; c < COLS; c++) { g.beginPath(); g.moveTo(B.x + c * B.cs, B.y); g.lineTo(B.x + c * B.cs, B.y + B.h); g.stroke(); }
    for (let r = 1; r < ROWS; r++) { g.beginPath(); g.moveTo(B.x, B.y + r * B.cs); g.lineTo(B.x + B.w, B.y + r * B.cs); g.stroke(); }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const col = s.grid[r][c]; if (!col) continue;
      const flash = s.clearing && s.clearing.rows.includes(r);
      drawCell(g, B.x + c * B.cs, B.y + r * B.cs, B.cs, flash ? '#ffffff' : col, flash ? 1 - s.clearing.t / 0.3 * 0.5 : 1);
    }
    if (s.piece && !s.over) {
      const p = s.piece, col = PIECES[p.type].c, gy = ghostY(s);
      g.strokeStyle = col; g.lineWidth = 2; g.globalAlpha = 0.6;        // ghost: where it will land
      for (const [x, y] of p.cells) if (gy + y >= 0) { g.strokeRect(B.x + (p.x + x) * B.cs + 3, B.y + (gy + y) * B.cs + 3, B.cs - 6, B.cs - 6); }
      g.globalAlpha = 1;
      // column guide
      const [lo, hi] = pieceSpan(p);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(B.x + (p.x + lo) * B.cs, B.y, (hi - lo + 1) * B.cs, B.h);
      for (const [x, y] of p.cells) if (p.y + y >= 0) drawCell(g, B.x + (p.x + x) * B.cs, B.y + (p.y + y) * B.cs, B.cs, col);
    }
    // side panels
    const lx = B.x + B.w + W * 0.04;
    g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = api.font(H * 0.03, 700);
    g.fillText('NEXT', lx, B.y);
    if (s.next) { const ns = B.cs * 0.9, n = PIECES[s.next]; for (const [x, y] of n.m) drawCell(g, lx + x * ns, B.y + H * 0.05 + y * ns, ns, n.c); }
    const stat = (label, val, y) => { g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = api.font(H * 0.028, 700); g.fillText(label, lx, y); g.fillStyle = '#fff'; g.font = api.font(H * 0.055, 900); g.fillText(String(val), lx, y + H * 0.035); };
    stat('SCORE', s.score, B.y + H * 0.2); stat('LINES', s.lines, B.y + H * 0.33); stat('LEVEL', s.lvl, B.y + H * 0.46);
    // controls help
    const rx = B.x - W * 0.04; g.textAlign = 'right'; g.font = api.font(H * 0.026, 600);
    const tips = ['🙌 Hands left/right: move', '☝️ Hand above head: rotate', '🦵 Squat: drop faster', '⬆️ Jump: drop now'];
    tips.forEach((t, i) => { g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillText(t, rx, B.y + i * H * 0.055); });
    if (s.over) {
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(B.x, B.y, B.w, B.h);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = api.font(H * 0.07, 900); g.fillStyle = '#ff8a80';
      g.fillText('STACKED UP!', B.x + B.w / 2, B.y + B.h / 2);
    }
    g.textBaseline = 'alphabetic';
  },

  summary(api) {
    const s = api.state;
    return `${s.L.name} · ${s.lines} lines · level ${s.lvl}`;
  },
});

function body0(api) { return api.bodies[0]; }
})();
