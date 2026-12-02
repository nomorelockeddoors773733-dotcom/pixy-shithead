// MediaPipe Face Landmarker wrapper + head-gesture detector.
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const deg = (r) => (r * 180) / Math.PI;

export class FaceTracker {
  constructor(video, cb) { this.video = video; this.cb = cb; this.lm = null; this.running = false; this.fps = 0; this.last = null; this.delegate = ''; }

  async init(onStatus = () => {}) {
    onStatus('loading face model…');
    const vision = await import(`${MP}/vision_bundle.mjs`);
    const fileset = await vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    const make = (delegate) => vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numFaces: 1,
      outputFacialTransformationMatrixes: true, outputFaceBlendshapes: false,
    });
    try { this.lm = await make('GPU'); this.delegate = 'GPU'; }
    catch (e) { console.warn('GPU delegate failed, using CPU', e); this.lm = await make('CPU'); this.delegate = 'CPU'; }
    onStatus('face model ready (' + this.delegate + ')');
  }

  start() { if (this.running || !this.lm) return; this.running = true; this._loop(); }
  stop() { this.running = false; }

  _loop() {
    if (!this.running) return;
    const v = this.video; let next = () => setTimeout(() => this._loop(), 66);
    if (v.readyState >= 2 && v.videoWidth && !v.paused) {
      const t = performance.now();
      if (v.currentTime !== this._lt) {
        this._lt = v.currentTime;
        let res = null;
        try { res = this.lm.detectForVideo(v, t); } catch (e) { console.warn('detect failed', e); }
        const f = this._parse(res, t); this.last = f;
        this.fps = this.fps * 0.9 + (1000 / Math.max(1, t - (this._pt || t - 66))) * 0.1; this._pt = t;
        try { this.cb(f); } catch (e) { console.error(e); }
      }
    }
    next();
  }

  _parse(res, t) {
    const L = res && res.faceLandmarks && res.faceLandmarks[0];
    if (!L) return { t, face: false };
    let minx = 1, miny = 1, maxx = 0, maxy = 0;
    for (const p of L) { if (p.x < minx) minx = p.x; if (p.x > maxx) maxx = p.x; if (p.y < miny) miny = p.y; if (p.y > maxy) maxy = p.y; }
    const f = { t, face: true, box: { x: minx, y: miny, w: maxx - minx, h: maxy - miny }, cx: (minx + maxx) / 2, cy: (miny + maxy) / 2, size: maxy - miny, landmarks: L };
    const M = res.facialTransformationMatrixes && res.facialTransformationMatrixes[0];
    if (M && M.data && M.data.length >= 16) {
      const d = M.data; const r = (row, col) => d[col * 4 + row]; // column-major
      f.yaw = deg(Math.atan2(r(0, 2), r(2, 2)));
      f.pitch = deg(Math.asin(Math.max(-1, Math.min(1, -r(1, 2)))));
      f.roll = deg(Math.atan2(r(1, 0), r(1, 1)));
    } else { // fallback from landmarks
      const nose = L[1], le = L[234], re = L[454], top = L[10], chin = L[152];
      f.yaw = ((nose.x - (le.x + re.x) / 2) / Math.max(0.01, Math.abs(re.x - le.x))) * 90;
      f.pitch = ((nose.y - (top.y + chin.y) / 2) / Math.max(0.01, Math.abs(chin.y - top.y))) * 90;
      f.roll = deg(Math.atan2(re.y - le.y, re.x - le.x));
    }
    return f;
  }
}

// Counts direction reversals of a signal whose total swing exceeds `amp`.
function oscillation(samples, h) {
  if (samples.length < 6) return { range: 0, rev: 0 };
  let mn = Infinity, mx = -Infinity; for (const s of samples) { mn = Math.min(mn, s.v); mx = Math.max(mx, s.v); }
  let dir = 0, ext = samples[0].v, rev = 0;
  for (const s of samples) {
    if (dir === 0) { if (s.v > ext + h) { dir = 1; ext = s.v; } else if (s.v < ext - h) { dir = -1; ext = s.v; } }
    else if (dir === 1) { if (s.v > ext) ext = s.v; else if (s.v < ext - h) { dir = -1; ext = s.v; rev++; } }
    else { if (s.v < ext) ext = s.v; else if (s.v > ext + h) { dir = 1; ext = s.v; rev++; } }
  }
  return { range: mx - mn, rev };
}

export class GestureDetector {
  constructor(onGesture) {
    this.on = onGesture; this.buf = []; this.cool = 0; this.sens = 1;
    this.nodAmp = 8; this.shakeAmp = 12; this.tiltAmp = 24; this.tiltSince = 0; this.info = {};
    this.winMs = 1500; this.smooth = null; this.suspendUntil = 0;
  }
  suspend(ms) { this.suspendUntil = performance.now() + ms; this.buf = []; }
  reset() { this.buf = []; this.smooth = null; }

  push(f) {
    const t = f.t;
    if (!f.face) { this.buf = []; this.smooth = null; return; }
    if (t < this.suspendUntil) return;
    const a = 0.55; // light smoothing
    this.smooth = this.smooth ? { yaw: this.smooth.yaw + a * (f.yaw - this.smooth.yaw), pitch: this.smooth.pitch + a * (f.pitch - this.smooth.pitch), roll: this.smooth.roll + a * (f.roll - this.smooth.roll) } : { yaw: f.yaw, pitch: f.pitch, roll: f.roll };
    this.buf.push({ t, yaw: this.smooth.yaw, pitch: this.smooth.pitch, roll: this.smooth.roll });
    while (this.buf.length && t - this.buf[0].t > this.winMs) this.buf.shift();
    if (t < this.cool) return;
    const k = 1 / this.sens;
    const nodA = this.nodAmp * k, shA = this.shakeAmp * k;
    const P = oscillation(this.buf.map((s) => ({ v: s.pitch })), nodA * 0.4);
    const Y = oscillation(this.buf.map((s) => ({ v: s.yaw })), shA * 0.4);
    this.info = { pr: P.range, prv: P.rev, yr: Y.range, yrv: Y.rev };
    if (P.rev >= 2 && P.range >= nodA && P.range > Y.range * 1.15) return this._fire('nod', t);
    if (Y.rev >= 2 && Y.range >= shA && Y.range > P.range * 1.15) return this._fire('shake', t);
    // sustained head tilt (roll)
    const ra = Math.abs(this.smooth.roll);
    if (ra > this.tiltAmp * k && this.tiltEnabled !== false) {
      if (!this.tiltSince) this.tiltSince = t;
      else if (t - this.tiltSince > 900) { this.tiltSince = 0; this._fire(this.smooth.roll > 0 ? 'tiltR' : 'tiltL', t, 2200); }
    } else this.tiltSince = 0;
  }
  _fire(name, t, cool = 1800) { this.cool = t + cool; this.buf = []; this.smooth = null; this.on(name); }
}
