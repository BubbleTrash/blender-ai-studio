import type { ScenePart, SceneSpec, Vec3 } from './schema';

function hexToLinearRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => Number((c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)).toFixed(4));
  return [toLinear(r), toLinear(g), toLinear(b)];
}

/**
 * Converts Three.js Y-up coordinates (x, y, z) to Blender Z-up coordinates (x, -z, y).
 */
export function threeToBlenderCoords([x, y, z]: Vec3): Vec3 {
  return [Number(x.toFixed(3)), Number((-z).toFixed(3)), Number(y.toFixed(3))];
}

function sanitizeVarName(id: string, idx: number): string {
  const clean = id.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+/, '');
  return clean && /^[a-z]/.test(clean) ? clean : `obj_${idx + 1}`;
}

function buildPrimitiveSnippet(part: ScenePart, varName: string): string[] {
  const [bx, by, bz] = threeToBlenderCoords(part.position);
  const [sx, sy, sz] = part.size;
  const [rx, ry, rz] = part.rotationDeg;
  const lines: string[] = [];

  switch (part.geometry) {
    case 'sphere':
      lines.push(
        `bpy.ops.mesh.primitive_uv_sphere_add(radius=${(sx / 2).toFixed(3)}, segments=${part.radialSegments ?? 32}, location=(${bx}, ${by}, ${bz}))`,
      );
      break;
    case 'cylinder':
      lines.push(
        `bpy.ops.mesh.primitive_cylinder_add(radius=${(sx / 2).toFixed(3)}, depth=${sy.toFixed(3)}, vertices=${part.radialSegments ?? 32}, location=(${bx}, ${by}, ${bz}))`,
      );
      break;
    case 'cone':
      lines.push(
        `bpy.ops.mesh.primitive_cone_add(radius1=${(sx / 2).toFixed(3)}, depth=${sy.toFixed(3)}, vertices=${part.radialSegments ?? 32}, location=(${bx}, ${by}, ${bz}))`,
      );
      break;
    case 'torus':
      lines.push(
        `bpy.ops.mesh.primitive_torus_add(major_radius=${(sx / 2).toFixed(3)}, minor_radius=${Math.max(0.03, sy).toFixed(3)}, location=(${bx}, ${by}, ${bz}))`,
      );
      break;
    case 'icosahedron':
      lines.push(
        `bpy.ops.mesh.primitive_ico_sphere_add(radius=${(sx / 2).toFixed(3)}, subdivisions=2, location=(${bx}, ${by}, ${bz}))`,
      );
      break;
    case 'plane':
      lines.push(
        `bpy.ops.mesh.primitive_plane_add(size=${sx.toFixed(3)}, location=(${bx}, ${by}, ${bz}))`,
      );
      break;
    case 'lathe_vase':
      lines.push(
        `bpy.ops.mesh.primitive_cylinder_add(radius=${(sx / 2).toFixed(3)}, depth=${sy.toFixed(3)}, vertices=36, location=(${bx}, ${by}, ${(bz + sy / 2).toFixed(3)}))`,
      );
      break;
    case 'capsule':
      lines.push(
        `bpy.ops.mesh.primitive_cylinder_add(radius=${(sx / 2).toFixed(3)}, depth=${sy.toFixed(3)}, vertices=24, location=(${bx}, ${by}, ${bz}))`,
      );
      break;
    case 'torus_knot':
      lines.push(
        `bpy.ops.mesh.primitive_torus_add(major_radius=${(sx * 0.42).toFixed(3)}, minor_radius=${(sx * 0.12).toFixed(3)}, location=(${bx}, ${by}, ${bz}))`,
      );
      break;
    case 'box':
    case 'bevel_box':
    default:
      lines.push(
        `bpy.ops.mesh.primitive_cube_add(size=1.0, location=(${bx}, ${by}, ${bz}))`,
      );
      lines.push(`${varName} = bpy.context.active_object`);
      lines.push(`${varName}.scale = (${sx.toFixed(3)}, ${sz.toFixed(3)}, ${sy.toFixed(3)})`);
      if (part.geometry === 'bevel_box') {
        lines.push(`bevel_${varName} = ${varName}.modifiers.new(name="Bevel", type='BEVEL')`);
        lines.push(`bevel_${varName}.width = ${(part.bevel ?? 0.08).toFixed(3)}`);
        lines.push(`bevel_${varName}.segments = 3`);
      }
      break;
  }

  if (part.geometry !== 'box' && part.geometry !== 'bevel_box') {
    lines.push(`${varName} = bpy.context.active_object`);
  }

  lines.push(`${varName}.name = ${JSON.stringify(part.name)}`);

  // Map Three.js Y-up Euler degrees to Blender Z-up Euler radians
  if (rx !== 0 || ry !== 0 || rz !== 0) {
    lines.push(
      `${varName}.rotation_euler = (math.radians(${rx.toFixed(1)}), math.radians(${(-rz).toFixed(1)}), math.radians(${ry.toFixed(1)}))`,
    );
  }

  // Principled BSDF Material
  const [lr, lg, lb] = hexToLinearRgb(part.material.color);
  lines.push(`mat_${varName} = bpy.data.materials.new(name="${varName}_mat")`);
  lines.push(`mat_${varName}.use_nodes = True`);
  lines.push(`bsdf_${varName} = mat_${varName}.node_tree.nodes.get("Principled BSDF")`);
  lines.push(`if bsdf_${varName}:`);
  lines.push(`    bsdf_${varName}.inputs["Base Color"].default_value = (${lr}, ${lg}, ${lb}, 1.0)`);
  lines.push(`    bsdf_${varName}.inputs["Roughness"].default_value = ${part.material.roughness.toFixed(3)}`);
  lines.push(`    bsdf_${varName}.inputs["Metallic"].default_value = ${part.material.metalness.toFixed(3)}`);
  if (part.material.emissive && (part.material.emissiveIntensity ?? 0) > 0) {
    const [er, eg, eb] = hexToLinearRgb(part.material.emissive);
    lines.push(`    if "Emission Color" in bsdf_${varName}.inputs:`);
    lines.push(`        bsdf_${varName}.inputs["Emission Color"].default_value = (${er}, ${eg}, ${eb}, 1.0)`);
    lines.push(`        bsdf_${varName}.inputs["Emission Strength"].default_value = ${(part.material.emissiveIntensity ?? 1).toFixed(2)}`);
  }
  lines.push(`${varName}.data.materials.append(mat_${varName})`);

  // Keyframe animations
  if (part.animation && part.animation.type !== 'none') {
    const revs = part.animation.revolutions ?? 1;
    if (part.animation.type === 'spin') {
      const targetDeg = 360 * revs;
      const bRotStart = `(${rx.toFixed(1)}, ${(-rz).toFixed(1)}, ${ry.toFixed(1)})`;
      const bRotEnd =
        part.animation.axis === 'y'
          ? `(math.radians(${rx.toFixed(1)}), math.radians(${(-rz).toFixed(1)}), math.radians(${(ry + targetDeg).toFixed(1)}))`
          : part.animation.axis === 'x'
            ? `(math.radians(${(rx + targetDeg).toFixed(1)}), math.radians(${(-rz).toFixed(1)}), math.radians(${ry.toFixed(1)}))`
            : `(math.radians(${rx.toFixed(1)}), math.radians(${(-rz - targetDeg).toFixed(1)}), math.radians(${ry.toFixed(1)}))`;
      lines.push(
        `${varName}.rotation_euler = tuple(math.radians(v) for v in ${bRotStart})`,
      );
      lines.push(`${varName}.keyframe_insert(data_path="rotation_euler", frame=scene.frame_start)`);
      lines.push(`${varName}.rotation_euler = ${bRotEnd}`);
      lines.push(`${varName}.keyframe_insert(data_path="rotation_euler", frame=scene.frame_end)`);
    } else if (part.animation.type === 'bob') {
      const amp = part.animation.amplitude ?? 0.25;
      lines.push(`${varName}.keyframe_insert(data_path="location", frame=scene.frame_start)`);
      lines.push(`${varName}.location.z += ${amp.toFixed(3)}`);
      lines.push(`${varName}.keyframe_insert(data_path="location", frame=(scene.frame_start + scene.frame_end) // 2)`);
      lines.push(`${varName}.location.z -= ${amp.toFixed(3)}`);
      lines.push(`${varName}.keyframe_insert(data_path="location", frame=scene.frame_end)`);
    }
  }

  return lines;
}

