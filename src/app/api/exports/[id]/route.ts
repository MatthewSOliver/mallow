import { NextResponse } from "next/server";
import { ExportStatus } from "@/generated/prisma/client";
import { getBoardAccessById } from "@/lib/boards";
import { getCurrentPrincipal } from "@/lib/current-principal";
import { prisma } from "@/lib/prisma";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const job = await prisma.exportJob.findUnique({ where: { id: (await params).id } });
  if (!job || !await getBoardAccessById(job.boardId, principal)) return NextResponse.json({ error: "Export unavailable." }, { status: 404 });
  return NextResponse.json(job);
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const job = await prisma.exportJob.findUnique({ where: { id: (await params).id } });
  if (!job || !await getBoardAccessById(job.boardId, principal)) return NextResponse.json({ error: "Export unavailable." }, { status: 404 });
  if (job.status !== ExportStatus.QUEUED) return NextResponse.json({ error: "Only queued exports can be cancelled." }, { status: 409 });
  return NextResponse.json(await prisma.exportJob.update({ where: { id: job.id }, data: { status: ExportStatus.CANCELED } }));
}
