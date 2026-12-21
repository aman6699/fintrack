"use client";
import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function Login() {
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    try { const supabase = createClient(); const form = new FormData(event.currentTarget); const { error } = await supabase.auth.signInWithPassword({ email: String(form.get("email")), password: String(form.get("password")) }); if (error) setError(error.message); else location.href = "/"; } catch (e) { setError(e instanceof Error ? e.message : "Unable to sign in"); }
  }
  return <main className="login"><div className="login-card"><div className="brand-mark">f</div><p className="eyebrow">FINTRACK</p><h1>Welcome back</h1><p className="muted">Sign in to your personal finance workspace.</p><form onSubmit={submit}><label>Email<input name="email" type="email" required autoComplete="email" /></label><label>Password<input name="password" type="password" required autoComplete="current-password" /></label>{error && <p className="error">{error}</p>}<button className="primary" type="submit">Sign in</button></form><p className="small muted">Supabase credentials are required to sign in.</p></div></main>;
}
