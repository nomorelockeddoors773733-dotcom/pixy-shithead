import { BUILTINS, ACTIONS, buildSystemPrompt, macro, uid, importCardFile, exportCard } from './characters.js';
import { Rig, MOVES } from './rig.js';
import { FaceTracker, GestureDetector } from './vision.js';
import { streamChat, TagStream, listModels, stripTags } from './llm.js';
import { Speaker, Listener, rankVoices, ELEVEN_PREMADE, cleanForTTS, pickNaturalVoice } from './speech.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('storage', e); } },
};

// ---------------- state ----------------
const DEF = { model: 'openai-fast', user: 'Boss', rate: 1.05, sens: 1, camId: '', mirror: true, copy: true, tiltSwitch: true, presence: true, speak: true, lang: 'en-US', follow: true, preview: true, intensity: 1, speed: 1, charId: 'shithead', cal: { pan: { sign: 1, deg: 70 }, tilt: { sign: -1, deg: 45 } }, nodAmp: 8, shakeAmp: 12 };
const S = Object.assign({}, DEF, store.get('pixy.settings', {}));
if (S.rate === 1.3) S.rate = 1.05; // migrate old "too fast" default toward a human pace
const saveS = () => { const { elevenKey, ...rest } = S; store.set('pixy.settings', rest); }; // never put the API key in the general settings blob
const OLD_VOICE = { shithead: { pitch: 0.85, rate: 1.05 }, gremlin: { pitch: 1.7, rate: 1.25 }, pirate: { pitch: 0.6, rate: 1.1 }, hype: { pitch: 1.15, rate: 1.4 }, robot: { pitch: 0.5, rate: 0.95 }, grandma: { pitch: 1.3, rate: 0.95 } };
let chars = store.get('pixy.chars', []);
for (const b of BUILTINS) {
  const i = chars.findIndex((c) => c.id === b.id);
  if (i < 0) { chars.push(structuredClone(b)); continue; }
  const c = chars[i]; if (c.builtin === false) continue;
  const old = OLD_VOICE[b.id]; const v = c.voice || {};
  const stale = old && v.pitch === old.pitch && v.rate === old.rate;
  c.voice = stale ? { ...v, ...b.voice } : { ...b.voice, ...v, eleven: v.eleven || b.voice.eleven, gender: v.gender || b.voice.gender };
}
const saveChars = () => store.set('pixy.chars', chars);
let elevenKey = '';
try { elevenKey = localStorage.getItem('pixy.elevenKey') || ''; } catch {}
const saveElevenKey = (k) => { elevenKey = (k || '').trim(); try { if (elevenKey) localStorage.setItem('pixy.elevenKey', elevenKey); else localStorage.removeItem('pixy.elevenKey'); } catch {} speaker.setElevenKey(elevenKey); };
const cur = () => chars.find((c) => c.id === S.charId) || chars[0];
let history = []; // current char's messages [{r,t,k}]
const loadHist = () => { history = store.get('pixy.chat.' + cur().id, []); };
const saveHist = () => store.set('pixy.chat.' + cur().id, history.slice(-80));

// ---------------- core objects ----------------
const video = $('video'), overlay = $('overlay'), octx = overlay.getContext('2d');
const rig = new Rig($('cam'));
const speaker = new Speaker({
  onAct: (n) => doAct(n),
  onSay: (t) => { $('subtitle').textContent = stripTags(t || ''); },
  onIdle: () => {},
  onFallback: (e) => { if (!speaker._fbToast) { speaker._fbToast = true; toast('ElevenLabs failed — using the browser voice. ' + (e && e.message ? e.message.slice(0, 80) : ''), 4000); } },
});
speaker.setElevenKey(elevenKey);
speaker.rate = S.rate;
const detector = new GestureDetector((g) => onGesture(g));
let tracker = null, stream = null, lastFace = null, started = false;

function toast(msg, ms = 1600) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); }

