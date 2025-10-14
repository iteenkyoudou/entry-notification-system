# 入室通知システム

習い事教室向けの入室通知システムです。生徒が名前を検索して入室ボタンを押すと、保護者のメールアドレスに通知が届きます。

## 特徴

- 💰 **ほぼ無料**: 月0円〜で運用可能
- 👥 **生徒管理**: 最大100名まで対応
- 📧 **メール通知**: 保護者に自動でメール送信
- 🔍 **簡単検索**: 生徒が名前を検索して選択
- 📊 **管理画面**: 先生が生徒情報を登録・編集
- 🚀 **サーバーレス**: メンテナンス不要

## システム構成

- **フロントエンド**: 静的HTML (生徒用画面 + 管理画面)
- **バックエンド**: Cloudflare Workers + D1データベース
- **メール送信**: Resend API (無料枠: 月3,000通)

## コスト

- **Cloudflare Workers**: 無料枠で月100,000リクエスト
- **Cloudflare D1**: 無料枠で5GBストレージ
- **Resend**: 無料枠で月3,000通メール送信
- **合計**: 月0円で運用可能（生徒100名×月20日＝2,000通程度）

---

## セットアップ手順

### 前提条件

- Node.js (v16以上)
- Cloudflareアカウント（無料）
- 独自ドメイン（Resendでメール送信に必要）

### 1. Cloudflareアカウント作成

1. [Cloudflare](https://dash.cloudflare.com/sign-up) でアカウント作成（無料）

### 2. Wranglerのインストール

```bash
npm install -g wrangler
wrangler login
```

### 3. D1データベースの作成

```bash
cd entry-notification-system/api

# データベースを作成
wrangler d1 create entry-notification-db
```

作成されたデータベースIDをコピーして、`wrangler.toml` の `database_id` に設定

```toml
[[d1_databases]]
binding = "DB"
database_name = "entry-notification-db"
database_id = "ここにコピーしたIDを貼り付け"
```

### 4. データベーステーブルの作成

```bash
# スキーマを適用
wrangler d1 execute entry-notification-db --file=../schema.sql
```

### 5. Resendアカウント作成とAPI Key取得

#### 5-1. Resendアカウント作成

1. [Resend](https://resend.com) にアクセスして無料アカウント作成
2. ドメインを追加（独自ドメインが必要）
3. DNSレコードを設定（Resendの指示に従う）

#### 5-2. API Keyを発行

1. Resendダッシュボード → API Keys → Create API Key
2. キーをコピー

#### 5-3. 環境変数を設定

```bash
# Resend API Keyを設定
wrangler secret put RESEND_API_KEY
# 先ほどコピーしたキーを貼り付け

# 送信元メールアドレスを設定
wrangler secret put FROM_EMAIL
# 例: 入室通知 <notify@yourdomain.com>
```

### 6. APIのデプロイ

```bash
wrangler deploy
```

デプロイが完了すると、APIのURLが表示されます（例: `https://entry-notification.your-subdomain.workers.dev`）

### 7. フロントエンドの設定

#### 7-1. API URLを設定

`public/index.html` と `public/admin.html` の両方で、`YOUR_API_ENDPOINT_HERE` を先ほどデプロイしたAPIのURLに置き換える

```javascript
// 256行目付近（index.html）
const API_URL = 'https://entry-notification.your-subdomain.workers.dev';

// 161行目付近（admin.html）
const API_URL = 'https://entry-notification.your-subdomain.workers.dev';
```

### 8. フロントエンドの公開

#### オプション1: Cloudflare Pages（推奨）

```bash
cd entry-notification-system
wrangler pages deploy public --project-name=entry-notification
```

#### オプション2: GitHub Pages

1. GitHubにリポジトリを作成
2. `public` フォルダの内容をプッシュ
3. Settings → Pages → Source を "main branch" に設定

#### オプション3: Netlify

1. [Netlify](https://app.netlify.com/) にログイン
2. "Add new site" → "Deploy manually"
3. `public` フォルダをドラッグ&ドロップ

---

## 使い方

### 管理者（先生）

1. `https://your-site.com/admin.html` にアクセス
2. 生徒名、保護者名、保護者メールアドレスを入力して登録
3. 編集・削除も可能

### 生徒

1. `https://your-site.com/` にアクセス
2. 検索ボックスに自分の名前を入力
3. 候補から自分の名前を選択
4. 「入室する」ボタンをクリック
5. 保護者のメールアドレスに通知が届く

---

## プロジェクト構成

```
entry-notification-system/
├── public/
│   ├── index.html          # 生徒用入室画面
│   └── admin.html          # 管理者用生徒管理画面
├── api/
│   ├── notify.js           # Cloudflare Workers API
│   └── wrangler.toml       # デプロイ設定
├── schema.sql              # データベーススキーマ
└── README.md
```

## API エンドポイント

- `GET /students` - 生徒一覧を取得
- `POST /students` - 生徒を新規登録
- `PUT /students/:id` - 生徒情報を更新
- `DELETE /students/:id` - 生徒を削除
- `GET /stats` - 統計情報（総生徒数、今日の入室数）
- `POST /entry` - 入室を記録してメール送信

---

## トラブルシューティング

### データベースが見つからない

```bash
# データベース一覧を確認
wrangler d1 list

# スキーマを再適用
wrangler d1 execute entry-notification-db --file=../schema.sql
```

### メールが届かない

1. Resend APIキーが正しく設定されているか確認
   ```bash
   wrangler secret list
   ```
2. Resendダッシュボードでドメイン認証が完了しているか確認
3. 送信元メールアドレスが認証済みドメインと一致しているか確認

### CORSエラーが出る

- HTMLファイルの `API_URL` が正しく設定されているか確認
- ブラウザのコンソールでエラー詳細を確認

### 生徒が登録できない

- ブラウザのコンソールでエラーを確認
- APIが正しくデプロイされているか確認
  ```bash
  curl https://entry-notification.your-subdomain.workers.dev/students
  ```

---

## カスタマイズ

### メール本文を変更

[api/notify.js](api/notify.js#L188-L197) を編集:

```javascript
text: `${student.parent_name || '保護者'} 様

お子様の ${student.name} さんが教室に入室しました。

入室時刻: ${formattedTime}

※このメールは自動送信されています。

---
入室通知システム`
```

### デザインを変更

- 生徒用画面: [public/index.html](public/index.html) のCSSセクション
- 管理画面: [public/admin.html](public/admin.html) のCSSセクション

---

## 開発

### ローカルで動作確認

```bash
cd entry-notification-system/api

# ローカルサーバーを起動
wrangler dev

# 別のターミナルでフロントエンドを確認
cd ../public
python3 -m http.server 8080
```

### データベースの中身を確認

```bash
wrangler d1 execute entry-notification-db --command="SELECT * FROM students"
```

---

## セキュリティ

- 現在、管理画面には認証がありません
- 本番運用する場合は、Cloudflare Access等で管理画面へのアクセス制限を推奨

### Cloudflare Accessで管理画面を保護（推奨）

1. Cloudflareダッシュボード → Zero Trust → Access
2. Applicationを作成して `admin.html` を保護
3. 許可するメールアドレスを設定

---

## ライセンス

MIT

---

## サポート

問題が発生した場合は、以下を確認してください：

1. Cloudflare Workers のログ: `wrangler tail`
2. ブラウザのコンソールログ
3. Resendダッシュボードのメール送信履歴


G-RV54KYPNT7
12279049519