export function sceneToBlenderPython(spec: SceneSpec): string {
  const [camX, camY, camZ] = threeToBlenderCoords(spec.camera.position);
  const [tgtX, tgtY, tgtZ] = threeToBlenderCoords(spec.camera.target);
  const [bgR, bgG, bgB] = hexToLinearRgb(spec.background);

  const lines: string[] = [
    `import bpy`,
    `import math`,
    `from mathutils import Vector`,
    ``,
    `# ${spec.title}`,
    `# ${spec.description}`,
    ``,
    `# 1. Start with a clean slate`,
    `bpy.ops.wm.read_factory_settings(use_empty=True)`,
    `scene = bpy.context.scene`,
    `scene.frame_start = ${spec.render.frameStart}`,
    `scene.frame_end = ${spec.render.frameEnd}`,
    `scene.render.fps = ${spec.render.fps}`,
    ``,
    `# World studio backdrop`,
    `world = bpy.data.worlds.new("StudioWorld")`,
    `scene.world = world`,
    `world.use_nodes = True`,
    `bg_node = world.node_tree.nodes.get("Background")`,
    `if bg_node:`,
    `    bg_node.inputs[0].default_value = (${bgR}, ${bgG}, ${bgB}, 1.0)`,
    `    bg_node.inputs[1].default_value = 0.6`,
    ``,
    `# 2. Build scene geometry and PBR materials`,
  ];

  spec.parts.forEach((part, idx) => {
    const varName = sanitizeVarName(part.id, idx);
    lines.push(...buildPrimitiveSnippet(part, varName), ``);
  });

  lines.push(`# 3. Studio lighting rig`);
  spec.lights.forEach((light, idx) => {
    const [lx, ly, lz] = threeToBlenderCoords(light.position);
    const [lr, lg, lb] = hexToLinearRgb(light.color);
    const blenderType = light.type === 'point' ? 'POINT' : 'SUN';
    lines.push(
      `bpy.ops.object.light_add(type='${blenderType}', location=(${lx}, ${ly}, ${lz}))`,
    );
    lines.push(`light_${idx + 1} = bpy.context.active_object`);
    lines.push(`light_${idx + 1}.data.color = (${lr}, ${lg}, ${lb})`);
    lines.push(`light_${idx + 1}.data.energy = ${(light.intensity * 1.4).toFixed(2)}`);
  });

  lines.push(
    ``,
    `# 4. Aim studio camera at target`,
    `bpy.ops.object.camera_add(location=(${camX}, ${camY}, ${camZ}))`,
    `cam = bpy.context.active_object`,
    `direction = Vector((${tgtX}, ${tgtY}, ${tgtZ})) - cam.location`,
    `cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()`,
    `scene.camera = cam`,
    ``,
    `# 5. Configure headless CPU Cycles render`,
    `scene.render.engine = '${spec.render.engine}'`,
    `scene.cycles.device = 'CPU'`,
    `scene.cycles.samples = ${spec.render.samples}`,
    `scene.render.resolution_x = ${spec.render.resolutionX}`,
    `scene.render.resolution_y = ${spec.render.resolutionY}`,
  );

  if (spec.render.outputFormat === 'GLB') {
    lines.push(
      ``,
      `# 6. Export standalone GLB 3D asset`,
      `bpy.ops.export_scene.gltf(filepath="output/model.glb", export_format='GLB')`,
    );
  } else {
    lines.push(
      `scene.render.filepath = "output/render.mp4"`,
      `scene.render.image_settings.file_format = 'FFMPEG'`,
      `scene.render.ffmpeg.format = 'MPEG4'`,
      `scene.render.ffmpeg.codec = 'H264'`,
      ``,
      `# 6. Render headless animation`,
      `bpy.ops.render.render(animation=True)`,
    );
  }

  return `${lines.join('\n')}\n`;
}
