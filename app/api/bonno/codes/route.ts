// /api/bonno/codes : 会場配布の使い切りコードの発行・一覧（運営コンソール専用）
//   POST ... event_slug・count を受けてランダムコードをcount件生成（印刷・配布用）
//   GET  ... event_slugのコード一覧（使用状況つき）
// 全体管理パスワード or そのイベント専用のコンソールパスワードで操作可能。
import { NextRequest, NextResponse } from 'next/server';
import { checkBonnoConsoleAuth } from '@/lib/bonnoConsoleAuth';

const SUPABASE_READY = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

// 紛らわしい文字（0/O, 1/I/L）を除いた文字種。受付での目視入力を想定
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const MAX_GENERATE = 500;

function genCode(): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export async function POST(req: NextRequest) {
  if (!SUPABASE_READY) return NextResponse.json({ ok: false, error: 'Supabase未設定' }, { status: 503 });

  const body = await req.json().catch(() => ({})) as { event_slug?: string; count?: number };
  const eventSlug = body.event_slug?.trim();
  const count = Number(body.count);
  if (!eventSlug || !Number.isInteger(count) || count <= 0 || count > MAX_GENERATE) {
    return NextResponse.json(
      { ok: false, error: `event_slug必須・countは1〜${MAX_GENERATE}の整数で指定してください` },
      { status: 400 }
    );
  }

  const { authorized } = await checkBonnoConsoleAuth(req, eventSlug);
  if (!authorized) return NextResponse.json({ ok: false, error: 'パスワードが違います' }, { status: 401 });

  const { supabaseServer } = await import('@/lib/supabase/server');

  // 同じイベント内で重複しないよう、既発行コードを避けつつ生成する
  const { data: existingRows } = await supabaseServer
    .from('bonno_voting_codes')
    .select('code')
    .eq('event_slug', eventSlug);
  const existing = new Set((existingRows ?? []).map((r) => r.code as string));

  const fresh = new Set<string>();
  while (fresh.size < count) {
    const code = genCode();
    if (!existing.has(code) && !fresh.has(code)) fresh.add(code);
  }
  const rows = [...fresh].map((code) => ({ event_slug: eventSlug, code }));

  const { data, error } = await supabaseServer.from('bonno_voting_codes').insert(rows).select('code');
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, codes: (data ?? []).map((r) => r.code as string) });
}

export async function GET(req: NextRequest) {
  if (!SUPABASE_READY) return NextResponse.json({ ok: false, error: 'Supabase未設定' }, { status: 503 });

  const eventSlug = req.nextUrl.searchParams.get('event_slug');
  if (!eventSlug) return NextResponse.json({ ok: false, error: 'event_slug は必須です' }, { status: 400 });

  const { authorized } = await checkBonnoConsoleAuth(req, eventSlug);
  if (!authorized) return NextResponse.json({ ok: false, error: 'パスワードが違います' }, { status: 401 });

  const { supabaseServer } = await import('@/lib/supabase/server');
  const { data, error } = await supabaseServer
    .from('bonno_voting_codes')
    .select('code, redeemed_at')
    .eq('event_slug', eventSlug)
    .order('created_at', { ascending: true });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const codes = data ?? [];
  const usedCount = codes.filter((c) => c.redeemed_at).length;
  return NextResponse.json({ ok: true, codes, total: codes.length, used: usedCount });
}
