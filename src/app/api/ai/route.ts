import { NextResponse } from 'next/server';
import { readNotices } from '@/lib/gmail';
import { aiEnabled } from '@/lib/ai';
import { db } from '@/lib/supabase';
import { errMsg, fail } from '@/lib/api';
export const maxDuration = 60;
export async function POST() {
  if (!aiEnabled()) return NextResponse.json({ tried: 0, read: 0, remaining: 0 });
  const began = new Date().toISOString();
  try {
    const r = await readNotices(Date.now() + 25_000);
    if (r.tried) await db().from('sync_log').insert({ kind: 'ai', started_at: began, finished_at: new Date().toISOString(), fetched: r.tried, inserted: r.read, details: r });
    return NextResponse.json(r);
  } catch (e) {
    await db().from('sync_log').insert({ kind: 'ai', started_at: began, finished_at: new Date().toISOString(), error: errMsg(e) });
    return fail(e);
  }
}
