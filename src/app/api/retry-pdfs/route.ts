import { NextResponse } from 'next/server';
import { retryLockedPdfs } from '@/lib/gmail';
import { fail } from '@/lib/api';
export const maxDuration = 60;
export async function POST() {
  try { return NextResponse.json(await retryLockedPdfs()); } catch (e) { return fail(e); }
}
