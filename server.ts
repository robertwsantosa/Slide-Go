import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import { countWords, sanitizePersona, sanitizeTrackConfig } from './src/game/rules.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// ---- LRU Cache Utility ----
class LruCache<V> {
  private max: number;
  private map = new Map<string, V>();

  constructor(max: number) {
    this.max = max;
  }

  get(key: string): V | undefined {
    const val = this.map.get(key);
    if (val !== undefined) {
      this.map.delete(key);
      this.map.set(key, val);
    }
    return val;
  }

  set(key: string, val: V): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, val);
    if (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
  }
}

const personaCache = new LruCache<ReturnType<typeof sanitizePersona>>(60);
const trackCache = new LruCache<ReturnType<typeof sanitizeTrackConfig>>(40);
const ttsServerCache = new LruCache<{ audioBase64: string; mimeType: string; modelUsed: string }>(160);

// Per-model quota cooldown map (prevents hammering a rate-limited model)
const modelCooldownUntil = new Map<string, number>();

function isModelCoolingDown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  return typeof until === 'number' && Date.now() < until;
}

function noteModelError(model: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    modelCooldownUntil.set(model, Date.now() + 60_000);
  } else if (/404|NOT_FOUND/i.test(msg)) {
    modelCooldownUntil.set(model, Date.now() + 300_000);
  } else {
    modelCooldownUntil.set(model, Date.now() + 10_000);
  }
}

// ---- Shared Gemini Clients (server-only) ----
function getGeminiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

let sharedAi: GoogleGenAI | null = null;
let sharedTtsAi: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = getGeminiKey();
  if (!apiKey) return null;
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return sharedAi;
}

function getTtsAiClient(): GoogleGenAI | null {
  const apiKey = getGeminiKey();
  if (!apiKey) return null;
  if (!sharedTtsAi) {
    // speechMetadata and speechConfig require v1beta on @google/genai 3.x
    sharedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return sharedTtsAi;
}

// ---- Zod Request Schemas ----
const PersonaRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(2, 'Please describe a persona theme.')
    .max(260, 'Prompt is too long.')
    .refine((val) => countWords(val) <= 35, 'Keep your persona prompt to 35 words or fewer.'),
});

const TrackRequestSchema = z.object({
  imageBase64: z.string().min(60, 'Please provide a valid image.').max(7_500_000, 'Image exceeds 5MB limit.'),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
  hint: z.string().trim().max(140).optional().default(''),
});

const TtsRequestSchema = z.object({
  text: z.string().trim().min(1).max(200),
  voiceStyle: z.string().trim().max(160).optional().default('Lively arcade race announcer'),
  voiceName: z.enum(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']).optional().default('Puck'),
});

// ---- Structured Gemini Response Schemas ----
const personaResponseSchema = {
  type: Type.OBJECT,
  properties: {
    race_name: { type: Type.STRING, description: 'Catchy race title (2-5 words).' },
    intro_sentence: { type: Type.STRING, description: 'Short punchy hype line (max 10 words).' },
    start_announcement: {
      type: Type.STRING,
      description:
        'A short 4-to-7 word in-character lead-in phrase ending with exact countdown "in 3, 2, 1, Go!" (e.g. "Starting already ah in 3, 2, 1, Go!").',
    },
    voice_style: {
      type: Type.STRING,
      description: 'Concise TTS voice direction describing tone, accent, energy, and pacing.',
    },
    voice_name: {
      type: Type.STRING,
      description: 'One of: Puck, Charon, Kore, Fenrir, Zephyr.',
    },
    obstacle_sequence: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '4 to 5 obstacle identifiers from: cone, barrier, kopi_spill, durian_bin, speed_bump, bubble_mine, ramp.',
    },
    npc_personas: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          personality: { type: Type.STRING },
        },
        required: ['name', 'personality'],
      },
      description: 'Exactly 3 distinct funny NPC rival names and short personalities.',
    },
    event_quips: {
      type: Type.OBJECT,
      properties: {
        jump: { type: Type.ARRAY, items: { type: Type.STRING } },
        powerup_use: { type: Type.ARRAY, items: { type: Type.STRING } },
        collision: { type: Type.ARRAY, items: { type: Type.STRING } },
        overtake: { type: Type.ARRAY, items: { type: Type.STRING } },
        overtaken: { type: Type.ARRAY, items: { type: Type.STRING } },
        victory: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['powerup_use', 'collision', 'overtake', 'overtaken', 'victory'],
    },
  },
  required: [
    'race_name',
    'intro_sentence',
    'start_announcement',
    'voice_style',
    'voice_name',
    'obstacle_sequence',
    'npc_personas',
    'event_quips',
  ],
};

