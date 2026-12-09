// Hop & Duck — bars rush toward you: jump the low ones, duck the high ones.
Arcade.register({
  id: 'hop-duck',
  music: 'arcade',
  title: 'Hop & Duck',
  emoji: '🦘',
  blurb: 'Jump over low bars, duck under high ones. 3 lives!',
  howTo: 'Orange bar = JUMP. Blue beam = DUCK (bend your knees). Stand where your whole body is visible if you can.',
  duration: 90,
  calibrate: true,     // engine learns your normal standing height during the countdown
  showSkeleton: false, // the kangaroo is you!

  setup(api) {
    const s = api.state;
    s.obs = []; s.spawnIn = 1.5; s.lives = 3; s.streak = 0; s.cleared = 0; s.scroll = 0; s.kH = 0; s.kSquash = 1; s.ouch = 0;
  },

  update(api, body, dt) {
    const s = api.state;
    const diff = Math.min(1, api.elapsed / 70);
    const travel = api.lerp(2.6, 1.35, diff);              // seconds for a bar to reach you
    s.scroll += dt / travel;

    s.spawnIn -= dt;
    if (s.spawnIn <= 0) {
      s.obs.push({ z: 1, type: Math.random() < 0.5 ? 'jump' : 'duck', done: false, result: null });
      s.spawnIn = api.lerp(2.3, 1.15, diff) * api.rand(0.85, 1.25);
    }

    const t = api.now;
    for (const o of s.obs) {
      o.z -= dt / travel;
      if (!o.done && o.z <= 0) {
        o.done = true;
        const ok = o.type === 'jump' ? t - body.lastJump < 0.5 : t - body.lastDuck < 0.4;
        if (ok) {
          s.streak++; s.cleared++; o.result = 'ok';
          api.addScore(10 + Math.min(40, s.streak * 2), api.w / 2, api.h * 0.55, '#7CFF8A');
          api.sfx('hit');
          if (s.streak % 5 === 0) { api.floatText(`${s.streak} in a row!`, api.w / 2, api.h * 0.4, '#ffe66d'); api.sfx('combo'); }
        } else {
          s.lives--; s.streak = 0; o.result = 'miss'; s.ouch = 0.8;
          api.sfx('bad'); api.flash('rgba(255,50,50,0.4)'); api.shake(20);
          api.floatText(o.type === 'jump' ? 'Jump!' : 'Duck!', api.w / 2, api.h * 0.5, '#ff6b6b');
          if (s.lives <= 0) { api.end(); return; }
        }
      }
    }
    s.obs = s.obs.filter((o) => o.z > -0.3);
    // kangaroo copies the player: jump = hop up, duck = squash down
    s.kH += ((body.jumping || api.now - body.lastJump < 0.25 ? 1 : 0) - s.kH) * Math.min(1, dt * 12);
    s.kSquash += ((body.ducking ? 0.55 : 1) - s.kSquash) * Math.min(1, dt * 12);
    s.ouch = Math.max(0, s.ouch - dt);
    api.status = '❤️'.repeat(Math.max(0, s.lives)) + '🖤'.repeat(3 - Math.max(0, s.lives));
  },

  draw(api, g, body) {
    const s = api.state, W = api.w, H = api.h;
    const hz = H * 0.3, by = H * 0.98;
    const P = (z) => 1 / (1 + Math.max(z, -0.2) * 6);   // perspective: 1 at you, small far away
    const Y = (z) => hz + (by - hz) * P(z);

    // floor
    g.save();
    g.beginPath(); g.moveTo(W * 0.46, hz); g.lineTo(W * 0.54, hz); g.lineTo(W * 0.97, by); g.lineTo(W * 0.03, by); g.closePath();
    const fg = g.createLinearGradient(0, hz, 0, by); fg.addColorStop(0, 'rgba(0,224,255,0.02)'); fg.addColorStop(1, 'rgba(0,224,255,0.22)');
    g.fillStyle = fg; g.fill();
    g.strokeStyle = 'rgba(0,224,255,0.25)'; g.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const z = 1 - (((i / 8) + s.scroll) % 1);
      const y = Y(z), half = W * 0.45 * P(z);
      g.beginPath(); g.moveTo(W / 2 - half, y); g.lineTo(W / 2 + half, y); g.stroke();
    }
    g.restore();

    // obstacles, far to near
    const list = s.obs.slice().sort((a, b) => b.z - a.z);
    for (const o of list) {
      const p = P(o.z), y = Y(o.z), half = W * 0.42 * p;
      const alpha = o.z < 0 ? Math.max(0, 1 + o.z / 0.3) : 1;
      let col = o.type === 'jump' ? '#ff9f1c' : '#2ec4ff';
      if (o.result === 'ok') col = '#7CFF8A'; else if (o.result === 'miss') col = '#ff4d4d';
      g.save(); g.globalAlpha = alpha; g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 3;
      const post = Math.max(4, W * 0.012 * p);
      if (o.type === 'jump') {
        const barY = y - H * 0.18 * p, th = Math.max(6, H * 0.04 * p);
        g.fillRect(W / 2 - half, barY, post, y - barY); g.fillRect(W / 2 + half - post, barY, post, y - barY);
        g.fillRect(W / 2 - half, barY, half * 2, th); g.strokeRect(W / 2 - half, barY, half * 2, th);
        hopDuckLabel(g, api, 'JUMP ⬆', W / 2, barY - H * 0.04 * p, H * 0.06 * p, col);
      } else {
        const beamY = y - H * 0.62 * p, th = Math.max(8, H * 0.07 * p);
        g.fillRect(W / 2 - half, beamY, post, y - beamY); g.fillRect(W / 2 + half - post, beamY, post, y - beamY);
        g.fillRect(W / 2 - half, beamY, half * 2, th); g.strokeRect(W / 2 - half, beamY, half * 2, th);
        hopDuckLabel(g, api, 'DUCK ⬇', W / 2, beamY + th + H * 0.04 * p, H * 0.06 * p, col);
      }
      g.restore();
    }

    // big prompt for the next bar about to hit
    const next = s.obs.find((o) => !o.done && o.z < 0.35);
    if (next) {
      const pulse = 1 + 0.08 * Math.sin(api.elapsed * 20);
      hopDuckLabel(g, api, next.type === 'jump' ? 'JUMP!' : 'DUCK!', W / 2, H * 0.18, H * 0.11 * pulse, next.type === 'jump' ? '#ff9f1c' : '#2ec4ff');
    }

    // the kangaroo (you)
    {
      const kx = W / 2, ky = H * 0.97 - s.kH * H * 0.28, size = H * 0.3;
      g.save(); g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(kx, H * 0.97, size * 0.3 * (1 - s.kH * 0.4), size * 0.05, 0, 0, Math.PI * 2); g.fill();
      g.translate(kx, ky); g.scale(1, s.kSquash); g.font = api.emojiFont(size); g.textAlign = 'center'; g.textBaseline = 'bottom';
      g.fillText('🦘', 0, 0); g.restore();
      if (s.ouch > 0) { g.font = api.emojiFont(H * 0.07); g.textAlign = 'center'; g.fillText('💫', kx, ky - size * s.kSquash - 10); }
    }
    // what the camera thinks you're doing
    const st = !body.present ? '…' : body.jumping ? '⬆ JUMPING' : body.ducking ? '⬇ DUCKING' : '● READY';
    g.save(); g.font = api.font(H * 0.03, 800); g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,0.8)';
    g.fillText(st, W * 0.03, H * 0.95); g.restore();
  },

  summary(api) { return `${api.state.cleared} obstacles cleared`; },
});

function hopDuckLabel(g, api, text, x, y, size, color) {
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = api.font(Math.max(12, size), 900);
  g.lineWidth = Math.max(3, size * 0.12); g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(text, x, y);
  g.fillStyle = color; g.fillText(text, x, y); g.restore();
}
