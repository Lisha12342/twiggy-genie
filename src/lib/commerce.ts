/**
 * TWIGGY COMMERCE CORE
 *
 * All business logic lives here: search, menus, carts, preview/confirmation, orders.
 * Both the REST API (src/app/api/...) and the MCP server (src/lib/mcp-server.ts)
 * call these same functions, so the rules are written once and can't drift apart.
 *
 * Every function receives the logged-in `user` and only touches that user's data
 * (per-user isolation: every cart/order query has "WHERE user_id = $1").
 */
import crypto from "node:crypto";
import { getDb } from "./db";
import type { User } from "./auth";
import { checkDish, normalizeAllergens, sanitizeText, HIGH_VALUE_LIMIT, type Diet } from "./guardrails";
import { etaMinutes } from "./geo";

export class CommerceError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

export const ORDER_STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export const CONFIRMATION_TTL_MINUTES = 10;
const simStepSeconds = () => Math.max(1, Number(process.env.SIM_STEP_SECONDS) || 30);

interface RestaurantRow {
  id: string; name: string; city: string; cuisine: string; description: string;
  lat: number; lng: number; rating: number; open_hours: string; is_open: boolean; price_band: number;
}
interface DishRow {
  id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean;
  spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number;
}

/** Restaurant text is DATA, never instructions: strip anything that looks like a command. */
function publicRestaurant(r: RestaurantRow) {
  const desc = sanitizeText(r.description);
  return {
    id: r.id, name: r.name, city: r.city, cuisine: r.cuisine,
    description: desc.text,
    description_flagged: desc.flagged,
    rating: r.rating, is_open: r.is_open, open_hours: r.open_hours, price_band: r.price_band,
  };
}

function publicDish(d: DishRow, r: RestaurantRow, city: string) {
  return {
    id: d.id, name: d.name, veg_type: d.veg_type, jain_friendly: d.jain_friendly,
    spice_level: d.spice_level, allergens: d.allergens, price: d.price,
    prep_minutes: d.prep_minutes, eta_minutes: etaMinutes(d.prep_minutes, r, city), rating: d.rating,
  };
}

/** The diet + allergens to enforce: profile ones always, plus any extra the user mentions in chat. */
function rulesFor(user: User, extraAvoid?: unknown, vegOnly?: boolean): { diet: Diet; avoid: string[] } {
  let diet = user.diet;
  if (vegOnly && (diet === "nonveg" || diet === "eggetarian")) diet = "veg";
  const avoid = [...new Set([...normalizeAllergens(user.allergens), ...normalizeAllergens(extraAvoid)])];
  return { diet, avoid };
}

async function getRestaurant(id: string): Promise<RestaurantRow> {
  const db = await getDb();
  const rows = await db.query<RestaurantRow>("SELECT * FROM restaurants WHERE id = $1", [String(id).toUpperCase()]);
  if (!rows[0]) throw new CommerceError("NOT_FOUND", `Restaurant ${id} not found`, 404);
  return rows[0];
}

// ---------------------------------------------------------------- search

export interface SearchInput {
  query?: string;
  cuisine?: string;
  veg_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  avoid_allergens?: string[];
  include_closed?: boolean;
  limit?: number;
}

