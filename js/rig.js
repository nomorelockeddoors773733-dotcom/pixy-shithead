// PTZ rig: drives the real camera gimbal through Chrome's PTZ constraints (or simulates with CSS),
// plus a keyframe animation engine for "body language" actions.
const AXES = ['pan', 'tilt', 'zoom'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => x * x * (3 - 2 * x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// keyframes: [ms, panDeg, tiltDeg, zoomFrac]  (zoomFrac = fraction of the camera's zoom range)
const R = () => (Math.random() < 0.5 ? -1 : 1);
export const MOVES = {
  nod: () => [[0, 0, 0, 0], [140, 0, -8, 0], [300, 0, 3, 0], [440, 0, -8, 0], [600, 0, 2, 0], [760, 0, 0, 0]],
  shake: () => [[0, 0, 0, 0], [130, 13, 0, 0], [290, -13, 0, 0], [430, 13, 0, 0], [580, -13, 0, 0], [720, 0, 0, 0]],
  zoom: () => [[0, 0, 0, 0], [300, 0, 1, 0.32], [1500, 0, 1, 0.32], [2100, 0, 0, 0]],
  lookaway: () => { const s = R(); return [[0, 0, 0, 0], [500, 30 * s, -7, 0], [2200, 30 * s, -7, 0], [2900, 0, 0, 0]]; },
  stare: () => [[0, 0, 0, 0], [900, 0, 2, 0.22], [2900, 0, 2, 0.22], [3600, 0, 0, 0]],
  wiggle: () => { const k = [[0, 0, 0, 0]]; for (let i = 1; i <= 8; i++) k.push([i * 90, (i % 2 ? 6 : -6), 0, 0]); k.push([860, 0, 0, 0]); return k; },
  tilt: () => { const s = R(); return [[0, 0, 0, 0], [350, 9 * s, 6, 0], [1500, 9 * s, 6, 0], [2000, 0, 0, 0]]; },
  search: () => [[0, 0, 0, 0], [500, -26, 3, 0], [1300, -26, 3, 0], [2100, 26, 3, 0], [2900, 26, 3, 0], [3500, 0, 0, 0]],
  laugh: () => { const k = [[0, 0, 0, 0]]; for (let i = 1; i <= 8; i++) k.push([i * 110, 0, (i % 2 ? -6 : 3), (i % 2 ? 0.08 : 0)]); k.push([1000, 0, 0, 0]); return k; },
};

export class Rig {
  constructor(camEl) {
    this.camEl = camEl;            // wrapper element (video + overlay) transformed in simulation mode
    this.track = null;
    this.axes = {};                // axis -> {min,max,step,home,unit}
    this.real = false;             // real PTZ working?
    this.mirror = true;
    this.intensity = 1; this.speed = 1;
    this.base = { pan: 0, tilt: 0, zoom: 0 };   // degrees, degrees, frac (set by follow / sliders)
    this.off = { pan: 0, tilt: 0, zoom: 0 };    // animation offsets
    this.lastSent = '';
    this.fails = 0; this.busyUntil = 0; this.chain = Promise.resolve(); this.dirty = false;
    this.onStatus = () => {};
    this.invert = { pan: false, tilt: false };
    this.caps = {}; this.err = '';
    this._loop();
  }

  async attach(track) {
    this.track = track; this.axes = {}; this.real = false; this.err = '';
    const caps = (track.getCapabilities && track.getCapabilities()) || {};
    const set = (track.getSettings && track.getSettings()) || {};
    this.caps = caps;
    for (const a of AXES) {
      const c = caps[a];
      if (c && typeof c.min === 'number' && typeof c.max === 'number' && c.max > c.min) {
        const range = c.max - c.min;
        let unit; // raw units per degree (or per 1.0 fraction for zoom)
        if (a === 'zoom') unit = range;
        else if (range >= 7200) unit = 3600;      // arc-seconds (UVC)
        else if (range <= 720) unit = 1;          // already degrees
        else unit = range / 300;                  // unknown: assume ~300° full travel
        const home = typeof set[a] === 'number' ? set[a] : (a === 'zoom' ? c.min : (c.min + c.max) / 2);
        this.axes[a] = { min: c.min, max: c.max, step: c.step || 1, home, unit };
      }
    }
    this.base = { pan: 0, tilt: 0, zoom: 0 }; this.off = { pan: 0, tilt: 0, zoom: 0 };
    if (Object.keys(this.axes).length) {
      // probe: re-apply current values to confirm permission
      try {
        const adv = {}; for (const a in this.axes) adv[a] = this.axes[a].home;
        await track.applyConstraints({ advanced: [adv] });
        this.real = true;
      } catch (e) { this.err = `${e.name}: ${e.message}`; this.real = false; }
    } else this.err = 'This camera/browser exposes no pan, tilt or zoom controls.';
    this.dirty = true; this._applySim();
    this.onStatus(this.status());
    return this.real;
  }

  detach() { this.track = null; this.real = false; this.axes = {}; this._applySim(); }
  status() { return { real: this.real, axes: Object.keys(this.axes), err: this.err, caps: this.caps }; }

  // limits of base+offset in degrees / fraction
  limits(a) {
    const ax = this.axes[a]; if (!ax) return a === 'zoom' ? [0, 1] : [-45, 45];
    if (a === 'zoom') return [(ax.min - ax.home) / ax.unit, (ax.max - ax.home) / ax.unit];
    return [(ax.min - ax.home) / ax.unit, (ax.max - ax.home) / ax.unit];
  }
  get idle() { return performance.now() > this.busyUntil && !this.playing; }

  setBase(p) { // degrees / frac; clamps
    for (const a of AXES) if (p[a] !== undefined) { const [lo, hi] = this.limits(a); this.base[a] = clamp(p[a], lo, hi); }
    this.dirty = true;
  }
  nudge(a, d) { this.setBase({ [a]: this.base[a] + d }); }
  home() { this.setBase({ pan: 0, tilt: 0, zoom: 0 }); }

  _target(a) {
    const [lo, hi] = this.limits(a);
    const sign = (a !== 'zoom' && this.invert[a]) ? -1 : 1;
    return clamp(this.base[a] + this.off[a] * sign, lo, hi);
  }

  _applySim() {
    if (!this.camEl) return;
    if (this.real) { this.camEl.style.transform = ''; return; }
    const m = this.mirror ? -1 : 1;
    const px = (v) => v * 9;
    const z = 1 + this._target('zoom') * 1.2 + 0.0;
    this.camEl.style.transform = `translate(${px(-this._target('pan')) * m * -1}px, ${px(-this._target('tilt'))}px) scale(${Math.max(1, z).toFixed(3)})`;
  }

  async _send() {
    if (!this.real || !this.track || !this.dirty) return;
    this.dirty = false;
    const adv = {};
    for (const a in this.axes) {
      const ax = this.axes[a]; let v = ax.home + this._target(a) * ax.unit;
      v = clamp(v, ax.min, ax.max);
      if (ax.step > 0) v = ax.min + Math.round((v - ax.min) / ax.step) * ax.step;
      adv[a] = v;
    }
    const key = JSON.stringify(adv); if (key === this.lastSent) return; this.lastSent = key;
    try { await this.track.applyConstraints({ advanced: [adv] }); this.fails = 0; this.lastApplied = adv; }
    catch (e) {
      this.fails++; this.err = `${e.name}: ${e.message}`;
      if (this.fails > 8) { this.real = false; this.onStatus(this.status()); }
    }
  }

  _loop() {
    const tick = async () => {
      this._applySim();
      await this._send();
      setTimeout(tick, 45);
    };
    tick();
  }

  // Run a named move. Returns promise resolved when finished. Serialized.
  act(name, intensity = 1) {
    const mk = MOVES[name]; if (!mk) return Promise.resolve();
    this.chain = this.chain.then(() => this._play(mk(), intensity));
    return this.chain;
  }
  get playing() { return this._playing; }

  async _play(frames, k) {
    this._playing = true;
    const I = this.intensity * k, S = 1 / this.speed;
    const total = frames[frames.length - 1][0] * S;
    this.busyUntil = performance.now() + total + 900;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const step = () => {
        const t = (performance.now() - t0) / S; // in keyframe ms
        let i = 0; while (i < frames.length - 2 && t > frames[i + 1][0]) i++;
        const A = frames[i], B = frames[i + 1] || A;
        const span = Math.max(1, B[0] - A[0]); const u = ease(clamp((t - A[0]) / span, 0, 1));
        this.off.pan = (A[1] + (B[1] - A[1]) * u) * I;
        this.off.tilt = (A[2] + (B[2] - A[2]) * u) * I;
        this.off.zoom = (A[3] + (B[3] - A[3]) * u) * I;
        this.dirty = true;
        if (performance.now() - t0 >= total) { this.off = { pan: 0, tilt: 0, zoom: 0 }; this.dirty = true; resolve(); }
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    this.busyUntil = performance.now() + 700;
    this._playing = false;
  }

  // Measure how the image reacts to a pan/tilt step (used by auto-calibrate). `probe()` returns {x,y} of face or null.
  async calibrate(probe) {
    if (!this.real) throw new Error('Real PTZ not active');
    const avg = async (n = 6) => { let sx = 0, sy = 0, c = 0; for (let i = 0; i < n; i++) { const p = probe(); if (p) { sx += p.x; sy += p.y; c++; } await sleep(80); } return c >= 3 ? { x: sx / c, y: sy / c } : null; };
    const b0 = { ...this.base };
    const out = {};
    for (const [a, key, step] of [['pan', 'x', 8], ['tilt', 'y', 5]]) {
      if (!this.axes[a]) continue;
      const p0 = await avg(); if (!p0) throw new Error('No face visible — sit in front of the camera first');
      this.setBase({ [a]: b0[a] + step }); await sleep(1300);
      const p1 = await avg(); this.setBase({ [a]: b0[a] }); await sleep(1100);
      if (!p1) throw new Error('Lost the face while moving');
      const d = p1[key] - p0[key];
      if (Math.abs(d) < 0.01) { out[a] = { moved: false }; continue; }
      out[a] = { moved: true, sign: d > 0 ? -1 : 1, degPerFrame: Math.abs(step / d) };
    }
    return out;
  }
}
