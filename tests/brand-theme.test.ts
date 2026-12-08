import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { readFile } from "node:fs/promises";
import { NAVY_THEME_INIT } from "../lib/brand-theme";
import { productBrand } from "../lib/product-brand";
import { loadRouteModule } from "./helpers/route-module";

test("Navy defaults to light even on a dark system, preserves explicit preferences and survives unavailable storage", () => {
  function initialize(value: string | null, systemDark: boolean, throws = false) {
    const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
    runInNewContext(NAVY_THEME_INIT, { document: { documentElement: root }, localStorage: { getItem(key: string) { assert.equal(key, "navy-theme"); if (throws) throw Error("Unavailable"); return value; } }, matchMedia: () => ({ matches: systemDark }) });
    return root;
  }
  assert.equal(initialize("light", true).dataset.theme, "light");
  assert.equal(initialize("dark", false).style.colorScheme, "dark");
  assert.equal(initialize(null, true).dataset.theme, "light");
  assert.equal(initialize(null, false).style.colorScheme, "light");
  assert.equal(initialize("<script>invalid</script>", true).dataset.theme, "light");
  assert.equal(initialize(null, true, true).dataset.theme, "light");
  assert.equal(initialize(null, true, true).style.colorScheme, "light");
});

test("favicon and product metadata stay isolated between Navy and the existing Insider identity", async () => {
  let brand: "hadar" | "insider" = "hadar";
  const route = loadRouteModule("app/favicon.ico/route.ts", { "@/lib/instance-brand": { instanceBrand: () => brand } });
  const navy = await route.GET();
  assert.equal(navy.headers.get("content-type"), "image/x-icon");
  assert.deepEqual(Buffer.from(await navy.arrayBuffer()), await readFile("public/brand/navy/favicon.ico"));
  brand = "insider";
  const insider = await route.GET();
  const legacy = await readFile("public/brand/legacy-favicon.ico");
  assert.deepEqual(Buffer.from(await insider.arrayBuffer()), legacy);
  assert.notDeepEqual(legacy, await readFile("public/brand/navy/favicon.ico"));
  assert.equal(productBrand("insider").name, "Insider Gestão");
  assert.equal(productBrand("insider").assistant, "Assistente Hadar");
  assert.equal(productBrand("hadar").name, "Navy App");
});
