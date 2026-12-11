import assert from "node:assert/strict";
import test from "node:test";
import { guardApiRequest } from "../lib/api-guard";
import { checkinWeeks, validCheckinWeek, weeklyPeriod } from "../lib/weekly-checkin";
import { FeedFormat, feedImageType } from "../lib/social/feed-planning";
import { loadRouteModule } from "./helpers/route-module";
import { weeklyOverdueCutoff, type WeeklyOverdueTask } from "../lib/weekly-overdue";

test("prazo de sexta às 17h de Brasília permanece devido sábado e segunda", () => {
  const cases = [
    ["2026-12-11T02:59:59Z", false, false, "2026-11-30"],
    ["2026-12-11T03:00:00Z", true, false, "2026-11-30"],
    ["2026-12-11T19:59:59Z", true, false, "2026-11-30"],
    ["2026-12-11T20:00:00Z", true, true, "2026-12-07"],
    ["2026-12-12T15:00:00Z", true, true, "2026-12-07"],
    ["2026-12-14T10:00:00Z", false, false, "2026-12-07"],
  ] as const;
  for (const [at, open, due, lastDue] of cases) {
    const got = checkinWeeks(new Date(at));
    assert.deepEqual([got.open, got.due, got.lastDue], [open, due, lastDue], at);
  }
  assert.equal(weeklyPeriod("2026-12-07").activity.lt.toISOString(), "2026-12-14T03:00:00.000Z");
  assert.equal(validCheckinWeek("2026-02-30"), null);
});

test("a pendência bloqueia operações e permite enviar a própria semana e recuperar o acesso", async () => {
  const auth = { id: "member", name: "Membro", email: "member@example.invalid", role: "MEMBER", image: null,
    permissions: { tarefas: "edit" }, weeklyCheckin: { configured: true, enabled: true, pendingWeek: "2026-12-07" } };
  const request = new Request("https://example.invalid/api/tasks", { method: "POST" });
  assert.equal((await guardApiRequest(auth, request, "/api/tasks"))?.status, 423);
  assert.equal(await guardApiRequest(auth, request, "/api/weekly-reviews"), null);
  assert.equal((await guardApiRequest(auth, request, "/api/weekly-reviews/locking"))?.status, 403);
  assert.equal(await guardApiRequest({ ...auth, role: "ADMIN" }, request, "/api/weekly-reviews/locking"), null);
  assert.equal(await guardApiRequest({ ...auth, weeklyCheckin: { ...auth.weeklyCheckin, pendingWeek: null } }, request, "/api/tasks"), null);
});

test("uma resposta pendente só pode ser resolvida enviando a semana exigida", async () => {
  const who = { id: "user", weeklyCheckin: { pendingWeek: "2026-12-07" } };
  let completion: any;
  const tx = {
    $executeRaw: async () => 1,
    task: { count: async () => 4, updateMany: async (args: unknown) => { completion = args; } },
    weeklyReview: { findFirst: async () => null, create: async ({ data }: { data: unknown }) => data },
  };
  const route = loadRouteModule("app/api/weekly-reviews/route.ts", {
    "@/lib/api-guard": { guardApiRequest: async () => null },
    "@/lib/supabase/get-server-auth": { getServerAuth: async () => who },
    "@/lib/prisma": { prisma: { $transaction: (work: (db: typeof tx) => unknown) => work(tx) } },
    "@/lib/instance-brand": { instanceBrand: () => "hadar" },
    "@/lib/weekly-checkin-server": { weeklyOverdueByMember: async () => new Map() },
  });
  const answer = (week: string, difficulties = "Nenhuma") => route.POST(new Request("https://example.invalid/api/weekly-reviews", {
    method: "POST", body: JSON.stringify({ week, howWasWeek: "Boa", difficulties, improvements: "Ajustar prazos" }),
  }));
  assert.equal((await answer("2026-12-14")).status, 409);
  assert.equal((await answer("2026-12-07", " ")).status, 400);
  const response = await answer("2026-12-07");
  assert.equal(response.status, 201);
  assert.equal((await response.json()).tasksCompleted, 4);
  assert.equal(completion.where.id, "weekly-review:2026-12-07:user");
});

test("o recorte usa as datas de Brasília e inclui as entregas da sexta no fechamento", () => {
  const thursday = weeklyOverdueCutoff("2026-12-07", new Date("2026-12-11T02:00:00Z"));
  assert.equal(thursday.dueBefore.toISOString(), "2026-12-10T00:00:00.000Z");
  const friday = weeklyOverdueCutoff("2026-12-07", new Date("2026-12-11T12:00:00Z"));
  assert.equal(friday.dueBefore.toISOString(), "2026-12-12T00:00:00.000Z");
  assert.equal(friday.deadlinePassed, false);
  const monday = weeklyOverdueCutoff("2026-12-07", new Date("2026-12-14T12:00:00Z"));
  assert.equal(monday.asOf.toISOString(), "2026-12-11T20:00:00.000Z");
  assert.equal(monday.dueBefore.toISOString(), "2026-12-12T00:00:00.000Z");
  assert.equal(monday.deadlinePassed, true);
});

