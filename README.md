# Qwen3-0.6B Serverless API

A lightweight, RAG-ready text generation API powered by [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B) and [transformers.js](https://github.com/huggingface/transformers.js), deployable on Vercel's serverless platform.

---

## Deploy to Vercel

### 1. Clone & install
```bash
git clone https://github.com/your-username/qwen3-0-6b_api.git
cd qwen3-0-6b_api
npm install
```

### 2. Set environment variables in Vercel

| Variable | Required | Description |
|---|---|---|
| `API_KEY` | ✅ | Secret key for authenticating requests |
| `MODEL_ID` | optional | HuggingFace model ID (default: `onnx-community/Qwen3-0.6B`) |
| `MODEL_DTYPE` | optional | Quantization: `q4` (default), `q8`, `fp16`, `fp32` |
| `DEFAULT_MAX_NEW_TOKENS` | optional | Max tokens to generate (default: `512`) |
| `DEFAULT_TEMPERATURE` | optional | Sampling temperature (default: `0.7`) |
| `DEFAULT_TOP_P` | optional | Top-p sampling (default: `0.9`) |

> ⚠️ Use `onnx-community/Qwen3-0.6B` as the model ID — the base `Qwen/Qwen3-0.6B` does not include ONNX weights required by transformers.js.

### 3. Deploy
```bash
npm run deploy
```

---

## Endpoints

### `GET /api/health`
Lightweight health check. Does **not** trigger model loading.

### `GET /api/warm`
Loads the model and runs a dummy inference pass to eliminate cold starts. Point an uptime monitor (e.g. UptimeRobot) at this every 5 minutes.

### `POST /api/generate`
Main text generation endpoint.

---

## Authentication

Pass your `API_KEY` in one of these headers:

```
x-api-key: your-api-key
```
or
```
Authorization: Bearer your-api-key
```

If `API_KEY` is not set, auth is disabled (development only).

---

## `POST /api/generate` — Usage

### Simple prompt

```bash
curl -X POST https://your-deployment.vercel.app/api/generate \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-api-key" \
  -d '{
    "prompt": "What is the capital of France?"
  }'
```

**Response:**
```json
{
  "text": "The capital of France is Paris.",
  "usage": {
    "prompt_tokens": 42,
    "completion_tokens": 9,
    "total_tokens": 51
  },
  "model": "onnx-community/Qwen3-0.6B"
}
```

---

### RAG (Retrieval-Augmented Generation)

Pass retrieved context alongside the question. The model will only answer from the provided context.

```bash
curl -X POST https://your-deployment.vercel.app/api/generate \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-api-key" \
  -d '{
    "prompt": "What are the refund policies?",
    "context": "Customers may request a full refund within 30 days of purchase. After 30 days, store credit is offered. Digital products are non-refundable once downloaded."
  }'
```

**Response:**
```json
{
  "text": "Customers can get a full refund within 30 days of purchase. After that, only store credit is available. Digital products cannot be refunded once downloaded.",
  "usage": {
    "prompt_tokens": 68,
    "completion_tokens": 38,
    "total_tokens": 106
  },
  "model": "onnx-community/Qwen3-0.6B"
}
```

---

### Custom system prompt

Override the default RAG system prompt for your use case.

```bash
curl -X POST https://your-deployment.vercel.app/api/generate \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-api-key" \
  -d '{
    "prompt": "Summarise this in one sentence.",
    "context": "The Eiffel Tower was built in 1889 as the entrance arch for the 1889 World'\''s Fair. It was designed by engineer Gustave Eiffel.",
    "system_prompt": "You are a summarisation assistant. Be as brief as possible."
  }'
```

---

### OpenAI-style messages array

Pass a `messages` array directly (compatible with any OpenAI-style client).

```bash
curl -X POST https://your-deployment.vercel.app/api/generate \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-api-key" \
  -d '{
    "messages": [
      { "role": "system",    "content": "You are a helpful assistant." },
      { "role": "user",      "content": "What is 2 + 2?" },
      { "role": "assistant", "content": "4." },
      { "role": "user",      "content": "And multiplied by 3?" }
    ]
  }'
```

---

### Custom generation parameters

```bash
curl -X POST https://your-deployment.vercel.app/api/generate \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-api-key" \
  -d '{
    "prompt": "Write a haiku about the ocean.",
    "max_new_tokens": 60,
    "temperature": 0.9,
    "top_p": 0.95
  }'
```

---

### JavaScript / fetch

```js
const response = await fetch('https://your-deployment.vercel.app/api/generate', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': 'your-api-key',
  },
  body: JSON.stringify({
    prompt: 'What are the opening hours?',
    context: 'The store is open Monday to Friday, 9am to 6pm. Closed on weekends and public holidays.',
  }),
});

const data = await response.json();
console.log(data.text);
```

---

### Python / requests

```python
import requests

response = requests.post(
    'https://your-deployment.vercel.app/api/generate',
    headers={
        'Content-Type': 'application/json',
        'x-api-key': 'your-api-key',
    },
    json={
        'prompt': 'What are the opening hours?',
        'context': 'The store is open Monday to Friday, 9am to 6pm. Closed on weekends and public holidays.',
    },
)

print(response.json()['text'])
```

---

## Request body reference

| Field | Type | Required | Description |
|---|---|---|---|
| `prompt` | string | ✅ (or `messages`) | The user question |
| `messages` | array | ✅ (or `prompt`) | OpenAI-style message array |
| `context` | string | no | Retrieved context for RAG |
| `system_prompt` | string | no | Override the default system prompt |
| `max_new_tokens` | number | no | Max tokens to generate (default: `512`) |
| `temperature` | number | no | Sampling temperature `0–2` (default: `0.7`) |
| `top_p` | number | no | Top-p sampling `0–1` (default: `0.9`) |
| `do_sample` | boolean | no | Enable sampling (default: `true`) |

---

## Error responses

| Status | Meaning |
|---|---|
| `400` | Bad request — missing or invalid body |
| `401` | Unauthorised — invalid or missing API key |
| `405` | Method not allowed |
| `500` | Inference error |
| `503` | Model failed to load — retry after a moment |

---

## Local development

```bash
cp .env.example .env   # fill in your values
npm run dev            # starts vercel dev server at http://localhost:3000
```

Then test with:
```bash
curl -X POST http://localhost:3000/api/generate \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-local-api-key" \
  -d '{ "prompt": "Hello!" }'
```
