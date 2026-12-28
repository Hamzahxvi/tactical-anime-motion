#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { runLocalBin } from './lib/exec.mjs';

const ROOT = process.cwd();
const SCHEMA_PATH = resolve(ROOT, 'schemas', 'brief.schema.json');
const BRIEF_PATH = resolve(ROOT, 'project', 'brief.json');
const STAGE_JS_PATH = resolve(ROOT, 'engine', 'stage.js');
const INDEX_HTML_PATH = resolve(ROOT, 'engine', 'index.html');
const ROOT_INDEX_TEMP = resolve(ROOT, 'index.html');
const VOICE_WAV_PATH = resolve(ROOT, 'project', 'media', 'voice.wav');
const TIMINGS_PATH = resolve(ROOT, 'project', 'media', 'timings.json');
const QA_OVERLAY_FLAG = resolve(ROOT, 'project', 'media', 'qa_overlay.json');
const QA_FRAMES_DIR = resolve(ROOT, 'project', '.qa-frames');
const PREVIEW_SHEET = resolve(ROOT, 'project', 'preview-sheet.png');

function fail(msg) {
  console.error(`\n[QA FAIL] ${msg}`);
  process.exit(1);
}

function runCmd(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: 'utf8',
    ...opts,
  });
}

console.log('\ntactical-anime-motion // QA Gate\n');

// 1. Validate brief.json against schemas/brief.schema.json
if (!existsSync(BRIEF_PATH)) {
  fail('project/brief.json does not exist. Run `npm run demo` or create a brief first.');
}
const schema = JSON.parse(readFileSync(SCHEMA_PATH, 'utf8'));
const brief = JSON.parse(readFileSync(BRIEF_PATH, 'utf8'));
const ajv = new Ajv2020({ allErrors: true, unicodeRegExp: true });
const validate = ajv.compile(schema);
if (!validate(brief)) {
  const details = (validate.errors || [])
    .map((e) => `  - ${e.instancePath || '/'} ${e.message}`)
    .join('\n');
  fail(`project/brief.json failed schema validation:\n${details}`);
}
console.log('  [PASS] Schema validation (brief.schema.json)');

// 2. Lint engine/stage.js & engine/index.html for banned patterns
const bannedPatterns = [
  'requestAnimationFrame',
  'Date.now(',
  'shadowMap.enabled = true',
  'EffectComposer',
  'fonts.googleapis.com',
];
const engineFiles = [
  { name: 'engine/stage.js', content: readFileSync(STAGE_JS_PATH, 'utf8') },
  { name: 'engine/index.html', content: readFileSync(INDEX_HTML_PATH, 'utf8') },
];
for (const file of engineFiles) {
  for (const pattern of bannedPatterns) {
    if (file.content.includes(pattern)) {
      fail(`Banned pattern \`${pattern}\` detected in ${file.name}`);
    }
  }
}
console.log('  [PASS] Engine anti-slop & determinism lint');

// 3. Check audio duration (1s - 60s)
if (!existsSync(VOICE_WAV_PATH)) {
  fail('project/media/voice.wav not found. Run `npm run voice` or `npm run demo`.');
}
const probe = runCmd('ffprobe', [
  '-v', 'error',
  '-show_entries', 'format=duration',
  '-of', 'default=noprint_wrappers=1:nokey=1',
  VOICE_WAV_PATH,
]);
if (probe.status !== 0) {
  fail(`ffprobe failed on ${VOICE_WAV_PATH}: ${probe.stderr}`);
}
const audioDuration = Number.parseFloat((probe.stdout || '').trim());
if (!Number.isFinite(audioDuration) || audioDuration < 1.0 || audioDuration > 60.0) {
  fail(`Audio duration ${audioDuration}s is outside allowed TikTok QA bounds (1s-60s).`);
}
console.log(`  [PASS] Audio duration check (${audioDuration.toFixed(2)}s within 1s-60s)`);

// 4-6. Run HyperFrames lint, check --json, and safe-zone snapshot with repo root as projectDir
const timings = existsSync(TIMINGS_PATH) ? JSON.parse(readFileSync(TIMINGS_PATH, 'utf8')) : { duration: audioDuration };
const dur = Math.max(1.0, Number(timings.duration || audioDuration));
const sampleTimes = [0.12, 0.36, 0.64, 0.88].map((u) => Number((dur * u).toFixed(2)));

