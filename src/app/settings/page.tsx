'use client';
import { useEffect, useState } from 'react';
import { Sidebar } from '@/components/Sidebar';

// Senders that send password-protected PDFs, taken from the company mailbox.
const PRESETS = [
  { label: 'HPCL payment advice (HDFC corporate netbanking)', sender_match: 'corporatenetbanking.automailer@hdfcbank' },
  { label: 'HPCL / IOCL payment advice (HDFC eNet advice)', sender_match: 'enetadvicemailing@hdfcbank' },
  { label: 'IOCL payment advice', sender_match: 'indianoil.in' },
  { label: 'Axis Bank statement', sender_match: 'statements@axis' },
  { label: 'AU Bank statement', sender_match: 'estatements@aubank.in' },
  { label: 'ICICI account statement', sender_match: 'estatement@icici' },
  { label: 'ICICI corporate statement', sender_match: 'stmnts@icici' },
  { label: 'ICICI credit card statement', sender_match: 'credit_cards@icici' },
];

interface Pw { id: number; label: string; sender_match: string; created_at: string; pw_length: number | null }
export default function Settings() {
  const [list, setList] = useState<Pw[]>([]);
  const [form, setForm] = useState({ label: '', sender_match: '', password: '' });
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [google, setGoogle] = useState<boolean | null>(null);
  const [show, setShow] = useState(false);
  const [edit, setEdit] = useState<{ id: number; label: string; sender_match: string; password: string } | null>(null);
  const [showEdit, setShowEdit] = useState(false);

  async function load() {
    const r = await fetch('/api/passwords'); const j = await r.json();
    if (r.ok) setList(j.passwords); else setMsg({ text: j.error, err: true });
    const m = await fetch('/api/mails?days=1'); if (m.ok) setGoogle((await m.json()).googleConnected);
  }
  useEffect(() => {
    load();
    const g = new URLSearchParams(location.search).get('google');
    if (g === 'connected') setMsg({ text: 'Google account connected.' });
    else if (g) setMsg({ text: 'Google connection failed. Try again (allow all permissions).', err: true });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch('/api/passwords', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    const j = await r.json();
    if (!r.ok) return setMsg({ text: j.error, err: true });
    setForm({ label: '', sender_match: '', password: '' }); setMsg({ text: 'Saved (encrypted). PDFs from this sender will now open automatically.' }); load();
  }
  async function saveEdit() {
    if (!edit) return;
    const r = await fetch('/api/passwords', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(edit) });
    const j = await r.json();
    if (!r.ok) return setMsg({ text: j.error, err: true });
    setMsg({ text: edit.password ? 'Updated, with the new password.' : 'Updated. Password kept as before.' });
    setEdit(null); setShowEdit(false); load();
  }
  async function remove(id: number) {
    if (!confirm('Delete this saved password?')) return;
    await fetch(`/api/passwords?id=${id}`, { method: 'DELETE' }); load();
  }

  return (
    <div className="shell">
      <Sidebar />
      <main className="main">
        <div className="top"><div><h1>Settings</h1><p>Google connection and PDF passwords.</p></div></div>
        {msg && <div className={`toast ${msg.err ? 'err' : ''}`}>{msg.text}</div>}
        <div className="grid2">
          <section className="panel">
            <h2>Google account</h2>
            <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>Status: {google === null ? '…' : google ? <span className="pill ok">connected</span> : <span className="pill lock">not connected</span>}</div>
              <div className="sub">Read-only Gmail access + edit access to the Google Sheet. The token is stored encrypted.</div>
              <a className="btn primary" style={{ alignSelf: 'flex-start' }} href="/api/google/connect">{google ? 'Reconnect Google' : 'Connect Google'}</a>
            </div>
          </section>
          <section className="panel">
            <h2>Add PDF password</h2>
            <form onSubmit={save} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">Quick fill (senders found in your mails)
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {PRESETS.map((p) => (
                    <button type="button" key={p.label} className="pill" style={{ border: 0, cursor: 'pointer', fontSize: 12 }}
                      onClick={() => setForm({ ...form, label: p.label, sender_match: p.sender_match })}>{p.label}</button>
                  ))}
                </div>
              </div>
              <label className="field">Label<input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="HPCL payment advice (HDFC)" /></label>
              <label className="field">Sender contains<input value={form.sender_match} onChange={(e) => setForm({ ...form, sender_match: e.target.value })} placeholder="hdfcbank.net" /></label>
              <label className="field">PDF password
                <div style={{ display: 'flex', gap: 6 }}>
                  <input style={{ flex: 1 }} type={show ? 'text' : 'password'} autoComplete="new-password" name="pdf-file-password" data-lpignore="true" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                  <button type="button" className="btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? '🙈 Hide' : '👁 Show'}</button>
                </div>
              </label>
              <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={!form.label || !form.sender_match || !form.password}>Save password</button>
              <div className="sub">Stored AES-256 encrypted. It is never shown again; to change it, delete and add again.</div>
            </form>
          </section>
        </div>
        <section className="panel">
          <h2>Saved PDF passwords <span className="pill">{list.length}</span></h2>
          {list.length === 0 ? <div className="empty">None yet.</div> : (
            <table><thead><tr><th>Label</th><th>Sender contains</th><th>Added</th><th /></tr></thead>
              <tbody>{list.map((p) => edit?.id === p.id ? (
                <tr key={p.id}>
                  <td><input value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} style={{ width: '100%' }} /></td>
                  <td><input value={edit.sender_match} onChange={(e) => setEdit({ ...edit, sender_match: e.target.value })} style={{ width: '100%' }} />
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <input style={{ flex: 1 }} type={showEdit ? 'text' : 'password'} autoComplete="new-password" name="pdf-file-password" data-lpignore="true" placeholder="New password (leave empty to keep the old one)" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
                      {edit.password && <span className="sub" style={{ alignSelf: 'center' }}>{edit.password.length} chars</span>}
                      <button type="button" className="btn" onClick={() => setShowEdit(!showEdit)}>{showEdit ? '🙈 Hide' : '👁 Show'}</button>
                    </div></td>
                  <td>{new Date(p.created_at).toLocaleDateString('en-IN')}</td>
                  <td style={{ whiteSpace: 'nowrap' }}><button className="btn primary" onClick={saveEdit} disabled={!edit.label || !edit.sender_match}>Save</button> <button className="btn" onClick={() => { setEdit(null); setShowEdit(false); }}>Cancel</button></td>
                </tr>
              ) : (
                <tr key={p.id}><td>{p.label}</td><td>{p.sender_match}<div className="sub">Password: {p.pw_length ?? '?'} characters</div></td><td>{new Date(p.created_at).toLocaleDateString('en-IN')}</td>
                  <td style={{ whiteSpace: 'nowrap' }}><button className="btn" onClick={() => { setEdit({ id: p.id, label: p.label, sender_match: p.sender_match, password: '' }); setShowEdit(false); }}>✏️ Edit</button> <button className="btn" onClick={() => remove(p.id)}>Delete</button></td></tr>
              ))}</tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}