test("a revisão só libera depois de justificar cada tarefa e salva a identificação do lançamento", async () => {
  const mockWeek = { week: "2026-12-07", open: true };
  const tasks: WeeklyOverdueTask[] = [
    { id: "traffic", title: "Revisar o tráfego pago", clientName: "Cliente 1", dueOn: "2026-12-11", completedLate: false, reason: null },
    { id: "content", title: "Revisar o roteiro", clientName: null, dueOn: "2026-12-10", completedLate: false, reason: null },
  ];
  let completed = 0;
  const tx = {
    $executeRaw: async () => 1,
    task: { count: async () => 4, updateMany: async () => { completed++; } },
    weeklyReview: { findFirst: async () => null, create: async ({ data }: { data: unknown }) => data },
  };
  const route = loadRouteModule("app/api/weekly-reviews/route.ts", {
    "@/lib/api-guard": { guardApiRequest: async () => null },
    "@/lib/supabase/get-server-auth": { getServerAuth: async () => ({ id: "felipe", weeklyCheckin: { pendingWeek: mockWeek.week } }) },
    "@/lib/prisma": { prisma: { $transaction: (work: (db: typeof tx) => unknown) => work(tx) } },
    "@/lib/instance-brand": { instanceBrand: () => "hadar" },
    "@/lib/weekly-checkin": { CHECKIN_TASK_PREFIX: "weekly-review:", checkinTaskId: () => "review", checkinWeeks: () => mockWeek, validCheckinWeek, weeklyPeriod },
    "@/lib/weekly-checkin-server": { weeklyOverdueByMember: async (_week: string, ids: string[], db: typeof tx) => {
      assert.equal(ids.join(), "felipe");
      assert.equal(db, tx);
      return new Map([["felipe", tasks]]);
    } },
  });
  const answer = (overdueReasons: Record<string, string>) => route.POST(new Request("https://example.invalid/api/weekly-reviews", {
    method: "POST", body: JSON.stringify({ week: mockWeek.week, howWasWeek: "Boa", difficulties: "Nenhuma", improvements: "Ajustar prazos", overdueReasons }),
  }));
  const invalid = await answer({ traffic: " ", content: "Recebi o roteiro após o prazo" });
  assert.equal(invalid.status, 422);
  assert.deepEqual((await invalid.json()).missingTaskIds, ["traffic"]);
  assert.equal(completed, 0);
  const valid = await answer({ traffic: " Aguardando acesso à conta de anúncios ", content: "Recebi o roteiro após o prazo", anotherUserTask: "Não registrar" });
  assert.equal(valid.status, 201);
  const saved = (await valid.json()).overdueTasks;
  assert.equal(saved.length, 2);
  assert.deepEqual(saved[1], { ...tasks[0], reason: "Aguardando acesso à conta de anúncios" });
  assert.equal(completed, 1);
});

test("planejamento aceita arte e capa sem consultar uma conta conectada", async () => {
  let inMemory: any;
  const socialFeedPreview = {
    aggregate: async () => ({ _sum: { bytes: inMemory?.bytes || 0 } }),
    create: async ({ data }: { data: Record<string, unknown> }) => (inMemory = { ...data, id: "image", updatedAt: new Date() }),
    findUnique: async ({ where }: { where: { id: string; clientId: string } }) => inMemory?.clientId === where.clientId ? inMemory : null,
    update: async ({ data }: { data: Record<string, unknown> }) => (inMemory = { ...inMemory, ...data }),
    deleteMany: async ({ where }: { where: { clientId: string } }) => {
      if (where.clientId !== inMemory?.clientId) return { count: 0 };
      inMemory = null;
      return { count: 1 };
    },
  };
  const route = loadRouteModule("app/api/social/feed-planning/route.ts", {
    "@/lib/prisma": { prisma: { socialFeedPreview, $transaction: (work: (db: unknown) => unknown) => work({ socialFeedPreview, $executeRaw: async () => 1 }) } },
    "@/lib/social/core": {
      socialAuth: async (request: Request) => request.headers.has("authorization") ? { auth: { id: "planner" } } : { response: Response.json({}, { status: 401 }) },
      requireClient: async (id: string) => id,
      SocialError: class extends Error { constructor(message: string, public status = 400) { super(message); } },
      failure: (error: { status?: number }) => Response.json({}, { status: error.status || 500 }),
    },
  });
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  assert.equal(feedImageType(jpeg), "image/jpeg");
  const get = (clientId: string, auth = true, method = "GET") => new Request(`https://test.invalid/feed?clientId=${clientId}&id=image`, {
    method, headers: auth ? { Authorization: "Bearer Test" } : {},
  });
  function write(format: FeedFormat, type: string, method: "POST" | "PATCH") {
    const body = new FormData();
    body.set("clientId", "client1"); body.set("title", "Campanha"); body.set("format", format);
    if (method === "POST") body.set("file", new File([jpeg], "capa.jpg", { type }));
    return new Request("https://test.invalid/feed?id=image", { body, method, headers: { Authorization: "Bearer Test" } });
  }
  assert.equal((await route.POST(write("REEL", "image/png", "POST"))).status, 400);
  assert.equal((await route.POST(write("REEL", "image/jpeg", "POST"))).status, 201);
  assert.equal(inMemory.format, "REEL");
  assert.equal((await route.GET(get("client2"))).status, 404);
  assert.equal((await route.GET(get("client1", false))).status, 401);
  assert.equal((await route.GET(get("client1"))).headers.get("Content-Type"), "image/jpeg");
  assert.equal((await route.PATCH(write("POST", "", "PATCH"))).status, 200);
  assert.equal(inMemory.format, "POST");
  assert.equal((await route.DELETE(get("client2", true, "DELETE"))).status, 404);
  assert.equal((await route.DELETE(get("client1", true, "DELETE"))).status, 200);
});
