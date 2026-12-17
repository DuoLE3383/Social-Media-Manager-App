import { NextResponse } from 'next/server';
import { generate, defaultSystemPrompt } from '../../../../lib/ai/ollama';

const ERR_MESSAGES = {
  TIMEOUT: 'Mô hình mất quá lâu. Thử model Nhanh hoặc rút ngắn yêu cầu.',
  PROVIDER_DOWN: 'AI server chưa kết nối. Kiểm tra `ollama serve` đang chạy rồi thử lại.',
  MODEL_NOT_FOUND: 'Model chưa cài trong Ollama.',
  INVALID_RESPONSE: 'Mô hình trả về không hợp lệ, thử lại.',
  RATE_LIMITED: 'Ollama đang bận, thử lại sau ít phút.',
  QUEUE_FULL: 'Hàng đợi AI đang đầy, chờ chút rồi chạy lại.',
  PROVIDER_ERROR: 'Ollama từ chối yêu cầu, thử lại.',
};

function clampNumber(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}
function genOpts(input) {
  return {
    temperature: clampNumber(Number(input?.temperature), 0, 1.5, undefined),
    maxTokens: clampNumber(Number(input?.maxTokens), 64, 4096, undefined),
  };
}

// Extract the first balanced JSON object from model text (evolve mode).
function parseEvolvedAgent(text) {
  const raw = String(text || '');
  const start = raw.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          const obj = JSON.parse(raw.slice(start, i + 1));
          if (obj && typeof obj.name === 'string' && Array.isArray(obj.steps) && obj.steps.length
            && obj.steps.every((s) => s && typeof s.title === 'string' && typeof s.prompt === 'string')) {
            return {
              name: obj.name.slice(0, 120),
              desc: typeof obj.desc === 'string' ? obj.desc.slice(0, 200) : '',
              steps: obj.steps.slice(0, 6).map((s) => ({ title: s.title.slice(0, 120), prompt: s.prompt.slice(0, 600) })),
              improvements: Array.isArray(obj.improvements) ? obj.improvements.map((x) => String(x).slice(0, 300)) : [],
              summary: typeof obj.summary === 'string' ? obj.summary.slice(0, 800) : '',
            };
          }
        } catch { /* keep scanning */ }
        return null;
      }
    }
  }
  return null;
}

function evolvePrompt(agent, results) {
  const stepLines = agent.steps.map((s, i) => `${i + 1}. [${s.title}] ${s.prompt}`).join('\n');
  return `## AGENT HIỆN TẠI
Tên: ${agent.name}
Mô tả: ${agent.desc || '(không có)'}
${agent.idea ? `Ý tưởng gốc: ${agent.idea}\n` : ''}
Các bước hiện tại:
${stepLines}

## KẾT QUẢ THỰC TẾ (kết quả chạy agent gần nhất / số liệu bài đăng)
${results || '(chưa có dữ liệu — hãy cải thiện dựa trên kinh nghiệm content marketing chung)'}

## NHIỆM VỤ
Phân tích kết quả trên, tìm điểm yếu (nội dung dài, thiếu hook, prompt mơ hồ, sai biến, lặp ý...), rồi viết PHIÊN BẢN AGENT ĐÃ TIẾN HOÁ tốt hơn.
Quy tắc bắt buộc:
- Giữ đúng biến {{input}} (đề bài) và {{prev}} (kết quả bước trước) trong prompt; bước 1 chỉ dùng {{input}}.
- Mỗi prompt ngắn gọn dưới 600 ký tự, tối đa 6 bước.
- Nói tiếng Việt.
Chỉ trả về MỘT khối JSON hợp lệ theo đúng mẫu:
{"name":"tên agent đã tiến hoá","desc":"mô tả 1 câu","steps":[{"title":"tên bước","prompt":"nội dung prompt"}],"improvements":["cải tiến 1","cải tiến 2","cải tiến 3"],"summary":"2-3 câu giải thích vì sao bản mới tốt hơn dựa trên kết quả"}`;
}

