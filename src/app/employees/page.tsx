'use client';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Sidebar } from '@/components/Sidebar';

interface Txn { account: string; txn_date: string; narration: string; payee: string; debit: number }
interface Emp {
  id: number; name: string; site: string | null; bank_names: string[]; monthly_salary: number | null; active: boolean;
  byMonth: Record<string, { paid: number; count: number }>; total: number; lastPaid: string | null; txns: Txn[];
}
interface Sug { payee: string; total: number; count: number; sample: string; months: number }
interface Form { id?: number; name: string; site: string; bank_names: string; monthly_salary: string }

const inr = (n: number) => (n ? `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : '—');
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
const UNASSIGNED = '__none', ALL = '__all';
const empty: Form = { name: '', site: '', bank_names: '', monthly_salary: '' };

export default function Employees() {
  const [sites, setSites] = useState<string[]>([]);
  const [months, setMonths] = useState<string[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [sugs, setSugs] = useState<Sug[]>([]);
  const [st, setSt] = useState({ total: 0, opened: 0 });
  const [tab, setTab] = useState(ALL);
  const [form, setForm] = useState<Form>(empty);
  const [editing, setEditing] = useState<Form | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [newSite, setNewSite] = useState('');
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [q, setQ] = useState('');

  async function load() {
    const r = await fetch('/api/employees'); const j = await r.json();
    if (!r.ok) return setMsg({ text: j.error, err: true });
    setSites(j.sites); setMonths(j.months); setEmps(j.employees); setSugs(j.suggestions); setSt(j.statements);
  }
  useEffect(() => { load(); }, []);

  async function saveSites(list: string[]) {
    const r = await fetch('/api/employees/sites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sites: list }) });
    const j = await r.json(); if (r.ok) setSites(j.sites);
  }
  const payload = (f: Form) => ({ ...f, bank_names: f.bank_names.split(','), monthly_salary: f.monthly_salary ? Number(f.monthly_salary) : null });
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch('/api/employees', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload(form)) });
    const j = await r.json(); if (!r.ok) return setMsg({ text: j.error, err: true });
    setMsg({ text: `Added ${form.name}.` }); setForm({ ...empty, site: form.site }); load();
  }
  async function saveEdit() {
    if (!editing) return;
    const r = await fetch('/api/employees', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload(editing)) });
    const j = await r.json(); if (!r.ok) return setMsg({ text: j.error, err: true });
    setEditing(null); load();
  }
  async function remove(e: Emp) {
    if (!confirm(`Remove ${e.name} from the employee list? (Bank data is not touched.)`)) return;
    await fetch(`/api/employees?id=${e.id}`, { method: 'DELETE' }); load();
  }
  function fromSuggestion(s: Sug) {
    const nice = s.payee.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    setForm({ name: nice, site: tab !== ALL && tab !== UNASSIGNED ? tab : form.site, bank_names: s.payee, monthly_salary: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const shown = useMemo(() => emps.filter((e) => (tab === ALL || (tab === UNASSIGNED ? !e.site : e.site === tab))
    && (!q || `${e.name} ${e.bank_names.join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [emps, tab, q]);
  const monthTotal = (list: Emp[], m: string) => list.reduce((s, e) => s + (e.byMonth[m]?.paid ?? 0), 0);
  const count = (s: string) => emps.filter((e) => (s === UNASSIGNED ? !e.site : e.site === s)).length;

  return (
    <div className="shell">
      <Sidebar />
      <main className="main">
        <div className="top">
          <div><h1>Employees</h1><p>Each employee, their site, and the salary that went to them every month (from opened bank statements).</p></div>
          <div className="actions"><button className="btn" onClick={load}>↻ Refresh</button></div>
        </div>
        {msg && <div className={`toast ${msg.err ? 'err' : ''}`}>{msg.text}</div>}
        {st.opened < st.total && (
          <div className="toast err">🔒 {st.total - st.opened} of {st.total} bank statements are still locked, so those months are missing.
            Fix the password in <a href="/settings">Settings</a>, then press “Re-check PDFs” on the dashboard.</div>
        )}

        <section className="panel">
          <h2>Sites</h2>
          <div className="toolbar" style={{ flexWrap: 'wrap' }}>
            {sites.map((s) => (
              <span key={s} className="pill" style={{ fontSize: 13 }}>{s} ({count(s)})
                <button className="btn" style={{ padding: '0 6px', marginLeft: 6 }} title="Remove site" onClick={() => saveSites(sites.filter((x) => x !== s))}>×</button></span>
            ))}
            <input style={{ maxWidth: 260 }} placeholder="Add a site, e.g. HPCL Nalaghar" value={newSite} onChange={(e) => setNewSite(e.target.value)} />
            <button className="btn" disabled={!newSite.trim()} onClick={() => { saveSites([...sites, newSite.trim()]); setNewSite(''); }}>+ Add site</button>
          </div>
        </section>

        <section className="panel">
          <h2>Add employee</h2>
          <form onSubmit={add} className="toolbar" style={{ flexWrap: 'wrap' }}>
            <input style={{ minWidth: 180 }} placeholder="Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <select className="btn" value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })}>
              <option value="">— Site —</option>{sites.map((s) => <option key={s}>{s}</option>)}
            </select>
            <input style={{ minWidth: 240 }} placeholder="Name as in bank statement (comma separated), e.g. RAMESH K" value={form.bank_names} onChange={(e) => setForm({ ...form, bank_names: e.target.value })} />
            <input style={{ maxWidth: 150 }} type="number" placeholder="Monthly salary (opt.)" value={form.monthly_salary} onChange={(e) => setForm({ ...form, monthly_salary: e.target.value })} />
            <button className="btn primary" disabled={!form.name.trim()}>+ Add</button>
          </form>
        </section>

        <section className="panel">
          <h2>Salary per employee, per month</h2>
          <div className="toolbar" style={{ flexWrap: 'wrap' }}>
            {[ALL, ...sites, UNASSIGNED].map((s) => (
              <button key={s} className={`btn ${tab === s ? 'primary' : ''}`} onClick={() => setTab(s)}>
                {s === ALL ? `All (${emps.length})` : s === UNASSIGNED ? `No site (${count(UNASSIGNED)})` : `${s} (${count(s)})`}
              </button>
            ))}
            <input placeholder="Search employee…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {!shown.length ? <div className="empty">No employees here yet. Add one above, or pick from “Names found in bank statements” below.</div> : (
            <div className="scroll" style={{ maxHeight: '70vh' }}>
              <table>
                <thead><tr><th>Employee</th><th>Site</th>{months.map((m) => <th key={m} className="num">{monthName(m)}</th>)}<th className="num">Total</th><th>Last paid</th><th></th></tr></thead>
                <tbody>
                  {shown.map((e) => editing?.id === e.id ? (
                    <tr key={e.id}>
                      <td><input value={editing.name} onChange={(x) => setEditing({ ...editing, name: x.target.value })} />
                        <input style={{ marginTop: 4 }} placeholder="Bank names, comma separated" value={editing.bank_names} onChange={(x) => setEditing({ ...editing, bank_names: x.target.value })} />
                        <input style={{ marginTop: 4 }} type="number" placeholder="Monthly salary" value={editing.monthly_salary} onChange={(x) => setEditing({ ...editing, monthly_salary: x.target.value })} /></td>
                      <td><select className="btn" value={editing.site} onChange={(x) => setEditing({ ...editing, site: x.target.value })}><option value="">— none —</option>{sites.map((s) => <option key={s}>{s}</option>)}</select></td>
                      <td colSpan={months.length + 2}></td>
                      <td style={{ whiteSpace: 'nowrap' }}><button className="btn primary" onClick={saveEdit}>Save</button> <button className="btn" onClick={() => setEditing(null)}>Cancel</button></td>
                    </tr>
                  ) : (
                    <Fragment key={e.id}>
                      <tr>
                        <td><b>{e.name}</b>{e.bank_names.length > 0 && <div className="sub">bank: {e.bank_names.join(', ')}</div>}
                          {e.monthly_salary && <div className="sub">salary {inr(Number(e.monthly_salary))}/month</div>}</td>
                        <td>{e.site ?? <span className="sub">—</span>}</td>
                        {months.map((m) => {
                          const v = e.byMonth[m]?.paid ?? 0, short = e.monthly_salary && v > 0 && v < Number(e.monthly_salary);
                          return <td key={m} className="num" style={short ? { color: 'var(--med)' } : undefined} title={short ? 'Less than the monthly salary' : ''}>{inr(v)}</td>;
                        })}
                        <td className="num"><b>{inr(e.total)}</b></td>
                        <td className="sub">{e.lastPaid ? new Date(e.lastPaid).toLocaleDateString('en-IN') : '—'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {e.txns.length > 0 && <button className="btn" onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? 'Hide' : `Payments (${e.txns.length})`}</button>}{' '}
                          <button className="btn" onClick={() => setEditing({ id: e.id, name: e.name, site: e.site ?? '', bank_names: e.bank_names.join(', '), monthly_salary: e.monthly_salary ? String(e.monthly_salary) : '' })}>✏️</button>{' '}
                          <button className="btn" onClick={() => remove(e)}>🗑</button>
                        </td>
                      </tr>
                      {open === e.id && e.txns.map((t, i) => (
                        <tr key={`${e.id}-${i}`}>
                          <td className="sub">{new Date(t.txn_date).toLocaleDateString('en-IN')}</td><td className="sub">{t.account}</td>
                          <td colSpan={months.length} className="sub">{t.narration}</td><td className="num">{inr(Number(t.debit))}</td><td colSpan={2}></td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                  <tr><td colSpan={2}><b>Total {tab === ALL ? 'all sites' : tab === UNASSIGNED ? 'no site' : tab}</b></td>
                    {months.map((m) => <td key={m} className="num"><b>{inr(monthTotal(shown, m))}</b></td>)}
                    <td className="num"><b>{inr(shown.reduce((s, e) => s + e.total, 0))}</b></td><td colSpan={2}></td></tr>
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <h2>Names found in bank statements, not yet an employee <span className="pill" style={{ float: 'right' }}>{sugs.length}</span></h2>
          {!sugs.length ? <div className="empty">Nothing here yet. Names appear once a bank statement PDF is opened.</div> : (
            <div className="scroll">
              <table>
                <thead><tr><th>Name in statement</th><th className="num">Months paid</th><th className="num">Payments</th><th className="num">Total paid</th><th>Example</th><th></th></tr></thead>
                <tbody>{sugs.map((s) => (
                  <tr key={s.payee}><td>{s.payee}</td><td className="num">{s.months}</td><td className="num">{s.count}</td><td className="num">{inr(s.total)}</td>
                    <td className="sub" style={{ maxWidth: 420 }}>{s.sample}</td>
                    <td><button className="btn" onClick={() => fromSuggestion(s)}>+ Employee</button></td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
