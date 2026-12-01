import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { canView } from "@/lib/permissions";
import { CLIENT_FIELDS, pickWritableFields } from "@/lib/security-input";

export async function GET(_req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, _req, "/api/clients/[id]");
  if (denied) return denied;

  const client = await prisma.client.findUnique({
    where: { id: params.id },
    omit: { logoUrl: true },
    include: {
      _count: { select: { tasks: true } },
      tasks: {
        include: { assignees: { include: { user: { select: { id: true, name: true } } } } },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
      interactions: {
        orderBy: { date: "desc" },
        include: { author: { select: { id: true, name: true } } },
      },
      services: {
        orderBy: { createdAt: "desc" },
        include: { client: { select: { id: true, name: true } } },
      },
    },
  });

  if (!client) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!canView(auth, "financeiro") && client.services) {
    client.services = client.services.map((service) => ({
      ...service,
      monthlyValue: null,
      totalValue: null,
      paymentMethod: null,
      installments: null,
      dataPrimeiraParcela: null,
    }));
  }
  return NextResponse.json(await withMedia(client, "client"));
}

export async function PATCH(req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/clients/[id]");
  if (denied) return denied;

  let body: Record<string, any>;
  try { body = pickWritableFields(await req.json(), CLIENT_FIELDS); }
  catch { return NextResponse.json({ error: "Campos de cliente inválidos." }, { status: 400 }); }
  if (body.contractStartDate) body.contractStartDate = new Date(body.contractStartDate);
  if (body.renewalDate) body.renewalDate = new Date(body.renewalDate);
  if (body.email !== undefined) body.email = body.email ? String(body.email).trim().toLowerCase() : null;
  if (body.cpfCnpj !== undefined) body.cpfCnpj = body.cpfCnpj ? String(body.cpfCnpj).replace(/\D/g, "") : null;

  // O logo só muda por /api/clients/[id]/logo; aqui ele chegaria como link e sobrescreveria a imagem.
  delete body.logoUrl;
  delete body.asaasCustomerId;
  const before = await prisma.client.findUnique({ where: { id: params.id }, select: { status: true } });
  const client = await prisma.client.update({
    where: { id: params.id },
    data: body,
    omit: { logoUrl: true },
  });

  // Prospecto (ou inativo) que vira ativo ganha o onboarding, se ainda não tiver um.
  if (client.status === "ACTIVE" && before?.status !== "ACTIVE") {
    try {
      const { createClientOnboarding } = await import("@/lib/onboarding");
      await createClientOnboarding(client, auth.id);
      const { clientReleased } = await import("@/lib/workflows/client-events");
      await clientReleased(client);
    } catch (e) {
      console.error("Falha ao gerar o onboarding do cliente:", e);
    }
  }

  return NextResponse.json(await withMedia(client, "client"));
}

export async function DELETE(_req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, _req, "/api/clients/[id]");
  if (denied) return denied;

  await prisma.client.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
