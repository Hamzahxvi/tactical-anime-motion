# tactical-anime-motion

An **indie animation studio pipeline** for producing crisp, anti-slop **9:16 TikTok motion graphics** (*Arknights*, *Fate/Grand Order*, and anime editorial dossiers) on **Windows, macOS, and Linux**.

Instead of letting an AI agent improvise fragile HTML/CSS or neon-glow slop on every video, this repository locks the rendering stage, 3D lighting, typography, and TikTok safe-zone geometry—leaving the agent to act strictly as a **Script & Storyboard Writer** behind two human **Director Gates**.

---

## 3-Command Quickstart

```bash
git clone https://github.com/Hamzahxvi/tactical-anime-motion.git
cd tactical-anime-motion
npm install
npm run doctor
npm run demo
```

- **Cross-platform:** Zero `.sh` scripts—all automation runs in Node.js (`.mjs`) and Python 3.10+.
- **`npm run doctor`** verifies Node 22+, FFmpeg, Python 3.10+, HyperFrames CLI, Sculta 3D, and `.env` (printing OS-specific fixes if anything is missing).
- **`npm run demo`** compiles the `originium-prism` 3D prop, loads the pre-baked natural English demo voiceover, runs the full QC + TikTok safe-zone gate, and outputs:
  - `project/preview-sheet.png` — 4-frame contact sheet with the red TikTok safe-zone overlay (`x: 60..890, y: 240..1440`)
  - `renders/demo-draft.mp4` — 1080×1920 15fps fast draft render with normalized `-14 LUFS` voice audio

---

## The Studio Pipeline (6 Departments + 2 Director Gates)

```mermaid
flowchart TD
    D1["1. Script & Storyboard<br/>project/brief.json"] --> G1{"DIRECTOR GATE 1<br/>Approve 3-6 beat shot list"}
    G1 -->|approve| D2["2. Asset & Prop Dept<br/>prep_media.py + Sculta .sculta → .glb / .svg"]
    D2 --> D3["3. Voice & Dialogue Sync<br/>voice.py: glossary → TTS → -14 LUFS → timings.json"]
    D3 --> D4["4. Stage, Lighting & Compositing<br/>Locked engine/: Three.js PBR + RoomEnvironment +<br/>brushed noise + Fresnel rim + hf-seek"]
    D4 --> D5["5. QC & Safe-Zone Desk<br/>qa.mjs: schema, 10-pattern lint, HyperFrames check,<br/>DOM bounds x:60..890 y:240..1440, preview-sheet.png"]
    D5 --> G2{"DIRECTOR GATE 2<br/>Inspect & approve preview-sheet.png"}
    G2 -->|draft / render| D6["6. Screening & Mastering<br/>npm run draft (15fps) → npm run render (30fps, 1080x1920)"]
```

