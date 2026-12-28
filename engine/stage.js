import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const WIDTH = 1080;
const HEIGHT = 1920;

window.__timelines = window.__timelines || {};

async function fetchJsonWithFallback(paths) {
  for (const url of paths) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) return await res.json();
    } catch {
      // try next path
    }
  }
  return null;
}

async function fetchTextWithFallback(paths) {
  for (const url of paths) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) return await res.text();
    } catch {
      // try next path
    }
  }
  return null;
}

const DANGLING_WORDS = new Set([
  'to', 'of', 'in', 'on', 'at', 'by', 'for', 'the', 'a', 'an', 'and', 'or',
  'as', 'is', 'are', 'be', 'with', 'from', 'into', 'that', 'this', 'every',
]);

function cleanWordToken(w) {
  return String(w || '').toLowerCase().replace(/[^a-z0-9']/g, '');
}

function splitClauseBalanced(clauseWords) {
  const n = clauseWords.length;
  if (n === 0) return [];
  const totalChars = clauseWords.map((w) => w.word || '').join(' ').length;
  if (n <= 5 && totalChars <= 38) {
    return [clauseWords];
  }

  // Choose balanced chunk count so no 1-2 word orphan chunks are produced
  const numChunks = Math.max(2, Math.ceil(n / 5));
  const cuts = [0];
  for (let c = 1; c < numChunks; c += 1) {
    let idx = Math.round((c * n) / numChunks);
    const minIdx = cuts[c - 1] + 2;
    const maxIdx = n - (numChunks - c) * 2;
    idx = Math.max(minIdx, Math.min(maxIdx, idx));

    // Avoid ending a chunk on a dangling short function word
    const prevTok = cleanWordToken(clauseWords[idx - 1]?.word);
    if (DANGLING_WORDS.has(prevTok)) {
      if (idx - 1 >= cuts[c - 1] + 2 && n - (idx - 1) <= 5 * (numChunks - c)) {
        idx -= 1;
      } else if (idx + 1 <= maxIdx) {
        idx += 1;
      }
    }
    cuts.push(idx);
  }
  cuts.push(n);

  const pieces = [];
  for (let i = 0; i < cuts.length - 1; i += 1) {
    const slice = clauseWords.slice(cuts[i], cuts[i + 1]);
    if (slice.length > 0) pieces.push(slice);
  }
  return pieces;
}

function buildPhraseChunks(words) {
  if (!Array.isArray(words) || words.length === 0) return [];
  const clauses = [];
  let current = [];

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    current.push(w);
    const endsClause = /[.!?;:,]$/.test(w.word || '');
    const nextPause = i + 1 < words.length && (words[i + 1].start - w.end) > 0.28;
    if (endsClause || nextPause || i === words.length - 1) {
      clauses.push(current);
      current = [];
    }
  }

  // Merge tiny 1-2 word clauses with neighbors when no long pause separates them
  const mergedClauses = [];
  for (const cl of clauses) {
    if (
      mergedClauses.length > 0 &&
      cl.length <= 2 &&
      mergedClauses[mergedClauses.length - 1].length <= 4 &&
      cl[0].start - mergedClauses[mergedClauses.length - 1][mergedClauses[mergedClauses.length - 1].length - 1].end < 0.28
    ) {
      mergedClauses[mergedClauses.length - 1] = mergedClauses[mergedClauses.length - 1].concat(cl);
    } else {
      mergedClauses.push(cl);
    }
  }

  const chunks = [];
  for (const cl of mergedClauses) {
    for (const piece of splitClauseBalanced(cl)) {
      chunks.push({
        start: piece[0].start,
        end: piece[piece.length - 1].end,
        words: piece,
      });
    }
  }
  return chunks;
}

function applyThemeTokens(theme, brief) {
  const rootStyle = document.documentElement.style;
  const accent = brief.custom_accent_hex || theme.accent;
  rootStyle.setProperty('--bg', theme.bg);
  rootStyle.setProperty('--surface', theme.surface);
  rootStyle.setProperty('--ink', theme.ink);
  rootStyle.setProperty('--muted', theme.muted);
  rootStyle.setProperty('--accent', accent);
  rootStyle.setProperty('--accent-ink', theme.accentInk);
  rootStyle.setProperty('--hairline', theme.hairline);
  rootStyle.setProperty('--blueprint-stroke', theme.blueprintStroke);
  rootStyle.setProperty('--blueprint-opacity', String(theme.blueprintOpacity));
  rootStyle.setProperty('--drop-shadow', theme.dropShadowColor);
  rootStyle.setProperty('--font-display', theme.fontDisplay);
  rootStyle.setProperty('--font-mono', theme.fontMono);
  rootStyle.setProperty('--font-body', theme.fontBody);
  return { ...theme, accent };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createProceduralBrushedNoiseTexture(size = 512, seed = 0x54414d31) {
  const rand = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Calibrated grayscale 46..133 (~0.18..0.52 roughness) with high-contrast brushed streaks + micro-grain
  const rowBias = new Float32Array(size);
  for (let y = 0; y < size; y += 1) {
    rowBias[y] = (rand() - 0.5) * 44;
  }

  for (let y = 0; y < size; y += 1) {
    let streak = 0;
    for (let x = 0; x < size; x += 1) {
      streak = streak * 0.86 + (rand() - 0.5) * 34;
      const micro = (rand() - 0.5) * 38;
      const val = Math.max(46, Math.min(133, Math.round(88 + rowBias[y] + streak + micro)));
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(0.78, 'rgba(0, 0, 0, 0.06)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function ensureBoxProjectedUVs(geometry) {
  if (geometry.attributes.uv) return;
  if (!geometry.attributes.normal) {
    geometry.computeVertexNormals();
  }
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * 0.5;
      uvs[i * 2 + 1] = z * 0.5;
    } else if (nx >= ny && nx >= nz) {
      uvs[i * 2] = z * 0.5;
      uvs[i * 2 + 1] = y * 0.5;
    } else {
      uvs[i * 2] = x * 0.5;
      uvs[i * 2 + 1] = y * 0.5;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function applyCavityVertexAO(geometry) {
  geometry.computeBoundingBox();
  const pos = geometry.attributes.position;
  const center = new THREE.Vector3();
  geometry.boundingBox.getCenter(center);

  let maxRadial = 0.001;
  for (let i = 0; i < pos.count; i += 1) {
    const r = Math.hypot(pos.getX(i) - center.x, pos.getY(i) - center.y);
    if (r > maxRadial) maxRadial = r;
  }

  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const r = Math.hypot(pos.getX(i) - center.x, pos.getY(i) - center.y);
    const ratio = r / maxRadial;
    // Recessed inner slot/bore vertices darken smoothly (0.44..1.0) to tame harsh specular glare
    const ao = Math.min(1.0, Math.max(0.44, 0.40 + ratio * 0.65));
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function buildSmoothRimGeometry(srcGeom) {
  const geom = srcGeom.clone();
  if (!geom.attributes.normal) {
    geom.computeVertexNormals();
  }
  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;
  const accum = new Map();

  for (let i = 0; i < pos.count; i += 1) {
    const key = `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    let entry = accum.get(key);
    if (!entry) {
      entry = [0, 0, 0];
      accum.set(key, entry);
    }
    entry[0] += norm.getX(i);
    entry[1] += norm.getY(i);
    entry[2] += norm.getZ(i);
  }

  const smoothNormals = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const key = `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    const e = accum.get(key);
    const len = Math.hypot(e[0], e[1], e[2]) || 1;
    smoothNormals[i * 3] = e[0] / len;
    smoothNormals[i * 3 + 1] = e[1] / len;
    smoothNormals[i * 3 + 2] = e[2] / len;
  }
  geom.setAttribute('normal', new THREE.BufferAttribute(smoothNormals, 3));
  return geom;
}

function createFresnelRimMaterial(accentHex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(accentHex) },
      uPower: { value: 3.2 },
      uIntensity: { value: 0.30 },
    },
    vertexShader: `
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uPower;
      uniform float uIntensity;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        float ndotv = clamp(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uPower) * uIntensity;
        gl_FragColor = vec4(uColor * fresnel, fresnel);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

function createFallbackPropGeometry(propName) {
  if (propName === 'summoning-ring') {
    return new THREE.TorusGeometry(1.35, 0.16, 16, 48);
  }
  if (propName === 'saint-graph-frame') {
    return new THREE.BoxGeometry(2.1, 3.2, 0.3);
  }
  if (propName === 'tactical-monolith') {
    return new THREE.BoxGeometry(1.6, 3.0, 0.5);
  }
  return new THREE.CylinderGeometry(0.9, 0.9, 2.8, 6);
}

async function initThreeStage(canvas, theme, brief) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT, false);
  renderer.shadowMap.enabled = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(new THREE.Color(theme.bg), 0.038);
  const camera = new THREE.PerspectiveCamera(32, WIDTH / HEIGHT, 0.1, 100);
  // Align Three.js optical center to TikTok safe-zone midpoint x = 475px (65px left of 540px)
  camera.setViewOffset(WIDTH, HEIGHT, 65, 0, WIDTH, HEIGHT);
  camera.position.set(0, 2.45, 10.6);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 1.65;
  pmrem.dispose();

  const keyLight = new THREE.DirectionalLight(theme.lighting.keyColor, theme.lighting.keyIntensity * 0.95);
  keyLight.position.set(4.8, 6.8, 5.5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(theme.accent, theme.lighting.rimIntensity * 1.45);
  rimLight.position.set(-5.6, 3.4, -4.4);
  scene.add(rimLight);

  const accentKick = new THREE.DirectionalLight('#C8DAFF', 0.55);
  accentKick.position.set(4.2, -1.5, -3.5);
  scene.add(accentKick);

  const fillLight = new THREE.HemisphereLight(theme.lighting.fillColor, theme.bg, theme.lighting.fillIntensity);
  scene.add(fillLight);

  // Subtle floor grid dissolving smoothly into FogExp2 + radial contact shadow (fake AO)
  const floorGrid = new THREE.GridHelper(28, 28, new THREE.Color(theme.accent), new THREE.Color('#4B5870'));
  floorGrid.position.set(0, -0.05, 0);
  if (Array.isArray(floorGrid.material)) {
    floorGrid.material.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.36;
      m.depthWrite = false;
      m.fog = true;
    });
  } else {
    floorGrid.material.transparent = true;
    floorGrid.material.opacity = 0.36;
    floorGrid.material.depthWrite = false;
    floorGrid.material.fog = true;
  }
  scene.add(floorGrid);

  const contactShadowTex = createContactShadowTexture(256);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const contactShadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), contactShadowMat);
  contactShadowPlane.rotation.x = -Math.PI / 2;
  contactShadowPlane.position.set(0, -0.02, 0);
  scene.add(contactShadowPlane);

  const propGroup = new THREE.Group();
  scene.add(propGroup);

  const brushedNoiseTex = createProceduralBrushedNoiseTexture(512, 0x54414d31);

  const pbrMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.material.color),
    emissive: new THREE.Color(theme.material.emissive),
    metalness: Math.min(0.86, theme.material.metalness + 0.02),
    roughness: 1.0,
    roughnessMap: brushedNoiseTex,
    bumpMap: brushedNoiseTex,
    bumpScale: 0.065,
    envMapIntensity: 1.95,
    vertexColors: true,
    flatShading: true,
  });

  const fresnelMaterial = createFresnelRimMaterial(theme.accent);

  const edgeMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(theme.accent),
    transparent: true,
    opacity: 0.22,
  });

  const loader = new GLTFLoader();
  let loadedScene = null;
  for (const glbUrl of ['/project/media/prop.glb', '../project/media/prop.glb']) {
    try {
      const gltf = await loader.loadAsync(glbUrl);
      loadedScene = gltf.scene;
      break;
    } catch {
      // try next path
    }
  }

  if (loadedScene) {
    const meshes = [];
    loadedScene.traverse((child) => {
      if (child.isMesh) {
        meshes.push(child);
      }
    });
    for (const child of meshes) {
      ensureBoxProjectedUVs(child.geometry);
      applyCavityVertexAO(child.geometry);
      child.material = pbrMaterial;
      child.castShadow = false;
      child.receiveShadow = false;
      const fresnelShell = new THREE.Mesh(buildSmoothRimGeometry(child.geometry), fresnelMaterial);
      fresnelShell.renderOrder = 1;
      child.add(fresnelShell);
      const edges = new THREE.EdgesGeometry(child.geometry, 28);
      const line = new THREE.LineSegments(edges, edgeMaterial);
      line.renderOrder = 2;
      child.add(line);
    }
    // Normalize bounding box to fit nicely in the upper-middle stage
    const box = new THREE.Box3().setFromObject(loadedScene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const normScale = 1.72 / maxDim;
    loadedScene.scale.setScalar(normScale);
    loadedScene.position.sub(center.multiplyScalar(normScale));
    propGroup.add(loadedScene);
  } else {
    const geom = createFallbackPropGeometry(brief.sculta_prop);
    ensureBoxProjectedUVs(geom);
    applyCavityVertexAO(geom);
    const mesh = new THREE.Mesh(geom, pbrMaterial);
    mesh.scale.setScalar(0.55);
    const fresnelShell = new THREE.Mesh(buildSmoothRimGeometry(geom), fresnelMaterial);
    fresnelShell.renderOrder = 1;
    mesh.add(fresnelShell);
    const edges = new THREE.EdgesGeometry(geom, 24);
    const line = new THREE.LineSegments(edges, edgeMaterial);
    line.renderOrder = 2;
    mesh.add(line);
    propGroup.add(mesh);
  }

  propGroup.position.set(0, 0.96, 0);

  function renderAt(timeSec, totalDuration, camNudge = { angle: 0, dist: 0, elev: 0 }) {
    const u = totalDuration > 0 ? Math.min(1, Math.max(0, timeSec / totalDuration)) : 0;
    const preset = brief.camera_preset || 'orbit-slow';

    if (preset === 'orbit-slow') {
      const angle = 0.14 - u * 0.28 + camNudge.angle;
      const radius = 10.6 + camNudge.dist;
      camera.position.set(
        Math.sin(angle) * radius,
        2.45 + Math.sin(u * Math.PI) * 0.22 + camNudge.elev,
        Math.cos(angle) * radius,
      );
      camera.lookAt(0, 0.28, 0);
    } else if (preset === 'push-in') {
      const z = 11.4 - u * 1.8 + camNudge.dist;
      camera.position.set(0.32 - u * 0.24 + camNudge.angle * 2.0, 2.35 + camNudge.elev, z);
      camera.lookAt(0, 0.28, 0);
    } else if (preset === 'low-hero') {
      const angle = 0.12 - u * 0.24 + camNudge.angle;
      const radius = 10.2 - u * 0.6 + camNudge.dist;
      camera.position.set(Math.sin(angle) * radius, 1.35 + u * 0.35 + camNudge.elev, Math.cos(angle) * radius);
      camera.lookAt(0, 0.45, 0);
    }

    // Visible ~40-45 deg turn over a 5s clip (deterministic from u)
    propGroup.rotation.y = 0.35 + u * 0.78;
    propGroup.rotation.x = 0.14 + Math.sin(u * Math.PI * 2) * 0.06;
    renderer.render(scene, camera);
  }

  return { renderAt };
}

async function bootstrap() {
  const rootEl = document.getElementById('root');
  const params = new URLSearchParams(window.location.search);
  const showSafeZone = params.get('safezone') === '1' || window.__SAFEZONE_OVERLAY__ === true;
  if (showSafeZone) {
    document.getElementById('safezone-overlay').classList.add('is-active');
  }

  const [themes, brief, timings, charMeta, propSvgText, qaOverlay] = await Promise.all([
    fetchJsonWithFallback(['/engine/themes.json', './themes.json']),
    fetchJsonWithFallback(['/project/brief.json', '../project/brief.json']),
    fetchJsonWithFallback(['/project/media/timings.json', '../project/media/timings.json']),
    fetchJsonWithFallback(['/project/media/character_meta.json', '../project/media/character_meta.json']),
    fetchTextWithFallback(['/project/media/prop.svg', '../project/media/prop.svg']),
    fetchJsonWithFallback(['/project/media/qa_overlay.json', '../project/media/qa_overlay.json']),
  ]);

  if (qaOverlay && qaOverlay.safezone === true) {
    document.getElementById('safezone-overlay').classList.add('is-active');
  }

  const safeBrief = brief || {
    theme: 'arknights',
    format: 'dossier',
    title: 'TACTICAL DOSSIER',
    subtitle: 'NO BRIEF LOADED',
    sculta_prop: 'originium-prism',
    camera_preset: 'orbit-slow',
    tts_provider: 'kokoro',
    handle: '',
    beats: [
      { id: 'beat-1', headline: 'READY FOR BRIEF', spoken_text: 'Run npm run demo to populate project files.' },
      { id: 'beat-2', headline: 'SCULTA 3D STAGE', spoken_text: 'Parametric props compile cleanly in strict mode.' },
      { id: 'beat-3', headline: 'SAFE ZONE LOCKED', spoken_text: 'Every caption stays inside TikTok safe bounds.' },
    ],
  };

  const baseTheme = (themes && themes[safeBrief.theme]) || (themes && themes.arknights);
  const theme = applyThemeTokens(baseTheme, safeBrief);

  rootEl.dataset.format = safeBrief.format || 'dossier';
  document.getElementById('hud-theme-label').textContent = theme.label;
  const handleEl = document.getElementById('hud-handle');
  const handleText = String(safeBrief.handle ?? safeBrief.creator_handle ?? '').trim();
  if (handleText) {
    handleEl.textContent = handleText;
    handleEl.style.display = 'inline';
  } else {
    handleEl.textContent = '';
    handleEl.style.display = 'none';
  }
  document.getElementById('hud-title').textContent = safeBrief.title;
  document.getElementById('hud-subtitle').textContent = safeBrief.subtitle;
  document.getElementById('beat-format-tag').textContent = (safeBrief.format || 'dossier').toUpperCase();

  // Layer 1: Blueprint SVG
  const blueprintWrap = document.getElementById('blueprint-svg-wrap');
  if (propSvgText) {
    blueprintWrap.innerHTML = propSvgText;
    blueprintWrap.querySelectorAll('svg, g, text, tspan').forEach((el) => {
      el.setAttribute('data-layout-ignore', '');
      el.setAttribute('data-layout-allow-occlusion', '');
    });
  }

  // Layer 3: Character PNG (if configured)
  const charImg = document.getElementById('character-img');
  if (safeBrief.character_png) {
    const resolvedSrc = safeBrief.character_png.startsWith('/')
      ? safeBrief.character_png
      : `/${safeBrief.character_png}`;
    charImg.src = resolvedSrc;
    charImg.style.display = 'block';
    if (charMeta && typeof charMeta.recommended_offset_y_px === 'number') {
      charImg.style.marginBottom = `${Math.max(180, charMeta.recommended_offset_y_px)}px`;
    } else {
      charImg.style.marginBottom = '260px';
    }
  }

  // Compute total duration & beat windows from timings.json
  const totalDuration =
    timings && typeof timings.duration === 'number' && timings.duration > 0
      ? Number(timings.duration.toFixed(3))
      : 5.0;

  rootEl.dataset.duration = String(totalDuration);
  const voiceEl = document.getElementById('voice-track');
  if (voiceEl) {
    voiceEl.dataset.duration = String(totalDuration);
  }

  const beats = safeBrief.beats || [];
  const beatWindows =
    timings && Array.isArray(timings.beats) && timings.beats.length === beats.length
      ? timings.beats
      : beats.map((b, idx) => ({
          id: b.id,
          start: (idx / Math.max(1, beats.length)) * totalDuration,
          end: ((idx + 1) / Math.max(1, beats.length)) * totalDuration,
        }));

  const phraseChunks = buildPhraseChunks(timings && timings.words ? timings.words : []);

  // Layer 2: Lightweight PBR Three.js stage
  const canvas = document.getElementById('stage-3d');
  const stage3d = await initThreeStage(canvas, theme, safeBrief);

  const beatIndexEl = document.getElementById('beat-index');
  const beatHeadlineEl = document.getElementById('beat-headline');
  const statRowEl = document.getElementById('stat-row');
  const statLabelEl = document.getElementById('stat-label');
  const statValueEl = document.getElementById('stat-value');
  const captionBoxEl = document.getElementById('subtitle');
  const captionTextEl = document.getElementById('caption-text');
  const progressFillEl = document.getElementById('progress-fill');
  const firstWordStart = phraseChunks.length > 0 ? phraseChunks[0].start : 0;

  let lastBeatIdx = -1;

  function renderBeatAndCaptionsAt(t) {
    // Progress bar
    const pct = totalDuration > 0 ? Math.min(100, Math.max(0, (t / totalDuration) * 100)) : 0;
    progressFillEl.style.width = `${pct.toFixed(2)}%`;

    // Active beat
    let activeIdx = 0;
    for (let i = 0; i < beatWindows.length; i += 1) {
      if (t >= beatWindows[i].start) activeIdx = i;
    }

    if (activeIdx !== lastBeatIdx && beats[activeIdx]) {
      lastBeatIdx = activeIdx;
      const b = beats[activeIdx];
      const num = String(activeIdx + 1).padStart(2, '0');
      const total = String(beats.length).padStart(2, '0');
      beatIndexEl.textContent = `BEAT ${num} / ${total}`;
      beatHeadlineEl.textContent = b.headline;

      if (b.stat_label && b.stat_value) {
        statLabelEl.textContent = b.stat_label;
        statValueEl.textContent = b.stat_value;
        statRowEl.classList.add('is-visible');
      } else {
        statRowEl.classList.remove('is-visible');
      }
    }

    // Active 3-5 word phrase caption (hidden before first spoken word timestamp)
    if (phraseChunks.length > 0) {
      if (t < firstWordStart) {
        captionBoxEl.style.visibility = 'hidden';
        captionTextEl.textContent = '';
      } else {
        captionBoxEl.style.visibility = 'visible';
        let activeChunk = phraseChunks[0];
        for (let i = 0; i < phraseChunks.length; i += 1) {
          if (t >= phraseChunks[i].start) activeChunk = phraseChunks[i];
        }
        const plainLen = activeChunk.words.map((w) => w.word).join(' ').length;
        captionTextEl.style.fontSize = plainLen > 34 ? '28px' : plainLen > 24 ? '31px' : '34px';
        captionTextEl.innerHTML = activeChunk.words
          .map((w) => {
            const isCurrent = t >= w.start && t <= w.end + 0.05;
            return `<span class="${isCurrent ? 'word-active' : ''}">${w.word}</span>`;
          })
          .join(' ');
      }
    } else if (beats[activeIdx]) {
      captionBoxEl.style.visibility = 'visible';
      const words = beats[activeIdx].spoken_text.split(/\s+/).slice(0, 5).join(' ');
      captionTextEl.style.fontSize = words.length > 24 ? '31px' : '34px';
      captionTextEl.textContent = words;
    }
  }

  const camNudge = { angle: 0, dist: 0, elev: 0 };

  function renderFrameAt(t) {
    const clamped = Math.min(totalDuration, Math.max(0, t));
    stage3d.renderAt(clamped, totalDuration, camNudge);
    renderBeatAndCaptionsAt(clamped);
  }

  // Single paused GSAP timeline registered on window.__timelines[""]
  const tl = window.gsap.timeline({ paused: true });
  const clock = { t: 0 };

  // Continuous deterministic driver
  tl.to(
    clock,
    {
      t: totalDuration,
      duration: totalDuration,
      ease: 'none',
      onUpdate: () => renderFrameAt(clock.t),
    },
    0,
  );

  // Subtle deterministic per-beat camera nudges (keeps 35-45s edits visually alive without jumpy cuts)
  const beatCameraNudges = [
    { angle: 0, dist: 0, elev: 0 },
    { angle: -0.075, dist: -0.4, elev: 0.14 },
    { angle: 0.065, dist: 0.25, elev: -0.1 },
    { angle: -0.05, dist: -0.25, elev: 0.08 },
    { angle: 0.07, dist: 0.15, elev: -0.06 },
    { angle: 0, dist: -0.3, elev: 0.1 },
  ];
  for (let i = 1; i < beatWindows.length; i += 1) {
    const startSec = beatWindows[i].start;
    const target = beatCameraNudges[i % beatCameraNudges.length];
    tl.to(
      camNudge,
      {
        angle: target.angle,
        dist: target.dist,
        elev: target.elev,
        duration: 0.72,
        ease: 'power3.out',
      },
      startSec,
    );
  }

  // Layer 1 subtle blueprint parallax drift
  tl.fromTo(
    '#blueprint-svg-wrap',
    { y: 18, scale: 1.0 },
    { y: -18, scale: 1.03, duration: totalDuration, ease: 'none' },
    0,
  );

  // Layer 3 slow 2% character scale drift
  if (safeBrief.character_png) {
    tl.fromTo(
      '#character-img',
      { opacity: 0, y: 24, scale: 1.0 },
      { opacity: 1, y: 0, duration: 0.55, ease: 'power3.out' },
      0.08,
    );
    tl.to(
      '#character-img',
      { scale: 1.02, duration: totalDuration, ease: 'none' },
      0,
    );
  }

  // Layer 4 crisp anti-slop entrance (80ms stagger, power3.out / expo.out)
  tl.fromTo(
    ['.hud-meta-row', '.title-block', '#beat-card'],
    { opacity: 0, y: 18 },
    {
      opacity: 1,
      y: 0,
      duration: 0.48,
      stagger: 0.08,
      ease: 'power3.out',
    },
    0,
  );

  // Reveal #subtitle only once the first spoken word begins (opacity 0 before speech)
  tl.set('#subtitle', { opacity: 0 }, 0);
  tl.fromTo(
    '#subtitle',
    { opacity: 0, y: 10 },
    { opacity: 1, y: 0, duration: 0.25, ease: 'power3.out', immediateRender: false },
    Math.max(0.001, firstWordStart),
  );

  // Crisp 0.25s power3.out micro-reveal on beat headline & stat bar at each beat change
  for (let i = 1; i < beatWindows.length; i += 1) {
    const startSec = beatWindows[i].start;
    tl.fromTo(
      ['#beat-headline', '#stat-row'],
      { y: 8, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.25, ease: 'power3.out', stagger: 0.04, immediateRender: false },
      startSec,
    );
  }

  window.__timelines[''] = tl;
  window.__timelines.root = tl;

  // Listen for HyperFrames deterministic hf-seek events
  window.addEventListener('hf-seek', (event) => {
    const detail = event && event.detail;
    const seekSec =
      typeof detail === 'number'
        ? detail
        : detail && typeof detail.time === 'number'
          ? detail.time
          : clock.t;
    tl.seek(seekSec, false);
    renderFrameAt(seekSec);
  });

  // Render initial frame deterministically at t = 0
  tl.seek(0, false);
  renderFrameAt(0);
}

bootstrap();
