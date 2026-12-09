import { readFile } from "node:fs/promises";
import { join } from "node:path";
export const dynamic = "force-dynamic";
export async function GET() {
  const filename = "navy/favicon.ico";
  return new Response(await readFile(join(process.cwd(), "public/brand", filename)), { headers: { "Content-Type": "image/x-icon", "Cache-Control": "public, max-age=86400" } });
}
