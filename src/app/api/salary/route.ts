import { NextRequest, NextResponse } from 'next/server';
import { db, getSetting, setSetting } from '@/lib/supabase';
import { fail } from '@/lib/api';

// Staff list: payees ticked as staff (include) or unticked although the narration said "salary" (exclude).
interface Staff { include: string[]; exclude: string[] }
async function staff(): Promise<Staff> {
  try { const s = JSON.parse((await getSetting('staff_payees')) ?? '{}'); return { include: s.include ?? [], exclude: s.exclude ?? [] }; }
  catch { return { include: [], exclude: [] }; }
}

// Money paid OUT of the bank accounts, grouped by payee and month.
export async function GET() {
  try {
    const all: { account: string; txn_date: string; narration: string; payee: string; debit: number; salary_keyword: boolean }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db().from('statement_txns').select('account,txn_date,narration,payee,debit,salary_keyword')
        .gt('debit', 0).order('txn_date').range(from, from + 999);
      if (error) throw error;
      all.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
    const st = await staff();
    const months = [...new Set(all.map((t) => t.txn_date.slice(0, 7)))].sort();
    const map = new Map<string, { payee: string; byMonth: Record<string, number>; total: number; count: number; accounts: Set<string>; samples: string[]; keyword: boolean }>();
    for (const t of all) {
      const p = map.get(t.payee) ?? { payee: t.payee, byMonth: {}, total: 0, count: 0, accounts: new Set<string>(), samples: [], keyword: false };
      const m = t.txn_date.slice(0, 7), v = Number(t.debit);
      p.byMonth[m] = Math.round(((p.byMonth[m] ?? 0) + v) * 100) / 100;
      p.total = Math.round((p.total + v) * 100) / 100; p.count++;
      p.accounts.add(t.account); if (p.samples.length < 3) p.samples.push(`${t.txn_date}: ${t.narration}`);
      p.keyword ||= t.salary_keyword;
      map.set(t.payee, p);
    }
    const payees = [...map.values()].map((p) => ({
      ...p, accounts: [...p.accounts],
      staff: st.include.includes(p.payee) || (p.keyword && !st.exclude.includes(p.payee)),
    })).sort((a, b) => b.total - a.total);
    const { data: stm } = await db().from('mails').select('pdf_status').eq('category', 'Bank Statements');
    const statements = { total: stm?.length ?? 0, opened: (stm ?? []).filter((s) => s.pdf_status === 'opened').length };
    return NextResponse.json({ months, payees, statements });
  } catch (e) { return fail(e); }
}

// Tick / untick a payee as staff.
export async function POST(req: NextRequest) {
  try {
    const { payee, isStaff } = await req.json();
    if (!payee) return fail('payee required', 400);
    const st = await staff();
    st.include = st.include.filter((p) => p !== payee); st.exclude = st.exclude.filter((p) => p !== payee);
    (isStaff ? st.include : st.exclude).push(String(payee));
    await setSetting('staff_payees', JSON.stringify(st));
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
