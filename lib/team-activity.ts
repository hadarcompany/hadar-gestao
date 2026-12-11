import { prisma } from "@/lib/prisma";

const person = { select: { id: true, name: true } } as const;
const task = { select: { id: true, title: true } } as const;
export type ActivityKind = "created" | "commented" | "transferred" | "attached";
export type TeamActivity = {
  id: string;
  kind: ActivityKind;
  at: Date;
  actor: { id: string; name: string } | null;
  task: { id: string; title: string };
};

export async function recentTeamActivity(personId: string | null): Promise<TeamActivity[]> {
  const createdAt = { gte: new Date(Date.now() - 30 * 86_400_000) };
  const page = { take: 40, orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }] };
  const [created, comments, transfers, attachments] = await Promise.all([
    prisma.task.findMany({
      ...page, where: { createdAt, ...(personId && { createdById: personId }) },
      select: { id: true, title: true, createdAt: true, createdBy: person },
    }),
    prisma.taskUpdate.findMany({
      ...page, where: { createdAt, ...(personId && { authorId: personId }) },
      select: { id: true, createdAt: true, author: person, task },
    }),
    prisma.taskTransferEvent.findMany({
      ...page, where: { createdAt, ...(personId && { performedById: personId }) },
      select: { id: true, createdAt: true, performedBy: person, task },
    }),
    prisma.taskAttachment.findMany({
      ...page, where: { createdAt, ...(personId && { uploadedById: personId }) },
      select: { id: true, createdAt: true, uploadedBy: person, task },
    }),
  ]);
  const entries: TeamActivity[] = [
    ...created.map(row => ({ id: row.id, kind: "created" as const, at: row.createdAt, actor: row.createdBy, task: { id: row.id, title: row.title } })),
    ...comments.map(row => ({ id: row.id, kind: "commented" as const, at: row.createdAt, actor: row.author, task: row.task })),
    ...transfers.map(row => ({ id: row.id, kind: "transferred" as const, at: row.createdAt, actor: row.performedBy, task: row.task })),
    ...attachments.map(row => ({ id: row.id, kind: "attached" as const, at: row.createdAt, actor: row.uploadedBy, task: row.task })),
  ];
  return entries.sort((a, b) => b.at.getTime() - a.at.getTime() || b.id.localeCompare(a.id)).slice(0, 40);
}
