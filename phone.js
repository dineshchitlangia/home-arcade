/* Home Arcade — phone camera page.
   Runs MediaPipe Pose on the phone and streams only the joint positions to the TV over WebRTC.
   Protocol (binary Float32Array): [1, aspect(w/h), nPoses, nPoses x 33 x (x, y, visibility)]
   Settings live on the TV (⚙️ Settings). The TV sends {type:'set', players|facing|model}; the phone applies it
   live and answers {type:'state', players, facing, model}. */
(() => {
'use strict';
const params = new URLSearchParams(location.search);
const MP_VERSION = '0.10.14';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URLS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
};
const CODE_PREFIX = 'home-arcade-v1-';
const PEER_OPTS = params.get('peerHost') ? { host: params.get('peerHost'), port: +(params.get('peerPort') || 443), path: params.get('peerPath') || '/', secure: params.get('peerSecure') !== '0' } : {};
const FAKE = params.get('fake') === '1';      // test without a camera: sends a dancing stick figure

const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { return localStorage.getItem('ha_' + k) || d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('ha_' + k, v); } catch (e) {} } };

// ---------------------------------------------------------------- setup screen
// remembered from the last time the TV changed them
const settings = { facing: store.get('facing', 'environment'), players: store.get('players', '1'), model: store.get('model', 'lite') };
const codeIn = $('code');
codeIn.value = (location.hash.replace('#', '') || store.get('code', '')).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
codeIn.oninput = () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); };
$('go').onclick = begin;
if (!window.isSecureContext && !FAKE) $('err').textContent = 'This page must be opened over https:// for the camera to work.';

// ---------------------------------------------------------------- state
const video = $('vid'), ov = $('ov'), oc = ov.getContext('2d');
const st = { code: '', peer: null, conn: null, connected: false, landmarker: null, rotation: 'auto', autoRot: 0, rotCand: 0, rotVotes: 0,
             sent: 0, fps: 0, lastT: 0, people: 0, dim: false, wake: null, retry: 0, running: false, lastVideoTime: -1 };

function setStatus(text, cls) { const el = $('status'); el.textContent = text; el.className = cls || ''; }

async function begin() {
  const code = codeIn.value;
  if (!/^[A-Z]{4}$/.test(code)) { $('err').textContent = 'Type the 4-letter code shown on the TV.'; return; }
  st.code = code; store.set('code', code);
  $('go').disabled = true; $('err').textContent = '';
  // Fullscreen + landscape lock (best effort; needs this tap)
  try { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); } catch (e) {}
  $('setup').style.display = 'none'; $('live').style.display = 'block';
  keepAwake();
  try {
    if (!FAKE) { setStatus('Starting camera…'); await startCamera(); setStatus('Loading body tracking…'); await loadModel(); }
  } catch (e) {
    console.error(e);
    $('setup').style.display = 'block'; $('live').style.display = 'none'; $('go').disabled = false;
    $('err').textContent = (e.name === 'NotAllowedError' ? 'Camera permission was blocked. Allow it in Chrome site settings and try again.' : 'Could not start: ' + e.message);
    return;
  }
  connect();
  st.running = true;
  loop();
}

