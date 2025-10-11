-- 保護者2の情報を削除
-- SQLiteではALTER TABLE DROP COLUMNをサポートしていないため、
-- データを保持する必要がある場合は新しいテーブルを作成して移行する必要があります
-- ただし、今回は既存のカラムを残したまま使わないようにします（後方互換性のため）

-- 保護者2のデータをクリア（オプション）
UPDATE students SET parent_name2 = NULL, parent_email2 = NULL;
