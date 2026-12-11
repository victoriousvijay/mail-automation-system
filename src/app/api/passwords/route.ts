import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { decrypt, encrypt } from '@/lib/crypto';
import { fail } from '@/lib/api';

// Returns labels and the password LENGTH only (to spot a wrong / autofilled password).
// The password value never leaves the server after it is saved.
export async function GET() {
  try {
    const { data, error } = await db().from('pdf_passwords').select('id,label,sender_match,created_at,secret_enc').order('id');
    if (error) throw error;
    const passwords = (data ?? []).map(({ secret_enc, ...p }) => {
      let pw_length: number | null = null;
      try { pw_length = decrypt(secret_enc).length; } catch { /* unreadable */ }
      return { ...p, pw_length };
    });
    return NextResponse.json({ passwords });
  } catch (e) { return fail(e); }
}
export async function POST(req: NextRequest) {
  try {
    const { label, sender_match, password } = await req.json();
    if (!label || !sender_match || !password) return fail('label, sender_match and password are required', 400);
    const { error } = await db().from('pdf_passwords').insert({ label: String(label).slice(0, 100), sender_match: String(sender_match).toLowerCase().trim(), secret_enc: encrypt(String(password).trim()) });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
export async function DELETE(req: NextRequest) {
  try {
    const id = Number(req.nextUrl.searchParams.get('id'));
    const { error } = await db().from('pdf_passwords').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
// Edit label / sender; the password is replaced only when a new one is typed.
export async function PATCH(req: NextRequest) {
  try {
    const { id, label, sender_match, password } = await req.json();
    if (!Number(id) || !label || !sender_match) return fail('id, label and sender_match are required', 400);
    const update: Record<string, string> = { label: String(label).slice(0, 100), sender_match: String(sender_match).toLowerCase().trim() };
    if (password) update.secret_enc = encrypt(String(password).trim());
    const { error } = await db().from('pdf_passwords').update(update).eq('id', Number(id));
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
