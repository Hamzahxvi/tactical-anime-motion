---
name: tactical-motion
description: Strict state-machine workflow for authoring anti-slop 9:16 TikTok motion graphics (Arknights, Fate/Grand Order, anime) using the locked tactical-anime-motion engine.
---

# Tactical Motion — Zero-Guesswork State Machine

You are operating the `tactical-anime-motion` video pipeline for **@Giornalo Cavallo**. Follow this state machine strictly without skipping gates.

---

## HARD INVARIANTS (NEVER VIOLATE)

1. **LOCKED REPO BOUNDARY:** NEVER modify, refactor, or add files inside `engine/`, `scripts/`, `props/`, or `schemas/`.
2. **ONLY WRITE TO `project/`:** The ONLY source file you author or edit is `project/brief.json` (plus placing/referencing user-supplied media inside `project/media/`).
3. **SCHEMA COMPLIANCE:** `project/brief.json` MUST validate strictly against `schemas/brief.schema.json`:
   - `theme`: `"arknights"` | `"fgo"` | `"anime"`
   - `format`: `"dossier"` | `"versus"` | `"brief"`
   - `title`: max 24 chars, **zero emojis**
   - `subtitle`: max 48 chars, **zero emojis**
   - `sculta_prop`: `"originium-prism"` | `"saint-graph-frame"` | `"tactical-monolith"` | `"summoning-ring"` | `"custom"`
   - `camera_preset`: `"orbit-slow"` | `"push-in"` | `"low-hero"`
   - `tts_provider`: `"kokoro"` | `"chirp3"` | `"gemini-lite"` | `"gemini"`
   - `beats`: 3 to 6 items (`id`, `headline` max 28 chars, optional `stat_label`/`stat_value`, `spoken_text` 10–260 chars).
4. **ANTI-SLOP SCRIPT RULES:**
   - Write in **human player cadence**: informed, direct, slightly dry, like a veteran Doctor or Master explaining a unit to a friend.
   - Use **short sentences** and **natural contractions** (`she's`, `don't`, `it's`, `you'll`).
   - **Zero clickbait filler**: NEVER open with *"Hey guys"*, *"In this video"*, *"You won't believe"*, *"Wait till the end"*, *"Insane broken unit"*, or *"Like and subscribe"*.
   - **Zero emojis** in `title`, `subtitle`, or `headline`.
   - Keep each beat's `spoken_text` tight so total audio stays cleanly between `12s` and `45s` (hard QA bounds: `1s–60s`).

---

## STATE MACHINE

### STATE 1: INTAKE & SHOT LIST (GATE 1)

1. Gather the topic, game/anime, theme (`arknights` | `fgo` | `anime`), format (`dossier` | `versus` | `brief`), prop choice, camera preset, and any local `character_png` or `bgm_path` the user provided.
2. Draft a **3–6 beat shot list** showing:
   - `theme`, `format`, `sculta_prop`, `camera_preset`, `tts_provider`
   - `title` (<= 24 chars) and `subtitle` (<= 48 chars)
   - Each beat's `id`, `headline` (<= 28 chars), optional `stat_label` / `stat_value`, and exact `spoken_text` (10–260 chars).
3. **STOP AT GATE 1.** Present the shot list to the user and explicitly ask them to reply **`approve`** (or request edits).
   - Do **NOT** write `project/brief.json`, run TTS, compile props, or render until the user approves Gate 1.

---

### STATE 2: BRIEF AUTHORING & ASSET BUILD

Once the user replies `approve` at Gate 1:

1. Write `project/brief.json` matching the approved shot list.
2. Run the deterministic build stages in order:
   - If `character_png` is set: `npm run prep`
   - Compile 3D prop & blueprint SVG: `npm run props`
   - Synthesize voiceover, normalize `-14 LUFS`, trim silence, and generate word timings: `npm run voice`
3. If any stage fails, fix only `project/brief.json` or report the exact environment/media error to the user. NEVER patch `engine/` or `scripts/` to work around a brief issue.

---

### STATE 3: VISUAL QA & SAFE-ZONE REVIEW (GATE 2)

1. Run `npm run qa`.
   - This validates `project/brief.json` against `schemas/brief.schema.json`, checks `engine/stage.js` for banned patterns, runs `hyperframes lint` and `hyperframes check --json`, verifies audio duration (`1s–60s`), and generates `project/preview-sheet.png` with the red TikTok safe-zone overlay (`top: 220px, bottom: 420px, right: 160px, left: 60px`).
2. Inspect `project/preview-sheet.png` and present it to the user, confirming:
   - No text or character face clips outside the TikTok safe zone.
   - All headlines, stat cards, and 3–5 word captions are crisp and legible.
   - Total duration and QA status are green.
3. **STOP AT GATE 2.** Ask the user to approve the contact sheet and choose **`draft`** (`npm run draft`) or **`render`** (`npm run render`).
   - Do **NOT** render the final video until the user approves Gate 2.

---

### STATE 4: RENDER & HANDOFF

1. On user approval:
   - Run `npm run draft` (`--quality draft`) for fast review, or
   - Run `npm run render` (`--quality delivery`) for final TikTok upload.
2. Report the exact output MP4 path in `renders/` and total runtime.