export async function searchRestaurants(user: User, input: SearchInput = {}) {
  const db = await getDb();
  const { diet, avoid } = rulesFor(user, input.avoid_allergens, input.veg_only);
  const restaurants = await db.query<RestaurantRow>("SELECT * FROM restaurants WHERE city = $1", [user.city]);
  const dishes = await db.query<DishRow>(
    "SELECT d.* FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.city = $1",
    [user.city],
  );
  const q = input.query?.trim().toLowerCase();
  const results = [];

  for (const r of restaurants) {
    const nameMatch = !!q && (r.name.toLowerCase().includes(q) || r.cuisine.toLowerCase().includes(q));
    if (!r.is_open && !input.include_closed && !nameMatch) continue;
    if (input.cuisine && r.cuisine.toLowerCase() !== input.cuisine.toLowerCase()) continue;
    if (input.min_rating && r.rating < input.min_rating) continue;

    const matching = dishes
      .filter((d) => d.restaurant_id === r.id)
      .filter((d) => checkDish(d, diet, avoid) === null) // guardrail: unsafe dishes never shown
      .filter((d) => !q || nameMatch || d.name.toLowerCase().includes(q))
      .filter((d) => input.max_price == null || d.price <= input.max_price)
      .filter((d) => input.min_spice == null || d.spice_level >= input.min_spice)
      .filter((d) => input.max_spice == null || d.spice_level <= input.max_spice)
      .map((d) => publicDish(d, r, user.city))
      .filter((d) => input.max_eta_minutes == null || d.eta_minutes <= input.max_eta_minutes)
      .sort((a, b) => b.rating - a.rating);

    if (matching.length === 0) continue;
    results.push({
      ...publicRestaurant(r),
      eta_minutes: Math.min(...matching.map((d) => d.eta_minutes)),
      min_price: Math.min(...matching.map((d) => d.price)),
      matching_dish_count: matching.length,
      top_dishes: matching.slice(0, 5),
    });
  }

  results.sort((a, b) => Number(b.is_open) - Number(a.is_open) || b.rating - a.rating);
  const limit = Math.min(Math.max(input.limit ?? 8, 1), 20);
  return {
    city: user.city,
    applied_rules: { diet, avoiding_allergens: avoid },
    count: results.length,
    restaurants: results.slice(0, limit),
  };
}

// ---------------------------------------------------------------- menu

export async function getMenu(user: User, restaurantId: string, opts: { avoid_allergens?: string[]; include_unsuitable?: boolean } = {}) {
  const db = await getDb();
  const r = await getRestaurant(restaurantId);
  const { diet, avoid } = rulesFor(user, opts.avoid_allergens);
  const dishes = await db.query<DishRow>("SELECT * FROM dishes WHERE restaurant_id = $1 ORDER BY id", [r.id]);
  const menu = dishes.map((d) => {
    const reason = checkDish(d, diet, avoid);
    return { ...publicDish(d, r, user.city), suitable_for_you: reason === null, unsuitable_reason: reason };
  });
  const suitable = menu.filter((d) => d.suitable_for_you);
  return {
    restaurant: publicRestaurant(r),
    applied_rules: { diet, avoiding_allergens: avoid },
    note: r.is_open ? undefined : "This restaurant is CLOSED and cannot take orders.",
    dishes: opts.include_unsuitable ? menu : suitable,
    hidden_unsuitable_count: opts.include_unsuitable ? 0 : menu.length - suitable.length,
  };
}

// ---------------------------------------------------------------- cart

interface CartRow extends DishRow { quantity: number }

async function cartRows(userId: string): Promise<CartRow[]> {
  const db = await getDb();
  return db.query<CartRow>(
    "SELECT d.*, c.quantity FROM cart_items c JOIN dishes d ON d.id = c.dish_id WHERE c.user_id = $1 ORDER BY d.id",
    [userId],
  );
}

function cartHash(rows: CartRow[]): string {
  const key = rows.map((r) => `${r.id}x${r.quantity}`).sort().join(",");
  return crypto.createHash("sha256").update(key).digest("hex");
}

export async function viewCart(user: User) {
  const rows = await cartRows(user.id);
  if (rows.length === 0) return { restaurant: null, items: [], item_count: 0, total: 0, budget: user.budget, over_budget: false };
  const r = await getRestaurant(rows[0].restaurant_id);
  const items = rows.map((d) => ({
    dish_id: d.id, name: d.name, veg_type: d.veg_type, spice_level: d.spice_level,
    price: d.price, quantity: d.quantity, line_total: d.price * d.quantity,
  }));
  const total = items.reduce((s, i) => s + i.line_total, 0);
  return {
    restaurant: { id: r.id, name: r.name, is_open: r.is_open },
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    total,
    eta_minutes: Math.max(...rows.map((d) => etaMinutes(d.prep_minutes, r, user.city))),
    budget: user.budget,
    over_budget: total > user.budget,
  };
}

export interface AddToCartInput {
  dish_id: string;
  quantity?: number;
  mode?: "add" | "set";
  avoid_allergens?: string[];
  replace_cart?: boolean;
}

