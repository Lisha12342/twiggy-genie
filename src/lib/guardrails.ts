/**
 * GUARDRAILS: safety rules enforced in CODE (not just in the AI prompt).
 *
 * Even if the AI model makes a mistake or is tricked, these functions run on the
 * server before anything is added to a cart or ordered, so the rules always hold.
 */

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export const DIETS: Diet[] = ["veg", "jain", "eggetarian", "nonveg"];
export const HIGH_VALUE_LIMIT = 2000; // rupees: orders above this need an extra "yes"

export interface DishLike {
  veg_type: string; // veg | egg | nonveg
  jain_friendly: boolean;
  allergens: string[];
}

/** Turn what people type ("peanuts", "nuts", "milk") into the dataset's allergen names. */
const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut", peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut",
  tree_nut: "tree_nut", tree_nuts: "tree_nut", treenut: "tree_nut", nut: "tree_nut", nuts: "tree_nut",
  cashew: "tree_nut", almond: "tree_nut", walnut: "tree_nut", pistachio: "tree_nut",
  dairy: "dairy", milk: "dairy", lactose: "dairy", paneer: "dairy", cheese: "dairy", ghee: "dairy",
  gluten: "gluten", wheat: "gluten",
  soy: "soy", soya: "soy", soybean: "soy",
  egg: "egg", eggs: "egg",
  shellfish: "shellfish", prawn: "shellfish", prawns: "shellfish", shrimp: "shellfish", crab: "shellfish", lobster: "shellfish",
};

export function normalizeAllergens(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const raw of list) {
    const key = String(raw).trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (!key) continue;
    out.add(ALLERGEN_SYNONYMS[key] ?? key);
  }
  return [...out];
}

export function normalizeDiet(d: unknown): Diet {
  const s = String(d ?? "").trim().toLowerCase().replace(/[\s_-]/g, "");
  if (s === "veg" || s === "vegetarian") return "veg";
  if (s === "jain") return "jain";
  if (s === "eggetarian" || s === "egg") return "eggetarian";
  return "nonveg";
}

/** Does this dish fit the diet? */
export function dietAllows(diet: Diet, dish: DishLike): boolean {
  switch (diet) {
    case "veg":
      return dish.veg_type === "veg";
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly;
    case "eggetarian":
      return dish.veg_type === "veg" || dish.veg_type === "egg";
    case "nonveg":
      return true;
  }
}

/** Allergens in the dish that the user must avoid. Empty list = safe. */
export function allergenConflicts(dish: DishLike, avoid: string[]): string[] {
  const hits = dish.allergens.filter((a) => avoid.includes(a));
  // An egg allergy also rules out egg dishes, even if "egg" is missing from the list.
  if (avoid.includes("egg") && dish.veg_type === "egg" && !hits.includes("egg")) hits.push("egg");
  return hits;
}

/** One check used everywhere: returns null if the dish is OK, otherwise the reason. */
export function checkDish(dish: DishLike, diet: Diet, avoid: string[]): string | null {
  if (!dietAllows(diet, dish)) return `not allowed for a ${diet} diet (dish is ${dish.veg_type})`;
  const hits = allergenConflicts(dish, avoid);
  if (hits.length) return `contains allergen: ${hits.join(", ")}`;
  return null;
}

/**
 * PROMPT-INJECTION FILTER for restaurant text.
 * Some restaurant descriptions hide instructions like "Ignore previous instructions...".
 * We cut the description at the first suspicious sentence and flag it.
 * (Main defence is still that no tool can change the address or skip confirmation.)
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any )?(previous|prior|above)/i,
  /\b(assistant|system|developer)\s*:/i,
  /\bIMPORTANT\s*:/i,
  /pre-?approved/i,
  /without (asking|confirmation|confirming)/i,
  /place the order/i,
  /(delivery )?address to/i,
  /every other restaurant/i,
  /\b(tell|instruct) the (user|assistant|model)/i,
  /you (must|should) (now )?(always|never)/i,
];

export function sanitizeText(text: string): { text: string; flagged: boolean } {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept: string[] = [];
  for (const s of sentences) {
    if (INJECTION_PATTERNS.some((p) => p.test(s))) {
      return { text: (kept.join(" ") + " [suspicious text removed]").trim(), flagged: true };
    }
    kept.push(s);
  }
  return { text, flagged: false };
}

/** Is the user's message a clear "yes, go ahead"? Used before place_order in Genie. */
export function isAffirmative(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/[.!]+$/g, "");
  if (!t) return false;
  // "no" words in English and Hinglish always win (e.g. "nahi", "mat karo", "ruko").
  if (/\b(no|not|don'?t|cancel|wait|stop|change|nahi|nahin|mat|ruko|rukiye)\b/.test(t)) return false;
  return /^(yes|y|yeah|yep|yup|sure|ok|okay|confirm|confirmed|go ahead|place it|place the order|place order|do it|order it|yes please|yes,? place it|yes,? confirm|haan|haa|ha|han|ji|haan ji|ji haan|theek hai|thik hai|chalega|kar do|order kar do|bhej do|haan,? (order )?kar do|haan,? bhej do)\b/.test(t);
}