// ---------------- chat rendering ----------------
function rich(t) { return esc(t).replace(/\[(\w+)\]/g, (m, n) => (ACTIONS.includes(n.toLowerCase()) ? `<span class="tag">${n.toLowerCase()}</span>` : m)); }
function avatarHTML(c) { return c.avatar ? `<img src="${c.avatar}" alt="">` : c.emoji || '🎭'; }
function renderHead() {
  const c = cur();
  document.documentElement.style.setProperty('--c', c.color || '#ff3d81');
  $('hudChar').textContent = c.name;
  $('charHead').innerHTML = `<div class="av">${avatarHTML(c)}</div><div><b>${esc(c.name)}</b><small>${esc((c.personality || c.description).slice(0, 70))}</small></div>`;
  const sim = $('sim'); if (sim) sim.textContent = c.emoji || '📷';
}
function bubble(kind, html) {
  const d = document.createElement('div');
  d.className = 'm ' + kind; d.innerHTML = html; $('msgs').appendChild(d); $('msgs').scrollTop = 1e9; return d;
}
function renderMsgs() {
  $('msgs').innerHTML = '';
  for (const m of history) bubble(m.r === 'assistant' ? 'bot' : (m.k ? 'ev' : 'me'), m.r === 'assistant' ? rich(m.t) : (m.k ? '🫵 ' + esc(m.t.replace(/[\[\]]/g, '')) : esc(m.t)));
}
function addUser(t, k) { history.push({ r: 'user', t, k }); saveHist(); bubble(k ? 'ev' : 'me', k ? '🫵 ' + esc(t.replace(/[\[\]]/g, '')) : esc(t)); }

// ---------------- LLM turn ----------------
let reqId = 0, ctrl = null;
function cancelAll() { reqId++; try { ctrl && ctrl.abort(); } catch {} ctrl = null; speaker.cancel(); }

async function reply(retry = true) {
  cancelAll(); const my = reqId; ctrl = new AbortController();
  const c = cur(); const userName = S.user || 'Boss';
  const msgs = [{ role: 'system', content: buildSystemPrompt(c, userName) }];
  for (const m of history.slice(-24)) msgs.push({ role: m.r, content: m.r === 'assistant' ? m.t : macro(m.t, c.name, userName) });
  if (msgs[1] && msgs[1].role === 'assistant') msgs.splice(1, 0, { role: 'user', content: '[user sits down at the desk]' });
  const b = bubble('bot', '<span class="dim">…</span>');
  let raw = ''; const ts = new TagStream((it) => { if (my === reqId) speaker.enqueue(it); });
  try {
    await streamChat({ model: S.model, messages: msgs, signal: ctrl.signal, onDelta: (d) => { if (my !== reqId) return; raw += d; ts.push(d); b.innerHTML = rich(raw); $('msgs').scrollTop = 1e9; } });
    if (my !== reqId) return;
    ts.end();
    if (!raw.trim()) throw new Error('empty reply');
    history.push({ r: 'assistant', t: raw.trim() }); saveHist();
  } catch (e) {
    if (my !== reqId || e.name === 'AbortError') { if (!raw) b.remove(); return; }
    console.warn(e);
    if (raw.trim()) { ts.end(); history.push({ r: 'assistant', t: raw.trim() }); saveHist(); return; }
    b.remove();
    if (retry) { await sleep(900); if (my === reqId) return reply(false); return; }
    bubble('err', /Turnstile|403/.test(e.message) && /^(localhost|127\.|\[::1\])/.test(location.hostname) ? 'Pollinations blocks plain localhost — start the app with serve.py (or serve.mjs) instead of another static server.' : 'AI hiccup: ' + esc(e.message) + ' — try again or pick another model.');
  }
}
function send(text) { text = text.trim(); if (!text) return; addUser(text); reply(); }
function greet() {
  const c = cur(); if (history.length) return;
  const g = macro(c.first_mes || `Hi, I'm ${c.name}.`, c.name, S.user || 'Boss');
  history.push({ r: 'assistant', t: g }); saveHist(); bubble('bot', rich(g));
  const ts = new TagStream((it) => speaker.enqueue(it)); ts.push(g); ts.end();
}

// ---------------- camera actions ----------------
function doAct(name) {
  if (!MOVES[name]) return;
  detector.suspend(2500);
  rig.act(name);
}

// ---------------- gestures ----------------
function onGesture(g) {
  if (g === 'nod' || g === 'shake') {
    toast(g === 'nod' ? '👍 you nodded' : '👎 you shook your head');
    if (S.copy && rig.idle) rig.act(g, 0.6);
    const draft = $('txt').value.trim();
    if (draft) { if (g === 'nod') { $('txt').value = ''; send(draft); } else { $('txt').value = ''; toast('🗑 draft deleted'); } return; }
    addUser(g === 'nod' ? '[user nods yes]' : '[user shakes head no]', 'gesture'); reply();
  } else if ((g === 'tiltL' || g === 'tiltR') && S.tiltSwitch) {
    const i = chars.findIndex((c) => c.id === S.charId); const n = (i + (g === 'tiltR' ? 1 : -1) + chars.length) % chars.length;
    selectChar(chars[n].id, true); toast('🎭 ' + chars[n].name);
  }
}

