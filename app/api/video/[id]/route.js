import { NextResponse } from 'next/server';
import fs from 'fs';
import { getZAI } from '../../../../lib/zai';
import { writeDB, readDB, genPath, webPath } from '../../../../lib/store';

function findJob(db, id) {
  return db.videos.find((v) => v.id === id);
}

export async function GET(_req, ctx) {
  const { id } = await ctx.params;
  const db = readDB();
  const job = findJob(db, id);
  if (!job) return NextResponse.json({ error: 'Không tìm thấy tác vụ' }, { status: 404 });

  // poll provider only while still processing
  if (job.status === 'PROCESSING') {
    try {
      const zai = await getZAI();
      const result = await zai.async.result.query(id);
      if (result.task_status === 'SUCCESS') {
        const url = result.video_result?.[0]?.url || result.video_url || result.url || result.video;
        if (url) {
          const rel = `videos/${id}.mp4`;
          const res = await fetch(url);
          if (!res.ok) throw new Error(`Tải video thất bại (HTTP ${res.status})`);
          const buf = Buffer.from(await res.arrayBuffer());
          fs.writeFileSync(genPath(rel), buf);
          await writeDB((d) => {
            const j = findJob(d, id);
            if (j) { j.status = 'SUCCESS'; j.videoPath = webPath(rel); j.finishedAt = new Date().toISOString(); }
          });
        } else {
          await writeDB((d) => {
            const j = findJob(d, id);
            if (j) { j.status = 'FAIL'; j.error = 'API không trả về đường dẫn video'; }
          });
        }
      } else if (result.task_status === 'FAIL') {
        await writeDB((d) => {
          const j = findJob(d, id);
          if (j) { j.status = 'FAIL'; j.error = 'API báo tác vụ thất bại'; j.finishedAt = new Date().toISOString(); }
        });
      }
    } catch (e) {
      // transient poll errors: keep PROCESSING, report message
      return NextResponse.json({ job: { ...job, pollError: e?.message || 'Lỗi truy vấn' } });
    }
  }

  return NextResponse.json({ job: findJob(readDB(), id) });
}

export async function DELETE(_req, ctx) {
  const { id } = await ctx.params;
  const db = readDB();
  const job = findJob(db, id);
  if (!job) return NextResponse.json({ error: 'Không tìm thấy tác vụ' }, { status: 404 });

  // delete local files (video + renders referencing it)
  await writeDB((d) => {
    d.videos = d.videos.filter((v) => v.id !== id);
    d.renders = d.renders.filter((r) => r.videoId !== id);
  });
  try {
    const p = genPath(`videos/${id}.mp4`);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {}
  return NextResponse.json({ ok: true });
}
