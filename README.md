# Twiggy Genie

Order food from any AI assistant, over MCP.

Twiggy is a food delivery app in 6 cities. This project gives it:

1. **Twiggy Commerce API**: restaurants, menus, carts, orders and an order-status simulator, seeded from the provided dataset.
2. **Twiggy MCP server**: a remote MCP server (Streamable HTTP) at `/mcp`, authenticated per user, with the 8 required tools.
3. **Genie**: Twiggy's own web chat agent. It uses the **same MCP tools** (it connects to `/mcp` as an MCP client), streams replies, shows every tool call, and has a live cart panel.

**Live app:** `https://<your-app>.vercel.app` (replace after deploying)
**MCP endpoint:** `https://<your-app>.vercel.app/mcp`

---

## Quick start (local)

Requirements: Node.js 20+.

```bash
git clone https://github.com/Lisha12342/twiggy-genie.git
cd twiggy-genie
npm install
cp .env.example .env.local      # Windows: copy .env.example .env.local
# put your Gemini key in .env.local -> GOOGLE_GENERATIVE_AI_API_KEY=...
npm run dev
```

Open http://localhost:3000, create an account, and chat with Genie.

You don't need to install a database locally. If `DATABASE_URL` is empty, the app uses **PGlite** (real Postgres running inside Node, saved to `./.pglite`). The schema is created and the dataset (120 restaurants, 3,000 dishes) is loaded automatically on first use.

### Environment variables

| Variable | Needed | What it is |
|---|---|---|
| `GOOGLE_GENERATIVE_AI_API_KEY` | yes (for Genie) | Free Gemini key from https://aistudio.google.com/apikey |
| `DATABASE_URL` | on Vercel | Postgres URL (Neon). Empty = local PGlite |
| `GENIE_MODEL` | no | Default `gemini-3.5-flash-lite` |
| `SIM_STEP_SECONDS` | no | Order status advances every N seconds (default 30) |

---

## Getting a test token (for MCP clients and automated tests)

```bash
curl -X POST https://<your-app>.vercel.app/api/eval/token \
  -H "content-type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"tw_...","user":{...}}
```

This creates a **fresh user** with that profile. Use the token as the MCP bearer token:
`Authorization: Bearer tw_...`

`diet` is one of `veg`, `jain`, `eggetarian`, `nonveg`. Allergens use the dataset names: `peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg`, `shellfish` (common words like "peanuts" or "milk" are also understood).

### Test logins

- Create an account on `/signup` (any email + a password of 6+ characters), or
- Use `POST /api/eval/token` as above for a ready-made user without a password.

---

## Connecting a real MCP client

**MCP Inspector**
```bash
npx @modelcontextprotocol/inspector
```
Transport: *Streamable HTTP*, URL: `https://<your-app>.vercel.app/mcp`, add header `Authorization: Bearer <token>`.

