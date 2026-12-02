// TTS queue: prefers natural speechSynthesis voices, optional ElevenLabs streaming,
// interleaves camera actions at sentence boundaries, plus speech recognition.
import { ACTIONS } from './characters.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const AVOID_RE = /espeak|e-speak|festival|mbrola|picotts|pico\s*tts|speak\.js|svox|flite/i;
// Rank: Edge Microsoft Online (Natural) > Google US English / other Google > other neural > everyone else. Avoid espeak.

export function voiceGender(v) {
  const n = `${v.name || ''} ${v.voiceURI || ''}`;
  if (/google us english(?! male)/i.test(n) || /google uk english female/i.test(n)) return 'female';
  if (/google uk english male/i.test(n) || /google us english male/i.test(n)) return 'male';
  if (/\b(female|woman|girl|zira|samantha|susan|hazel|sonia|jenny|aria|libby|michelle|linda|sara|natasha|katy|eva|helena|ana|emma|michelle|moira|karen|tessa|veena|fiona|zuzana|victoria|catherine|susan|mary|sarah|lily|rachel|bella|emily|matilda|dorothy|nana)\b/i.test(n)) return 'female';
  if (/\b(male|man|guy|david|mark|andrew|brian|christopher|davis|eric|roger|steffan|tony|ryan|jason|george|thomas|daniel|ravi|james|ralph|fred|gordon|richard|nathan|liam|adam|josh|antoni|clyde|callum|harry|patrick|joseph|jeremy|ethan)\b/i.test(n)) return 'male';
  return '';
}

export function scoreVoice(v) {
  const n = v.name || '', lang = v.lang || '';
  let s = 0;
  if (AVOID_RE.test(n) || AVOID_RE.test(v.voiceURI || '')) s -= 1000;
  if (/microsoft/i.test(n) && /online/i.test(n) && /natural/i.test(n)) s += 500;
  else if (/microsoft/i.test(n) && /natural/i.test(n)) s += 450;
  else if (/microsoft/i.test(n) && /online/i.test(n)) s += 400;
  if (/google/i.test(n) && /us english/i.test(n)) s += 350;
  else if (/google/i.test(n)) s += 280;
  if (/premium|enhanced|neural|wavenet|studio|natural/i.test(n) && !/microsoft/i.test(n)) s += 180;
  if (/\b(samantha|alex|daniel|karen|moira|rishi|tessa|fiona|veena|victoria)\b/i.test(n) && !/microsoft|google/i.test(n)) s += 140;
  if (/^en[-_]/i.test(lang)) s += 50;
  if (/en[-_]US/i.test(lang)) s += 20;
  if (v.localService === false) s += 30;
  // Old compact SAPI voices (David/Zira/Mark without "Online/Natural")
  if (/microsoft/i.test(n) && /\b(david|zira|mark|hazel|susan|george|eva)\b/i.test(n) && !/online|natural/i.test(n)) s -= 80;
  return s;
}

