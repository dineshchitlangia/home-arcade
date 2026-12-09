// Track & Field — 100 m Sprint and 100 m Hurdles.
// Jog in place to run: the faster you pump your knees, the faster your runner goes. Stop and they slow down.
// 1 player: race the ghost of your best time. 2 players: race each other in two lanes.
(() => {
const DIST = 100;              // metres
const VMAX = 9.5;              // m/s at full effort
const HURDLES = [15, 25, 35, 45, 55, 65, 75, 85];
const COLORS = ['#ff4f8b', '#2ec4ff'];
const HEADS = ['🐰', '🦊'];

function makeTrack(hurdles) {
  return {
    hurdles,
    setup(api) {
      const s = api.state;
      const two = api.players >= 2;
      s.runners = [];
      s.two = two;
      s.raceT = 0;
      s.finishedCount = 0;
      const humans = two ? [0, 1] : [0];
      humans.forEach((pi, i) => s.runners.push({ player: pi, lane: two ? i : 1, x: 0, v: 0, phase: 0, time: 0, done: false, stumble: 0, air: 0, next: 0, knocked: {}, color: COLORS[pi], name: two ? `Player ${pi + 1}` : 'You' }));
      // Solo: a ghost runs your best time (or a friendly 16 s pace the first time)
      s.ghost = two ? null : { lane: 0, x: 0, phase: 0, bestT: api.best ? api.best / 100 : 16, hasBest: !!api.best };
      s.camX = 0;
    },
    update(api, body, dt) {
      const s = api.state;
      s.raceT += dt;
      for (const r of s.runners) {
        const b = api.bodies[r.player];
        if (r.done) { r.v = Math.max(0, r.v - 6 * dt); r.x += r.v * dt; r.phase += r.v * dt * 0.9; continue; }
        const effort = b.present ? b.run : 0;
        // any real jogging gives a decent speed right away; jogging harder adds the rest
        let target = effort > 0.05 ? VMAX * (0.35 + 0.65 * effort) : 0;
        if (r.stumble > 0) { r.stumble -= dt; target *= 0.25; }
        const acc = target > r.v ? 5.5 : 7;                     // speed up smoothly, slow down a bit quicker
        r.v += U.clamp(target - r.v, -acc * dt, acc * dt);
        const before = r.x;
        r.x += r.v * dt;
        r.phase += r.v * dt * 0.9;
        r.air = Math.max(0, r.air - dt);
        if (b.present && b.jumping && r.air <= 0) r.air = 0.45;   // jumping always makes the runner hop
        if (this.hurdles) {
          while (r.next < HURDLES.length && r.x >= HURDLES[r.next]) {
            const h = HURDLES[r.next];
            const cleared = api.now - b.lastJump < 0.6 || r.air > 0;
            if (cleared) { api.sfx('hit'); r.air = Math.max(r.air, 0.3); }
            else { r.knocked[h] = true; r.stumble = 0.9; r.v *= 0.35; api.sfx('bad'); api.shake(10); api.floatText('Jump!', screenX(api, s, h), laneY(api, s, r.lane) - api.h * 0.2, '#ff6b6b'); }
            r.next++;
          }
        }
        if (before < DIST && r.x >= DIST) {
          r.done = true; r.time = s.raceT - (r.x - DIST) / Math.max(r.v, 0.1); s.finishedCount++;
          api.sfx(s.finishedCount === 1 ? 'combo' : 'end');
          api.floatText(r.time.toFixed(2) + ' s', screenX(api, s, DIST), laneY(api, s, r.lane) - api.h * 0.22, r.color);
        }
      }
      if (s.ghost) { const gh = s.ghost; const nx = Math.min(DIST + 3, DIST * s.raceT / gh.bestT); gh.phase += (nx - gh.x) * 0.9; gh.x = nx; }
      // camera follows the leading human
      const lead = Math.max(...s.runners.map((r) => r.x));
      s.camX += (lead - s.camX) * Math.min(1, dt * 4);
      const allDone = s.runners.every((r) => r.done);
      if (allDone && !s.endAt) s.endAt = s.raceT + 2;
      if ((s.endAt && s.raceT >= s.endAt) || s.raceT > 90) {
        const times = s.runners.filter((r) => r.done).map((r) => r.time);
        api.score = times.length ? Math.round(Math.min(...times) * 100) : 0;   // centiseconds, lower is better
        api.end();
      }
      const me = s.runners.map((r) => `${r.name}: ${Math.min(DIST, r.x).toFixed(0)} m`).join('   ·   ');
      api.status = me;
    },
    draw(api, g) { drawTrack(api, g, api.state, this.hurdles); },
    summary(api) {
      const s = api.state;
      if (!s.runners.some((r) => r.done)) return 'Out of time — jog faster to run!';
      if (s.two) {
        const [a, b] = s.runners;
        if (a.done && b.done) { const w = a.time <= b.time ? a : b, l = w === a ? b : a; return `${w.name} wins by ${(l.time - w.time).toFixed(2)} s!`; }
        return `${(a.done ? a : b).name} wins!`;
      }
      const r = s.runners[0];
      if (s.ghost.hasBest) return r.time < s.ghost.bestT ? `You beat your ghost by ${(s.ghost.bestT - r.time).toFixed(2)} s!` : `Ghost was ${(r.time - s.ghost.bestT).toFixed(2)} s faster`;
      return 'Next time you\'ll race your ghost 👻';
    },
  };
}

// ------------------------------------------------------------------ drawing
function pxPerM(api) { return api.w / 24; }
function screenX(api, s, m) { return api.w * 0.3 + (m - s.camX) * pxPerM(api); }
function laneY(api, s, lane) { return lane === 0 ? api.h * 0.66 : api.h * 0.86; }

function drawTrack(api, g, s, hurdles) {
  const W = api.w, H = api.h, ppm = pxPerM(api);
  // sky + stadium
  const sky = g.createLinearGradient(0, 0, 0, H * 0.5); sky.addColorStop(0, '#1d2b64'); sky.addColorStop(1, '#4a6fa5');
  g.fillStyle = sky; g.fillRect(0, 0, W, H * 0.5);
  g.fillStyle = '#2b2d42'; g.fillRect(0, H * 0.3, W, H * 0.22);
  const crowdOff = (s.camX * ppm * 0.3) % 24;
  for (let y = H * 0.32; y < H * 0.5; y += 14) for (let x = -crowdOff; x < W; x += 24) {
    g.fillStyle = ['#e63946', '#f1faee', '#a8dadc', '#ffb703', '#8ecae6'][((x + y + Math.floor(s.camX * 0.3)) | 0) % 5 < 0 ? 0 : (((x * 7 + y * 3) | 0) % 5)];
    g.beginPath(); g.arc(x + (y % 28 ? 12 : 0), y, 4, 0, Math.PI * 2); g.fill();
  }
  // track
  g.fillStyle = '#c1440e'; g.fillRect(0, H * 0.52, W, H * 0.48);
  g.fillStyle = '#3a7d44'; g.fillRect(0, H * 0.5, W, H * 0.03);
  g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 3;
  for (const y of [H * 0.555, H * 0.76, H * 0.965]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  // distance markers, start, finish
  g.font = api.font(H * 0.025, 800); g.textAlign = 'center'; g.fillStyle = '#fff';
  for (let m = 0; m <= DIST; m += 10) {
    const x = screenX(api, s, m); if (x < -50 || x > W + 50) continue;
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(x - 1.5, H * 0.555, 3, H * 0.41);
    g.fillStyle = '#fff'; g.fillText(m === 0 ? 'START' : m + ' m', x, H * 0.54);
  }
  const fx = screenX(api, s, DIST);
  if (fx > -40 && fx < W + 40) {
    for (let y = H * 0.555, i = 0; y < H * 0.965; y += 12, i++) for (let k = 0; k < 2; k++) { g.fillStyle = (i + k) % 2 ? '#000' : '#fff'; g.fillRect(fx - 12 + k * 12, y, 12, 12); }
    g.fillStyle = '#ffe66d'; g.font = api.font(H * 0.035, 900); g.fillText('FINISH', fx, H * 0.53);
  }
  // hurdles (lanes 0 and 1)
  if (hurdles) for (const lane of [0, 1]) {
    const r = s.runners.find((x) => x.lane === lane);
    for (const hm of HURDLES) {
      const x = screenX(api, s, hm); if (x < -60 || x > W + 60) continue;
      const y = laneY(api, s, lane), sc = lane === 0 ? 0.8 : 1, hh = H * 0.09 * sc, hw = H * 0.05 * sc;
      const down = r && r.knocked[hm];
      g.strokeStyle = '#eee'; g.lineWidth = 5 * sc;
      g.beginPath(); g.moveTo(x - hw / 2, y); g.lineTo(x - hw / 2, y - (down ? hh * 0.3 : hh)); g.moveTo(x + hw / 2, y); g.lineTo(x + hw / 2, y - (down ? hh * 0.3 : hh)); g.stroke();
      g.save(); g.translate(x, y - (down ? hh * 0.3 : hh)); if (down) g.rotate(0.5);
      g.fillStyle = '#ff9f1c'; g.fillRect(-hw * 0.8, -6 * sc, hw * 1.6, 10 * sc); g.restore();
    }
  }
  // runners
  if (s.ghost) drawRunner(api, g, screenX(api, s, s.ghost.x), laneY(api, s, 0), 0.8, s.ghost.phase, 0.8, '#fff', s.ghost.hasBest ? 'Your ghost' : 'Ghost', true, '👻');
  for (const r of s.runners) {
    const hop = r.air > 0 ? Math.sin((r.air / 0.45) * Math.PI) * H * 0.1 : 0;
    drawRunner(api, g, screenX(api, s, r.x), laneY(api, s, r.lane) - hop, r.lane === 0 ? 0.8 : 1, r.phase, r.v / VMAX, r.color, r.name, false, HEADS[r.player]);
  }
  // effort meters + timer
  s.runners.forEach((r, i) => {
    const x = W * 0.03, y = H * (0.12 + i * 0.09), w = W * 0.22, h = H * 0.035;
    g.fillStyle = 'rgba(0,0,0,0.5)'; api.roundRect(g, x, y, w, h, 10); g.fill();
    g.fillStyle = r.color; api.roundRect(g, x, y, w * U.clamp(r.v / VMAX, 0, 1), h, 10); g.fill();
    g.fillStyle = '#fff'; g.font = api.font(h * 0.7, 800); g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(`${r.name}  ${r.done ? r.time.toFixed(2) + ' s ✔' : (r.v * 3.6).toFixed(0) + ' km/h'}`, x + 10, y + h / 2);
  });
  g.textBaseline = 'alphabetic';
  g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = api.font(H * 0.06, 900);
  g.fillText(s.raceT.toFixed(2), W * 0.97, H * 0.09);
  const slow = s.runners.find((r) => !r.done && r.v < 1.5);
  if (slow && s.raceT > 0.6) { g.textAlign = 'center'; g.fillStyle = '#ffe66d'; g.font = api.font(H * 0.07 * (1 + 0.05 * Math.sin(s.raceT * 12)), 900); g.fillText(hurdles ? 'JOG IN PLACE! JUMP THE HURDLES!' : 'JOG IN PLACE TO RUN!', W / 2, H * 0.25); }
}

// Cartoon runner: animal head, chunky limbs, proper running gait
function drawRunner(api, g, x, y, sc, phase, effort, color, label, ghost, head) {
  const H = api.h, L = H * 0.12 * sc;                     // leg length
  const thighL = L * 0.52, shinL = L * 0.52, armL = L * 0.42, torsoL = L * 0.75;
  const amp = 0.2 + 0.8 * Math.min(1, effort * 1.3);
  const lean = 0.08 + effort * 0.25;
  const bob = -Math.abs(Math.sin(phase * 2.2)) * L * 0.08 * Math.min(1, effort * 2);
  const P = (from, ang, len) => ({ x: from.x + Math.sin(ang) * len, y: from.y + Math.cos(ang) * len });
  g.save(); g.translate(x, y + bob); g.lineCap = 'round'; g.lineJoin = 'round';
  if (ghost) g.globalAlpha = 0.45;
  // shadow
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(0, -bob, L * 0.45, L * 0.08, 0, 0, Math.PI * 2); g.fill();
  const hip = { x: 0, y: -L * 1.0 };
  const neck = { x: hip.x + Math.sin(lean) * torsoL, y: hip.y - Math.cos(lean) * torsoL };
  const skin = ghost ? '#ddd' : '#f4c095', shorts = ghost ? '#bbb' : '#1d3557';
  const leg = (phi, shade) => {
    const t = 0.75 * amp * Math.sin(phi), bend = 0.25 + 1.3 * amp * Math.max(0, Math.cos(phi));
    const knee = P(hip, t, thighL), foot = P(knee, t - bend, shinL);
    g.strokeStyle = shade ? '#c99a6b' : skin; g.lineWidth = L * 0.13;
    g.beginPath(); g.moveTo(hip.x, hip.y); g.lineTo(knee.x, knee.y); g.lineTo(foot.x, foot.y); g.stroke();
    g.fillStyle = shade ? '#555' : '#222'; g.beginPath(); g.ellipse(foot.x + L * 0.06, foot.y, L * 0.1, L * 0.05, 0, 0, Math.PI * 2); g.fill();
  };
  const arm = (phi, shade) => {
    const sh = { x: neck.x, y: neck.y + L * 0.08 };
    const up = -0.9 * amp * Math.sin(phi), el = P(sh, up, armL), hand = P(el, up + 1.3, armL * 0.85);
    g.strokeStyle = shade ? '#c99a6b' : skin; g.lineWidth = L * 0.1;
    g.beginPath(); g.moveTo(sh.x, sh.y); g.lineTo(el.x, el.y); g.lineTo(hand.x, hand.y); g.stroke();
  };
  leg(phase * 2.2 + Math.PI, true); arm(phase * 2.2, true);
  // shorts + shirt
  g.strokeStyle = shorts; g.lineWidth = L * 0.26; g.beginPath(); g.moveTo(hip.x, hip.y); g.lineTo(hip.x + Math.sin(lean) * L * 0.12, hip.y - L * 0.1); g.stroke();
  g.strokeStyle = ghost ? '#ccc' : color; g.lineWidth = L * 0.34;
  g.beginPath(); g.moveTo(hip.x + Math.sin(lean) * L * 0.12, hip.y - L * 0.12); g.lineTo(neck.x, neck.y + L * 0.06); g.stroke();
  if (!ghost && label) { g.fillStyle = '#fff'; g.font = api.font(L * 0.13, 900); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label === 'You' ? '1' : label.slice(-1), (hip.x + neck.x) / 2, (hip.y + neck.y) / 2); }
  leg(phase * 2.2, false); arm(phase * 2.2 + Math.PI, false);
  // big animal head
  g.font = api.emojiFont(L * 0.62); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(head, neck.x + L * 0.05, neck.y - L * 0.3);
  if (label) { g.font = api.font(H * 0.026 * sc, 900); g.fillStyle = ghost ? '#fff' : color; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 4; g.strokeText(label, neck.x, neck.y - L * 0.72); g.fillText(label, neck.x, neck.y - L * 0.72); }
  g.restore();
}

const fmt = (cs) => (cs / 100).toFixed(2) + ' s';
Arcade.register({
  id: 'sprint', title: '100 m Sprint', emoji: '🏃', blurb: 'Jog in place to run! Race your ghost, or a friend.',
  howTo: 'Jog on the spot — pump your knees fast to sprint. 1 player races the ghost of your best time; with 2 players in view, you race each other.',
  calibrate: true, showSkeleton: false, showScore: false, lowerIsBetter: true, formatScore: fmt, music: 'sports',
  ...makeTrack(false),
});
Arcade.register({
  id: 'hurdles', title: '100 m Hurdles', emoji: '🏅', blurb: 'Jog to run and JUMP over the hurdles!',
  howTo: 'Jog on the spot to run. Jump just before each hurdle — miss and you stumble. 2 players in view race each other.',
  calibrate: true, showSkeleton: false, showScore: false, lowerIsBetter: true, formatScore: fmt, music: 'sports',
  ...makeTrack(true),
});
const U = { clamp: (v, a, b) => Math.max(a, Math.min(b, v)) };
})();
