// PATCH /api/bonno/reports/[id] — 運営コンソールから通報を「対応済み」にする（投稿はそのまま。誤通報・確認済みの却下用）
// 投稿自体を非表示・削除する場合は /api/bonno/[id] 側の操作で行い、そちらも通報を自動的に対応済みにする。
import { NextRequest, NextResponse } from 'next/server';
import { checkBonnoConsoleAuth } from '@/lib/bonnoConsoleAuth';

const SUPABASE_READY = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

export async function PATCH(req: NextRequest, context: { params: { id: string } }) {
  if (!SUPABASE_READY) return NextResponse.json({ ok: false, error: 'Supabase未設定' }, { status: 503 });

  const { id } = context.params;
  const { supabaseServer } = await import('@/lib/supabase/server');

  const { data: existing } = await supabaseServer
    .from('bonno_reports')
    .select('event_slug')
    .eq('id', id)
    .maybeSingle();
  if (!existing) return NextResponse.json({ ok: false, error: '通報が見つかりません' }, { status: 404 });

  const { authorized } = await checkBonnoConsoleAuth(req, existing.event_slug as string);
  if (!authorized) return NextResponse.json({ ok: false, error: 'パスワードが違います' }, { status: 401 });

  const { error } = await supabaseServer
    .from('bonno_reports')
    .update({ status: 'reviewed', reviewed_at: new Date().toISOString(), reviewed_by: 'console' })
    .eq('id', id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
