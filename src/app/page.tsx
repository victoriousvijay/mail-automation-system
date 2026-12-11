'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sidebar } from '@/components/Sidebar';

interface Mail {
  message_id: string; thread_id: string; received_at: string; direction: string; counterparty: string; organisation: string;
  subject: string; category: string; txn_type: string; amount: number | null; details: string; attachment_details: string | null;
  pdf_status: string; issue_type: string | null; issue_severity: 'High' | 'Medium' | 'Low' | null; issue_note: string | null; sheet_synced: boolean;
}
const ISSUES = '__issues', ALL = '__all';
const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const gmailLink = (t: string) => `https://mail.google.com/mail/u/0/#all/${t}`;

export default function Dashboard() {
  const [mails, setMails] = useState<Mail[]>([]);
  const [google, setGoogle] = useState(true);
  const [view, setView] = useState<string>(ALL);
  const [q, setQ] = useState(''), [days, setDays] = useState(30);
  const [busy, setBusy] = useState<'' | 'fetch' | 'sync'>('');
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/mails?days=${days}`);
    const j = await r.json();
    if (!r.ok) return setMsg({ text: j.error, err: true });
    setMails(j.mails); setGoogle(j.googleConnected);
  }, [days]);
  useEffect(() => { load(); }, [load]);

  async function fetchMails() {
    setBusy('fetch'); setMsg({ text: 'Fetching mails from Gmail…' });
    let pageToken: string | undefined, tot = { inserted: 0, listed: 0, pdfOpened: 0, pdfLocked: 0 };
    try {
      for (let i = 0; i < 25; i++) {
        const r = await fetch('/api/fetch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pageToken }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        tot = { inserted: tot.inserted + j.inserted, listed: tot.listed + j.listed, pdfOpened: tot.pdfOpened + j.pdfOpened, pdfLocked: tot.pdfLocked + j.pdfLocked };
        setMsg({ text: `Checked ${tot.listed} mails · ${tot.inserted} new…` });
        if (!j.hasMore) break;
        pageToken = j.nextPageToken;
      }
      setMsg({ text: `Done: ${tot.inserted} new finance mails from ${tot.listed} checked. PDFs opened: ${tot.pdfOpened}${tot.pdfLocked ? `, still locked: ${tot.pdfLocked} (add the password in Settings)` : ''}.` });
      await load();
    } catch (e) { setMsg({ text: String((e as Error).message), err: true }); }
    setBusy('');
  }

  async function syncSheet() {
    setBusy('sync'); setMsg({ text: 'Updating Google Sheet…' });
    const r = await fetch('/api/sync', { method: 'POST' }); const j = await r.json();
    setBusy('');
    if (!r.ok) return setMsg({ text: j.error, err: true });
    setMsg({ text: `Google Sheet updated: ${j.appended} rows added to category tabs, ${j.issues} to Issues & Notices${j.alreadyInSheet ? `, ${j.alreadyInSheet} were already there` : ''}.` });
    load();
  }

  const cats = useMemo(() => {
    const m = new Map<string, number>(); mails.forEach((x) => m.set(x.category, (m.get(x.category) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [mails]);
  const issues = mails.filter((m) => m.issue_type);
  const shown = mails.filter((m) => (view === ALL || (view === ISSUES ? m.issue_type : m.category === view)) &&
    (!q || `${m.subject} ${m.organisation} ${m.counterparty} ${m.details}`.toLowerCase().includes(q.toLowerCase())));
  const credit = mails.filter((m) => m.txn_type === 'Credit' && m.amount).reduce((s, m) => s + (m.amount ?? 0), 0);
  const debit = mails.filter((m) => m.txn_type === 'Debit' && m.amount).reduce((s, m) => s + (m.amount ?? 0), 0);
  const pending = mails.filter((m) => !m.sheet_synced).length;
  const high = issues.filter((m) => m.issue_severity === 'High').length;

  const nav = [{ key: ALL, label: 'All mails', n: mails.length }, { key: ISSUES, label: '⚠ Issues & Notices', n: issues.length }, ...cats.map(([k, n]) => ({ key: k, label: k, n }))];

  return (
    <div className="shell">
      <Sidebar items={nav} active={view} onPick={setView} />
      <main className="main">
        <div className="top">
          <div><h1>Finance Mail Desk</h1><p>Gmail → sorted by category → Google Sheet. Last {days} days.</p></div>
          <div className="actions">
            <select className="btn" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[7, 30, 90, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}
            </select>
            <button className="btn primary" onClick={fetchMails} disabled={!!busy || !google}>{busy === 'fetch' ? 'Fetching…' : '⟳ Fetch current mails'}</button>
            <button className="btn" onClick={syncSheet} disabled={!!busy || !pending}>{busy === 'sync' ? 'Updating…' : `⇪ Update Google Sheet${pending ? ` (${pending})` : ''}`}</button>
          </div>
        </div>
        {!google && <div className="toast err">Google account not connected. Go to <a href="/settings">Settings</a> → Connect Google.</div>}
        {msg && <div className={`toast ${msg.err ? 'err' : ''}`}>{msg.text}</div>}

        <div className="cards">
          <div className="card"><div className="k">Mails</div><div className="v">{mails.length}</div><div className="s">{cats.length} categories</div></div>
          <div className="card"><div className="k">Credits</div><div className="v">{inr(credit)}</div><div className="s">from alerts & advices</div></div>
          <div className="card"><div className="k">Debits</div><div className="v">{inr(debit)}</div></div>
          <div className="card" style={{ cursor: 'pointer' }} onClick={() => setView(ISSUES)}><div className="k">Issues</div><div className="v" style={{ color: high ? 'var(--high)' : undefined }}>{issues.length}</div><div className="s">{high} high priority</div></div>
          <div className="card"><div className="k">Not in Sheet yet</div><div className="v">{pending}</div></div>
        </div>

        <section className="panel">
          <h2><span>{view === ALL ? 'All mails' : view === ISSUES ? 'Issues & Notices' : view}</span><span className="pill">{shown.length}</span></h2>
          <div className="toolbar"><input placeholder="Search subject, organisation, details…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="scroll">
            {shown.length === 0 ? <div className="empty">No mails here yet. Click “Fetch current mails”.</div> : (
              <table>
                <thead><tr><th>Date</th><th>Organisation</th><th>Subject</th><th>{view === ISSUES ? 'Issue' : 'Category / Type'}</th><th className="num">Amount</th><th>PDF</th><th>Sheet</th><th /></tr></thead>
                <tbody>
                  {shown.map((m) => (
                    <tr key={m.message_id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{when(m.received_at)}<div className="sub">{m.direction}</div></td>
                      <td>{m.organisation}<div className="sub">{m.counterparty}</div></td>
                      <td>{m.subject}<div className="sub">{view === ISSUES ? m.issue_note : (m.attachment_details ?? m.details)?.slice(0, 160)}</div></td>
                      <td>{view === ISSUES || m.issue_type
                        ? <><span className={`pill ${m.issue_severity}`}>{m.issue_severity}</span> <span className="sub">{m.issue_type}</span></>
                        : <><span className="pill">{m.category}</span><div className="sub">{m.txn_type}</div></>}</td>
                      <td className="num">{m.amount ? inr(m.amount) : '—'}</td>
                      <td>{m.pdf_status === 'opened' ? <span className="pill ok">opened</span> : m.pdf_status === 'locked_no_password' ? <span className="pill lock">locked</span> : <span className="sub">—</span>}</td>
                      <td>{m.sheet_synced ? <span className="pill ok">saved</span> : <span className="pill">pending</span>}</td>
                      <td><a href={gmailLink(m.thread_id)} target="_blank" rel="noreferrer">Open</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