const trackResponseSchema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING, description: 'Vivid 2-4 word race track name inspired by the photo.' },
    theme_summary: { type: Type.STRING, description: 'One-sentence description of the track visual mood.' },
    environmentStyle: {
      type: Type.STRING,
      description: 'One of: neon_alley, cyber_highway, tropical_future, retro_arcade, sunset_boulevard.',
    },
    palette: {
      type: Type.OBJECT,
      properties: {
        skyTop: { type: Type.STRING, description: '6-digit hex color e.g. #0b1020' },
        skyHorizon: { type: Type.STRING },
        fogColor: { type: Type.STRING },
        roadBase: { type: Type.STRING },
        roadLaneLine: { type: Type.STRING },
        railPrimary: { type: Type.STRING },
        railSecondary: { type: Type.STRING },
        accentWarm: { type: Type.STRING },
        accentCool: { type: Type.STRING },
        buildingBase: { type: Type.STRING },
        buildingWindow: { type: Type.STRING },
        lanternColor: { type: Type.STRING },
      },
      required: [
        'skyTop',
        'skyHorizon',
        'fogColor',
        'roadBase',
        'roadLaneLine',
        'railPrimary',
        'railSecondary',
        'accentWarm',
        'accentCool',
        'buildingBase',
        'buildingWindow',
        'lanternColor',
      ],
    },
    segmentElevations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '12 segment elevation strings, each one of: flat, up, down.',
    },
    narrowSegmentIndices: {
      type: Type.ARRAY,
      items: { type: Type.INTEGER },
      description: '1 to 3 segment indices (between 2 and 9) that have a narrow lane bottleneck.',
    },
    preferredObstacles: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 6 obstacle kinds from: cone, barrier, kopi_spill, durian_bin, speed_bump, bubble_mine.',
    },
    hazardDensity: {
      type: Type.NUMBER,
      description: 'Hazard density from 0.65 (chill) to 1.05 (intense).',
    },
  },
  required: [
    'name',
    'theme_summary',
    'environmentStyle',
    'palette',
    'segmentElevations',
    'narrowSegmentIndices',
    'preferredObstacles',
    'hazardDensity',
  ],
};

function parseJsonSafe(rawText: string | undefined): Record<string, unknown> {
  if (!rawText) throw new Error('Empty model response');
  const trimmed = rawText.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(trimmed);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Model did not return a JSON object');
  }
  return parsed as Record<string, unknown>;
}

