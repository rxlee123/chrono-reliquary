import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ReliquaryAudio } from './audio';
import { CINEMA_DURATION, evaluateCinema } from './cinema';
import { hydrateHi3DAssets, loadHi3DManifest } from './hi3dLoader';
import { applyInspectorMode, createSkyDome, updateShaderUniforms } from './shaders';
import type { AssemblyPart, Hi3DManifest, InspectorMode } from './types';
import { createWorld } from './world';
import './style.css';

declare global {
  interface Window {
    __CHRONO_READY__?: boolean;
    __CHRONO_STEP__?: (cinemaTime: number) => void;
    __CHRONO_SETTLE__?: (steps?: number) => void;
    __CHRONO_STATE__?: () => Record<string, unknown>;
  }
}

const params = new URLSearchParams(window.location.search);
const startClean = params.get('clean') === '1';
const startCinema = params.get('cinema') === '1';
const recordMode = params.get('record') === '1';

const appRoot = document.querySelector<HTMLDivElement>('#app')!;
appRoot.innerHTML = `
  <canvas id="scene"></canvas>
  <div id="callouts"></div>
  <div id="loader-badge">INITIALIZING OBSERVATORY…</div>
  <header>
    <div class="brand">
      <span class="sigil">✦</span>
      <div>
        <small>THE CELESTIAL ARCHIVE · EXHIBIT 07</small>
        <h1>CHRONO <i>RELIQUARY</i></h1>
      </div>
    </div>
    <div class="header-actions">
      <button id="reset-btn" class="icon">↺ RESET</button>
      <button id="sound" class="icon">♫ SOUND</button>
    </div>
  </header>

  <div class="rail">
    <span id="act-1" class="active-act">01 / FRACTURED AWAKENING</span>
    <b></b>
    <span id="act-2">02 / HARMONIC ALIGNMENT</span>
    <b></b>
    <span id="act-3">03 / THE RETURN</span>
  </div>

  <section id="intro" class="intro">
    <div class="intro-copy">
      <div class="eyebrow">AN INTERACTIVE 3D PUZZLE · HI3D MCP</div>
      <h2>The stars remember<br><em>what time forgets.</em></h2>
      <p>A shattered clockwork guardian orbits a forgotten observatory.<br>Align the carved relief. Tune the rings. Call it home.</p>
    </div>
    <div class="objective">
      <span class="pulse"></span>
      <span id="objective">01 — CLICK OR DRAG THE STAR-MAP TO ALIGN NORTH</span>
    </div>
  </section>

  <aside class="controls">
    <div class="control-label">
      <span>OBSERVATORY CONTROLS</span>
      <span id="part-counter" class="part-counter">0 / 7 LOCKED</span>
    </div>
    <button class="action primary" id="magnet">✧ &nbsp; MAGNETIZE CORE <kbd>M</kbd></button>
    <div class="row">
      <button class="action" id="explode">EXPLODE</button>
      <button class="action" id="pipeline">HOW IT WAS BUILT ↗</button>
    </div>
    <label class="slider-label">
      <span>PART DISPERSION</span>
      <span id="pct">0%</span>
    </label>
    <input id="slider" type="range" min="0" max="100" value="0" />
    <div class="row modes">
      <button data-mode="pbr" class="selected">PBR</button>
      <button data-mode="clay">CLAY</button>
      <button data-mode="wire">WIRE</button>
      <button data-mode="thermal">DEPTH</button>
    </div>
    <button id="cinema" class="cinema">▶ &nbsp; BEGIN CINEMA DEMO</button>
  </aside>

  <footer>
    <span>DRAG TO ORBIT · CLICK OBJECTS TO SOLVE · PRESS H FOR CLEAN VIEW</span>
    <span><span id="footer-mode">HI3D MCP · PROCEDURAL FALLBACK</span> <span class="live">● ENGINE LIVE</span></span>
  </footer>

  <div id="cinema-caption"></div>

  <div id="drawer" class="drawer">
    <button id="close" aria-label="Close drawer">×</button>
    <div class="eyebrow">FROM CONCEPT TO PLAYABLE 3D</div>
    <h2>The Hi3D MCP Pipeline</h2>
    <p>Every hero 3D asset in CHRONO RELIQUARY is generated and segmented directly via the Streamable HTTP Hi3D MCP endpoint, then auto-normalized into a real-time Three.js puzzle.</p>
    <div class="concept-grid">
      <div class="concept-card">
        <img src="./assets/concepts/automaton-ref.png" alt="Automaton Concept" />
        <span>AUTOMATON</span>
      </div>
      <div class="concept-card">
        <img src="./assets/concepts/starmap-relief-ref.png" alt="Star-Map Relief Concept" />
        <span>3D RELIEF</span>
      </div>
      <div class="concept-card">
        <img src="./assets/concepts/shrine-island-ref.png" alt="Floating Shrine Concept" />
        <span>OBSERVATORY</span>
      </div>
    </div>
    <div id="depth-slot"></div>
    <div id="manifest" class="manifest-card">Loading Hi3D asset manifest…</div>
  </div>

  <div id="toast"></div>
`;

