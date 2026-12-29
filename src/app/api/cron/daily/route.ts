import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { fetchNewMails, readNotices } from '@/lib/gmail';
import { syncToSheet } from '@/lib/sheets';
import { aiEnabled } from '@/lib/ai';
import { acquireLock, releaseLock, SHEET_LOCK } from '@/lib/lock';
import { db } from '@/lib/supabase';
import { errMsg, fail } from '@/lib/api';
export const maxDuration = 300;

const LOCK = 'auto_run_lock';
const sha = (s: string) => createHash('sha256').update(s).digest();

// Called by Vercel Cron every morning (vercel.json). Vercel sends CRON_SECRET; without that variable the run is off.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !timingSafeEqual(sha(req.headers.get('authorization') ?? ''), sha(`Bearer ${secret}`))) return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  if (!(await acquireLock(LOCK, 10 * 60_000))) return fail('The automatic run is already in progress.', 409);

  const start = Date.now();
  const left = (ms: number) => Date.now() - start < ms;
  const { data: log } = await db().from('sync_log').insert({ kind: 'auto' }).select('id').single();
  const d = { listed: 0, inserted: 0, pdfOpened: 0, pdfLocked: 0, aiSorted: 0, aiRead: 0, appended: 0, issues: 0 };
  const errors: string[] = [];
  const step = async (name: string, run: () => Promise<void>) => { try { await run(); } catch (e) { errors.push(`${name}: ${errMsg(e)}`); } };
  try {
    await step('Fetch', async () => {
      let page: string | undefined;
      for (;;) {
        const r = await fetchNewMails(page);
        d.listed += r.listed; d.inserted += r.inserted; d.pdfOpened += r.pdfOpened; d.pdfLocked += r.pdfLocked; d.aiSorted += r.aiSorted;
        if (!r.hasMore) return;
        if (!left(130_000)) throw new Error('Many new mails; the rest will be fetched on the next run.');
        page = r.nextPageToken;
      }
    });
    if (aiEnabled()) await step('AI', async () => {
      while (left(200_000)) { const r = await readNotices(Date.now() + 25_000); d.aiRead += r.read; if (!r.tried || !r.remaining) return; }
    });
    // After AI, because rows already in the Sheet are never changed.
    await step('Sheet', async () => {
      if (!(await acquireLock(SHEET_LOCK))) throw new Error('another Sheet update was running');
      try {
        while (left(250_000)) { const r = await syncToSheet(); d.appended += r.appended; d.issues += r.issues; if (!r.appended && !r.issues && !r.alreadyInSheet) return; }
      } finally { await releaseLock(SHEET_LOCK); }
    });
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), fetched: d.listed, inserted: d.inserted, synced: d.appended, error: errors.join(' · ') || null, details: d }).eq('id', log.id);
    return NextResponse.json({ ...d, errors }, { status: errors.length ? 500 : 200 });
  } finally { await releaseLock(LOCK); }
}
