ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "fixedTerm" BOOLEAN NOT NULL DEFAULT false;
-- Only quick registrations introduced by the service form use this UUID prefix.
UPDATE "services" SET "fixedTerm" = true WHERE "id" ~ '^manual_[0-9a-fA-F-]{36}$' AND "fixedTerm" = false;
