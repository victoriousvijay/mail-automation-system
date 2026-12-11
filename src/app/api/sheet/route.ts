import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
// Opens the Google Sheet (id from SHEET_ID); behind the login like every other route.
export async function GET() {
  return NextResponse.redirect(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(env('SHEET_ID'))}/edit`);
}
