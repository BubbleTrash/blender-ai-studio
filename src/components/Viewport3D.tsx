import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { evaluatePartTransformAtFrame, type SceneSpec } from '../scene/schema';
import {
  buildSceneAssembly,
  getContactShadowTexture,
  type BuiltSceneAssembly,
} from '../scene/threeBuilder';

export type CameraPreset = 'studio' | 'front' | 'top' | 'iso';

export interface Viewport3DHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  exportGlb: () => Promise<Blob>;
  captureSnapshot: (width?: number, height?: number) => Promise<Blob>;
  recordAnimation: (
    onProgress?: (frame: number, total: number) => void,
  ) => Promise<{ blob: Blob; ext: 'webm' | 'png' }>;
}

interface Viewport3DProps {
  spec: SceneSpec;
  frame: number;
  isPlaying: boolean;
  onFrameAdvance: (nextFrame: number) => void;
}

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  { spec, frame, isPlaying, onFrameAdvance },
  ref,
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextError, setContextError] = useState<string | null>(null);

  const specRef = useRef(spec);
  const frameRef = useRef(frame);
  const isPlayingRef = useRef(isPlaying);
  const onFrameAdvanceRef = useRef(onFrameAdvance);

  specRef.current = spec;
  frameRef.current = frame;
  isPlayingRef.current = isPlaying;
  onFrameAdvanceRef.current = onFrameAdvance;

  const runtimeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    assembly: BuiltSceneAssembly | null;
    lightsGroup: THREE.Group;
    gridHelper: THREE.GridHelper;
    contactShadow: THREE.Mesh;
    isSoftwareGl: boolean;
    requestRender: () => void;
    applyFrame: (f: number) => void;
    rebuildScene: (nextSpec: SceneSpec) => void;
    startCameraTransition: (pos: [number, number, number], target: [number, number, number]) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      setContextError('WebGL is unavailable in this browser context.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextError('WebGL context lost — waiting to restore.');
    };
    const handleContextRestored = () => {
      setContextError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(specRef.current.background);
    scene.fog = new THREE.FogExp2(specRef.current.background, 0.052);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    const camera = new THREE.PerspectiveCamera(specRef.current.camera.fov, aspect, 0.1, 120);
    camera.position.set(...specRef.current.camera.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...specRef.current.camera.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxDistance = 32;
    controls.minDistance = 1.8;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.update();

    // Base studio hemisphere fill (warm sky vs cool slate bounce)
    const hemiLight = new THREE.HemisphereLight('#dce7f8', '#22262e', 0.85);
    scene.add(hemiLight);

    // Seamless cyclorama studio floor + precision grid + contact shadow disc
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#171a20',
      roughness: 0.94,
      metalness: 0.04,
    });
    const floorPlane = new THREE.Mesh(new THREE.CircleGeometry(36, 48), floorMat);
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.position.y = -0.02;
    floorPlane.receiveShadow = !isSoftwareGl;
    scene.add(floorPlane);

    const gridHelper = new THREE.GridHelper(22, 22, '#3a4252', '#232832');
    gridHelper.position.y = 0.0;
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((m) => {
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -1;
    });
    scene.add(gridHelper);

    const shadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.015;
    scene.add(contactShadow);

    const lightsGroup = new THREE.Group();
    scene.add(lightsGroup);

    let assembly: BuiltSceneAssembly | null = null;
    let rafId = 0;
    let timerId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let camTransitionActive = false;
    let lastTimestamp = performance.now();
    let fractionalFrame = frameRef.current;
    let lastUiFramePush = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            timerId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            timerId = window.setTimeout(cb, 80);
          }
        };
        timerId = window.setTimeout(poll, 5);
      } else {
        timerId = window.setTimeout(cb, 80);
      }
    };

    const applyFrame = (targetFrame: number) => {
      if (!assembly) return;
      const { frameStart, frameEnd } = specRef.current.render;
      for (const entry of assembly.entries) {
        const { position, rotationRad } = evaluatePartTransformAtFrame(
          entry.part,
          targetFrame,
          frameStart,
          frameEnd,
        );
        entry.mesh.position.set(position[0], position[1], position[2]);
        entry.mesh.rotation.set(rotationRad[0], rotationRad[1], rotationRad[2]);
      }
    };

    const drawStep = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTimestamp) / 1000);
      lastTimestamp = now;

      let needsNext = false;

      if (camTransitionActive) {
        const lambda = 7.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, lambda, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _camTargetLook.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _camTargetLook.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _camTargetLook.z, lambda, dt);

        if (
          camera.position.distanceTo(_camTargetPos) < 0.02 &&
          controls.target.distanceTo(_camTargetLook) < 0.02
        ) {
          camera.position.copy(_camTargetPos);
          controls.target.copy(_camTargetLook);
          camTransitionActive = false;
        } else {
          needsNext = true;
        }
      }

      if (isPlayingRef.current) {
        const { fps, frameStart, frameEnd } = specRef.current.render;
        const span = Math.max(1, frameEnd - frameStart);
        fractionalFrame += dt * fps;
        if (fractionalFrame > frameEnd) {
          fractionalFrame = frameStart + ((fractionalFrame - frameStart) % (span + 1));
        }
        applyFrame(fractionalFrame);
        if (now - lastUiFramePush >= 110) {
          lastUiFramePush = now;
          onFrameAdvanceRef.current(Math.round(fractionalFrame));
        }
        needsNext = true;
      }

      controls.update();
      renderer.render(scene, camera);

      const finish = () => {
        renderBusy = false;
        if (disposed) return;
        if (needsNext || renderDirty || isPlayingRef.current) {
          renderDirty = false;
          requestRender();
        }
      };

      if (isSoftwareGl) {
        afterDraw(finish);
      } else {
        finish();
      }
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      rafId = requestAnimationFrame(() => {
        renderDirty = false;
        drawStep();
      });
    };

    const rebuildLights = (nextSpec: SceneSpec) => {
      while (lightsGroup.children.length > 0) {
        lightsGroup.remove(lightsGroup.children[0]);
      }

      nextSpec.lights.forEach((l, idx) => {
        if (l.type === 'point') {
          const pl = new THREE.PointLight(l.color, l.intensity * 10, 35, 2);
          pl.position.set(...l.position);
          lightsGroup.add(pl);
        } else {
          const dl = new THREE.DirectionalLight(l.color, l.intensity);
          dl.position.set(...l.position);
          if (idx === 0 && !isSoftwareGl) {
            dl.castShadow = true;
            dl.shadow.mapSize.set(1024, 1024);
            dl.shadow.camera.near = 0.5;
            dl.shadow.camera.far = 35;
            dl.shadow.camera.left = -6;
            dl.shadow.camera.right = 6;
            dl.shadow.camera.top = 6;
            dl.shadow.camera.bottom = -6;
            dl.shadow.bias = -0.0005;
            dl.shadow.normalBias = 0.02;
          }
          lightsGroup.add(dl);
        }
      });
    };

    const rebuildScene = (nextSpec: SceneSpec) => {
      if (assembly) {
        scene.remove(assembly.group);
        assembly.dispose();
        assembly = null;
      }

      scene.background = new THREE.Color(nextSpec.background);
      scene.fog = new THREE.FogExp2(nextSpec.background, 0.052);
      gridHelper.visible = nextSpec.showGrid;
      rebuildLights(nextSpec);

      assembly = buildSceneAssembly(
        nextSpec,
        isSoftwareGl,
        renderer.capabilities.getMaxAnisotropy(),
      );
      scene.add(assembly.group);

      camera.fov = nextSpec.camera.fov;
      camera.updateProjectionMatrix();
      camera.position.set(...nextSpec.camera.position);
      controls.target.set(...nextSpec.camera.target);
      controls.update();

      fractionalFrame = frameRef.current;
      applyFrame(fractionalFrame);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      if (runtimeRef.current) {
        runtimeRef.current.assembly = assembly;
      }
      renderer.render(scene, camera);
      requestRender();
    };

    const startCameraTransition = (
      pos: [number, number, number],
      target: [number, number, number],
    ) => {
      _camTargetPos.set(...pos);
      _camTargetLook.set(...target);
      if (isSoftwareGl) {
        camera.position.copy(_camTargetPos);
        controls.target.copy(_camTargetLook);
        controls.update();
        camTransitionActive = false;
      } else {
        camTransitionActive = true;
      }
      lastTimestamp = performance.now();
      requestRender();
    };

    controls.addEventListener('start', () => {
      camTransitionActive = false;
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    };
    window.addEventListener('resize', handleResize);

    runtimeRef.current = {
      renderer,
      scene,
      camera,
      controls,
      assembly,
      lightsGroup,
      gridHelper,
      contactShadow,
      isSoftwareGl,
      requestRender,
      applyFrame,
      rebuildScene,
      startCameraTransition,
    };

    const mountedSpecRef = specRef.current;
    rebuildScene(mountedSpecRef);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      if (assembly) {
        scene.remove(assembly.group);
        assembly.dispose();
      }
      floorPlane.geometry.dispose();
      floorMat.dispose();
      contactShadow.geometry.dispose();
      shadowMat.dispose();
      envRT.dispose();
      renderer.dispose();
      runtimeRef.current = null;
    };
  }, []);

  const initialSpecMountRef = useRef(true);

  // Rebuild meshes/lights only when SceneSpec changes after initial mount
  useEffect(() => {
    if (initialSpecMountRef.current) {
      initialSpecMountRef.current = false;
      return;
    }
    const rt = runtimeRef.current;
    if (!rt) return;
    rt.rebuildScene(spec);
  }, [spec]);

  // Apply scrubbed frame when paused or externally updated
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (!isPlaying) {
      rt.applyFrame(frame);
      rt.requestRender();
    }
  }, [frame, isPlaying]);

  // Kick playback loop when Play toggled on
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (isPlaying) {
      rt.requestRender();
    }
  }, [isPlaying]);

  useImperativeHandle(ref, () => ({
    setCameraPreset(preset: CameraPreset) {
      const rt = runtimeRef.current;
      if (!rt) return;
      const target = specRef.current.camera.target;
      if (preset === 'studio') {
        rt.startCameraTransition(specRef.current.camera.position, target);
      } else if (preset === 'front') {
        rt.startCameraTransition([0, target[1] + 0.4, 6.8], target);
      } else if (preset === 'top') {
        rt.startCameraTransition([0.01, 8.2, 0.01], target);
      } else if (preset === 'iso') {
        rt.startCameraTransition([5.8, 5.2, 5.8], target);
      }
    },

    async exportGlb(): Promise<Blob> {
      const rt = runtimeRef.current;
      if (!rt || !rt.assembly) {
        throw new Error('3D scene is not ready for export.');
      }
      rt.applyFrame(frameRef.current);
      rt.assembly.group.updateMatrixWorld(true);

      const exporter = new GLTFExporter();
      return new Promise<Blob>((resolve, reject) => {
        exporter.parse(
          rt.assembly!.group,
          (result) => {
            if (result instanceof ArrayBuffer) {
              resolve(new Blob([result], { type: 'model/gltf-binary' }));
            } else {
              resolve(new Blob([JSON.stringify(result)], { type: 'application/json' }));
            }
          },
          (err) => reject(err instanceof Error ? err : new Error('GLB export failed')),
          { binary: true },
        );
      });
    },

    async captureSnapshot(width?: number, height?: number): Promise<Blob> {
      const rt = runtimeRef.current;
      if (!rt) throw new Error('Viewport is not initialized.');
      const canvas = rt.renderer.domElement;
      const prevW = canvas.clientWidth || window.innerWidth;
      const prevH = canvas.clientHeight || window.innerHeight;
      const targetW = width ?? specRef.current.render.resolutionX;
      const targetH = height ?? specRef.current.render.resolutionY;

      rt.camera.aspect = targetW / targetH;
      rt.camera.updateProjectionMatrix();
      rt.renderer.setSize(targetW, targetH, false);
      rt.applyFrame(frameRef.current);
      rt.renderer.render(rt.scene, rt.camera);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => {
          if (b) resolve(b);
          else reject(new Error('Failed to encode PNG snapshot.'));
        }, 'image/png');
      });

      rt.camera.aspect = prevW / Math.max(1, prevH);
      rt.camera.updateProjectionMatrix();
      rt.renderer.setSize(prevW, prevH, false);
      rt.requestRender();
      return blob;
    },

    async recordAnimation(onProgress) {
      const rt = runtimeRef.current;
      if (!rt) throw new Error('Viewport is not initialized.');
      const { frameStart, frameEnd, fps } = specRef.current.render;
      const canvas = rt.renderer.domElement;

      if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
        const png = await new Promise<Blob>((resolve, reject) => {
          rt.applyFrame(frameStart);
          rt.renderer.render(rt.scene, rt.camera);
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Capture failed'))), 'image/png');
        });
        return { blob: png, ext: 'png' };
      }

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';

      if (!mimeType) {
        const png = await new Promise<Blob>((resolve, reject) => {
          rt.applyFrame(frameStart);
          rt.renderer.render(rt.scene, rt.camera);
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Capture failed'))), 'image/png');
        });
        return { blob: png, ext: 'png' };
      }

      const stream = canvas.captureStream(fps);
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: mimeType }));
        };
      });

      recorder.start();
      const total = Math.max(1, frameEnd - frameStart + 1);
      const frameDelay = Math.max(20, Math.round(1000 / fps));

      for (let f = frameStart; f <= frameEnd; f += 1) {
        rt.applyFrame(f);
        rt.renderer.render(rt.scene, rt.camera);
        onProgress?.(f - frameStart + 1, total);
        await new Promise((r) => setTimeout(r, frameDelay));
      }

      recorder.stop();
      const blob = await donePromise;
      rt.applyFrame(frameRef.current);
      rt.requestRender();
      return { blob, ext: 'webm' };
    },
  }));

  return (
    <div
      className="relative w-full h-full bg-[#141619]"
      data-testid="viewport-3d"
      data-scene-id={spec.id}
      data-playing={isPlaying ? 'true' : 'false'}
      data-frame={frame}
    >
      <div ref={mountRef} className="w-full h-full" />
      {contextError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#141619] p-6">
          <div className="max-w-md rounded-lg border border-[#2d333d] bg-[#1c1f24] p-6 text-center">
            <h2 className="text-base font-semibold text-[#e6e8ec]">3D Viewport Unavailable</h2>
            <p className="mt-2 text-sm text-[#9aa3b2]">{contextError}</p>
          </div>
        </div>
      )}
    </div>
  );
});
