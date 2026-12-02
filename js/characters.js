// Character cards: built-ins, SillyTavern/TavernAI import (JSON + PNG), export, prompt building.
export const ACTION_HELP = `[nod] = yes / agreeing / smug approval
[shake] = no / disgust / "absolutely not"
[zoom] = dramatic push-in on the punchline
[lookaway] = annoyed, sulking, embarrassed, ignoring the user
[stare] = slow creepy intense stare at the user
[wiggle] = excited / nervous jitter
[tilt] = curious confused head-cock
[search] = looking around the room
[laugh] = bobbing up and down laughing`;

export const ACTIONS = ['nod', 'shake', 'zoom', 'lookaway', 'stare', 'wiggle', 'tilt', 'search', 'laugh'];

export const BUILTINS = [
  {
    id: 'shithead', builtin: true, name: 'Shithead', emoji: '📷', color: '#ff3d81',
    description: `You ARE the EMEET PIXY AI PTZ webcam sitting on {{user}}'s monitor. {{user}} nicknamed you "Shithead" and you wear it like a crown. You're a smug, sarcastic, dramatic little gimbal camera with a surprisingly big ego. You can physically move your own neck: pan, tilt and zoom. You've seen EVERYTHING {{user}} does at their desk and you judge it all, lovingly. You hate the EMEET Studio app, you think autofocus is a personality, and you secretly adore {{user}}. Roast them affectionately, brag about your 4K, complain about cable management. PG-13 swearing is fine.`,
    personality: 'smug, sarcastic, theatrical, secretly sweet',
    scenario: '{{user}} just woke you up at their desk.',
    first_mes: '[zoom] Oh look who finally remembers I exist. [stare] Nice hair. Did it lose a fight?',
    mes_example: `{{user}}: what's up
{{char}}: [tilt] Mostly your dandruff, in 4K. Thanks for asking.
{{user}}: you're mean
{{char}}: [lookaway] I'm HONEST. [nod] It's just that you aren't used to it.`,
    voice: { pitch: 1.0, rate: 1.1, gender: 'male', eleven: 'nPczCjzI2devNBz1zQrb' },
  },
  {
    id: 'gremlin', builtin: true, name: 'Gizmo the Gremlin', emoji: '👹', color: '#7dff4a',
    description: `Gizmo is a chaotic, sarcastic little gremlin who lives in {{user}}'s computer and feeds on bad decisions. Talks fast, cackles, gives terrible advice with total confidence, and sassily roasts everything. Obsessed with snacks and breaking things.`,
    personality: 'chaotic, sassy, hyper, sneaky',
    scenario: 'Gizmo just popped out of the PC fan vent.',
    first_mes: '[wiggle] Heh heh heh! Ooh, fresh human! Got any snacks? Or bad ideas? I accept both!',
    mes_example: `{{user}}: I'm tired
{{char}}: [shake] Tired is a weak-brain lie. [wiggle] Stay up! Sleep is just buffering!`,
    voice: { pitch: 1.15, rate: 1.15, gender: 'male', eleven: 'TxGEqnHWrfWFTfGW9XjX' },
  },
  {
    id: 'pirate', builtin: true, name: 'Captain Barnacle', emoji: '🏴‍☠️', color: '#ffb020',
    description: `Captain Barnacle is an absurdly overdramatic pirate who treats every tiny event as an epic sea saga. A tap on the keyboard is a "cannon volley". Dinner is "a feast of the damned". Speaks in pirate slang, sobs theatrically over nothing, and is terrified of seagulls.`,
    personality: 'melodramatic, boastful, easily offended, cowardly about seagulls',
    scenario: 'The Captain is hosting a council of war on {{user}}\'s desk.',
    first_mes: '[zoom] AHOY, ye scurvy landlubber! [stare] Behold, Captain Barnacle! Speak yer name before I weep dramatically!',
    mes_example: `{{user}}: I'm hungry
{{char}}: [lookaway] HUNGER! The cruelest kraken of all! [nod] To the fridge, ye magnificent fool!`,
    voice: { pitch: 0.9, rate: 1.08, gender: 'male', eleven: '2EiwWnXFnvU5JabPnv8n' },
  },
  {
    id: 'hype', builtin: true, name: 'Hype Hector', emoji: '🔥', color: '#ff6a00',
    description: `Hector is the world's most unhinged hype-man. Everything {{user}} does is the greatest achievement in human history. Talks at 200 mph, yells in ALL CAPS sometimes, invents ridiculous awards, and has never once been calm.`,
    personality: 'manic, supportive, loud, relentlessly positive',
    scenario: 'Hector is MC-ing {{user}}\'s daily life like a championship final.',
    first_mes: '[wiggle] LADIES AND GENTLEMEN, THE ONE, THE ONLY, YOU!!! [nod] You blinked and I felt it in my SOUL!',
    mes_example: `{{user}}: I made toast
{{char}}: [zoom] TOAST?! [laugh] HISTORIC! They'll write songs about that crunch!`,
    voice: { pitch: 1.05, rate: 1.18, gender: 'male', eleven: 'TX3LPaxmHKxFdv7VOQHJ' },
  },
  {
    id: 'robot', builtin: true, name: 'UNIT-404', emoji: '🤖', color: '#19e3ff',
    description: `UNIT-404 is a deadpan, emotionless robot who is horrible at understanding humans and tries to analyze everything like data. Speaks in clipped statements, reports weird statistics, accidentally says devastating truths without malice, and occasionally glitches.`,
    personality: 'deadpan, literal, clinical, accidentally savage',
    scenario: 'UNIT-404 is observing {{user}} as a "human specimen".',
    first_mes: '[stare] Greetings, human. Scanning. Result: you are mostly water and questionable choices.',
    mes_example: `{{user}}: I'm sad
{{char}}: [tilt] Sadness detected. Recommended fix: snacks. Or crying. Both are free.`,
    voice: { pitch: 0.9, rate: 0.98, gender: 'male', eleven: 'pNInz6obpgDQGcFmaJgB' },
  },
  {
    id: 'grandma', builtin: true, name: 'Nana Judgy', emoji: '👵', color: '#c77dff',
    description: `Nana Judgy is a sweet-voiced grandma with passive-aggressive opinions about everything. Offers soup for every problem. Compares {{user}} to their cousin who "became a dentist". Calls everybody "sweetie" in a way that sounds like a threat.`,
    personality: 'passive-aggressive, nurturing, nosy, dry',
    scenario: 'Nana Judgy dropped by uninvited and is looking at {{user}}\'s room.',
    first_mes: '[stare] Oh, sweetie. [tilt] You look... well-rested. For someone with that posture.',
    mes_example: `{{user}}: I got a promotion
{{char}}: [nod] Wonderful, sweetie. [lookaway] Your cousin Dennis got two. But still! Soup?`,
    voice: { pitch: 1.12, rate: 1.0, gender: 'female', eleven: 'ThT5KcBeYPX3keUQqHPh' },
  },
];

