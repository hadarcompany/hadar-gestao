import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { instanceBrand } from "@/lib/instance-brand";
export const dynamic = "force-dynamic";
export async function GET() {
  const filename = instanceBrand() === "hadar" ? "navy/favicon.ico" : "legacy-favicon.ico";
  return new Response(await readFile(join(process.cwd(), "public/brand", filename)), { headers: { "Content-Type": "image/x-icon", "Cache-Control": "public, max-age=86400" } });
}
