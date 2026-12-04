import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { validateAndNormalizeSceneSpec } from './src/scene/schema.ts';
import { sceneToBlenderPython } from './src/scene/blenderExport.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MODEL_NAME = 'gemini-4-hydrogen';

const SCENE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Short descriptive title of the 3D scene' },
    description: { type: Type.STRING, description: 'Concise 1-sentence summary of the composition' },
    background: { type: Type.STRING, description: 'Hex background color like #15181d' },
    showGrid: { type: Type.BOOLEAN },
    parts: {
      type: Type.ARRAY,
      description: '4 to 12 distinct 3D mesh parts forming a cohesive composite subject grounded at y >= 0',
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          geometry: {
            type: Type.STRING,
            description:
              'One of: bevel_box, box, sphere, cylinder, cone, torus, torus_knot, icosahedron, capsule, plane, lathe_vase',
          },
          size: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description: '[width, height, depth] in meters',
          },
          position: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description: '[x, y, z] in Three.js Y-up coordinates, grounded so parts rest cleanly on y >= 0',
          },
          rotationDeg: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description: '[rx, ry, rz] initial rotation in degrees',
          },
          bevel: { type: Type.NUMBER },
          material: {
            type: Type.OBJECT,
            properties: {
              color: { type: Type.STRING, description: 'Hex color like #d87131' },
              roughness: { type: Type.NUMBER, description: '0.08 to 0.95' },
              metalness: { type: Type.NUMBER, description: '0.0 to 1.0' },
              emissive: { type: Type.STRING },
              emissiveIntensity: { type: Type.NUMBER },
              clearcoat: { type: Type.NUMBER },
              transparent: { type: Type.BOOLEAN },
              opacity: { type: Type.NUMBER },
            },
            required: ['color', 'roughness', 'metalness'],
          },
          animation: {
            type: Type.OBJECT,
            properties: {
              type: {
                type: Type.STRING,
                description: 'One of: none, spin, orbit, bob, sway',
              },
              axis: { type: Type.STRING, description: 'One of: x, y, z' },
              revolutions: { type: Type.NUMBER },
              amplitude: { type: Type.NUMBER },
              orbitRadius: { type: Type.NUMBER },
            },
            required: ['type', 'axis'],
          },
        },
        required: ['id', 'name', 'geometry', 'size', 'position', 'rotationDeg', 'material'],
      },
    },
    lights: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, description: 'sun, point, or rim' },
          color: { type: Type.STRING },
          intensity: { type: Type.NUMBER },
          position: { type: Type.ARRAY, items: { type: Type.NUMBER } },
        },
        required: ['type', 'color', 'intensity', 'position'],
      },
    },
    camera: {
      type: Type.OBJECT,
      properties: {
        position: { type: Type.ARRAY, items: { type: Type.NUMBER } },
        target: { type: Type.ARRAY, items: { type: Type.NUMBER } },
        fov: { type: Type.NUMBER },
      },
      required: ['position', 'target', 'fov'],
    },
    render: {
      type: Type.OBJECT,
      properties: {
        engine: { type: Type.STRING, description: 'CYCLES or EEVEE' },
        samples: { type: Type.INTEGER },
        resolutionX: { type: Type.INTEGER },
        resolutionY: { type: Type.INTEGER },
        frameStart: { type: Type.INTEGER },
        frameEnd: { type: Type.INTEGER },
        fps: { type: Type.INTEGER },
        outputFormat: { type: Type.STRING, description: 'MP4 or GLB' },
      },
      required: ['engine', 'samples', 'resolutionX', 'resolutionY', 'frameStart', 'frameEnd', 'fps', 'outputFormat'],
    },
  },
  required: ['title', 'description', 'background', 'showGrid', 'parts', 'lights', 'camera', 'render'],
};

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateSceneWithRetry(
  ai: GoogleGenAI,
  promptText: string,
  outputFormat: 'MP4' | 'GLB',
) {
  const systemInstruction = `You are a Blender 3D Technical Artist and Procedural Geometry Architect.
Design a cohesive, visually striking 3D studio scene composed of 4 to 12 distinct parts in Three.js Y-up coordinates (meters).
Rules:
1. Build composite silhouettes (primary body, secondary structure, accent trims) rather than a single primitive.
2. Ground all resting objects cleanly so bases sit flush at y >= 0 with no floating parts unless intentionally orbiting.
3. Vary roughness by at least 0.25 and metalness between adjacent parts for crisp PBR light response.
4. Keep the hero assembly centered near (0, 1.2, 0) within a 5m radius and aim the camera cleanly at it.
5. Set render.engine to 'CYCLES', render.samples to 16, resolution 720x720, frameStart 1, frameEnd 48, fps 24, and outputFormat to '${outputFormat}'.`;

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Create a standalone 3D studio scene for this request:\n${promptText}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: SCENE_RESPONSE_SCHEMA,
        },
      });
      const text = response.text?.trim();
      if (!text) {
        throw new Error('Model returned an empty scene specification.');
      }
      return JSON.parse(text) as unknown;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|NOT_FOUND|400|403|404/i.test(msg)) {
        break;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/generate-scene', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const outputFormat = body.outputFormat === 'GLB' ? 'GLB' : 'MP4';

    if (!title && !prompt) {
      res.status(400).json({
        error: 'Please enter a scene prompt or title before generating.',
      });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets, or use the built-in presets and scene.py editor.',
      });
      return;
    }

    try {
      const combinedPrompt = title && prompt ? `${title} — ${prompt}` : title || prompt;
      const rawSpec = await generateSceneWithRetry(ai, combinedPrompt, outputFormat);
      const spec = validateAndNormalizeSceneSpec(rawSpec);
      if (title && !spec.title) {
        spec.title = title;
      }
      spec.render.outputFormat = outputFormat;
      const script = sceneToBlenderPython(spec);
      res.json({ spec, script });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate 3D scene.';
      const status = /API_KEY_INVALID|PERMISSION_DENIED|403/i.test(message)
        ? 403
        : /RESOURCE_EXHAUSTED|429/i.test(message)
          ? 429
          : 502;
      res.status(status).json({
        error:
          status === 403
            ? 'Gemini API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.'
            : status === 429
              ? 'Gemini API rate limit reached. Wait a moment and try again.'
              : `Scene generation failed: ${message}`,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Blender AI Studio server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