**Claude Desktop** (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://<your-app>.vercel.app/mcp", "--header", "Authorization: Bearer <token>"]
    }
  }
}
```

**Cursor** (`.cursor/mcp.json`)
```json
{ "mcpServers": { "twiggy": { "url": "https://<your-app>.vercel.app/mcp", "headers": { "Authorization": "Bearer <token>" } } } }
```

### MCP tools

| Tool | What it does |
|---|---|
| `search_restaurants` | Open restaurants in the user's city with dishes that match filters (query, cuisine, price, rating, spice, ETA, extra allergens). Unsafe dishes are removed. |
| `get_menu` | A restaurant's dishes that are safe for the user, with price, spice and ETA. |
| `add_to_cart` | Add a dish, or set its exact quantity (`mode: "set"`, `0` removes). Refuses allergen/diet violations and closed restaurants. |
| `view_cart` | Current cart, total and budget. |
| `preview_order` | Validates the cart and returns a **confirmation id** (valid 10 minutes, single use, tied to this exact cart). |
| `place_order` | Places the order. **Never succeeds** without a valid, unexpired, unused confirmation id for the current cart. Above ₹2,000 or above the user's budget it also needs `high_value_confirmed: true`. |
| `track_order` | Live status (latest order if no id). |
| `cancel_order` | Cancel while `PLACED` or `ACCEPTED`. |

### REST API (same logic as the tools)

`POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET|PUT /api/profile`,
`GET /api/restaurants`, `GET /api/restaurants/:id/menu`, `GET|POST|DELETE /api/cart`,
`POST /api/orders/preview`, `GET|POST /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`,
`POST /api/eval/token`, `POST /api/chat` (Genie, streaming), `POST /api/agent/run` (Genie, one turn, for evals).

---

## Feature status

| ID | Feature | Status |
|---|---|---|
| M1 | Auth (sign up/log in) and profile (address, diet, allergens, budget); every cart/order belongs to one user | ✅ |
| M2 | Commerce API: search filters, ETA = prep + distance-based travel, menus, carts, order lifecycle simulator, closed restaurants refuse orders | ✅ |
| M3 | MCP server: 8 tools, typed input + output schemas, per-user bearer auth, confirmation id required for `place_order` | ✅ |
| M4 | Genie agent: multi-turn edits, one clarifying question when ambiguous, cart preview + waits for "yes" | ✅ |
| M5 | Guardrails in code: allergens, diet, re-confirm above ₹2,000 **or above the user's budget**, stated price limits (`max_total`), prompt-injection filtering | ✅ |
| M6 | Eval script over the sample intents with success, violations, tool calls, latency, cost | ✅ (results below) |
| G1 | Streaming replies with a readable tool-call trace | ✅ |
| G2 | Preference memory from past orders ("your usual from Sweet Corner 85?", "order my usual") | ✅ |
| G3 | Live order tracking in the UI | ⚠️ polling every 5s (not SSE/WebSocket) |
| Bonus | **Hinglish**: understands and replies in Hinglish ("ek paneer roll bhej do", "haan, order kar do"); Hinglish yes/no is also understood by the code-level confirmation check | ✅ |
| Bonus | **Suggestions by time of day**: Genie knows the time in India and suggests breakfast / lunch / snacks / dinner / late-night options; suggestion chips change with the time | ✅ |
| Bonus | **Voice ordering**: 🎤 speech in (browser speech recognition, English-India or Hindi) and 🔊 Genie reads replies aloud (works in Chrome/Edge) | ✅ |
| Bonus | Group orders, weather-based suggestions | ❌ not done |

---

## Tests and evals

```bash
npm test            # 40 unit tests: diet/allergen rules, injection filter, English + Hinglish yes-detection, ETA, time-of-day
npm run smoke       # 30 end-to-end MCP checks against a running server (needs `npm run dev`)
npm run eval        # runs the sample intents through Genie end to end (needs dev server + Gemini key)
npm run eval -- --limit 25
```

`npm run smoke` uses the official MCP client and checks the traps: allergen and diet traps, closed restaurants, fake/expired/reused confirmation ids, cart changed after preview, the ₹2,000 rule, budget traps, stated price limits, per-user isolation and injected descriptions.

### Eval results

Run `npm run eval` and paste `evals/results.md` here.

| Metric | Value |
|---|---|
| Intents run | _TBD_ |
| Task success | _TBD_ |
| Constraint violations | _TBD_ |
| Avg tool calls | _TBD_ |
| Avg latency per turn | _TBD_ |
| Total cost (estimate) | _TBD_ |

---

## Deploying (Vercel + Neon)

1. Create a free Postgres database on https://neon.tech and copy the connection string.
2. Import the GitHub repo on https://vercel.com.
3. Add environment variables: `DATABASE_URL`, `GOOGLE_GENERATIVE_AI_API_KEY`.
4. Deploy. The tables and seed data are created automatically on the first request.

---

## AI usage log

- Used AI coding assistants to understand the brief and plan the project structure.
- Used an AI coding assistant to generate first versions of the code (database layer, commerce logic, MCP server, Genie agent, UI, eval script) and the docs.
- I made the design decisions, ran the app and the tests myself, and verified the guardrails against the dataset's traps.
- _Add entries here as you change and fix things (what AI suggested, what you checked or changed, what you chose to do without AI)._

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the design, data model and trade-offs.
