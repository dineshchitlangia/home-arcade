// Turbo Racer (car) and Bike Rush (bicycle) — arcade pseudo-3D road racing.
//  Car:  hold an imaginary steering wheel with both hands and turn it. The car accelerates by itself.
//  Bike: jog in place to pedal (faster jogging = faster bike) and lean left/right to steer.
// Collect coins, avoid traffic, stay on the road.
(() => {
const SEG = 200;            // world units per road segment (1 segment ≈ 5 m)
const ROAD = 2000;          // half road width
const DRAW = 150;           // segments drawn ahead
const CAM_H = 1000, DEPTH = 0.84, PLAYER_Z = CAM_H * DEPTH * 1.6;
const TRAFFIC_COLORS = ['#e63946', '#ffb703', '#219ebc', '#8338ec', '#06d6a0', '#f1faee'];

function buildRoad() {
  // Random but smooth sequence of straights and curves
  const curves = [];
  while (curves.length < 6000) {
    const len = 40 + Math.floor(Math.random() * 80);
    const c = Math.random() < 0.35 ? 0 : (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random() * 3.5);
    for (let i = 0; i < len; i++) {
      const ease = Math.min(1, i / 15, (len - i) / 15);   // ease in and out of bends
      curves.push(c * ease);
    }
  }
  return curves;
}

function steerInput(api, body) {
  if (!body.present) return { s: 0, mode: 'none' };
  const L = body.pts.leftHand, R = body.pts.rightHand, T = body.torso || 100;
  const hipY = body.hipMid ? body.hipMid.y : body.shoulderMid.y + T;
  const handsUp = L && R && L.y < hipY - 0.15 * T && R.y < hipY - 0.15 * T && Math.abs(R.x - L.x) > 0.4 * T;
  const dz = (v, d) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
  if (handsUp) {
    const ang = Math.atan2(R.y - L.y, R.x - L.x);                       // wheel angle (radians)
    return { s: U.clamp(dz(ang / 0.65, 0.08), -1, 1), mode: 'wheel', ang };
  }
  const ls = body.pts.leftShoulder, rs = body.pts.rightShoulder;
  const tilt = Math.atan2(rs.y - ls.y, rs.x - ls.x);
  const hipsOk = body.pts.leftHip && (body.pts.leftHip.vis + body.pts.rightHip.vis) / 2 > 0.4;
  const shift = hipsOk ? (body.shoulderMid.x - body.hipMid.x) / T : 0;
  return { s: U.clamp(dz((shift * 2 + tilt * 1.6) / 0.5, 0.1), -1, 1), mode: 'lean', ang: tilt };
}

function makeRacer(kind) {
  const bike = kind === 'bike';
  const MAX = SEG * (bike ? 38 : 60);   // top speed, units/s
  return {
    setup(api) {
      const s = api.state;
      s.curves = buildRoad(); s.pos = 0; s.speed = 0; s.x = 0; s.steer = 0; s.coins = 0; s.crashT = 0; s.pedal = 0;
      s.traffic = []; s.items = []; s.nextSpawn = SEG * 40; s.dist = 0; s.offroad = 0;
    },
    update(api, body, dt) {
      const s = api.state;
      const inp = steerInput(api, body);
      s.inputMode = inp.mode; s.wheelAng = inp.ang || 0;
      s.steer += (inp.s - s.steer) * Math.min(1, dt * 8);
      // speed
      let target = bike ? (body.run > 0.05 ? MAX * (0.35 + 0.65 * body.run) : 0) : MAX;
      if (Math.abs(s.x) > 1) { target = Math.min(target, MAX * 0.3); s.offroad += dt; }
      if (s.crashT > 0) { s.crashT -= dt; target = Math.min(target, MAX * 0.25); }
      const acc = target > s.speed ? MAX * (bike ? 0.5 : 0.35) : MAX * 0.8;
      s.speed += U.clamp(target - s.speed, -acc * dt, acc * dt);
      const sp = s.speed / MAX;
      s.pos += s.speed * dt; s.dist += s.speed * dt / SEG * 5; s.pedal += s.speed * dt / SEG * 0.6;
      const seg = Math.floor((s.pos + PLAYER_Z) / SEG);
      const curve = s.curves[seg % s.curves.length];
      s.x += s.steer * dt * 2.2 * Math.max(0.25, sp);
      s.x -= curve * dt * 0.33 * sp * sp;                                  // bends push you outward
      s.x = U.clamp(s.x, -2.2, 2.2);
      // spawn traffic and coins ahead
      while (s.nextSpawn < s.pos + DRAW * SEG) {
        const z = s.nextSpawn;
        if (Math.random() < 0.55) s.traffic.push({ z, x: api.pick([-0.6, 0, 0.6]) + api.rand(-0.1, 0.1), v: MAX * api.rand(0.3, 0.55), color: api.pick(TRAFFIC_COLORS), driver: api.pick(['🐷', '🐮', '🐔', '🐸', '🐨', '🐹']) });
        else { const lane = api.pick([-0.6, 0, 0.6]); for (let i = 0; i < 5; i++) s.items.push({ z: z + i * SEG * 2, x: lane, taken: false }); }
        s.nextSpawn += SEG * api.lerp(28, 14, Math.min(1, api.elapsed / 60));
      }
      // move traffic; collisions
      const pz = s.pos + PLAYER_Z;
      for (const c of s.traffic) {
        c.z += c.v * dt;
        const rel = c.z - pz;
        if (rel > -SEG * 0.2 && rel < SEG * 0.6 && Math.abs(c.x - s.x) < 0.42 && s.crashT <= 0 && s.speed > c.v) {
          s.speed = c.v * 0.6; s.crashT = 1.0; c.z = pz + SEG * 3;
          api.sfx('bad'); api.shake(22); api.flash('rgba(255,60,60,0.35)');
        }
      }
      for (const it of s.items) {
        const rel = it.z - pz;
        if (!it.taken && rel > -SEG * 0.5 && rel < SEG * 0.5 && Math.abs(it.x - s.x) < 0.35) {
          it.taken = true; s.coins++; api.addScore(10); api.sfx('pop');
          api.burst(api.w / 2, api.h * 0.75, '#ffd700', 10);
        }
      }
      s.traffic = s.traffic.filter((c) => c.z > s.pos - SEG * 2);
      s.items = s.items.filter((c) => !c.taken && c.z > s.pos - SEG * 2);
      api.score = s.coins * 10 + Math.floor(s.dist / 10);
      api.status = `${Math.round(s.dist)} m · 🪙 ${s.coins}`;
    },
    draw(api, g) { drawRoad(api, g, api.state, bike, MAX); },
    summary(api) { const s = api.state; return `${(s.dist / 1000).toFixed(2)} km · ${s.coins} coins`; },
  };
}

// ------------------------------------------------------------------ rendering
function drawRoad(api, g, s, bike, MAX) {
  const W = api.w, H = api.h, horizon = H * 0.42;
  const sky = g.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#2b5876'); sky.addColorStop(1, '#ffb88c');
  g.fillStyle = sky; g.fillRect(0, 0, W, horizon);
  // distant hills move with curves
  const hillOff = (s.x * 40 + s.pos * 0.0004 * (s.curves[Math.floor(s.pos / SEG) % s.curves.length] || 0)) % W;
  g.fillStyle = '#3d5a80';
  g.beginPath(); g.moveTo(0, horizon);
  for (let x = 0; x <= W; x += 20) g.lineTo(x, horizon - H * 0.06 - Math.sin((x + hillOff) * 0.006) * H * 0.04 - Math.sin((x + hillOff) * 0.017) * H * 0.02);
  g.lineTo(W, horizon); g.fill();
  g.fillStyle = '#4c956c'; g.fillRect(0, horizon, W, H - horizon);

  const base = Math.floor(s.pos / SEG), off = s.pos % SEG;
  const camX = s.x * ROAD;
  // project segment edges near -> far, with accumulated curve offsets
  const pts = [];
  let x = 0, dx = -(s.curves[base % s.curves.length] * (off / SEG));
  for (let n = 0; n <= DRAW; n++) {
    const z = n * SEG - off + 1;
    const scale = DEPTH / Math.max(z / CAM_H, 0.01);
    pts.push({ n, z, sx: W / 2 + (x - camX) * scale / CAM_H * (W / 2), sy: horizon + scale * (H - horizon) * 0.9, w: ROAD * scale / CAM_H * (W / 2), scale });
    dx += s.curves[(base + n) % s.curves.length] * 4;
    x += dx;
  }
  for (let n = DRAW - 1; n >= 0; n--) {
    const a = pts[n], b = pts[n + 1];
    if (a.sy < horizon) continue;
    const band = Math.floor((base + n) / 3) % 2;
    g.fillStyle = band ? '#4c956c' : '#55a375'; g.fillRect(0, b.sy, W, a.sy - b.sy + 1);
    quad(g, a.sx, a.sy, a.w * 1.15, b.sx, b.sy, b.w * 1.15, band ? '#e63946' : '#f1faee');
    quad(g, a.sx, a.sy, a.w, b.sx, b.sy, b.w, band ? '#5c5c66' : '#64646e');
    if (band) for (const lx of [-1 / 3, 1 / 3]) quad(g, a.sx + a.w * lx, a.sy, a.w * 0.02, b.sx + b.w * lx, b.sy, b.w * 0.02, '#eee');
  }
  // sprites far -> near: trees, coins, traffic
  const sprites = [];
  for (let n = DRAW - 1; n > 0; n--) {
    const i = base + n;
    if (i % 8 === 0) for (const side of [-1.5, 1.6]) sprites.push({ n, z: n * SEG - off, x: side * (1 + ((i * 13) % 7) / 20), kind: 'tree' });
  }
  for (const it of s.items) sprites.push({ z: it.z - s.pos, x: it.x, kind: 'coin' });
  for (const c of s.traffic) sprites.push({ z: c.z - s.pos, x: c.x, kind: 'car', color: c.color, driver: c.driver });
  sprites.sort((p, q) => q.z - p.z);
  for (const sp of sprites) {
    if (sp.z <= SEG * 0.3 || sp.z >= DRAW * SEG) continue;
    const k = Math.floor(sp.z / SEG + off / SEG), fr = (sp.z + off) / SEG - k;
    const a = pts[Math.min(k, DRAW)], b = pts[Math.min(k + 1, DRAW)];
    if (!a || !b) continue;
    const cx = a.sx + (b.sx - a.sx) * fr + (a.w + (b.w - a.w) * fr) * sp.x;
    const cy = a.sy + (b.sy - a.sy) * fr, w = a.w + (b.w - a.w) * fr;
    if (cy < horizon) continue;
    if (sp.kind === 'tree') drawTree(g, cx, cy, w * 0.35);
    else if (sp.kind === 'coin') { g.font = api.emojiFont(w * 0.12); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('🪙', cx, cy); }
    else drawCarRear(g, cx, cy, w * 0.42, sp.color, 0, sp.driver);
  }
  g.textBaseline = 'alphabetic';
  // the player
  // drawn at the same depth where collisions happen, so crashes line up with what you see
  const pScale = DEPTH * CAM_H / PLAYER_Z, px = W / 2, py = horizon + pScale * (H - horizon) * 0.9, pw = ROAD * pScale / CAM_H * (W / 2);
  if (bike) drawBike(g, px, py, pw * 0.75, s.steer, s.pedal, s.crashT > 0);
  else drawCarRear(g, px, py, pw * 0.42, s.crashT > 0 && Math.floor(s.crashT * 10) % 2 ? '#fff' : '#ff006e', s.steer, s.crashT > 0 ? '😵' : '🐶');
  // speedo + input hint
  const kmh = Math.round((s.speed / MAX) * (bike ? 45 : 240));
  g.fillStyle = 'rgba(0,0,0,0.5)'; api.roundRect(g, W * 0.03, H * 0.82, W * 0.16, H * 0.13, 16); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = api.font(H * 0.07, 900); g.fillText(kmh, W * 0.11, H * 0.905);
  g.font = api.font(H * 0.022, 700); g.fillText('km/h', W * 0.11, H * 0.935);
  // steering wheel indicator
  const wx = W * 0.89, wy = H * 0.86, wr = H * 0.07;
  g.save(); g.translate(wx, wy); g.rotate(s.steer * 1.2);
  g.strokeStyle = s.inputMode === 'none' ? 'rgba(255,255,255,0.3)' : '#fff'; g.lineWidth = 8;
  g.beginPath(); g.arc(0, 0, wr, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(-wr, 0); g.lineTo(wr, 0); g.moveTo(0, 0); g.lineTo(0, wr); g.stroke(); g.restore();
  g.font = api.font(H * 0.02, 700); g.fillStyle = '#fff'; g.fillText(s.inputMode === 'wheel' ? 'WHEEL' : s.inputMode === 'lean' ? 'LEAN' : '', wx, wy + wr + H * 0.03);
  if (bike && s.speed < MAX * 0.15 && api.elapsed > 1) { g.fillStyle = '#ffe66d'; g.font = api.font(H * 0.065, 900); g.fillText('JOG IN PLACE TO PEDAL!', W / 2, H * 0.3); }
  if (Math.abs(s.x) > 1) { g.fillStyle = '#ff6b6b'; g.font = api.font(H * 0.05, 900); g.fillText(s.x > 0 ? '⬅ BACK ON THE ROAD' : 'BACK ON THE ROAD ➡', W / 2, H * 0.36); }
}

function quad(g, x1, y1, w1, x2, y2, w2, color) {
  g.fillStyle = color; g.beginPath();
  g.moveTo(x1 - w1, y1); g.lineTo(x2 - w2, y2); g.lineTo(x2 + w2, y2); g.lineTo(x1 + w1, y1); g.closePath(); g.fill();
}
function drawTree(g, x, y, s) {
  g.fillStyle = '#6b4226'; g.fillRect(x - s * 0.08, y - s * 0.5, s * 0.16, s * 0.5);
  g.fillStyle = '#2d6a4f'; g.beginPath(); g.moveTo(x, y - s * 1.6); g.lineTo(x - s * 0.5, y - s * 0.4); g.lineTo(x + s * 0.5, y - s * 0.4); g.fill();
  g.fillStyle = '#40916c'; g.beginPath(); g.moveTo(x, y - s * 1.9); g.lineTo(x - s * 0.38, y - s * 1.0); g.lineTo(x + s * 0.38, y - s * 1.0); g.fill();
}
function drawCarRear(g, x, y, w, color, tilt, driver) {
  const h = w * 0.55;
  g.save(); g.translate(x, y); g.rotate(tilt * 0.06);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(0, 0, w * 0.55, h * 0.12, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#111'; g.fillRect(-w * 0.46, -h * 0.25, w * 0.16, h * 0.25); g.fillRect(w * 0.3, -h * 0.25, w * 0.16, h * 0.25);
  g.fillStyle = color; roundRect(g, -w * 0.5, -h * 0.75, w, h * 0.55, w * 0.06); g.fill();
  roundRect(g, -w * 0.36, -h * 1.1, w * 0.72, h * 0.42, w * 0.08); g.fill();
  g.fillStyle = '#9ad1f5'; roundRect(g, -w * 0.3, -h * 1.04, w * 0.6, h * 0.3, w * 0.05); g.fill();
  if (driver) { g.font = `${Math.round(h * 0.42)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(driver, -w * 0.12, -h * 0.9); g.textBaseline = 'alphabetic'; }
  g.fillStyle = '#ff2d2d'; g.fillRect(-w * 0.46, -h * 0.62, w * 0.16, h * 0.1); g.fillRect(w * 0.3, -h * 0.62, w * 0.16, h * 0.1);
  g.fillStyle = '#ddd'; g.fillRect(-w * 0.12, -h * 0.45, w * 0.24, h * 0.1);
  g.restore();
}
function drawBike(g, x, y, s, steer, pedal, crash) {
  g.save(); g.translate(x, y); g.rotate(steer * 0.25 + (crash ? Math.sin(pedal * 20) * 0.1 : 0));
  g.lineCap = 'round';
  g.fillStyle = '#222'; g.beginPath(); g.ellipse(0, -s * 0.12, s * 0.035, s * 0.13, 0, 0, Math.PI * 2); g.fill();     // rear wheel
  g.strokeStyle = '#ff006e'; g.lineWidth = s * 0.03; g.beginPath(); g.moveTo(0, -s * 0.12); g.lineTo(0, -s * 0.38); g.stroke(); // frame
  const p = Math.sin(pedal * 6);
  g.strokeStyle = '#1d3557'; g.lineWidth = s * 0.05;                                                                // legs pedalling
  for (const side of [-1, 1]) { const lift = side * p * s * 0.07; g.beginPath(); g.moveTo(side * s * 0.05, -s * 0.42); g.lineTo(side * s * 0.09, -s * 0.28 + lift); g.lineTo(side * s * 0.04, -s * 0.16 + lift); g.stroke(); }
  g.fillStyle = '#ffb703'; roundRect(g, -s * 0.1, -s * 0.72, s * 0.2, s * 0.32, s * 0.06); g.fill();                    // jersey
  g.strokeStyle = '#ffb703'; g.lineWidth = s * 0.04; g.beginPath(); g.moveTo(-s * 0.09, -s * 0.66); g.lineTo(-s * 0.2, -s * 0.5); g.moveTo(s * 0.09, -s * 0.66); g.lineTo(s * 0.2, -s * 0.5); g.stroke();
  g.strokeStyle = '#333'; g.lineWidth = s * 0.025; g.beginPath(); g.moveTo(-s * 0.22, -s * 0.5); g.lineTo(s * 0.22, -s * 0.5); g.stroke(); // handlebar
  g.font = `${Math.round(s * 0.2)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(crash ? '😵' : '🐵', 0, -s * 0.8); g.textBaseline = 'alphabetic';
  g.fillStyle = '#e63946'; g.beginPath(); g.arc(0, -s * 0.86, s * 0.085, Math.PI, 0); g.fill();                         // helmet
  g.restore();
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const U = { clamp: (v, a, b) => Math.max(a, Math.min(b, v)) };

Arcade.register({
  id: 'turbo-racer', title: 'Turbo Racer', emoji: '🏎️', blurb: 'Grab an invisible steering wheel and race!',
  howTo: 'Hold both hands out like a steering wheel and turn it. The car speeds up by itself. Grab coins, dodge cars, stay on the road!',
  duration: 90, showSkeleton: false, music: 'race', ...makeRacer('car'),
});
Arcade.register({
  id: 'bike-rush', title: 'Bike Rush', emoji: '🚴', blurb: 'Jog to pedal, lean to steer!',
  howTo: 'Jog in place to pedal — faster legs, faster bike. Lean left and right to steer (or hold the handlebars and turn them).',
  duration: 90, calibrate: true, showSkeleton: false, music: 'race', ...makeRacer('bike'),
});
})();
