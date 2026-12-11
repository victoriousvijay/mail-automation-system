import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { createSession, SESSION_COOKIE } from '@/lib/session';
import { env } from '@/lib/env';

export async function POST(req: NextRequest) {
  const { password } = await req.json().catch(() => ({ password: '' }));
  const a = Buffer.from(String(password)), b = Buffer.from(env('APP_PASSWORD'));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: 'Wrong password' }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSession(env('SESSION_SECRET')), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 7 * 86400 });
  return res;
}