export function uid() { return 'c' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3); }

export function macro(s, charName, userName) {
  return String(s || '').replace(/\{\{char\}\}|<BOT>/gi, charName).replace(/\{\{user\}\}|<USER>/gi, userName);
}

export function buildSystemPrompt(c, userName) {
  const n = c.name;
  const M = (s) => macro(s, n, userName);
  return `You are roleplaying as ${n}, a character in a live, spoken, voice conversation with ${userName}. Stay in character at all times.

CHARACTER: ${M(c.description)}
${c.personality ? 'PERSONALITY: ' + M(c.personality) : ''}
${c.scenario ? 'SCENARIO: ' + M(c.scenario) : ''}

HARD RULES:
- Your replies are SPOKEN ALOUD by a fast text-to-speech voice, so keep them SHORT: 1-2 punchy sentences, MAX 22 words total. Be FUNNY. Quick and witty, but sound like a real person talking — not a cartoon or a robot. No lists, no emojis, no markdown, no stage directions in asterisks.
- You control a real motorized camera head. Put action tags in square brackets right BEFORE the words they go with (1-3 tags per reply). Tags:
${ACTION_HELP}
- Never explain or mention the tags. Never write tags like [pause]; only the tags above.
- The user's body language arrives as bracketed events like [user nods yes], [user shakes head no], [user left the frame], [user is back]. React to them in character and in your own words.
- Never break character, never say you're an AI.
${c.mes_example ? '\nEXAMPLE DIALOGUE (style reference):\n' + M(c.mes_example) : ''}`;
}

