import { NextResponse } from "next/server";
import { z } from "zod";
import { ExportKind } from "@/generated/prisma/client";
import { queueExport } from "@/lib/board-history";
import { getCurrentPrincipal } from "@/lib/current-principal";

const schema = z.object({ kind: z.enum([ExportKind.PDF, ExportKind.PPTX_FIDELITY, ExportKind.PPTX_EDITABLE, ExportKind.TIMELAPSE_MP4]), versionId: z.string().optional(), includeCursors: z.boolean().optional(), timelapseSeconds: z.number().int().optional() });
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  try { return NextResponse.json(await queueExport((await params).id, principal, schema.parse(await request.json())), { status: 202 }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to queue export." }, { status: 400 }); }
}
