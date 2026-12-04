import {
  clamp,
  validateAndNormalizeSceneSpec,
  type PrimitiveType,
  type ScenePart,
  type SceneSpec,
  type Vec3,
} from './schema';

/**
 * Converts Blender Z-up coordinates (x, y, z) to Three.js Y-up coordinates (x, z, -y).
 */
export function blenderToThreeCoords([x, y, z]: Vec3): Vec3 {
  return [Number(x.toFixed(3)), Number(z.toFixed(3)), Number((-y).toFixed(3))];
}

function parseTuple3(source: string, fallback: Vec3): Vec3 {
  const nums = source
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));
  if (nums.length >= 3) {
    return [nums[0], nums[1], nums[2]];
  }
  return [...fallback];
}

function extractNumber(source: string, pattern: RegExp, fallback: number): number {
  const match = source.match(pattern);
  if (!match) return fallback;
  const val = Number(match[1]);
  return Number.isFinite(val) ? val : fallback;
}

const PRIMITIVE_MAP: Record<string, PrimitiveType> = {
  primitive_cube_add: 'bevel_box',
  primitive_uv_sphere_add: 'sphere',
  primitive_ico_sphere_add: 'icosahedron',
  primitive_cylinder_add: 'cylinder',
  primitive_cone_add: 'cone',
  primitive_torus_add: 'torus',
  primitive_plane_add: 'plane',
};

const PALETTE_SWATCHES = ['#6d7a8d', '#d87131', '#aeb8c6', '#c98849', '#5a6675', '#8796aa'];

