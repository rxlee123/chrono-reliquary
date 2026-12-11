import type * as THREE from 'three';

export type InspectorMode = 'pbr' | 'clay' | 'wire' | 'thermal';

export interface SegmentedPartEntry {
  name: string;
  url: string;
  bytes?: number;
}

export interface Hi3DManifest {
  mode?: string;
  modelVersion?: string;
  automatonUrl?: string | null;
  segmentedParts?: SegmentedPartEntry[];
  reliefUrl?: string | null;
  reliefDepthUrl?: string | null;
  shrineUrl?: string | null;
  toolCalls?: string[];
  creditsSpent?: number;
  remainingPoints?: number;
  tasks?: Record<
    string,
    {
      task_id?: string | null;
      status?: string | null;
      model_page_url?: string | null;
    }
  >;
}

export interface AssemblyPart {
  id: string;
  label: string;
  group: THREE.Group;
  targetPos: THREE.Vector3;
  explodeDir: THREE.Vector3;
  orbitPos: THREE.Vector3;
  orbitPhase: number;
  locked: boolean;
  lockAnim: number;
}

export interface CinemaActionState {
  cameraPos: THREE.Vector3;
  cameraTarget: THREE.Vector3;
  explode: number;
  shader: InspectorMode;
  medallionAligned: boolean;
  medallionAngle: number;
  ringsLocked: number;
  partsLockedCount: number;
  awakened: boolean;
  caption: string;
}
