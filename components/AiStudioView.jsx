'use client';

import { useCallback, useEffect, useState } from 'react';

// AI Studio — ported from the original AI Social app and merged into Huyen Bao Social.
// 3 tabs: Prompt nhanh (1 LLM call), Agent Builder (multi-step), Tiến hóa Agent (evolve).

const PRESET_15S = {
  name: 'Kịch bản clip 15s',
  steps: [
    {
      title: 'Phân tích chủ đề',
      prompt: 'Chủ đề: {{input}}. Phân tích theo phong cách triết lý Đông phương, đánh vào tâm lý tự tôn, số phận, giá trị con người. Chỉ ra 3 góc khai thác mạnh nhất, mỗi góc 1 câu.',
    },
    {
      title: 'Viết hook 3 giây',
      prompt: 'Dựa trên phân tích sau: {{prev}}\nViết 5 hook mở đầu clip, mỗi hook dưới 15 từ, giọng đanh thép, đánh thẳng vào nỗi đau hoặc tự tôn của người xem.',
    },
    {
      title: 'Viết kịch bản 15 giây',
      prompt: 'Từ 5 hook sau: {{prev}}\nChọn hook mạnh nhất, viết kịch bản lời thoại cho clip 15 giây (khoảng 40-45 từ): mở đầu gân — giữa giữ nhịp — kết có twist. Chỉ xuất lời thoại, mỗi câu 1 dòng.',
    },
    {
      title: 'Caption + hashtag',
      prompt: 'Từ kịch bản sau: {{prev}}\nViết 1 caption dưới 120 ký tự cho TikTok/Facebook, giọng triết lý. Sau đó 5 hashtag tiếng Việt phù hợp. Không cần giải thích.',
    },
  ],
};

function CopyBtn({ text, notify }) {
  return (
    <button
      className="btn sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          notify('Đã copy vào clipboard');
        } catch {
          notify('Trình duyệt chặn clipboard — hãy copy thủ công', true);
        }
      }}
    >
      Copy
    </button>
  );
}

