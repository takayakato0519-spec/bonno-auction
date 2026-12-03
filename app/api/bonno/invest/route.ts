// ============================================================
// /api/bonno/invest : BONNO投資（参加者が共感した煩悩に持ち点を配分する）
//   POST ... 投資を1件記録（voter_tokenごとの予算超過は拒否）
//   GET  ... voter_tokenの予算状態（残り予算・配分内訳）を取得
// bonno_investments はRLSポリシーなし（service role経由のみ）のため、
// 読み書きは必ずこのRoute Handlerを通る。
//
// voter_tokenの解決はlib/bonnoVoterServer.tsに集約（httpOnly cookieを正として使う）。
// さらに、routes.bonno_requires_voting_code = true のイベントでは、
// 会場配布の使い切りコードを先に /api/bonno/redeem-code で認証していないと投資できない
// （voter_tokenだけでは別端末からの重複投票を防げないため）。
// ============================================================
import { NextRequest, NextResponse } from 'next/server';
import { isRateLimited } from '@/lib/rateLimit';
import { resolveVoterToken, withVoterCookie } from '@/lib/bonnoVoterServer';

// 参加者側UI（BonnoWall/BonnoInvest）がGETを高頻度ポーリングして残り予算を表示する。
// supabaseServer（無印）だとNext.jsのfetchキャッシュに乗り、投資直後でも古い残高が
// 返り続けることがある（lib/supabase/server.tsのコメント・/api/bonnoと同じ事象）。
// POST側の予算超過チェックも同じ理由で常に最新読み取りが必要。
export const dynamic = 'force-dynamic';

const SUPABASE_READY = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

// 1参加者あたりの持ち点。1タップの配分単位は10 BONNO固定（参加者側UIと対応）。
const BONNO_BUDGET = 100;

async function getServerClient() {
  const { supabaseServerFresh } = await import('@/lib/supabase/server');
  return supabaseServerFresh;
}

async function spentBy(voterToken: string, eventSlug: string): Promise<number> {
  const supabaseServer = await getServerClient();
  const { data } = await supabaseServer
    .from('bonno_investments')
    .select('amount')
    .eq('event_slug', eventSlug)
    .eq('voter_token', voterToken);
  return (data ?? []).reduce((sum, row) => sum + (row.amount as number), 0);
}

// コード必須イベントで、このvoter_tokenがコードを認証済みかどうか
async function hasRedeemedCode(voterToken: string, eventSlug: string): Promise<boolean> {
  const supabaseServer = await getServerClient();
  const { data } = await supabaseServer
    .from('bonno_voting_codes')
    .select('id')
    .eq('event_slug', eventSlug)
    .eq('redeemed_voter_token', voterToken)
    .limit(1)
    .maybeSingle();
  return Boolean(data);
}

