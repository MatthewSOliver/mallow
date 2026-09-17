import Link from "next/link";
import { listBoards } from "@/lib/boards";
import { getCurrentPrincipal } from "@/lib/current-principal";
import { NewBoardButton } from "@/components/new-board-button";

export default async function BoardsPage() {
  const principal = await getCurrentPrincipal();
  const boards = principal ? await listBoards(principal) : [];
  return <main className="boards-page"><header className="boards-header"><Link className="brand" href="/">mallow</Link><div>{principal ? <span className="identity-dot">{principal.name}</span> : <Link className="text-link" href="/auth/sign-in">Sign in</Link>}</div></header><section className="boards-intro"><div><p className="eyebrow">YOUR CANVAS</p><h1>Boards to come back to.</h1><p>{principal?.kind === "guest" ? "These boards live on this device until you sign in." : "Your ideas, ready wherever you sign in."}</p></div><NewBoardButton /></section><section className="board-grid">{boards.map((board) => <Link className="board-card" href={`/boards/${board.slug}`} key={board.id}><div className="board-preview"><i /><i /><i /></div><strong>{board.title}</strong><span>Updated {board.updatedAt.toLocaleDateString()}</span></Link>)}{boards.length === 0 && <div className="empty"><h2>Start with a blank thought.</h2><p>Create a board, invite people, and shape the conversation together.</p></div>}</section></main>;
}
