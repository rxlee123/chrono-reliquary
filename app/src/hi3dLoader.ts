import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AssemblyPart, Hi3DManifest } from './types';
import type { WorldHandles } from './world';

const gltfLoader = new GLTFLoader();

function loadGLTF(url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => reject(err)
    );
  });
}

function enableShadows(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function prettifyPartName(raw: string, index: number, centroidY: number, centroidX: number): string {
  const cleaned = raw
    .replace(/\.glb$/i, '')
    .replace(/^part[_\-\s]*\d*[_\-\s]*/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();

  const prettyMap: Record<string, string> = {
    head: 'Crown Head',
    torso: 'Arcane Core Torso',
    'left arm': 'Left Gauntlet Arm',
    'right arm': 'Right Gauntlet Arm',
    'left leg': 'Left Reliquary Greave',
    'right leg': 'Right Reliquary Greave',
  };
  const mapped = prettyMap[cleaned.toLowerCase()];
  if (mapped) return mapped;

  if (cleaned && !/^(mesh|node|object|primitive|scene|glb\d*|split\d*|geometry)(\s*\d+)?$/i.test(cleaned)) {
    return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  // Spatial semantic fallback naming based on normalized height & side
  if (centroidY > 2.05) return 'Crown Head';
  if (centroidY > 1.52 && Math.abs(centroidX) > 0.35) {
    return centroidX < 0 ? 'Left Pauldron & Arm' : 'Right Pauldron & Arm';
  }
  if (centroidY > 1.15 && Math.abs(centroidX) <= 0.35) return 'Arcane Core Torso';
  if (centroidY > 0.85 && Math.abs(centroidX) > 0.35) {
    return centroidX < 0 ? 'Left Gauntlet' : 'Right Gauntlet';
  }
  if (centroidY <= 0.95 && Math.abs(centroidX) > 0.16) {
    return centroidX < 0 ? 'Left Greave' : 'Right Greave';
  }
  return `Segmented Part ${index + 1}`;
}

export async function loadHi3DManifest(): Promise<Hi3DManifest> {
  const res = await fetch('./assets/hi3d/manifest.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Failed to fetch manifest (${res.status})`);
  return (await res.json()) as Hi3DManifest;
}

export async function hydrateHi3DAssets(
  manifest: Hi3DManifest,
  world: WorldHandles,
  onStatus?: (text: string) => void
): Promise<{ loadedParts: number; loadedShrine: boolean; loadedRelief: boolean }> {
  let loadedShrine = false;
  let loadedRelief = false;
  let loadedParts = 0;

  // 1. Floating Shrine Island Pedestal
  if (manifest.shrineUrl) {
    try {
      onStatus?.('Loading Hi3D Floating Observatory…');
      const shrineScene = await loadGLTF(manifest.shrineUrl);
      enableShadows(shrineScene);
      // Level the isometric-tilted shrine dais dead-flat & center its circular recess at (0, 0.72, 0)
      shrineScene.rotation.x = -0.295;
      shrineScene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(shrineScene);
      const size = box.getSize(new THREE.Vector3());
      const xzSpan = Math.max(size.x, size.z, 0.001);
      const scale = 7.4 / xzSpan;
      shrineScene.scale.setScalar(scale);
      shrineScene.position.set(
        0,
        0.72 - 0.218 * scale,
        0.0778 * scale
      );
      world.hi3dShrineSlot.clear();
      world.hi3dShrineSlot.add(shrineScene);
      world.proceduralShrine.visible = false;
      loadedShrine = true;
    } catch (err) {
      console.warn('[Hi3D] Shrine load failed, keeping procedural plinth:', err);
    }
  }

  // 2. Star-Map Relief Medallion
  if (manifest.reliefUrl) {
    try {
      onStatus?.('Loading Hi3D Star-Map Medallion…');
      const medScene = await loadGLTF(manifest.reliefUrl);
      enableShadows(medScene);
      medScene.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(medScene);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      // If medallion generated standing upright (tall Y, thin Z), lay it flat on the dais!
      if (rawSize.y > rawSize.z * 1.7) {
        medScene.rotation.x = -Math.PI / 2;
      } else if (rawSize.y > rawSize.x * 1.7) {
        medScene.rotation.z = Math.PI / 2;
      }
      medScene.updateMatrixWorld(true);
      const flatBox = new THREE.Box3().setFromObject(medScene);
      const flatSize = flatBox.getSize(new THREE.Vector3());
      const flatCenter = flatBox.getCenter(new THREE.Vector3());
      const diameter = Math.max(flatSize.x, flatSize.z, 0.001);
      const scale = 2.68 / diameter;
      const wrapper = new THREE.Group();
      wrapper.add(medScene);
      medScene.position.set(-flatCenter.x, -flatBox.min.y, -flatCenter.z);
      wrapper.scale.setScalar(scale);
      wrapper.position.y = -0.02;
      wrapper.traverse((c) => {
        c.userData.interactType = 'medallion';
      });
      world.hi3dReliefSlot.clear();
      world.hi3dReliefSlot.add(wrapper);
      world.proceduralMedallion.visible = false;
      loadedRelief = true;
    } catch (err) {
      console.warn('[Hi3D] Relief medallion load failed, keeping procedural medallion:', err);
    }
  }

  // 3. Hero Automaton: Prefer Hi3D Model Segmentation parts, else single Automaton GLB
  const segList = manifest.segmentedParts ?? [];
  const rawPartEntries: Array<{ name: string; object: THREE.Object3D }> = [];

  if (segList.length > 0) {
    onStatus?.(`Loading ${segList.length} Hi3D segmented parts…`);
    const loaded = await Promise.all(
      segList.map(async (entry) => {
        const scene = await loadGLTF(entry.url);
        return { name: entry.name, scene };
      })
    );

    if (loaded.length === 1) {
      // Hi3D sometimes packs all segmented parts into one multi-mesh GLB!
      const single = loaded[0].scene;
      single.updateMatrixWorld(true);
      const meshes: THREE.Mesh[] = [];
      single.traverse((child) => {
        if (child instanceof THREE.Mesh) meshes.push(child);
      });
      if (meshes.length >= 2) {
        meshes.forEach((m, idx) => {
          const clone = m.clone();
          clone.applyMatrix4(m.matrixWorld);
          rawPartEntries.push({ name: m.name || `Part ${idx + 1}`, object: clone });
        });
      } else {
        rawPartEntries.push({ name: loaded[0].name, object: single });
      }
    } else {
      loaded.forEach((item) => {
        rawPartEntries.push({ name: item.name, object: item.scene });
      });
    }
  } else if (manifest.automatonUrl) {
    onStatus?.('Loading Hi3D Hero Automaton…');
    const autoScene = await loadGLTF(manifest.automatonUrl);
    autoScene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    autoScene.traverse((child) => {
      if (child instanceof THREE.Mesh) meshes.push(child);
    });
    if (meshes.length >= 2) {
      meshes.forEach((m, idx) => {
        const clone = m.clone();
        clone.applyMatrix4(m.matrixWorld);
        rawPartEntries.push({ name: m.name || `Part ${idx + 1}`, object: clone });
      });
    } else {
      rawPartEntries.push({ name: 'Arcane Guardian', object: autoScene });
    }
  }

  if (rawPartEntries.length > 0) {
    // Compute combined bounding box across all parts in their shared coordinate space
    const combinedBox = new THREE.Box3();
    rawPartEntries.forEach((entry) => {
      entry.object.updateMatrixWorld(true);
      combinedBox.expandByObject(entry.object);
    });

    const totalSize = combinedBox.getSize(new THREE.Vector3());
    const totalCenter = combinedBox.getCenter(new THREE.Vector3());
    const scale = 2.75 / Math.max(totalSize.y, 0.001);
    const assemblyCenter = new THREE.Vector3(0, 1.38, 0);

    // Clear procedural fallback parts
    world.automatonRoot.clear();
    world.parts.length = 0;

    rawPartEntries.forEach((entry, idx) => {
      enableShadows(entry.object);
      const partBox = new THREE.Box3().setFromObject(entry.object);
      const partCenterRaw = partBox.getCenter(new THREE.Vector3());

      // Normalized target position of this part's centroid relative to automatonRoot
      const targetPos = new THREE.Vector3(
        (partCenterRaw.x - totalCenter.x) * scale,
        (partCenterRaw.y - combinedBox.min.y) * scale + 0.06,
        (partCenterRaw.z - totalCenter.z) * scale
      );

      // Wrap part so its pivot sits cleanly at its own centroid
      const pivotGroup = new THREE.Group();
      const innerHolder = new THREE.Group();
      innerHolder.scale.setScalar(scale);
      innerHolder.position.set(
        -partCenterRaw.x * scale,
        -partCenterRaw.y * scale,
        -partCenterRaw.z * scale
      );
      innerHolder.add(entry.object);
      pivotGroup.add(innerHolder);

      const partId = `hi3d_part_${idx}`;
      const label = prettifyPartName(entry.name, idx, targetPos.y, targetPos.x);
      pivotGroup.userData.partId = partId;
      pivotGroup.traverse((c) => {
        c.userData.partId = partId;
        c.userData.interactType = 'part';
      });

      // Radial outward explode direction from automaton core
      const explodeDir = targetPos.clone().sub(assemblyCenter);
      if (explodeDir.lengthSq() < 0.04) {
        const fallbackA = (idx / Math.max(rawPartEntries.length, 1)) * Math.PI * 2;
        explodeDir.set(Math.cos(fallbackA) * 0.6, 0.5, Math.sin(fallbackA) * 0.6);
      }
      explodeDir.normalize();
      explodeDir.y = Math.max(explodeDir.y, -0.08) + 0.16;
      explodeDir.normalize();

      // Sculptural orbit position around the observatory
      const angle = (idx / Math.max(rawPartEntries.length, 1)) * Math.PI * 2 + 0.45;
      const radius = 2.75 + (idx % 2) * 0.55;
      const orbitPos = new THREE.Vector3(
        Math.cos(angle) * radius,
        1.45 + (idx % 3) * 0.55,
        Math.sin(angle) * radius
      );

      pivotGroup.position.copy(orbitPos);
      world.automatonRoot.add(pivotGroup);

      world.parts.push({
        id: partId,
        label,
        group: pivotGroup,
        targetPos,
        explodeDir,
        orbitPos,
        orbitPhase: idx * 0.85,
        locked: false,
        lockAnim: 0,
      });
    });

    loadedParts = world.parts.length;
  }

  return { loadedParts, loadedShrine, loadedRelief };
}