if (startClean) appRoot.classList.add('clean');

// --- Renderer, Scene, Camera, Lighting, Post-Processing ---
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0c1220');
scene.fog = new THREE.FogExp2('#0c1220', 0.017);
scene.add(createSkyDome());

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 120);
camera.position.set(8.4, 5.2, 10.6);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.85;

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 4.5;
controls.maxDistance = 24;
controls.maxPolarAngle = Math.PI * 0.62;
controls.target.set(0, 1.55, 0);

scene.add(new THREE.HemisphereLight('#a8bcf2', '#171320', 1.25));
const keyLight = new THREE.DirectionalLight('#ffd08e', 3.4);
keyLight.position.set(-5.5, 9.5, 6.2);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 28;
const d = 7;
keyLight.shadow.camera.left = -d;
keyLight.shadow.camera.right = d;
keyLight.shadow.camera.top = d;
keyLight.shadow.camera.bottom = -d;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight('#4ed9ee', 2.0);
fillLight.position.set(6.5, 4.2, -6.5);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight('#f4b466', 1.25);
rimLight.position.set(0, 6, -8);
scene.add(rimLight);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.34,
  0.5,
  0.94
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// --- World, Audio & Game State ---
const world = createWorld(scene);
const audio = new ReliquaryAudio();

let medallionAligned = false;
let medallionTargetAngle = -Math.PI * 0.72;
let ringsLockedCount = 0;
let awakened = false;
let explodeAmount = 0;
let shaderMode: InspectorMode = 'pbr';
let cinemaActive = startCinema;
let cinemaElapsed = 0;
let hoveredPartId: string | null = null;
let loadedManifest: Hi3DManifest = { mode: 'procedural_fallback' };

// DOM refs
const elIntro = document.querySelector<HTMLElement>('#intro')!;
const elObjective = document.querySelector<HTMLElement>('#objective')!;
const elPartCounter = document.querySelector<HTMLElement>('#part-counter')!;
const elSlider = document.querySelector<HTMLInputElement>('#slider')!;
const elPct = document.querySelector<HTMLElement>('#pct')!;
const elToast = document.querySelector<HTMLElement>('#toast')!;
const elDrawer = document.querySelector<HTMLElement>('#drawer')!;
const elManifest = document.querySelector<HTMLElement>('#manifest')!;
const elDepthSlot = document.querySelector<HTMLElement>('#depth-slot')!;
const elFooterMode = document.querySelector<HTMLElement>('#footer-mode')!;
const elCallouts = document.querySelector<HTMLElement>('#callouts')!;
const elLoaderBadge = document.querySelector<HTMLElement>('#loader-badge')!;
const elCinemaBtn = document.querySelector<HTMLButtonElement>('#cinema')!;
const elCinemaCaption = document.querySelector<HTMLElement>('#cinema-caption')!;
const elSoundBtn = document.querySelector<HTMLButtonElement>('#sound')!;
const actEls = [
  document.querySelector<HTMLElement>('#act-1')!,
  document.querySelector<HTMLElement>('#act-2')!,
  document.querySelector<HTMLElement>('#act-3')!,
];