### Department Breakdown
1. **Script & Storyboard (`project/brief.json`)** — Validated against `schemas/brief.schema.json`. Stops at **Director Gate 1** until you approve the 3–6 beat shot list.
2. **Asset & Prop Dept (`npm run prep` + `npm run props`)** — Resizes oversized character cutouts (`<= 1920px`), computes alpha head-safe offsets, and compiles watertight parametric `.sculta` props (`sculta-3d eval --strict`) into `prop.glb` + `prop.svg`.
3. **Voice & Dialogue Sync (`npm run voice`)** — Applies `assets/glossary.json` (*Arknights*/*FGO* phonetics), synthesizes WAV, runs FFmpeg loudness normalization (`-14 LUFS`) + silence trim (`<= 0.35s`), and writes word-level `project/media/timings.json` **after** audio processing so captions never desync.
4. **Stage, Lighting & Compositing (`engine/`)** — Locked 4-layer parallax stage driven by a single paused GSAP timeline (`window.__timelines[""]` + `hf-seek`). Lightweight Three.js PBR (`ACESFilmicToneMapping`, `RoomEnvironment`, seeded Mulberry32 brushed `roughnessMap`/`bumpMap`, smooth-normal Fresnel rim, `FogExp2`, radial contact AO, `shadowMap.enabled = false`, `devicePixelRatio = 1`).
5. **QC & Safe-Zone Desk (`npm run qa`)** — Enforces JSON Schema, 10 banned-code patterns (`requestAnimationFrame`, `Date.now(`, `Math.random(`, `shadowMap.enabled = true`, `EffectComposer`, `Reflector`, `UnrealBloomPass`, `SSAOPass`, `transmission:`, `fonts.googleapis.com`), `hyperframes lint`, `hyperframes check --json`, audio bounds (`1s–60s`), strict DOM bounding-box checks inside `x: 60..890, y: 240..1440`, and builds `project/preview-sheet.png`. Stops at **Director Gate 2**.
6. **Screening & Mastering (`npm run preview` / `npm run draft` / `npm run render`)** — Live studio preview, fast draft MP4 (`--quality draft --fps 15`, 1080×1920), or delivery master (`--quality delivery --fps 30`, 1080×1920).

---

## Who Touches What (Role Split)

| Directory / File | Owner | Editable by AI Agent? | Purpose |
| :--- | :--- | :---: | :--- |
| `project/brief.json` | Script & Storyboard | **YES (only file)** | Storyboard, beats, stats, theme, prop, handle, voice lines |
| `project/media/` | Asset & Voice Depts | Generated / User art | Cutout PNG, compiled `prop.glb`/`prop.svg`, `voice.wav`, `timings.json` |
| `engine/` | Stage & Lighting | **LOCKED** | Deterministic HyperFrames + Three.js PBR renderer & theme tokens |
| `scripts/` | Pipeline & QC | **LOCKED** | Cross-platform automation, TTS, media prep, QA & DOM safe-zone gate |
| `props/` | Prop Dept | **LOCKED** | Watertight parametric Sculta 3D `.sculta` prop scripts |
| `schemas/` | Studio Standards | **LOCKED** | Strict Draft 2020-12 JSON Schema contract (`brief.schema.json`) |
| `skills/tactical-motion/SKILL.md` | Antigravity Director | **LOCKED** | Zero-guesswork state machine enforcing Gate 1 & Gate 2 |

---

## Themes, Formats & Safe Escape Hatches

### Themes (`engine/themes.json`)
| Theme | Core Palette | Visual Direction |
| :--- | :--- | :--- |
| `arknights` | Graphite `#111317` / Paper `#ECEEF1` / Hazard Yellow `#FFD84A` | Rhodes Island tactical dossier, cool gunmetal PBR, blueprint grid |
| `fgo` | Obsidian `#0B0E14` / Parchment `#E8E6DF` / Arcane Gold `#D4AF37` | Chaldea Saint Graph framing, serif display type, metallic gold rim |
| `anime` | Matte Charcoal `#0F1115` / Off-White `#F5F5F2` / Customizable accent | Editorial frame breakdown with custom accent support |

### Formats & Parametric Props
- **Formats:** `dossier` (operator/servant breakdown with stat bar) · `versus` (head-to-head matchup) · `brief` (tight lore/mechanics summary)
- **Props (`props/`):** `originium-prism` · `saint-graph-frame` · `tactical-monolith` · `summoning-ring` · `custom`
- **Safe Power-User Escape Hatches in `project/brief.json`:**
  - `handle` — Optional top-right HUD handle or label (empty/hidden by default for public safety)
  - `custom_accent_hex` — 6-digit hex override (e.g. `#38BDF8`)
  - `custom_glb_path` — Local `.glb` path when `sculta_prop: "custom"`
  - `bgm_path` — Optional local background music track
  - `character_png` — Optional transparent cutout portrait

---

## Voice Department Matrix

Copy `.env.example` to `.env` and select `TTS_PROVIDER`:

| Provider | Cost / Quota | Offline? | `.env` Requirement | Notes |
| :--- | :--- | :---: | :--- | :--- |
| `kokoro` *(default)* | **0 API tokens** (Apache-2.0) | Yes | None (`KOKORO_VOICE=af_heart`) | Local Kokoro-82M via Python `kokoro` or `hyperframes tts` |
| `chirp3` | **0 LLM tokens** (1M free chars/mo on GCP) | No | `GOOGLE_APPLICATION_CREDENTIALS` | Google Cloud Chirp 3: HD (`en-US-Chirp3-HD-Charon`) |
| `gemini-lite` | Low-cost Gemini TTS | No | `GEMINI_API_KEY` | Uses `gemini-3.8-flash-lite-tts` |
| `gemini` | Standard Gemini TTS | No | `GEMINI_API_KEY` | Uses `gemini-2.5-flash-preview-tts` |

Pronunciation overrides for *Arknights* and *FGO* names (`Wiš'adel`, `Kal'tsit`, `Chaldea`, `Originium`, `Młynar`, etc.) live in [`assets/glossary.json`](assets/glossary.json).

---

## Troubleshooting & FAQ

- **Why did `npm run qa` fail a safe-zone check?**
  Every foreground UI box (`.hud-top`, `#beat-card`, `#subtitle`) is audited via `hyperframes snapshot --elements` against TikTok's strict safe zone (`x: 60..890, y: 240..1440`). Keep `title <= 24` chars, `subtitle <= 48` chars, and `headline <= 28` chars.
- **Why does `npm run voice` fail on `chirp3` or `gemini-lite`?**
  Check `.env` for `GOOGLE_APPLICATION_CREDENTIALS` (Chirp 3) or `GEMINI_API_KEY` (Gemini). For zero-key offline synthesis, set `TTS_PROVIDER=kokoro`.
- **Where are my rendered videos?**
  Drafts and masters are written to git-ignored `renders/` (`renders/<slug>-draft.mp4`, `renders/<slug>-delivery.mp4`).

---

## Licensing & Credits

- **Code:** MIT License ([`LICENSE`](LICENSE)).
- **Assets:** Zero copyrighted game art, voice lines, or BGM are shipped in this repository. Demo audio, SIL OFL font placeholders, and CC0 SFX notes are documented in [`CREDITS.md`](CREDITS.md).
