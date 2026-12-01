import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { splitSql } from "./prepare-social";
const tables = ["workflow_settings", "client_operations", "client_operation_reviews", "workflow_task_rules", "workflow_runs", "project_templates", "client_documents", "team_messages", "team_presence", "client_material_links", "client_material_submissions"];
const migration = "20261201150000_agency_workflows";
const database = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL || process.env.DATABASE_URL });
async function main() {
  const url = new URL(process.env.DIRECT_URL || process.env.DATABASE_URL!);
  const test = url.hostname === "127.0.0.1" && url.port === "16544" && /^\/workflow_(test|migration_test)_\d+$/.test(url.pathname);
  const ref = process.argv.find(arg => arg.startsWith("--project-ref="))?.slice(14);
  if (!test && (!ref || !["kqswdpqgisigcbzxkzjc", "nmpglrzusdvbuhwrqkmm"].includes(ref) || new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname !== `${ref}.supabase.co` || !(url.hostname === `db.${ref}.supabase.co` || url.hostname.endsWith(".pooler.supabase.com") && decodeURIComponent(url.username) === `postgres.${ref}`))) throw Error("Select the intended Hadar or Insider administrator connection explicitly.");
  const sql = fs.readFileSync(path.join("prisma", "migrations", migration, "migration.sql"), "utf8"), checksum = crypto.createHash("sha256").update(sql).digest("hex");
  const exists = await database.$queryRaw<{ present: boolean }[]>`SELECT to_regclass('public.workflow_settings') IS NOT NULL AS present`;
  if (exists[0].present) {
    const state = await database.$queryRaw<{ value: { checksum?: string } }[]>`SELECT value FROM workflow_settings WHERE key=${"migration:" + migration}`;
    if (state[0]) { if (state[0].value.checksum !== checksum) throw Error("Installed migration checksum differs."); console.log("Workflow migration already installed."); return; }
    if (!test) throw Error("Workflow tables exist without this installation marker; inspect the schema first.");
  }
  if (!process.argv.includes("--apply")) { console.log("Workflow migration pending; no changes."); return; }
  if (!test) {
    const reportPath = process.argv.find(arg => arg.startsWith("--backup-report="))?.slice(16);
    if (!reportPath || !path.isAbsolute(reportPath)) throw Error("A current restore-verified encrypted backup report is required.");
    const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
    const instance = ref === "nmpglrzusdvbuhwrqkmm" ? "insidermidia" : "hadar";
    if (report.status !== "ok" || report.restoreVerified !== true || report.instance !== instance || Math.abs(Date.now() - Date.parse(report.createdAt)) > 14400000) throw Error("Backup report does not match this instance or is older than four hours.");
    const backup = path.resolve(path.dirname(reportPath), path.basename(report.file));
    const digest = crypto.createHash("sha256"); for await (const chunk of fs.createReadStream(backup)) digest.update(chunk);
    if (fs.statSync(backup).size !== report.bytes || digest.digest("hex") !== report.sha256) throw Error("Encrypted backup verification failed.");
  }
  const runtimeRole = decodeURIComponent(new URL(process.env.DATABASE_URL!).username).split(".")[0];
  if (!/^[a-z][a-z0-9_]{1,62}$/.test(runtimeRole) || ["anon", "authenticated", "service_role", "public"].includes(runtimeRole)) throw Error("Invalid backend runtime role.");
  await database.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(612011500)`;
    // Additive DDL only: no historical data is rewritten, removed or reassigned.
    for (const statement of splitSql(sql)) await tx.$executeRawUnsafe(statement);
    if (runtimeRole !== "postgres" && runtimeRole !== "meta_review") for (const table of tables) {
      await tx.$executeRawUnsafe(`GRANT SELECT,INSERT,UPDATE,DELETE ON public."${table}" TO "${runtimeRole}"`);
      const policy = await tx.$queryRaw<{ present: boolean }[]>`SELECT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=${table} AND policyname='workflow_runtime_access') AS present`;
      if (!policy[0].present) await tx.$executeRawUnsafe(`CREATE POLICY workflow_runtime_access ON public."${table}" TO "${runtimeRole}" USING (true) WITH CHECK (true)`);
    }
    await tx.$executeRaw`INSERT INTO workflow_settings(key,value,"updatedAt") VALUES (${"migration:" + migration}, ${JSON.stringify({ checksum, installedAt: new Date().toISOString() })}::jsonb, NOW())`;
  }, { timeout: 120000, maxWait: 20000 });
  const protectedTables = await database.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename = ANY(${tables}::text[]) AND rowsecurity`;
  if (protectedTables.length !== tables.length) throw Error("RLS verification failed.");
  console.log(JSON.stringify({ installed: migration, additive: true, protectedTables: protectedTables.length }));
}
main().catch(error => { console.error((error as { code?: string }).code || (error as Error).message?.slice(0, 160)); process.exitCode = 1; }).finally(() => database.$disconnect());
