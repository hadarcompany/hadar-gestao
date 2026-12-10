import { createSupabaseServerClient } from "./server";
import type { AuthUser } from "@/types/auth";
import { prisma } from "@/lib/prisma";
import { trialExpired } from "@/lib/instance-trial";
import { Prisma } from "@prisma/client";
import { AuthUnavailableError, temporaryAuthFailure } from "@/lib/auth-session";

export async function getServerAuth(): Promise<AuthUser | null> {
  if (trialExpired()) return null;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error && temporaryAuthFailure(error)) throw new AuthUnavailableError();
  if (error || !user) return null;

  // O e-mail é a fonte estável da identidade. O prisma_id gravado no token pode
  // ficar apontando para um usuário antigo depois de uma troca/recadastro.
  // Select the image's presence/version, never its base64 content. This also
  // gives /users/me its avatar URL without a second database round trip.
  const [dbUser] = user.email ? await prisma.$queryRaw<AuthUser[]>(Prisma.sql`
    SELECT id,name,email,role,permissions,
      CASE WHEN image IS NOT NULL THEN '/api/users/'||id||'/avatar?v='||floor(extract(epoch FROM "updatedAt")*1000)::bigint::text ELSE NULL END AS image
    FROM users WHERE lower(email)=lower(${user.email.trim()}) LIMIT 1`) : [];

  // Nunca reutilize prisma_id do token quando há um e-mail autenticado. Esse
  // metadado pode ficar velho após recriar/trocar uma conta e foi justamente o
  // que fazia uma atualização de Alexandre ser gravada como Felipe.
  if (!dbUser) return null;

  return {
    id: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    role: dbUser.role,
    // A foto não trafega no token: é base64 e estouraria o limite de tamanho do
    // cookie de sessão (494 no Vercel). Quem precisa dela busca em /api/users/me.
    image: dbUser.image || null,
    permissions: (dbUser.permissions as Record<string, string>) ?? null,
  };
}
