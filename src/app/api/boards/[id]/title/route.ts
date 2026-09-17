import { NextResponse } from "next/server";
import { z } from "zod";
import { updateBoardTitle } from "@/lib/boards";
import { getCurrentPrincipal } from "@/lib/current-principal";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Sign in or return on the device that owns this board." }, { status: 401 });
  try { return NextResponse.json(await updateBoardTitle((await params).id, principal, z.object({ title: z.string().max(120) }).parse(await request.json()).title)); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to rename board." }, { status: 403 }); }
}
