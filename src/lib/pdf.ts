// Open (possibly password-protected) PDFs and pull their text. Passwords come from the
// encrypted pdf_passwords table, matched on the sender address.
import { decrypt } from './crypto';
import { db } from './supabase';

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let pdfjs: PdfJs | null = null;
async function lib(): Promise<PdfJs> {
  if (!pdfjs) {
    // Load the worker with a static import so Vercel bundles it (a string path is not traced and
    // made every PDF fail in production). pdf.js uses globalThis.pdfjsWorker in place of a real worker.
    const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
    pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return pdfjs;
}

// text: whole PDF on one line (for amounts/references); lines: one entry per printed line (for statements)
export type PdfResult = { status: 'opened' | 'locked_no_password' | 'failed'; text: string; lines?: string[]; error?: string };
const errText = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 120);

// Rebuild printed lines from pdf.js text items (same y = same line, left to right).
async function readLines(data: Uint8Array, password?: string): Promise<string[]> {
  const { getDocument } = await lib();
  const doc = await getDocument({ data, password, isEvalSupported: false, useSystemFonts: true, verbosity: 0 }).promise;
  const out: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    const rows: { y: number; parts: { x: number; s: string }[] }[] = [];
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const x = it.transform[4], y = it.transform[5];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) { row = { y, parts: [] }; rows.push(row); }
      row.parts.push({ x, s: it.str.trim() });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) out.push(r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ').replace(/\s+/g, ' '));
  }
  await doc.destroy();
  return out;
}
const ok = (lines: string[]): PdfResult => ({ status: 'opened', text: lines.join(' ').replace(/\s+/g, ' ').trim(), lines });

const isPasswordError = (e: unknown) => (e as { name?: string })?.name === 'PasswordException';

export async function passwordsFor(sender: string): Promise<string[]> {
  const { data, error } = await db().from('pdf_passwords').select('sender_match, secret_enc');
  if (error) throw error;
  const s = sender.toLowerCase();
  return (data ?? []).filter((r) => s.includes(String(r.sender_match).toLowerCase())).map((r) => decrypt(r.secret_enc));
}

export async function openPdf(bytes: Uint8Array, sender: string): Promise<PdfResult> {
  try {
    return ok(await readLines(bytes.slice()));
  } catch (e) {
    if (!isPasswordError(e)) return { status: 'failed', text: '', error: errText(e) };
  }
  for (const pw of await passwordsFor(sender)) {
    try {
      return ok(await readLines(bytes.slice(), pw));
    } catch (e) {
      if (!isPasswordError(e)) return { status: 'failed', text: '', error: errText(e) };
    }
  }
  return { status: 'locked_no_password', text: '' };
}
