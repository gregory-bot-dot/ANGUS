import { describe, expect, it } from "vitest";
import {
  ProviderError,
  isFallbackEligible,
} from "./provider-error.js";

describe("isFallbackEligible", () => {
  it.each([408, 429, 500, 502, 503, 599])(
    "autorise le basculement pour le statut %i",
    (status) => {
      expect(
        isFallbackEligible(new ProviderError("groq", status))
      ).toBe(true);
    }
  );

  it.each([400, 401, 403, 404, 422, 600])(
    "refuse le basculement pour le statut %i",
    (status) => {
      expect(
        isFallbackEligible(new ProviderError("groq", status))
      ).toBe(false);
    }
  );

  it("refuse le basculement pour une erreur inconnue", () => {
    expect(isFallbackEligible(new Error("Erreur inconnue"))).toBe(
      false
    );
  });
  it("autorise le basculement en cas d'erreur réseau", () => {
    expect(
      isFallbackEligible(new TypeError("Failed to fetch"))
    ).toBe(true);
  });

  it("autorise le basculement en cas de délai dépassé", () => {
    const error = new Error("Request timed out");
    error.name = "TimeoutError";

    expect(isFallbackEligible(error)).toBe(true);
  });
});