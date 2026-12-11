import * as THREE from 'three';
import type { AssemblyPart } from './types';

export interface RingHandle {
  index: number;
  name: string;
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  baseTiltX: number;
  baseTiltZ: number;
  speed: number;
  locked: boolean;
}

export interface SparkSystem {
  mesh: THREE.Points;
  spawn: (origin: THREE.Vector3, colorHex: string, count?: number, spread?: number) => void;
  update: (dt: number) => void;
}

export interface WorldHandles {
  root: THREE.Group;
  proceduralShrine: THREE.Group;
  hi3dShrineSlot: THREE.Group;
  reliefSocket: THREE.Group;
  proceduralMedallion: THREE.Group;
  hi3dReliefSlot: THREE.Group;
  alignmentBeam: THREE.Mesh;
  beaconCrystal: THREE.Mesh;
  beaconLight: THREE.PointLight;
  coreLight: THREE.PointLight;
  rings: RingHandle[];
  floatingCrystals: THREE.Mesh[];
  automatonRoot: THREE.Group;
  dust: THREE.Points;
  stars: THREE.Points;
  sparks: SparkSystem;
  parts: AssemblyPart[];
}

function makeMat(
  color: string,
  metalness = 0.45,
  roughness = 0.35,
  emissive = '#000000',
  emissiveIntensity = 0.8
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    emissive,
    emissiveIntensity,
  });
}

