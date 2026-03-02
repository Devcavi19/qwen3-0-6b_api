/**
 * api/generate.js  –  POST /api/generate
 *
 * RAG-oriented text generation endpoint.
 *
 * Request body (JSON)
 * ───────────────────
 * {
 *   // Either pass a pre-formatted messages array (OpenAI-style)…
 *   messages?: Array<{ role: 'system'|'user'|'assistant', content: string }>,
 *
 *   // …OR let the API build the prompt from individual fields:
 *   prompt:        string,           // required when 'messages' is omitted
 *   context?:      string,           // RAG retrieved context to inject
 *   system_prompt?: string,          // override default system prompt
 *
 *   // Generation parameters (all optional)
 *   max_new_tokens?: number,         // default: env DEFAULT_MAX_NEW_TOKENS | 512
 *   temperature?:   number,          // default: env DEFAULT_TEMPERATURE   | 0.7
 *   top_p?:         number,          // default: env DEFAULT_TOP_P         | 0.9
 *   do_sample?:     boolean,         // default: true
 * }
 *
 * Response body (JSON)
 * ────────────────────
 * {
 *   text:  string,        // generated text (assistant reply only)
 *   usage: { prompt_tokens, completion_tokens, total_tokens },
 *   model: string,
 * }
 *
 * Authentication
 * ──────────────
 * Set API_KEY env var. Pass it in the  x-api-key  or  Authorization: Bearer  header.
 * If API_KEY is empty / unset, auth is disabled (development only).
 */

import { getModel } from '../lib/modelLoader.js';

// ── Auth helper ────────────────────────────────────────────────────────────
function isAuthorised(req) {
  const expected = process.env.API_KEY;
  if (!expected) return true;               // auth disabled

  const fromHeader  = req.headers['x-api-key'];
  const fromBearer  = (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');
  return fromHeader === expected || fromBearer === expected;
}

// ── Default system prompt for RAG ─────────────────────────────────────────
const RAG_SYSTEM_PROMPT =
  'You are a concise, factual assistant. ' +
  'Answer the question using ONLY the provided context. ' +
  'If the context does not contain enough information, say so honestly. ' +
  'Do not fabricate facts.';

// ── Main handler ───────────────────────────────────────────────────────────
export default async function handler(req, res) {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  if (!isAuthorised(req)) {
    return res.status(401).json({ error: 'Unauthorised. Provide a valid x-api-key header.' });
  }

  // ── Parse & validate body ────────────────────────────────────────────────
  const body = req.body || {};

  let messages = body.messages;

  if (!messages) {
    const { prompt, context, system_prompt } = body;

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'Request body must include "prompt" (string) or "messages" (array).' });
    }

    const systemContent = system_prompt || RAG_SYSTEM_PROMPT;

    // Build user message – inject RAG context block when provided
    const userContent = context
      ? `Context:\n"""\n${context.trim()}\n"""\n\nQuestion: ${prompt.trim()}`
      : prompt.trim();

    messages = [
      { role: 'system',  content: systemContent },
      { role: 'user',    content: userContent },
    ];
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: '"messages" must be a non-empty array.' });
  }

  // ── Generation parameters ────────────────────────────────────────────────
  const max_new_tokens = Number(body.max_new_tokens ?? process.env.DEFAULT_MAX_NEW_TOKENS ?? 512);
  const temperature    = Number(body.temperature    ?? process.env.DEFAULT_TEMPERATURE    ?? 0.7);
  const top_p          = Number(body.top_p          ?? process.env.DEFAULT_TOP_P          ?? 0.9);
  const do_sample      = body.do_sample !== false;  // default true

  // ── Run inference ────────────────────────────────────────────────────────
  let generator;
  try {
    generator = await getModel();
  } catch (err) {
    console.error('[generate] Model load error:', err.message);
    return res.status(503).json({ error: 'Model is not available. Try again in a moment.', detail: err.message });
  }

  try {
    const result = await generator(messages, {
      max_new_tokens,
      temperature,
      top_p,
      do_sample,
      // Qwen3 supports a "no_think" flag; for RAG we skip chain-of-thought
      // to keep responses concise and fast.
      return_full_text: false,
    });

    // transformers.js returns an array of results; take the first
    const generated = result[0]?.generated_text;

    // When return_full_text=false the output is an array of new messages
    let assistantText;
    if (Array.isArray(generated)) {
      // Find the last assistant turn
      const lastAssistant = [...generated].reverse().find((m) => m.role === 'assistant');
      assistantText = lastAssistant?.content ?? '';
    } else {
      assistantText = String(generated ?? '');
    }

    // Rough token counts (transformers.js doesn't expose exact counts yet)
    const promptTokens     = messages.reduce((s, m) => s + Math.ceil(m.content.length / 4), 0);
    const completionTokens = Math.ceil(assistantText.length / 4);

    return res.status(200).json({
      text:  assistantText,
      usage: {
        prompt_tokens:     promptTokens,
        completion_tokens: completionTokens,
        total_tokens:      promptTokens + completionTokens,
      },
      model: process.env.MODEL_ID || 'Qwen/Qwen3-0.6B',
    });
  } catch (err) {
    console.error('[generate] Inference error:', err.message);
    return res.status(500).json({ error: 'Inference failed.', detail: err.message });
  }
}