// ---------------- face frames ----------------
let calib = null, lastFollow = 0, seen = false, lastSeen = 0, absent = false, absentAt = 0, presenceCool = 0, sx = 0.5, sy = 0.5, slideAt = 0, meterAt = 0;
function onFace(f) {
  lastFace = f; drawOverlay(f);
  const now = performance.now();
  if (f.face) {
    lastSeen = now; if (!seen) { seen = true; }
    if (absent) { absent = false; if (S.presence && now - absentAt > 3000 && started) { addUser('[user is back in frame]', 'event'); reply(); } }
    if (calib) calib.push({ yaw: f.yaw, pitch: f.pitch });
    if (rig.idle) detector.push(f); else detector.reset();
    // follow
    sx += 0.35 * (f.cx - sx); sy += 0.35 * (f.cy - sy);
    if (S.follow && rig.real && rig.idle && now - lastFollow > 320 && now - slideAt > 2500) {
      const ex = sx - 0.5, ey = sy - 0.46, dz = 0.07;
      const g = 0.26, cl = (v) => Math.max(-3, Math.min(3, v));
      if (Math.abs(ex) > dz) rig.nudge('pan', cl(S.cal.pan.sign * ex * S.cal.pan.deg * g));
      if (Math.abs(ey) > dz) rig.nudge('tilt', cl(S.cal.tilt.sign * ey * S.cal.tilt.deg * g));
      lastFollow = now;
    }
  } else {
    detector.reset();
    if (seen && !absent && now - lastSeen > 5500 && S.presence && started && now > presenceCool && !speaker.busy) {
      absent = true; absentAt = now; presenceCool = now + 25000;
      rig.act('search'); addUser('[user left the frame — the camera sees an empty room]', 'event'); reply();
    }
  }
  if (now - meterAt > 200) { meterAt = now; updateMeters(f); }
}
function drawOverlay(f) {
  if (overlay.width !== video.videoWidth) { overlay.width = video.videoWidth || 640; overlay.height = video.videoHeight || 360; }
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (!f.face) return; const W = overlay.width, H = overlay.height, b = f.box;
  octx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--c') || '#ff3d81'; octx.lineWidth = Math.max(2, W / 400);
  const x = b.x * W, y = b.y * H, w = b.w * W, h = b.h * H, r = 16, l = Math.min(w, h) * 0.22;
  octx.beginPath();
  for (const [px, py, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { octx.moveTo(px + dx * l, py); octx.lineTo(px, py); octx.lineTo(px, py + dy * l); }
  octx.stroke(); octx.font = `${Math.round(W / 55)}px ui-monospace,monospace`; octx.fillStyle = octx.strokeStyle;
  octx.save(); if (S.mirror) { octx.translate(x + w / 2, 0); octx.scale(-1, 1); octx.fillText(`YOU  y${f.yaw.toFixed(0)}° p${f.pitch.toFixed(0)}°`, -w / 2, y - 8); } else octx.fillText(`YOU  y${f.yaw.toFixed(0)}° p${f.pitch.toFixed(0)}°`, x, y - 8); octx.restore();
}
function updateMeters(f) {
  const i = detector.info || {};
  $('meters').textContent = f.face ? `yaw ${f.yaw.toFixed(0)}°  pitch ${f.pitch.toFixed(0)}°  roll ${f.roll.toFixed(0)}°   |  nod ${((i.pr || 0)).toFixed(0)}/${(S.nodAmp / S.sens).toFixed(0)}  shake ${((i.yr || 0)).toFixed(0)}/${(S.shakeAmp / S.sens).toFixed(0)}  |  ${tracker ? tracker.fps.toFixed(0) : 0} fps` : 'no face in view';
  setChip('chipFace', f.face ? 'FACE ✓' : 'FACE none', f.face ? 'ok' : 'warn');
  if ($('tab-ptz').classList.contains('act')) $('poseOut').textContent = f.face ? `yaw ${f.yaw.toFixed(1)}°  pitch ${f.pitch.toFixed(1)}°  roll ${f.roll.toFixed(1)}°\nface center ${f.cx.toFixed(2)}, ${f.cy.toFixed(2)}  size ${f.size.toFixed(2)}\nlast PTZ sent: ${JSON.stringify(rig.lastApplied || {})}` : 'no face';
}
function setChip(id, text, cls = '') { const e = $(id); e.textContent = text; e.className = 'chip ' + cls; }

// ---------------- camera ----------------
async function gum(deviceId, ptz) {
  const v = { width: { ideal: 1280 }, height: { ideal: 720 } };
  if (deviceId) v.deviceId = { exact: deviceId };
  if (ptz) Object.assign(v, { pan: true, tilt: true, zoom: true });
  return navigator.mediaDevices.getUserMedia({ video: v, audio: false });
}
async function startCamera(deviceId = S.camId) {
  if (!navigator.mediaDevices?.getUserMedia) { toast('Camera API unavailable (needs HTTPS)'); return false; }
  stopCamera();
  try {
    try { stream = await gum(deviceId, true); }
    catch (e) { if (['OverconstrainedError', 'TypeError', 'NotFoundError'].includes(e.name) && deviceId) { stream = await gum('', true); } else if (e.name === 'OverconstrainedError' || e.name === 'TypeError') stream = await gum(deviceId, false); else throw e; }
    let devs = await navigator.mediaDevices.enumerateDevices(); let cams = devs.filter((d) => d.kind === 'videoinput');
    const curId = stream.getVideoTracks()[0].getSettings().deviceId;
    const pixy = cams.find((d) => /pixy|emeet/i.test(d.label));
    if (!deviceId && pixy && pixy.deviceId !== curId) { stream.getTracks().forEach((t) => t.stop()); S.camId = pixy.deviceId; saveS(); stream = await gum(pixy.deviceId, true); }
    fillCams(cams, stream.getVideoTracks()[0].getSettings().deviceId);
    video.srcObject = stream; await video.play().catch(() => {});
    const track = stream.getVideoTracks()[0];
    $('sim').style.display = 'none';
    setChip('chipCam', 'CAM ' + (track.label || 'on').replace(/\(.*\)/, '').slice(0, 22), 'ok');
    await rig.attach(track); showPtz();
    ensureTracker();
    return true;
  } catch (e) {
    console.warn(e); setChip('chipCam', 'CAM ' + (e.name || 'error'), 'bad');
    toast(e.name === 'NotAllowedError' ? 'Camera blocked — allow it in the address bar' : e.name === 'NotReadableError' ? 'Camera busy — close EMEET Studio / other apps' : 'Camera error: ' + e.message, 4500);
    showPtz(); return false;
  }
}
function stopCamera() { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; rig.detach(); }
function fillCams(cams, curId) {
  $('setCam').innerHTML = cams.map((d, i) => `<option value="${d.deviceId}" ${d.deviceId === curId ? 'selected' : ''}>${esc(d.label || 'Camera ' + (i + 1))}</option>`).join('');
}
async function ensureTracker() {
  if (!tracker) {
    tracker = new FaceTracker(video, onFace);
    setChip('chipFace', 'FACE loading…', 'warn');
    try { await tracker.init(); } catch (e) { console.warn(e); setChip('chipFace', 'FACE failed', 'bad'); toast('Face model failed to load (offline?) — gestures off', 4000); tracker = null; return; }
  }
  tracker.start();
}

// ---------------- PTZ panel ----------------
function showPtz() {
  const st = rig.status();
  if (rig.real) setChip('chipPtz', 'PTZ live: ' + st.axes.join('·'), 'ok');
  else setChip('chipPtz', 'PTZ simulated', 'warn');
  $('ptzStatus').innerHTML = rig.real ? `✅ Real gimbal control active (${st.axes.join(', ')}).` : `⚠️ No hardware PTZ — ${esc((st.err || 'camera not started').replace(/\.$/, ''))}. Moves are simulated on the preview.<br>Tip: Chrome asks for a separate <b>"Control camera pan, tilt, zoom"</b> permission. Close EMEET Studio. Check chrome://settings/content/camera.`;
  $('capsOut').textContent = JSON.stringify(st.caps, null, 1) + '\n' + JSON.stringify(stream?.getVideoTracks()[0]?.getSettings?.() || {}, null, 1);
  const box = $('ptzSliders'); box.innerHTML = '';
  for (const a of ['pan', 'tilt', 'zoom']) {
    const has = !!rig.axes[a]; const [lo, hi] = has ? rig.limits(a) : (a === 'zoom' ? [0, 0.6] : [-40, 40]);
    const row = document.createElement('div'); row.className = 'sl' + (has || !rig.real ? '' : ' off');
    row.innerHTML = `<span>${a}</span><input type="range" min="${lo}" max="${hi}" step="${a === 'zoom' ? 0.01 : 0.5}" value="${rig.base[a]}"><span class="v">${rig.base[a].toFixed(1)}</span>`;
    const inp = row.querySelector('input'), v = row.querySelector('.v');
    inp.oninput = () => { slideAt = performance.now(); rig.setBase({ [a]: +inp.value }); v.textContent = (+inp.value).toFixed(a === 'zoom' ? 2 : 1); };
    box.appendChild(row);
  }
}

// ---------------- characters UI ----------------
function personaOf(c) {
  const v = (c && c.voice) || {};
  return { pitch: v.pitch ?? 1, rate: v.rate ?? 1, voice: v.name || '', gender: v.gender || '', eleven: v.eleven || '' };
}
function personaFromForm() {
  const f = F();
  const eleven = (f.elevenId.value.trim() || f.eleven.value || '').trim();
  return { pitch: +f.pitch.value, rate: +f.rate.value, voice: f.voice.value, gender: cur().voice?.gender || '', eleven };
}
function fillCardVoices() {
  const v = speaker.voices.length ? speaker.voices : (typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : []);
  const sel = $('cardVoice'); const c = cur(); const chosen = c.voice?.name || '';
  const ranked = rankVoices(v);
  const opt = (x) => `<option value="${esc(x.name)}" ${x.name === chosen ? 'selected' : ''}>${esc(x.name)} · ${esc(x.lang || '')}${x.gender ? ' · ' + x.gender : ''}</option>`;
  const group = (label, arr) => arr.length ? `<optgroup label="${label}">${arr.map(opt).join('')}</optgroup>` : '';
  sel.innerHTML = '<option value="">(auto — most natural available)</option>'
    + group('Natural (recommended)', ranked.filter((x) => x.tier === 'natural'))
    + group('Other', ranked.filter((x) => x.tier === 'other'))
    + group('Robotic (avoid)', ranked.filter((x) => x.tier === 'avoid'));
  fillElevenSelect();
}
function elevenList() { return (speaker.elevenVoices && speaker.elevenVoices.length) ? speaker.elevenVoices : ELEVEN_PREMADE; }
function fillElevenSelect() {
  const sel = $('cardEleven'); if (!sel) return;
  const c = cur(); const id = (c.voice && c.voice.eleven) || '';
  const list = elevenList();
  const ids = new Set(list.map((v) => v.id));
  let extra = '';
  if (id && !ids.has(id)) extra = `<option value="${esc(id)}" selected>Custom · ${esc(id)}</option>`;
  sel.innerHTML = '<option value="">(off — browser voice only)</option>' + extra + list.map((v) =>
    `<option value="${esc(v.id)}" ${v.id === id ? 'selected' : ''}>${esc(v.name)}${v.gender ? ' · ' + v.gender : ''}${v.note ? ' — ' + esc(v.note) : ''}</option>`
  ).join('');
  const idBox = $('cardElevenId'); if (idBox && !idBox.value) idBox.value = id;
}
function setElevenStatus(ok, msg) {
  const e = $('elevenStatus'); if (!e) return;
  e.textContent = msg;
  e.style.color = ok === true ? 'var(--lime)' : ok === false ? '#ff8da1' : '';
}

function selectChar(id, speakGreeting = false) {
  cancelAll(); S.charId = id; saveS(); loadHist(); const c = cur();
  speaker.setPersona(personaOf(c));
  renderHead(); renderMsgs(); renderCards(); fillForm();
  if (!history.length && started) greet();
  else if (speakGreeting && started) { const ts = new TagStream((it) => speaker.enqueue(it)); ts.push(`[${ACTIONS[Math.floor(Math.random() * 3)]}] ${c.name} here.`); ts.end(); }
}
function renderCards() {
  $('cardList').innerHTML = chars.map((c) => `<div class="cardrow ${c.id === S.charId ? 'sel' : ''}" data-id="${c.id}"><div class="av" style="border-color:${c.color}">${avatarHTML(c)}</div><div><b>${esc(c.name)}</b>${c.builtin ? ' <small>built-in</small>' : ''}<small>${esc((c.personality || c.description).slice(0, 60))}</small></div></div>`).join('');
  $('cardList').querySelectorAll('.cardrow').forEach((r) => r.onclick = () => selectChar(r.dataset.id));
}
const F = () => $('cardForm').elements;
function fillForm() {
  const c = cur(), f = F();
  f.name.value = c.name; f.emoji.value = c.emoji || ''; f.color.value = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#ff3d81';
  f.description.value = c.description; f.personality.value = c.personality || ''; f.scenario.value = c.scenario || '';
  f.first_mes.value = c.first_mes || ''; f.mes_example.value = c.mes_example || '';
  f.pitch.value = c.voice?.pitch ?? 1; f.rate.value = c.voice?.rate ?? 1;
  if (f.elevenId) f.elevenId.value = c.voice?.eleven || '';
  fillCardVoices();
}
$('cardForm').onsubmit = (e) => {
  e.preventDefault(); const c = cur(), f = F();
  Object.assign(c, { name: f.name.value.trim(), emoji: f.emoji.value || '🎭', color: f.color.value, description: f.description.value, personality: f.personality.value, scenario: f.scenario.value, first_mes: f.first_mes.value, mes_example: f.mes_example.value, voice: { pitch: +f.pitch.value, rate: +f.rate.value, name: f.voice.value, gender: c.voice?.gender || '', eleven: (f.elevenId.value.trim() || f.eleven.value || '').trim() } });
  saveChars(); selectChar(c.id); toast('💾 saved');
};
$('cardNew').onclick = () => {
  const c = { id: uid(), builtin: false, name: 'New Character', emoji: '🎭', color: '#19e3ff', description: 'Describe who they are, how they talk, and what makes them funny.', personality: '', scenario: '', first_mes: '[wiggle] Hello! Who dares wake me?', mes_example: '', voice: { pitch: 1, rate: 1.1, gender: '', eleven: 'nPczCjzI2devNBz1zQrb' } };
  chars.push(c); saveChars(); selectChar(c.id);
};
$('cardDelete').onclick = () => {
  const c = cur(); if (c.builtin) return toast('Built-ins can be edited but not deleted');
  if (!confirm(`Delete ${c.name}?`)) return;
  chars = chars.filter((x) => x.id !== c.id); localStorage.removeItem('pixy.chat.' + c.id); saveChars(); selectChar(chars[0].id);
};
$('cardImport').onchange = async (e) => {
  for (const file of e.target.files) {
    try { const c = await importCardFile(file); chars.push(c); saveChars(); selectChar(c.id); toast('🎭 imported ' + c.name); }
    catch (err) { toast('Import failed: ' + err.message, 4000); }
  } e.target.value = '';
};
$('cardExport').onclick = () => {
  const c = cur(); const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(exportCard(c), null, 2)], { type: 'application/json' })); a.download = c.name.replace(/\W+/g, '_') + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('cardTest').onclick = () => {
  const f = F(); speaker.cancel(); speaker.setPersona(personaFromForm());
  speaker.enqueue({ type: 'say', text: 'Testing, one two. Do I sound funny yet?' });
  speaker.onIdle = () => { const c = cur(); speaker.setPersona(personaOf(c)); speaker.onIdle = () => {}; };
};

