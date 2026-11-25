import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

class SocialError extends Error {}
const appId = "test-app";
const future = Math.floor(Date.now() / 1000) + 86400;

function loadMeta(responses: unknown[]) {
  const module = { exports: {} as any };
  const calls: { url: URL; options: RequestInit }[] = [];
  const source = ts.transpileModule(readFileSync("lib/social/meta.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(source, {
    module, exports: module.exports, URL, URLSearchParams, AbortSignal,
    require: (name: string) => {
      assert.equal(name, "./core");
      return {
        SocialError,
        graphVersion: () => "v26.0",
        settings: () => ({ id: appId, secret: "test-secret", redirect: "https://review.example.test/api/social/callback/facebook" }),
      };
    },
    fetch: async (url: URL | string, options: RequestInit) => {
      calls.push({ url: new URL(url), options });
      assert(responses.length, "Unexpected provider request");
      return Response.json(responses.shift());
    },
  });
  return { ...module.exports, calls };
}

test("Facebook com expires_in mantém a validade informada sem consultas extras", async () => {
  const api = loadMeta([{ access_token: "short" }, { access_token: "long", expires_in: 3600 }]);
  const before = Date.now();
  const result = await api.exchangeCode("FACEBOOK", "code", "https://review.example.test");
  assert.equal(result.token, "long");
  assert(result.expiresAt.getTime() >= before + 3600000);
  assert(result.expiresAt.getTime() <= Date.now() + 3600000);
  assert.equal(api.calls.length, 2);
});

test("Facebook sem expires_in consulta a Meta e usa expires_at do mesmo aplicativo", async () => {
  const api = loadMeta([
    { access_token: "short" }, { access_token: "long" },
    { data: { app_id: appId, is_valid: true, expires_at: future } },
  ]);
  const result = await api.exchangeCode("FACEBOOK", "code", "https://review.example.test");
  assert.equal(result.expiresAt.getTime(), future * 1000);
  assert.equal(api.calls[2].url.pathname, "/v26.0/debug_token");
  assert.equal(api.calls[2].url.searchParams.get("input_token"), "long");
  assert.equal((api.calls[2].options.headers as Record<string, string>).Authorization, "Bearer test-app|test-secret");
});

test("Facebook só mantém validade indefinida quando a Meta informa zero explicitamente", async () => {
  const api = loadMeta([
    { access_token: "short" }, { access_token: "long", expires_in: 0 },
    { data: { app_id: appId, is_valid: true, expires_at: 0, data_access_expires_at: 0 } },
  ]);
  const result = await api.exchangeCode("FACEBOOK", "code", "https://review.example.test");
  assert.equal(result.expiresAt, null);
});

test("prazo de acesso aos dados também limita uma autorização do Facebook", async () => {
  for (const tokenExpiry of [0, future + 3600]) {
    const api = loadMeta([
      { access_token: "short" }, { access_token: "long" },
      { data: { app_id: appId, is_valid: true, expires_at: tokenExpiry, data_access_expires_at: future } },
    ]);
    const result = await api.exchangeCode("FACEBOOK", "code", "https://review.example.test");
    assert.equal(result.expiresAt.getTime(), future * 1000);
  }
});

for (const [label, data] of Object.entries({
  invalid: { app_id: appId, is_valid: false, expires_at: future },
  wrongApp: { app_id: "other-app", is_valid: true, expires_at: future },
  missingExpiry: { app_id: appId, is_valid: true },
  negativeExpiry: { app_id: appId, is_valid: true, expires_at: -1 },
  expired: { app_id: appId, is_valid: true, expires_at: 1 },
  expiredDataAccess: { app_id: appId, is_valid: true, expires_at: 0, data_access_expires_at: 1 },
  invalidDataAccess: { app_id: appId, is_valid: true, expires_at: 0, data_access_expires_at: -1 },
  providerError: { app_id: appId, is_valid: true, expires_at: future, error: { message: "secret must not reach the app" } },
})) {
  test(`Facebook recusa metadados inseguros: ${label}`, async () => {
    const api = loadMeta([{ access_token: "short" }, { access_token: "long" }, { data }]);
    await assert.rejects(api.exchangeCode("FACEBOOK", "code", "https://review.example.test"), (error: Error) => {
      assert(error instanceof SocialError);
      assert(!error.message.includes("secret"));
      return true;
    });
  });
}

test("resposta sem token é recusada sem consultar debug_token", async () => {
  const api = loadMeta([{ access_token: "short" }, { expires_in: 3600 }]);
  await assert.rejects(api.exchangeCode("FACEBOOK", "code", "https://review.example.test"), SocialError);
  assert.equal(api.calls.length, 2);
});

test("Instagram mantém sua troca e validade sem passar pelo debug do Facebook", async () => {
  const api = loadMeta([{ access_token: "short" }, { access_token: "long", expires_in: 3600 }]);
  const result = await api.exchangeCode("INSTAGRAM", "code", "https://review.example.test");
  assert.equal(result.token, "long");
  assert.equal(api.calls.length, 2);
  assert.equal(api.calls[0].url.hostname, "api.instagram.com");
  assert.equal(api.calls[1].url.hostname, "graph.instagram.com");
});

test("Instagram sem prazo continua recusado", async () => {
  const api = loadMeta([{ access_token: "short" }, { access_token: "long" }]);
  await assert.rejects(api.exchangeCode("INSTAGRAM", "code", "https://review.example.test"), SocialError);
  assert.equal(api.calls.length, 2);
});
