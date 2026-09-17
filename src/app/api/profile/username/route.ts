import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const usernameSchema = z.string().trim().regex(/^[A-Za-z0-9_]{3,30}$/, "Use 3–30 letters, numbers, or underscores.");

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in before choosing a username." }, { status: 401 });
  const parsed = usernameSchema.safeParse((await request.json().catch(() => ({})) as { username?: unknown }).username);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Choose a valid username." }, { status: 400 });
  const username = parsed.data.toLowerCase();
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { username: true } });
  if (!user) return NextResponse.json({ error: "Account not found." }, { status: 404 });
  if (user.username) return NextResponse.json({ error: "This account already has a username." }, { status: 409 });
  const existing = await prisma.user.findUnique({ where: { username }, select: { id: true } });
  if (existing) return NextResponse.json({ error: "That username is already in use." }, { status: 409 });
  try {
    await prisma.user.update({ where: { id: session.user.id }, data: { username, displayUsername: parsed.data } });
    return NextResponse.json({ username, displayUsername: parsed.data });
  } catch {
    return NextResponse.json({ error: "That username is already in use." }, { status: 409 });
  }
}
