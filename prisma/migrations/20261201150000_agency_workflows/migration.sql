-- Per-client forms predate the shared schema on the Insider instance.
-- IF NOT EXISTS preserves them when installing the same release on Hadar.
CREATE TABLE IF NOT EXISTS "client_material_links" (
 "id" TEXT PRIMARY KEY, "clientId" TEXT UNIQUE REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "createdById" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "enabled" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS "client_material_submissions" (
 "id" TEXT PRIMARY KEY, "linkId" TEXT NOT NULL REFERENCES "client_material_links"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "assets" JSONB NOT NULL, "taskId" TEXT UNIQUE REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "submitted" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "client_material_submissions_linkId_createdAt_idx" ON "client_material_submissions"("linkId","createdAt");
-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "workflowRuleId" TEXT;

-- AlterTable
ALTER TABLE "client_material_links" ADD COLUMN     "agencyKey" TEXT,
ALTER COLUMN "clientId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "workflow_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "client_operations" (
    "clientId" TEXT NOT NULL,
    "fields" JSONB NOT NULL DEFAULT '{}',
    "checkedCycle" TEXT,
    "checkedAt" TIMESTAMP(3),
    "checkedBy" TEXT,
    "relationshipTaskId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_operations_pkey" PRIMARY KEY ("clientId")
);

-- CreateTable
CREATE TABLE "client_operation_reviews" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "cycle" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "checkedBy" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "client_operation_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_task_rules" (
    "id" TEXT NOT NULL,
    "seedTaskId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "latestTaskId" TEXT NOT NULL,
    "nextAt" TIMESTAMP(3),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_task_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_runs" (
    "key" TEXT NOT NULL,
    "resultId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_runs_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "project_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "tasks" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_documents" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "mime" TEXT,
    "bytes" INTEGER,
    "data" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_messages" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_presence" (
    "userId" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_presence_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "client_operation_reviews_clientId_checkedAt_idx" ON "client_operation_reviews"("clientId", "checkedAt");

-- CreateIndex
CREATE UNIQUE INDEX "client_operation_reviews_clientId_cycle_key" ON "client_operation_reviews"("clientId", "cycle");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_task_rules_seedTaskId_key" ON "workflow_task_rules"("seedTaskId");

-- CreateIndex
CREATE INDEX "workflow_task_rules_enabled_nextAt_idx" ON "workflow_task_rules"("enabled", "nextAt");

-- CreateIndex
CREATE INDEX "client_documents_clientId_createdAt_idx" ON "client_documents"("clientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "team_messages_requestId_key" ON "team_messages"("requestId");

-- CreateIndex
CREATE INDEX "team_messages_createdAt_id_idx" ON "team_messages"("createdAt", "id");

-- CreateIndex
CREATE INDEX "tasks_status_dueDate_idx" ON "tasks"("status", "dueDate");

-- CreateIndex
CREATE INDEX "tasks_clientId_status_idx" ON "tasks"("clientId", "status");

-- CreateIndex
CREATE INDEX "tasks_publishDate_idx" ON "tasks"("publishDate");

-- CreateIndex
CREATE INDEX "tasks_workflowRuleId_idx" ON "tasks"("workflowRuleId");

-- CreateIndex
CREATE UNIQUE INDEX "client_material_links_agencyKey_key" ON "client_material_links"("agencyKey");

-- CreateIndex
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "task_assignees_userId_taskId_idx" ON "task_assignees"("userId", "taskId");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workflowRuleId_fkey" FOREIGN KEY ("workflowRuleId") REFERENCES "workflow_task_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_operations" ADD CONSTRAINT "client_operations_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_operation_reviews" ADD CONSTRAINT "client_operation_reviews_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_task_rules" ADD CONSTRAINT "workflow_task_rules_seedTaskId_fkey" FOREIGN KEY ("seedTaskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_task_rules" ADD CONSTRAINT "workflow_task_rules_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_templates" ADD CONSTRAINT "project_templates_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_documents" ADD CONSTRAINT "client_documents_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_documents" ADD CONSTRAINT "client_documents_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_messages" ADD CONSTRAINT "team_messages_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_presence" ADD CONSTRAINT "team_presence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data API roles receive no access. Backend policies are granted only by the
-- preparation command to the existing runtime role of the selected instance.
DO $$ DECLARE relation_name text; BEGIN
 FOREACH relation_name IN ARRAY ARRAY['workflow_settings','client_operations','client_operation_reviews','workflow_task_rules','workflow_runs','project_templates','client_documents','team_messages','team_presence','client_material_links','client_material_submissions'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation_name);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON public.%I FROM anon',relation_name); END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON public.%I FROM authenticated',relation_name); END IF;
 END LOOP;
END $$;
