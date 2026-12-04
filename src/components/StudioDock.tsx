import { useState } from 'react';
import {
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Film,
  Grid3X3,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { SceneSpec } from '../scene/schema';
import type { CameraPreset } from './Viewport3D';

export type DockTab = 'prompt' | 'presets' | 'timeline' | 'script' | 'export';

interface StudioDockProps {
  spec: SceneSpec;
  presets: SceneSpec[];
  activeTab: DockTab;
  onTabChange: (tab: DockTab) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  frame: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onFrameChange: (frame: number) => void;
  onSelectPreset: (preset: SceneSpec) => void;
  onLoadOriginalScript: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onToggleGrid: () => void;
  onUpdateRenderSettings: (patch: Partial<SceneSpec['render']>) => void;
  scriptText: string;
  onScriptChange: (next: string) => void;
  onApplyScript: () => void;
  scriptMessage: { type: 'info' | 'warning'; text: string } | null;
  onGenerateScene: (title: string, prompt: string, format: 'MP4' | 'GLB') => Promise<void>;
  isGenerating: boolean;
  generateError: string | null;
  onExportGlb: () => Promise<void>;
  onExportScript: () => void;
  onExportSnapshot: () => Promise<void>;
  onExportVideo: () => Promise<void>;
  exportStatus: string | null;
  isExporting: boolean;
}

const TAB_ITEMS: { id: DockTab; label: string }[] = [
  { id: 'prompt', label: 'AI Agent' },
  { id: 'presets', label: 'Scenes' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'script', label: 'scene.py' },
  { id: 'export', label: 'Export' },
];

export function StudioDock({
  spec,
  presets,
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapsed,
  frame,
  isPlaying,
  onTogglePlay,
  onFrameChange,
  onSelectPreset,
  onLoadOriginalScript,
  onCameraPreset,
  onToggleGrid,
  onUpdateRenderSettings,
  scriptText,
  onScriptChange,
  onApplyScript,
  scriptMessage,
  onGenerateScene,
  isGenerating,
  generateError,
  onExportGlb,
  onExportScript,
  onExportSnapshot,
  onExportVideo,
  exportStatus,
  isExporting,
}: StudioDockProps) {
  const [promptTitle, setPromptTitle] = useState('');
  const [promptBody, setPromptBody] = useState('');
  const [promptFormat, setPromptFormat] = useState<'MP4' | 'GLB'>('MP4');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmitPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptTitle.trim() && !promptBody.trim()) {
      setValidationError('Enter a scene title or description to run the Gemini 3D agent.');
      return;
    }
    setValidationError(null);
    await onGenerateScene(promptTitle.trim(), promptBody.trim(), promptFormat);
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center px-3"
      data-testid="studio-dock"
    >
      {/* Collapse / Expand toggle */}
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show Controls' : 'Hide Controls'}
        className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-t-md border border-[#2c313b] bg-[#1a1d23] px-3 py-1.5 text-xs font-medium text-[#c5ccd6] hover:border-[#3d4452] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ea6a20] transition-colors whitespace-nowrap"
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {!collapsed && (
        <section
          aria-label="Blender Studio Controls"
          className="pointer-events-auto w-full max-w-[920px] rounded-xl border border-[#2c313b] bg-[#1a1d23] shadow-2xl"
        >
          {/* Compact Top Navigation Bar inside Dock */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#272c35] px-4 py-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-[#13161b] p-1" role="tablist">
              {TAB_ITEMS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => onTabChange(tab.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#ea6a20] ${
                      isActive
                        ? 'bg-[#ea6a20] text-white'
                        : 'text-[#a3acb9] hover:text-white hover:bg-[#20242c]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Quick Playback + Frame Readout */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
                className="flex items-center gap-1.5 rounded-md border border-[#313743] bg-[#22262e] px-3 py-1.5 text-xs font-medium text-[#e6e8ec] hover:border-[#464f60] hover:bg-[#2a2f3a] transition-colors whitespace-nowrap shrink-0"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5 text-[#ea6a20]" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 text-[#ea6a20]" aria-hidden="true" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <span className="font-mono text-xs tabular-nums text-[#9aa3b2] whitespace-nowrap">
                Frame {frame} / {spec.render.frameEnd} · {spec.render.fps} fps
              </span>
            </div>
          </div>

          {/* Active Tab Body */}
          <div className="p-4">
            {activeTab === 'prompt' && (
              <form onSubmit={handleSubmitPrompt} className="space-y-3" noValidate>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                  <div className="md:col-span-4">
                    <label
                      htmlFor="scene-title-input"
                      className="block text-xs font-medium text-[#b8c0cc] mb-1"
                    >
                      Scene Title
                    </label>
                    <input
                      id="scene-title-input"
                      type="text"
                      value={promptTitle}
                      onChange={(e) => setPromptTitle(e.target.value)}
                      placeholder="e.g. Machined Brass Chronometer"
                      className="w-full rounded-md border border-[#2f3541] bg-[#13161b] px-3 py-2 text-sm text-[#e6e8ec] placeholder-[#687182] focus:border-[#ea6a20] focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-6">
                    <label
                      htmlFor="scene-prompt-input"
                      className="block text-xs font-medium text-[#b8c0cc] mb-1"
                    >
                      Scene Prompt
                    </label>
                    <input
                      id="scene-prompt-input"
                      type="text"
                      value={promptBody}
                      onChange={(e) => setPromptBody(e.target.value)}
                      placeholder="Describe geometry, materials, lighting, and animation..."
                      className="w-full rounded-md border border-[#2f3541] bg-[#13161b] px-3 py-2 text-sm text-[#e6e8ec] placeholder-[#687182] focus:border-[#ea6a20] focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-2 flex flex-col justify-end">
                    <label
                      htmlFor="output-format-select"
                      className="block text-xs font-medium text-[#b8c0cc] mb-1"
                    >
                      Target Output
                    </label>
                    <select
                      id="output-format-select"
                      value={promptFormat}
                      onChange={(e) => setPromptFormat(e.target.value as 'MP4' | 'GLB')}
                      className="w-full rounded-md border border-[#2f3541] bg-[#13161b] px-2.5 py-2 text-sm text-[#e6e8ec] focus:border-[#ea6a20] focus:outline-none"
                    >
                      <option value="MP4">MP4 Video</option>
                      <option value="GLB">GLB Model</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#8b94a3]">
                    Uses Gemini on the server to build a multi-part 3D scene and synchronized headless{' '}
                    <span className="font-mono text-[#c5ccd6]">scripts/scene.py</span>.
                  </p>
                  <button
                    type="submit"
                    disabled={isGenerating}
                    className="flex items-center gap-2 rounded-md bg-[#ea6a20] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d95f18] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isGenerating ? 'Generating Scene...' : 'Generate 3D Scene'}</span>
                  </button>
                </div>

                {(validationError || generateError) && (
                  <p
                    role="alert"
                    className="rounded-md border border-[#613232] bg-[#2a191b] px-3 py-2 text-xs text-[#f2a7a7]"
                  >
                    {validationError || generateError}
                  </p>
                )}
              </form>
            )}

            {activeTab === 'presets' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {presets.map((preset) => {
                    const selected = preset.id === spec.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectPreset(preset)}
                        className={`flex flex-col items-start rounded-lg border p-3 text-left transition-colors ${
                          selected
                            ? 'border-[#ea6a20] bg-[#24201e]'
                            : 'border-[#2c313b] bg-[#15181d] hover:border-[#424a59] hover:bg-[#1e222a]'
                        }`}
                      >
                        <span className="text-sm font-semibold text-[#e6e8ec]">{preset.title}</span>
                        <span className="mt-1 text-xs text-[#8f98a8] line-clamp-2">
                          {preset.description}
                        </span>
                        <span className="mt-2 font-mono text-[11px] tabular-nums text-[#7b8494]">
                          {preset.parts.length} parts · {preset.render.frameEnd}f · {preset.render.outputFormat}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between border-t border-[#272c35] pt-2.5">
                  <span className="text-xs text-[#8b94a3]">
                    Want the exact single-cube starter script from this repository?
                  </span>
                  <button
                    type="button"
                    onClick={onLoadOriginalScript}
                    className="flex items-center gap-1.5 rounded-md border border-[#313743] bg-[#22262e] px-3 py-1.5 text-xs font-medium text-[#d8dde6] hover:border-[#464f60] hover:text-white transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Load Original scene.py</span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'timeline' && (
              <div className="space-y-3.5">
                <div className="flex items-center gap-4">
                  <label htmlFor="frame-scrubber" className="text-xs font-medium text-[#b8c0cc] whitespace-nowrap">
                    Timeline Frame
                  </label>
                  <input
                    id="frame-scrubber"
                    type="range"
                    min={spec.render.frameStart}
                    max={spec.render.frameEnd}
                    value={frame}
                    onChange={(e) => onFrameChange(Number(e.target.value))}
                    className="studio-slider flex-1"
                  />
                  <span className="w-16 text-right font-mono text-xs tabular-nums text-[#e6e8ec]">
                    {frame} / {spec.render.frameEnd}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#272c35] pt-3">
                  {/* Camera Presets */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 flex items-center gap-1 text-xs text-[#8b94a3]">
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      View
                    </span>
                    {(['studio', 'front', 'top', 'iso'] as CameraPreset[]).map((cam) => (
                      <button
                        key={cam}
                        type="button"
                        onClick={() => onCameraPreset(cam)}
                        className="rounded-md border border-[#313743] bg-[#22262e] px-2.5 py-1.5 text-xs font-medium capitalize text-[#d6dce6] hover:border-[#4a5366] hover:text-white transition-colors whitespace-nowrap"
                      >
                        {cam}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={onToggleGrid}
                      aria-pressed={spec.showGrid}
                      className={`ml-1 flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        spec.showGrid
                          ? 'border-[#4b5568] bg-[#272d38] text-white'
                          : 'border-[#2c313b] bg-[#16191f] text-[#8b94a3]'
                      }`}
                    >
                      <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Grid</span>
                    </button>
                  </div>

                  {/* Render Config */}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#9aa3b2]">
                    <label className="flex items-center gap-1.5">
                      <span>Samples</span>
                      <select
                        aria-label="Cycles samples"
                        value={spec.render.samples}
                        onChange={(e) => onUpdateRenderSettings({ samples: Number(e.target.value) })}
                        className="rounded border border-[#2f3541] bg-[#13161b] px-2 py-1 font-mono text-xs text-[#e6e8ec]"
                      >
                        <option value={16}>16</option>
                        <option value={32}>32</option>
                        <option value={64}>64</option>
                        <option value={128}>128</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span>Resolution</span>
                      <select
                        aria-label="Render resolution"
                        value={`${spec.render.resolutionX}x${spec.render.resolutionY}`}
                        onChange={(e) => {
                          const [rx, ry] = e.target.value.split('x').map(Number);
                          onUpdateRenderSettings({ resolutionX: rx, resolutionY: ry });
                        }}
                        className="rounded border border-[#2f3541] bg-[#13161b] px-2 py-1 font-mono text-xs text-[#e6e8ec]"
                      >
                        <option value="720x720">720×720</option>
                        <option value="1080x1080">1080×1080</option>
                        <option value="1280x720">1280×720</option>
                      </select>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'script' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-[#b8c0cc]">
                    <Code2 className="h-3.5 w-3.5 text-[#ea6a20]" aria-hidden="true" />
                    <span className="font-mono">scripts/scene.py</span>
                    <span className="text-[#7e8796]">· Standalone Headless Blender 4.x Python</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyScript}
                      className="flex items-center gap-1.5 rounded-md border border-[#313743] bg-[#22262e] px-2.5 py-1.5 text-xs font-medium text-[#d6dce6] hover:border-[#4a5366] hover:text-white transition-colors whitespace-nowrap"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onApplyScript}
                      className="flex items-center gap-1.5 rounded-md bg-[#ea6a20] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d95f18] transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Sync Script to 3D</span>
                    </button>
                  </div>
                </div>

                <textarea
                  aria-label="Blender Python script editor"
                  value={scriptText}
                  onChange={(e) => onScriptChange(e.target.value)}
                  spellCheck={false}
                  rows={8}
                  className="w-full rounded-md border border-[#2c313b] bg-[#111419] p-3 font-mono text-xs leading-relaxed text-[#d4dae4] focus:border-[#ea6a20] focus:outline-none resize-y"
                />

                {scriptMessage && (
                  <p
                    className={`text-xs ${
                      scriptMessage.type === 'warning' ? 'text-[#f0b467]' : 'text-[#8fd1a8]'
                    }`}
                  >
                    {scriptMessage.text}
                  </p>
                )}
              </div>
            )}

            {activeTab === 'export' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={onExportGlb}
                    className="flex items-center justify-center gap-2 rounded-lg bg-[#ea6a20] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#d95f18] disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    <Box className="h-4 w-4" aria-hidden="true" />
                    <span>Download .GLB Model</span>
                  </button>

                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={onExportScript}
                    className="flex items-center justify-center gap-2 rounded-lg border border-[#323845] bg-[#22262e] px-4 py-2.5 text-xs font-medium text-[#e6e8ec] hover:border-[#4c5569] hover:bg-[#2a2f3a] disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    <Download className="h-4 w-4 text-[#ea6a20]" aria-hidden="true" />
                    <span>Download scene.py</span>
                  </button>

                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={onExportSnapshot}
                    className="flex items-center justify-center gap-2 rounded-lg border border-[#323845] bg-[#22262e] px-4 py-2.5 text-xs font-medium text-[#e6e8ec] hover:border-[#4c5569] hover:bg-[#2a2f3a] disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    <ImageIcon className="h-4 w-4 text-[#ea6a20]" aria-hidden="true" />
                    <span>Render Snapshot (.PNG)</span>
                  </button>

                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={onExportVideo}
                    className="flex items-center justify-center gap-2 rounded-lg border border-[#323845] bg-[#22262e] px-4 py-2.5 text-xs font-medium text-[#e6e8ec] hover:border-[#4c5569] hover:bg-[#2a2f3a] disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    <Film className="h-4 w-4 text-[#ea6a20]" aria-hidden="true" />
                    <span>Render Video (.WEBM)</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8f98a8]">
                  <span className="flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    {spec.parts.length} meshes · {spec.render.resolutionX}×{spec.render.resolutionY} ·{' '}
                    {spec.render.engine} ({spec.render.samples} samples)
                  </span>
                  {exportStatus && (
                    <span className="font-mono text-[#a3d9b1]" role="status">
                      {exportStatus}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
