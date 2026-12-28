import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function resolveLocalBin(pkgName, binName = pkgName) {
  const pkgJsonPath = resolve(process.cwd(), 'node_modules', pkgName, 'package.json');
  if (!existsSync(pkgJsonPath)) return null;
  const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
  const rel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.[binName];
  if (!rel) return null;
  const full = resolve(process.cwd(), 'node_modules', pkgName, rel);
  return existsSync(full) ? full : null;
}

export function runLocalBin(pkgName, args, opts = {}) {
  const binPath = resolveLocalBin(pkgName);
  if (binPath) {
    return spawnSync(process.execPath, [binPath, ...args], {
      cwd: process.cwd(),
      encoding: 'utf8',
      ...opts,
    });
  }
  // Fallback to npx if not installed locally
  if (process.platform === 'win32') {
    return spawnSync('cmd.exe', ['/d', '/s', '/c', 'npx', '-y', pkgName, ...args], {
      cwd: process.cwd(),
      encoding: 'utf8',
      ...opts,
    });
  }
  return spawnSync('npx', ['-y', pkgName, ...args], {
    cwd: process.cwd(),
    encoding: 'utf8',
    ...opts,
  });
}
