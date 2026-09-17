import { NextResponse } from "next/server";
import { getBoardAccessById } from "@/lib/boards";
import { createCollaborationToken } from "@/lib/collaboration";
import { getCurrentPrincipal } from "@/lib/current-principal";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const access = await getBoardAccessById((await params).id, principal);
  if (!access) return NextResponse.json({ error: "Board unavailable." }, { status: 404 });
  return NextResponse.json({ token: await createCollaborationToken(access.board.id, access.role, principal) });
}
