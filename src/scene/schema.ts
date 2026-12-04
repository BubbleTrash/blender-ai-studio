export type Vec3 = [number, number, number];

export type PrimitiveType =
  | 'bevel_box'
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'torus_knot'
  | 'icosahedron'
  | 'capsule'
  | 'plane'
  | 'lathe_vase';

export type AnimationType = 'none' | 'spin' | 'orbit' | 'bob' | 'sway';
export type AxisName = 'x' | 'y' | 'z';

export interface MaterialSpec {
  color: string;
  roughness: number;
  metalness: number;
  emissive?: string;
  emissiveIntensity?: number;
  clearcoat?: number;
  transparent?: boolean;
  opacity?: number;
  wireframe?: boolean;
}

export interface AnimationSpec {
  type: AnimationType;
  axis: AxisName;
  revolutions?: number;
  amplitude?: number;
  orbitRadius?: number;
  phaseOffset?: number;
}

export interface ScenePart {
  id: string;
  name: string;
  geometry: PrimitiveType;
  size: Vec3;
  position: Vec3;
  rotationDeg: Vec3;
  material: MaterialSpec;
  bevel?: number;
  radialSegments?: number;
  animation?: AnimationSpec;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface LightSpec {
  type: 'sun' | 'point' | 'rim';
  color: string;
  intensity: number;
  position: Vec3;
}

export interface CameraSpec {
  position: Vec3;
  target: Vec3;
  fov: number;
}

export interface RenderSettings {
  engine: 'CYCLES' | 'EEVEE';
  samples: number;
  resolutionX: number;
  resolutionY: number;
  frameStart: number;
  frameEnd: number;
  fps: number;
  outputFormat: 'MP4' | 'GLB';
}

export interface SceneSpec {
  id: string;
  title: string;
  description: string;
  background: string;
  showGrid: boolean;
  parts: ScenePart[];
  lights: LightSpec[];
  camera: CameraSpec;
  render: RenderSettings;
}

const VALID_GEOMETRIES = new Set<PrimitiveType>([
  'bevel_box',
  'box',
  'sphere',
  'cylinder',
  'cone',
  'torus',
  'torus_knot',
  'icosahedron',
  'capsule',
  'plane',
  'lathe_vase',
]);

const VALID_ANIMATIONS = new Set<AnimationType>(['none', 'spin', 'orbit', 'bob', 'sway']);
const VALID_AXES = new Set<AxisName>(['x', 'y', 'z']);

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function sanitizeHexColor(value: unknown, fallback = '#b4bcc8'): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function sanitizeVec3(value: unknown, fallback: Vec3, min = -50, max = 50): Vec3 {
  if (!Array.isArray(value) || value.length < 3) return [...fallback];
  return [
    clamp(Number(value[0]), min, max),
    clamp(Number(value[1]), min, max),
    clamp(Number(value[2]), min, max),
  ];
}

export function validateAndNormalizeSceneSpec(raw: unknown, fallback?: SceneSpec): SceneSpec {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const rawParts = Array.isArray(input.parts) ? input.parts : [];
  const parts: ScenePart[] = rawParts.slice(0, 32).map((item, idx) => {
    const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const matRaw = (p.material && typeof p.material === 'object'
      ? p.material
      : {}) as Record<string, unknown>;
    const animRaw = (p.animation && typeof p.animation === 'object'
      ? p.animation
      : undefined) as Record<string, unknown> | undefined;

    const geometry: PrimitiveType = VALID_GEOMETRIES.has(p.geometry as PrimitiveType)
      ? (p.geometry as PrimitiveType)
      : 'bevel_box';

    const size = sanitizeVec3(p.size, [1, 1, 1], 0.04, 24);
    const position = sanitizeVec3(p.position, [0, size[1] / 2, 0], -30, 30);
    const rotationDeg = sanitizeVec3(p.rotationDeg, [0, 0, 0], -360, 360);

    const animType: AnimationType =
      animRaw && VALID_ANIMATIONS.has(animRaw.type as AnimationType)
        ? (animRaw.type as AnimationType)
        : 'none';

    const animAxis: AxisName =
      animRaw && VALID_AXES.has(animRaw.axis as AxisName) ? (animRaw.axis as AxisName) : 'y';

    return {
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `part-${idx + 1}`,
      name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `Mesh ${idx + 1}`,
      geometry,
      size,
      position,
      rotationDeg,
      bevel: p.bevel !== undefined ? clamp(Number(p.bevel), 0.01, 0.4) : 0.08,
      radialSegments:
        p.radialSegments !== undefined ? Math.round(clamp(Number(p.radialSegments), 6, 48)) : 32,
      material: {
        color: sanitizeHexColor(matRaw.color, '#9aa3b2'),
        roughness: clamp(
          matRaw.roughness !== undefined ? Number(matRaw.roughness) : 0.45,
          0.04,
          1.0,
        ),
        metalness: clamp(
          matRaw.metalness !== undefined ? Number(matRaw.metalness) : 0.2,
          0.0,
          1.0,
        ),
        emissive: matRaw.emissive ? sanitizeHexColor(matRaw.emissive, '#000000') : undefined,
        emissiveIntensity:
          matRaw.emissiveIntensity !== undefined
            ? clamp(Number(matRaw.emissiveIntensity), 0, 4)
            : 0,
        clearcoat:
          matRaw.clearcoat !== undefined ? clamp(Number(matRaw.clearcoat), 0, 1) : 0,
        transparent: Boolean(matRaw.transparent),
        opacity:
          matRaw.opacity !== undefined ? clamp(Number(matRaw.opacity), 0.1, 1) : 1,
        wireframe: Boolean(matRaw.wireframe),
      },
      animation:
        animType === 'none'
          ? undefined
          : {
              type: animType,
              axis: animAxis,
              revolutions:
                animRaw?.revolutions !== undefined
                  ? clamp(Number(animRaw.revolutions), -4, 4)
                  : 1,
              amplitude:
                animRaw?.amplitude !== undefined
                  ? clamp(Number(animRaw.amplitude), 0.02, 4)
                  : 0.25,
              orbitRadius:
                animRaw?.orbitRadius !== undefined
                  ? clamp(Number(animRaw.orbitRadius), 0.2, 12)
                  : 2,
              phaseOffset:
                animRaw?.phaseOffset !== undefined
                  ? clamp(Number(animRaw.phaseOffset), -Math.PI * 2, Math.PI * 2)
                  : 0,
            },
      castShadow: p.castShadow !== false,
      receiveShadow: p.receiveShadow !== false,
    };
  });

  const finalParts: ScenePart[] =
    parts.length > 0
      ? parts
      : fallback?.parts ?? [
          {
            id: 'default-cube',
            name: 'Bevel Cube',
            geometry: 'bevel_box',
            size: [2, 2, 2],
            position: [0, 1, 0],
            rotationDeg: [0, 0, 0],
            bevel: 0.12,
            material: { color: '#7b8798', roughness: 0.35, metalness: 0.4 },
            animation: { type: 'spin', axis: 'y', revolutions: 1 },
            castShadow: true,
            receiveShadow: true,
          },
        ];

  const rawLights = Array.isArray(input.lights) ? input.lights : [];
  const lights: LightSpec[] = rawLights.slice(0, 4).map((l) => {
    const obj = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
    const type =
      obj.type === 'point' || obj.type === 'rim' || obj.type === 'sun' ? obj.type : 'sun';
    return {
      type,
      color: sanitizeHexColor(obj.color, '#fff3e0'),
      intensity: clamp(Number(obj.intensity ?? 2.2), 0.2, 6),
      position: sanitizeVec3(obj.position, [5, 10, 5], -30, 30),
    };
  });

  const finalLights: LightSpec[] =
    lights.length > 0
      ? lights
      : fallback?.lights ?? [
          { type: 'sun', color: '#fff3e0', intensity: 2.6, position: [5, 10, 5] },
          { type: 'rim', color: '#8ab4f8', intensity: 1.4, position: [-6, 5, -5] },
        ];

  const camRaw = (input.camera && typeof input.camera === 'object'
    ? input.camera
    : {}) as Record<string, unknown>;
  const camera: CameraSpec = {
    position: sanitizeVec3(camRaw.position, fallback?.camera.position ?? [5.4, 3.8, 5.4], -40, 40),
    target: sanitizeVec3(camRaw.target, fallback?.camera.target ?? [0, 1.1, 0], -20, 20),
    fov: clamp(Number(camRaw.fov ?? fallback?.camera.fov ?? 42), 20, 85),
  };

  const renderRaw = (input.render && typeof input.render === 'object'
    ? input.render
    : {}) as Record<string, unknown>;
  const frameStart = Math.round(clamp(Number(renderRaw.frameStart ?? 1), 1, 240));
  const frameEnd = Math.round(
    clamp(Number(renderRaw.frameEnd ?? 48), frameStart + 1, 240),
  );

  const render: RenderSettings = {
    engine: renderRaw.engine === 'EEVEE' ? 'EEVEE' : 'CYCLES',
    samples: Math.round(clamp(Number(renderRaw.samples ?? 16), 4, 256)),
    resolutionX: Math.round(clamp(Number(renderRaw.resolutionX ?? 720), 256, 1920)),
    resolutionY: Math.round(clamp(Number(renderRaw.resolutionY ?? 720), 256, 1920)),
    frameStart,
    frameEnd,
    fps: Math.round(clamp(Number(renderRaw.fps ?? 24), 12, 60)),
    outputFormat: renderRaw.outputFormat === 'GLB' ? 'GLB' : 'MP4',
  };

  return {
    id:
      typeof input.id === 'string' && input.id.trim()
        ? input.id.trim()
        : fallback?.id ?? `scene-${Date.now()}`,
    title:
      typeof input.title === 'string' && input.title.trim()
        ? input.title.trim().slice(0, 64)
        : fallback?.title ?? 'Untitled 3D Scene',
    description:
      typeof input.description === 'string' && input.description.trim()
        ? input.description.trim().slice(0, 220)
        : fallback?.description ?? 'Procedural 3D scene ready for headless Blender rendering.',
    background: sanitizeHexColor(input.background, fallback?.background ?? '#16191e'),
    showGrid: input.showGrid !== false,
    parts: finalParts,
    lights: finalLights,
    camera,
    render,
  };
}

export function evaluatePartTransformAtFrame(
  part: ScenePart,
  frame: number,
  frameStart: number,
  frameEnd: number,
): { position: Vec3; rotationRad: Vec3 } {
  const span = Math.max(1, frameEnd - frameStart);
  const clampedFrame = clamp(frame, frameStart, frameEnd);
  const t = (clampedFrame - frameStart) / span;
  const degToRad = Math.PI / 180;

  const position: Vec3 = [...part.position];
  const rotationRad: Vec3 = [
    part.rotationDeg[0] * degToRad,
    part.rotationDeg[1] * degToRad,
    part.rotationDeg[2] * degToRad,
  ];

  const anim = part.animation;
  if (!anim || anim.type === 'none') {
    return { position, rotationRad };
  }

  const phase = anim.phaseOffset ?? 0;
  const angle = t * Math.PI * 2 * (anim.revolutions ?? 1) + phase;
  const axisIdx = anim.axis === 'x' ? 0 : anim.axis === 'y' ? 1 : 2;

  if (anim.type === 'spin') {
    rotationRad[axisIdx] += angle;
  } else if (anim.type === 'bob') {
    const amp = anim.amplitude ?? 0.25;
    position[axisIdx] += Math.sin(angle) * amp;
  } else if (anim.type === 'sway') {
    const amp = anim.amplitude ?? 0.35;
    rotationRad[axisIdx] += Math.sin(angle) * amp;
  } else if (anim.type === 'orbit') {
    const radius = anim.orbitRadius ?? Math.hypot(part.position[0], part.position[2]);
    const baseAngle = Math.atan2(part.position[2], part.position[0]);
    const theta = baseAngle + angle;
    position[0] = Math.cos(theta) * radius;
    position[2] = Math.sin(theta) * radius;
    rotationRad[1] -= angle;
  }

  return { position, rotationRad };
}
