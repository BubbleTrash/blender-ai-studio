import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePartTransformAtFrame,
  validateAndNormalizeSceneSpec,
  type ScenePart,
} from './schema';
import { ORIGINAL_SCENE_PY, PRESET_SCENES } from './presets';
import { sceneToBlenderPython, threeToBlenderCoords } from './blenderExport';
import { blenderToThreeCoords, parseBlenderPython } from './blenderParser';

test('coordinate conversion between Three.js Y-up and Blender Z-up is invertible', () => {
  const original: [number, number, number] = [5, 4, -3];
  const blender = threeToBlenderCoords(original);
  assert.deepEqual(blender, [5, 3, 4]);
  const roundTrip = blenderToThreeCoords(blender);
  assert.deepEqual(roundTrip, original);
});

test('validateAndNormalizeSceneSpec sanitizes invalid inputs and clamps ranges', () => {
  const normalized = validateAndNormalizeSceneSpec({
    title: '  Stress Test  ',
    background: 'not-a-color',
    parts: [
      {
        id: 'p1',
        name: 'Bad Part',
        geometry: 'unknown_shape',
        size: [999, -5, 2],
        position: [0, 1, 0],
        rotationDeg: [0, 0, 0],
        material: { color: '#f0a', roughness: 5, metalness: -2 },
      },
    ],
    render: { samples: 9999, frameStart: 50, frameEnd: 10 },
  });

  assert.equal(normalized.title, 'Stress Test');
  assert.equal(normalized.background, '#16191e');
  assert.equal(normalized.parts[0].geometry, 'bevel_box');
  assert.deepEqual(normalized.parts[0].size, [24, 0.04, 2]);
  assert.equal(normalized.parts[0].material.color, '#ff00aa');
  assert.equal(normalized.parts[0].material.roughness, 1.0);
  assert.equal(normalized.parts[0].material.metalness, 0.0);
  assert.equal(normalized.render.samples, 256);
  assert.ok(normalized.render.frameEnd > normalized.render.frameStart);
});

test('evaluatePartTransformAtFrame evaluates 360-degree spin from frame 1 to 48', () => {
  const part: ScenePart = {
    id: 'cube',
    name: 'Cube',
    geometry: 'bevel_box',
    size: [2, 2, 2],
    position: [0, 1, 0],
    rotationDeg: [0, 0, 0],
    material: { color: '#ffffff', roughness: 0.5, metalness: 0.2 },
    animation: { type: 'spin', axis: 'y', revolutions: 1 },
  };

  const atStart = evaluatePartTransformAtFrame(part, 1, 1, 48);
  assert.equal(atStart.rotationRad[1], 0);

  const atEnd = evaluatePartTransformAtFrame(part, 48, 1, 48);
  assert.ok(Math.abs(atEnd.rotationRad[1] - Math.PI * 2) < 1e-6);
});

test('parseBlenderPython faithfully parses the original repository scripts/scene.py', () => {
  const { spec, warnings } = parseBlenderPython(ORIGINAL_SCENE_PY, 'Original Scene');
  assert.equal(warnings.length, 0);
  assert.equal(spec.parts.length, 1);
  assert.equal(spec.parts[0].geometry, 'bevel_box');
  assert.deepEqual(spec.parts[0].size, [2, 2, 2]);
  assert.equal(spec.parts[0].animation?.type, 'spin');
  assert.equal(spec.render.engine, 'CYCLES');
  assert.equal(spec.render.samples, 16);
  assert.equal(spec.render.resolutionX, 720);
  assert.equal(spec.render.resolutionY, 720);
  assert.equal(spec.render.frameStart, 1);
  assert.equal(spec.render.frameEnd, 48);
  assert.equal(spec.render.outputFormat, 'MP4');
});

test('sceneToBlenderPython exports valid standalone Cycles MP4 and GLB scripts', () => {
  const cubePreset = PRESET_SCENES[0];
  const mp4Script = sceneToBlenderPython(cubePreset);
  assert.ok(mp4Script.includes('bpy.ops.wm.read_factory_settings(use_empty=True)'));
  assert.ok(mp4Script.includes("scene.render.engine = 'CYCLES'"));
  assert.ok(mp4Script.includes('scene.cycles.samples = 16'));
  assert.ok(mp4Script.includes('bpy.ops.render.render(animation=True)'));

  const pavilionPreset = PRESET_SCENES[2];
  const glbScript = sceneToBlenderPython(pavilionPreset);
  assert.ok(glbScript.includes("bpy.ops.export_scene.gltf(filepath=\"output/model.glb\", export_format='GLB')"));

  // Round-trip parse of exported script preserves parts and elevated positions
  const parsed = parseBlenderPython(mp4Script);
  assert.ok(parsed.spec.parts.length >= 4);
  const elevatedPart = parsed.spec.parts.find((p) => p.position[1] > 1.0);
  assert.ok(elevatedPart, 'Expected elevated part height to survive bpy script round-trip');
});
