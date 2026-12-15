import { NextResponse } from 'next/server';
import { syncToSheet } from '@/lib/sheets';
import { db } from '@/lib/supabase';
import { errMsg, fail } from '@/lib/api';
export const maxDuration = 60;

const LOCK = 'sheet_sync_lock';
const STALE_MS = 5 * 60_000;

// Only one sheet sync may run at a time, so two clicks / two tabs can never append the same rows twice.
// The insert is atomic (primary key on app_settings.key): a second caller fails to get the lock.
async function acquireLock(): Promise<boolean> {
  const { data: cur } = await db().from('app_settings').select('value').eq('key', LOCK).maybeSingle();
  if (cur && Date.now() - Number(cur.value) > STALE_MS) await db().from('app_settings').delete().eq('key', LOCK).eq('value', cur.value);
  const { error } = await db().from('app_settings').insert({ key: LOCK, value: String(Date.now()) });
  return !error;
}
const releaseLock = () => db().from('app_settings').delete().eq('key', LOCK);

export async function POST() {
  if (!(await acquireLock())) return fail('A Google Sheet update is already running. Wait a minute and try again.', 409);
  const { data: log } = await db().from('sync_log').insert({ kind: 'sheet' }).select('id').single();
  try {
    const r = await syncToSheet();
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), synced: r.appended, details: r }).eq('id', log.id);
    return NextResponse.json(r);
  } catch (e) {
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), error: errMsg(e) }).eq('id', log.id);
    return fail(e);
  } finally {
    await releaseLock();
  }
}
