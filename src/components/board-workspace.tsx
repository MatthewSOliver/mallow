"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import type { BoardRole } from "@/generated/prisma/client";
import type { Principal } from "@/lib/guest";

const BoardCanvas = dynamic(() => import("@/components/board-canvas").then((module) => module.BoardCanvas), { ssr: false, loading: () => <div className="canvas-loading">Loading the board…</div> });
type Props = { board: { id: string; slug: string; title: string }; principal: Principal; role: BoardRole };

export function BoardWorkspace({ board, principal, role }: Props) {
  const [title, setTitle] = useState(board.title); const [sharing, setSharing] = useState(false); const owner = role === "OWNER";
  async function saveTitle() { if (owner) await fetch(`/api/boards/${board.id}/title`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) }); }
  async function share(form: FormData) { const response = await fetch(`/api/boards/${board.id}/share`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: form.get("kind"), role: form.get("role"), username: form.get("username") }) }); const data = await response.json(); if (data.token) await navigator.clipboard.writeText(`${location.origin}/join/${data.token}`); alert(response.ok ? (data.token ? "Guest link copied." : "Collaborator added.") : data.error); }
  return <main className="workspace"><header className="workspace-header"><Link className="brand" href="/boards">mallow</Link><input aria-label="Board title" disabled={!owner} value={title} onBlur={saveTitle} onChange={(event) => setTitle(event.target.value)} /><span className="role-pill">{role.toLowerCase()}</span><button className="button" onClick={() => setSharing(!sharing)}>{owner ? "Share" : "People"}</button></header>{sharing && <aside className="share-panel"><h2>Share board</h2>{owner ? <form action={share}><label>Invite a username<input name="username" placeholder="their_username" /></label><input name="kind" type="hidden" value="username" /><label>Permission<select name="role"><option value="EDITOR">Can edit</option><option value="VIEWER">Can view</option></select></label><button className="button">Invite</button></form> : <p>Ask the owner for access changes.</p>}<hr />{owner && <form action={share}><input name="kind" type="hidden" value="link" /><label>Guest link permission<select name="role"><option value="EDITOR">Can edit</option><option value="VIEWER">Can view</option></select></label><button className="text-link">Create and copy guest link</button></form>}</aside>}<section className="canvas"><BoardCanvas boardId={board.id} /></section><div className="presence-self"><span style={{ background: principal.kind === "guest" ? principal.color : "#6d5ce7" }} />{principal.name}</div></main>;
}
