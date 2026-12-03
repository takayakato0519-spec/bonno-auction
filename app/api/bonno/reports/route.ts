// /api/bonno/reports : 煩悩オークションの通報受け口（POSTのみ、公開）
// 参加者が「これはまずい」と思った投稿を運営に知らせる。会場のWi-Fiで匿名投稿されるため
// 認証はできない。reporter_session には bonno voter_token（localStorage由来）を渡してもらう。
import { NextRequest, NextResponse } from 'next/server';
import { notifyDiscord } from '@/lib/discord';
import { isRateLimited } from '@/lib/rateLimit';

const REASONS = ['inappropriate', 'personal_info', 'harassment', 'other'] as const;
const REASON_LABELS: Record<(typeof REASONS)[number], string> = {
  inappropriate: '不適切な内容',
  personal_info: '個人が特定できる情報が含まれる',
  harassment: '誹謗中傷・攻撃的な内容',
  other: 'その他',
};

export async function POST(req: NextRequest) {
  // 通報の連投（Discord通知の洪水・通報テーブルの水増し）を防ぐ
  if (isRateLimited(req, 'bonno_reports', 10 * 60_000, 5)) {
    return NextResponse.json({ ok: false, error: '通報が続きすぎています。しばらくしてから再度お試しください' }, { status: 429 });
  }

  const body = await req.json().catch(() => ({})) as {
    event_slug?: string; submission_id?: string; reason?: string; note?: string; reporter_session?: string;
  };
  const eventSlug = body.event_slug?.trim();
  const submissionId = body.submission_id?.trim();
  if (!eventSlug || !submissionId) {
    return NextResponse.json({ ok: false, error: 'event_slug・submission_id は必須です' }, { status: 400 });
  }
  if (!body.reason || !(REASONS as readonly string[]).includes(body.reason)) {
    return NextResponse.json({ ok: false, error: 'reason が不正です' }, { status: 400 });
  }

  const { supabaseServer } = await import('@/lib/supabase/server');

  // 対象の投稿が実在し、通報したイベントに属するかを確認する（他イベントの投稿IDを紛れ込ませない）
  const { data: submission } = await supabaseServer
    .from('bonno_submissions')
    .select('id, text, event_slug')
    .eq('id', submissionId)
    .eq('event_slug', eventSlug)
    .maybeSingle();
  if (!submission) {
    return NextResponse.json({ ok: false, error: '対象の投稿が見つかりません' }, { status: 404 });
  }

  const { error } = await supabaseServer.from('bonno_reports').insert({
    event_slug: eventSlug,
    submission_id: submissionId,
    reason: body.reason,
    note: body.note?.trim().slice(0, 200) || null,
    reporter_session: body.reporter_session?.trim() || null,
  });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const reasonLabel = REASON_LABELS[body.reason as (typeof REASONS)[number]];
  const snippet = (submission.text as string).slice(0, 40);
  notifyDiscord(
    `🚩 煩悩オークションの投稿が通報されました\n`
    + `イベント: ${eventSlug}\n`
    + `理由: ${reasonLabel}${body.note ? `\n${body.note}` : ''}\n`
    + `投稿: 「${snippet}${(submission.text as string).length > 40 ? '…' : ''}」\n`
    + `運営コンソール（/events/${eventSlug}/console）の「通報」から確認してください`
  );

  return NextResponse.json({ ok: true });
}
