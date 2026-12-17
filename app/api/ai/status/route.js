import { NextResponse } from 'next/server';
import { availableOllamaModels, OLLAMA_URL, MODEL, MODEL_PREMIUM } from '../../../../lib/ai/ollama';

// GET — Ollama connection status for the AI Studio banner.
export async function GET() {
  try {
    const models = await availableOllamaModels();
    return NextResponse.json({
      ok: true,
      provider: 'ollama',
      url: OLLAMA_URL,
      model: MODEL,
      modelPremium: MODEL_PREMIUM,
      models,
    });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      provider: 'ollama',
      url: OLLAMA_URL,
      model: MODEL,
      error: error.message || 'Ollama không phản hồi',
      hint: 'Chạy `ollama serve` trên máy chủ (và `ollama pull ' + MODEL + '`) rồi bấm "Kiểm tra lại".',
    });
  }
}
