
import { describe, expect, it, vi } from "vitest";
import { generateKeyPair, exportPKCS8 } from "jose";
import { updateGitHubFile } from "./github-repository.js";

const environment = {
  GITHUB_APP_ID: "6262912",
  GITHUB_INSTALLATION_ID: "193978668",
  GITHUB_TARGET_BRANCH: "feature/mission-ai-retry",
};

const validInput = {
  path: "services/api/src/example.ts",
  content: "export const example = true;",
  commitMessage: "Update example",
};

async function createTestEnvironment() {
const { privateKey } = await generateKeyPair("RS256", {
  extractable: true,
});
  const pem = await exportPKCS8(privateKey);

  return {
    ...environment,
    GITHUB_APP_PRIVATE_KEY: pem,
  };
}

function jsonResponse(
  body: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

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

  it("protège les catalogues, registres et mécanismes d'approbation", async () => {
    const fetcher = vi.fn();

    const protectedPaths = [
      "packages/tools/src/catalog.ts",
      "packages/tools/src/manifest.ts",
      "packages/tools/src/registry.ts",
      "packages/skills/src/skills.ts",
      "packages/core/src/context.ts",
      "services/api/src/action-approval-routes.ts",
      "services/api/src/action-execution-route.ts",
      "services/api/src/action-proposal.ts",
      "services/api/src/mission-step-ai-action-handler.ts",
      "services/api/src/mission-action-handlers.ts",
    ];

    for (const path of protectedPaths) {
      await expect(
        updateGitHubFile(
          environment,
          { ...validInput, path },
          fetcher as unknown as typeof fetch
        )
      ).rejects.toThrow("protégé");
    }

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
        { ...validInput, path: "package.json" },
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
        { ...environment, GITHUB_TARGET_BRANCH: "main" },
        validInput,
        fetcher as unknown as typeof fetch
      )
    ).rejects.toThrow("branche GitHub cible");

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("met à jour un fichier existant avec son SHA", async () => {
    const env = await createTestEnvironment();

    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        token: "test-installation-token",
        expires_at: "2027-01-01T00:00:00Z",
      }))
      .mockResolvedValueOnce(jsonResponse({
        sha: "existing-file-sha",
      }))
      .mockResolvedValueOnce(jsonResponse({
        content: { sha: "new-file-sha" },
        commit: {
          sha: "new-commit-sha",
          html_url: "https://github.com/gregory-bot-dot/ANGUS/commit/new-commit-sha",
        },
      }));

    const result = await updateGitHubFile(
      env,
      validInput,
      fetcher
    );

    expect(result).toEqual({
      path: validInput.path,
      branch: "feature/mission-ai-retry",
      fileSha: "new-file-sha",
      commitSha: "new-commit-sha",
      commitUrl: "https://github.com/gregory-bot-dot/ANGUS/commit/new-commit-sha",
    });

    expect(fetcher).toHaveBeenCalledTimes(3);

    const writeCall = fetcher.mock.calls[2];
    const writeOptions = writeCall[1] as RequestInit;
    const body = JSON.parse(writeOptions.body as string);

    expect(writeOptions.method).toBe("PUT");
    expect(body.branch).toBe("feature/mission-ai-retry");
    expect(body.sha).toBe("existing-file-sha");
    expect(body.message).toBe(validInput.commitMessage);
  });

  it("crée un nouveau fichier si GitHub répond 404", async () => {
    const env = await createTestEnvironment();

    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        token: "test-installation-token",
        expires_at: "2027-01-01T00:00:00Z",
      }))
      .mockResolvedValueOnce(jsonResponse(
        { message: "Not Found" },
        404
      ))
      .mockResolvedValueOnce(jsonResponse({
        content: { sha: "created-file-sha" },
        commit: {
          sha: "created-commit-sha",
          html_url: "https://github.com/gregory-bot-dot/ANGUS/commit/created-commit-sha",
        },
      }));

    const result = await updateGitHubFile(
      env,
      validInput,
      fetcher
    );

    expect(result.fileSha).toBe("created-file-sha");
    expect(result.commitSha).toBe("created-commit-sha");

    const writeOptions = fetcher.mock.calls[2][1] as RequestInit;
    const body = JSON.parse(writeOptions.body as string);

    expect(body.branch).toBe("feature/mission-ai-retry");
    expect(body.sha).toBeUndefined();
  });

  it("refuse si la lecture préalable GitHub échoue", async () => {
    const env = await createTestEnvironment();

    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        token: "test-installation-token",
        expires_at: "2027-01-01T00:00:00Z",
      }))
      .mockResolvedValueOnce(jsonResponse(
        { message: "Forbidden" },
        403
      ));

    await expect(
      updateGitHubFile(env, validInput, fetcher)
    ).rejects.toThrow("Lecture préalable GitHub impossible (403)");

    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
