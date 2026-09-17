import { NextResponse } from "next/server";
import { z } from "zod";
import { setCursorCapture } from "@/lib/board-history";
import { getCurrentPrincipal } from "@/lib/current-principal";

const schema = z.object({ captureCursors: z.boolean() });
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  try { return NextResponse.json({ captureCursors: await setCursorCapture((await params).id, principal, schema.parse(await request.json()).captureCursors) }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to change cursor capture." }, { status: 400 }); }
}
