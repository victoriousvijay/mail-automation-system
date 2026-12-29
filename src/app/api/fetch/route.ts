import { NextRequest, NextResponse } from 'next/server';
import { fetchNewMails } from '@/lib/gmail';
import { db } from '@/lib/supabase';
import { errMsg, fail } from '@/lib/api';
export const maxDuration = 60;
export async function POST(req: NextRequest) {
  const { pageToken, days } = await req.json().catch(() => ({}));
  const d = Math.min(Math.max(Number(days) || 0, 0), 400) || undefined;
  const { data: log } = await db().from('sync_log').insert({ kind: 'fetch', details: { days: d ?? null } }).select('id').single();
  try {
    const r = await fetchNewMails(pageToken, d);
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), fetched: r.listed, inserted: r.inserted, details: { days: d ?? null, skipped: r.skipped, pdfOpened: r.pdfOpened, pdfLocked: r.pdfLocked, lockedSenders: r.lockedSenders, aiSorted: r.aiSorted, aiError: r.aiError, pdfs: r.pdfs } }).eq('id', log.id);
    return NextResponse.json(r);
  } catch (e) {
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), error: errMsg(e) }).eq('id', log.id);
    return fail(e);
  }
}