let toastTimer: number | undefined;
function showToast(msg: string): void {
  elToast.textContent = msg;
  elToast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elToast.classList.remove('show'), 2100);
}

function setLoaderStatus(msg: string | null): void {
  if (msg) {
    elLoaderBadge.textContent = msg.toUpperCase();
    elLoaderBadge.classList.add('show');
  } else {
    elLoaderBadge.classList.remove('show');
  }
}

function updateUI(): void {
  const lockedParts = world.parts.filter((p) => p.locked).length;
  elPartCounter.textContent = `${lockedParts} / ${world.parts.length} LOCKED`;

  actEls.forEach((el) => el.classList.remove('active-act'));
  if (!medallionAligned) {
    actEls[0].classList.add('active-act');
    elObjective.textContent = '01 — CLICK OR DRAG THE STAR-MAP TO ALIGN NORTH';
  } else if (ringsLockedCount < 3) {
    actEls[1].classList.add('active-act');
    const ringNames = ['INNER', 'MIDDLE', 'OUTER'];
    elObjective.textContent = `02 — TUNE THE ${ringNames[ringsLockedCount]} ASTROLABE RING (${ringsLockedCount}/3)`;
  } else if (!awakened) {
    actEls[2].classList.add('active-act');
    elObjective.textContent = `03 — CLICK FLOATING PARTS OR PRESS MAGNETIZE CORE (${lockedParts}/${world.parts.length})`;
  } else {
    actEls[2].classList.add('active-act');
    elObjective.textContent = '✦ GUARDIAN AWAKENED — EXPLORE EXPLODE VIEW & SHADERS';
  }

  const shouldCompact = medallionAligned || explodeAmount > 0.05 || cinemaActive || lockedParts > 0;
  elIntro.classList.toggle('compact', shouldCompact);
}

function setShader(next: InspectorMode): void {
  if (shaderMode === next) return;
  shaderMode = next;
  applyInspectorMode(world.root, next);
  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.mode === next);
  });
}

function setExplode(value01: number): void {
  explodeAmount = THREE.MathUtils.clamp(value01, 0, 1);
  const pct = Math.round(explodeAmount * 100);
  elSlider.value = String(pct);
  elPct.textContent = `${pct}%`;
  if (explodeAmount > 0.02) {
    world.parts.forEach((p) => {
      p.locked = true;
    });
    medallionAligned = true;
    medallionTargetAngle = 0;
    ringsLockedCount = 3;
    world.rings.forEach((r) => {
      r.locked = true;
    });
    awakened = true;
  }
  updateUI();
}

function checkAwakening(): void {
  if (awakened) return;
  if (world.parts.length > 0 && world.parts.every((p) => p.locked)) {
    awakened = true;
    medallionAligned = true;
    medallionTargetAngle = 0;
    ringsLockedCount = 3;
    world.rings.forEach((r) => {
      r.locked = true;
    });
    audio.playAwakening();
    world.sparks.spawn(new THREE.Vector3(0, 2.2, 0), '#4df7e6', 85, 3.8);
    world.sparks.spawn(new THREE.Vector3(0, 2.0, 0), '#ffd485', 65, 3.0);
    showToast('✦ THE GUARDIAN AWAKENS');
    updateUI();
  }
}

