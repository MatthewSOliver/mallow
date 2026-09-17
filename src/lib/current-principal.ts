import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getGuestPrincipal, type Principal } from "@/lib/guest";

export async function getCurrentPrincipal(createGuest = false): Promise<Principal | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) return { kind: "user", id: session.user.id, key: `user:${session.user.id}`, name: session.user.name, image: session.user.image };
  return getGuestPrincipal(createGuest);
}
