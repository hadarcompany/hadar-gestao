import assert from "node:assert/strict";
import { test } from "node:test";
import { legacyOrigins, primaryPageRedirect } from "../lib/public-url";
import { validMutationOrigin } from "../lib/api-policy";

const primary = "https://hadar.navyapp.com.br";
const legacy = "https://gestao.agenciahadar.com.br";

test("legacy browser pages move to the configured primary with their query", () => {
  assert.equal(primaryPageRedirect(legacy + "/publicacoes?clientId=abc", "GET", primary, legacy)?.href, primary + "/publicacoes?clientId=abc");
  assert.equal(primaryPageRedirect(legacy + "/login", "HEAD", primary, legacy)?.href, primary + "/login");
  assert.equal(primaryPageRedirect(primary + "/dashboard", "GET", primary, legacy), null);
  assert.equal(primaryPageRedirect("https://unknown.test/dashboard", "GET", primary, legacy), null);
  assert.equal(primaryPageRedirect(legacy + "/dashboard", "GET", "", legacy), null);
});

test("webhooks, workers, callbacks, files and mutations never redirect", () => {
  for (const path of ["/api/webhooks/asaas", "/api/webhooks/whatsapp", "/api/social/worker", "/api/social/callback/facebook?code=test", "/material-storage/file", "/_next/static/file.js", "/logo.svg", "/manifest.webmanifest"]) {
    for (const method of ["GET", "POST"]) assert.equal(primaryPageRedirect(legacy + path, method, primary, legacy), null);
  }
  assert.equal(primaryPageRedirect(legacy + "/dashboard", "POST", primary, legacy), null);
});

test("only exact configured HTTPS aliases can mutate during the transition", () => {
  const request = (origin: string, extra = {}) => new Request(primary + "/api/tasks", {method: "PATCH", headers: {origin, ...extra}});
  for (const origin of [primary, legacy]) assert.equal(validMutationOrigin(request(origin), primary, legacy), true);
  for (const origin of ["https://insider.navyapp.com.br", "https://attacker.test", legacy + ".attacker.test", "null"]) assert.equal(validMutationOrigin(request(origin), primary, legacy), false);
  assert.equal(validMutationOrigin(request(legacy, {"sec-fetch-site":"cross-site"}), primary, legacy), false);
  assert.equal(validMutationOrigin(request(legacy, {"x-forwarded-host":"attacker.test"}), primary, ""), false);
  assert.deepEqual(legacyOrigins("http://old.test,https://user:pass@old.test,https://old.test/path,https://old.test"), ["https://old.test"]);
});
