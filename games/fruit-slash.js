// Fruit Slash — swipe fast through flying fruit, avoid the bombs.
(() => {
const FRUITS = ['🍉', '🍊', '🍎', '🍍', '🥝', '🍋', '🍑', '🍇', '🥭', '🍓'];
const JUICE = { '🍉': '#ff4f6d', '🍊': '#ffa133', '🍎': '#ff3b3b', '🍍': '#ffd84d', '🥝': '#8be04e', '🍋': '#fff04d', '🍑': '#ffa58a', '🍇': '#9b5cff', '🥭': '#ffb23f', '🍓': '#ff2e4c' };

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
  if (it.bomb) {
    api.addScore(-10, it.x, it.y);
    api.sfx('bad'); api.flash('rgba(255,60,60,0.45)'); api.shake(20); api.burst(it.x, it.y, '#ffb347', 40, 1.4);
    return;
  }
  api.sfx('slice');
  const now = api.elapsed;
  s.recent = s.recent.filter((t) => now - t < 0.4); s.recent.push(now);
  let pts = 1;
  if (s.recent.length >= 3) { pts = s.recent.length; api.floatText('COMBO x' + s.recent.length, it.x, it.y - it.r * 1.8, '#ffe66d'); api.sfx('combo'); }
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
  title: 'Fruit Slash',
  emoji: '🍉',
  blurb: 'Swipe fast through the fruit. Dodge the bombs!',
  howTo: 'Fast arm swipes cut fruit. Slow hands won\'t cut. Hit 3+ quickly for a combo. Bombs cost 10 points.',
  duration: 60,
  showHands: true,

  setup(api) {
    const s = api.state;
    s.items = []; s.halves = []; s.trails = {}; s.spawnIn = 0.8; s.recent = []; s.sliced = 0;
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
    for (const hd of handsNow) {               // every hand of every player can slice
      const key = hd.player + ':' + hd.name;
      const tr = s.trails[key] || (s.trails[key] = []);
      tr.push({ x: hd.x, y: hd.y, t: api.elapsed, fast: hd.speed > minSpeed });
      if (hd.speed < minSpeed) continue;
      const angle = Math.atan2(hd.y - hd.prevY, hd.x - hd.prevX);
      for (const it of s.items) {
        if (!it.cut && api.distToSegment(it.x, it.y, hd.prevX, hd.prevY, hd.x, hd.y) < it.r * 1.15) slice(api, it, angle);
      }
    }
    for (const key in s.trails) { const tr = s.trails[key]; while (tr.length && api.elapsed - tr[0].t > 0.2) tr.shift(); }
    s.items = s.items.filter((it) => !it.cut && it.y < H + 150);
    s.halves = s.halves.filter((h) => h.y < H + 200);
  },

  draw(api, g) {
    const s = api.state;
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
  },

  summary(api) { return `${api.state.sliced} fruit sliced`; },
});
})();
