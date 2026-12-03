// PATCH /api/bonno/[id] — 運営コンソールからの操作
//   action: 'hide'（壁から下げる） | 'show'（戻す） | 'spotlight'（中央特大表示） | 'unspotlight'（解除） | 'restore'（削除済みから戻す）
// DELETE /api/bonno/[id] — 運営コンソールからの削除（壁・投資ボード・一覧から一切出さない。'restore'で戻せる）
// 全体管理パスワード or その投稿が属するイベント専用のコンソールパスワードで操作可能。
import { NextRequest, NextResponse } from 'next/server';
import { checkBonnoConsoleAuth } from '@/lib/bonnoConsoleAuth';

const SUPABASE_READY = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

const ACTION_UPDATES: Record<string, Record<string, unknown>> = {
  hide: { status: 'hidden', featured_at: null },
  show: { status: 'visible' },
  spotlight: { featured_at: new Date().toISOString() },
  unspotlight: { featured_at: null },
  restore: { status: 'hidden' }, // 削除済みから戻すときは一旦「非表示」に置き、運営が改めて確認してから「表示に戻す」を押す
};

export async function PATCH(req: NextRequest, context: { params: { id: string } }) {
  if (!SUPABASE_READY) return NextResponse.json({ ok: false, error: 'Supabase未設定' }, { status: 503 });

  const { id } = context.params;
  const body = await req.json().catch(() => ({})) as { action?: string };
  const action = body.action ?? '';
  if (!(action in ACTION_UPDATES)) {
    return NextResponse.json(
      { ok: false, error: 'action は hide / show / spotlight / unspotlight / restore のいずれかです' },
      { status: 400 }
    );
  }

  const { supabaseServer } = await import('@/lib/supabase/server');

  // どのイベントの投稿かを先に見て、そのイベントのスコープ権限で認証する
  const { data: existing } = await supabaseServer
    .from('bonno_submissions')
    .select('event_slug')
    .eq('id', id)
    .maybeSingle();
  if (!existing) return NextResponse.json({ ok: false, error: '投稿が見つかりません' }, { status: 404 });

  const { authorized } = await checkBonnoConsoleAuth(req, existing.event_slug as string);
  if (!authorized) return NextResponse.json({ ok: false, error: 'パスワードが違います' }, { status: 401 });

  // spotlight は「今この瞬間」を指すため、実行時刻を毎回取り直す
  const updates = action === 'spotlight'
    ? { featured_at: new Date().toISOString() }
    : ACTION_UPDATES[action];

  const { data, error } = await supabaseServer
    .from('bonno_submissions')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ ok: false, error: '投稿が見つかりません' }, { status: 404 });
  return NextResponse.json({ ok: true, submission: data });
}

// DELETE /api/bonno/[id] — 削除（非表示との違い：壁・投資ボード・運営一覧のどこにも通常表示されない。'restore'で戻せる）
export async function DELETE(req: NextRequest, context: { params: { id: string } }) {
  if (!SUPABASE_READY) return NextResponse.json({ ok: false, error: 'Supabase未設定' }, { status: 503 });

  const { id } = context.params;
  const { supabaseServer } = await import('@/lib/supabase/server');

  const { data: existing } = await supabaseServer
    .from('bonno_submissions')
    .select('event_slug')
    .eq('id', id)
    .maybeSingle();
  if (!existing) return NextResponse.json({ ok: false, error: '投稿が見つかりません' }, { status: 404 });

  const { authorized } = await checkBonnoConsoleAuth(req, existing.event_slug as string);
  if (!authorized) return NextResponse.json({ ok: false, error: 'パスワードが違います' }, { status: 401 });

  const { error } = await supabaseServer
    .from('bonno_submissions')
    .update({ status: 'deleted', featured_at: null })
    .eq('id', id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  // 通報が残っていた場合は自動的に対応済み扱いにする（削除された投稿を通報一覧にいつまでも残さない）
  await supabaseServer
    .from('bonno_reports')
    .update({ status: 'reviewed', reviewed_at: new Date().toISOString(), reviewed_by: 'auto:submission_deleted' })
    .eq('submission_id', id)
    .eq('status', 'pending');

  return NextResponse.json({ ok: true });
}
