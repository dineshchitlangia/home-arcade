# Home Arcade

A motion-controlled game system for your TV. No subscription, no dedicated hardware, no data storage.
A camera watches you, Google's MediaPipe Pose tracks 33 body points in the browser,
and the games are plain JavaScript files you can add, edit or delete.

**Two ways to play:**
- **Phone as camera (recommended for Fire TV):** a spare phone runs the tracking and sends only joint positions to the TV
  browser over your Wi-Fi. No webcam or PC needed. See section 0.
- **Webcam + computer on the TV:** see sections 1–2.

---

## 0. Phone-as-camera setup (Fire TV + Pixel)

The pages must be on an **https://** address, because phones only allow camera access on secure pages. Hosting is free:

**Option A: Netlify Drop (2 minutes)**
1. On a computer, go to **app.netlify.com/drop** and drag the whole `home-arcade` folder onto the page.
2. You get an address like `https://something-random.netlify.app`. Create a free account to keep it permanently.

**Option B: GitHub Pages (permanent, easy to update)**
1. Create a GitHub repo (e.g. `home-arcade`) and upload the contents of this folder.
2. In the repo, open Settings → Pages → Source: **Deploy from a branch**, branch `main`, folder `/ (root)`.
3. Your address will be `https://<your-username>.github.io/home-arcade/`.

**On the TV (Silk browser):** open `https://<your-address>/?tv` and bookmark it.
A QR code and a 4-letter code appear. **The code stays the same**, so you only pair once.

**On the phone (Chrome):** scan the QR code, or open `https://<your-address>/phone.html` and type the code.
- Tap **Connect to TV**. It uses the back camera, which is much sharper than the front one.
- Allow camera access, then lean the phone **sideways** under the TV, facing the room.
  Any orientation works: it detects which way is up from your body. If the figure on the TV looks sideways, tap **Rotate**.
- Keep the phone plugged in. **Dim screen** turns the display black while tracking continues.
- **⚙️ Settings on the TV menu:** change **Players** (1 or 2), **Arm reach**, **Jogging effort**, **Phone camera**
  (back/front), **Tracking** (fast/accurate) and **Music** at any time while connected. There's no need to disconnect.
  Phone settings are sent to the phone and applied live, and everything is remembered next time.
  With 2 players, both players' hands work in Fruit Slash, Bubble Pop and the Cardio hand targets; jump/duck and knee
  moves follow player 1.

**How it connects:** the free public PeerJS server introduces the phone and TV to each other.
After that, pose data (about 1 KB per frame, never video) goes **directly** between them over your Wi-Fi using WebRTC.
If the phone or TV drops, it reconnects automatically and the game pauses until it's back.

On the TV, use the remote's arrows and Select on menus, or just hover a hand. The **T** key opens the pairing screen
from webcam mode.

**Home screen:** games are grouped so the tiles stay big and within easy reach, however many games there are.
- **Play again** row on top: the last game you played (▶ Play again) plus your most-played ones (⭐ Favourite / 🕑 Recent).
  Hidden grown-up games never show there unless grown-up mode is unlocked.
- **Groups:** 🏃 Get Moving · 🎯 Quick Hits · 🏁 Sports & Racing · 🕹️ Arcade (+ 🔓 Grown-ups once unlocked). Hover a group to
  open it; up to 6 big games per page, with big ◀ ▶ arrows at the sides when there are more (hover once per page turn).
  🏠 Back (or Esc / Back on the remote) returns to the groups; after a game you come back to the same group.
- Remote / keyboard: arrows move, OK/Enter picks; number keys pick a group on the home screen, or a game inside a group.

**Included games**

