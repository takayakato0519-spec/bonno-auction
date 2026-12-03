# 煩悩オークション

ヒトマップで開発した煩悩オークション機能を、単独のNext.jsアプリとして切り出したソースです。
煩悩の投稿、投影ウォール、BONNO配分、集計、運営の承認・通報対応・参加コード発行を含みます。

## 起動
1. Node.js 20以降で `npm install`。
2. 新しいSupabaseプロジェクトに `supabase/schema.sql`、続いて `supabase/seed.sql` を実行。
3. `.env.example` を `.env.local` にコピーし、自分のプロジェクトの値に置き換える。
4. `npm run dev` を実行して http://localhost:3000/events/bonno を開く。
5. 運営は `/events/bonno/console` で `ADMIN_PASSWORD` を使用。開催前に承認モードと参加コードを確認。

## 画面
- `/events/bonno`: 投稿
- `/events/bonno/wall`: 投影
- `/events/bonno/invest`: BONNO投資
- `/events/bonno/board`: 集計
- `/events/bonno/console`: 運営（認証必須）

## 検証と運用上の制約
`npm run typecheck` と `npm run build` で検証できます。
新しいDBでの実際の運用検証は利用者側で行ってください。公開ソースには実データ、運営パスワード、元サイトの環境変数・履歴、会場写真を含めません。
Service roleキーはサーバー環境変数のみに置きます。RLSを無効にしたり、ブラウザにキーを渡したりしないでください。
レート制限はプロセスメモリに保持するため複数サーバーでは共有されません。BONNO配分と予算確認は複数クエリで行う既存実装のため、同時リクエストに対する厳密な原子性は保証しません。イベント運用前に共有レート制限・DBトランザクションなどを検討してください。

## 担当
システム開発: 加藤貴也 / ヒトマップ。企画の当日開催・現地運営への参加を示すものではありません。

## 利用条件
ソース公開用です。再配布・改変利用に関するライセンスは別途確認してください。
