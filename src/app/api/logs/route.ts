import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { fail } from '@/lib/api';
export async function GET(req: NextRequest) {
  try {
    const kind = req.nextUrl.searchParams.get('kind');
    let q = db().from('sync_log').select('id,kind,started_at,finished_at,fetched,inserted,synced,error,details').order('id', { ascending: false }).limit(200);
    if (kind && ['fetch', 'sheet', 'pdf', 'ai', 'auto'].includes(kind)) q = q.eq('kind', kind);
    const { data, error } = await q;
    if (error) throw error;
    return NextResponse.json({ logs: data ?? [] });
  } catch (e) { return fail(e); }
}
