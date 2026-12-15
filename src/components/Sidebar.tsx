import Link from 'next/link';
export function Sidebar({ items, active, onPick }: { items?: { key: string; label: string; n: number }[]; active?: string; onPick?: (k: string) => void }) {
  return (
    <aside className="side">
      <div className="brand">Vaishnav Electricals<small>Finance Mail Desk</small></div>
      <Link className="nav" href="/">Dashboard</Link>
      {items?.map((i) => (
        <button key={i.key} className={`nav ${active === i.key ? 'on' : ''}`} onClick={() => onPick?.(i.key)}>
          <span>{i.label}</span><span className="n">{i.n}</span>
        </button>
      ))}
      <div style={{ flex: 1 }} />
      <a className="nav" href="/api/sheet" target="_blank" rel="noopener noreferrer">📊 Open Google Sheet ↗</a>
      <Link className="nav" href="/employees">👷 Employees</Link>
      <Link className="nav" href="/salary">💰 Salary &amp; staff</Link>
      <Link className="nav" href="/logs">📜 Activity log</Link>
      <Link className="nav" href="/settings">Settings</Link>
      <button className="nav" onClick={async () => { await fetch('/api/logout', { method: 'POST' }); location.href = '/login'; }}>Sign out</button>
    </aside>
  );
}
