import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { fail } from '@/lib/api';

// Everything paid to / received from one person: statement transactions (by month) plus mails whose text names them.
export async function GET(req: NextRequest) {
  try {
    const name = (req.nextUrl.searchParams.get('name') ?? '').trim();
    if (name.length < 3) return fail('Type at least 3 letters of the name', 400);
    // words.length is at least 1 because the name has 3+ letters
    // Match every word of the name, in any order (e.g. "ramesh kumar" finds "KUMAR RAMESH")
    const words = name.replace(/[%_,()*]/g, ' ').split(/\s+/).filter((w) => w.length >= 2).slice(0, 4);
    let q = db().from('statement_txns').select('account,txn_date,narration,payee,debit,credit').order('txn_date').limit(2000);
    // one filter: every word must appear in the narration or payee
    q = q.or(`and(${words.map((w) => `or(narration.ilike.*${w}*,payee.ilike.*${w}*)`).join(',')})`);
    const { data: txns, error } = await q;
    if (error) throw error;

    const months: Record<string, { paid: number; received: number; count: number }> = {};
    for (const t of txns ?? []) {
      const m = t.txn_date.slice(0, 7);
      const row = (months[m] ??= { paid: 0, received: 0, count: 0 });
      row.paid = Math.round((row.paid + Number(t.debit)) * 100) / 100;
      row.received = Math.round((row.received + Number(t.credit)) * 100) / 100;
      row.count++;
    }

    let mq = db().from('mails').select('received_at,direction,organisation,subject,amount,thread_id,pdf_status').order('received_at', { ascending: false }).limit(50);
    mq = mq.or(`and(${words.map((w) => `or(subject.ilike.*${w}*,details.ilike.*${w}*,attachment_details.ilike.*${w}*)`).join(',')})`);
    const { data: mails, error: e2 } = await mq;
    if (e2) throw e2;

    const { data: stm } = await db().from('mails').select('pdf_status').eq('category', 'Bank Statements');
    const statements = { total: stm?.length ?? 0, opened: (stm ?? []).filter((s) => s.pdf_status === 'opened').length };
    return NextResponse.json({ name, txns: txns ?? [], months, mails: mails ?? [], statements });
  } catch (e) { return fail(e); }
}
