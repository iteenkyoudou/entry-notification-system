-- 教室（マルチテナント）対応のマイグレーション

-- 教室テーブル
CREATE TABLE IF NOT EXISTS classrooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- studentsテーブルにclassroom_idカラムを追加
ALTER TABLE students ADD COLUMN classroom_id INTEGER;

-- 既存データに対するデフォルト教室の作成（最初の1教室）
INSERT INTO classrooms (id, name, email, password_hash)
VALUES (1, 'デフォルト教室', 'admin@example.com', '$2a$10$placeholder');

-- 既存の全生徒をデフォルト教室に紐付け
UPDATE students SET classroom_id = 1 WHERE classroom_id IS NULL;

-- classroom_idを必須にする（NULLを許可しない）
-- SQLiteではALTER TABLEでNOT NULL制約を直接追加できないため、
-- アプリケーション側で制御するか、テーブル再作成が必要
-- ここではアプリケーション側で制御する想定

-- インデックス追加
CREATE INDEX IF NOT EXISTS idx_students_classroom_id ON students(classroom_id);
CREATE INDEX IF NOT EXISTS idx_classrooms_email ON classrooms(email);
