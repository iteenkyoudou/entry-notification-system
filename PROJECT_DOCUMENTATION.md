# 「今着いた。」プロジェクト完成記録

## プロジェクト概要

**プロジェクト名**: 「今着いた。」入退室通知システム
**完成日**: 2025年10月21日
**開発者**: トップステア株式会社 鈴木岳史
**目的**: 塾・習い事教室向けの入退室通知SaaS（月額1,300円）

---

## システム構成

### 1. バックエンド（API）

**サービス**: Cloudflare Workers
**URL**: https://entry-notification.iteenkyoudou.workers.dev
**デプロイアカウント**: iteenkyoudou@gmail.com
**ソースコード**: `/api/notify.js`
**設定ファイル**: `/api/wrangler.toml`

#### Workers設定
- **Worker名**: entry-notification
- **メインファイル**: notify.js
- **互換性日付**: 2024-01-01

### 2. データベース

**サービス**: Cloudflare D1（SQLite）
**データベース名**: entry-notification-db
**データベースID**: `3a72691f-3914-43ae-b81b-bbbf8547af30`
**作成日**: 2025年10月10日
**スキーマファイル**: `/schema.sql`

#### データベース構造
- **students** テーブル: 生徒情報（ID、名前、フリガナ、保護者メール、保護者名）
- **entry_logs** テーブル: 入室履歴
- **exit_logs** テーブル: 退室履歴
- **tenants** テーブル: マルチテナント用テナント情報
- **subscriptions** テーブル: サブスクリプション管理（Stripe連携）

### 3. フロントエンド

**サービス**: Cloudflare Pages
**プロジェクト名**: entry-notification
**本番URL**: https://entry-notification.pages.dev
**エイリアスURL**: https://main.entry-notification.pages.dev
**デプロイアカウント**: iteenkyoudou@gmail.com
**ソースコード**: `/public/` ディレクトリ

#### 主要ページ
- `index.html` - ランディングページ
- `signup.html` - 新規登録
- `login.html` - ログイン
- `admin.html` - 管理画面
- `entry.html` - 入退室画面
- `print-cards.html` - IDカード印刷
- `tokusho.html` - 特定商取引法
- `privacy.html` - プライバシーポリシー

### 4. メール送信サービス

**サービス**: Resend
**公式サイト**: https://resend.com/
**ログインアカウント**: iteenkyoudou@gmail.com
**用途**: 入退室通知メール、お問い合わせメール送信

#### Resend設定
- **送信元メールアドレス**: noreply@imachakita.com
- **APIキー**: 環境変数 `RESEND_API_KEY` に設定済み
- **ドメイン認証**: imachakita.com

### 5. 決済サービス

**サービス**: Stripe
**公式サイト**: https://stripe.com/
**ダッシュボード**: https://dashboard.stripe.com/
**ログインアカウント**: iteenkyoudou@gmail.com
**本番モード**: 有効

#### Stripe設定

**本番環境の価格ID（Price ID）**:
- 価格ID: `price_1SKc2HGj7n3sbDYY8XhdTrZ0`
- 金額: 1,300円/月（税込）
- 商品名: 「今着いた。」有料プラン

**Webhook設定**:
- エンドポイント: https://entry-notification.iteenkyoudou.workers.dev/webhook
- イベント: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`
- Webhook署名シークレット: 環境変数 `STRIPE_WEBHOOK_SECRET` に設定済み

**Customer Portal**:
- 有効化済み
- サブスクリプション解約/変更が可能

---

## 環境変数とシークレット

すべての環境変数は Cloudflare Workers の Secrets として設定済み。

### 設定済みシークレット一覧

```bash
# APIのシークレット一覧確認
cd api
wrangler secret list
```

| シークレット名 | 用途 | 設定方法 |
|--------------|------|---------|
| `RESEND_API_KEY` | Resend APIキー | `wrangler secret put RESEND_API_KEY` |
| `FROM_EMAIL` | 送信元メールアドレス (noreply@imachakita.com) | `wrangler secret put FROM_EMAIL` |
| `STRIPE_SECRET_KEY` | Stripe本番シークレットキー | `wrangler secret put STRIPE_SECRET_KEY` |
| `STRIPE_PRICE_ID` | Stripe価格ID（本番） | `wrangler secret put STRIPE_PRICE_ID` |
| `STRIPE_WEBHOOK_SECRET` | Stripe Webhook署名シークレット | `wrangler secret put STRIPE_WEBHOOK_SECRET` |
| `FRONTEND_URL` | フロントエンドURL (https://entry-notification.pages.dev) | `wrangler secret put FRONTEND_URL` |

### シークレットの再設定方法

```bash
cd api

# Resend API Key
wrangler secret put RESEND_API_KEY

# 送信元メールアドレス
wrangler secret put FROM_EMAIL

# Stripe Secret Key（本番環境）
wrangler secret put STRIPE_SECRET_KEY

# Stripe Price ID（本番環境）
wrangler secret put STRIPE_PRICE_ID

# Stripe Webhook Secret
wrangler secret put STRIPE_WEBHOOK_SECRET

