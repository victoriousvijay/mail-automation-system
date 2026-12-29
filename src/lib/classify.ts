// Mapping rules: a mail -> Google Sheet tab, transaction type, and (optionally) an issue flag.
// Rules mirror how the existing workbook was categorised. Order matters: first match wins.

export const TABS = [
  'Bank Transactions', 'Payments Received', 'Credit Card', 'Bank Statements', 'Invoices & Billing',
  'GST & Tax', 'Loans & Credit', 'Wages PF ESIC', 'Insurance', 'Online Orders & Subs', 'Bank Notices & KYC',
] as const;
export type Tab = (typeof TABS)[number];
export const ISSUES_TAB = 'Issues & Notices';

export interface MailInput { from: string; to: string; subject: string; body: string; sentByUs: boolean }
export interface Classification { category: Tab | null; type: string; organisation: string }
export interface Issue { type: string; severity: 'High' | 'Medium' | 'Low'; note: string }

const ORGS: [RegExp, string][] = [
  [/hpcl|hindustan petroleum/i, 'HPCL'], [/iocl|indianoil|indian oil/i, 'IOCL'], [/hrrl|hpcl rajasthan/i, 'HRRL'],
  [/hdfcbank/i, 'HDFC Bank'], [/icici/i, 'ICICI Bank'], [/axis/i, 'Axis Bank'], [/aubank/i, 'AU Small Finance Bank'],
  [/sbi\.co|onlinesbi/i, 'SBI'], [/gst\.gov|gstn/i, 'GST Portal'], [/incometax|insight\.gov/i, 'Income Tax Dept'],
  [/epfindia|epfo/i, 'EPFO'], [/esic/i, 'ESIC'], [/gem\.gov/i, 'GeM Portal'], [/razorpay/i, 'Razorpay'],
  [/google/i, 'Google'], [/amazon/i, 'Amazon'], [/securenow/i, 'SecureNow Insurance'], [/godigit/i, 'Go Digit Insurance'],
  [/endress/i, 'Endress+Hauser'], [/m1xchange/i, 'M1xchange TReDS'], [/cleartax/i, 'ClearTax'],
];

export function organisationOf(from: string, subject: string): string {
  const hay = `${from} ${subject}`;
  for (const [re, name] of ORGS) if (re.test(hay)) return name;
  const domain = from.match(/@([\w.-]+)/)?.[1] ?? '';
  return domain.replace(/^(mail|alerts?|noreply|info)\./, '');
}

interface Rule { tab: Tab; type: string; test: (m: MailInput, all: string) => boolean }
const R = (tab: Tab, type: string, re: RegExp, on: 'subject' | 'all' | 'from' = 'all'): Rule => ({
  tab, type, test: (m, all) => re.test(on === 'subject' ? m.subject : on === 'from' ? m.from : all),
});

const RULES: Rule[] = [
  R('Bank Notices & KYC', 'Notice', /kyc|re-?kyc|debit freeze|account restriction|overdue alert/i, 'subject'),
  R('Bank Statements', 'Statement', /statement/i, 'subject'),
  R('Credit Card', 'Card', /credit card|card ending|card no|cc bill/i, 'subject'),
  R('Wages PF ESIC', 'Info', /epfo|epfindia|esic|\bpf\b|ecr|wage|salary|contract workmen|uan/i),
  R('GST & Tax', 'Info', /gst|gstr|gstin|income tax|143\(1\)|tds|advance tax|3cb|itr|icegate|tax notice/i),
  R('Insurance', 'Info', /insurance|policy no|premium|workman compensation/i, 'subject'),
  R('Loans & Credit', 'Loan', /\bloan\b|emi\b|overdraft|\bod\b limit|cc limit|sanction/i, 'subject'),
  R('Payments Received', 'Credit', /payment advice|payment from .* to vaishnav|remittance advice|enetadvice/i),
  R('Bank Transactions', 'Txn', /credited|debited|neft|rtgs|imps|upi|fund transfer|transaction alert/i),
  R('Invoices & Billing', 'Info', /invoice|bill\b|billing|\bpo\b|purchase order|security deposit|retention|quotation|vendor self service|\bvss\b|payment hold|pending payment/i),
  R('Online Orders & Subs', 'Info', /order|subscription|receipt|razorpay|google one|workspace/i, 'subject'),
];

export function classify(m: MailInput): Classification {
  const all = `${m.from} ${m.subject} ${m.body.slice(0, 4000)}`;
  const organisation = organisationOf(m.from, m.subject);
  for (const r of RULES) {
    if (r.test(m, all)) return { category: r.tab, type: refineType(r.tab, r.type, all, m.sentByUs), organisation };
  }
  return { category: null, type: '', organisation };
}

// True when the subject or sender alone gives the same tab; a match found only in the body is a guess AI may correct.
export function isSureMatch(m: MailInput): boolean {
  const c = classify(m).category;
  return !!c && classify({ ...m, body: '' }).category === c;
}

export const typeForTab = (tab: Tab, m: MailInput) => refineType(tab, 'Info', `${m.from} ${m.subject} ${m.body.slice(0, 4000)}`, m.sentByUs);

