
import { describe, expect, it, vi } from "vitest";
import { createGitHubInstallationToken } from "./github-app-auth.js";

describe("GitHub App authentication", () => {
  it("refuse une configuration absente", async () => {
    await expect(
      createGitHubInstallationToken({})
    ).rejects.toThrow("GitHub App ID is missing or invalid");
  });

  it("refuse une clé privée au format invalide", async () => {
    const fetcher = vi.fn();

    await expect(
      createGitHubInstallationToken(
        {
          GITHUB_APP_ID: "6262912",
          GITHUB_INSTALLATION_ID: "193978668",
          GITHUB_APP_PRIVATE_KEY: "invalid-private-key",
        },
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("Unsupported GitHub App private key format");

    expect(fetcher).not.toHaveBeenCalled();
  });
});
