'use client';

// ============================================================
// 煩悩オークション：運営コンソール
// ・投稿の一覧（3秒ポーリング、hidden含む全件）
// ・スポットライト指名/解除、非表示/戻す
// ・BONNO投資状況の要約（総投資額・現在の1位）とBONNO投資ボードへの導線
// ・参加用QRコード（印刷して受付に置ける）
// パスワードは初回入力後 sessionStorage に保持し、x-admin-password ヘッダで送る。
// ============================================================
import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { BonnoReport, BonnoSubmission, Route } from '@/lib/types';
import { colors, radii, shadows } from '@/lib/theme';

const REPORT_REASON_LABELS: Record<string, string> = {
  inappropriate: '不適切な内容',
  personal_info: '個人が特定できる',
  harassment: '誹謗中傷',
  other: 'その他',
};

const POLL_MS = 3000;
const STORAGE_KEY = 'bonno_console_password';

export default function BonnoConsole({ route }: { route: Route }) {
  const [password, setPassword] = useState('');
  const [authed, setAuthed] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [items, setItems] = useState<BonnoSubmission[]>([]);
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const [eventUrl, setEventUrl] = useState('');
  const [requiresCode, setRequiresCode] = useState(route.bonno_requires_voting_code ?? false);
  const [codeStats, setCodeStats] = useState<{ total: number; used: number } | null>(null);
  const [generateCount, setGenerateCount] = useState(50);
  const [generatedCodes, setGeneratedCodes] = useState<string[] | null>(null);
  const [codeOutputMode, setCodeOutputMode] = useState<'code' | 'url'>('code');
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeMsgError, setCodeMsgError] = useState<string | null>(null);
  const [isMasterAdmin, setIsMasterAdmin] = useState(false);
  const [uniqueVoters, setUniqueVoters] = useState(0);
  const [recentInvestments, setRecentInvestments] = useState<{ submission_id: string; submission_text: string; amount: number; created_at: string }[]>([]);
  const [consolePassword, setConsolePassword] = useState<string | null>(null);
  const [consolePasswordBusy, setConsolePasswordBusy] = useState(false);
  const [reports, setReports] = useState<BonnoReport[]>([]);
  const [showDeleted, setShowDeleted] = useState(false);

  const load = useCallback(async (pw: string) => {
    const res = await fetch(`/api/bonno?event_slug=${encodeURIComponent(route.event_slug ?? '')}`, {
      headers: { 'x-admin-password': pw },
    });
    const data = await res.json();
    if (!data.ok) return false;
    // is_master_admin はサーバーが認証成功時のみ含めるフィールド。件数ではなくこれで判定する
    // （以前は「投稿0件のイベントならどんなパスワードでも通ってしまう」バグがあった）
    if (!('is_master_admin' in data)) return false;
    const rows = (data.items as BonnoSubmission[]).slice().reverse(); // 新着順
    setItems(rows);
    setSpotlightId(data.spotlight_id ?? null);
    setIsMasterAdmin(Boolean(data.is_master_admin));
    setUniqueVoters(data.unique_voters ?? 0);
    setRecentInvestments(data.recent_investments ?? []);
    setReports(data.reports ?? []);
    return true;
  }, [route.event_slug]);

  // 初回：保存済みパスワードで自動ログインを試す
  useEffect(() => {
    setEventUrl(`${window.location.origin}/events/${route.event_slug}`);
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) {
      load(saved).then((ok) => {
        if (ok) { setPassword(saved); setAuthed(true); }
        else sessionStorage.removeItem(STORAGE_KEY);
      });
    }
  }, [load, route.event_slug]);

  useEffect(() => {
    if (!authed) return;
    const timer = setInterval(() => load(password), POLL_MS);
    return () => clearInterval(timer);
  }, [authed, password, load]);

  const login = async () => {
    setAuthError(null);
    const ok = await load(password);
    if (ok) {
      sessionStorage.setItem(STORAGE_KEY, password);
      setAuthed(true);
    } else {
      setAuthError('パスワードが違います');
    }
  };

  const loadCodeStats = useCallback(async (pw: string) => {
    const res = await fetch(`/api/bonno/codes?event_slug=${encodeURIComponent(route.event_slug ?? '')}`, {
      headers: { 'x-admin-password': pw },
    });
    const data = await res.json();
    if (data.ok) setCodeStats({ total: data.total, used: data.used });
  }, [route.event_slug]);

  useEffect(() => {
    if (!authed) return;
    loadCodeStats(password);
  }, [authed, password, loadCodeStats]);

  const loadConsolePassword = useCallback(async (pw: string) => {
    const res = await fetch(`/api/bonno/console-password?event_slug=${encodeURIComponent(route.event_slug ?? '')}`, {
      headers: { 'x-admin-password': pw },
    });
    const data = await res.json();
    if (data.ok) setConsolePassword(data.password ?? null);
  }, [route.event_slug]);

  useEffect(() => {
    if (!authed || !isMasterAdmin) return;
    loadConsolePassword(password);
  }, [authed, isMasterAdmin, password, loadConsolePassword]);

  const issueConsolePassword = async (action: 'issue' | 'clear') => {
    setConsolePasswordBusy(true);
    try {
      const res = await fetch('/api/bonno/console-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
        body: JSON.stringify({ event_slug: route.event_slug, action }),
      });
      const data = await res.json();
      if (data.ok) setConsolePassword(data.password ?? null);
    } finally {
      setConsolePasswordBusy(false);
    }
  };

  const toggleRequiresCode = async () => {
    const next = !requiresCode;
    setRequiresCode(next); // 楽観的更新。失敗時は下でロールバック
    const res = await fetch('/api/bonno/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
      body: JSON.stringify({ event_slug: route.event_slug, bonno_requires_voting_code: next }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) setRequiresCode(!next);
  };

  const generateCodes = async () => {
    setCodeBusy(true);
    setCodeMsgError(null);
    setGeneratedCodes(null);
    try {
      const res = await fetch('/api/bonno/codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
        body: JSON.stringify({ event_slug: route.event_slug, count: generateCount }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setCodeMsgError(data.error ?? 'コードの発行に失敗しました');
        return;
      }
      setGeneratedCodes(data.codes as string[]);
      loadCodeStats(password);
    } catch {
      setCodeMsgError('通信に失敗しました');
    } finally {
      setCodeBusy(false);
    }
  };

  const act = async (id: string, action: 'hide' | 'show' | 'spotlight' | 'unspotlight' | 'restore') => {
    await fetch(`/api/bonno/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
      body: JSON.stringify({ action }),
    });
    load(password);
  };

  // 非表示との違い：壁・投資ボード・この一覧のどこにも通常表示されなくなる（「削除済み」を開けば戻せる）
  const deleteSubmission = async (id: string, text: string) => {
    if (!confirm(`この投稿を削除しますか？\n「${text.slice(0, 30)}${text.length > 30 ? '…' : ''}」\n非表示と違い、通常の一覧にも出なくなります（「削除済み」から戻せます）。`)) return;
    await fetch(`/api/bonno/${id}`, {
      method: 'DELETE',
      headers: { 'x-admin-password': password },
    });
    load(password);
  };

  // 通報を「対応済み」にする（投稿は変更しない。誤通報や、すでに問題ないと判断した場合の却下用）
  const dismissReport = async (reportId: string) => {
    await fetch(`/api/bonno/reports/${reportId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
    });
    load(password);
  };

  if (!authed) {
    return (
      <main style={{ minHeight: '100dvh', background: colors.surfaceMuted, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ background: colors.surface, borderRadius: radii.lg, boxShadow: shadows.card, padding: '32px 28px', width: '100%', maxWidth: 380 }}>
          <h1 style={{ fontSize: 18, fontWeight: 800, color: colors.textPrimary, margin: '0 0 6px' }}>運営コンソール</h1>
          <p style={{ fontSize: 13, color: colors.textMuted, margin: '0 0 20px' }}>{route.title}</p>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && login()}
            placeholder="管理パスワード"
            style={{ width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: radii.md, border: `1px solid ${colors.border}`, fontSize: 16, marginBottom: 14 }}
          />
          {authError && <p style={{ fontSize: 13, color: colors.danger, margin: '0 0 12px' }}>{authError}</p>}
          <button
            onClick={login}
            style={{ width: '100%', padding: '13px 0', borderRadius: radii.pill, border: 'none', background: colors.primary, color: '#fff', fontSize: 15, fontWeight: 800, cursor: 'pointer' }}
          >
            入室する
          </button>
        </div>
      </main>
    );
  }

  const visibleCount = items.filter((it) => it.status === 'visible').length;
  const pendingItems = items.filter((it) => it.status === 'pending');
  const deletedItems = items.filter((it) => it.status === 'deleted');
  const otherItems = items.filter((it) => it.status !== 'pending' && it.status !== 'deleted');
  const totalBonno = items.reduce((sum, it) => sum + (it.total_bonno ?? 0), 0);
  const ranking = items
    .filter((it) => it.status === 'visible' && (it.total_bonno ?? 0) > 0)
    .slice()
    .sort((a, b) => (b.total_bonno ?? 0) - (a.total_bonno ?? 0));
  const topItem = ranking[0];
  const top3 = ranking.slice(0, 3);

  return (
    <main style={{ minHeight: '100dvh', background: colors.surfaceMuted, padding: '24px 16px 80px' }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <h1 style={{ fontSize: 20, fontWeight: 800, color: colors.textPrimary, margin: '0 0 4px' }}>
          運営コンソール
        </h1>
        <p style={{ fontSize: 13, color: colors.textMuted, margin: '0 0 20px' }}>{route.title}</p>

        {/* 通報：スクロールせずに気づけるよう、常にページ最上部に出す */}
        {reports.length > 0 && (
          <div style={{
            background: '#FDECEA',
            border: `2px solid ${colors.danger}`,
            borderRadius: radii.lg,
            padding: '16px 18px',
            marginBottom: 20,
          }}>
            <p style={{ fontSize: 14, fontWeight: 800, color: colors.danger, margin: '0 0 10px' }}>
              🚩 通報 {reports.length}件（未対応）
            </p>
            {reports.map((r) => {
              const target = items.find((it) => it.id === r.submission_id);
              return (
                <div key={r.id} style={{ background: '#fff', borderRadius: radii.md, padding: '12px 14px', marginBottom: 8 }}>
                  <p style={{ fontSize: 14, color: colors.textPrimary, lineHeight: 1.6, margin: '0 0 6px', whiteSpace: 'pre-wrap' }}>
                    「{r.submission_text}」
                  </p>
                  <p style={{ fontSize: 12, color: colors.textMuted, margin: '0 0 10px' }}>
                    理由：<strong style={{ color: colors.danger }}>{REPORT_REASON_LABELS[r.reason] ?? r.reason}</strong>
                    {r.note && <>{' ・ '}{r.note}</>}
                    {' ・ '}{new Date(r.created_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {target && target.status !== 'hidden' && (
                      <button onClick={() => act(r.submission_id, 'hide')}
                        style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: `1px solid ${colors.danger}`, background: 'transparent', color: colors.danger, cursor: 'pointer' }}>
                        非表示にする
                      </button>
                    )}
                    {target && (
                      <button onClick={() => deleteSubmission(r.submission_id, target.text)}
                        style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: 'none', background: colors.danger, color: '#fff', cursor: 'pointer' }}>
                        🗑 削除する
                      </button>
                    )}
                    <button onClick={() => dismissReport(r.id)}
                      style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: `1px solid ${colors.border}`, background: 'transparent', color: colors.textSecondary, cursor: 'pointer' }}>
                      問題なし（却下）
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 状況＋操作パネル */}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
          <div style={{ flex: '1 1 200px', background: colors.surface, borderRadius: radii.lg, boxShadow: shadows.card, padding: '16px 18px' }}>
            <p style={{ fontSize: 12, color: colors.textMuted, margin: '0 0 4px' }}>奉納された煩悩</p>
            <p style={{ fontSize: 28, fontWeight: 800, color: colors.textPrimary, margin: 0 }}>
              {items.length}<span style={{ fontSize: 13, fontWeight: 400, color: colors.textMuted }}> 件（表示中 {visibleCount}）</span>
            </p>
            <p style={{ fontSize: 13, color: colors.textSecondary, margin: '6px 0 0' }}>
              総投資 <strong style={{ color: colors.gold }}>{totalBonno} BONNO</strong>
              {topItem && (topItem.total_bonno ?? 0) > 0 && (
                <>
                  {' ・ 現在の1位：'}
                  <strong style={{ color: colors.gold }}>「{topItem.text.slice(0, 20)}{topItem.text.length > 20 ? '…' : ''}」</strong>
                  {`（${topItem.total_bonno} BONNO）`}
                </>
              )}
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <a href={`/events/${route.event_slug}/wall`} target="_blank" rel="noopener noreferrer"
                style={{ fontSize: 12, fontWeight: 700, color: colors.accent, textDecoration: 'none', border: `1px solid ${colors.accent}`, borderRadius: radii.pill, padding: '6px 14px' }}>
                投影ウォール ↗
              </a>
              <a href={`/events/${route.event_slug}/board`} target="_blank" rel="noopener noreferrer"
                style={{ fontSize: 12, fontWeight: 700, color: colors.purple, textDecoration: 'none', border: `1px solid ${colors.purple}`, borderRadius: radii.pill, padding: '6px 14px' }}>
                BONNO投資ボード ↗
              </a>
            </div>
          </div>
          <div style={{ background: colors.surface, borderRadius: radii.lg, boxShadow: shadows.card, padding: '14px 16px', textAlign: 'center' }}>
            {eventUrl && <QRCodeSVG value={eventUrl} size={96} fgColor={colors.textPrimary} />}
            <p style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary, margin: '6px 0 0' }}>参加用QR</p>
          </div>
        </div>

        {/* ランキングTOP3・投資アクティビティ */}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
          <div style={{ flex: '1 1 260px', background: colors.surface, borderRadius: radii.lg, boxShadow: shadows.card, padding: '16px 18px' }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: colors.textMuted, margin: '0 0 10px' }}>
              🏆 ランキング TOP3 ・ 参加人数の目安 <strong style={{ color: colors.textPrimary }}>{uniqueVoters}</strong> 人
            </p>
            {top3.length === 0 ? (
              <p style={{ fontSize: 13, color: colors.textFaint, margin: 0 }}>まだ投資がありません</p>
            ) : top3.map((it, i) => (
              <p key={it.id} style={{ fontSize: 13, color: colors.textSecondary, margin: '0 0 6px', lineHeight: 1.6 }}>
                <strong style={{ color: colors.gold }}>{i + 1}位</strong>
                {' 「'}{it.text.slice(0, 24)}{it.text.length > 24 ? '…' : ''}{'」'}
                <strong style={{ color: colors.gold }}>{' '}{it.total_bonno} BONNO</strong>
              </p>
            ))}
          </div>
          <div style={{ flex: '1 1 260px', background: colors.surface, borderRadius: radii.lg, boxShadow: shadows.card, padding: '16px 18px', maxHeight: 220, overflowY: 'auto' }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: colors.textMuted, margin: '0 0 10px' }}>
              📈 直近の投資アクティビティ
            </p>
            {recentInvestments.length === 0 ? (
              <p style={{ fontSize: 13, color: colors.textFaint, margin: 0 }}>まだ投資がありません</p>
            ) : recentInvestments.map((r, i) => (
              <p key={`${r.submission_id}-${r.created_at}-${i}`} style={{ fontSize: 12, color: colors.textSecondary, margin: '0 0 6px', lineHeight: 1.6 }}>
                {new Date(r.created_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}
                {' ・ +'}{r.amount} BONNO {'→「'}{r.submission_text.slice(0, 18)}{r.submission_text.length > 18 ? '…' : ''}{'」'}
              </p>
            ))}
          </div>
        </div>

        {/* 使い切りコードによる重複投票対策：別端末からの再投票を防ぐ */}
        <div style={{ background: colors.surface, borderRadius: radii.lg, boxShadow: shadows.card, padding: '16px 18px', marginBottom: 20 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 700, color: colors.textPrimary, cursor: 'pointer' }}>
            <input type="checkbox" checked={requiresCode} onChange={toggleRequiresCode} style={{ width: 18, height: 18 }} />
            BONNO投資に会場配布コードを必須にする
          </label>
          <p style={{ fontSize: 12, color: colors.textMuted, lineHeight: 1.7, margin: '8px 0 0' }}>
            ONにすると、投資を始める前に下で発行したコードの入力が必要になります（1コード＝1人。使用済みコードは他の端末で使えません）。
          </p>
          {codeStats && (
            <p style={{ fontSize: 13, color: colors.textSecondary, margin: '10px 0 0' }}>
              発行済み <strong>{codeStats.total}</strong> 件 ・ 使用済み <strong style={{ color: colors.gold }}>{codeStats.used}</strong> 件
            </p>
          )}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
            <input
              type="number"
              min={1}
              max={500}
              value={generateCount}
              onChange={(e) => setGenerateCount(Number(e.target.value))}
              style={{ width: 80, padding: '8px 10px', borderRadius: radii.md, border: `1px solid ${colors.border}`, fontSize: 14 }}
            />
            <button
              onClick={generateCodes}
              disabled={codeBusy}
              style={{ fontSize: 12, fontWeight: 700, padding: '8px 16px', borderRadius: radii.pill, border: 'none', background: colors.primary, color: '#fff', cursor: codeBusy ? 'default' : 'pointer' }}
            >
              {codeBusy ? '発行中…' : 'コードを発行する'}
            </button>
          </div>
          {codeMsgError && <p style={{ fontSize: 13, color: colors.danger, margin: '10px 0 0' }}>{codeMsgError}</p>}
          {generatedCodes && (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <p style={{ fontSize: 12, color: colors.textMuted, margin: 0 }}>
                  発行したコード（{generatedCodes.length}件）。コピーして印刷・配布してください。
                </p>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    onClick={() => setCodeOutputMode('code')}
                    style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: radii.pill, border: `1px solid ${colors.border}`, background: codeOutputMode === 'code' ? colors.primary : 'transparent', color: codeOutputMode === 'code' ? '#fff' : colors.textSecondary, cursor: 'pointer' }}
                  >
                    コードのみ
                  </button>
                  <button
                    onClick={() => setCodeOutputMode('url')}
                    style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: radii.pill, border: `1px solid ${colors.border}`, background: codeOutputMode === 'url' ? colors.primary : 'transparent', color: codeOutputMode === 'url' ? '#fff' : colors.textSecondary, cursor: 'pointer' }}
                  >
                    QR用URL
                  </button>
                </div>
              </div>
              {codeOutputMode === 'url' && (
                <p style={{ fontSize: 11, color: colors.textFaint, margin: '0 0 8px' }}>
                  1行ずつQRコード化すれば、スキャンするだけでコード入力が自動で済みます（外部のQR一括生成ツールに貼り付けてください）。
                </p>
              )}
              <textarea
                readOnly
                value={generatedCodes.map((code) => codeOutputMode === 'url'
                  ? `${eventUrl}/invest?code=${code}`
                  : code
                ).join('\n')}
                rows={8}
                style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: radii.md, border: `1px solid ${colors.border}`, fontSize: 13, fontFamily: 'monospace' }}
                onFocus={(e) => e.currentTarget.select()}
              />
            </div>
          )}
        </div>

        {/* このイベント専用の運営コンソールパスワード（マスター管理者のみ発行・確認できる） */}
        {isMasterAdmin && (
          <div style={{ background: colors.surface, borderRadius: radii.lg, boxShadow: shadows.card, padding: '16px 18px', marginBottom: 20 }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: colors.textPrimary, margin: '0 0 8px' }}>
              🔑 このイベント専用の運営コンソールパスワード
            </p>
            <p style={{ fontSize: 12, color: colors.textMuted, lineHeight: 1.7, margin: '0 0 10px' }}>
              サイト全体の管理パスワードとは別に発行できます。煩悩オークション専門の運営に渡せば、
              このイベントのコンソール（本パネル・投稿の非表示/スポットライト・コード発行）だけを操作でき、
              他のイベントやサイト全体の管理機能には触れません。
            </p>
            {consolePassword ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <code style={{ fontSize: 15, fontWeight: 800, letterSpacing: 2, padding: '8px 14px', borderRadius: radii.md, background: colors.surfaceMuted, color: colors.textPrimary }}>
                  {consolePassword}
                </code>
                <button
                  onClick={() => issueConsolePassword('issue')}
                  disabled={consolePasswordBusy}
                  style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: `1px solid ${colors.border}`, background: 'transparent', color: colors.textSecondary, cursor: 'pointer' }}
                >
                  再発行
                </button>
                <button
                  onClick={() => issueConsolePassword('clear')}
                  disabled={consolePasswordBusy}
                  style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: `1px solid ${colors.danger}`, background: 'transparent', color: colors.danger, cursor: 'pointer' }}
                >
                  失効させる
                </button>
              </div>
            ) : (
              <button
                onClick={() => issueConsolePassword('issue')}
                disabled={consolePasswordBusy}
                style={{ fontSize: 12, fontWeight: 700, padding: '8px 16px', borderRadius: radii.pill, border: 'none', background: colors.primary, color: '#fff', cursor: consolePasswordBusy ? 'default' : 'pointer' }}
              >
                {consolePasswordBusy ? '発行中…' : '専用パスワードを発行する'}
              </button>
            )}
          </div>
        )}

        {/* 承認待ち（事前確認モードのイベントのみ発生。まだ壁に出ていない） */}
        {pendingItems.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            <p style={{ fontSize: 13, fontWeight: 800, color: colors.gold, margin: '0 0 8px' }}>
              ⏳ 承認待ち {pendingItems.length}件（まだ壁に出ていません）
            </p>
            {pendingItems.map((it) => (
              <div key={it.id} style={{
                background: colors.surface,
                borderRadius: radii.md,
                boxShadow: shadows.card,
                padding: '14px 16px',
                marginBottom: 10,
                border: `2px solid ${colors.gold}`,
              }}>
                <p style={{ fontSize: 15, color: colors.textPrimary, lineHeight: 1.7, margin: '0 0 6px', whiteSpace: 'pre-wrap' }}>{it.text}</p>
                <p style={{ fontSize: 12, color: colors.textMuted, margin: '0 0 10px' }}>
                  {it.nickname ?? '匿名'}
                  {' ・ '}{new Date(it.created_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button onClick={() => act(it.id, 'show')}
                    style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: 'none', background: colors.primary, color: '#fff', cursor: 'pointer' }}>
                    ✓ 承認して壁に出す
                  </button>
                  <button onClick={() => act(it.id, 'hide')}
                    style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: `1px solid ${colors.danger}`, background: 'transparent', color: colors.danger, cursor: 'pointer' }}>
                    却下する
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 投稿リスト（新着順） */}
        {otherItems.length === 0 ? (
          pendingItems.length === 0 && <p style={{ fontSize: 14, color: colors.textMuted, textAlign: 'center', padding: '40px 0' }}>まだ投稿はありません</p>
        ) : otherItems.map((it) => {
          const isSpot = it.id === spotlightId;
          const isHidden = it.status === 'hidden';
          const reportCount = it.pending_report_count ?? 0;
          return (
            <div key={it.id} style={{
              background: colors.surface,
              borderRadius: radii.md,
              boxShadow: shadows.card,
              padding: '14px 16px',
              marginBottom: 10,
              opacity: isHidden ? 0.55 : 1,
              border: reportCount > 0 ? `2px solid ${colors.danger}` : (isSpot ? `2px solid ${colors.gold}` : `1px solid ${colors.borderSoft}`),
            }}>
              <p style={{ fontSize: 15, color: colors.textPrimary, lineHeight: 1.7, margin: '0 0 6px', whiteSpace: 'pre-wrap' }}>{it.text}</p>
              <p style={{ fontSize: 12, color: colors.textMuted, margin: '0 0 10px' }}>
                {it.nickname ?? '匿名'}
                {' ・ '}{new Date(it.created_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}
                {(it.total_bonno ?? 0) > 0 && <span style={{ color: colors.gold, fontWeight: 700 }}>{' ・ '}💰 {it.total_bonno} BONNO</span>}
                {isSpot && <span style={{ color: colors.gold, fontWeight: 800 }}>{' ・ '}🔦 スポットライト中</span>}
                {isHidden && <span style={{ color: colors.danger, fontWeight: 700 }}>{' ・ '}非表示中</span>}
                {reportCount > 0 && <span style={{ color: colors.danger, fontWeight: 800 }}>{' ・ '}🚩 通報 {reportCount}件</span>}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!isHidden && (isSpot ? (
                  <button onClick={() => act(it.id, 'unspotlight')}
                    style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: 'none', background: colors.gold, color: '#fff', cursor: 'pointer' }}>
                    スポットライト解除
                  </button>
                ) : (
                  <button onClick={() => act(it.id, 'spotlight')}
                    style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: `1px solid ${colors.gold}`, background: 'transparent', color: colors.gold, cursor: 'pointer' }}>
                    🔦 スポットライト
                  </button>
                ))}
                {isHidden ? (
                  <button onClick={() => act(it.id, 'show')}
                    style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: `1px solid ${colors.primary}`, background: 'transparent', color: colors.primary, cursor: 'pointer' }}>
                    表示に戻す
                  </button>
                ) : (
                  <button onClick={() => act(it.id, 'hide')}
                    style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: `1px solid ${colors.danger}`, background: 'transparent', color: colors.danger, cursor: 'pointer' }}>
                    非表示にする
                  </button>
                )}
                <button onClick={() => deleteSubmission(it.id, it.text)}
                  style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: radii.pill, border: 'none', background: colors.danger, color: '#fff', cursor: 'pointer' }}>
                  🗑 削除する
                </button>
              </div>
            </div>
          );
        })}

        {/* 削除済み：誤削除の確認・復元用。普段は畳んでおき、一覧を圧迫しない */}
        {deletedItems.length > 0 && (
          <div style={{ marginTop: 24 }}>
            <button
              onClick={() => setShowDeleted((v) => !v)}
              style={{ fontSize: 12, fontWeight: 700, color: colors.textMuted, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
            >
              {showDeleted ? '▲' : '▼'} 削除済み（{deletedItems.length}件）
            </button>
            {showDeleted && deletedItems.map((it) => (
              <div key={it.id} style={{
                background: colors.surfaceMuted,
                borderRadius: radii.md,
                padding: '12px 14px',
                marginTop: 8,
                opacity: 0.7,
              }}>
                <p style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 1.6, margin: '0 0 8px', whiteSpace: 'pre-wrap' }}>{it.text}</p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <p style={{ fontSize: 11, color: colors.textMuted, margin: 0 }}>
                    {it.nickname ?? '匿名'}{' ・ '}{new Date(it.created_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                  <button onClick={() => act(it.id, 'restore')}
                    style={{ fontSize: 11, fontWeight: 700, padding: '4px 12px', borderRadius: radii.pill, border: `1px solid ${colors.primary}`, background: 'transparent', color: colors.primary, cursor: 'pointer' }}>
                    元に戻す
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
