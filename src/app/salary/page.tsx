'use client';
import { useEffect, useMemo, useState } from 'react';
import { Sidebar } from '@/components/Sidebar';

interface Payee { payee: string; byMonth: Record<string, number>; total: number; count: number; accounts: string[]; samples: string[]; keyword: boolean; staff: boolean }
const inr = (n: number) => (n ? `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : '—');
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

export default function Salary() {
  const [months, setMonths] = useState<string[]>([]);
  const [payees, setPayees] = useState<Payee[]>([]);
  const [st, setSt] = useState({ total: 0, opened: 0 });
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  async function load() {
    const r = await fetch('/api/salary'); const j = await r.json();
    if (!r.ok) return setErr(j.error);
    setErr(''); setMonths(j.months); setPayees(j.payees); setSt(j.statements);
  }
  useEffect(() => { load(); }, []);
  async function toggle(p: Payee) {
    setPayees((list) => list.map((x) => (x.payee === p.payee ? { ...x, staff: !p.staff } : x)));
    await fetch('/api/salary', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payee: p.payee, isStaff: !p.staff }) });
  }
  const staff = payees.filter((p) => p.staff);
  const monthTotal = (m: string) => staff.reduce((s, p) => s + (p.byMonth[m] ?? 0), 0);
  const shown = useMemo(() => payees.filter((p) => !q || `${p.payee} ${p.samples.join(' ')}`.toLowerCase().includes(q.toLowerCase())), [payees, q]);

  return (
    <div className="shell">
      <Sidebar />
      <main className="main">
        <div className="top">
          <div><h1>Salary &amp; staff payments</h1><p>Read from your opened bank statements. Tick who is staff; their payments are totalled per month.</p></div>
          <div className="actions"><button className="btn" onClick={load}>↻ Refresh</button></div>
        </div>
        {err && <div className="toast err">{err}</div>}
        {st.opened < st.total && (
          <div className="toast err">🔒 {st.total - st.opened} of {st.total} bank statements are still locked, so their payments are missing here.
            Add the statement password in <a href="/settings">Settings</a>, then press “Re-check PDFs” on the dashboard.</div>
        )}

        <section className="panel">
          <h2>Salary by staff, per month <span className="pill" style={{ float: 'right' }}>{staff.length} staff</span></h2>
          {!staff.length ? <div className="empty">No staff ticked yet. Tick “Staff” next to a name in the list below.</div> : (
            <div className="scroll">
              <table>
                <thead><tr><th>Staff (payee in bank statement)</th>{months.map((m) => <th key={m} className="num">{monthName(m)}</th>)}<th className="num">Total</th></tr></thead>
                <tbody>
                  {staff.map((p) => (
                    <tr key={p.payee}><td>{p.payee}<div className="sub">{p.accounts.join(', ')}</div></td>
                      {months.map((m) => <td key={m} className="num">{inr(p.byMonth[m] ?? 0)}</td>)}<td className="num"><b>{inr(p.total)}</b></td></tr>
                  ))}
                  <tr><td><b>Total salary</b></td>{months.map((m) => <td key={m} className="num"><b>{inr(monthTotal(m))}</b></td>)}
                    <td className="num"><b>{inr(staff.reduce((s, p) => s + p.total, 0))}</b></td></tr>
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <h2>All money paid out, by payee <span className="pill" style={{ float: 'right' }}>{payees.length}</span></h2>
          <div className="toolbar"><input placeholder="Search name or narration…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {!payees.length ? <div className="empty">No statement transactions yet. They appear once a bank statement PDF is opened.</div> : (
            <div className="scroll">
              <table>
                <thead><tr><th>Staff?</th><th>Payee</th><th className="num">Payments</th><th className="num">Total paid</th><th>Example narration</th></tr></thead>
                <tbody>{shown.map((p) => (
                  <tr key={p.payee}>
                    <td><label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={p.staff} onChange={() => toggle(p)} />Staff</label>
                      {p.keyword && <div className="sub">says “salary/wages”</div>}</td>
                    <td>{p.payee}<div className="sub">{p.accounts.join(', ')}</div></td>
                    <td className="num">{p.count}</td><td className="num">{inr(p.total)}</td>
                    <td><div className="sub" style={{ maxWidth: 480 }}>{p.samples.map((s, i) => <div key={i}>{s}</div>)}</div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