function resetPuzzle(): void {
  cinemaActive = false;
  elCinemaBtn.classList.remove('running');
  elCinemaBtn.textContent = '▶   BEGIN CINEMA DEMO';
  elCinemaCaption.classList.remove('show');
  medallionAligned = false;
  medallionTargetAngle = -Math.PI * 0.72;
  world.reliefSocket.rotation.y = medallionTargetAngle;
  ringsLockedCount = 0;
  world.rings.forEach((r) => {
    r.locked = false;
  });
  awakened = false;
  explodeAmount = 0;
  elSlider.value = '0';
  elPct.textContent = '0%';
  world.parts.forEach((p) => {
    p.locked = false;
    p.lockAnim = 0;
  });
  setShader('pbr');
  updateUI();
  showToast('OBSERVATORY RESET');
}

function renderManifestDrawer(manifest: Hi3DManifest): void {
  const isLive = manifest.mode === 'hi3d_live';
  const partCount = world.parts.length;
  const calls = manifest.toolCalls ?? ['upload_input', 'create_generation', 'create_split', 'create_relief'];

  elFooterMode.textContent = isLive
    ? `HI3D MCP LIVE · ${manifest.modelVersion ?? 'V3.0 FLASH'} · ${partCount} SEGMENTED PARTS`
    : 'HI3D MCP · PROCEDURAL FALLBACK';

  if (manifest.reliefDepthUrl) {
    elDepthSlot.innerHTML = `
      <div class="depth-preview">
        <div class="eyebrow">HI3D RELIEF EXR DEPTH MAP</div>
        <img src="${manifest.reliefDepthUrl}" alt="Hi3D Relief Depth Map" />
      </div>
    `;
  } else {
    elDepthSlot.innerHTML = '';
  }

  const taskItems = Object.entries(manifest.tasks ?? {})
    .filter(([, v]) => v?.task_id)
    .map(([k, v]) => `<li><b>${k.toUpperCase()}</b> · ${v.status ?? 'done'} · <code>${String(v.task_id).slice(0, 12)}…</code></li>`)
    .join('');

  elManifest.innerHTML = `
    <span class="badge">${isLive ? '● HI3D MCP LIVE ASSETS' : 'PROCEDURAL FALLBACK'}</span>
    <div><b>Model Tier:</b> ${manifest.modelVersion ?? 'Procedural'}</div>
    <div><b>Segmented Parts:</b> ${partCount} interactive 3D meshes</div>
    <div><b>Credits Used:</b> ${manifest.creditsSpent ?? 0} pts ${manifest.remainingPoints != null ? `(${manifest.remainingPoints} remaining)` : ''}</div>
    <div style="margin-top:8px;"><b>MCP Tool Pipeline:</b></div>
    <ul>
      ${calls.map((c) => `<li>→ ${c}</li>`).join('')}
      ${taskItems}
    </ul>
  `;
}

// --- Callout Pool ---
const calloutEls = new Map<string, HTMLDivElement>();
function syncCalloutElements(): void {
  elCallouts.innerHTML = '';
  calloutEls.clear();
  for (const part of world.parts) {
    const div = document.createElement('div');
    div.className = 'callout';
    div.textContent = part.label.toUpperCase();
    div.style.opacity = '0';
    elCallouts.appendChild(div);
    calloutEls.set(part.id, div);
  }
}

const tmpProj = new THREE.Vector3();
function updateCallouts(): void {
  const showAll = explodeAmount > 0.14;
  for (const part of world.parts) {
    const el = calloutEls.get(part.id);
    if (!el) continue;
    const visible = showAll || hoveredPartId === part.id;
    if (!visible) {
      el.style.opacity = '0';
      continue;
    }
    part.group.getWorldPosition(tmpProj);
    tmpProj.project(camera);
    if (tmpProj.z > 1) {
      el.style.opacity = '0';
      continue;
    }
    const x = (tmpProj.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-tmpProj.y * 0.5 + 0.5) * window.innerHeight;
    el.style.left = `${x.toFixed(1)}px`;
    el.style.top = `${y.toFixed(1)}px`;
    el.style.opacity = '1';
  }
}

// --- Raycasting & Tactile Interaction ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

