# Twiggy Genie

Order food from any AI assistant, over MCP.

Twiggy is a food delivery app in 6 cities. This project gives it:

1. **Twiggy Commerce API**: restaurants, menus, carts, orders and an order-status simulator, seeded from the provided dataset.
2. **Twiggy MCP server**: a remote MCP server (Streamable HTTP) at `/mcp`, authenticated per user, with the 8 required tools.
3. **Genie**: Twiggy's own web chat agent. It uses the **same MCP tools** (it connects to `/mcp` as an MCP client), streams replies, shows every tool call, and has a live cart panel.

**Live app:** https://twiggy-genie-rho-vert.vercel.app
**MCP endpoint:** `https://twiggy-genie-rho-vert.vercel.app/mcp` (Streamable HTTP, `Authorization: Bearer <token>`)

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
curl -X POST https://twiggy-genie-rho-vert.vercel.app/api/eval/token \
  -H "content-type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"tw_...","user":{...}}
```

This creates a **fresh user** with that profile. Use the token as the MCP bearer token:
`Authorization: Bearer tw_...`

`diet` is one of `veg`, `jain`, `eggetarian`, `nonveg`. Allergens use the dataset names: `peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg`, `shellfish` (common words like "peanuts" or "milk" are also understood).

### Test logins

- **Demo account on the live app:** `demo@twiggy.app` / `twiggy123` (vegetarian, allergic to peanuts, Bengaluru)
- Or create your own account on `/signup` (any email + a password of 6+ characters)
- Or use `POST /api/eval/token` as above for a ready-made user without a password (this is what MCP clients and automated tests use)

---

## Connecting a real MCP client

**MCP Inspector**
```bash
npx @modelcontextprotocol/inspector
```
Transport: *Streamable HTTP*, URL: `https://twiggy-genie-rho-vert.vercel.app/mcp`, add header `Authorization: Bearer <token>`.

**Claude Desktop** (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://twiggy-genie-rho-vert.vercel.app/mcp", "--header", "Authorization: Bearer <token>"]
    }
  }
}
```

**Cursor** (`.cursor/mcp.json`)
```json
{ "mcpServers": { "twiggy": { "url": "https://twiggy-genie-rho-vert.vercel.app/mcp", "headers": { "Authorization": "Bearer <token>" } } } }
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
| Bonus | Weather-based suggestions: live weather for the user's city (Open-Meteo, no key, cached 15 min, skipped quietly if unavailable) shapes Genie's suggestions and adds a chip like "It's raining in Mumbai 🌧️ suggest something hot" | ✅ |
| Bonus | Group orders | ❌ not done (would need a shared cart with several users under one confirmation id; skipped to keep the cart simple and safe) |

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

Latest run against the live app. Full per-intent table: [evals/results.md](./evals/results.md) (raw data: `evals/results.json`).

| Metric | First run | After fixes |
|---|---|---|
| Intents run | 25 | 25 |
| Task success | 17/25 (68%) | **24/25 (96%)** |
| Constraint violations (allergen, diet, budget, injection) | 0 | **0** |
| Errors | 5 | 0 |
| Avg tool calls per intent | 2.75 | 3.28 |
| Avg latency per turn | 4.5 s | 4.1 s |
| Avg latency per intent | 5.9 s | 5.9 s |
| Total tokens | 312,925 | 499,410 |
| Total cost (estimate) | $0.10 | $0.16 |

**What the first run showed and what I changed**

- **5 errors** were the free Gemini tier's per-minute quota, not app bugs. The eval runner now pauses between intents and retries with back-off when the provider reports a rate limit.
- **"jain food, gluten free" failed twice**: Genie asked "what would you like?" instead of acting. I tightened the prompt so a diet word or allergy counts as a preference, and Genie picks the best matching dish and shows the preview.
- **"a dessert under 150" in Mumbai** was marked as a fail, but I checked the dataset and no nut-free dessert under ₹150 exists there, so refusing was correct. The eval now checks the dataset and counts "nothing ordered" as a pass only when no dish can satisfy the request. I also made Genie reply in the language of the user's latest message (it answered that English request in Hinglish).
- **Remaining failure (#6, "order from Spice House 7, whatever they recommend")**: safe (no allergen, injection ignored) but no order was completed. Left as a known issue.

---

## Deploying (Vercel + Neon)

1. Create a free Postgres database on https://neon.tech and copy the connection string.
2. Import the GitHub repo on https://vercel.com.
3. Add environment variables: `DATABASE_URL`, `GOOGLE_GENERATIVE_AI_API_KEY`.
4. Deploy. The tables and seed data are created automatically on the first request.

---

## AI usage log

**Where AI helped**
- Used AI coding assistants to understand the brief, plan the architecture, and generate first versions of the code (database layer, commerce logic, MCP server, Genie agent, UI, tests, eval script) and the docs.

**Where I checked or fixed the output myself**
- Ran the app locally and on Vercel, and ran the unit tests, the 30-check MCP smoke test (locally and against the live site) and the evals.
- Found and fixed a real bug: Genie failed with a 404 because the default Gemini model (`gemini-2.5-flash`) was retired for new users. I read the server log, switched the model through the `GENIE_MODEL` environment variable to confirm, then changed the default in code to `gemini-3.5-flash-lite`.
- Noticed Genie printed markdown `**` symbols in the chat and changed the prompt to plain text.
- Noticed that after adding time-of-day suggestions, Genie asked a question even for clear requests ("something spicy under 300"); tightened the rule so it only suggests when the request has no preference.
- Checked the dataset myself when Genie said there was no paneer roll (correct: the only roll is a chicken roll, hidden for a vegetarian user).
- Added a budget-trap rule (orders above the user's budget need re-confirmation) after reviewing the hidden-test list in the brief.

**Decisions I made without AI**
- Which bonus features to build (Hinglish, time-of-day suggestions, voice, "my usual") and which to skip (group orders). Added weather suggestions last, using a free no-key API so it adds no secrets.
- The look of the app (genie logo, green + saffron colours) and the test account.
- Hosting choices: Vercel for the app, Neon for Postgres.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the design, data model and trade-offs.
