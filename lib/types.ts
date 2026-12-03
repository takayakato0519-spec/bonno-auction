export interface Route {
  id: string;
  created_at: string;
  title: string;
  description: string | null;
  trace_ids: string[];   // 順序付き。歩く順番＝配列の順番
  nickname: string | null;
  user_id: string | null;
  session_code: string | null;
  is_deleted: boolean;
  deleted_at: string | null;
  deleted_by: string | null;
  sponsor_name: string | null;  // 協賛企業名（手動設定、決済は伴わない）
  sponsor_url: string | null;

  // イベント専用ページ（/events/[event_slug]）。event_slugが入っている行だけが公開イベントとして扱われる
  event_slug: string | null;
  event_cover_url: string | null;
  event_starts_at: string | null;
  event_ends_at: string | null;
  event_area: string | null;
  event_mode: string;              // 'route'（事前ルート型） | 'relay'（発見連鎖型） | 'bonno'（煩悩オークション型）
  event_session_code: string | null; // relay型イベントの参加者投稿を束ねるsession_code

  // スタート・ゴール地点（relay型は投稿ルートが事前に決まっていないため、運営がピンだけ先に設定できるようにする）
  event_start_lat: number | null;
  event_start_lng: number | null;
  event_start_label: string | null;
  event_end_lat: number | null;
  event_end_lng: number | null;
  event_end_label: string | null;
  event_waypoints: { lat: number; lng: number; label: string }[] | null; // スタート→経由地点→ゴールの順で経路線を描くための中継地点

  event_fee: string | null;          // 参加費（自由記述。例：「無料」「500円（当日徴収）」）
  event_meeting_info: string | null; // 集合場所・持ち物・注意事項などの自由記述
  event_photo_urls: string[] | null; // イベント紹介用の複数枚写真（[0]がヒーロー画像として使われる）

  is_public_recommendation: boolean; // ログインユーザーが「おすすめルート」として公開申請したか
  review_status: string | null;      // null | 'pending' | 'approved' | 'rejected'（運営承認）
  highlights: string | null;         // 見どころ・おすすめポイント（自由記述）

  bonno_requires_moderation: boolean; // 煩悩投稿(event_mode='bonno')を、承認するまで壁に出さないか（学校等での利用時にON推奨）
  bonno_requires_voting_code: boolean; // BONNO投資に会場配布の使い切りコードを必須にするか（別端末からの重複投票対策）
  bonno_console_password: string | null; // このイベント専用の運営コンソールパスワード（未発行はnull。サイト全体のADMIN_PASSWORDとは別枠）
}

export interface BonnoVotingCode {
  id: string;
  event_slug: string;
  code: string;
  redeemed_at: string | null;
  redeemed_voter_token: string | null;
  created_at: string;
}

export interface BonnoSubmission {
  id: string;
  event_slug: string;          // routes.event_slug と対応
  text: string;                // 煩悩本文（最大100字）
  nickname: string | null;
  status: 'visible' | 'hidden' | 'pending' | 'deleted'; // pending = 事前確認モードのイベントで、運営が承認するまで壁に出ない。deleted = 運営コンソールから削除済み（壁・投資ボードには一切出ない）
  featured_at: string | null;  // スポットライト指名時刻（NULL=非指名）
  intensity_score: number | null; // 1〜5 切実さ（廃止済みAI分析の名残。未使用）
  ai_keywords: string[] | null;   // ワードクラウド用キーワード（廃止済みAI分析の名残。未使用）
  analyzed_at: string | null;
  created_at: string;
  total_bonno?: number;        // DB列ではなくAPIレスポンス上の派生値：bonno_investmentsの合計投資額
  pending_report_count?: number; // DB列ではなくAPIレスポンス上の派生値：未対応の通報件数（運営コンソール専用）
}

export interface BonnoReport {
  id: string;
  event_slug: string;
  submission_id: string;
  reason: 'inappropriate' | 'personal_info' | 'harassment' | 'other';
  note: string | null;
  reporter_session: string | null;
  status: 'pending' | 'reviewed';
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  submission_text?: string; // APIレスポンス上の派生値：対象投稿の本文
}

export interface BonnoInvestment {
  id: string;
  event_slug: string;
  submission_id: string;
  voter_token: string;
  amount: number;
  created_at: string;
}