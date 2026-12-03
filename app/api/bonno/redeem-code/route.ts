// POST /api/bonno/redeem-code : 会場配布の使い切りコードを本人のvoter_tokenに紐づける
// 別端末からの重複投票対策（routes.bonno_requires_voting_code = trueのイベントのみ）。
// 同じvoter_tokenからの再送信（同一端末でのリロード確認など）は許容し、
// 既に別のvoter_tokenに紐づいたコードの再利用だけを拒否する。
import { NextRequest, NextResponse } from 'next/server';
import { isRateLimited } from '@/lib/rateLimit';
import { resolveVoterToken, withVoterCookie } from '@/lib/bonnoVoterServer';

const SUPABASE_READY = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

export async function POST(req: NextRequest) {
  try {
    if (isRateLimited(req, 'bonno-redeem-code', 60_000, 30)) {
      return NextResponse.json({ ok: false, error: '操作が集中しています。少し待ってからお試しください' }, { status: 429 });
    }
    if (!SUPABASE_READY) {
      return NextResponse.json(
        { ok: false, error: 'Supabase未設定（ローカル確認モード）。.env.localにキーを設定してください' },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => ({})) as { event_slug?: string; code?: string; voter_token?: string };
    const eventSlug = body.event_slug?.trim();
    const code = body.code?.trim().toUpperCase();
    if (!eventSlug || !code) {
      return NextResponse.json({ ok: false, error: 'event_slug・code は必須です' }, { status: 400 });
    }

    const { token: voterToken, isNew } = resolveVoterToken(req, body.voter_token?.trim());

    const { supabaseServer } = await import('@/lib/supabase/server');
    const { data: row } = await supabaseServer
      .from('bonno_voting_codes')
      .select('id, redeemed_at, redeemed_voter_token')
      .eq('event_slug', eventSlug)
      .eq('code', code)
      .maybeSingle();

    if (!row) {
      return NextResponse.json({ ok: false, error: 'そのコードは見つかりません。入力し直してください' }, { status: 404 });
    }

    if (row.redeemed_at) {
      if (row.redeemed_voter_token === voterToken) {
        return withVoterCookie(NextResponse.json({ ok: true, already: true }), voterToken, isNew);
      }
      return NextResponse.json({ ok: false, error: 'このコードは既に使用されています' }, { status: 409 });
    }

    // .is('redeemed_at', null) を条件に含めることで、同時に2リクエストが来ても
    // 実際に更新できるのはどちらか一方だけになる（もう一方は0件更新＝下のdataがnull）
    const { data: updated, error: updateError } = await supabaseServer
      .from('bonno_voting_codes')
      .update({ redeemed_at: new Date().toISOString(), redeemed_voter_token: voterToken })
      .eq('id', row.id)
      .is('redeemed_at', null)
      .select('id')
      .maybeSingle();
    if (updateError) {
      return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
    }
    if (!updated) {
      return NextResponse.json({ ok: false, error: 'このコードは既に使用されています' }, { status: 409 });
    }

    return withVoterCookie(NextResponse.json({ ok: true, already: false }), voterToken, isNew);
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : 'unknown error' },
      { status: 400 }
    );
  }
}
