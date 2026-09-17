import { NextResponse } from "next/server";
import { z } from "zod";
import { recordReplayEvent } from "@/lib/board-history";

const schema = z.object({ boardId: z.string(), objectKey: z.string(), documentClock: z.number().int().optional(), actorKey: z.string().optional(), cursorCaptured: z.boolean().optional(), kind: z.enum(["document-diff", "cursor-message"]).optional() });
export async function POST(request: Request) {
  if (!process.env.COLLABORATION_WORKER_SECRET || request.headers.get("x-mallow-internal") !== process.env.COLLABORATION_WORKER_SECRET) return new NextResponse("Unauthorized", { status: 401 });
  try { return NextResponse.json(await recordReplayEvent(schema.parse(await request.json()))); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to record replay event." }, { status: 400 }); }
}
