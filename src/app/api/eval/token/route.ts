/**
 * REQUIRED CONTRACT for the hackathon's automated tests:
 * POST /api/eval/token  {"diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500}
 * -> creates a fresh user with that profile and returns {"token": "..."} usable as the MCP bearer token.
 */
import crypto from "node:crypto";
import { createToken, createUser } from "@/lib/auth";
import { json, readJson, errorResponse } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const email = `eval-${crypto.randomUUID()}@eval.twiggy.local`;
    const user = await createUser(email, null, {
      name: "Eval user",
      diet: body.diet,
      allergens: body.allergens,
      city: body.city,
      budget: body.budget,
      address: body.address ?? "",
    });
    const token = await createToken(user.id);
    return json({ token, user });
  } catch (err) {
    return errorResponse(err);
  }
}
