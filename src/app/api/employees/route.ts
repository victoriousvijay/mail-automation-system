import { NextRequest, NextResponse } from 'next/server';
import { db, getSetting } from '@/lib/supabase';
import { fail } from '@/lib/api';
import { ownerOf, type Emp, type StTxn } from '@/lib/employees';

async function allDebits(): Promise<StTxn[]> {
  const out: StTxn[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('statement_txns').select('account,txn_date,narration,payee,debit,credit')
      .gt('debit', 0).order('txn_date').range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as StTxn[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

// Employees with their payments per month (from opened bank statements), plus payees not yet mapped.
export async function GET() {
  try {
    const { data: emps, error } = await db().from('employees').select('*').order('site').order('name');
    if (error) throw error;
    const list = (emps ?? []) as Emp[];
    const txns = await allDebits();
    const months = [...new Set(txns.map((t) => t.txn_date.slice(0, 7)))].sort();

    const per = new Map<number, { byMonth: Record<string, { paid: number; count: number }>; total: number; lastPaid: string | null; txns: StTxn[] }>();
    for (const e of list) per.set(e.id, { byMonth: {}, total: 0, lastPaid: null, txns: [] });
    const unmatched = new Map<string, { payee: string; total: number; count: number; sample: string; months: Set<string> }>();
    for (const t of txns) {
      const v = Number(t.debit), m = t.txn_date.slice(0, 7);
      const owner = ownerOf(list, t);
      if (owner) {
        const p = per.get(owner.id)!;
        const cell = (p.byMonth[m] ??= { paid: 0, count: 0 });
        cell.paid = Math.round((cell.paid + v) * 100) / 100; cell.count++;
        p.total = Math.round((p.total + v) * 100) / 100;
        p.lastPaid = t.txn_date; p.txns.push(t);
      } else {
        const u = unmatched.get(t.payee) ?? { payee: t.payee, total: 0, count: 0, sample: t.narration, months: new Set<string>() };
        u.total = Math.round((u.total + v) * 100) / 100; u.count++; u.months.add(m);
        unmatched.set(t.payee, u);
      }
    }
    const employees = list.map((e) => ({ ...e, ...per.get(e.id)! }));
    // Likely staff first: paid in 2+ different months
    const suggestions = [...unmatched.values()].map((u) => ({ ...u, months: u.months.size }))
      .sort((a, b) => b.months - a.months || b.total - a.total).slice(0, 150);

    let sites: string[] = [];
    try { sites = JSON.parse((await getSetting('sites')) ?? '[]'); } catch { /* none yet */ }
    sites = [...new Set([...sites, ...list.map((e) => e.site).filter((s): s is string => !!s)])];

    const { data: stm } = await db().from('mails').select('pdf_status').eq('category', 'Bank Statements');
    const statements = { total: stm?.length ?? 0, opened: (stm ?? []).filter((s) => s.pdf_status === 'opened').length };
    return NextResponse.json({ sites, months, employees, suggestions, statements });
  } catch (e) { return fail(e); }
}

function clean(b: Record<string, unknown>) {
  const name = String(b.name ?? '').trim().slice(0, 80);
  const bank_names = (Array.isArray(b.bank_names) ? b.bank_names : String(b.bank_names ?? '').split(','))
    .map((s) => String(s).trim().toUpperCase()).filter(Boolean).slice(0, 10);
  const salary = Number(b.monthly_salary);
  return {
    name, bank_names,
    site: String(b.site ?? '').trim().slice(0, 60) || null,
    monthly_salary: Number.isFinite(salary) && salary > 0 && salary < 1e8 ? salary : null,
    active: b.active === undefined ? true : !!b.active,
  };
}

export async function POST(req: NextRequest) {
  try {
    const row = clean(await req.json());
    if (!row.name) return fail('Name is required', 400);
    const { error } = await db().from('employees').insert(row);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const row = clean(body);
    if (!Number(body.id) || !row.name) return fail('id and name are required', 400);
    const { error } = await db().from('employees').update(row).eq('id', Number(body.id));
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = Number(req.nextUrl.searchParams.get('id'));
    if (!id) return fail('id required', 400);
    const { error } = await db().from('employees').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
