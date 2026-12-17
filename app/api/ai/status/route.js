import { NextResponse } from 'next/server';
import {
  PROVIDER,
  availableOllamaModels,
  availableOpenaiModels,
  OLLAMA_URL,
  OPENAI_BASE_URL,
  MODEL,
  MODEL_PREMIUM,
} from '../../../../lib/ai/ollama';

// GET — AI provider connection status for the AI Studio banner.
export async function GET() {
  try {
    const models = PROVIDER === 'openai' ? await availableOpenaiModels() : await availableOllamaModels();
    return NextResponse.json({
      ok: true,
      provider: PROVIDER,
      url: PROVIDER === 'openai' ? OPENAI_BASE_URL : OLLAMA_URL,
      model: MODEL || models[0] || '',
      modelPremium: MODEL_PREMIUM,
      models,
    });
  } catch (error) {
    const isOllama = PROVIDER !== 'openai';
    return NextResponse.json({
      ok: false,
      provider: PROVIDER,
      url: PROVIDER === 'openai' ? OPENAI_BASE_URL : OLLAMA_URL,
      model: MODEL || '',
      error: error.message || 'AI server không phản hồi',
      hint: isOllama
        ? 'Chạy `ollama serve` trên máy chủ (và `ollama pull ' + (MODEL || 'qwen2.5:3b') + '`) rồi bấm "Kiểm tra lại".'
        : 'Kiểm tra llama-server/LM Studio đang chạy và OPENAI_BASE_URL trỏ đúng (vd: http://IP:8080/v1) rồi bấm "Kiểm tra lại".',
    });
  }
}
