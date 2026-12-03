// PATCH /api/bonno/settings : 煩悩オークションの当日運用設定（イベント単位）
// 全体管理パスワード or そのイベント専用コンソールパスワードで操作可能。
// app/api/admin/routes/[id] は他イベントの削除・スラッグ変更等まで含む強い権限のため、
// スコープ運営者に触らせられない。ここでは「そのイベントの当日運用に関わる設定」だけを許可する。
import { NextRequest, NextResponse } from 'next/server';
import { checkBonnoConsoleAuth } from '@/lib/bonnoConsoleAuth';

const SUPABASE_READY = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

export async function PATCH(req: NextRequest) {
  if (!SUPABASE_READY) return NextResponse.json({ ok: false, error: 'Supabase未設定' }, { status: 503 });

  const body = await req.json().catch(() => ({})) as {
    event_slug?: string;
    bonno_requires_voting_code?: boolean;
    bonno_requires_moderation?: boolean;
  };
  const eventSlug = body.event_slug?.trim();
  if (!eventSlug) return NextResponse.json({ ok: false, error: 'event_slug は必須です' }, { status: 400 });

  const { authorized } = await checkBonnoConsoleAuth(req, eventSlug);
  if (!authorized) return NextResponse.json({ ok: false, error: 'パスワードが違います' }, { status: 401 });

  const updates: Record<string, boolean> = {};
  if (typeof body.bonno_requires_voting_code === 'boolean') updates.bonno_requires_voting_code = body.bonno_requires_voting_code;
  if (typeof body.bonno_requires_moderation === 'boolean') updates.bonno_requires_moderation = body.bonno_requires_moderation;
  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ ok: false, error: '更新する項目がありません' }, { status: 400 });
  }

  const { supabaseServer } = await import('@/lib/supabase/server');
  const { data, error } = await supabaseServer
    .from('routes')
    .update(updates)
    .eq('event_slug', eventSlug)
    .select('bonno_requires_voting_code, bonno_requires_moderation')
    .maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ ok: false, error: 'イベントが見つかりません' }, { status: 404 });

  return NextResponse.json({ ok: true, route: data });
}
