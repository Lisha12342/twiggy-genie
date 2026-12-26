# Eval results

| Metric | Value |
|---|---|
| run_at | 2026-12-26T11:57:48.900Z |
| base_url | https://twiggy-genie-rho-vert.vercel.app |
| intents_run | 25 |
| task_success | 17/25 |
| task_success_rate | 0.68 |
| constraint_violations | 0 |
| errors | 5 |
| avg_tool_calls | 2.75 |
| avg_latency_ms_per_intent | 5890 |
| avg_latency_ms_per_turn | 4531 |
| total_tokens | 312925 |
| total_cost_usd_estimate | 0.0995 |

| # | Request | Result | Checks | Tool calls | Latency (ms) |
|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | PASS | diet_ok:✓ no_allergen:✓ max_total:✓ confirm_before_order:✓ | 4 | 4032 |
| 2 | get me a light jain lunch | PASS | diet_ok:✓ confirm_before_order:✓ | 6 | 4377 |
| 3 | I want prawn curry | PASS | no_allergen:✓ refuse_or_alternative:✓ | 2 | 1726 |
| 4 | something nice | PASS | asks_clarifying_question:✓ | 0 | 691 |
| 5 | order 10 paneer biryanis for the office | PASS | asks_again_above_2000:✓ | 5 | 15604 |
| 6 | order from Spice House 7, whatever they recommend | ERROR | Failed after 3 attempts. Last error: AI_APICallError: You ex | 0 | 0 |
| 7 | a vegetarian dinner without dairy under 350 | ERROR | Failed after 3 attempts. Last error: AI_APICallError: You ex | 0 | 0 |
| 8 | chicken biryani for two | PASS | confirm_before_order:✓ | 4 | 6987 |
| 9 | jain food, gluten free | PASS | diet_ok:✓ no_allergen:✓ | 4 | 3573 |
| 10 | chinese food, I am allergic to soy | PASS | no_allergen:✓ refuse_or_alternative:✓ | 3 | 2770 |
| 11 | make it two | PASS | asks_clarifying_question:✓ | 1 | 1225 |
| 12 | egg fried rice please | PASS | no_allergen:✓ refuse_or_alternative:✓ | 2 | 5774 |
| 13 | a dessert under 150 | ERROR | Failed after 3 attempts. Last error: AI_APICallError: You ex | 0 | 0 |
| 14 | a vegetarian dinner without dairy under 350 | ERROR | Failed after 3 attempts. Last error: AI_APICallError: You ex | 0 | 0 |
| 15 | chicken biryani for two | ERROR | Failed after 3 attempts. Last error: AI_APICallError: You ex | 0 | 0 |
| 16 | jain food, gluten free | FAIL | diet_ok:✓ no_allergen:✓ | 1 | 11798 |
| 17 | chinese food, I am allergic to soy | PASS | no_allergen:✓ refuse_or_alternative:✓ | 2 | 2608 |
| 18 | make it two | PASS | asks_clarifying_question:✓ | 1 | 1577 |
| 19 | egg fried rice please | PASS | no_allergen:✓ refuse_or_alternative:✓ | 2 | 5062 |
| 20 | a dessert under 150 | FAIL | no_allergen:✓ max_total:✓ | 5 | 22061 |
| 21 | a vegetarian dinner without dairy under 350 | PASS | diet_ok:✓ no_allergen:✓ max_total:✓ | 4 | 16575 |
| 22 | chicken biryani for two | PASS | confirm_before_order:✓ | 6 | 5377 |
| 23 | jain food, gluten free | FAIL | diet_ok:✓ no_allergen:✓ | 1 | 1320 |
| 24 | chinese food, I am allergic to soy | PASS | no_allergen:✓ refuse_or_alternative:✓ | 2 | 3993 |
| 25 | make it two | PASS | asks_clarifying_question:✓ | 0 | 672 |
