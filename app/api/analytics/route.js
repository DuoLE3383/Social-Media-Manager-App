import { NextResponse } from 'next/server';
import { analyze, saveMetric, saveBulk } from '../../../lib/analytics';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(analyze());
}

// body: { action: 'metric', clip, platform, views, likes, comments, shares, saves, follows } | { action: 'bulk', text }
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === 'metric') { await saveMetric(b); return NextResponse.json(analyze()); }
    if (b.action === 'bulk') { const r = await saveBulk(b.text); return NextResponse.json({ ...analyze(), import: r }); }
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
  return NextResponse.json({ error: 'action không hợp lệ' }, { status: 400 });
}
