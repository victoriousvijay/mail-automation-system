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

export type PdfResult = { status: 'opened' | 'locked_no_password' | 'failed'; text: string; error?: string };
const errText = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 120);

async function readText(data: Uint8Array, password?: string): Promise<string> {
  const { getDocument } = await lib();
  const doc = await getDocument({ data, password, isEvalSupported: false, useSystemFonts: true, verbosity: 0 }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.map((it) => ('str' in it ? it.str : '')).join(' '));
  }
  await doc.destroy();
  return pages.join('\n').replace(/\s+/g, ' ').trim();
}

const isPasswordError = (e: unknown) => (e as { name?: string })?.name === 'PasswordException';

export async function passwordsFor(sender: string): Promise<string[]> {
  const { data, error } = await db().from('pdf_passwords').select('sender_match, secret_enc');
  if (error) throw error;
  const s = sender.toLowerCase();
  return (data ?? []).filter((r) => s.includes(String(r.sender_match).toLowerCase())).map((r) => decrypt(r.secret_enc));
}

export async function openPdf(bytes: Uint8Array, sender: string): Promise<PdfResult> {
  try {
    return { status: 'opened', text: await readText(bytes.slice()) };
  } catch (e) {
    if (!isPasswordError(e)) return { status: 'failed', text: '', error: errText(e) };
  }
  for (const pw of await passwordsFor(sender)) {
    try {
      return { status: 'opened', text: await readText(bytes.slice(), pw) };
    } catch (e) {
      if (!isPasswordError(e)) return { status: 'failed', text: '', error: errText(e) };
    }
  }
  return { status: 'locked_no_password', text: '' };
}
