import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { NextRequest } from "next/server";
import { AuthUnavailableError, temporaryAuthFailure, verifiedProfile } from "../lib/auth-session";
import { loadRouteModule } from "./helpers/route-module";

const authUser = { id: "account", name: "Pessoa", email: "person@example.test", role: "MEMBER", permissions: { tarefas: "view" } };

test("temporary Auth errors fail closed without declaring a logout", async () => {
  for (const error of [{ status: 503 }, { status: 429 }, { name: "AuthRetryableFetchError", status: 0 }, new TypeError("offline")]) {
    assert.equal(temporaryAuthFailure(error), true);
    const route = loadRouteModule("lib/supabase/get-server-auth.ts", {
      "./server": { createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: null }, error }) } }) },
      "@/lib/prisma": { prisma: {} },
      "@/lib/instance-trial": { trialExpired: () => false },
    });
    await assert.rejects(route.getServerAuth(), { name: "AuthUnavailableError" });
  }
  assert.equal(temporaryAuthFailure({ name: "AuthSessionMissingError", status: 400 }), false);
  assert.equal(temporaryAuthFailure({ status: 401 }), false);
});

test("profile availability errors return 503 while absent identity remains 401", async () => {
  for (const failure of [new AuthUnavailableError(), new Error("database unavailable")]) {
    const route = loadRouteModule("app/api/users/me/route.ts", {
      "@/lib/supabase/get-server-auth": { getServerAuth: async () => { throw failure; } },
      "@/lib/api-guard": { guardApiRequest: () => { throw Error("must not authorize"); } },
    });
    const response = await route.GET(new NextRequest("http://localhost/api/users/me"));
    assert.equal(response.status, 503);
    assert.match(response.headers.get("cache-control")!, /no-store/);
  }
  const route = loadRouteModule("app/api/users/me/route.ts", {
    "@/lib/supabase/get-server-auth": { getServerAuth: async () => null },
    "@/lib/api-guard": { guardApiRequest: () => null },
  });
  assert.equal((await route.GET(new NextRequest("http://localhost/api/users/me"))).status, 401);
});

test("profile retries a cookie race once after Auth confirms the session", async () => {
  let requests = 0, verifications = 0;
  const result = await verifiedProfile(() => Promise.resolve(++requests === 1 ? new Response(null, { status: 401 }) : Response.json(authUser)), async () => { verifications++; return true; });
  assert.equal(requests, 2); assert.equal(verifications, 1);
  assert.equal(result.signedOut, false);
  if (!result.signedOut) assert.deepEqual(result.profile, authUser);
});

test("an unavailable profile or inconsistent cookie does not invalidate a verified session", async () => {
  let verifications = 0;
  await assert.rejects(verifiedProfile(async () => new Response(null, { status: 503 }), async () => { verifications++; return false; }), AuthUnavailableError);
  assert.equal(verifications, 0);
  let requests = 0;
  await assert.rejects(verifiedProfile(async () => { requests++; return new Response(null, { status: 401 }); }, async () => true), AuthUnavailableError);
  assert.equal(requests, 2);
  const result = await verifiedProfile(async () => new Response(null, { status: 401 }), async () => false);
  assert.equal(result.signedOut, true);
});

test("logout and refused account cleanup revoke only the current session", async () => {
  const scopes: string[] = [];
  const server = { createSupabaseServerClient: async () => ({ auth: {
    signOut: async ({ scope }: { scope: string }) => { scopes.push(scope); return { error: null }; },
    signInWithPassword: async () => ({ data: { user: { email: "person@example.test" }, session: {} }, error: null }),
  } }) };
  const logout = loadRouteModule("app/api/auth/logout/route.ts", { "@/lib/supabase/server": server, "@/lib/api-policy": { validMutationOrigin: () => true } });
  assert.equal((await logout.POST(new NextRequest("http://localhost/api/auth/logout", { method: "POST" }))).status, 200);
  const login = loadRouteModule("app/api/auth/login/route.ts", {
    "@/lib/supabase/server": server, "@/lib/api-policy": { validMutationOrigin: () => true },
    "@/lib/login-security": { parseLogin: () => ({ email: "person@example.test", password: "example" }), allowLoginAttempt: () => true },
    "@/lib/instance-trial": { trialDenial: () => null }, "@/lib/prisma": { prisma: { user: { findFirst: async () => null } } },
  });
  assert.equal((await login.POST(new NextRequest("http://localhost/api/auth/login", { method: "POST", body: "{}" }))).status, 401);
  assert.deepEqual(scopes, ["local", "local"]);
});

