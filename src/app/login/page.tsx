"use client";
import { useState } from "react";
import Link from "next/link";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error?.message ?? "Login failed");
    window.location.href = "/";
  }

  return (
    <main className="auth">
      <h1 className="logo" style={{ fontSize: 34 }}>🧞 Twiggy <span>Genie</span></h1>
      <p className="tagline">Your food wish, granted. Just say it, in English or Hinglish.</p>
      <form className="card" onSubmit={submit}>
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label>Password</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="error">{error}</p>}
        <button className="btn" style={{ marginTop: 16, width: "100%" }} disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
        <p className="muted" style={{ marginTop: 12 }}>New here? <Link href="/signup">Create an account</Link></p>
      </form>
    </main>
  );
}
