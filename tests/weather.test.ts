import { describe, expect, it } from "vitest";
import { conditionFromCode, weatherIdea } from "../src/lib/weather";

describe("weather-based suggestions (bonus)", () => {
  it("maps WMO codes", () => {
    expect(conditionFromCode(0)).toBe("clear");
    expect(conditionFromCode(3)).toBe("cloudy");
    expect(conditionFromCode(61)).toBe("rain");
    expect(conditionFromCode(81)).toBe("rain");
    expect(conditionFromCode(95)).toBe("storm");
    expect(conditionFromCode(45)).toBe("fog");
  });
  it("rain suggests something hot", () => expect(weatherIdea({ city: "Mumbai", tempC: 26, condition: "rain" }).ideas).toMatch(/hot/));
  it("heat suggests something light", () => expect(weatherIdea({ city: "Chennai", tempC: 35, condition: "clear" }).ideas).toMatch(/light/));
  it("cold suggests something warm", () => expect(weatherIdea({ city: "Delhi", tempC: 12, condition: "fog" }).ideas).toMatch(/warm/));
  it("chip names the city", () => expect(weatherIdea({ city: "Pune", tempC: 24, condition: "cloudy" }).chip).toContain("Pune"));
});
