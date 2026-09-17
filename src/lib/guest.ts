import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

const COOKIE = "mallow_guest";
const colors = ["#6d5ce7", "#e05d9a", "#28987c", "#de812b", "#3475cf"];
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export type Principal =
  | { kind: "user"; id: string; key: string; name: string; image?: string | null }
  | { kind: "guest"; id: string; key: string; name: string; color: string };

export async function getGuestPrincipal(create = false): Promise<Principal | null> {
  const store = await cookies();
  const secret = store.get(COOKIE)?.value;
  if (secret) {
    const guest = await prisma.guestIdentity.findUnique({ where: { secretHash: hash(secret) } });
    if (guest) return { kind: "guest", id: guest.id, key: `guest:${guest.id}`, name: guest.displayName, color: guest.avatarColor };
  }
  if (!create) return null;
  const nextSecret = randomBytes(32).toString("base64url");
  const guest = await prisma.guestIdentity.create({ data: { secretHash: hash(nextSecret), avatarColor: colors[Math.floor(Math.random() * colors.length)] } });
  store.set(COOKIE, nextSecret, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365, path: "/" });
  return { kind: "guest", id: guest.id, key: `guest:${guest.id}`, name: guest.displayName, color: guest.avatarColor };
}
