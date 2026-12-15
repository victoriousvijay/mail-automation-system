import { google, gmail_v1 } from 'googleapis';
import { authedClient } from './google';
import { db, getSetting, setSetting } from './supabase';
import { classify, detectIssue, extractAmount, extractReference, maskNumbers } from './classify';
import { openPdf } from './pdf';
import { accountLabel, parseStatement } from './statement';
import { describePdfs, overallPdfStatus, senderAddress, type OnePdf } from './pdf-status';

// Finance / accounts / invoice / legal / government / company-notice mails.
export const GMAIL_QUERY = [
  '(invoice OR bill OR payment OR "payment advice" OR credited OR debited OR NEFT OR RTGS OR IMPS OR statement',
  'OR GST OR GSTR OR "income tax" OR TDS OR notice OR "legal notice" OR "show cause" OR order OR demand',
  'OR mismatch OR hold OR deduction OR overdue OR reminder OR KYC OR salary OR wage OR EPFO OR ESIC OR PF',
  'OR insurance OR policy OR loan OR EMI OR "security deposit" OR retention OR tender OR GeM OR PO)',
  '-category:promotions -category:social',
].join(' ');

const BATCH = 40; // per request, keeps each serverless call well under the time limit

function header(msg: gmail_v1.Schema$Message, name: string): string {
  return msg.payload?.headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? '';
}

function walk(part: gmail_v1.Schema$MessagePart | undefined, out: gmail_v1.Schema$MessagePart[] = []) {
  if (!part) return out;
  out.push(part);
  part.parts?.forEach((p) => walk(p, out));
  return out;
}

