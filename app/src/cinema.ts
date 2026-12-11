import * as THREE from 'three';
import type { CinemaActionState, InspectorMode } from './types';

export const CINEMA_DURATION = 35;

interface CamKey {
  t: number;
  pos: [number, number, number];
  target: [number, number, number];
}

const CAM_KEYS: CamKey[] = [
  { t: 0, pos: [8.4, 5.2, 10.6], target: [0, 1.5, 0] },
  { t: 4.5, pos: [4.2, 4.4, 8.8], target: [0, 1.2, 0] },
  { t: 9.0, pos: [0.4, 4.6, 5.2], target: [0, 0.85, -0.3] },
  { t: 14.0, pos: [-6.4, 4.2, 7.6], target: [0, 1.8, 0] },
  { t: 18.5, pos: [-2.8, 2.9, 7.2], target: [0, 2.05, 0] },
  { t: 21.5, pos: [2.6, 2.75, 6.8], target: [0, 2.1, 0] },
  { t: 25.5, pos: [5.4, 3.1, 6.9], target: [0, 2.1, 0] },
  { t: 28.5, pos: [2.2, 2.6, 6.7], target: [0, 2.05, 0] },
  { t: 32.0, pos: [-4.8, 3.4, 6.8], target: [0, 2.0, 0] },
  { t: 35.0, pos: [7.6, 5.2, 9.6], target: [0, 1.85, 0] },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sampleCamera(t: number): { pos: THREE.Vector3; target: THREE.Vector3 } {
  const clamped = THREE.MathUtils.clamp(t, 0, CINEMA_DURATION);
  let i = 0;
  while (i < CAM_KEYS.length - 2 && clamped > CAM_KEYS[i + 1].t) i += 1;
  const a = CAM_KEYS[i];
  const b = CAM_KEYS[i + 1];
  const alpha = smoothstep(a.t, b.t, clamped);
  const pos = new THREE.Vector3(...a.pos).lerp(new THREE.Vector3(...b.pos), alpha);
  const target = new THREE.Vector3(...a.target).lerp(new THREE.Vector3(...b.target), alpha);
  return { pos, target };
}

export function evaluateCinema(t: number, totalParts: number): CinemaActionState {
  const clamped = THREE.MathUtils.clamp(t, 0, CINEMA_DURATION);
  const { pos, target } = sampleCamera(clamped);

  // Act 1 (4.5 -> 8.2s): rotate relief medallion into North alignment
  const medProgress = smoothstep(4.6, 8.1, clamped);
  const medallionAngle = THREE.MathUtils.lerp(-Math.PI * 0.72, 0, medProgress);
  const medallionAligned = clamped >= 8.05;

  // Act 2 (9.2 -> 13.6s): attune 3 astrolabe rings sequentially
  let ringsLocked = 0;
  if (clamped >= 9.6) ringsLocked = 1;
  if (clamped >= 11.2) ringsLocked = 2;
  if (clamped >= 12.8) ringsLocked = 3;

  // Act 3 (14.2 -> 19.8s): lock segmented parts home one-by-one
  let partsLockedCount = 0;
  if (clamped >= 14.2) {
    const frac = THREE.MathUtils.clamp((clamped - 14.2) / 5.4, 0, 1);
    partsLockedCount = Math.min(totalParts, Math.ceil(frac * totalParts));
  }
  const awakened = clamped >= 20.0;

  // Act 4 (21.5 -> 28.5s): Explode 0 -> 0.86 -> 0 with 3D callouts
  let explode = 0;
  if (clamped >= 21.5 && clamped < 25.0) {
    explode = smoothstep(21.5, 24.4, clamped) * 0.86;
  } else if (clamped >= 25.0 && clamped < 28.6) {
    explode = (1 - smoothstep(25.6, 28.4, clamped)) * 0.86;
  }

  // Act 5 (28.6 -> 35s): Shader sweep PBR -> CLAY -> WIRE -> DEPTH -> PBR
  let shader: InspectorMode = 'pbr';
  if (clamped >= 29.0 && clamped < 30.4) shader = 'clay';
  else if (clamped >= 30.4 && clamped < 31.8) shader = 'wire';
  else if (clamped >= 31.8 && clamped < 33.4) shader = 'thermal';

  let caption = 'ACT I · FRACTURED OBSERVATORY — BUILT WITH HI3D MCP';
  if (clamped >= 4.5 && clamped < 9.2) caption = '01 · ALIGNING THE HI3D 3D RELIEF STAR-MAP';
  else if (clamped >= 9.2 && clamped < 14.2) caption = '02 · ATTUNING THE HARMONIC ASTROLABE RINGS';
  else if (clamped >= 14.2 && clamped < 20.0) caption = '03 · MAGNETIZING HI3D-SEGMENTED AUTOMATON PARTS';
  else if (clamped >= 20.0 && clamped < 21.5) caption = '✦ GUARDIAN AWAKENED';
  else if (clamped >= 21.5 && clamped < 28.6) caption = 'HI3D MODEL SEGMENTATION · LIVE EXPLODED VIEW';
  else if (clamped >= 28.6 && clamped < 33.5) caption = `SHADING INSPECTOR · ${shader.toUpperCase()} PASS`;
  else if (clamped >= 33.5) caption = 'CHRONO RELIQUARY · POWERED BY HI3D MCP';

  return {
    cameraPos: pos,
    cameraTarget: target,
    explode,
    shader,
    medallionAligned,
    medallionAngle,
    ringsLocked,
    partsLockedCount,
    awakened,
    caption,
  };
}
