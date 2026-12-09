import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest, NextResponse } from "next/server";
import { parseBulkReview, applyBulkReview } from "../lib/client-review-bulk";
import { documentDownload, documentFileName } from "../lib/client-document-download";
import { imageMimeType, isHeicImage } from "../lib/image-files";
import { LOGO_MIMES, MAX_LOGO_BYTES } from "../lib/client-logo";
import { loadRouteModule } from "./helpers/route-module";

test("bulk selection rejects duplicates, stale input shapes and unrecognized statuses", () => {
  const clients = [{ id: "b", version: 2 }, { id: "a", version: 0 }];
  assert.deepEqual(parseBulkReview({ clients, reviewStatus: "" }).clients.map(c => c.id), ["a", "b"]);
  for (const body of [null, { clients: [], reviewStatus: "" }, { clients: Array(501).fill(clients[0]), reviewStatus: "" }, { clients: [clients[0], clients[0]], reviewStatus: "" }, { clients: [{ id: "a", version: -1 }], reviewStatus: "" }, { clients, reviewStatus: "all-approved" }]) assert.throws(() => parseBulkReview(body));
});

test("a concurrent or missing client aborts bulk review before any write", async () => {
  for (const rows of [[{ id: "a", operations: { version: 4 } }, { id: "b", operations: null }], [{ id: "a", operations: { version: 3 } }]]) {
    let statements = 0;
    const tx = { $executeRaw: async () => { statements++; }, client: { findMany: async () => rows } };
    await assert.rejects(applyBulkReview(tx as any, parseBulkReview({ clients: [{ id: "a", version: 3 }, { id: "b", version: 0 }], reviewStatus: "" }), "Operator", new Date(), "cycle", "2026-12-09"), /Nenhuma alteração/);
    assert.equal(statements, 1, "only the shared lock ran");
  }
});

test("stored attachments and Google file/document links expose direct downloads without a server proxy", () => {
  assert.equal(documentFileName("Briefing", "application/pdf"), "Briefing.pdf");
  assert.equal(documentFileName("Logo.JPEG", "image/jpeg"), "Logo.JPEG");
  assert.equal(documentDownload("client", { id: "file" })?.href, "/api/clients/client/documents?file=file");
  const file = documentDownload("c", { id: "1", url: "https://drive.google.com/file/d/Abc_123/view?resourcekey=test" })!;
  assert.equal(file.download, true); assert.equal(new URL(file.href).searchParams.get("id"), "Abc_123"); assert.equal(new URL(file.href).searchParams.get("resourcekey"), "test");
  for (const [kind, format] of [["document", "pdf"], ["spreadsheets", "xlsx"], ["presentation", "pptx"]]) assert.equal(documentDownload("c", { id: "1", url: `https://docs.google.com/${kind}/d/abc/edit` })?.href, `https://docs.google.com/${kind}/d/abc/export?format=${format}`);
  assert.equal(documentDownload("c", { id: "1", url: "https://drive.google.com/drive/folders/abc" })?.download, false);
  assert.equal(documentDownload("c", { id: "1", url: "https://drive.google.com.evil.test/file/d/abc/view" })?.download, false);
  for (const url of ["javascript:alert(1)", "https://user:password@example.test/file"]) assert.equal(documentDownload("c", { id: "1", url }), null);
});

test("stored document downloads remain scoped to the client and retain a usable filename", async () => {
  const route = loadRouteModule("app/api/clients/[id]/documents/route.ts", {
    "@/lib/workflows/http": { workflowAuth: async () => ({ auth: { id: "viewer" } }) },
    "@/lib/prisma": { prisma: { clientDocument: { findFirst: async ({ where }: any) => where.clientId === "owner" && where.id === "file" ? { name: "Briefing", mime: "application/pdf", data: Buffer.from("%PDF-fixture").toString("base64") } : null } } },
    "@/lib/client-document-download": { documentFileName },
  });
  const request = new Request("https://app.test/api/clients/owner/documents?file=file");
  const response = await route.GET(request, { params: Promise.resolve({ id: "owner" }) });
  assert.equal(response.status, 200); assert.match(response.headers.get("content-disposition")!, /Briefing.pdf/); assert.equal(await response.text(), "%PDF-fixture");
  assert.equal((await route.GET(request, { params: Promise.resolve({ id: "other" }) })).status, 404);
});

function logoRoute(denied = false) {
  let saved = "";
  const route = loadRouteModule("app/api/clients/[id]/logo/route.ts", {
    "@/lib/supabase/get-server-auth": { getServerAuth: async () => ({ id: "admin" }) },
    "@/lib/api-guard": { guardApiRequest: async () => denied ? NextResponse.json({ error: "Denied" }, { status: 403 }) : null },
    "@/lib/prisma": { prisma: { client: { update: async ({ data }: any) => { saved = data.logoUrl; return { id: "client", updatedAt: new Date("2026-12-09T12:00:00Z") }; } } } },
    "@/lib/media": { dataUrlResponse: () => new Response() },
    "@/lib/image-files": { imageMimeType, isHeicImage },
    "@/lib/client-logo": { LOGO_MIMES, MAX_LOGO_BYTES },
    "@/lib/heic": { heicToJpeg: async () => { throw Error("Not used"); } },
  });
  return { POST: route.POST, saved: () => saved };
}

test("logo uploads infer missing MIME and return a versioned image URL instead of the base64 image", async () => {
  const route = logoRoute(), body = new FormData();
  body.set("file", new File([Buffer.from("iVBORw0KGgo=", "base64")], "LOGO.PNG", { type: "application/octet-stream" }));
  const response = await route.POST(new NextRequest("https://app.test/api/clients/client/logo", { method: "POST", body }), { params: Promise.resolve({ id: "client" }) });
  assert.equal(response.status, 200); assert.match(route.saved(), /^data:image\/png;base64,/);
  const data = await response.json(); assert.match(data.logoUrl, /^\/api\/clients\/client\/logo\?v=\d+$/); assert.ok(JSON.stringify(data).length < 120);
});

test("logo limits and permissions reject the request without storing anything", async () => {
  const context = { params: Promise.resolve({ id: "client" }) };
  let route = logoRoute();
  const oversized = await route.POST(new NextRequest("https://app.test/api/clients/client/logo", { method: "POST", headers: { "Content-Length": String(MAX_LOGO_BYTES + 20000) }, body: "x" }), context);
  assert.equal(oversized.status, 413); assert.equal(route.saved(), "");
  const body = new FormData(); body.set("file", new File(["<html>bad</html>"], "page.html", { type: "text/html" }));
  assert.equal((await route.POST(new NextRequest("https://app.test/api/clients/client/logo", { method: "POST", body }), context)).status, 400);
  route = logoRoute(true); assert.equal((await route.POST(new NextRequest("https://app.test/api/clients/client/logo", { method: "POST", body: "ignored" }), context)).status, 403); assert.equal(route.saved(), "");
});
