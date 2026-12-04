import type { SceneSpec } from './schema';

export const ORIGINAL_SCENE_PY = `import bpy
import math

# 1. Start with a clean slate
bpy.ops.wm.read_factory_settings(use_empty=True)

# 2. Add a cube and smooth bevel
bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 0))
cube = bpy.context.active_object

# 3. Add a light and camera
bpy.ops.object.light_add(type='SUN', location=(5, -5, 10))
bpy.ops.object.camera_add(location=(5, -5, 4))
cam = bpy.context.active_object
cam.rotation_euler = (math.radians(60), 0, math.radians(45))
bpy.context.scene.camera = cam

# 4. Animate a 360-degree spin over 48 frames (2 seconds at 24fps)
bpy.context.scene.frame_start = 1
bpy.context.scene.frame_end = 48
cube.rotation_euler = (0, 0, 0)
cube.keyframe_insert(data_path="rotation_euler", frame=1)
cube.rotation_euler = (0, 0, math.radians(360))
cube.keyframe_insert(data_path="rotation_euler", frame=48)

# 5. Configure headless CPU render to MP4
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 16
scene.render.resolution_x = 720
scene.render.resolution_y = 720
scene.render.filepath = "output/spin_test.mp4"
scene.render.image_settings.file_format = 'FFMPEG'
scene.render.ffmpeg.format = 'MPEG4'
scene.render.ffmpeg.codec = 'H264'

# 6. Render animation
bpy.ops.render.render(animation=True)
`;

