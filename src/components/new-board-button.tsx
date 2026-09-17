"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function NewBoardButton() {
  const router = useRouter(); const [busy, setBusy] = useState(false);
  async function create() { setBusy(true); const response = await fetch("/api/boards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) }); const board = await response.json(); if (response.ok) router.push(`/boards/${board.slug}`); else setBusy(false); }
  return <button className="button" disabled={busy} onClick={create}>{busy ? "Creating…" : "New board"}</button>;
}
