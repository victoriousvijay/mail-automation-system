// Pure helpers for summarising PDF attachment results (unit-tested).
export type OnePdf = { file: string; status: 'opened' | 'locked_no_password' | 'failed'; error?: string };

// none: no PDF · opened: every PDF read · locked_no_password: none could be opened because of a password
// partial: some opened, some still locked · failed: PDFs present but unreadable (not a password issue)
export function overallPdfStatus(pdfs: OnePdf[]): string {
  if (!pdfs.length) return 'none';
  const opened = pdfs.filter((p) => p.status === 'opened').length;
  const locked = pdfs.filter((p) => p.status === 'locked_no_password').length;
  if (locked && opened) return 'partial';
  if (locked) return 'locked_no_password';
  if (opened) return 'opened';
  return 'failed';
}

const LABEL: Record<OnePdf['status'], string> = { opened: 'opened', locked_no_password: 'LOCKED', failed: 'unreadable' };
export function describePdfs(pdfs: OnePdf[]): string | null {
  return pdfs.length ? pdfs.map((p) => `${p.file}: ${LABEL[p.status]}${p.error ? ` (${p.error})` : ''}`).join('; ') : null;
}

export const senderAddress = (from: string) => (from.match(/[\w.+-]+@[\w.-]+/)?.[0] ?? from).toLowerCase();
