/**
 * modelLoader.js
 *
 * Singleton model loader for Qwen3-0.6B using transformers.js.
 *
 * Strategy
 * ────────
 * • Module-level variable (`_pipeline`) caches the pipeline so subsequent
 *   requests within the same Vercel container instance reuse it without
 *   reloading.
 * • Vercel's writable /tmp filesystem is used as the ONNX cache dir so
 *   the model only needs to be downloaded once per container lifetime.
 * • A mutex flag (`_loading`) prevents multiple concurrent first-requests
 *   from triggering duplicate model downloads.
 */

import { pipeline, env } from '@huggingface/transformers';

// ── Vercel-compatible cache path (only /tmp is writable in serverless) ──
env.cacheDir = '/tmp/.transformers-cache';
env.allowLocalModels = false;   // always pull from HuggingFace Hub
env.useBrowserCache = false;    // N/A in Node but explicitly disable

// ── Singleton state ─────────────────────────────────────────────────────
let _pipeline = null;
let _loading   = false;
let _loadError = null;
let _loadedAt  = null;

/**
 * Returns the cached text-generation pipeline, loading it on first call.
 * All concurrent callers that arrive during the initial load will wait
 * for the same load operation rather than triggering duplicate downloads.
 *
 * @returns {Promise<import('@huggingface/transformers').TextGenerationPipeline>}
 */
export async function getModel() {
  // Fast path – already loaded
  if (_pipeline) return _pipeline;

  // Wait path – another request is currently loading the model
  if (_loading) {
    while (_loading) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (_loadError) throw _loadError;
    return _pipeline;
  }

  // Load path – this request is responsible for initialising the model
  _loading   = true;
  _loadError = null;

  try {
    const modelId = process.env.MODEL_ID || 'Qwen/Qwen3-0.6B';
    const dtype   = process.env.MODEL_DTYPE || 'q4';

    console.log(`[modelLoader] Loading model: ${modelId} (dtype=${dtype})`);
    const start = Date.now();

    _pipeline = await pipeline('text-generation', modelId, {
      dtype,
      // Vercel is CPU-only; ONNX runtime picks the best backend automatically
    });

    _loadedAt = new Date().toISOString();
    console.log(`[modelLoader] Model ready in ${Date.now() - start}ms`);
    return _pipeline;
  } catch (err) {
    _loadError = err;
    _pipeline  = null; // allow retry on next request
    console.error('[modelLoader] Failed to load model:', err.message);
    throw err;
  } finally {
    _loading = false;
  }
}

/**
 * Returns a plain-object snapshot of the current loader state.
 * Safe to serialise to JSON (no circular refs).
 */
export function getModelStatus() {
  return {
    loaded:   _pipeline !== null,
    loading:  _loading,
    loadedAt: _loadedAt,
    error:    _loadError ? _loadError.message : null,
    modelId:  process.env.MODEL_ID || 'Qwen/Qwen3-0.6B',
    dtype:    process.env.MODEL_DTYPE || 'q4',
  };
}
