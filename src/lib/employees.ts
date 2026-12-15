// Match bank-statement payments to employees.
// An employee matches a transaction when every word of one of their names
// (their own name or a "bank name" alias like "RAMESH K") appears in the narration or payee.
export interface Emp { id: number; name: string; site: string | null; bank_names: string[]; monthly_salary: number | null; active: boolean }
export interface StTxn { account: string; txn_date: string; narration: string; payee: string; debit: number; credit: number }

const words = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length >= 2);

export function namesOf(e: Pick<Emp, 'name' | 'bank_names'>): string[][] {
  return [e.name, ...(e.bank_names ?? [])].map(words).filter((w) => w.length);
}

export function matches(e: Pick<Emp, 'name' | 'bank_names'>, t: Pick<StTxn, 'narration' | 'payee'>): boolean {
  const hay = ` ${words(`${t.narration} ${t.payee}`).join(' ')} `;
  return namesOf(e).some((ws) => ws.every((w) => hay.includes(` ${w} `)));
}

// The most specific match wins, so "RAMESH KUMAR" beats "RAMESH" when both are employees.
export function ownerOf(emps: Emp[], t: StTxn): Emp | null {
  let best: Emp | null = null, score = 0;
  for (const e of emps) {
    if (!matches(e, t)) continue;
    const s = Math.max(...namesOf(e).filter((ws) => matches({ name: ws.join(' '), bank_names: [] }, t)).map((ws) => ws.join(' ').length));
    if (s > score) { best = e; score = s; }
  }
  return best;
}
