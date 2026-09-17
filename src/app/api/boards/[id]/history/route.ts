import { NextResponse } from "next/server";
import { z } from "zod";
import { createCheckpoint, listHistory } from "@/lib/board-history";
import { getCurrentPrincipal } from "@/lib/current-principal";

const checkpointSchema = z.object({ label: z.string().min(1).max(100) });

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  try { return NextResponse.json(await listHistory((await params).id, principal)); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load history." }, { status: 403 }); }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  try { return NextResponse.json(await createCheckpoint((await params).id, principal, checkpointSchema.parse(await request.json()).label), { status: 201 }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to create checkpoint." }, { status: 400 }); }
}