async function startCamera() {
  if (video.srcObject) video.srcObject.getTracks().forEach((t) => t.stop());
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: settings.facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
  video.srcObject = stream; await video.play();
}
async function loadModel() {
  const old = st.landmarker;
  const vision = await import(`${MP_BASE}/vision_bundle.mjs`);
  const fileset = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
  const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL_URLS[settings.model] || MODEL_URLS.lite, delegate }, runningMode: 'VIDEO', numPoses: +settings.players,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  try { st.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
  catch (e) { console.warn('GPU failed, using CPU', e); st.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
  if (old && old !== st.landmarker) { try { old.close(); } catch (e) {} }
}

// ---------------------------------------------------------------- settings from the TV
function sendState() {
  if (!st.conn || !st.conn.open) return;
  try { st.conn.send(JSON.stringify({ type: 'state', players: +settings.players, facing: settings.facing, model: settings.model })); } catch (e) {}
}
let applying = Promise.resolve();
function onTvMessage(data) {
  if (typeof data !== 'string') return;
  let m; try { m = JSON.parse(data); } catch (e) { return; }
  if (m.type !== 'set') return;
  applying = applying.then(async () => {
    if (m.players && String(m.players) !== settings.players) {
      settings.players = String(m.players === 2 || m.players === '2' ? 2 : 1); store.set('players', settings.players);
      if (st.landmarker) { try { await st.landmarker.setOptions({ numPoses: +settings.players }); } catch (e) { await loadModel(); } }
    }
    if (m.facing && m.facing !== settings.facing) {
      settings.facing = m.facing === 'user' ? 'user' : 'environment'; store.set('facing', settings.facing);
      if (!FAKE) { setStatus('Switching camera…'); try { await startCamera(); } catch (e) { setStatus('Could not switch camera: ' + e.message, 'warn'); } }
    }
    if (m.model && m.model !== settings.model) {
      settings.model = m.model === 'full' ? 'full' : 'lite'; store.set('model', settings.model);
      if (!FAKE) { setStatus('Loading ' + (settings.model === 'full' ? 'accurate' : 'fast') + ' tracking…'); try { await loadModel(); } catch (e) { setStatus('Could not load tracking: ' + e.message, 'warn'); } }
    }
  }).catch((e) => console.warn(e)).then(sendState);
}

// ---------------------------------------------------------------- connection
function connect() {
  clearTimeout(st.retry);
  if (!st.peer || st.peer.destroyed) {
    st.peer = new window.Peer(undefined, { ...PEER_OPTS, debug: 1 });
    st.peer.on('open', dial);
    st.peer.on('disconnected', () => { try { st.peer.reconnect(); } catch (e) {} });
    st.peer.on('error', (e) => {
      console.warn('peer error', e.type, e);
      if (e.type === 'peer-unavailable') setStatus(`TV "${st.code}" not found — is the pairing screen open on the TV? Retrying…`, 'warn');
      else setStatus('Connection problem (' + e.type + ') — retrying…', 'warn');
      st.retry = setTimeout(retryConnect, 3000);
    });
    setStatus('Connecting…');
  } else if (st.peer.open) dial();
}
function retryConnect() {
  if (st.connected) return;
  if (!st.peer || st.peer.destroyed || st.peer.disconnected) { try { st.peer && st.peer.destroy(); } catch (e) {} st.peer = null; }
  connect();
}
function dial() {
  if (st.conn) { try { st.conn.close(); } catch (e) {} }
  const conn = st.peer.connect(CODE_PREFIX + st.code, { serialization: 'raw', reliable: false });
  st.conn = conn;
  setStatus(`Looking for TV ${st.code}…`);
  const timeout = setTimeout(() => { if (!st.connected && st.conn === conn) { try { conn.close(); } catch (e) {} st.retry = setTimeout(retryConnect, 1000); } }, 8000);
  conn.on('open', () => {
    clearTimeout(timeout); st.connected = true;
    conn.send(JSON.stringify({ type: 'hello', players: +settings.players, facing: settings.facing, model: settings.model, device: navigator.userAgent.match(/\(([^)]+)\)/)?.[1] || 'phone' }));
    setStatus(`Connected to TV ${st.code}`, 'ok');
  });
  const lost = () => {
    if (st.conn !== conn) return;
    st.connected = false; st.conn = null;
    if (st.running) { setStatus('TV connection lost — reconnecting…', 'warn'); st.retry = setTimeout(retryConnect, 2000); }
  };
  conn.on('close', lost); conn.on('error', lost);
  conn.on('data', onTvMessage);
}

// ---------------------------------------------------------------- tracking loop
function rotateVec(r, vx, vy) { return r === 90 ? [-vy, vx] : r === 180 ? [-vx, -vy] : r === 270 ? [vy, -vx] : [vx, vy]; }
function rotatePt(r, x, y) { return r === 90 ? [1 - y, x] : r === 180 ? [1 - x, 1 - y] : r === 270 ? [y, 1 - x] : [x, y]; }

// Work out which way is "up" from the person's body so the phone can lean any way round
function updateAutoRotation(lms, w, h) {
  const n = lms[0], hip = { x: (lms[23].x + lms[24].x) / 2, y: (lms[23].y + lms[24].y) / 2 };
  if ((lms[11].visibility + lms[12].visibility) / 2 < 0.6) return;
  const vx = (n.x - hip.x) * w, vy = (n.y - hip.y) * h;
  let best = 0, bestY = Infinity;
  for (const r of [0, 90, 180, 270]) { const [, y] = rotateVec(r, vx, vy); if (y < bestY) { bestY = y; best = r; } }
  if (best === st.autoRot) { st.rotVotes = 0; return; }
  if (best === st.rotCand) st.rotVotes++; else { st.rotCand = best; st.rotVotes = 1; }
  if (st.rotVotes > 15) { st.autoRot = best; st.rotVotes = 0; }
}