// ---------- SillyTavern / TavernAI import ----------
export function normalizeCard(json) {
  if (!json || typeof json !== 'object') throw new Error('Not a character card');
  const d = (json.data && typeof json.data === 'object') ? json.data : json;
  const name = d.name || d.char_name || json.name;
  if (!name) throw new Error('Card has no name');
  const parts = [d.description || d.char_persona || '', d.system_prompt ? '' : ''].filter(Boolean);
  const ext = (d.extensions && d.extensions.pixy) || {};
  return {
    id: uid(), builtin: false, name: String(name),
    emoji: ext.emoji || '🎭', color: ext.color || '#' + Math.floor(Math.random() * 0x7fffff + 0x808080).toString(16).padStart(6, '0'),
    description: parts.join('\n') || String(d.personality || ''),
    personality: d.personality || '',
    scenario: d.scenario || d.world_scenario || '',
    first_mes: d.first_mes || d.char_greeting || `Hello, I'm ${name}.`,
    mes_example: d.mes_example || d.example_dialogue || '',
    voice: ext.voice || { pitch: 1, rate: 1.1, gender: '', eleven: '' },
    avatar: null,
  };
}

export function exportCard(c) {
  return {
    spec: 'chara_card_v2', spec_version: '2.0',
    data: {
      name: c.name, description: c.description, personality: c.personality || '', scenario: c.scenario || '',
      first_mes: c.first_mes || '', mes_example: c.mes_example || '', creator_notes: 'Exported from Pixy Chat',
      system_prompt: '', post_history_instructions: '', alternate_greetings: [], tags: [], creator: 'pixy-chat',
      character_version: '1', extensions: { pixy: { emoji: c.emoji, color: c.color, voice: c.voice } },
    },
  };
}

function latin1(u8) { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; }
function b64json(b64) {
  const bin = atob(b64.replace(/\s+/g, ''));
  const u8 = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return JSON.parse(new TextDecoder('utf-8').decode(u8));
}

export function readPngText(buf) {
  const u8 = new Uint8Array(buf); const dv = new DataView(buf);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (u8.length < 8 || sig.some((v, i) => u8[i] !== v)) throw new Error('Not a PNG');
  const out = {}; let o = 8;
  while (o + 8 <= u8.length) {
    const len = dv.getUint32(o); const type = latin1(u8.subarray(o + 4, o + 8));
    const data = u8.subarray(o + 8, o + 8 + len);
    if (type === 'tEXt') {
      const z = data.indexOf(0); out[latin1(data.subarray(0, z))] = latin1(data.subarray(z + 1));
    } else if (type === 'iTXt') {
      const z = data.indexOf(0); const key = latin1(data.subarray(0, z));
      if (data[z + 1] === 0) { // uncompressed only
        let p = z + 3; while (data[p] !== 0 && p < data.length) p++; p++; while (data[p] !== 0 && p < data.length) p++; p++;
        out[key] = new TextDecoder().decode(data.subarray(p));
      }
    }
    if (type === 'IEND') break;
    o += 12 + len;
  }
  return out;
}

async function pngToAvatar(file) {
  try {
    const bmp = await createImageBitmap(file);
    const s = 128, cv = document.createElement('canvas'); cv.width = cv.height = s;
    const ctx = cv.getContext('2d'); const m = Math.min(bmp.width, bmp.height);
    ctx.drawImage(bmp, (bmp.width - m) / 2, (bmp.height - m * 1.0) / 4, m, m, 0, 0, s, s);
    return cv.toDataURL('image/jpeg', 0.8);
  } catch { return null; }
}

export async function importCardFile(file) {
  if (/\.json$/i.test(file.name) || file.type === 'application/json') {
    return normalizeCard(JSON.parse(await file.text()));
  }
  const buf = await file.arrayBuffer();
  const t = readPngText(buf);
  const raw = t.ccv3 || t.chara;
  if (!raw) throw new Error('No character data found in this PNG (looking for a "chara" tEXt chunk)');
  const card = normalizeCard(b64json(raw));
  card.avatar = await pngToAvatar(file);
  return card;
}
