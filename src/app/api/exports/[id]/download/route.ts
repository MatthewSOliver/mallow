import { NextResponse } from "next/server";
import { ExportStatus } from "@/generated/prisma/client";
import { getBoardAccessById } from "@/lib/boards";
import { getCurrentPrincipal } from "@/lib/current-principal";
import { prisma } from "@/lib/prisma";

const extensions = { PDF: "pdf", PPTX_FIDELITY: "pptx", PPTX_EDITABLE: "pptx", TIMELAPSE_MP4: "mp4" } as const;
const contentTypes = { PDF: "application/pdf", PPTX_FIDELITY: "application/vnd.openxmlformats-officedocument.presentationml.presentation", PPTX_EDITABLE: "application/vnd.openxmlformats-officedocument.presentationml.presentation", TIMELAPSE_MP4: "video/mp4" } as const;

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return new NextResponse("Not authorized", { status: 401 });
  const job = await prisma.exportJob.findUnique({ where: { id: (await params).id } });
  if (!job || job.status !== ExportStatus.COMPLETED || !job.resultKey || !await getBoardAccessById(job.boardId, principal)) return new NextResponse("Export unavailable", { status: 404 });
  const base = process.env.COLLABORATION_WORKER_URL;
  if (!base || !process.env.COLLABORATION_WORKER_SECRET) return new NextResponse("Export storage is unavailable", { status: 503 });
  const response = await fetch(new URL(`/internal/${job.resultKey}`, base), { headers: { "x-mallow-internal": process.env.COLLABORATION_WORKER_SECRET }, cache: "no-store" });
  if (!response.ok || !response.body) return new NextResponse("Export expired", { status: 404 });
  return new NextResponse(response.body, { headers: { "Content-Type": contentTypes[job.kind], "Content-Disposition": `attachment; filename="mallow-board.${extensions[job.kind]}"` } });
}
