
import { describe, expect, it, vi } from "vitest";
import { updateGitHubFile } from "./github-repository.js";

const environment = {
  GITHUB_TARGET_BRANCH: "feature/mission-ai-retry",
};

const validInput = {
  path: "services/api/src/example.ts",
  content: "export const example = true;",
  commitMessage: "Update example",
};

describe("GitHub repository writer", () => {
  it("refuse les chemins avec traversal", async () => {
    const fetcher = vi.fn();

    await expect(
      updateGitHubFile(
        environment,
        { ...validInput, path: "../secret.txt" },
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("Chemin de fichier invalide.");

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("protège les fichiers secrets", async () => {
    const fetcher = vi.fn();

    await expect(
      updateGitHubFile(
        environment,
        { ...validInput, path: ".env.production" },
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("protégé");

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("protège les fichiers de sécurité et d'exécution", async () => {
    const fetcher = vi.fn();

    await expect(
      updateGitHubFile(
        environment,
        {
          ...validInput,
          path: "services/api/src/action-execution.ts",
        },
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("protégé");

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuse les répertoires techniques", async () => {
    const fetcher = vi.fn();

    await expect(
      updateGitHubFile(
        environment,
        {
          ...validInput,
          path: ".github/workflows/ci.yml",
        },
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("protégé");

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuse un chemin hors liste autorisée", async () => {
    const fetcher = vi.fn();

    await expect(
      updateGitHubFile(
        environment,
        {
          ...validInput,
          path: "package.json",
        },
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("liste des emplacements autorisés");

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuse un contenu vide", async () => {
    const fetcher = vi.fn();

    await expect(
      updateGitHubFile(
        environment,
        { ...validInput, content: "   " },
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("Contenu vide");

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuse un contenu trop volumineux", async () => {
    const fetcher = vi.fn();

    await expect(
      updateGitHubFile(
        environment,
        { ...validInput, content: "A".repeat(10_001) },
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("10 000 caractères");

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuse une branche cible différente", async () => {
    const fetcher = vi.fn();

    await expect(
      updateGitHubFile(
        { GITHUB_TARGET_BRANCH: "main" },
        validInput,
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("branche GitHub cible");

    expect(fetcher).not.toHaveBeenCalled();
  });
});
