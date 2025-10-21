-- 生徒情報テーブル
CREATE TABLE students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_kana TEXT NOT NULL,
  parent_email TEXT NOT NULL,
  parent_name TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 入室履歴テーブル
CREATE TABLE entry_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  entry_time DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id)
);

-- 退室履歴テーブル
CREATE TABLE exit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  exit_time DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id)
);

-- インデックス
CREATE INDEX idx_students_name ON students(name);
CREATE INDEX idx_students_name_kana ON students(name_kana);
CREATE INDEX idx_entry_logs_student_id ON entry_logs(student_id);
CREATE INDEX idx_entry_logs_entry_time ON entry_logs(entry_time);
CREATE INDEX idx_exit_logs_student_id ON exit_logs(student_id);
CREATE INDEX idx_exit_logs_exit_time ON exit_logs(exit_time);
