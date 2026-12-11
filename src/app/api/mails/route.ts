import { NextRequest, NextResponse } from 'next/server';
import { db, getSetting } from '@/lib/supabase';
import { fail } from '@/lib/api';
export async function GET(req: NextRequest) {
  try {
    const days = Math.min(Number(req.nextUrl.searchParams.get('days')) || 30, 400);
    const since = new Date(Date.now() - days * 86400_000).toISOString();
    const { data, error } = await db().from('mails')
      .select('message_id,thread_id,received_at,direction,counterparty,organisation,subject,category,txn_type,amount,details,attachment_details,pdf_status,pdf_files,issue_type,issue_severity,issue_note,sheet_synced')
      .gte('received_at', since).order('received_at', { ascending: false }).limit(2000);
    if (error) throw error;
    const { data: last } = await db().from('sync_log').select('kind,finished_at,error').order('id', { ascending: false }).limit(5);
    return NextResponse.json({ mails: data, googleConnected: !!(await getSetting('google_refresh_token')), recent: last ?? [] });
  } catch (e) { return fail(e); }
}
