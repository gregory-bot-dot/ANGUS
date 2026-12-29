import { afterEach, describe, expect, it, vi } from "vitest";
import { AIHubProvider } from "./ai-hub.js";

afterEach(() => vi.unstubAllGlobals());

describe("AIHubProvider", () => {
  it.each([["gemini","gemini-helium"],["cloudflare","@cf/meta/llama-3.3-70b-instruct-fp8-fast"]])("affiche %s lorsque AI HUB choisit ce secours", async (selectedProvider,selectedModel) => {
    const fetchMock = vi.fn(async () => Response.json({
      status: "success",
      content: "OK",
      provider: selectedProvider,
      model: selectedModel,
      fallbackUsed: true,
    }));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new AIHubProvider({
      AI_HUB_API_URL: "https://hub.example",
      AI_HUB_SERVICE_TOKEN: "test-token",
    }, "test-user");
    expect(await provider.generate({ message: "Vérifie", skills: [] })).toBe("OK");
    expect(provider.id).toBe(selectedProvider);
    expect(provider.model).toBe(selectedModel);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
