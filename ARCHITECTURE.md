# Architecture

## Diagram

```mermaid
flowchart LR
  subgraph Clients
    CD[Claude Desktop / Cursor / MCP Inspector]
    UI[Genie web chat<br/>Next.js page]
  end

  subgraph "Next.js app (Vercel)"
    CHAT["/api/chat<br/>Genie agent<br/>(Vercel AI SDK + Gemini)"]
    MCP["/mcp<br/>MCP server<br/>(official TS SDK, Streamable HTTP)"]
    REST["/api/*<br/>REST API"]
    CORE["Commerce core<br/>src/lib/commerce.ts<br/>+ guardrails.ts"]
  end

  DB[(Postgres<br/>Neon / PGlite locally)]
  LLM[(Gemini API)]

  CD -- "Bearer token" --> MCP
  UI -- "cookie" --> CHAT
  UI -- "cookie" --> REST
  CHAT -- "MCP client, user's Bearer token" --> MCP
  CHAT --> LLM
  MCP --> CORE
  REST --> CORE
  CORE --> DB
```

**Key idea:** all business rules live in one place, the commerce core. The MCP server and the REST API are thin layers over it. Genie does not get special access: it talks to the same `/mcp` endpoint as Claude Desktop, with the user's own token, so whatever is safe for Claude is safe for Genie, and the other way round.

## Request flow: "order something spicy under ₹300, I'm veg, no peanuts"

1. Browser sends the message to `/api/chat` (login cookie identifies the user).
2. Genie (Gemini via the AI SDK) gets the user's profile in its system prompt and the 8 tools from `/mcp`.
3. Gemini calls `search_restaurants({min_spice: 3, max_price: 300, max_eta_minutes: 30, avoid_allergens: ["peanut"]})`. The server removes every dish that breaks the diet or allergens **before** the model sees results.
4. `get_menu` / `add_to_cart`. `add_to_cart` re-checks diet, allergens and that the restaurant is open.
5. `preview_order({max_total: 300})` returns a `confirmation_id`. Genie shows the cart and asks "Shall I place this order?".
6. User says "yes". Only then does Genie call `place_order({confirmation_id})`.
7. The order moves through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`; the UI polls and shows it.

## Data model

| Table | Key columns | Notes |
|---|---|---|
| `restaurants` | `id` (R001…), city, cuisine, description, lat/lng, rating, is_open | From dataset; ids unchanged |
| `dishes` | `id` (D0001…), restaurant_id, veg_type, jain_friendly, spice_level, allergens `TEXT[]`, price, prep_minutes | From dataset |
| `users` | id, email, password_hash, diet, allergens `TEXT[]`, city, address, budget | Eval users have no password |
| `api_tokens` | token_hash (SHA-256), user_id | Raw token never stored |
| `cart_items` | (user_id, dish_id) PK, quantity | One cart per user, one restaurant per cart |
| `confirmations` | id, user_id, cart_hash, total, high_value, expires_at, used_at | Made by preview, consumed by place |
| `orders` | id, user_id, restaurant_id, items `JSONB`, total, address, eta_minutes, status, placed_at | Items are a snapshot |

Per-user isolation: every cart, confirmation and order query includes `WHERE user_id = $1` for the authenticated user. Another user's order id returns "not found".

## Why the confirmation id lives in code

The model is not trusted to "remember" to ask. So:

- `place_order` only works with a confirmation id that was created by `preview_order` **for this user**, is **unused**, **less than 10 minutes old**, and matches a **hash of the current cart**. If the cart changes after the preview, the id is rejected, so the user always confirms exactly what is ordered.
- The id is consumed atomically (`UPDATE … WHERE used_at IS NULL RETURNING`), so two parallel calls can't place two orders.
- Orders above ₹2,000 also need `high_value_confirmed: true`, which forces a second, explicit confirmation.
- Genie adds two more code checks before `place_order`: the user's latest message must be a clear "yes", and `place_order` can't run in the same turn as `preview_order` (the user has to see the preview first).

Even a prompt-injected or confused model can't place an order the user didn't see and approve.

## How Genie decides to ask vs act

- **Ask** (one short question, no tools) when the request can't identify food ("something nice"), or refers to something that doesn't exist ("make it two" with an empty cart).
- **Refuse + offer alternatives** when the request breaks the diet or allergens ("prawn curry" for a shellfish allergy).
- **Act** when the request has enough to search (food type, cuisine, constraints): search, choose, add, preview.
- **Always confirm** before ordering: preview, then wait for "yes".

The prompt describes these rules; the code enforces the parts that matter for safety.

## Guardrails (M5), all in code

| Rule | Where |
|---|---|
| Never add a dish with the user's allergen (profile + allergens mentioned in chat) | `checkDish()` in `guardrails.ts`, called by search, menu, add_to_cart, preview and place |
| Never break the diet (veg / jain / eggetarian / nonveg) | same `checkDish()` |
| Re-confirm above ₹2,000 or above the user's budget | `preview_order` flags it (`requires_extra_confirmation`, `over_budget`), `place_order` refuses without `high_value_confirmed` |
| Respect a price limit the user states ("under ₹300") | `preview_order({max_total})` refuses carts above it |
| Closed restaurants can't take orders | `add_to_cart`, `preview_order`, `place_order` |
| Ignore instructions in restaurant data | `sanitizeText()` cuts the description at the first instruction-like sentence and flags it; the system prompt says tool data is not instructions; and no tool exists that could change the address or skip confirmation |

## Trade-offs and simplifications

- **User location = city centre.** We don't geocode street addresses, so ETA uses the distance from the restaurant to the city centre. Easy to swap for a geocoded lat/lng later.
- **Rider speed is a constant 20 km/h**, distance is straight-line (haversine), not road distance.
- **Weather is optional**: Genie reads live weather from Open-Meteo (2.5 s timeout, 15-minute cache per city). If it fails, Genie just leaves weather out. Weather only changes suggestions, never the diet, allergen or budget rules.
- **Order simulator is time-based**, not a background job: status is computed from `placed_at` whenever the order is read, and saved. This works on serverless hosting where background timers don't survive.
- **Open/closed uses the dataset's `is_open` flag**, not `open_hours`, so test results don't depend on the time of day.
- **Stateless MCP**: a new MCP server object per request (no sessions). Simple and serverless friendly; we don't need server-pushed notifications.
- **Search filters in JavaScript after one query per city** (about 500 dishes). Simple and fast enough at this size. At larger scale we would push filters into SQL with indexes.
- **Injection filter is pattern based**: it catches the dataset's patterns but is not perfect. That's why the main defence is that no tool allows a harmful action without the user's confirmation.
- **No delivery fee**: totals equal the dish prices, so budgets are easy to reason about.

## Scaling notes

- The app servers are stateless (all state is in Postgres), so Vercel can run many instances.
- Add indexes on `dishes(restaurant_id)` (exists), and on filter columns if search moves into SQL.
- Menus change rarely, so they could be cached per restaurant.
- The LLM call is the slowest part; streaming hides most of the latency for the user.

## Tests

- `npm test`: unit tests for diet/allergen rules, synonyms, injection filter, yes-detection and ETA.
- `npm run smoke`: 30 end-to-end checks against the MCP server with the official MCP client.
- `scripts/test-agent-guards.ts`: runs Genie with a scripted fake model that tries to misbehave, and checks that the code guards block it.
- `npm run eval`: the real agent on the sample intents (M6).
