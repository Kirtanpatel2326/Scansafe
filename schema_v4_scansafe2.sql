-- ============================================================================
-- ScanSafe 2.0 — Guardian Intelligence Schema Migration (v4)
-- Adds multi-restriction family columns, Guardian conversation history,
-- Shopping Lists, Consumption Nutrition Logs (separate from scans),
-- Reformulation Alerts, and AI Telemetry Logs with strict RLS isolation.
-- Backward-compatible with schema_v2.sql, schema_v3.sql & schema_guardian.sql.
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ;

-- 1. Extend family_members for multi-restriction profiles & custom rules
ALTER TABLE public.family_members
  ADD COLUMN IF NOT EXISTS relationship TEXT,
  ADD COLUMN IF NOT EXISTS dietary_preferences TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS custom_avoid TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS strict_rules JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- 2. Saved Products unique protection (prevent duplicate rows for same user + barcode when barcode is set)
CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_products_user_barcode_unique
  ON public.saved_products (user_id, barcode)
  WHERE barcode IS NOT NULL AND barcode <> '';

-- 3. Guardian AI Conversation History & Approved Memory
CREATE TABLE IF NOT EXISTS public.guardian_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  shortlisted_ids TEXT[] DEFAULT '{}',
  memory_approved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.guardian_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own guardian conversations" ON public.guardian_conversations;
CREATE POLICY "Users read own guardian conversations"
  ON public.guardian_conversations FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own guardian conversations" ON public.guardian_conversations;
CREATE POLICY "Users insert own guardian conversations"
  ON public.guardian_conversations FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own guardian conversations" ON public.guardian_conversations;
CREATE POLICY "Users update own guardian conversations"
  ON public.guardian_conversations FOR UPDATE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own guardian conversations" ON public.guardian_conversations;
CREATE POLICY "Users delete own guardian conversations"
  ON public.guardian_conversations FOR DELETE
  USING (auth.uid() = user_id);

-- 4. Consumed Nutrition Logs (strictly separated from product scan history)
CREATE TABLE IF NOT EXISTS public.nutrition_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scan_id UUID REFERENCES public.scans(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  brand TEXT,
  servings NUMERIC NOT NULL DEFAULT 1,
  calories NUMERIC,
  sugar_g NUMERIC,
  protein_g NUMERIC,
  sodium_mg NUMERIC,
  fiber_g NUMERIC,
  saturated_fat_g NUMERIC,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.nutrition_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own nutrition logs" ON public.nutrition_logs;
CREATE POLICY "Users manage own nutrition logs"
  ON public.nutrition_logs FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 5. Shopping Lists & Budget Tracker
CREATE TABLE IF NOT EXISTS public.shopping_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Household Grocery List',
  budget NUMERIC,
  currency TEXT NOT NULL DEFAULT 'INR',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.shopping_lists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own shopping lists" ON public.shopping_lists;
CREATE POLICY "Users manage own shopping lists"
  ON public.shopping_lists FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. Product Reformulation Alerts (linked to neutral versioned product catalog)
CREATE TABLE IF NOT EXISTS public.reformulation_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barcode TEXT NOT NULL,
  previous_version INTEGER,
  new_version INTEGER,
  change_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.reformulation_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read reformulation alerts" ON public.reformulation_alerts;
CREATE POLICY "Authenticated read reformulation alerts"
  ON public.reformulation_alerts FOR SELECT
  TO authenticated
  USING (true);

-- 7. Structured AI Usage & Latency Logs (Server-owned observability, no PII/private diets)
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  endpoint TEXT NOT NULL,
  model TEXT NOT NULL,
  latency_ms INTEGER NOT NULL,
  estimated_cost_usd NUMERIC,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own usage metrics" ON public.ai_usage_logs;
CREATE POLICY "Users read own usage metrics"
  ON public.ai_usage_logs FOR SELECT
  USING (auth.uid() = user_id);