| Game | How you play | Players |
|---|---|---|
| 🍉 Fruit Slash | You're a cartoon ninja. Swing your arms fast and the ninja's swords cut the fruit. Avoid bombs. | 1–2 |
| 🔥 Cardio Blast | Punch targets, lift knees into green circles, squat and jump on cue. Coach Bunny cheers you on. | 1 (+ helper hands) |
| 🦘 Hop & Duck | The kangaroo copies you: jump over low bars, duck under high ones. 3 lives. | 1 |
| 🫧 Bubble Pop | Pop bubbles with your hands while Freddy the frog hops along. Also the template for new games. | 1–2 |
| 🏃 100 m Sprint | Jog in place to run: faster knees = faster bunny. Solo races the ghost of your best time; 2 players race each other. | 1–2 |
| 🏅 100 m Hurdles | Jog to run, jump over each hurdle. Miss one and you stumble. | 1–2 |
| 🏎️ Turbo Racer | Hold an invisible steering wheel and turn it. Wheel up at chest = full speed, lower toward your belly = slower, hands down = brake. **Jump for turbo!** Collect coins, dodge animal drivers. | 1 |
| 🚴 Bike Rush | Jog in place to pedal, lean left/right to steer. **Jump for turbo!** | 1 |
| 🦆 Duck Hunt | Ducks and geese flap around the sky. Raised hands are crosshairs; punch or push your palm at a bird to knock it out (like Cardio Blast targets): POW! Rocky the raccoon collects your catch. Golden ducks = 5 points. | 1–2 |
| 🐍 Snake | Steer by pointing (arm out left/right, hand up = up, squat = down; arrow keys too). Eat 🍎 to grow, grab 🌟 for bonus. Easy: 90 s, wrap-around edges, biting your tail just snips it. Medium: walls are deadly. Hard: faster + rocks. | 1 |
| 🔴 Dodgeball | Robo Rex winds up and throws; a flashing ring shows where it's aimed. Duck when it's on your head, jump when it's on your feet, step or lean away from side throws. Catch ✨ golden balls with your hands for +3. 60 s, Easy / Medium / Hard. | 1–2 |
| 🥁 Air Drums | Rainbow xylophone + drum pads (hi-hat, snare, tom, crash) played with moving hands; jump for the bass drum. Free play (90 s) or follow a song: Twinkle Twinkle, Mary Had a Little Lamb, Ode to Joy (the next bar glows; colours show what's next). | 1–2 |
| 🕳️ Hole in the Wall | A wall with a body-shaped hole slides toward you: match the pose before it arrives (arms up, arms out, one arm up, squat, lean left/right). The hole is sized to you and lines up with your stick figure. Speeds up every 4 walls. Easy / Medium / Hard. | 1 |
| 🥊 Beat Boxer | Rhythm boxing: punch each glowing pad when its shrinking ring closes, right on the beat (PERFECT / GOOD / MISS, combo up to ×4), and squat under the purple bars. Plays its own drum track. Easy / Medium / Hard (tempo, how busy). | 1 |
| 🚀 Space Shooter | Your ship follows your hands and fires by itself; punch for a triple blast, jump for a space bomb. Alien waves swoop at you, a mothership every 4th wave. Power-ups: shield, rapid fire, bomb. Easy / Medium / Hard. Keys: ← → X B. | 1 |
| 🕹️ Pinball | Raise your left hand for the left flipper and your right hand for the right one; jump to nudge the table. Pop bumpers, slingshots, a star target and three rollover lanes (light all three for a bonus and a bigger multiplier). 2 balls per game. Easy / Medium / Hard (gravity, ball save, flipper size). Keys: ← → flippers, Shift nudge. | 1 |
| 🟢 Maze Muncher | Pac-Man-style maze chase with original characters: munch every seed while the Grumbles chase you. Point an arm left/right to steer, raise a hand to go up, squat to go down (arrow keys work too). Eat a 🍓 and the Grumbles get scared: catch them for big points. Easy / Medium / Hard. | 1 |
| 🔨 Whack-a-Mole | Moles pop out of 9 holes; swing a hand at one to bonk it (a still hand doesn't count). Golden moles = 3, five in a row = bonus, don't bonk the bunny (−2). 60 s, Easy / Medium / Hard. | 1–2 |
| 🧩 Block Stack | Falling-block puzzle. Move your hands left/right and the piece follows (a ghost shows where it lands); raise a hand above your head to rotate; squat to drop faster, jump to drop instantly. Clear full rows; it speeds up every 10 lines. Easy / Medium / Hard. Laptop keys: ← → ↑ ↓. | 1 |
| ✈️ Sky Flyer | Be the airplane: arms out like wings. Tilt your arms to bank and turn, raise them to climb, lower them to dive, and jump for a boost. Fly through golden rings over tropical islands; each ring adds time. Dodge hot-air balloons (Medium/Hard). Easy helps with height. | 1 |
| 🧱 Brick Smash | Move your hands to steer a glowing paddle and bounce the ball of light into the bricks. Raise one hand higher to tilt the paddle and aim. Tough bricks crack before they break. Power-ups: ✨ multi-ball, ↔️ wide paddle, 🔥 fireball, ❤️ extra life. Easy / Medium / Hard. | 1–2 |
| 🎳 Bowling | Lean to aim, then swing your arm down and forward to bowl. 5 frames, real scoring; 2 players take turns as Bear and Tiger. | 1–2 |

On menus, **raise** a hand and hold it over a tile; hands resting at your sides never press anything.

**Grown-up games (hidden):** 🐉 **Dragon Brawl** isn't on the normal menu, so kids won't stumble into it.
Punch and kick Grumbolt the dragon before the 90 s clock runs out. Fast punches hurt him (head hits are critical), kick when he
lands (he's out of kick range while flying), break his wing-block with 4 hits, and dodge fireballs: step aside, or duck high
fire / jump low fire. 5 hearts. To show it on the menu:
- **Remote or keyboard** on the menu: ↑ ↑ ↓ ↓ ← → ← →
- **Click/tap the HOME ARCADE title 5 times** quickly (Silk's on-screen pointer works)
- Or open the site with `?grownup=1` (always shows them, for a bookmark)

Before each fight you pick a difficulty: **Easy** (default), **Medium**, **Hard** or **Very hard**. He gets more health, moves
and fires faster, blocks more, and you get fewer hearts. Tune the `LEVELS` table at the top of `games/dragon-brawl.js`.
Unlocking lasts until you go back to the menu, then it hides again. Enter the code again to hide it straight away.
To hide any game of your own, add `hidden: true` to its `Arcade.register({...})`. To give a game a difficulty screen,
add `levels: ['Easy', 'Medium', 'Hard']` and read `api.level` (0, 1, 2…) in `setup()`. For modes instead of
difficulty, also add `levelIcons: [...]` and `levelPrompt: '...'` (see Air Drums).

**Sound and music:** every game has its own background music, generated live in the browser (no music files).
Turn it on or off with the 🎵 button in the menu's top-right corner (hover a raised hand over it) or the `N` key;
the choice is remembered. On the TV, press **OK** on the remote once after the page loads: browsers keep all sound
off until a button is pressed, and a yellow prompt reminds you. A game picks its music with
`music: 'arcade' | 'chill' | 'workout' | 'race' | 'sports' | 'bowling' | 'menu'`.

---

## 1. Hardware

| Part | What to get | Notes |
|---|---|---|
| **Camera** | Any 1080p USB webcam. A **wide-angle one (90°+ field of view)** works best in a living room. | A 78° webcam like the Logitech C920 also works; you just need to stand farther back (about 2.5–3.5 m / 8–11 ft). 30 fps is enough and 60 fps feels slightly snappier. Clip it on top of the TV, centred. |
| **Computer** | Anything that runs Chrome well: an old laptop, a mini PC (Intel N100/N150 class or better), a Mac mini, or a Windows/Linux desktop. | Connect it to the TV with HDMI. Body tracking runs on the GPU and is light (the "lite" model). |
| **Controller (optional)** | A small wireless keyboard/touchpad or an air mouse. | You can play entirely with your body: hover a hand over a button to press it. A keyboard is still handy for fullscreen and setup. |

**What won't work:** Fire TV, Roku and smart-TV browsers can't use USB webcams.
A Raspberry Pi 5 *can* run it, but it struggles in a browser. Use a mini PC instead.

**Room tips:** Light the room well (light on you, not behind you). Clear about 2 m × 2 m of floor.
Hop & Duck and the knee targets work best when the camera can see you from head to knees.

---

## 2. Run it

1. Unzip the folder somewhere on the computer connected to the TV.
2. Install **Python 3** if it isn't there already (Mac/Linux usually have it; on Windows get it from python.org).
3. Double-click **`start.bat`** (Windows) or run **`./start.sh`** (Mac/Linux).
   Chrome opens full screen (kiosk mode). Exit with **Alt+F4** (Windows/Linux) or **Cmd+Q** (Mac).
4. Step back until your upper body is on screen, then hold a hand over a game tile for about a second.

The first launch needs internet, because the body-tracking library (~10 MB) downloads from a CDN; after that the browser caches it.

**Testing without a camera:** open `index.html?mouse=1`. The mouse becomes your right hand,
Shift makes it both hands, ↑ = jump, ↓ = duck, ← / → = lean, J = jog in place, K / L = raise knees.

### Keys
`F` fullscreen · `V` camera view (full / small / hidden) · `S` skeleton on/off · `C` switch camera ·
`T` phone-camera pairing · `N` music on/off · `Q` graphics quality (sharp / performance) · `M` mouse mode · `D` debug overlay (shows the jump/duck lines) · `P` or `Space` pause · `Esc` menu · `1–9` start a game

**Body gestures:** hover a hand over a button to press it. Hold **both hands above your head for 3 s** to pause during a game.
If you leave the camera view, the game pauses by itself.

**Camera picture (computer or phone browser):** hidden by default, so you see only the stick figure. Change it with the
📷 button on the menu (touch, click or hover), the `V` key, or `?video=full|small|off` in the address. The choice is remembered.

---

## 3. Add your own game

1. Copy `games/bubble-pop.js` to `games/my-game.js`. Comments at the top of that file explain the whole API.
2. Change `id`, `title`, `emoji`, add `category: 'moving'` (or `'quick'`, `'sports'`, `'arcade'`), and write your
   `setup` / `update` / `draw`. Without a category it goes into Quick Hits. Groups are listed in `CATEGORIES` in `engine.js`.
3. Add one line to `index.html`:
   ```html
   <script src="games/my-game.js"></script>
   ```
4. Reload. The game appears in its group and keeps its own high score.

The smallest possible game:

```js
Arcade.register({
  id: 'touch-the-star', title: 'Touch the Star', emoji: '⭐', duration: 30,
  setup(api) { api.state.star = { x: api.w / 2, y: api.h / 3 }; },
  update(api, body) {
    const s = api.state.star;
    if (api.hands().some(h => api.dist(h, s) < 60)) {
      api.addScore(1, s.x, s.y); api.sfx('hit');
      s.x = api.rand(100, api.w - 100); s.y = api.rand(100, api.h * 0.6);
    }
  },
  draw(api, g) { g.font = api.emojiFont(100); g.textAlign = 'center'; g.textBaseline = 'middle';
                 g.fillText('⭐', api.state.star.x, api.state.star.y); },
});
```

Games can also set `lowerIsBetter: true` and `formatScore(v)` for time-based scores, and `showSkeleton: false`
when they draw their own character. `api.bodies[0|1]` gives each player, and `body.run` (0–1) says how fast someone is jogging in place.

Useful body signals: `api.hands()` (position and speed of every visible hand, including player 2's, each with a `player` index), `body.pts.leftKnee` etc.,
`body.jumping`, `body.ducking`, and `body.torso` (scale targets to it so they fit kids and adults).

Ideas that fit this engine well: **Wall Dodge** (lean left/right to fit through holes), **Simon Says poses**,
**Goalkeeper** (block balls), **Whack-a-Mole**, **Mirror Dance**, **Rowing race** (arm cycles), **Jumping-jack counter**.

---

## 4. Tuning

At the top of `engine.js`, in `CONFIG`:

- `jumpThreshold` / `duckThreshold`: make jump/duck easier (lower) or stricter (higher). Turn on `D` to see the lines.
- `smoothing`: how hard small tracking jitters are smoothed (lower = steadier). Real, fast movements always pass straight through.
- **Reach / auto-framing:** the view zooms and centres on whoever is playing, so a comfortable arm stretch reaches the
  screen edges whether it's an adult at 10 ft or a 6-year-old. If reaching still feels hard (or too twitchy), set
  **Arm reach** in ⚙️ Settings (Normal / Easier / Easiest), add `&reach=1.3` to the TV address, or press `[` / `]`
  on a keyboard. Add `&frame=0` to turn auto-framing off.
- `hoverSelectTime`: how long to hold a hand over a button to press it.
- **Jogging** (Sprint, Hurdles, Bike Rush) counts *steps*: each time your legs swap (or your arms, if your legs
  are out of view). An easy jog of about 2 steps a second is already fast; standing still never moves the runner.
  For smaller steps, set **Jogging effort** in ⚙️ Settings (Normal / Easier / Easiest), add `&run=1.5` to the TV
  address, or change `runSensitivity` (higher = smaller steps count).
- `model`: `'lite'` (fast) or `'full'` (more accurate, needs a faster machine). You can also add `?model=full` to the URL.

In Fruit Slash, `minSpeed` sets how hard you have to swipe.

## 5. Troubleshooting

- **"Mouse mode" banner on launch:** either no camera was found (plug it in and press `C`) or there was no internet on first run.
- **Laggy:** use the `lite` model, close other apps, and make sure Chrome hardware acceleration is on.
  If the TV can't hold 40 fps, it switches to performance graphics by itself. Press `Q` to toggle,
  or add `&quality=sharp` / `&quality=low` to the URL.
- **Phone says "TV not found":** make sure the TV is on the pairing screen (`?tv`) and that the code matches.
- **Phone connects but the TV shows nobody:** check that the phone status says "1 person". If not, step back or improve the lighting.
- **Jumps not detected:** stand farther back so your hips are visible, use `D` to watch the lines, and lower `jumpThreshold`.
- **Wrong camera:** press `C` to cycle cameras. Your choice is remembered.
- **No sound until you press a key:** that's Chrome's autoplay rule. The launch scripts include a flag that turns it off.
