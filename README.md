# tactical-anime-motion

Cross-platform (Windows / macOS / Linux) anti-slop **9:16 TikTok motion graphics engine** for *Arknights*, *Fate/Grand Order*, and anime editorial breakdowns. Built on **HyperFrames**, **Three.js**, **Sculta 3D**, and **voice-synced captions**.

Created by **@Giornalo Cavallo**.

---

## 3-Step Quickstart

```bash
git clone https://github.com/giornalo-cavallo/tactical-anime-motion.git
cd tactical-anime-motion
npm install
npm run doctor
npm run demo
```

1. **`npm install`** — Installs local `three`, `gsap`, `ajv`, `hyperframes`, and `sculta-3d`.
2. **`npm run doctor`** — Verifies Node 22+, FFmpeg, Python 3.10+, HyperFrames CLI, Sculta 3D, and `.env` (printing OS-specific fixes if anything is missing).
3. **`npm run demo`** — Generates an offline 5-second test brief, procedural prop, test voice audio, runs full QA + contact sheet (`project/preview-sheet.png`), and renders `renders/demo-draft.mp4`.

---

## Themes & Formats

### Themes (`engine/themes.json`)
| Theme | Palette | Aesthetic |
| :--- | :--- | :--- |
| `arknights` | Graphite `#111317` / Paper `#ECEEF1` / Hazard Yellow `#FFD84A` | Rhodes Island tactical dossier, blueprint grid, chamfered monoliths |
| `fgo` | Obsidian `#0B0E14` / Parchment `#E8E6DF` / Arcane Gold `#D4AF37` | Chaldea Saint Graph frame, serif display typography, metallic gold accents |
| `anime` | Matte Charcoal `#0F1115` / Off-White `#F5F5F2` / Customizable accent | Editorial frame breakdown with `custom_accent_hex` support |

### Formats (`schemas/brief.schema.json`)
- **`dossier`** — Operator / Servant profile breakdown with tactical stat readouts per beat.
- **`versus`** — Head-to-head kit or matchup comparison with crisp side-by-side stat bars.
- **`brief`** — Tight 3–6 beat lore, banner, or mechanics summary.

### Reusable Sculta 3D Props (`props/`)
- `originium-prism` — Faceted hexagonal Originium-inspired crystal prism
- `saint-graph-frame` — Layered chamfered Saint Graph frame
- `tactical-monolith` — Slotted Rhodes-style tactical slab
- `summoning-ring` — Precision concentric summoning torus with alignment notches
- `custom` — Load your own `.glb` via `custom_glb_path`

---

## Pipeline Commands

| Command | What It Does |
| :--- | :--- |
| `npm run doctor` | Environment health check with Windows/macOS/Linux install fixes |
| `npm run prep` | Validates `character_png`, resizes >1920px height, checks alpha & computes head-safe bounding box |
| `npm run voice` | Applies `assets/glossary.json`, synthesizes TTS, normalizes to `-14 LUFS`, trims silence `<= 0.35s`, writes `project/media/timings.json` |
| `npm run props` | Compiles the selected `.sculta` prop via `sculta-3d eval --strict` into `project/media/prop.glb` + `project/media/prop.svg` |
| `npm run qa` | Schema validation, banned-pattern engine lint, `hyperframes lint` + `hyperframes check --json`, audio duration check (`1s–60s`), and 4-frame safe-zone `project/preview-sheet.png` |
| `npm run preview` | Opens the live HyperFrames preview studio |
| `npm run draft` | Fast draft MP4 render (`--quality draft`) into `renders/` |
| `npm run render` | Production delivery MP4 render (`--quality delivery`) into `renders/` |

---

## TTS Provider Setup

Copy `.env.example` to `.env`:

- **`kokoro` (Default — Offline, Zero API Keys):** Uses local Kokoro-82M (`pip install kokoro soundfile` or `npx hyperframes tts`).
- **`chirp3` (Google Cloud Chirp 3: HD):** Set `TTS_PROVIDER=chirp3` and `GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json` (`pip install google-cloud-texttospeech`).
- **`gemini-lite` (`gemini-3.8-flash-lite-tts`):** Set `TTS_PROVIDER=gemini-lite` and `GEMINI_API_KEY=...`.
- **`gemini` (`gemini-2.5-flash-preview-tts`):** Set `TTS_PROVIDER=gemini` and `GEMINI_API_KEY=...`.

Pronunciation overrides for *Arknights* and *FGO* terms (e.g., `Wiš'adel`, `Kal'tsit`, `Chaldea`, `Originium`) live in [`assets/glossary.json`](assets/glossary.json).

---

## Antigravity Usage Guide

This repository ships with a strict zero-guesswork Antigravity skill at [`skills/tactical-motion/SKILL.md`](skills/tactical-motion/SKILL.md).

1. Tell Antigravity what video you want (e.g., *"Make an Arknights dossier on Wiš'adel using `project/media/wisadel.png`"*).
2. **Gate 1:** The agent proposes a 3–6 beat shot list and **stops** until you reply `approve`.
3. **Asset Build & Gate 2:** The agent writes `project/brief.json` (never touching `engine/`, `scripts/`, `props/`, or `schemas/`), runs `prep`, `props`, `voice`, and `qa`, shows you `project/preview-sheet.png` with the red TikTok safe-zone overlay, and **stops** for your final approval.
4. **Render:** Once approved, the agent runs `npm run draft` or `npm run render`.

---

## License

MIT — see [`LICENSE`](LICENSE). Zero copyrighted game assets are included; see [`CREDITS.md`](CREDITS.md).
