'use client';

// ============================================================
// 煩悩オークション：通報ボタン（参加者向け・共通部品）
// 個人が特定できる内容・誹謗中傷など、その場にいる参加者が一番早く気づける。
// 通報は匿名（bonno voter_token）で送信し、運営コンソールに即座にDiscord通知が飛ぶ。
// BonnoInvest（投資一覧）・BonnoWall（タップ時の拡大表示）から使う。
// ============================================================
import { useState } from 'react';

const REASONS: { value: string; label: string }[] = [
  { value: 'inappropriate', label: '不適切な内容' },
  { value: 'personal_info', label: '個人が特定できる' },
  { value: 'harassment', label: '誹謗中傷' },
  { value: 'other', label: 'その他' },
];

export default function BonnoReportButton({
  eventSlug,
  submissionId,
  voterToken,
  variant = 'light',
}: {
  eventSlug: string;
  submissionId: string;
  voterToken: string | null;
  variant?: 'light' | 'dark'; // dark = BonnoWallの黒背景用
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dark = variant === 'dark';
  const mutedColor = dark ? '#8F8770' : '#9CA3AF';
  const textColor = dark ? '#E8E0CC' : '#374151';
  const borderColor = dark ? 'rgba(232, 224, 204, 0.25)' : '#E5E7EB';

  if (done) {
    return <p style={{ fontSize: 11, color: mutedColor, margin: '6px 0 0' }}>通報しました。ご協力ありがとうございます</p>;
  }

  if (!open) {
    return (
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        style={{
          fontSize: 11,
          color: mutedColor,
          background: 'none',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          textDecoration: 'underline',
          marginTop: 6,
        }}
      >
        🚩 通報する
      </button>
    );
  }

  const submit = async () => {
    if (!reason || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/bonno/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_slug: eventSlug,
          submission_id: submissionId,
          reason,
          note: note.trim() || undefined,
          reporter_session: voterToken ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? '通報に失敗しました');
        return;
      }
      setDone(true);
    } catch {
      setError('通信に失敗しました');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        marginTop: 8,
        padding: '10px 12px',
        borderRadius: 8,
        border: `1px solid ${borderColor}`,
        background: dark ? 'rgba(232, 224, 204, 0.05)' : '#F9FAFB',
      }}
    >
      <p style={{ fontSize: 11, color: textColor, margin: '0 0 8px', fontWeight: 700 }}>この投稿を通報しますか？</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {REASONS.map((r) => (
          <button
            key={r.value}
            onClick={() => setReason(r.value)}
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: 999,
              border: `1px solid ${reason === r.value ? '#D46A5C' : borderColor}`,
              background: reason === r.value ? '#D46A5C' : 'transparent',
              color: reason === r.value ? '#fff' : mutedColor,
              cursor: 'pointer',
            }}
          >
            {r.label}
          </button>
        ))}
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 200))}
        placeholder="補足があれば（任意）"
        style={{
          width: '100%',
          boxSizing: 'border-box',
          fontSize: 12,
          padding: '6px 8px',
          borderRadius: 6,
          border: `1px solid ${borderColor}`,
          marginBottom: 8,
          background: dark ? 'transparent' : '#fff',
          color: textColor,
        }}
      />
      {error && <p style={{ fontSize: 11, color: '#D46A5C', margin: '0 0 8px' }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          onClick={submit}
          disabled={!reason || submitting}
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: '6px 14px',
            borderRadius: 999,
            border: 'none',
            background: !reason || submitting ? '#D1D5DB' : '#D46A5C',
            color: '#fff',
            cursor: !reason || submitting ? 'default' : 'pointer',
          }}
        >
          {submitting ? '送信中…' : '通報を送る'}
        </button>
        <button
          onClick={() => setOpen(false)}
          style={{ fontSize: 11, color: mutedColor, background: 'none', border: 'none', cursor: 'pointer' }}
        >
          やめる
        </button>
      </div>
    </div>
  );
}
