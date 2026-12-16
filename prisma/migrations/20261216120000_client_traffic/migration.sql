-- Hadar only. The Insider instance never queries these tables (routes return 404
-- outside INSTANCE_BRAND=hadar), so this script is applied only to the Hadar database.
CREATE TABLE IF NOT EXISTS public.client_traffic_profiles (
  "clientId" TEXT PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE ON UPDATE CASCADE,
  status TEXT NOT NULL DEFAULT '' CHECK (status IN ('', 'ativo', 'inativo')),
  "inactiveReason" TEXT NOT NULL DEFAULT '' CHECK (char_length("inactiveReason") <= 40),
  "inactiveNote" TEXT NOT NULL DEFAULT '' CHECK (char_length("inactiveNote") <= 500),
  objective TEXT NOT NULL DEFAULT '' CHECK (char_length(objective) <= 30),
  "hasConversionReport" BOOLEAN NOT NULL DEFAULT false,
  metrics JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(metrics) = 'array'),
  "ownerId" TEXT REFERENCES public.users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 4000),
  "statusSince" TEXT CHECK ("statusSince" IS NULL OR "statusSince" ~ '^\d{4}-\d{2}-\d{2}$'),
  version INTEGER NOT NULL DEFAULT 0,
  "updatedById" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.client_traffic_entries (
  id TEXT PRIMARY KEY,
  "clientId" TEXT NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "slotDate" TEXT NOT NULL CHECK ("slotDate" ~ '^\d{4}-\d{2}-\d{2}$'),
  values JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(values) = 'object'),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  "createdById" TEXT NOT NULL,
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "client_traffic_entries_clientId_slotDate_key"
  ON public.client_traffic_entries ("clientId", "slotDate");
CREATE INDEX IF NOT EXISTS "client_traffic_entries_slotDate_idx"
  ON public.client_traffic_entries ("slotDate");

ALTER TABLE public.client_traffic_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_traffic_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_traffic_profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.client_traffic_entries FROM PUBLIC, anon, authenticated;
DO $$
DECLARE t TEXT;
BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hadar_runtime_20261020') THEN
    FOREACH t IN ARRAY ARRAY['client_traffic_profiles', 'client_traffic_entries'] LOOP
      EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO hadar_runtime_20261020', t);
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='hadar_runtime_access') THEN
        EXECUTE format('CREATE POLICY hadar_runtime_access ON public.%I TO hadar_runtime_20261020 USING (true) WITH CHECK (true)', t);
      END IF;
    END LOOP;
  END IF;
END $$;
