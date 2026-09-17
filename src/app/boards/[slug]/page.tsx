import { notFound, redirect } from "next/navigation";
import { getBoardAccess } from "@/lib/boards";
import { getCurrentPrincipal } from "@/lib/current-principal";
import { BoardWorkspace } from "@/components/board-workspace";

export default async function BoardPage({ params }: { params: Promise<{ slug: string }> }) {
  const principal = await getCurrentPrincipal();
  if (!principal) redirect("/auth/sign-in");
  const access = await getBoardAccess((await params).slug, principal);
  if (!access) notFound();
  return <BoardWorkspace board={{ id: access.board.id, slug: access.board.slug, title: access.board.title }} principal={principal} role={access.role} />;
}
