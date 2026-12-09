// Fruit Slash — swipe fast through flying fruit, avoid the bombs.
(() => {
const FRUITS = ['🍉', '🍊', '🍎', '🍍', '🥝', '🍋', '🍑', '🍇', '🥭', '🍓'];
const JUICE = { '🍉': '#ff4f6d', '🍊': '#ffa133', '🍎': '#ff3b3b', '🍍': '#ffd84d', '🥝': '#8be04e', '🍋': '#fff04d', '🍑': '#ffa58a', '🍇': '#9b5cff', '🥭': '#ffb23f', '🍓': '#ff2e4c' };

// ------------------------------------------------------------ the ninja
function drawNinja(api, g, nj) {
  const H = api.h, x = nj.x, t = api.elapsed;
  const hy = H * 0.68, r = H * 0.085;                 // head
  g.save();
  // body
  g.fillStyle = '#20232a';
  g.beginPath(); g.moveTo(x - H * 0.1, H * 1.02); g.quadraticCurveTo(x - H * 0.1, H * 0.76, x, H * 0.75); g.quadraticCurveTo(x + H * 0.1, H * 0.76, x + H * 0.1, H * 1.02); g.fill();
  g.fillStyle = nj.band; g.fillRect(x - H * 0.095, H * 0.9, H * 0.19, H * 0.025);   // belt
  // headband tails flutter
  g.strokeStyle = nj.band; g.lineWidth = H * 0.02; g.lineCap = 'round';
  for (const k of [0, 1]) {
    g.beginPath(); g.moveTo(x - r * 0.9, hy - r * 0.3);
    g.quadraticCurveTo(x - r * 1.5, hy - r * 0.2 + Math.sin(t * 9 + k) * r * 0.3, x - r * 2.1, hy - r * 0.1 + k * r * 0.35 + Math.sin(t * 11 + k * 2) * r * 0.25);
    g.stroke();
  }
  // hood
  g.fillStyle = '#20232a'; g.beginPath(); g.arc(x, hy, r, 0, Math.PI * 2); g.fill();
  // face opening
  g.fillStyle = '#f4c095'; api.roundRect(g, x - r * 0.75, hy - r * 0.32, r * 1.5, r * 0.55, r * 0.25); g.fill();
  // headband
  g.fillStyle = nj.band; g.fillRect(x - r * 0.98, hy - r * 0.55, r * 1.96, r * 0.2);
  // eyes
  const lx = nj.look * r * 0.12;
  for (const side of [-1, 1]) {
    const ex = x + side * r * 0.33 + lx, ey = hy - r * 0.05;
    if (nj.mood === 'happy') { g.strokeStyle = '#20232a'; g.lineWidth = r * 0.1; g.beginPath(); g.arc(ex, ey + r * 0.06, r * 0.13, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    else if (nj.mood === 'dizzy') { g.strokeStyle = '#20232a'; g.lineWidth = r * 0.07; g.beginPath(); g.moveTo(ex - r * 0.1, ey - r * 0.1); g.lineTo(ex + r * 0.1, ey + r * 0.1); g.moveTo(ex + r * 0.1, ey - r * 0.1); g.lineTo(ex - r * 0.1, ey + r * 0.1); g.stroke(); }
    else {
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ex, ey, r * 0.16, r * 0.14, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#20232a'; g.beginPath(); g.arc(ex + nj.look * r * 0.06, ey + r * 0.01, r * 0.08, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + nj.look * r * 0.06 + r * 0.03, ey - r * 0.03, r * 0.025, 0, Math.PI * 2); g.fill();
    }
  }
  if (nj.mood === 'dizzy') { g.font = api.emojiFont(r * 0.5); g.textAlign = 'center'; g.fillText('💫', x, hy - r * 1.1 + Math.sin(t * 10) * 4); }
  g.restore();
}
function drawSword(api, g, sw, nj) {
  const H = api.h;
  g.save(); g.lineCap = 'round';
  // arm
  g.strokeStyle = '#20232a'; g.lineWidth = H * 0.035; g.beginPath(); g.moveTo(sw.sh.x, sw.sh.y); g.lineTo(sw.grip.x, sw.grip.y); g.stroke();
  g.fillStyle = '#f4c095'; g.beginPath(); g.arc(sw.grip.x, sw.grip.y, H * 0.02, 0, Math.PI * 2); g.fill();
  const ang = Math.atan2(sw.tip.y - sw.grip.y, sw.tip.x - sw.grip.x), len = Math.hypot(sw.tip.x - sw.grip.x, sw.tip.y - sw.grip.y);
  g.translate(sw.grip.x, sw.grip.y); g.rotate(ang);
  // handle + guard
  g.fillStyle = '#5c2a1a'; g.fillRect(-H * 0.05, -H * 0.009, H * 0.05, H * 0.018);
  g.fillStyle = '#ffd166'; g.beginPath(); g.ellipse(H * 0.005, 0, H * 0.008, H * 0.022, 0, 0, Math.PI * 2); g.fill();
  // blade
  if (sw.fast && !api.lowQuality) { g.shadowColor = nj.band; g.shadowBlur = 25; }
  const grd = g.createLinearGradient(0, -H * 0.012, 0, H * 0.012); grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.5, '#cfd8dc'); grd.addColorStop(1, '#90a4ae');
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(H * 0.012, -H * 0.011); g.lineTo(len - H * 0.03, -H * 0.011); g.quadraticCurveTo(len, -H * 0.006, len + H * 0.005, H * 0.006); g.lineTo(H * 0.012, H * 0.009); g.closePath(); g.fill();
  g.restore();
}
function speech(api, g, x, y, text) {
  const H = api.h; g.save(); g.font = api.font(H * 0.04, 900);
  const w = g.measureText(text).width + H * 0.05, h = H * 0.07;
  g.fillStyle = '#fff'; api.roundRect(g, x, y - h, w, h, h * 0.4); g.fill();
  g.beginPath(); g.moveTo(x + h * 0.3, y - 2); g.lineTo(x, y + h * 0.35); g.lineTo(x + h * 0.7, y - 2); g.fill();
  g.fillStyle = '#e63946'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x + w / 2, y - h / 2); g.restore();
}

function makeItem(api, diff, grav) {
  const W = api.w, H = api.h;
  const x = api.rand(W * 0.15, W * 0.85);
  const rise = api.rand(H * 0.55, H * 0.88);          // how high it flies
  const bomb = Math.random() < 0.08 + 0.12 * diff;
  return {
    x, y: H + 60, vx: (W / 2 - x) * api.rand(0.15, 0.45), vy: -Math.sqrt(2 * grav * (rise + 60)),
    r: H * 0.065, rot: 0, spin: api.rand(-3, 3), emoji: bomb ? '💣' : api.pick(FRUITS), bomb, cut: false,
  };
}

function slice(api, it, angle) {
  const s = api.state;
  it.cut = true;
  const nj = s.ninjas[it.by] || s.ninjas[0];
  if (it.bomb) {
    nj.mood = 'dizzy'; nj.moodT = 1.2; nj.say = 'Ouch!'; nj.sayT = 1;
    api.addScore(-10, it.x, it.y);
    api.sfx('bad'); api.flash('rgba(255,60,60,0.45)'); api.shake(20); api.burst(it.x, it.y, '#ffb347', 40, 1.4);
    return;
  }
  api.sfx('slice');
  const now = api.elapsed;
  s.recent = s.recent.filter((t) => now - t < 0.4); s.recent.push(now);
  let pts = 1;
  nj.mood = 'happy'; nj.moodT = 0.5;
  if (s.recent.length >= 3) { nj.say = api.pick(['Hi-yah!', 'Ninja!', 'Woo-hoo!', 'Slice!']); nj.sayT = 1; pts = s.recent.length; api.floatText('COMBO x' + s.recent.length, it.x, it.y - it.r * 1.8, '#ffe66d'); api.sfx('combo'); }
  api.addScore(pts, it.x, it.y);
  s.sliced++;
  api.burst(it.x, it.y, JUICE[it.emoji] || '#ff6b6b', 18);
  const nx = -Math.sin(angle), ny = Math.cos(angle), sp = api.h * 0.3;
  for (const side of [-1, 1]) {
    s.halves.push({ x: it.x, y: it.y, vx: it.vx + nx * sp * side, vy: it.vy * 0.3 + ny * sp * side - api.h * 0.1, rot0: it.rot, turn: 0, spin: it.spin + side * 2, cut: angle, side, emoji: it.emoji, r: it.r });
  }
}

Arcade.register({
  id: 'fruit-slash',
  music: 'arcade',
  title: 'Fruit Slash',
  emoji: '🍉',
  blurb: 'Swipe fast through the fruit. Dodge the bombs!',
  howTo: 'You are the ninja! Swing your arms fast and the ninja\'s swords swing with you. Slow hands won\'t cut. Bombs cost 10 points.',
  duration: 60,
  showHands: false, showSkeleton: false,

  setup(api) {
    const s = api.state;
    s.items = []; s.halves = []; s.trails = {}; s.spawnIn = 0.8; s.recent = []; s.sliced = 0;
    s.ninjas = [0, 1].map((i) => ({ player: i, band: i ? '#2ec4ff' : '#e63946', mood: 'ok', moodT: 0, say: '', sayT: 0, look: 0, swords: {} }));
  },

  update(api, body, dt) {
    const s = api.state, H = api.h;
    const grav = H * 1.2;
    const diff = Math.min(1, api.elapsed / 45);

    s.spawnIn -= dt;
    if (s.spawnIn <= 0) {
      const count = 1 + Math.floor(Math.random() * (1 + diff * 3));
      for (let i = 0; i < count; i++) s.items.push(makeItem(api, diff, grav));
      s.spawnIn = api.lerp(1.7, 0.85, diff);
    }
    for (const it of s.items) { it.vy += grav * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.rot += it.spin * dt; }
    for (const h of s.halves) { h.vy += grav * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.turn += h.spin * dt; }

    const minSpeed = H * 1.0;   // how fast a hand must move to cut (pixels/sec)
    const handsNow = api.hands();
    const twoP = api.players >= 2;
    for (const nj of s.ninjas) {
      nj.x = twoP ? api.w * (nj.player ? 0.72 : 0.28) : api.w / 2;
      nj.moodT = Math.max(0, nj.moodT - dt); if (nj.moodT <= 0) nj.mood = 'ok';
      nj.sayT = Math.max(0, nj.sayT - dt);
      nj.swords = {};
    }
    for (const hd of handsNow) {
      const nj = s.ninjas[hd.player]; if (!nj) continue;
      const side = hd.name === 'leftHand' ? -1 : 1;
      const sh = { x: nj.x + side * H * 0.055, y: H * 0.8 };
      const dx = hd.x - sh.x, dy = hd.y - sh.y, d = Math.max(1, Math.hypot(dx, dy));
      const arm = Math.min(H * 0.11, d * 0.35), grip = { x: sh.x + dx / d * arm, y: sh.y + dy / d * arm };
      const tipD = Math.max(d, arm + H * 0.12), tip = { x: sh.x + dx / d * tipD, y: sh.y + dy / d * tipD };
      nj.swords[hd.name] = { sh, grip, tip, fast: hd.speed > minSpeed };
      // the whole blade cuts while you swing fast (more forgiving than the tip alone)
      if (hd.speed > minSpeed) for (const it of s.items) {
        if (!it.cut && api.distToSegment(it.x, it.y, grip.x, grip.y, tip.x, tip.y) < it.r * 0.9) { it.by = hd.player; slice(api, it, Math.atan2(hd.vy, hd.vx)); }
      }
      nj.look = api.clamp((hd.x - nj.x) / (H * 0.6), -1, 1);
    }
    for (const hd of handsNow) {               // every hand of every player can slice
      const key = hd.player + ':' + hd.name;
      const tr = s.trails[key] || (s.trails[key] = []);
      tr.push({ x: hd.x, y: hd.y, t: api.elapsed, fast: hd.speed > minSpeed });
      if (hd.speed < minSpeed) continue;
      const angle = Math.atan2(hd.y - hd.prevY, hd.x - hd.prevX);
      for (const it of s.items) {
        if (!it.cut && api.distToSegment(it.x, it.y, hd.prevX, hd.prevY, hd.x, hd.y) < it.r * 1.15) { it.by = hd.player; slice(api, it, angle); }
      }
    }
    for (const key in s.trails) { const tr = s.trails[key]; while (tr.length && api.elapsed - tr[0].t > 0.2) tr.shift(); }
    s.items = s.items.filter((it) => !it.cut && it.y < H + 150);
    s.halves = s.halves.filter((h) => h.y < H + 200);
  },

  draw(api, g) {
    const s = api.state;
    const twoP = api.players >= 2;
    for (const nj of s.ninjas) if (nj.player === 0 || twoP) drawNinja(api, g, nj);
    // blade trails
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const name in s.trails) {
      const tr = s.trails[name];
      for (let i = 1; i < tr.length; i++) {
        if (!tr[i].fast) continue;
        const a = 1 - (api.elapsed - tr[i].t) / 0.2;
        g.strokeStyle = `rgba(255,255,255,${Math.max(0, a)})`; g.lineWidth = 4 + 14 * a;
        g.shadowColor = name.endsWith('leftHand') ? '#ff69b4' : '#00dcff'; g.shadowBlur = api.lowQuality ? 0 : 20;
        g.beginPath(); g.moveTo(tr[i - 1].x, tr[i - 1].y); g.lineTo(tr[i].x, tr[i].y); g.stroke();
      }
    }
    g.restore();
    // fruit
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const it of s.items) {
      g.save(); g.translate(it.x, it.y); g.rotate(it.rot); g.font = api.emojiFont(it.r * 2); g.fillText(it.emoji, 0, 0); g.restore();
    }
    for (const h of s.halves) {
      g.save(); g.translate(h.x, h.y); g.rotate(h.turn + h.cut);
      g.beginPath(); g.rect(-h.r * 1.6, h.side < 0 ? -h.r * 1.6 : 0, h.r * 3.2, h.r * 1.6); g.clip();
      g.rotate(-h.cut + h.rot0); g.font = api.emojiFont(h.r * 2); g.fillText(h.emoji, 0, 0); g.restore();
    }
    g.restore();
    for (const nj of s.ninjas) if (nj.player === 0 || twoP) for (const k in nj.swords) drawSword(api, g, nj.swords[k], nj);
    for (const nj of s.ninjas) if (nj.sayT > 0 && (nj.player === 0 || twoP)) speech(api, g, nj.x + api.h * 0.12, api.h * 0.58, nj.say);
  },

  summary(api) { return `${api.state.sliced} fruit sliced`; },
});
})();
