#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { runLocalBin } from './lib/exec.mjs';

const ROOT = process.cwd();
const IS_WIN = process.platform === 'win32';

let hasFailure = false;

function pass(name, detail) {
  console.log(`  [PASS] ${name}: ${detail}`);
}

function warn(name, detail, fix) {
  console.log(`  [WARN] ${name}: ${detail}`);
  if (fix) console.log(`         Fix: ${fix}`);
}

function fail(name, detail, fixes) {
  hasFailure = true;
  console.log(`  [FAIL] ${name}: ${detail}`);
  if (fixes) {
    console.log(`         Windows: ${fixes.win}`);
    console.log(`         macOS:   ${fixes.mac}`);
    console.log(`         Linux:   ${fixes.linux}`);
  }
}

function runCheck(cmd, args) {
  return spawnSync(cmd, args, {
    encoding: 'utf8',
  });
}

console.log('\ntactical-anime-motion // Environment Doctor\n');

// 1. Node.js 22+
const nodeMajor = Number.parseInt(process.versions.node.split('.')[0], 10);
if (nodeMajor >= 22) {
  pass('Node.js', `v${process.versions.node}`);
} else {
  fail('Node.js', `Found v${process.versions.node} (requires >= 22.0.0)`, {
    win: 'winget install OpenJS.NodeJS.LTS',
    mac: 'brew install node@22',
    linux: 'curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs',
  });
}

// 2. FFmpeg & FFprobe
const ffRes = runCheck('ffmpeg', ['-version']);
if (ffRes.status === 0) {
  const firstLine = (ffRes.stdout || '').split(/\r?\n/)[0] || 'installed';
  pass('FFmpeg', firstLine.trim());
} else {
  fail('FFmpeg', 'ffmpeg not found on PATH', {
    win: 'winget install Gyan.FFmpeg',
    mac: 'brew install ffmpeg',
    linux: 'sudo apt-get update && sudo apt-get install -y ffmpeg',
  });
}

// 3. Python 3.10+
let pyFound = null;
for (const candidate of IS_WIN ? ['python', 'py', 'python3'] : ['python3', 'python']) {
  const args = candidate === 'py' ? ['-3', '--version'] : ['--version'];
  const res = runCheck(candidate, args);
  if (res.status === 0) {
    const raw = (res.stdout || res.stderr || '').trim();
    const match = raw.match(/Python\s+(\d+)\.(\d+)\.(\d+)/i);
    if (match) {
      const maj = Number.parseInt(match[1], 10);
      const min = Number.parseInt(match[2], 10);
      pyFound = { cmd: candidate, version: `${maj}.${min}.${match[3]}`, ok: maj > 3 || (maj === 3 && min >= 10) };
      break;
    }
  }
}

if (pyFound && pyFound.ok) {
  pass('Python', `${pyFound.version} (${pyFound.cmd})`);
} else {
  fail('Python 3.10+', pyFound ? `Found ${pyFound.version} (requires >= 3.10)` : 'python3 not found on PATH', {
    win: 'winget install Python.Python.3.12',
    mac: 'brew install python@3.12',
    linux: 'sudo apt-get update && sudo apt-get install -y python3 python3-pip python3-venv',
  });
}

// 4. HyperFrames CLI
const hfRes = runLocalBin('hyperframes', ['--version']);
if (hfRes.status === 0) {
  pass('HyperFrames CLI', (hfRes.stdout || '').trim() || 'installed');
} else {
  fail('HyperFrames CLI', 'hyperframes not installed locally', {
    win: 'npm install',
    mac: 'npm install',
    linux: 'npm install',
  });
}

// 5. Sculta 3D CLI
const scRes = runLocalBin('sculta-3d', ['--help']);
if (scRes.status === 0) {
  pass('Sculta 3D', 'sculta-3d CLI ready');
} else {
  fail('Sculta 3D', 'sculta-3d not installed locally', {
    win: 'npm install',
    mac: 'npm install',
    linux: 'npm install',
  });
}

// 6. Optional Python TTS packages (Kokoro offline voiceover)
const venvPyCandidates = IS_WIN
  ? [resolve(ROOT, '.venv', 'Scripts', 'python.exe'), resolve(ROOT, '.venv', 'bin', 'python.exe')]
  : [resolve(ROOT, '.venv', 'bin', 'python3'), resolve(ROOT, '.venv', 'bin', 'python')];
const activePy = venvPyCandidates.find((p) => existsSync(p)) || (pyFound ? pyFound.cmd : null);
if (activePy) {
  const pyCheckArgs =
    activePy === 'py'
      ? ['-3', '-c', 'import soundfile; import kokoro_onnx']
      : ['-c', 'import soundfile; import kokoro_onnx'];
  const pyCheckAltArgs =
    activePy === 'py'
      ? ['-3', '-c', 'import soundfile; import kokoro']
      : ['-c', 'import soundfile; import kokoro'];
  const ttsOk = runCheck(activePy, pyCheckArgs).status === 0 || runCheck(activePy, pyCheckAltArgs).status === 0;
  if (ttsOk) {
    pass('Python TTS (Kokoro)', `ready in ${activePy.includes('.venv') ? '.venv' : activePy}`);
  } else {
    warn(
      'Python TTS (Kokoro)',
      'Not installed (npm run demo works offline with pre-baked voice; needed for npm run voice)',
      'Create a Python 3.10/3.11 .venv and run `pip install kokoro-onnx soundfile`',
    );
  }
}

// 7. .env file
const envPath = resolve(ROOT, '.env');
if (existsSync(envPath)) {
  pass('.env', 'Found .env configuration');
} else {
  warn(
    '.env',
    'Not found (defaults to offline TTS_PROVIDER=kokoro)',
    IS_WIN ? 'Copy-Item .env.example .env' : 'cp .env.example .env',
  );
}

console.log('');
if (hasFailure) {
  console.error('Doctor found missing requirements. Apply the fixes above and re-run `npm run doctor`.');
  process.exit(1);
}

console.log('All required tools are ready. Next step: run `npm run demo`.');
