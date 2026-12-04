import { useCallback, useEffect, useRef, useState } from 'react';
import { Viewport3D, type CameraPreset, type Viewport3DHandle } from './components/Viewport3D';
import { StudioDock, type DockTab } from './components/StudioDock';
import { ORIGINAL_SCENE_PY, PRESET_SCENES } from './scene/presets';
import { sceneToBlenderPython } from './scene/blenderExport';
import { parseBlenderPython } from './scene/blenderParser';
import type { SceneSpec } from './scene/schema';

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function App() {
  const viewportRef = useRef<Viewport3DHandle | null>(null);

  const [spec, setSpec] = useState<SceneSpec>(() => PRESET_SCENES[0]);
  const [scriptText, setScriptText] = useState<string>(() =>
    sceneToBlenderPython(PRESET_SCENES[0]),
  );
  const [activeTab, setActiveTab] = useState<DockTab>('prompt');
  const [collapsed, setCollapsed] = useState(false);
  const [frame, setFrame] = useState(10);
  const [isPlaying, setIsPlaying] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [scriptMessage, setScriptMessage] = useState<{
    type: 'info' | 'warning';
    text: string;
  } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  // Keyboard shortcuts: Space to play/pause, H to hide/show controls
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;

      if (event.code === 'Space') {
        event.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        setCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSelectPreset = useCallback((preset: SceneSpec) => {
    setSpec(preset);
    setScriptText(sceneToBlenderPython(preset));
    setFrame(Math.min(10, preset.render.frameEnd));
    setIsPlaying(false);
    setGenerateError(null);
    setScriptMessage(null);
    setExportStatus(null);
  }, []);

  const handleLoadOriginalScript = useCallback(() => {
    const { spec: parsed } = parseBlenderPython(ORIGINAL_SCENE_PY, 'Original scripts/scene.py');
    setSpec(parsed);
    setScriptText(ORIGINAL_SCENE_PY);
    setFrame(10);
    setIsPlaying(false);
    setActiveTab('script');
    setScriptMessage({
      type: 'info',
      text: 'Loaded original repository scripts/scene.py (720×720 Cycles, 48-frame cube spin).',
    });
  }, []);

  const handleApplyScript = useCallback(() => {
    const { spec: parsed, warnings } = parseBlenderPython(scriptText, spec.title);
    setSpec(parsed);
    setFrame(parsed.render.frameStart);
    setIsPlaying(false);
    if (warnings.length > 0) {
      setScriptMessage({ type: 'warning', text: warnings[0] });
    } else {
      setScriptMessage({
        type: 'info',
        text: `Synced ${parsed.parts.length} mesh${parsed.parts.length === 1 ? '' : 'es'} to the 3D viewport.`,
      });
    }
  }, [scriptText, spec.title]);

  const handleGenerateScene = useCallback(
    async (title: string, prompt: string, outputFormat: 'MP4' | 'GLB') => {
      setIsGenerating(true);
      setGenerateError(null);
      try {
        const res = await fetch('/api/generate-scene', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, prompt, outputFormat }),
        });
        const data = (await res.json()) as {
          spec?: SceneSpec;
          script?: string;
          error?: string;
        };
        if (!res.ok || !data.spec) {
          throw new Error(data.error || `Request failed with status ${res.status}`);
        }
        setSpec(data.spec);
        setScriptText(data.script ?? sceneToBlenderPython(data.spec));
        setFrame(data.spec.render.frameStart);
        setIsPlaying(false);
        setExportStatus(null);
      } catch (err) {
        setGenerateError(
          err instanceof Error ? err.message : 'Unable to generate 3D scene.',
        );
      } finally {
        setIsGenerating(false);
      }
    },
    [],
  );

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    viewportRef.current?.setCameraPreset(preset);
  }, []);

  const handleToggleGrid = useCallback(() => {
    setSpec((prev) => ({ ...prev, showGrid: !prev.showGrid }));
  }, []);

  const handleUpdateRenderSettings = useCallback((patch: Partial<SceneSpec['render']>) => {
    setSpec((prev) => {
      const next: SceneSpec = {
        ...prev,
        render: { ...prev.render, ...patch },
      };
      setScriptText(sceneToBlenderPython(next));
      return next;
    });
  }, []);

  const handleExportGlb = useCallback(async () => {
    if (!viewportRef.current) return;
    setIsExporting(true);
    setExportStatus('Compiling binary GLB mesh...');
    try {
      const blob = await viewportRef.current.exportGlb();
      const slug = spec.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model';
      const filename = `${slug}.glb`;
      triggerBlobDownload(blob, filename);
      setExportStatus(`Saved ${filename} (${formatBytes(blob.size)})`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'GLB export failed.');
    } finally {
      setIsExporting(false);
    }
  }, [spec.title]);

  const handleExportScript = useCallback(() => {
    const blob = new Blob([scriptText], { type: 'text/x-python;charset=utf-8' });
    triggerBlobDownload(blob, 'scene.py');
    setExportStatus(`Saved scene.py (${formatBytes(blob.size)})`);
  }, [scriptText]);

  const handleExportSnapshot = useCallback(async () => {
    if (!viewportRef.current) return;
    setIsExporting(true);
    setExportStatus(`Rendering ${spec.render.resolutionX}×${spec.render.resolutionY} PNG...`);
    try {
      const blob = await viewportRef.current.captureSnapshot(
        spec.render.resolutionX,
        spec.render.resolutionY,
      );
      const filename = `${spec.id}-frame-${frame}.png`;
      triggerBlobDownload(blob, filename);
      setExportStatus(`Saved ${filename} (${formatBytes(blob.size)})`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Snapshot export failed.');
    } finally {
      setIsExporting(false);
    }
  }, [frame, spec.id, spec.render.resolutionX, spec.render.resolutionY]);

  const handleExportVideo = useCallback(async () => {
    if (!viewportRef.current) return;
    setIsPlaying(false);
    setIsExporting(true);
    setExportStatus('Recording animation frames...');
    try {
      const { blob, ext } = await viewportRef.current.recordAnimation((done, total) => {
        setExportStatus(`Rendering frame ${done} / ${total}...`);
      });
      const filename = `${spec.id}-render.${ext}`;
      triggerBlobDownload(blob, filename);
      setExportStatus(`Saved ${filename} (${formatBytes(blob.size)})`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Animation render failed.');
    } finally {
      setIsExporting(false);
    }
  }, [spec.id]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#141619]">
      {/* Full-viewport 3D WebGL Studio Canvas */}
      <Viewport3D
        ref={viewportRef}
        spec={spec}
        frame={frame}
        isPlaying={isPlaying}
        onFrameAdvance={setFrame}
      />

      {/* Minimal Top-Left Scene Identity Header (Zero Viewport Occlusion) */}
      <header className="pointer-events-none fixed left-5 top-5 z-10 max-w-md">
        <h1 className="text-base font-semibold tracking-tight text-[#f0f2f5] whitespace-nowrap">
          Blender AI Studio
        </h1>
        <p className="mt-0.5 text-xs text-[#9aa3b2]">
          {spec.title} <span aria-hidden="true">·</span> {spec.parts.length} parts{' '}
          <span aria-hidden="true">·</span> {spec.render.resolutionX}×{spec.render.resolutionY}{' '}
          <span aria-hidden="true">·</span> Drag to orbit
        </p>
      </header>

      {/* Unified Collapsible Bottom Control Dock */}
      <StudioDock
        spec={spec}
        presets={PRESET_SCENES}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((prev) => !prev)}
        frame={frame}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((prev) => !prev)}
        onFrameChange={(next) => {
          setIsPlaying(false);
          setFrame(next);
        }}
        onSelectPreset={handleSelectPreset}
        onLoadOriginalScript={handleLoadOriginalScript}
        onCameraPreset={handleCameraPreset}
        onToggleGrid={handleToggleGrid}
        onUpdateRenderSettings={handleUpdateRenderSettings}
        scriptText={scriptText}
        onScriptChange={setScriptText}
        onApplyScript={handleApplyScript}
        scriptMessage={scriptMessage}
        onGenerateScene={handleGenerateScene}
        isGenerating={isGenerating}
        generateError={generateError}
        onExportGlb={handleExportGlb}
        onExportScript={handleExportScript}
        onExportSnapshot={handleExportSnapshot}
        onExportVideo={handleExportVideo}
        exportStatus={exportStatus}
        isExporting={isExporting}
      />
    </main>
  );
}

export default App;
