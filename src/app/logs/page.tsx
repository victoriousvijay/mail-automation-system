'use client';
import { Fragment, useEffect, useState } from 'react';
import { Sidebar } from '@/components/Sidebar';

interface PdfLog { date: string; from: string; subject: string; status: string; files: string | null }
interface Log {
  id: number; kind: 'fetch' | 'sheet' | 'pdf' | 'ai' | 'auto'; started_at: string; finished_at: string | null;
  fetched: number; inserted: number; synced: number; error: string | null;
  details: { days?: number | null; skipped?: number; pdfOpened?: number; pdfLocked?: number; lockedSenders?: string[]; pdfs?: PdfLog[];
    appended?: number; issues?: number; alreadyInSheet?: number; tried?: number; unlocked?: number; stillLocked?: number; remaining?: number;
    aiSorted?: number; aiError?: string; aiRead?: number; read?: number } | null;
}

const KIND: Record<Log['kind'], string> = { fetch: '📥 Mail fetch', sheet: '📊 Sheet update', pdf: '🔓 PDF re-check', ai: '✨ AI notice reading', auto: '⏰ Daily auto-run' };
const when = (s: string) => new Date(s).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const secs = (l: Log) => (l.finished_at ? `${Math.max(0, Math.round((+new Date(l.finished_at) - +new Date(l.started_at)) / 1000))}s` : '');

function summary(l: Log): string {
  const d = l.details ?? {};
  if (l.error) return l.error;
  if (!l.finished_at) return 'Running… (or stopped before finishing)';
  if (l.kind === 'fetch') return `Checked ${l.fetched} mails${d.days ? ` (last ${d.days} days)` : ''} · ${l.inserted} new · PDFs opened ${d.pdfOpened ?? 0} · locked ${d.pdfLocked ?? 0}`
    + (d.lockedSenders?.length ? ` (from ${d.lockedSenders.join(', ')})` : '') + (d.aiSorted ? ` · ${d.aiSorted} sorted by AI` : '') + (d.aiError ? ` · AI: ${d.aiError}` : '');
  if (l.kind === 'ai') return `AI read ${d.read ?? 0} of ${d.tried ?? 0} notices · ${d.remaining ?? 0} left`;
  if (l.kind === 'auto') return `Checked ${l.fetched} mails · ${l.inserted} new · PDFs opened ${d.pdfOpened ?? 0} · locked ${d.pdfLocked ?? 0} · ${d.aiSorted ?? 0} sorted by AI · ${d.aiRead ?? 0} notices read by AI · ${d.appended ?? 0} rows added to Sheet`;
  if (l.kind === 'sheet') return `${d.appended ?? l.synced} rows added to category tabs · ${d.issues ?? 0} to Issues & Notices · ${d.alreadyInSheet ?? 0} were already in the Sheet (skipped, nothing overwritten)`;
  return `Re-checked ${d.tried ?? l.fetched} mails · unlocked ${d.unlocked ?? l.inserted} · still locked ${d.stillLocked ?? 0}`
    + (d.lockedSenders?.length ? ` (from ${d.lockedSenders.join(', ')})` : '');
}
const statusPill = (s: string) => s === 'opened' ? <span className="pill ok">🔓 opened</span>
  : s === 'locked_no_password' ? <span className="pill lock">🔒 locked</span>
  : s === 'partial' ? <span className="pill Medium">🔒 partly</span> : <span className="pill">{s === 'failed' ? 'unreadable' : s}</span>;

export default function Logs() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [kind, setKind] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [err, setErr] = useState('');
  async function load() {
    const r = await fetch(`/api/logs${kind ? `?kind=${kind}` : ''}`); const j = await r.json();
    if (!r.ok) return setErr(j.error);
    setErr(''); setLogs(j.logs);
  }
  useEffect(() => { load(); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="shell">
      <Sidebar />
      <main className="main">
        <div className="top">
          <div><h1>Activity log</h1><p>Every mail fetch, Google Sheet update and PDF unlock attempt, newest first.</p></div>
          <div className="actions">
            <select className="btn" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">All activity</option><option value="fetch">Mail fetch</option><option value="pdf">PDF re-check</option><option value="sheet">Sheet update</option><option value="ai">AI notice reading</option><option value="auto">Daily auto-run</option>
            </select>
            <button className="btn" onClick={load}>↻ Refresh</button>
            <a className="btn" href="/api/sheet" target="_blank" rel="noopener noreferrer">📊 Open Google Sheet ↗</a>
          </div>
        </div>
        {err && <div className="toast err">{err}</div>}
        <section className="panel">
          <h2>Runs <span className="pill" style={{ float: 'right' }}>{logs.length}</span></h2>
          {!logs.length ? <div className="empty">No activity yet.</div> : (
            <div className="scroll" style={{ maxHeight: '75vh' }}>
              <table>
                <thead><tr><th>Time</th><th>Activity</th><th>Result</th><th>Took</th><th></th></tr></thead>
                <tbody>{logs.map((l) => {
                  const pdfs = l.details?.pdfs ?? [];
                  return (
                    <Fragment key={l.id}>
                      <tr>
                        <td style={{ whiteSpace: 'nowrap' }}>{when(l.started_at)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{KIND[l.kind] ?? l.kind}</td>
                        <td>{l.error ? <span className="pill lock">error</span> : l.finished_at ? <span className="pill ok">done</span> : <span className="pill Medium">running</span>}
                          <div className="sub" style={{ maxWidth: 700 }}>{summary(l)}</div></td>
                        <td>{secs(l)}</td>
                        <td>{pdfs.length > 0 && <button className="btn" onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? 'Hide' : `PDFs (${pdfs.length})`}</button>}</td>
                      </tr>
                      {open === l.id && pdfs.map((p, i) => (
                        <tr key={`${l.id}-${i}`} style={{ background: 'var(--bg, #f6f7f9)' }}>
                          <td className="sub">{new Date(p.date).toLocaleDateString('en-IN')}</td>
                          <td>{statusPill(p.status)}</td>
                          <td><div>{p.subject}</div><div className="sub">from {p.from}</div>{p.files && <div className="sub">{p.files}</div>}</td>
                          <td colSpan={2}></td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}</tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