function fakePoses(t) {
  const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  const sc = +(params.get('scale') || 1), fx = +(params.get('fx') || 0.5);
  const jump = Math.sin(t * 1.3) > 0.85 ? -0.08 : 0, duck = Math.sin(t * 1.3 + 2) > 0.9 ? 0.12 : 0, o = jump + duck;
  const set = (i, x, y) => { lms[i] = { x, y, visibility: 1 }; };
  const sw = Math.sin(t * 4) * 0.18;
  set(0, 0.5, 0.25 + o); set(2, 0.49, 0.23 + o); set(5, 0.51, 0.23 + o);
  set(11, 0.56, 0.36 + o); set(12, 0.44, 0.36 + o);           // image space: person's left is on image right
  set(13, 0.62, 0.45 + o - sw * 0.5); set(14, 0.38, 0.45 + o + sw * 0.5);
  set(15, 0.68, 0.5 + o - sw); set(16, 0.32, 0.5 + o + sw); set(19, 0.69, 0.52 + o - sw); set(20, 0.31, 0.52 + o + sw);
  set(23, 0.54, 0.6 + o * 0.6); set(24, 0.46, 0.6 + o * 0.6); set(25, 0.55, 0.75 + o * 0.3); set(26, 0.45, 0.75 + o * 0.3);
  set(27, 0.55, 0.9 + jump); set(28, 0.45, 0.9 + jump);
  // Test mode "jog": ?jog=<knee lift, fraction of torso>&hz=<steps per second>&noise=<jitter, fraction of frame>&still=1 (no dancing)
  if (params.has('jog') || params.has('still')) {
    for (const i of [0, 2, 5, 11, 12, 23, 24, 25, 26, 27, 28]) lms[i].y -= (i === 27 || i === 28 ? jump : o);   // undo the dance moves
    set(13, 0.6, 0.47); set(14, 0.4, 0.47); set(15, 0.6, 0.58); set(16, 0.4, 0.58); set(19, 0.6, 0.6); set(20, 0.4, 0.6);
    const amp = +(params.get('jog') || 0) * 0.24, hz = +(params.get('hz') || 2.5), ph = t * Math.PI * hz;   // torso = 0.24 of frame
    const lift = (side) => Math.max(0, Math.sin(ph + (side ? Math.PI : 0))) * amp;
    lms[25].y -= lift(0); lms[26].y -= lift(1); lms[27].y -= lift(0) * 0.9; lms[28].y -= lift(1) * 0.9;
    lms[15].y += lift(1) * 0.4; lms[16].y += lift(0) * 0.4;       // gentle arm swing
  }
  // Test mode "wheel": ?still=1&wheel=<height: 0 hips .. 1 shoulders>&jumps=1 (hop every ~5 s)
  if (params.has('wheel')) {
    const wy = 0.6 - +params.get('wheel') * 0.24;
    set(15, 0.58, wy); set(16, 0.42, wy); set(19, 0.59, wy - 0.01); set(20, 0.41, wy - 0.01);
    set(13, 0.62, wy + 0.08); set(14, 0.38, wy + 0.08);
  }
  if (params.has('jumps') && (t % 5) < 0.35) for (const l of lms) l.y -= 0.07;
  const nz = +(params.get('noise') || 0);
  if (nz) for (const l of lms) { l.x += (Math.random() - 0.5) * 2 * nz; l.y += (Math.random() - 0.5) * 2 * nz; }
  for (const l of lms) { l.x = fx + (l.x - 0.5) * sc; l.y = 0.92 + (l.y - 0.92) * sc; }
  if (settings.players !== '2') return [lms];
  const shift = (dx) => lms.map((l) => ({ x: l.x + dx, y: l.y, visibility: 1 }));
  return [shift(-0.22), shift(0.22)];
}

