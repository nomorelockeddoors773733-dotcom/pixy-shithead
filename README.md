# 📷 PIXY·CHAT — your webcam has opinions

Desktop-Chrome web app for the **EMEET PIXY** AI PTZ webcam (nicknamed "Shithead"). A SillyTavern-style character
talks fast & funny (Pollinations AI, free, no key) and **physically moves the camera gimbal** as body language
(Chrome's Camera PTZ API): nod, shake, zoom on punchlines, look away when annoyed, stare, wiggle, search…
Meanwhile MediaPipe Face Landmarker watches *you*: nod/shake at the camera = yes/no, leave the frame = it complains,
and when idle the camera follows your face.

## Use
1. Open the site in **Chrome/Edge** on the PC the PIXY is plugged into. Click **Wake Pixy up**.
2. Allow **camera** *and* **"Control camera pan, tilt, zoom"**. Close EMEET Studio / Zoom / anything else using the cam.
3. Talk (🎙️ Listen = hands-free) or type. Nod at the camera = send / yes. Shake = delete draft / no. Hold a head tilt = next character.
   Voices auto-prefer Microsoft *Online (Natural)* (best on Edge for Windows), then Google; espeak is avoided. Optional ElevenLabs key in Settings (stored only in this browser) for a realistic human voice.
4. **PTZ tab** has sliders, test buttons for every move, and *Auto-calibrate follow* (fixes follow direction/strength).

Run locally instead: `python3 serve.py` (or `node serve.mjs`) → http://localhost:8765 (proxies Pollinations, which blocks bare localhost).

Action tags the AI writes inline: `[nod] [shake] [zoom] [lookaway] [stare] [wiggle] [tilt] [search] [laugh]`.
Character cards: built-ins, edit/create, import SillyTavern/TavernAI `.png` (embedded `chara`) or `.json`, export V2 JSON. Stored in localStorage.