# Frontend URL
wrangler secret put FRONTEND_URL
```

---

## デプロイ手順

### API（Cloudflare Workers）のデプロイ

```bash
cd api
npx wrangler deploy
```

### フロントエンド（Cloudflare Pages）のデプロイ

```bash
npx wrangler pages deploy public --project-name=entry-notification
```

### データベーススキーマの適用

```bash
# D1データベースにスキーマ適用
npx wrangler d1 execute entry-notification-db --file=schema.sql

# データ確認
npx wrangler d1 execute entry-notification-db --command="SELECT * FROM tenants"
```

---

## 主要機能

### 1. マルチテナント認証システム
- JWT トークンベース認証
- テナントごとに独立したデータ管理
- パスワードハッシュ化（bcrypt、ソルトラウンド10）

### 2. 入退室通知
- 生徒の入室・退室時に保護者へメール送信
- QRコード対応
- 4桁ID入力対応

### 3. サブスクリプション管理
- 無料プラン: 5名まで
- 有料プラン: 無制限（月額1,300円税込）
- Stripe Checkoutで決済
- Stripe Customer Portalで解約・変更可能

### 4. 管理機能
- 生徒情報のCRUD
- IDカード印刷（QRコード付き）
- 入退室履歴の閲覧
- 統計情報の表示

---

## ドメイン設定

### 使用中のドメイン

**メインドメイン**: imachakita.com
**DNS管理**: Cloudflare
**用途**: メール送信元ドメイン（Resend認証済み）

### DNS設定（Resendメール認証用）

Resendダッシュボードで確認・設定済み:
- SPFレコード
- DKIMレコード
- DMARCレコード

---

## 料金体系

### 無料プラン
- 生徒5名まで登録可能
- メール通知
- QRコード対応
- カード印刷機能
- 入室履歴・ログ管理

### 有料プラン
- 月額1,300円（税込）
- 無制限に登録可能
- すべての機能利用可能
- Stripeで自動課金

---

## 外部サービスアカウント情報

### Cloudflare
- **URL**: https://dash.cloudflare.com/
- **アカウント**: iteenkyoudou@gmail.com
- **管理対象**:
  - Workers: entry-notification
  - Pages: entry-notification
  - D1 Database: entry-notification-db

### Stripe
- **URL**: https://dashboard.stripe.com/
- **アカウント**: iteenkyoudou@gmail.com
- **本番モード**: 有効
- **価格ID**: price_1SKc2HGj7n3sbDYY8XhdTrZ0

### Resend
- **URL**: https://resend.com/
- **アカウント**: iteenkyoudou@gmail.com
- **認証ドメイン**: imachakita.com
- **送信元**: noreply@imachakita.com

---

## 開発環境

### 必要なツール
- Node.js（v18以降推奨）
- wrangler CLI（Cloudflare公式ツール）
- ブラウザ（Chrome推奨）

### ローカル開発

```bash
# APIのローカル開発サーバー起動
cd api
npx wrangler dev

# フロントエンドのローカルサーバー起動
cd public
python3 -m http.server 8080
```

---

## トラブルシューティング

### よくある問題と解決策

**問題1**: メールが送信されない
**解決**: Resend APIキーが正しく設定されているか確認
```bash
cd api
wrangler secret list
```

**問題2**: Stripe決済が動作しない
**解決**: Webhook URLが正しく設定されているか確認
- Stripeダッシュボード > Webhooks > エンドポイント確認

**問題3**: データベース接続エラー
**解決**: D1データベースIDが正しいか確認
```bash
wrangler d1 list
```

---

## セキュリティ

### 実装済みセキュリティ対策
- パスワードハッシュ化（bcrypt）
- JWTトークン認証
- CORS設定
- 環境変数によるシークレット管理
- Stripe Webhook署名検証

### 定期的に確認すべき項目
- [ ] Cloudflareのセキュリティアップデート
- [ ] Resend APIキーのローテーション（年1回推奨）
- [ ] Stripe Webhookシークレットの確認
- [ ] データベースバックアップ

---

## バックアップとリカバリ

### データベースバックアップ

```bash
# 全テナントデータのエクスポート
npx wrangler d1 execute entry-notification-db --command="SELECT * FROM tenants" > backup_tenants.sql

# 全生徒データのエクスポート
npx wrangler d1 execute entry-notification-db --command="SELECT * FROM students" > backup_students.sql

# 入室履歴のエクスポート
npx wrangler d1 execute entry-notification-db --command="SELECT * FROM entry_logs" > backup_entry_logs.sql
```

---

## 今後の拡張可能性

### 検討中の機能
- LINE通知対応
- 保護者用モバイルアプリ
- 複数教室対応
- 講師の勤怠管理
- レポート機能の強化

---

## サポート連絡先

**開発元**: トップステア株式会社
**代表者**: 鈴木岳史
**問い合わせ先**: takefumitopstair@gmail.com
**所在地**: 東京都世田谷区

---

## ライセンスとコピーライト

Copyright © 2025 トップステア株式会社. All rights reserved.

---

## 変更履歴

| 日付 | 変更内容 | 担当者 |
|------|---------|--------|
| 2025-10-10 | プロジェクト開始 | 鈴木岳史 |
| 2025-10-21 | 初版リリース | 鈴木岳史 |

---

**最終更新**: 2025年10月21日
