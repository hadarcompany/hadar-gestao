import assert from "node:assert/strict";
import test from "node:test";
import { loadRouteModule } from "./helpers/route-module";

const origin = "https://navy.example";

test("team activity checks the administrator role before reading task events", async () => {
  let role = "MEMBER", lookups = 0;
  const { GET } = loadRouteModule("app/api/team-chat/route.ts", {
    "@/lib/prisma": { prisma: new Proxy({}, { get() { throw Error("Unexpected access to message or user data"); } }) },
    "@/lib/workflows/http": {
      workflowAuth: async () => ({ auth: { id: "operator", role } }),
      text: (value: string | null) => value ?? "",
    },
    "@/lib/team-activity": { recentTeamActivity: async (actor: string) => { lookups++; assert.equal(actor, "target"); return []; } },
  });
  const request = new Request(origin + "/api/team-chat?activity=1&actor=target");
  assert.equal((await GET(request)).status, 403);
  assert.equal(lookups, 0);
  role = "ADMIN";
  const result = await GET(request);
  assert.deepEqual(await result.json(), { events: [] });
  assert.equal(lookups, 1);
  assert.match(result.headers.get("cache-control")!, /no-store/);
});

test("feed only signs available media in the selected client and preserves removed media entries", async () => {
  const assets = [{ id: "one", clientId: "client", path: "path-a", mime: "image/jpeg" }];
  const account = { id: "account", name: "Instagram", provider: "INSTAGRAM" };
  let checked = false;
  class SocialError extends Error { constructor(message: string, public status = 400) { super(message); } }
  const { GET } = loadRouteModule("app/api/social/feed/route.ts", {
    "@/lib/prisma": { prisma: {
      socialAsset: { findMany: async ({ where }: any) => {
        assert.equal(where.clientId, "client"); assert.equal(where.state, "AVAILABLE"); return assets;
      } },
      socialPost: { findMany: async ({ where }: any) => {
        assert.equal(where.account.provider, "INSTAGRAM"); assert.equal(where.format.not, "STORY");
        return [
          { id: "post-one", media: [{ id: "one", path: "path-a", mime: "image/jpeg" }], options: {}, account },
          { id: "post-two", media: [{ id: "missing", path: "gone", mime: "image/jpeg" }], options: {}, account },
        ];
      } },
    } },
    "@/lib/social/core": { socialAuth: async () => ({ auth: {} }), SocialError, failure: (error: SocialError) => Response.json({ error: error.message }, { status: error.status ?? 500 }) },
    "@/lib/social/query": { editorialFilter: async (query: URLSearchParams) => {
      assert.equal(query.get("provider"), "INSTAGRAM");
      return { clientId: query.get("clientId"), account: { provider: query.get("provider") } };
    } },
    "@/lib/social/storage": { signAvailableSocialAsset: async (asset: { clientId: string }) => { checked = true; assert.equal(asset.clientId, "client"); return origin + "/signed"; } },
  }, { URLSearchParams });
  assert.equal((await GET(new Request(origin + "/api/social/feed?clientId=all&month=2026-12"))).status, 400);
  const response = await GET(new Request(origin + "/api/social/feed?clientId=client&month=2026-12"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.posts.map((item: any) => item.previewUrl), [origin + "/signed", null]);
  assert.equal("media" in body.posts[0], false);
  assert.equal(checked, true);
});
