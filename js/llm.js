// Pollinations text API (OpenAI-compatible, no key) with streaming + inline action-tag parsing.
import { ACTIONS } from './characters.js';
// Pollinations rejects browser calls from http://localhost (anti-abuse), so when running locally
// via serve.py / serve.mjs we go through its tiny same-origin proxy instead.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export const ENDPOINT = LOCAL ? '/proxy/openai' : 'https://text.pollinations.ai/openai';
export const MODELS_URL = LOCAL ? '/proxy/models' : 'https://text.pollinations.ai/models';

export async function listModels() {
  try {
    const r = await fetch(MODELS_URL); const j = await r.json();
    const names = j.filter((m) => !m.paid_only && (!m.output_modalities || m.output_modalities.includes('text')) && !/audio/.test(m.name)).map((m) => m.name);
    return names.length ? names : ['openai-fast'];
  } catch { return ['openai-fast']; }
}

export async function streamChat({ model, messages, signal, onDelta, temperature = 1.0, max_tokens = 200 }) {
  const r = await fetch(ENDPOINT, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ model, messages, stream: true, temperature, max_tokens, private: true }),
  });
  if (!r.ok) throw new Error(`Pollinations ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const ct = r.headers.get('content-type') || '';
  if (!ct.includes('event-stream') || !r.body) { // non-streaming fallback
    const j = await r.json(); const t = j.choices?.[0]?.message?.content || ''; onDelta(t); return t;
  }
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '', full = '';
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim(); if (data === '[DONE]') return full;
      try {
        const j = JSON.parse(data); if (j.error) throw new Error(j.error.message || 'stream error');
        const d = j.choices?.[0]?.delta?.content; if (d) { full += d; onDelta(d); }
      } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
    }
  }
  return full;
}

// Splits a streaming reply into ordered {say} and {act} items as soon as they're complete.
export class TagStream {
  constructor(emit) { this.emit = emit; this.buf = ''; this.n = 0; }
  push(t) { this.buf += t; this._drain(false); }
  end() { this._drain(true); }
  _say(text) {
    const t = text.replace(/\s+/g, ' ').trim();
    if (/[\p{L}\p{N}]/u.test(t)) { this.n++; this.emit({ type: 'say', text: t }); }
  }
  _drain(final) {
    for (;;) {
      const lb = this.buf.indexOf('['); const rb = lb >= 0 ? this.buf.indexOf(']', lb) : -1;
      if (lb >= 0 && rb > lb) {
        this._say(this.buf.slice(0, lb));
        const name = this.buf.slice(lb + 1, rb).trim().toLowerCase();
        if (ACTIONS.includes(name)) this.emit({ type: 'act', name });
        this.buf = this.buf.slice(rb + 1); continue;
      }
      const limit = lb >= 0 ? lb : this.buf.length;
      const text = this.buf.slice(0, limit);
      let m = text.match(/^[\s\S]*?[.!?…]+["'”’)]*\s+/);
      if (!m && this.n === 0) m = text.match(/^[^,;:—–]{14,}?[,;:—–]\s+/); // get the first clause out fast
      if (m) { this._say(m[0]); this.buf = this.buf.slice(m[0].length); continue; }
      break;
    }
    if (final) { this._say(this.buf.replace(/\[[^\]]*$/, '')); this.buf = ''; }
  }
}

export function stripTags(s) { return s.replace(/\[(\w+)\]/g, (m, n) => (ACTIONS.includes(n.toLowerCase()) ? '' : m)).replace(/\s+/g, ' ').trim(); }
