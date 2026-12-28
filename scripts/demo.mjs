#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();

const PROJECT_DIR = resolve(ROOT, 'project');
const MEDIA_DIR = resolve(PROJECT_DIR, 'media');
const DEMO_ASSETS_DIR = resolve(ROOT, 'assets', 'demo');
const DEMO_VOICE_WAV = resolve(DEMO_ASSETS_DIR, 'voice.wav');
const DEMO_TIMINGS_JSON = resolve(DEMO_ASSETS_DIR, 'timings.json');
const BRIEF_PATH = resolve(PROJECT_DIR, 'brief.json');
const VOICE_WAV = resolve(MEDIA_DIR, 'voice.wav');
const TIMINGS_PATH = resolve(MEDIA_DIR, 'timings.json');
const CHAR_PNG = resolve(MEDIA_DIR, 'character.png');

function runOrDie(cmd, args, label) {
  console.log(`\n[demo] ${label}...`);
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    console.error(`[demo] Step failed: ${label}`);
    process.exit(res.status ?? 1);
  }
}

mkdirSync(MEDIA_DIR, { recursive: true });

// 1. Write 5-second offline sample brief.json
const sampleBrief = {
  theme: 'arknights',
  format: 'dossier',
  title: 'WISADEL // S3 BRIEF',
  subtitle: 'RHODES ISLAND TACTICAL DEMO',
  sculta_prop: 'originium-prism',
  camera_preset: 'orbit-slow',
  tts_provider: 'kokoro',
  handle: 'HAMZAHXVI',
  character_png: 'project/media/character.png',
  beats: [
    {
      id: 'deploy-frame',
      headline: 'ZERO-SLOP TIMELINE',
      stat_label: 'SAFE ZONE',
      stat_value: '9:16 LOCKED',
      spoken_text: 'Deterministic frames keep every transition sharp.',
    },
    {
      id: 'sculta-stage',
      headline: 'PARAMETRIC 3D PROP',
      stat_label: 'GEOMETRY',
      stat_value: 'WATERTIGHT',
      spoken_text: 'Sculta builds clean geometry without heavy bloat.',
    },
    {
      id: 'voice-lock',
      headline: 'VOICE-SYNCED CAPTIONS',
      stat_label: 'LOUDNESS',
      stat_value: '-14 LUFS',
      spoken_text: 'Captions lock directly to normalized voice timing.',
    },
  ],
};

writeFileSync(BRIEF_PATH, JSON.stringify(sampleBrief, null, 2) + '\n', 'utf8');
console.log(`[demo] Wrote sample brief -> project/brief.json`);

// 2. Generate transparent placeholder tactical silhouette PNG via FFmpeg (zero copyrighted art)
runOrDie(
  'ffmpeg',
  [
    '-y',
    '-loglevel', 'error',
    '-f', 'lavfi',
    '-i', 'color=c=0x00000000:s=720x1280:d=1,format=rgba',
    '-vf',
    "drawbox=x=210:y=160:w=300:h=300:color=0xECEEF1@0.14:t=fill," +
    "drawbox=x=150:y=480:w=420:h=680:color=0x1A1E24@0.82:t=fill," +
    "drawbox=x=150:y=480:w=420:h=680:color=0xFFD84A@0.75:t=4," +
    "drawbox=x=210:y=160:w=300:h=300:color=0xFFD84A@0.75:t=4",
    '-frames:v', '1',
    '-update', '1',
    CHAR_PNG,
  ],
  'Generating transparent placeholder silhouette PNG',
);

// 3. Use pre-baked natural English demo voiceover if present (fallback to 5s synthetic tone)
if (existsSync(DEMO_VOICE_WAV) && existsSync(DEMO_TIMINGS_JSON)) {
  copyFileSync(DEMO_VOICE_WAV, VOICE_WAV);
  copyFileSync(DEMO_TIMINGS_JSON, TIMINGS_PATH);
  const demoTimings = JSON.parse(readFileSync(TIMINGS_PATH, 'utf8'));
  console.log(
    `[demo] Loaded pre-baked Kokoro demo voiceover (${demoTimings.duration}s) -> project/media/voice.wav`,
  );
} else {
  runOrDie(
    'ffmpeg',
    [
      '-y',
      '-loglevel', 'error',
      '-f', 'lavfi',
      '-i', 'sine=frequency=220:sample_rate=24000:duration=5',
      '-af', 'volume=-18dB,afade=t=in:st=0:d=0.15,afade=t=out:st=4.75:d=0.25,loudnorm=I=-14:TP=-1.5:LRA=11',
      '-ar', '24000',
      '-ac', '1',
      '-c:a', 'pcm_s16le',
      VOICE_WAV,
    ],
    'Generating 5-second offline normalized fallback tone',
  );

  const beatDur = 5.0 / sampleBrief.beats.length;
  const words = [];
  const beats = sampleBrief.beats.map((b, idx) => {
    const start = Number((idx * beatDur).toFixed(3));
    const end = Number(((idx + 1) * beatDur).toFixed(3));
    const toks = b.spoken_text.split(/\s+/);
    const step = (end - start) / toks.length;
    toks.forEach((tok, wIdx) => {
      words.push({
        word: tok,
        start: Number((start + wIdx * step).toFixed(3)),
        end: Number((start + (wIdx + 1) * step).toFixed(3)),
      });
    });
    return { id: b.id, start, end, duration: Number((end - start).toFixed(3)) };
  });

  writeFileSync(
    TIMINGS_PATH,
    JSON.stringify(
      {
        provider: 'demo-offline-tone',
        duration: 5.0,
        lufs_target: -14,
        max_silence_sec: 0.35,
        beats,
        words,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
  console.log('[demo] Wrote 5.0s fallback timings -> project/media/timings.json');
}

// 5. Run full pipeline: props -> prep -> qa -> draft render
runOrDie(process.execPath, ['scripts/build_props.mjs'], 'Compiling Sculta 3D prop');
runOrDie(process.execPath, ['scripts/run_python.mjs', 'scripts/prep_media.py'], 'Running character media prep');
runOrDie(process.execPath, ['scripts/qa.mjs'], 'Running QA gate & safe-zone contact sheet');
runOrDie(process.execPath, ['scripts/render.mjs', '--quality', 'draft', '--output', 'renders/demo-draft.mp4'], 'Rendering demo draft MP4');

if (existsSync(resolve(ROOT, 'renders', 'demo-draft.mp4'))) {
  console.log('\n[demo] SUCCESS! Verified end-to-end:');
  console.log('  - Contact sheet: project/preview-sheet.png');
  console.log('  - Draft video:   renders/demo-draft.mp4\n');
}