const b64 = (s?: string | null) => Buffer.from((s ?? '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');

function bodyText(msg: gmail_v1.Schema$Message): string {
  const parts = walk(msg.payload);
  const plain = parts.find((p) => p.mimeType === 'text/plain' && p.body?.data);
  if (plain) return b64(plain.body!.data).toString('utf8');
  const html = parts.find((p) => p.mimeType === 'text/html' && p.body?.data);
  if (html) return b64(html.body!.data).toString('utf8').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  return msg.snippet ?? '';
}

export interface FetchResult {
  listed: number; inserted: number; skipped: number; pdfOpened: number; pdfLocked: number;
  lockedSenders: string[]; hasMore: boolean; nextPageToken?: string;
  pdfs: PdfLog[]; // one entry per mail that had PDFs, for the Activity log
}
export interface PdfLog { date: string; from: string; subject: string; status: string; files: string | null }

type Gmail = gmail_v1.Gmail;
interface PdfRead { lines: string[]; text: string; status: string; files: string | null; opened: number; locked: number }

// Download and open every PDF on a message (auto-unlocks with saved passwords for this sender).
async function readPdfs(gmail: Gmail, msg: gmail_v1.Schema$Message, from: string): Promise<PdfRead> {
  const parts = walk(msg.payload).filter((p) => /\.pdf$/i.test(p.filename ?? '') && p.body?.attachmentId).slice(0, 5);
  const results: OnePdf[] = [];
  let text = '';
  const lines: string[] = [];
  for (const p of parts) {
    if ((p.body?.size ?? 0) > 8_000_000) { results.push({ file: p.filename!, status: 'failed', error: 'file over 8 MB' }); continue; }
    const att = await gmail.users.messages.attachments.get({ userId: 'me', messageId: msg.id!, id: p.body!.attachmentId! });
    const r = await openPdf(new Uint8Array(b64(att.data.data)), from);
    results.push({ file: p.filename!, status: r.status, error: r.error });
    if (r.status === 'opened') { text += ` [${p.filename}] ${r.text}`; lines.push(...(r.lines ?? [])); }
  }
  return {
    lines, text, status: overallPdfStatus(results), files: describePdfs(results),
    opened: results.filter((r) => r.status === 'opened').length,
    locked: results.filter((r) => r.status === 'locked_no_password').length,
  };
}

// Bank statements: store every transaction (replacing any earlier parse of the same mail).
async function saveStatement(messageId: string, org: string | null, subject: string, files: string | null, lines: string[]): Promise<number> {
  const txns = parseStatement(lines);
  await db().from('statement_txns').delete().eq('message_id', messageId);
  if (!txns.length) return 0;
  const account = accountLabel(org, subject, files);
  const { error } = await db().from('statement_txns').insert(txns.map((t) => ({
    message_id: messageId, account, txn_date: t.date, narration: t.narration, payee: t.payee,
    debit: t.debit, credit: t.credit, balance: t.balance, salary_keyword: t.salary,
  })));
  if (error) throw error;
  return txns.length;
}

export async function fetchNewMails(pageToken?: string, days?: number): Promise<FetchResult> {
  const gmail = google.gmail({ version: 'v1', auth: await authedClient() });
  // With days (from the dashboard's "Last N days"), look back that far; mails already saved are skipped by id.
  const since = days ? Math.floor(Date.now() / 1000) - days * 86400
    : Number(await getSetting('last_fetch_epoch')) || Math.floor(Date.now() / 1000) - 7 * 86400;
  const startedAt = Math.floor(Date.now() / 1000);

  const list = await gmail.users.messages.list({ userId: 'me', q: `${GMAIL_QUERY} after:${since}`, maxResults: BATCH, pageToken });
  const ids = (list.data.messages ?? []).map((m) => m.id!).filter(Boolean);
  const { data: existing } = await db().from('mails').select('message_id').in('message_id', ids.length ? ids : ['-']);
  const known = new Set((existing ?? []).map((r) => r.message_id));

  const res: FetchResult = { listed: ids.length, inserted: 0, skipped: 0, pdfOpened: 0, pdfLocked: 0, lockedSenders: [], pdfs: [], hasMore: !!list.data.nextPageToken, nextPageToken: list.data.nextPageToken ?? undefined };
  const lockedSenders = new Set<string>();

  for (const id of ids) {
    if (known.has(id)) { res.skipped++; continue; }
    const msg = (await gmail.users.messages.get({ userId: 'me', id, format: 'full' })).data;
    const from = header(msg, 'From'), to = header(msg, 'To'), subject = header(msg, 'Subject');
    const sentByUs = (msg.labelIds ?? []).includes('SENT');
    const body = bodyText(msg);
    const cls = classify({ from, to, subject, body, sentByUs });
    const issue = detectIssue(subject, body);
    if (!cls.category && !issue) { res.skipped++; continue; } // not a finance / notice mail

    const pdf = await readPdfs(gmail, msg, from);
    res.pdfOpened += pdf.opened; res.pdfLocked += pdf.locked;
    if (pdf.locked) lockedSenders.add(senderAddress(from));
    if (pdf.files) res.pdfs.push({ date: new Date(Number(msg.internalDate)).toISOString(), from: senderAddress(from), subject: subject.slice(0, 120), status: pdf.status, files: pdf.files });

    const text = `${subject} ${body} ${pdf.text}`;
    const counterparty = senderAddress(sentByUs ? to : from);
    const row = {
      message_id: id,
      thread_id: msg.threadId!,
      received_at: new Date(Number(msg.internalDate)).toISOString(),
      direction: sentByUs ? 'Sent' : 'Received',
      counterparty,
      organisation: cls.organisation,
      subject,
      category: cls.category ?? 'Bank Notices & KYC',
      txn_type: cls.type || 'Info',
      amount: extractAmount(pdf.text) ?? extractAmount(`${subject} ${body}`),
      details: maskNumbers(body.replace(/\s+/g, ' ').slice(0, 400)),
      reference: extractReference(text),
      attachment_details: pdf.text ? maskNumbers(pdf.text.slice(0, 1000)) : null,
      pdf_status: pdf.status,
      pdf_files: pdf.files,
      issue_type: issue?.type ?? null,
      issue_severity: issue?.severity ?? null,
      issue_note: issue?.note ?? null,
    };
    const { error } = await db().from('mails').upsert(row);
    if (error) throw error;
    if (row.category === 'Bank Statements' && pdf.lines.length) await saveStatement(id, row.organisation, subject, pdf.files, pdf.lines);
    res.inserted++;
  }

  res.lockedSenders = [...lockedSenders];
  if (!res.hasMore) await setSetting('last_fetch_epoch', String(startedAt - 3600)); // 1h overlap; dedupe by message id
  return res;
}

export interface RetryResult { tried: number; unlocked: number; stillLocked: number; lockedSenders: string[]; remaining: number; pdfs: PdfLog[] }

// Re-check PDFs that were locked (after a password is added) or that failed to open.
// Only the database row is updated; rows already written to the Google Sheet are never changed.
// runStart: rows already re-checked in this run are skipped, so the client can loop until tried = 0.
const RECHECK = ['locked_no_password', 'partial', 'failed'];
export async function retryLockedPdfs(runStart: string): Promise<RetryResult> {
  const gmail = google.gmail({ version: 'v1', auth: await authedClient() });
  const res: RetryResult = { tried: 0, unlocked: 0, stillLocked: 0, lockedSenders: [], remaining: 0, pdfs: [] };
  const { data, error } = await db().from('mails').select('message_id, category, organisation')
    .in('pdf_status', RECHECK)
    .or(`pdf_retried_at.is.null,pdf_retried_at.lt.${runStart}`)
    .order('received_at', { ascending: false }).limit(10);
  if (error) throw error;
  const rows = data ?? [];
  const still = new Set<string>();
  for (const r of rows) {
    res.tried++;
    const msg = (await gmail.users.messages.get({ userId: 'me', id: r.message_id, format: 'full' })).data;
    const from = header(msg, 'From'), subject = header(msg, 'Subject');
    const pdf = await readPdfs(gmail, msg, from);
    res.pdfs.push({ date: new Date(Number(msg.internalDate)).toISOString(), from: senderAddress(from), subject: subject.slice(0, 120), status: pdf.status, files: pdf.files });
    const update: Record<string, unknown> = { pdf_status: pdf.status, pdf_files: pdf.files, pdf_retried_at: new Date().toISOString() };
    if (pdf.text) {
      update.attachment_details = maskNumbers(pdf.text.slice(0, 1000));
      update.amount = extractAmount(pdf.text) ?? extractAmount(`${subject} ${bodyText(msg)}`);
      const ref = extractReference(pdf.text);
      if (ref) update.reference = ref;
    }
    const { error: e } = await db().from('mails').update(update).eq('message_id', r.message_id);
    if (e) throw e;
    if (r.category === 'Bank Statements' && pdf.lines.length) await saveStatement(r.message_id, r.organisation, subject, pdf.files, pdf.lines);
    if (pdf.locked) { res.stillLocked++; still.add(senderAddress(from)); } else if (pdf.opened) res.unlocked++;
  }
  const { count } = await db().from('mails').select('message_id', { count: 'exact', head: true }).in('pdf_status', ['locked_no_password', 'partial']);
  res.remaining = count ?? 0;
  res.lockedSenders = [...still];
  return res;
}