function addMesh(
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  parent: THREE.Object3D
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function createSparkSystem(scene: THREE.Scene): SparkSystem {
  const maxParticles = 320;
  const positions = new Float32Array(maxParticles * 3);
  const colors = new Float32Array(maxParticles * 3);
  const velocities = new Float32Array(maxParticles * 3);
  const life = new Float32Array(maxParticles);
  const maxLife = new Float32Array(maxParticles);

  for (let i = 0; i < maxParticles; i++) {
    positions[i * 3 + 1] = -999;
    life[i] = 0;
    maxLife[i] = 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.11,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const mesh = new THREE.Points(geo, mat);
  mesh.userData.noInspect = true;
  scene.add(mesh);

  let cursor = 0;
  const tmpColor = new THREE.Color();

  const spawn = (origin: THREE.Vector3, colorHex: string, count = 42, spread = 2.6): void => {
    tmpColor.set(colorHex);
    for (let n = 0; n < count; n++) {
      const i = cursor;
      cursor = (cursor + 1) % maxParticles;
      positions[i * 3] = origin.x + (Math.random() - 0.5) * 0.15;
      positions[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.15;
      positions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.15;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (0.45 + Math.random() * 0.85) * spread;
      velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      velocities[i * 3 + 1] = Math.abs(Math.cos(phi)) * speed * 0.9 + 0.6;
      velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      maxLife[i] = 0.65 + Math.random() * 0.7;
      life[i] = maxLife[i];
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  };

  const update = (dt: number): void => {
    let dirty = false;
    for (let i = 0; i < maxParticles; i++) {
      if (life[i] <= 0) continue;
      dirty = true;
      life[i] -= dt;
      if (life[i] <= 0) {
        positions[i * 3 + 1] = -999;
        continue;
      }
      const drag = Math.exp(-dt * 2.1);
      velocities[i * 3] *= drag;
      velocities[i * 3 + 1] = velocities[i * 3 + 1] * drag - dt * 1.4;
      velocities[i * 3 + 2] *= drag;

      positions[i * 3] += velocities[i * 3] * dt;
      positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
      positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;
    }
    if (dirty) {
      geo.attributes.position.needsUpdate = true;
    }
  };

  return { mesh, spawn, update };
}

export function createWorld(scene: THREE.Scene): WorldHandles {
  const root = new THREE.Group();
  scene.add(root);

  const brass = makeMat('#b8894c', 0.82, 0.28);
  const darkStone = makeMat('#232938', 0.58, 0.36);
  const gold = makeMat('#e5b96f', 0.76, 0.24);
  const teal = makeMat('#2ed8ca', 0.28, 0.22, '#0a7a74', 0.85);

  // 1. Procedural Floating Observatory Island (hidden if shrine.glb loads)
  const proceduralShrine = new THREE.Group();
  root.add(proceduralShrine);

  const baseRock = addMesh(new THREE.CylinderGeometry(3.35, 2.35, 0.62, 12), darkStone, 0, -0.25, 0, proceduralShrine);
  baseRock.rotation.y = 0.12;
  addMesh(new THREE.CylinderGeometry(2.35, 0.85, 0.95, 10), darkStone, 0, -1.0, 0, proceduralShrine);
  addMesh(new THREE.CylinderGeometry(2.85, 3.05, 0.24, 16), brass, 0, 0.14, 0, proceduralShrine);
  addMesh(new THREE.CylinderGeometry(2.6, 2.75, 0.28, 16), darkStone, 0, 0.38, 0, proceduralShrine);
  addMesh(new THREE.CylinderGeometry(1.86, 2.24, 0.12, 48), gold, 0, 0.56, 0, proceduralShrine);
  addMesh(new THREE.CylinderGeometry(1.74, 1.86, 0.14, 48), darkStone, 0, 0.67, 0, proceduralShrine);

  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    const r = 2.94;
    const rune = addMesh(new THREE.BoxGeometry(0.06, 0.08, 0.3), teal, Math.cos(a) * r, 0.15, Math.sin(a) * r, proceduralShrine);
    rune.rotation.y = -a;
  }

  // Slot for Hi3D-generated Shrine Island GLB
  const hi3dShrineSlot = new THREE.Group();
  root.add(hi3dShrineSlot);

  // 2. Rotating Star-Map Medallion Socket (Step 1)
  const reliefSocket = new THREE.Group();
  reliefSocket.position.set(0, 0.74, 0);
  reliefSocket.rotation.y = -Math.PI * 0.72; // Start unaligned!
  root.add(reliefSocket);

  // Clickable invisible disc hitbox for effortless medallion interaction
  const medHitbox = new THREE.Mesh(
    new THREE.CylinderGeometry(1.42, 1.42, 0.34, 32),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  medHitbox.position.y = 0.08;
  medHitbox.userData.interactType = 'medallion';
  medHitbox.userData.noInspect = true;
  reliefSocket.add(medHitbox);

  const proceduralMedallion = new THREE.Group();
  reliefSocket.add(proceduralMedallion);

  addMesh(new THREE.CylinderGeometry(0.86, 0.88, 0.1, 64), brass, 0, 0, 0, proceduralMedallion);
  addMesh(new THREE.CylinderGeometry(0.76, 0.78, 0.11, 64), darkStone, 0, 0.05, 0, proceduralMedallion);
  for (const r of [0.22, 0.42, 0.62]) {
    const ring = addMesh(new THREE.TorusGeometry(r, 0.012, 8, 96), gold, 0, 0.12, 0, proceduralMedallion);
    ring.rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    addMesh(
      new THREE.OctahedronGeometry(i % 3 === 0 ? 0.068 : 0.036),
      i % 3 === 0 ? teal : gold,
      Math.cos(a) * 0.52,
      0.14,
      Math.sin(a) * 0.52,
      proceduralMedallion
    );
  }
  // Glowing North Pointer Notch on medallion
  const notch = addMesh(new THREE.ConeGeometry(0.09, 0.28, 4), teal, 0, 0.16, -1.26, reliefSocket);
  notch.rotation.x = -Math.PI / 2;
  notch.userData.interactType = 'medallion';

  // Slot for Hi3D-generated Star-Map Relief GLB
  const hi3dReliefSlot = new THREE.Group();
  hi3dReliefSlot.userData.interactType = 'medallion';
  reliefSocket.add(hi3dReliefSlot);

  // North Crystal Beacon & Constellation Alignment Beam
  const beaconCrystal = addMesh(new THREE.OctahedronGeometry(0.21), teal, 0, 1.98, -2.85, root);
  beaconCrystal.scale.set(0.68, 2.0, 0.68);
  const beaconLight = new THREE.PointLight('#38ffe6', 3.5, 6);
  beaconLight.position.set(0, 2.0, -2.85);
  root.add(beaconLight);

  // Glowing beam from Medallion North notch (0, 0.90, -1.26) to North Beacon (0, 1.88, -2.82)
  const beamStart = new THREE.Vector3(0, 0.9, -1.26);
  const beamEnd = new THREE.Vector3(0, 1.88, -2.82);
  const beamDir = new THREE.Vector3().subVectors(beamEnd, beamStart);
  const beamLen = beamDir.length();
  const beamGeo = new THREE.CylinderGeometry(0.025, 0.055, beamLen, 12, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#46fff0',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const alignmentBeam = new THREE.Mesh(beamGeo, beamMat);
  alignmentBeam.position.copy(beamStart).addScaledVector(beamDir, 0.5);
  alignmentBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamDir.clone().normalize());
  alignmentBeam.userData.noInspect = true;
  root.add(alignmentBeam);

  // 3. Three Interactive Harmonic Astrolabe Rings (Step 2)
  const ringConfigs = [
    { name: 'Inner Astrolabe Ring', radius: 1.55, y: 1.48, tiltX: Math.PI / 2 - 0.24, tiltZ: 0.14, speed: 0.22 },
    { name: 'Middle Astrolabe Ring', radius: 2.05, y: 1.72, tiltX: Math.PI / 2 + 0.16, tiltZ: -0.22, speed: -0.17 },
    { name: 'Outer Astrolabe Ring', radius: 2.58, y: 1.96, tiltX: Math.PI / 2 + 0.34, tiltZ: 0.18, speed: 0.13 },
  ];

  const rings: RingHandle[] = ringConfigs.map((cfg, idx) => {
    const g = new THREE.Group();
    g.position.y = cfg.y;
    root.add(g);

    const ringMat = makeMat(idx === 1 ? '#d4b375' : '#cca15e', 0.82, 0.24, '#0c6864', 0.18);
    const ringMesh = addMesh(new THREE.TorusGeometry(cfg.radius, 0.026, 12, 128), ringMat, 0, 0, 0, g);
    ringMesh.rotation.x = cfg.tiltX;
    ringMesh.rotation.z = cfg.tiltZ;
    ringMesh.userData.interactType = 'ring';
    ringMesh.userData.ringIndex = idx;

    // Generous invisible hitbox torus so clicking a ring always registers cleanly
    const ringHit = new THREE.Mesh(
      new THREE.TorusGeometry(cfg.radius, 0.14, 8, 48),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    ringHit.rotation.copy(ringMesh.rotation);
    ringHit.userData.interactType = 'ring';
    ringHit.userData.ringIndex = idx;
    ringHit.userData.noInspect = true;
    g.add(ringHit);

    const tickGroup = new THREE.Group();
    tickGroup.rotation.copy(ringMesh.rotation);
    g.add(tickGroup);
    for (let i = 0; i < 36; i++) {
      const a = (i * Math.PI * 2) / 36;
      const tick = addMesh(
        new THREE.BoxGeometry(0.022, i % 3 === 0 ? 0.14 : 0.065, 0.022),
        brass,
        Math.cos(a) * cfg.radius,
        Math.sin(a) * cfg.radius,
        0,
        tickGroup
      );
      tick.rotation.z = a - Math.PI / 2;
      tick.userData.interactType = 'ring';
      tick.userData.ringIndex = idx;
    }

    return {
      index: idx,
      name: cfg.name,
      group: g,
      ringMesh,
      material: ringMat,
      baseTiltX: cfg.tiltX,
      baseTiltZ: cfg.tiltZ,
      speed: cfg.speed,
      locked: false,
    };
  });

  // 4. Ambient Floating Crystals around the Observatory
  const floatingCrystals: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.35;
    const r = 4.35 + (i % 3) * 0.65;
    const c = addMesh(
      new THREE.OctahedronGeometry(0.14 + (i % 3) * 0.04),
      i % 2 === 0 ? teal : gold,
      Math.cos(a) * r,
      1.15 + (i % 4) * 0.55,
      Math.sin(a) * r,
      root
    );
    c.scale.set(0.7, 1.5, 0.7);
    c.userData.baseY = c.position.y;
    c.userData.phase = i * 1.1;
    floatingCrystals.push(c);
  }

  // 5. Golden Celestial Dust + Deep Starfield
  const dustCount = 1400;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 24;
    dustPos[i * 3 + 1] = Math.random() * 11 - 1.5;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 24;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: '#ffd996',
      size: 0.032,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  dust.userData.noInspect = true;
  scene.add(dust);

  const starCount = 900;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const r = 32 + Math.random() * 16;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      color: '#d8e9ff',
      size: 0.09,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  stars.userData.noInspect = true;
  scene.add(stars);

  // 6. Core Arcane Light + Automaton Assembly Container
  const coreLight = new THREE.PointLight('#38ffe2', 6.5, 9);
  coreLight.position.set(0, 2.15, 0);
  root.add(coreLight);

  const automatonRoot = new THREE.Group();
  automatonRoot.position.set(0, 0.86, 0);
  root.add(automatonRoot);

  // Procedural fallback parts (replaced seamlessly when real Hi3D segmented parts load)
  const parts: AssemblyPart[] = [];
  const fallbackSpecs: Array<{
    label: string;
    pos: [number, number, number];
    geo: THREE.BufferGeometry;
    mat: THREE.Material;
  }> = [
    { label: 'Crown Head', pos: [0, 2.2, 0], geo: new THREE.IcosahedronGeometry(0.36, 1), mat: gold },
    { label: 'Arcane Core Torso', pos: [0, 1.38, 0], geo: new THREE.OctahedronGeometry(0.56, 1), mat: darkStone },
    { label: 'Left Pauldron', pos: [-0.72, 1.66, 0], geo: new THREE.SphereGeometry(0.28, 16, 12), mat: brass },
    { label: 'Right Pauldron', pos: [0.72, 1.66, 0], geo: new THREE.SphereGeometry(0.28, 16, 12), mat: brass },
    { label: 'Left Gauntlet', pos: [-0.96, 1.02, 0.08], geo: new THREE.CapsuleGeometry(0.15, 0.55, 4, 8), mat: darkStone },
    { label: 'Right Gauntlet', pos: [0.96, 1.02, 0.08], geo: new THREE.CapsuleGeometry(0.15, 0.55, 4, 8), mat: darkStone },
    { label: 'Reliquary Greaves', pos: [0, 0.44, 0], geo: new THREE.CylinderGeometry(0.36, 0.5, 0.78, 8), mat: gold },
  ];

  const centerRef = new THREE.Vector3(0, 1.32, 0);
  fallbackSpecs.forEach((spec, idx) => {
    const g = new THREE.Group();
    const m = addMesh(spec.geo, spec.mat, 0, 0, 0, g);
    m.userData.partId = `fallback_${idx}`;
    const targetPos = new THREE.Vector3(...spec.pos);
    const explodeDir = targetPos.clone().sub(centerRef);
    if (explodeDir.lengthSq() < 0.04) explodeDir.set(0, 0.35, 0.4);
    explodeDir.normalize();
    explodeDir.y = Math.max(explodeDir.y, -0.15);

    const angle = (idx / fallbackSpecs.length) * Math.PI * 2 + 0.4;
    const orbitPos = new THREE.Vector3(Math.cos(angle) * 2.85, 1.55 + (idx % 3) * 0.52, Math.sin(angle) * 2.85);
    g.position.copy(orbitPos);
    g.userData.partId = `fallback_${idx}`;
    automatonRoot.add(g);

    parts.push({
      id: `fallback_${idx}`,
      label: spec.label,
      group: g,
      targetPos,
      explodeDir,
      orbitPos,
      orbitPhase: idx * 0.9,
      locked: false,
      lockAnim: 0,
    });
  });

  const sparks = createSparkSystem(scene);

  return {
    root,
    proceduralShrine,
    hi3dShrineSlot,
    reliefSocket,
    proceduralMedallion,
    hi3dReliefSlot,
    alignmentBeam,
    beaconCrystal,
    beaconLight,
    coreLight,
    rings,
    floatingCrystals,
    automatonRoot,
    dust,
    stars,
    sparks,
    parts,
  };
}
