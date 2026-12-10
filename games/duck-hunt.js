// Duck Hunt — ducks and geese flap around the sky. Punch (or push your palm) at a bird to knock it out,
// just like hitting targets in Cardio Blast. Rocky the raccoon pops out of the reeds to collect each catch.
// 1–2 players (each player gets their own coloured crosshairs and score).
(() => {
const PUNCH_SPEED = 0.9;      // hand must be moving at least this many torso-lengths per second to count as a punch
const COOLDOWN = 0.2;         // seconds between hits from the same hand
const PCOL = ['#ff8a3d', '#36c5ff'];
const PNAME = ['Orange', 'Blue'];
const KINDS = {
  duck:  { r: 0.05,  speed: 0.22, pts: 1, body: '#8d6e63', head: '#2e7d32', wing: '#6d4c41', belly: '#d7ccc8' },
  goose: { r: 0.065, speed: 0.17, pts: 2, body: '#9e9e9e', head: '#212121', wing: '#757575', belly: '#f5f5f5' },
  gold:  { r: 0.042, speed: 0.36, pts: 5, body: '#ffd54f', head: '#ffb300', wing: '#ffca28', belly: '#fff8e1' },
};

function grassTop(api) { return api.h * 0.74; }

function spawnBird(api, s) {
  const roll = Math.random(), late = api.elapsed / 60;
  const kind = roll < 0.08 + late * 0.06 ? 'gold' : roll < 0.35 ? 'goose' : 'duck';
  const K = KINDS[kind], H = api.h;
  const x = api.rand(api.w * 0.15, api.w * 0.85);
  s.birds.push({
    kind, x, y: grassTop(api) + H * 0.04, r: K.r * H,
    ang: -Math.PI / 2 + api.rand(-0.7, 0.7), turn: 0, turnIn: 0,
    speed: K.speed * H * (1 + late * 0.35) * api.rand(0.9, 1.15),
    life: api.rand(6.5, 9) - late * 2, flap: Math.random() * 6,
    state: 'fly', t: 0, spin: 0,
  });
  api.tone(520, 0.08, 'triangle', 0.08, 700);   // quack-ish
  api.tone(430, 0.1, 'square', 0.05, 380, 0.09);
}

function birdAlive(b) { return b.state === 'fly' || b.state === 'flee'; }

// raised hands are crosshairs; hands resting at your sides are ignored
function aimHands(api) {
  return api.hands().filter((h) => {
    const b = api.bodies[h.player];
    if (h.y >= grassTop(api)) return false;
    if (b.mode === 'mouse') return true;
    const hipY = b.hipMid ? b.hipMid.y : b.shoulderMid.y + b.torso;
    return h.y < hipY - 0.15 * b.torso;
  });
}

function shoot(api, s, h, bird) {
  const p = h.player;
  bird.state = 'hit'; bird.t = 0; bird.by = p;
  const pts = KINDS[bird.kind].pts;
  s.scores[p] += pts;
  // quick double hits earn a bonus
  if (api.elapsed - (s.lastHit[p] || -9) < 1.5) {
    s.scores[p] += 1; api.floatText('Double! +1', bird.x, bird.y - bird.r * 2.4, '#ffe66d'); api.sfx('combo');
  }
  s.lastHit[p] = api.elapsed; s.hits[p]++;
  api.floatText('+' + pts, bird.x, bird.y - bird.r * 1.5, PCOL[p]);
  api.tone(170, 0.14, 'square', 0.22, 60);      // pop-gun "POW"
  api.tone(1400, 0.06, 'triangle', 0.1, 400);
  api.sfx('hit');
  api.burst(bird.x, bird.y, '#ffffff', 10);
  api.burst(bird.x, bird.y, KINDS[bird.kind].body, 8);
  api.shake(5);
  s.shots.push({ x: bird.x, y: bird.y, t: 0, col: PCOL[p] });
  api.score = s.scores[0] + s.scores[1];
}

// ------------------------------------------------------------ drawing
function drawBird(api, g, b) {
  const K = KINDS[b.kind], r = b.r;
  const dir = Math.cos(b.ang) >= 0 ? 1 : -1;
  const flap = b.state === 'fly' || b.state === 'flee' ? Math.sin(b.flap) : 0.2;
  g.save(); g.translate(b.x, b.y);
  if (b.state === 'fall') g.rotate(b.spin);
  g.scale(dir, 1);
  if (b.kind === 'gold' && !api.lowQuality) { g.shadowColor = '#fff59d'; g.shadowBlur = 25; }
  // back wing
  g.fillStyle = K.wing;
  g.beginPath(); g.ellipse(-r * 0.1, -r * 0.2, r * 0.75, r * 0.3, -0.5 - flap * 0.9, 0, Math.PI * 2); g.fill();
  // body
  g.fillStyle = K.body; g.beginPath(); g.ellipse(0, 0, r, r * 0.62, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = K.belly; g.beginPath(); g.ellipse(r * 0.1, r * 0.25, r * 0.7, r * 0.32, 0, 0, Math.PI * 2); g.fill();
  g.shadowBlur = 0;
  // tail
  g.fillStyle = K.body; g.beginPath(); g.moveTo(-r * 0.85, -r * 0.1); g.lineTo(-r * 1.3, -r * 0.4); g.lineTo(-r * 1.15, r * 0.15); g.fill();
  // neck + head
  let hx = r * 0.85, hy = -r * 0.55;
  if (b.kind === 'goose') {
    g.strokeStyle = K.head; g.lineWidth = r * 0.3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(r * 0.6, -r * 0.2); g.quadraticCurveTo(r * 1.05, -r * 0.4, r * 1.1, -r * 0.95); g.stroke();
    hx = r * 1.12; hy = -r * 1.0;
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(hx - r * 0.02, hy + r * 0.1, r * 0.17, r * 0.1, 0, 0, Math.PI * 2); g.fill(); // white chin strap
  }
  g.fillStyle = K.head; g.beginPath(); g.arc(hx, hy, r * 0.38, 0, Math.PI * 2); g.fill();
  if (b.kind === 'duck') { g.fillStyle = '#fff'; g.fillRect(hx - r * 0.35, hy + r * 0.3, r * 0.5, r * 0.08); } // white collar
  // beak
  g.fillStyle = '#ff9800';
  g.beginPath(); g.ellipse(hx + r * 0.42, hy + r * 0.06, r * 0.26, r * 0.11, 0.1, 0, Math.PI * 2); g.fill();
  // eye
  if (b.state === 'hit' || b.state === 'fall') {
    g.strokeStyle = '#111'; g.lineWidth = r * 0.07; const ex = hx + r * 0.1, ey = hy - r * 0.08, e = r * 0.1;
    g.beginPath(); g.moveTo(ex - e, ey - e); g.lineTo(ex + e, ey + e); g.moveTo(ex + e, ey - e); g.lineTo(ex - e, ey + e); g.stroke();
  } else {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(hx + r * 0.1, hy - r * 0.08, r * 0.13, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(hx + r * 0.14, hy - r * 0.08, r * 0.07, 0, Math.PI * 2); g.fill();
  }
  // front wing
  g.fillStyle = K.wing;
  g.beginPath(); g.ellipse(-r * 0.05, -r * 0.15, r * 0.7, r * 0.28, -0.3 - flap * 1.1, 0, Math.PI * 2); g.fill();
  g.restore();
  if (b.state === 'hit' || b.state === 'fall') {           // dizzy stars, no harm done
    g.font = api.emojiFont(r * 0.55); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const a = api.elapsed * 5 + i * 2.1;
      g.fillText('⭐', b.x + Math.cos(a) * r * 0.9, b.y - r * 1.1 + Math.sin(a) * r * 0.25);
    }
  }
}

function drawScenery(api, g) {
  const W = api.w, H = api.h, t = api.elapsed, gt = grassTop(api);
  const sky = g.createLinearGradient(0, 0, 0, gt);
  sky.addColorStop(0, '#4fc3f7'); sky.addColorStop(1, '#b3e5fc');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  // sun
  g.fillStyle = '#fff59d'; g.beginPath(); g.arc(W * 0.7, H * 0.15, H * 0.07, 0, Math.PI * 2); g.fill();
  // clouds
  g.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 0.31 + t * 0.012 * (1 + i * 0.3)) % 1.3 - 0.15) * W, cy = H * (0.21 + (i % 3) * 0.1), s = H * (0.05 + (i % 2) * 0.02);
    for (const [dx, dy, rr] of [[0, 0, 1], [1.1, 0.2, 0.8], [-1.1, 0.2, 0.75], [0.5, -0.4, 0.7]]) {
      g.beginPath(); g.arc(cx + dx * s, cy + dy * s, rr * s, 0, Math.PI * 2); g.fill();
    }
  }
  // hills and trees
  g.fillStyle = '#81c784';
  g.beginPath(); g.moveTo(0, gt);
  for (let x = 0; x <= W; x += W / 40) g.lineTo(x, gt - H * 0.08 - Math.sin(x / W * 6) * H * 0.04);
  g.lineTo(W, gt); g.fill();
  for (const tx of [0.07, 0.2, 0.78, 0.93]) {
    const x = tx * W, base = gt - H * 0.05;
    g.fillStyle = '#6d4c41'; g.fillRect(x - H * 0.012, base - H * 0.12, H * 0.024, H * 0.12);
    g.fillStyle = '#388e3c'; g.beginPath(); g.arc(x, base - H * 0.17, H * 0.08, 0, Math.PI * 2); g.fill();
  }
}

