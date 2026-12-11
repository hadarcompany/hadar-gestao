import { createSupabaseServerClient } from "./server";
import type { AuthUser } from "@/types/auth";
import { prisma } from "@/lib/prisma";
import { trialExpired } from "@/lib/instance-trial";
import { Prisma } from "@prisma/client";
import { AuthUnavailableError, temporaryAuthFailure } from "@/lib/auth-session";
import { instanceBrand } from "@/lib/instance-brand";
import { checkinWeeks, WEEKLY_CHECKIN_SETTING } from "@/lib/weekly-checkin";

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
  const isHadar = instanceBrand() === "hadar";
  const checkin = isHadar ? checkinWeeks() : null;
  const [dbUser] = user.email ? await prisma.$queryRaw<(AuthUser & { weeklyConfigured?: boolean; weeklyEnabled?: boolean; pendingWeek?: string | null })[]>(Prisma.sql`
    SELECT u.id,u.name,u.email,u.role,u.permissions,
      CASE WHEN u.image IS NOT NULL THEN '/api/users/'||u.id||'/avatar?v='||floor(extract(epoch FROM u."updatedAt")*1000)::bigint::text ELSE NULL END AS image
      ${checkin ? Prisma.sql`, (s.key IS NOT NULL) AS "weeklyConfigured", (s.value->>'enabledSince' IS NOT NULL) AS "weeklyEnabled",
        CASE WHEN s.value->>'enabledSince' IS NOT NULL THEN (
          SELECT MIN(d.day)::date::text FROM generate_series(
            GREATEST((s.value->>'enabledSince')::date, date_trunc('week', u."createdAt" - interval '3 hours')::date)::timestamp,
            ${checkin.lastDue}::date::timestamp, interval '7 days'
          ) AS d(day)
          WHERE NOT EXISTS (
            SELECT 1 FROM weekly_reviews w WHERE w."userId"=u.id
              AND w."weekStart">=d.day AND w."weekStart"<d.day + interval '1 day'
              AND length(trim(w."howWasWeek")) > 0
          )
        ) END AS "pendingWeek"` : Prisma.empty}
    FROM users u
    ${checkin ? Prisma.sql`LEFT JOIN workflow_settings s ON s.key=${WEEKLY_CHECKIN_SETTING}` : Prisma.empty}
    WHERE lower(u.email)=lower(${user.email.trim()}) LIMIT 1`) : [];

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
    ...(isHadar ? { weeklyCheckin: { configured: !!dbUser.weeklyConfigured, enabled: !!dbUser.weeklyEnabled, pendingWeek: dbUser.pendingWeek ?? null } } : {}),
  };
}
