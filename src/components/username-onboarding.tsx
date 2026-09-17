"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function UsernameOnboarding() {
  const router = useRouter(); const [username, setUsername] = useState(""); const [error, setError] = useState<string>(); const [saving, setSaving] = useState(false);
  async function complete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(undefined); setSaving(true);
    const response = await fetch("/api/profile/username", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setError(result.error ?? "Unable to save your username."); setSaving(false); return; }
    router.replace("/boards"); router.refresh();
  }
  return <main className="auth-page"><section className="auth-card"><h1>Choose your username</h1><p>This is how collaborators will find you when sharing a board.</p><form onSubmit={complete}><label>Username<input required value={username} onChange={(event) => setUsername(event.target.value)} pattern="[A-Za-z0-9_]{3,30}" title="3–30 letters, numbers, or underscores" autoComplete="username" /></label>{error && <p className="error">{error}</p>}<button className="button" disabled={saving}>{saving ? "Saving…" : "Continue to boards"}</button></form></section></main>;
}