function drawGrass(api, g) {
  const W = api.w, H = api.h, gt = grassTop(api), t = api.elapsed;
  g.fillStyle = '#43a047'; g.fillRect(0, gt, W, H - gt);
  g.fillStyle = '#2e7d32';
  for (let i = 0; i <= 60; i++) {
    const x = (i / 60) * W, sway = Math.sin(t * 2 + i) * H * 0.008, h = H * (0.05 + ((i * 7) % 5) * 0.012);
    g.beginPath(); g.moveTo(x - W / 90, gt + H * 0.02); g.lineTo(x + sway, gt - h); g.lineTo(x + W / 90, gt + H * 0.02); g.fill();
  }
  // cattails
  for (const cx of [0.12, 0.35, 0.62, 0.86]) {
    const x = cx * W + Math.sin(t * 1.5 + cx * 10) * H * 0.006;
    g.strokeStyle = '#33691e'; g.lineWidth = H * 0.006; g.beginPath(); g.moveTo(cx * W, gt + H * 0.03); g.lineTo(x, gt - H * 0.1); g.stroke();
    g.fillStyle = '#6d4c41'; api.roundRect(g, x - H * 0.008, gt - H * 0.14, H * 0.016, H * 0.05, H * 0.008); g.fill();
  }
}

function drawRaccoon(api, g, rc) {
  const H = api.h, k = Math.sin(Math.min(1, rc.t / 1.4) * Math.PI);   // pops up, then ducks back down
  const y = grassTop(api) + H * 0.1 - k * H * 0.16;
  g.font = api.emojiFont(H * 0.13); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('🦝', rc.x, y);
  g.font = api.emojiFont(H * 0.07); g.fillText(rc.kind === 'goose' ? '🪿' : '🦆', rc.x + H * 0.07, y - H * 0.02);
  if (k > 0.6) {
    g.font = api.font(H * 0.035, 800); g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 5;
    g.strokeText(rc.msg, rc.x, y - H * 0.11); g.fillText(rc.msg, rc.x, y - H * 0.11);
  }
}