// ---------------- mic ----------------
const listener = new Listener({
  onFinal: (t) => { $('txt').placeholder = 'Say something…'; send(t); },
  onInterim: (t) => { $('txt').placeholder = t ? '🎙️ ' + t : 'Say something…'; },
  onState: (on, msg) => { setChip('chipMic', on ? 'MIC listening' : 'MIC off', on ? 'ok' : ''); $('btnMic').classList.toggle('rec-on', listener.want); if (msg) toast(msg, 4000); },
  canListen: () => !speaker.busy && performance.now() - speaker.lastEnd > 800,
});

// ---------------- wiring ----------------
function bindTabs() {
  $('tabs').querySelectorAll('button').forEach((b) => b.onclick = () => {
    $('tabs').querySelectorAll('button').forEach((x) => x.classList.toggle('act', x === b));
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('act', p.id === 'tab-' + b.dataset.tab));
  });
}
function bindSetting(id, key, { type = 'value', parse = (v) => v, onchange } = {}) {
  const e = $(id); const get = () => (type === 'checked' ? e.checked : parse(e.value));
  if (type === 'checked') e.checked = !!S[key]; else e.value = S[key];
  const out = e.parentElement.querySelector('output'); if (out) out.textContent = S[key];
  e.oninput = e.onchange = () => { S[key] = get(); saveS(); if (out) out.textContent = (+S[key]).toFixed(2); onchange && onchange(S[key]); };
  onchange && onchange(S[key]);
}
function applyPreview() { $('viewport').classList.toggle('hidepreview', !S.preview); $('btnPreview').classList.toggle('on', S.preview); }

