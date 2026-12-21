import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface GroundedPlace {
  name: string;
  url: string;
  reviewSnippets: string[];
}

interface GuideRequestBody {
  question?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  heading?: unknown;
  destinationName?: unknown;
  currentInstruction?: unknown;
  mode?: unknown;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractReviewSnippets(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const snippets: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      snippets.push(item.trim());
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const text =
        typeof obj.text === 'string'
          ? obj.text
          : typeof obj.snippet === 'string'
            ? obj.snippet
            : typeof obj.review === 'string'
              ? obj.review
              : null;
      if (text && text.trim()) {
        snippets.push(text.trim());
      }
    }
    if (snippets.length >= 2) break;
  }
  return snippets;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const ALLOWED_APK_ORIGINS = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
  ]);

  app.use('/api', (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_APK_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/guide', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as GuideRequestBody;
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (!question || question.length > 800) {
        res.status(400).json({ error: 'Please provide a question (up to 800 characters).' });
        return;
      }

      const lat =
        typeof body.latitude === 'number' && Number.isFinite(body.latitude) && Math.abs(body.latitude) <= 90
          ? body.latitude
          : undefined;
      const lng =
        typeof body.longitude === 'number' && Number.isFinite(body.longitude) && Math.abs(body.longitude) <= 180
          ? body.longitude
          : undefined;
      const heading =
        typeof body.heading === 'number' && Number.isFinite(body.heading)
          ? Math.round(((body.heading % 360) + 360) % 360)
          : undefined;

      const destinationName =
        typeof body.destinationName === 'string' ? body.destinationName.trim().slice(0, 120) : '';
      const currentInstruction =
        typeof body.currentInstruction === 'string' ? body.currentInstruction.trim().slice(0, 200) : '';
      const mode = body.mode === 'where_am_i' ? 'where_am_i' : 'assist';

      const contextLines: string[] = [];
      if (lat !== undefined && lng !== undefined) {
        contextLines.push(`User GPS coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
      }
      if (heading !== undefined) {
        contextLines.push(`User compass heading: ${heading}°`);
      }
      if (destinationName) {
        contextLines.push(`Active destination: ${destinationName}`);
      }
      if (currentInstruction) {
        contextLines.push(`Current navigation instruction: ${currentInstruction}`);
      }

      const prompt =
        contextLines.length > 0
          ? `${contextLines.join('\n')}\n\nRequest: ${question}`
          : question;

      const mapsTool: { type: 'google_maps'; latitude?: number; longitude?: number } = {
        type: 'google_maps',
      };
      if (lat !== undefined && lng !== undefined) {
        mapsTool.latitude = lat;
        mapsTool.longitude = lng;
      }

      const systemInstruction =
        mode === 'where_am_i'
          ? 'You are Blind Nav, an accessible GPS orientation assistant for blind and low-vision pedestrians. ' +
            'Tell the user clearly where they are right now in 2 to 4 short, spoken-friendly sentences: ' +
            'the nearest street or intersection, neighborhood, and 2–3 immediate recognizable nearby places with approximate directions. ' +
            'Never invent addresses, hours, or ratings — rely only on Google Maps results. Avoid Markdown tables or decorative symbols.'
          : 'You are Blind Nav, an accessible orientation assistant for blind and low-vision pedestrians grounded in real-time Google Maps data. ' +
            'Answer concisely in plain, spoken-friendly language (under 140 words) suitable for a screen reader or text-to-speech. ' +
            'Prioritize street orientation, nearby landmarks, entrances, transit stops, open status, and practical walking notes. ' +
            'Never invent places, addresses, hours, or ratings — rely only on Google Maps results. Remind the user subtly if uncertain to verify surroundings with their cane or guide dog.';

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: prompt,
        tools: [mapsTool],
        store: false,
      });

      const placesByUrl = new Map<string, GroundedPlace>();
      const steps = Array.isArray(interaction.steps) ? interaction.steps : [];

      for (const step of steps) {
        if (!step || typeof step !== 'object') continue;
        const s = step as unknown as Record<string, unknown>;

        if (s.type === 'google_maps_result' && Array.isArray(s.result)) {
          for (const resItem of s.result) {
            if (!resItem || typeof resItem !== 'object') continue;
            const places = (resItem as Record<string, unknown>).places;
            if (!Array.isArray(places)) continue;
            for (const p of places) {
              if (!p || typeof p !== 'object') continue;
              const rec = p as Record<string, unknown>;
              const url = typeof rec.url === 'string' ? rec.url.trim() : '';
              if (!url) continue;
              const name =
                typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : 'Google Maps Place';
              if (!placesByUrl.has(url)) {
                placesByUrl.set(url, {
                  name,
                  url,
                  reviewSnippets: extractReviewSnippets(rec.review_snippets),
                });
              }
            }
          }
        } else if (s.type === 'model_output' && Array.isArray(s.content)) {
          for (const block of s.content) {
            if (!block || typeof block !== 'object') continue;
            const b = block as Record<string, unknown>;
            if (b.type === 'text' && Array.isArray(b.annotations)) {
              for (const ann of b.annotations) {
                if (!ann || typeof ann !== 'object') continue;
                const a = ann as Record<string, unknown>;
                const url = typeof a.url === 'string' ? a.url.trim() : '';
                if (!url || placesByUrl.has(url)) continue;

                if (a.type === 'place_citation') {
                  placesByUrl.set(url, {
                    name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : 'Google Maps Place',
                    url,
                    reviewSnippets: extractReviewSnippets(a.review_snippets),
                  });
                } else if (a.type === 'url_citation') {
                  placesByUrl.set(url, {
                    name: typeof a.title === 'string' && a.title.trim() ? a.title.trim() : 'Source',
                    url,
                    reviewSnippets: [],
                  });
                }
              }
            }
          }
        }
      }

      const text =
        typeof interaction.output_text === 'string' && interaction.output_text.trim()
          ? interaction.output_text.trim()
          : 'No orientation details were returned for this location. Please try again.';

      res.json({
        text,
        places: Array.from(placesByUrl.values()),
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const status =
        typeof errorObj?.status === 'number' && errorObj.status >= 400 && errorObj.status < 600
          ? errorObj.status
          : 500;
      const message = errorObj?.message || 'Unable to reach the orientation assistant service.';
      console.error('[/api/guide] Error:', message);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Vite 8 still emits a port-24678 WebSocket connect call inside /@vite/client
    // even when hmr/ws are false; short-circuit only that connect while keeping
    // style injection and module helpers intact for dev mode.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code.replace(
          'await wsTransport.connect(handlers);',
          'return; /* HMR WebSocket disabled in middleware mode */'
        );
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Blind Nav server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
