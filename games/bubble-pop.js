/* Bubble Pop — the simplest game, and the TEMPLATE for writing your own.

   Copy this file, change the id/title, add a <script> line for it in index.html. That's it.

   Every game is an object passed to Arcade.register():
     id, title, emoji, blurb   — shown on the menu tile
     howTo                     — shown during the countdown (optional)
     duration                  — seconds; omit for no timer (then call api.end() yourself)
     calibrate                 — true if you use body.jumping / body.ducking
     setup(api)                — called once at the start; keep your data in api.state
     update(api, body, dt)     — called every frame while playing (dt = seconds since last frame)
     draw(api, g, body)        — draw with the canvas 2D context `g`
     summary(api)              — optional one-line text for the results screen

   Useful things on `api`:
     api.w, api.h              screen size in pixels
     api.elapsed               seconds since the round started
     api.hands()               [{name, x, y, prevX, prevY, speed, vx, vy}] — your two hands
     api.addScore(n, x, y)     add points (and show "+n" at x,y)
     api.end()                 finish the round
     api.sfx('hit'|'pop'|'slice'|'bad'|'combo'|'beat'|'tick'|'go')
     api.burst(x, y, color)    particle explosion
     api.floatText(text, x, y, color)
     api.flash(color), api.shake(px)
     api.rand(a,b), api.pick(arr), api.clamp, api.lerp, api.dist(p,q), api.distToSegment(...)
     api.font(px, weight), api.emojiFont(px), api.roundRect(g, x, y, w, h, r)

   Useful things on `body` (all in screen pixels, mirrored like a mirror):
     body.present              is someone visible?
     body.pts.<name>           {x, y, vis}: nose, leftShoulder, rightShoulder, leftElbow, rightElbow,
                               leftWrist, rightWrist, leftHand, rightHand, leftHip, rightHip,
                               leftKnee, rightKnee, leftAnkle, rightAnkle
     body.vel.<name>           {x, y, speed} in pixels/second
     body.shoulderMid, body.hipMid, body.torso (torso length in px — use it to scale things to the player)
     body.jumping, body.ducking, body.lastJump, body.lastDuck (compare with api.now)
*/
Arcade.register({
  id: 'bubble-pop',
  music: 'chill',
  title: 'Bubble Pop',
  emoji: '🫧',
  blurb: 'Pop the bubbles with your hands. Great for little ones!',
  howTo: 'Touch bubbles with your hands to pop them. Golden ones are worth 5!',
  duration: 60,

  setup(api) {
    api.state.bubbles = [];
    api.state.spawnIn = 0;
  },

  update(api, body, dt) {
    const s = api.state;
    s.spawnIn -= dt;
    if (s.spawnIn <= 0) {
      s.spawnIn = api.rand(0.3, 0.7);
      const gold = Math.random() < 0.1;
      s.bubbles.push({
        x: api.rand(api.w * 0.1, api.w * 0.9), y: api.h + 60,
        r: gold ? api.h * 0.045 : api.rand(api.h * 0.045, api.h * 0.085),
        vy: -api.rand(api.h * 0.12, api.h * 0.25), wob: Math.random() * 6,
        hue: api.rand(0, 360), gold,
      });
    }
    for (const b of s.bubbles) { b.y += b.vy * dt; b.wob += dt * 2; }

    for (const hand of api.hands()) {
      for (const b of s.bubbles) {
        if (!b.popped && api.dist(hand, { x: b.x + Math.sin(b.wob) * 20, y: b.y }) < b.r + 20) {
          b.popped = true;
          api.addScore(b.gold ? 5 : 1, b.x, b.y, b.gold ? '#ffe66d' : '#fff');
          api.sfx('pop'); s.frogHop = 1;
          api.burst(b.x, b.y, b.gold ? '#ffd700' : `hsl(${b.hue},90%,70%)`, 12);
        }
      }
    }
    s.bubbles = s.bubbles.filter((b) => !b.popped && b.y > -100);
    s.frogHop = Math.max(0, (s.frogHop || 0) - dt * 3);
  },

  draw(api, g) {
    // Freddy the frog hops every time you pop a bubble
    const hop = Math.sin((api.state.frogHop || 0) * Math.PI) * api.h * 0.08;
    g.font = api.emojiFont(api.h * 0.14); g.textAlign = 'center'; g.textBaseline = 'bottom';
    g.fillText('🐸', api.w * 0.1, api.h * 0.99 - hop);
    g.textBaseline = 'alphabetic';
    for (const b of api.state.bubbles) {
      const x = b.x + Math.sin(b.wob) * 20;
      const grd = g.createRadialGradient(x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.1, x, b.y, b.r);
      grd.addColorStop(0, 'rgba(255,255,255,0.9)');
      grd.addColorStop(0.3, b.gold ? 'rgba(255,215,0,0.5)' : `hsla(${b.hue},90%,70%,0.25)`);
      grd.addColorStop(1, b.gold ? 'rgba(255,180,0,0.8)' : `hsla(${b.hue},90%,60%,0.6)`);
      g.fillStyle = grd;
      g.beginPath(); g.arc(x, b.y, b.r, 0, Math.PI * 2); g.fill();
    }
  },

  summary(api) { return api.score > 40 ? 'Bubble master!' : 'Nice popping!'; },
});
