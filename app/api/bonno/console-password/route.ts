// /api/bonno/console-password : イベント専用の運営コンソールパスワードの発行・確認・失効
// マスター管理パスワード（ADMIN_PASSWORD）を持つ人だけが操作できる（checkAdminのみ、スコープ認証は不可）。
// これにより「煩悩オークション専門の運営」に渡す資格情報を、
// サイト全体の権限を持つ会長・管理者だけが発行・失効できる。
import { NextRequest, NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/adminAuth';

const SUPABASE_READY = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function genPassword(): string {
  let out = '';
  for (let i = 0; i < 10; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return out;
}

// GET ?event_slug=X — 現在発行済みのパスワード（未発行ならnull）を返す
export async function GET(req: NextRequest) {
  if (!SUPABASE_READY) return NextResponse.json({ ok: false, error: 'Supabase未設定' }, { status: 503 });
  if (!checkAdmin(req)) return NextResponse.json({ ok: false, error: 'パスワードが違います' }, { status: 401 });

  const eventSlug = req.nextUrl.searchParams.get('event_slug');
  if (!eventSlug) return NextResponse.json({ ok: false, error: 'event_slug は必須です' }, { status: 400 });

  const { supabaseServer } = await import('@/lib/supabase/server');
  const { data, error } = await supabaseServer
    .from('routes')
    .select('bonno_console_password')
    .eq('event_slug', eventSlug)
    .maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, password: (data?.bonno_console_password as string | null) ?? null });
}

// POST { event_slug, action: 'issue' | 'clear' } — 発行（既存があれば再発行）／失効
export async function POST(req: NextRequest) {
  if (!SUPABASE_READY) return NextResponse.json({ ok: false, error: 'Supabase未設定' }, { status: 503 });
  if (!checkAdmin(req)) return NextResponse.json({ ok: false, error: 'パスワードが違います' }, { status: 401 });

  const body = await req.json().catch(() => ({})) as { event_slug?: string; action?: string };
  const eventSlug = body.event_slug?.trim();
  if (!eventSlug || (body.action !== 'issue' && body.action !== 'clear')) {
    return NextResponse.json({ ok: false, error: 'event_slug・action(issue/clear) は必須です' }, { status: 400 });
  }

  const nextPassword = body.action === 'issue' ? genPassword() : null;

  const { supabaseServer } = await import('@/lib/supabase/server');
  const { error } = await supabaseServer
    .from('routes')
    .update({ bonno_console_password: nextPassword })
    .eq('event_slug', eventSlug);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, password: nextPassword });
}
