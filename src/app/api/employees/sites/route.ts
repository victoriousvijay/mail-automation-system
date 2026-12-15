import { NextRequest, NextResponse } from 'next/server';
import { setSetting } from '@/lib/supabase';
import { fail } from '@/lib/api';
// Save the list of work sites (e.g. the two sites the company runs).
export async function POST(req: NextRequest) {
  try {
    const { sites } = await req.json();
    const list = [...new Set((Array.isArray(sites) ? sites : []).map((s: unknown) => String(s).trim().slice(0, 60)).filter(Boolean))].slice(0, 20);
    await setSetting('sites', JSON.stringify(list));
    return NextResponse.json({ ok: true, sites: list });
  } catch (e) { return fail(e); }
}
