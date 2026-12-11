import * as THREE from 'three';
import type { InspectorMode } from './types';

const originalMaterials = new WeakMap<THREE.Mesh, THREE.Material | THREE.Material[]>();

const clayMaterial = new THREE.MeshStandardMaterial({
  color: '#ded4c6',
  roughness: 0.86,
  metalness: 0.04,
});

const wireMaterial = new THREE.MeshStandardMaterial({
  color: '#0a1622',
  emissive: '#29f0df',
  emissiveIntensity: 1.15,
  roughness: 0.4,
  metalness: 0.2,
  wireframe: true,
});

const depthMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
  },
  vertexShader: `
    varying vec3 vNormalView;
    varying vec3 vPosView;
    varying vec3 vWorldPos;
    void main() {
      vNormalView = normalize(normalMatrix * normal);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vec4 vp = viewMatrix * wp;
      vPosView = vp.xyz;
      gl_Position = projectionMatrix * vp;
    }
  `,
  fragmentShader: `
    uniform float uTime;
    varying vec3 vNormalView;
    varying vec3 vPosView;
    varying vec3 vWorldPos;
    void main() {
      float h = clamp((vWorldPos.y + 1.2) / 5.0, 0.0, 1.0);
      float contour = smoothstep(0.90, 0.99, 0.5 + 0.5 * cos(vWorldPos.y * 28.0 - uTime * 1.1));
      float fresnel = pow(1.0 - clamp(abs(dot(normalize(vNormalView), normalize(-vPosView))), 0.0, 1.0), 2.8);
      float shade = 0.45 + 0.55 * clamp(dot(normalize(vNormalView), normalize(vec3(-0.4, 0.7, 0.6))), 0.0, 1.0);
      vec3 low = vec3(0.01, 0.025, 0.08);
      vec3 mid = vec3(0.02, 0.11, 0.22);
      vec3 high = vec3(0.42, 0.17, 0.03);
      vec3 base = (h < 0.5 ? mix(low, mid, h * 2.0) : mix(mid, high, (h - 0.5) * 2.0)) * shade;
      vec3 col = base + vec3(0.06, 0.55, 0.58) * (contour * 0.65 + fresnel * 0.45);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});

export function updateShaderUniforms(elapsed: number): void {
  depthMaterial.uniforms.uTime.value = elapsed;
}

export function applyInspectorMode(root: THREE.Object3D, mode: InspectorMode): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData.noInspect) return;
    if (!originalMaterials.has(obj)) {
      originalMaterials.set(obj, obj.material);
    }
    if (mode === 'pbr') {
      obj.material = originalMaterials.get(obj)!;
    } else if (mode === 'clay') {
      obj.material = clayMaterial;
    } else if (mode === 'wire') {
      obj.material = wireMaterial;
    } else {
      obj.material = depthMaterial;
    }
  });
}

export function createSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(56, 32, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        float y = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 nadir = vec3(0.003, 0.005, 0.014);
        vec3 horizon = vec3(0.014, 0.024, 0.052);
        vec3 zenith = vec3(0.003, 0.006, 0.018);
        vec3 col = y < 0.48
          ? mix(nadir, horizon, smoothstep(0.0, 0.48, y))
          : mix(horizon, zenith, smoothstep(0.48, 1.0, y));
        float nebula = pow(max(0.0, dot(normalize(vDir), normalize(vec3(-0.45, 0.25, -0.75)))), 4.0);
        float glow = pow(max(0.0, dot(normalize(vDir), normalize(vec3(0.55, 0.1, 0.65)))), 5.0);
        col += vec3(0.008, 0.045, 0.06) * nebula * 0.65;
        col += vec3(0.055, 0.03, 0.01) * glow * 0.45;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.userData.noInspect = true;
  return dome;
}