export function parseBlenderPython(
  code: string,
  fallbackTitle = 'Parsed Blender Script',
): { spec: SceneSpec; warnings: string[] } {
  const warnings: string[] = [];
  const parts: ScenePart[] = [];

  const hasSpinKeyframe =
    /keyframe_insert\s*\(\s*data_path\s*=\s*["']rotation_euler["']/.test(code);
  const hasBobKeyframe =
    /keyframe_insert\s*\(\s*data_path\s*=\s*["']location["']/.test(code);

  const primRegex =
    /bpy\.ops\.mesh\.(primitive_(?:cube|uv_sphere|ico_sphere|cylinder|cone|torus|plane)_add)\s*\(((?:[^()]|\([^()]*\))*)\)/g;

  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = primRegex.exec(code)) !== null) {
    const opName = match[1];
    const args = match[2] ?? '';
    const geometry = PRIMITIVE_MAP[opName] ?? 'bevel_box';

    const locMatch = args.match(/location\s*=\s*\(([^)]+)\)/);
    const blenderLoc = locMatch ? parseTuple3(locMatch[1], [0, 0, 0]) : ([0, 0, 0] as Vec3);
    const threePos = blenderToThreeCoords(blenderLoc);

    let size: Vec3 = [1.8, 1.8, 1.8];
    if (geometry === 'bevel_box' || geometry === 'plane') {
      const s = extractNumber(args, /size\s*=\s*([0-9.]+)/, 2);
      size = [s, s, s];
    } else if (geometry === 'sphere' || geometry === 'icosahedron') {
      const r = extractNumber(args, /radius\s*=\s*([0-9.]+)/, 1);
      size = [r * 2, r * 2, r * 2];
    } else if (geometry === 'cylinder' || geometry === 'cone') {
      const r = extractNumber(args, /radius1?\s*=\s*([0-9.]+)/, 0.8);
      const d = extractNumber(args, /depth\s*=\s*([0-9.]+)/, 1.6);
      size = [r * 2, d, r * 2];
    } else if (geometry === 'torus') {
      const major = extractNumber(args, /major_radius\s*=\s*([0-9.]+)/, 1.0);
      const minor = extractNumber(args, /minor_radius\s*=\s*([0-9.]+)/, 0.25);
      size = [major * 2, minor, major * 2];
    }

    // Lift centered primitives resting at origin so they sit cleanly on the studio floor grid
    if (threePos[1] === 0 && geometry !== 'plane') {
      threePos[1] = Number((size[1] / 2).toFixed(3));
    }

    const swatch = PALETTE_SWATCHES[index % PALETTE_SWATCHES.length];
    parts.push({
      id: `py-mesh-${index + 1}`,
      name: `${opName.replace('primitive_', '').replace('_add', '').replace('_', ' ')} ${index + 1}`,
      geometry,
      size,
      position: threePos,
      rotationDeg: [0, 0, 0],
      bevel: geometry === 'bevel_box' ? 0.12 : undefined,
      material: {
        color: swatch,
        roughness: index % 2 === 0 ? 0.42 : 0.26,
        metalness: index % 2 === 0 ? 0.35 : 0.78,
      },
      animation: hasSpinKeyframe
        ? { type: 'spin', axis: 'y', revolutions: 1 }
        : hasBobKeyframe
          ? { type: 'bob', axis: 'y', amplitude: 0.25, revolutions: 1 }
          : undefined,
    });
    index += 1;
  }

  if (parts.length === 0) {
    warnings.push(
      'No supported bpy.ops.mesh.primitive_*_add calls were found; loaded a default beveled cube.',
    );
  }

  // Camera extraction
  const camMatch = code.match(/camera_add\s*\([^)]*location\s*=\s*\(([^)]+)\)/);
  const camPos: Vec3 = camMatch
    ? blenderToThreeCoords(parseTuple3(camMatch[1], [5, -5, 4]))
    : [5.2, 3.8, 5.2];

  // Light extraction
  const lightMatch = code.match(/light_add\s*\([^)]*location\s*=\s*\(([^)]+)\)/);
  const lightPos: Vec3 = lightMatch
    ? blenderToThreeCoords(parseTuple3(lightMatch[1], [5, -5, 10]))
    : [5, 10, 5];

  const frameStart = Math.round(extractNumber(code, /frame_start\s*=\s*(\d+)/, 1));
  const frameEnd = Math.round(extractNumber(code, /frame_end\s*=\s*(\d+)/, 48));
  const samples = Math.round(extractNumber(code, /samples\s*=\s*(\d+)/, 16));
  const resolutionX = Math.round(extractNumber(code, /resolution_x\s*=\s*(\d+)/, 720));
  const resolutionY = Math.round(extractNumber(code, /resolution_y\s*=\s*(\d+)/, 720));
  const fps = Math.round(extractNumber(code, /render\.fps\s*=\s*(\d+)/, 24));
  const engine = /render\.engine\s*=\s*['"]BLENDER_EEVEE|EEVEE/i.test(code)
    ? 'EEVEE'
    : 'CYCLES';
  const outputFormat = /export_scene\.gltf|\.glb/i.test(code) ? 'GLB' : 'MP4';

  const spec = validateAndNormalizeSceneSpec({
    id: `parsed-${Date.now()}`,
    title: fallbackTitle,
    description: `Synced from Blender Python (${parts.length || 1} mesh${parts.length === 1 ? '' : 'es'}, ${frameEnd - frameStart + 1} frames).`,
    background: '#15181d',
    showGrid: true,
    parts,
    lights: [
      { type: 'sun', color: '#fff1dc', intensity: 2.7, position: lightPos },
      { type: 'rim', color: '#8ab4f8', intensity: 1.4, position: [-6, 5, -5] },
    ],
    camera: {
      position: [
        clamp(camPos[0], -20, 20),
        clamp(Math.max(camPos[1], 1.5), 1.5, 20),
        clamp(camPos[2], -20, 20),
      ],
      target: [0, 1.0, 0],
      fov: 42,
    },
    render: {
      engine,
      samples,
      resolutionX,
      resolutionY,
      frameStart,
      frameEnd,
      fps,
      outputFormat,
    },
  });

  return { spec, warnings };
}
