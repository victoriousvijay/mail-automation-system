import { NextRequest, NextResponse } from 'next/server';
import { retryLockedPdfs } from '@/lib/gmail';
import { db } from '@/lib/supabase';
import { errMsg, fail } from '@/lib/api';
export const maxDuration = 60;
export async function POST(req: NextRequest) {
  const { runStart } = await req.json().catch(() => ({}));
  const start = typeof runStart === 'string' && !Number.isNaN(Date.parse(runStart)) ? new Date(runStart).toISOString() : new Date().toISOString();
  const began = new Date().toISOString();
  try {
    const r = await retryLockedPdfs(start);
    if (r.tried) await db().from('sync_log').insert({ kind: 'pdf', started_at: began, finished_at: new Date().toISOString(), fetched: r.tried, inserted: r.unlocked, details: r });
    return NextResponse.json(r);
  } catch (e) {
    await db().from('sync_log').insert({ kind: 'pdf', started_at: began, finished_at: new Date().toISOString(), error: errMsg(e) });
    return fail(e);
  }
}
