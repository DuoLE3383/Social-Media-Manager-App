import { NextResponse } from 'next/server';
import { writeDB } from '../../../lib/store';
import { buildQueue, tick, summary, setQueueConfig } from '../../../lib/queue';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(summary());
}

// body: { action: 'build' | 'tick' | 'retry' | 'pause' | 'resume', id? }
export async function POST(req) {
  const { action, id, platform, auto, from } = await req.json().catch(() => ({}));
  if (action === 'config') {
    try { await setQueueConfig(platform, { auto, from }); } catch (e) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    return NextResponse.json(summary());
  }
  if (action === 'build') return NextResponse.json({ added: await buildQueue() });
  if (action === 'tick') return NextResponse.json(await tick({ max: 5 }));
  if (['retry', 'pause', 'resume'].includes(action) && id) {
    await writeDB((d) => {
      const q = (d.queue || []).find((x) => x.id === id);
      if (!q || q.status === 'DONE') return;       // không đụng mục đã đăng
      if (action === 'retry' || action === 'resume') { q.status = 'PENDING'; q.attempts = 0; q.nextTry = null; q.error = null; }
      if (action === 'pause') q.status = 'PAUSED';
    });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'action không hợp lệ' }, { status: 400 });
}