function loop() {
  if (!st.running) return;
  const now = performance.now();
  let poses = null, w = 1280, h = 720;
  if (FAKE) { poses = fakePoses(now / 1000); }
  else if (st.landmarker && video.readyState >= 2 && video.currentTime !== st.lastVideoTime) {
    st.lastVideoTime = video.currentTime; w = video.videoWidth; h = video.videoHeight;
    try { poses = st.landmarker.detectForVideo(video, now).landmarks || []; } catch (e) { console.warn(e); }
  }
  if (poses) {
    const dt = st.lastT ? (now - st.lastT) / 1000 : 1 / 30; st.lastT = now;
    st.fps = st.fps * 0.9 + 0.1 / Math.max(dt, 1e-3); st.people = poses.length;
    if (poses[0] && st.rotation === 'auto') updateAutoRotation(poses[0], w, h);
    const r = st.rotation === 'auto' ? st.autoRot : st.rotation;
    const aspect = r === 90 || r === 270 ? h / w : w / h;
    const n = Math.min(2, poses.length), buf = new Float32Array(3 + n * 99);
    buf[0] = 1; buf[1] = aspect; buf[2] = n;
    for (let p = 0; p < n; p++) for (let i = 0; i < 33; i++) {
      const lm = poses[p][i], [x, y] = rotatePt(r, lm.x, lm.y), o = 3 + p * 99 + i * 3;
      buf[o] = x; buf[o + 1] = y; buf[o + 2] = lm.visibility == null ? 1 : lm.visibility;
    }
    if (st.connected && st.conn && st.conn.open) { try { st.conn.send(buf.buffer); st.sent++; } catch (e) {} }
    if (!st.dim) drawPreview(poses);
    if (st.connected && (st.sent % 15 === 0)) {
      const rotTxt = st.rotation === 'auto' ? `auto ${st.autoRot}°` : `${st.rotation}°`;
      setStatus(`✓ TV ${st.code} · ${st.fps.toFixed(0)} fps · ${st.people ? st.people + (st.people > 1 ? ' people' : ' person') : 'nobody in view'} · ${rotTxt}`, st.people ? 'ok' : 'warn');
    }
  }
  requestAnimationFrame(loop);
}

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
function drawPreview(poses) {
  const cw = ov.clientWidth, ch = ov.clientHeight;
  if (ov.width !== cw || ov.height !== ch) { ov.width = cw; ov.height = ch; }
  oc.clearRect(0, 0, cw, ch);
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720, s = Math.min(cw / vw, ch / vh);
  const ox = (cw - vw * s) / 2, oy = (ch - vh * s) / 2;
  oc.lineWidth = 4; oc.lineCap = 'round';
  poses.forEach((lms, p) => {
    oc.strokeStyle = p === 0 ? '#d4ff3a' : '#ffb000';
    for (const [a, b] of BONES) { oc.beginPath(); oc.moveTo(ox + lms[a].x * vw * s, oy + lms[a].y * vh * s); oc.lineTo(ox + lms[b].x * vw * s, oy + lms[b].y * vh * s); oc.stroke(); }
  });
}

// ---------------------------------------------------------------- buttons, wake lock
$('rotBtn').onclick = () => {
  const order = ['auto', 0, 90, 180, 270], i = order.indexOf(st.rotation);
  st.rotation = order[(i + 1) % order.length];
  $('rotBtn').textContent = 'Rotate: ' + (st.rotation === 'auto' ? 'auto' : st.rotation + '°');
};
$('flipBtn').onclick = async () => {
  settings.facing = settings.facing === 'environment' ? 'user' : 'environment'; store.set('facing', settings.facing);
  try { await startCamera(); } catch (e) { setStatus('Could not switch camera: ' + e.message, 'warn'); }
  sendState();
};
$('dimBtn').onclick = () => { st.dim = true; $('dim').style.display = 'flex'; video.style.visibility = 'hidden'; oc.clearRect(0, 0, ov.width, ov.height); };
$('dim').onclick = () => { st.dim = false; $('dim').style.display = 'none'; video.style.visibility = 'visible'; };
$('stopBtn').onclick = () => {
  st.running = false; clearTimeout(st.retry);
  try { st.conn && st.conn.close(); st.peer && st.peer.destroy(); } catch (e) {}
  st.peer = null; st.conn = null; st.connected = false;
  if (video.srcObject) video.srcObject.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  try { document.exitFullscreen(); } catch (e) {}
  $('live').style.display = 'none'; $('setup').style.display = 'block'; $('go').disabled = false;
};
async function keepAwake() { try { if ('wakeLock' in navigator) st.wake = await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && st.running) keepAwake(); });
})();
