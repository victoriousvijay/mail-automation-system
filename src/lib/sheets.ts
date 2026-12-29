import { google } from 'googleapis';
import { authedClient } from './google';
import { env } from './env';
import { db } from './supabase';
import { ISSUES_TAB } from './classify';
import { noteWithAi } from './ai-rules';

const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
const link = (threadId: string) => `=HYPERLINK("https://mail.google.com/mail/u/0/#all/${threadId}","Open mail")`;
const istString = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600_000);
  return d.toISOString().slice(0, 16).replace('T', ' ');
};

interface MailRow {
  message_id: string; thread_id: string; received_at: string; direction: string; counterparty: string | null;
  organisation: string | null; subject: string | null; category: string; txn_type: string | null; amount: number | null;
  details: string | null; reference: string | null; attachment_details: string | null;
  issue_type: string | null; issue_severity: string | null; issue_note: string | null;
  ai_summary: string | null; ai_action: string | null; ai_deadline: string | null;
}

export async function syncToSheet(): Promise<{ appended: number; issues: number; alreadyInSheet: number }> {
  const sheets = google.sheets({ version: 'v4', auth: await authedClient() });
  const spreadsheetId = env('SHEET_ID');
  const { data: rows, error } = await db().from('mails').select('*').eq('sheet_synced', false).order('received_at').limit(300);
  if (error) throw error;
  if (!rows?.length) return { appended: 0, issues: 0, alreadyInSheet: 0 };

  const tabs = [...new Set(rows.map((r: MailRow) => r.category))];
  const hasIssues = rows.some((r: MailRow) => r.issue_type);
  const readTabs = hasIssues ? [...tabs, ISSUES_TAB] : tabs;

  // Thread ids already linked in each tab, so re-running never duplicates rows.
  const got = await sheets.spreadsheets.values.batchGet({
    spreadsheetId, valueRenderOption: 'FORMULA',
    ranges: readTabs.map((t) => `${quote(t)}!${t === ISSUES_TAB ? 'I' : 'J'}:${t === ISSUES_TAB ? 'I' : 'J'}`),
  });
  const present = new Map<string, Set<string>>();
  got.data.valueRanges?.forEach((vr, i) => {
    const ids = new Set<string>();
    (vr.values ?? []).flat().forEach((v) => { const m = String(v).match(/#all\/([0-9a-f]+)/); if (m) ids.add(m[1]); });
    present.set(readTabs[i], ids);
  });

  const byTab = new Map<string, (string | number)[][]>();
  const issueRows: (string | number)[][] = [];
  let already = 0;
  for (const r of rows as MailRow[]) {
    if (present.get(r.category)?.has(r.thread_id)) already++;
    else {
      const base: (string | number)[] = [istString(r.received_at), r.direction, r.counterparty ?? '', r.organisation ?? '', r.subject ?? '',
        r.txn_type ?? '', r.amount ?? '', r.details ?? '', r.reference ?? '', link(r.thread_id)];
      if (r.category === 'Invoices & Billing') base.push(r.attachment_details ?? '');
      if (!byTab.has(r.category)) byTab.set(r.category, []);
      byTab.get(r.category)!.push(base);
      present.get(r.category)?.add(r.thread_id);
    }
    if (r.issue_type && !present.get(ISSUES_TAB)?.has(r.thread_id)) {
      issueRows.push([istString(r.received_at), r.issue_severity ?? '', r.issue_type, r.organisation ?? '', r.subject ?? '', r.amount ?? '', noteWithAi(r), r.category, link(r.thread_id)]);
      present.get(ISSUES_TAB)?.add(r.thread_id);
    }
  }

  let appended = 0;
  for (const [tab, values] of byTab) {
    await sheets.spreadsheets.values.append({ spreadsheetId, range: `${quote(tab)}!A1`, valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS', requestBody: { values } });
    appended += values.length;
  }
  if (issueRows.length) {
    await sheets.spreadsheets.values.append({ spreadsheetId, range: `${quote(ISSUES_TAB)}!A1`, valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS', requestBody: { values: issueRows } });
  }

  const { error: upErr } = await db().from('mails').update({ sheet_synced: true, sheet_synced_at: new Date().toISOString() }).in('message_id', rows.map((r: MailRow) => r.message_id));
  if (upErr) throw upErr;
  return { appended, issues: issueRows.length, alreadyInSheet: already };
}