export default function AiStudioView({ notify }) {
  const [aiTab, setAiTab] = useState('prompt');
  const [status, setStatus] = useState(null); // { ok, model, models, error, hint }
  const [checking, setChecking] = useState(false);

  // --- quick prompt state ---
  const [prompt, setPrompt] = useState('');
  const [system, setSystem] = useState('');
  const [tier, setTier] = useState('default');
  const [promptOut, setPromptOut] = useState(null);
  const [promptBusy, setPromptBusy] = useState(false);

  // --- agent state (shared between builder & evolve) ---
  const [agentName, setAgentName] = useState('Kịch bản clip 15s');
  const [agentInput, setAgentInput] = useState('');
  const [steps, setSteps] = useState(PRESET_15S.steps.map((s) => ({ ...s })));
  const [runResult, setRunResult] = useState(null);
  const [agentBusy, setAgentBusy] = useState(false);

  // --- evolve state ---
  const [evolveResults, setEvolveResults] = useState('');
  const [evolveOut, setEvolveOut] = useState(null);
  const [evolveBusy, setEvolveBusy] = useState(false);

  const checkStatus = useCallback(async () => {
    setChecking(true);
    try {
      const r = await fetch('/api/ai/status', { cache: 'no-store' });
      setStatus(await r.json());
    } catch {
      setStatus({ ok: false, error: 'Không gọi được /api/ai/status' });
    }
    setChecking(false);
  }, []);

  useEffect(() => { checkStatus(); }, [checkStatus]);

  const errText = (d, fallback) => d?.message || d?.error || fallback || 'Lỗi không xác định';

  async function runPrompt() {
    if (!prompt.trim()) return notify('Nhập prompt trước đã', true);
    setPromptBusy(true);
    setPromptOut(null);
    try {
      const r = await fetch('/api/ai/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'prompt', prompt, system, tier }),
      });
      const d = await r.json();
      if (r.ok) setPromptOut(d);
      else notify(errText(d), true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    }
    setPromptBusy(false);
  }

  async function runAgent() {
    if (!agentInput.trim()) return notify('Nhập nội dung cho biến {{input}} trước đã', true);
    setAgentBusy(true);
    setRunResult(null);
    try {
      const r = await fetch('/api/ai/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'agent',
          name: agentName,
          steps,
          vars: { input: agentInput },
          tier,
        }),
      });
      const d = await r.json();
      if (r.ok) {
        setRunResult(d);
        if (!d.ok) notify(d.error || 'Agent chạy dở một bước', true);
        else notify(`Agent hoàn tất ${d.steps.filter((s) => s.status === 'done').length} bước`);
      } else notify(errText(d), true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    }
    setAgentBusy(false);
  }

  async function runEvolve() {
    setEvolveBusy(true);
    setEvolveOut(null);
    try {
      const r = await fetch('/api/ai/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'evolve',
          agent: { name: agentName, desc: '', idea: agentInput, steps },
          results: evolveResults,
        }),
      });
      const d = await r.json();
      if (r.ok) {
        setEvolveOut(d);
        notify(d.ok ? 'Đã tạo bản agent tiến hóa' : 'Model trả JSON chưa chuẩn — xem phản hồi gốc', !d.ok);
      } else notify(errText(d), true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    }
    setEvolveBusy(false);
  }

  const applyEvolved = () => {
    if (!evolveOut?.agent) return;
    setAgentName(evolveOut.agent.name);
    setSteps(evolveOut.agent.steps.map((s) => ({ title: s.title, prompt: s.prompt })));
    setAiTab('agent');
    notify('Đã nạp bản agent tiến hóa vào Agent Builder');
  };

  return (
    <div className="ai-studio">
      <div className="page-head">
        <span className="badge gold">AI STUDIO</span>
        <h2>Xưởng AI — Prompt nhanh • Agent Builder • Tiến hóa Agent</h2>
        <p className="muted">
          Chạy bằng Ollama ngay trên máy chủ của bạn ({status?.model || '...'}) — gộp từ app gốc, không cần server riêng.
        </p>
      </div>

      {status && !status.ok && (
        <div className="ai-warn">
          <b>AI server chưa kết nối</b>
          <p>{status.error}</p>
          <p className="muted">{status.hint || 'Chạy `ollama serve` trên máy chủ rồi kiểm tra lại.'}</p>
          <button className="btn sm" onClick={checkStatus} disabled={checking}>
            {checking ? 'Đang kiểm tra...' : 'Kiểm tra lại kết nối'}
          </button>
        </div>
      )}
      {status?.ok && (
        <div className="ai-status">
          <span className="chip gold">{status.provider === 'openai' ? 'AI server đã kết nối' : 'Ollama đã kết nối'}</span>
          <span className="chip">model: {status.model}</span>
          <span className="chip">{status.url}</span>
        </div>
      )}

      <div className="tabs" style={{ marginBottom: 16 }}>
        {[
          { id: 'prompt', label: 'Prompt nhanh (1 bước)' },
          { id: 'agent', label: 'Agent Builder (nhiều bước)' },
          { id: 'evolve', label: 'Tiến hóa Agent' },
        ].map((t) => (
          <button key={t.id} className={`tab ${aiTab === t.id ? 'on' : ''}`} onClick={() => setAiTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {aiTab === 'prompt' && (
        <div className="grid">
          <div className="card">
            <label className="field-l">Prompt</label>
            <textarea
              className="field area"
              rows={6}
              placeholder="Ví dụ: Viết 5 hook mở đầu cho clip về chủ đề 'người nghèo giữ giá trị bản thân'..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <div className="ai-row">
              <label className="chip">
                <input type="radio" checked={tier === 'default'} onChange={() => setTier('default')} /> Nhanh (3B)
              </label>
              <label className="chip">
                <input type="radio" checked={tier === 'premium'} onChange={() => setTier('premium')} /> Sâu (7B)
              </label>
              <button className="btn primary" onClick={runPrompt} disabled={promptBusy}>
                {promptBusy ? 'Đang tạo...' : 'Chạy prompt'}
              </button>
            </div>
          </div>
          {(promptBusy || promptOut) && (
            <div className="card">
              <div className="ai-out-head">
                <b>Kết quả</b>
                {promptOut && <CopyBtn text={promptOut.text} notify={notify} />}
              </div>
              {promptBusy && <p className="muted">Đang chờ mô hình...</p>}
              {promptOut && (
                <>
                  <pre className="ai-out">{promptOut.text}</pre>
                  <p className="muted">model: {promptOut.model} • {Math.round((promptOut.elapsedMs || 0) / 100) / 10}s</p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {aiTab === 'agent' && (
        <div className="grid">
          <div className="card">
            <div className="ai-row">
              <input className="field grow" value={agentName} onChange={(e) => setAgentName(e.target.value)} placeholder="Tên agent" />
              <button
                className="btn sm"
                onClick={() => { setAgentName(PRESET_15S.name); setSteps(PRESET_15S.steps.map((s) => ({ ...s }))); }}
              >
                Nạp mẫu 15s
              </button>
            </div>
            <label className="field-l">Nội dung — biến {'{{input}}'}</label>
            <textarea
              className="field area"
              rows={3}
              placeholder="Ví dụ: Clip 07 — Giá trị của người nghèo không nằm ở chiếc áo họ mặc... (chủ đề/đề bài cho cả agent)"
              value={agentInput}
              onChange={(e) => setAgentInput(e.target.value)}
            />
            <label className="field-l">Các bước (dùng {'{{input}}'}, {'{{prev}}'}, {'{{agent}}'})</label>
            {steps.map((s, i) => (
              <div className="ai-step" key={i}>
                <div className="ai-row">
                  <span className="chip gold">{i + 1}</span>
                  <input
                    className="field grow"
                    value={s.title}
                    onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                  />
                  <button
                    className="btn sm red"
                    onClick={() => setSteps(steps.length > 1 ? steps.filter((_, j) => j !== i) : steps)}
                    disabled={steps.length <= 1}
                  >
                    Xóa
                  </button>
                </div>
                <textarea
                  className="field area"
                  rows={2}
                  value={s.prompt}
                  onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, prompt: e.target.value } : x)))}
                />
              </div>
            ))}
            <div className="ai-row">
              <button
                className="btn sm"
                onClick={() => setSteps([...steps, { title: `Bước ${steps.length + 1}`, prompt: '' }])}
                disabled={steps.length >= 12}
              >
                + Thêm bước
              </button>
              <button className="btn primary" onClick={runAgent} disabled={agentBusy}>
                {agentBusy ? 'Agent đang chạy...' : 'Chạy agent'}
              </button>
            </div>
          </div>
          {agentBusy && <div className="card"><p className="muted">Đang chạy từng bước — model cục bộ có thể mất vài chục giây/bước...</p></div>}
          {runResult && (
            <div className="grid">
              {runResult.steps.map((s) => (
                <div className={`card ${s.status === 'error' ? 'ai-err' : ''}`} key={s.index}>
                  <div className="ai-out-head">
                    <b>{s.index + 1}. {s.title}</b>
                    {s.status === 'done' && <CopyBtn text={s.output} notify={notify} />}
                  </div>
                  {s.status === 'done' && <pre className="ai-out">{s.output}</pre>}
                  {s.status === 'error' && <p className="ai-err-text">{s.error}</p>}
                  {s.status === 'cancelled' && <p className="muted">Đã hủy</p>}
                </div>
              ))}
              <p className="muted">Tổng thời gian: {Math.round(runResult.totalMs / 100) / 10}s</p>
            </div>
          )}
        </div>
      )}

      {aiTab === 'evolve' && (
        <div className="grid">
          <div className="card">
            <p className="muted">
              Đang tiến hóa agent <b>{agentName}</b> ({steps.length} bước) — đổi ở tab Agent Builder nếu cần.
            </p>
            <label className="field-l">Kết quả thực tế gần nhất (tùy chọn — transcript hoặc số liệu bài đăng)</label>
            <textarea
              className="field area"
              rows={5}
              placeholder="Ví dụ: clip 3 đạt 2.1k view, giữ 62% đến giây 10 nhưng rơi mạnh ở giây 12; comment nói hook hay nhưng kết hơi dài..."
              value={evolveResults}
              onChange={(e) => setEvolveResults(e.target.value)}
            />
            <div className="ai-row">
              <button className="btn primary" onClick={runEvolve} disabled={evolveBusy}>
                {evolveBusy ? 'Đang phân tích...' : 'Tiến hóa agent'}
              </button>
            </div>
          </div>
          {evolveBusy && <div className="card"><p className="muted">Đang phân tích kết quả và viết bản tiến hóa...</p></div>}
          {evolveOut && (
            <div className="card">
              {evolveOut.ok ? (
                <>
                  <div className="ai-out-head">
                    <b>Bản tiến hóa: {evolveOut.agent.name}</b>
                    <button className="btn sm jade" onClick={applyEvolved}>Dùng bản này</button>
                  </div>
                  <p className="muted">{evolveOut.agent.desc}</p>
                  {evolveOut.agent.summary && <p className="ai-out" style={{ whiteSpace: 'pre-wrap' }}>{evolveOut.agent.summary}</p>}
                  {evolveOut.agent.improvements.length > 0 && (
                    <ul className="check-list">
                      {evolveOut.agent.improvements.map((im, i) => <li key={i}>{im}</li>)}
                    </ul>
                  )}
                  {evolveOut.agent.steps.map((s, i) => (
                    <div className="ai-step" key={i}>
                      <span className="chip gold">{i + 1}. {s.title}</span>
                      <pre className="ai-out">{s.prompt}</pre>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <b>{evolveOut.message}</b>
                  <pre className="ai-out">{evolveOut.raw}</pre>
                </>
              )}
              <p className="muted">model: {evolveOut.model} • {Math.round((evolveOut.elapsedMs || 0) / 100) / 10}s</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