function findHitTarget(clientX: number, clientY: number): {
  type: 'part' | 'ring' | 'medallion' | null;
  part?: AssemblyPart;
  ringIndex?: number;
} {
  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(world.root.children, true);

  for (const hit of hits) {
    let curr: THREE.Object3D | null = hit.object;
    while (curr && curr !== world.root) {
      if (curr.userData.partId) {
        const part = world.parts.find((p) => p.id === curr!.userData.partId);
        if (part) return { type: 'part', part };
      }
      if (curr.userData.interactType === 'ring') {
        return { type: 'ring', ringIndex: curr.userData.ringIndex as number };
      }
      if (curr.userData.interactType === 'medallion') {
        return { type: 'medallion' };
      }
      curr = curr.parent;
    }
  }
  return { type: null };
}

canvas.addEventListener('pointermove', (e) => {
  if (cinemaActive) return;
  const hit = findHitTarget(e.clientX, e.clientY);
  hoveredPartId = hit.type === 'part' ? hit.part!.id : null;
  canvas.classList.toggle('hover-interactive', hit.type !== null);
});

canvas.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener('pointerup', (e) => {
  if (cinemaActive) return;
  const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (dist > 7) return; // Was an orbit drag

  const hit = findHitTarget(e.clientX, e.clientY);
  if (hit.type === 'part' && hit.part) {
    const idx = world.parts.indexOf(hit.part);
    if (!hit.part.locked) {
      hit.part.locked = true;
      audio.playPartLock(idx);
      const wp = new THREE.Vector3();
      hit.part.group.getWorldPosition(wp);
      world.sparks.spawn(wp, '#ffd68a', 34, 2.2);
      showToast(`${hit.part.label.toUpperCase()} · LOCKED IN`);
      updateUI();
      checkAwakening();
    } else {
      showToast(hit.part.label.toUpperCase());
    }
    return;
  }

  if (hit.type === 'medallion' && !medallionAligned) {
    medallionTargetAngle += Math.PI / 4;
    const norm = Math.atan2(Math.sin(medallionTargetAngle), Math.cos(medallionTargetAngle));
    audio.playStoneTick();
    if (Math.abs(norm) < 0.36) {
      medallionTargetAngle = 0;
      medallionAligned = true;
      audio.playMedallionLock();
      world.sparks.spawn(new THREE.Vector3(0, 1.0, -0.8), '#49f7e8', 50, 2.8);
      showToast('01 · STAR-MAP ALIGNED TO NORTH BEACON');
      updateUI();
    } else {
      showToast('TURN STAR-MAP TOWARD THE NORTH CRYSTAL');
    }
    return;
  }

  if (hit.type === 'ring' && hit.ringIndex !== undefined) {
    if (!medallionAligned) {
      audio.playDissonance();
      showToast('ALIGN THE STAR-MAP MEDALLION FIRST');
      return;
    }
    if (hit.ringIndex === ringsLockedCount) {
      world.rings[hit.ringIndex].locked = true;
      ringsLockedCount += 1;
      audio.playRingAttune(hit.ringIndex);
      world.sparks.spawn(new THREE.Vector3(0, world.rings[hit.ringIndex].group.position.y, 0), '#4ef7e8', 48, 3.0);
      showToast(`02 · ${world.rings[hit.ringIndex].name.toUpperCase()} ATTUNED`);
      updateUI();
    } else if (hit.ringIndex > ringsLockedCount) {
      audio.playDissonance();
      const names = ['INNER', 'MIDDLE', 'OUTER'];
      showToast(`TUNE THE ${names[ringsLockedCount]} RING FIRST`);
    }
  }
});

// --- Controls Wiring ---
document.querySelector('#magnet')!.addEventListener('click', () => {
  cinemaActive = false;
  elCinemaBtn.classList.remove('running');
  elCinemaBtn.textContent = '▶   BEGIN CINEMA DEMO';
  elCinemaCaption.classList.remove('show');
  medallionAligned = true;
  medallionTargetAngle = 0;
  ringsLockedCount = 3;
  world.rings.forEach((r) => {
    r.locked = true;
  });
  world.parts.forEach((p, idx) => {
    p.locked = true;
    const wp = new THREE.Vector3();
    p.group.getWorldPosition(wp);
    world.sparks.spawn(wp, idx % 2 === 0 ? '#50f5e6' : '#ffd584', 18, 2.2);
  });
  checkAwakening();
  updateUI();
});

