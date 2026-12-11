import { google } from 'googleapis';
import { env } from './env';
import { decrypt, encrypt } from './crypto';
import { getSetting, setSetting } from './supabase';

export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
];

export function oauthClient() {
  return new google.auth.OAuth2(env('GOOGLE_CLIENT_ID'), env('GOOGLE_CLIENT_SECRET'), env('GOOGLE_REDIRECT_URI'));
}

export async function saveRefreshToken(token: string) {
  await setSetting('google_refresh_token', encrypt(token));
}

export async function authedClient() {
  const stored = await getSetting('google_refresh_token');
  if (!stored) throw new Error('Google account not connected. Open Settings → Connect Google.');
  const c = oauthClient();
  c.setCredentials({ refresh_token: decrypt(stored) });
  return c;
}
