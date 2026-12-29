'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sidebar } from '@/components/Sidebar';

interface Mail {
  message_id: string; thread_id: string; received_at: string; direction: string; counterparty: string; organisation: string;
  subject: string; category: string; txn_type: string; amount: number | null; details: string; attachment_details: string | null;
  pdf_status: string; pdf_files: string | null; issue_type: string | null; issue_severity: 'High' | 'Medium' | 'Low' | null; issue_note: string | null; sheet_synced: boolean;
  ai_status: string | null; ai_summary: string | null; ai_action: string | null; ai_amount: number | null; ai_deadline: string | null; ai_deadline_quote: string | null; ai_sorted: boolean;
}
const ISSUES = '__issues', ALL = '__all', LOCKED = '__locked', OPENED = '__pdf_opened';
const isLocked = (m: { pdf_status: string }) => m.pdf_status === 'locked_no_password' || m.pdf_status === 'partial';
const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const daysLeft = (d: string) => Math.ceil((Date.parse(`${d}T23:59:59+05:30`) - Date.now()) / 86400_000) - 1;
const dueText = (d: string) => { const n = daysLeft(d); return n < 0 ? `${-n} days ago` : n === 0 ? 'today' : `${n} days left`; };
const gmailLink = (t: string) => `https://mail.google.com/mail/u/0/#all/${t}`;