const createdRootIndex = !existsSync(ROOT_INDEX_TEMP);
mkdirSync(resolve(ROOT, 'project', 'media'), { recursive: true });
rmSync(QA_FRAMES_DIR, { recursive: true, force: true });
mkdirSync(QA_FRAMES_DIR, { recursive: true });

try {
  if (createdRootIndex) {
    copyFileSync(INDEX_HTML_PATH, ROOT_INDEX_TEMP);
  }
  writeFileSync(QA_OVERLAY_FLAG, JSON.stringify({ safezone: false }), 'utf8');

  // 4. HyperFrames lint
  const hfLint = runLocalBin('hyperframes', ['lint', '.']);
  if (hfLint.status !== 0) {
    fail(`hyperframes lint failed:\n${hfLint.stdout}\n${hfLint.stderr}`);
  }
  console.log('  [PASS] hyperframes lint');

  // 5. HyperFrames check --json
  const hfCheck = runLocalBin('hyperframes', ['check', '--json', '--no-cache', '.']);
  let checkJson = null;
  try {
    const raw = (hfCheck.stdout || '').trim();
    const jsonStart = raw.indexOf('{');
    if (jsonStart >= 0) {
      checkJson = JSON.parse(raw.slice(jsonStart));
    }
  } catch {
    // handled below
  }
  if (hfCheck.status !== 0) {
    fail(`hyperframes check --json failed:\n${hfCheck.stdout}\n${hfCheck.stderr}`);
  }
  const issueCount = checkJson && Array.isArray(checkJson.issues) ? checkJson.issues.length : 0;
  console.log(`  [PASS] hyperframes check --json (issues=${issueCount})`);

  // 6. Generate 4-frame TikTok safe-zone contact sheet (project/preview-sheet.png)
  writeFileSync(QA_OVERLAY_FLAG, JSON.stringify({ safezone: true }), 'utf8');
  const snap = runLocalBin('hyperframes', [
    'snapshot',
    '.',
    '--no-end',
    '--at',
    sampleTimes.join(','),
    '--output',
    QA_FRAMES_DIR,
  ]);
  if (snap.status !== 0) {
    fail(`hyperframes snapshot failed:\n${snap.stdout}\n${snap.stderr}`);
  }
} finally {
  writeFileSync(QA_OVERLAY_FLAG, JSON.stringify({ safezone: false }), 'utf8');
  if (createdRootIndex) {
    rmSync(ROOT_INDEX_TEMP, { force: true });
  }
}

// Collect the 4 captured PNG frames (excluding any hyperframes default sheet)
const pngs = readdirSync(QA_FRAMES_DIR)
  .filter((f) => f.endsWith('.png') && !f.includes('sheet') && !f.includes('contact'))
  .sort()
  .map((f) => join(QA_FRAMES_DIR, f));

if (pngs.length < 4) {
  fail(`Expected 4 snapshot PNGs in ${QA_FRAMES_DIR}, found ${pngs.length}.`);
}

// Stitch 4 frames side-by-side (scaled cleanly to 540x960 each -> 2160x960 contact sheet)
const ffStitch = runCmd('ffmpeg', [
  '-y',
  '-loglevel', 'error',
  '-i', pngs[0],
  '-i', pngs[1],
  '-i', pngs[2],
  '-i', pngs[3],
  '-filter_complex',
  '[0:v]scale=540:960[v0];[1:v]scale=540:960[v1];[2:v]scale=540:960[v2];[3:v]scale=540:960[v3];[v0][v1][v2][v3]hstack=inputs=4[out]',
  '-map', '[out]',
  '-frames:v', '1',
  '-update', '1',
  PREVIEW_SHEET,
]);

rmSync(QA_FRAMES_DIR, { recursive: true, force: true });

if (ffStitch.status !== 0 || !existsSync(PREVIEW_SHEET)) {
  fail(`FFmpeg failed to build contact sheet:\n${ffStitch.stderr}`);
}

console.log(`  [PASS] 4-frame safe-zone contact sheet -> project/preview-sheet.png (at ${sampleTimes.join('s, ')}s)`);
console.log('\nQA PASSED. Inspect project/preview-sheet.png before rendering.\n');
