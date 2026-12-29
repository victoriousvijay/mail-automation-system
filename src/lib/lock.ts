import { db } from './supabase';

// Atomic lock (primary key on app_settings.key): a second caller fails to get it. Stale locks expire.
export async function acquireLock(key: string, staleMs = 5 * 60_000): Promise<boolean> {
  const { data: cur } = await db().from('app_settings').select('value').eq('key', key).maybeSingle();
  if (cur && Date.now() - Number(cur.value) > staleMs) await db().from('app_settings').delete().eq('key', key).eq('value', cur.value);
  const { error } = await db().from('app_settings').insert({ key, value: String(Date.now()) });
  return !error;
}
export const releaseLock = async (key: string) => { await db().from('app_settings').delete().eq('key', key); };
// Only one sheet sync may run at a time, so two clicks / tabs / the daily run can never append the same rows twice.
export const SHEET_LOCK = 'sheet_sync_lock';