test("middleware preserves renewed cookies and private cache headers on redirects and pages", async () => {
  for (const [path, claims, status, destination] of [["/login", { sub: "account" }, 307, "/"], ["/tarefas", null, 307, "/login"], ["/tarefas", { sub: "account" }, 200, null]] as const) {
    const route = loadRouteModule("middleware.ts", {
      "@supabase/ssr": { createServerClient: (_url: string, _key: string, options: any) => ({ auth: { getClaims: async () => {
        options.cookies.setAll([{ name: "sb-test-auth-token", value: "renewed", options: { path: "/", maxAge: 34560000, sameSite: "lax" } }], { "Cache-Control": "private, no-store" });
        return { data: { claims }, error: null };
      } } }) },
      "./lib/public-url": { primaryPageRedirect: () => null, publicOrigin: () => "http://localhost" },
      "./lib/instance-trial": { trialDenial: () => null },
      "./lib/public-legal": { isPublicLegalPage: () => false },
    });
    const req = new NextRequest("http://localhost" + path);
    const response = await route.middleware(req);
    assert.equal(response.status, status);
    assert.equal(response.cookies.get("sb-test-auth-token").value, "renewed");
    assert.equal(req.cookies.get("sb-test-auth-token")?.value, "renewed");
    assert.match(response.headers.get("cache-control"), /private.*no-store/);
    if (destination) assert.equal(new URL(response.headers.get("location")).pathname, destination);
  }
});

test("middleware network failure is retryable, not a login redirect", async () => {
  const route = loadRouteModule("middleware.ts", {
    "@supabase/ssr": { createServerClient: () => ({ auth: { getClaims: async () => ({ data: null, error: { name: "AuthRetryableFetchError", status: 0 } }) } }) },
    "./lib/public-url": { primaryPageRedirect: () => null, publicOrigin: () => "http://localhost" },
    "./lib/instance-trial": { trialDenial: () => null }, "./lib/public-legal": { isPublicLegalPage: () => false },
  });
  const response = await route.middleware(new NextRequest("http://localhost/tarefas"));
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.cookies.getAll().length, 0);
});

function providerHarness(fetchProfile: () => Promise<Response>, getUser: () => Promise<any>) {
  const nativeRequire = createRequire(process.cwd() + "/package.json");
  const state: any[] = [], effects: (() => (() => void))[] = [], scopes: string[] = [];
  let callback: (event: string, session: any) => void = () => {};
  const session = (token: string) => ({ user: { id: "auth-person" }, access_token: token });
  const module = { exports: {} as any };
  const output = ts.transpileModule(readFileSync("contexts/auth-context.tsx", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const window = { location: { href: "" } };
  runInNewContext(output, { module, exports: module.exports, AbortController, fetch: fetchProfile, console, window, require: (name: string) => {
    if (name === "react") return { createContext: () => ({ Provider: () => null }), useContext: () => null, useRef: (current: any) => ({ current }), useEffect: (fn: any) => effects.push(fn), useState: (initial: any) => { const i = state.length; state.push(initial); return [initial, (value: any) => { state[i] = typeof value === "function" ? value(state[i]) : value; }]; } };
    if (name === "@/lib/lookup-client") return { clearLookups: () => {} };
    if (name === "@/lib/auth-session") return { AuthUnavailableError, temporaryAuthFailure, verifiedProfile };
    if (name === "@/lib/supabase/client") return { createSupabaseBrowserClient: () => ({ auth: {
      getSession: async () => ({ data: { session: session("initial") }, error: null }), getUser,
      onAuthStateChange: (fn: any) => { callback = fn; return { data: { subscription: { unsubscribe() {} } } }; },
      signOut: async ({ scope }: { scope: string }) => { scopes.push(scope); return { error: null }; },
    } }) };
    return nativeRequire(name);
  } });
  const element = module.exports.AuthProvider({ children: null });
  const dispose = effects[0]();
  return { state, scopes, emit: (token: string) => callback("SIGNED_IN", session(token)), dispose, signOut: element.props.value.signOut, window };
}
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };

test("profile network errors preserve the loaded account; explicit logout is local", async () => {
  let status = 200;
  const harness = providerHarness(async () => status === 200 ? Response.json(authUser) : new Response(null, { status }), async () => ({ data: { user: { id: "auth-person" } }, error: null }));
  await settle(); assert.deepEqual(harness.state[0], authUser);
  status = 503; harness.emit("renewed"); await settle();
  assert.deepEqual(harness.state[0], authUser); assert.ok(harness.state[2]); assert.equal(harness.scopes.length, 0);
  status = 200; harness.emit("next"); await settle(); assert.equal(harness.state[2], null);
  await harness.signOut(); assert.deepEqual(harness.scopes, ["local"]); assert.equal(harness.window.location.href, "/login");
  harness.dispose();
});

test("a stale 401 cannot end a newer login for the same user", async () => {
  let requests = 0, verify!: (value: any) => void;
  const pending = new Promise(resolve => { verify = resolve; });
  const harness = providerHarness(async () => ++requests === 2 ? new Response(null, { status: 401 }) : Response.json(authUser), () => pending);
  await settle(); harness.emit("old-request"); await settle();
  harness.emit("new-login"); await settle();
  verify({ data: { user: null }, error: { status: 401 } }); await settle();
  assert.deepEqual(harness.state[0], authUser); assert.equal(harness.scopes.length, 0);
  harness.dispose();
});
