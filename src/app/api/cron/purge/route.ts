import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new NextResponse("Unauthorized", { status: 401 });
  const result = await prisma.board.deleteMany({ where: { purgeAt: { lte: new Date() } } });
  return NextResponse.json({ purged: result.count });
}
