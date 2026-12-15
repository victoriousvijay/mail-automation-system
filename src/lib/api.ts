import { NextResponse } from 'next/server';
export function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}
export function fail(e: unknown, status = 500) {
  const message = errMsg(e);
  console.error(message);
  return NextResponse.json({ error: message }, { status });
}
