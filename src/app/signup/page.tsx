"use client";
import { useState } from "react";
import Link from "next/link";
import ProfileFields, { type ProfileForm } from "@/components/ProfileFields";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState<ProfileForm>({ name: "", diet: "veg", allergens: [], city: "Bengaluru", address: "", budget: 500 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, ...profile }) });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error?.message ?? "Sign up failed");
    window.location.href = "/";
  }

  return (
    <main className="auth">
      <h1 className="logo" style={{ fontSize: 32 }}>🧞 Join Twiggy <span>Genie</span></h1>
      <p className="tagline">Tell us how you eat once. Genie remembers it every time.</p>
      <form className="card" onSubmit={submit}>
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label>Password (min 6 characters)</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
        <ProfileFields value={profile} onChange={setProfile} />
        {error && <p className="error">{error}</p>}
        <button className="btn" style={{ marginTop: 16, width: "100%" }} disabled={busy}>{busy ? "Creating…" : "Sign up"}</button>
        <p className="muted" style={{ marginTop: 12 }}>Have an account? <Link href="/login">Log in</Link></p>
      </form>
    </main>
  );
}
