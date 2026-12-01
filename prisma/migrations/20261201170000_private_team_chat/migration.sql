-- Additive migration. Existing group messages and read states are preserved.
-- Approval is an active step; completion remains a separate terminal state.
ALTER TYPE "TaskStatus" ADD VALUE IF NOT EXISTS 'APPROVED' BEFORE 'COMPLETED';
CREATE TABLE IF NOT EXISTS "team_direct_messages" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "requestId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "recipientId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "team_direct_messages_distinct_participants" CHECK ("authorId" <> "recipientId")
);
CREATE UNIQUE INDEX IF NOT EXISTS "team_direct_messages_requestId_key" ON "team_direct_messages"("requestId");
CREATE INDEX IF NOT EXISTS "team_direct_messages_authorId_recipientId_createdAt_id_idx" ON "team_direct_messages"("authorId", "recipientId", "createdAt", "id");
CREATE INDEX IF NOT EXISTS "team_direct_messages_recipientId_createdAt_idx" ON "team_direct_messages"("recipientId", "createdAt");
CREATE TABLE IF NOT EXISTS "team_direct_reads" (
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "peerId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "lastReadAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("userId", "peerId")
);
-- No access through Supabase's public Data API. Only the existing private backend
-- role receives grants/policy from the guarded preparation command.
DO $$ DECLARE relation_name text; BEGIN
 FOREACH relation_name IN ARRAY ARRAY['team_direct_messages','team_direct_reads'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation_name);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON public.%I FROM anon',relation_name); END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON public.%I FROM authenticated',relation_name); END IF;
 END LOOP;
END $$;
