import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validMutationOrigin } from "@/lib/api-policy";

export async function POST(req: NextRequest) {
  if (!validMutationOrigin(req)) return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) return NextResponse.json({ error: "Não foi possível sair agora. Tente novamente." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  return NextResponse.json({ ok: true });
}