function refineType(tab: Tab, base: string, all: string, sentByUs: boolean): string {
  if (/failed|failure|unsuccessful|declined/i.test(all) && /payment|transaction|txn/i.test(all)) return 'Failed';
  if (tab === 'Bank Transactions') {
    if (/credited|received/i.test(all)) return 'Credit';
    if (/debited|paid|sent/i.test(all)) return 'Debit';
    return 'Transfer';
  }
  if (tab === 'Invoices & Billing') {
    if (/security deposit|retention|hold/i.test(all)) return 'Deposit/Hold';
    if (/invoice|bill/i.test(all)) return sentByUs ? 'Invoice Sent' : 'Bill Received';
  }
  return base;
}

// Issue detection: notices, mismatches, holds, failures, overdue items, legal/government notices.
const ISSUE_RULES: { re: RegExp; type: string; severity: Issue['severity']; note: string }[] = [
  { re: /legal notice|show cause|scn\b|summons|court|arbitration/i, type: 'Legal notice', severity: 'High', note: 'Legal / show-cause notice received. Forward to counsel and note the reply deadline.' },
  { re: /u\/s 46|return defaulter/i, type: 'GST notice', severity: 'High', note: 'GST notice u/s 46: GSTR-3B not filed. File with late fee to avoid best-judgement assessment.' },
  { re: /drc-?0\d|asmt-?1\d|demand order|order for rejection/i, type: 'GST notice', severity: 'High', note: 'GST department order / demand. Check the portal for reply deadline.' },
  { re: /143\(1\)\(a\)|proposed adjustment/i, type: 'Income tax notice', severity: 'High', note: 'Income tax proposed adjustment. Reply on e-filing portal within 30 days.' },
  { re: /intimation u\/s 143\(1\)|3cb-3cd pending/i, type: 'Income tax notice', severity: 'Medium', note: 'Income tax intimation / pending acceptance on the portal.' },
  { re: /gst mismatch|invoice mismatch|non-reporting in gstr|gst hold/i, type: 'GST mismatch', severity: 'High', note: 'Buyer reports GST mismatch; payment may be held or deducted until GSTR-1 matches.' },
  { re: /twice deduction|double deduction|excess deduction|payment deduction/i, type: 'Amount mismatch', severity: 'High', note: 'Amount deducted wrongly / twice. Claim refund with invoice references.' },
  { re: /payment hold|invoice hold|held payment/i, type: 'Payment hold', severity: 'High', note: 'Payment held by buyer against an invoice.' },
  { re: /(transaction|payment) fail|failure alert/i, type: 'Payment failed', severity: 'High', note: 'Payment failed; retry or verify the challan / transfer.' },
  { re: /delay in (salary|payment to contract)|repeated delay/i, type: 'Labour notice', severity: 'High', note: 'Notice for late wage payment to workers; penalty / deduction risk.' },
  { re: /overdue|final reminder|suspended/i, type: 'Payment overdue', severity: 'Medium', note: 'Payment overdue / service suspended.' },
  { re: /security deposit|retention/i, type: 'Deposit held', severity: 'Medium', note: 'Security deposit / retention not yet released.' },
  { re: /kyc/i, type: 'Bank KYC', severity: 'Medium', note: 'KYC pending; account restriction risk.' },
  { re: /recon(ciliation)? of (details of )?supplies|gstr ?2b/i, type: 'GST mismatch', severity: 'Medium', note: 'Buyer GSTR-2B reconciliation; check attached list for unmatched invoices.' },
  { re: /action required|documents? (submission )?pending|pending payment|invoice pending/i, type: 'Invoice query', severity: 'Medium', note: 'Buyer needs action / documents before processing the invoice or payment.' },
  { re: /renewal .* due|is due for policy/i, type: 'Insurance due', severity: 'Medium', note: 'Policy renewal due.' },
];
const ISSUE_SKIP = /intimation of arn|kyc updated successfully|query closed|cleartax|approval of amendment/i;

export function detectIssue(subject: string, body: string): Issue | null {
  if (ISSUE_SKIP.test(subject)) return null;
  const hay = `${subject}\n${body.slice(0, 3000)}`;
  for (const r of ISSUE_RULES) {
    // subject match always counts; body-only match only for the High rules (to avoid noise)
    if (r.re.test(subject) || (r.severity === 'High' && r.re.test(hay))) return { type: r.type, severity: r.severity, note: r.note };
  }
  return null;
}

// Amount extraction: prefers labelled amounts, falls back to the first Rs/INR amount.
// A plain digit run of 9+ characters with no comma/decimal is a document / reference number, not money.
const looksLikeId = (raw: string) => /^\d{9,}$/.test(raw);
const MAX_AMOUNT = 1e11; // ₹10,000 crore: anything bigger is a misread number

export function extractAmount(text: string): number | null {
  const labelled = /(?:net amount|total amount|amount paid|payment amount|amount of|amount)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/gi;
  const currency = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi;
  for (const re of [labelled, currency]) {
    for (const m of text.matchAll(re)) {
      const raw = m[1].replace(/[,.]$/, '');
      if (looksLikeId(raw)) continue;
      const n = Number(raw.replace(/,/g, ''));
      if (Number.isFinite(n) && n > 0 && n < MAX_AMOUNT) return n;
    }
  }
  return null;
}

// Mask long digit runs (account / card numbers) so they never reach the sheet in full.
export function maskNumbers(text: string): string {
  return text.replace(/\b(\d[\d ]{7,})(\d{4})\b/g, (_m, _head, last4) => `XXXX${last4}`);
}

export function extractReference(text: string): string {
  return text.match(/(?:utr|ref(?:erence)?\.? ?no\.?|txn id|transaction id)\s*[:\-]?\s*([A-Z0-9]{8,24})/i)?.[1] ?? '';
}
