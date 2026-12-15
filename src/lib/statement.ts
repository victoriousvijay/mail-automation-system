// Bank statement parser: turns the printed lines of a statement PDF into transactions.
// Works across banks by using the running balance: balance going down = money out (debit).
import { maskNumbers } from './classify.ts';

export interface Txn { date: string; narration: string; payee: string; debit: number; credit: number; balance: number | null; salary: boolean }

const MONTHS: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
const DATE_RE = /^(\d{1,2})[-/. ]((?:\d{1,2})|(?:[A-Za-z]{3}))[-/. ](\d{2,4})\b/;
const MONEY_RE = /(?<![\w.])(\d{1,3}(?:,\d{2,3})*|\d+)\.\d{2}(?:\s*(?:Cr|Dr|CR|DR)\b)?(?![\d])/g;
const STOP_RE = /^(page \d|statement summary|closing balance|total|legends|this is a (system|computer)|\*+ ?end of statement|opening balance)/i;

export function parseDate(s: string): string | null {
  const m = s.match(DATE_RE);
  if (!m) return null;
  const d = m[1].padStart(2, '0');
  const mon = /\d/.test(m[2]) ? m[2].padStart(2, '0') : MONTHS[m[2].toLowerCase()];
  if (!mon || Number(mon) > 12 || Number(d) > 31) return null;
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${y}-${mon}-${d}`;
}

const money = (tok: string) => {
  const n = Number(tok.replace(/\s*(cr|dr)$/i, '').replace(/,/g, ''));
  return /dr$/i.test(tok.trim()) ? -n : n;
};

// Words that are never a person's / firm's name in a bank narration
const NOISE = new Set(('UPI NEFT IMPS RTGS MMT BIL ONL INF INFT TRF TRANSFER TO FROM BY CR DR P2A P2M IB FT CMS NACH ACH ECS ' +
  'MOB MOBILE NET NETBANKING BANKING PAYMENT PAYMENTS PAY SENT RECEIVED REF REFNO TXN CHQ CLG CASH ATM POS VPS IPS ' +
  'ICICI HDFC SBI SBIN AXIS UTIB AUBL KKBK YESB PUNB BARB CNRB UBIN IDIB IDFB INDB FDRL BANK LTD LIMITED OK OKAXIS OKHDFCBANK ' +
  'OKICICI OKSBI YBL YESBANK PAYTM YAPL IBL AXL APL RTGSO NEFTO INWARD OUTWARD SAL SALARY WAGES ADVANCE').split(' '));

// Best guess at who received / sent the money, from the narration.
export function payeeOf(narration: string): string {
  const tokens = narration.toUpperCase().split(/[\/\-:|*@]+|\s{2,}/).map((t) => t.trim()).filter(Boolean);
  for (const t of tokens) {
    const words = t.split(/\s+/).filter((w) => /^[A-Z.&']{2,}$/.test(w) && !NOISE.has(w.replace(/\./g, '')));
    if (!words.length) continue;
    if (/\d/.test(t.replace(/\s+/g, '')) && words.join('').length < 4) continue; // reference numbers / IFSC
    if (/^[A-Z]{4}0[A-Z0-9]{6}$/.test(t)) continue; // IFSC code
    const name = words.join(' ').replace(/\s+/g, ' ').trim();
    if (name.replace(/[^A-Z]/g, '').length >= 3) return name.slice(0, 40);
  }
  return 'UNKNOWN';
}

export const SALARY_RE = /\b(salary|sal|wages?|stipend|payroll|labour|labor|bonus)\b/i;

export function parseStatement(lines: string[]): Txn[] {
  // 1. group lines into records that start with a date
  const records: string[] = [];
  let opening: number | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const ob = line.match(/opening balance\D*?((?:\d{1,3}(?:,\d{2,3})*|\d+)\.\d{2}(?:\s*(?:Cr|Dr))?)/i);
    if (ob && opening === null) { opening = money(ob[1]); continue; }
    if (/^(b\/f|brought forward)\b/i.test(line.replace(/^\S+\s+/, ''))) {
      const m = [...line.matchAll(MONEY_RE)].map((x) => x[0]);
      if (m.length && opening === null) opening = money(m[m.length - 1]);
      continue;
    }
    if (parseDate(line)) { records.push(line); continue; }
    if (STOP_RE.test(line)) { records.push(''); continue; } // ends the current record
    if (records.length && records[records.length - 1] !== '') records[records.length - 1] += ` ${line}`;
  }

  // 2. turn each record into a transaction
  const txns: Txn[] = [];
  let prev = opening;
  for (const rec of records) {
    if (!rec) continue;
    const date = parseDate(rec)!;
    const amounts = [...rec.matchAll(MONEY_RE)].map((m) => ({ tok: m[0], v: money(m[0]) }));
    if (amounts.length < 2) continue; // need an amount and a balance
    if (amounts.some((x) => Math.abs(x.v) >= 1e11)) continue; // misread number, never a real amount
    const balance = amounts[amounts.length - 1].v;
    const moves = amounts.slice(0, -1).map((a) => Math.abs(a.v)).filter((v) => v > 0);
    let debit = 0, credit = 0;
    if (prev !== null) {
      const delta = Math.round((balance - prev) * 100) / 100;
      const amt = moves.reduce((best, v) => (Math.abs(v - Math.abs(delta)) < Math.abs(best - Math.abs(delta)) ? v : best), moves[moves.length - 1] ?? Math.abs(delta));
      if (delta < 0) debit = amt; else credit = amt;
    } else {
      const amt = moves[moves.length - 1] ?? 0;
      if (/\b(dr|debit|withdrawal|to)\b/i.test(rec)) debit = amt; else credit = amt;
    }
    prev = balance;
    let narration = rec.replace(DATE_RE, '').replace(MONEY_RE, ' ');
    narration = narration.replace(/^\s*\d{1,2}[-/. ](?:\d{1,2}|[A-Za-z]{3})[-/. ]\d{2,4}\b/, ''); // value date
    narration = maskNumbers(narration.replace(/\s+/g, ' ').trim()).replace(/\d{8,}/g, (d) => `XXXX${d.slice(-4)}`).slice(0, 300);
    txns.push({ date, narration, payee: payeeOf(narration), debit, credit, balance, salary: SALARY_RE.test(narration) });
  }
  return txns;
}

// Which account a statement belongs to, e.g. "ICICI Bank XX0989"
export function accountLabel(org: string | null, subject: string, files: string | null): string {
  const m = `${subject} ${files ?? ''}`.match(/X{2,}(\d{3,4})/i);
  return `${org ?? 'Bank'}${m ? ` XX${m[1]}` : ''}`;
}
