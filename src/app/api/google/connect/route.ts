import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { oauthClient, SCOPES } from '@/lib/google';
export async function GET() {
  const state = randomBytes(16).toString('hex');
  const url = oauthClient().generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: SCOPES, state });
  const res = NextResponse.redirect(url);
  res.cookies.set('oauth_state', state, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 600 });
  return res;
}
