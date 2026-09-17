"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { GoogleAuthButton } from "@/components/google-auth-button";

export default function SignUpPage() {
  const [error, setError] = useState<string>();
  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(undefined);
    const data = new FormData(event.currentTarget);
    const result = await authClient.signUp.email({ name: String(data.get("name")), email: String(data.get("email")), password: String(data.get("password")), username: String(data.get("username")).trim().toLowerCase(), displayUsername: String(data.get("username")).trim(), callbackURL: "/boards" });
    if (result.error) setError(result.error.message);
  }
  return <main className="auth-page"><section className="auth-card"><Link href="/" className="brand">mallow</Link><h1>Make your space</h1><GoogleAuthButton onError={setError} /><div className="auth-divider"><span>or</span></div><form onSubmit={signUp}><label>Name<input required name="name" /></label><label>Username<input required name="username" pattern="[A-Za-z0-9_]{3,30}" title="3–30 letters, numbers, or underscores" /></label><label>Email<input required name="email" type="email" /></label><label>Password<input required minLength={8} name="password" type="password" /></label>{error && <p className="error">{error}</p>}<button className="button">Create account</button></form><p>Already have an account? <Link href="/auth/sign-in">Sign in</Link></p></section></main>;
}