function drawCrosshair(api, g, h, a) {
  const H = api.h, col = PCOL[h.player], near = !!(a && a.near);
  const R = H * (near ? 0.045 : 0.055);
  g.save(); g.translate(h.x, h.y);
  g.globalAlpha = near ? 1 : 0.8;
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = H * 0.012;
  g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = col; g.lineWidth = H * 0.007;
  g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    g.beginPath(); g.moveTo(R * 0.45, 0); g.lineTo(R * 1.35, 0); g.stroke();
  }
  g.fillStyle = col; g.beginPath(); g.arc(0, 0, H * 0.007, 0, Math.PI * 2); g.fill();
  g.restore();
}

Arcade.register({
  id: 'duck-hunt',
  music: 'meadow',
  title: 'Duck Hunt',
  emoji: '🦆',
  blurb: 'Punch the ducks and geese out of the sky! 1–2 players.',
  howTo: 'Raise your hands to aim. Punch or push your palm at a bird: POW! Golden ducks are worth 5.',
  duration: 75,
  showHands: false,
  showSkeleton: false,
  showScore: false,

  setup(api) {
    Object.assign(api.state, {
      birds: [], spawnIn: 1, aim: {}, shots: [], raccoons: [],
      scores: [0, 0], hits: [0, 0], lastHit: [-9, -9], escaped: 0, twoP: false,
    });
  },

  update(api, body, dt) {
    const s = api.state, W = api.w, H = api.h, gt = grassTop(api);
    s.twoP = s.twoP || api.players >= 2;

    // spawn: more birds at once as the round goes on
    const maxBirds = 2 + Math.floor(api.elapsed / 20) + (s.twoP ? 1 : 0);
    s.spawnIn -= dt;
    if (s.spawnIn <= 0 && s.birds.filter(birdAlive).length < maxBirds) {
      spawnBird(api, s); s.spawnIn = api.rand(0.8, 1.8);
    }

    // move birds
    for (const b of s.birds) {
      b.t += dt; b.flap += dt * (b.state === 'flee' ? 22 : 14);
      if (b.state === 'fly') {
        b.turnIn -= dt;
        if (b.turnIn <= 0) { b.turnIn = api.rand(0.4, 1.3); b.turn = api.rand(-2.2, 2.2); }
        b.ang += b.turn * dt;
        // keep inside the sky; birds that are still rising out of the grass keep climbing
        const minX = W * 0.06, maxX = W * 0.94, minY = H * 0.07, maxY = gt - H * 0.12;
        if (b.x < minX && Math.cos(b.ang) < 0) b.ang = Math.PI - b.ang;
        if (b.x > maxX && Math.cos(b.ang) > 0) b.ang = Math.PI - b.ang;
        if (b.y < minY && Math.sin(b.ang) < 0) b.ang = -b.ang;
        if (b.y > maxY && Math.sin(b.ang) > 0 && b.t > 1) b.ang = -b.ang;
        if (b.t > b.life) { b.state = 'flee'; b.t = 0; }
      } else if (b.state === 'flee') {
        b.ang += (-Math.PI / 2 - b.ang) * Math.min(1, dt * 3);
      }
      if (b.state === 'fly' || b.state === 'flee') {
        const sp = b.speed * (b.state === 'flee' ? 1.7 : 1);
        b.x += Math.cos(b.ang) * sp * dt; b.y += Math.sin(b.ang) * sp * dt;
        if (b.state === 'flee' && b.y < -b.r * 3) {
          b.gone = true; s.escaped++;
          api.floatText('Flew away!', U_clampX(api, b.x), H * 0.08, '#ffffff');
        }
      } else if (b.state === 'hit') {
        if (b.t > 0.35) { b.state = 'fall'; b.t = 0; b.vy = 0; }
      } else if (b.state === 'fall') {
        b.vy += H * 2.2 * dt; b.y += b.vy * dt; b.spin += dt * 9;
        if (b.y > gt + b.r) {
          b.gone = true;
          s.raccoons.push({ x: api.clamp(b.x, W * 0.08, W * 0.92), t: 0, kind: b.kind, msg: api.pick(['Got one!', 'Nice!', 'Yum... I mean, yay!', 'Great shot!', 'Woo-hoo!']) });
        }
      }
    }
    s.birds = s.birds.filter((b) => !b.gone);

    // punch / palm-push a bird: a MOVING hand that reaches it knocks it out (a parked hand doesn't count)
    for (const h of aimHands(api)) {
      const key = h.player + h.name;
      const a = s.aim[key] || (s.aim[key] = { cool: 0, near: null });
      a.cool = Math.max(0, a.cool - dt);
      const pb = api.bodies[h.player], T = Math.max(pb.torso || H * 0.2, 20);
      const moving = pb.mode === 'mouse' ? h.speed > H * 0.4 : h.speed > PUNCH_SPEED * T;
      let best = null, bd = Infinity;
      for (const b of s.birds) {
        if (!birdAlive(b)) continue;
        // check along the hand's path this frame, so a fast punch can't skip over a bird
        const d = api.distToSegment(b.x, b.y, h.prevX, h.prevY, h.x, h.y);
        if (d < b.r * 1.4 + H * 0.025 && d < bd) { best = b; bd = d; }
      }
      a.near = best;
      if (best && moving && a.cool <= 0) { shoot(api, s, h, best); a.cool = COOLDOWN; a.near = null; }
    }

    for (const sh of s.shots) sh.t += dt;
    s.shots = s.shots.filter((sh) => sh.t < 0.4);
    for (const rc of s.raccoons) rc.t += dt;
    s.raccoons = s.raccoons.filter((rc) => rc.t < 1.4);
  },

  draw(api, g) {
    const s = api.state, H = api.h, W = api.w;
    drawScenery(api, g);
    for (const b of s.birds) drawBird(api, g, b);
    for (const sh of s.shots) {            // "POW" ring
      const k = sh.t / 0.4;
      g.strokeStyle = sh.col; g.globalAlpha = 1 - k; g.lineWidth = H * 0.012;
      g.beginPath(); g.arc(sh.x, sh.y, H * (0.03 + k * 0.09), 0, Math.PI * 2); g.stroke();
      g.font = api.font(H * 0.05, 900); g.textAlign = 'center'; g.fillStyle = '#fff';
      g.fillText('POW!', sh.x, sh.y - H * (0.08 + k * 0.04));
      g.globalAlpha = 1;
    }
    drawGrass(api, g);
    for (const rc of s.raccoons) drawRaccoon(api, g, rc);

    // crosshairs (only raised hands)
    for (const h of aimHands(api)) drawCrosshair(api, g, h, s.aim[h.player + h.name]);
    if (!aimHands(api).length && api.elapsed > 2) {
      g.font = api.font(H * 0.04, 800); g.textAlign = 'center'; g.fillStyle = '#fff';
      g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 6;
      g.strokeText('Raise your hands to aim!', W / 2, H * 0.88); g.fillText('Raise your hands to aim!', W / 2, H * 0.88);
    }

    // scores (2 players: side by side at the top centre, clear of the timer)
    g.textBaseline = 'top'; g.font = api.font(H * 0.055, 900); g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,0.45)';
    if (s.twoP) {
      for (const p of [0, 1]) {
        const txt = PNAME[p] + ' ' + s.scores[p], x = W / 2 + (p ? 1 : -1) * W * 0.03;
        g.textAlign = p ? 'left' : 'right';
        g.strokeText(txt, x, H * 0.03); g.fillStyle = PCOL[p]; g.fillText(txt, x, H * 0.03);
      }
    } else {
      g.textAlign = 'left'; const txt = '🦆 ' + s.scores[0];
      g.strokeText(txt, W * 0.03, H * 0.03); g.fillStyle = '#fff'; g.fillText(txt, W * 0.03, H * 0.03);
    }
    g.textBaseline = 'alphabetic';
  },

  summary(api) {
    const s = api.state;
    if (s.twoP) {
      const [a, b] = s.scores;
      return a === b ? `It's a tie, ${a} each!` : `${a > b ? 'Orange' : 'Blue'} wins ${Math.max(a, b)} to ${Math.min(a, b)}!`;
    }
    return `${s.hits[0]} birds caught, ${s.escaped} flew away.` + (api.score >= 25 ? ' Super sharpshooter!' : '');
  },
});

function U_clampX(api, x) { return api.clamp(x, api.w * 0.1, api.w * 0.9); }
})();
