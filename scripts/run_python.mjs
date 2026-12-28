#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: node scripts/run_python.mjs <script.py> [...args]');
  process.exit(1);
}

function findPython() {
  const venvCandidates =
    process.platform === 'win32'
      ? [resolve('.venv', 'Scripts', 'python.exe')]
      : [resolve('.venv', 'bin', 'python3'), resolve('.venv', 'bin', 'python')];

  for (const candidate of venvCandidates) {
    if (existsSync(candidate)) return candidate;
  }

  const systemCandidates = process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];
  for (const bin of systemCandidates) {
    const checkArgs = bin === 'py' ? ['-3', '--version'] : ['--version'];
    const res = spawnSync(bin, checkArgs, { encoding: 'utf8' });
    if (res.status === 0) {
      return bin;
    }
  }
  return null;
}

const py = findPython();
if (!py) {
  console.error('Error: Python 3.10+ not found. Run `npm run doctor` for install instructions.');
  process.exit(1);
}

const finalArgs = py === 'py' ? ['-3', ...args] : args;
const result = spawnSync(py, finalArgs, { stdio: 'inherit' });
process.exit(result.status ?? 1);
