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
const QA_ELEMENTS_JSON = resolve(QA_FRAMES_DIR, 'elements.json');
const PREVIEW_SHEET = resolve(ROOT, 'project', 'preview-sheet.png');

const SAFE_ZONE = {
  width: 1080,
  height: 1920,
  top: 240,
  left: 60,
  right: 890,
  bottom: 1440,
  tolerancePx: 1.5,
};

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
  'Math.random(',
  'shadowMap.enabled = true',
  'EffectComposer',
  'Reflector',
  'UnrealBloomPass',
  'SSAOPass',
  'transmission:',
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

let qaError = null;
try {
  // Always sync fresh engine/index.html to temporary root index.html with exact timings duration
  const engineHtml = readFileSync(INDEX_HTML_PATH, 'utf8').replace(
    /data-duration="[^"]*"/g,
    `data-duration="${dur}"`,
  );
  writeFileSync(ROOT_INDEX_TEMP, engineHtml, 'utf8');
  writeFileSync(QA_OVERLAY_FLAG, JSON.stringify({ safezone: false }), 'utf8');

  // 4. HyperFrames lint
  const hfLint = runLocalBin('hyperframes', ['lint', '.']);
  if (hfLint.status !== 0) {
    throw new Error(`hyperframes lint failed:\n${hfLint.stdout}\n${hfLint.stderr}`);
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
    throw new Error(`hyperframes check --json failed:\n${hfCheck.stdout}\n${hfCheck.stderr}`);
  }
  const issueCount = checkJson && Array.isArray(checkJson.issues) ? checkJson.issues.length : 0;
  console.log(`  [PASS] hyperframes check --json (issues=${issueCount})`);

  // 6. Generate 4-frame TikTok safe-zone contact sheet + DOM elements bounding-box audit
  writeFileSync(QA_OVERLAY_FLAG, JSON.stringify({ safezone: true }), 'utf8');
  const snap = runLocalBin('hyperframes', [
    'snapshot',
    '.',
    '--no-end',
    '--at',
    sampleTimes.join(','),
    '--elements',
    QA_ELEMENTS_JSON,
    '--output',
    QA_FRAMES_DIR,
  ]);
  if (snap.status !== 0) {
    throw new Error(`hyperframes snapshot failed:\n${snap.stdout}\n${snap.stderr}`);
  }

  // 7. Strict DOM bounding-box safe-zone check on top header, BEAT card, and #subtitle
  if (!existsSync(QA_ELEMENTS_JSON)) {
    throw new Error(`Safe-zone DOM audit failed: ${QA_ELEMENTS_JSON} was not written by hyperframes snapshot.`);
  }
  const elementsReport = JSON.parse(readFileSync(QA_ELEMENTS_JSON, 'utf8'));
  const frames = Array.isArray(elementsReport)
    ? elementsReport
    : elementsReport.frames || elementsReport.snapshots || [];

  const requiredSelectors = [
    { name: 'top header', match: (s) => s.includes('hud-top') || s === '#hud-title' || s === '#hud-subtitle' },
    { name: 'BEAT card', match: (s) => s.includes('beat-card') || s === '#beat-headline' || s === '#stat-value' },
    { name: '#subtitle box', match: (s) => s === '#subtitle' || s === '#caption-text' || s.startsWith('#caption-text >') },
  ];

  let checkedCount = 0;
  const violations = [];
  const tol = SAFE_ZONE.tolerancePx;

  for (const frame of frames) {
    const fw = frame.width || SAFE_ZONE.width;
    const fh = frame.height || SAFE_ZONE.height;
    const items = frame.elements || frame.boxes || [];
    for (const el of items) {
      const sel = String(el.selector || el.id || '');
      const matched = requiredSelectors.find((r) => r.match(sel));
      if (!matched) continue;

      let left = 0;
      let top = 0;
      let right = 0;
      let bottom = 0;

      if (Array.isArray(el.box) && el.box.length === 4) {
        // HyperFrames elements.json format: [x1, y1, x2, y2] normalized 0..1
        left = el.box[0] * fw;
        top = el.box[1] * fh;
        right = el.box[2] * fw;
        bottom = el.box[3] * fh;
      } else {
        const box = el.box || el.bbox || el.rect || el;
        const isNormalized =
          typeof box.w === 'number' ? box.w <= 1.05 && box.h <= 1.05 : typeof box.width === 'number' && box.width <= 1.05 && box.height <= 1.05;
        const rawX = box.x ?? box.left ?? 0;
        const rawY = box.y ?? box.top ?? 0;
        const rawW = box.w ?? box.width ?? 0;
        const rawH = box.h ?? box.height ?? 0;
        left = isNormalized ? rawX * fw : rawX;
        top = isNormalized ? rawY * fh : rawY;
        right = left + (isNormalized ? rawW * fw : rawW);
        bottom = top + (isNormalized ? rawH * fh : rawH);
      }

      checkedCount += 1;
      if (
        left < SAFE_ZONE.left - tol ||
        top < SAFE_ZONE.top - tol ||
        right > SAFE_ZONE.right + tol ||
        bottom > SAFE_ZONE.bottom + tol
      ) {
        violations.push(
          `t=${frame.time ?? '?'}s ${matched.name} (${sel}): [${left.toFixed(1)}, ${top.toFixed(1)}, ${right.toFixed(1)}, ${bottom.toFixed(1)}] outside [60, 240, 890, 1440]`,
        );
      }
    }
  }

  if (checkedCount === 0) {
    throw new Error('Safe-zone DOM audit matched 0 foreground UI elements in elements.json.');
  }
  if (violations.length > 0) {
    throw new Error(`TikTok safe-zone violation(s) detected:\n  - ${violations.join('\n  - ')}`);
  }
  console.log(
    `  [PASS] TikTok safe-zone DOM bounds check (${checkedCount} element boxes within x:60..890, y:240..1440)`,
  );
} catch (err) {
  qaError = err;
} finally {
  writeFileSync(QA_OVERLAY_FLAG, JSON.stringify({ safezone: false }), 'utf8');
  if (createdRootIndex || existsSync(ROOT_INDEX_TEMP)) {
    rmSync(ROOT_INDEX_TEMP, { force: true });
  }
}

if (qaError) {
  fail(qaError.message);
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
