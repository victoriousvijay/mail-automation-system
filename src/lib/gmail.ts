import { google, gmail_v1 } from 'googleapis';
import { authedClient } from './google';
import { db, getSetting, setSetting } from './supabase';
import { classify, detectIssue, extractAmount, extractReference, maskNumbers } from './classify';
import { openPdf } from './pdf';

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

export interface FetchResult { listed: number; inserted: number; skipped: number; pdfOpened: number; pdfLocked: number; hasMore: boolean; nextPageToken?: string }

export async function fetchNewMails(pageToken?: string): Promise<FetchResult> {
  const gmail = google.gmail({ version: 'v1', auth: await authedClient() });
  const since = Number(await getSetting('last_fetch_epoch')) || Math.floor(Date.now() / 1000) - 7 * 86400;
  const startedAt = Math.floor(Date.now() / 1000);

  const list = await gmail.users.messages.list({ userId: 'me', q: `${GMAIL_QUERY} after:${since}`, maxResults: BATCH, pageToken });
  const ids = (list.data.messages ?? []).map((m) => m.id!).filter(Boolean);
  const { data: existing } = await db().from('mails').select('message_id').in('message_id', ids.length ? ids : ['-']);
  const known = new Set((existing ?? []).map((r) => r.message_id));

  const res: FetchResult = { listed: ids.length, inserted: 0, skipped: 0, pdfOpened: 0, pdfLocked: 0, hasMore: !!list.data.nextPageToken, nextPageToken: list.data.nextPageToken ?? undefined };

  for (const id of ids) {
    if (known.has(id)) { res.skipped++; continue; }
    const msg = (await gmail.users.messages.get({ userId: 'me', id, format: 'full' })).data;
    const from = header(msg, 'From'), to = header(msg, 'To'), subject = header(msg, 'Subject');
    const sentByUs = (msg.labelIds ?? []).includes('SENT');
    const body = bodyText(msg);
    const cls = classify({ from, to, subject, body, sentByUs });
    const issue = detectIssue(subject, body);
    if (!cls.category && !issue) { res.skipped++; continue; } // not a finance / notice mail

    // Attachments: open PDFs (auto-unlocks with saved passwords for this sender)
    let attachmentText = '', pdfStatus = 'none';
    const pdfs = walk(msg.payload).filter((p) => /\.pdf$/i.test(p.filename ?? '') && p.body?.attachmentId && (p.body.size ?? 0) < 8_000_000).slice(0, 3);
    for (const p of pdfs) {
      const att = await gmail.users.messages.attachments.get({ userId: 'me', messageId: id, id: p.body!.attachmentId! });
      const r = await openPdf(new Uint8Array(b64(att.data.data)), from);
      pdfStatus = r.status === 'opened' || pdfStatus === 'opened' ? 'opened' : r.status;
      if (r.status === 'opened') { res.pdfOpened++; attachmentText += ` [${p.filename}] ${r.text}`; }
      if (r.status === 'locked_no_password') res.pdfLocked++;
    }

    const text = `${subject} ${body} ${attachmentText}`;
    const counterparty = (sentByUs ? to : from).match(/[\w.+-]+@[\w.-]+/)?.[0] ?? (sentByUs ? to : from);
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
      amount: extractAmount(attachmentText) ?? extractAmount(`${subject} ${body}`),
      details: maskNumbers(body.replace(/\s+/g, ' ').slice(0, 400)),
      reference: extractReference(text),
      attachment_details: attachmentText ? maskNumbers(attachmentText.slice(0, 1000)) : null,
      pdf_status: pdfStatus,
      issue_type: issue?.type ?? null,
      issue_severity: issue?.severity ?? null,
      issue_note: issue?.note ?? null,
    };
    const { error } = await db().from('mails').upsert(row);
    if (error) throw error;
    res.inserted++;
  }

  if (!res.hasMore) await setSetting('last_fetch_epoch', String(startedAt - 3600)); // 1h overlap; dedupe by message id
  return res;
}
