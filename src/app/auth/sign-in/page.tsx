"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { GoogleAuthButton } from "@/components/google-auth-button";

export default function SignInPage() {
  const [error, setError] = useState<string>();
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(undefined);
    const data = new FormData(event.currentTarget);
    const result = await authClient.signIn.email({ email: String(data.get("email")), password: String(data.get("password")), callbackURL: "/boards" });
    if (result.error) setError(result.error.message);
  }
  return <main className="auth-page"><section className="auth-card"><Link href="/" className="brand">mallow</Link><h1>Welcome back</h1><GoogleAuthButton onError={setError} /><div className="auth-divider"><span>or</span></div><form onSubmit={signIn}><label>Email<input required name="email" type="email" /></label><label>Password<input required name="password" type="password" /></label>{error && <p className="error">{error}</p>}<button className="button">Sign in</button></form><p>New here? <Link href="/auth/sign-up">Create an account</Link></p></section></main>;
}
