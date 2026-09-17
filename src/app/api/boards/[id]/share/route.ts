import { NextResponse } from "next/server";
import { z } from "zod";
import { BoardRole, createShareLink, inviteByUsername } from "@/lib/boards";
import { getCurrentPrincipal } from "@/lib/current-principal";

const bodySchema = z.discriminatedUnion("kind", [z.object({ kind: z.literal("link"), role: z.enum([BoardRole.EDITOR, BoardRole.VIEWER]) }), z.object({ kind: z.literal("username"), username: z.string().min(3).max(30), role: z.enum([BoardRole.EDITOR, BoardRole.VIEWER]) })]);
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  try { const body = bodySchema.parse(await request.json()); const id = (await params).id; return NextResponse.json(body.kind === "link" ? await createShareLink(id, principal, body.role) : await inviteByUsername(id, principal, body.username, body.role)); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to share." }, { status: 400 }); }
}
