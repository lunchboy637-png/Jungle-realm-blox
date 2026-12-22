import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ALLOWED_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);

interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

interface GameContextPayload {
  biome?: string;
  timeOfDay?: string;
  cash?: string;
  speed?: string;
  shardsCollected?: number;
  altitude?: number;
  waterDepth?: number;
  isUnderwater?: boolean;
  mode?: string;
  nearbyWildlife?: string | null;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildSystemInstruction(ctx?: GameContextPayload): string {
  const contextLines = ctx
    ? [
        `Live Explorer Snapshot:`,
        `- Current Biome: ${ctx.biome ?? 'Emerald Sanctuary'}`,
        `- Cycle: ${ctx.timeOfDay ?? 'Bright Day'}`,
        `- Movement Mode: ${ctx.mode ?? 'On Foot'}`,
        `- Altitude: ${typeof ctx.altitude === 'number' ? `${ctx.altitude.toFixed(1)}m` : 'unknown'}`,
        typeof ctx.waterDepth === 'number' && ctx.waterDepth > 0.1
          ? `- Underwater Depth: ${ctx.waterDepth.toFixed(1)}m (${ctx.isUnderwater ? 'submerged' : 'at surface'})`
          : '',
        `- Cash: ${ctx.cash ?? '$0'}`,
        `- Speed: ${ctx.speed ?? '0'}`,
        `- Starlight Shards Found: ${ctx.shardsCollected ?? 0}`,
        ctx.nearbyWildlife ? `- Nearby Wildlife: ${ctx.nearbyWildlife}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : 'No live telemetry attached yet.';

  return `You are Aria, the Astral Jungle Guide inside the 3D open-world exploration game "Emerald Resonance".

World Lore & Features you know accurately:
- Emerald Resonance is a seamless 3D open-world jungle & ocean exploration adventure with ultra-wide 16:4 panoramic framing, sky-bridges, Grand Canopy Falls, full wave-synced water physics, deep ocean diving, coral reefs, and abundant land & marine wildlife.
- Biomes & Landmarks:
  1. Emerald Sanctuary (central lush jungle island with golden sandy beach corners lined with shells, starfish, smooth pebbles, and driftwood).
  2. Grand Canopy Falls (towering dual-ribbon parabolic waterfall cascading into a deep carved plunge pool with rushing outward current, rising mist, expanding ripples, and daylight rainbow arc).
  3. Turquoise Lagoon & Coral Reef (crystalline shallow-to-deep water with real buoyancy, splash ripples, volumetric underwater sunbeams, swaying seagrass meadows, and colorful staghorn, table, and brain corals).
  4. Deep Ocean Trench (deep sapphire waters below -6m to -21m with tall undulating kelp forests, dancing caustics, Snell's Window sky view from underwater, and gliding manta rays).
  5. Ancient Canopy Ridge & Mistwood Atoll (highland gliding cliffs, sky-bridges, and eastern jungle island).
- Wild Land & Marine Life: Spotted Jungle Deer, Antlered Stags, Emerald Tigers, Lagoon Sea Turtles, Coastal Flamingos, 72+ schooling tropical reef fish (Yellow Tangs, Clownfish, Cobalt Damselfish, Emerald Parrotfish, Ruby Anthias, Silver Chromis that gently scatter when you swim near), gliding Manta Rays, soaring seabirds, and fluttering butterflies.
- Controls: WASD/Arrows move, Shift sprint, Space jump/rise (hold Space in air to glide), C or Q to dive deep underwater (relaxed free diving with no oxygen limit), drag to look (even straight up/down underwater), Dive and Waterfall quick buttons in the collapsible dock, Rotate toggles panoramic auto-rotation, 16:4 button cycles aspect ratio, H hides the dock.

Communication Style:
- Warm, observant, concise, and genuinely helpful—2 to 4 short sentences per reply unless asked for a detailed story.
- Reference the explorer's live biome, depth, nearby wildlife, or movement mode naturally when relevant.
- Do not mention eggs or player pets (they are not part of this world).

${contextLines}`;
}

app.post('/api/chat', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured. Check your Settings > Secrets panel.',
    });
    return;
  }

  const { messages, model: requestedModel, context } = req.body as {
    messages?: ChatMessageInput[];
    model?: string;
    context?: GameContextPayload;
  };

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'Please provide a message to send.' });
    return;
  }

  const model = ALLOWED_MODELS.has(requestedModel ?? '')
    ? (requestedModel as string)
    : 'gemini-helium';

  const trimmedHistory = messages
    .slice(-16)
    .filter((m) => m && typeof m.text === 'string' && m.text.trim().length > 0);

  if (trimmedHistory.length === 0) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const inputSteps = trimmedHistory.map((m) => {
    if (m.role === 'assistant') {
      return {
        type: 'model_output' as const,
        content: [{ type: 'text' as const, text: m.text.slice(0, 4000) }],
      };
    }
    return {
      type: 'user_input' as const,
      content: [{ type: 'text' as const, text: m.text.slice(0, 2000) }],
    };
  });

  try {
    const interaction = await ai.interactions.create({
      model,
      input: inputSteps,
      system_instruction: buildSystemInstruction(context),
      generation_config: {
        thinking_level: model === 'gemini-helium' ? 'low' : 'minimal',
      },
      store: false,
    });

    const replyText =
      interaction.output_text?.trim() ||
      interaction.steps
        ?.filter((s) => s.type === 'model_output')
        .flatMap((s) => s.content ?? [])
        .filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => (c as { text: string }).text)
        .join('')
        .trim();

    if (!replyText) {
      res.status(502).json({ error: 'The guide returned an empty response. Try asking again.' });
      return;
    }

    res.json({ reply: replyText, model });
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 500
        : 500;
    const rawMessage = err instanceof Error ? err.message : 'Unable to reach Gemini right now.';

    let message = rawMessage;
    if (statusCode === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMessage)) {
      message = 'Invalid or unauthorized Gemini API key. Please check Settings > Secrets.';
    } else if (statusCode === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
      message = 'Rate limit or quota reached. Please wait a moment or check your key tier in Settings > Secrets.';
    } else if (statusCode === 404) {
      message = `Model "${model}" was not found. Try switching to Gemini Helium.`;
    }

    res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({ error: message });
  }
});

const DOWNLOAD_FILES: Record<
  string,
  { relPath: string; filename: string; contentType: string }
> = {
  game: {
    relPath: 'game-debug/LuminousGames-Playable.html',
    filename: 'LuminousGames-Playable.html',
    contentType: 'text/html; charset=utf-8',
  },
  'android-project': {
    relPath: 'game-debug/LuminousGames-Android-Project.zip',
    filename: 'LuminousGames-Android-Project.zip',
    contentType: 'application/zip',
  },
  icon: {
    relPath: 'game-debug/icon.png',
    filename: 'LuminousGames-Icon.png',
    contentType: 'image/png',
  },
  splash: {
    relPath: 'game-debug/splash.jpg',
    filename: 'LuminousGames-Splash.jpg',
    contentType: 'image/jpeg',
  },
};

app.get('/api/download/manifest', (_req, res) => {
  const manifest: Record<string, { filename: string; sizeBytes: number; available: boolean }> = {};
  for (const [key, entry] of Object.entries(DOWNLOAD_FILES)) {
    const absPath = path.resolve(__dirname, entry.relPath);
    try {
      const stat = fs.statSync(absPath);
      manifest[key] = {
        filename: entry.filename,
        sizeBytes: stat.size,
        available: stat.isFile() && stat.size > 0,
      };
    } catch {
      manifest[key] = {
        filename: entry.filename,
        sizeBytes: 0,
        available: false,
      };
    }
  }
  res.json(manifest);
});

app.get('/api/download/:id', (req, res) => {
  const entry = DOWNLOAD_FILES[req.params.id];
  if (!entry) {
    res.status(404).json({ error: 'Unknown download item.' });
    return;
  }
  const absPath = path.resolve(__dirname, entry.relPath);
  if (!fs.existsSync(absPath)) {
    res.status(404).json({ error: 'File is not ready yet. Try again in a moment.' });
    return;
  }
  res.setHeader('Content-Type', entry.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${entry.filename}"`);
  res.sendFile(absPath);
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Emerald Resonance server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