export const PRESET_SCENES: SceneSpec[] = [
  {
    id: 'spin-cube',
    title: 'Bevel Spin Cube',
    description:
      'Repository starter scene from scripts/scene.py — precision beveled cube assembly spinning 360 degrees over 48 frames at 24 fps.',
    background: '#15181d',
    showGrid: true,
    parts: [
      {
        id: 'plinth-base',
        name: 'Studio Plinth Ring',
        geometry: 'cylinder',
        size: [2.7, 0.14, 2.7],
        position: [0, 0.07, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 40,
        material: { color: '#262b34', roughness: 0.78, metalness: 0.12 },
        castShadow: false,
        receiveShadow: true,
      },
      {
        id: 'plinth-collar',
        name: 'Machined Brass Collar',
        geometry: 'torus',
        size: [1.46, 0.045, 1.46],
        position: [0, 0.14, 0],
        rotationDeg: [90, 0, 0],
        radialSegments: 32,
        material: { color: '#c98849', roughness: 0.24, metalness: 0.88 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        id: 'plinth-riser',
        name: 'Turntable Drive Hub',
        geometry: 'cylinder',
        size: [1.18, 0.18, 1.18],
        position: [0, 0.23, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 32,
        material: { color: '#303642', roughness: 0.42, metalness: 0.65 },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        id: 'cube-chassis',
        name: 'Beveled Graphite Cube',
        geometry: 'bevel_box',
        size: [1.85, 1.85, 1.85],
        position: [0, 1.24, 0],
        rotationDeg: [0, 0, 0],
        bevel: 0.16,
        material: { color: '#4c5666', roughness: 0.58, metalness: 0.28 },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        id: 'cube-band-h',
        name: 'Anodized Trim Band',
        geometry: 'bevel_box',
        size: [1.94, 0.22, 1.94],
        position: [0, 1.24, 0],
        rotationDeg: [0, 0, 0],
        bevel: 0.04,
        material: { color: '#d87131', roughness: 0.24, metalness: 0.82 },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        id: 'cube-cap-top',
        name: 'Brushed Steel Crown Plate',
        geometry: 'cylinder',
        size: [1.02, 0.09, 1.02],
        position: [0, 2.2, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 32,
        material: { color: '#c5ccd6', roughness: 0.18, metalness: 0.92, clearcoat: 0.4 },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        id: 'cube-core-eye',
        name: 'Amber Index Beacon',
        geometry: 'sphere',
        size: [0.24, 0.24, 0.24],
        position: [0, 2.28, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 24,
        material: {
          color: '#f59e0b',
          roughness: 0.15,
          metalness: 0.1,
          emissive: '#ea6a20',
          emissiveIntensity: 1.2,
        },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
        castShadow: false,
        receiveShadow: false,
      },
    ],
    lights: [
      { type: 'sun', color: '#fff1dc', intensity: 2.7, position: [5, 10, 5] },
      { type: 'rim', color: '#8ab4f8', intensity: 1.5, position: [-6, 5, -5] },
    ],
    camera: {
      position: [5.8, 3.9, 5.8],
      target: [0, 0.72, 0],
      fov: 38,
    },
    render: {
      engine: 'CYCLES',
      samples: 16,
      resolutionX: 720,
      resolutionY: 720,
      frameStart: 1,
      frameEnd: 48,
      fps: 24,
      outputFormat: 'MP4',
    },
  },
  {
    id: 'orbital-gyroscope',
    title: 'Orbital Gyroscope',
    description:
      'Three-axis machined brass and titanium gimbal assembly with counter-rotating rings around a luminous core.',
    background: '#14171d',
    showGrid: true,
    parts: [
      {
        id: 'gyro-base',
        name: 'Weighted Cast Base',
        geometry: 'cylinder',
        size: [2.2, 0.24, 2.2],
        position: [0, 0.12, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 36,
        material: { color: '#272c35', roughness: 0.76, metalness: 0.22 },
      },
      {
        id: 'gyro-stem',
        name: 'Support Pedestal',
        geometry: 'cylinder',
        size: [0.34, 1.24, 0.34],
        position: [0, 0.82, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 24,
        material: { color: '#8f99a8', roughness: 0.28, metalness: 0.88 },
      },
      {
        id: 'gyro-outer-ring',
        name: 'Outer Titanium Gimbal',
        geometry: 'torus',
        size: [1.7, 0.1, 1.7],
        position: [0, 2.25, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 36,
        material: { color: '#aeb8c6', roughness: 0.22, metalness: 0.92 },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
      },
      {
        id: 'gyro-mid-ring',
        name: 'Middle Copper Gimbal',
        geometry: 'torus',
        size: [1.32, 0.085, 1.32],
        position: [0, 2.25, 0],
        rotationDeg: [0, 90, 0],
        radialSegments: 36,
        material: { color: '#d48248', roughness: 0.26, metalness: 0.88 },
        animation: { type: 'spin', axis: 'x', revolutions: 1 },
      },
      {
        id: 'gyro-inner-ring',
        name: 'Inner Obsidian Rotor',
        geometry: 'torus',
        size: [0.94, 0.07, 0.94],
        position: [0, 2.25, 0],
        rotationDeg: [45, 0, 0],
        radialSegments: 32,
        material: { color: '#38404d', roughness: 0.55, metalness: 0.45 },
        animation: { type: 'spin', axis: 'z', revolutions: 2 },
      },
      {
        id: 'gyro-spindle',
        name: 'Rotor Axis Spindle',
        geometry: 'capsule',
        size: [0.1, 1.4, 0.1],
        position: [0, 2.25, 0],
        rotationDeg: [0, 0, 90],
        radialSegments: 20,
        material: { color: '#d7dce4', roughness: 0.18, metalness: 0.95 },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
      },
      {
        id: 'gyro-core',
        name: 'Helios Core Sphere',
        geometry: 'icosahedron',
        size: [0.58, 0.58, 0.58],
        position: [0, 2.25, 0],
        rotationDeg: [0, 0, 0],
        material: {
          color: '#f28b30',
          roughness: 0.2,
          metalness: 0.65,
          emissive: '#d95d16',
          emissiveIntensity: 0.85,
        },
        animation: { type: 'spin', axis: 'y', revolutions: -2 },
      },
    ],
    lights: [
      { type: 'sun', color: '#ffeed6', intensity: 2.8, position: [6, 9, 5] },
      { type: 'rim', color: '#7db4ff', intensity: 1.7, position: [-6, 6, -6] },
    ],
    camera: {
      position: [6.4, 4.1, 6.4],
      target: [0, 1.45, 0],
      fov: 38,
    },
    render: {
      engine: 'CYCLES',
      samples: 24,
      resolutionX: 720,
      resolutionY: 720,
      frameStart: 1,
      frameEnd: 48,
      fps: 24,
      outputFormat: 'MP4',
    },
  },
  {
    id: 'architectural-pavilion',
    title: 'Minimalist Pavilion',
    description:
      'Cantilevered architectural concrete pavilion with bronze columns, stepped travertine plinth, and rotating sculptural centerpiece.',
    background: '#181b20',
    showGrid: true,
    parts: [
      {
        id: 'pav-plinth-1',
        name: 'Lower Travertine Terrace',
        geometry: 'bevel_box',
        size: [4.6, 0.2, 4.6],
        position: [0, 0.1, 0],
        rotationDeg: [0, 0, 0],
        bevel: 0.03,
        material: { color: '#9f9688', roughness: 0.84, metalness: 0.04 },
      },
      {
        id: 'pav-plinth-2',
        name: 'Upper Gallery Deck',
        geometry: 'bevel_box',
        size: [3.8, 0.18, 3.8],
        position: [0, 0.29, 0],
        rotationDeg: [0, 0, 0],
        bevel: 0.03,
        material: { color: '#c4bcb0', roughness: 0.78, metalness: 0.04 },
      },
      {
        id: 'pav-col-1',
        name: 'North-West Bronze Column',
        geometry: 'cylinder',
        size: [0.16, 2.1, 0.16],
        position: [-1.45, 1.43, -1.45],
        rotationDeg: [0, 0, 0],
        radialSegments: 20,
        material: { color: '#5b4636', roughness: 0.32, metalness: 0.85 },
      },
      {
        id: 'pav-col-2',
        name: 'North-East Bronze Column',
        geometry: 'cylinder',
        size: [0.16, 2.1, 0.16],
        position: [1.45, 1.43, -1.45],
        rotationDeg: [0, 0, 0],
        radialSegments: 20,
        material: { color: '#5b4636', roughness: 0.32, metalness: 0.85 },
      },
      {
        id: 'pav-col-3',
        name: 'South-West Bronze Column',
        geometry: 'cylinder',
        size: [0.16, 2.1, 0.16],
        position: [-1.45, 1.43, 1.45],
        rotationDeg: [0, 0, 0],
        radialSegments: 20,
        material: { color: '#5b4636', roughness: 0.32, metalness: 0.85 },
      },
      {
        id: 'pav-col-4',
        name: 'South-East Bronze Column',
        geometry: 'cylinder',
        size: [0.16, 2.1, 0.16],
        position: [1.45, 1.43, 1.45],
        rotationDeg: [0, 0, 0],
        radialSegments: 20,
        material: { color: '#5b4636', roughness: 0.32, metalness: 0.85 },
      },
      {
        id: 'pav-roof',
        name: 'Cantilevered Concrete Roof',
        geometry: 'bevel_box',
        size: [4.8, 0.24, 4.8],
        position: [0, 2.6, 0],
        rotationDeg: [0, 0, 0],
        bevel: 0.04,
        material: { color: '#525864', roughness: 0.72, metalness: 0.08 },
      },
      {
        id: 'pav-skylight',
        name: 'Frosted Clerestory Cap',
        geometry: 'bevel_box',
        size: [1.6, 0.14, 1.6],
        position: [0, 2.78, 0],
        rotationDeg: [0, 0, 0],
        bevel: 0.03,
        material: {
          color: '#dce8f5',
          roughness: 0.16,
          metalness: 0.05,
          transparent: true,
          opacity: 0.55,
        },
      },
      {
        id: 'pav-sculpture',
        name: 'Kinetic Brass Knot',
        geometry: 'torus_knot',
        size: [1.15, 1.15, 1.15],
        position: [0, 1.42, 0],
        rotationDeg: [0, 0, 0],
        material: { color: '#d89b48', roughness: 0.2, metalness: 0.92, clearcoat: 0.35 },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
      },
    ],
    lights: [
      { type: 'sun', color: '#ffecd1', intensity: 2.9, position: [7, 11, 5] },
      { type: 'rim', color: '#9cc2f5', intensity: 1.4, position: [-7, 5, -6] },
    ],
    camera: {
      position: [7.6, 4.2, 7.6],
      target: [0, 0.9, 0],
      fov: 38,
    },
    render: {
      engine: 'CYCLES',
      samples: 32,
      resolutionX: 720,
      resolutionY: 720,
      frameStart: 1,
      frameEnd: 48,
      fps: 24,
      outputFormat: 'GLB',
    },
  },
  {
    id: 'ceramic-vessel',
    title: 'Studio Lathe Vessel',
    description:
      'Industrial design product study featuring a lathe-turned stoneware amphora, brushed gold collar, and orbiting halo.',
    background: '#17191e',
    showGrid: true,
    parts: [
      {
        id: 'vessel-platter',
        name: 'Turned Slate Platter',
        geometry: 'cylinder',
        size: [2.8, 0.16, 2.8],
        position: [0, 0.08, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 40,
        material: { color: '#2b2f38', roughness: 0.78, metalness: 0.1 },
      },
      {
        id: 'vessel-body',
        name: 'Stoneware Lathe Amphora',
        geometry: 'lathe_vase',
        size: [1.45, 2.4, 1.45],
        position: [0, 0.16, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 40,
        material: { color: '#d6cdc0', roughness: 0.68, metalness: 0.05 },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
      },
      {
        id: 'vessel-collar',
        name: 'Brushed Brass Neck Ring',
        geometry: 'torus',
        size: [0.46, 0.055, 0.46],
        position: [0, 2.02, 0],
        rotationDeg: [90, 0, 0],
        radialSegments: 32,
        material: { color: '#d99e4b', roughness: 0.2, metalness: 0.94 },
        animation: { type: 'spin', axis: 'y', revolutions: 1 },
      },
      {
        id: 'vessel-orbiter',
        name: 'Orbiting Bronze Satellite',
        geometry: 'sphere',
        size: [0.32, 0.32, 0.32],
        position: [1.55, 1.45, 0],
        rotationDeg: [0, 0, 0],
        radialSegments: 28,
        material: { color: '#c46c38', roughness: 0.22, metalness: 0.86 },
        animation: { type: 'orbit', axis: 'y', revolutions: 1, orbitRadius: 1.55 },
      },
      {
        id: 'vessel-accent-cone',
        name: 'Matte Terracotta Marker',
        geometry: 'cone',
        size: [0.55, 0.9, 0.55],
        position: [-0.95, 0.61, 0.68],
        rotationDeg: [0, 0, 0],
        radialSegments: 28,
        material: { color: '#a85a40', roughness: 0.74, metalness: 0.08 },
      },
    ],
    lights: [
      { type: 'sun', color: '#fff0d8', intensity: 2.6, position: [5, 9, 6] },
      { type: 'rim', color: '#9bbbf0', intensity: 1.5, position: [-5, 5, -5] },
    ],
    camera: {
      position: [5.7, 3.6, 5.9],
      target: [0, 0.85, 0],
      fov: 38,
    },
    render: {
      engine: 'CYCLES',
      samples: 24,
      resolutionX: 720,
      resolutionY: 720,
      frameStart: 1,
      frameEnd: 48,
      fps: 24,
      outputFormat: 'MP4',
    },
  },
];
