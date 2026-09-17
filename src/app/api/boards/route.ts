import { NextResponse } from "next/server";
import { z } from "zod";
import { createBoard, listBoards } from "@/lib/boards";
import { getCurrentPrincipal } from "@/lib/current-principal";

export async function GET() {
  const principal = await getCurrentPrincipal();
  return NextResponse.json(principal ? await listBoards(principal) : []);
}

export async function POST(request: Request) {
  const body = z.object({ title: z.string().max(120).optional() }).parse(await request.json().catch(() => ({})));
  const principal = await getCurrentPrincipal(true);
  if (!principal) return NextResponse.json({ error: "Unable to create a guest identity." }, { status: 500 });
  const board = await createBoard(principal, body.title);
  return NextResponse.json(board, { status: 201 });
}
