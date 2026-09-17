import { SignJWT } from "jose";
import type { BoardRole } from "@/generated/prisma/client";
import type { Principal } from "@/lib/guest";

const encoder = new TextEncoder();
export async function createCollaborationToken(boardId: string, role: BoardRole, principal: Principal) {
  const secret = process.env.COLLABORATION_TOKEN_SECRET;
  if (!secret) throw new Error("COLLABORATION_TOKEN_SECRET is required.");
  return new SignJWT({ boardId, role, principal: { key: principal.key, name: principal.name, image: principal.kind === "user" ? principal.image : undefined, color: principal.kind === "guest" ? principal.color : undefined } })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("5m").setJti(crypto.randomUUID()).sign(encoder.encode(secret));
}
