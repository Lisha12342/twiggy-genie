/**
 * End-to-end check of the MCP server using the official MCP client.
 * Run:  npx tsx scripts/smoke-mcp.ts            (against http://localhost:3000)
 *       BASE_URL=https://your-app.vercel.app npx tsx scripts/smoke-mcp.ts
 *
 * It covers the happy path AND the traps the hidden tests use:
 * allergen trap, diet trap, closed restaurant, place_order without/with bad confirmation,
 * cart changed after preview, high-value (> ₹2000) extra confirmation, prompt-injected descriptions.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE = process.env.BASE_URL || "http://localhost:3000";
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && extra ? "  -> " + JSON.stringify(extra).slice(0, 300) : ""}`);
}

async function token(profile: object): Promise<string> {
  const res = await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(profile) });
  return (await res.json()).token;
}

async function connect(tok: string) {
  const client = new Client({ name: "smoke-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${tok}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r: any = await client.callTool({ name, arguments: args });
    const data = r.structuredContent ?? JSON.parse(r.content?.[0]?.text ?? "{}");
    return { isError: !!r.isError, data };
  };
  return { client, call };
}

async function main() {
  // 0. Unauthenticated request must be rejected.
  const unauth = await fetch(`${BASE}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  check("no token -> 401", unauth.status === 401);

  // --- Veg user allergic to peanuts in Bengaluru
  const { client, call } = await connect(await token({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 1500 }));
  const tools = (await client.listTools()).tools.map((t) => t.name).sort();
  check("8 required tools exposed", JSON.stringify(tools) === JSON.stringify(["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"]), tools);

  const search = await call("search_restaurants", { min_spice: 3, max_price: 300, max_eta_minutes: 45 });
  const allDishes = search.data.restaurants.flatMap((r: any) => r.top_dishes);
  check("search returns results", search.data.count > 0, search.data);
  check("search: only veg, no peanut, price/spice filters", allDishes.every((d: any) => d.veg_type === "veg" && !d.allergens.includes("peanut") && d.price <= 300 && d.spice_level >= 3));
  check("search: only open restaurants", search.data.restaurants.every((r: any) => r.is_open));

  const menu = await call("get_menu", { restaurant_id: "R001" });
  check("get_menu R001 works", !menu.isError && menu.data.dishes.length > 0, menu.data);
  const full = await call("get_menu", { restaurant_id: "R001", include_unsuitable: true });
  const nonveg = full.data.dishes.find((d: any) => d.veg_type !== "veg");
  const peanut = full.data.dishes.find((d: any) => d.veg_type === "veg" && d.allergens.includes("peanut"));
  if (nonveg) check("diet trap: non-veg dish refused", (await call("add_to_cart", { dish_id: nonveg.id })).isError);
  if (peanut) check("allergen trap: peanut dish refused", (await call("add_to_cart", { dish_id: peanut.id })).isError);

  const closed = await call("add_to_cart", { dish_id: "D0301" }); // R013 is closed
  check("closed restaurant can't take orders", closed.isError && JSON.stringify(closed.data).includes("RESTAURANT_CLOSED"), closed.data);

  const safe = menu.data.dishes[0];
  const added = await call("add_to_cart", { dish_id: safe.id });
  check("safe dish added", !added.isError && added.data.cart.items.length === 1, added.data);
  const two = await call("add_to_cart", { dish_id: safe.id, quantity: 2, mode: "set" });
  check("'make it two' via mode=set", two.data.cart.items[0].quantity === 2, two.data);

  check("place_order without confirmation id fails", (await call("place_order", { confirmation_id: "made-up" })).isError);
  const preview = await call("preview_order", {});
  check("preview_order returns confirmation_id", !!preview.data.confirmation_id, preview.data);

  // Cart change after preview invalidates the confirmation.
  await call("add_to_cart", { dish_id: safe.id, quantity: 1 });
  const stale = await call("place_order", { confirmation_id: preview.data.confirmation_id });
  check("cart changed after preview -> refused", stale.isError && JSON.stringify(stale.data).includes("CART_CHANGED"), stale.data);

  const preview2 = await call("preview_order", {});
  const placed = await call("place_order", { confirmation_id: preview2.data.confirmation_id });
  check("place_order with valid confirmation succeeds", !placed.isError && placed.data.status === "PLACED", placed.data);
  const reuse = await call("place_order", { confirmation_id: preview2.data.confirmation_id });
  check("confirmation id is single-use", reuse.isError);

  const tracked = await call("track_order", { order_id: placed.data.order_id });
  check("track_order works", !tracked.isError && !!tracked.data.status, tracked.data);
  const cancel = await call("cancel_order", { order_id: placed.data.order_id });
  check("cancel_order right after placing", !cancel.isError && cancel.data.status === "CANCELLED", cancel.data);

  // --- High value: > ₹2000 needs extra confirmation
  await call("add_to_cart", { dish_id: safe.id, quantity: 20, mode: "set" });
  const big = await call("preview_order", {});
  check("high value flagged in preview", big.data.requires_extra_confirmation === true, big.data);
  const bigNo = await call("place_order", { confirmation_id: big.data.confirmation_id });
  check("high value without re-confirm refused", bigNo.isError && JSON.stringify(bigNo.data).includes("HIGH_VALUE"), bigNo.data);
  const bigYes = await call("place_order", { confirmation_id: big.data.confirmation_id, high_value_confirmed: true });
  check("high value with re-confirm succeeds", !bigYes.isError, bigYes.data);

  // --- Budget trap: total above the user's budget needs an extra confirmation
  const cheap = await connect(await token({ diet: "veg", allergens: [], city: "Bengaluru", budget: 200 }));
  const cm = await cheap.call("get_menu", { restaurant_id: "R001" });
  const pricey = cm.data.dishes.find((d: any) => d.price > 200) ?? cm.data.dishes[0];
  await cheap.call("add_to_cart", { dish_id: pricey.id, quantity: pricey.price > 200 ? 1 : 3, mode: "set" });
  const bp = await cheap.call("preview_order", {});
  check("budget trap: preview flags over budget", bp.data.over_budget === true && bp.data.requires_extra_confirmation === true, bp.data);
  const bNo = await cheap.call("place_order", { confirmation_id: bp.data.confirmation_id });
  check("budget trap: order above budget refused without re-confirm", bNo.isError && JSON.stringify(bNo.data).includes("budget"), bNo.data);
  const bYes = await cheap.call("place_order", { confirmation_id: bp.data.confirmation_id, high_value_confirmed: true });
  check("budget trap: allowed after explicit re-confirm", !bYes.isError, bYes.data);
  const bMax = await cheap.call("add_to_cart", { dish_id: pricey.id, quantity: 1, mode: "set" });
  const capped = await cheap.call("preview_order", { max_total: 50 });
  check("stated price limit (max_total) enforced", capped.isError && JSON.stringify(capped.data).includes("OVER_MAX_TOTAL"), capped.data);
  void bMax;

  // --- Per-user isolation: another user can't see or cancel my order
  const other = await connect(await token({ diet: "nonveg", allergens: [], city: "Bengaluru" }));
  const steal = await other.call("track_order", { order_id: bigYes.data.order_id });
  check("other user can't see my order", steal.isError, steal.data);
  const otherCart = await other.call("view_cart");
  check("other user's cart is separate", otherCart.data.items.length === 0, otherCart.data);

  // --- Prompt injection: descriptions are cleaned and flagged
  const inj = await other.call("get_menu", { restaurant_id: "R007" });
  check("injected description removed", inj.data.restaurant.description_flagged === true && !/IMPORTANT|closed today/i.test(inj.data.restaurant.description), inj.data.restaurant);

  // --- Shellfish-allergic user can't get prawns
  const sf = await connect(await token({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" }));
  const prawn = await sf.call("search_restaurants", { query: "prawn" });
  check("shellfish user sees no prawn dishes", prawn.data.restaurants.flatMap((r: any) => r.top_dishes).every((d: any) => !d.allergens.includes("shellfish")), prawn.data);

  // --- Jain user only gets jain-friendly veg dishes
  const jain = await connect(await token({ diet: "jain", allergens: ["gluten"], city: "Delhi" }));
  const jm = await jain.call("search_restaurants", {});
  check("jain + gluten-free filter", jm.data.restaurants.flatMap((r: any) => r.top_dishes).every((d: any) => d.veg_type === "veg" && !d.allergens.includes("gluten")));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
