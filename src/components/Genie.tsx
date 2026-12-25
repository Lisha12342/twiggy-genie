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

const SUGGESTIONS = [
  "Order something spicy under ₹300 that arrives in 30 minutes",
  "Get me a light lunch",
  "Show me biryani places",
  "Where is my order?",
];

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
        <span className="logo">Twiggy Genie</span>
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
                <p>Hi! Tell me what you feel like eating. I&apos;ll respect your diet and allergies, and I&apos;ll always show you the order before placing it.</p>
                <div className="chips">
                  {SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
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
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder='Try "a veg dinner under ₹350"' />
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
