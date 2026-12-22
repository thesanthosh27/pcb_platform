import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isAllowedStorageUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;

  const configuredSupabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let configuredHost = '';
  if (configuredSupabase) {
    try {
      configuredHost = new URL(configuredSupabase).hostname.toLowerCase();
    } catch {
      configuredHost = '';
    }
  }

  const host = parsed.hostname.toLowerCase();
  const isSupabaseHost =
    (configuredHost && host === configuredHost) ||
    host.endsWith('.supabase.co') ||
    host.endsWith('.supabase.in');

  if (!isSupabaseHost) return false;
  if (!parsed.pathname.includes('/storage/v1/object/')) return false;

  const lowerPath = parsed.pathname.toLowerCase();
  if (!lowerPath.endsWith('.kicad_sym') && !lowerPath.endsWith('.kicad_mod')) {
    return false;
  }

  return true;
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get('url');
  if (!url) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  if (!isAllowedStorageUrl(url)) {
    return NextResponse.json({ error: 'Disallowed preview source URL' }, { status: 403 });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/plain, */*' },
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json({ error: `Upstream HTTP ${res.status}` }, { status: 502 });
    }

    const content = await res.text();
    return new NextResponse(content, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch KiCad asset';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
