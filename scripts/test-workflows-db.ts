// Run only with .env.workflow-test against the disposable database over SSH.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { loadRouteModule } from "../tests/helpers/route-module";
import { guardApiRequest } from "../lib/api-guard";
const url = new URL(process.env.DATABASE_URL!);
assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, "16544"); assert.match(url.pathname, /^\/workflow_test_\d+$/);
const db = new PrismaClient({ datasourceUrl: url.href });
async function main() {
  assert.equal(await db.user.count(), 0, "This must be an empty disposable database.");
  Object.assign(process.env, { INSTANCE_BRAND: "insider", MATERIALS_ENABLED: "true", MATERIALS_LINK_SECRET: "test-link-".repeat(8), MATERIALS_STORAGE_SECRET: "test-storage-".repeat(8), MATERIALS_STORAGE_URL: "https://materials.example.invalid/material-storage/", MATERIALS_EDITOR_EMAIL: "editor@example.invalid", MATERIALS_READY_EMAIL: "ready@example.invalid", INSTANCE_TRIAL_ENDS_AT: "", APP_URL: "https://insider.example.invalid" });
  const admin = await db.user.create({ data: { id: "workflow-admin", name: "Admin", email: "admin@example.invalid", password: "test-no-auth", role: "ADMIN" } });
  const editor = await db.user.create({ data: { name: "Guilherme", email: "editor@example.invalid", password: "test-no-auth" } });
  const ready = await db.user.create({ data: { name: "Daniela", email: "ready@example.invalid", password: "test-no-auth" } });
  const client = await db.client.create({ data: { name: "Empresa de Teste" } });
  const auth = { ...admin, image: null, permissions: null };
  const helpers = { workflowAuth: async (req: Request, route: string, taskId?: string) => { const response = await guardApiRequest(auth, req, route, taskId, db); return response ? { response } : { auth }; }, workflowError: (error: Error) => Response.json({ error: error.message }, { status: 400 }), text: (value: any, _max: number, required = false) => { if (required && !value) throw Error("Required"); return value || ""; } };
  const load = (file: string, extra = {}) => loadRouteModule(file, { "@/lib/prisma": { prisma: db }, "@/lib/workflows/http": helpers, ...extra });
  const request = (path: string, body: unknown, method = "POST") => new Request("https://insider.example.invalid" + path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const operations = load("app/api/clients/operations/route.ts");
  await operations.PATCH(request("/api/clients/operations", { action: "owner", userId: editor.id }, "PATCH"));
  const fields = { observation: "Verificar o relacionamento", relationship: true, budgetCents: 125099 };
  let response = await operations.PATCH(request("/api/clients/operations", { clientId: client.id, version: 0, fields, checked: true }, "PATCH")); assert.equal(response.status, 200);
  const first = await response.json(); assert.ok(first.checkedCycle); assert.equal(first.fields.budgetCents, 125099);
  response = await operations.PATCH(request("/api/clients/operations", { clientId: client.id, version: 1, fields }, "PATCH")); assert.equal(response.status, 200);
  assert.equal(await db.task.count({ where: { clientId: client.id } }), 1, "Repeated flags reuse one open follow-up");
  assert.equal(await db.clientOperationReview.count(), 1);
  assert.equal((await operations.PATCH(request("/api/clients/operations", { clientId: client.id, version: 0, fields }, "PATCH"))).status, 400, "Stale updates must not overwrite another teammate");
  const source = await db.task.create({ data: { title: "Recurring review", createdById: admin.id, clientId: client.id, dueDate: new Date("2026-12-02T00:00:00Z"), checklist: [{ id: "one", text: "Review", checked: true }], assignees: { create: { userId: ready.id } } } });
  const workflow = load("app/api/tasks/[id]/workflow/route.ts");
  const ctx = { params: Promise.resolve({ id: source.id }) };
  response = await workflow.PUT(request(`/api/tasks/${source.id}/workflow`, { recurrence: null, leadMinutes: 60, dueTime: "09:00" }, "PUT"), ctx); assert.equal(response.status, 200);
  const rule = await response.json();
  const { runWorkflowWorker } = await import("../lib/workflows/worker");
  await Promise.all([runWorkflowWorker(new Date("2026-12-02T11:15:00Z")), runWorkflowWorker(new Date("2026-12-02T11:15:00Z"))]);
  assert.equal(await db.notification.count({ where: { taskId: source.id, userId: ready.id } }), 1, "Concurrent reminder runs are idempotent");
  await db.workflowTaskRule.update({where:{id:rule.id},data:{nextAt:new Date("2026-12-04T12:00:00Z"),config:{recurrence:{mode:"weekly",days:[1,3,5],time:"09:00",intervalDays:7,endDate:null},leadMinutes:60,dueTime:"09:00"}}});
  await Promise.all([runWorkflowWorker(new Date("2026-12-04T11:15:00Z")), runWorkflowWorker(new Date("2026-12-04T11:15:00Z"))]);
  const occurrences = await db.task.findMany({ where: { workflowRuleId: rule.id }, include: { assignees: true } }); assert.equal(occurrences.length, 1); assert.equal((occurrences[0].checklist as any)[0].checked, false); assert.equal(occurrences[0].assignees[0].userId, ready.id);
  assert.equal(await db.notification.count({where:{taskId:occurrences[0].id,userId:ready.id}}),1,"A future recurring occurrence gets its advance reminder");
  await db.workflowTaskRule.update({ where: { id: rule.id }, data: { enabled: false } }); await runWorkflowWorker(new Date("2026-12-04T12:00:00Z")); assert.equal(await db.task.count({ where: { workflowRuleId: rule.id } }), 1);
  const project = await db.project.create({ data: { name: "Source", tasks: { create: [{ title: "Step A", createdById: admin.id, dueDate: new Date("2026-12-01"), checklist: [{ id: "a", text: "Check", checked: true }] }, { title: "Step B", createdById: admin.id, dueDate: new Date("2026-12-04") }] } } });
  const templates = load("app/api/projects/templates/route.ts");
  response = await templates.POST(request("/api/projects/templates", { name: "Reusable process", projectId: project.id })); assert.equal(response.status, 201); const template = await response.json();
  const instantiate = { action: "instantiate", templateId: template.id, requestId: randomUUID(), name: "New project", startDate: "2027-01-10", clientId: client.id };
  const projects = await Promise.all([templates.POST(request("/api/projects/templates", instantiate)), templates.POST(request("/api/projects/templates", instantiate))]); const ids = await Promise.all(projects.map(async r => { assert.equal(r.status, 201); return (await r.json()).id; })); assert.equal(ids[0], ids[1]);
  const copied = await db.task.findMany({ where: { projectId: ids[0] }, orderBy: { dueDate: "asc" } }); assert.equal(copied.length, 2); assert.equal(copied[1].dueDate!.toISOString().slice(0, 10), "2027-01-13"); assert.equal((copied[0].checklist as any)[0].checked, false);
  const materials = await import("../lib/materials/server");
  const link = await db.clientMaterialLink.create({ data: { id: materials.newLinkId(), agencyKey: "primary", createdById: admin.id } }); const token = materials.linkToken(link.id);
  for (const [company, needsEditing, expectedClient, assignee] of [["Empresa de Teste", true, client.id, editor.id], ["Empresa desconhecida", false, null, ready.id]] as const) {
    const id = randomUUID(); await materials.startMaterialSubmission(token, id, []); await Promise.all([materials.completeMaterialSubmission(token, id, { company, needsEditing, observations: "Criar o material" }), materials.completeMaterialSubmission(token, id, { company, needsEditing, observations: "Criar o material" })]);
    const task = await db.task.findUniqueOrThrow({ where: { id: `material.${id}` }, include: { assignees: true } }); assert.equal(task.clientId, expectedClient); assert.equal(task.assignees[0].userId, assignee); assert.equal(await db.task.count({ where: { id: task.id } }), 1);
  }
  assert.equal(await db.client.count(), 1, "Unknown company names never create duplicate clients");
  const chat = load("app/api/team-chat/route.ts"); const body = { requestId: randomUUID(), content: "Hello @Daniela" };
  const results = await Promise.all([chat.POST(request("/api/team-chat", body)), chat.POST(request("/api/team-chat", body))]); for (const r of results) assert.equal(r.status, 201);
  assert.equal(await db.teamMessage.count(), 1); assert.equal(await db.notification.count({ where: { userId: ready.id, type: "MENTION" } }), 1);
  const documents=load("app/api/clients/[id]/documents/route.ts"); const docContext={params:Promise.resolve({id:client.id})};
  const form=new FormData();form.set("name","Briefing file");form.set("file",new File(["Test document"],"briefing.txt",{type:"text/plain"}));
  response=await documents.POST(new Request("https://insider.example.invalid/api/clients/"+client.id+"/documents",{method:"POST",body:form}),docContext);assert.equal(response.status,201);const document=await response.json();assert.equal(document.data,undefined);
  response=await documents.GET(new Request("https://insider.example.invalid/api/clients/"+client.id+"/documents"),docContext);assert.equal((await response.json())[0].data,undefined,"File bytes do not travel in metadata lists");
  response=await documents.GET(new Request("https://insider.example.invalid/api/clients/"+client.id+"/documents?file="+document.id),docContext);assert.equal(await response.text(),"Test document");assert.match(response.headers.get("content-disposition")!,/^attachment/);
  assert.equal((await documents.GET(new Request("https://insider.example.invalid/api/clients/wrong/documents?file="+document.id),{params:Promise.resolve({id:"wrong"})})).status,404);
  const malicious=new FormData();malicious.set("name","Unsafe link");malicious.set("url","javascript:alert(1)");assert.equal((await documents.POST(new Request("https://insider.example.invalid/api/clients/"+client.id+"/documents",{method:"POST",body:malicious}),docContext)).status,400);
  await db.client.update({where:{id:client.id},data:{cpfCnpj:"12345678901"}});
  const originalFetch=global.fetch; let customerCreates=0;
  Object.assign(process.env,{ASAAS_ENVIRONMENT:"sandbox",ASAAS_API_KEY:"$aact_hmlg_test_only_not_a_real_key_1234567890"});
  global.fetch=async(input,init)=>{
    const url=new URL(String(input)); assert.equal(url.origin,"https://api-sandbox.asaas.com"); assert.equal(url.pathname,"/v3/customers");
    if(init?.method === "POST") { customerCreates++; const body=JSON.parse(String(init.body)); assert.equal(body.externalReference,client.id); return Response.json({id:"cus_fixture",name:body.name,externalReference:client.id}); }
    return Response.json({data:[],hasMore:false});
  };
  try { const {syncAsaasCustomer}=await import("../lib/workflows/asaas-customer"); const ids=await Promise.all([syncAsaasCustomer(client.id),syncAsaasCustomer(client.id),syncAsaasCustomer(client.id)]); assert.deepEqual(ids,["cus_fixture","cus_fixture","cus_fixture"]); assert.equal(customerCreates,1,"Concurrent retries create one customer and no charge"); }
  finally {global.fetch=originalFetch;}
  const {prisma:sharedDatabase}=await import("../lib/prisma"); const {syncAsaasCustomer:syncCustomer}=await import("../lib/workflows/asaas-customer");
  const delayed=await db.client.create({data:{name:"Delayed Asaas fixture",cpfCnpj:"98765432100"}});
  let postStarted!:()=>void, releasePost!:()=>void; const started=new Promise<void>(resolve=>postStarted=resolve), gate=new Promise<void>(resolve=>releasePost=resolve);
  global.fetch=async(input,init)=>{if(init?.method === "POST"){postStarted();await gate;return Response.json({id:"cus_delayed",name:"Delayed fixture",externalReference:delayed.id});}return Response.json({data:[],hasMore:false});};
  const delayedSync=syncCustomer(delayed.id);
  try {await started;const available=await Promise.race([sharedDatabase.task.count().then(()=>true),new Promise<boolean>(resolve=>setTimeout(()=>resolve(false),2500))]);releasePost();assert.equal(available,true,"Asaas network calls never block the single app database connection");await delayedSync;}
  finally {releasePost();global.fetch=originalFetch;}
  const lost=await db.client.create({data:{name:"Lost response fixture",cpfCnpj:"12312312312"}});let remoteCreated=false,lostPosts=0;
  global.fetch=async(input,init)=>{const url=new URL(String(input));if(init?.method === "POST"){remoteCreated=true;lostPosts++;throw new Error("Simulated lost response after creation");}return Response.json({data:remoteCreated&&url.searchParams.get("externalReference")===lost.id?[{id:"cus_lost",name:lost.name,externalReference:lost.id}]:[],hasMore:false});};
  try {await assert.rejects(()=>syncCustomer(lost.id));assert.equal(await syncCustomer(lost.id),"cus_lost");assert.equal(lostPosts,1,"A lost response reconciles the previous customer without creating twice");}finally{global.fetch=originalFetch;}
  console.log(JSON.stringify({ passed: true, cases: ["optimistic concurrency", "relationship dedupe", "review history", "reminder race", "recurrence race/pause/checklist reset", "template atomic retry/relative dates", "public agency routing/unknown company/retry", "chat retry/mentions", "Asaas single-connection pool/concurrent customer creation/no charges", "client document upload/metadata/privacy/download isolation", "Asaas slow provider releases app pool/lost response recovery"] }));
  await db.clientDocument.deleteMany(); await db.clientMaterialLink.deleteMany(); await db.teamMessage.deleteMany(); await db.teamPresence.deleteMany(); await db.workflowTaskRule.deleteMany(); await db.workflowRun.deleteMany(); await db.workflowSetting.deleteMany(); await db.projectTemplate.deleteMany(); await db.task.deleteMany(); await db.project.deleteMany(); await db.client.deleteMany(); await db.user.deleteMany();
  const { prisma } = await import("../lib/prisma"); await prisma.$disconnect();
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
