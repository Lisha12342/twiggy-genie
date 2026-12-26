"use client";
/**
 * Genie chat UI:
 *  - streaming chat (useChat from the Vercel AI SDK)
 *  - visible tool calls: every MCP tool call is shown as a small expandable line
 *  - live cart panel (refreshes after each tool call)
 *  - live order tracking panel (polls every 5s while an order is on its way)
 */
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { User } from "@/lib/auth";

interface Cart {
  restaurant: { id: string; name: string } | null;
  items: { dish_id: string; name: string; price: number; quantity: number; line_total: number }[];
  total: number;
  budget: number;
  over_budget: boolean;
  eta_minutes?: number;
}
interface Order { order_id: string; status: string; total: number; eta_remaining_minutes: number; items: { name: string; quantity: number }[] }

/** Suggestion chips change with the time of day (bonus: time-based suggestions). */
function suggestionsForNow(): string[] {
  const h = new Date().getHours();
  const meal =
    h >= 6 && h < 11 ? "Suggest a quick breakfast under ₹200" :
    h >= 11 && h < 16 ? "Get me a light lunch under ₹300" :
    h >= 16 && h < 19 ? "Kuch chatpata evening snack bhej do" :
    h >= 19 && h < 23 ? "What should I have for dinner?" :
    "Something sweet that arrives fast";
  return [meal, "Order something spicy under ₹300 that arrives in 30 minutes", "Order my usual", "Where is my order?"];
}

