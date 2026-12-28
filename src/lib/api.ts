import { NextResponse } from 'next/server';
const GOOGLE_EXPIRED = 'Google login has expired. Click “Reconnect Google” and sign in again.';
export function errMsg(e: unknown): string {
  const m = rawMsg(e);
  // Google answers invalid_grant when the saved refresh token is expired or revoked; only a new sign-in fixes it.
  return /invalid_grant/i.test(m) ? GOOGLE_EXPIRED : m;
}
function rawMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}
export function fail(e: unknown, status = 500) {
  const message = errMsg(e);
  console.error(message);
  return NextResponse.json({ error: message }, { status });
}