export async function POST(req: NextRequest) {
  try {
    // 予算はvoter_tokenごとに上限があるが、token自体は誰でも量産できるためIP側でも縛る。
    // 会場Wi-Fi（NAT）では大勢が同じIPになるため、大幅に余裕を持たせた値（毎分120回）にする
    if (isRateLimited(req, 'bonno-invest', 60_000, 120)) {
      return NextResponse.json({ ok: false, error: '操作が集中しています。少し待ってからお試しください' }, { status: 429 });
    }

    if (!SUPABASE_READY) {
      return NextResponse.json(
        { ok: false, error: 'Supabase未設定（ローカル確認モード）。.env.localにキーを設定してください' },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => ({})) as {
      event_slug?: string; submission_id?: string; voter_token?: string; amount?: number;
    };
    const eventSlug = body.event_slug?.trim();
    const submissionId = body.submission_id?.trim();
    const amount = Number(body.amount);
    if (!eventSlug || !submissionId || !Number.isInteger(amount) || amount <= 0) {
      return NextResponse.json(
        { ok: false, error: 'event_slug・submission_id・amount（正の整数）は必須です' },
        { status: 400 }
      );
    }

    const { token: voterToken, isNew } = resolveVoterToken(req, body.voter_token?.trim());

    const supabaseServer = await getServerClient();

    // 対象イベントの visible な投稿にのみ投資できる
    const { data: submission } = await supabaseServer
      .from('bonno_submissions')
      .select('id, event_slug, status')
      .eq('id', submissionId)
      .maybeSingle();
    if (!submission || submission.event_slug !== eventSlug || submission.status !== 'visible') {
      return NextResponse.json({ ok: false, error: 'この煩悩は見つかりません' }, { status: 404 });
    }

    const { data: route } = await supabaseServer
      .from('routes')
      .select('bonno_requires_voting_code')
      .eq('event_slug', eventSlug)
      .maybeSingle();
    if (route?.bonno_requires_voting_code && !(await hasRedeemedCode(voterToken, eventSlug))) {
      return withVoterCookie(NextResponse.json(
        { ok: false, error: '先に配布されたコードを入力してください', code_required: true },
        { status: 403 }
      ), voterToken, isNew);
    }

    const spent = await spentBy(voterToken, eventSlug);
    if (spent + amount > BONNO_BUDGET) {
      return withVoterCookie(NextResponse.json(
        { ok: false, error: `残り予算が足りません（残り${Math.max(BONNO_BUDGET - spent, 0)} BONNO）` },
        { status: 400 }
      ), voterToken, isNew);
    }

    const { data: insertedRow, error: insertError } = await supabaseServer
      .from('bonno_investments')
      .insert({ event_slug: eventSlug, submission_id: submissionId, voter_token: voterToken, amount })
      .select('id')
      .single();
    if (insertError) {
      return NextResponse.json({ ok: false, error: insertError.message }, { status: 500 });
    }

    // spentBy確認とinsertの間はアトミックではないため、同時多重リクエストで予算を
    // わずかに超過できてしまう可能性がある。挿入後に実際の合計を再計算し、
    // 超過していれば今回分だけ取り消す（他の同時リクエストは自分の分を各自チェックする）
    const actualSpent = await spentBy(voterToken, eventSlug);
    if (actualSpent > BONNO_BUDGET) {
      await supabaseServer.from('bonno_investments').delete().eq('id', insertedRow.id);
      return withVoterCookie(NextResponse.json(
        { ok: false, error: `残り予算が足りません（残り${Math.max(BONNO_BUDGET - spent, 0)} BONNO）` },
        { status: 400 }
      ), voterToken, isNew);
    }

    const { data: totalRows } = await supabaseServer
      .from('bonno_investments')
      .select('amount')
      .eq('submission_id', submissionId);
    const submissionTotal = (totalRows ?? []).reduce((sum, row) => sum + (row.amount as number), 0);
    const newSpent = actualSpent;

    return withVoterCookie(NextResponse.json({
      ok: true,
      spent: newSpent,
      remaining: BONNO_BUDGET - newSpent,
      submission_total: submissionTotal,
    }), voterToken, isNew);
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : 'unknown error' },
      { status: 400 }
    );
  }
}

export async function GET(req: NextRequest) {
  const eventSlug = req.nextUrl.searchParams.get('event_slug');
  const clientToken = req.nextUrl.searchParams.get('voter_token');
  if (!eventSlug || !clientToken) {
    return NextResponse.json({ ok: false, error: 'event_slug・voter_token は必須です' }, { status: 400 });
  }
  const { token: voterToken, isNew } = resolveVoterToken(req, clientToken);
  if (!SUPABASE_READY) {
    return NextResponse.json({
      ok: true, budget: BONNO_BUDGET, spent: 0, remaining: BONNO_BUDGET, allocations: [],
      code_required: false, code_verified: false,
    });
  }

  const supabaseServer = await getServerClient();

  const { data: route } = await supabaseServer
    .from('routes')
    .select('bonno_requires_voting_code')
    .eq('event_slug', eventSlug)
    .maybeSingle();
  const codeRequired = Boolean(route?.bonno_requires_voting_code);
  const codeVerified = codeRequired ? await hasRedeemedCode(voterToken, eventSlug) : true;

  const { data, error } = await supabaseServer
    .from('bonno_investments')
    .select('submission_id, amount')
    .eq('event_slug', eventSlug)
    .eq('voter_token', voterToken);
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const allocationMap = new Map<string, number>();
  for (const row of data ?? []) {
    const submissionId = row.submission_id as string;
    allocationMap.set(submissionId, (allocationMap.get(submissionId) ?? 0) + (row.amount as number));
  }
  const allocations = [...allocationMap.entries()].map(([submission_id, amount]) => ({ submission_id, amount }));
  const spent = allocations.reduce((sum, a) => sum + a.amount, 0);

  return withVoterCookie(NextResponse.json({
    ok: true,
    budget: BONNO_BUDGET,
    spent,
    remaining: BONNO_BUDGET - spent,
    allocations,
    code_required: codeRequired,
    code_verified: codeVerified,
  }), voterToken, isNew);
}
