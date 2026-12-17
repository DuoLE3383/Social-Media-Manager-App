// LLM engine — ported from the original AI Social app's server (server/index.mjs)
// so both apps now share ONE backend: Huyen Bao Social + AI Studio in a single Next.js app.
// Providers:
//   LLM_PROVIDER=ollama  (default) — Ollama at OLLAMA_URL, /api/chat
//   LLM_PROVIDER=openai  — any OpenAI-compatible server (llama.cpp llama-server, LM Studio,
//                          vLLM, OpenAI...) at OPENAI_BASE_URL, /v1/chat/completions

const PROVIDER = (process.env.LLM_PROVIDER || 'ollama').toLowerCase() === 'openai' ? 'openai' : 'ollama';
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const OPENAI_BASE_URL = (process.env.OPENAI_BASE_URL || '').replace(/\/$/, '');
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const MODEL = process.env.LLM_MODEL || (PROVIDER === 'openai' ? '' : 'qwen2.5:3b');
const MODEL_PREMIUM = process.env.LLM_MODEL_PREMIUM || 'qwen2.5:7b';
const LLM_TEMPERATURE = clampNumber(Number(process.env.LLM_TEMPERATURE), 0, 1.5, 0.7);
const LLM_MAX_TOKENS = clampNumber(Number(process.env.LLM_MAX_TOKENS), 64, 4096, 1024);
const OLLAMA_QUEUE_LIMIT = positiveInt(process.env.OLLAMA_QUEUE_LIMIT, 4);
const LLM_FALLBACK_ENABLED = process.env.LLM_FALLBACK_ENABLED !== 'false';

