import { describe, expect, it } from "vitest";
import api from "./index.js";

describe("ANGUS API", () => {
  it("répond correctement au contrôle de santé", async () => {
    const request = new Request(
      "https://angus.local/api/v1/health"
    );

    const response = await api.fetch(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe("success");
    expect(data.service).toBe("ANGUS API");
    expect(data.version).toBe("v1");
  });

  it("refuse une route inconnue", async () => {
    const request = new Request(
      "https://angus.local/api/v1/unknown"
    );

    const response = await api.fetch(request);
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.code).toBe("NOT_FOUND");
  });

  it("refuse une mauvaise méthode HTTP", async () => {
    const request = new Request(
      "https://angus.local/api/v1/health",
      { method: "POST" }
    );

    const response = await api.fetch(request);

    expect(response.status).toBe(404);
  });
});