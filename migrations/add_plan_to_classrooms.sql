-- 教室テーブルにプランフィールドを追加
ALTER TABLE classrooms ADD COLUMN plan TEXT DEFAULT 'free' CHECK(plan IN ('free', 'paid'));

-- 既存の教室を有料プランに設定（既存ユーザー向け）
UPDATE classrooms SET plan = 'paid' WHERE plan IS NULL;
