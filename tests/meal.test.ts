import { describe, expect, it } from "vitest";
import { mealContext } from "../src/lib/agent";

// Times are given in UTC; India is UTC+5:30.
describe("time-of-day suggestions (bonus)", () => {
  it("morning in India is breakfast", () => expect(mealContext(new Date("2026-12-27T02:30:00Z")).meal).toBe("breakfast")); // 8:00 IST
  it("afternoon is lunch", () => expect(mealContext(new Date("2026-12-27T07:30:00Z")).meal).toBe("lunch")); // 13:00 IST
  it("evening is snacks", () => expect(mealContext(new Date("2026-12-27T11:30:00Z")).meal).toBe("evening snacks")); // 17:00 IST
  it("night is dinner", () => expect(mealContext(new Date("2026-12-27T15:30:00Z")).meal).toBe("dinner")); // 21:00 IST
  it("2 am is late-night", () => expect(mealContext(new Date("2026-12-26T20:30:00Z")).meal).toBe("late-night food")); // 02:00 IST
});
