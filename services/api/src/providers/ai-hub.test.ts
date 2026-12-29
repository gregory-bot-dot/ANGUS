import { afterEach, describe, expect, it, vi } from "vitest";
import { AIHubProvider } from "./ai-hub.js";

afterEach(() => vi.unstubAllGlobals());

describe("AIHubProvider", () => {
  it("affiche Gemini lorsque AI HUB choisit ce secours", async () => {
    const fetchMock = vi.fn(async () => Response.json({
      status: "success",
      content: "OK",
      provider: "gemini",
      model: "gemini-helium",
      fallbackUsed: true,
    }));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new AIHubProvider({
      AI_HUB_API_URL: "https://hub.example",
      AI_HUB_SERVICE_TOKEN: "test-token",
    }, "test-user");
    expect(await provider.generate({ message: "Vérifie", skills: [] })).toBe("OK");
    expect(provider.id).toBe("gemini");
    expect(provider.model).toBe("gemini-helium");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