elSlider.addEventListener('input', () => {
  setExplode(Number(elSlider.value) / 100);
});

document.querySelector('#explode')!.addEventListener('click', () => {
  setExplode(explodeAmount > 0.2 ? 0 : 0.82);
});

document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setShader(btn.dataset.mode as InspectorMode);
  });
});

document.querySelector('#pipeline')!.addEventListener('click', () => {
  elDrawer.classList.add('open');
});
document.querySelector('#close')!.addEventListener('click', () => {
  elDrawer.classList.remove('open');
});
document.querySelector('#reset-btn')!.addEventListener('click', resetPuzzle);

elSoundBtn.addEventListener('click', () => {
  const on = audio.toggle();
  elSoundBtn.textContent = on ? '♫ SOUND ON' : '♫ SOUND';
});

elCinemaBtn.addEventListener('click', () => {
  cinemaActive = !cinemaActive;
  if (cinemaActive) {
    cinemaElapsed = 0;
    elCinemaBtn.classList.add('running');
    elCinemaBtn.textContent = '■   STOP CINEMA DEMO';
    showToast('CINEMA DEMO STARTED');
  } else {
    elCinemaBtn.classList.remove('running');
    elCinemaBtn.textContent = '▶   BEGIN CINEMA DEMO';
    elCinemaCaption.classList.remove('show');
  }
  updateUI();
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'h') appRoot.classList.toggle('clean');
  if (k === 'm') document.querySelector<HTMLButtonElement>('#magnet')!.click();
  if (k === 'r') resetPuzzle();
});

// --- Simulation Step (shared by real-time loop & deterministic video recorder) ---
let elapsed = 0;
let prevCinemaAligned = false;
let prevCinemaRings = 0;
let prevCinemaParts = 0;
let prevCinemaAwakened = false;