export function rankVoices(voices) {
  return [...(voices || [])].map((v) => {
    const score = scoreVoice(v);
    const tier = score <= -500 ? 'avoid' : (score >= 250 ? 'natural' : 'other');
    return { name: v.name, lang: v.lang, voiceURI: v.voiceURI, localService: v.localService, gender: voiceGender(v), score, tier, raw: v };
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export function pickNaturalVoice(voices, gender) {
  const ranked = rankVoices(voices);
  const usable = ranked.filter((v) => v.tier !== 'avoid');
  const pool = usable.length ? usable : ranked;
  if (gender === 'male' || gender === 'female') {
    const g = pool.filter((v) => v.gender === gender);
    if (g.length) return g[0].raw || g[0];
  }
  return (pool[0] && (pool[0].raw || pool[0])) || null;
}

export function cleanForTTS(t) {
  return String(t || '')
    .replace(/\[(\w+)\]/g, (m, n) => (ACTIONS.includes(n.toLowerCase()) ? ' ' : m))
    .replace(/\*[^*]*\*/g, ' ')
    .replace(/\p{Extended_Pictographic}(?:[\uFE0E\uFE0F])?(?:\u200D\p{Extended_Pictographic}(?:[\uFE0E\uFE0F])?)*/gu, '')
    .replace(/[\u200D\uFE0E\uFE0F]/g, '')
    .replace(/[_~`#>]{1,}/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?…;:])/g, '$1')
    .trim();
}

// Premade ElevenLabs voices used as defaults / dropdown before the key loads the full list.
export const ELEVEN_PREMADE = [
  { id: 'nPczCjzI2devNBz1zQrb', name: 'Brian', gender: 'male', note: 'deep American — default for Shithead' },
  { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', gender: 'male', note: 'deep, narrative' },
  { id: 'JBFqnCBsd6RMkjVDRZzb', name: 'George', gender: 'male', note: 'warm British' },
  { id: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel', gender: 'male', note: 'authoritative British' },
  { id: 'TxGEqnHWrfWFTfGW9XjX', name: 'Josh', gender: 'male', note: 'young, lively' },
  { id: 'ErXwobaYiN019PkySvjV', name: 'Antoni', gender: 'male', note: 'well-rounded' },
  { id: '2EiwWnXFnvU5JabPnv8n', name: 'Clyde', gender: 'male', note: 'gravelly, dramatic' },
  { id: 'N2lVS1w4EtoT3dr4eOWO', name: 'Callum', gender: 'male', note: 'intense transatlantic' },
  { id: 'TX3LPaxmHKxFdv7VOQHJ', name: 'Liam', gender: 'male', note: 'energetic' },
  { id: 'ThT5KcBeYPX3keUQqHPh', name: 'Dorothy', gender: 'female', note: 'pleasant older British' },
  { id: 'pFZP5JQG7iQjIQuC4Bku', name: 'Lily', gender: 'female', note: 'warm British' },
  { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', gender: 'female', note: 'calm American' },
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah', gender: 'female', note: 'soft' },
  { id: 'XrExE9yKIg1WjnnlVkGX', name: 'Matilda', gender: 'female', note: 'clear' },
];

export class Speaker {
  constructor({ onAct, onSay, onIdle, onFallback }) {
    this.onAct = onAct; this.onSay = onSay; this.onIdle = onIdle || (() => {});
    this.onFallback = onFallback || (() => {});
    this.q = []; this.running = false; this.gen = 0; this.speaking = false; this.lastEnd = 0;
    this.enabled = true; this.rate = 1.05; this.voices = [];
    this.persona = { pitch: 1, rate: 1, voice: '', gender: '', eleven: '' };
    this.elevenKey = ''; this.elevenVoices = []; this.elevenModel = 'eleven_flash_v2_5';
    this._audio = null; this._abort = null; this._objectUrl = '';
    const load = () => { try { this.voices = speechSynthesis.getVoices() || []; } catch { this.voices = []; } };
    if (typeof speechSynthesis !== 'undefined') { load(); speechSynthesis.addEventListener('voiceschanged', load); }
  }
  setPersona(p) { this.persona = Object.assign({ pitch: 1, rate: 1, voice: '', gender: '', eleven: '' }, p || {}); }
  setElevenKey(k) { this.elevenKey = (k || '').trim(); }
  get busy() { return this.running || this.q.length > 0 || this.speaking; }
  enqueue(item) { this.q.push(item); if (!this.running) this._run(); }
  cancel() {
    this.gen++; this.q = [];
    try { speechSynthesis.cancel(); } catch {}
    try { this._abort && this._abort.abort(); } catch {}
    this._abort = null;
    this._stopAudio();
    this.speaking = false; this.onSay('');
  }
  _stopAudio() {
    if (this._audio) { try { this._audio.pause(); this._audio.removeAttribute('src'); this._audio.load(); } catch {} this._audio = null; }
    if (this._objectUrl) { try { URL.revokeObjectURL(this._objectUrl); } catch {} this._objectUrl = ''; }
  }
  pickVoice() {
    const name = this.persona.voice; const v = this.voices;
    if (name) { const f = v.find((x) => x.voiceURI === name || x.name === name); if (f) return f; }
    return pickNaturalVoice(v, this.persona.gender);
  }
  async _run() {
    this.running = true; const g = this.gen;
    while (this.q.length && g === this.gen) {
      const it = this.q.shift();
      if (it.type === 'act') { this.onAct(it.name); continue; } // fire at the sentence boundary, then speak
      this.onSay(it.text);
      const t = cleanForTTS(it.text);
      if (!t) continue;
      if (!this.enabled) { await sleep(Math.min(3500, 250 + t.length * 55)); continue; }
      let spoken = false;
      if (this.elevenKey && (this.persona.eleven || ELEVEN_PREMADE[0].id)) {
        try { await this._speakEleven(t, g); spoken = true; }
        catch (e) {
          if (e && e.name === 'AbortError') break;
          console.warn('ElevenLabs failed, falling back to browser TTS', e);
          try { this.onFallback(e); } catch {}
        }
      }
      if (!spoken && g === this.gen) {
        if (typeof speechSynthesis !== 'undefined') await this._speak(t, g);
        else await sleep(Math.min(3500, 250 + t.length * 55));
      }
    }
    if (g === this.gen) { this.running = false; this.onSay(''); this.lastEnd = performance.now(); this.onIdle(); }
    else this.running = false;
    if (g !== this.gen && this.q.length) this._run();
  }
  _speak(text, g) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pickVoice(); if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = Math.min(2, Math.max(0.5, this.rate * (this.persona.rate || 1)));
      u.pitch = Math.min(2, Math.max(0, this.persona.pitch || 1));
      let done = false;
      const fin = () => { if (done) return; done = true; clearTimeout(tm); this.speaking = false; this.lastEnd = performance.now(); resolve(); };
      const tm = setTimeout(fin, 1500 + text.length * 120 / Math.max(0.5, u.rate));
      u.onstart = () => { this.speaking = true; };
      u.onend = fin; u.onerror = fin;
      if (g !== this.gen) return fin();
      try { speechSynthesis.speak(u); } catch { fin(); }
    });
  }
  async _speakEleven(text, g) {
    const voiceId = encodeURIComponent(this.persona.eleven || ELEVEN_PREMADE[0].id);
    const speed = Math.min(1.2, Math.max(0.7, this.rate * (this.persona.rate || 1)));
    const models = [this.elevenModel, 'eleven_turbo_v2_5', 'eleven_multilingual_v2'].filter((m, i, a) => a.indexOf(m) === i);
    let lastErr = null, res = null;
    for (const model of models) {
      if (g !== this.gen) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      const ctrl = new AbortController(); this._abort = ctrl;
      try {
        const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream?output_format=mp3_44100_128`, {
          method: 'POST',
          headers: { 'xi-api-key': this.elevenKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          signal: ctrl.signal,
          body: JSON.stringify({
            text, model_id: model,
            voice_settings: { stability: 0.42, similarity_boost: 0.75, style: 0.3, use_speaker_boost: true, speed },
          }),
        });
        if (r.ok && r.body) { res = r; this.elevenModel = model; break; }
        const msg = await r.text().catch(() => '');
        lastErr = new Error(`ElevenLabs ${r.status}: ${msg.slice(0, 160)}`);
        if (r.status === 401 || r.status === 403) break; // bad key — don't retry models
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        lastErr = e;
      }
    }
    if (!res) throw lastErr || new Error('ElevenLabs request failed');
    this.speaking = true;
    try { await this._playStream(res, text, speed, g); }
    finally { this.speaking = false; this.lastEnd = performance.now(); this._abort = null; }
  }
  async _playStream(res, text, speed, g) {
    this._stopAudio();
    const timeoutMs = 2000 + text.length * 90 / Math.max(0.7, speed);
    const chunks = [];
    const reader = res.body && res.body.getReader ? res.body.getReader() : null;
    const concat = () => {
      const n = chunks.reduce((a, c) => a + c.byteLength, 0);
      const out = new Uint8Array(n); let o = 0;
      for (const c of chunks) { out.set(c, o); o += c.byteLength; }
      return out.buffer;
    };
    const playBuf = async (buf) => {
      if (!buf || !buf.byteLength) throw new Error('ElevenLabs returned empty audio');
      const audio = this._audio = new Audio(); audio.setAttribute('playsinline', '');
      const url = this._objectUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
      audio.src = url;
      if (g !== this.gen) return;
      await audio.play();
      await this._waitAudio(audio, timeoutMs, g);
    };
    if (!reader) return playBuf(await res.arrayBuffer());
    const canMse = typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported && MediaSource.isTypeSupported('audio/mpeg');
    if (canMse) {
      try { await this._playMse(reader, chunks, timeoutMs, g); return; }
      catch (e) {
        if (e && e.name === 'AbortError') throw e;
        console.warn('MSE playback failed, buffering', e);
        this._stopAudio();
        try { for (;;) { const { value, done } = await reader.read(); if (done) break; if (value && value.byteLength) chunks.push(value); } } catch {}
        return playBuf(concat());
      }
    }
    for (;;) { const { value, done } = await reader.read(); if (done) break; if (value && value.byteLength) chunks.push(value); }
    return playBuf(concat());
  }
  async _playMse(reader, chunks, timeoutMs, g) {
    const audio = this._audio = new Audio(); audio.setAttribute('playsinline', '');
    const ms = new MediaSource();
    const url = this._objectUrl = URL.createObjectURL(ms);
    audio.src = url;
    await new Promise((resolve, reject) => {
      const fail = (e) => reject(e instanceof Error ? e : new Error('MSE'));
      ms.addEventListener('sourceopen', async () => {
        let sb;
        try { sb = ms.addSourceBuffer('audio/mpeg'); } catch (e) { return fail(e); }
        const waitUpdate = () => sb.updating ? new Promise((r) => sb.addEventListener('updateend', r, { once: true })) : Promise.resolve();
        try {
          let started = false;
          for (;;) {
            const { value, done } = await reader.read();
            if (g !== this.gen) { try { reader.cancel(); } catch {} throw Object.assign(new Error('aborted'), { name: 'AbortError' }); }
            if (done) break;
            if (!value || !value.byteLength) continue;
            chunks.push(value);
            await waitUpdate();
            sb.appendBuffer(value);
            if (!started) { started = true; audio.play().catch(() => {}); }
          }
          await waitUpdate();
          if (ms.readyState === 'open') ms.endOfStream();
          if (audio.paused) await audio.play();
          await this._waitAudio(audio, timeoutMs, g);
          resolve();
        } catch (e) { fail(e); }
      }, { once: true });
    });
  }
    _waitAudio(audio, timeoutMs, g) {
    return new Promise((resolve) => {
      let done = false;
      const fin = () => { if (done) return; done = true; clearTimeout(tm); audio.onended = audio.onerror = null; resolve(); };
      const tm = setTimeout(fin, timeoutMs);
      audio.onended = fin;
      audio.onerror = fin;
      if (g !== this.gen) { try { audio.pause(); } catch {} fin(); }
    });
  }
  async listElevenVoices() {
    if (!this.elevenKey) return ELEVEN_PREMADE.map((v) => ({ ...v, premade: true }));
    const r = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': this.elevenKey } });
    if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 160)}`);
    const j = await r.json();
    const list = (j.voices || []).map((v) => ({
      id: v.voice_id, name: v.name, gender: (v.labels && (v.labels.gender || v.labels.sex)) || voiceGender({ name: v.name }),
      note: v.category || '', premade: v.category === 'premade',
    }));
    this.elevenVoices = list.length ? list : ELEVEN_PREMADE;
    return this.elevenVoices;
  }
}

export class Listener {
  constructor({ onFinal, onInterim, onState, canListen }) {
    const SR = (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null;
    this.ok = !!SR; this.want = false; this.cb = { onFinal, onInterim, onState, canListen: canListen || (() => true) }; this.lang = 'en-US';
    if (!SR) return;
    const r = this.r = new SR(); r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      if (!this.cb.canListen()) return;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]; const t = res[0].transcript;
        if (res.isFinal) { const s = t.trim(); if (s) this.cb.onFinal(s); } else interim += t;
      }
      this.cb.onInterim(interim);
    };
    r.onstart = () => this.cb.onState(true);
    r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.want = false; this.cb.onState(false, 'Mic blocked — allow the microphone in the address bar.'); } };
    r.onend = () => { this.cb.onState(false); if (this.want) setTimeout(() => { try { r.start(); } catch {} }, 250); };
  }
  start() { if (!this.ok) return false; this.want = true; this.r.lang = this.lang; try { this.r.start(); } catch {} return true; }
  stop() { this.want = false; try { this.r.stop(); } catch {} }
}
