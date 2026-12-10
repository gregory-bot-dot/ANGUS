
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("ANGUS API", () => {
  it("répond correctement au contrôle de santé", async () => {
    const response = await exports.default.fetch(
      "https://angus.local/api/v1/health"
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe("success");
    expect(data.service).toBe("ANGUS API");
    expect(data.version).toBe("v1");
  });

  it("refuse une route inconnue", async () => {
    const response = await exports.default.fetch(
      "https://angus.local/api/v1/unknown"
    );
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.code).toBe("NOT_FOUND");
  });

  it("refuse une mauvaise méthode HTTP", async () => {
    const response = await exports.default.fetch(
      "https://angus.local/api/v1/health",
      { method: "POST" }
    );

    expect(response.status).toBe(404);
  });
});
