import { NextRequest, NextResponse } from 'next/server';
import { oauthClient, saveRefreshToken } from '@/lib/google';
import { SESSION_COOKIE, verifySession } from '@/lib/session';

export async function GET(req: NextRequest) {
  if (!(await verifySession(req.cookies.get(SESSION_COOKIE)?.value, process.env.SESSION_SECRET ?? ''))) return NextResponse.redirect(new URL('/login', req.url));
  const code = req.nextUrl.searchParams.get('code'), state = req.nextUrl.searchParams.get('state');
  if (!code || !state || state !== req.cookies.get('oauth_state')?.value) return NextResponse.redirect(new URL('/settings?google=error', req.url));
  const { tokens } = await oauthClient().getToken(code);
  if (!tokens.refresh_token) return NextResponse.redirect(new URL('/settings?google=norefresh', req.url));
  await saveRefreshToken(tokens.refresh_token);
  const res = NextResponse.redirect(new URL('/settings?google=connected', req.url));
  res.cookies.delete('oauth_state');
  return res;
}
