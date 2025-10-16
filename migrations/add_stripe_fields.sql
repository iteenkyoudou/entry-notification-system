-- Stripe関連のフィールドを追加
ALTER TABLE classrooms ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE classrooms ADD COLUMN stripe_subscription_id TEXT;
ALTER TABLE classrooms ADD COLUMN subscription_status TEXT DEFAULT 'inactive' CHECK(subscription_status IN ('active', 'inactive', 'past_due', 'canceled'));
