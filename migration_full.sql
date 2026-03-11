-- 教室テーブル
CREATE TABLE IF NOT EXISTS classrooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  plan TEXT DEFAULT 'free' CHECK(plan IN ('free', 'paid')),
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  subscription_status TEXT DEFAULT 'inactive' CHECK(subscription_status IN ('active', 'inactive', 'past_due', 'canceled')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 生徒情報テーブル
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  classroom_id INTEGER,
  name TEXT NOT NULL,
  name_kana TEXT NOT NULL,
  parent_email TEXT NOT NULL,
  parent_name TEXT,
  parent_name2 TEXT,
  parent_email2 TEXT,
  student_code TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 入室履歴テーブル
CREATE TABLE IF NOT EXISTS entry_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  entry_time DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id)
);

-- 退室履歴テーブル
CREATE TABLE IF NOT EXISTS exit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  exit_time DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id)
);

-- チャイムスケジュールテーブル
CREATE TABLE IF NOT EXISTS chime_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  classroom_id INTEGER NOT NULL,
  time TEXT NOT NULL,
  days TEXT NOT NULL,
  label TEXT DEFAULT '',
  enabled INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (classroom_id) REFERENCES classrooms(id) ON DELETE CASCADE
);

-- インデックス
CREATE INDEX IF NOT EXISTS idx_classrooms_email ON classrooms(email);
CREATE INDEX IF NOT EXISTS idx_students_name ON students(name);
CREATE INDEX IF NOT EXISTS idx_students_name_kana ON students(name_kana);
CREATE INDEX IF NOT EXISTS idx_students_classroom_id ON students(classroom_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_code_unique ON students(student_code) WHERE student_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_entry_logs_student_id ON entry_logs(student_id);
CREATE INDEX IF NOT EXISTS idx_entry_logs_entry_time ON entry_logs(entry_time);
CREATE INDEX IF NOT EXISTS idx_exit_logs_student_id ON exit_logs(student_id);
CREATE INDEX IF NOT EXISTS idx_exit_logs_exit_time ON exit_logs(exit_time);
CREATE INDEX IF NOT EXISTS idx_chime_schedules_classroom ON chime_schedules(classroom_id);
