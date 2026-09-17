"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

export function GoogleAuthButton({ onError }: { onError: (message: string) => void }) {
  const [available, setAvailable] = useState<boolean>(); const [busy, setBusy] = useState(false);
  useEffect(() => { void (async () => { try { const response = await fetch("/api/auth/providers"); const providers = response.ok ? await response.json() as { google?: boolean } : undefined; setAvailable(Boolean(providers?.google)); } catch { setAvailable(false); } })(); }, []);
  async function continueWithGoogle() {
    setBusy(true); onError("");
    const result = await authClient.signIn.social({ provider: "google", callbackURL: "/auth/complete" });
    if (result.error) { onError(result.error.message ?? "Unable to continue with Google."); setBusy(false); }
  }
  return <div className="oauth-option"><button className="google-button" type="button" disabled={!available || busy} onClick={() => void continueWithGoogle()}><span aria-hidden="true">G</span>{busy ? "Opening Google…" : "Continue with Google"}</button>{available === false && <p>Google sign-in is not configured for this environment.</p>}</div>;
}
