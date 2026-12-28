#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runLocalBin } from './lib/exec.mjs';

const ROOT = process.cwd();
const BRIEF_PATH = resolve(ROOT, 'project', 'brief.json');
const TIMINGS_PATH = resolve(ROOT, 'project', 'media', 'timings.json');
const INDEX_HTML_PATH = resolve(ROOT, 'engine', 'index.html');
const ROOT_INDEX_TEMP = resolve(ROOT, 'index.html');
const RENDERS_DIR = resolve(ROOT, 'renders');

const rawArgs = process.argv.slice(2);
const mode = rawArgs[0] === 'preview' ? 'preview' : 'render';

if (mode === 'preview') {
  const createdRootIndex = !existsSync(ROOT_INDEX_TEMP);
  try {
    if (createdRootIndex) copyFileSync(INDEX_HTML_PATH, ROOT_INDEX_TEMP);
    const res = runLocalBin('hyperframes', ['preview', '.'], { stdio: 'inherit' });
    process.exit(res.status ?? 0);
  } finally {
    if (createdRootIndex) rmSync(ROOT_INDEX_TEMP, { force: true });
  }
}

let quality = 'delivery';
let customOut = null;
let customFps = null;

for (let i = 0; i < rawArgs.length; i += 1) {
  if (rawArgs[i] === '--quality' && rawArgs[i + 1]) {
    quality = rawArgs[i + 1];
    i += 1;
  } else if ((rawArgs[i] === '--output' || rawArgs[i] === '-o') && rawArgs[i + 1]) {
    customOut = rawArgs[i + 1];
    i += 1;
  } else if ((rawArgs[i] === '--fps' || rawArgs[i] === '-f') && rawArgs[i + 1]) {
    customFps = rawArgs[i + 1];
    i += 1;
  }
}

mkdirSync(RENDERS_DIR, { recursive: true });

let slug = 'output';
if (existsSync(BRIEF_PATH)) {
  const brief = JSON.parse(readFileSync(BRIEF_PATH, 'utf8'));
  slug = (brief.title || 'output')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'output';
}

let endSec = null;
if (existsSync(TIMINGS_PATH)) {
  const timings = JSON.parse(readFileSync(TIMINGS_PATH, 'utf8'));
  if (typeof timings.duration === 'number' && timings.duration > 0) {
    endSec = String(Number(timings.duration.toFixed(3)));
  }
}

const outPath = customOut ? resolve(ROOT, customOut) : resolve(RENDERS_DIR, `${slug}-${quality}.mp4`);
const qaOverlayFlag = resolve(ROOT, 'project', 'media', 'qa_overlay.json');
mkdirSync(resolve(ROOT, 'project', 'media'), { recursive: true });
writeFileSync(qaOverlayFlag, JSON.stringify({ safezone: false }), 'utf8');

const renderDur = endSec || '5';
const renderFps = customFps || (quality === 'draft' ? '15' : '30');
const engineHtml = readFileSync(INDEX_HTML_PATH, 'utf8').replace(
  /data-duration="[^"]*"/g,
  `data-duration="${renderDur}"`,
);

let exitCode = 1;
try {
  writeFileSync(ROOT_INDEX_TEMP, engineHtml, 'utf8');
  const hfArgs = ['render', '--quality', quality, '--fps', renderFps, '-o', outPath, '--end', renderDur, '.'];
  console.log(`[render] Rendering (${quality}, ${renderFps}fps, ${renderDur}s) -> ${outPath}`);
  const res = runLocalBin('hyperframes', hfArgs, { stdio: 'inherit' });
  exitCode = res.status ?? 1;
} finally {
  rmSync(ROOT_INDEX_TEMP, { force: true });
}

process.exit(exitCode);
