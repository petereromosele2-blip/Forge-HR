import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '2mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/insights/executive', async (req, res) => {
  try {
    const ai = getGeminiClient();
    const { analyticsContext } = req.body as { analyticsContext?: Record<string, unknown> };

    if (!analyticsContext) {
      res.status(400).json({ error: 'Missing analyticsContext payload.' });
      return;
    }

    const prompt = `You are a senior people-analytics advisor preparing an executive briefing for leadership at Forge Oil and Gas (Calgary, Alberta, Canada).
Analyze the following verified workforce metrics computed from the company's HR dataset (reference snapshot date: 1 December 2026).

Metrics JSON:
${JSON.stringify(analyticsContext, null, 2)}

Requirements:
1. Summarize the most critical findings clearly in plain business language, referencing the exact numbers provided.
2. Explicitly distinguish statistical association from causation (e.g., note that historical correlations and model-based expectations reflect observed patterns, not guaranteed causal proof).
3. Do not treat historical snapshot counts as monthly headcount time series—acknowledge that historical rows represent cohort observations at follow-up windows.
4. Recommend 4 practical, supportive workforce retention improvements (e.g., workload balancing, overtime relief, manager coaching, career progression reviews) tailored to the filtered workforce data.
5. Keep tone crisp, objective, and executive-ready.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are an objective enterprise workforce analytics advisor for Forge Oil and Gas. Ground every claim in the supplied metrics, never invent figures, and distinguish association from causation.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: {
              type: Type.STRING,
              description: 'A single concise executive summary headline (max 22 words).',
            },
            keyFindings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Three to four concise bullet findings grounded in the supplied figures.',
            },
            executiveNarrative: {
              type: Type.STRING,
              description: 'Two concise paragraphs explaining workforce risk, recent exits, and methodological distinction between association and causation.',
            },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                  targetGroup: { type: Type.STRING },
                },
                required: ['title', 'rationale', 'targetGroup'],
              },
              description: 'Four supportive retention strategies grounded in the data.',
            },
          },
          required: ['headline', 'keyFindings', 'executiveNarrative', 'recommendations'],
        },
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error('Empty response received from Gemini.');
    }

    res.json(JSON.parse(text));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate executive insights.';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
});

app.post('/api/insights/simulator', async (req, res) => {
  try {
    const ai = getGeminiClient();
    const { simulationContext } = req.body as { simulationContext?: Record<string, unknown> };

    if (!simulationContext) {
      res.status(400).json({ error: 'Missing simulationContext payload.' });
      return;
    }

    const prompt = `You are a people-analytics advisor explaining a hypothetical employee attrition simulation for Forge Oil and Gas management.
Remember: This tool simulates a HYPOTHETICAL employee profile for workforce planning and supportive retention education only—never for ranking identifiable employees or making adverse employment decisions.

Simulation Context JSON:
${JSON.stringify(simulationContext, null, 2)}

Provide:
1. A clear plain-business-language interpretation of the 30, 60, and 90-day resignation probabilities and retention probability.
2. An explanation of the most likely resignation window (if supported by the cumulative probabilities) without inventing an exact resignation date.
3. Plain-language discussion of the top factors influencing this hypothetical profile's risk score, distinguishing model association from guaranteed causation.
4. Three supportive, constructive retention actions management could explore.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are a people-analytics advisor at Forge Oil and Gas. Explain hypothetical attrition model predictions clearly in plain business language with supportive retention guidance.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            plainLanguageSummary: {
              type: Type.STRING,
              description: '2-3 sentences interpreting the 30/60/90-day probabilities and retention outlook.',
            },
            factorCommentary: {
              type: Type.STRING,
              description: '2-3 sentences explaining the main profile factors driving the model output.',
            },
            supportiveActions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Three concrete, supportive management interventions.',
            },
          },
          required: ['plainLanguageSummary', 'factorCommentary', 'supportiveActions'],
        },
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error('Empty response received from Gemini.');
    }

    res.json(JSON.parse(text));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate simulation explanation.';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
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
    console.log(`Forge Workforce Intelligence server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
