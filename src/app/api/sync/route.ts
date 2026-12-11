import { NextResponse } from 'next/server';
import { syncToSheet } from '@/lib/sheets';
import { db } from '@/lib/supabase';
import { fail } from '@/lib/api';
export const maxDuration = 60;
export async function POST() {
  const { data: log } = await db().from('sync_log').insert({ kind: 'sheet' }).select('id').single();
  try {
    const r = await syncToSheet();
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), synced: r.appended }).eq('id', log.id);
    return NextResponse.json(r);
  } catch (e) {
    if (log) await db().from('sync_log').update({ finished_at: new Date().toISOString(), error: String(e) }).eq('id', log.id);
    return fail(e);
  }
}
