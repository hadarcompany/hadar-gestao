CREATE TABLE IF NOT EXISTS public.social_feed_previews (
  id TEXT PRIMARY KEY,
  "clientId" TEXT NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE ON UPDATE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  format TEXT NOT NULL CHECK (format IN ('POST', 'REEL')),
  "plannedOn" TEXT,
  image BYTEA NOT NULL,
  "imageMime" TEXT NOT NULL CHECK ("imageMime" IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes INTEGER NOT NULL CHECK (bytes = octet_length(image) AND bytes BETWEEN 1 AND 1048576),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX IF NOT EXISTS "social_feed_previews_clientId_plannedOn_createdAt_id_idx"
  ON public.social_feed_previews ("clientId", "plannedOn", "createdAt", id);

ALTER TABLE public.social_feed_previews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.social_feed_previews FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hadar_runtime_20261020') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON public.social_feed_previews TO hadar_runtime_20261020;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='social_feed_previews' AND policyname='hadar_runtime_access'
    ) THEN
      CREATE POLICY hadar_runtime_access ON public.social_feed_previews TO hadar_runtime_20261020
        USING (true) WITH CHECK (true);
    END IF;
  END IF;
END $$;
