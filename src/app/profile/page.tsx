"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import ProfileFields, { type ProfileForm } from "@/components/ProfileFields";

export default function ProfilePage() {
  const [profile, setProfile] = useState<ProfileForm | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/profile").then(async (r) => {
      if (r.status === 401) return (window.location.href = "/login");
      const { user } = await r.json();
      setProfile({ name: user.name, diet: user.diet, allergens: user.allergens, city: user.city, address: user.address, budget: user.budget });
    });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/profile", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(profile) });
    setMsg(res.ok ? "Saved ✓" : "Could not save");
  }

  if (!profile) return <main className="auth">Loading…</main>;
  return (
    <main className="auth">
      <p><Link href="/">← Back to Genie</Link></p>
      <h1>Your profile</h1>
      <form className="card" onSubmit={save}>
        <ProfileFields value={profile} onChange={setProfile} />
        <button className="btn" style={{ marginTop: 16 }}>Save</button> <span className="muted">{msg}</span>
      </form>
    </main>
  );
}
