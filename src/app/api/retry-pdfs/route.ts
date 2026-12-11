import { NextRequest, NextResponse } from 'next/server';
import { retryLockedPdfs } from '@/lib/gmail';
import { fail } from '@/lib/api';
export const maxDuration = 60;
export async function POST(req: NextRequest) {
  const { runStart } = await req.json().catch(() => ({}));
  const start = typeof runStart === 'string' && !Number.isNaN(Date.parse(runStart)) ? new Date(runStart).toISOString() : new Date().toISOString();
  try { return NextResponse.json(await retryLockedPdfs(start)); } catch (e) { return fail(e); }
}
