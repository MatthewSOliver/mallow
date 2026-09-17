import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { expireHistory } from "@/lib/board-history";

export async function POST(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new NextResponse("Unauthorized", { status: 401 });
  const [result, history] = await Promise.all([prisma.board.deleteMany({ where: { purgeAt: { lte: new Date() } } }), expireHistory()]);
  return NextResponse.json({ purged: result.count, history });
}
