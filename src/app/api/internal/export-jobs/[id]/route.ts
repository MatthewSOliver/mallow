import { NextResponse } from "next/server";
import { z } from "zod";
import { ExportStatus } from "@/generated/prisma/client";
import { getExportSource } from "@/lib/board-history";
import { prisma } from "@/lib/prisma";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim") }),
  z.object({ action: z.literal("complete"), resultKey: z.string().regex(/^exports\/[a-zA-Z0-9._-]+$/) }),
  z.object({ action: z.literal("fail"), error: z.string().min(1).max(1000) }),
]);

function allowed(request: Request) {
  return Boolean(process.env.EXPORT_WORKER_SECRET) && request.headers.get("x-mallow-export-worker") === process.env.EXPORT_WORKER_SECRET;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!allowed(request)) return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await params;
  const action = actionSchema.parse(await request.json());
  const job = await prisma.exportJob.findUnique({ where: { id } });
  if (!job) return NextResponse.json({ error: "Export job not found." }, { status: 404 });
  if (action.action === "claim") {
    if (job.status !== ExportStatus.QUEUED) return NextResponse.json({ error: "Export is not queued." }, { status: 409 });
    const claimed = await prisma.exportJob.update({ where: { id }, data: { status: ExportStatus.PROCESSING, startedAt: new Date(), attempts: { increment: 1 } } });
    return NextResponse.json({ job: claimed, snapshot: await getExportSource(claimed.boardId, claimed.sourceSnapshotKey) });
  }
  if (job.status !== ExportStatus.PROCESSING) return NextResponse.json({ error: "Export is not processing." }, { status: 409 });
  if (action.action === "complete") return NextResponse.json(await prisma.exportJob.update({ where: { id }, data: { status: ExportStatus.COMPLETED, resultKey: action.resultKey, completedAt: new Date() } }));
  return NextResponse.json(await prisma.exportJob.update({ where: { id }, data: { status: ExportStatus.FAILED, error: action.error, completedAt: new Date() } }));
}
