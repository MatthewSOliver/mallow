import { NextResponse } from "next/server";
import { claimGuestBoards } from "@/lib/boards";
import { auth } from "@/lib/auth";
import { getGuestPrincipal } from "@/lib/guest";
import { headers } from "next/headers";

export async function POST() {
  const session = await auth.api.getSession({ headers: await headers() }); const guest = await getGuestPrincipal();
  if (!session || !guest) return NextResponse.json({ error: "No guest content is available to claim." }, { status: 400 });
  return NextResponse.json({ claimed: await claimGuestBoards(session.user.id, guest.id) });
}