// POST — unified AI endpoint for AI Studio:
//   mode: 'prompt'  { prompt, system?, tier? }                      → 1 LLM call
//   mode: 'agent'   { name, steps:[{title,prompt}], vars:{input} }  → multi-step run
//   mode: 'evolve'  { agent:{name,steps[...]}, results? }           → improved agent JSON
export async function POST(req) {
  const input = await req.json().catch(() => ({}));
  const mode = String(input.mode || 'prompt');
  const tier = input.tier === 'premium' ? 'premium' : 'default';
  const signal = req.signal;

  try {
    if (mode === 'prompt') {
      const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
      if (!prompt || prompt.length > 24_000) {
        return NextResponse.json({ error: 'Cần nhập prompt (dưới 24.000 ký tự)' }, { status: 400 });
      }
      const customSystem = typeof input.system === 'string' ? input.system.trim().slice(0, 4_000) : '';
      const result = await generate(prompt, customSystem || defaultSystemPrompt(prompt), tier, signal, genOpts(input));
      return NextResponse.json({ ...result, createdAt: new Date().toISOString() });
    }

    if (mode === 'agent') {
      const rawSteps = Array.isArray(input.steps) ? input.steps : [];
      if (!rawSteps.length || rawSteps.length > 12) {
        return NextResponse.json({ error: 'Agent cần từ 1 đến 12 bước' }, { status: 400 });
      }
      const topic = typeof input.vars?.input === 'string' ? input.vars.input.trim() : '';
      if (!topic || topic.length > 8_000) {
        return NextResponse.json({ error: 'Cần nhập nội dung cho biến {{input}} (dưới 8.000 ký tự)' }, { status: 400 });
      }
      const steps = rawSteps.map((step, index) => ({
        title: String(step?.title || `Bước ${index + 1}`).slice(0, 120),
        prompt: typeof step?.prompt === 'string' ? step.prompt.slice(0, 6_000) : '',
      }));
      if (steps.some((s) => !s.prompt.trim())) {
        return NextResponse.json({ error: 'Mỗi bước cần có prompt' }, { status: 400 });
      }
      const agentName = String(input.name || 'Agent').slice(0, 120);
      const system = (typeof input.system === 'string' && input.system.trim())
        ? input.system.trim().slice(0, 4_000)
        : 'Bạn là chuyên gia content marketing mạng xã hội. Thực hiện đúng yêu cầu. Trả lời NGẮN GỌN, cụ thể, bằng tiếng Việt. Chỉ dùng văn bản thuần, không markdown.';
      const startedAt = Date.now();
      const results = [];
      let prev = '';
      let failed = null;
      for (const [index, step] of steps.entries()) {
        if (signal.aborted) break;
        const stepStart = Date.now();
        const filled = String(step.prompt)
          .split('{{input}}').join(topic)
          .split('{{prev}}').join(prev)
          .split('{{agent}}').join(agentName);
        try {
          const result = await generate(filled, system, tier, signal, genOpts(input));
          prev = result.text;
          results.push({ index, title: step.title, status: 'done', output: result.text, model: result.model, elapsedMs: Date.now() - stepStart });
        } catch (error) {
          if (error.code === 'CANCELLED') { results.push({ index, title: step.title, status: 'cancelled' }); break; }
          failed = { index, title: step.title, status: 'error', error: error.message || 'Tạo nội dung thất bại.', elapsedMs: Date.now() - stepStart };
          results.push(failed);
          break; // later steps depend on the previous output
        }
      }
      return NextResponse.json({ ok: !failed, error: failed ? failed.error : undefined, steps: results, totalMs: Date.now() - startedAt, createdAt: new Date().toISOString() });
    }

    if (mode === 'evolve') {
      const rawAgent = input.agent && typeof input.agent === 'object' ? input.agent : {};
      const name = typeof rawAgent.name === 'string' ? rawAgent.name.trim().slice(0, 120) : '';
      if (!name) return NextResponse.json({ error: 'Cần tên agent' }, { status: 400 });
      const rawSteps = Array.isArray(rawAgent.steps) ? rawAgent.steps : [];
      if (!rawSteps.length || rawSteps.length > 12) {
        return NextResponse.json({ error: 'Agent cần từ 1 đến 12 bước để tiến hóa' }, { status: 400 });
      }
      const steps = rawSteps.map((step, index) => ({
        title: String(step?.title || `Bước ${index + 1}`).slice(0, 120),
        prompt: typeof step?.prompt === 'string' ? step.prompt.slice(0, 6_000) : '',
      }));
      const agentForPrompt = {
        name,
        desc: typeof rawAgent.desc === 'string' ? rawAgent.desc.slice(0, 200) : '',
        idea: typeof rawAgent.idea === 'string' ? rawAgent.idea.slice(0, 400) : '',
        steps,
      };
      const results = typeof input.results === 'string' ? input.results.trim().slice(0, 8_000) : '';
      const system = 'Bạn là huấn luyện viên AI cho các agent content marketing. Phân tích kết quả thực tế, tìm điểm yếu và trả về MỘT khối JSON hợp lệ. Không viết gì ngoài JSON.';
      const startedAt = Date.now();
      const result = await generate(evolvePrompt(agentForPrompt, results), system, 'default', signal, { temperature: 0.4, maxTokens: 1_800 });
      const evolved = parseEvolvedAgent(result.text);
      if (!evolved) {
        return NextResponse.json({
          ok: false,
          raw: result.text.slice(0, 8_000),
          message: 'Model trả về không đúng định dạng JSON. Phản hồi gốc vẫn hiển thị bên dưới để bạn tham khảo.',
          model: result.model,
          elapsedMs: Date.now() - startedAt,
        });
      }
      return NextResponse.json({ ok: true, agent: evolved, model: result.model, elapsedMs: Date.now() - startedAt, createdAt: new Date().toISOString() });
    }

    return NextResponse.json({ error: 'mode phải là prompt | agent | evolve' }, { status: 400 });
  } catch (error) {
    if (error.code === 'CANCELLED') return NextResponse.json({ error: 'Đã hủy' }, { status: 499 });
    return NextResponse.json(
      { error: error.code || 'AI_ERROR', message: ERR_MESSAGES[error.code] || error.message || 'Lỗi AI không xác định' },
      { status: error.status || 502 },
    );
  }
}
