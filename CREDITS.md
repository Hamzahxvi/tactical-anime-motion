# Credits & Asset Licenses

This repository ships **zero copyrighted game assets** (no character art, BGM, logos, or voice lines from *Arknights*, *Fate/Grand Order*, or any anime studio). Users supply their own locally stored character PNGs and optional BGM inside the git-ignored `project/` workspace.

## Bundled / Local Fonts (SIL Open Font License 1.1)

Place local `.woff2` / `.ttf` font files in `assets/fonts/` for offline, deterministic rendering (remote Google Fonts are intentionally disallowed by QA).

| Font Family | Role | License | Upstream Source |
| :--- | :--- | :--- | :--- |
| Space Grotesk | Tactical / Anime display headlines | SIL OFL 1.1 | https://fonts.google.com/specimen/Space+Grotesk |
| JetBrains Mono | Telemetry labels, stats, beat counters | SIL OFL 1.1 | https://www.jetbrains.com/lp/mono/ |
| Inter | Clean caption & body copy | SIL OFL 1.1 | https://rsms.me/inter/ |
| Cinzel | FGO Saint Graph serif headlines | SIL OFL 1.1 | https://fonts.google.com/specimen/Cinzel |

## Micro-SFX (CC0 1.0 Universal)

Place optional royalty-free transition clicks, ticks, or risers in `assets/sfx/`.

| Asset | Usage | License | Source / Notes |
| :--- | :--- | :--- | :--- |
| `ui-tick.wav` | Beat transition marker | CC0 1.0 | User-supplied or procedurally generated |
| `shutter-click.wav` | Dossier card lock-in | CC0 1.0 | User-supplied or procedurally generated |
| `low-pulse.wav` | Intro / outro accent | CC0 1.0 | User-supplied or procedurally generated |

## Core Open-Source Tooling

- **HyperFrames** — Deterministic HTML/CSS/JS video rendering engine
- **Three.js** — Lightweight WebGL PBR rendering
- **Sculta 3D** — Declarative parametric CAD / `.glb` & `.svg` blueprint generator
- **GSAP** — Single deterministic timeline orchestration
- **Kokoro TTS** — Offline local neural text-to-speech
- **FFmpeg** — Loudness normalization (`-14 LUFS`), silence trimming, and encoding