async function begin(withCamera) {
  $('splash').classList.add('hide');
  started = true;
  if (withCamera) await startCamera(); else { setChip('chipCam', 'CAM skipped', 'warn'); showPtz(); }
  $('btnStart').textContent = '🔄 Restart camera';
  loadHist(); selectChar(S.charId);
  try { speechSynthesis.getVoices(); } catch {}
}

function wireEleven() {
  const inp = $('setElevenKey');
  if (elevenKey) inp.value = elevenKey;
  setElevenStatus(elevenKey ? null : null, elevenKey ? 'Premium TTS on — key saved in this browser only. Voices load when you test the key or open a card.' : 'Premium TTS off — using the browser\'s built-in voices.');
  const apply = async (test) => {
    saveElevenKey(inp.value);
    if (!elevenKey) { setElevenStatus(null, 'Premium TTS off — using the browser\'s built-in voices.'); speaker.elevenVoices = []; fillElevenSelect(); return; }
    if (!test && speaker.elevenVoices.length) { setElevenStatus(true, 'Premium TTS on — key stored only in this browser.'); return; }
    setElevenStatus(null, 'Checking ElevenLabs key…');
    try {
      const list = await speaker.listElevenVoices();
      fillElevenSelect();
      setElevenStatus(true, `Premium TTS on — ${list.length} voices loaded. Key stays in this browser.`);
      toast('🔑 ElevenLabs connected');
    } catch (e) {
      setElevenStatus(false, 'Key didn\'t work: ' + (e.message || e) + ' — falling back to the browser voice.');
      toast('ElevenLabs key failed', 3500);
    }
  };
  inp.onchange = () => apply(true);
  $('btnElevenTest').onclick = () => apply(true);
  $('btnElevenClear').onclick = () => { inp.value = ''; apply(false); toast('Key cleared'); };
  $('cardEleven').onchange = () => { $('cardElevenId').value = $('cardEleven').value; };
  if (elevenKey) apply(true).catch(() => {});
}

