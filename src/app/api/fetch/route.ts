import { NextRequest, NextResponse } from 'next/server';
import { fetchNewMails } from '@/lib/gmail';
import { db } from '@/lib/supabase';
import { fail } from '@/lib/api';
export const maxDuration = 60;
export async function POST(req: NextRequest) {
  const { pageToken } = await req.json().catch(() => ({}));
  const { data: log } = await db().from('sync_log').insert({ kind: 'fetch' }).select('id').single();
  try {
    const r = await fetchNewMails(pageToken);
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), fetched: r.listed, inserted: r.inserted }).eq('id', log.id);
    return NextResponse.json(r);
  } catch (e) {
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), error: String(e) }).eq('id', log.id);
    return fail(e);
  }
}