/** Text to read aloud: drop symbols that sound odd when spoken. */
const speakable = (t: string) => t.replace(/[*_`#>]/g, "").replace(/₹/g, "rupees ").replace(/\s+/g, " ").trim();

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: "🔎 Searching restaurants",
  get_menu: "📋 Reading menu",
  add_to_cart: "🛒 Updating cart",
  view_cart: "🛒 Checking cart",
  preview_order: "🧾 Preparing preview",
  place_order: "✅ Placing order",
  track_order: "🛵 Tracking order",
  cancel_order: "✖️ Cancelling order",
};

export default function Genie({ user }: { user: User }) {
  const { messages, sendMessage, status, error, stop } = useChat({ transport: new DefaultChatTransport({ api: "/api/chat" }) });
  const [input, setInput] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const bottom = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const [suggestions, setSuggestions] = useState<string[]>([]);
  useEffect(() => {
    setSuggestions(suggestionsForNow());
    // Bonus: weather-based suggestion chip (skipped quietly if weather is unavailable).
    fetch("/api/weather")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.suggestion?.chip && setSuggestions((s) => [d.suggestion.chip, ...s.filter((x) => x !== d.suggestion.chip)]))
      .catch(() => {});
  }, []);

  // ---- Voice (bonus): speech in via the browser's SpeechRecognition, speech out via speechSynthesis.
  const [listening, setListening] = useState(false);
  const [speakOn, setSpeakOn] = useState(false);
  const [voiceLang, setVoiceLang] = useState("en-IN");
  const recRef = useRef<any>(null);
  const spokenId = useRef<string | null>(null);

  function startVoice() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return alert("Voice input works in Google Chrome or Edge.");
    if (listening) return recRef.current?.stop();
    const rec = new SR();
    rec.lang = voiceLang;          // en-IN understands Indian English and most Hinglish; hi-IN for Hindi
    rec.interimResults = true;
    rec.onresult = (e: any) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      setInput(text);
      if (e.results[e.results.length - 1].isFinal) send(text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  // Read Genie's finished reply aloud when the speaker is on.
  useEffect(() => {
    if (!speakOn || status !== "ready" || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const last = [...messages].reverse().find((m) => m.role === "assistant");
    if (!last || spokenId.current === last.id) return;
    spokenId.current = last.id;
    const text = last.parts.map((p: any) => (p.type === "text" ? p.text : "")).join(" ");
    if (!text.trim()) return;
    const u = new SpeechSynthesisUtterance(speakable(text));
    u.lang = voiceLang;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }, [messages, status, speakOn, voiceLang]);

  const refresh = useCallback(async () => {
    const [c, o] = await Promise.all([fetch("/api/cart"), fetch("/api/orders")]);
    if (c.ok) setCart(await c.json());
    if (o.ok) setOrders(await o.json());
  }, []);

  // Refresh cart/orders on load, and whenever a new tool result arrives.
  const toolResultCount = messages.flatMap((m) => m.parts).filter((p: any) => p.type === "dynamic-tool" && p.state === "output-available").length;
  useEffect(() => { refresh(); }, [refresh, toolResultCount, status]);

  // Live tracking: poll while any order is still on its way.
  useEffect(() => {
    const active = orders.some((o) => !["DELIVERED", "CANCELLED"].includes(o.status));
    if (!active) return;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [orders, refresh]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  function send(text: string) {
    if (!text.trim() || busy) return;
    sendMessage({ text });
    setInput("");
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <>
      <header className="topbar">
        <span className="logo">🧞 Twiggy <span>Genie</span></span>
        <span className="muted">
          {user.name || user.email} · {user.city} · {user.diet}
          {user.allergens.length ? ` · no ${user.allergens.join(", ")}` : ""} · <Link href="/profile">Profile</Link> ·{" "}
          <button className="btn-ghost" onClick={logout}>Log out</button>
        </span>
      </header>

      <div className="layout">
        <section className="card chat">
          <div className="messages">
            {messages.length === 0 && (
              <div className="muted">
                <p>Hi! Tell me what you feel like eating, in English or Hinglish, by typing or with the 🎤 button. I&apos;ll respect your diet and allergies, and I&apos;ll always show you the order before placing it.</p>
                <div className="chips">
                  {suggestions.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
                </div>
              </div>
            )}

            {messages.map((m) =>
              m.parts.map((p: any, i: number) => {
                const key = `${m.id}-${i}`;
                if (p.type === "text" && p.text) return <div key={key} className={`msg ${m.role}`}>{p.text}</div>;
                if (p.type === "dynamic-tool" || p.type?.startsWith("tool-")) {
                  const name = p.toolName ?? p.type.replace("tool-", "");
                  const failed = p.state === "output-error" || p.output?.isError;
                  return (
                    <details key={key} className={`tool ${failed ? "err" : ""}`}>
                      <summary>
                        {TOOL_LABELS[name] ?? name} <code>{name}</code>{" "}
                        {p.state === "output-available" ? (failed ? "— refused" : "— done") : p.state === "output-error" ? "— error" : "…"}
                      </summary>
                      <pre>input: {JSON.stringify(p.input, null, 1)}</pre>
                      {p.output !== undefined && <pre>output: {JSON.stringify(p.output, null, 1).slice(0, 2000)}</pre>}
                      {p.errorText && <pre>error: {p.errorText}</pre>}
                    </details>
                  );
                }
                return null;
              }),
            )}
            {status === "submitted" && <div className="muted">Genie is thinking…</div>}
            {error && <div className="error">Something went wrong: {error.message}</div>}
            <div ref={bottom} />
          </div>

          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <button type="button" className="btn-ghost" onClick={startVoice} title="Speak your order" aria-label="Speak your order" style={listening ? { background: "#1f7a4d", color: "#fff" } : undefined}>
              {listening ? "● Listening" : "🎤"}
            </button>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder='Try "a veg dinner under ₹350" or "ek paneer roll bhej do"' />
            <button type="button" className="btn-ghost" onClick={() => { setSpeakOn(!speakOn); if (speakOn && typeof window !== "undefined") window.speechSynthesis?.cancel(); }} title="Read replies aloud" aria-label="Read replies aloud">
              {speakOn ? "🔊" : "🔈"}
            </button>
            <select value={voiceLang} onChange={(e) => setVoiceLang(e.target.value)} title="Voice language" style={{ width: 110 }}>
              <option value="en-IN">English</option>
              <option value="hi-IN">हिन्दी</option>
            </select>
            {busy ? <button type="button" className="btn" onClick={stop}>Stop</button> : <button className="btn" disabled={!input.trim()}>Send</button>}
          </form>
        </section>

        <aside className="side">
          <div className="card">
            <h3 style={{ marginTop: 0 }}>🛒 Your cart</h3>
            {!cart || cart.items.length === 0 ? (
              <p className="muted">Empty. Ask Genie to add something.</p>
            ) : (
              <>
                <p className="muted">{cart.restaurant?.name}</p>
                {cart.items.map((it) => (
                  <div className="row" key={it.dish_id}><span>{it.quantity} × {it.name}</span><span>₹{it.line_total}</span></div>
                ))}
                <div className="row" style={{ fontWeight: 700 }}><span>Total</span><span>₹{cart.total}</span></div>
                {cart.eta_minutes ? <p className="muted">Arrives in about {cart.eta_minutes} min</p> : null}
                {cart.over_budget && <p className="error">Above your budget of ₹{cart.budget}</p>}
              </>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>🛵 Orders</h3>
            {orders.length === 0 ? <p className="muted">No orders yet.</p> : orders.slice(0, 5).map((o) => (
              <div key={o.order_id} style={{ marginBottom: 10 }}>
                <span className={`badge ${o.status === "DELIVERED" ? "done" : o.status === "CANCELLED" ? "cancel" : ""}`}>{o.status.replaceAll("_", " ")}</span>{" "}
                <span className="muted">₹{o.total}{o.eta_remaining_minutes ? ` · ~${o.eta_remaining_minutes} min` : ""}</span>
                <div className="muted">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </>
  );
}
