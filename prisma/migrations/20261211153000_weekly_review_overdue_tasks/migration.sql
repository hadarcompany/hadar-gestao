ALTER TABLE public.weekly_reviews
  ADD COLUMN IF NOT EXISTS "overdueTasks" JSONB;
