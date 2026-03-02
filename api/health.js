/**
 * api/health.js  –  GET /api/health
 *
 * Lightweight health-check endpoint.
 * Does NOT trigger model loading – safe to call at high frequency.
 *
 * Response body (JSON)
 * ────────────────────
 * {
 *   status:   "ok" | "degraded",
 *   model:    { loaded, loading, loadedAt, error, modelId, dtype },
 *   uptime:   number,   // seconds since process start
 *   ts:       string,   // ISO timestamp
 * }
 */

import { getModelStatus } from '../lib/modelLoader.js';

export default function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();

  const modelStatus = getModelStatus();
  const status = modelStatus.error ? 'degraded' : 'ok';

  return res.status(200).json({
    status,
    model:  modelStatus,
    uptime: Math.floor(process.uptime()),
    ts:     new Date().toISOString(),
  });
}