function stepSimulation(dt: number, explicitCinemaTime?: number): void {
  elapsed += dt;
  updateShaderUniforms(elapsed);

  if (cinemaActive || explicitCinemaTime !== undefined) {
    if (explicitCinemaTime !== undefined) {
      cinemaElapsed = explicitCinemaTime;
    } else {
      cinemaElapsed += dt;
      if (cinemaElapsed >= CINEMA_DURATION) {
        cinemaElapsed = 0;
        prevCinemaAligned = false;
        prevCinemaRings = 0;
        prevCinemaParts = 0;
        prevCinemaAwakened = false;
      }
    }

    const cState = evaluateCinema(cinemaElapsed, world.parts.length);
    camera.position.copy(cState.cameraPos);
    controls.target.copy(cState.cameraTarget);
    camera.lookAt(cState.cameraTarget);

    medallionTargetAngle = cState.medallionAngle;
    medallionAligned = cState.medallionAligned;
    ringsLockedCount = cState.ringsLocked;
    world.rings.forEach((r, idx) => {
      r.locked = idx < cState.ringsLocked;
    });
    world.parts.forEach((p, idx) => {
      p.locked = idx < cState.partsLockedCount;
    });
    awakened = cState.awakened;
    explodeAmount = cState.explode;
    elSlider.value = String(Math.round(explodeAmount * 100));
    elPct.textContent = `${Math.round(explodeAmount * 100)}%`;

    if (shaderMode !== cState.shader) setShader(cState.shader);

    // Fire sparks on transitions
    if (medallionAligned && !prevCinemaAligned) {
      world.sparks.spawn(new THREE.Vector3(0, 1.0, -0.8), '#49f7e8', 50, 2.8);
    }
    if (ringsLockedCount > prevCinemaRings) {
      const r = world.rings[ringsLockedCount - 1];
      if (r) world.sparks.spawn(new THREE.Vector3(0, r.group.position.y, 0), '#4ef7e8', 42, 2.8);
    }
    if (cState.partsLockedCount > prevCinemaParts) {
      const p = world.parts[cState.partsLockedCount - 1];
      if (p) {
        const wp = new THREE.Vector3();
        p.group.getWorldPosition(wp);
        world.sparks.spawn(wp, '#ffd888', 26, 2.2);
      }
    }
    if (awakened && !prevCinemaAwakened) {
      world.sparks.spawn(new THREE.Vector3(0, 2.2, 0), '#4df7e6', 80, 3.8);
      world.sparks.spawn(new THREE.Vector3(0, 2.0, 0), '#ffd485', 60, 3.0);
    }
    prevCinemaAligned = medallionAligned;
    prevCinemaRings = ringsLockedCount;
    prevCinemaParts = cState.partsLockedCount;
    prevCinemaAwakened = awakened;

    elCinemaCaption.textContent = cState.caption;
    elCinemaCaption.classList.add('show');
    updateUI();
  } else {
    controls.update();
  }

  // Smooth medallion rotation & alignment beam
  const rotLerp = 1 - Math.exp(-dt * 7.5);
  world.reliefSocket.rotation.y += (medallionTargetAngle - world.reliefSocket.rotation.y) * rotLerp;
  const beamMat = world.alignmentBeam.material as THREE.MeshBasicMaterial;
  const targetBeamOpacity = medallionAligned ? 0.62 + Math.sin(elapsed * 4.5) * 0.14 : 0;
  beamMat.opacity += (targetBeamOpacity - beamMat.opacity) * rotLerp;

  // Astrolabe rings: pulse active target ring, spin smoothly
  world.rings.forEach((ring, idx) => {
    const spinRate = ring.locked ? ring.speed * 0.45 : ring.speed * 1.1;
    ring.group.rotation.y += dt * spinRate;
    const isTarget = medallionAligned && idx === ringsLockedCount && !ring.locked;
    if (ring.locked) {
      ring.material.emissive.set('#14c9bc');
      ring.material.emissiveIntensity = 0.72 + Math.sin(elapsed * 2.8 + idx) * 0.14;
    } else if (isTarget) {
      ring.material.emissive.set('#2efae8');
      ring.material.emissiveIntensity = 0.95 + Math.sin(elapsed * 6.0) * 0.45;
    } else {
      ring.material.emissive.set('#083d3b');
      ring.material.emissiveIntensity = 0.12;
    }
  });

  // Automaton parts spring physics (orbit -> assembled -> exploded)
  const stiffness = 1 - Math.exp(-dt * 9.0);
  const levitationY = awakened ? Math.sin(elapsed * 1.8) * 0.07 + 0.04 : 0;
  world.automatonRoot.position.y += (0.86 + levitationY - world.automatonRoot.position.y) * stiffness;

  for (const p of world.parts) {
    let dest: THREE.Vector3;
    if (p.locked) {
      dest = p.targetPos.clone().addScaledVector(p.explodeDir, explodeAmount * 1.85);
      p.lockAnim = Math.min(1, p.lockAnim + dt * 3.0);
      p.group.rotation.y += (0 - p.group.rotation.y) * stiffness;
      p.group.rotation.x += (0 - p.group.rotation.x) * stiffness;
      if (p.group.position.distanceTo(dest) < 0.008) {
        p.group.position.copy(dest);
        p.group.rotation.set(0, 0, 0);
        continue;
      }
    } else {
      const bob = Math.sin(elapsed * 1.25 + p.orbitPhase) * 0.18;
      const orbitAngle = elapsed * 0.16;
      const ox = p.orbitPos.x * Math.cos(orbitAngle) - p.orbitPos.z * Math.sin(orbitAngle);
      const oz = p.orbitPos.x * Math.sin(orbitAngle) + p.orbitPos.z * Math.cos(orbitAngle);
      dest = new THREE.Vector3(ox, p.orbitPos.y + bob, oz);
      p.group.rotation.y += dt * 0.35;
      p.group.rotation.x = Math.sin(elapsed * 0.8 + p.orbitPhase) * 0.12;
    }
    p.group.position.lerp(dest, stiffness);
  }

  // Ambient crystals, dust, stars, lights, sparks
  for (const c of world.floatingCrystals) {
    c.position.y = (c.userData.baseY as number) + Math.sin(elapsed * 1.3 + (c.userData.phase as number)) * 0.12;
    c.rotation.y += dt * 0.4;
  }
  world.beaconCrystal.rotation.y += dt * 0.85;
  world.dust.rotation.y = elapsed * 0.012;
  world.stars.rotation.y = elapsed * 0.004;
  world.coreLight.intensity = (awakened ? 11.5 : 5.5) + Math.sin(elapsed * 2.6) * 1.8;
  world.beaconLight.intensity = (medallionAligned ? 6.5 : 3.0) + Math.sin(elapsed * 3.8) * 0.8;

  world.sparks.update(dt);
  updateCallouts();
}

