'use client';
import { useState } from 'react';
export default function Login() {
  const [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
    setBusy(false);
    if (r.ok) location.href = '/'; else setErr((await r.json()).error ?? 'Login failed');
  }
  return (
    <div className="login">
      <form onSubmit={submit}>
        <div className="brand" style={{ color: 'var(--ink)', margin: 0 }}>Vaishnav Electricals<small style={{ color: 'var(--muted)' }}>Finance Mail Desk</small></div>
        <label className="field">Password<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></label>
        {err && <div className="toast err">{err}</div>}
        <button className="btn primary" disabled={busy || !pw}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}
