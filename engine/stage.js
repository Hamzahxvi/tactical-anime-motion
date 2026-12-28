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

function buildPhraseChunks(words, maxWordsPerChunk = 4) {
  if (!Array.isArray(words) || words.length === 0) return [];
  const chunks = [];
  let current = [];

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    current.push(w);
    const endsSentence = /[.!?;:]$/.test(w.word || '');
    const nextPause = i + 1 < words.length && (words[i + 1].start - w.end) > 0.28;
    if (current.length >= maxWordsPerChunk || endsSentence || nextPause || i === words.length - 1) {
      chunks.push({
        start: current[0].start,
        end: current[current.length - 1].end,
        words: current,
      });
      current = [];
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
  const camera = new THREE.PerspectiveCamera(34, WIDTH / HEIGHT, 0.1, 100);
  camera.position.set(0, 0.6, 7.8);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const keyLight = new THREE.DirectionalLight(theme.lighting.keyColor, theme.lighting.keyIntensity);
  keyLight.position.set(4, 6, 5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(theme.accent, theme.lighting.rimIntensity);
  rimLight.position.set(-5, 2, -4);
  scene.add(rimLight);

  const fillLight = new THREE.HemisphereLight(theme.lighting.fillColor, theme.bg, theme.lighting.fillIntensity);
  scene.add(fillLight);

  const propGroup = new THREE.Group();
  scene.add(propGroup);

  const pbrMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.material.color),
    emissive: new THREE.Color(theme.material.emissive),
    metalness: theme.material.metalness,
    roughness: theme.material.roughness,
    envMapIntensity: 1.15,
  });

  const edgeMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(theme.accent),
    transparent: true,
    opacity: 0.42,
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
    loadedScene.traverse((child) => {
      if (child.isMesh) {
        child.material = pbrMaterial;
        child.castShadow = false;
        child.receiveShadow = false;
        const edges = new THREE.EdgesGeometry(child.geometry, 28);
        const line = new THREE.LineSegments(edges, edgeMaterial);
        child.add(line);
      }
    });
    // Normalize bounding box to fit nicely in the upper-middle stage
    const box = new THREE.Box3().setFromObject(loadedScene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const normScale = 3.1 / maxDim;
    loadedScene.scale.setScalar(normScale);
    loadedScene.position.sub(center.multiplyScalar(normScale));
    propGroup.add(loadedScene);
  } else {
    const geom = createFallbackPropGeometry(brief.sculta_prop);
    const mesh = new THREE.Mesh(geom, pbrMaterial);
    const edges = new THREE.EdgesGeometry(geom, 24);
    mesh.add(new THREE.LineSegments(edges, edgeMaterial));
    propGroup.add(mesh);
  }

  propGroup.position.set(0, 0.45, 0);

  function renderAt(timeSec, totalDuration) {
    const u = totalDuration > 0 ? Math.min(1, Math.max(0, timeSec / totalDuration)) : 0;
    const preset = brief.camera_preset || 'orbit-slow';

    if (preset === 'orbit-slow') {
      const angle = -0.35 + u * 0.72;
      const radius = 7.8;
      camera.position.set(Math.sin(angle) * radius, 0.55 + Math.sin(u * Math.PI) * 0.35, Math.cos(angle) * radius);
      camera.lookAt(0, 0.25, 0);
    } else if (preset === 'push-in') {
      const z = 8.8 - u * 1.9;
      camera.position.set(0.35 - u * 0.25, 0.45, z);
      camera.lookAt(0, 0.25, 0);
    } else if (preset === 'low-hero') {
      const angle = -0.22 + u * 0.44;
      const radius = 7.4 - u * 0.6;
      camera.position.set(Math.sin(angle) * radius, -1.1 + u * 0.45, Math.cos(angle) * radius);
      camera.lookAt(0, 0.6, 0);
    }

    propGroup.rotation.y = 0.28 + u * 0.95;
    propGroup.rotation.x = 0.14 + Math.sin(u * Math.PI * 2) * 0.08;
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
    creator_handle: '@Giornalo Cavallo',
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
  document.getElementById('hud-handle').textContent = safeBrief.creator_handle || '@Giornalo Cavallo';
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

  const phraseChunks = buildPhraseChunks(timings && timings.words ? timings.words : [], 4);

  // Layer 2: Lightweight PBR Three.js stage
  const canvas = document.getElementById('stage-3d');
  const stage3d = await initThreeStage(canvas, theme, safeBrief);

  const beatIndexEl = document.getElementById('beat-index');
  const beatHeadlineEl = document.getElementById('beat-headline');
  const statRowEl = document.getElementById('stat-row');
  const statLabelEl = document.getElementById('stat-label');
  const statValueEl = document.getElementById('stat-value');
  const captionTextEl = document.getElementById('caption-text');
  const progressFillEl = document.getElementById('progress-fill');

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

    // Active 3-5 word phrase caption
    if (phraseChunks.length > 0) {
      let activeChunk = phraseChunks[0];
      for (let i = 0; i < phraseChunks.length; i += 1) {
        if (t >= phraseChunks[i].start) activeChunk = phraseChunks[i];
      }
      captionTextEl.innerHTML = activeChunk.words
        .map((w) => {
          const isCurrent = t >= w.start && t <= w.end + 0.05;
          return `<span class="${isCurrent ? 'word-active' : ''}">${w.word}</span>`;
        })
        .join(' ');
    } else if (beats[activeIdx]) {
      const words = beats[activeIdx].spoken_text.split(/\s+/).slice(0, 5).join(' ');
      captionTextEl.textContent = words;
    }
  }

  function renderFrameAt(t) {
    const clamped = Math.min(totalDuration, Math.max(0, t));
    stage3d.renderAt(clamped, totalDuration);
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
    ['.hud-meta-row', '.title-block', '#beat-card', '#caption-box'],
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

  // Crisp beat-change pulse (expo.out, no bounce)
  for (let i = 1; i < beatWindows.length; i += 1) {
    const startSec = beatWindows[i].start;
    tl.fromTo(
      '#beat-card',
      { y: 10, opacity: 0.72 },
      { y: 0, opacity: 1, duration: 0.32, ease: 'expo.out' },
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
