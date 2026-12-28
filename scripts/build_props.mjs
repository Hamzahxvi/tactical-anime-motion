#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { runLocalBin } from './lib/exec.mjs';

const ROOT = process.cwd();
const BRIEF_PATH = resolve(ROOT, 'project', 'brief.json');
const MEDIA_DIR = resolve(ROOT, 'project', 'media');
const OUT_GLB = join(MEDIA_DIR, 'prop.glb');
const OUT_SVG = join(MEDIA_DIR, 'prop.svg');

function fallbackBlueprintSvg(label) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" width="1080" height="1920" fill="none">
  <g stroke="currentColor" stroke-width="1.2" opacity="0.55">
    <rect x="90" y="180" width="900" height="1560" />
    <line x1="540" y1="120" x2="540" y2="1800" stroke-dasharray="10 10" />
    <line x1="60" y1="960" x2="1020" y2="960" stroke-dasharray="10 10" />
    <circle cx="540" cy="960" r="320" />
    <circle cx="540" cy="960" r="220" stroke-dasharray="6 8" />
    <polygon points="540,680 782,820 782,1100 540,1240 298,1100 298,820" />
  </g>
  <text x="110" y="215" fill="currentColor" font-family="monospace" font-size="16" letter-spacing="2">BLUEPRINT // ${label.toUpperCase()}</text>
</svg>
`;
}

function main() {
  if (!existsSync(BRIEF_PATH)) {
    console.error(`Error: ${BRIEF_PATH} not found. Create project/brief.json or run \`npm run demo\`.`);
    process.exit(1);
  }

  const brief = JSON.parse(readFileSync(BRIEF_PATH, 'utf8'));
  const propName = brief.sculta_prop;
  mkdirSync(MEDIA_DIR, { recursive: true });

  if (propName === 'custom') {
    if (!brief.custom_glb_path) {
      console.error('Error: sculta_prop is "custom" but custom_glb_path is missing in project/brief.json.');
      process.exit(1);
    }
    const srcGlb = resolve(ROOT, brief.custom_glb_path);
    if (!existsSync(srcGlb)) {
      console.error(`Error: custom_glb_path not found: ${srcGlb}`);
      process.exit(1);
    }
    copyFileSync(srcGlb, OUT_GLB);
    const siblingSvg = srcGlb.slice(0, -extname(srcGlb).length) + '.svg';
    if (existsSync(siblingSvg)) {
      copyFileSync(siblingSvg, OUT_SVG);
    } else {
      writeFileSync(OUT_SVG, fallbackBlueprintSvg('custom-glb'), 'utf8');
    }
    console.log(`[props] Copied custom GLB -> ${OUT_GLB}`);
    console.log(`[props] Blueprint SVG ready -> ${OUT_SVG}`);
    return;
  }

  const scultaFile = resolve(ROOT, 'props', `${propName}.sculta`);
  if (!existsSync(scultaFile)) {
    console.error(`Error: Sculta prop script not found: ${scultaFile}`);
    process.exit(1);
  }

  console.log(`[props] Compiling ${propName}.sculta with Sculta 3D (--strict)...`);
  const res = runLocalBin(
    'sculta-3d',
    ['eval', '--strict', '--out', OUT_GLB, '--draw', OUT_SVG, scultaFile],
    { stdio: 'inherit' },
  );

  if (res.status !== 0) {
    console.error(`[props] Sculta 3D failed with exit code ${res.status}.`);
    process.exit(res.status ?? 1);
  }

  if (!existsSync(OUT_GLB) || statSync(OUT_GLB).size === 0) {
    console.error(`[props] Expected non-empty GLB at ${OUT_GLB}.`);
    process.exit(1);
  }

  if (!existsSync(OUT_SVG) || statSync(OUT_SVG).size === 0) {
    writeFileSync(OUT_SVG, fallbackBlueprintSvg(propName), 'utf8');
  }

  console.log(`[props] Built ${OUT_GLB} (${statSync(OUT_GLB).size} bytes)`);
  console.log(`[props] Built ${OUT_SVG} (${statSync(OUT_SVG).size} bytes)`);
}

main();
