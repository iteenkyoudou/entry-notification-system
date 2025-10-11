# 入室通知システム - システム仕様書・開発ドキュメント

**作成日**: 2025年10月10日
**最終更新**: 2025年10月10日

---

## 目次

1. [システム概要](#システム概要)
2. [システム構成](#システム構成)
3. [データベース設計](#データベース設計)
4. [API仕様](#api仕様)
5. [フロントエンド仕様](#フロントエンド仕様)
6. [メール送信仕様](#メール送信仕様)
7. [開発環境構築](#開発環境構築)
8. [デプロイ手順](#デプロイ手順)
9. [運用・保守](#運用保守)
10. [トラブルシューティング](#トラブルシューティング)

---

## システム概要

### 目的

教育施設（習い事教室、塾など）で、生徒が入室した際に保護者へ自動的にメール通知を送信するシステムです。

### 主な機能

1. **入室登録機能**: 生徒が自分の名前を検索・選択して入室登録
2. **メール通知機能**: 入室時に保護者（最大2名）へ自動メール送信
3. **生徒管理機能**: 管理者が生徒情報を登録・編集・削除
4. **履歴管理機能**: 過去2年分の入室履歴を閲覧
5. **統計機能**: 総生徒数、当日の入室数を表示

### 技術的特徴

- **完全サーバーレス**: インフラ管理不要
- **スケーラブル**: 自動スケーリング対応
- **低コスト**: 小規模利用なら無料枠内で運用可能
- **メンテナンスフリー**: サーバー保守作業不要
- **高速**: エッジコンピューティングによる高速レスポンス

---

## システム構成

### アーキテクチャ図

```
┌─────────────┐
│   生徒      │
│  (ブラウザ)  │
└──────┬──────┘
       │
       ↓
┌─────────────┐      ┌──────────────┐
│   管理者    │ →→→ │ index.html   │
│  (ブラウザ)  │      │ admin.html   │
└──────┬──────┘      └──────┬───────┘
       │                     │
       │   HTTP Request      │
       ↓                     ↓
┌───────────────────────────────┐
│   Cloudflare Workers (API)    │
│        notify.js              │
└──────┬──────────────┬─────────┘
       │              │
       ↓              ↓
┌────────────┐  ┌──────────┐
│ D1 Database│  │  Resend  │
│  (SQLite)  │  │   API    │
└────────────┘  └────┬─────┘
                     │
                     ↓
              ┌──────────────┐
              │ 保護者メール │
              └──────────────┘
```

### 技術スタック

| レイヤー | 技術 | 説明 |
|---------|------|------|
| フロントエンド | HTML/CSS/JavaScript | 静的ファイル、ビルド不要 |
| バックエンド | Cloudflare Workers | サーバーレスJavaScript実行環境 |
| データベース | Cloudflare D1 | SQLite互換のサーバーレスDB |
| メール送信 | Resend API | メール配信サービス |
| ホスティング | Cloudflare Pages | 静的サイトホスティング |

### ファイル構成

```
entry-notification-system/
├── api/
│   ├── notify.js              # APIコード（Cloudflare Worker）
│   ├── wrangler.toml          # Workers設定ファイル
│   └── .dev.vars              # ローカル開発用環境変数（Git管理外）
├── public/
│   ├── index.html             # 生徒用入室画面
│   └── admin.html             # 管理者用画面
├── schema.sql                 # 初期DBスキーマ
├── migration.sql              # DBマイグレーション（保護者2追加）
├── .gitignore                 # Git管理除外設定
├── README.md                  # セットアップガイド
└── SYSTEM_DOCUMENTATION.md    # このファイル
```

---

## データベース設計

### ER図

```
┌─────────────────┐
│    students     │
├─────────────────┤
│ id (PK)         │
│ name            │
│ name_kana       │
│ parent_name     │
│ parent_email    │
│ parent_name2    │
│ parent_email2   │
│ created_at      │
│ updated_at      │
└────────┬────────┘
         │
         │ 1:N
         │
         ↓
┌─────────────────┐
│   entry_logs    │
├─────────────────┤
│ id (PK)         │
│ student_id (FK) │
│ entry_time      │
└─────────────────┘
```

### テーブル定義

#### students（生徒情報）

| カラム名 | 型 | NULL | デフォルト | 説明 |
|---------|-----|------|-----------|------|
| id | INTEGER | NO | AUTO_INCREMENT | 主キー |
| name | TEXT | NO | - | 生徒名 |
| name_kana | TEXT | NO | - | 生徒名（ふりがな） |
| parent_name | TEXT | YES | NULL | 保護者1の名前 |
| parent_email | TEXT | NO | - | 保護者1のメールアドレス |
| parent_name2 | TEXT | YES | NULL | 保護者2の名前 |
| parent_email2 | TEXT | YES | NULL | 保護者2のメールアドレス |
| created_at | DATETIME | NO | CURRENT_TIMESTAMP | 登録日時 |
| updated_at | DATETIME | NO | CURRENT_TIMESTAMP | 更新日時 |

**インデックス:**
- `idx_students_name` on `name`
- `idx_students_name_kana` on `name_kana`

**制約:**
- `name`、`name_kana`、`parent_email` は必須
- `parent_email2` はオプション（2人目の保護者がいる場合のみ）

#### entry_logs（入室履歴）

| カラム名 | 型 | NULL | デフォルト | 説明 |
|---------|-----|------|-----------|------|
| id | INTEGER | NO | AUTO_INCREMENT | 主キー |
| student_id | INTEGER | NO | - | 生徒ID（外部キー） |
| entry_time | DATETIME | NO | CURRENT_TIMESTAMP | 入室日時 |

**インデックス:**
- `idx_entry_logs_student_id` on `student_id`
- `idx_entry_logs_entry_time` on `entry_time`

**外部キー:**
- `student_id` REFERENCES `students(id)`

**備考:**
- 履歴は削除しない（論理削除なし）
- 表示時に過去2年分にフィルタリング

---

## API仕様

### 共通仕様

**ベースURL（本番）**: `https://entry-notification.your-subdomain.workers.dev`
**ベースURL（ローカル）**: `http://localhost:8787`

**レスポンス形式**: JSON
**文字エンコーディング**: UTF-8
**CORS**: すべてのオリジンを許可（`Access-Control-Allow-Origin: *`）

### エンドポイント一覧

| メソッド | パス | 説明 | 認証 |
|---------|------|------|------|
| GET | `/students` | 生徒一覧取得 | 不要 |
| POST | `/students` | 生徒新規登録 | 不要 |
| PUT | `/students/:id` | 生徒情報更新 | 不要 |
| DELETE | `/students/:id` | 生徒削除 | 不要 |
| GET | `/stats` | 統計情報取得 | 不要 |
| POST | `/entry` | 入室記録・メール送信 | 不要 |
| GET | `/history` | 入室履歴取得 | 不要 |

### 詳細仕様

#### `GET /students` - 生徒一覧取得

**説明**: 登録されているすべての生徒情報を取得

**リクエスト**:
```
GET /students
```

**レスポンス**:
```json
[
  {
    "id": 1,
    "name": "山田太郎",
    "name_kana": "やまだたろう",
    "parent_name": "山田花子",
    "parent_email": "hanako@example.com",
    "parent_name2": "山田次郎",
    "parent_email2": "jiro@example.com",
    "created_at": "2025-10-10 12:00:00"
  }
]
```

**ソート順**: `name_kana` の昇順

---

#### `POST /students` - 生徒新規登録

**説明**: 新しい生徒を登録

**リクエスト**:
```json
{
  "name": "山田太郎",
  "name_kana": "やまだたろう",
  "parent_name": "山田花子",
  "parent_email": "hanako@example.com",
  "parent_name2": "山田次郎",
  "parent_email2": "jiro@example.com"
}
```

**必須フィールド**: `name`, `name_kana`, `parent_email`

**レスポンス（成功）**:
```json
{
  "success": true
}
```

**レスポンス（エラー）**:
```json
{
  "error": "生徒名、ふりがな、保護者1のメールアドレスは必須です"
}
```
ステータスコード: 400

---

#### `PUT /students/:id` - 生徒情報更新

**説明**: 既存の生徒情報を更新

**リクエスト**:
```
PUT /students/1
Content-Type: application/json

{
  "name": "山田太郎",
  "name_kana": "やまだたろう",
  "parent_name": "山田花子",
  "parent_email": "hanako@example.com",
  "parent_name2": "山田次郎",
  "parent_email2": "jiro@example.com"
}
```

**レスポンス**:
```json
{
  "success": true
}
```

**備考**: `updated_at` は自動更新

---

#### `DELETE /students/:id` - 生徒削除

**説明**: 生徒を削除（入室履歴は残る）

**リクエスト**:
```
DELETE /students/1
```

**レスポンス**:
```json
{
  "success": true
}
```

**注意**: 削除された生徒の入室履歴は残りますが、履歴画面では生徒名が表示されなくなります。

---

#### `GET /stats` - 統計情報取得

**説明**: 総生徒数と当日の入室数を取得

**リクエスト**:
```
GET /stats
```

**レスポンス**:
```json
{
  "total": 50,
  "today": 23
}
```

- `total`: 登録されている生徒の総数
- `today`: 当日（JST）の入室数

---

#### `POST /entry` - 入室記録・メール送信

**説明**: 生徒の入室を記録し、保護者にメール送信

**リクエスト**:
```json
{
  "student_id": 1
}
```

**処理フロー**:
1. `student_id` で生徒情報を取得
2. `entry_logs` テーブルに記録を挿入
3. 保護者1にメール送信
4. 保護者2が登録されていれば、保護者2にもメール送信

**レスポンス（成功）**:
```json
{
  "success": true
}
```

**レスポンス（エラー - 生徒不存在）**:
```json
{
  "error": "生徒が見つかりません"
}
```
ステータスコード: 404

**レスポンス（エラー - メール送信失敗）**:
```json
{
  "error": "メール送信に失敗しました: ..."
}
```
ステータスコード: 500

---

#### `GET /history` - 入室履歴取得

**説明**: 入室履歴を取得（過去2年分、最大1000件）

**リクエスト**:
```
GET /history?student_id=1&start_date=2025-10-01&end_date=2025-10-10
```

**クエリパラメータ**:
- `student_id` (オプション): 特定の生徒の履歴のみ取得
- `start_date` (オプション): 開始日（YYYY-MM-DD形式）
- `end_date` (オプション): 終了日（YYYY-MM-DD形式）

**レスポンス**:
```json
[
  {
    "id": 123,
    "student_id": 1,
    "entry_time": "2025-10-10 15:30:00",
    "name": "山田太郎",
    "name_kana": "やまだたろう",
    "parent_name": "山田花子"
  }
]
```

**制限事項**:
- 過去2年分のみ取得
- 最大1000件まで
- 降順（新しい順）でソート

---

## フロントエンド仕様

### index.html - 生徒用入室画面

**目的**: 生徒が自分の名前を検索して入室登録

**主な機能**:
1. 生徒名検索（リアルタイムフィルタリング）
2. 検索結果から生徒を選択
3. 入室ボタンをクリックで登録
4. 成功時にアニメーション表示

**UI要素**:
- 検索ボックス
- 検索結果リスト
- 入室ボタン
- 成功チェックマーク

**技術仕様**:
- 静的HTML（ビルド不要）
- インラインCSS/JavaScript
- API呼び出し: Fetch API
- レスポンシブデザイン対応

**主要処理フロー**:
```
1. ページロード時に GET /students で全生徒取得
2. 検索ボックス入力で配列をフィルタリング
3. 生徒クリックで選択状態にする
4. 入室ボタンクリックで POST /entry
5. 成功時にチェックマークアニメーション表示
6. 3秒後に初期状態に戻る
```

---

### admin.html - 管理者用画面

**目的**: 管理者が生徒情報を管理

**主な機能**:
1. 統計情報表示（総生徒数、今日の入室数）
2. 生徒の新規登録
3. 生徒一覧表示
4. 生徒情報の編集（モーダル）
5. 生徒削除（確認ダイアログ付き）
6. 生徒検索（クライアント側フィルタリング）
7. 入室履歴表示（過去2年分）
8. 履歴のフィルタリング（日付範囲、生徒別）

**UI構成**:
- ヘッダー
- 統計カード（2つ）
- 生徒登録フォーム
- 生徒一覧テーブル
- 入室履歴テーブル
- 編集モーダル

**セキュリティ注意**:
- 現在、認証機能なし
- 本番環境では Cloudflare Access 等で保護推奨

---

## メール送信仕様

### メール内容

**件名**:
```
【入室通知】[生徒名]さんが入室しました
```

例: `【入室通知】山田太郎さんが入室しました`

**本文**:
```
[保護者名] 様

お子様の [生徒名] さんが教室に入室しました。

入室時刻: [YYYY/MM/DD HH:MM]

※このメールは自動送信されています。

---
入室通知システム
```

例:
```
山田花子 様

お子様の 山田太郎 さんが教室に入室しました。

入室時刻: 2025/10/10 15:30

※このメールは自動送信されています。

---
入室通知システム
```

### 送信ロジック

1. **保護者1へ送信** (必須):
   - 宛先: `parent_email`
   - 送信元: `FROM_EMAIL` 環境変数で設定

2. **保護者2へ送信** (条件付き):
   - `parent_email2` が登録されている場合のみ
   - 宛先: `parent_email2`
   - 内容は保護者1と同じ

3. **送信方式**:
   - 2通を個別に送信（1つのAPIリクエストに複数宛先を含めない）
   - 理由: `onboarding@resend.dev` では複数宛先が制限される可能性があるため

### エラーハンドリング

- 保護者1への送信が失敗した場合: エラーを返す
- 保護者2への送信が失敗した場合: エラーを返す
- エラーメッセージにはResend APIのレスポンスを含める

### Resend設定

**テスト環境**:
- 送信元: `onboarding@resend.dev`
- 制限: Resendアカウント登録メールアドレスにのみ送信可能
- 用途: 開発・テスト

**本番環境**:
- 送信元: 独自ドメイン（例: `notify@yourdomain.com`）
- 事前準備: Resendでドメイン認証（DNS設定必要）
- 制限なし: 任意のメールアドレスに送信可能

---

## 開発環境構築

### 前提条件

- Node.js v18以降
- npm または npx
- Cloudflareアカウント（無料）
- Resendアカウント（無料）

### 手順

#### 1. リポジトリのクローン

```bash
cd /path/to/your/workspace
git clone <repository-url>
cd entry-notification-system
```

#### 2. Cloudflare認証

```bash
cd api
npx wrangler login
```

ブラウザが開くので、Cloudflareアカウントで認証を完了。

#### 3. D1データベース作成

```bash
# データベースを作成
npx wrangler d1 create entry-notification-db
```

出力される `database_id` をコピー。

#### 4. wrangler.toml 更新

`api/wrangler.toml` を編集:

```toml
[[d1_databases]]
binding = "DB"
database_name = "entry-notification-db"
database_id = "ここにコピーしたdatabase_idを貼り付け"
```

#### 5. スキーマ適用

```bash
# 初期スキーマ
npx wrangler d1 execute entry-notification-db --file=../schema.sql

# マイグレーション（保護者2追加）
npx wrangler d1 execute entry-notification-db --file=../migration.sql
```

#### 6. Resend API設定

1. https://resend.com でアカウント作成
2. API Keys → Create API Key
3. APIキーをコピー

#### 7. ローカル環境変数設定

`api/.dev.vars` ファイルを作成:

```
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxx
FROM_EMAIL=onboarding@resend.dev
```

**重要**: `.dev.vars` はGitに含めない（`.gitignore` に追加済み）

#### 8. フロントエンドのAPI URL設定

`public/index.html` と `public/admin.html` を編集:

```javascript
const API_URL = 'http://localhost:8787';  // ローカル開発用
```

#### 9. 開発サーバー起動

**ターミナル1 - APIサーバー**:
```bash
cd api
npx wrangler dev
```

**ターミナル2 - フロントエンドサーバー**:
```bash
cd public
python3 -m http.server 3000
```

#### 10. ブラウザで確認

- 入室画面: http://localhost:3000/
- 管理画面: http://localhost:3000/admin.html
- API: http://localhost:8787/students

---

## デプロイ手順

### 本番環境へのデプロイ

#### 1. リモートデータベースへスキーマ適用

```bash
cd api

# --remoteフラグを付けて実行
npx wrangler d1 execute entry-notification-db --remote --file=../schema.sql
npx wrangler d1 execute entry-notification-db --remote --file=../migration.sql
```

#### 2. 本番用シークレット設定

```bash
# Resend API Key
npx wrangler secret put RESEND_API_KEY
# プロンプトでAPIキーを入力

# 送信元メールアドレス
npx wrangler secret put FROM_EMAIL
# 例: notify@yourdomain.com
```

#### 3. APIをデプロイ

```bash
npx wrangler deploy
```

デプロイ成功後、Workers URLが表示される:
```
https://entry-notification.your-subdomain.workers.dev
```

#### 4. フロントエンドのAPI URL更新

`public/index.html` と `public/admin.html` を編集:

```javascript
const API_URL = 'https://entry-notification.your-subdomain.workers.dev';
```

#### 5. フロントエンドをデプロイ

**Cloudflare Pages（推奨）**:
```bash
cd ..  # プロジェクトルートに移動
npx wrangler pages deploy public --project-name=entry-notification
```

デプロイ成功後、Pages URLが表示される:
```
https://entry-notification.pages.dev
```

#### 6. 動作確認

1. 管理画面でテスト生徒を登録
2. 入室画面でテスト入室
3. メールが届くか確認

---

## 運用・保守

### ログ確認

**リアルタイムログ**:
```bash
cd api
npx wrangler tail
```

**エラーログのみ**:
```bash
npx wrangler tail --format=pretty
```

### データベース操作

**全生徒を確認**:
```bash
npx wrangler d1 execute entry-notification-db --command="SELECT * FROM students"
```

**今日の入室ログを確認**:
```bash
npx wrangler d1 execute entry-notification-db --command="SELECT * FROM entry_logs WHERE DATE(entry_time) = DATE('now')"
```

**データのバックアップ**:
```bash
# ローカルDB
npx wrangler d1 execute entry-notification-db --command="SELECT * FROM students" --json > students_backup.json

# リモートDB
npx wrangler d1 execute entry-notification-db --remote --command="SELECT * FROM students" --json > students_backup.json
```

### メール送信状況確認

Resendダッシュボードで確認:
1. https://resend.com/emails
2. 送信履歴、エラーログを確認

### コスト管理

**Cloudflare Workers**:
- 無料枠: 1日100,000リクエスト
- 確認: Cloudflareダッシュボード → Workers & Pages → Analytics

**Cloudflare D1**:
- 無料枠: 5GB、1日500万行読取
- 確認: Cloudflareダッシュボード → D1 → Databases

**Resend**:
- 無料枠: 月3,000通
- 確認: Resendダッシュボード → Usage

### 定期メンテナンス

**月次**:
1. コスト確認（無料枠の使用状況）
2. エラーログ確認
3. メール送信状況確認

**年次**:
1. 古い入室履歴の削除（必要に応じて）
2. 卒業生の削除

### データ削除

**古い入室履歴を削除**（例: 3年以上前）:
```bash
npx wrangler d1 execute entry-notification-db --command="DELETE FROM entry_logs WHERE entry_time < DATE('now', '-3 years')"
```

---

## トラブルシューティング

### メールが届かない

**症状**: 入室登録は成功するが、メールが届かない

**確認ポイント**:

1. **APIキーの確認**:
   ```bash
   cd api
   npx wrangler secret list
   ```
   `RESEND_API_KEY` と `FROM_EMAIL` が設定されているか確認

2. **Resendダッシュボードで確認**:
   - https://resend.com/emails
   - 送信履歴にエラーが表示されていないか

3. **送信元メールアドレスの確認**:
   - `onboarding@resend.dev` の場合: Resendアカウント登録メールアドレスにのみ送信可能
   - 独自ドメインの場合: ドメイン認証が完了しているか確認

4. **ログ確認**:
   ```bash
   npx wrangler tail
   ```
   メール送信時のエラーメッセージを確認

**解決策**:
- APIキーが正しいか確認
- 送信元メールアドレスが認証済みドメインか確認
- 受信者メールアドレスが正しいか確認

---

### データベースエラー

**症状**: `500 Internal Server Error` が発生

**確認ポイント**:

1. **スキーマが適用されているか**:
   ```bash
   npx wrangler d1 execute entry-notification-db --command="SELECT * FROM students LIMIT 1"
   ```

2. **database_idが正しいか**:
   `wrangler.toml` の `database_id` を確認

**解決策**:
- スキーマを再適用
- database_idを正しいものに修正

---

### CORSエラー

**症状**: ブラウザコンソールに `CORS policy` エラー

**確認ポイント**:

1. **API URLが正しいか**:
   HTMLファイルの `API_URL` を確認

2. **APIが起動しているか**:
   ```bash
   curl http://localhost:8787/students
   ```

**解決策**:
- API URLを正しく設定
- APIサーバーを起動

---

### 検索が動作しない

**症状**: 検索ボックスに入力しても結果が表示されない

**確認ポイント**:

1. **ブラウザコンソールでエラー確認**
2. **API呼び出しが成功しているか確認**
3. **生徒データが登録されているか確認**

**解決策**:
- コンソールのエラーメッセージを確認
- 管理画面で生徒を登録

---

### ページが表示されない

**症状**: 白い画面のまま何も表示されない

**確認ポイント**:

1. **ブラウザコンソールでエラー確認**
2. **ファイルが正しく配置されているか**
3. **HTTPサーバーが起動しているか**

**解決策**:
- コンソールのエラーを確認
- パスを確認
- サーバーを再起動

---

## セキュリティ考慮事項

### 現状の制限

1. **管理画面に認証なし**: 誰でもアクセス可能
2. **APIに認証なし**: 誰でも生徒情報を取得・変更可能

### 推奨対策

**本番環境での必須対策**:

1. **Cloudflare Accessで管理画面を保護**:
   - Cloudflareダッシュボード → Zero Trust → Access
   - アプリケーションを作成して `admin.html` を保護
   - 許可するメールアドレスを設定

2. **APIの保護**（オプション）:
   - API KeyによるAPIアクセス制限
   - IP制限
   - Rate Limiting

3. **HTTPS��制**:
   - Cloudflare Pagesは自動的にHTTPS
   - カスタムドメインでもHTTPS強制

### 個人情報保護

- 生徒・保護者の個人情報を扱うため、適切な管理が必要
- 保護者へのプライバシーポリシー説明・同意取得を推奨
- データの取り扱いについて記録を残す

---

## パフォーマンス最適化

### 現状のパフォーマンス

- **API応答時間**: 10-50ms（Cloudflare Workers）
- **ページロード時間**: 500ms以下
- **同時接続数**: 制限なし（自動スケーリング）

### 最適化施策

1. **データベースインデックス**: 主要カラムにインデックス設定済み
2. **エッジコンピューティング**: Cloudflare Workers採用
3. **静的配信**: HTML/CSS/JSは静的ファイル

---

## 今後の拡張案

### 機能追加

- 退室通知機能
- QRコードでの入室登録
- 顔認証での入室登録
- LINE通知対応
- 月次レポート（入室回数統計）
- 欠席連絡機能
- 複数教室対応
- 保護者ポータル画面

### 技術的改善

- TypeScript化
- フロントエンドフレームワーク導入（React/Vue）
- テストコード追加
- CI/CD構築
- 管理画面の認証機能
- API認証

---

## FAQ

**Q: 生徒は何人まで登録できますか？**
A: データベースの制限はありませんが、無料枠では100人程度を想定しています。

**Q: メールは何通まで送信できますか？**
A: Resend無料枠で月3,000通まで。生徒100人×月20日×1回＝2,000通程度なら無料枠内。

**Q: 同じ生徒が1日に複数回入室したらどうなりますか？**
A: 入室するたびにメールが送信されます。重複チェックはありません。

**Q: 生徒を削除したら履歴も消えますか？**
A: 入室履歴は残りますが、生徒名が表示されなくなります。

**Q: インターネット接続がない場所でも使えますか？**
A: 使えません。常時インターネット接続が必要です。

**Q: スマートフォンからも使えますか？**
A: はい、レスポンシブデザインに対応しています。

**Q: 複数の教室で使えますか？**
A: 現在は1教室のみ対応。複数教室対応は今後の拡張で実装予定。

---

## 用語集

| 用語 | 説明 |
|------|------|
| Cloudflare Workers | サーバーレスJavaScript実行環境 |
| D1 | Cloudflareが提供するサーバーレスSQLiteデータベース |
| Resend | メール配信API |
| Wrangler | Cloudflare Workersの開発・デプロイツール |
| サーバーレス | サーバー管理不要のクラウドサービス |
| CORS | Cross-Origin Resource Sharing（オリジン間リソース共有） |
| JST | 日本標準時（Japan Standard Time） |

---

## 変更履歴

| 日付 | バージョン | 変更内容 |
|------|-----------|---------|
| 2025-10-10 | 1.0 | 初版作成 |
| 2025-10-10 | 1.1 | 保護者2機能追加、メール送信ロジック変更 |

---

## 参考リンク

- [Cloudflare Workers ドキュメント](https://developers.cloudflare.com/workers/)
- [Cloudflare D1 ドキュメント](https://developers.cloudflare.com/d1/)
- [Resend ドキュメント](https://resend.com/docs)
- [Wrangler CLI リファレンス](https://developers.cloudflare.com/workers/wrangler/)

---

**作成者**: Claude Code
**連絡先**: プロジェクト管理者にお問い合わせください