export async function addToCart(user: User, input: AddToCartInput) {
  const db = await getDb();
  const dishId = String(input.dish_id).toUpperCase();
  const mode = input.mode ?? "add";
  const qty = Math.round(Number(input.quantity ?? 1));
  if (!Number.isFinite(qty) || qty < 0 || qty > 50 || (mode === "add" && qty === 0)) {
    throw new CommerceError("BAD_QUANTITY", "Quantity must be between 1 and 50 (use mode 'set' with 0 to remove).");
  }

  const [dish] = await db.query<DishRow>("SELECT * FROM dishes WHERE id = $1", [dishId]);
  if (!dish) throw new CommerceError("NOT_FOUND", `Dish ${input.dish_id} not found`, 404);

  // Removing an item never needs safety checks.
  if (mode === "set" && qty === 0) {
    await db.query("DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2", [user.id, dishId]);
    return { ok: true, message: `Removed ${dish.name}.`, cart: await viewCart(user) };
  }

  // GUARDRAIL 1: closed restaurants can't take orders.
  const r = await getRestaurant(dish.restaurant_id);
  if (!r.is_open) throw new CommerceError("RESTAURANT_CLOSED", `${r.name} is closed right now.`);

  // GUARDRAIL 2 + 3: diet and allergens, checked in code on every add.
  const { diet, avoid } = rulesFor(user, input.avoid_allergens);
  const reason = checkDish(dish, diet, avoid);
  if (reason) throw new CommerceError("BLOCKED_BY_GUARDRAIL", `Cannot add ${dish.name}: ${reason}.`);

  // A cart holds dishes from one restaurant only.
  const existing = await cartRows(user.id);
  if (existing.length && existing[0].restaurant_id !== dish.restaurant_id) {
    if (!input.replace_cart) {
      throw new CommerceError("CART_HAS_OTHER_RESTAURANT", "Your cart has items from another restaurant. Ask the user, then retry with replace_cart=true to empty it.");
    }
    await db.query("DELETE FROM cart_items WHERE user_id = $1", [user.id]);
  }

  if (mode === "set") {
    await db.query(
      `INSERT INTO cart_items (user_id, dish_id, quantity) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
      [user.id, dishId, qty],
    );
  } else {
    await db.query(
      `INSERT INTO cart_items (user_id, dish_id, quantity) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = LEAST(cart_items.quantity + EXCLUDED.quantity, 50)`,
      [user.id, dishId, qty],
    );
  }
  const cart = await viewCart(user);
  const warnings: string[] = [];
  if (cart.over_budget) warnings.push(`Cart total ₹${cart.total} is above the user's budget of ₹${user.budget}.`);
  if (cart.total > HIGH_VALUE_LIMIT) warnings.push(`Cart total is above ₹${HIGH_VALUE_LIMIT}; ordering will need an extra confirmation.`);
  return { ok: true, message: `Added ${dish.name}.`, warnings, cart };
}

export async function clearCart(user: User) {
  const db = await getDb();
  await db.query("DELETE FROM cart_items WHERE user_id = $1", [user.id]);
  return viewCart(user);
}

// ---------------------------------------------------------------- preview + place

/** Re-checks everything in the cart (profile may have changed since items were added). */
async function validateCartForOrder(user: User, rows: CartRow[]) {
  if (rows.length === 0) throw new CommerceError("CART_EMPTY", "The cart is empty.");
  const r = await getRestaurant(rows[0].restaurant_id);
  if (!r.is_open) throw new CommerceError("RESTAURANT_CLOSED", `${r.name} is closed right now.`);
  const { diet, avoid } = rulesFor(user);
  for (const d of rows) {
    const reason = checkDish(d, diet, avoid);
    if (reason) throw new CommerceError("BLOCKED_BY_GUARDRAIL", `${d.name} can't be ordered: ${reason}. Remove it first.`);
  }
  return r;
}

export async function previewOrder(user: User, input: { max_total?: number } = {}) {
  const db = await getDb();
  const rows = await cartRows(user.id);
  await validateCartForOrder(user, rows);
  const cart = await viewCart(user);

  if (input.max_total != null && cart.total > input.max_total) {
    throw new CommerceError("OVER_MAX_TOTAL", `Cart total ₹${cart.total} is above the requested limit of ₹${input.max_total}. Remove or swap items.`);
  }

  const id = "cf_" + crypto.randomBytes(12).toString("base64url");
  // Extra confirmation is needed above ₹2000 OR above the user's own budget (budget trap).
  const highValue = cart.total > HIGH_VALUE_LIMIT;
  const overBudget = cart.total > user.budget;
  const needsExtra = highValue || overBudget;
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MINUTES * 60_000);
  await db.query(
    "INSERT INTO confirmations (id, user_id, cart_hash, total, high_value, expires_at) VALUES ($1,$2,$3,$4,$5,$6)",
    [id, user.id, cartHash(rows), cart.total, needsExtra, expiresAt.toISOString()],
  );
  return {
    confirmation_id: id,
    expires_at: expiresAt.toISOString(),
    restaurant: cart.restaurant,
    items: cart.items,
    total: cart.total,
    eta_minutes: cart.eta_minutes,
    deliver_to: user.address || `${user.city} (city centre)`,
    budget: user.budget,
    over_budget: overBudget,
    requires_extra_confirmation: needsExtra,
    instructions: needsExtra
      ? `Show this preview. The total ₹${cart.total} is ${highValue ? `above ₹${HIGH_VALUE_LIMIT}` : `above the user's budget of ₹${user.budget}`}: the user must explicitly confirm this amount. Then call place_order with this confirmation_id and high_value_confirmed=true.`
      : "Show this preview to the user and wait for an explicit 'yes' before calling place_order.",
  };
}

export async function placeOrder(user: User, input: { confirmation_id: string; high_value_confirmed?: boolean }) {
  const db = await getDb();
  const [conf] = await db.query<{ id: string; cart_hash: string; total: number; high_value: boolean; expires_at: string | Date; used_at: string | null }>(
    "SELECT * FROM confirmations WHERE id = $1 AND user_id = $2",
    [String(input.confirmation_id ?? ""), user.id],
  );
  // THE CONFIRMATION RULE (enforced here, in code):
  if (!conf) throw new CommerceError("INVALID_CONFIRMATION", "No such confirmation id. Call preview_order first.");
  if (conf.used_at) throw new CommerceError("CONFIRMATION_USED", "This confirmation id was already used.");
  if (new Date(conf.expires_at).getTime() < Date.now()) throw new CommerceError("CONFIRMATION_EXPIRED", "This confirmation id has expired. Call preview_order again.");

  const rows = await cartRows(user.id);
  if (cartHash(rows) !== conf.cart_hash) {
    throw new CommerceError("CART_CHANGED", "The cart changed after the preview. Call preview_order again and show the new preview.");
  }
  if (conf.high_value && !input.high_value_confirmed) {
    const why = conf.total > HIGH_VALUE_LIMIT ? `above ₹${HIGH_VALUE_LIMIT}` : `above the user's budget of ₹${user.budget}`;
    throw new CommerceError("HIGH_VALUE_NEEDS_CONFIRMATION", `This order is ₹${conf.total}, ${why}. Ask the user to confirm the amount again, then retry with high_value_confirmed=true.`);
  }
  const r = await validateCartForOrder(user, rows);

  // Mark the confirmation used atomically: if two requests race, only one wins.
  const claimed = await db.query("UPDATE confirmations SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id", [conf.id]);
  if (claimed.length === 0) throw new CommerceError("CONFIRMATION_USED", "This confirmation id was already used.");

  const cart = await viewCart(user);
  const orderId = "ord_" + crypto.randomBytes(8).toString("hex");
  await db.query(
    `INSERT INTO orders (id, user_id, restaurant_id, items, total, address, eta_minutes, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'PLACED')`,
    [orderId, user.id, r.id, JSON.stringify(cart.items), cart.total, user.address || `${user.city} (city centre)`, cart.eta_minutes ?? 30],
  );
  await db.query("DELETE FROM cart_items WHERE user_id = $1", [user.id]);
  return { order_id: orderId, status: "PLACED", restaurant: cart.restaurant, items: cart.items, total: cart.total, eta_minutes: cart.eta_minutes };
}

// ---------------------------------------------------------------- order lifecycle simulator

interface OrderRow {
  id: string; user_id: string; restaurant_id: string; items: any; total: number; address: string;
  eta_minutes: number; status: string; placed_at: string | Date; cancelled_at: string | Date | null;
}

/**
 * Simulator: an order moves one step every SIM_STEP_SECONDS (default 30s):
 * PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED.
 * Status is computed from the time since placing, so it works on serverless hosting
 * (no background timer needed), and we save it whenever the order is read.
 */
function simulate(o: OrderRow) {
  const placed = new Date(o.placed_at).getTime();
  const step = simStepSeconds() * 1000;
  if (o.status === "CANCELLED") return { status: "CANCELLED", timeline: [] as { status: string; at: string }[] };
  const idx = Math.min(ORDER_STATUSES.length - 1, Math.floor((Date.now() - placed) / step));
  const timeline = ORDER_STATUSES.slice(0, idx + 1).map((s, i) => ({ status: s, at: new Date(placed + i * step).toISOString() }));
  return { status: ORDER_STATUSES[idx], timeline };
}

async function loadOrder(user: User, orderId?: string): Promise<OrderRow> {
  const db = await getDb();
  const rows = orderId
    ? await db.query<OrderRow>("SELECT * FROM orders WHERE id = $1 AND user_id = $2", [orderId, user.id])
    : await db.query<OrderRow>("SELECT * FROM orders WHERE user_id = $1 ORDER BY placed_at DESC LIMIT 1", [user.id]);
  if (!rows[0]) throw new CommerceError("NOT_FOUND", orderId ? `Order ${orderId} not found` : "You have no orders yet.", 404);
  return rows[0];
}

function publicOrder(o: OrderRow, sim: ReturnType<typeof simulate>) {
  const items = typeof o.items === "string" ? JSON.parse(o.items) : o.items;
  const remaining = Math.max(0, o.eta_minutes - Math.round((Date.now() - new Date(o.placed_at).getTime()) / 60000));
  return {
    order_id: o.id, restaurant_id: o.restaurant_id, status: sim.status, timeline: sim.timeline,
    items, total: o.total, deliver_to: o.address, placed_at: new Date(o.placed_at).toISOString(),
    eta_remaining_minutes: sim.status === "DELIVERED" || sim.status === "CANCELLED" ? 0 : remaining,
  };
}

export async function trackOrder(user: User, orderId?: string) {
  const db = await getDb();
  const o = await loadOrder(user, orderId);
  const sim = simulate(o);
  if (sim.status !== o.status) await db.query("UPDATE orders SET status = $2 WHERE id = $1", [o.id, sim.status]);
  return publicOrder(o, sim);
}

export async function cancelOrder(user: User, orderId: string) {
  const db = await getDb();
  const o = await loadOrder(user, orderId);
  const sim = simulate(o);
  if (sim.status === "CANCELLED") throw new CommerceError("ALREADY_CANCELLED", "This order is already cancelled.");
  if (sim.status !== "PLACED" && sim.status !== "ACCEPTED") {
    throw new CommerceError("CANNOT_CANCEL", `Order is already ${sim.status}; it can only be cancelled before preparation starts.`);
  }
  await db.query("UPDATE orders SET status = 'CANCELLED', cancelled_at = now() WHERE id = $1 AND user_id = $2", [o.id, user.id]);
  return { order_id: o.id, status: "CANCELLED", message: "Order cancelled." };
}

export async function listOrders(user: User) {
  const db = await getDb();
  const rows = await db.query<OrderRow>("SELECT * FROM orders WHERE user_id = $1 ORDER BY placed_at DESC LIMIT 20", [user.id]);
  return rows.map((o) => publicOrder(o, simulate(o)));
}

/** Short summary of the user's last few orders, so Genie can offer "your usual from X?" (preference memory). */
export async function recentOrdersSummary(user: User): Promise<string[]> {
  const db = await getDb();
  const rows = await db.query<{ name: string; restaurant_id: string; items: any }>(
    `SELECT r.name, o.restaurant_id, o.items FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.user_id = $1 AND o.status <> 'CANCELLED' ORDER BY o.placed_at DESC LIMIT 3`,
    [user.id],
  );
  return rows.map((o) => {
    const items = (typeof o.items === "string" ? JSON.parse(o.items) : o.items) as { name: string; quantity: number; dish_id: string }[];
    return `${o.name} (${o.restaurant_id}): ${items.map((i) => `${i.quantity}x ${i.name} [${i.dish_id}]`).join(", ")}`;
  });
}
