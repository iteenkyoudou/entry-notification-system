-- 生徒コード列を追加（まずUNIQUE制約なしで追加）
ALTER TABLE students ADD COLUMN student_code TEXT;

-- ユニークインデックス追加（既存データがない前提）
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_code_unique ON students(student_code) WHERE student_code IS NOT NULL;
