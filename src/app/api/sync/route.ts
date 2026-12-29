import { NextResponse } from 'next/server';
import { syncToSheet } from '@/lib/sheets';
import { db } from '@/lib/supabase';
import { acquireLock, releaseLock, SHEET_LOCK } from '@/lib/lock';
import { errMsg, fail } from '@/lib/api';
export const maxDuration = 60;

export async function POST() {
  if (!(await acquireLock(SHEET_LOCK))) return fail('A Google Sheet update is already running. Wait a minute and try again.', 409);
  const { data: log } = await db().from('sync_log').insert({ kind: 'sheet' }).select('id').single();
  try {
    const r = await syncToSheet();
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), synced: r.appended, details: r }).eq('id', log.id);
    return NextResponse.json(r);
  } catch (e) {
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), error: errMsg(e) }).eq('id', log.id);
    return fail(e);
  } finally {
    await releaseLock(SHEET_LOCK);
  }
}
