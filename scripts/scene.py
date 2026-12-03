import bpy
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