export default function Dashboard() {
  const [mails, setMails] = useState<Mail[]>([]);
  const [google, setGoogle] = useState(true);
  const [ai, setAi] = useState(false);
  const [auto, setAuto] = useState<{ started_at: string; finished_at: string | null; inserted: number; synced: number; error: string | null } | null>(null);
  const [view, setView] = useState<string>(ALL);
  const [q, setQ] = useState(''), [days, setDays] = useState(30);
  const [busy, setBusy] = useState<'' | 'fetch' | 'sync' | 'retry' | 'ai'>('');
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/mails?days=${days}`);
    const j = await r.json();
    if (!r.ok) return setMsg({ text: j.error, err: true });
    setMails(j.mails); setGoogle(j.googleConnected); setAi(j.aiEnabled); setAuto(j.auto);
  }, [days]);
  useEffect(() => { load(); }, [load]);

  // Gmail allows only so many requests per minute. On a quota error, wait a minute and retry the same step.
  async function postStep(url: string, body: unknown, label: string) {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (r.ok) return j;
      if (!/quota|rate ?limit|too many requests|429/i.test(String(j.error)) || attempt >= 5) throw new Error(j.error);
      for (let s = 65; s > 0; s--) {
        setMsg({ text: `⏳ Gmail's per-minute limit reached. ${label} continues automatically in ${s}s (nothing is lost)…` });
        await new Promise((res) => setTimeout(res, 1000));
      }
    }
  }

  async function readNotices(): Promise<number> {
    let read = 0;
    for (let i = 0; i < 40; i++) {
      const j = await postStep('/api/ai', {}, 'AI reading');
      read += j.read;
      if (!j.tried || !j.remaining) break;
      setMsg({ text: `✨ AI is reading notices… ${read} done, ${j.remaining} left.` });
    }
    return read;
  }
  async function runAi() {
    setBusy('ai'); setMsg({ text: '✨ AI is reading notices…' });
    try { const n = await readNotices(); setMsg({ text: `✨ AI read ${n} notice(s). Check every deadline against the original mail.` }); }
    catch (e) { setMsg({ text: String((e as Error).message), err: true }); }
    await load(); setBusy('');
  }

  async function fetchMails() {
    setBusy('fetch'); setMsg({ text: 'Fetching mails from Gmail…' });
    let pageToken: string | undefined, tot = { inserted: 0, listed: 0, pdfOpened: 0, pdfLocked: 0 };
    const lockedFrom = new Set<string>();
    try {
      for (let i = 0; i < 60; i++) {
        const j = await postStep('/api/fetch', { pageToken, days }, 'Fetching');
        tot = { inserted: tot.inserted + j.inserted, listed: tot.listed + j.listed, pdfOpened: tot.pdfOpened + j.pdfOpened, pdfLocked: tot.pdfLocked + j.pdfLocked };
        (j.lockedSenders ?? []).forEach((x: string) => lockedFrom.add(x));
        setMsg({ text: `Checked ${tot.listed} mails · ${tot.inserted} new · PDFs opened ${tot.pdfOpened} · locked ${tot.pdfLocked}…` });
        if (!j.hasMore) break;
        pageToken = j.nextPageToken;
      }
      let aiNote = '';
      if (ai) {
        setMsg({ text: '✨ AI is reading new notices…' });
        try { const n = await readNotices(); if (n) aiNote = ` ✨ AI read ${n} notice(s).`; } catch (e) { aiNote = ` AI: ${(e as Error).message}`; }
      }
      setMsg({ text: `Done: ${tot.inserted} new finance mails from ${tot.listed} checked. PDFs opened: ${tot.pdfOpened}.` + (tot.pdfLocked ? ` 🔒 ${tot.pdfLocked} PDF still locked from: ${[...lockedFrom].join(', ')}. Add the password in Settings, then click “Re-check PDFs”.` : ' No locked PDFs.') + aiNote, err: tot.pdfLocked > 0 });
      await load();
    } catch (e) { setMsg({ text: String((e as Error).message), err: true }); }
    setBusy('');
  }

  async function retryLocked() {
    setBusy('retry'); setMsg({ text: 'Re-opening locked PDFs with saved passwords…' });
    let unlocked = 0, still = 0, remaining = 0; const from = new Set<string>();
    const runStart = new Date().toISOString();
    try {
      for (let i = 0; i < 50; i++) {
        const j = await postStep('/api/retry-pdfs', { runStart }, 'Re-check');
        unlocked += j.unlocked; still = j.stillLocked; remaining = j.remaining; j.lockedSenders.forEach((x: string) => from.add(x));
        setMsg({ text: `Unlocked ${unlocked} so far…` });
        if (!j.tried) break; // every locked / failed PDF has been re-checked once in this run
      }
      setMsg({ text: `🔓 Unlocked ${unlocked} mail(s).` + (remaining ? ` 🔒 ${remaining} still locked (from: ${[...from].join(', ')}). Check the password / sender in Settings.` : ' All PDFs are open now.'), err: remaining > 0 });
      load();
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
  const locked = mails.filter(isLocked);
  const recheck = mails.filter((m) => isLocked(m) || m.pdf_status === 'failed');
  const pdfOpened = mails.filter((m) => m.pdf_status === 'opened');
  const inView = (m: Mail) => view === ALL || (view === ISSUES ? !!m.issue_type : view === LOCKED ? isLocked(m) : view === OPENED ? m.pdf_status === 'opened' : m.category === view);
  const shown = mails.filter((m) => inView(m) &&
    (!q || `${m.subject} ${m.organisation} ${m.counterparty} ${m.details}`.toLowerCase().includes(q.toLowerCase())));
  const credit = mails.filter((m) => m.txn_type === 'Credit' && m.amount).reduce((s, m) => s + (m.amount ?? 0), 0);
  const debit = mails.filter((m) => m.txn_type === 'Debit' && m.amount).reduce((s, m) => s + (m.amount ?? 0), 0);
  const pending = mails.filter((m) => !m.sheet_synced).length;
  const unread = issues.filter((m) => !m.ai_status && m.direction === 'Received').length;
  const high = issues.filter((m) => m.issue_severity === 'High').length;

  const nav = [{ key: ALL, label: 'All mails', n: mails.length }, { key: ISSUES, label: '⚠ Issues & Notices', n: issues.length },
    { key: LOCKED, label: '🔒 Locked PDFs', n: locked.length }, { key: OPENED, label: '📄 PDF opened', n: pdfOpened.length }, ...cats.map(([k, n]) => ({ key: k, label: k, n }))];

  return (
    <div className="shell">
      <Sidebar items={nav} active={view} onPick={setView} />
      <main className="main">
        <div className="top">
          <div><h1>Finance Mail Desk</h1><p>Gmail → sorted by category → Google Sheet. Last {days} days.{auto && !auto.error && <> Last auto-run: {when(auto.started_at)}{auto.finished_at ? `, ${auto.inserted} new mails, ${auto.synced} Sheet rows.` : ' (not finished).'}</>}</p></div>
          <div className="actions">
            <select className="btn" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[7, 30, 90, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}
            </select>
            <button className="btn primary" onClick={fetchMails} disabled={!!busy || !google}>{busy === 'fetch' ? 'Fetching…' : '⟳ Fetch current mails'}</button>
            {recheck.length > 0 && <button className="btn" onClick={retryLocked} disabled={!!busy}>{busy === 'retry' ? 'Re-checking…' : `🔓 Re-check PDFs (${recheck.length})`}</button>}
            {ai && unread > 0 && <button className="btn" onClick={runAi} disabled={!!busy || !google}>{busy === 'ai' ? 'Reading…' : `✨ AI read notices (${unread})`}</button>}
            <a className="btn" href="/api/sheet" target="_blank" rel="noopener noreferrer">📊 Open Sheet ↗</a>
            <a className="btn" href="/logs">📜 Logs</a>
            <button className="btn" onClick={syncSheet} disabled={!!busy || !pending}>{busy === 'sync' ? 'Updating…' : `⇪ Update Google Sheet${pending ? ` (${pending})` : ''}`}</button>
          </div>
        </div>
        {!google && <div className="toast err">Google account not connected. Go to <a href="/settings">Settings</a> → Connect Google.</div>}
        {auto?.error && !msg && <div className="toast err">Auto-run on {when(auto.started_at)} had a problem. {auto.error}
          {/reconnect google/i.test(auto.error) && <> <a className="btn primary" style={{ marginLeft: 10 }} href="/api/google/connect">Reconnect Google</a></>}</div>}
        {msg && <div className={`toast ${msg.err ? 'err' : ''}`}>{msg.text}
          {msg.err && /reconnect google/i.test(msg.text) && <> <a className="btn primary" style={{ marginLeft: 10 }} href="/api/google/connect">Reconnect Google</a></>}</div>}

        <div className="cards">
          <div className="card"><div className="k">Mails</div><div className="v">{mails.length}</div><div className="s">{cats.length} categories</div></div>
          <div className="card"><div className="k">Credits</div><div className="v">{inr(credit)}</div><div className="s">from alerts & advices</div></div>
          <div className="card"><div className="k">Debits</div><div className="v">{inr(debit)}</div></div>
          <div className="card" style={{ cursor: 'pointer' }} onClick={() => setView(ISSUES)}><div className="k">Issues</div><div className="v" style={{ color: high ? 'var(--high)' : undefined }}>{issues.length}</div><div className="s">{high} high priority</div></div>
          <div className="card" style={{ cursor: 'pointer' }} onClick={() => setView(LOCKED)}><div className="k">Locked PDFs</div><div className="v" style={{ color: locked.length ? 'var(--high)' : undefined }}>{locked.length}</div><div className="s">{pdfOpened.length} opened</div></div>
          <div className="card"><div className="k">Not in Sheet yet</div><div className="v">{pending}</div></div>
        </div>

        <section className="panel">
          <h2><span>{view === ALL ? 'All mails' : view === ISSUES ? 'Issues & Notices' : view === LOCKED ? '🔒 Mails with locked PDFs' : view === OPENED ? '📄 Mails whose PDF was opened' : view}</span><span className="pill">{shown.length}</span></h2>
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
                      <td>{m.subject}<div className="sub">{view === ISSUES ? m.issue_note : (m.attachment_details ?? m.details)?.slice(0, 160)}</div>
                        {m.ai_summary && <div className="sub" style={{ marginTop: 6 }}><span className="pill">✨ AI</span> {m.ai_summary}{m.ai_amount ? ` Amount: ${inr(m.ai_amount)}.` : ''}{m.ai_action && <div><b>To do:</b> {m.ai_action}</div>}</div>}
                        {m.ai_deadline && <div style={{ marginTop: 4 }} title={`From the notice: “${m.ai_deadline_quote}”`}><span className={`pill ${daysLeft(m.ai_deadline) <= 7 ? 'High' : 'Medium'}`}>⏳ {new Date(m.ai_deadline).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })} · {dueText(m.ai_deadline)}</span> <span className="sub">verify in the mail</span></div>}</td>
                      <td>{view === ISSUES || m.issue_type
                        ? <><span className={`pill ${m.issue_severity}`}>{m.issue_severity}</span> <span className="sub">{m.issue_type}</span></>
                        : <><span className="pill">{m.category}</span><div className="sub">{m.txn_type}{m.ai_sorted && ' · ✨ sorted by AI'}</div></>}</td>
                      <td className="num">{m.amount ? inr(m.amount) : '—'}</td>
                      <td title={m.pdf_files ?? ''}>{m.pdf_status === 'opened' ? <span className="pill ok">🔓 opened</span>
                        : m.pdf_status === 'locked_no_password' ? <span className="pill lock">🔒 locked</span>
                        : m.pdf_status === 'partial' ? <span className="pill Medium">🔒 partly</span>
                        : m.pdf_status === 'failed' ? <span className="pill">unreadable</span>
                        : <span className="sub">no PDF</span>}
                        {m.pdf_files && <div className="sub" style={{ maxWidth: 200 }}>{m.pdf_files}</div>}
                        {isLocked(m) && <div className="sub">from {m.counterparty}</div>}</td>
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
