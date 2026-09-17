import { NextResponse } from "next/server";
import { restoreVersion } from "@/lib/board-history";
import { getCurrentPrincipal } from "@/lib/current-principal";

export async function POST(_: Request, { params }: { params: Promise<{ id: string; versionId: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  try { const { id, versionId } = await params; return NextResponse.json(await restoreVersion(id, versionId, principal)); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to restore this version." }, { status: 400 }); }
}
