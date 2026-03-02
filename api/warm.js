/**
 * api/warm.js  –  GET /api/warm
 *
 * Model warming endpoint.
 *
 * What it does
 * ────────────
 * 1. Triggers model loading if the container is cold (first hit).
 * 2. Runs a short dummy inference pass to fully JIT-warm the ONNX runtime.
 * 3. Returns timing information so you can monitor load latency.
 *
 * Warming strategy
 * ────────────────
 * Vercel containers stay alive for roughly 5–10 minutes after the last
 * request.  To prevent cold starts from hitting your real users:
 *
 *   Option A – UptimeRobot (free)
 *     Monitor type : HTTP(S)
 *     URL          : https://<your-domain>/api/warm
 *     Interval     : every 5 minutes
 *
 *   Option B – GitHub Actions cron
 *     - name: Keep warm
 *       uses: actions/http-client@v1
 *       with:
 *         url: https://<your-domain>/api/warm
 *     schedule: "* /5 * * * *"
 *
 *   Option C – Vercel Cron Jobs (Vercel Pro)
 *     Add to vercel.json:
 *       "crons": [{ "path": "/api/warm", "schedule": "* /5 * * * *" }]
 *
 * Authentication
 * ──────────────
 * This endpoint intentionally skips auth so external monitoring services
 * can call it without credentials.  It reveals no sensitive data.
 */

import { getModel, getModelStatus } from '../lib/modelLoader.js';

// A minimal prompt used only to warm up the ONNX runtime kernels.
const WARM_MESSAGES = [
  { role: 'system', content: 'You are a helpful assistant.' },
  { role: 'user',   content: 'Say "warm" in one word.' },
];

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Use GET or POST.' });
  }

  const startTotal = Date.now();

  // ── Step 1: ensure model is loaded ──────────────────────────────────────
  let loadMs = 0;
  try {
    const t0 = Date.now();
    await getModel();
    loadMs = Date.now() - t0;
  } catch (err) {
    console.error('[warm] Model load failed:', err.message);
    return res.status(503).json({
      status: 'error',
      phase:  'model_load',
      error:  err.message,
      ts:     new Date().toISOString(),
    });
  }

  // ── Step 2: run dummy inference to warm ONNX kernels ────────────────────
  let inferMs = 0;
  let warmText = '';
  try {
    const generator = await getModel();
    const t1 = Date.now();

    const result = await generator(WARM_MESSAGES, {
      max_new_tokens: 4,
      do_sample:      false,
      return_full_text: false,
    });

    inferMs  = Date.now() - t1;
    const generated = result[0]?.generated_text;
    if (Array.isArray(generated)) {
      warmText = generated.find((m) => m.role === 'assistant')?.content ?? '';
    } else {
      warmText = String(generated ?? '');
    }
  } catch (err) {
    // Inference failure after model loaded – non-fatal for warming purposes
    console.warn('[warm] Dummy inference failed:', err.message);
  }

  const totalMs = Date.now() - startTotal;

  return res.status(200).json({
    status:    'warm',
    model:     getModelStatus(),
    timing: {
      load_ms:  loadMs,
      infer_ms: inferMs,
      total_ms: totalMs,
    },
    warm_text: warmText,
    ts:        new Date().toISOString(),
  });
}