function clampNumber(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}
function positiveInt(raw, fallback) {
  const n = parseInt(String(raw), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
function llmTimeout(tier) {
  return tier === 'premium' ? 300_000 : 90_000;
}

// Simple concurrency limiter (small local models degrade when hammered).
let ollamaActive = 0;
const ollamaQueue = [];
function enqueueOllama(task, signal) {
  if (ollamaQueue.length + ollamaActive >= OLLAMA_QUEUE_LIMIT) {
    return Promise.reject(Object.assign(new Error('Hàng đợi AI đang đầy, chờ chút rồi chạy lại.'), { code: 'QUEUE_FULL', status: 429 }));
  }
  return new Promise((resolve, reject) => {
    const job = { task, resolve, reject, signal };
    ollamaQueue.push(job);
    const onAbort = () => {
      const i = ollamaQueue.indexOf(job);
      if (i !== -1) ollamaQueue.splice(i, 1);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    pumpOllamaQueue();
  });
}
async function pumpOllamaQueue() {
  if (ollamaActive >= OLLAMA_QUEUE_LIMIT) return;
  const job = ollamaQueue.shift();
  if (!job) return;
  ollamaActive += 1;
  try {
    job.resolve(await job.task());
  } catch (error) {
    job.reject(error);
  } finally {
    ollamaActive -= 1;
    pumpOllamaQueue();
  }
}

function abortError() {
  return Object.assign(new Error('Đã hủy tác vụ AI.'), { code: 'CANCELLED' });
}

// Small local models often answer in English even for Vietnamese input.
function looksVietnamese(prompt) {
  return /[ăâêôơưđàáạảãăằắậâầấậêềếệôồốộơờớợưừứựyỳỹ]/i.test(prompt) || /tiếng việt/i.test(prompt);
}
function defaultSystemPrompt(prompt) {
  const base = 'Bạn là chuyên gia content marketing mạng xã hội. Thực hiện đúng yêu cầu. Trả lời NGẮN GỌN, cụ thể, thực tế. Chỉ dùng văn bản thuần, không markdown.';
  return looksVietnamese(prompt) ? `${base} Trả lời bằng tiếng Việt.` : `${base} Always answer in Vietnamese (tiếng Việt).`;
}

// Strip reasoning traces / wrapping fences / quotes some local models emit.
export function sanitizeModelText(text) {
  let value = String(text || '');
  value = value.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/i, '');
  value = value.replace(/^\s*```[a-zA-Z]*\s*\n([\s\S]*?)\n?```\s*$/, '$1');
  value = value.replace(/^\s*["“']([\s\S]*)["”']\s*$/, '$1');
  value = value.replace(/\n{3,}/g, '\n\n');
  return value.trim();
}

async function fetchWithTimeout(url, options, timeoutMs, signal) {
  if (signal?.aborted) throw abortError();
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (signal?.aborted) throw abortError();
    if (timedOut) throw Object.assign(new Error(`Mô hình mất hơn ${Math.ceil(timeoutMs / 1000)} giây. Hãy thử model Nhanh hoặc rút ngắn yêu cầu.`), { code: 'TIMEOUT', status: 504 });
    throw Object.assign(new Error(`Không kết nối được AI provider: ${error.message}`), { code: 'PROVIDER_DOWN', status: 503 });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort, { once: true });
  }
}

let ollamaModelsCache = { expiresAt: 0, names: [] };
export async function availableOllamaModels(signal) {
  if (ollamaModelsCache.expiresAt > Date.now()) return ollamaModelsCache.names;
  const response = await fetchWithTimeout(`${OLLAMA_URL}/api/tags`, { method: 'GET' }, 5_000, signal);
  if (!response.ok) throw Object.assign(new Error('Ollama không phản hồi. Kiểm tra `ollama serve` đang chạy.'), { code: 'PROVIDER_DOWN', status: 503 });
  const data = await response.json().catch(() => null);
  if (!Array.isArray(data?.models)) throw Object.assign(new Error('Ollama trả về danh sách model không hợp lệ.'), { code: 'PROVIDER_DOWN', status: 503 });
  ollamaModelsCache = { names: data.models.map((item) => item.name).filter(Boolean), expiresAt: Date.now() + 5_000 };
  return ollamaModelsCache.names;
}

function hasOllamaModel(names, model) {
  return names.some((name) => name === model || name.replace(/:latest$/, '') === model.replace(/:latest$/, ''));
}

// ---------- OpenAI-compatible provider (llama.cpp / LM Studio / vLLM / OpenAI) ----------
function openaiHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (OPENAI_API_KEY) h.Authorization = `Bearer ${OPENAI_API_KEY}`;
  return h;
}

let openaiModelsCache = { expiresAt: 0, names: [] };
export async function availableOpenaiModels(signal) {
  if (openaiModelsCache.expiresAt > Date.now()) return openaiModelsCache.names;
  if (!OPENAI_BASE_URL) {
    throw Object.assign(new Error('LLM_PROVIDER=openai nhưng chưa đặt OPENAI_BASE_URL (vd: http://192.168.1.50:8080/v1)'), { code: 'PROVIDER_DOWN', status: 503 });
  }
  const response = await fetchWithTimeout(`${OPENAI_BASE_URL}/models`, { method: 'GET', headers: openaiHeaders() }, 5_000, signal);
  if (!response.ok) throw Object.assign(new Error(`OpenAI-compatible server trả về ${response.status}. Kiểm tra llama-server/LM Studio đang chạy.`), { code: 'PROVIDER_DOWN', status: 503 });
  const data = await response.json().catch(() => null);
  const names = (Array.isArray(data?.data) ? data.data : []).map((item) => item?.id).filter(Boolean);
  if (!names.length) throw Object.assign(new Error('Server không trả về model nào. Kiểm tra model đã load trong llama-server.'), { code: 'PROVIDER_DOWN', status: 503 });
  openaiModelsCache = { names, expiresAt: Date.now() + 5_000 };
  return names;
}

async function openaiChat(prompt, system, model, tier, signal, opts = {}) {
  const timeoutMs = llmTimeout(tier);
  const response = await fetchWithTimeout(`${OPENAI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: openaiHeaders(),
    body: JSON.stringify({
      model,
      stream: false,
      temperature: opts.temperature ?? LLM_TEMPERATURE,
      max_tokens: opts.maxTokens ?? LLM_MAX_TOKENS,
      messages: [
        { role: 'system', content: system || 'You are a careful social media strategist. Be clear, useful, and honest about uncertainty.' },
        { role: 'user', content: prompt },
      ],
    }),
  }, timeoutMs, signal);
  const data = await response.json().catch(() => ({}));
  if (response.status === 404) throw Object.assign(new Error(`Model "${model}" không có trên server. Model có sẵn: ${await availableOpenaiModels(signal).catch(() => ['?'])}`), { code: 'MODEL_NOT_FOUND', status: 404 });
  if (response.status === 401 || response.status === 403) throw Object.assign(new Error('Server yêu cầu API key — đặt OPENAI_API_KEY (llama.cpp: --api-key).'), { code: 'PROVIDER_ERROR', status: 502 });
  if (response.status >= 500) throw Object.assign(new Error(`AI server trả về ${response.status}. Kiểm tra trạng thái llama-server.`), { code: 'PROVIDER_DOWN', status: 503 });
  if (!response.ok) throw Object.assign(new Error(data.error?.message || `AI server từ chối yêu cầu (${response.status}).`), { code: 'PROVIDER_ERROR', status: 502 });
  const text = sanitizeModelText(data.choices?.[0]?.message?.content);
  if (!text) throw Object.assign(new Error('Mô hình trả về rỗng. Thử prompt rõ ràng/ngắn hơn.'), { code: 'INVALID_RESPONSE', status: 502 });
  return { text, model: data.model || model, provider: 'openai', tier };
}

async function ollamaChat(prompt, system, model, tier, signal, opts = {}) {
  const timeoutMs = llmTimeout(tier);
  let lastError;
  for (let attempt = 0; attempt <= 2; attempt += 1) {
    try {
      const response = await fetchWithTimeout(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          options: { temperature: opts.temperature ?? LLM_TEMPERATURE, num_predict: opts.maxTokens ?? LLM_MAX_TOKENS },
          messages: [
            { role: 'system', content: system || 'You are a careful social media strategist. Be clear, useful, and honest about uncertainty.' },
            { role: 'user', content: prompt },
          ],
        }),
      }, timeoutMs, signal);
      const data = await response.json().catch(() => ({}));
      if (response.status === 404) throw Object.assign(new Error(`Model "${model}" chưa cài trong Ollama. Chạy: ollama pull ${model}`), { code: 'MODEL_NOT_FOUND', status: 404 });
      if (response.status === 429) throw Object.assign(new Error('Ollama đang bận, thử lại sau ít phút.'), { code: 'RATE_LIMITED', status: 429 });
      if (response.status >= 500) throw Object.assign(new Error(`Ollama trả về ${response.status}. Kiểm tra dịch vụ Ollama.`), { code: 'PROVIDER_DOWN', status: 503 });
      if (!response.ok) throw Object.assign(new Error(data.error || `Ollama từ chối yêu cầu (${response.status}).`), { code: 'PROVIDER_ERROR', status: 502 });
      const text = sanitizeModelText(data.message?.content);
      if (!text) throw Object.assign(new Error('Mô hình trả về rỗng. Thử prompt rõ ràng/ngắn hơn.'), { code: 'INVALID_RESPONSE', status: 502 });
      return { text, model: data.model || model, provider: 'ollama', tier };
    } catch (error) {
      lastError = error;
      if (error.code === 'CANCELLED' || error.code === 'MODEL_NOT_FOUND' || error.code === 'INVALID_RESPONSE' || error.code === 'PROVIDER_ERROR') throw error;
      if (attempt < 2) {
        const delay = 1000 * (2 ** attempt);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  throw lastError;
}

// Main entry: one LLM call. openai mode picks the configured model or the first loaded one;
// ollama mode keeps the premium->default fallback.
export async function generate(prompt, system, tier = 'default', signal, opts = {}) {
  return enqueueOllama(async () => {
    if (PROVIDER === 'openai') {
      const names = await availableOpenaiModels(signal);
      let model = tier === 'premium' && MODEL_PREMIUM && hasOllamaModel(names, MODEL_PREMIUM) ? MODEL_PREMIUM : MODEL;
      if (!model || !hasOllamaModel(names, model)) model = names[0]; // llama.cpp loads exactly one model
      return openaiChat(prompt, system, model, tier, signal, opts);
    }
    const names = await availableOllamaModels(signal);
    let model = tier === 'premium' && MODEL_PREMIUM ? MODEL_PREMIUM : MODEL;
    let actualTier = tier === 'premium' && MODEL_PREMIUM ? 'premium' : 'default';
    if (!hasOllamaModel(names, model)) {
      if (actualTier === 'premium' && LLM_FALLBACK_ENABLED && hasOllamaModel(names, MODEL)) {
        model = MODEL;
        actualTier = 'default';
      } else {
        throw Object.assign(
          new Error(`Model "${model}" chưa cài. Các model có sẵn: ${names.join(', ') || '(không có)'}. Chạy: ollama pull ${model}`),
          { code: 'MODEL_NOT_FOUND', status: 404 },
        );
      }
    }
    return ollamaChat(prompt, system, model, actualTier, signal, opts);
  }, signal);
}

export { PROVIDER, OLLAMA_URL, OPENAI_BASE_URL, MODEL, MODEL_PREMIUM, defaultSystemPrompt };
