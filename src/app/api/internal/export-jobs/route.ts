import { NextResponse } from "next/server";
import { ExportStatus } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  if (!process.env.EXPORT_WORKER_SECRET || request.headers.get("x-mallow-export-worker") !== process.env.EXPORT_WORKER_SECRET) return new NextResponse("Unauthorized", { status: 401 });
  const jobs = await prisma.exportJob.findMany({ where: { status: ExportStatus.QUEUED, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "asc" }, take: 10, select: { id: true } });
  return NextResponse.json({ jobs });
}
