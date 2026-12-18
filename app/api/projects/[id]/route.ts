import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { PROJECT_INCLUDE, PROJECT_STATUS_VALUES, withProjectTaskOrder } from "@/lib/projects-server";
import { loadCompactProjects } from "@/lib/fast-task-reads";
import { lockProjectClient } from "@/lib/project-client";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/projects/[id]");
  if (denied) return denied;
  const [project] = await loadCompactProjects(null, (await params).id);
  return project ? NextResponse.json({ ...project, tasksLoaded: true }) : NextResponse.json({ error: "Projeto não encontrado." }, { status: 404 });
}

export async function PATCH(req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/projects/[id]");
  if (denied) return denied;

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return NextResponse.json({ error: "Dê um nome ao projeto" }, { status: 400 });
    data.name = name;
  }
  if (body.description !== undefined) data.description = body.description || null;
  if (body.clientId !== undefined) {
    if (body.clientId !== null && typeof body.clientId !== "string") return NextResponse.json({ error: "Cliente inválido." }, { status: 400 });
    data.clientId = body.clientId || null;
  }
  if (body.color !== undefined) data.color = body.color || null;
  if (body.dueDate !== undefined) data.dueDate = body.dueDate ? new Date(body.dueDate) : null;
  if (body.status !== undefined && PROJECT_STATUS_VALUES.includes(body.status)) data.status = body.status;

  const project = await prisma.$transaction(async tx => {
    if (data.clientId !== undefined) {
      await lockProjectClient(tx, params.id);
      await tx.project.update({ where: { id: params.id }, data });
      if (typeof data.clientId === "string") {
        await tx.task.updateMany({
          where: { projectId: params.id, OR: [{ clientId: null }, { clientId: { not: data.clientId } }] },
          data: { clientId: data.clientId },
        });
      }
      return tx.project.findUniqueOrThrow({ where: { id: params.id }, include: PROJECT_INCLUDE });
    }
    return tx.project.update({ where: { id: params.id }, data, include: PROJECT_INCLUDE });
  });

  return NextResponse.json(await withMedia((await withProjectTaskOrder([project]))[0]));
}

/** Exclui só o projeto: as tarefas continuam existindo, apenas sem projeto. */
export async function DELETE(_req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, _req, "/api/projects/[id]");
  if (denied) return denied;
  if (auth.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await prisma.project.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
