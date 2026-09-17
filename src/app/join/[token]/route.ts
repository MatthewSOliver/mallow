import { NextResponse } from "next/server";
import { getCurrentPrincipal } from "@/lib/current-principal";
import { redeemGuestLink } from "@/lib/boards";

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  try { const guest = await getCurrentPrincipal(true); if (!guest) throw new Error("Unable to create guest access."); const board = await redeemGuestLink((await params).token, guest); return NextResponse.redirect(new URL(`/boards/${board.slug}`, process.env.BETTER_AUTH_URL)); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "This link cannot be opened." }, { status: 403 }); }
}