// --- Bootstrapping Hi3D Manifest & Assets ---
async function initAssets(): Promise<void> {
  syncCalloutElements();
  updateUI();
  setLoaderStatus('Loading Hi3D MCP Manifest…');
  try {
    loadedManifest = await loadHi3DManifest();
    renderManifestDrawer(loadedManifest);
    const hasLive = Boolean(
      loadedManifest.shrineUrl ||
      loadedManifest.reliefUrl ||
      loadedManifest.automatonUrl ||
      (loadedManifest.segmentedParts && loadedManifest.segmentedParts.length > 0)
    );
    if (hasLive) {
      const res = await hydrateHi3DAssets(loadedManifest, world, setLoaderStatus);
      syncCalloutElements();
      applyInspectorMode(world.root, shaderMode);
      renderManifestDrawer(loadedManifest);
      updateUI();
      if (res.loadedParts > 0 || res.loadedShrine || res.loadedRelief) {
        showToast(`HI3D MCP LIVE · ${res.loadedParts} SEGMENTED PARTS LOADED`);
      }
    }
  } catch (err) {
    console.warn('[Hi3D] Manifest fallback:', err);
    renderManifestDrawer(loadedManifest);
  } finally {
    setLoaderStatus(null);
    window.__CHRONO_READY__ = true;
  }
}

void initAssets();

if (recordMode) {
  renderer.setPixelRatio(1);
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
}

// Deterministic stepping hook for 1080p cinematic video capture
let recordFrameCounter = 0;
window.__CHRONO_STEP__ = (cinemaTime: number) => {
  cinemaActive = true;
  const fixedDt = 1 / 24;
  if (Math.abs(cinemaTime - cinemaElapsed) > 0.25) {
    for (let k = 0; k < 12; k++) {
      stepSimulation(fixedDt, cinemaTime);
    }
  } else {
    stepSimulation(fixedDt, cinemaTime);
  }
  if (recordMode && recordFrameCounter % 6 === 0) {
    renderer.shadowMap.needsUpdate = true;
  }
  recordFrameCounter += 1;
  composer.render();
};

window.__CHRONO_SETTLE__ = (steps = 45) => {
  for (let i = 0; i < steps; i++) {
    stepSimulation(1 / 30);
  }
  composer.render();
};

window.__CHRONO_STATE__ = () => ({
  ready: Boolean(window.__CHRONO_READY__),
  mode: loadedManifest.mode,
  partsCount: world.parts.length,
  lockedCount: world.parts.filter((p) => p.locked).length,
  medallionAligned,
  ringsLockedCount,
  awakened,
  explodeAmount,
  shaderMode,
});

// Real-time animation loop (paused when ?record=1 so video script controls frames deterministically)
const clock = new THREE.Clock();
function animate(): void {
  requestAnimationFrame(animate);
  if (recordMode) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  stepSimulation(dt);
  composer.render();
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});