function init() {
  const sim = document.createElement('div'); sim.id = 'sim'; sim.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;font-size:min(30vw,260px);filter:drop-shadow(0 0 40px var(--c))'; $('cam').prepend(sim);
  bindTabs();
  bindSetting('setUser', 'user');
  bindSetting('setRate', 'rate', { parse: parseFloat, onchange: (v) => (speaker.rate = v) });
  wireEleven();
  bindSetting('setSens', 'sens', { parse: parseFloat, onchange: (v) => (detector.sens = v) });
  bindSetting('setMirror', 'mirror', { type: 'checked', onchange: (v) => { $('viewport').classList.toggle('mirror', v); rig.mirror = v; } });
  bindSetting('setCopy', 'copy', { type: 'checked' });
  bindSetting('setTiltSwitch', 'tiltSwitch', { type: 'checked', onchange: (v) => (detector.tiltEnabled = v) });
  bindSetting('setPresence', 'presence', { type: 'checked' });
  bindSetting('setAutoSpeak', 'speak', { type: 'checked', onchange: (v) => (speaker.enabled = v) });
  bindSetting('setLang', 'lang', { onchange: (v) => (listener.lang = v) });
  bindSetting('setIntensity', 'intensity', { parse: parseFloat, onchange: (v) => (rig.intensity = v) });
  bindSetting('setSpeed', 'speed', { parse: parseFloat, onchange: (v) => (rig.speed = v) });
  detector.nodAmp = S.nodAmp; detector.shakeAmp = S.shakeAmp;
  $('btnFollow').classList.toggle('on', S.follow); applyPreview();
  // model list
  listModels().then((m) => { if (!m.includes(S.model)) m.unshift(S.model); $('setModel').innerHTML = m.map((x) => `<option ${x === S.model ? 'selected' : ''}>${esc(x)}</option>`).join(''); });
  $('setModel').onchange = () => { S.model = $('setModel').value; saveS(); };
  $('setCam').onchange = async () => { S.camId = $('setCam').value; saveS(); if (started) await startCamera(S.camId); };
  // buttons
  $('btnStart').onclick = () => begin(true);
  $('btnSkip').onclick = () => begin(false);
  $('composer').onsubmit = (e) => { e.preventDefault(); const t = $('txt').value; $('txt').value = ''; if (!started) begin(false).then(() => send(t)); else send(t); };
  $('btnMic').onclick = () => { if (!listener.ok) return toast('Speech recognition needs Chrome'); if (listener.want) { listener.stop(); toast('🎙️ mic off'); } else { listener.start(); toast('🎙️ hands-free on — just talk'); } };
  $('btnMute').onclick = () => { S.speak = !S.speak; speaker.enabled = S.speak; $('setAutoSpeak').checked = S.speak; $('btnMute').firstChild.textContent = S.speak ? '🔊 ' : '🔇 '; if (!S.speak) speechSynthesis.cancel(); saveS(); };
  $('btnStop').onclick = () => { cancelAll(); toast('🛑 shut up'); };
  $('btnFollow').onclick = () => { S.follow = !S.follow; saveS(); $('btnFollow').classList.toggle('on', S.follow); toast(S.follow ? '🎯 following you' : 'follow off'); };
  $('btnPreview').onclick = () => { S.preview = !S.preview; saveS(); applyPreview(); };
  $('btnNod').onclick = () => onGesture('nod'); $('btnShake').onclick = () => onGesture('shake');
  $('btnReroll').onclick = () => { while (history.length && history[history.length - 1].r === 'assistant') history.pop(); saveHist(); renderMsgs(); reply(); };
  $('btnClear').onclick = () => { cancelAll(); history = []; saveHist(); renderMsgs(); greet(); };
  $('ptzHome').onclick = () => { rig.home(); showPtz(); };
  $('moveBtns').innerHTML = ACTIONS.map((a) => `<button class="ghost" data-a="${a}">${a}</button>`).join('');
  $('moveBtns').querySelectorAll('button').forEach((b) => b.onclick = () => doAct(b.dataset.a));
  $('ptzCal').onclick = async () => {
    if (!rig.real) return toast('Needs real PTZ + your face in view', 3500);
    toast('🧭 calibrating — hold still, stay in view…', 5000);
    try {
      const r = await rig.calibrate(() => (lastFace && lastFace.face && performance.now() - lastFace.t < 400 ? { x: lastFace.cx, y: lastFace.cy } : null));
      for (const a of ['pan', 'tilt']) if (r[a]?.moved) S.cal[a] = { sign: r[a].sign, deg: Math.min(140, Math.max(15, r[a].degPerFrame)) };
      saveS(); showPtz(); toast('✅ calibrated: ' + ['pan', 'tilt'].map((a) => `${a} ${r[a] ? (r[a].moved ? (r[a].sign > 0 ? '+' : '−') : 'no-move') : 'n/a'}`).join(', '), 4500);
    } catch (e) { toast('Calibration failed: ' + e.message, 4500); }
  };
  $('btnCalGest').onclick = async () => {
    if (!lastFace?.face) return toast('Face the camera first', 2500);
    const rec = async (label, key) => { toast(label, 3400); calib = []; await sleep(3500); const v = calib.map((s) => s[key]); calib = null; return v.length ? Math.max(...v) - Math.min(...v) : 0; };
    const nr = await rec('Nod "yes" 3 times now…', 'pitch'); await sleep(600);
    const sr = await rec('Shake "no" 3 times now…', 'yaw');
    if (nr > 3) S.nodAmp = Math.max(4, +(nr * 0.55).toFixed(1)); if (sr > 4) S.shakeAmp = Math.max(6, +(sr * 0.55).toFixed(1));
    detector.nodAmp = S.nodAmp; detector.shakeAmp = S.shakeAmp; saveS(); toast(`✅ nod ≥${S.nodAmp}°, shake ≥${S.shakeAmp}° (you did ${nr.toFixed(0)}° / ${sr.toFixed(0)}°)`, 4500);
  };
  if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', fillCardVoices);
  loadHist(); renderHead(); renderMsgs(); renderCards(); fillForm(); showPtz();
  // keep chat usable without waking the camera
  window.__pixy = { S, rig, detector, speaker, tracker: () => tracker, chars: () => chars, history: () => history, reply, send, onFace, onGesture, begin, importCardFile, cleanForTTS, rankVoices, pickNaturalVoice, personaOf };
}
init();
