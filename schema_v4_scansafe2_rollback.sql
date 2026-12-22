-- ============================================================================
-- Rollback for ScanSafe 2.0 Schema Migration (v4)
-- WARNING: Review carefully before dropping tables holding live user logs.
-- Preserves existing schema_v2, schema_v3, and schema_guardian objects.
-- ============================================================================

DROP TABLE IF EXISTS public.ai_usage_logs CASCADE;
DROP TABLE IF EXISTS public.reformulation_alerts CASCADE;
DROP TABLE IF EXISTS public.shopping_lists CASCADE;
DROP TABLE IF EXISTS public.nutrition_logs CASCADE;
DROP TABLE IF EXISTS public.guardian_conversations CASCADE;
DROP INDEX IF EXISTS idx_saved_products_user_barcode_unique;

ALTER TABLE public.family_members
  DROP COLUMN IF EXISTS relationship,
  DROP COLUMN IF EXISTS dietary_preferences,
  DROP COLUMN IF EXISTS custom_avoid,
  DROP COLUMN IF EXISTS strict_rules,
  DROP COLUMN IF EXISTS updated_at;
