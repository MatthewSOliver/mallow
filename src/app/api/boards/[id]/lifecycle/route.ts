import { NextResponse } from "next/server";
import { z } from "zod";
import { recoverBoard, reinstateMember, removeMember, softDeleteBoard, transferOwnership } from "@/lib/boards";
import { getCurrentPrincipal } from "@/lib/current-principal";

const bodySchema = z.discriminatedUnion("action", [z.object({ action: z.literal("transfer"), userId: z.string().min(1) }), z.object({ action: z.literal("remove"), userId: z.string().min(1), removeContributions: z.boolean() }), z.object({ action: z.literal("reinstate"), userId: z.string().min(1) }), z.object({ action: z.literal("delete") }), z.object({ action: z.literal("recover") })]);
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal(); if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  try { const body = bodySchema.parse(await request.json()); const id = (await params).id; if (body.action === "transfer") await transferOwnership(id, principal, body.userId); if (body.action === "remove") await removeMember(id, principal, body.userId, body.removeContributions); if (body.action === "reinstate") await reinstateMember(id, principal, body.userId); if (body.action === "delete") await softDeleteBoard(id, principal); if (body.action === "recover") await recoverBoard(id, principal); return NextResponse.json({ ok: true }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Lifecycle request failed." }, { status: 400 }); }
}
