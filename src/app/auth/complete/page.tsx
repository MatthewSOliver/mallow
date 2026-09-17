import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { UsernameOnboarding } from "@/components/username-onboarding";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function AuthCompletePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/auth/sign-in");
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { username: true } });
  if (user?.username) redirect("/boards");
  return <UsernameOnboarding />;
}