// ---- Express Server ----
async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getGeminiKey()),
    });
  });

  // Priority 2: Tell-and-Generate Custom Persona (Cascading Gemini 4 JSON)
  app.post('/api/persona/generate', async (req, res) => {
    const parsedReq = PersonaRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({
        error: parsedReq.error.issues[0]?.message || 'Invalid persona prompt.',
      });
    }

    const { prompt } = parsedReq.data;
    const cacheKey = prompt.toLowerCase();
    const cached = personaCache.get(cacheKey);
    if (cached) {
      return res.json({ persona: cached, cached: true });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    const modelCascade = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
    let lastErr: unknown = null;

    for (const model of modelCascade) {
      if (isModelCoolingDown(model)) continue;
      try {
        const config: Record<string, unknown> = {
          systemInstruction:
            'You are a witty arcade kart racing commentator designer for "Slide & Go", a quick 45-second 4-lane webcam kart racer. ' +
            'Generate hilarious, culturally vivid, family-friendly race personas with short punchy quips (max 12 words each). ' +
            'CRITICAL: start_announcement MUST have a 4-to-6 word in-character lead-in followed by "in 3, 2, 1, Go!" so the voice clip syncs cleanly with on-screen 3-2-1-GO visuals.',
          responseMimeType: 'application/json',
          responseSchema: personaResponseSchema,
        };
        if (model === 'gemini-4-hydrogen') {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        const response = await ai.models.generateContent({
          model,
          contents: `Create a Slide & Go race persona based on this theme: "${prompt}"`,
          config,
        });

        const rawObj = parseJsonSafe(response.text);
        const sanitized = sanitizePersona({
          ...(rawObj as Record<string, unknown>),
          id: `custom_persona_${crypto.createHash('sha1').update(cacheKey + Date.now()).digest('hex').slice(0, 10)}`,
          isCustom: true,
          modelUsed: model,
        });

        personaCache.set(cacheKey, sanitized);
        return res.json({ persona: sanitized, cached: false, modelUsed: model });
      } catch (err) {
        lastErr = err;
        noteModelError(model, err);
        console.warn(`[Persona Cascade] Model ${model} failed:`, err instanceof Error ? err.message : err);
      }
    }

    const detail = lastErr instanceof Error ? lastErr.message : 'All Gemini models temporarily unavailable.';
    return res.status(502).json({
      error: `Could not generate custom persona right now (${detail.slice(0, 120)}). Please try again or pick a preset persona.`,
    });
  });

  // Priority 3: Snap-and-Generate Custom Track (Cascading Gemini Multimodal Vision)
  app.post('/api/track/generate', async (req, res) => {
    const parsedReq = TrackRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({
        error: parsedReq.error.issues[0]?.message || 'Invalid track image payload.',
      });
    }

    const { imageBase64, mimeType, hint } = parsedReq.data;
    const rawBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    const hash = crypto
      .createHash('sha256')
      .update(rawBase64.slice(0, 120_000))
      .update('|')
      .update(hint.toLowerCase())
      .digest('hex')
      .slice(0, 16);

    const cached = trackCache.get(hash);
    if (cached) {
      return res.json({ track: cached, cached: true });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    const modelCascade = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
    let lastErr: unknown = null;

    for (const model of modelCascade) {
      if (isModelCoolingDown(model)) continue;
      try {
        const config: Record<string, unknown> = {
          systemInstruction:
            'You are a 3D arcade racing level designer for "Slide & Go". Analyze the uploaded photo and faithfully extract its REAL dominant brightness, mood, and color palette — do NOT force dark night colors on a bright, sunny, cream, pastel, or indoor mural photo! Match environmentStyle accurately: "tropical_future" for greenery/trees/plants/durians/parks/tropical murals, "sunset_boulevard" for beaches/warm golden skies, "retro_arcade" for colorful pop-art/arcades/grids, "cyber_highway" for sleek modern offices/bridges/highways, and "neon_alley" only for dark night streets. Ensure strong visual contrast between roadBase and roadLaneLine/railPrimary/railSecondary so the 4 lanes are easy to read. Also output 12 elevation segments (flat/up/down), narrow lane bottlenecks, and fitting comical obstacle mix.',
          responseMimeType: 'application/json',
          responseSchema: trackResponseSchema,
        };
        if (model === 'gemini-4-hydrogen') {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        const promptText = hint
          ? `Transform this photo into a vibrant 4-lane Slide & Go race track. Player hint: "${hint}". Return strict JSON.`
          : 'Transform this photo into a vibrant 4-lane Slide & Go race track with high-contrast road readability. Return strict JSON.';

        const response = await ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: rawBase64,
                },
              },
              { text: promptText },
            ],
          },
          config,
        });

        const rawObj = parseJsonSafe(response.text);
        const seedNum = parseInt(hash.slice(0, 8), 16);
        const sanitizedTrack = sanitizeTrackConfig({
          ...(rawObj as Record<string, unknown>),
          id: `track_snap_${hash.slice(0, 10)}`,
          seed: seedNum,
          modelUsed: model,
        });

        trackCache.set(hash, sanitizedTrack);
        return res.json({ track: sanitizedTrack, cached: false, modelUsed: model });
      } catch (err) {
        lastErr = err;
        noteModelError(model, err);
        console.warn(`[Track Cascade] Model ${model} failed:`, err instanceof Error ? err.message : err);
      }
    }

    const detail = lastErr instanceof Error ? lastErr.message : 'All Gemini vision models temporarily unavailable.';
    return res.status(502).json({
      error: `Could not build track from photo right now (${detail.slice(0, 120)}). Please retry or race on Neon Future.`,
    });
  });

  // Priority 2: Cascading TTS Voice Synthesis (ttsServerCache -> 3.8-flash-tts -> 3.8-flash-lite-tts -> browser fallback)
  app.post('/api/tts', async (req, res) => {
    const parsedReq = TtsRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({ error: 'Invalid TTS payload.' });
    }

    const { text, voiceStyle, voiceName } = parsedReq.data;
    const cacheKey = `${voiceName}|${voiceStyle.slice(0, 60)}|${text}`;
    const cached = ttsServerCache.get(cacheKey);
    if (cached) {
      return res.json({ ...cached, source: 'cache' });
    }

    const ttsAi = getTtsAiClient();
    if (!ttsAi) {
      return res.json({ audioBase64: null, mimeType: null, source: 'browser_fallback' });
    }

    const ttsCascade = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
    for (const model of ttsCascade) {
      if (isModelCoolingDown(model)) continue;
      try {
        const response = await ttsAi.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: {
                    style: voiceStyle,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        const part = response.candidates?.[0]?.content?.parts?.[0];
        const base64Audio = part?.inlineData?.data;
        const mimeType = part?.inlineData?.mimeType || 'audio/wav';
        if (base64Audio) {
          const entry = { audioBase64: base64Audio, mimeType, modelUsed: model };
          ttsServerCache.set(cacheKey, entry);
          return res.json({ ...entry, source: model });
        }
      } catch (err) {
        noteModelError(model, err);
        console.warn(`[TTS Cascade] Model ${model} failed:`, err instanceof Error ? err.message : err);
      }
    }

    return res.json({ audioBase64: null, mimeType: null, source: 'browser_fallback' });
  });

  // Frontend serving (Vite dev middleware in dev, static dist in prod)
  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Slide & Go server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Slide & Go server:', err);
  process.exit(1);
});
