import * as THREE from 'three';
import type { ScenePart, SceneSpec } from './schema';

export interface BuiltPartEntry {
  part: ScenePart;
  mesh: THREE.Mesh;
}

export interface BuiltSceneAssembly {
  group: THREE.Group;
  entries: BuiltPartEntry[];
  dispose: () => void;
}

let cachedMicroGrainTexture: THREE.CanvasTexture | null = null;
let cachedContactShadowTexture: THREE.CanvasTexture | null = null;

export function getMicroGrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedMicroGrainTexture) return cachedMicroGrainTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    let seed = 1337;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const v = 112 + (seed % 32);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.min(4, maxAnisotropy);
  cachedMicroGrainTexture = tex;
  return tex;
}

export function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadowTexture) return cachedContactShadowTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.48,
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedContactShadowTexture = tex;
  return tex;
}

function createBevelBoxGeometry(
  width: number,
  height: number,
  depth: number,
  bevelSize: number,
): THREE.BufferGeometry {
  const b = Math.min(bevelSize, Math.min(width, height, depth) * 0.28);
  const innerW = Math.max(0.02, width - b * 2);
  const innerH = Math.max(0.02, height - b * 2);
  const innerD = Math.max(0.02, depth - b * 2);

  const shape = new THREE.Shape();
  const hw = innerW / 2;
  const hh = innerH / 2;
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function createLatheVaseGeometry(
  diameter: number,
  height: number,
  radialSegments: number,
): THREE.BufferGeometry {
  const r = diameter / 2;
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(r * 0.56, 0.0),
    new THREE.Vector2(r * 0.68, height * 0.12),
    new THREE.Vector2(r * 0.96, height * 0.36),
    new THREE.Vector2(r * 0.88, height * 0.62),
    new THREE.Vector2(r * 0.52, height * 0.78),
    new THREE.Vector2(r * 0.44, height * 0.9),
    new THREE.Vector2(r * 0.54, height * 0.98),
    new THREE.Vector2(r * 0.46, height),
    new THREE.Vector2(r * 0.36, height * 0.92),
  ];
  const geo = new THREE.LatheGeometry(profile, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

export function createPartGeometry(part: ScenePart): THREE.BufferGeometry {
  const [sx, sy, sz] = part.size;
  const segs = part.radialSegments ?? 32;

  switch (part.geometry) {
    case 'bevel_box':
      return createBevelBoxGeometry(sx, sy, sz, part.bevel ?? 0.08);
    case 'box':
      return new THREE.BoxGeometry(sx, sy, sz);
    case 'sphere':
      return new THREE.SphereGeometry(sx / 2, segs, Math.max(12, Math.round(segs * 0.75)));
    case 'cylinder':
      return new THREE.CylinderGeometry(sx / 2, sz / 2, sy, segs);
    case 'cone':
      return new THREE.ConeGeometry(sx / 2, sy, segs);
    case 'torus':
      return new THREE.TorusGeometry(sx / 2, Math.max(0.025, sy), 18, Math.max(24, segs));
    case 'torus_knot':
      return new THREE.TorusKnotGeometry(sx * 0.34, sx * 0.1, 88, 16, 2, 3);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(sx / 2, 1);
    case 'capsule':
      return new THREE.CapsuleGeometry(sx / 2, Math.max(0.05, sy - sx), 8, Math.max(16, segs));
    case 'plane': {
      const plane = new THREE.PlaneGeometry(sx, sz);
      plane.rotateX(-Math.PI / 2);
      return plane;
    }
    case 'lathe_vase':
      return createLatheVaseGeometry(sx, sy, Math.max(24, segs));
    default:
      return createBevelBoxGeometry(sx, sy, sz, 0.08);
  }
}

export function buildSceneAssembly(
  spec: SceneSpec,
  isSoftwareGl: boolean,
  maxAnisotropy: number,
): BuiltSceneAssembly {
  const group = new THREE.Group();
  group.name = spec.title;

  const entries: BuiltPartEntry[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const grainTex = getMicroGrainTexture(maxAnisotropy);

  for (const part of spec.parts) {
    const geometry = createPartGeometry(part);
    geometries.push(geometry);

    const isGlassLike = Boolean(part.material.transparent && (part.material.opacity ?? 1) < 0.95);
    const material = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(part.material.color),
      roughness: part.material.roughness,
      metalness: part.material.metalness,
      clearcoat: part.material.clearcoat ?? 0,
      clearcoatRoughness: 0.14,
      emissive: part.material.emissive ? new THREE.Color(part.material.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: part.material.emissiveIntensity ?? 0,
      transparent: isGlassLike,
      opacity: isGlassLike ? (isSoftwareGl ? Math.max(0.35, part.material.opacity ?? 0.5) : (part.material.opacity ?? 0.6)) : 1,
      depthWrite: !isGlassLike,
      wireframe: Boolean(part.material.wireframe),
      bumpMap: part.material.roughness >= 0.45 ? grainTex : null,
      bumpScale: part.material.roughness >= 0.45 ? 0.012 : 0,
    });
    materials.push(material);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = part.name;
    mesh.castShadow = !isSoftwareGl && part.castShadow !== false;
    mesh.receiveShadow = !isSoftwareGl && part.receiveShadow !== false;
    if (isGlassLike) {
      mesh.renderOrder = 4;
    }

    group.add(mesh);
    entries.push({ part, mesh });
  }

  return {
    group,
    entries,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
