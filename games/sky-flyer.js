// Sky Flyer — YOU are the airplane. Hold your arms out like wings:
//   tilt your arms (one hand higher)    → bank and turn left / right
//   raise both arms above your shoulders → climb;  lower them → dive
//   JUMP                                 → speed boost
// Fly through the golden rings over tropical islands. Each ring adds time; the flight ends when the clock runs out.
// Easy gently helps with height, so little pilots only need to steer left and right.
(() => {
const LEVELS = [
  { name: 'Easy',   ring: 175, speed: 520, bonus: 4,   start: 45, assist: 0.75, wiggle: 0.7, balloons: 0 },
  { name: 'Medium', ring: 135, speed: 640, bonus: 3,   start: 40, assist: 0.3,  wiggle: 1.0, balloons: 0.25 },
  { name: 'Hard',   ring: 105, speed: 780, bonus: 2.5, start: 35, assist: 0,    wiggle: 1.3, balloons: 0.45 },
];
const RING_GAP = 950, MIN_ALT = 40, MAX_ALT = 720, CAM_BACK = 320, CAM_UP = 70;
const MAX_SIDE = 760, MAX_CLIMB = 380;

// ------------------------------------------------------------ body → controls
function flyInput(api, body) {
  if (body.mode === 'mouse') {            // mouse: left/right = bank, up/down = climb/dive
    const h = api.hands().find((x) => x.name === 'rightHand');
    if (!h) return { bank: 0, pitch: 0, ok: false };
    return { bank: api.clamp((h.x / api.w - 0.5) * 2.4, -1, 1), pitch: api.clamp((0.5 - h.y / api.h) * 2.4, -1, 1), ok: true };
  }
  if (!body.present) return { bank: 0, pitch: 0, ok: false };
  const T = Math.max((body.baseline && body.baseline.torso) || body.torso, 20);
  const dz = (v, d) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
  const L = body.pts.leftHand, R = body.pts.rightHand, sh = body.shoulderMid;
  const handsOk = L && R && L.vis > 0.4 && R.vis > 0.4 && Math.abs(R.x - L.x) > 0.6 * T;
  if (handsOk) {
    const [a, b] = L.x < R.x ? [L, R] : [R, L];                       // screen-left hand, screen-right hand
    const ang = Math.atan2(b.y - a.y, b.x - a.x);                     // + = right wing down → bank right
    const lift = (sh.y - (a.y + b.y) / 2) / T;                        // + = arms above shoulders
    return { bank: api.clamp(dz(ang / 0.6, 0.1), -1, 1), pitch: api.clamp(dz(lift / 0.7, 0.18), -1, 1), ok: true, wings: true };
  }
  // no clear "wings": lean your body to steer instead
  const ls = body.pts.leftShoulder, rs = body.pts.rightShoulder;
  const [a, b] = ls.x < rs.x ? [ls, rs] : [rs, ls];
  const tilt = Math.atan2(b.y - a.y, b.x - a.x);
  return { bank: api.clamp(dz(tilt / 0.3, 0.12), -1, 1), pitch: 0, ok: true, wings: false };
}

// ------------------------------------------------------------ world
function pathPoint(s, z) {              // the wiggly course the rings follow
  const w = s.L.wiggle;
  return {
    x: Math.sin(z * 0.00045 + s.seed) * 520 * w + Math.sin(z * 0.0011 + s.seed * 2) * 200 * w,
    y: 260 + Math.sin(z * 0.0007 + s.seed * 3) * 150 * w + Math.sin(z * 0.0019) * 50 * w,
  };
}

function spawnAhead(api, s) {
  while (s.nextRing < s.z + 9000) {
    const p = pathPoint(s, s.nextRing);
    s.rings.push({ x: p.x, y: api.clamp(p.y, MIN_ALT + 60, MAX_ALT - 80), z: s.nextRing, r: s.L.ring, state: 'open', t: 0 });
    if (Math.random() < s.L.balloons && s.nextRing > 3000) {
      const side = Math.random() < 0.5 ? -1 : 1;
      s.balloons.push({ x: p.x + side * api.rand(s.L.ring * 0.9, s.L.ring * 1.6), y: p.y + api.rand(-80, 80), z: s.nextRing + RING_GAP / 2, r: 70, hit: false, col: api.pick(['#ef5350', '#ab47bc', '#ffa726', '#26c6da']) });
    }
    s.nextRing += RING_GAP;
  }
  while (s.nextIsland < s.z + 12000) {
    const p = pathPoint(s, s.nextIsland), side = Math.random() < 0.5 ? -1 : 1;
    const r = api.rand(220, 520);
    s.islands.push({ x: p.x + side * api.rand(r + 250, r + 1500), z: s.nextIsland, r, h: api.rand(25, 70), trees: Math.floor(api.rand(2, 6)), seed: Math.random() * 100 });
    s.nextIsland += api.rand(700, 1500);
  }
  while (s.nextCloud < s.z + 12000) {
    s.clouds.push({ x: api.rand(-2500, 2500), y: api.rand(650, 1100), z: s.nextCloud, r: api.rand(120, 260) });
    s.nextCloud += api.rand(500, 1100);
  }
  while (s.nextPatch < s.z + 9000) {
    s.patches.push({ x: api.rand(-2500, 2500), z: s.nextPatch, r: api.rand(120, 380), k: Math.random() });
    s.nextPatch += api.rand(150, 350);
  }
}

// ------------------------------------------------------------ drawing helpers
function cam(s) { return { x: s.px, y: s.py + CAM_UP, z: s.z - CAM_BACK }; }
function proj(api, s, c, x, y, z) {
  const dz = z - c.z; if (dz < 30) return null;
  const F = api.h * 0.95, k = F / dz;
  return { x: api.w / 2 + (x - c.x) * k, y: s.horizon + (c.y - y) * k, k, dz };
}

function drawIsland(api, g, s, c, isl) {
  const top = proj(api, s, c, isl.x, isl.h, isl.z), base = proj(api, s, c, isl.x, 0, isl.z);
  if (!top || top.dz > 11000) return;
  const fog = Math.min(1, top.dz / 11000);
  const rx = isl.r * base.k, ryBase = Math.max(2, rx * Math.min(0.5, (c.y) / base.dz) * 1.2), ryTop = ryBase * 0.85;
  g.globalAlpha = 1 - fog * 0.6;
  g.fillStyle = '#7fd6ff'; g.beginPath(); g.ellipse(base.x, base.y + ryBase * 0.1, rx * 1.12, ryBase * 1.15, 0, 0, Math.PI * 2); g.fill();  // shallow water
  g.fillStyle = '#e9d8a6'; g.beginPath(); g.ellipse(base.x, base.y, rx, ryBase, 0, 0, Math.PI * 2); g.fill();                              // beach
  g.fillStyle = '#c9a77a'; g.fillRect(base.x - rx * 0.86, top.y, rx * 1.72, base.y - top.y);                                                // cliff
  g.fillStyle = '#7cc35a'; g.beginPath(); g.ellipse(top.x, top.y, rx * 0.86, ryTop, 0, 0, Math.PI * 2); g.fill();                          // grass
  g.fillStyle = '#5fa845';
  for (let i = 0; i < 4; i++) { const a = isl.seed + i * 1.7; g.beginPath(); g.ellipse(top.x + Math.cos(a) * rx * 0.45, top.y + Math.sin(a) * ryTop * 0.4, rx * 0.2, ryTop * 0.3, 0, 0, Math.PI * 2); g.fill(); }
  // palm trees
  for (let i = 0; i < isl.trees; i++) {
    const a = isl.seed * 3 + i * 2.4, tx = top.x + Math.cos(a) * rx * 0.55, ty = top.y + Math.sin(a) * ryTop * 0.5, th = 95 * top.k;
    if (th < 2) continue;
    g.strokeStyle = '#8d6e63'; g.lineWidth = Math.max(1, th * 0.09); g.lineCap = 'round';
    g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + th * 0.15, ty - th * 0.5, tx + th * 0.05, ty - th); g.stroke();
    g.fillStyle = '#2e8b3e';
    for (let l = 0; l < 5; l++) { const la = -Math.PI / 2 + (l - 2) * 0.75; g.beginPath(); g.ellipse(tx + th * 0.05 + Math.cos(la) * th * 0.28, ty - th + Math.sin(la) * th * 0.12 + th * 0.06, th * 0.3, th * 0.08, la, 0, Math.PI * 2); g.fill(); }
  }
  g.globalAlpha = 1;
}

function drawRing(api, g, s, c, rg, isNext) {
  const p = proj(api, s, c, rg.x, rg.y, rg.z); if (!p || p.dz > 9000) return;
  const R = rg.r * p.k, lw = Math.max(2, rg.r * 0.16 * p.k);
  const fog = Math.min(1, p.dz / 9000);
  g.globalAlpha = rg.state === 'got' ? Math.max(0, 0.6 - rg.t * 3) : 1 - fog * 0.5;
  const col = rg.state === 'missed' ? '#b0bec5' : '#ffd23f';
  if (isNext && !api.lowQuality) { g.shadowColor = '#fff59d'; g.shadowBlur = 25; }
  g.strokeStyle = '#b8860b'; g.lineWidth = lw * 1.25; g.beginPath(); g.ellipse(p.x, p.y + lw * 0.15, R, R * 1.0, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.ellipse(p.x, p.y, R, R, 0, 0, Math.PI * 2); g.stroke();
  g.shadowBlur = 0;
  if (isNext) {           // sparkle ticks around the next ring
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = Math.max(1.5, lw * 0.25);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + api.elapsed * 1.5; g.beginPath(); g.moveTo(p.x + Math.cos(a) * R * 1.12, p.y + Math.sin(a) * R * 1.12); g.lineTo(p.x + Math.cos(a) * R * 1.25, p.y + Math.sin(a) * R * 1.25); g.stroke(); }
  }
  g.globalAlpha = 1;
}

function drawBalloon(api, g, s, c, bl) {
  const p = proj(api, s, c, bl.x, bl.y, bl.z); if (!p || p.dz > 9000) return;
  const R = bl.r * p.k;
  g.fillStyle = bl.col; g.beginPath(); g.ellipse(p.x, p.y, R, R * 1.15, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(p.x - R * 0.3, p.y - R * 0.4, R * 0.25, R * 0.4, -0.4, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#5d4037'; g.lineWidth = Math.max(1, R * 0.04);
  g.beginPath(); g.moveTo(p.x - R * 0.5, p.y + R * 0.95); g.lineTo(p.x - R * 0.2, p.y + R * 1.5); g.moveTo(p.x + R * 0.5, p.y + R * 0.95); g.lineTo(p.x + R * 0.2, p.y + R * 1.5); g.stroke();
  g.fillStyle = '#8d6e63'; g.fillRect(p.x - R * 0.25, p.y + R * 1.5, R * 0.5, R * 0.35);
}

function drawCloud(api, g, s, c, cl) {
  const p = proj(api, s, c, cl.x, cl.y, cl.z); if (!p || p.dz > 12000) return;
  const R = cl.r * p.k;
  g.fillStyle = `rgba(255,255,255,${0.85 * (1 - p.dz / 12000)})`;
  for (const [dx, dy, rr] of [[0, 0, 1], [0.9, 0.15, 0.75], [-0.9, 0.15, 0.7], [0.4, -0.35, 0.7]]) { g.beginPath(); g.arc(p.x + dx * R, p.y + dy * R, rr * R, 0, Math.PI * 2); g.fill(); }
}

function drawPlane(api, g, s) {
  const W = api.w, H = api.h, S = H * 0.17;
  g.save();
  g.translate(W / 2, H * 0.7 - s.pitchVis * H * 0.03);
  g.rotate(s.bankVis * 0.7);
  if (s.bumpT > 0) g.rotate(Math.sin(s.bumpT * 40) * 0.15);
  g.lineJoin = 'round';
  if (s.boostT > 0) {                                  // exhaust flames
    g.fillStyle = 'rgba(255,170,0,0.75)';
    for (const side of [-1, 1]) { g.beginPath(); g.ellipse(side * S * 0.16, S * 0.3, S * 0.07, S * (0.16 + Math.random() * 0.1), 0, 0, Math.PI * 2); g.fill(); }
  }
  // soft shadow under everything
  g.fillStyle = 'rgba(0,40,90,0.18)'; g.beginPath(); g.ellipse(0, S * 0.45, S * 1.4, S * 0.12, 0, 0, Math.PI * 2); g.fill();
  // main wings: chunky, with a lighter top surface and red/yellow stripes
  const wing = (side) => {
    g.save(); g.scale(side, 1);
    g.fillStyle = '#d7dde3';
    g.beginPath(); g.moveTo(S * 0.15, -S * 0.02); g.lineTo(S * 1.75, -S * 0.12); g.quadraticCurveTo(S * 1.9, -S * 0.04, S * 1.75, S * 0.12); g.lineTo(S * 0.15, S * 0.2); g.closePath(); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(S * 0.15, -S * 0.04); g.lineTo(S * 1.75, -S * 0.14); g.quadraticCurveTo(S * 1.88, -S * 0.07, S * 1.74, S * 0.02); g.lineTo(S * 0.15, S * 0.1); g.closePath(); g.fill();
    for (const [x0, col] of [[S * 0.95, '#f4b400'], [S * 1.3, '#d84315']]) {
      g.fillStyle = col; g.beginPath(); g.moveTo(x0, -S * 0.09); g.lineTo(x0 + S * 0.14, -S * 0.1); g.lineTo(x0 + S * 0.14, S * 0.07); g.lineTo(x0, S * 0.08); g.closePath(); g.fill();
    }
    g.restore();
  };
  wing(-1); wing(1);
  // tailplane behind (higher on screen)
  g.fillStyle = '#ffffff'; api.roundRect(g, -S * 0.55, -S * 0.42, S * 1.1, S * 0.13, S * 0.06); g.fill();
  g.fillStyle = '#d84315'; g.fillRect(-S * 0.55, -S * 0.42, S * 0.14, S * 0.13); g.fillRect(S * 0.41, -S * 0.42, S * 0.14, S * 0.13);
  // fuselage seen from behind
  const fg = g.createRadialGradient(-S * 0.08, -S * 0.05, S * 0.03, 0, 0, S * 0.38);
  fg.addColorStop(0, '#ffffff'); fg.addColorStop(1, '#b0bec5');
  g.fillStyle = fg; g.beginPath(); g.ellipse(0, S * 0.02, S * 0.32, S * 0.34, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d84315'; g.beginPath(); g.ellipse(0, S * 0.02, S * 0.32, S * 0.34, 0, 0.15 * Math.PI, 0.85 * Math.PI); g.fill();
  // tail fin
  g.fillStyle = '#f4b400'; g.beginPath(); g.moveTo(-S * 0.06, -S * 0.15); g.lineTo(S * 0.06, -S * 0.15); g.lineTo(S * 0.03, -S * 0.72); g.lineTo(-S * 0.03, -S * 0.72); g.closePath(); g.fill();
  // cockpit with the pilot
  g.fillStyle = 'rgba(144,202,249,0.9)'; g.beginPath(); g.ellipse(0, -S * 0.22, S * 0.17, S * 0.15, 0, Math.PI, 0); g.fill();
  g.font = api.emojiFont(S * 0.24); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🦊', 0, -S * 0.27);
  // spinning propeller blur
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = S * 0.04;
  const pa = api.elapsed * 40; g.beginPath(); g.moveTo(Math.cos(pa) * S * 0.5, S * 0.02 + Math.sin(pa) * S * 0.5); g.lineTo(-Math.cos(pa) * S * 0.5, S * 0.02 - Math.sin(pa) * S * 0.5); g.stroke();
  g.restore();
}

Arcade.register({
  id: 'sky-flyer',
  title: 'Sky Flyer',
  emoji: '✈️',
  blurb: 'Be the airplane! Arms out like wings and fly through the rings.',
  howTo: 'Arms out like wings! Tilt them to turn, raise them to climb, lower them to dive. Jump for a speed boost!',
  levels: LEVELS.map((l) => l.name),
  music: 'race',
  calibrate: true,
  showSkeleton: false,
  showHands: false,
  showScore: false,

  setup(api) {
    const L = LEVELS[api.level] || LEVELS[0];
    Object.assign(api.state, {
      L, seed: Math.random() * 10, z: 0, px: 0, py: 260, vx: 0, vy: 0, speed: L.speed,
      bank: 0, pitch: 0, bankVis: 0, pitchVis: 0, horizon: api.h * 0.42,
      rings: [], islands: [], clouds: [], patches: [], balloons: [],
      nextRing: 1400, nextIsland: 300, nextCloud: 0, nextPatch: 0,
      time: L.start, got: 0, missed: 0, streak: 0, bestStreak: 0, score: 0,
      boostT: 0, boostCd: 0, wasJumping: false, bumpT: 0, overT: 0, noWingsT: 0,
    });
    spawnAhead(api, api.state);
  },

  update(api, body, dt) {
    const s = api.state, L = s.L;
    if (s.overT > 0) { s.overT += dt; if (s.overT > 1.6) api.end(); return; }
    if (api.elapsed < 0.05) return;

    // ---- controls
    const inp = flyInput(api, body);
    s.noWingsT = inp.ok && inp.wings === false ? s.noWingsT + dt : 0;
    s.bank += (inp.bank - s.bank) * Math.min(1, dt * 5);
    s.pitch += (inp.pitch - s.pitch) * Math.min(1, dt * 5);
    // Easy/Medium: gently guide the height toward the next ring
    const next = s.rings.find((r) => r.state === 'open' && r.z > s.z);
    let pitch = s.pitch;
    if (next && L.assist > 0) pitch = api.clamp(pitch * (1 - L.assist * 0.5) + api.clamp((next.y - s.py) / 150, -1, 1) * L.assist, -1, 1);

    // ---- boost: jump
    if (s.boostT > 0) s.boostT -= dt; else if (s.boostCd > 0) s.boostCd -= dt;
    const jumped = body.present && body.jumping && !s.wasJumping; s.wasJumping = body.present && body.jumping;
    if (jumped && s.boostT <= 0 && s.boostCd <= 0) { s.boostT = 2.5; s.boostCd = 4; api.sfx('combo'); api.floatText('BOOST!', api.w / 2, api.h * 0.45, '#ffab40'); }
    const speed = s.speed * (s.boostT > 0 ? 1.55 : 1) * (s.bumpT > 0 ? 0.6 : 1);

    // ---- fly
    s.vx += (s.bank * MAX_SIDE - s.vx) * Math.min(1, dt * 3);
    s.vy += (pitch * MAX_CLIMB - s.vy) * Math.min(1, dt * 3);
    s.px += s.vx * dt; s.py = api.clamp(s.py + s.vy * dt, MIN_ALT, MAX_ALT);
    s.z += speed * dt;
    s.speed += dt * 2.5;                               // slowly faster over time
    s.bankVis += (s.bank - s.bankVis) * Math.min(1, dt * 6);
    s.pitchVis += (pitch - s.pitchVis) * Math.min(1, dt * 6);
    s.horizon = api.h * (0.42 + s.pitchVis * 0.05) + (s.py - 260) * 0.0004 * api.h;
    s.time -= dt; s.bumpT = Math.max(0, s.bumpT - dt);

    // ---- rings
    for (const rg of s.rings) {
      if (rg.state === 'got') rg.t += dt;
      if (rg.state !== 'open' || rg.z > s.z) continue;
      const d = Math.hypot(rg.x - s.px, rg.y - s.py);
      if (d < rg.r * 0.92) {
        rg.state = 'got'; s.got++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak);
        const pts = 100 + Math.min(s.streak - 1, 10) * 20;
        // the time bonus shrinks as the flight goes on, so even a perfect flight lands after a few minutes
        const bonus = Math.round(L.bonus * Math.max(0.25, 1 - s.got / 30) * 10) / 10;
        s.score += pts; s.time += bonus;
        api.floatText(`+${bonus}s`, api.w / 2, api.h * 0.33, '#ffe66d');
        if (s.streak >= 3) api.floatText(`${s.streak} rings in a row!`, api.w / 2, api.h * 0.26, '#ffffff');
        api.tone(660, 0.08, 'triangle', 0.12, 990); api.tone(990, 0.12, 'triangle', 0.1, 1320, 0.07);
        api.burst(api.w / 2, api.h * 0.45, '#ffd23f', 18);
      } else {
        rg.state = 'missed'; s.missed++; s.streak = 0;
        api.tone(220, 0.15, 'sine', 0.08, 160);
      }
    }
    // ---- balloons and islands: bump into them and you wobble and slow down
    for (const bl of s.balloons) {
      if (bl.hit || bl.z > s.z || bl.z < s.z - 60) continue;
      if (Math.hypot(bl.x - s.px, bl.y - s.py) < bl.r + 40) { bl.hit = true; s.bumpT = 1; s.time -= 2; s.streak = 0; api.sfx('bad'); api.shake(10); api.floatText('Bonk! -2s', api.w / 2, api.h * 0.4, '#ff8a80'); }
    }
    for (const isl of s.islands) {
      if (isl.hit || Math.abs(isl.z - s.z) > isl.r * 0.8) continue;
      if (Math.abs(isl.x - s.px) < isl.r * 0.8 && s.py < isl.h + 120) { isl.hit = true; s.bumpT = 0.8; s.py = isl.h + 140; api.sfx('bad'); api.shake(8); api.floatText('Pull up!', api.w / 2, api.h * 0.4, '#ffcc80'); }
    }

    // ---- recycle the world
    const behind = s.z - CAM_BACK - 100;
    s.rings = s.rings.filter((r) => r.z > behind || (r.state === 'got' && r.t < 0.4));
    s.islands = s.islands.filter((r) => r.z + r.r > behind);
    s.clouds = s.clouds.filter((r) => r.z > behind);
    s.patches = s.patches.filter((r) => r.z + r.r > behind);
    s.balloons = s.balloons.filter((r) => r.z > behind);
    spawnAhead(api, s);

    api.score = s.score + Math.floor(s.z / 100);
    if (s.time <= 0) { s.time = 0; s.overT = 0.01; api.sfx('end'); }
  },

  draw(api, g) {
    const s = api.state, W = api.w, H = api.h, c = cam(s);
    g.save();
    // bank the whole world around the screen centre
    g.translate(W / 2, H / 2); g.rotate(-s.bankVis * 0.35); g.translate(-W / 2, -H / 2);
    const hz = s.horizon;
    const sky = g.createLinearGradient(0, hz - H, 0, hz);
    sky.addColorStop(0, '#3fa9f5'); sky.addColorStop(1, '#bfe9ff');
    g.fillStyle = sky; g.fillRect(-W, hz - H * 1.5, W * 3, H * 1.5);
    const sea = g.createLinearGradient(0, hz, 0, hz + H);
    sea.addColorStop(0, '#6fc3ec'); sea.addColorStop(1, '#2f7fd1');
    g.fillStyle = sea; g.fillRect(-W, hz, W * 3, H * 2);
    // far-away islands on the horizon (parallax)
    g.fillStyle = 'rgba(90,150,110,0.55)';
    for (let i = 0; i < 6; i++) {
      const x = ((i * 0.23 - s.px * 0.00008) % 1.4 + 1.4) % 1.4 * W * 1.4 - W * 0.2, w = W * (0.08 + (i % 3) * 0.04);
      g.beginPath(); g.ellipse(x, hz, w, H * (0.02 + (i % 2) * 0.015), 0, Math.PI, 0); g.fill();
    }
    // light water patches (show speed)
    g.fillStyle = 'rgba(190,235,255,0.45)';
    for (const pt of s.patches) {
      const p = proj(api, s, c, pt.x, 0, pt.z); if (!p || p.dz > 7000) continue;
      const rx = pt.r * p.k, ry = Math.max(1, rx * Math.min(0.5, c.y / p.dz) * 1.1);
      g.beginPath(); g.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2); g.fill();
    }
    // everything else, far to near
    const next = s.rings.find((r) => r.state === 'open' && r.z > s.z);
    const objs = [];
    for (const o of s.islands) objs.push([o.z, () => drawIsland(api, g, s, c, o)]);
    for (const o of s.clouds) objs.push([o.z, () => drawCloud(api, g, s, c, o)]);
    for (const o of s.balloons) if (!o.hit) objs.push([o.z, () => drawBalloon(api, g, s, c, o)]);
    for (const o of s.rings) objs.push([o.z, () => drawRing(api, g, s, c, o, o === next)]);
    objs.sort((a, b) => b[0] - a[0]);
    for (const [, fn] of objs) fn();
    // dotted guide toward the next ring
    if (next) {
      const p = proj(api, s, c, next.x, next.y, next.z);
      if (p) {
        g.fillStyle = 'rgba(255,255,255,0.9)';
        const sx = W / 2, sy = H * 0.6;
        for (let i = 1; i <= 5; i++) { const k = i / 6; g.beginPath(); g.arc(sx + (p.x - sx) * k, sy + (p.y - sy) * k, H * 0.006 * (1.4 - k), 0, Math.PI * 2); g.fill(); }
      }
    }
    g.restore();

    drawPlane(api, g, s);

    // speed lines while boosting
    if (s.boostT > 0) {
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3;
      for (let i = 0; i < 14; i++) { const a = i * 0.45 + api.elapsed * 3, r0 = H * 0.45, r1 = H * 0.75; g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * r0 * 1.6, H / 2 + Math.sin(a) * r0); g.lineTo(W / 2 + Math.cos(a) * r1 * 1.6, H / 2 + Math.sin(a) * r1); g.stroke(); }
    }

    // HUD
    g.textBaseline = 'middle';
    g.font = api.font(H * 0.06, 900); g.textAlign = 'center';
    g.fillStyle = s.time < 8 ? '#ff5252' : '#ffffff'; g.strokeStyle = 'rgba(0,60,120,0.5)'; g.lineWidth = 6;
    const tt = `⏱ ${Math.ceil(s.time)}`; g.strokeText(tt, W / 2, H * 0.06); g.fillText(tt, W / 2, H * 0.06);
    g.textAlign = 'left'; g.font = api.font(H * 0.045, 900);
    const rt = `⭕ ${s.got}`; g.strokeText(rt, W * 0.03, H * 0.06); g.fillText(rt, W * 0.03, H * 0.06);
    g.textAlign = 'right';
    const st = String(api.score); g.strokeText(st, W * 0.97, H * 0.06); g.fillText(st, W * 0.97, H * 0.06);
    // boost ready meter
    g.font = api.font(H * 0.026, 700); g.textAlign = 'left'; g.fillStyle = s.boostT <= 0 && s.boostCd <= 0 ? '#ffe66d' : 'rgba(255,255,255,0.5)';
    g.fillText(s.boostT > 0 ? '🔥 BOOST!' : s.boostCd > 0 ? 'Boost recharging…' : 'Jump for BOOST', W * 0.03, H * 0.12);
    if (s.noWingsT > 2 && s.overT <= 0) {
      g.textAlign = 'center'; g.font = api.font(H * 0.04, 800); g.fillStyle = '#fff'; g.strokeText('Arms out like wings! ✈️', W / 2, H * 0.9); g.fillText('Arms out like wings! ✈️', W / 2, H * 0.9);
    }
    if (s.overT > 0) {
      g.textAlign = 'center'; g.font = api.font(H * 0.11, 900); g.fillStyle = '#ffe66d'; g.lineWidth = 10;
      g.strokeText('LANDING!', W / 2, H * 0.45); g.fillText('LANDING!', W / 2, H * 0.45);
    }
    g.textBaseline = 'alphabetic';
  },

  summary(api) {
    const s = api.state;
    return `${s.L.name} · ${s.got} rings · best streak ${s.bestStreak} · flew ${(s.z / 4000).toFixed(1)} km`;
  },
});
})();
