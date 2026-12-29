// Pure helpers around the AI calls (unit-tested): what may be sent, and what is accepted back.
import { maskNumbers } from './classify.ts';

const PRIVATE_TABS = ['Wages PF ESIC', 'Bank Statements'];
const PRIVATE_TITLE = /salar(y|ies)|wages?\b|pay ?slip|payroll|statement/i;
const PRIVATE_TEXT = /pay ?slip|payroll|salary (slip|sheet|register|statement|transfer|payment|detail)|wages? (slip|sheet|register)|net pay\b|account statement|statement of account|opening balance[\s\S]*closing balance/i;

// Salary data and bank statements never go to OpenAI.
export function isPrivate(m: { category?: string | null; subject: string; files?: string | null; text: string }): boolean {
  return PRIVATE_TABS.includes(m.category ?? '') || PRIVATE_TITLE.test(`${m.subject} ${m.files ?? ''}`) || PRIVATE_TEXT.test(m.text);
}

// Account / card / phone numbers and PAN (also inside a GSTIN) are masked before sending.
export function redact(text: string): string {
  return maskNumbers(text)
    .replace(/\d{4}[ -]\d{4}[ -]\d{4}(?:[ -]\d{1,7})?|\d{4}[ -]\d{6}[ -]\d{5}|\d{9,}/g, (m) => `XXXX${m.replace(/\D/g, '').slice(-4)}`)
    .replace(/[A-Z]{5}\d{4}[A-Z]/gi, 'XXXXXXXXXX');
}

export interface NoticeAnswer {
  summary: string; action: string; amount: number | null;
  deadline_date: string | null; deadline_days: number | null; deadline_quote: string | null;
}
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const DAY = 86400_000;

// A deadline is kept only if the quoted words really are in the notice and the date is plausible.
// "within N days" is counted from the day the mail was received.
export function checkDeadline(a: NoticeAnswer, sentText: string, receivedAt: string): { date: string | null; quote: string | null } {
  const none = { date: null, quote: null };
  const quote = a.deadline_quote?.trim().slice(0, 200);
  if (!quote || norm(quote).length < 5 || !norm(sentText).includes(norm(quote))) return none;
  const received = Date.parse(receivedAt);
  let date: string | null = null;
  if (a.deadline_date && /^\d{4}-\d{2}-\d{2}$/.test(a.deadline_date)) {
    const t = Date.parse(`${a.deadline_date}T00:00:00Z`);
    if (!Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === a.deadline_date) date = a.deadline_date;
  } else if (a.deadline_days && a.deadline_days > 0 && quote.includes(String(a.deadline_days))) {
    date = new Date(received + 5.5 * 3600_000 + a.deadline_days * DAY).toISOString().slice(0, 10);
  }
  if (!date) return none;
  const gap = (Date.parse(date) - received) / DAY;
  return gap > -366 && gap < 731 ? { date, quote } : none;
}

// An amount is kept only if the same number is written in the notice.
export function checkAmount(amount: number | null, sentText: string): number | null {
  if (!amount || amount <= 0 || amount >= 1e11) return null;
  const nums = (sentText.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, '')));
  return nums.includes(amount) ? amount : null;
}

// Text for the note column of Issues & Notices: the rule's note first, then what AI read.
export function noteWithAi(m: { issue_note: string | null; ai_summary?: string | null; ai_action?: string | null; ai_deadline?: string | null }): string {
  const parts = [m.issue_note || 'Notice'];
  if (m.ai_summary) parts.push(`AI: ${m.ai_summary}`);
  if (m.ai_deadline) parts.push(`Deadline (AI, verify): ${m.ai_deadline}`);
  if (m.ai_action) parts.push(`To do: ${m.ai_action}`);
  return parts.join(' | ');
}
